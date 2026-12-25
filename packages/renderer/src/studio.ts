import { Color, Vector2, Vector3, Vector4 } from 'three';
import { MAX_OCCLUDERS, MAX_SOFTBOXES } from './glsl/studio.js';

export type Vec3 = readonly [number, number, number];

export interface Softbox {
  /** Centre of the diffuser, in millimetres from the product's centre. */
  readonly position: Vec3;
  /** Point it faces. The product's centre by default. */
  readonly target?: Vec3;
  readonly width: number;
  readonly height: number;
  /** Turn about its own axis, in degrees. */
  readonly roll?: number;
  /** Relative brightness of the diffuser. */
  readonly intensity: number;
  /** Linear colour. White by default. */
  readonly color?: Vec3;
  /** How much darker the rim is than the middle, 0 to 1. */
  readonly falloff?: number;
  /** How far its edge fades, as a share of its half-size. 0.05 is a bare diffuser, 0.6 a glow on a wall. */
  readonly feather?: number;
}

export interface Studio {
  readonly softboxes: readonly Softbox[];
  /** Linear radiance of the room above and below, relative to a white print. */
  readonly roomTop: Vec3;
  readonly roomBottom: Vec3;
  /** Brightness of a white print facing the camera, 0 to 1 on screen in linear light. */
  readonly white: number;
}

/** Uniforms of the analytic studio. One set is shared by every material of a scene. */
export function createStudioUniforms() {
  const list = <T>(make: () => T) => Array.from({ length: MAX_SOFTBOXES }, make);
  return {
    uBoxCount: { value: 0 },
    uBoxCenter: { value: list(() => new Vector3()) },
    uBoxAcross: { value: list(() => new Vector3(1, 0, 0)) },
    uBoxUp: { value: list(() => new Vector3(0, 1, 0)) },
    uBoxHalf: { value: list(() => new Vector2(1, 1)) },
    uBoxRadiance: { value: list(() => new Vector3()) },
    uBoxFalloff: { value: list(() => 0) },
    uBoxFeather: { value: list(() => 0) },
    uRoomTop: { value: new Color(0, 0, 0) },
    uRoomBottom: { value: new Color(0, 0, 0) },
    uBehind: { value: new Vector4() },
    uReflections: { value: 1 },
    uOccluderCount: { value: 0 },
    uOccluderCenter: { value: Array.from({ length: MAX_OCCLUDERS }, () => new Vector3()) },
    uOccluderAcross: { value: Array.from({ length: MAX_OCCLUDERS }, () => new Vector3(1, 0, 0)) },
    uOccluderUp: { value: Array.from({ length: MAX_OCCLUDERS }, () => new Vector3(0, 1, 0)) },
    uOccluderShape: { value: Array.from({ length: MAX_OCCLUDERS }, () => new Vector3()) },
    uOccluderTint: { value: Array.from({ length: MAX_OCCLUDERS }, () => new Vector3()) },
  };
}

export type StudioUniforms = ReturnType<typeof createStudioUniforms>;

/** Share of their light that the lights must send to the front for it to be shown at full brightness. */
export const LEAST = 0.2;

/**
 * Loads a studio into the uniforms. Lights are scaled together so that a white print facing the camera shows
 * `studio.white`: changing the number or size of the lights then changes reflections, never the artwork's exposure.
 */
export function applyStudio(uniforms: StudioUniforms, studio: Studio): void {
  const boxes = studio.softboxes.slice(0, MAX_SOFTBOXES);
  const facing = new Vector3(0, 0, 1);
  let received = 0;
  let most = 0;
  boxes.forEach((box, i) => {
    const center = (uniforms.uBoxCenter.value[i] as Vector3).set(...box.position);
    const direction = new Vector3(...(box.target ?? [0, 0, 0])).sub(center).normalize();
    const pole = Math.abs(direction.y) > 0.99 ? new Vector3(0, 0, -1) : new Vector3(0, 1, 0);
    const across = (uniforms.uBoxAcross.value[i] as Vector3).crossVectors(pole, direction).normalize();
    const up = (uniforms.uBoxUp.value[i] as Vector3).crossVectors(direction, across);
    if (box.roll) {
      across.applyAxisAngle(direction, (box.roll * Math.PI) / 180);
      up.crossVectors(direction, across);
    }
    (uniforms.uBoxHalf.value[i] as Vector2).set(box.width / 2, box.height / 2);
    uniforms.uBoxFalloff.value[i] = box.falloff ?? 0;
    uniforms.uBoxFeather.value[i] = box.feather ?? 0.05;
    const color = box.color ?? [1, 1, 1];
    const form = formFactor(center, across, up, box.width / 2, box.height / 2, facing);
    const mean = 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
    const strength = box.intensity * mean * (1 - (box.falloff ?? 0) / 3);
    received += strength * form;
    const towards = center.clone().normalize();
    most += strength * formFactor(center, across, up, box.width / 2, box.height / 2, towards);
  });
  const roomMean = [0, 1, 2].map(
    (c) => ((studio.roomTop[c] as number) + (studio.roomBottom[c] as number)) / 2,
  ) as [number, number, number];
  const room = 0.2126 * roomMean[0] + 0.7152 * roomMean[1] + 0.0722 * roomMean[2];
  // Lights turned to the side or behind the product leave its front dark, as they would in a room. Without this limit they
  // would be scaled up without end to keep the front bright, and everything they do reach would burn out.
  const reached = Math.max(received, LEAST * most);
  const scale = reached > 0 ? Math.max(studio.white - room, 0) / reached : 0;
  boxes.forEach((box, i) => {
    const color = box.color ?? [1, 1, 1];
    (uniforms.uBoxRadiance.value[i] as Vector3).set(...color).multiplyScalar(box.intensity * scale);
  });
  uniforms.uBoxCount.value = boxes.length;
  uniforms.uRoomTop.value.setRGB(...studio.roomTop);
  uniforms.uRoomBottom.value.setRGB(...studio.roomBottom);
}

/** The same form factor as `boxForm` in the shader, seen from the product's centre. */
export function formFactor(
  center: Vector3,
  across: Vector3,
  up: Vector3,
  halfWidth: number,
  halfHeight: number,
  normal: Vector3,
): number {
  const facing = new Vector3().crossVectors(across, up);
  if (center.dot(facing) >= 0) return 0;
  const corner = (x: number, y: number) =>
    center
      .clone()
      .addScaledVector(across, x * halfWidth)
      .addScaledVector(up, y * halfHeight)
      .normalize();
  const v = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  const f = new Vector3();
  for (let i = 0; i < 4; i++) {
    const a = v[i] as Vector3;
    const b = v[(i + 1) % 4] as Vector3;
    const angle = Math.acos(Math.min(Math.max(a.dot(b), -1), 1));
    f.addScaledVector(new Vector3().crossVectors(a, b), angle / Math.max(Math.sin(angle), 1e-6));
  }
  f.multiplyScalar(-1 / (2 * Math.PI));
  const l = f.length();
  return Math.max((l * l + f.dot(normal)) / (l + 1), 0);
}
