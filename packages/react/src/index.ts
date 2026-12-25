'use client';

import {
  type AnimationName,
  defineGrooveframe,
  type GrooveframeElement,
  type GrooveframeEventMap,
  type GrooveframeInput,
} from '@grooveframe/viewer';
import {
  createElement,
  type HTMLAttributes,
  type ReactElement,
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react';

export type { GrooveframeElement, GrooveframeInput } from '@grooveframe/viewer';

type Detail<K extends keyof GrooveframeEventMap> = GrooveframeEventMap[K]['detail'];
type Native = Omit<HTMLAttributes<HTMLElement>, 'onError' | 'onPlay' | 'onPause' | 'dangerouslySetInnerHTML'>;

export interface GrooveframeProps extends Native {
  /** What to show. Compared by content, so it may be written inline. */
  readonly config?: GrooveframeInput;
  /** Address of a configuration file, instead of `config`. */
  readonly src?: string;
  /** Text for people who cannot see the picture. */
  readonly alt?: string;
  /** Picture shown until the product is ready, or if it cannot be shown. Children do the same with any content. */
  readonly poster?: string;
  readonly interaction?: 'drag' | 'follow' | 'none';
  readonly controls?: 'auto' | 'always' | 'full' | 'none';
  /** Read when the component appears. */
  readonly loading?: 'lazy' | 'eager';
  readonly paused?: boolean;
  /** A ready-made animation by its name, for whatever is on show. */
  readonly animation?: AnimationName;
  readonly onReady?: (detail: Detail<'grooveframe:ready'>) => void;
  readonly onNotes?: (detail: Detail<'grooveframe:notes'>) => void;
  readonly onError?: (detail: Detail<'grooveframe:error'>) => void;
  readonly onPlay?: () => void;
  readonly onPause?: () => void;
  readonly onView?: (detail: Detail<'grooveframe:view'>) => void;
  /** The element itself, with `play()`, `turnTo()`, `toBlob()` and the rest. */
  readonly ref?: Ref<GrooveframeElement>;
}

/** A configured record and its packaging. Renders the element on the server and brings it to life in the browser. */
export function Grooveframe({
  config,
  paused,
  onReady,
  onNotes,
  onError,
  onPlay,
  onPause,
  onView,
  ref,
  children,
  ...rest
}: GrooveframeProps): ReactElement {
  const own = useRef<GrooveframeElement>(null);
  useImperativeHandle(ref, () => own.current as GrooveframeElement, []);

  const handlers = useRef<Pick<GrooveframeProps, `on${string}` & keyof GrooveframeProps>>({});
  useLayoutEffect(() => {
    handlers.current = {
      ...(onReady && { onReady }),
      ...(onNotes && { onNotes }),
      ...(onError && { onError }),
      ...(onPlay && { onPlay }),
      ...(onPause && { onPause }),
      ...(onView && { onView }),
    };
  });

  useLayoutEffect(() => {
    const element = own.current;
    if (!element) return;
    const stop = new AbortController();
    const on = <K extends keyof GrooveframeEventMap>(name: K, tell: (detail: Detail<K>) => void) =>
      element.addEventListener(
        name as string,
        // Events of another record inside this one's children bubble through here too.
        (event) => event.target === element && tell((event as GrooveframeEventMap[K]).detail),
        { signal: stop.signal },
      );
    on('grooveframe:ready', (detail) => handlers.current.onReady?.(detail));
    on('grooveframe:notes', (detail) => handlers.current.onNotes?.(detail));
    on('grooveframe:error', (detail) => handlers.current.onError?.(detail));
    on('grooveframe:play', () => handlers.current.onPlay?.());
    on('grooveframe:pause', () => handlers.current.onPause?.());
    on('grooveframe:view', (detail) => handlers.current.onView?.(detail));
    return () => stop.abort();
  }, []);

  const text = config && JSON.stringify(config);
  useLayoutEffect(() => {
    if (own.current) own.current.config = text === undefined ? undefined : JSON.parse(text);
    // Defined only once the configuration is in place, so that a page from the server never shows a default record.
    defineGrooveframe();
  }, [text]);

  return createElement('groove-frame', { ...rest, paused: paused ? '' : undefined, ref: own }, children);
}
