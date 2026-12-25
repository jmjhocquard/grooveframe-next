import { useEffect, useRef } from 'react';
import { Areas, Bar, Welcome } from './bar.js';
import { resetPart } from './document/reset.js';
import { type FaceId, faceId, nameOf, type Selection } from './document/selection.js';
import { useKeptFocus } from './focus.js';
import { PackageMap } from './map.js';
import { Messages } from './messages.js';
import { ExportPanel } from './panels/export.js';
import { FacePanel } from './panels/face.js';
import { MotionPanel } from './panels/motion.js';
import { FilmPanel, InnerPanel, RecordPanel, SleevePanel } from './panels/parts.js';
import { LightPanel, ViewPanel } from './panels/scene.js';
import { StickerPanel, StickersPanel } from './panels/stickers.js';
import { Projects } from './projects.js';
import { Proof } from './proof.js';
import { Stage, stageElement } from './stage.js';
import {
  dropOn,
  edit,
  getState,
  importFile,
  importImage,
  listen,
  redoStep,
  select,
  undoStep,
  useConfig,
  useStudio,
} from './store.js';
import { Timeline } from './timeline.js';

function Settings({ heading }: { heading: React.RefObject<HTMLHeadingElement | null> }) {
  const selected = useStudio((state) => state.selected);
  const [kind, which = ''] = selected.split(':');
  const config = useConfig();
  const start = useStudio((state) => state.start);
  const title = nameOf(selected, config);
  const index = Number(which);
  return (
    <section className="settings" aria-labelledby="settings-title">
      <h2 id="settings-title" ref={heading} tabIndex={-1}>
        {title}
        {kind === 'sticker' && (
          <button type="button" className="plain" onClick={() => select('stickers')}>
            All stickers
          </button>
        )}
      </h2>
      {/* The key makes half-typed values belong to one part only. */}
      <div key={selected} className="panel">
        {kind === 'face' && <FacePanel face={selected.slice(5) as FaceId} />}
        {kind === 'sleeve' && <SleevePanel />}
        {kind === 'inner' && <InnerPanel />}
        {kind === 'record' && <RecordPanel index={index} />}
        {kind === 'film' && <FilmPanel />}
        {kind === 'stickers' && <StickersPanel />}
        {kind === 'sticker' && <StickerPanel index={index} />}
        {kind === 'light' && <LightPanel />}
        {kind === 'view' && <ViewPanel />}
        {kind === 'motion' && <MotionPanel />}
        {kind === 'export' && <ExportPanel />}
        {resetPart(config, selected, start) !== config && (
          <button
            type="button"
            className="wide reset"
            onClick={() => edit((c) => resetPart(c, selected, start))}
          >
            {kind === 'face' ? 'Reset the placing' : 'Reset these settings'}
          </button>
        )}
      </div>
    </section>
  );
}

const typing = (target: EventTarget | null) =>
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'color'].includes(target.type));

/** Where a dropped image belongs: the face in the map or on the product under it, or else the one that is selected. */
function placeAt({ target, clientX, clientY }: React.DragEvent): Selection {
  const { selected, history } = getState();
  const named = (target as Element).closest<HTMLElement>('[data-face]')?.dataset['face'];
  if (named) return `face:${named as FaceId}`;
  if ((target as Element).closest('groove-frame'))
    for (const hit of stageElement().partsAt(clientX, clientY)) {
      const { records } = history.present.config;
      if (hit.part === 'sticker') return `sticker:${hit.sticker}`;
      if (hit.part === 'print') return `face:${faceId(hit.slot, hit.record)}`;
      if (hit.part === 'vinyl' && records[hit.record]?.pattern === 'picture')
        return `face:${faceId(hit.side === 'A' ? 'discA' : 'discB', hit.record)}`;
      break;
    }
  return /^(face|sticker):/.test(selected) ? selected : 'face:front';
}

export function App() {
  const title = useStudio(({ history }) => history.present.title);
  const selected = useStudio((state) => state.selected);
  const proof = useStudio((state) => state.proof);
  const open = useStudio((state) => state.projectsOpen);
  const moves = useStudio(({ history: { present } }) => {
    const { duration, clips } = present.config.animation;
    return duration > 0 && clips.length > 0;
  });
  // A picture can show any moment of a movement, so the playhead stays at hand while saving. The clips are of no use there.
  const dock = selected === 'motion' || (selected === 'export' && moves);
  const heading = useRef<HTMLHeadingElement>(null);
  useKeptFocus(heading);
  useEffect(listen, []);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      // A field that is being typed in has an undo of its own.
      if (!(event.ctrlKey || event.metaKey) || event.altKey || typing(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === 'z') (event.shiftKey ? redoStep : undoStep)();
      else if (key === 'y') redoStep();
      else return;
      event.preventDefault();
    };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  }, []);
  useEffect(() => {
    document.title = `${title} · Grooveframe Studio`;
  }, [title]);
  const drop = (event: React.DragEvent) => {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (!file) return;
    if (/json$/i.test(file.type) || /\.json$/i.test(file.name)) return void importFile(file);
    const place = placeAt(event);
    const [kind, which] = place.split(':');
    if (kind === 'sticker') void importImage(file, `stickers.${which}.src`);
    else void dropOn(file, place.slice(5) as FaceId, getState().finalView);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: dropping is an extra; every place has a button for it
    <div
      className={['light', 'view', 'motion', 'export'].includes(selected) ? 'studio scene' : 'studio'}
      onDragOver={(event) => event.preventDefault()}
      onDrop={drop}
    >
      <Bar />
      <Areas />
      <Welcome />
      <div className="column">
        <PackageMap />
        <Settings heading={heading} />
      </div>
      <main>
        <Stage />
        {proof && selected.startsWith('face:') && <Proof key={selected} face={selected.slice(5) as FaceId} />}
      </main>
      {dock && <Timeline key={selected} slim={selected === 'export'} />}
      {/* The open dialog shows them itself: nothing behind it can be read or pressed. */}
      <Messages quiet={open} />
      {open && <Projects />}
    </div>
  );
}
