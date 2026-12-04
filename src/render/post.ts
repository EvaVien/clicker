import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import fragmentShader from '../shaders/post.frag?raw';

// Слои сцены: на фоне ничего не светится, золото светится
export const BG_LAYER = 0;
export const GLOW_LAYER = 1;

const GRAIN_FPS = 24;

// Bloom: диапазоны из спецификации, радиус 0.4-0.6, сила 0.3-0.5
const BLOOM_STRENGTH = 0.4;
const BLOOM_RADIUS = 0.5;
const BLOOM_THRESHOLD = 0; // порог не нужен: в glow-слое только то, что должно светиться

// Ступени качества. Размер таргета считаем в CSS-пикселях, а не в долях буфера:
// на телефоне с DPR 2 это прежняя половина буфера, а на ноутбуке с DPR 1 — полная резкость.
export type Quality = 'high' | 'medium' | 'low';
const QUALITY_SCALE: Record<Quality, number> = { high: 1, medium: 0.75, low: 0.55 };
const QUALITY_BLOOM: Record<Quality, number> = {
  high: BLOOM_STRENGTH,
  medium: BLOOM_STRENGTH * 0.75,
  low: 0,
};

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

function createTarget(): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
}

export function createPost(renderer: THREE.WebGLRenderer) {
  const sceneTarget = createTarget(); // фон
  const glowTarget = createTarget(); // золото + свечение

  const bloom = new UnrealBloomPass(
    new THREE.Vector2(1, 1),
    BLOOM_STRENGTH,
    BLOOM_RADIUS,
    BLOOM_THRESHOLD
  );

  const material = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: sceneTarget.texture },
      tGlow: { value: glowTarget.texture },
      uTime: { value: 0 },
      uScreenPx: { value: new THREE.Vector2(1, 1) },
      uSceneRes: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let cssW = 0;
  let cssH = 0;
  let quality: Quality = 'high';
  let calm = false;

  // Размеры меняются только здесь, сцена при ресайзе не пересоздаётся
  function applySize(): void {
    if (cssW === 0 || cssH === 0) return;
    const pixelRatio = renderer.getPixelRatio();
    const screenW = Math.max(1, Math.floor(cssW * pixelRatio));
    const screenH = Math.max(1, Math.floor(cssH * pixelRatio));
    const scale = QUALITY_SCALE[quality];
    const sceneW = Math.max(1, Math.floor(cssW * scale));
    const sceneH = Math.max(1, Math.floor(cssH * scale));
    sceneTarget.setSize(sceneW, sceneH);
    glowTarget.setSize(sceneW, sceneH);
    bloom.setSize(sceneW, sceneH);
    material.uniforms.uScreenPx.value.set(screenW, screenH);
    material.uniforms.uSceneRes.value.set(sceneW, sceneH);
  }

  function setSize(w: number, h: number): void {
    cssW = w;
    cssH = h;
    applySize();
  }

  function setQuality(next: Quality): void {
    if (quality === next) return;
    quality = next;
    bloom.strength = QUALITY_BLOOM[next];
    applySize();
  }

  // Щадящий режим: зерно замирает, остаётся статичная плёнка вместо мельтешения
  function setCalm(value: boolean): void {
    calm = value;
  }

  function render(scene: THREE.Scene, camera: THREE.Camera, nowMs: number): void {
    const background = scene.background;

    // 1. Фон: только слой 0
    camera.layers.set(BG_LAYER);
    renderer.setRenderTarget(sceneTarget);
    renderer.render(scene, camera);

    // 2. Glow-слой: только слой 1, на чёрном (без фона)
    scene.background = null;
    camera.layers.set(GLOW_LAYER);
    renderer.setRenderTarget(glowTarget);
    renderer.render(scene, camera);
    scene.background = background;
    camera.layers.set(BG_LAYER);

    // 3. Bloom: на младшей ступени пропускаем совсем — это самое дорогое размытие
    if (QUALITY_BLOOM[quality] > 0) {
      bloom.render(renderer, glowTarget, glowTarget, 0, false);
    }

    // 4. Композит на экран: фон + золото со свечением, затем vignette, aberration, grain
    renderer.setRenderTarget(null);
    material.uniforms.uTime.value = calm
      ? 0
      : Math.floor((nowMs / 1000) * GRAIN_FPS) % 1000;
    renderer.render(quadScene, quadCamera);
  }

  return { setSize, setQuality, setCalm, render };
}