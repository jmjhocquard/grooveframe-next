/** Parts of the engine for tools and prototypes of this repository. Not part of the public interface; it may change in any release. */

export { AssetError, checkUrl, loadImage, sniff } from './assets.js';
export { type CreaseOptions, creaseField } from './film/creases.js';
export {
  type Crease,
  type Relief,
  type ReliefArea,
  type ReliefOptions,
  reliefTransform,
  renderRelief,
} from './film/relief.js';
export { displayFragment, filmFragment, printFragment, surfaceVertex } from './glsl/surface.js';
export { MAX_VINYL_COLORS, vinylFragment } from './glsl/vinyl.js';
export { grooveTextures } from './grooves.js';
export { acquireHost, RenderHost, releaseHost } from './host.js';
export * from './index.js';
export { LIGHTINGS, linearColor, studioFor } from './lightings.js';
export { artworkMatrix, type PartHit, ProductScene, type SceneNote } from './scene.js';
export {
  applyStudio,
  createStudioUniforms,
  type Softbox,
  type Studio,
  type StudioUniforms,
} from './studio.js';
export {
  momentsOf,
  ProductView,
  type SequenceFrame,
  type SequenceOptions,
  type StillOptions,
} from './view.js';
