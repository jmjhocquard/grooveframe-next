/** A part as it was when the project started. */
import { type GrooveframeConfig, parseConfig } from '@grooveframe/core';
import { artOf, type FaceId, type Selection, withArt } from './selection.js';

const plain = parseConfig({}).config;

/** The configuration with one part back at its start, or the same one where nothing would change. */
export function resetPart(
  config: GrooveframeConfig,
  selection: Selection,
  start: GrooveframeConfig = plain,
): GrooveframeConfig {
  const [kind, which] = selection.split(':');
  let next = config;
  if (kind === 'sleeve') {
    // Images stay wherever something is reset: they are what the person brought.
    const { type, spotGloss, foil, emboss } = config.packaging;
    next = { ...config, packaging: { ...start.packaging, type, spotGloss, foil, emboss } };
  } else if (kind === 'inner') next = { ...config, inner: { ...start.inner, type: config.inner.type } };
  else if (kind === 'film') next = { ...config, film: { ...start.film, enabled: config.film.enabled } };
  else if (kind === 'light') next = { ...config, lighting: start.lighting, background: start.background };
  else if (kind === 'view') next = { ...config, camera: start.camera, pose: start.pose };
  else if (kind === 'record')
    next = {
      ...config,
      records: config.records.map((each, i) =>
        String(i) === which
          ? { ...(start.records[i] ?? plain.records[0] ?? each), artwork: each.artwork }
          : each,
      ),
    };
  else if (kind === 'face') {
    const id = selection.slice(5) as FaceId;
    const art = artOf(config, id);
    if (art) {
      const before = artOf(start, id);
      const placed =
        before?.src === art.src
          ? before
          : parseConfig({ artwork: { front: { src: art.src } } }).config.artwork.front;
      next = withArt(config, id, placed);
    }
  }
  return JSON.stringify(next) === JSON.stringify(config) ? config : next;
}
