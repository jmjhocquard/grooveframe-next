import { presetConfig } from '@grooveframe/presets';
import { Grooveframe, type GrooveframeElement } from '@grooveframe/react';
import { StrictMode, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

const pressings = { Black: '#141414', Red: '#b3261e', Bottle: '#0f4a3c' };
const scene = presetConfig('splatter', '/artwork');

function Product() {
  const [pressing, setPressing] = useState<keyof typeof pressings>('Red');
  const [ready, setReady] = useState(false);
  const record = useRef<GrooveframeElement>(null);
  return (
    <main style={{ maxWidth: '40rem', margin: 'auto' }}>
      <h1>Signal Garden</h1>
      <Grooveframe
        ref={record}
        style={{ display: 'block', aspectRatio: '1' }}
        alt={`Signal Garden on ${pressing.toLowerCase()} vinyl`}
        config={{ ...scene, records: [{ colors: [{ color: pressings[pressing] }] }] }}
        onReady={() => setReady(true)}
      />
      {Object.keys(pressings).map((name) => (
        <button
          type="button"
          key={name}
          aria-pressed={name === pressing}
          onClick={() => setPressing(name as keyof typeof pressings)}
        >
          {name}
        </button>
      ))}
      <button type="button" disabled={!ready} onClick={() => record.current?.turnTo(180)}>
        Show the back
      </button>
    </main>
  );
}

createRoot(document.getElementById('app') as HTMLElement).render(
  <StrictMode>
    <Product />
  </StrictMode>,
);
