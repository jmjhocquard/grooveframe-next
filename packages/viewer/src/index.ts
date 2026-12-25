import type { GrooveframeInput } from '@grooveframe/core';
import { GrooveframeElement } from './element.js';

export type { AnimationName, GrooveframeConfig, GrooveframeInput, Issue } from '@grooveframe/core';
export type {
  PartHit,
  SceneNote,
  SequenceFrame,
  SequenceOptions,
  StillOptions,
} from '@grooveframe/renderer';
export { GrooveframeElement, type GrooveframeEventMap, type GrooveframeLabels } from './element.js';

/** Registers `<groove-frame>`. Safe to call twice, and on a server, where it does nothing. */
export function defineGrooveframe(): void {
  if (globalThis.customElements && !customElements.get('groove-frame'))
    customElements.define('groove-frame', GrooveframeElement);
}

export interface MountOptions {
  /** Text for people who cannot see the picture. */
  readonly alt?: string | undefined;
  readonly interaction?: 'drag' | 'follow' | 'none' | undefined;
  readonly controls?: 'auto' | 'always' | 'full' | 'none' | undefined;
  readonly loading?: 'lazy' | 'eager' | undefined;
  readonly poster?: string | undefined;
  /** Does not play an animation until asked to. */
  readonly paused?: boolean | undefined;
}

/** Adds a configured record to an element of the page. Remove the result from the page to free everything. */
export function mount(
  target: Element,
  config: GrooveframeInput,
  options: MountOptions = {},
): GrooveframeElement {
  defineGrooveframe();
  const element = document.createElement('groove-frame') as GrooveframeElement;
  for (const [name, value] of Object.entries(options)) {
    if (value === undefined || value === null || value === false) continue;
    element.setAttribute(name, value === true ? '' : value);
  }
  element.config = config;
  target.append(element);
  return element;
}
