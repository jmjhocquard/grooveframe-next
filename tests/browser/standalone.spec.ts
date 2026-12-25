/** The built stand-alone files, used the way a foreign site uses them: from another origin, without a build step. */
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { embedUrl } from '@grooveframe/viewer/embed';
import { expect, test } from '@playwright/test';

const FOLDER = join(import.meta.dirname, '../../packages/viewer/standalone');
const COVER = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="#1428c8"/></svg>')}`;
const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.txt': 'text/plain',
};

const listen = (server: Server) =>
  new Promise<string>((done) =>
    server.listen(0, 'localhost', () => done(`http://localhost:${(server.address() as AddressInfo).port}`)),
  );
let files: Server;
let site: Server;
let cdn = '';
let shop = '';
let page$ = '';

test.beforeAll(async () => {
  files = createServer(async (request, response) => {
    const path = normalize(new URL(request.url ?? '/', 'http://x').pathname);
    try {
      const body = await readFile(join(FOLDER, path));
      response.writeHead(200, {
        'content-type': TYPES[extname(path)] ?? 'application/octet-stream',
        'access-control-allow-origin': '*',
      });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  site = createServer((_, response) => {
    response.writeHead(200, { 'content-type': 'text/html' }).end(page$);
  });
  [cdn, shop] = await Promise.all([listen(files), listen(site)]);
});
test.afterAll(() => {
  files.close();
  site.close();
});

test('stand-alone: one script tag from another origin is enough', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page$ = `<!doctype html><html lang="en"><title>Shop</title><style>groove-frame{width:128px}</style>
    <script type="module" src="${cdn}/grooveframe.js"></script>
    <groove-frame front="${COVER}" camera="front" alt="Blue cover"></groove-frame>`;
  await page.goto(shop);
  await page.evaluate(async () => {
    await customElements.whenDefined('groove-frame');
    await (document.querySelector('groove-frame') as HTMLElement & { ready: Promise<unknown> }).ready;
  });
  await expect(page.getByRole('group', { name: 'Blue cover' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('stand-alone: the iframe page shows a configuration and talks to the page around it', async ({
  page,
}) => {
  const address = embedUrl(
    {
      seed: 5,
      packaging: { printColor: '#1428c8' },
      animation: { duration: 4, clips: [{ target: 'yaw', to: 90 }] },
    },
    { page: `${cdn}/embed.html`, alt: 'Ünïcode record' },
  );
  page$ = `<!doctype html><html lang="en"><title>Shop</title>
    <script>const said = []; addEventListener('message', (e) => said.push(e.data));</script>
    <iframe title="Record" width="200" height="200" src="${address.replaceAll('&', '&amp;')}"></iframe>`;
  await page.goto(shop);
  const said = () => page.evaluate('said.map((m) => m.grooveframe)') as Promise<string[]>;
  await expect.poll(said, { timeout: 30_000 }).toContain('ready');
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('group', { name: 'Ünïcode record' })).toBeVisible();
  await page.evaluate(
    `document.querySelector('iframe').contentWindow.postMessage({ grooveframe: 'pause' }, '*')`,
  );
  await expect.poll(said).toContain('pause');
  await page.evaluate(
    `document.querySelector('iframe').contentWindow.postMessage({ grooveframe: 'config', config: { seed: 6 } }, '*')`,
  );
  await expect.poll(async () => (await said()).filter((type) => type === 'ready').length).toBe(2);
});

test('stand-alone: a damaged address is explained', async ({ page }) => {
  await page.goto(`${cdn}/embed.html#not-a-configuration`);
  await expect(page.getByRole('alert')).toHaveText('The configuration in this address is damaged.');
});

test('stand-alone: the iframe page does not pass on what a server said', async ({ page }) => {
  page$ = `<!doctype html><html lang="en"><title>Shop</title>
    <script>const said = []; addEventListener('message', (e) => said.push(e.data));</script>
    <iframe title="Record" src="${cdn}/embed.html?src=nowhere.json"></iframe>`;
  await page.goto(shop);
  await expect
    .poll(() => page.evaluate('said.find((m) => m.grooveframe === "error")?.message'))
    .toBe('The configuration cannot be shown.');
  await expect(page.frameLocator('iframe').getByRole('alert')).toContainText('404');
});
