import type { SequenceFrame, SequenceOptions } from '@grooveframe/renderer';
import type { VideoCodec } from 'mediabunny';

export type { SequenceFrame, SequenceOptions } from '@grooveframe/renderer';

/** Anything that draws an animation picture by picture: a `<groove-frame>` element, or the engine's `ProductView`. */
export interface FrameSource {
  sequence(options: SequenceOptions): AsyncGenerator<SequenceFrame, void, undefined>;
}

export type VideoFormat = 'mp4' | 'webm';

export interface FilmOptions extends Omit<SequenceOptions, 'fps'> {
  /** Pictures per second. 30 by default. */
  readonly fps?: number;
  /** From 0 to 1, with the number of finished pictures and of all of them. */
  readonly onProgress?: (share: number, done: number, count: number) => void;
}

export interface VideoOptions extends FilmOptions {
  readonly format?: VideoFormat;
  /** How much detail to keep. The file grows with it. */
  readonly detail?: 'medium' | 'high' | 'very-high';
}

export interface VideoSupport {
  /** H.264 in MP4 can be written at this size. */
  readonly mp4: boolean;
  /** VP9, VP8 or AV1 in WebM can be written at this size. */
  readonly webm: boolean;
  /** WebM with a transparent background can be written at this size. */
  readonly transparent: boolean;
}

const CODECS: Record<VideoFormat, VideoCodec[]> = { mp4: ['avc'], webm: ['vp9', 'av1', 'vp8'] };

type Muxer = typeof import('mediabunny');

const codecFor = async (
  { getFirstEncodableVideoCodec, Quality }: Muxer,
  format: VideoFormat,
  size: { width: number; height: number },
  fps: number,
  transparent: boolean,
  detail: NonNullable<VideoOptions['detail']> = 'high',
) =>
  getFirstEncodableVideoCodec(transparent ? ['vp9'] : CODECS[format], {
    ...size,
    frameRate: fps,
    quality: new Quality(detail),
  });

/** What this browser can write at a size. Browsers differ, and so do their answers for large pictures. */
export async function videoSupport(width: number, height: number, fps = 30): Promise<VideoSupport> {
  // `exportVideo` refuses these for every format.
  if (width % 2 || height % 2) return { mp4: false, webm: false, transparent: false };
  const muxer = await import('mediabunny');
  const size = { width, height };
  const [mp4, webm, transparent] = await Promise.all([
    codecFor(muxer, 'mp4', size, fps, false),
    codecFor(muxer, 'webm', size, fps, false),
    codecFor(muxer, 'webm', size, fps, true),
  ]);
  return { mp4: mp4 !== null, webm: webm !== null, transparent: transparent !== null };
}

/**
 * Writes an animation as a video file. Every picture is drawn at its exact moment and none is dropped, however slow the
 * machine. Fails, instead of changing format or size, when the browser cannot write what was asked for.
 */
export async function exportVideo(source: FrameSource, options: VideoOptions): Promise<Blob> {
  const { format = 'mp4', detail = 'high', fps = 30, onProgress, ...rest } = options;
  const { width, height, signal } = rest;
  // Left out, it follows the scene, as for pictures. MP4 has none, so there the backdrop is drawn.
  const transparent = rest.transparent ?? (format === 'mp4' ? false : undefined);
  if (transparent && format === 'mp4')
    throw new Error('MP4 has no transparency. Use WebM, or a sequence of PNG pictures.');
  if (width % 2 || height % 2)
    throw new RangeError(`Video needs an even width and height, not ${width} by ${height}.`);
  signal?.throwIfAborted();
  const muxer = await import('mediabunny');
  const choose = async (clear: boolean) => {
    const codec = await codecFor(muxer, format, { width, height }, fps, clear, detail);
    if (codec) return codec;
    throw new Error(
      `This browser cannot write ${clear ? 'transparent ' : ''}${format === 'mp4' ? 'MP4' : 'WebM'} at ${width} by ${height}. A sequence of pictures needs no video encoder.`,
    );
  };
  const early = await choose(transparent ?? false);
  const target = new muxer.BufferTarget();
  const output = new muxer.Output({
    format: format === 'mp4' ? new muxer.Mp4OutputFormat() : new muxer.WebMOutputFormat(),
    target,
  });
  let track: InstanceType<Muxer['CanvasSource']> | undefined;
  try {
    const asked = { ...rest, fps, ...(transparent === undefined ? {} : { transparent }) };
    for await (const { canvas, index, count, time, transparent: clear } of source.sequence(asked)) {
      if (!track) {
        track = new muxer.CanvasSource(canvas, {
          codec: clear && !transparent ? await choose(true) : early,
          quality: new muxer.Quality(detail),
          alpha: clear ? 'keep' : 'discard',
        });
        output.addVideoTrack(track, { frameRate: fps });
        await output.start();
      }
      await track.add(time, 1 / fps);
      onProgress?.((index + 1) / count, index + 1, count);
    }
    signal?.throwIfAborted();
    await output.finalize();
    signal?.throwIfAborted();
  } catch (error) {
    if (output.state !== 'canceled' && output.state !== 'finalized') await output.cancel();
    throw error;
  }
  if (!target.buffer) throw new Error('The video could not be written.');
  return new Blob([target.buffer], { type: format === 'mp4' ? 'video/mp4' : 'video/webm' });
}

export interface PicturesOptions extends FilmOptions {
  readonly type?: 'image/png' | 'image/jpeg' | 'image/webp';
  /** 0 to 1, for JPEG and WebP. */
  readonly quality?: number;
  /** Start of every file name. */
  readonly name?: string;
}

const ENDING = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as const;

/**
 * Writes an animation as numbered pictures in a ZIP file, for turntable viewers and video editors. All of them are held in
 * memory until the file is complete; for very many large ones, take them from `sequence` one by one.
 */
export async function exportPictures(source: FrameSource, options: PicturesOptions): Promise<Blob> {
  const { type = 'image/png', quality = 0.95, name = 'frame', fps = 30, onProgress, ...rest } = options;
  if (type === 'image/jpeg' && rest.transparent)
    throw new Error('JPEG has no transparency. Use PNG or WebP.');
  const { downloadZip } = await import('client-zip');
  const files: { name: string; input: Blob }[] = [];
  // JPEG must not fall back to the transparency of the scene itself: it would turn black.
  const { signal } = rest;
  const asked = type === 'image/jpeg' ? { ...rest, transparent: false } : rest;
  for await (const { canvas, index, count } of source.sequence({ ...asked, fps })) {
    const picture = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
    if (!picture) throw new Error('A picture could not be encoded.');
    if (picture.type !== type) throw new Error(`This browser cannot write ${type}. PNG always works.`);
    const digits = Math.max(String(count).length, 4);
    files.push({
      name: `${name}-${String(index + 1).padStart(digits, '0')}.${ENDING[type]}`,
      input: picture,
    });
    onProgress?.((index + 1) / count, index + 1, count);
  }
  signal?.throwIfAborted();
  const zip = await downloadZip(
    files.map(({ name, input }) => ({ name, input: input.stream(), size: input.size })),
  ).blob();
  signal?.throwIfAborted();
  return new Blob([zip], { type: 'application/zip' });
}
