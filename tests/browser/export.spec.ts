import type * as Film from '@grooveframe/export';
import type * as Viewer from '@grooveframe/viewer';
import { expect, type Page, test } from '@playwright/test';

declare global {
  var film: typeof Film;
}

const open = async (page: Page) => {
  await page.goto('/');
  await page.locator('html[data-loaded]').waitFor();
  await page.evaluate(async () => {
    const element = viewer.mount(
      document.body,
      {
        packaging: { printColor: '#b03a2e', wear: 0 },
        camera: { preset: 'front' },
        background: { ground: 'none', color: '#dcdcd8' },
        animation: {
          duration: 0.5,
          loop: true,
          clips: [{ target: 'yaw', start: 0, duration: 0.5, from: 0, to: 360, ease: 'linear' }],
        },
      },
      { controls: 'none' },
    );
    element.setAttribute('paused', '');
    await element.ready;
  });
};

for (const wanted of ['webm', 'mp4'] as const)
  test(`writes ${wanted} whose frames match the pictures of the viewer`, async ({ page, browserName }) => {
    await open(page);
    const result = await page.evaluate(async (format) => {
      const element = document.querySelector('groove-frame') as Viewer.GrooveframeElement;
      const support = await film.videoSupport(160, 160, 8);
      if (!support[format]) {
        const refused = await film
          .exportVideo(element, { width: 160, height: 160, fps: 8, samples: 1, format })
          .then(
            () => '',
            (error: Error) => error.message,
          );
        return { refused };
      }
      const shares: number[] = [];
      const blob = await film.exportVideo(element, {
        width: 160,
        height: 160,
        fps: 8,
        samples: 2,
        format,
        detail: 'very-high',
        onProgress: (share) => shares.push(share),
      });
      const video = document.createElement('video');
      // WebKit paints a video only while it is on the page.
      document.body.append(video);
      video.muted = true;
      video.src = URL.createObjectURL(blob);
      const loaded = await new Promise<boolean>((done) => {
        video.onloadeddata = () => done(true);
        video.onerror = () => done(false);
      });
      const read = (image: CanvasImageSource) => {
        const canvas = new OffscreenCanvas(160, 160);
        const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
        context.drawImage(image, 0, 0, 160, 160);
        return context.getImageData(0, 0, 160, 160).data;
      };
      const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
        a.reduce((sum, value, i) => sum + Math.abs(value - (b[i] as number)), 0) / a.length;
      const stills: Uint8ClampedArray[] = [];
      const frames: Uint8ClampedArray[] = [];
      // The cover from the front, then edge-on: a wrong order or a wrong moment would show.
      for (const index of [0, 1]) {
        const options = { width: 160, height: 160, samples: 2, time: index / 8 };
        stills.push(read(await createImageBitmap(await element.toBlob(options))));
        // A video shows nothing until it has painted a frame, so seek into the middle of one and wait.
        // The frame before may still be on its way, so ask which moment the painted one belongs to.
        const painted = new Promise<void>((done) => {
          const look = (_: number, { mediaTime }: VideoFrameCallbackMetadata) => {
            // Its start, or in WebKit the place that was asked for.
            if (mediaTime > index / 8 - 0.01 && mediaTime < (index + 1) / 8 - 0.01) done();
            else video.requestVideoFrameCallback(look);
          };
          video.requestVideoFrameCallback(look);
        });
        video.currentTime = (index + 0.5) / 8;
        await painted;
        frames.push(read(video));
      }
      const [front, edge] = stills as [Uint8ClampedArray, Uint8ClampedArray];
      return {
        loaded,
        type: blob.type,
        size: [video.videoWidth, video.videoHeight],
        duration: video.duration,
        differences: frames.map((frame, i) => apart(frame, stills[i] as Uint8ClampedArray)),
        movement: apart(front, edge),
        shares,
        expected: `video/${format}`,
      };
    }, wanted);
    console.log(`${browserName} ${result.expected ? 'writes' : 'does not write'} ${wanted} here`);
    // Chromium brings encoders for WebM everywhere. The rest depends on the build and the machine.
    if (browserName === 'chromium' && wanted === 'webm') expect(result.refused).toBeUndefined();
    if (result.refused !== undefined) {
      // A browser without an encoder says so and names the way out.
      expect(result.refused).toMatch(/cannot write (MP4|WebM).*sequence of pictures/);
      return;
    }
    expect(result.loaded).toBe(true);
    expect(result.type).toBe(result.expected);
    expect(result.size).toEqual([160, 160]);
    expect(result.duration).toBeCloseTo(0.5, 1);
    expect(result.shares).toEqual([0.25, 0.5, 0.75, 1]);
    expect(result.movement).toBeGreaterThan(20);
    for (const difference of result.differences ?? [255]) expect(difference).toBeLessThan(4);
  });

test('writes a see-through film of a see-through scene', async ({ page, browserName }) => {
  await open(page);
  const seen = await page.evaluate(async () => {
    const element = document.querySelector('groove-frame') as Viewer.GrooveframeElement;
    if (!(await film.videoSupport(96, 96, 8)).transparent) return undefined;
    element.config = { ...element.config, background: { transparent: true, ground: 'none' } };
    await element.ready;
    const options = { width: 96, height: 96, fps: 8, samples: 1, format: 'webm' } as const;
    const alpha = async (blob: Blob) => {
      // Track setting AlphaMode with the value 1. Whether a browser also shows it is another matter.
      const marked = new TextDecoder('latin1').decode(await blob.arrayBuffer()).includes('\x53\xc0\x81\x01');
      const video = document.createElement('video');
      // WebKit paints a video only while it is on the page.
      document.body.append(video);
      video.muted = true;
      video.src = URL.createObjectURL(blob);
      const painted = new Promise((done) => video.requestVideoFrameCallback(done));
      await video.play();
      await painted;
      const context = new OffscreenCanvas(96, 96).getContext('2d') as OffscreenCanvasRenderingContext2D;
      context.drawImage(video, 0, 0, 96, 96);
      return { marked, corner: context.getImageData(1, 1, 1, 1).data[3] as number };
    };
    return [
      await alpha(await film.exportVideo(element, options)),
      await alpha(await film.exportVideo(element, { ...options, transparent: false })),
    ];
  });
  if (!seen) {
    expect(browserName).not.toBe('chromium');
    test.skip(true, 'this browser writes no see-through film here');
    return;
  }
  expect(seen.map(({ marked }) => marked)).toEqual([true, false]);
  expect(seen[1]?.corner).toBe(255);
  // Not every browser that writes such a film can show it.
  if (browserName === 'chromium') expect(seen[0]?.corner).toBeLessThan(10);
});

test('writes numbered pictures, stops when asked, and refuses what a format cannot do', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const element = document.querySelector('groove-frame') as Viewer.GrooveframeElement;
    const small = { width: 64, height: 64, samples: 1, fps: 8 } as const;
    const message = (work: Promise<unknown>) =>
      work.then(
        () => '',
        (error: Error) => `${error.name}: ${error.message}`,
      );
    const zip = await film.exportPictures(element, { ...small, transparent: true, name: 'turn' });
    const bytes = new TextDecoder('latin1').decode(await zip.arrayBuffer());
    const stop = new AbortController();
    const stopped = await message(
      film.exportPictures(element, { ...small, signal: stop.signal, onProgress: () => stop.abort() }),
    );
    // The view works on after a stopped export.
    const after = await element.toBlob({ width: 32, height: 32, samples: 1 });
    return {
      type: zip.type,
      names: [...new Set(bytes.match(/turn-\d+\.png/g))],
      pictures: bytes.split('IHDR').length - 1,
      stopped,
      after: after.type,
      clear: await message(film.exportVideo(element, { ...small, transparent: true, format: 'mp4' })),
      odd: await message(film.exportVideo(element, { ...small, width: 63 })),
      jpeg: await message(film.exportPictures(element, { ...small, transparent: true, type: 'image/jpeg' })),
      rate: await message(film.exportPictures(element, { ...small, fps: 0 })),
    };
  });
  expect(result.type).toBe('application/zip');
  expect(result.names).toEqual(['turn-0001.png', 'turn-0002.png', 'turn-0003.png', 'turn-0004.png']);
  expect(result.pictures).toBe(4);
  expect(result.stopped).toMatch(/^AbortError/);
  expect(result.after).toBe('image/png');
  expect(result.clear).toMatch(/MP4 has no transparency/);
  expect(result.odd).toMatch(/even width and height/);
  expect(result.jpeg).toMatch(/JPEG has no transparency/);
  expect(result.rate).toMatch(/RangeError/);
});

test('stops a video when asked, and writes the next one', async ({ page, browserName }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const element = document.querySelector('groove-frame') as Viewer.GrooveframeElement;
    const support = await film.videoSupport(64, 64, 8);
    const format = support.webm ? 'webm' : support.mp4 ? 'mp4' : undefined;
    if (!format) return undefined;
    const options = { width: 64, height: 64, samples: 1, fps: 8, format } as const;
    const stop = new AbortController();
    let pictures = 0;
    const stopped = await film
      .exportVideo(element, {
        ...options,
        signal: stop.signal,
        onProgress: () => {
          pictures++;
          stop.abort();
        },
      })
      .then(
        () => '',
        (error: Error) => error.name,
      );
    const next = await film.exportVideo(element, options);
    return { stopped, pictures, size: next.size, type: next.type, expected: `video/${format}` };
  });
  if (!result) {
    expect(browserName).not.toBe('chromium');
    test.skip(true, 'this browser writes no video here');
    return;
  }
  expect(result.stopped).toBe('AbortError');
  expect(result.pictures).toBe(1);
  expect(result.type).toBe(result.expected);
  expect(result.size).toBeGreaterThan(200);
});

test('motion blur softens what moves and leaves it in its place', async ({ page }) => {
  await open(page);
  const { sharp, blurred } = await page.evaluate(async () => {
    const element = document.querySelector('groove-frame') as Viewer.GrooveframeElement;
    // How far each column of the first picture, the cover from the front, stands out from the backdrop at the edge.
    const first = async (motionBlur: number) => {
      for await (const { canvas } of element.sequence({
        width: 96,
        height: 96,
        fps: 8,
        samples: 24,
        motionBlur,
      })) {
        const copy = new OffscreenCanvas(96, 96);
        const context = copy.getContext('2d') as OffscreenCanvasRenderingContext2D;
        context.drawImage(canvas, 0, 0);
        const row = context.getImageData(0, 48, 96, 1).data;
        const red = Array.from({ length: 96 }, (_, x) => (row[x * 4] as number) - (row[x * 4 + 1] as number));
        const most = Math.max(...red);
        return red.map((value) => value / most);
      }
      throw new Error('no picture');
    };
    return { sharp: await first(0), blurred: await first(1) };
  });
  const partly = (row: number[]) => row.filter((share) => share > 0.1 && share < 0.9).length;
  const middle = (row: number[]) =>
    row.reduce((sum, share, x) => sum + share * x, 0) / row.reduce((sum, share) => sum + share, 0);
  expect(partly(blurred)).toBeGreaterThan(partly(sharp));
  expect(Math.abs(middle(blurred) - middle(sharp))).toBeLessThan(1.5);
});
