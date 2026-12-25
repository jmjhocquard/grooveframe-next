import { parseConfig } from '@grooveframe/core';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LIGHTINGS, studioFor } from '../src/lightings.js';
import { applyStudio, createStudioUniforms, formFactor, LEAST, type Studio } from '../src/studio.js';

const frontal = (halfSize: number, distance: number) =>
  formFactor(
    new Vector3(0, 0, distance),
    new Vector3(-1, 0, 0),
    new Vector3(0, 1, 0),
    halfSize,
    halfSize,
    new Vector3(0, 0, 1),
  );

describe('formFactor', () => {
  it('matches the textbook value for a small frontal light: area / (pi d^2)', () => {
    expect(frontal(10, 1000)).toBeCloseTo(400 / (Math.PI * 1e6), 6);
  });

  it('approaches 1 for a light that fills the hemisphere', () => {
    expect(frontal(1e6, 1)).toBeGreaterThan(0.99);
    expect(frontal(1e6, 1)).toBeLessThan(1.01);
  });

  it('is zero from behind the light', () => {
    const away = formFactor(
      new Vector3(0, 0, 500),
      new Vector3(1, 0, 0),
      new Vector3(0, 1, 0),
      100,
      100,
      new Vector3(0, 0, 1),
    );
    expect(away).toBe(0);
  });
});

describe('applyStudio', () => {
  const studio = (scale: number): Studio => ({
    softboxes: [{ position: [600, 200, 700], width: 200 * scale, height: 600, intensity: 3 }],
    roomTop: [0.1, 0.1, 0.1],
    roomBottom: [0.05, 0.05, 0.05],
    white: 0.9,
  });

  it('keeps a white print at the requested brightness whatever the lights', () => {
    for (const scale of [0.5, 1, 3]) {
      const uniforms = createStudioUniforms();
      applyStudio(uniforms, studio(scale));
      const [center, across, up] = [uniforms.uBoxCenter, uniforms.uBoxAcross, uniforms.uBoxUp].map(
        (uniform) => uniform.value[0] as Vector3,
      ) as [Vector3, Vector3, Vector3];
      const form = formFactor(center, across, up, 100 * scale, 300, new Vector3(0, 0, 1));
      const white = (uniforms.uBoxRadiance.value[0] as Vector3).x * form + 0.075;
      expect(white).toBeCloseTo(0.9, 5);
    }
  });

  /** Light on a white print that faces `normal`, from the softboxes alone. */
  const lit = (studio: Studio, normal: (center: Vector3) => Vector3) => {
    const uniforms = createStudioUniforms();
    applyStudio(uniforms, studio);
    return studio.softboxes.reduce((sum, box, i) => {
      const [center, across, up, radiance] = [
        uniforms.uBoxCenter,
        uniforms.uBoxAcross,
        uniforms.uBoxUp,
        uniforms.uBoxRadiance,
      ].map((uniform) => uniform.value[i] as Vector3) as [Vector3, Vector3, Vector3, Vector3];
      const mean = 0.2126 * radiance.x + 0.7152 * radiance.y + 0.0722 * radiance.z;
      const form = formFactor(center, across, up, box.width / 2, box.height / 2, normal(center));
      return sum + mean * form * (1 - (box.falloff ?? 0) / 3);
    }, 0);
  };
  const front = () => new Vector3(0, 0, 1);
  const towards = (center: Vector3) => center.clone().normalize();

  it('never burns out what the lights do reach, wherever they are turned', () => {
    for (const preset of Object.keys(LIGHTINGS)) {
      for (let rotation = -180; rotation <= 180; rotation += 1) {
        const turned = studioFor(parseConfig({ lighting: { preset, rotation } }).config);
        const most = lit(turned, towards);
        expect(most, `${preset} ${rotation}`).toBeGreaterThan(0);
        expect(most, `${preset} ${rotation}`).toBeLessThanOrEqual(turned.white / LEAST);
      }
    }
  });

  it('leaves every studio as bright as it says while its lights stand in front', () => {
    for (const preset of Object.keys(LIGHTINGS)) {
      const still = studioFor(parseConfig({ lighting: { preset } }).config);
      const room = [0.2126, 0.7152, 0.0722].reduce(
        (sum, share, c) =>
          sum + (share * ((still.roomTop[c] as number) + (still.roomBottom[c] as number))) / 2,
        0,
      );
      expect(lit(still, front) + room, preset).toBeCloseTo(still.white, 5);
    }
  });

  it('lights a product from behind when that is where the only light stands', () => {
    const behind: Studio = {
      ...studio(1),
      softboxes: [{ ...studio(1).softboxes[0], position: [300, 200, -700] } as never],
    };
    expect(lit(behind, front)).toBe(0);
    expect(lit(behind, towards)).toBeCloseTo((0.9 - 0.075) / LEAST, 5);
  });

  it('turns every softbox towards its target', () => {
    const uniforms = createStudioUniforms();
    applyStudio(uniforms, studio(1));
    const facing = new Vector3().crossVectors(
      uniforms.uBoxAcross.value[0] as Vector3,
      uniforms.uBoxUp.value[0] as Vector3,
    );
    const center = (uniforms.uBoxCenter.value[0] as Vector3).clone().normalize();
    expect(facing.dot(center)).toBeCloseTo(-1, 6);
  });

  it('survives an empty studio', () => {
    const uniforms = createStudioUniforms();
    applyStudio(uniforms, { ...studio(1), softboxes: [] });
    expect(uniforms.uBoxCount.value).toBe(0);
  });
});
