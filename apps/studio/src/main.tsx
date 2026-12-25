import '@fontsource-variable/schibsted-grotesk/index.css';
import './style.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.js';
import { boot } from './store.js';

const place = document.getElementById('studio') as HTMLElement;
boot().then(
  () =>
    createRoot(place).render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  (error: Error) => {
    place.textContent = error.message;
    place.className = 'stopped';
  },
);
