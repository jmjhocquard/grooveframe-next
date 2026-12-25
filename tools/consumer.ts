/**
 * Uses the packages the way a stranger would: packs them, installs the packed files in copies of the examples outside
 * this repository, builds each example, opens every page and waits until every record on it is shown.
 *
 *   node tools/consumer.ts [example ...]
 *
 * The window is tiny because the browser draws in software; the pages need no graphics card.
 *
 * Reads the results of `pnpm build`.
 */
import { execFile } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { availableParallelism, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';

const run = promisify(execFile);
const root = resolve(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'grooveframe-consumer-'));
const wanted = process.argv.slice(2);
const examples = ['html', 'typescript', 'react', 'vue', 'svelte', 'astro'].filter(
  (name) => !wanted.length || wanted.includes(name),
);

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};
/** A plain file server: the pages must not need more. */
const serve = (folder: string) =>
  new Promise<{ url: string; close: () => void }>((ready) => {
    const server = createServer((request, response) => {
      const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
      const file = join(folder, path.endsWith('/') ? `${path}index.html` : path);
      if (!file.startsWith(folder) || !existsSync(file)) return response.writeHead(404).end();
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      return response.end(readFileSync(file));
    }).listen(0, '127.0.0.1', () =>
      ready({
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        close: () => {
          server.close();
          server.closeAllConnections();
        },
      }),
    );
  });

const packs = join(work, 'packs');
mkdirSync(packs);
const files: Record<string, string> = {};
for (const name of readdirSync(join(root, 'packages'))) {
  if (!existsSync(join(root, 'packages', name, 'package.json'))) continue;
  const { stdout } = await run('pnpm', ['pack', '--json', '--pack-destination', packs], {
    cwd: join(root, 'packages', name),
  });
  const { filename, files: held } = JSON.parse(stdout) as { filename: string; files: { path: string }[] };
  files[`@grooveframe/${name}`] = `file:${resolve(packs, filename)}`;
  const missing = ['LICENSE', 'package.json'].filter((path) => !held.some((file) => file.path === path));
  if (missing.length) throw new Error(`${name} is packed without ${missing.join(', ')}`);
}

/** Every file that the exports of an installed package name must be there. */
function checkExports(folder: string): void {
  const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const visit = (value: unknown, condition: string): void => {
    if (typeof value === 'object' && value !== null)
      for (const [key, inner] of Object.entries(value)) visit(inner, key);
    else if (typeof value === 'string' && condition !== 'grooveframe-source') {
      const path = value.split('*')[0] as string;
      if (!existsSync(join(folder, path)))
        throw new Error(`${manifest.name} names ${value}, which is not packed`);
    }
  };
  visit(manifest.exports, '');
}

const failures: string[] = [];
const fail = (name: string, error: unknown) => {
  const { message, stdout = '', stderr = '' } = error as Error & { stdout?: string; stderr?: string };
  failures.push(`${name}: ${message}\n${`${stdout}\n${stderr}`.trim().slice(-1500)}`);
  console.log(`FAILED  ${name}`);
};
const started = performance.now();
const clock = () => `${((performance.now() - started) / 1000).toFixed(1)} s`;

/** Copies an example and installs the packed packages in it. */
async function prepare(name: string): Promise<void> {
  const folder = join(work, name);
  cpSync(join(root, 'examples', name), folder, {
    recursive: true,
    filter: (path) => !/node_modules|\/dist$|\/\.astro$/.test(path),
  });
  const artwork = join(root, 'packages/presets/artwork');
  if (name === 'html') {
    cpSync(artwork, join(folder, 'artwork'), { recursive: true });
    cpSync(join(root, 'packages/viewer/standalone'), join(folder, 'grooveframe'), { recursive: true });
    return;
  }
  cpSync(artwork, join(folder, 'public/artwork'), { recursive: true });
  const overrides = Object.entries(files).map(([key, file]) => `  '${key}': '${file}'`);
  writeFileSync(
    join(folder, 'pnpm-workspace.yaml'),
    `overrides:\n${overrides.join('\n')}\nallowBuilds:\n  esbuild: true\n  sharp: false\n`,
  );
  await run('pnpm', ['install', '--prefer-offline'], { cwd: folder });
  const held = join(folder, 'node_modules/@grooveframe');
  for (const each of readdirSync(held)) checkExports(join(held, each));
}

// Installing mostly waits for the network, so it runs side by side. Builds and pages take turns.
const ready = new Set<string>();
await Promise.all(
  examples.map((name) =>
    prepare(name).then(
      () => ready.add(name),
      (error) => fail(name, error),
    ),
  ),
);
console.log(`installed after ${clock()}`);

const browser = await chromium.launch({
  args: (process.env['CHROMIUM_DRAWS_WITH'] ?? '--use-angle=swiftshader --enable-unsafe-swiftshader').split(
    ' ',
  ),
});
for (const name of examples.filter((each) => ready.has(each))) {
  const folder = join(work, name);
  // Whatever serves pages is closed even after a failure; a server left open would keep this script from ending.
  const servers: (() => unknown)[] = [];
  try {
    if (name !== 'html') await run('pnpm', ['build'], { cwd: folder });
    console.log(`${name} built after ${clock()}`);
    const site = name === 'html' ? folder : join(folder, 'dist');
    const { url, close } = await serve(site);
    servers.push(close);
    const pages = readdirSync(site).filter((each) => each.endsWith('.html'));
    const visit = async (address: string, file: string) => {
      const page = await browser.newPage({ viewport: { width: 150, height: 260 }, reducedMotion: 'reduce' });
      page.setDefaultTimeout(120_000);
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
      page.on('response', (response) => {
        if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
      });
      await page.goto(`${address}/${file}`);
      const records = page.locator('groove-frame');
      await records.first().waitFor({ state: 'attached' });
      const count = await records.count();
      for (let i = 0; i < count; i++) {
        await records.nth(i).scrollIntoViewIfNeeded();
        const notes = await records.nth(i).evaluate(async (element) => {
          const record = element as HTMLElement & {
            ready: Promise<void>;
            toBlob(options: object): Promise<Blob>;
          };
          await record.ready;
          const picture = await createImageBitmap(await record.toBlob({ width: 48, height: 48, samples: 1 }));
          const context = new OffscreenCanvas(48, 48).getContext('2d') as OffscreenCanvasRenderingContext2D;
          context.drawImage(picture, 0, 0);
          const colors = new Set<number>();
          const { data } = context.getImageData(0, 0, 48, 48);
          for (let i = 0; i < data.length; i += 4) colors.add(((data[i] ?? 0) << 8) | (data[i + 1] ?? 0));
          return colors.size;
        });
        if (notes < 20) problems.push(`record ${i + 1} shows an empty picture`);
      }
      await page.close();
      if (problems.length) failures.push(`${name}/${file}: ${problems.join('; ')}`);
      console.log(`${problems.length ? 'FAILED' : 'ok'}  ${name}/${file}, ${count} records, ${clock()}`);
    };
    // Two pages at a time at most: the browser draws in software here and already uses several processor cores for each.
    const worker = async () => {
      for (let file = pages.shift(); file; file = pages.shift())
        // One broken page does not keep the others from being tried.
        await visit(url, file).catch((error) => fail(`${name}/${file}`, error));
    };
    await Promise.all(availableParallelism() < 8 ? [worker()] : [worker(), worker()]);
    // The development server picks other files of a package than a build does.
    if (name === 'react') {
      const { createServer: develop } = await import('vite');
      const server = await develop({
        root: folder,
        logLevel: 'error',
        server: { port: 0, host: '127.0.0.1' },
      });
      servers.push(() => server.close());
      await server.listen();
      const [address] = server.resolvedUrls?.local ?? [];
      if (!address) throw new Error('The development server has no address.');
      await visit(address.replace(/\/$/, ''), 'index.html');
    }
  } catch (error) {
    fail(name, error);
  } finally {
    for (const stop of servers) await stop();
  }
}
await browser.close();
if (failures.length) {
  console.error(`\n${failures.join('\n\n')}\n\nThe copies are kept in ${work}`);
  process.exitCode = 1;
} else rmSync(work, { recursive: true });
