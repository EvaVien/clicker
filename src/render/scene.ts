import { RUNE_GAP_MIN_MS, RUNE_GAP_MAX_MS } from '../game/constants';
import * as THREE from 'three';
import { createPost, GLOW_LAYER, type Quality } from './post';
import { createOrientationGuard } from '../ui/orientation';
import { createFlatScene } from './flat';
import type { SceneApi } from './scene-types';

const GOLD = '#d4af3a';
const FONT_FAMILY = '"UnifrakturMaguntia", Georgia, serif';

const POP_MS = 120;
const POP_SCALE = 0.08;

const FLOAT_MS = 700;
const FLOAT_RISE_PX = 90;
const FLOAT_POOL = 10;
const CRIT_FLOAT_SCALE = 1.5;

const IS_MOBILE = window.matchMedia('(pointer: coarse)').matches;
const PARTICLE_MAX = IS_MOBILE ? 40 : 60;
const PARTICLE_LIFE_MS = 700;
const SPARKS_PER_TAP = 5;
const SPARKS_PER_CRIT = 10;
const SPARK_SIZE_PX = 9;
const SPARK_SPEED_MIN = 110;
const SPARK_SPEED_MAX = 260;
const GRAVITY = 420;

const DESKTOP_QUERY = '(min-width: 900px) and (min-height: 600px)';

const EMBER_COUNT = IS_MOBILE ? 14 : 22;
const EMBER_MIN_LIFE_MS = 3500;
const EMBER_MAX_LIFE_MS = 7000;

// Качество: понижаем при просадке, поднимаем только если запас держится долго
const QUALITY_ORDER: Quality[] = ['low', 'medium', 'high'];
const FPS_WINDOW_MS = 2000;
const FPS_WARMUP_MS = 3000;
const FPS_DOWN = 45;
const FPS_UP = 57;
const FPS_UP_HOLD_MS = 12000;
const MAX_UPGRADES = 2;

interface Ember {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  bornAt: number;
  life: number;
  x0: number;
  y0: number;
  rise: number;
  sway: number;
  phase: number;
  size: number;
}

function drawRune(ctx: CanvasRenderingContext2D, variant: number): void {
  const shapes: [number, number, number, number][][] = [
    [[0, -36, 0, 36], [0, -36, 22, -14]],
    [[0, -36, 0, 36], [0, -36, 22, -14], [22, -14, 0, 8]],
    [[0, -36, 0, 36], [-20, -20, 20, 20]],
    [[0, -36, 0, 36], [-20, -12, 0, -36], [0, -36, 20, -12]],
    [[0, -36, 0, 36], [0, 0, -22, 22], [0, -36, 22, -14]],
  ];
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of shapes[variant % shapes.length] ?? []) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
}

function createRingTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';

  ctx.lineWidth = 3;
  for (const r of [0.47, 0.34]) {
    ctx.beginPath();
    ctx.arc(c, c, r * size, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.lineWidth = 4;
  const runes = 24;
  for (let i = 0; i < runes; i++) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate((i / runes) * Math.PI * 2);
    ctx.translate(0, -0.405 * size);
    drawRune(ctx, (i * 7 + 3) % 5);
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const SHAKE_MIN_PX = 3;
const SHAKE_MAX_PX = 6;
const SHAKE_MS = 120;

interface Floater {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  bornAt: number;
  startY: number;
}

interface Particle {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  bornAt: number;
  x0: number;
  y0: number;
  vx: number;
  vy: number;
}

function createTextTexture(width: number, height: number, fontSize: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return {
    texture,
    set(text: string): void {
      ctx.clearRect(0, 0, width, height);
      let size = fontSize;
      ctx.font = `${size}px ${FONT_FAMILY}`;
      while (ctx.measureText(text).width > width * 0.94 && size > 20) {
        size -= 8;
        ctx.font = `${size}px ${FONT_FAMILY}`;
      }
      ctx.fillStyle = GOLD;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, width / 2, height / 2);
      texture.needsUpdate = true;
    },
  };
}

function createSparkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Доля экрана под шторкой магазина живёт в CSS: сцена читает её оттуда
function sheetFraction(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--sheet-frac');
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? Math.min(0.7, Math.max(0.2, value)) : 0.46;
}

export function createScene(): SceneApi {
  // Без WebGL игра не должна превращаться в чёрный экран: уходим на запасную 2D-сцену
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false });
    if (!renderer.getContext()) throw new Error('webgl unavailable');
  } catch {
    return createFlatScene();
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0c10);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 1;

  let post: ReturnType<typeof createPost>;
  try {
    post = createPost(renderer);
  } catch {
    renderer.domElement.remove();
    renderer.dispose();
    return createFlatScene();
  }
  const orientation = createOrientationGuard();

  // Системная настройка «уменьшить движение»: без тряски, без мерцания, искр вдвое меньше
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let calm = motionQuery.matches;
  function applyCalm(): void {
    post.setCalm(calm);
  }
  applyCalm();
  motionQuery.addEventListener('change', (e) => {
    calm = e.matches;
    applyCalm();
  });
  const sparkCount = (n: number): number => (calm ? Math.ceil(n / 2) : n);

  const backgroundLight = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        const vec3 LIGHT = vec3(0.807, 0.855, 0.913);
        const float PEAK = 0.009;

        float lightWindow(vec2 uv, vec2 c, vec2 r) {
          float g = 1.0 - smoothstep(0.0, 1.0, length((uv - c) / r));
          return g * g;
        }

        void main() {
          float l = lightWindow(vUv, vec2(0.12, 0.93), vec2(0.55, 0.38))
                  + 0.5 * lightWindow(vUv, vec2(0.92, 0.80), vec2(0.40, 0.28));
          gl_FragColor = vec4(LIGHT * PEAK * l, 1.0);
        }
      `,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })
  );
  backgroundLight.frustumCulled = false;
  backgroundLight.renderOrder = -1;
  scene.add(backgroundLight);

  const root = new THREE.Group();
  scene.add(root);

  let w = 0;
  let h = 0;
  let baseW = 0;
  let listFraction = 0.46;
  let insetTop = 54;
  let insetBottom = 54;
  let popStart = -1e9;
  let shakeStart = -1e9;
  let shakeX = 0;
  let shakeY = 0;

  let ringAngle = 0;
  let ringActivity = 0;
  let ringPulseStart = -1e9;
  let ringFlashStart = -1e9;
  let ascendGlowStart = -1e9;
  let lastRenderNow = 0;
  let ringSize = 0;

  const focus = new THREE.Group();
  root.add(focus);

  const numberText = createTextTexture(1024, 256, 160);
  const numberMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: numberText.texture, transparent: true })
  );
  focus.add(numberMesh);

  const ringMaterial = new THREE.MeshBasicMaterial({
    map: createRingTexture(),
    color: GOLD,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ringMaterial);
  ringMesh.position.z = -0.1;
  focus.add(ringMesh);

  const floatText = createTextTexture(256, 128, 90);
  const critFloatText = createTextTexture(256, 128, 90);
  const floatGeometry = new THREE.PlaneGeometry(1, 1);
  const floaters: Floater[] = [];
  for (let i = 0; i < FLOAT_POOL; i++) {
    const material = new THREE.MeshBasicMaterial({
      map: floatText.texture,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(floatGeometry, material);
    mesh.scale.set(128, 64, 1);
    mesh.position.z = 0.1;
    mesh.visible = false;
    root.add(mesh);
    floaters.push({ mesh, material, bornAt: -1, startY: 0 });
  }

  const sparkTexture = createSparkTexture();
  const sparkGeometry = new THREE.PlaneGeometry(1, 1);
  const particles: Particle[] = [];
  for (let i = 0; i < PARTICLE_MAX; i++) {
    const material = new THREE.MeshBasicMaterial({
      map: sparkTexture,
      color: GOLD,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sparkGeometry, material);
    mesh.position.z = 0.2;
    mesh.visible = false;
    root.add(mesh);
    particles.push({ mesh, material, bornAt: -1, x0: 0, y0: 0, vx: 0, vy: 0 });
  }

  const embers: Ember[] = [];
  for (let i = 0; i < EMBER_COUNT; i++) {
    const material = new THREE.MeshBasicMaterial({
      map: sparkTexture,
      color: GOLD,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sparkGeometry, material);
    mesh.position.z = 0.05;
    root.add(mesh);
    embers.push({ mesh, material, bornAt: -1, life: 1, x0: 0, y0: 0, rise: 0, sway: 0, phase: 0, size: 0 });
  }

  const RUNE_LIFE_MS = 11000;
  const RUNE_SIZE_PX = IS_MOBILE ? 64 : 72;
  const RUNE_HIT_PX = 52;
  const runeCanvas = document.createElement('canvas');
  runeCanvas.width = 128;
  runeCanvas.height = 128;
  const runeCtx = runeCanvas.getContext('2d')!;
  runeCtx.translate(64, 64);
  runeCtx.scale(1.35, 1.35);
  runeCtx.strokeStyle = '#ffffff';
  runeCtx.lineCap = 'round';
  runeCtx.lineWidth = 7;
  drawRune(runeCtx, 2);
  const runeTexture = new THREE.CanvasTexture(runeCanvas);
  runeTexture.colorSpace = THREE.SRGBColorSpace;
  const runeMaterial = new THREE.MeshBasicMaterial({
    map: runeTexture,
    color: GOLD,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const runeMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), runeMaterial);
  runeMesh.position.z = 0.15;
  runeMesh.visible = false;
  root.add(runeMesh);
  let runeActive = false;
  let runeBornAt = 0;
  let runeNextAt = performance.now() + 40000 + Math.random() * 30000;
  let runeGap: () => [number, number] = () => [RUNE_GAP_MIN_MS, RUNE_GAP_MAX_MS];
  let runeMiss: () => void = () => {};
  function scheduleNextRune(now: number): void {
    const [min, max] = runeGap();
    runeNextAt = now + min + Math.random() * (max - min);
  }
  let runeDir = 1;
  let runeYFrac = 0.5;
  let runePhase = 0;
  const bonusText = createTextTexture(512, 128, 90);

  function updateRune(now: number): void {
    if (!runeActive) {
      if (now < runeNextAt) return;
      runeActive = true;
      runeBornAt = now;
      runeDir = Math.random() < 0.5 ? 1 : -1;
      runeYFrac = 0.25 + Math.random() * 0.55;
      runePhase = Math.random() * Math.PI * 2;
      runeMesh.visible = true;
    }
    const t = (now - runeBornAt) / RUNE_LIFE_MS;
    if (t >= 1) {
      runeActive = false;
      runeMesh.visible = false;
      runeMiss(); // пропуск руны сбрасывает цепочку
      scheduleNextRune(now);
    return;
    }
    const span = w + 120;
    const x = runeDir > 0 ? -w / 2 - 60 + span * t : w / 2 + 60 - span * t;
    const free = Math.max(60, h * (1 - listFraction) - insetTop - insetBottom);
    const y =
      -h / 2 + h * listFraction + insetBottom + free * runeYFrac +
      Math.sin(t * Math.PI * 3 + runePhase) * 22;
    runeMesh.position.set(x, y, 0.15);
    const size = RUNE_SIZE_PX * (1 + 0.07 * Math.sin(now * 0.004));
    runeMesh.scale.set(size, size, 1);
    runeMaterial.opacity =
      Math.min(t / 0.1, 1) * Math.min((1 - t) / 0.15, 1) * (0.75 + 0.2 * Math.sin(now * 0.005));
  }

  function runeHit(x: number, y: number): { x: number; y: number } | null {
    if (!runeActive) return null;
    const dx = x - w / 2 - runeMesh.position.x;
    const dy = h / 2 - y - runeMesh.position.y;
    if (dx * dx + dy * dy > RUNE_HIT_PX * RUNE_HIT_PX) return null;
        runeActive = false;
    runeMesh.visible = false;
    return { x: runeMesh.position.x + w / 2, y: h / 2 - runeMesh.position.y };
  }

  function bonusFeedback(x: number, y: number, text: string): void {
    const now = performance.now();
    bonusText.set(text);
    const floater = floaters.find((item) => item.bornAt < 0);
    if (floater) {
      floater.bornAt = now;
      floater.startY = h / 2 - y + 40;
      floater.material.map = bonusText.texture;
      floater.material.opacity = 1;
      floater.mesh.scale.set(256, 128, 1);
      floater.mesh.position.x = x - w / 2;
      floater.mesh.position.y = floater.startY;
      floater.mesh.visible = true;
    }
    emitSparks(x - w / 2, h / 2 - y, sparkCount(16), now);
    if (!calm) {
      const amplitude = SHAKE_MIN_PX + Math.random() * (SHAKE_MAX_PX - SHAKE_MIN_PX);
      const angle = Math.random() * Math.PI * 2;
      shakeX = Math.cos(angle) * amplitude;
      shakeY = Math.sin(angle) * amplitude;
      shakeStart = now;
    }
    ringFlashStart = now;
    popStart = now;
  }

  function ascendFeedback(): void {
    const now = performance.now();
    ascendGlowStart = now;
    ringFlashStart = now;
    ringPulseStart = now;
    ringActivity = 1;
    popStart = now;
    emitSparks(0, focus.position.y, sparkCount(IS_MOBILE ? 24 : 36), now, true);
    if (!calm) {
      const angle = Math.random() * Math.PI * 2;
      shakeX = Math.cos(angle) * SHAKE_MAX_PX;
      shakeY = Math.sin(angle) * SHAKE_MAX_PX;
      shakeStart = now;
    }
  }

  root.traverse((object) => object.layers.set(GLOW_LAYER));

  function emitSparks(px: number, py: number, count: number, now: number, radial = false): void {
    let emitted = 0;
    for (const p of particles) {
      if (emitted >= count) break;
      if (p.bornAt >= 0) continue;
      const angle = radial
        ? Math.random() * Math.PI * 2
        : Math.PI / 9 + Math.random() * ((Math.PI * 7) / 9);
      const speed = SPARK_SPEED_MIN + Math.random() * (SPARK_SPEED_MAX - SPARK_SPEED_MIN);
      p.bornAt = now;
      p.x0 = px;
      p.y0 = py;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.material.opacity = 1;
      p.mesh.visible = true;
      emitted++;
    }
  }

  function tapFeedback(x: number, y: number, crit = false): void {
    const now = performance.now();
    popStart = now;
    ringPulseStart = now;
    ringActivity = Math.min(1, ringActivity + (crit ? 0.4 : 0.15));
    if (crit) ringFlashStart = now;

    const floater = floaters.find((item) => item.bornAt < 0);
    if (floater) {
      const k = crit ? CRIT_FLOAT_SCALE : 1;
      floater.bornAt = now;
      floater.startY = h / 2 - y + 40;
      floater.material.map = crit ? critFloatText.texture : floatText.texture;
      floater.material.opacity = 1;
      floater.mesh.scale.set(128 * k, 64 * k, 1);
      floater.mesh.position.x = x - w / 2;
      floater.mesh.position.y = floater.startY;
      floater.mesh.visible = true;
    }

    emitSparks(
      x - w / 2,
      h / 2 - y,
      sparkCount(crit ? SPARKS_PER_CRIT : SPARKS_PER_TAP),
      now
    );

    if (crit && !calm) {
      const amplitude = SHAKE_MIN_PX + Math.random() * (SHAKE_MAX_PX - SHAKE_MIN_PX);
      const angle = Math.random() * Math.PI * 2;
      shakeX = Math.cos(angle) * amplitude;
      shakeY = Math.sin(angle) * amplitude;
      shakeStart = now;
    }
  }

  function resize(force = false): void {
    const nextW = renderer.domElement.clientWidth;
    const nextH = renderer.domElement.clientHeight;
    if (nextW === 0 || nextH === 0) return;
    if (!force && nextW === w && nextH === h) return;
    w = nextW;
    h = nextH;
    renderer.setSize(w, h, false);
    post.setSize(w, h);
    camera.left = -w / 2;
    camera.right = w / 2;
    camera.top = h / 2;
    camera.bottom = -h / 2;
    camera.updateProjectionMatrix();

    const desktop = window.matchMedia(DESKTOP_QUERY).matches;
    listFraction = desktop ? 0 : sheetFraction();

    const hud = document.getElementById('hud');
    const goal = document.getElementById('goal');
    insetTop = hud ? hud.getBoundingClientRect().bottom + 10 : 54;
    insetBottom = goal ? goal.getBoundingClientRect().height + 12 : 54;

    const freeH = Math.max(120, h * (1 - listFraction) - insetTop - insetBottom);
    focus.position.y = (h * listFraction + insetBottom - insetTop) / 2;
    ringSize = Math.min(w * 0.92, freeH * 0.94);
    ringMesh.scale.set(ringSize, ringSize, 1);
    baseW = Math.min(w * 0.9, 600, ringSize);
  }

  let resizeTimer = 0;
  function scheduleResize(): void {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => resize(true), 120);
  }
  window.addEventListener('resize', scheduleResize);
  window.addEventListener('orientationchange', scheduleResize);
  window.visualViewport?.addEventListener('resize', scheduleResize);
  new ResizeObserver(scheduleResize).observe(renderer.domElement);
  resize();

  // --- Автокачество: считаем кадры и подстраиваем нагрузку под устройство ---
  let qualityIndex = QUALITY_ORDER.length - 1; // начинаем с полного
  let fpsFrames = 0;
  let fpsWindowStart = 0;
  let calmSince = 0;
  let upgrades = 0;

  function measureFps(now: number): void {
    if (fpsWindowStart === 0) {
      fpsWindowStart = now;
      fpsFrames = 0;
      return;
    }
    fpsFrames++;
    const elapsed = now - fpsWindowStart;
    if (elapsed < FPS_WINDOW_MS) return;
    const fps = (fpsFrames * 1000) / elapsed;
    fpsFrames = 0;
    fpsWindowStart = now;
    if (now < FPS_WARMUP_MS) return; // первые секунды — загрузка и компиляция шейдеров

    if (fps < FPS_DOWN && qualityIndex > 0) {
      qualityIndex--;
      const next = QUALITY_ORDER[qualityIndex] ?? 'low';
      post.setQuality(next);
      calmSince = 0;
      console.info('[круг] качество → ' + next + ' (' + Math.round(fps) + ' к/с)');
      return;
    }
    if (fps > FPS_UP && qualityIndex < QUALITY_ORDER.length - 1 && upgrades < MAX_UPGRADES) {
      if (calmSince === 0) calmSince = now;
      if (now - calmSince >= FPS_UP_HOLD_MS) {
        qualityIndex++;
        upgrades++;
        calmSince = 0;
        const next = QUALITY_ORDER[qualityIndex] ?? 'high';
        post.setQuality(next);
        console.info('[круг] качество → ' + next + ' (' + Math.round(fps) + ' к/с)');
      }
      return;
    }
    calmSince = 0;
  }

  function render(): void {
    if (orientation.isBlocked()) return;
    const now = performance.now();
    measureFps(now);

    const popT = Math.min((now - popStart) / POP_MS, 1);
    const pop = 1 + POP_SCALE * (1 - popT) * (1 - popT);
    numberMesh.scale.set(baseW * pop, (baseW / 4) * pop, 1);

    const dt = lastRenderNow === 0 ? 0 : Math.min(0.1, (now - lastRenderNow) / 1000);
    lastRenderNow = now;
    ringActivity = Math.max(0, ringActivity - dt * 0.35);
    ringAngle -= dt * (0.04 + ringActivity * 0.5) * (calm ? 0.3 : 1);
    ringMesh.rotation.z = ringAngle;
    const ringPulseT = Math.min((now - ringPulseStart) / 180, 1);
    const ringPulse = 1 + 0.02 * (1 - ringPulseT) * (1 - ringPulseT);
    ringMesh.scale.set(ringSize * ringPulse, ringSize * ringPulse, 1);
    const flashT = Math.min((now - ringFlashStart) / 260, 1);
    const flash = (1 - flashT) * (1 - flashT);
    const ascendT = Math.min((now - ascendGlowStart) / 900, 1);
    const ascendGlow = (1 - ascendT) * (1 - ascendT);
    ringMaterial.opacity =
      0.32 +
      (calm ? 0 : 0.08 * Math.sin(now * 0.0015)) +
      ringActivity * 0.1 +
      flash * 0.45 +
      ascendGlow * 0.6;

    for (const ember of embers) {
      if (ember.bornAt < 0 || now - ember.bornAt >= ember.life) {
        const first = ember.bornAt < 0;
        ember.life = EMBER_MIN_LIFE_MS + Math.random() * (EMBER_MAX_LIFE_MS - EMBER_MIN_LIFE_MS);
        ember.bornAt = now - (first ? Math.random() * ember.life : 0);
        ember.x0 = (Math.random() - 0.5) * w;
        ember.y0 = h * (listFraction - 0.5) + Math.random() * h * 0.12;
        ember.rise = 25 + Math.random() * 35;
        ember.sway = 6 + Math.random() * 10;
        ember.phase = Math.random() * Math.PI * 2;
        ember.size = 3 + Math.random() * 4;
      }
      const t = (now - ember.bornAt) / ember.life;
      const sec = (now - ember.bornAt) / 1000;
      ember.mesh.position.x = ember.x0 + Math.sin(sec * 0.9 + ember.phase) * ember.sway;
      ember.mesh.position.y = ember.y0 + ember.rise * sec;
      ember.mesh.scale.set(ember.size, ember.size, 1);
      ember.material.opacity = Math.min(t / 0.15, 1) * Math.min((1 - t) / 0.4, 1) * 0.55;
    }

    const shakeT = Math.min((now - shakeStart) / SHAKE_MS, 1);
    const shakeLeft = 1 - shakeT * (2 - shakeT);
    root.position.set(shakeX * shakeLeft, shakeY * shakeLeft, 0);

    for (const floater of floaters) {
      if (floater.bornAt < 0) continue;
      const t = (now - floater.bornAt) / FLOAT_MS;
      if (t >= 1) {
        floater.bornAt = -1;
        floater.mesh.visible = false;
        continue;
      }
      floater.mesh.position.y = floater.startY + FLOAT_RISE_PX * t;
      floater.material.opacity = 1 - t;
    }

    for (const p of particles) {
      if (p.bornAt < 0) continue;
      const t = (now - p.bornAt) / PARTICLE_LIFE_MS;
      if (t >= 1) {
        p.bornAt = -1;
        p.mesh.visible = false;
        continue;
      }
      const sec = (now - p.bornAt) / 1000;
      p.mesh.position.x = p.x0 + p.vx * sec;
      p.mesh.position.y = p.y0 + p.vy * sec - 0.5 * GRAVITY * sec * sec;
      const size = SPARK_SIZE_PX * (1 - 0.6 * t);
      p.mesh.scale.set(size, size, 1);
      p.material.opacity = 1 - t;
    }

    updateRune(now);
    post.render(scene, camera, now);
  }

  return {
    canvas: renderer.domElement,
    setNumber: numberText.set,
    setFloatText: floatText.set,
    setCritFloatText: critFloatText.set,
    tapFeedback,
    runeHit,
    bonusFeedback,
    ascendFeedback,
    relayout: () => resize(true),
    render,
    setRuneTiming(gap, onMiss) {
    runeGap = gap;
    runeMiss = onMiss;
    },
     scheduleRune() {
     scheduleNextRune(performance.now());
    },
  };
}