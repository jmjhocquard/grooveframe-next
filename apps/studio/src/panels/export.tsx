/** Pictures, videos, code for web pages and the project as a file. Nothing here changes the document. */
import { exportPictures, exportVideo, type VideoSupport, videoSupport } from '@grooveframe/export';
import { embedUrl } from '@grooveframe/viewer/embed';
import { downloadZip } from 'client-zip';
import { type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useState } from 'react';
import { Group, Switch } from '../controls.js';
import { elementCode, fileNames, frameCode, publicConfig } from '../document/embed.js';
import { download, fileName, saveProjectFile } from '../files.js';
import { stageElement } from '../stage.js';
import { getState, heldImages, say, select, showFrame, useConfig, useStudio } from '../store.js';

function Pick<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="row">
      <span className="mark" />
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={(event) =>
          onChange(options.find(([each]) => String(each) === event.target.value)?.[0] ?? value)
        }
      >
        {options.map(([each, name]) => (
          <option key={each} value={each}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}
function Check({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="row">
      <span className="mark" />
      <label htmlFor={id}>{label}</label>
      <Switch id={id} on={value} disabled={disabled ?? false} onChange={onChange} />
    </div>
  );
}

const SHAPES = [
  ['1:1', 'Square'],
  ['4:5', 'Portrait 4 : 5'],
  ['9:16', 'Upright 9 : 16'],
  ['3:2', 'Landscape 3 : 2'],
  ['16:9', 'Wide 16 : 9'],
] as const;
const KINDS = [
  ['picture', 'Picture'],
  ['video', 'Video'],
  ['website', 'Website'],
  ['project', 'Project file'],
] as const;
type Kind = (typeof KINDS)[number][0];
/** Stays as it was while other parts are looked at. */
let lastKind: Kind = 'picture';

/** Pictures averaged into one. More of them smooth fine lines and grain further. */
const QUALITIES = [
  [8, 'Draft'],
  [48, 'Good'],
  [160, 'Best'],
] as const;
type Shape = (typeof SHAPES)[number][0];
/** Even numbers, because video needs them. */
const measure = (shape: Shape, longest: number) => {
  const [w, h] = shape.split(':').map(Number) as [number, number];
  const scale = longest / Math.max(w, h);
  return { width: Math.round((w * scale) / 2) * 2, height: Math.round((h * scale) / 2) * 2 };
};

/** Runs one job at a time, with progress and a way to stop it. */
function useJob() {
  const [job, setJob] = useState<{ share: number; stop: AbortController }>();
  const run = async (
    what: string,
    work: (signal: AbortSignal, progress: (share: number) => void) => Promise<void>,
  ) => {
    // The button stays pressable while it works, because a disabled one would lose the focus.
    if (job) return;
    say(`Saving the ${what.toLowerCase()}.`);
    const stop = new AbortController();
    setJob({ share: 0, stop });
    try {
      await work(stop.signal, (share) => setJob({ share, stop }));
      say(`${what} saved.`);
    } catch (error) {
      if (!stop.signal.aborted) say(error instanceof Error ? error.message : String(error), true);
      else say('Stopped.');
    } finally {
      setJob(undefined);
    }
  };
  // Leaving this panel ends what it was doing.
  useEffect(() => () => job?.stop.abort(), [job?.stop]);
  return { job, run };
}

export function ExportPanel() {
  const config = useConfig();
  const title = useStudio(({ history }) => history.present.title);
  const { job, run } = useJob();
  const [kind, setKind] = useState<Kind>(lastKind);
  const kinds = useId();
  const [shape, setShape] = useState<Shape>('1:1');
  const [longest, setLongest] = useState(2048);
  const [type, setType] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');
  const [samples, setSamples] = useState<(typeof QUALITIES)[number][0]>(48);
  const [clear, setClear] = useState(config.background.transparent);
  const [filmSize, setFilmSize] = useState(1080);
  const [filmClear, setFilmClear] = useState(config.background.transparent);
  const [filmType, setFilmType] = useState<'mp4' | 'webm' | 'pictures'>('mp4');
  const [fps, setFps] = useState(30);
  const [support, setSupport] = useState<VideoSupport>();
  const name = fileName(title);
  const size = measure(shape, longest);
  const film = measure(shape, filmSize);
  const { duration, loop, clips } = config.animation;
  const moves = duration > 0 && clips.length > 0;
  const count = Math.max(Math.round(duration * fps), 1) + (loop ? 0 : 1);
  const { width, height } = film;
  useEffect(() => {
    let current = true;
    videoSupport(width, height, fps).then(
      (found) => current && setSupport(found),
      () => current && setSupport({ mp4: false, webm: false, transparent: false }),
    );
    return () => {
      current = false;
    };
  }, [width, height, fps]);
  const making = kind === 'picture' ? size : kind === 'video' && moves ? film : undefined;
  const through = kind === 'picture' ? clear && type !== 'image/jpeg' : filmClear && filmType !== 'mp4';
  const [across, down] = [making?.width, making?.height];
  const busy = Boolean(job);
  // The stage takes the shape of what will be made. While that is being made it stays as it is, because a picture is given up
  // when the scene changes under it.
  useLayoutEffect(() => {
    if (busy) return;
    showFrame(
      across && down
        ? {
            width: across,
            height: down,
            transparent: through,
            fixed: kind === 'video',
            words:
              kind === 'video'
                ? 'The frame is what the video shows. It starts from the view of the scene.'
                : 'The frame is what the picture shows. Turn the product as you like.',
          }
        : undefined,
    );
  }, [across, down, through, kind, busy]);
  useLayoutEffect(() => () => showFrame(undefined), []);
  const possible =
    filmType === 'pictures' ||
    (filmType === 'mp4' ? support?.mp4 : filmClear ? support?.transparent : support?.webm);

  const picture = () =>
    run('Picture', async (signal, onProgress) => {
      const blob = await stageElement().toBlob({
        ...size,
        type,
        samples,
        transparent: type !== 'image/jpeg' && clear,
        signal,
        onProgress,
      });
      download(blob, `${name}.${{ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[type]}`);
    });
  const movie = () =>
    run('Video', async (signal, onProgress) => {
      const shared = { ...film, fps, signal, onProgress, transparent: filmClear && filmType !== 'mp4' };
      if (filmType === 'pictures')
        download(await exportPictures(stageElement(), { ...shared, name }), `${name}-pictures.zip`);
      else
        download(await exportVideo(stageElement(), { ...shared, format: filmType }), `${name}.${filmType}`);
    });

  let progress: ReactNode;
  if (job)
    progress = (
      <div className="job">
        <progress value={job.share} aria-label="Progress" />
        <button type="button" onClick={() => job.stop.abort()}>
          Stop
        </button>
      </div>
    );
  return (
    <>
      <fieldset className="choice kinds">
        <legend className="hidden">What to export</legend>
        <div style={{ '--columns': 4 } as React.CSSProperties}>
          {KINDS.map(([each, name]) => (
            <label key={each}>
              <input
                type="radio"
                name={kinds}
                checked={kind === each}
                onChange={() => {
                  lastKind = each;
                  setKind(each);
                }}
              />
              <span>{name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {progress}
      {kind === 'picture' && (
        <Group title="Picture" quiet>
          {/* First, because everything below has a sensible value already, and so that it is in view on every screen. */}
          <button type="button" className="wide strong" aria-disabled={Boolean(job)} onClick={picture}>
            Save picture, {size.width} × {size.height}
          </button>
          {moves && <p className="hint">It shows the moment under the playhead.</p>}
          <Pick label="Shape" value={shape} options={SHAPES} onChange={setShape} />
          <Pick
            label="Longest side"
            value={longest}
            options={[512, 1024, 2048, 3000, 4096, 6000, 8192].map((v) => [v, `${v} px`] as const)}
            onChange={setLongest}
          />
          <Pick
            label="Format"
            value={type}
            options={
              [
                ['image/png', 'PNG'],
                ['image/jpeg', 'JPEG'],
                ['image/webp', 'WebP'],
              ] as const
            }
            onChange={setType}
          />
          <Pick label="Rendering" value={samples} options={QUALITIES} onChange={setSamples} />
          <Check
            label="Transparent"
            value={clear && type !== 'image/jpeg'}
            disabled={type === 'image/jpeg'}
            onChange={setClear}
          />
        </Group>
      )}
      {kind === 'video' && (
        <Group title="Video" quiet>
          {moves ? (
            <>
              <button
                type="button"
                className="wide strong"
                disabled={!possible}
                aria-disabled={Boolean(job)}
                onClick={movie}
              >
                {filmType === 'pictures' ? `Save ${count} pictures` : `Save video, ${duration.toFixed(1)} s`}
              </button>
              <p className="hint" aria-live="polite">
                {support &&
                  !possible &&
                  `This browser cannot write ${filmType === 'mp4' ? 'MP4' : 'WebM'} at this size${filmType === 'webm' && support.webm ? ' with transparency' : ''}. Pictures in a ZIP need no video encoder.`}
              </p>
              <Pick label="Shape" value={shape} options={SHAPES} onChange={setShape} />
              <Pick
                label="Longest side"
                value={filmSize}
                options={[720, 1080, 1440, 1920, 2160, 3840].map((v) => [v, `${v} px`] as const)}
                onChange={setFilmSize}
              />
              <Pick
                label="Format"
                value={filmType}
                options={
                  [
                    ['mp4', 'MP4'],
                    ['webm', 'WebM'],
                    ['pictures', 'Pictures in a ZIP'],
                  ] as const
                }
                onChange={setFilmType}
              />
              <Pick
                label="Frame rate"
                value={fps}
                options={[24, 25, 30, 50, 60].map((v) => [v, `${v} a second`] as const)}
                onChange={setFps}
              />
              <Check
                label="Transparent"
                value={filmClear && filmType !== 'mp4'}
                disabled={filmType === 'mp4'}
                onChange={setFilmClear}
              />
            </>
          ) : (
            <>
              <p className="hint">Nothing moves in this scene yet.</p>
              <button
                type="button"
                className="wide strong"
                onClick={() => select('motion', { finalView: true })}
              >
                Choose a movement
              </button>
            </>
          )}
        </Group>
      )}
      {kind === 'website' && <WebPage alt={title} />}
      {kind === 'project' && (
        <Group title="Project file" quiet>
          <button type="button" className="wide strong" onClick={() => void saveProjectFile()}>
            Save project file
          </button>
          <p className="hint">It holds everything, images included. Open it again under Projects.</p>
        </Group>
      )}
    </>
  );
}

/** Where the viewer of this release line is online. */
const PUBLIC_VIEWER = `${import.meta.env.VITE_SITE}v1`;
const FULL = /^https?:\/\/[^/]/i;

function WebPage({ alt }: { alt: string }) {
  const config = useConfig();
  const folderId = useId();
  const scriptId = useId();
  const formId = useId();
  const problemId = useId();
  const [advanced, setAdvanced] = useState(false);
  const [folder, setFolder] = useState('artwork');
  const [host, setHost] = useState('');
  const [form, setForm] = useState<'element' | 'iframe' | 'json'>('element');
  const names = useMemo(() => fileNames(config, (hash) => heldImages().get(hash)), [config]);
  const shown = useMemo(
    () => publicConfig(config, folder.trim() || 'artwork', names),
    [config, folder, names],
  );
  const viewer = (host.trim() || PUBLIC_VIEWER).replace(/\/$/, '');
  let code = '';
  let problem = '';
  if (form === 'element') code = elementCode(shown, alt, `${viewer}/grooveframe.js`);
  else if (form === 'json') code = JSON.stringify(shown, null, 2);
  else if (!FULL.test(folder.trim()) && names.size)
    problem = 'First say where your images are: the full address of the folder, starting with https.';
  else if (!FULL.test(viewer))
    problem = 'The viewer needs its full address too, starting with https. It is under Advanced.';
  else
    try {
      code = frameCode(embedUrl(shown, { page: `${viewer}/embed.html`, alt }), alt);
    } catch (error) {
      problem = (error as Error).message;
    }
  const pack = async () => {
    const files = [
      { name: 'record.json', input: JSON.stringify(publicConfig(config, 'artwork', names), null, 2) },
    ] as { name: string; input: string | Blob }[];
    let missing = 0;
    for (const [hash, name] of names) {
      const blob = await heldImages().blob(hash);
      if (blob) files.push({ name: `artwork/${name}`, input: blob });
      else missing++;
    }
    download(await downloadZip(files).blob(), `${fileName(getState().history.present.title)}-web.zip`);
    if (missing)
      say(
        `${missing} ${missing === 1 ? 'image could not be read and is' : 'images could not be read and are'} not in the file.`,
        true,
      );
  };
  const copy = () =>
    navigator.clipboard.writeText(code).then(
      () => say(`${form === 'json' ? 'Configuration' : 'Code'} copied.`),
      () => say('The browser did not allow copying. Select the text and copy it by hand.', true),
    );
  return (
    <Group title="Website code" quiet>
      <button
        type="button"
        className="wide strong"
        disabled={Boolean(problem)}
        aria-describedby={problemId}
        onClick={copy}
      >
        {form === 'json' ? 'Copy configuration' : 'Copy code'}
      </button>
      <p id={problemId} className="hint bad" aria-live="polite">
        {problem}
      </p>
      {!problem && names.size > 0 && (
        <p className="hint">It works once your images are online too: save them below and upload them.</p>
      )}
      <div className="asked">
        <label htmlFor={formId}>Where will you use it?</label>
        <select
          id={formId}
          value={form}
          aria-describedby={`${formId}-hint`}
          onChange={(event) => setForm(event.target.value as typeof form)}
        >
          <option value="element">On a web page of my own</option>
          <option value="iframe">In a site builder or a shop</option>
          <option value="json">In a program (configuration only)</option>
        </select>
        <p id={`${formId}-hint`} className="hint">
          {
            {
              element: 'Paste the code into the page, where the record is to appear.',
              iframe:
                'Paste the code into a block for HTML or embedded content. The images have to be online already.',
              json: 'For developers: the settings alone, without the lines that show them.',
            }[form]
          }
        </p>
      </div>
      {names.size > 0 && (
        <div className="asked">
          <label htmlFor={folderId}>Folder with your images</label>
          <input
            id={folderId}
            type="url"
            value={folder}
            placeholder={form === 'iframe' ? 'https://' : 'artwork'}
            aria-describedby={`${folderId}-hint`}
            onChange={(event) => setFolder(event.target.value)}
          />
          <p id={`${folderId}-hint`} className="hint">
            Save the images, upload them to your website, and say where they lie.
          </p>
        </div>
      )}
      <button type="button" className="wide" onClick={pack}>
        {names.size
          ? `Save configuration and ${names.size} ${names.size === 1 ? 'image' : 'images'}`
          : 'Save configuration'}
      </button>
      {!problem && (
        <div className="code">
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a box that scrolls must be reachable to be scrolled */}
          <pre tabIndex={0}>
            <code>{code}</code>
          </pre>
        </div>
      )}
      {form !== 'json' && (
        <details open={advanced} onToggle={(event) => setAdvanced(event.currentTarget.open)}>
          <summary>Advanced</summary>
          <div className="asked">
            <label htmlFor={scriptId}>Address of the viewer</label>
            <input
              id={scriptId}
              type="url"
              value={host}
              placeholder={PUBLIC_VIEWER}
              aria-describedby={`${scriptId}-hint`}
              onChange={(event) => setHost(event.target.value)}
            />
            <p id={`${scriptId}-hint`} className="hint">
              Leave it empty for the public viewer, or name the folder where you host its files.
            </p>
          </div>
        </details>
      )}
    </Group>
  );
}
