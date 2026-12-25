/**
 * Renders a page in Chrome on the real GPU and saves the images it posts back.
 *
 *   node tools/capture.ts <page> <output folder> [query]
 *
 * The page calls the helpers in prototypes/shared/capture-client.ts. Every run writes run.json with the GPU name, so
 * a software-rendered image can never pass for a real one. Under WSL this uses Chrome on the Windows host, because
 * browsers inside WSL only render in software. Set CAPTURE_BROWSER to use another Chrome or Chromium,
 * and CAPTURE_PORT when port 4397 is taken.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { basename, join, resolve } from 'node:path';
import { createServer, defaultClientConditions } from 'vite';

const [page = '', folder = '', query = ''] = process.argv.slice(2);
if (!page || !folder) {
  console.error('usage: node tools/capture.ts <page> <output folder> [query]');
  process.exit(2);
}
const port = Number(process.env['CAPTURE_PORT'] ?? 4397);
const output = resolve(folder);
mkdirSync(output, { recursive: true });

const windowsChrome = '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe';
const browser = process.env['CAPTURE_BROWSER'] ?? windowsChrome;
const onWindows = browser.startsWith('/mnt/c/');
const profileName = `grooveframe-capture-${process.pid}`;
const powershell = '/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe';
const windows = (command: string) =>
  execFileSync(powershell, ['-NoProfile', '-Command', command], { cwd: '/mnt/c' }).toString().trim();

const body = (request: IncomingMessage) =>
  new Promise<Buffer>((done, fail) => {
    const parts: Buffer[] = [];
    request.on('data', (part: Buffer) => parts.push(part));
    request.on('end', () => done(Buffer.concat(parts)));
    request.on('error', fail);
  });

let finish: (failure?: string) => void = () => {};
const finished = new Promise<string | undefined>((done) => {
  finish = done;
});

const server = await createServer({
  root: resolve('prototypes'),
  logLevel: 'warn',
  resolve: { conditions: ['grooveframe-source', ...defaultClientConditions] },
  server: {
    port,
    strictPort: true,
    host: 'localhost',
    hmr: false,
    watch: null,
    fs: { allow: [resolve('.')] },
  },
  plugins: [
    {
      name: 'capture',
      configureServer(vite) {
        vite.middlewares.use('/__capture', async (request, response) => {
          const url = new URL(request.url ?? '/', 'http://localhost');
          const data = await body(request).catch(() => undefined);
          // A picture that never arrived spoils the run. Once the run has ended, a cut connection is the browser closing.
          if (!data) return finish(`the browser broke off ${url.pathname}${url.search}`);
          const name = basename(url.searchParams.get('name') ?? 'image.png');
          if (url.pathname === '/query') {
            response.end(query);
            return;
          }
          if (url.pathname === '/image') {
            writeFileSync(join(output, name), data);
          } else if (url.pathname === '/done') {
            const run = JSON.parse(data.toString()) as Record<string, unknown>;
            writeFileSync(join(output, 'run.json'), `${JSON.stringify({ page, query, ...run }, null, 2)}\n`);
            console.log(JSON.stringify(run));
            finish();
          } else {
            finish(data.toString());
          }
          response.end('ok');
        });
      },
    },
  ],
});
await server.listen();

const profile = onWindows ? `${windows('$env:TEMP')}\\${profileName}` : join('/tmp', profileName);
if (!existsSync(browser)) throw new Error(`no browser at ${browser}`);
const child = spawn(
  browser,
  [
    '--headless=new',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--disable-extensions',
    '--window-size=1600,1200',
    '--force-device-scale-factor=1',
    // Lets the page use precise timer queries and keeps it rendering at full speed while hidden.
    '--disable-background-timer-throttling',
    // Windows limits the length of a command line, so the page fetches a long query itself.
    `http://localhost:${port}/${page}?${query.length > 4000 ? 'long' : query}`,
  ],
  { stdio: 'ignore' },
);
const timer = setTimeout(() => finish('timed out after 120 s'), 120_000);
const failure = await finished;
clearTimeout(timer);

// Ending the launcher does not end Windows Chrome, so close exactly the processes that use our own profile.
if (onWindows) {
  windows(
    `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | ? { $_.CommandLine -match '${profileName}' } | ` +
      `% { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; ` +
      // Windows releases the profile's files a moment after its processes end.
      `foreach ($i in 1..8) { if (-not (Test-Path "${profile}")) { break }; Start-Sleep -Milliseconds 400; ` +
      `Remove-Item -Recurse -Force -ErrorAction SilentlyContinue "${profile}" }; exit 0`,
  );
}
child.kill();
await server.close();
if (failure) {
  console.error(failure);
  process.exit(1);
}
process.exit(0);
