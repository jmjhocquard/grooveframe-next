/** Projects, examples and files: a dialog. What someone comes for most stands first: a new project, a file, their own work. */
import { PRESETS } from '@grooveframe/presets';
import { useEffect, useRef, useState } from 'react';
import { saveProjectFile } from './files.js';
import { useKeptFocus } from './focus.js';
import { Messages } from './messages.js';
import {
  duplicateProject,
  importFile,
  openProject,
  removeProject,
  rename,
  showProjects,
  startEmpty,
  startFromPreset,
  useStudio,
} from './store.js';

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function Projects() {
  const { title } = useStudio(({ history }) => history.present);
  const id = useStudio((state) => state.id);
  const projects = useStudio((state) => state.projects);
  const [name, setName] = useState(title);
  const busy = useStudio((state) => state.busy);
  const [asked, setAsked] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  useKeptFocus(heading);
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  // Deleting the open project opens another one behind this dialog.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new name of the same project was typed here
  useEffect(() => setName(title), [id]);
  // Closed by itself, so that the focus goes back to where it came from. One thing at a time: a second click is not a second project.
  const begin = (work: () => Promise<void>) => {
    if (!busy) void work().then(() => dialog.current?.close());
  };
  return (
    <dialog
      ref={dialog}
      className="projects"
      aria-labelledby="projects-title"
      aria-busy={busy}
      onClose={() => showProjects(false)}
    >
      <header>
        <h2 id="projects-title" ref={heading} tabIndex={-1}>
          Projects
        </h2>
        <button type="button" className="icon" aria-label="Close" onClick={() => dialog.current?.close()}>
          ×
        </button>
      </header>
      <div className="actions">
        <button type="button" className="strong" onClick={() => begin(startEmpty)}>
          New project
        </button>
        <button type="button" onClick={() => file.current?.click()}>
          Open a file
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = '';
            if (chosen) begin(() => importFile(chosen));
          }}
        />
      </div>
      <h3>This project</h3>
      <form
        className="this"
        onSubmit={(event) => {
          event.preventDefault();
          rename(name);
          dialog.current?.close();
        }}
      >
        <label htmlFor="title">Name of this project</label>
        <input
          id="title"
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => rename(name)}
        />
        <button type="button" onClick={() => begin(duplicateProject)}>
          Duplicate
        </button>
        <button type="button" onClick={() => begin(saveProjectFile)}>
          Save as a file
        </button>
      </form>
      <h3>Your projects in this browser</h3>
      <ul className="stored">
        {projects.map((each) => (
          <li key={each.id}>
            <button
              type="button"
              className="entry"
              aria-current={each.id === id ? 'true' : undefined}
              onClick={() => begin(() => openProject(each.id))}
            >
              <span>{each.title}</span>
              <small>{each.id === id ? 'Open now' : when.format(each.saved)}</small>
            </button>
            {asked === each.id ? (
              <button
                type="button"
                className="danger"
                onClick={(event) => {
                  // The second click of a double-click on "Delete" is no answer to the question.
                  if (event.detail > 1) return;
                  void removeProject(each.id).then(() =>
                    setAsked((now) => (now === each.id ? undefined : now)),
                  );
                }}
              >
                Delete for good
              </button>
            ) : (
              <button type="button" aria-label={`Delete ${each.title}`} onClick={() => setAsked(each.id)}>
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="hint">
        Projects stay in this browser and are sent nowhere. Save a project file to keep a copy or to move it.
      </p>
      <h3>Start from an example</h3>
      <ul className="presets">
        {PRESETS.map((preset) => (
          <li key={preset.id}>
            <button type="button" onClick={() => begin(() => startFromPreset(preset.id, preset.title))}>
              <img
                src={`${import.meta.env.BASE_URL}presets/${preset.id}.webp`}
                alt=""
                width="160"
                height="160"
                loading="lazy"
              />
              <b>{preset.title}</b>
              <span>{preset.about}</span>
            </button>
          </li>
        ))}
      </ul>
      <Messages />
    </dialog>
  );
}
