/** Undo and redo over whole, immutable values. */
export interface History<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
  /** The gesture that made the present value, while it can still go on. */
  readonly gesture: string | undefined;
}

const LIMIT = 200;

export const startHistory = <T>(present: T): History<T> => ({
  past: [],
  present,
  future: [],
  gesture: undefined,
});

/**
 * Records a new value. Changes with the same `gesture`, such as every step of dragging one slider, become one step of undo until
 * `endGesture` or a different change.
 */
export function change<T>(history: History<T>, next: T, gesture?: string): History<T> {
  if (Object.is(next, history.present)) return history;
  const goesOn = gesture !== undefined && gesture === history.gesture;
  return {
    past: goesOn ? history.past : [...history.past, history.present].slice(-LIMIT),
    present: next,
    future: [],
    gesture,
  };
}

export const endGesture = <T>(history: History<T>): History<T> =>
  history.gesture === undefined ? history : { ...history, gesture: undefined };

export function undo<T>(history: History<T>): History<T> {
  const present = history.past.at(-1);
  if (present === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present,
    future: [history.present, ...history.future],
    gesture: undefined,
  };
}

export function redo<T>(history: History<T>): History<T> {
  const [present, ...future] = history.future;
  if (present === undefined) return history;
  return { past: [...history.past, history.present], present, future, gesture: undefined };
}
