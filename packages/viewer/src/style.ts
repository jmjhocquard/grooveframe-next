export const css = `
:host { display: block; position: relative; aspect-ratio: 1; overflow: hidden; contain: content;
  container-type: inline-size; }
:host([hidden]) { display: none; }
.stage, canvas, .fallback { position: absolute; inset: 0; width: 100%; height: 100%; }
.stage { outline: none; }
.stage[tabindex] { cursor: grab; touch-action: pan-y pinch-zoom; }
.stage.dragging { cursor: grabbing; }
/* Light beside dark, so that one of them shows on any picture and any page. */
.stage:focus-visible::after { position: absolute; inset: 0; border: 2px solid var(--grooveframe-focus, #fff);
  box-shadow: inset 0 0 0 2px #000; pointer-events: none; content: ''; }
/* After a change of size the last picture stays until the next one is drawn. It must not stretch meanwhile. */
canvas { display: block; object-fit: cover; opacity: 0; }
.shown canvas { opacity: 1; }
.fallback { display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; }
.fallback img, .fallback ::slotted(img) { width: 100%; height: 100%; object-fit: contain; }
.shown .fallback { visibility: hidden; }
.bar { position: absolute; inset-inline: 0; bottom: 0; display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; padding: 8px;
  opacity: 0; transition: opacity 160ms; pointer-events: none; }
:host(:hover) .bar, :host(:focus-within) .bar, .bar.always { opacity: 1; }
@media (hover: none) { .bar { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .bar { transition: none; } }
.bar button { pointer-events: auto; width: 40px; height: 40px; padding: 10px; border: 0; border-radius: 50%; cursor: pointer;
  color: var(--grooveframe-control-color, #fff); background: var(--grooveframe-control-background, rgb(20 20 22 / 0.78)); }
.bar button:focus-visible { outline: 2px solid var(--grooveframe-focus, #fff); outline-offset: 0; box-shadow: 0 0 0 4px #000; }
.bar svg { display: block; width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 2;
  stroke-linecap: round; stroke-linejoin: round; }
/* In a small viewer full-size buttons would wrap into rows that hide the record and leave no room to drag it. */
@container (width < 300px) { .bar { gap: 2px; padding: 4px; } .bar button { width: 32px; height: 32px; padding: 8px; } }
@container (width < 210px) { .bar { gap: 1px; padding: 2px; } .bar button { width: 24px; height: 24px; padding: 5px; } }
.hint { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (forced-colors: active) { .bar button { border: 1px solid ButtonText; } }
`;
