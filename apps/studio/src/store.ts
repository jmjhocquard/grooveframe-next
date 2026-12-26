/** The state of the studio. The document is a chain of immutable values; everything else is about the window. */
import { type Artwork, type GrooveframeConfig, type GrooveframeInput, parseConfig } from '@grooveframe/core';
import { PRESETS, presetConfig } from '@grooveframe/presets';
import { useSyncExternalStore } from 'react';
import { change, endGesture, type History, redo, startHistory, undo } from './document/history.js';
import { Images } from './document/images.js';
import { Library, type ProjectEntry } from './document/library.js';
import { alone, hold, present, type Release } from './document/locks.js';
import { followed, valueAt, withValue } from './document/paths.js';
import {
  assetHash,
  assetsOf,
  hostsOf,
  newProject,
  type Project,
  readProject,
  writeProject,
} from './document/project.js';
import { artPath, type FaceId, nameOf, type Selection, valid } from './document/selection.js';

type Trouble = 'storing' | 'address';

/** The picture that Export would make. The stage takes its shape, so that what it shows is what is saved. */
export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly transparent: boolean;
  /** What is made starts from the scene's own view, however the product was turned on the stage. */
  readonly fixed: boolean;
  readonly words: string;
}

export interface State {
  readonly ready: boolean;
  readonly id: string;
  readonly history: History<Project>;
  /** What the project started from. */
  readonly start: GrooveframeConfig;
  /** The example that greets a first visit is on the stage. */
  readonly welcome: boolean;
  readonly selected: Selection;
  /** Shows the scene's own view although a part is selected. */
  readonly finalView: boolean;
  /** The face lies flat on the stage to be cropped. */
  readonly proof: boolean;
  /** The package is shown open while its settings are on hand. */
  readonly opened: boolean;
  readonly frame: Frame | undefined;
  readonly projects: readonly ProjectEntry[];
  readonly projectsOpen: boolean;
  readonly saving: 'saved' | 'waiting' | 'failed';
  /** Another project is on its way to the stage. */
  readonly busy: boolean;
  /** Said once, and read out. `nr` tells two with the same words apart. `about` names a trouble that can end, and the message with it. */
  readonly message:
    | { readonly nr: number; readonly text: string; readonly bad: boolean; readonly about?: Trouble }
    | undefined;
}

let state: State = {
  ready: false,
  id: '',
  history: startHistory(newProject()),
  start: newProject().config,
  welcome: false,
  selected: 'face:front',
  finalView: true,
  proof: false,
  opened: false,
  frame: undefined,
  projects: [],
  projectsOpen: false,
  saving: 'saved',
  busy: false,
  message: undefined,
};
const listeners = new Set<() => void>();
const set = (part: Partial<State>): void => {
  state = { ...state, ...part };
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getState = (): State => state;
/** `select` must give the same value while nothing it reads has changed. */
export const useStudio = <T>(select: (state: State) => T): T =>
  useSyncExternalStore(subscribe, () => select(state));
export const useConfig = (): GrooveframeConfig => useStudio(({ history }) => history.present.config);

let library: Library;
let images: Images;
export const heldImages = (): Images => images;
/** Where the page finds an image of the document. */
export const addressOf = (address: string | undefined): string | undefined => {
  const hash = address && assetHash(address);
  return hash ? images.get(hash)?.address : address || undefined;
};

const LAST = 'grooveframe-studio-last';
/** The project being opened. Still there at the next visit, it took the page down with it. */
const OPENING = 'grooveframe-studio-opening';
const WAIT = 500;
/** How long a page that is loaded again waits for the one before to let go. */
const RELOAD = 1000;
let timer: ReturnType<typeof setTimeout> | undefined;

let hush: ReturnType<typeof setTimeout> | undefined;
let said = 0;
/** Good news goes by itself. Bad news stays until someone has read it. */
export function say(text: string, bad = false, about?: Trouble): void {
  if (!listened) {
    early = [text, bad];
    return;
  }
  clearTimeout(hush);
  set({ message: { nr: ++said, text, bad, ...(about && { about }) } });
  if (!bad) hush = setTimeout(dismiss, 8000);
}
export const dismiss = (): void => set({ message: undefined });
const settled = (about: Trouble): void => {
  if (state.message?.about === about) dismiss();
};
/** What was said before there was a page to say it on. */
let early: [text: string, bad: boolean] | undefined;
let listened = false;
/** The place for messages is on the page. Only what is put there from now on is read out. */
export function listen(): void {
  listened = true;
  if (early) say(...early);
  early = undefined;
}
const complain = (error: unknown) => say(error instanceof Error ? error.message : String(error), true);

/** The open project while it is being deleted, and until another one has taken its place. Not to be stored again. */
let gone: string | undefined;

/** Stores the project as it is now, and tells whether that worked. */
async function save(): Promise<boolean> {
  clearTimeout(timer);
  timer = undefined;
  const { id, history, start } = state;
  if (id === gone) {
    set({ saving: 'saved' });
    return true;
  }
  try {
    await library.save(id, history.present, start);
  } catch {
    if (state.id === id) set({ saving: 'failed' });
    say(
      'The project could not be saved in this browser. Open the projects at the top and save it as a file.',
      true,
      'storing',
    );
    return false;
  }
  if (state.id === id && state.history.present === history.present) set({ saving: 'saved' });
  settled('storing');
  await listProjects();
  return true;
}
const listProjects = async () => {
  const projects = await library.list().catch(() => undefined);
  if (projects) set({ projects });
};

/** Makes sure that nothing is lost when another project takes the place of this one. */
async function keep(): Promise<boolean> {
  // A change made while the last one is being stored needs a round of its own.
  while (state.ready && state.saving !== 'saved')
    if (!(await save()))
      return confirm(
        `“${state.history.present.title}” could not be saved in this browser. Go on and lose its latest changes?`,
      );
  return true;
}

function commit(history: History<Project>): void {
  if (history === state.history) return;
  const changed = history.present !== state.history.present;
  const selected = valid(state.selected, history.present.config);
  set({ history, selected, ...(changed && { saving: 'waiting' as const }) });
  if (!changed) return;
  clearTimeout(timer);
  timer = setTimeout(save, WAIT);
}

/** Changes the configuration. Calls with the same `gesture` are one step of undo until `finish`. */
export function edit(change_: (config: GrooveframeConfig) => GrooveframeConfig, gesture?: string): void {
  const { present } = state.history;
  const config = change_(present.config);
  if (config !== present.config) commit(change(state.history, { ...present, config }, gesture));
}
export const editValue = (path: string, value: unknown, gesture?: string): void =>
  edit(
    (config) =>
      // Confirming a value that was there already is no step of its own.
      JSON.stringify(valueAt(config, path)) === JSON.stringify(value)
        ? config
        : withValue(config, path, value),
    gesture,
  );
export const finish = (): void => commit(endGesture(state.history));
export const rename = (title: string): void => {
  const { present } = state.history;
  const name = title.trim().slice(0, 120);
  if (name && name !== present.title) commit(change(state.history, { ...present, title: name }));
};
export const undoStep = (): void => commit(undo(state.history));
export const redoStep = (): void => commit(redo(state.history));

export function select(selected: Selection, options: { finalView?: boolean } = {}): void {
  set({ selected, proof: false, opened: false, finalView: options.finalView ?? false });
}
export const endWelcome = (): void => set({ welcome: false });
export const showFinal = (finalView: boolean): void => set({ finalView, proof: false });
export const showOpen = (opened: boolean): void => set({ opened });
export const showFrame = (frame: Frame | undefined): void => set({ frame });
export const showProof = (proof: boolean): void => set({ proof });
/** Closing the dialog while a project is being loaded gives that up. */
export function showProjects(projectsOpen: boolean): void {
  // A deletion goes on to its end: half of one would leave a project on the stage that is stored no more.
  const givenUp = !projectsOpen && state.busy && !deleting;
  if (givenUp) {
    wish++;
    // Whoever changes their mind finds the project free, and not in the hands of what was given up.
    loading?.();
    loading = undefined;
  }
  set({ projectsOpen, ...(givenUp && { busy: false }) });
}

/** The project is on the stage, or it has been found that it cannot be shown. */
export const opened = (): void => {
  if (localStorage.getItem(OPENING) === state.id) localStorage.removeItem(OPENING);
};

let release: Release | undefined;
/** Lets go of the project that is being loaded. */
let loading: Release | undefined;
let deleting = false;

function open(id: string, project: Project, start: GrooveframeConfig, held: Release): void {
  localStorage.setItem(OPENING, id);
  localStorage.setItem(LAST, id);
  sessionStorage.setItem(LAST, id);
  release?.();
  release = held;
  clearTimeout(timer);
  timer = undefined;
  set({
    id,
    history: startHistory(project),
    start,
    welcome: false,
    selected: 'face:front',
    finalView: true,
    proof: false,
    opened: false,
    ready: true,
    saving: 'saved',
    message: undefined,
  });
}

/** Counts the wishes for another project. Loading takes time, and only the last one is fulfilled. */
let wish = 0;
/** Asked right before the stage is taken over: whether that is still wanted, and what was there is safe. */
type Clear = () => Promise<boolean>;
/** Whether nobody has given this up meanwhile. */
type Wanted = () => boolean;

/** Does one thing that puts another project on the stage. */
async function replace(work: (clear: Clear, wanted: Wanted) => Promise<void>): Promise<void> {
  if (state.busy) return;
  const mine = ++wish;
  const wanted = () => mine === wish;
  set({ busy: true });
  try {
    await work(async () => wanted() && (await keep()) && wanted(), wanted);
  } catch (error) {
    if (wanted()) complain(error);
  } finally {
    if (wanted()) set({ busy: false });
  }
}

/** Puts a stored project on the stage. Says no when another window has it, or when it is gone. */
async function load(id: string, clear: Clear, wanted: Wanted, patience = 0): Promise<boolean> {
  // What was given up must not take the project out of the hands of a second try.
  if (!wanted()) return true;
  const held = await hold(id, patience);
  if (!wanted()) {
    held?.();
    return true;
  }
  if (!held) return false;
  loading = held;
  let done = false;
  try {
    const found = await library.load(id);
    if (!found) return false;
    const { project, start } = found;
    localStorage.setItem(OPENING, id);
    const missing = await images.open(project);
    if (!(await clear())) return true;
    open(id, project, start, held);
    done = true;
    if (missing)
      say(`${missing} ${missing === 1 ? 'image is' : 'images are'} missing from this project.`, true);
    return true;
  } finally {
    if (!done) {
      if (localStorage.getItem(OPENING) === id) localStorage.removeItem(OPENING);
      held();
    }
    if (loading === held) loading = undefined;
  }
}

const elsewhere = (id: string) => {
  const title = state.projects.find((each) => each.id === id)?.title;
  return title
    ? `“${title}” is open in another window. Go on there, or close it first.`
    : 'This project is no longer stored in this browser.';
};

export const openProject = (id: string): Promise<void> =>
  replace(async (clear, wanted) => {
    if (id === state.id) return;
    await listProjects();
    if (!(await load(id, clear, wanted))) say(elsewhere(id), true);
  });

/**
 * Images of a scene that has addresses are copied into the project, so that it depends on nothing outside. With `onBad`,
 * those that cannot be used are left out.
 */
async function adopt(
  input: GrooveframeInput,
  which: (address: string) => boolean = () => true,
  onBad?: (error: Error) => void,
): Promise<GrooveframeInput> {
  const names = new Map<string, Promise<string>>();
  const take = (address: string) => {
    let name = names.get(address);
    if (!name) {
      name = fetch(address)
        .then((response) => {
          if (!response.ok) throw new Error(`The server answered ${response.status} for ${address}.`);
          return response.blob();
        })
        .then((blob) => images.add(blob, /^data:/i.test(address) ? 'An image' : address.split('/').at(-1)));
      if (onBad)
        name = name.catch((error: Error) => {
          onBad(error);
          return '';
        });
      names.set(address, name);
    }
    return name;
  };
  const visit = async (value: unknown, key: string): Promise<unknown> => {
    if (typeof value === 'string')
      return ['src', 'foil', 'emboss', 'spotGloss'].includes(key) && value && which(value)
        ? take(value)
        : value;
    if (Array.isArray(value)) return Promise.all(value.map((each) => visit(each, '')));
    if (typeof value === 'object' && value !== null)
      return Object.fromEntries(
        await Promise.all(Object.entries(value).map(async ([name, each]) => [name, await visit(each, name)])),
      );
    return value;
  };
  return (await visit(input, '')) as GrooveframeInput;
}

/** Puts a new project on the stage and stores it. A copy keeps what its original started from. */
async function begin(
  title: string,
  config: GrooveframeInput,
  clear: Clear,
  start?: GrooveframeConfig,
): Promise<boolean> {
  const id = crypto.randomUUID();
  const held = (await hold(id)) ?? (() => {});
  if (!(await clear())) {
    held();
    return false;
  }
  const project = newProject(title, config);
  open(id, project, start ?? project.config, held);
  await save();
  return true;
}

export const startFromPreset = (preset: string, title: string): Promise<void> =>
  replace((clear) =>
    images.taking(async () => {
      await begin(title, await adopt(presetConfig(preset, `${import.meta.env.BASE_URL}artwork/`)), clear);
    }),
  );
export const startEmpty = (): Promise<void> =>
  replace(async (clear) => {
    await begin('Untitled record', {}, clear);
  });
export const duplicateProject = (): Promise<void> =>
  replace(async (clear) => {
    const { history, start } = state;
    const { title, config } = history.present;
    await begin(`${title}, copy`.slice(0, 120), config, clear, start);
  });

/** Deletes images that nothing uses any more, unless another window is open: it may need them for its undo. */
async function sweep(): Promise<void> {
  if (images.adding || !(await alone()) || images.adding) return;
  const kept = [...state.history.past, state.history.present, ...state.history.future];
  await library.sweep(kept.flatMap(({ config }) => assetsOf(config)));
}

export const removeProject = (id: string): Promise<void> =>
  replace(async () => {
    deleting = true;
    try {
      await remove(id);
    } finally {
      deleting = false;
    }
  });

async function remove(id: string): Promise<void> {
  if (id !== state.id) {
    const held = await hold(id);
    if (!held) return say(elsewhere(id), true);
    await library.remove(id).finally(held);
  } else {
    gone = id;
    try {
      await library.remove(id);
    } catch (error) {
      // It is still there, and so is what was changed meanwhile.
      gone = undefined;
      await save();
      throw error;
    }
    set({ saving: 'saved' });
    const wanted = () => state.id === id;
    const clear = async () => wanted();
    let next = false;
    for (const each of await library.list()) {
      next = await load(each.id, clear, wanted);
      if (next) break;
    }
    if (!next) await begin('Untitled record', {}, clear);
  }
  await sweep();
  await listProjects();
}

/** Opens a project file or a bare configuration. */
export const importFile = (file: File): Promise<void> =>
  replace((clear) =>
    images.taking(async () => {
      const { project, assets, issues } = readProject(await file.text(), file.name.replace(/\.[^.]*$/, ''));
      const hosts = hostsOf(project.config);
      if (
        hosts.length &&
        !confirm(
          `This file shows images from ${hosts.join(', ')}. Whoever runs that server can see when you open it. Open the file?`,
        )
      )
        return;
      for (const [hash, data] of Object.entries(assets)) {
        const name = await images.add(await (await fetch(data)).blob(), `An image in ${file.name}`);
        if (name !== `asset:${hash}`)
          throw new Error('An image in this file does not match its name. The file is damaged.');
      }
      // Images written into the configuration itself are stored like any other. Those at an address stay there.
      const bad: Error[] = [];
      const config = await adopt(
        project.config,
        (address) => /^data:/i.test(address),
        (error) => bad.push(error),
      );
      const missing = await images.open({ ...project, config: newProject('', config).config });
      if (!(await begin(project.title, config, clear)) || state.saving === 'failed') return;
      if (missing)
        say(`${missing} ${missing === 1 ? 'image is' : 'images are'} missing from this file.`, true);
      else if (bad.length)
        say(
          `Opened without ${bad.length === 1 ? 'an image' : `${bad.length} images`}. ${(bad[0] as Error).message}`,
          true,
        );
      else if (issues.length)
        say(
          `Opened. ${issues.length} ${issues.length === 1 ? 'value was' : 'values were'} repaired: ${issues[0]?.path} ${issues[0]?.message}.`,
        );
      else say('Opened.');
    }),
  );

/** Everything about the project in one file. `missing` counts images that could not be read. */
export async function projectFile(): Promise<{ blob: Blob; missing: number }> {
  const { present } = state.history;
  const file = await writeProject(present, (hash) => images.data(hash));
  return {
    blob: new Blob([JSON.stringify(file)], { type: 'application/json' }),
    missing: assetsOf(present.config).filter((hash) => !file.assets[hash]).length,
  };
}

function put(path: string, address: string): void {
  if (!/(^|\.)artwork\.\w+$/.test(path)) {
    editValue(path, address);
    return;
  }
  edit((config) => {
    const before = valueAt(config, path) as Artwork | null;
    const { artwork } = parseConfig({
      artwork: { front: { background: before?.background ?? '#ffffff', src: address } },
    }).config;
    return withValue(config, path, artwork.front);
  });
}

/** Puts an image on a surface or anywhere else that takes one. Tells whether it is there now. */
export async function importImage(file: Blob & { name?: string }, path: string): Promise<boolean> {
  const { id, history } = state;
  const refuse = (why: string) => {
    say(`${file.name ?? 'The image'} was not used, because ${why} meanwhile.`, true);
    return false;
  };
  return images.taking(async () => {
    try {
      const name = await images.add(file, file.name);
      if (state.id !== id) return refuse('another project was opened');
      const place = followed(path, history.present.config, state.history.present.config);
      if (!place) return refuse('its place was removed');
      put(place, name);
      return true;
    } catch (error) {
      complain(error);
      return false;
    }
  });
}

/** Uses an image where it is, at a public address. */
export function importAddress(address: string, path: string): boolean {
  const url = URL.parse(address.trim());
  if (!url || !/^https?:$/.test(url.protocol)) {
    say('Write the full address of the image, starting with https.', true, 'address');
    return false;
  }
  settled('address');
  // The same image again would only lose its cropping.
  const { config } = state.history.present;
  if (valueAt(config, path) !== url.href && valueAt(config, `${path}.src`) !== url.href) put(path, url.href);
  return true;
}

/** An image dropped on a face goes there. */
export async function dropOn(file: File, face: FaceId, finalView: boolean): Promise<void> {
  const { config } = state.history.present;
  if (!(await importImage(file, artPath(config, face)))) return;
  // Selecting what is selected would leave the cropping.
  if (state.selected !== `face:${face}`) select(`face:${face}`, { finalView });
  say(`Put on: ${nameOf(`face:${face}`, state.history.present.config)}.`);
}

export async function boot(): Promise<void> {
  try {
    library = await Library.open();
  } catch {
    throw new Error('This browser does not let the studio store anything. Private windows often forbid it.');
  }
  images = new Images(library);
  images.onMeasured = () => set({});
  present();
  const projects = await library.list();
  set({ projects });
  // With several windows, each goes on with its own.
  const last = sessionStorage.getItem(LAST) ?? localStorage.getItem(LAST);
  const opening = projects.find((each) => each.id === localStorage.getItem(OPENING));
  addEventListener('pagehide', () => localStorage.removeItem(OPENING));
  // A project that another window is opening at this moment has not taken anything down.
  const free = opening && (await hold(opening.id, RELOAD));
  free?.();
  const stuck = free ? opening : undefined;
  const usable = projects.filter((each) => each !== stuck);
  const first = usable.find((each) => each.id === last);
  let taken: ProjectEntry | undefined;
  // A link from elsewhere can ask for a scene. Asked once: loading the page again shows what was made of it.
  const address = new URL(location.href);
  const scene = PRESETS.find(({ id }) => id === address.searchParams.get('scene'));
  if (address.searchParams.has('scene')) {
    address.searchParams.delete('scene');
    window.history.replaceState(window.history.state, '', address);
  }
  if (scene) await startFromPreset(scene.id, scene.title);
  if (!state.ready)
    await replace(async (clear, wanted) => {
      for (const each of first ? [first, ...usable.filter((other) => other !== first)] : usable) {
        if (await load(each.id, clear, wanted, each === first ? RELOAD : 0)) return;
        if (each === first) taken = each;
      }
    });
  if (!state.ready) await startFromPreset('splatter', 'Signal Garden');
  if (!state.ready) await startEmpty();
  // A first visit begins with an example, so the page says what it is.
  else if (!projects.length) set({ welcome: true });
  if (stuck)
    say(
      `“${stuck.title}” stopped the studio last time, so it was not opened. It is still in the project list.`,
      true,
    );
  else if (taken)
    say(
      `“${taken.title}” is open in another window, so this one shows “${state.history.present.title}”.`,
      true,
    );
  // Leaving within the half second before a save must not lose it.
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && state.saving !== 'saved') void save();
  });
  addEventListener('beforeunload', (event) => {
    if (state.saving === 'failed') event.preventDefault();
  });
  // What earlier visits left behind.
  void sweep().catch(() => {});
}
