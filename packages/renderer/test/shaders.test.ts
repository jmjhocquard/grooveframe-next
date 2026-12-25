import { describe, expect, it } from 'vitest';
import * as surface from '../src/glsl/surface.js';
import { vinylFragment } from '../src/glsl/vinyl.js';

const fragments = Object.entries({ ...surface, vinylFragment }).filter(([name]) => name.endsWith('Fragment'));

describe('fragment shaders', () => {
  it('are all looked at', () => {
    expect(fragments.length).toBeGreaterThan(4);
  });

  // Phones give textures the lowest precision unless told otherwise, which leaves about ten bits for a count of grooves.
  it.each(fragments)('%s reads textures at full precision', (_, source) => {
    const first = String(source).search(/uniform\s+sampler2D/);
    const asked = String(source).indexOf('precision highp sampler2D;');
    if (first >= 0) expect(asked).toBeGreaterThanOrEqual(0);
    if (first >= 0) expect(asked).toBeLessThan(first);
  });

  // Two unit vectors can have a product a little above 1, and the root of a negative number spreads through the picture.
  it.each(fragments)('%s keeps the angle to the viewer within its range', (_, source) => {
    expect(String(source)).not.toMatch(/max\(dot\(\w+, v\), 0\.02\)/);
  });
});
