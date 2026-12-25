/**
 * Renders the pictures that are part of the repository, with our own engine on the real GPU:
 *
 *   node tools/preset-pictures.ts [thumbnails] [scenes] [share] [guide] [readme] [movie] [studio]
 *
 * - thumbnails: the small pictures by which the studio offers its presets
 * - scenes: the start page before the live records are there, see-through like those
 * - share: the picture of a link to the site
 * - guide: what the words for patterns, finishes, lights and views stand for
 * - readme: six scenes on one sheet
 * - movie: a record that comes out of its sleeve and goes back, for the README; needs ffmpeg
 * - studio: the studio with a record selected, for the README; the only picture drawn by a browser without the GPU
 *
 * Run it again whenever a preset or a material changes. Without a name it makes all of them.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { GALLERY, WIDE } from '../apps/site/gallery.ts';

interface Picture {
  readonly file: string;
  readonly preset: string;
  readonly config?: object;
  readonly width: number;
  readonly height: number;
  readonly samples: number;
  /** Place on a sheet of three columns and two rows, for pictures that share a file. */
  readonly tile?: readonly [column: number, row: number];
}
// The list is read from source, like everywhere in this repository.
const vite = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false },
});
const { PRESETS } = (await vite.ssrLoadModule(resolve('packages/presets/src/index.ts'))) as {
  PRESETS: readonly { id: string }[];
};
const { createAnimation } = (await vite.ssrLoadModule(resolve('packages/core/src/index.ts'))) as {
  createAnimation: (name: string, scene: object) => object;
};
await vite.close();

const square = (size: number, samples: number) => ({ width: size, height: size, samples });
const SETS: Readonly<Record<string, readonly Picture[]>> = {
  thumbnails: PRESETS.map(({ id }) => ({
    file: `apps/studio/public/presets/${id}.webp`,
    preset: id,
    ...square(360, 64),
  })),
  scenes: [
    ...PRESETS.map(({ id }) => ({
      file: `apps/site/pictures/${id}.webp`,
      preset: id,
      config: { background: { transparent: true } },
      ...square(1200, 64),
    })),
    ...WIDE.map((id) => ({
      file: `apps/site/pictures/${id}-wide.webp`,
      preset: id,
      config: { background: { transparent: true } },
      width: 2000,
      height: 1100,
      samples: 64,
    })),
  ],
  share: [
    { file: 'apps/site/pictures/share.jpg', preset: 'splatter', width: 1200, height: 630, samples: 64 },
  ],
  guide: Object.values(GALLERY).flatMap((group) =>
    group.map(({ name, preset, config }) => ({
      file: `apps/site/pictures/guide/${name}.webp`,
      preset,
      config,
      ...square(320, 64),
    })),
  ),
  readme: ['splatter', 'sealed', 'uncoated', 'foil', 'picture-disc', 'single'].map((preset, i) => ({
    file: 'docs/pictures/records.webp',
    preset,
    tile: [i % 3, Math.floor(i / 3)] as const,
    ...square(560, 64),
  })),
};
const wanted = process.argv.slice(2);
const unknown = wanted.filter((name) => !['movie', 'studio'].includes(name) && !(name in SETS));
if (unknown.length)
  throw new Error(
    `There is no set ${unknown.join(', ')}. There are: ${Object.keys(SETS).join(', ')}, movie, studio.`,
  );
const pictures = (wanted.length ? wanted : Object.keys(SETS)).flatMap((name) => SETS[name] ?? []);

const folder = mkdtempSync(join(tmpdir(), 'grooveframe-presets-'));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  // A few at a time: one run of the browser may take two minutes. Each lot is stored before the next one starts, so that a
  // failure costs one lot and not all of them.
  for (let from = 0; from < pictures.length; from += 10) {
    const lot = pictures.slice(from, from + 10);
    const shots = lot.map(({ file: _, tile: __, ...shot }, i) => ({ ...shot, name: String(from + i) }));
    execFileSync(
      'node',
      ['tools/capture.ts', 'product/', folder, `shots=${encodeURIComponent(JSON.stringify(shots))}`],
      { stdio: 'inherit' },
    );
    for (const [i, { file, tile }] of lot.entries()) {
      const png = readFileSync(join(folder, `${from + i}.png`)).toString('base64');
      const type = file.endsWith('.jpg') ? 'image/jpeg' : 'image/webp';
      const data = await page.evaluate(
        async ([data, type, file, tile]) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const [column, row] = tile ?? [0, 0];
          let canvas = document.getElementById(file) as HTMLCanvasElement | null;
          if (!canvas) {
            // A sheet stays on the page until its last picture is on it.
            if (!tile) document.body.replaceChildren();
            canvas = document.createElement('canvas');
            canvas.id = file;
            canvas.width = image.width * (tile ? 3 : 1);
            canvas.height = image.height * (tile ? 2 : 1);
            document.body.append(canvas);
          }
          canvas.getContext('2d')?.drawImage(image, column * image.width, row * image.height);
          return canvas.toDataURL(type, 0.86).split(',')[1] as string;
        },
        [png, type, file, tile] as const,
      );
      // A sheet is stored once it is complete, or the release would take a half-finished one.
      if (tile && pictures[from + i + 1]?.file === file) continue;
      mkdirSync(dirname(resolve(file)), { recursive: true });
      writeFileSync(resolve(file), Buffer.from(data, 'base64'));
    }
    console.log(`${from + lot.length} of ${pictures.length} stored`);
  }
} finally {
  await browser.close();
  rmSync(folder, { recursive: true, force: true });
}

if (!wanted.length || wanted.includes('movie')) {
  // Every moment is a still with several samples, so the edges are as clean as in the pictures.
  const [rate, seconds] = [12, 9];
  const frames = mkdtempSync(join(tmpdir(), 'grooveframe-movie-'));
  try {
    const shots = [
      {
        name: 'reveal',
        preset: 'splatter',
        config: { animation: createAnimation('reveal', { camera: { preset: 'partly-out' } }) },
        width: 640,
        height: 356,
        samples: 16,
        film: { rate, seconds },
      },
    ];
    const query = `shots=${encodeURIComponent(JSON.stringify(shots))}`;
    execFileSync('node', ['tools/capture.ts', 'product/', frames, query], { stdio: 'inherit' });
    execFileSync('ffmpeg', [
      ...['-v', 'error', '-y', '-framerate', String(rate), '-i', join(frames, 'reveal-%03d.png')],
      // Every frame whole: "libwebp_anim" stores differences, which leave stripes in the shadows behind the record.
      ...['-c:v', 'libwebp', '-quality', '70', '-compression_level', '6'],
      ...['-loop', '0', resolve('docs/pictures/reveal.webp')],
    ]);
    console.log('movie stored');
  } finally {
    rmSync(frames, { recursive: true, force: true });
  }
}

if (!wanted.length || wanted.includes('studio')) {
  const server = await createServer({
    root: resolve('apps/studio'),
    logLevel: 'error',
    server: { hmr: false },
  });
  await server.listen(Number(process.env['CAPTURE_PORT'] ?? 0));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(server.resolvedUrls?.local[0] as string);
    await page.locator('groove-frame[data-shown]').waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Close the welcome' }).click();
    await page.getByRole('navigation').getByRole('button', { name: 'Record', exact: true }).click();
    // The view glides to the record, and then the picture becomes finer for as long as nothing moves.
    await page.waitForTimeout(8000);
    const png = (await page.screenshot()).toString('base64');
    const data = await page.evaluate(async (png) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.width, image.height];
      canvas.getContext('2d')?.drawImage(image, 0, 0);
      return canvas.toDataURL('image/webp', 0.9).split(',')[1] as string;
    }, png);
    writeFileSync(resolve('docs/pictures/studio.webp'), Buffer.from(data, 'base64'));
    console.log('studio stored');
  } finally {
    await browser.close();
    await server.close();
  }
}
