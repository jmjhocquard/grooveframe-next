/**
 * Geometry as plain arrays, in millimetres. Triangles wind counter-clockwise seen from outside.
 *
 * `uv` is in millimetres on the surface, not 0..1: texture density is then known everywhere, and a print, a sticker
 * and a crease can be placed on any surface in the same unit. `tangent` points along +u.
 */
export interface MeshData {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly tangent: Float32Array;
  readonly uv: Float32Array;
  readonly index: Uint32Array;
}
