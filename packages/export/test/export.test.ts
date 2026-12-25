/** What needs no browser: the order of things around the drawing, with a source that hands over blank pictures. */
import { describe, expect, it } from 'vitest';
import { exportPictures, exportVideo, type FrameSource, videoSupport } from '../src/index.js';

const blank = {
  toBlob: (done: (blob: Blob) => void, type: string) => done(new Blob(['picture'], { type })),
} as unknown as HTMLCanvasElement;
/** Hands over `count` pictures and notes what it was asked for. */
const source = (count: number) => {
  const asked: object[] = [];
  const frames: FrameSource = {
    async *sequence(options) {
      asked.push(options);
      for (let index = 0; index < count; index++)
        yield { canvas: blank, index, count, time: index / options.fps, transparent: false };
    },
  };
  return { frames, asked };
};
const size = { width: 64, height: 64 };

describe('numbered pictures', () => {
  it('are numbered with as many digits as the last one needs, four at least', async () => {
    const zip = await exportPictures(source(3).frames, { ...size, name: 'turn' });
    const names = new TextDecoder('latin1').decode(await zip.arrayBuffer()).match(/turn-\d+\.png/g);
    expect([...new Set(names)]).toEqual(['turn-0001.png', 'turn-0002.png', 'turn-0003.png']);
  });

  it('are not handed over when the work is stopped after the last one', async () => {
    const stop = new AbortController();
    const work = exportPictures(source(2).frames, {
      ...size,
      signal: stop.signal,
      onProgress: (share) => share === 1 && stop.abort(),
    });
    await expect(work).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('get the backdrop as JPEG, whatever the scene says', async () => {
    const { frames, asked } = source(1);
    await exportPictures(frames, { ...size, type: 'image/jpeg' });
    expect(asked).toMatchObject([{ transparent: false, fps: 30 }]);
    await expect(exportPictures(frames, { ...size, type: 'image/jpeg', transparent: true })).rejects.toThrow(
      'no transparency',
    );
  });
});

describe('films', () => {
  it('are refused before anything is drawn when no format could hold them', async () => {
    const { frames, asked } = source(1);
    await expect(exportVideo(frames, { width: 63, height: 64 })).rejects.toThrow('even width and height');
    await expect(exportVideo(frames, { ...size, transparent: true })).rejects.toThrow('no transparency');
    expect(asked).toEqual([]);
    // The question gets the same answer.
    expect(await videoSupport(63, 64)).toEqual({ mp4: false, webm: false, transparent: false });
  });
});
