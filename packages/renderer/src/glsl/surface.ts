import { HUE, SHOULDER, SPILL } from '../shoulder.js';
import { noiseGlsl } from './noise.js';
import { studioGlsl } from './studio.js';

/** Vertex stage shared by every surface: positions and frames in world space, uv in millimetres. */
export const surfaceVertex = /* glsl */ `
precision highp float;
in vec3 position;
in vec3 normal;
in vec4 tangent;
in vec2 uv;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
out vec3 vPosition;
out vec3 vNormal;
out vec4 vTangent;
out vec2 vUv;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPosition = world.xyz;
  mat3 turn = mat3(modelMatrix);
  vNormal = turn * normal;
  vTangent = vec4(turn * tangent.xyz, tangent.w);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const surfaceHeader = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
in vec3 vPosition;
in vec3 vNormal;
in vec4 vTangent;
in vec2 vUv;
out vec4 color;
uniform vec3 cameraPosition;
${studioGlsl}
`;

/** Clear film. Output is premultiplied: reflected light is added, and the print below is dimmed by alpha. */
export const filmFragment = /* glsl */ `
${surfaceHeader}
uniform sampler2D uRelief;
uniform sampler2D uBody;
uniform vec4 uReliefTransform;
// Which level of the moments to read. A single frame looks a little beyond the pixel, so that no crest falls between two
// of them. Averaged frames read finer levels: coarse ones let the two flanks of a fold cancel, which draws stairs.
uniform float uReliefBias;
uniform float uIor;
uniform float uRoughness;
uniform float uDimming;
uniform vec4 uCut;     // where cut film ends: position along u, its side, raggedness, 1 when cut
${noiseGlsl}
// Cubic interpolation from four linear reads. Close up, linear steps between texels would cut a thin glint into dashes.
vec4 smoothRelief(vec2 at) {
  vec2 size = vec2(textureSize(uRelief, 0));
  vec2 p = at * size - 0.5;
  vec2 f = fract(p), i = p - f;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3;
  vec2 lo = (i - 0.5 + w1 / a) / size, hi = (i + 1.5 + w3 / b) / size;
  return a.y * (a.x * textureLod(uRelief, lo, 0.0) + b.x * textureLod(uRelief, vec2(hi.x, lo.y), 0.0))
       + b.y * (a.x * textureLod(uRelief, vec2(lo.x, hi.y), 0.0) + b.x * textureLod(uRelief, hi, 0.0));
}
void main() {
  vec2 at = vUv * uReliefTransform.xy + uReliefTransform.zw;
  vec4 m = texture(uRelief, at, uReliefBias);
  vec2 step2 = fwidth(at) * vec2(textureSize(uRelief, 0));
  float near = 1.0 - smoothstep(1.0, 2.0, max(step2.x, step2.y));
  if (near > 0.0) m = mix(m, smoothRelief(at), near);
  // Welded and doubled film scatters a little light of its own.
  float haze = texture(uBody, at).r;
  float edge = 1e3;
  if (uCut.w > 0.5) {
    // A blade or a thumbnail runs almost straight, with a few small nicks.
    float torn = 0.8 * noiseGrad(vec2(vUv.y / 83.0, 1.0), 77u).x + 0.07 * noiseGrad(vec2(vUv.y / 7.3, 5.0), 78u).x;
    edge = uCut.x + uCut.z * torn - vUv.x * uCut.y;
    if (edge < 0.0) discard;
    // A cut edge is a bright thread, and the film beside it curls a little.
    haze = max(haze, 0.5 * (1.0 - smoothstep(0.12, 0.3, edge)));
  }
  vec3 ng = normalize(vNormal);
  vec3 t = normalize(vTangent.xyz - ng * dot(ng, vTangent.xyz));
  vec3 b = cross(ng, t) * vTangent.w;
  vec3 v = normalize(cameraPosition - vPosition);
  vec2 s = m.xy * sign(uReliefTransform.xy);
  s.x -= uCut.y * 0.5 * exp(-edge / 1.4) * step(edge, 500.0);
  // Slopes that differ from pixel to pixel also differ inside one: without this, thin crests break into dots.
  vec2 sx = dFdx(s);
  vec2 sy = dFdy(s);
  vec2 variance = max(m.zw - m.xy * m.xy, 0.0) + uRoughness * uRoughness + 0.2 * (sx * sx + sy * sy);
  // The film also turns round the edges of the package, within a pixel or two.
  vec3 turnX = dFdx(vNormal), turnY = dFdy(vNormal);
  vec2 edgeX = vec2(dot(turnX, t), dot(turnX, b)), edgeY = vec2(dot(turnY, t), dot(turnY, b));
  variance += min(0.35 * (edgeX * edgeX + edgeY * edgeY), 0.15);
  vec3 n = normalize(ng - t * s.x - b * s.y);
  // A mean normal can face away at the silhouette; lean it back just enough to stay visible.
  n = normalize(n + v * max(0.02 - dot(n, v), 0.0));
  float fold = smoothstep(0.01, 0.05, length(s));
  // A pressed fold is three sheets thick, so it mirrors a light more strongly than the single sheet beside it. Its own
  // reflection of the dim room would only fill its body with grey.
  float faces = 2.0 + 4.0 * smoothstep(0.1, 0.35, length(s));
  vec3 mirrored = studioCoat(vPosition, n, v, t, b, vec3(variance, 0.0), uIor, faces, mirrorStrength(dot(n, v), uIor, 2.0));
  // A fold turns the film away from a light that the coated board below it still mirrors. Without
  // this, folds would stand black in every broad reflection. Only what the fold does not mirror itself is made up for, or
  // its whole body would show as a pale petal.
  if (fold > 0.0) {
    float below = mirrorStrength(clamp(dot(ng, v), 0.02, 1.0), uIor, 2.0);
    vec3 board = 1.08 * studioCoat(vPosition, ng, v, t, b, vec3(0.0003, 0.0003, 0.0), uIor, 2.0, below);
    mirrored = mix(mirrored, max(mirrored, board), fold);
  }
  float cover = 1.0 - (1.0 - uDimming) * (1.0 - haze);
  color = vec4(mirrored + studioDiffuse(vPosition, ng) * (0.85 * haze), cover);
}`;

/** An image at a place in millimetres, with nothing beyond its edges. */
export const imageGlsl = /* glsl */ `
vec4 imageAt(sampler2D image, mat3 toImage, vec2 p) {
  vec2 at = (toImage * vec3(p, 1.0)).xy;
  vec4 c = texture(image, at);
  vec2 soft = max(fwidth(at), 1e-5);
  vec2 inside = smoothstep(vec2(0.0), soft, at + 0.5 * soft) * smoothstep(vec2(0.0), soft, 1.0 - at + 0.5 * soft);
  c.a *= inside.x * inside.y;
  return c;
}`;

/** Finds the artwork's colour at a place on a panel, in millimetres from its middle. */
const artworkGlsl = /* glsl */ `
${imageGlsl}
// Metal shows what stands around it. Photographers put pale cards there, or gold would turn brown: brighter above, dim below.
// Between two cards the dark studio shows. Without such gaps metal looks like flat yellow paint.
float betweenCards(vec3 mirrored) {
  float gap = 0.5 + 0.5 * cos(17.0 * (mirrored.x + 0.35 * mirrored.y) + 0.9);
  return smoothstep(0.35, 0.95, gap);
}
vec3 paleSet(vec3 mirrored) {
  float bright = mix(0.6, 4.2, smoothstep(-0.45, 0.4, mirrored.y + 0.5 * mirrored.x));
  return uRoomTop * bright * mix(1.2, 0.12, betweenCards(mirrored));
}
uniform vec2 uArea;          // printed size in millimetres
uniform sampler2D uArtwork;
uniform mat3 uArtworkMatrix; // millimetres to image
uniform vec3 uBlank;         // where the image does not reach
uniform float uHasArtwork;
// One screen of a halftone: 1 where its ink lies. Dots grow from the middle of a cell and meet at half coverage.
float screen(vec2 p, float angle, float amount, float pixel) {
  const float PITCH = 0.145;   // 175 lines an inch
  vec2 q = 6.2831853 / PITCH * vec2(cos(angle) * p.x + sin(angle) * p.y, cos(angle) * p.y - sin(angle) * p.x);
  float level = 0.5 + 0.25 * (cos(q.x) + cos(q.y));
  // Which level leaves this share of the area below it. A cubic fits the exact curve to 1.3 percent while the edge of a
  // dot stays this narrow. Where a pixel is wider, contrast fades around the true amount instead, which keeps the mean.
  float d = amount - 0.5;
  float edge = 0.5 + d * (0.6 + 1.9 * d * d);
  float wanted = 2.5 * pixel / PITCH;
  float soft = clamp(wanted, 0.08, 0.2);
  float ink = clamp((edge - level) / soft + 0.5, 0.0, 1.0);
  // Blank paper carries no dots, and solid ink has no holes.
  float broken = smoothstep(0.0, 0.04, min(amount, 1.0 - amount));
  return mix(amount, ink, broken * min(soft / wanted, 1.0));
}
// Close up, a print breaks up into four screens of ink and its coat shows a fine grain. The screens lie at different
// angles, so on average they multiply back to the colour of the artwork.
vec3 printed(vec3 ink, vec2 p, float pixel) {
  float seen = 1.0 - smoothstep(0.03, 0.07, pixel);
  if (seen <= 0.0) return ink;
  float most = max(max(ink.r, ink.g), max(ink.b, 1e-3));
  float black = 1.0 - pow(min(most, 1.0), 0.7);
  vec3 cmy = 1.0 - clamp(ink / (1.0 - black), 0.0, 1.0);
  vec3 dots = 1.0 - vec3(screen(p, 0.262, cmy.r, pixel), screen(p, 1.309, cmy.g, pixel), screen(p, 0.0, cmy.b, pixel));
  dots *= 1.0 - screen(p, 0.785, black, pixel);
  float grain = rippleGrad(p / 0.11, 111u).x + 0.7 * rippleGrad(p / 0.047, 113u).x;
  return mix(ink, dots, 0.7 * seen) * (1.0 + 0.045 * seen * grain);
}
`;

/**
 * Printed board, paper and labels: ink on a stock, under a coat that may be dull, satin, glossy or structured, with spot
 * varnish, foil and embossing on top.
 */
export const printFragment = /* glsl */ `
${surfaceHeader}
${noiseGlsl}
${artworkGlsl}
uniform sampler2D uSpineArtwork;
uniform mat3 uSpineMatrix;
uniform vec4 uSpine;         // fold on u, unfolded depth of the spine, half carried by this mesh, 1 when it has artwork, 2 for a fold
uniform vec3 uSpineBlank;
uniform vec3 uStock;         // colour of the board below the ink
uniform float uJoined;       // side of an inside panel, as the sign of x, where the sheet folds on into the spine
uniform float uIor;
uniform float uRoughness;
uniform vec3 uGrain;         // slope, size in millimetres, kind (0 fine grain, 1 weave, -1 polished laminate)
uniform float uAbsorb;       // how far ink sinks into stock that carries no coat
uniform float uWear;
uniform sampler2D uMasks;    // red: spot varnish, green: foil, blue: relief
uniform mat3 uMaskMatrix;
uniform vec3 uHasMasks;     // 0 none, 1 with greys, 2 black and white only
uniform vec3 uFoil;
uniform float uEmboss;       // millimetres
// Close up a texel is wider than a pixel. A cubic spline has no corners there, so neither has the slope of the relief.
vec4 maskAt(vec2 p, float texels) {
  vec4 sum = imageAt(uMasks, uMaskMatrix, p);
  if (texels <= 0.8) {
  vec2 size = vec2(textureSize(uMasks, 0));
  vec2 at = (uMaskMatrix * vec3(p, 1.0)).xy * size - 0.5;
  vec2 i = floor(at), f = at - i;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w3 = f * f * f / 6.0;
  vec2 w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f);
  vec2 g0 = w0 + w1, g1 = 1.0 - g0;
  vec2 a = (i - 0.5 + w1 / g0) / size, b = (i + 1.5 + w3 / g1) / size;
  vec2 inside = step(vec2(-0.5), at) * step(at, size - 0.5);
  sum = g0.y * (g0.x * textureLod(uMasks, a, 0.0) + g1.x * textureLod(uMasks, vec2(b.x, a.y), 0.0))
    + g1.y * (g0.x * textureLod(uMasks, vec2(a.x, b.y), 0.0) + g1.x * textureLod(uMasks, b, 0.0));
  sum.a *= inside.x * inside.y;
  }
  return sum;
}
// A stamping die cuts a sharp line. Where a mask is black and white only, its edge is drawn one pixel wide.
float stamped(float value, float has, float texels) {
  float sharp = has > 1.5 ? max(1.0 / (0.6 * max(texels, 0.05)), 1.0) : 1.0;
  return clamp((value - 0.5) * sharp + 0.5, 0.0, 1.0) * min(has, 1.0);
}
void main() {
  vec3 n0 = normalize(vNormal);
  vec3 t = normalize(vTangent.xyz - n0 * dot(n0, vTangent.xyz));
  vec3 b = cross(n0, t) * vTangent.w;
  vec3 v = normalize(cameraPosition - vPosition);
  vec2 p = vUv;
  vec2 pixel2 = max(fwidth(p), vec2(1e-5));
  float pixel = max(pixel2.x, pixel2.y);

  // Sides that carry no picture of their own continue the one on the face, mirrored about the edge as printers do when
  // artwork has no bleed. Half a pixel inside the edge, or the soft border of the image would mix in blank paper.
  vec2 half2 = 0.5 * uArea - max(0.5 * pixel2, vec2(0.02));
  vec2 face = sign(p) * max(half2 - abs(half2 - abs(p)), 0.0);
  // In the fold of a gatefold the pictures run on over the edges. Standing still there would break a steep thin line.
  if (uSpine.w > 1.5 || uJoined * p.x > 0.0) face.x = p.x;
  vec4 art = imageAt(uArtwork, uArtworkMatrix, face);
  vec3 ink = mix(uBlank, art.rgb, art.a * uHasArtwork);
  if (uSpine.w > 1.5) {
    // The strip in the fold of a gatefold, printed in one go with both panels: the two pictures meet in its middle.
    vec4 l = imageAt(uArtwork, uArtworkMatrix, vec2(min(face.x, -0.6 * pixel2.x), face.y));
    vec4 c = imageAt(uSpineArtwork, uSpineMatrix, vec2(max(face.x, 0.6 * pixel2.x), face.y));
    // That is a little beside the middle, so that no picture's soft border shows. The colours themselves come from the
    // exact place, for the same reason as above.
    l.rgb = texture(uArtwork, (uArtworkMatrix * vec3(min(face.x, 0.0), face.y, 1.0)).xy).rgb;
    c.rgb = texture(uSpineArtwork, (uSpineMatrix * vec3(max(face.x, 0.0), face.y, 1.0)).xy).rgb;
    ink = mix(mix(uBlank, l.rgb, l.a * uHasArtwork), mix(uSpineBlank, c.rgb, c.a), smoothstep(-0.5, 0.5, p.x / pixel2.x));
  } else if (uSpine.w > 0.5) {
    float past = p.x * uSpine.z - uSpine.x;     // distance walked past the fold
    vec2 q = vec2(uSpine.z * (past - 0.5 * uSpine.y), face.y);
    vec4 c = imageAt(uSpineArtwork, uSpineMatrix, q);
    ink = mix(ink, mix(uSpineBlank, c.rgb, c.a), smoothstep(-0.5, 0.5, past / pixel2.x));
  }

  ink = printed(ink, p, pixel);

  // Without a coat, ink sinks in and the fibres show through it: no deep blacks, and a mottle as fine as the fibres.
  if (uAbsorb > 0.0) {
    float seen = 1.0 - smoothstep(0.1, 0.4, pixel);
    float fibre = seen > 0.0 ? seen * (0.6 * rippleGrad(p / vec2(0.5, 0.16), 71u).x + 0.5 * rippleGrad(p / vec2(0.21, 0.62), 73u).x) : 0.0;
    float mottle = (1.0 - smoothstep(0.35, 1.0, pixel)) * rippleGrad(p / 1.15, 75u).x;
    mottle += (1.0 - smoothstep(0.15, 0.45, pixel)) * rippleGrad(mat2(0.8, 0.6, -0.6, 0.8) * p / 0.48, 76u).x;
    float cloud = rippleGrad(p / 11.0, 77u).x;
    ink = mix(ink, uStock, uAbsorb * clamp(1.0 + 0.9 * fibre + 0.4 * mottle + 0.12 * cloud, 0.0, 2.5));
    ink *= 1.0 + 0.25 * uAbsorb * fibre;
  }

  // Handling rubs ink off folds and corners first.
  if (uWear > 0.0) {
    vec2 rim = 0.5 * uArea - abs(p);
    // Nobody touches the inside of a fold.
    if (uJoined * p.x > 0.0 || uSpine.w > 1.5) rim.x = 1e3;
    float near = min(rim.x, rim.y);
    float corner = max(1.0 - length(max(rim, 0.0)) / 9.0, 0.0);
    // Long worn stretches and long clean ones, broken up by small nicks: one size alone would look like a dashed line.
    float patchy = 0.42 + 0.75 * rippleGrad(p / 47.0, 31u).x + 0.4 * rippleGrad(p / 13.0, 33u).x + 0.25 * rippleGrad(p / 3.1, 35u).x + 0.16 * noiseGrad(p / 0.7, 37u).x;
    patchy = clamp(patchy, 0.0, 1.0);
    float reach = uWear * (0.7 + 3.5 * corner * corner) * patchy * patchy * 1.6;
    float rubbed = 1.0 - smoothstep(0.0, max(reach, 1e-3) + pixel, abs(near));
    ink = mix(ink, uStock, rubbed * min(2.0 * reach / pixel, 1.0) * min(uWear * 1.6, 0.9) * smoothstep(0.35, 0.7, patchy));
  }

  // Structure of the paper. What is too fine to see becomes roughness.
  vec2 slope = vec2(0.0);
  float hidden = smoothstep(0.35, 1.2, pixel / uGrain.y);
  if (uGrain.x > 0.0 && hidden < 1.0) {
    if (uGrain.z > 0.5) {
      // Plain weave. No two threads are alike: each wanders a little and is thicker in some places.
      vec2 q = p / uGrain.y;
      q += 0.45 * vec2(rippleGrad(vec2(q.x * 0.61, q.y * 0.06), 51u).x, rippleGrad(vec2(q.y * 0.61, q.x * 0.06), 52u).x)
        + 0.9 * vec2(rippleGrad(vec2(q.x * 0.19, q.y * 0.05), 55u).x, rippleGrad(vec2(q.y * 0.19, q.x * 0.05), 56u).x);
      vec2 thick = max(1.0 + 1.5 * vec2(rippleGrad(vec2(q.x * 0.83, q.y * 0.13), 53u).x, rippleGrad(vec2(q.y * 0.83, q.x * 0.13), 54u).x), 0.1);
      vec2 w = q * 6.2831853;
      float over = 0.5 + 0.5 * sin(0.5 * w.x) * sin(0.5 * w.y);
      slope = uGrain.x * 1.3 * thick * vec2(cos(w.x) * over, cos(w.y) * (1.0 - over));
    } else if (uGrain.z < -0.5) {
      // Laminate bends slowly with the board, and ripples a little in some places. Steeper short waves would fold the
      // reflection of a lamp over itself, and its edge would break up into flakes like a cloud.
      float loose = max(1.0 + 1.6 * rippleGrad(p / 23.0, 47u).x, 0.0);
      vec2 seen = 1.0 - smoothstep(0.35, 1.2, pixel / vec2(3.2, 1.3));
      slope = uGrain.x * rippleGrad(p / uGrain.y, 41u).yz;
      if (seen.x > 0.0) slope += uGrain.x * 0.32 * loose * seen.x * rippleGrad(mat2(0.8, 0.6, -0.6, 0.8) * p / 3.2, 43u).yz;
      if (seen.y > 0.0) slope += uGrain.x * 0.14 * loose * seen.y * rippleGrad(p / 1.3, 49u).yz;
    } else {
      slope = uGrain.x * 0.4 * (rippleGrad(p / uGrain.y, 41u).yz + 0.7 * rippleGrad(mat2(0.8, 0.6, -0.6, 0.8) * p / (uGrain.y * 0.46), 43u).yz);
    }
    slope *= 1.0 - hidden;
  }
  // What the eye still sees from afar: on linen the thick threads, which run on for centimetres, on embossed board soft pebbles.
  if (uGrain.x > 0.1) {
    if (uGrain.z > 0.5) {
      float far = 1.0 - smoothstep(0.35, 0.9, pixel / 1.3);
      if (far > 0.0) {
        vec2 along = vec2(p.x / 1.3, p.y / 34.0), across = vec2(p.y / 1.3, p.x / 34.0);
        // The ends of the threads differ from place to place, so that none runs over the whole cover.
        vec2 there = smoothstep(-0.1, 0.35, vec2(rippleGrad(along * vec2(0.37, 0.8), 71u).x, rippleGrad(across * vec2(0.37, 0.8), 72u).x));
        slope += far * uGrain.x * 0.32 * there * vec2(rippleGrad(along, 73u).y, rippleGrad(across, 74u).y);
      }
    } else {
      float size = 2.2 * uGrain.y;
      float far = 1.0 - smoothstep(0.35, 0.9, pixel / size);
      if (far > 0.0) slope += far * uGrain.x * 0.2 * rippleGrad(p / size, 75u).yz;
    }
  }
  // An opened sheet sinks into a pressed groove on both sides of its spine. Between the two the strip stands up as a
  // rounded ridge, which turns from one light to the other across its few millimetres.
  float valley = 0.0;
  if (uJoined != 0.0) {
    float off = max(0.5 * uArea.x - p.x * uJoined, 0.0);
    slope.x -= uJoined * (0.2 * exp(-off / 7.0) + 0.35 * exp(-off / 1.1));
    valley = 0.45 * exp(-off / 6.0) + 0.55 * exp(-off / 0.8);
  } else if (uSpine.w > 1.5) {
    float across = clamp(p.x / (0.5 * uArea.x), -1.0, 1.0);
    slope.x -= across * (0.3 + 0.5 * across * across);
    valley = pow(abs(across), 5.0);
  }
  // The coat itself is grainy where it is not polished.
  if (pixel < 0.07 && uGrain.x < 0.1)
    slope += 0.12 * uRoughness * (1.0 - smoothstep(0.03, 0.07, pixel)) * rippleGrad(p / 0.13, 45u).yz;
  // Board is never perfectly flat.
  slope += 0.0025 * rippleGrad(p / 61.0, 61u).yz;
  // Threads lean across or along, never both at once: too fine to see, they spread a highlight into a cross.
  float weave = uGrain.z > 0.5 ? uGrain.x * uGrain.x * 0.7 * hidden : 0.0;
  float rough = sqrt(uRoughness * uRoughness + (uGrain.z > 0.5 ? 0.0 : uGrain.x * uGrain.x * 0.35 * hidden));

  float varnish = 0.0, foil = 0.0;
  vec2 paper = slope;
  if (uHasMasks.x + uHasMasks.y + uHasMasks.z > 0.0) {
    float texels = pixel * length(uMaskMatrix[0].xy * vec2(textureSize(uMasks, 0)));
    vec4 m = maskAt(p, texels);
    varnish = stamped(m.r, uHasMasks.x, texels) * m.a;
    foil = stamped(m.g, uHasMasks.y, texels) * m.a;
    if (uHasMasks.z > 0.5) {
      float e = max(0.35, pixel);
      slope += uEmboss * vec2(maskAt(p + vec2(e, 0.0), texels).b - maskAt(p - vec2(e, 0.0), texels).b, maskAt(p + vec2(0.0, e), texels).b - maskAt(p - vec2(0.0, e), texels).b) / (2.0 * e);
    }
    slope *= 1.0 - 0.8 * varnish;
    paper *= 1.0 - 0.8 * varnish;
    rough = mix(rough, 0.03, varnish);
    rough = mix(rough, 0.09, foil);
  }

  vec3 turnX = dFdx(vNormal), turnY = dFdy(vNormal);
  float variance = rough * rough + min(0.35 * (dot(turnX, turnX) + dot(turnY, turnY)), 0.15);
  vec3 n = normalize(n0 - t * slope.x - b * slope.y);
  float nv = clamp(dot(n, v), 0.02, 1.0);
  float r = fresnel(nv, uIor);
  // A rough coat never mirrors the whole room at a glancing angle.
  r = mix(r, min(r, 0.04 + 0.3 * r), smoothstep(0.1, 0.5, rough));
  vec3 cov = vec3(vec2(variance), 0.0);
  vec3 coat;
  if (weave > 1e-4)
    coat = 0.5 * (studioCoat(vPosition, n, v, t, b, cov + vec3(weave, 0.0, 0.0), uIor, 1.0, r) + studioCoat(vPosition, n, v, t, b, cov + vec3(0.0, weave, 0.0), uIor, 1.0, r));
  else coat = studioCoat(vPosition, n, v, t, b, cov, uIor, 1.0, r);
  vec3 body = ink * studioDiffuse(vPosition, n) * (1.0 - r) / 0.96 * (1.0 - 0.4 * valley);
  vec3 lit = body + coat;
  if (foil > 0.0) {
    // The hot die presses the paper smooth, so foil keeps only some of its grain and the slow waves of the
    // board. It bridges the edge of a relief, which looks less steep in it than in the board.
    vec2 waves = 0.055 * rippleGrad(p / 37.0, 81u).yz + 0.02 * rippleGrad(p / 14.0, 83u).yz;
    vec2 pressed = 0.5 * (slope - paper) + 0.45 * paper + waves;
    vec3 nf = normalize(n0 - t * pressed.x - b * pressed.y);
    vec3 mirrored = reflect(-v, nf);
    // A softbox is brightest in its middle and falls off towards its seams, which only metal is bright enough to show.
    vec3 shine = studioSpecular(vPosition, nf, v, t, b, cov) * mix(1.0, 0.3, betweenCards(mirrored)) + paleSet(mirrored);
    shine /= 1.0 + 0.22 * max(shine.r, max(shine.g, shine.b));
    vec3 metal = uFoil + (1.0 - uFoil) * pow(1.0 - clamp(dot(nf, v), 0.02, 1.0), 5.0);
    lit = mix(lit, shine * metal, foil);
  }
  color = vec4(min(lit, 6.0), 1.0);
}`;

/** A surface that shows nothing but the shadow falling on it. */
export const groundFragment = /* glsl */ `
${surfaceHeader}
const float SHOULDER = ${SHOULDER.toFixed(4)};
float beforeShoulder(float x) {
  return x <= SHOULDER ? x : SHOULDER - (1.0 - SHOULDER) * log(1.0 - (x - SHOULDER) / (1.0 - SHOULDER));
}
uniform float uShadow;
uniform float uBackdrop;     // brightness of the backdrop on screen, 0 when there is none
uniform float uReach;        // size of the product: its shadow fades within a few times this distance
uniform vec2 uLens;          // turns a direction from the camera into a place in the whole picture, -1 to 1
// On a page of its own colour the picture has no visible border, so a shadow must not end at it in a hard line.
float withinPicture() {
  vec3 ray = vPosition - cameraPosition;
  vec2 at = abs(ray.xy * uLens / min(ray.z, -1e-3));
  // Later downwards, where a product often stands close to the border and needs the shadow at its foot.
  vec2 inside = 1.0 - smoothstep(vec2(0.7, 0.8), vec2(1.0), at);
  return inside.x * inside.y;
}
void main() {
  vec3 n = normalize(vNormal);
  const vec3 weight = vec3(0.2126, 0.7152, 0.0722);
  // Without the fade, the last faint shadow would end in a hard line where the floor meets the horizon.
  float fade = 1.0 - smoothstep(0.8, 2.6, length(vUv) / uReach);
  float full = dot(studioDiffuse(vPosition, n, false), weight);
  float left = dot(studioDiffuse(vPosition, n, true), weight);
  float lost = clamp(1.0 - left / max(full, 1e-4) * (1.0 - contactShade(vPosition)), 0.0, 1.0) * uShadow * fade;
  if (uBehind.w < 0.5) lost *= withinPicture();
  // The frame holds the light that the screen curve turns into the backdrop. On a pale one that is far more than the
  // screen shows, so the share to remove is worked out on the screen's side of the curve.
  if (uBackdrop > 0.0) {
    float shown = min(uBackdrop, 0.9957) * (1.0 - lost);
    lost = 1.0 - beforeShoulder(shown) / beforeShoulder(min(uBackdrop, 0.9957));
  }
  color = vec4(0.0, 0.0, 0.0, lost);
}`;

/** A sticker: a thin sheet with its own outline, edge, stock and shadow, drawn on a patch a little larger than itself. */
export const stickerFragment = /* glsl */ `
${surfaceHeader}
${noiseGlsl}
${artworkGlsl}
uniform sampler2D uOutline;  // die-cut: distance to the outline, 0.5 on it
uniform vec4 uShape;         // half-size, corner radius, kind (0 circle, 1 rectangle, 2 die-cut)
uniform float uOutlineRange; // millimetres covered by the outline texture's values
uniform float uThickness;
uniform float uLift;
uniform vec2 uLoose;         // where the edge comes loose, the same as in the mesh
uniform vec3 uStock;
uniform int uMaterial;       // 0 paper, 1 gloss, 2 clear, 3 foil, 4 holographic
float outline(vec2 p) {
  if (uShape.w < 0.5) return length(p) - uShape.x;
  if (uShape.w < 1.5) {
    vec2 q = abs(p) - uShape.xy + uShape.z;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uShape.z;
  }
  return (0.5 - texture(uOutline, p / uArea + 0.5).r) * uOutlineRange;
}
void main() {
  vec3 stock = uStock;
  vec3 n0 = normalize(vNormal);
  vec3 t = normalize(vTangent.xyz - n0 * dot(n0, vTangent.xyz));
  vec3 b = cross(n0, t) * vTangent.w;
  vec3 v = normalize(cameraPosition - vPosition);
  vec2 p = vUv;
  float d = outline(p);
  float pixel = max(length(vec2(dFdx(p.x), dFdy(p.x))), length(vec2(dFdx(p.y), dFdy(p.y))));
  // A blade tears paper a little.
  if (uMaterial == 0 && pixel < 0.06) d += 0.016 * rippleGrad(p / 0.13, 101u).x + 0.01 * rippleGrad(p / 0.05, 103u).x;
  float inside = 1.0 - smoothstep(-0.5, 0.5, d / max(pixel, 1e-4));

  float e = 0.06;
  vec2 outwards = vec2(outline(p + vec2(e, 0.0)) - outline(p - vec2(e, 0.0)), outline(p + vec2(0.0, e)) - outline(p - vec2(0.0, e)));
  outwards /= max(length(outwards), 1e-4);

  // Shadow at the foot of the edge. A flat sticker is as thin as paper and hides little light. Where its edge has come
  // loose the shadow is deep and wide, most of all below, since light comes from above.
  float below = 0.5 - 0.5 * outwards.y;
  // It comes loose on one stretch, where a thumb got under it. Elsewhere it holds, but not perfectly.
  float lift = uLift * (0.08 + 0.92 * smoothstep(0.35, 0.95, dot(outwards, uLoose) + 0.12 * rippleGrad(p / 9.0, 99u).x));
  float loose = smoothstep(0.0, 0.8, lift);
  float reach = 0.03 + 0.6 * uThickness + 1.5 * lift * (0.35 + 0.65 * below);
  float shadow = mix(mix(0.3, 0.41, below), mix(0.32, 0.5, below), loose) * exp(-max(d, 0.0) / reach);
  // The cut edge is rounded, and film or varnish never lies quite flat on its adhesive.
  float bevel = max(uThickness * 0.7, 0.7 * pixel);
  vec2 slope = -outwards * 0.9 * smoothstep(-bevel, 0.0, d) * min(uThickness / (0.7 * pixel), 1.0);
  float curl = smoothstep(-9.0, 0.0, d);
  slope -= outwards * lift * 0.34 * curl * curl;
  slope += (uMaterial == 0 ? 0.008 : 0.0015) * rippleGrad(p / 2.3, 91u).yz + 0.006 * rippleGrad(p / 19.0, 93u).yz;
  vec3 n = normalize(n0 - t * slope.x - b * slope.y);
  float nv = clamp(dot(n, v), 0.02, 1.0);

  vec4 art = imageAt(uArtwork, uArtworkMatrix, p);
  float inked = art.a * uHasArtwork;
  if (uMaterial <= 1) {
    art.rgb = printed(art.rgb, p, pixel);
    stock = printed(stock, p, pixel);
  }
  if (uMaterial == 0 && pixel < 0.4) {
    // Close up, paper shows its fibres.
    float fibre = 0.6 * rippleGrad(p / vec2(0.45, 0.15), 97u).x + 0.5 * rippleGrad(p / vec2(0.2, 0.55), 99u).x;
    float tone = 1.0 + 0.03 * fibre * (1.0 - smoothstep(0.1, 0.4, pixel));
    stock *= tone;
    art.rgb *= tone;
  }
  float rough = uMaterial == 0 ? 0.36 : uMaterial == 1 ? 0.012 : uMaterial == 2 ? 0.03 : uMaterial == 3 ? 0.1 : 0.12;
  vec3 cov = vec3(vec2(rough * rough), 0.0);
  vec3 lit = studioDiffuse(vPosition, n);
  float r = fresnel(nv, 1.5);
  vec3 coat = studioCoat(vPosition, n, v, t, b, cov, 1.5, 1.0, r);
  vec3 c;
  float cover = 1.0;
  if (uMaterial <= 1) {
    c = mix(stock, art.rgb, inked) * lit * (1.0 - r) + coat;
    // The cut shows the pale core of the stock.
    c = mix(c, vec3(0.85) * lit, 0.55 * smoothstep(-0.09, -0.04, d) * min(0.09 / max(pixel, 0.02), 1.0));
  } else if (uMaterial == 2) {
    cover = max(inked, 0.05 + 0.25 * smoothstep(-0.12, 0.0, d));
    c = mix(uStock * 0.05, art.rgb, inked) * lit + coat * 1.9;
  } else {
    vec3 metal = uStock;
    if (uMaterial == 4) {
      // A fine grating: the colour seen depends on the angle between light, surface and eye.
      vec3 mirrored = reflect(-v, n);
      vec2 lean = vec2(dot(mirrored, t), dot(mirrored, b));
      float phase = 2.2 * dot(lean, vec2(0.8, 0.6)) + dot(p, vec2(0.004, 0.008));
      vec3 band = 0.5 + 0.5 * cos(6.2831853 * (phase + vec3(0.0, 0.33, 0.67)));
      // Embossed flakes, each tilted its own way. Too small to see, they average out.
      vec2 grid = mat2(0.866, 0.5, -0.5, 0.866) * p / 0.42;
      float flake = lattice(ivec2(floor(grid)), 95u) * (1.0 - smoothstep(0.5, 1.5, pixel / 0.42));
      metal = mix(vec3(0.66), band, 0.55) * (1.0 + 0.3 * flake);
    }
    vec3 light = studioSpecular(vPosition, n, v, t, b, cov) + 0.3 * paleSet(reflect(-v, n));
    vec3 base = metal * (light + (uMaterial == 4 ? 0.3 : 0.12) * lit);
    c = mix(base, art.rgb * lit * (1.0 - r) + coat, inked);
  }
  float alpha = inside * cover;
  color = vec4(min(c, 6.0) * inside, alpha + (1.0 - inside) * shadow);
}`;

/** Linear light to the screen: straight up to the shoulder, so print colours are untouched. The backdrop is in the frame. */
export const displayFragment = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 color;
uniform sampler2D uFrame;
uniform vec2 uScale;       // part of the frame in use
uniform float uShoulder;
uniform float uExposure;
vec3 screenCurve(vec3 s) {
  return mix(12.92 * s, 1.055 * pow(max(s, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, s));
}
void main() {
  vec4 f = texture(uFrame, vUv * uScale);
  vec3 c = max(f.rgb, 0.0) * uExposure;
  float a = clamp(f.a, 0.0, 1.0);
  float most = min(max(c.r, max(c.g, c.b)), 1.0);
  // The shoulder works on the product's own colour, not on its share of an edge pixel.
  float share = max(a, most);
  vec3 own = share > 0.001 ? c / share : vec3(0.0);
  // Clear vinyl may mirror more light than it hides. That light covers what lies behind, and since a page mixes by screen
  // values, it covers as much as it would show on black.
  if (most > a) a += (1.0 - a) * screenCurve(vec3((most - a) / (1.0 - a))).r;
  float span = 1.0 - uShoulder;
  // Light far beyond white spills into the other colours, as on film: gold and coloured vinyl burn out to pale, not neon.
  own += 0.2 * max(max(own.r, max(own.g, own.b)) - ${SPILL.toFixed(2)}, 0.0);
  // Bent channel by channel, red would stop first and green catch up: gold would turn lemon yellow. The strongest channel
  // sets the measure for most of it, which keeps the hue.
  float peak = max(own.r, max(own.g, own.b));
  if (peak > uShoulder) {
    float shown = uShoulder + span * (1.0 - exp(-(peak - uShoulder) / span));
    vec3 each = mix(own, uShoulder + span * (1.0 - exp(-(own - uShoulder) / span)), step(uShoulder, own));
    own = mix(each, own * (shown / peak), ${HUE.toFixed(2)});
  }
  // Without a backdrop, colour is stored multiplied by alpha, after the screen curve.
  color = vec4(clamp(screenCurve(own), 0.0, 1.0) * a, a);
}`;
