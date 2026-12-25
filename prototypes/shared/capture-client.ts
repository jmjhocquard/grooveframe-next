/** Sends results to tools/capture.ts. Outside a capture run the calls fail quietly and the page still works. */
const post = (path: string, body: BodyInit) =>
  fetch(`/__capture/${path}`, { method: 'POST', body }).catch(() => undefined);

export async function saveCanvas(canvas: HTMLCanvasElement, name: string): Promise<void> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error(`could not encode ${name}`);
  await post(`image?name=${encodeURIComponent(name)}`, blob);
}

/** The query of a capture run. A long one is fetched from the capture server. */
export async function captureQuery(): Promise<URLSearchParams> {
  if (location.search !== '?long') return new URLSearchParams(location.search);
  return new URLSearchParams(await (await fetch('/__capture/query')).text());
}

export const done = (report: Record<string, unknown>) => post('done', JSON.stringify(report));

export function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

/** Runs a capture and reports any failure, including shader errors, instead of saving a wrong image. */
export async function run(work: () => Promise<Record<string, unknown>>): Promise<void> {
  const problems: string[] = [];
  const error = console.error;
  console.error = (...values: unknown[]) => {
    problems.push(values.map(String).join(' '));
    error(...values);
  };
  try {
    const report = await work();
    if (problems.length) throw new Error(problems.join('\n'));
    await done(report);
  } catch (cause) {
    await post('failed', cause instanceof Error ? `${cause.message}\n${cause.stack ?? ''}` : String(cause));
  }
}
