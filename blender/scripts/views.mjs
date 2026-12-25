/**
 * Writes blender/views.json: every view with its web configuration and the camera that the engine derives from it, so
 * that Blender and the browser look at the same thing from the same place. Also writes shot lists for the web captures.
 *
 *   node blender/scripts/views.mjs [folder for the shot lists]
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Node runs the TypeScript sources as they are, but they import each other by the names of the built files.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.{1,2}\/.*\.js$/.test(specifier) && context.parentURL) {
      const source = new URL(specifier.replace(/\.js$/, '.ts'), context.parentURL);
      if (existsSync(source)) return next(source.href, context);
    }
    return next(specifier, context);
  },
});

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { basePose, buildPackage, cameraPosition, frame, parseConfig, possiblePose } = await import(
  pathToFileURL(join(root, 'packages/core/src/index.ts')).href
);

const record = { packaging: { type: 'none' }, inner: { type: 'none' }, records: [{ tracks: 5 }] };
/** A colourless record in front of a printed one: stripes 10 mm wide, or one even tone. */
const clear = (card) => {
  const tones = {
    stripes: ['#0f0f0f', '#e6e6e6'],
    black: ['#000000', '#000000'],
    plain: ['#cccccc', '#cccccc'],
  }[card];
  const src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="1600" height="1600"><path fill="${tones[0]}" d="M0 0h32v32H0z"/><path stroke="${tones[1]}" stroke-dasharray="1" stroke-width="32" d="M1 16h31"/></svg>`)}`;
  const art = { src, zoom: 320 / 301.6 };
  return {
    packaging: { type: 'none' },
    inner: { type: 'none' },
    camera: { preset: 'front' },
    records: [{ tracks: 5, colors: [{ color: '#ffffff', opacity: 0 }] }, { pattern: 'picture' }],
    artwork: { discA: art },
  };
};
const board = (finish, printColor, pose, extra = {}) => ({
  packaging: { finish, printColor, wear: 0 },
  camera: { preset: 'front' },
  pose,
  ...extra,
});
const sticker = {
  stickers: [{ on: 'board', x: 95, y: 95, width: 51, thickness: 0.1, lift: 0, material: 'paper' }],
};
const film = { film: { enabled: true } };
/** A plain sleeve standing on a floor of which only the shadow is drawn, as transparency. */
const standing = (pose = {}) => ({
  packaging: { finish: 'matte', printColor: '#9c2f24', wear: 0 },
  camera: { preset: 'three-quarter' },
  background: { ground: 'floor', transparent: true },
  pose,
});
const DARK = '#1b1c20';

/** size: pixels. steps: exposures, in stops, that are also captured to read very bright and very dark areas. */
const VIEWS = [
  { name: 'record-front', scene: 'record', config: { ...record, camera: { preset: 'front' } } },
  {
    name: 'record-yaw30',
    scene: 'record',
    config: { ...record, camera: { preset: 'front' }, pose: { yaw: 30 } },
  },
  {
    name: 'record-tilt',
    scene: 'record',
    config: { ...record, camera: { preset: 'front' }, pose: { pitch: -35 } },
  },
  // Between the whole disc and single grooves, where glints of the music are about as large as a pixel.
  {
    name: 'record-near',
    scene: 'record',
    config: { ...record, camera: { preset: 'front' }, pose: { pitch: -35, zoom: 3.2, panX: -62, panY: 45 } },
  },
  { name: 'groove-macro', scene: 'grooves', config: { ...record, camera: { preset: 'groove-macro' } } },
  {
    name: 'groove-close',
    scene: 'grooves',
    config: { ...record, camera: { preset: 'groove-macro' }, pose: { zoom: 40 } },
  },
  { name: 'clear-tilt', scene: 'clear', config: { ...clear('stripes'), pose: { pitch: -35 } } },
  { name: 'clear-tilt.black', scene: 'clear', config: { ...clear('black'), pose: { pitch: -35 } } },
  { name: 'clear-tilt.plain', scene: 'clear', config: { ...clear('plain'), pose: { pitch: -35 } } },
  { name: 'clear-yaw30.black', scene: 'clear', config: { ...clear('black'), pose: { yaw: 30 } } },
  { name: 'clear-front', scene: 'clear', config: clear('stripes') },
  { name: 'clear-front.black', scene: 'clear', config: clear('black') },
  { name: 'clear-front.plain', scene: 'clear', config: clear('plain') },
  { name: 'board-matte-front', scene: 'board', config: board('matte', '#ffffff', {}, sticker) },
  { name: 'board-matte-yaw35', scene: 'board', config: board('matte', '#ffffff', { yaw: 35 }, sticker) },
  // Dark board at grazing angles, as the side of a box is seen.
  { name: 'board-dark-yaw60', scene: 'board', config: board('matte', DARK, { yaw: 60 }) },
  { name: 'board-dark-yaw78', scene: 'board', config: board('matte', DARK, { yaw: 78 }) },
  { name: 'board-gloss-front', scene: 'board', config: board('gloss', DARK, {}, sticker) },
  { name: 'board-gloss-yaw35', scene: 'board', config: board('gloss', DARK, { yaw: 35 }, sticker) },
  {
    name: 'sticker-close',
    scene: 'board',
    config: board('matte', '#ffffff', { zoom: 22, panX: -113, panY: -113 }, sticker),
  },
  {
    name: 'sticker-low',
    scene: 'board',
    config: board('matte', '#ffffff', { zoom: 22, panX: -95, panY: -69.5 }, sticker),
  },
  {
    name: 'film-front',
    scene: 'film',
    config: board('satin', DARK, { zoom: 3.6, panX: -112, panY: -110 }, film),
  },
  {
    name: 'film-yaw35',
    scene: 'film',
    config: board('satin', DARK, { yaw: 35, zoom: 3.6, panX: -92, panY: -110 }, film),
  },
  {
    name: 'film-yaw-35',
    scene: 'film',
    config: board('satin', DARK, { yaw: -35, zoom: 3.6, panX: -92, panY: -110 }, film),
  },
  { name: 'floor-left', scene: 'floor', config: standing({ pitch: 14 }) },
  { name: 'floor-close', scene: 'floor', config: standing({ pitch: 14, zoom: 5, panX: 40, panY: 140 }) },
];

const SIZE = 800;
const STEPS = [
  ['', 0],
  ['.dark', -3],
  ['.bright', 3],
];
const shots = [];
const views = VIEWS.map(({ name, scene, config: input }) => {
  const { config, issues } = parseConfig(input);
  if (issues.length) throw new Error(`${name}: ${JSON.stringify(issues)}`);
  const { pose } = possiblePose(config, basePose(config));
  const pkg = buildPackage(config);
  const framing = frame(pkg, config, pose, 1);
  for (const [suffix, exposure] of STEPS)
    shots.push({
      name: name + suffix,
      width: SIZE,
      height: SIZE,
      samples: 32,
      config: { ...input, lighting: { exposure }, background: input.background ?? { ground: 'none' } },
    });
  return {
    name,
    scene,
    size: SIZE,
    yaw: pose.yaw,
    pitch: pose.pitch,
    fov: config.camera.fov,
    camera: cameraPosition(pkg, config, framing, pose),
    package: { width: pkg.width, height: pkg.height, depth: pkg.depth },
    finish: config.packaging.finish,
    printColor: config.packaging.printColor,
    sticker: config.stickers[0] ?? null,
  };
});
// Short lists on one line, as the repository's formatter wants them.
const text = JSON.stringify(views, null, 2).replace(
  /\[\s+([^[\]{}]+?)\s+\]/g,
  (_, list) => `[${list.replace(/\s+/g, ' ')}]`,
);
writeFileSync(join(root, 'blender/views.json'), `${text}\n`);

const folder = process.argv[2];
if (folder) {
  mkdirSync(folder, { recursive: true });
  // One capture run is limited to 120 seconds, so the list is cut by scene.
  for (const scene of new Set(VIEWS.map((v) => v.scene))) {
    const own = new Set(VIEWS.filter((v) => v.scene === scene).map((v) => v.name));
    const list = shots.filter((s) => own.has(s.name.replace(/\.(dark|bright)$/, '')));
    writeFileSync(join(folder, `${scene}.json`), JSON.stringify(list));
  }
}
console.log(`${views.length} views`);
