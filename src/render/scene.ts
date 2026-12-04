import * as THREE from 'three';
import { createPost, GLOW_LAYER } from './post';
import { createOrientationGuard } from '../ui/orientation';

const GOLD = '#d4af3a';
const FONT_FAMILY = '"UnifrakturMaguntia", Georgia, serif';

const POP_MS = 120;
const POP_SCALE = 0.08;

const FLOAT_MS = 700;
const FLOAT_RISE_PX = 90;
const FLOAT_POOL = 10;
const CRIT_FLOAT_SCALE = 1.5;

// Искры: потолок из спецификации, 40 на мобиле и 60 на десктопе, жизнь 700 мс
const IS_MOBILE = window.matchMedia('(pointer: coarse)').matches;
const PARTICLE_MAX = IS_MOBILE ? 40 : 60;
const PARTICLE_LIFE_MS = 700;
const SPARKS_PER_TAP = 5;
const SPARKS_PER_CRIT = 10;
const SPARK_SIZE_PX = 9;
const SPARK_SPEED_MIN = 110;
const SPARK_SPEED_MAX = 260;
const GRAVITY = 420;

// Композиция: доля высоты экрана под списком. Должна совпадать с height в style.css.
const LIST_FRACTION = 0.42;

// Тлеющие искры по фону
const EMBER_COUNT = IS_MOBILE ? 14 : 22;
const EMBER_MIN_LIFE_MS = 3500;
const EMBER_MAX_LIFE_MS = 7000;

interface Ember {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  bornAt: number; // -1 = ещё не появилась
  life: number;
  x0: number;
  y0: number;
  rise: number;
  sway: number;
  phase: number;
  size: number;
}

// Одна руна: вертикальная черта и несколько штрихов, выбор по номеру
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

// Кольцо рун: две окружности и руны между ними, нарисованные линиями (без шрифтов).
// Цвет рисуем белым, золотым его делает материал.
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
    ctx.translate(0, -0.405 * size); // середина между окружностями
    drawRune(ctx, (i * 7 + 3) % 5);
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Shake при крите: сдвиг 3-6 px, возврат за 120 мс
const SHAKE_MIN_PX = 3;
const SHAKE_MAX_PX = 6;
const SHAKE_MS = 120;

interface Floater {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  bornAt: number; // -1 = свободен
  startY: number;
}

interface Particle {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  bornAt: number; // -1 = свободна
  x0: number;
  y0: number;
  vx: number;
  vy: number;
}

// Текст рисуется на обычном 2D-канвасе и становится текстурой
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

// Мягкое светящееся пятнышко для искр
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

export function createScene() {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0c10);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 1;

  const post = createPost(renderer);
  const orientation = createOrientationGuard();
  // Должно совпадать с @media в style.css: широкий И высокий экран, а не телефон в горизонтали
  const DESKTOP_QUERY = '(min-width: 900px) and (min-height: 600px)';

  // Фон (слой 0): к заливке #0a0c10 добавляются два мягких "окна" холодного света сверху.
  // PEAK это сила света в линейных единицах: 0.005 слабее, 0.014 заметно ярче.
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
        const vec3 LIGHT = vec3(0.807, 0.855, 0.913); // #e8eef5 в линейных единицах
        const float PEAK = 0.009;

        // центр окна c и радиусы r в долях экрана; мягкий спад к краю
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

  // Всё содержимое лежит в root: его сдвигает shake, фон остаётся на месте
  const root = new THREE.Group();
  scene.add(root);

  let w = 0;
  let h = 0;
  let baseW = 0;
  let listFraction = LIST_FRACTION; // на широком экране списка под сценой нет, тогда 0
  let popStart = -1e9;
  let shakeStart = -1e9;
  let shakeX = 0;
  let shakeY = 0;

  // Живое кольцо: накопленный угол, активность (тает), пульс и вспышка
  let ringAngle = 0;
  let ringActivity = 0;
  let ringPulseStart = -1e9;
  let ringFlashStart = -1e9;
  let ascendGlowStart = -1e9;
  let lastRenderNow = 0;
  let ringSize = 0;

  // Фокус: число и кольцо рун. Стоит по центру свободной области над списком, а не всего экрана
  const focus = new THREE.Group();
  root.add(focus);

  const numberText = createTextTexture(1024, 256, 160);
  const numberMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: numberText.texture, transparent: true })
  );
  focus.add(numberMesh);

  // Кольцо рун за числом: медленно вращается и слегка мерцает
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

  // Всплывающие "+1" и "+5": наборы спрайтов создаются один раз и переиспользуются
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

  // Искры: тоже пул, новые объекты в игре не создаются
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

  // Тлеющие искры по фону: пул из нескольких спрайтов, которые медленно поднимаются и гаснут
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

  // Блуждающая руна: редкий дар, проплывающий по сцене. Тап по ней — крупный бонус.
  const RUNE_LIFE_MS = 11000;
  const RUNE_SIZE_PX = IS_MOBILE ? 64 : 72;
  const RUNE_HIT_PX = 52;
  const RUNE_GAP_MIN_MS = 75000;
  const RUNE_GAP_MAX_MS = 150000;
  const runeCanvas = document.createElement('canvas');
  runeCanvas.width = 128;
  runeCanvas.height = 128;
  const runeCtx = runeCanvas.getContext('2d')!;
  runeCtx.translate(64, 64);
  runeCtx.scale(1.35, 1.35);
  runeCtx.strokeStyle = '#ffffff';
  runeCtx.lineCap = 'round';
  runeCtx.lineWidth = 7;
  drawRune(runeCtx, 2); // Гебо: крест-дар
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
      runeNextAt = now + RUNE_GAP_MIN_MS + Math.random() * (RUNE_GAP_MAX_MS - RUNE_GAP_MIN_MS);
      return;
    }
    const span = w + 120;
    const x = runeDir > 0 ? -w / 2 - 60 + span * t : w / 2 + 60 - span * t;
    const free = h * (1 - listFraction);
    const y = -h / 2 + h * listFraction + free * runeYFrac + Math.sin(t * Math.PI * 3 + runePhase) * 22;
    runeMesh.position.set(x, y, 0.15);
    const size = RUNE_SIZE_PX * (1 + 0.07 * Math.sin(now * 0.004));
    runeMesh.scale.set(size, size, 1);
    runeMaterial.opacity =
      Math.min(t / 0.1, 1) * Math.min((1 - t) / 0.15, 1) * (0.75 + 0.2 * Math.sin(now * 0.005));
  }

  // Попал ли тап по руне. Если да — гасит её и возвращает её экранные координаты.
  function runeHit(x: number, y: number): { x: number; y: number } | null {
    if (!runeActive) return null;
    const dx = x - w / 2 - runeMesh.position.x;
    const dy = h / 2 - y - runeMesh.position.y;
    if (dx * dx + dy * dy > RUNE_HIT_PX * RUNE_HIT_PX) return null;
    runeActive = false;
    runeMesh.visible = false;
    runeNextAt = performance.now() + RUNE_GAP_MIN_MS + Math.random() * (RUNE_GAP_MAX_MS - RUNE_GAP_MIN_MS);
    return { x: runeMesh.position.x + w / 2, y: h / 2 - runeMesh.position.y };
  }

  // Отклик на сбор руны: крупная цифра, сноп искр, тряска и вспышка кольца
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
    emitSparks(x - w / 2, h / 2 - y, 16, now);
    const amplitude = SHAKE_MIN_PX + Math.random() * (SHAKE_MAX_PX - SHAKE_MIN_PX);
    const angle = Math.random() * Math.PI * 2;
    shakeX = Math.cos(angle) * amplitude;
    shakeY = Math.sin(angle) * amplitude;
    shakeStart = now;
    ringFlashStart = now;
    popStart = now;
  }

  // Ритуал вознесения: кольцо горит ~секунду и раскручивается, сноп искр из центра, тряска
  function ascendFeedback(): void {
    const now = performance.now();
    ascendGlowStart = now;
    ringFlashStart = now;
    ringPulseStart = now;
    ringActivity = 1;
    popStart = now;
    emitSparks(0, focus.position.y, IS_MOBILE ? 24 : 36, now, true);
    const angle = Math.random() * Math.PI * 2;
    shakeX = Math.cos(angle) * SHAKE_MAX_PX;
    shakeY = Math.sin(angle) * SHAKE_MAX_PX;
    shakeStart = now;
  }

  // Всё золотое (число, "+1", искры) переезжает в glow-слой: только оно светится
  root.traverse((object) => object.layers.set(GLOW_LAYER));

  // px, py: точка вылета в координатах сцены
  function emitSparks(px: number, py: number, count: number, now: number, radial = false): void {
    let emitted = 0;
    for (const p of particles) {
      if (emitted >= count) break;
      if (p.bornAt >= 0) continue; // занята, ищем свободную
      const angle = radial
        ? Math.random() * Math.PI * 2 // во все стороны: ритуал вознесения
        : Math.PI / 9 + Math.random() * ((Math.PI * 7) / 9); // веер вверх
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

  // x, y: координаты тапа в пикселях экрана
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

    emitSparks(x - w / 2, h / 2 - y, crit ? SPARKS_PER_CRIT : SPARKS_PER_TAP, now);

    if (crit) {
      const amplitude = SHAKE_MIN_PX + Math.random() * (SHAKE_MAX_PX - SHAKE_MIN_PX);
      const angle = Math.random() * Math.PI * 2;
      shakeX = Math.cos(angle) * amplitude;
      shakeY = Math.sin(angle) * amplitude;
      shakeStart = now;
    }
  }

  function resize(): void {
    // Размер берём у самого канваса: его растягивает CSS, а не события iOS при повороте
    const nextW = renderer.domElement.clientWidth;
    const nextH = renderer.domElement.clientHeight;
    if (nextW === 0 || nextH === 0) return; // промежуточный размер во время поворота
    if (nextW === w && nextH === h) return; // не изменилось — не пересоздаём GPU-буферы
    w = nextW;
    h = nextH;
    renderer.setSize(w, h, false);
    post.setSize(w, h);
    camera.left = -w / 2;
    camera.right = w / 2;
    camera.top = h / 2;
    camera.bottom = -h / 2;
    camera.updateProjectionMatrix();
    listFraction = window.matchMedia(DESKTOP_QUERY).matches ? 0 : LIST_FRACTION;
    focus.position.y = (h * listFraction) / 2;
    ringSize = Math.min(w * 0.92, h * (1 - listFraction) * 0.82);
    ringMesh.scale.set(ringSize, ringSize, 1);
    // Число никогда не шире кольца: иначе на низком экране оно прячет кольцо целиком
    baseW = Math.min(w * 0.9, 600, ringSize);
  }

  // Поворот шлёт много событий подряд. Ждём, пока размеры устаканятся, и пересчитываем один раз.
  let resizeTimer = 0;
  function scheduleResize(): void {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(resize, 120);
  }
  window.addEventListener('resize', scheduleResize);
  window.addEventListener('orientationchange', scheduleResize);
  window.visualViewport?.addEventListener('resize', scheduleResize);
  new ResizeObserver(scheduleResize).observe(renderer.domElement);
  resize();

  function render(): void {
    if (orientation.isBlocked()) return; // низкая горизонталь: кадр не рисуем
    const now = performance.now();

    // Пульс числа
    const popT = Math.min((now - popStart) / POP_MS, 1);
    const pop = 1 + POP_SCALE * (1 - popT) * (1 - popT);
    numberMesh.scale.set(baseW * pop, (baseW / 4) * pop, 1);

    // Живое кольцо: скорость вращения от активности, пульс при тапе, вспышка при крите
    const dt = lastRenderNow === 0 ? 0 : Math.min(0.1, (now - lastRenderNow) / 1000);
    lastRenderNow = now;
    ringActivity = Math.max(0, ringActivity - dt * 0.35);
    ringAngle -= dt * (0.04 + ringActivity * 0.5);
    ringMesh.rotation.z = ringAngle;
    const ringPulseT = Math.min((now - ringPulseStart) / 180, 1);
    const ringPulse = 1 + 0.02 * (1 - ringPulseT) * (1 - ringPulseT);
    ringMesh.scale.set(ringSize * ringPulse, ringSize * ringPulse, 1);
    const flashT = Math.min((now - ringFlashStart) / 260, 1);
    const flash = (1 - flashT) * (1 - flashT);
    const ascendT = Math.min((now - ascendGlowStart) / 900, 1);
    const ascendGlow = (1 - ascendT) * (1 - ascendT);
    ringMaterial.opacity =
      0.32 + 0.08 * Math.sin(now * 0.0015) + ringActivity * 0.1 + flash * 0.45 + ascendGlow * 0.6;

    // Тлеющие искры: поднимаются от верхней границы списка, покачиваются и гаснут
    for (const ember of embers) {
      if (ember.bornAt < 0 || now - ember.bornAt >= ember.life) {
        const first = ember.bornAt < 0;
        ember.life = EMBER_MIN_LIFE_MS + Math.random() * (EMBER_MAX_LIFE_MS - EMBER_MIN_LIFE_MS);
        ember.bornAt = now - (first ? Math.random() * ember.life : 0); // первые сразу в разных фазах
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

    // Shake: сдвиг root сразу на полную величину, возврат по easeOutQuad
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
    render,
  };
}