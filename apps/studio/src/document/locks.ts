/** What several windows of the studio have to agree on, by means of the browser's own locks. */
const NAME = 'grooveframe-studio';

/** Lets go of what was held. */
export type Release = () => void;

/**
 * Holds something for this window until it lets go or is closed, or gives nothing while another window has it. `patience` is
 * how many milliseconds to wait for it: a page that is being loaded again follows closely on the one before.
 */
export function hold(what: string, patience = 0): Promise<Release | undefined> {
  // Without locks, as on a page without https, every window is taken for the only one.
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise((done) => {
    const options = patience ? { signal: AbortSignal.timeout(patience) } : { ifAvailable: true };
    navigator.locks
      .request(`${NAME}:${what}`, options, (lock) =>
        lock ? new Promise<void>((release) => done(release)) : done(undefined),
      )
      .catch(() => done(undefined));
  });
}

/** Makes this window known to the others for as long as it is open. */
export function present(): void {
  navigator.locks?.request(`${NAME}:window`, { mode: 'shared' }, () => new Promise(() => {})).catch(() => {});
}

/** Whether no other window of the studio is open. */
export async function alone(): Promise<boolean> {
  if (!navigator.locks) return true;
  const { held = [] } = await navigator.locks.query();
  return held.filter(({ name }) => name === `${NAME}:window`).length <= 1;
}
