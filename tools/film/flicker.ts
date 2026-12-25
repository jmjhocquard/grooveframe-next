/**
 * Criterion F8: how much a slow turn makes glints flicker. A frame at normal size is compared with the same frame drawn
 * at twice the size and averaged down; whatever differs is noise that would crawl.
 *
 *   node tools/film/flicker.ts <folder at 1200> <folder at 2400> <shot...>
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const [plain = '', fine = '', ...shots] = process.argv.slice(2);
const read = (folder: string, shot: string) =>
  execFileSync(
    'ffmpeg',
    // Averaged in linear light.
    [
      '-v',
      'error',
      '-i',
      join(folder, `${shot}.png`),
      '-vf',
      'format=gbrpf32le,zscale=t=linear:tin=iec61966-2-1,scale=1200:1200:flags=area,format=gray16le',
      '-f',
      'rawvideo',
      '-',
    ],
    { maxBuffer: 1 << 26 },
  );
const load = (folder: string, shot: string) => {
  const raw = read(folder, shot);
  return new Uint16Array(raw.buffer, raw.byteOffset, raw.length / 2);
};
let previous: [Uint16Array, Uint16Array] | undefined;
for (const shot of shots) {
  const [a, b] = [load(plain, shot), load(fine, shot)];
  let error = 0;
  let crawl = 0;
  let motion = 0;
  for (let i = 0; i < a.length; i++) {
    const d = ((a[i] as number) - (b[i] as number)) / 65535;
    error += d * d;
    if (previous) {
      // Change between frames that the reference does not show.
      const pa = ((a[i] as number) - (previous[0][i] as number)) / 65535;
      const pb = ((b[i] as number) - (previous[1][i] as number)) / 65535;
      crawl += (pa - pb) ** 2;
      motion += pb * pb;
    }
  }
  const rms = (v: number) => Math.sqrt(v / a.length).toFixed(4);
  console.log(
    `F8 ${shot}: error ${rms(error)}${previous ? `, crawl ${rms(crawl)} against real change ${rms(motion)}` : ''}`,
  );
  previous = [a, b];
}
