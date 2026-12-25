/**
 * What the other packages of Grooveframe share: geometry, framing and random numbers. Not part of the public interface; it
 * may change in any release.
 */
export { idleSettings } from './config.js';
export * from './index.js';
export type { MeshData } from './mesh.js';
export { buildPackage, type Package, type Part, type Surface } from './package.js';
export { createRandom, hashString, type Random } from './random.js';
export { readLimited } from './read.js';
export {
  type GrooveMap,
  grooveMap,
  lathe,
  type RecordDimensions,
  type RecordOptions,
  type RecordSize,
  recordDimensions,
  recordMeshes,
  recordProfile,
} from './record.js';
export {
  type Bow,
  collar,
  type InnerSleeveMeshes,
  innerSleeve,
  type PocketMeshes,
  pocket,
  type TrayMeshes,
  tray,
} from './shell.js';
export { type HalfSlabOptions, halfSlab, halfSlabWrap, turnToBack } from './slab.js';
export {
  cameraPosition,
  type Framing,
  frame,
  outline,
  type Placement,
  placeParts,
  posesOf,
  possiblePose,
  surfaceDepth,
  turnPoint,
} from './stage.js';
