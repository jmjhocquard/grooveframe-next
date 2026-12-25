/** What happens when a configuration changes while something is still going on. */
import type * as Viewer from '@grooveframe/viewer';
import { expect, type Page, test } from '@playwright/test';

declare global {
  var viewer: typeof Viewer;
}

const cover = (color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${color}"/></svg>`;

const open = async (page: Page) => {
  await page.goto('/');
  await page.locator('html[data-loaded]').waitFor({ timeout: 15_000 });
};

/** Serves an image that arrives only when the returned function is called. */
async function slow(page: Page, name: string, color: string) {
  let go = () => {};
  const wait = new Promise<void>((done) => {
    go = done;
  });
  await page.route(`**/${name}`, async (route) => {
    await wait;
    await route.fulfill({ contentType: 'image/svg+xml', body: cover(color) });
  });
  return go;
}

/** Colour in the middle of a picture, as red, green, blue. */
const colour = (page: Page) =>
  page.evaluate(async () => {
    const element = document.querySelector('groove-frame') as Viewer.GrooveframeElement;
    const image = await createImageBitmap(await element.toBlob({ width: 32, height: 32, samples: 1 }));
    const context = new OffscreenCanvas(32, 32).getContext('2d') as OffscreenCanvasRenderingContext2D;
    context.drawImage(image, 0, 0);
    return [...context.getImageData(16, 16, 1, 1).data].slice(0, 3) as [number, number, number];
  });

test('a picture waits for the cover, also when something else has changed meanwhile', async ({ page }) => {
  await open(page);
  const go = await slow(page, 'slow.svg', '#1030e0');
  await page.evaluate(() => {
    const config = { camera: { preset: 'front' as const }, artwork: { front: { src: '/slow.svg' } } };
    const element = viewer.mount(document.body, config, { loading: 'eager' });
    setTimeout(() => {
      element.config = { ...config, seed: 5 };
    }, 300);
  });
  await page.waitForTimeout(600);
  const picture = colour(page);
  await page.waitForTimeout(500);
  go();
  const [r, , b] = await picture;
  expect(b).toBeGreaterThan(r + 60);
});

test('a cover left and chosen again while it loads is shown in the end', async ({ page }) => {
  await open(page);
  const go = await slow(page, 'slow.svg', '#1030e0');
  await page.route('**/quick.svg', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: cover('#e02010') }),
  );
  await page.evaluate(async () => {
    const show = (src: string) => ({ camera: { preset: 'front' as const }, artwork: { front: { src } } });
    const element = viewer.mount(document.body, show('/quick.svg'), { loading: 'eager' });
    await element.ready;
    element.config = show('/slow.svg');
    await new Promise((next) => setTimeout(next, 200));
    element.config = show('/quick.svg');
    await element.ready;
    element.config = show('/slow.svg');
    await new Promise((next) => setTimeout(next, 200));
  });
  go();
  const [r, , b] = await colour(page);
  expect(b).toBeGreaterThan(r + 60);
});

test('the fallback stays until the images are there, and an animation waits for them', async ({ page }) => {
  await open(page);
  const go = await slow(page, 'slow.svg', '#1030e0');
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<groove-frame front="slow.svg" animation="turntable" loading="eager"><img src="cover.svg" alt="Cover"></groove-frame>',
    );
  });
  await page.waitForTimeout(1500);
  await expect(page.getByAltText('Cover')).toBeVisible();
  const time = () =>
    page.locator('groove-frame').evaluate((e) => (e as Viewer.GrooveframeElement).currentTime);
  expect(await time()).toBe(0);
  go();
  await page.locator('groove-frame').evaluate((e) => (e as Viewer.GrooveframeElement).ready);
  await expect(page.getByAltText('Cover')).toBeHidden();
  await expect.poll(time).toBeGreaterThan(0);
});

test('another animation starts at its beginning, one that has ended stays there', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const clip = (duration: number, to: number) => ({
      animation: {
        duration,
        loop: false,
        clips: [{ target: 'yaw' as const, start: 0, duration, from: 0, to }],
      },
    });
    const element = viewer.mount(document.body, clip(0.4, 90), { loading: 'eager' });
    const told: string[] = [];
    for (const name of ['play', 'pause'] as const)
      element.addEventListener(`grooveframe:${name}`, () => told.push(name));
    const ended = () =>
      new Promise((next) => element.addEventListener('grooveframe:pause', next, { once: true }));
    const first = ended();
    await element.ready;
    await first;
    const end = element.currentTime;
    // The same animation again, with another seed: it has been seen.
    element.config = { ...clip(0.4, 90), seed: 3 };
    await element.ready;
    const kept = [...told, element.playing, element.currentTime === end];
    const second = ended();
    element.config = clip(0.6, 50);
    await element.ready;
    await second;
    const after = [...told, element.currentTime];
    // What the page decided holds for the next animation too.
    element.pause();
    element.config = clip(5, 10);
    await element.ready;
    return { end, kept, after, playing: element.playing };
  });
  expect(result.end).toBe(0.4);
  expect(result.kept).toEqual(['play', 'pause', false, true]);
  expect(result.after).toEqual(['play', 'pause', 'play', 'pause', 0.6]);
  expect(result.playing).toBe(false);
});

test('notes speak of the configuration that is on show', async ({ page }) => {
  await open(page);
  const told = await page.evaluate(async () => {
    const element = viewer.mount(document.body, { pose: { record: 0.8 } }, { loading: 'eager' });
    const told: number[] = [];
    element.addEventListener('grooveframe:notes', (event) => told.push(event.detail.notes.length));
    await element.ready;
    const before = told.length;
    // A record cannot come out of a sealed sleeve.
    element.config = { pose: { record: 0.8 }, film: { enabled: true } };
    await element.ready;
    const sealed = told.length;
    element.config = { pose: { record: 0.8 } };
    await element.ready;
    return [before, sealed, told.length];
  });
  expect(told).toEqual([0, 1, 1]);
});

test('draws at the size of the element, not of a transform on it', async ({ page }) => {
  await open(page);
  const widths = await page.evaluate(async () => {
    const box = document.createElement('div');
    box.style.transform = 'scale(0.1)';
    document.body.append(box);
    const element = viewer.mount(box, {}, { loading: 'eager' });
    await element.ready;
    const canvas = element.shadowRoot?.querySelector('canvas') as HTMLCanvasElement;
    return [canvas.width, canvas.height, Math.min(devicePixelRatio, 2) * element.offsetWidth];
  });
  expect(widths[2]).toBeGreaterThan(100);
  expect(widths[0]).toBe(widths[2]);
  expect(widths[1]).toBe(widths[2]);
});

test('refuses pictures that would be empty or mixed', async ({ page }) => {
  await open(page);
  const said = await page.evaluate(async () => {
    const element = viewer.mount(document.body, { seed: 1 }, { loading: 'eager' });
    await element.ready;
    const failure = (promise: Promise<unknown>) =>
      promise.then(
        () => 'none',
        (error: Error) => error.message,
      );
    const empty = await failure(element.toBlob({ width: 16, height: 16, samples: 0 }));
    const part = await failure(element.toBlob({ width: 16, height: 16, samples: 2.5 }));
    const mixed = await failure(
      element.toBlob({
        width: 64,
        height: 64,
        samples: 64,
        onProgress: () => {
          element.config = { seed: 2 };
        },
      }),
    );
    return { empty, part, mixed };
  });
  expect(said.empty).toMatch(/at least one sample/);
  expect(said.part).toBe('none');
  expect(said.mixed).toMatch(/changed while/);
});

test('a change does not take the focus from a button, and options left open are left out', async ({
  page,
}) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const element = viewer.mount(document.body, {}, { loading: 'eager', poster: undefined, alt: undefined });
    await element.ready;
    const button = element.shadowRoot?.querySelector('button') as HTMLButtonElement;
    button.focus();
    element.config = { seed: 2 };
    await element.ready;
    return {
      kept: element.shadowRoot?.activeElement === button,
      attributes: element.getAttributeNames(),
    };
  });
  expect(result.kept).toBe(true);
  expect(result.attributes).not.toContain('poster');
  expect(result.attributes).not.toContain('alt');
});

test('attributes go on top of the property too, and an unknown animation is reported', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const element = viewer.mount(document.body, { seed: 4 }, { loading: 'eager', paused: true });
    element.setAttribute('animation', 'turntable');
    element.setAttribute('packaging', 'box');
    const good = await element.ready;
    const told = new Promise<string[]>((done) =>
      element.addEventListener('grooveframe:notes', ({ detail }) =>
        done(detail.issues.map(({ path, message }) => `${path}: ${message}`)),
      ),
    );
    element.setAttribute('animation', 'spin');
    return {
      seed: good.seed,
      type: good.packaging.type,
      clips: good.animation.clips.length,
      issues: await told,
    };
  });
  expect(result).toMatchObject({ seed: 4, type: 'box' });
  expect(result.clips).toBeGreaterThan(0);
  expect(result.issues).toEqual(['animation: there is no ready-made animation "spin"']);
});

test('the time of a loop stays within it, and looking at an animation that has ended does not start it', async ({
  page,
}) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const turn = (loop: boolean) => ({
      animation: {
        duration: 0.4,
        loop,
        clips: [{ target: 'yaw' as const, start: 0, duration: 0.4, from: 0, to: 90 }],
      },
    });
    const element = viewer.mount(document.body, turn(true), { loading: 'eager' });
    await element.ready;
    const times: number[] = [];
    // Until it has begun again at least twice.
    for (let rounds = 0; rounds < 2; ) {
      const before = element.currentTime;
      await new Promise(requestAnimationFrame);
      times.push(element.currentTime);
      if (element.currentTime < before) rounds++;
    }
    const ended = new Promise((next) => element.addEventListener('grooveframe:pause', next, { once: true }));
    element.config = turn(false);
    await ended;
    element.currentTime = 0.1;
    element.config = { ...turn(false), seed: 3 };
    await element.ready;
    return { most: Math.max(...times), playing: element.playing, time: element.currentTime };
  });
  expect(result.most).toBeLessThan(0.4);
  expect(result).toMatchObject({ playing: false, time: 0.1 });
});
