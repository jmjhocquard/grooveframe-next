/** Repeatable noise from integer hashes, the same on every GPU. */
export const noiseGlsl = /* glsl */ `
uint mixBits(uint x) {
  x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16;
  return x;
}
float lattice(ivec2 c, uint seed) {
  uint h = mixBits(uint(c.x) * 0x9e3779b9U ^ mixBits(uint(c.y) + seed * 0x85ebca6bU));
  return float(h >> 8) / 16777216.0 * 2.0 - 1.0;
}
// Value noise with quintic blending. x: value, yz: gradient.
vec3 noiseGrad(vec2 p, uint seed) {
  vec2 i = floor(p), f = p - i;
  ivec2 c = ivec2(i);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 d = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = lattice(c, seed), b = lattice(c + ivec2(1, 0), seed);
  float e = lattice(c + ivec2(0, 1), seed), g = lattice(c + ivec2(1, 1), seed);
  float k1 = b - a, k2 = e - a, k3 = a - b - e + g;
  return vec3(a + k1 * u.x + k2 * u.y + k3 * u.x * u.y, d * (vec2(k1, k2) + k3 * u.yx));
}
vec2 leaning(ivec2 c, uint seed) {
  float a = 3.14159265 * lattice(c, seed);
  return vec2(cos(a), sin(a));
}
// Gradient noise, for slopes that a mirror will show: value noise has its slopes along the grid, and the reflection of a
// light then breaks into blocks. x: value, yz: gradient.
vec3 rippleGrad(vec2 p, uint seed) {
  vec2 i = floor(p), f = p - i;
  ivec2 c = ivec2(i);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 d = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = leaning(c, seed), gb = leaning(c + ivec2(1, 0), seed);
  vec2 gc = leaning(c + ivec2(0, 1), seed), gd = leaning(c + ivec2(1, 1), seed);
  float a = dot(ga, f), b = dot(gb, f - vec2(1.0, 0.0));
  float e = dot(gc, f - vec2(0.0, 1.0)), g = dot(gd, f - vec2(1.0, 1.0));
  float k = a - b - e + g;
  return vec3(a + u.x * (b - a) + u.y * (e - a) + u.x * u.y * k,
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + d * (u.yx * k + vec2(b, e) - a));
}
`;
