/**
 * What is left of a product as a GLB file? Swaps the shaders for the standard glTF material, writes the file, reads it back and
 * draws it under a neutral room light beside the engine's own picture.
 */
import { parseConfig } from '@grooveframe/core';
import { presetConfig } from '@grooveframe/presets';
import { acquireHost, ProductScene, ProductView } from '@grooveframe/renderer/internal';
import {
  Box3,
  type BufferAttribute,
  type Matrix3,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { gpuName, run, saveCanvas } from '../shared/capture-client.js';

const size = 700;
await run(async () => {
  const preset = new URLSearchParams(location.search).get('preset') ?? 'splatter';
  const { config } = parseConfig({
    ...presetConfig(preset),
    background: { ground: 'none', color: '#c9c9c5' },
  });
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const view = new ProductView(canvas);
  await view.apply(config);
  await saveCanvas(await view.still({ width: size, height: size, samples: 16 }), 'engine.png');

  const product = new ProductScene(acquireHost(), config);
  await product.apply(config, () => {});
  const out = new Scene();
  const report = { meshes: 0, triangles: 0, dropped: 0 };
  product.scene.updateMatrixWorld(true);
  product.scene.traverseVisible((object) => {
    if (!(object instanceof Mesh) || !(object.material instanceof ShaderMaterial)) return;
    const { uniforms } = object.material;
    const vinyl = 'uDiscRadius' in uniforms;
    if (!vinyl && !('uArtwork' in uniforms)) {
      report.dropped++;
      return;
    }
    const geometry = object.geometry.clone();
    const texture = uniforms['uArtwork']?.value as Texture | undefined;
    const matrix = uniforms['uArtworkMatrix']?.value as Matrix3 | undefined;
    if (matrix) {
      const uv = geometry.getAttribute('uv') as BufferAttribute;
      const point = new Vector2();
      for (let i = 0; i < uv.count; i++) {
        point.fromBufferAttribute(uv, i).applyMatrix3(matrix);
        uv.setXY(i, point.x, point.y);
      }
    }
    // One pixel means that nothing is printed here.
    const printed =
      texture && (texture.image as { width?: number } | null)?.width !== 1 ? texture : undefined;
    const material = new MeshPhysicalMaterial(
      vinyl
        ? { color: '#101010', roughness: 0.32 }
        : { roughness: 0.4, ...(printed ? { map: printed } : { color: '#e9e6de' }) },
    );
    const mesh = new Mesh(geometry, material);
    mesh.applyMatrix4(object.matrixWorld);
    mesh.scale.multiplyScalar(0.001);
    mesh.position.multiplyScalar(0.001);
    out.add(mesh);
    report.meshes++;
    report.triangles += (geometry.index?.count ?? 0) / 3;
  });
  const file = (await new GLTFExporter().parseAsync(out, {
    binary: true,
    maxTextureSize: 2048,
  })) as ArrayBuffer;
  await fetch('/__capture/image?name=product.glb', { method: 'POST', body: file });

  const { scene: read } = await new GLTFLoader().parseAsync(file, '');
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size);
  const stage = new Scene();
  stage.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  stage.background = null;
  renderer.setClearColor('#c9c9c5');
  stage.add(read);
  const box = new Box3().setFromObject(read);
  const middle = box.getCenter(new Vector3());
  const camera = new PerspectiveCamera(20, 1, 0.01, 100);
  camera.position.set(middle.x, middle.y, middle.z + box.getSize(new Vector3()).length() * 2.6);
  camera.lookAt(middle);
  renderer.render(stage, camera);
  await saveCanvas(renderer.domElement, 'glb.png');
  return { gpu: gpuName(renderer.getContext()), bytes: file.byteLength, ...report };
});
