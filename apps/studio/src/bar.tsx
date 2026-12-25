/** What is always at hand, whatever is selected: projects, undo and redo, and the areas that are no part of the package. */
import { nameOf, type Selection } from './document/selection.js';
import { endWelcome, redoStep, select, showProjects, undoStep, useConfig, useStudio } from './store.js';

const AREAS: readonly Selection[] = ['light', 'view', 'motion', 'export'];

export function Bar() {
  const title = useStudio(({ history }) => history.present.title);
  const canUndo = useStudio(({ history }) => history.past.length > 0);
  const canRedo = useStudio(({ history }) => history.future.length > 0);
  const saving = useStudio((state) => state.saving);
  return (
    <header className="top">
      <p className="brand">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="16" r="15" />
          <circle cx="16" cy="16" r="5" />
        </svg>
        <span>Grooveframe Studio</span>
      </p>
      <button type="button" className="open" aria-haspopup="dialog" onClick={() => showProjects(true)}>
        Projects
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
        </svg>
      </button>
      <h1 title={title}>{title}</h1>
      <span className="saving" aria-live="polite">
        {saving === 'failed' ? 'Not saved' : ''}
      </span>
      <button type="button" className="icon" aria-label="Undo" disabled={!canUndo} onClick={undoStep}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M7 4 3 8l4 4M3 8h9a5 5 0 0 1 0 9H8" />
        </svg>
      </button>
      <button type="button" className="icon" aria-label="Redo" disabled={!canRedo} onClick={redoStep}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="m13 4 4 4-4 4M17 8H8a5 5 0 0 0 0 9h4" />
        </svg>
      </button>
    </header>
  );
}

/** The way to light, view, movement and files. It has a place of its own on every screen, so that nothing pushes it out of sight. */
export function Areas() {
  const config = useConfig();
  const selected = useStudio((state) => state.selected);
  return (
    <nav className="areas" aria-label="Scene">
      <ul>
        {AREAS.map((area) => (
          <li key={area}>
            <button
              type="button"
              className={area}
              aria-current={selected === area ? 'true' : undefined}
              onClick={() => select(area, { finalView: true })}
            >
              {nameOf(area, config)}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** At the first visit something is on the stage already. This says what it is, and how to begin with something else. */
export function Welcome() {
  const welcome = useStudio((state) => state.welcome);
  if (!welcome) return null;
  return (
    <aside className="welcome" aria-label="Welcome">
      <p>
        <span className="long">
          Welcome to Grooveframe Studio. This record is an example: click any part of it to change it.
        </span>
        <span className="short">Grooveframe Studio. Tap the example to change it.</span>
      </p>
      <button type="button" className="plain" onClick={() => showProjects(true)}>
        Start your own
      </button>
      <button type="button" className="icon" aria-label="Close the welcome" onClick={endWelcome}>
        ×
      </button>
    </aside>
  );
}
