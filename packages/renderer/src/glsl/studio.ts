/** Most softboxes one studio can hold. A fixed bound keeps the shaders free of recompilation. */
export const MAX_SOFTBOXES = 8;

/** Most flat parts that can cast a shadow at once: boards, panels and records. */
export const MAX_OCCLUDERS = 16;

/**
 * The analytic studio, shared by every material. All positions and directions are in world space, in millimetres.
 *
 * Lights are rectangles at a finite distance. `studioSpecular` returns the light seen by a mirror whose slope varies
 * around a mean: the spread of slopes is carried to the plane of each rectangle, where the rectangle is blurred by
 * exactly that amount. With no spread the reflection keeps a sharp edge at any resolution. test/reflection.test.ts
 * compares the formula with a simulation.
 */
export const studioGlsl = /* glsl */ `
uniform int uBoxCount;
uniform vec3 uBoxCenter[${MAX_SOFTBOXES}];
uniform vec3 uBoxAcross[${MAX_SOFTBOXES}];
uniform vec3 uBoxUp[${MAX_SOFTBOXES}];
uniform vec2 uBoxHalf[${MAX_SOFTBOXES}];
uniform vec3 uBoxRadiance[${MAX_SOFTBOXES}];
uniform float uBoxFalloff[${MAX_SOFTBOXES}];
uniform float uBoxFeather[${MAX_SOFTBOXES}];
uniform vec3 uRoomTop;
uniform vec3 uRoomBottom;
uniform vec4 uBehind;     // the visible backdrop, and 1 when there is one
// Flat parts that block light. Shape: half-sizes, then the radius of a hole in the middle; a negative third value makes
// a disc of radius x. Parts whose bit is set in uSelf do not shade this surface.
uniform int uOccluderCount;
uniform vec3 uOccluderCenter[${MAX_OCCLUDERS}];
uniform vec3 uOccluderAcross[${MAX_OCCLUDERS}];
uniform vec3 uOccluderUp[${MAX_OCCLUDERS}];
uniform vec3 uOccluderShape[${MAX_OCCLUDERS}];
uniform vec3 uOccluderTint[${MAX_OCCLUDERS}];   // light that passes through: black for board, a colour for clear vinyl
uniform int uSelf;
uniform float uReflections;

const float PI = 3.14159265359;

vec2 erf2(vec2 x) {
  vec2 x2 = x * x;
  vec2 k = 0.140012 * x2;
  // Rounding can push the difference just below zero, and its root would then be NaN.
  return sign(x) * sqrt(max(1.0 - exp(-x2 * (1.2732395 + k) / (1.0 + k)), 0.0));
}

// Share of a beam that the flat parts let through. The beam leaves p along d and widens by the given amounts per unit of
// length, so an edge close by casts a crisp shadow and a far one a soft shadow.
vec3 beamThrough(vec3 p, vec3 d, vec3 widenA, vec3 widenB, float reach) {
  vec3 through = vec3(1.0);
  for (int i = 0; i < ${MAX_OCCLUDERS}; i++) {
    if (i >= uOccluderCount) break;
    if ((uSelf & (1 << i)) != 0 || uOccluderShape[i].x <= 0.0) continue;
    vec3 across = uOccluderAcross[i];
    vec3 up = uOccluderUp[i];
    vec3 n = cross(across, up);
    float slant = dot(d, n);
    if (abs(slant) < 1e-4) continue;
    float t = dot(uOccluderCenter[i] - p, n) / slant;
    if (t <= 0.02 || t >= reach) continue;
    vec3 hit = p + d * t - uOccluderCenter[i];
    vec2 q = vec2(dot(hit, across), dot(hit, up));
    vec3 a = t * (widenA - d * (dot(widenA, n) / slant));
    vec3 b = t * (widenB - d * (dot(widenB, n) / slant));
    vec2 ma = vec2(dot(a, across), dot(a, up));
    vec2 mb = vec2(dot(b, across), dot(b, up));
    vec2 spread = sqrt(2.0 * (ma * ma + mb * mb)) + 0.05;
    vec3 shape = uOccluderShape[i];
    float covered = 1.0;
    if (shape.z >= 0.0) {
      vec2 e = 0.5 * (erf2((shape.xy - q) / spread) + erf2((shape.xy + q) / spread));
      covered = e.x * e.y;
    }
    float ring = shape.z < 0.0 ? shape.x : shape.z;
    if (ring > 0.0) {
      float l = length(q);
      vec2 radial = l > 1e-3 ? q / l : vec2(1.0, 0.0);
      // Both rims count, so a light larger than the disc is only partly blocked.
      vec2 e = erf2(vec2(ring - l, ring + l) / length(radial * spread));
      float disc = 0.5 * (e.x + e.y) * erf2(vec2(ring / length(radial.yx * spread))).x;
      covered *= shape.z < 0.0 ? disc : 1.0 - disc;
    }
    through *= 1.0 - covered * (1.0 - uOccluderTint[i]);
  }
  return through;
}

// The room around the lights: a vertical gradient, softened by roughness. The side of the camera is draped in black, as
// photographers do, so that a glossy cover seen face-on does not mirror the room over its print. What a surface mirrors at a
// glancing angle lies behind the product, and there stands the backdrop that the picture shows. It is not endless: towards
// the sides the room takes over.
vec3 roomRadiance(vec3 direction, float roughness) {
  float up = mix(direction.y, 0.0, roughness * 0.7);
  float drape = smoothstep(0.86, 0.985, direction.z) * (1.0 - roughness);
  vec3 room = mix(uRoomBottom, uRoomTop, smoothstep(-1.0, 1.0, up)) * (1.0 - 0.88 * drape);
  float behind = uBehind.a * smoothstep(0.42 - 0.4 * roughness, 1.0, -direction.z);
  return mix(room, uBehind.rgb, behind);
}

// Unpolarised Fresnel reflectance of a clear dielectric.
float fresnel(float cosine, float ior) {
  float c = clamp(cosine, 0.0, 1.0);
  float g = sqrt(ior * ior - 1.0 + c * c);
  float a = (g - c) / (g + c);
  float b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return 0.5 * a * a * (1.0 + b * b);
}

// What a surface mirrors of the light that comes in: ior 0 for a metal, whose colour is left to the caller; faces is 2 for a
// thin clear sheet, with light bouncing between its two sides.
float mirrorStrength(float cosine, float ior, float faces) {
  if (ior == 0.0) return 1.0;
  float r = fresnel(cosine, ior);
  return faces * r / (1.0 + (faces - 1.0) * r);
}

// cov: variance of the slope along t, along b, and their covariance.
//
// The slopes that show the lamp may lie far from the mean, where the same change of slope moves the reflection by another
// amount. So the movement is worked out for the slope that shows the nearest point of the lamp, not for the mean.
vec3 boxSpecular(int i, vec3 p, vec3 n, vec3 v, vec3 t, vec3 b, vec3 cov, float ior, float faces) {
  vec3 across = uBoxAcross[i];
  vec3 up = uBoxUp[i];
  vec3 facing = cross(across, up);
  vec3 centre = uBoxCenter[i] - p;
  float plane = dot(centre, facing);
  if (plane > -1e-3) return vec3(0.0);
  vec3 mirrored = reflect(-v, n);
  float toPlane = dot(mirrored, facing);
  // Where the mean slope mirrors the plane of the lamp. When it points away from that plane, only the direction counts.
  vec3 hit = toPlane < -1e-3 ? mirrored * (plane / toPlane) - centre : mirrored * 1e6;
  vec2 h = uBoxHalf[i];
  vec2 nearest = clamp(vec2(dot(hit, across), dot(hit, up)), -h, h);
  vec3 r = normalize(centre + across * nearest.x + up * nearest.y);
  vec3 m = normalize(v + r);
  float mn = dot(m, n);
  float above = smoothstep(0.0, 0.06, dot(r, n));
  if (mn < 0.2 || above <= 0.0) return vec3(0.0);
  // Counted from n. Where folds or grain tilt n, the axes t and b are still those of the flat surface.
  vec3 from = n - m / mn;
  vec2 slope = vec2(dot(from, t), dot(from, b));
  float mv = dot(m, v);
  float down = dot(r, facing);
  float reach = plane / down;

  vec3 dt = mn * (m * dot(m, t) - t);
  vec3 db = mn * (m * dot(m, b) - b);
  dt = 2.0 * (mv * dt + dot(dt, v) * m);
  db = 2.0 * (mv * db + dot(db, v) * m);
  dt = reach * (dt - r * (dot(dt, facing) / down));
  db = reach * (db - r * (dot(db, facing) / down));
  vec2 mt = vec2(dot(dt, across), dot(dt, up));
  vec2 mb = vec2(dot(db, across), dot(db, up));
  vec2 q = nearest - mt * slope.x - mb * slope.y;
  vec2 variance = max(mt * mt * cov.x + mb * mb * cov.y + 2.0 * mt * mb * cov.z, 0.0);
  vec2 feather = uBoxFeather[i] * h;
  vec2 spread = sqrt(2.0 * variance + feather * feather) + 0.5;
  vec2 seen = 0.5 * (erf2((h - q) / spread) + erf2((h + q) / spread));
  // A diffuser is brighter in front of its lamp than at its rim. A blurred reflection shows the average.
  vec2 rim = min(abs(q) / h, 1.0);
  vec2 blur = 2.0 * variance / (h * h);
  float lamp = 1.0 - uBoxFalloff[i] * dot(mix(rim * rim, vec2(1.0 / 3.0), blur / (blur + 0.5)), vec2(0.5));
  float amount = seen.x * seen.y * lamp * above;
  if (amount < 1e-4) return vec3(0.0);
  vec2 wide = sqrt(vec2(cov.x, cov.y));
  vec3 through = beamThrough(p, r, 2.0 * mv * t * wide.x, 2.0 * mv * b * wide.y, reach);
  // How much is mirrored depends on the slope too: at a silhouette, the slopes that show a lamp face the eye far more than
  // the mean does. Taken for the middle of the part of the lamp that is seen.
  float strength = 1.0;
  if (ior > 0.0) {
    vec2 wander = 1.6 * sqrt(variance);
    vec2 middle = 0.5 * (clamp(q - wander, -h, h) + clamp(q + wander, -h, h));
    vec3 there = normalize(centre + across * middle.x + up * middle.y);
    strength = mirrorStrength(sqrt(max(0.5 + 0.5 * dot(there, v), 0.0)), ior, faces);
  }
  return uBoxRadiance[i] * through * (amount * uReflections * strength);
}

// Light mirrored by a clear surface. The room fills the view from every slope, so the caller says how much of it is mirrored.
vec3 studioCoat(vec3 p, vec3 n, vec3 v, vec3 t, vec3 b, vec3 cov, float ior, float faces, float room) {
  vec3 light = room * roomRadiance(reflect(-v, n), clamp(sqrt(cov.x + cov.y) * 2.0, 0.0, 1.0));
  for (int i = 0; i < ${MAX_SOFTBOXES}; i++) {
    if (i >= uBoxCount) break;
    light += boxSpecular(i, p, n, v, t, b, cov, ior, faces);
  }
  return light;
}

// The same for a perfect mirror, or a metal of any colour.
vec3 studioSpecular(vec3 p, vec3 n, vec3 v, vec3 t, vec3 b, vec3 cov) {
  return studioCoat(p, n, v, t, b, cov, 0.0, 1.0, 1.0);
}

vec3 edgeForm(vec3 a, vec3 b) {
  float c = clamp(dot(a, b), -0.9999, 0.9999);
  return cross(a, b) * (acos(c) / sqrt(1.0 - c * c));
}

// Share of the hemisphere over n that a softbox fills, cosine weighted. Lambert's formula for a polygon, with the
// horizon treated as if the light were a sphere of the same size (Hill and Heitz, 2017).
float boxForm(int i, vec3 p, vec3 n) {
  vec3 c = uBoxCenter[i] - p;
  if (dot(c, cross(uBoxAcross[i], uBoxUp[i])) >= 0.0) return 0.0;
  vec3 x = uBoxAcross[i] * uBoxHalf[i].x;
  vec3 y = uBoxUp[i] * uBoxHalf[i].y;
  vec3 v0 = normalize(c - x - y);
  vec3 v1 = normalize(c + x - y);
  vec3 v2 = normalize(c + x + y);
  vec3 v3 = normalize(c - x + y);
  vec3 f = -(edgeForm(v0, v1) + edgeForm(v1, v2) + edgeForm(v2, v3) + edgeForm(v3, v0)) / (2.0 * PI);
  float l = length(f);
  return max((l * l + dot(f, n)) / (l + 1.0), 0.0);
}

float occluderForm(int i, vec3 p, vec3 n) {
  vec3 c = uOccluderCenter[i] - p;
  // Seen from either side. A disc counts as the square of equal area, except over a surface that lies parallel to it, where
  // the corners of a square would show.
  vec3 across = uOccluderAcross[i];
  vec3 up = uOccluderUp[i];
  float away = dot(c, cross(across, up));
  if (abs(away) < 0.02) return 0.0;
  float level = 0.0, disc = 0.0;
  if (uOccluderShape[i].z < 0.0) {
    level = smoothstep(0.7, 0.98, dot(n, cross(across, up)) * sign(away));
    if (level > 0.0) {
      // Exact for a parallel disc (configuration factor of a small plane element to a circle).
      float h2 = away * away, a2 = max(dot(c, c) - h2, 0.0), r2 = uOccluderShape[i].x * uOccluderShape[i].x;
      float sum = h2 + a2 + r2;
      disc = 0.5 - 0.5 * (h2 + a2 - r2) / sqrt(max(sum * sum - 4.0 * r2 * a2, 1e-6));
      if (level >= 1.0) return disc;
    }
  }
  if (away > 0.0) across = -across;
  vec2 h = uOccluderShape[i].z < 0.0 ? vec2(uOccluderShape[i].x * 0.886) : uOccluderShape[i].xy;
  vec3 x = across * h.x;
  vec3 y = up * h.y;
  vec3 v0 = normalize(c - x - y);
  vec3 v1 = normalize(c + x - y);
  vec3 v2 = normalize(c + x + y);
  vec3 v3 = normalize(c - x + y);
  vec3 f = -(edgeForm(v0, v1) + edgeForm(v1, v2) + edgeForm(v2, v3) + edgeForm(v3, v0)) / (2.0 * PI);
  float l = length(f);
  return mix(clamp((l * l + dot(f, n)) / (l + 1.0), 0.0, 1.0), disc, level);
}

// Where a part stands on the floor, light no longer gets into the narrow gap under its rounded edge, from whichever side
// it comes. The flat occluders know nothing of that edge. Returns the share of light lost.
float contactShade(vec3 p) {
  float open = 1.0;
  for (int i = 0; i < ${MAX_OCCLUDERS}; i++) {
    if (i >= uOccluderCount) break;
    if (uOccluderShape[i].x <= 0.0) continue;
    vec3 c = p - uOccluderCenter[i];
    vec2 q = vec2(dot(c, uOccluderAcross[i]), dot(c, uOccluderUp[i]));
    vec2 inside = uOccluderShape[i].z < 0.0 ? q * min(uOccluderShape[i].x / max(length(q), 1e-3), 1.0) : clamp(q, -uOccluderShape[i].xy, uOccluderShape[i].xy);
    float away = length(c - uOccluderAcross[i] * inside.x - uOccluderUp[i] * inside.y);
    float solid = 1.0 - dot(uOccluderTint[i], vec3(0.333));
    open *= 1.0 - solid * (0.42 * exp(-away / 2.6) + 0.13 * exp(-away / 11.0));
  }
  return 1.0 - open;
}

// Light of an even sky over n that the flat parts let through.
vec3 openSky(vec3 p, vec3 n) {
  vec3 open = vec3(1.0);
  for (int i = 0; i < ${MAX_OCCLUDERS}; i++) {
    if (i >= uOccluderCount) break;
    if ((uSelf & (1 << i)) != 0 || uOccluderShape[i].x <= 0.0) continue;
    open *= 1.0 - occluderForm(i, p, n) * (1.0 - uOccluderTint[i]);
  }
  return open;
}

// Share of a softbox that is visible from p.
vec3 boxVisible(int i, vec3 p) {
  vec3 to = uBoxCenter[i] - p;
  float reach = length(to);
  vec3 d = to / reach;
  // An even rectangle spreads its light with a deviation of half its size over the square root of three.
  return beamThrough(p, d, uBoxAcross[i] * (uBoxHalf[i].x * 0.577 / reach), uBoxUp[i] * (uBoxHalf[i].y * 0.577 / reach), reach);
}

// Light received by a diffuse surface, divided by pi: a white surface shows exactly this value.
vec3 studioDiffuse(vec3 p, vec3 n, bool shaded) {
  vec3 light = mix(uRoomBottom, uRoomTop, 0.5 + 0.5 * n.y * 0.67);
  if (shaded && uOccluderCount > 0) light *= openSky(p, n);
  for (int i = 0; i < ${MAX_SOFTBOXES}; i++) {
    if (i >= uBoxCount) break;
    float form = boxForm(i, p, n);
    if (form > 1e-5) light += uBoxRadiance[i] * (form * (1.0 - uBoxFalloff[i] / 3.0)) * (shaded ? boxVisible(i, p) : vec3(1.0));
  }
  return light;
}
vec3 studioDiffuse(vec3 p, vec3 n) { return studioDiffuse(p, n, true); }
`;
