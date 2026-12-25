import type { GrooveMap } from '@grooveframe/core/internal';
import {
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  FloatType,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RedFormat,
  RGBAFormat,
} from 'three';

/** Loads a groove layout into the two textures the vinyl shader reads. */
export function grooveTextures(map: GrooveMap) {
  const turns = new Float32Array(map.steps);
  const props = new Uint16Array(map.steps * 4);
  for (let i = 0; i < map.steps; i++) {
    turns[i] = map.data[i * 4] as number;
    for (let c = 0; c < 3; c++)
      props[i * 4 + c] = DataUtils.toHalfFloat(Math.min(map.data[i * 4 + 1 + c] as number, 1000));
  }
  const exact = new DataTexture(turns, map.steps, 1, RedFormat, FloatType);
  exact.minFilter = exact.magFilter = NearestFilter;
  exact.needsUpdate = true;
  const filtered = new DataTexture(props, map.steps, 1, RGBAFormat, HalfFloatType);
  filtered.minFilter = LinearMipmapLinearFilter;
  filtered.magFilter = LinearFilter;
  filtered.wrapS = ClampToEdgeWrapping;
  filtered.generateMipmaps = true;
  filtered.needsUpdate = true;
  return {
    turns: exact,
    grooves: filtered,
    dispose() {
      exact.dispose();
      filtered.dispose();
    },
  };
}
