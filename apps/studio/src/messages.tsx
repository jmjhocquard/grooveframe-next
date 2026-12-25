/** What the studio has to say, for eyes and for screen readers. */
import { useEffect, useState } from 'react';
import { dismiss, useStudio } from './store.js';

/** `quiet` while another place on the page says it. */
export function Messages({ quiet = false }: { quiet?: boolean }) {
  const message = useStudio((state) => state.message);
  // The text comes a step after the place for it is there, because what a new element holds from the start may not be read out.
  const [there, setThere] = useState(false);
  useEffect(() => setThere(!quiet), [quiet]);
  const said = there && !quiet ? message : undefined;
  return (
    <>
      <p className="message" role="status" aria-hidden={quiet || undefined}>
        {/* A new element each time, or the same words would not be read out again. */}
        {said?.bad === false && <span key={said.nr}>{said.text}</span>}
      </p>
      {said?.bad && (
        <div className="message bad">
          <p role="alert">
            <span key={said.nr}>{said.text}</span>
          </p>
          <button type="button" className="icon" aria-label="Close the message" onClick={dismiss}>
            ×
          </button>
        </div>
      )}
    </>
  );
}
