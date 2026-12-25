import { type RefObject, useEffect } from 'react';

/** Where the focused thing disappears, as a "Remove" button does with what it removed, the focus goes to `place` and not to nowhere. */
export function useKeptFocus(place: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    let last: Element | null = null;
    const seen = ({ target }: FocusEvent) => {
      last = target as Element;
    };
    // Whatever took it away, and wherever. Code that knows a better place has put the focus there by now.
    const observer = new MutationObserver(() => {
      if (!last || last.isConnected || document.activeElement !== document.body) return;
      last = null;
      place.current?.focus();
    });
    addEventListener('focusin', seen);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      removeEventListener('focusin', seen);
      observer.disconnect();
    };
  }, [place]);
}
