import { imageGlsl, surfaceHeader } from './surface.js';

/** Most colours one pressing can mix. */
export const MAX_VINYL_COLORS = 4;

const patternGlsl = /* glsl */ `
uint mixBits(uint x) {
  x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16;
  return x;
}
uint hash2(ivec2 c, uint seed) {
  return mixBits(uint(c.x) * 0x9e3779b9U ^ mixBits(uint(c.y) + seed * 0x85ebca6bU));
}
float unit(uint h) { return float(h >> 8) / 16777216.0; }
float noise(vec2 p, uint seed) {
  vec2 i = floor(p), f = p - i;
  ivec2 c = ivec2(i);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = unit(hash2(c, seed)), b = unit(hash2(c + ivec2(1, 0), seed));
  float e = unit(hash2(c + ivec2(0, 1), seed)), g = unit(hash2(c + ivec2(1, 1), seed));
  return mix(mix(a, b, u.x), mix(e, g, u.x), u.y) * 2.0 - 1.0;
}
float fbm(vec2 p, uint seed) {
  float sum = 0.0, share = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += share * noise(p, seed + uint(i) * 7u);
    p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03;
    share *= 0.5;
  }
  return sum;
}
// Two octaves: compounds melt into each other, so their borders have no fine teeth.
float melted(vec2 p, uint seed) {
  return 0.62 * noise(p, seed) + 0.3 * noise(mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03, seed + 7u);
}

uniform int uColorCount;
uniform vec4 uColors[${MAX_VINYL_COLORS}];
uniform float uPatternScale;
uniform float uPatternAmount;
uniform uint uPatternSeed;
uniform float uDiscRadius;

// In whole numbers: a division of floats may fall just short of 1, differently on each graphics card.
int wrapped(int cell, int count) {
  return ((cell % count) + count) % count;
}
// Noise over radius and angle that closes after a whole number of cells around the disc.
float ringNoise(vec2 p, float cells, uint seed) {
  vec2 i = floor(p), f = p - i;
  vec2 u = f * f * (3.0 - 2.0 * f);
  int x = int(i.x), y = wrapped(int(i.y), int(cells)), z = wrapped(int(i.y) + 1, int(cells));
  float a = unit(hash2(ivec2(x, y), seed)), b = unit(hash2(ivec2(x + 1, y), seed));
  float c = unit(hash2(ivec2(x, z), seed)), d = unit(hash2(ivec2(x + 1, z), seed));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 2.0 - 1.0;
}

#if PATTERN == 1
// How much of a stirred-in compound lies at a place, from 0 to 1. A screw folds the second compound into thin sheets, and
// the press spreads them over the disc. Seen from above, a sheet is a veil: it ends in a crisp, slightly crinkled border
// where it is folded over, thickest just there, and thins out to the other side. Near the rim everything is drawn out
// along the radius. The footprint is a pixel over the radius of the disc.
float veils(vec2 p, float share, float footprint, uint seed) {
  vec2 d = p / uDiscRadius;
  float along = length(d), around = atan(d.y, d.x) / 6.2831853 + 0.5;
  d *= 3.0 / uPatternScale;
  vec2 bend = vec2(melted(d * 0.5, seed), melted(d * 0.5 + 9.1, seed + 50u));
  vec2 bend2 = vec2(noise(d * 1.7 + bend, seed + 51u), noise(d * 1.7 + bend + 5.3, seed + 52u));
  float crinkle = 0.0;
  for (int k = 0; k < 4; k++) {
    float often = k == 0 ? 5.0 : k == 1 ? 12.0 : k == 2 ? 27.0 : 61.0;
    crinkle += (k == 0 ? 0.42 : k == 1 ? 0.3 : k == 2 ? 0.18 : 0.12) * (1.0 - smoothstep(0.3, 0.9, footprint * often)) * noise(d * often + 1.5 * bend, seed + 60u + uint(k));
  }
  // Drawn out by the flow: soft streaks, a little aslant.
  float streak = 0.0;
  for (int k = 0; k < 4; k++) {
    float cells = k == 0 ? 37.0 : k == 1 ? 97.0 : k == 2 ? 241.0 : 610.0;
    float seen = 1.0 - smoothstep(0.3, 0.9, footprint * cells / 6.2831853 / max(along, 0.3));
    vec2 at = vec2(along * (2.2 + 1.7 * float(k)) + 0.8 * bend2.x, (around + 0.05 * bend.x + 0.012 * bend2.y + 0.0012 * crinkle) * cells);
    streak += (k == 0 ? 0.42 : k == 1 ? 0.34 : k == 2 ? 0.24 : 0.14) * seen * ringNoise(at, cells, seed + 190u + uint(k));
  }
  float drawn = smoothstep(0.4, 1.0, along);

  // Most of the disc is even: a breath of the second compound, already drawn into streaks.
  float haze = 0.7 * melted(d * 0.6 + 1.2 * bend + 0.15 * bend2, seed + 170u) + 0.75 * streak + 0.2 * crinkle;
  float sum = share * (0.03 + 0.3 * smoothstep(-0.1, 1.0, haze));

  // Where a lump was torn apart it left feathers: short rough strokes that point outwards, in patches all over the disc,
  // denser towards the rim.
  float patches = melted(d * 0.95 + 31.0, seed + 400u) + 0.45 * noise(d * 2.6 + bend, seed + 401u) + 0.3 * bend2.x;
  float torn = smoothstep(0.62 - 0.75 * share, 1.25 - 0.75 * share, patches + 0.32 * drawn + 0.3);
  // The strokes themselves are fine: hairs a fraction of a millimetre wide, as far as a pixel can hold them.
  float hair = (around + 0.05 * bend.x + 0.012 * bend2.y) * 617.0, coarse = footprint * 617.0 / 6.2831853 / max(along, 0.3);
  // Two sizes that share no rhythm: with one alone, a border would look like the teeth of a saw.
  float hairs = 0.36 * (1.0 - smoothstep(0.3, 0.9, coarse)) * ringNoise(vec2(along * 7.0 + 0.8 * bend2.y, hair), 617.0, seed + 410u)
    + 0.4 * (1.0 - smoothstep(0.12, 0.36, coarse)) * ringNoise(vec2(along * 13.0 + 0.8 * bend2.y, hair * 2.7196110), 1678.0, seed + 411u);
  sum += (0.5 + 0.6 * share) * (0.6 + 0.4 * drawn) * torn * smoothstep(0.04, 0.95, streak + 0.4 * crinkle + 0.5 * hairs);

  for (int k = 0; k < 5; k++) {
    uint s = seed + 300u + uint(k) * 17u;
    // Sheets are few and end somewhere. Where there is none, nothing more need be worked out.
    float here = smoothstep(1.12 - 1.04 * share, 1.76 - 0.87 * share, 0.6 + 1.1 * noise(d * 0.8 + float(k) * 7.3, s + 5u) + 0.2 * bend2.y);
    if (here <= 0.0) continue;
    // One lies in arcs around the middle; the flow has drawn the others out along the radius, many times longer than wide.
    float cells = k == 0 ? 2.0 : k == 1 ? 7.0 : k == 2 ? 11.0 : k == 3 ? 17.0 : 26.0;
    vec2 at = k == 0
      ? vec2((along + 0.2 * bend.x + 0.035 * bend2.x) * 3.1 / uPatternScale, (around + 0.14 * bend.y + 0.02 * bend2.y) * cells)
      : vec2(along * 1.15 + 0.5 * bend.x + float(k) * 3.7, (around + 0.055 * bend.y + 0.014 * bend2.y) * cells);
    float n = ringNoise(at, cells, s) + 0.35 * ringNoise(at * 2.0 + 0.5, cells * 2.0, s + 1u);
    // How fast the sheet changes per radius of the disc, for the width of its lines on the screen.
    float rows = k == 0 ? 5.6 / uPatternScale : 0.32 * cells / max(along, 0.3);
    n += 0.03 * crinkle + 0.05 * streak;
    // Seen from above, a folded sheet is thickest at the fold and thins out behind it with the root of the distance: a
    // hair-thin line, and on one side of it a faint veil. Several folds follow each other, now close, now apart.
    float pixel = footprint * rows;
    float apart = 0.05 + 0.13 * smoothstep(-0.5, 0.6, noise(d * 0.9 + float(k) * 3.1, s + 6u));
    float veil = 0.0;
    for (int j = 0; j < 3; j++) {
      // Each fold drifts on its own, or they would lie in rings around the crest of the sheet.
      float drift = noise(d * 1.9 + float(k) * 5.7 + float(j) * 9.1, s + 9u + uint(j));
      float behind = n - (j == 0 ? 0.0 : apart * float(j) * (1.0 + 0.4 * float(j)) + 0.22 * drift);
      float thin = 0.009 + 0.004 * float(j);
      // A line drawn wider than it is must be fainter, or the pattern would grow with the distance.
      float line = behind < 0.0 ? exp(behind / (0.25 * thin + 0.7 * pixel)) : sqrt((thin + pixel) / (behind + thin + pixel)) * exp(-behind / 0.12);
      // No fold can be followed for long: a closed outline would look like a dried stain.
      float held = smoothstep(-0.05, 0.6, drift + 0.55 * crinkle);
      veil += (j == 0 ? 1.0 : j == 1 ? 0.75 : 0.55) * held * sqrt(thin / (thin + pixel)) * line;
    }
    sum += (0.7 + 0.75 * share) * here * veil * max(0.8 + 1.7 * streak + 0.4 * crinkle, 0.0);
  }
  return 1.0 - exp(-1.05 * max(sum, 0.0));
}
#endif

// Pigments share the light between them, so the darker one has more say than its amount.
vec4 pigments(vec4 c, vec4 d, float v) {
  vec3 both = exp(mix(log(max(c.rgb, 0.004)), log(max(d.rgb, 0.004)), v));
  return vec4(mix(mix(c.rgb, d.rgb, v), both, 0.5), mix(c.a, d.a, v));
}

// Compound flows outwards from the middle when the press closes, so every pattern is stretched along the radius.
// Returns colour in rgb and opacity in a.
vec4 pressing(vec2 p) {
  float r = length(p);
  float angle = atan(p.y, p.x);
  uint seed = uPatternSeed;
  vec4 base = uColors[0];
  float pixel = 0.5 * (length(dFdx(p)) + length(dFdy(p)));
#if PATTERN == 1
    // The second compound is a little of another colour stirred into the first: a density, with every tone between the two
    // colours, and never a border.
    float footprint = pixel / uDiscRadius;
    vec4 c = base;
    for (int i = 1; i < uColorCount; i++) {
      float share = uPatternAmount / (0.75 + 0.25 * float(uColorCount - 1));
      c = pigments(c, uColors[i], veils(p, share, footprint, seed + uint(i) * 211u));
    }
    return c;
#endif
#if PATTERN == 2
    // Granules strewn over the puck. The press drags each one outwards and smears it on its way. It comes to rest at the
    // outer end as a blunt, full head; behind it the colour thins out in fine grain towards the middle.
    // They lie in bundles with bare vinyl between them. A streak is longer than it is wide, so the
    // search goes by angle: one streak for each sector of each layer, whatever its length.
    vec4 c = base;
    int sectors = int(clamp(0.436 * uDiscRadius / uPatternScale, 12.0, 220.0));
    float around = (angle / 6.2831853 + 0.5) * float(sectors), arc = 6.2831853 / float(sectors);
    for (int layer = 0; layer < 9; layer++) {
      uint s = seed + 40u + uint(layer) * 101u;
      float place = around + float(layer) * 0.37;
      int cell = int(floor(place));
      for (int k = -1; k <= 1; k++) {
        uint h = hash2(ivec2(wrapped(cell + k, sectors), layer), s);
        // No streak is wider than this, slanted as it may be. Most end here, before the costly part.
        float across = r * sin((float(cell + k) + 0.15 + 0.7 * unit(mixBits(h + 4u)) - place) * arc);
        if (abs(across) > 5.0 * uPatternScale + 0.02 * uDiscRadius + 2.0 * pixel) continue;
        // The puck is never quite in the middle: one side gets more of them, and there they get further.
        float side = (float(cell + k) + 0.5 - float(layer) * 0.37) / float(sectors);
        float lot = ringNoise(vec2(0.5, side * 3.0), 3.0, seed + 9u) + 0.6 * ringNoise(vec2(0.5, side * 11.0), 11.0, seed + 10u);
        float crowd = 1.0 + 1.1 * lot;
        if (unit(h) > (0.1 + 1.15 * uPatternAmount) * crowd) continue;
        float reach = unit(mixBits(h + 1u)), pace = unit(mixBits(h + 2u)), body = unit(mixBits(h + 3u));
        // They come to rest anywhere between the label and the rim, and some run off it.
        float far = 0.36 + 0.72 * mix(reach * reach, reach, 0.6) * (1.0 + 0.16 * lot);
        float head = far * uDiscRadius;
        float along = r - head;
        float wide = uPatternScale * (0.5 + 0.7 * body + 1.9 * body * body * body);
        float kind = unit(mixBits(h + 8u)), draw = unit(mixBits(h + 9u));
        // Some were hardly dragged and stay drops; the others leave trails of four to twenty times their width.
        float tail = min(wide * (kind < 0.16 ? 1.6 + 2.0 * draw : 7.0 + 34.0 * pace * pace + 8.0 * draw), head - 0.24 * uDiscRadius);
        if (along > 1.8 * wide + pixel || along < -tail) continue;
        across += along * 0.05 * (unit(mixBits(h + 5u)) - 0.5);
        if (abs(across) > 1.3 * wide + 2.0 * (pixel + 0.12)) continue;
        float lean = 40.0 * unit(mixBits(h + 10u)), back = clamp(-along / tail, 0.0, 1.0);
        // Half of the trails run out in a point, the others keep most of their width. A few of the larger heads are wider than their trail.
        float style = unit(mixBits(h + 16u)), bulb = 0.3 * smoothstep(0.72, 0.85, unit(mixBits(h + 17u))) * smoothstep(0.3, 0.6, body);
        // How deep it lies in the disc: the deeper, the paler and the softer, and every trail sinks on its way in.
        float deep = unit(mixBits(h + 6u));
        deep = deep * deep * deep;
        float girth = wide * mix(1.0, style < 0.5 ? 0.12 + 0.2 * draw : 0.65 + 0.4 * draw, back) * (1.0 - bulb * smoothstep(0.3, 3.2, -along / wide));
        float lane = across / girth + 0.12 * noise(vec2(along / (4.0 * wide), lean), h + 11u);
        float broad = noise(vec2(along / (8.0 * wide), lane * 1.7 + lean), h);
        // Grain, drawn out along the flow. What a pixel cannot hold is left out.
        vec2 crumb = mat2(0.97, 0.24, -0.24, 0.97) * vec2(along * 0.5, across);
        float grains = 0.0;
        for (int j = 0; j < 4; j++) {
          float size = j == 0 ? 0.9 : j == 1 ? 0.45 : j == 2 ? 0.23 : 1.8;
          float seen = 1.0 - smoothstep(0.14, 0.4, pixel / size);
          if (seen > 0.0) grains += (j == 0 ? 0.5 : j == 3 ? 0.4 : 0.65) * seen * noise(crumb / size + lean, h + 14u + uint(j));
        }
        float soft = pixel / girth + 0.08 + 0.22 * deep + 0.16 * back;
        // Heads are round, blunt or drawn out like the tip of a spear.
        float shape = unit(mixBits(h + 15u)), front = max(along, 0.0) / ((0.5 + 1.2 * shape * shape) * wide);
        float flank = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, length(vec2(lane, front)) + 0.16 * grains * smoothstep(0.0, 0.2, back)
          + 0.26 * noise(vec2(along, across) / (0.95 * wide) + lean, h + 13u) * (1.0 - smoothstep(0.0, 4.0 * wide, -along)));
        // The head is full. From there the colour gets steadily thinner, first in the grain and at the sides, until it is gone.
        float lump = 1.0 - smoothstep(0.2, 3.4, -along / wide + 0.8 * broad);
        float lost = (0.25 + 0.45 * unit(mixBits(h + 18u))) * sqrt(back) + 0.1 * abs(lane) * smoothstep(0.0, 0.3, back);
        float dense = 1.0 - lost + 0.14 * broad + (0.65 + 0.75 * unit(mixBits(h + 19u))) * grains * smoothstep(0.0, 0.3, lost);
        // It falls apart where it ends, each lane at another place, never along a line.
        float last = back + 0.2 * noise(vec2(lane * 1.4 + lean, 0.5), h + 12u) + 0.16 * grains + 0.22 * lane * lane;
        float v = flank * mix(clamp(dense, 0.0, 0.96), 0.97, lump) * (1.0 - smoothstep(0.4 + 0.15 * draw, 0.86, last)) * (1.0 - 0.62 * deep);
        int pick = 1 + int(mixBits(h + 7u) % uint(max(uColorCount - 1, 1)));
        // The thick end lets the least light through.
        vec4 own = uColors[pick];
        own.rgb *= mix(1.0, 0.82, lump);
        c = pigments(c, own, v);
      }
    }
    return c;
#endif
#if PATTERN == 3
    // Compounds laid into each other and turned once by the press: bands that wind outwards and melt together. Streaks of
    // either colour run along the bands, never across them.
    float count = float(uColorCount);
    vec2 d = p / uDiscRadius;
    float sway = 0.17 * melted(d * 1.3, seed) + 0.03 * noise(d * 3.4, seed + 3u);
    float s = fract(angle / 6.2831853 + unit(mixBits(seed)) + 3.5 / uPatternScale * sqrt(r / uDiscRadius) + sway);
    // How fast the bands follow each other, per pixel: it decides which streaks can still be seen.
    float pace = pixel * 1.75 / uPatternScale / sqrt(max(r, 1.0) * uDiscRadius);
    float lanes = 0.0;
    for (int k = 0; k < 4; k++) {
      float cells = k == 0 ? 5.0 : k == 1 ? 13.0 : k == 2 ? 31.0 : 79.0;
      lanes += (k == 0 ? 0.5 : k == 1 ? 0.42 : k == 2 ? 0.3 : 0.2) * (1.0 - smoothstep(0.3, 0.9, pace * cells)) * ringNoise(vec2(r * (0.02 + 0.008 * float(k)) + 2.0 * d.x, s * cells), cells, seed + 21u + uint(k));
    }
    // The amount widens the other colours at the cost of the base.
    float own = mix(1.0, 1.0 / count, min(2.0 * uPatternAmount, 1.0)) * (uPatternAmount > 0.5 ? mix(1.0, 0.35, 2.0 * uPatternAmount - 1.0) : 1.0);
    vec4 c = base;
    float width = (1.0 - own) / max(count - 1.0, 1.0);
    for (int i = 1; i < uColorCount; i++) {
      float from = own + width * float(i - 1);
      // One side of a band is fuller, the other runs out slowly. The last one has run out where the next turn begins.
      float rise = min(0.2 * width + 0.03, 0.8 * own) + pace, fall = 0.72 * width;
      float v = smoothstep(from - rise, from + 0.35 * rise, s) * (1.0 - smoothstep(from + width - fall, i == uColorCount - 1 ? 1.0 : from + width + 0.2 * width, s));
      v = clamp(v + 1.5 * lanes * v * (1.0 - v) * 1.6, 0.0, 1.0);
      // A breath of it lies in the base as well, and it is nowhere quite pure.
      c = pigments(c, uColors[i], clamp(v * (0.93 + 0.12 * lanes) + 0.16 * max(lanes, 0.0) * (1.0 - v), 0.0, 1.0));
    }
    return c;
#endif
#if PATTERN == 4
    // Slices laid side by side. Their borders stay nearly straight; the flow drags a breath of one colour over the other.
    float count = float(uColorCount);
    float turn = angle / 6.2831853 + 0.5 + unit(mixBits(seed));
    float s = fract(turn) * count;
    int i = int(s) % uColorCount;
    float before = fract(s) * 6.2831853 * r / count, after = (1.0 - fract(s)) * 6.2831853 * r / count;
    bool nearer = before < after;
    int other = (nearer ? i + uColorCount - 1 : i + 1) % uColorCount;
    // Both sides of a border must see the same waves, so its number is what seeds them.
    uint line = seed + 70u + 13u * uint(nearer ? i : (i + 1) % uColorCount);
    float wave = 2.0 * uPatternAmount * (6.0 * noise(vec2(r * 0.017, 0.5), line) + 0.7 * noise(vec2(r * 0.06, 2.5), line + 1u) + 0.06 * noise(vec2(r * 0.4, 4.5), line + 2u));
    // Where slices meet under the label there is no room for waves.
    wave *= smoothstep(8.0, 45.0, r);
    float off = (nearer ? before : -after) - wave;
    vec4 left = uColors[nearer ? other : i], right = uColors[nearer ? i : other];
    float soft = 0.4 + 1.6 * uPatternAmount + pixel;
    float v = smoothstep(-soft, soft, off);
    float streak = 0.6 + 0.5 * noise(vec2(r * 0.22, off * 0.35), line + 3u);
    float haze = uPatternAmount * 0.75 * streak * exp(-abs(off) / (1.5 + 5.0 * uPatternAmount));
    return pigments(left, right, off < 0.0 ? max(v, haze * 0.5 * (unit(mixBits(line)) < 0.5 ? 1.0 : 0.25)) : min(v, 1.0 - haze * 0.5 * (unit(mixBits(line)) < 0.5 ? 0.25 : 1.0)));
#endif
#if PATTERN == 5
    // A puck of another colour in the middle, laid between two of the base. It spreads as a puddle does: never in the middle,
    // with a few smooth bulges and a rather narrow border. An opaque base closes over it as a veil, so the colour is pale
    // at the border and full only near the label; in a clear or dyed base it is full everywhere.
    vec4 c = base;
    float reach = uDiscRadius * (0.45 + 0.42 * uPatternAmount);
    float buried = smoothstep(0.45, 0.85, base.a);
    for (int i = 1; i < uColorCount; i++) {
      uint s = seed + uint(i) * 31u;
      float aside = 6.2831853 * unit(mixBits(s + 11u));
      vec2 away = vec2(cos(aside), sin(aside));
      vec2 q = p - 0.2 * reach * away;
      float turn = atan(q.y, q.x) / 6.2831853 + 0.5;
      // A slight bend of the angle, so that no bulge is the mirror image of another.
      float bent = turn + 0.035 * ringNoise(vec2(0.5, turn * 4.0), 4.0, s + 5u);
      float lobes = 0.2 * ringNoise(vec2(0.5, bent * 3.0), 3.0, s) + 0.13 * ringNoise(vec2(0.5, bent * 5.0), 5.0, s + 1u)
        + 0.03 * ringNoise(vec2(0.5, bent * 13.0), 13.0, s + 4u);
      float edge = reach * (1.0 + lobes);
      float off = length(q) - edge;
      // The border is narrow on most of its way and runs out softly in one or two places.
      float loose = smoothstep(0.1, 0.7, ringNoise(vec2(0.5, bent * 3.0), 3.0, s + 2u));
      float soft = mix(0.8, mix(1.0, 3.6, loose), buried) + pixel;
      float whole = 1.0 - smoothstep(-soft, soft, off);
      // The thick middle of the puck was pushed to one side as well, a little differently.
      vec2 q2 = p - 0.1 * reach * vec2(cos(aside + 0.9), sin(aside + 0.9));
      float depth = length(q2) / (reach * (1.0 + 0.6 * lobes));
      float full = 1.0 - smoothstep(0.5, 1.02, depth);
      // A dark colour takes very little to win over the base: a black core is nearly black up to its border.
      float dark = 1.0 - smoothstep(0.02, 0.2, dot(uColors[i].rgb, vec3(0.2126, 0.7152, 0.0722)));
      float thin = mix(0.52, 0.985, dark);
      float dust = whole * mix(thin, 0.99, full);
      // Grains of the colour, a few tenths of a millimetre wide, show where it lies thin. Where they cannot be seen
      // singly, their mean stays.
      float grains = 0.0;
      for (int k = 0; k < 3; k++) {
        float size = k == 0 ? 0.8 : k == 1 ? 0.42 : 0.23;
        float seen = 1.0 - smoothstep(0.1, 0.27, pixel / size);
        if (seen > 0.0) grains += (k == 0 ? 0.22 : 0.55) * seen * noise(mat2(0.8, 0.6, -0.6, 0.8) * p / size, s + 7u + uint(k));
      }
      dust = clamp(dust + 0.8 * grains * dust * (1.0 - dust), 0.0, 1.0);
      c = pigments(c, uColors[i], mix(whole * 0.98, dust, buried));
      reach *= 0.68;
    }
    return c;
#endif
#if PATTERN == 0 || PATTERN == 6
  return base;
#endif
}
`;

/**
 * Record compound with its grooves.
 *
 * A groove is a V cut at 45 degrees with a round bottom and round shoulders, between strips of flat land. When a pixel
 * holds whole grooves, the light is summed over the slopes they contain; when a pixel is smaller than a groove, the real
 * profile is used. Coverage is integrated exactly over the pixel, so rings never beat against the pixel grid.
 */
export const vinylFragment = /* glsl */ `
${surfaceHeader}
${patternGlsl}
${imageGlsl}
uniform sampler2D uTurns;      // turns since the first groove, one texel per step of radius
uniform sampler2D uGrooves;    // share of groove, loudness, pitch
uniform vec2 uGrooveRange;     // inner and outer radius
uniform float uGrooveSteps;
uniform float uSide;           // +1 or -1: direction in which the spiral runs, seen from this side
uniform sampler2D uPicture;
uniform mat3 uPictureMatrix;
uniform vec3 uBlank;           // where the picture does not reach
uniform float uIor;
uniform float uPolish;         // roughness of the land and the smooth areas
uniform float uThickness;      // relative to a standard pressing
// A clear disc is drawn twice. CLEAR 1 lets the scene behind through, CLEAR 2 adds light.
#ifdef CLEAR
uniform sampler2D uScene;      // everything behind this record, drawn beforehand
uniform sampler2D uSceneDepth;
uniform vec2 uSceneScale;      // part of those two in use
uniform vec2 uSceneRange;      // near and far plane
uniform mat4 uToScene;

// Distance from the camera, along its axis, of what stands at this place in the picture.
float sceneAt(vec2 at) {
  float d = textureLod(uSceneDepth, at * uSceneScale, 0.0).r;
  return uSceneRange.x * uSceneRange.y / (uSceneRange.y - d * (uSceneRange.y - uSceneRange.x));
}
// What stands behind, as the grooves show it. Their walls turn a ray by up to 28 degrees towards the middle or the rim, so
// a print that touches the record stays sharp and one further away is smeared along the radius, never along the groove.
vec4 sceneSpread(vec3 n, vec3 radial, float nv) {
  vec4 here = uToScene * vec4(vPosition, 1.0);
  vec2 at = here.xy / here.w * 0.5 + 0.5;
  float beyond = clamp(sceneAt(at), here.w + 0.5, here.w + 400.0);
  vec3 hit = vPosition + (vPosition - cameraPosition) * ((beyond - here.w) / here.w);
  float gap = clamp(dot(vPosition - hit, n), 1.0, 80.0);
  float reach = 0.53 * gap * (1.0 + 0.5 * min(sqrt(1.0 - nv * nv) / nv, 2.0));
  vec2 size = vec2(textureSize(uScene, 0));
  vec4 end = uToScene * vec4(hit + radial * reach, 1.0);
  float pixels = length((end.xy / end.w * 0.5 + 0.5 - at) * uSceneScale * size);
  float level = clamp(log2(max(pixels * 0.3, 1.0)), 0.0, 5.0);
  vec2 rim = 0.5 * exp2(level) / (size * uSceneScale);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 8; i++) {
    // Half of these rays meet a straight wall and turn by the full angle, the others a rounded part.
    int k = i >> 1;
    float m = (k == 0 ? 0.12 : k == 1 ? 0.48 : k == 2 ? 0.88 : 1.04) * ((i & 1) == 0 ? 1.0 : -1.0);
    vec4 q = uToScene * vec4(hit + radial * (reach * m), 1.0);
    vec2 u = q.xy / q.w * 0.5 + 0.5;
    // Something in front of the record there would not be seen through it.
    if (sceneAt(u) < q.w - 1.1 * gap / nv - 2.0) u = at;
    sum += textureLod(uScene, clamp(u, rim, 1.0 - rim) * uSceneScale, level);
  }
  return sum / 8.0;
}
#endif

float turnsAt(float r) {
  float x = clamp((r - uGrooveRange.x) / (uGrooveRange.y - uGrooveRange.x), 0.0, 1.0) * (uGrooveSteps - 1.0);
  float i = min(floor(x), uGrooveSteps - 2.0);
  float a = texelFetch(uTurns, ivec2(int(i), 0), 0).r;
  float b = texelFetch(uTurns, ivec2(int(i) + 1, 0), 0).r;
  return mix(a, b, x - i);
}
// Length of groove between 0 and x, for grooves of half-width w centred on every whole number, in turns.
float covered(float x, float w) {
  float i = floor(x + 0.5);
  return i * 2.0 * w + clamp(x - i, -w, w);
}
// Slope across one groove. x: distance from its centre in half-widths.
float profile(float x) {
  float a = abs(x);
  float s = a < 0.1 ? a / 0.1 : a < 0.86 ? 1.0 : a < 1.0 ? (1.0 - a) / 0.14 : 0.0;
  return sign(x) * s;
}
// Light from the parts of the surface with this slope. variance: of the slope, across and along the groove. polish: of the
// surface itself. A slope counts from the face of the disc; on a steep wall the same change of slope turns it by less.
vec3 facet(vec3 n, vec3 radial, vec3 around, vec3 v, vec2 slope, vec2 variance, float polish) {
  vec3 m = normalize(n - radial * slope.x - around * slope.y);
  float mv = dot(m, v);
  float nv = dot(n, v);
  if (mv <= 0.0 || nv <= 0.0) return vec3(0.0);
  vec3 r = reflect(-v, m);
  float mn = dot(m, n);
  // Shadowing and masking of a V-shaped cavity (Cook and Torrance, 1982).
  float open = min(1.0, 2.0 * mn * min(nv, max(dot(n, r), 0.0)) / mv);
  float seen = mv / (mn * nv);
  vec3 t = normalize(radial - m * dot(radial, m));
  vec3 b = cross(m, t);
  float flat2 = mn * mn;
  vec3 spread = vec3(variance * vec2(flat2 * flat2, flat2) + polish, 0.0);
  return studioCoat(vPosition, m, v, t, b, spread, uIor, 1.0, fresnel(mv, uIor)) * (open * seen);
}
// Light left after a path through dyed compound, in thicknesses of a standard record.
vec3 dye(vec4 body, float path) {
  return pow(max(body.rgb, vec3(0.002)), vec3(1.15 * path * body.a));
}
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vPosition);
  vec2 p = vUv;
  float r = length(p);
  vec2 out2 = r > 0.0 ? p / r : vec2(1.0, 0.0);
  vec3 t = normalize(vTangent.xyz - n * dot(n, vTangent.xyz));
  vec3 b = cross(n, t) * vTangent.w;
  vec3 radial = normalize(t * out2.x + b * out2.y);
  vec3 around = cross(n, radial);

  float pixel = max(length(vec2(dFdx(r), dFdy(r))), 1e-5);
  // Taken here because a derivative inside a branch has no defined value.
  vec2 px = dFdx(p), py = dFdy(p);
  // On a tight curve the normal turns inside one pixel; that turn is roughness too.
  vec3 nx = dFdx(vNormal);
  vec3 ny = dFdy(vNormal);
  float turning = min(0.35 * (dot(nx, nx) + dot(ny, ny)), 0.15);
  float flatness = abs(dot(n, normalize(cross(t, b))));
  float smooth2 = uPolish * uPolish + turning;
  float range = uGrooveRange.y - uGrooveRange.x;
  vec4 g = textureGrad(uGrooves, vec2((r - uGrooveRange.x) / range, 0.5), vec2(1.5 * pixel / range, 0.0), vec2(0.0));
  float share = g.x * step(uGrooveRange.x, r) * step(r, uGrooveRange.y);
  float loud = g.y;
  // Turns are counted inwards. The filter is a little wider than a pixel.
  float along = uSide * atan(p.y, p.x) / 6.2831853;
  float before = turnsAt(r + 0.75 * pixel) - along;
  float after = turnsAt(r - 0.75 * pixel) - along;
  float footprint = max(after - before, 1e-5);
  float pitch = 1.5 * pixel / footprint;
  float halfWidth = share * 0.5;
  float width = max(halfWidth * pitch, 1e-4);
  float cover = 0.0, close = 0.0, mean = 0.0, square = 0.0, lean = 0.0;
  if (share > 0.0005) {
    cover = clamp((covered(after, halfWidth) - covered(before, halfWidth)) / footprint, 0.0, 1.0);
    // Close to one turn per pixel the rings would still beat against the pixel grid: go over to the average.
    cover = mix(cover, share, smoothstep(0.35, 0.8, footprint));
    close = 1.0 - smoothstep(0.5, 1.4, pixel / width);
  }
  // The music turns the groove from side to side. Its angle is the speed of the stylus across the groove over the speed of
  // the groove below it, which falls towards the label. Medium loudness is 1.6 cm/s root mean square at 33 1/3 turns a minute: on a photograph of
  // a real side the highlights fade over 2.9 degrees at 80 mm and 1.4 at 140, as 1.4 cm/s would.
  // A single turn is never evenly loud: beats and pauses follow each other along the groove, and the next turn has others.
  // That is the grain in the streaks of a real side, and the sparks where they fade out. Each size of grain fades as a
  // pixel outgrows it.
  if (loud > 0.01) {
    float level = 0.0, power = 0.0;
    for (int i = 0; i < 4; i++) {
      float size = i == 0 ? 0.22 : i == 1 ? 0.45 : i == 2 ? 1.0 : 2.3;   // across the grooves, in millimetres
      float seen = 1.0 - smoothstep(0.35, 0.9, pixel / size);
      if (seen <= 0.0) continue;
      float strength = (i == 0 ? 0.25 : i == 1 ? 0.35 : i == 2 ? 0.38 : 0.3) * seen;
      // Whole cells around the disc, so that the pattern closes.
      float cells = floor(6.2831853 * uGrooveRange.y / (size * 14.0));
      level += strength * ringNoise(vec2(r / size, (atan(p.y, p.x) / 6.2831853 + 0.5) * cells), cells, uint(211 + i));
      power += strength * strength;
    }
    // The mean square of this factor is 1, so the light only moves. The noise has a variance of about 0.13.
    loud *= exp(level - 0.13 * power);
  }
  float turned = min(9.0 * loud / max(r, 1.0), 0.35);
  // The wave itself. Every turn leans its own way every few tenths of a millimetre, and where a highlight fades, some
  // still lean towards the lamp: dashes one groove wide. The averaged frames gather them; what a pixel cannot hold is
  // spread, so the sum of the light stays.
  float wave1 = 0.0, sway = 0.0, unseen = 1.0;
  if (loud > 0.01 && footprint < 4.5) {
    float turn = 0.5 * (before + after);
    float index = floor(turn + 0.5);
    // Measured along the middle of the groove: with the radius of the place itself, the wave would lie askew in it.
    float arc = atan(p.y, p.x) * (r + (turn - index) * pitch);
    vec2 aside = vec2(-out2.y, out2.x);
    float step1 = length(vec2(dot(px, aside), dot(py, aside)));
    // One turn stands for all in the pixel, whose sparks average out with the root of their number. Even a single turn has
    // two walls and a lens in front of it. Tones too high to be drawn always stay in the spread.
    float alone = 0.62 / sqrt(max(footprint, 1.0)) * (1.0 - smoothstep(1.5, 4.5, footprint));
    // A loud passage lasts for several millimetres of its own turn, and the next turn carries another. So the sparks stand
    // in rows along the groove. The mean square of this factor is 1 as well.
    float row = 0.9 * noise(vec2(arc / 7.0, index * 5.1), 29u) + 0.8 * noise(vec2(arc / 2.6, index * 5.1), 31u);
    float passage = mix(1.0, exp(row - 0.19), alone);
    turned = min(turned * passage, 0.35);
    for (int i = 0; i < 4; i++) {
      // Length of the wave in millimetres (110 Hz, 330 Hz, 920 Hz and 2 kHz halfway in) and its share of the squared angle.
      float wave = i == 0 ? 3.1 : i == 1 ? 1.05 : i == 2 ? 0.38 : 0.17;
      float part = i == 0 ? 0.03 : i == 1 ? 0.2 : i == 2 ? 0.45 : 0.32;
      // A wave shorter than a few pixels only spreads the light.
      float shown = (1.0 - smoothstep(0.25, 0.9, step1 / wave)) * alone;
      if (shown <= 0.0) continue;
      unseen -= part * shown * shown;
      // The slope of this noise has a root mean square of 0.87.
      float angle = turned * sqrt(part) * shown / 0.87;
      vec2 at = vec2(arc / wave, index * 7.3);
      float a = noise(at, uint(17 + i)), c = noise(at + vec2(0.05, 0.0), uint(17 + i));
      sway += angle * wave * a;
      wave1 += angle * (c - a) / 0.05;
    }
  }
  if (close > 0.0) {
    float turn = 0.5 * (before + after);
    float x = (turn - floor(turn + 0.5)) * pitch + sway;
    for (int i = -2; i <= 2; i++) {
      // Turns count inwards, so the slope along the radius has the opposite sign.
      float s = -profile((x + float(i) * 0.3 * pixel) / width);
      mean += s * 0.2;
      square += s * s * 0.2;
    }
    lean = wave1 * mean;
  }

  float nv = clamp(dot(n, v), 0.02, 1.0);
  vec4 body = pressing(p);
#if PATTERN == 6
  // Half a pixel inside the rim, or the soft border of the image would draw a line around the disc.
  vec4 art = imageAt(uPicture, uPictureMatrix, p * min(1.0, (uDiscRadius - max(0.5 * pixel, 0.02)) / max(r, 1.0)));
  body = vec4(mix(uBlank, art.rgb, art.a), 1.0);
#endif
#if PATTERN != 6
  // Light goes back and forth between the walls of a groove and deepens in colour. The chosen colour is what grooves show,
  // so the smooth bands between songs and the run-out are a little paler.
  body.rgb /= mix(vec3(1.0), 0.78 + 0.22 * body.rgb, 1.0 - share);
#endif
  // Opacity stands for the amount of pigment. A little only dyes the compound; much of it also scatters light back.
  float milk = body.a * body.a * body.a;
  float enter = 1.0 - fresnel(nv, uIor);
#ifdef CLEAR
  // Colour deepens with the distance light travels in the compound.
  float bent = sqrt(1.0 - (1.0 - nv * nv) / (uIor * uIor));
  float path = uThickness * (1.0 + 2.5 * (1.0 - flatness)) / bent;
  vec3 pass = (1.0 - milk) * dye(body, path);
  // Grooves in both faces, by tracing rays (prototypes/clear): through flat land the view is straight, a wall at 45
  // degrees turns it by 28 degrees, and what a wall mirrors inside comes back to the front.
  float s = mix(share, cover, close);
  float straight = 1.0 - s * (1.75 - 1.17 * s);
  float turnedAside = s * (1.08 - 0.72 * s);
  float leave = enter * enter;
#if CLEAR == 1
  vec3 seen = pass * leave;
  // The page behind a transparent picture shows through every part that is not mirrored.
  color = vec4(seen * straight, 1.0 - dot(seen, vec3(0.2126, 0.7152, 0.0722)) * (straight + turnedAside));
  return;
#endif
#endif

  // One loop over all the slopes, so that the lights are compiled into the shader once. Steps 0 to 7 stand for whole
  // grooves: land, five slopes of the curved parts, two walls. Step 8 is the real profile. The shares follow profile().
  vec3 light = vec3(0.0);
  float turned2 = turned * turned;
  for (int i = 0; i < 9; i++) {
    float weight = 1.0 - cover;
    vec2 slope = vec2(0.0);
    vec2 variance = vec2(0.0003 * step(0.0005, share), 0.0);
    if (i == 8) {
      weight = close;
      slope = vec2(mean, lean);
      variance = vec2(max(square - mean * mean, 0.0) + 0.0008, 0.0002 + turned2 * unseen * square);
    } else {
      if (i > 5) {
        // A cut wall is straight.
        weight = cover * 0.38;
        slope.x = i == 6 ? 1.0 : -1.0;
        slope.y = slope.x * wave1;
        variance = vec2(0.0003, turned2 * unseen + 0.0002);
      } else if (i > 0) {
        weight = cover * 0.24 / 5.0;
        slope.x = float(i - 3) * 0.4;
        // Turning the groove about the axis of the disc leans a flat part less than a steep one.
        variance = vec2(0.0133, turned2 * (slope.x * slope.x + 0.0133) + 0.0002);
      }
      weight *= 1.0 - close;
    }
#ifdef CLEAR
    // The far face mirrors as well, seen through the compound.
    vec3 share2 = weight * (i == 0 ? 1.0 + 0.9 * straight * pass * dye(body, path) : vec3(1.0));
#else
    float share2 = weight;
#endif
    if (weight > 1e-4) light += facet(n, radial, around, v, slope, variance, smooth2) * share2;
  }

  // Light that meets both walls of a groove. Two mirrors at a right angle act as one that contains the groove.
  vec3 local = vec3(dot(v, radial), dot(v, around), dot(v, n));
  float both = cover * 0.76 * (1.0 - close) * max(1.0 - abs(local.x) / max(local.z, 1e-3), 0.0);
  vec3 returned = vec3(0.0);
#ifdef CLEAR
  // The grooves of the far face do the same from inside, and lose nothing.
  returned = pass * dye(body, path) * (leave * (1.0 - straight - turnedAside));
  // Much of it has met a rounded part or a third wall and comes from anywhere.
  light += 0.35 * returned * studioDiffuse(vPosition, n);
  returned *= 0.2;
#endif
  if (both > 1e-4 || returned.g + returned.r + returned.b > 1e-4) {
    float across = length(local.xz);
    vec3 m = (radial * local.x + n * local.z) / across;
    vec3 mt = normalize(radial - m * dot(radial, m));
    vec3 mb = cross(m, mt);
    float twice = fresnel((local.z + local.x) * 0.70711, uIor) * fresnel((local.z - local.x) * 0.70711, uIor);
    // How this mirror moves when the groove turns.
    vec3 moved = (radial * local.y + around * local.x) / across;
    vec2 k = vec2(dot(moved, mt), dot(moved, mb));
    vec3 spread = turned2 * vec3(k * k, k.x * k.y) + vec3(vec2(2.0 * smooth2 + 0.0005), 0.0);
    light += studioSpecular(vPosition, m, v, mt, mb, spread) * (twice * both + returned);
  }

#ifdef CLEAR
  vec4 beyond = sceneSpread(n, radial, nv);
  light += pass * leave * turnedAside * beyond.rgb;
#endif
  vec3 glow = body.rgb * milk;
  color = vec4(min(light, 6.0) + glow * studioDiffuse(vPosition, n) * enter, 1.0);
#ifdef CLEAR
  // Added over a clear disc, this light covers nothing: the first pass has already set how much is covered.
  color.a = 0.0;
  if (uBehind.w < 0.5) {
    // On a page it has to be stored as a colour and an opacity, and the page mixes screen values. Divided by the little
    // that the disc covers, light would lose half of its brightness there. So it brings the opacity it needs to look
    // on a black page nearly as it does on a black backdrop; a tenth less, because the same step adds more to a page of
    // middle brightness. Where something solid stands behind, all is covered already.
    float covered = mix(1.0 - dot(pass * leave, vec3(0.2126, 0.7152, 0.0722)) * (straight + turnedAside), 1.0, clamp(beyond.a, 0.0, 1.0));
    vec3 shown = mix(12.92 * color.rgb, 1.055 * pow(max(color.rgb, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, color.rgb));
    shown *= mix(0.9, 1.0, smoothstep(0.6, 1.0, max(shown.r, max(shown.g, shown.b))));
    float needed = clamp(max(covered, max(shown.r, max(shown.g, shown.b))), 0.001, 1.0);
    if (needed < 1.0) {
      vec3 own = shown / needed;
      color.rgb = needed * mix(own / 12.92, pow((own + 0.055) / 1.055, vec3(2.4)), step(0.04045, own));
    }
    color.a = needed - covered;
  }
#endif
}`;
