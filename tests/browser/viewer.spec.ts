import type * as Viewer from '@grooveframe/viewer';
import { expect, type Page, test } from '@playwright/test';

declare global {
  var viewer: typeof Viewer;
}

const open = async (page: Page) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto('/');
  await page.locator('html[data-loaded]').waitFor();
  return problems;
};

/** Average colour of a small square of a still, as red, green, blue and alpha from 0 to 255. `at` is in shares of it. */
const colorAt = (page: Page, at: readonly [number, number], selector = 'groove-frame') =>
  page.locator(selector).evaluate(async (element, [x, y]) => {
    const blob = await (element as Viewer.GrooveframeElement).toBlob({ width: 64, height: 64, samples: 2 });
    const image = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(64, 64);
    const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(Math.round(x * 64) - 4, Math.round(y * 64) - 4, 8, 8);
    const sum = [0, 0, 0, 0];
    data.forEach((value, i) => {
      sum[i % 4] = (sum[i % 4] as number) + value / 64;
    });
    return sum as [number, number, number, number];
  }, at);
const middle = (page: Page, selector?: string) => colorAt(page, [0.5, 0.5], selector);

test('shows a record from plain attributes', async ({ page }) => {
  const problems = await open(page);
  await page.evaluate(() => {
    document
      .querySelector('main')
      ?.insertAdjacentHTML(
        'beforeend',
        '<groove-frame front="cover.svg" camera="front" alt="Red cover with a blue disc"></groove-frame>',
      );
  });
  await expect(page.getByRole('group', { name: 'Red cover with a blue disc' })).toBeVisible();
  await page.locator('groove-frame').evaluate((e) => (e as Viewer.GrooveframeElement).ready);
  const [r, g, b] = await middle(page);
  expect(b).toBeGreaterThan(r + 60);
  expect(b).toBeGreaterThan(g + 60);
  expect(problems).toEqual([]);
});

test('reads a file and an inline script, with images relative to each', async ({ page }) => {
  const problems = await open(page);
  await page.evaluate(() => {
    const main = document.querySelector('main') as HTMLElement;
    main.insertAdjacentHTML('beforeend', '<groove-frame id="file" src="scene.json"></groove-frame>');
    main.insertAdjacentHTML(
      'beforeend',
      `<groove-frame id="inline"><script type="application/json">
        {"artwork":{"front":{"src":"cover.svg"}},"camera":{"preset":"front"}}</script></groove-frame>`,
    );
  });
  for (const id of ['#file', '#inline']) {
    const [r, , b] = await middle(page, id);
    expect(b, id).toBeGreaterThan(r + 60);
  }
  expect(problems).toEqual([]);
});

test('waits until it comes near the screen, and loads nothing before', async ({ page }) => {
  const heavy: string[] = [];
  page.on('request', (request) => {
    if (/three|runtime/.test(request.url())) heavy.push(request.url());
  });
  await open(page);
  await page.evaluate(() => {
    (document.querySelector('main') as HTMLElement).insertAdjacentHTML(
      'beforeend',
      '<div style="height: 5000px"></div><groove-frame front="cover.svg"></groove-frame>',
    );
  });
  await page.waitForTimeout(500);
  expect(heavy).toEqual([]);
  await page.locator('groove-frame').scrollIntoViewIfNeeded();
  await page.locator('groove-frame').evaluate((e) => (e as Viewer.GrooveframeElement).ready);
  expect(heavy.length).toBeGreaterThan(0);
});

test('repairs a wrong configuration and says what it changed', async ({ page }) => {
  await open(page);
  const issues = await page.evaluate(async () => {
    const element = viewer.mount(document.body, {
      size: 99,
      camera: { preset: 'nowhere' },
      records: 'many',
    } as unknown as Viewer.GrooveframeInput);
    const notes = new Promise<string[]>((done) =>
      element.addEventListener('grooveframe:notes', (event) => done(event.detail.issues.map((i) => i.path))),
    );
    await element.ready;
    return notes;
  });
  expect(issues).toEqual(expect.arrayContaining(['size', 'camera.preset', 'records']));
});

test('keeps the fallback and reports an error when the configuration cannot be read', async ({ page }) => {
  await open(page);
  const message = await page.evaluate(
    () =>
      new Promise<string>((done) => {
        document.addEventListener('grooveframe:error', (event) =>
          done((event as CustomEvent<{ error: Error }>).detail.error.message),
        );
        document.body.insertAdjacentHTML(
          'beforeend',
          '<groove-frame src="missing/none.json"><img src="cover.svg" alt="Still picture"></groove-frame>',
        );
      }),
  );
  expect(message).toMatch(/could not be read|not valid JSON/);
  await expect(page.getByAltText('Still picture')).toBeVisible();
});

/** A browser that refuses the first `times` requests for a graphics context. */
const refuse = (page: Page, times: number) =>
  page.addInitScript((times) => {
    let left = times;
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      if (String(args[0]).startsWith('webgl') && left-- > 0) return null;
      return (original as (...all: unknown[]) => unknown).apply(this, args);
    } as typeof original;
  }, times);

test('asks again when the browser refuses a graphics context for a moment', async ({ page }) => {
  await refuse(page, 2);
  const problems = await open(page);
  const result = await page.evaluate(async () => {
    let errors = 0;
    document.addEventListener('grooveframe:error', () => errors++);
    const clips = [{ target: 'yaw', start: 0, duration: 4, from: 0, to: 360, ease: 'linear' }] as const;
    const element = viewer.mount(document.body, {
      animation: { duration: 4, loop: true, clips: [...clips] },
    });
    // A change in the meantime takes over. There is still one picture only, and the animation starts.
    setTimeout(() => element.setAttribute('alt', 'Changed'), 50);
    setTimeout(() => element.setAttribute('packaging', 'gatefold'), 100);
    await element.ready;
    return { errors, playing: element.playing };
  });
  expect(result).toEqual({ errors: 0, playing: true });
  expect(problems).toEqual([]);
  await expect(page.locator('groove-frame .shown canvas')).toHaveCount(1);
});

test('keeps the fallback and says so when the browser cannot draw in 3D', async ({ page }) => {
  await refuse(page, 1000);
  await open(page);
  const message = await page.evaluate(
    () =>
      new Promise<string>((done) => {
        document.addEventListener('grooveframe:error', (event) =>
          done((event as CustomEvent<{ error: Error }>).detail.error.message),
        );
        document.body.insertAdjacentHTML(
          'beforeend',
          '<groove-frame><img src="cover.svg" alt="Still picture"></groove-frame>',
        );
      }),
  );
  expect(message).toMatch(/WebGL 2/);
  await expect(page.getByAltText('Still picture')).toBeVisible();
});

test('shows the product without an image that is missing, damaged or refused', async ({ page }) => {
  await open(page);
  await page.route('**/gone.png', (route) => route.fulfill({ status: 404 }));
  await page.route('**/broken.png', (route) => route.fulfill({ body: 'not an image' }));
  await page.route('https://other.example/**', (route) => route.abort());
  const notes = await page.evaluate(async () => {
    const element = viewer.mount(document.body, {
      artwork: {
        front: { src: '/gone.png' },
        back: { src: '/broken.png' },
        labelA: { src: 'https://other.example/a.png' },
        labelB: { src: 'javascript:alert(1)' },
      },
    });
    const told = new Promise<string[]>((done) =>
      element.addEventListener('grooveframe:notes', (event) =>
        done(event.detail.notes.map((note) => note.message)),
      ),
    );
    await element.ready;
    return told;
  });
  expect(notes).toHaveLength(4);
  const all = notes.join('\n');
  expect(all).toMatch(/answered 404/);
  expect(all).toMatch(/not a PNG/);
  expect(all).toMatch(/CORS/);
  expect(all).toMatch(/not allowed/);
});

test('turns with the keyboard and with a drag, and tells the page', async ({ page }) => {
  await open(page);
  await page.evaluate(
    () => viewer.mount(document.body, { camera: { preset: 'front' } }, { alt: 'Record' }).ready,
  );
  const stage = page.getByRole('group', { name: 'Record' });
  await page.evaluate(() => {
    const seen: number[] = [];
    Object.assign(globalThis, { seen });
    document.addEventListener('grooveframe:view', (event) =>
      seen.push((event as CustomEvent<{ yaw: number }>).detail.yaw),
    );
  });
  const seen = () => page.evaluate(() => (globalThis as unknown as { seen: number[] }).seen);
  await stage.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  expect((await seen()).at(-1)).toBeCloseTo(18);
  await page.keyboard.press('Home');
  expect((await seen()).at(-1)).toBe(0);
  const box = (await stage.boundingBox()) as { x: number; y: number };
  await page.mouse.move(box.x + 30, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, box.y + 40, { steps: 4 });
  await page.mouse.up();
  // The browser hands movements over with the next frame, which can be late on a busy machine.
  await expect.poll(async () => (await seen()).at(-1)).toBeGreaterThan(30);
  await page.getByRole('button', { name: 'Reset view' }).click();
  expect((await seen()).at(-1)).toBe(0);
});

test('leaves most of a small viewer free of buttons', async ({ page }) => {
  await open(page);
  await page.evaluate(
    () =>
      viewer.mount(document.body, { camera: { preset: 'front' } }, { alt: 'Record', controls: 'full' }).ready,
  );
  const viewerBox = page.locator('groove-frame');
  for (const width of [128, 200, 240, 320]) {
    await viewerBox.evaluate((e, w) => (e.style.width = `${w}px`), width);
    const { top, bottom, buttons } = await viewerBox.evaluate((e) => {
      const { top, bottom } = e.getBoundingClientRect();
      const buttons = [...(e.shadowRoot?.querySelectorAll('.bar button') ?? [])].map((b) => {
        const { top, width, height } = b.getBoundingClientRect();
        return { top, width, height };
      });
      return { top, bottom, buttons };
    });
    expect(buttons.length).toBe(7);
    // The smallest size at which a finger still finds a button is 24 pixels.
    for (const b of buttons) expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(24);
    expect((Math.min(...buttons.map((b) => b.top)) - top) / (bottom - top)).toBeGreaterThan(0.55);
  }
});

test('plays, pauses, and stays still when the visitor prefers less motion', async ({ page }) => {
  await open(page);
  const time = () =>
    page.locator('groove-frame').evaluate((e) => (e as Viewer.GrooveframeElement).currentTime);
  const told = () => page.evaluate(() => document.body.dataset['told']);
  await page.evaluate(() => {
    for (const name of ['play', 'pause'])
      document.addEventListener(`grooveframe:${name}`, () => {
        document.body.dataset['told'] = `${document.body.dataset['told'] ?? ''}${name} `;
      });
    document.body.insertAdjacentHTML('beforeend', '<groove-frame animation="turntable"></groove-frame>');
    return (document.querySelector('groove-frame') as Viewer.GrooveframeElement).ready;
  });
  await expect.poll(time).toBeGreaterThan(0.1);
  expect(await told()).toBe('play ');
  await page.getByRole('button', { name: 'Pause animation' }).click();
  expect(await told()).toBe('play pause ');
  const paused = await time();
  await page.waitForTimeout(300);
  expect(await time()).toBe(paused);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.locator('html[data-loaded]').waitFor();
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<groove-frame animation="turntable"></groove-frame>');
    return (document.querySelector('groove-frame') as Viewer.GrooveframeElement).ready;
  });
  await page.waitForTimeout(300);
  expect(await time()).toBe(0);
  await expect(page.getByRole('button', { name: 'Play animation' })).toBeAttached();
});

test('does not stretch the last picture while a new size waits for its own', async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const element = viewer.mount(document.body, {
      packaging: { type: 'none' },
      inner: { type: 'none' },
      records: [{ labelColor: '#ff0000' }],
      camera: { preset: 'front' },
      pose: { yaw: 0, pitch: 0 },
    });
    Object.assign(element.style, { width: '400px', height: '400px' });
    await element.ready;
    // From here on nothing is drawn again, as on a slow computer.
    window.requestAnimationFrame = () => 0;
  });
  const box = page.locator('groove-frame');
  /** Width over height of the red label. */
  const shape = async () => {
    const png = (await box.screenshot()).toString('base64');
    return page.evaluate(async (png) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
      if (!context) throw new Error('no 2D context');
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, image.width, image.height);
      const [xs, ys] = [new Set<number>(), new Set<number>()];
      for (let i = 0; i < data.length; i += 4) {
        if ((data[i] as number) < 120 || (data[i + 1] as number) > 70) continue;
        xs.add((i / 4) % image.width);
        ys.add(Math.floor(i / 4 / image.width));
      }
      return xs.size / ys.size;
    }, png);
  };
  expect(await shape()).toBeCloseTo(1, 1);
  await box.evaluate((e) => (e.style.width = '700px'));
  expect(await shape()).toBeCloseTo(1, 1);
});

test('keeps its view when moved, frees it when removed, and comes back', async ({ page }) => {
  const problems = await open(page);
  const result = await page.evaluate(async () => {
    const element = viewer.mount(document.body, { camera: { preset: 'front' } });
    await element.ready;
    const canvas = element.shadowRoot?.querySelector('canvas');
    document.querySelector('main')?.append(element);
    await new Promise((next) => setTimeout(next, 50));
    const kept = canvas === element.shadowRoot?.querySelector('canvas');
    element.remove();
    await new Promise((next) => setTimeout(next, 50));
    const freed = !element.shadowRoot?.querySelector('canvas');
    document.body.append(element);
    await element.ready;
    return { kept, freed, back: !!element.shadowRoot?.querySelector('.shown canvas') };
  });
  expect(result).toEqual({ kept: true, freed: true, back: true });
  expect(problems).toEqual([]);
});

test('shows several records at once from one graphics context', async ({ page }) => {
  await open(page);
  const contexts = await page.evaluate(async () => {
    let made = 0;
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      if (String(args[0]).startsWith('webgl')) made++;
      return (original as (...all: unknown[]) => unknown).apply(this, args);
    } as typeof original;
    const colors = ['#c02020', '#20a040', '#2040c0', '#d0b020', '#702090', '#101010'];
    const all = colors.map((color) => {
      const element = viewer.mount(
        document.body,
        {
          packaging: { printColor: color },
          camera: { preset: 'front' },
        },
        { loading: 'eager' },
      );
      element.style.width = '160px';
      return element;
    });
    await Promise.all(all.map((element) => element.ready));
    return made;
  });
  expect(contexts).toBe(1);
  await expect(page.locator('groove-frame')).toHaveCount(6);
});

const FRAGILE = {
  'a sealed cover': { film: { enabled: true } },
  // Clear vinyl also draws what lies behind it, in buffers of its own.
  'clear vinyl': {
    packaging: { type: 'none' },
    inner: { type: 'none' },
    records: [{ colors: [{ color: '#d4141c', opacity: 0.4 }] }, {}],
  },
} as const;
for (const [name, scene] of Object.entries(FRAGILE))
  test(`recovers when the browser takes the graphics context away: ${name}`, async ({ page }) => {
    // Without a graphics card every shader is prepared twice here, at 15 to 20 seconds each on a busy machine.
    test.slow();
    await open(page);
    const [before, after] = await page.evaluate(async (scene) => {
      const contexts: WebGL2RenderingContext[] = [];
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
        const context = (original as (...all: unknown[]) => unknown).apply(this, args);
        if (args[0] === 'webgl2' && context) contexts.push(context as WebGL2RenderingContext);
        return context;
      } as typeof original;
      const element = viewer.mount(document.body, {
        artwork: { front: { src: '/cover.svg' } },
        camera: { preset: 'front' },
        ...scene,
      });
      await element.ready;
      const read = async () => {
        const blob = await element.toBlob({ width: 48, height: 48, samples: 2 });
        const canvas = new OffscreenCanvas(48, 48);
        const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
        context.drawImage(await createImageBitmap(blob), 0, 0);
        return [...context.getImageData(0, 0, 48, 48).data];
      };
      const first = await read();
      const lose = contexts[0]?.getExtension('WEBGL_lose_context');
      lose?.loseContext();
      await new Promise((next) => setTimeout(next, 300));
      lose?.restoreContext();
      await new Promise((next) => setTimeout(next, 1500));
      return [first, await read()];
    }, scene);
    const difference = before?.reduce((sum, value, i) => sum + Math.abs(value - (after?.[i] ?? 0)), 0) ?? 0;
    expect(difference / (before?.length ?? 1)).toBeLessThan(2);
  });

test('a shadow fades before the border of a see-through picture, also across tiles', async ({ page }) => {
  test.slow();
  await open(page);
  const result = await page.evaluate(async () => {
    const element = viewer.mount(document.body, {
      packaging: { wear: 0 },
      camera: { preset: 'front' },
      background: { ground: 'floor', shadow: 1 },
    });
    await element.ready;
    const [width, height] = [1600, 400];
    const blob = await element.toBlob({ width, height, samples: 1, transparent: true });
    const context = new OffscreenCanvas(width, height).getContext('2d') as OffscreenCanvasRenderingContext2D;
    context.drawImage(await createImageBitmap(blob), 0, 0);
    const clear = context.getImageData(0, 0, width, height).data;
    const opacity = (x: number, y: number) => clear[(y * width + x) * 4 + 3] ?? 0;
    let [border, seam] = [0, 0];
    for (let y = 0; y < height; y++) {
      border = Math.max(border, opacity(0, y), opacity(width - 1, y));
      seam = Math.max(seam, Math.abs(opacity(1535, y) - opacity(1536, y)));
    }
    for (let x = 0; x < width; x++) border = Math.max(border, opacity(x, height - 1));
    // Straight down from the middle of the sleeve, a little below its foot: floor, and nothing else.
    let foot = height - 1;
    while (foot > 0 && opacity(width / 2, foot) < 250) foot--;
    return { border, seam, floor: opacity(width / 2, foot + 6) };
  });
  expect(result.border).toBeLessThanOrEqual(2);
  expect(result.seam).toBeLessThan(8);
  // The shadow itself is still there.
  expect(result.floor).toBeGreaterThan(30);
  expect(result.floor).toBeLessThan(250);
});

test('exports in several tiles without seams, with and without a background', async ({ page }) => {
  test.slow();
  await open(page);
  const result = await page.evaluate(async () => {
    const element = viewer.mount(document.body, {
      packaging: { printColor: '#3366aa', wear: 0 },
      camera: { preset: 'front' },
      background: { ground: 'none' },
      lighting: { reflections: 0 },
    });
    await element.ready;
    const blob = await element.toBlob({ width: 1700, height: 1600, samples: 1, transparent: true });
    const image = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(1700, 1600);
    const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
    context.drawImage(image, 0, 0);
    // Across the border between two tiles.
    const row = context.getImageData(1530, 800, 12, 1).data;
    let step = 0;
    for (let i = 4; i < row.length; i++) step = Math.max(step, Math.abs((row[i] ?? 0) - (row[i - 4] ?? 0)));
    const corner = context.getImageData(0, 0, 1, 1).data[3];
    const jpeg = await element.toBlob({ width: 80, height: 60, samples: 1, type: 'image/jpeg' });
    let refused = '';
    await element.toBlob({ width: 20000, height: 10 }).catch((error: Error) => {
      refused = error.message;
    });
    return { size: [image.width, image.height], step, corner, type: jpeg.type, refused };
  });
  expect(result.size).toEqual([1700, 1600]);
  expect(result.step).toBeLessThan(6);
  expect(result.corner).toBe(0);
  expect(result.type).toBe('image/jpeg');
  expect(result.refused).toMatch(/limit is 16384/);
});

test('comes to rest: two records do not keep each other drawing', async ({ page }) => {
  await open(page);
  const draws = await page.evaluate(async () => {
    const all = [0, 1].map(() => viewer.mount(document.body, { camera: { preset: 'front' } }));
    await Promise.all(all.map((element) => element.ready));
    let count = 0;
    const original = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      ...args: unknown[]
    ) {
      count++;
      return (original as (...all: unknown[]) => void).apply(this, args);
    } as typeof original;
    // Refining ends after at most 24 frames for each record. On a slow machine they may come seconds apart.
    const end = performance.now() + 40_000;
    for (let last = -1; last !== count && performance.now() < end; ) {
      last = count;
      await new Promise((next) => setTimeout(next, 2500));
    }
    return { count, rested: performance.now() < end };
  });
  expect(draws.rested).toBe(true);
  expect(draws.count).toBeLessThanOrEqual(50);
});

test('gives a new promise for every configuration, and does not leave anyone waiting', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const failure = (promise: Promise<unknown>) =>
      promise.then(
        () => 'none',
        (error: Error) => error.message,
      );
    const element = viewer.mount(document.body, { packaging: { type: 'sleeve' }, seed: 1 });
    const first = await element.ready;
    element.config = { seed: 2 };
    const second = await element.ready;
    element.config = undefined;
    element.setAttribute('src', 'none.json');
    const failed = await failure(element.ready);
    const still = await failure(element.toBlob({ width: 8, height: 8, samples: 1 }));
    element.removeAttribute('src');
    const third = await element.ready;
    const pending = element.ready;
    element.remove();
    await pending;
    const detached = await failure(element.toBlob({ width: 8, height: 8, samples: 1 }));
    return { seeds: [first.seed, second.seed, third.seed], failed, still, detached };
  });
  expect(result.seeds).toEqual([1, 2, 1]);
  expect(result.failed).toMatch(/could not be read|not valid JSON/);
  expect(result.still).toBe(result.failed);
  expect(result.detached).toMatch(/must be on the page/);
});

test('takes a configuration that was set before the element was defined', async ({ page }) => {
  await page.route('**/main.ts', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.goto('/');
  const seed = await page.evaluate(async () => {
    const element = document.createElement('groove-frame');
    element.config = { seed: 21 };
    document.body.append(element);
    // The query keeps this one from being answered by the empty file above.
    const source = '/main.ts?late';
    await import(source);
    return (await element.ready).seed;
  });
  expect(seed).toBe(21);
});

test('says what lies under a point, front to back', async ({ page }) => {
  await open(page);
  const hits = await page.evaluate(async () => {
    const element = viewer.mount(document.querySelector('main') as HTMLElement, {
      camera: { preset: 'front' },
      stickers: [{ x: 60, y: 60, width: 40 }],
      film: { enabled: true },
    });
    element.scrollIntoView();
    await element.ready;
    const { left, top, width, height } = element.getBoundingClientRect();
    const at = (x: number, y: number) => element.partsAt(left + width * x, top + height * y);
    const middle = at(0.5, 0.5);
    // Searches the upper right quarter for the sticker, wherever the framing has put it.
    let sticker: ReturnType<typeof at> = [];
    for (let x = 0.5; x < 1 && !sticker.length; x += 0.02)
      for (let y = 0; y < 0.5 && !sticker.length; y += 0.02)
        if (at(x, y)[0]?.part === 'sticker') sticker = at(x, y);
    return { middle, sticker, outside: at(-1, 0.5), corner: at(0.001, 0.001) };
  });
  expect(hits.middle[0]).toMatchObject({ part: 'print', slot: 'front' });
  expect(Math.abs(hits.middle[0]?.x ?? 99)).toBeLessThan(3);
  expect(hits.middle.some(({ part }) => part === 'vinyl' || part === 'print')).toBe(true);
  const [first, second] = hits.sticker;
  expect(first).toMatchObject({ part: 'sticker', sticker: 0 });
  // The place on the cover is that of the sticker plus the place on the sticker.
  expect(second).toMatchObject({ part: 'print', slot: 'front' });
  expect(second?.x).toBeCloseTo(60 + (first?.x ?? 0), 0);
  expect(second?.y).toBeCloseTo(60 + (first?.y ?? 0), 0);
  expect(hits.outside).toEqual([]);
  expect(hits.corner).toEqual([]);
});

test('a record that lies on a surface casts a round shadow', async ({ page }) => {
  await open(page);
  const around = await page.evaluate(async () => {
    const element = viewer.mount(document.querySelector('main') as HTMLElement, {
      packaging: { type: 'none' },
      inner: { type: 'none' },
      records: [{}],
      camera: { preset: 'front' },
      pose: { zoom: 0.8 },
      background: { ground: 'wall', transparent: true },
    });
    await element.ready;
    const size = 300;
    const image = await createImageBitmap(await element.toBlob({ width: size, height: size, samples: 4 }));
    const context = new OffscreenCanvas(size, size).getContext('2d') as OffscreenCanvasRenderingContext2D;
    context.drawImage(image, 0, 0);
    const alpha = (x: number, y: number) =>
      context.getImageData(Math.round(x), Math.round(y), 1, 1).data[3] ?? 0;
    let radius = 0;
    while (alpha(size / 2 + radius, size / 2) > 250 || radius < 20) radius++;
    // Just outside the disc. A square of the same area would reach a quarter further along the diagonals.
    const at = (degrees: number) => {
      const angle = (degrees * Math.PI) / 180;
      return alpha(size / 2 + Math.cos(angle) * radius * 1.09, size / 2 + Math.sin(angle) * radius * 1.09);
    };
    return { radius, straight: [0, 90, 180, 270].map(at), aslant: [45, 135, 225, 315].map(at) };
  });
  expect(around.radius).toBeGreaterThan(80);
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  expect(Math.abs(mean(around.aslant) - mean(around.straight))).toBeLessThan(4);
});

const FLAT = (color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path fill="${color}" d="M0 0h9v9H0z"/></svg>`;
const show = async (page: Page, config: Viewer.GrooveframeInput) => {
  await open(page);
  await page.evaluate(async (config) => {
    await viewer.mount(document.querySelector('main') as HTMLElement, config).ready;
  }, config);
};
const alone = { packaging: { type: 'none' }, inner: { type: 'none' }, camera: { preset: 'front' } } as const;
const CLEAR = { colors: [{ color: '#ffffff', opacity: 0.05 }] } as const;
/** A place in the grooves, straight above the hole. */
const GROOVES = [0.5, 0.2] as const;

test('shows the print of what lies behind clear vinyl', async ({ page }) => {
  const print = { src: `data:image/svg+xml,${encodeURIComponent(FLAT('#1030d0'))}` };
  await show(page, {
    ...alone,
    records: [CLEAR, { pattern: 'picture' }],
    artwork: { discA: print, discB: print },
  });
  const [r, , b] = await colorAt(page, GROOVES);
  expect(b - r).toBeGreaterThan(50);
});

test('keeps a bright backdrop its colour, beside clear vinyl and through it', async ({ page }) => {
  await show(page, { ...alone, records: [CLEAR], background: { color: '#ff7a00', ground: 'none' } });
  const beside = await colorAt(page, [0.07, 0.07]);
  for (const [i, value] of [0xff, 0x7a, 0x00].entries())
    expect(Math.abs((beside[i] as number) - value)).toBeLessThan(4);
  const [r, , b] = await colorAt(page, GROOVES);
  expect(r - b).toBeGreaterThan(80);
});

test('crops foil together with the cover it belongs to', async ({ page }) => {
  const half =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><path fill="#fff" d="M0 0h1v2H0z"/></svg>';
  await show(page, {
    camera: { preset: 'front' },
    packaging: { foil: `data:image/svg+xml,${encodeURIComponent(half)}`, foilColor: '#ff1010' },
    // Moved by half its width: what was on the left is now on the right.
    artwork: { front: { src: `data:image/svg+xml,${encodeURIComponent(FLAT('#ffffff'))}`, x: 0.5 } },
  });
  const [left, right] = [await colorAt(page, [0.3, 0.5]), await colorAt(page, [0.7, 0.5])];
  expect(right[0] - right[1]).toBeGreaterThan(left[0] - left[1] + 30);
});

test('shows no dark line where a transparent image ends', async ({ page }) => {
  await open(page);
  const apart = await page.evaluate(async () => {
    // White bars on nothing, printed on white: nothing of them may be seen, however small they are shown.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1200;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    context.fillStyle = '#ffffff';
    context.rotate(0.1);
    for (let x = 0; x < 1500; x += 40) context.fillRect(x, -200, 20, 1600);
    const bars = Array.from({ length: 30 }, (_, i) => `<path fill="#fff" d="M${i * 40} 0h20v1200h-20z"/>`);
    const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200">${bars.join('')}</svg>`;
    const sources = [undefined, canvas.toDataURL(), `data:image/svg+xml,${encodeURIComponent(drawing)}`];
    const size = 160;
    const pictures: Uint8ClampedArray[] = [];
    for (const src of sources) {
      const element = viewer.mount(document.querySelector('main') as HTMLElement, {
        packaging: { printColor: '#ffffff', wear: 0 },
        camera: { preset: 'front' },
        lighting: { reflections: 0 },
        ...(src && { artwork: { front: { src, background: '#ffffff' } } }),
      });
      await element.ready;
      const image = await createImageBitmap(await element.toBlob({ width: size, height: size, samples: 4 }));
      const sheet = new OffscreenCanvas(size, size).getContext('2d') as OffscreenCanvasRenderingContext2D;
      sheet.drawImage(image, 0, 0);
      pictures.push(sheet.getImageData(size * 0.3, size * 0.3, size * 0.4, size * 0.4).data);
      element.remove();
    }
    const [plain, ...others] = pictures as [Uint8ClampedArray, ...Uint8ClampedArray[]];
    return others.map((other) =>
      other.reduce((most, v, i) => Math.max(most, Math.abs(v - (plain[i] ?? 0))), 0),
    );
  });
  for (const most of apart) expect(most).toBeLessThan(4);
});

test('a picture disc shows its background where the picture is transparent', async ({ page }) => {
  const half =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><path fill="#d01020" d="M1 0h1v2H1z"/></svg>';
  const print = { src: `data:image/svg+xml,${encodeURIComponent(half)}`, background: '#1040d0' };
  await show(page, {
    ...alone,
    records: [{ pattern: 'picture' }],
    artwork: { discA: print, discB: print },
    lighting: { reflections: 0 },
  });
  const [left, right] = [await colorAt(page, [0.25, 0.5]), await colorAt(page, [0.75, 0.5])];
  expect(left[2] - left[0]).toBeGreaterThan(50);
  expect(right[0] - right[2]).toBeGreaterThan(50);
});

for (const [name, size] of [
  ['only a viewBox', ''],
  ['percentages', 'width="100%" height="100%"'],
  ['one side', 'width="300"'],
  ['a style', 'style="width:200px;height:200px"'],
] as const)
  test(`an SVG fills the cover: ${name}`, async ({ page }) => {
    // Red, with blue in the outer quarters. Drawn too small, the background would show there.
    const cover = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" ${size}><path fill="#d01020" d="M0 0h400v400H0z"/><path fill="#1040d0" d="M0 0h100v400H0zM300 0h100v400H300z"/></svg>`;
    await show(page, {
      camera: { preset: 'front' },
      artwork: { front: { src: `data:image/svg+xml,${encodeURIComponent(cover)}`, background: '#20c040' } },
      lighting: { reflections: 0 },
    });
    for (const x of [0.2, 0.8]) {
      const side = await colorAt(page, [x, 0.5]);
      expect(side[2] - side[0]).toBeGreaterThan(50);
    }
    const inside = await middle(page);
    expect(inside[0] - inside[2]).toBeGreaterThan(50);
  });

test('light on clear vinyl is as bright on a transparent background as on a black one', async ({ page }) => {
  await open(page);
  const [clear, black] = await page.evaluate(
    async (config) => {
      const element = viewer.mount(document.querySelector('main') as HTMLElement, config);
      await element.ready;
      const size = 200;
      const light = async (transparent: boolean) => {
        const blob = await element.toBlob({ width: size, height: size, samples: 4, transparent });
        const sheet = new OffscreenCanvas(size, size).getContext('2d') as OffscreenCanvasRenderingContext2D;
        sheet.fillRect(0, 0, size, size);
        sheet.drawImage(await createImageBitmap(blob), 0, 0);
        const { data } = sheet.getImageData(0, 0, size, size);
        // Only the grooves: the paper label is bright and the same in both.
        const ring: number[] = [];
        for (let y = 0; y < size; y++)
          for (let x = 0; x < size; x++) {
            const away = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / size;
            if (away > 0.2 && away < 0.36) ring.push(data[(y * size + x) * 4 + 1] as number);
          }
        // The mean of the brightest twentieth, so that a single pixel does not decide.
        const top = ring.sort((a, b) => b - a).slice(0, Math.round(ring.length / 20));
        return top.reduce((a, b) => a + b, 0) / top.length;
      };
      return [await light(true), await light(false)] as const;
    },
    {
      ...alone,
      records: [CLEAR],
      background: { color: '#000000', ground: 'none' },
    } as Viewer.GrooveframeInput,
  );
  expect(black).toBeGreaterThan(60);
  expect(clear).toBeGreaterThan(black * 0.8);
});
