import { createOrientationGuard } from '../ui/orientation';
import type { SceneApi } from './scene-types';
import { RUNE_GAP_MIN_MS, RUNE_GAP_MAX_MS } from '../game/constants';

const GOLD = '#d4af3a';
const FONT_FAMILY = '"UnifrakturMaguntia", Georgia, serif';
const DESKTOP_QUERY = '(min-width: 900px) and (min-height: 600px)';

const FLOAT_MS = 700;
const FLOAT_RISE_PX = 90;
const SPARK_LIFE_MS = 700;
const SPARK_MAX = 40;
const GRAVITY = 420;
const SHAKE_MS = 120;
const EMBER_COUNT = 12;

const RUNE_LIFE_MS = 11000;
const RUNE_HIT_PX = 52;

function sheetFraction(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--sheet-frac');
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? Math.min(0.7, Math.max(0.2, value)) : 0.46;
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

interface Floater {
  text: string;
  x: number;
  y: number;
  bornAt: number;
  scale: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  bornAt: number;
}

interface Ember {
  x: number;
  y: number;
  rise: number;
  sway: number;
  phase: number;
  size: number;
  bornAt: number;
  life: number;
}

// Запасная сцена на обычном 2D-канвасе: включается, если WebGL недоступен.
// Кольцо, число, искры, руна и тряска сохраняются — теряются только свечение и зерно.
export function createFlatScene(): SceneApi {
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const orientation = createOrientationGuard();

  // Системная настройка «уменьшить движение»: без тряски, искр вдвое меньше
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let calm = motionQuery.matches;
  motionQuery.addEventListener('change', (e) => {
    calm = e.matches;
  });
  const sparkCount = (n: number): number => (calm ? Math.ceil(n / 2) : n);

  let w = 0;
  let h = 0;
  let cx = 0;
  let cy = 0;
  let ringR = 100;
  let frac = 0.46;
  let insetTop = 54;
  let insetBottom = 54;
  let freeH = 200;

  let numberText = '0';
  let floatText = '+1';
  let critText = '+5';
  let ringAngle = 0;
  let ringActivity = 0;
  let pulseStart = -1e9;
  let flashStart = -1e9;
  let ascendStart = -1e9;
  let shakeStart = -1e9;
  let shakeX = 0;
  let shakeY = 0;
  let lastNow = 0;

  const floaters: Floater[] = [];
  const sparks: Spark[] = [];
  const embers: Ember[] = [];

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
  let runeX = 0;
  let runeY = 0;

  function relayout(): void {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    w = rect.width;
    h = rect.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);

    const desktop = window.matchMedia(DESKTOP_QUERY).matches;
    frac = desktop ? 0 : sheetFraction();
    const hud = document.getElementById('hud');
    const goal = document.getElementById('goal');
    insetTop = hud ? hud.getBoundingClientRect().bottom + 10 : 54;
    insetBottom = goal ? goal.getBoundingClientRect().height + 12 : 54;
    freeH = Math.max(120, h * (1 - frac) - insetTop - insetBottom);
    cx = w / 2;
    cy = insetTop + freeH / 2;
    ringR = Math.min(w * 0.92, freeH * 0.94) / 2;
  }

  let resizeTimer = 0;
  function schedule(): void {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(relayout, 120);
  }
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  window.visualViewport?.addEventListener('resize', schedule);
  new ResizeObserver(schedule).observe(canvas);
  relayout();

  function emitSparks(x: number, y: number, count: number, now: number, radial = false): void {
    for (let i = 0; i < count; i++) {
      if (sparks.length >= SPARK_MAX) sparks.shift();
      const angle = radial
        ? Math.random() * Math.PI * 2
        : Math.PI / 9 + Math.random() * ((Math.PI * 7) / 9);
      const speed = 110 + Math.random() * 150;
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: -Math.sin(angle) * speed,
        bornAt: now,
      });
    }
  }

  function pushFloater(text: string, x: number, y: number, scale: number, now: number): void {
    if (floaters.length >= 10) floaters.shift();
    floaters.push({ text, x, y, bornAt: now, scale });
  }

  function shake(now: number, amplitude: number): void {
    if (calm) return;
    const angle = Math.random() * Math.PI * 2;
    shakeX = Math.cos(angle) * amplitude;
    shakeY = Math.sin(angle) * amplitude;
    shakeStart = now;
  }

  function tapFeedback(x: number, y: number, crit = false): void {
    const now = performance.now();
    pulseStart = now;
    ringActivity = Math.min(1, ringActivity + (crit ? 0.4 : 0.15));
    if (crit) {
      flashStart = now;
      shake(now, 3 + Math.random() * 3);
    }
    pushFloater(crit ? critText : floatText, x, y - 40, crit ? 1.5 : 1, now);
    emitSparks(x, y, sparkCount(crit ? 10 : 5), now);
  }

  function bonusFeedback(x: number, y: number, text: string): void {
    const now = performance.now();
    pushFloater(text, x, y - 40, 1.8, now);
    emitSparks(x, y, sparkCount(16), now);
    flashStart = now;
    pulseStart = now;
    shake(now, 3 + Math.random() * 3);
  }

  function ascendFeedback(): void {
    const now = performance.now();
    ascendStart = now;
    flashStart = now;
    pulseStart = now;
    ringActivity = 1;
    emitSparks(cx, cy, sparkCount(28), now, true);
    shake(now, 6);
  }

  function updateRune(now: number): void {
    if (!runeActive) {
      if (now < runeNextAt) return;
      runeActive = true;
      runeBornAt = now;
      runeDir = Math.random() < 0.5 ? 1 : -1;
      runeYFrac = 0.25 + Math.random() * 0.55;
      runePhase = Math.random() * Math.PI * 2;
    }
    const t = (now - runeBornAt) / RUNE_LIFE_MS;
    if (t >= 1) {
      runeActive = false;
      runeMiss();
      scheduleNextRune(now);
    return;
    }
    const span = w + 120;
    runeX = runeDir > 0 ? -60 + span * t : w + 60 - span * t;
    runeY = insetTop + freeH * (1 - runeYFrac) + Math.sin(t * Math.PI * 3 + runePhase) * 22;
  }

  function runeHit(x: number, y: number): { x: number; y: number } | null {
    if (!runeActive) return null;
    const dx = x - runeX;
    const dy = y - runeY;
    if (dx * dx + dy * dy > RUNE_HIT_PX * RUNE_HIT_PX) return null;
    runeActive = false;
    return { x: runeX, y: runeY };
  }

  function render(): void {
    if (!ctx || orientation.isBlocked() || w === 0) return;
    const now = performance.now();
    const dt = lastNow === 0 ? 0 : Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;

    ctx.fillStyle = '#0a0c10';
    ctx.fillRect(0, 0, w, h);

    // Мягкие окна холодного света сверху
    const light = ctx.createRadialGradient(w * 0.12, h * 0.07, 0, w * 0.12, h * 0.07, w * 0.7);
    light.addColorStop(0, 'rgba(232, 238, 245, 0.05)');
    light.addColorStop(1, 'rgba(232, 238, 245, 0)');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);

    const shakeT = Math.min((now - shakeStart) / SHAKE_MS, 1);
    const left = 1 - shakeT * (2 - shakeT);
    ctx.save();
    ctx.translate(shakeX * left, shakeY * left);

    // Тлеющие искры
    while (embers.length < EMBER_COUNT) {
      embers.push({
        x: Math.random() * w,
        y: h * (1 - frac) - Math.random() * h * 0.1,
        rise: 25 + Math.random() * 35,
        sway: 6 + Math.random() * 10,
        phase: Math.random() * Math.PI * 2,
        size: 1.5 + Math.random() * 2,
        bornAt: now - Math.random() * 5000,
        life: 3500 + Math.random() * 3500,
      });
    }
    for (const e of embers) {
      let t = (now - e.bornAt) / e.life;
      if (t >= 1) {
        e.bornAt = now;
        e.x = Math.random() * w;
        e.y = h * (1 - frac) - Math.random() * h * 0.1;
        t = 0;
      }
      const sec = (now - e.bornAt) / 1000;
      ctx.globalAlpha = Math.min(t / 0.15, 1) * Math.min((1 - t) / 0.4, 1) * 0.5;
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.arc(e.x + Math.sin(sec * 0.9 + e.phase) * e.sway, e.y - e.rise * sec, e.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Кольцо рун
    ringActivity = Math.max(0, ringActivity - dt * 0.35);
    ringAngle -= dt * (0.04 + ringActivity * 0.5) * (calm ? 0.3 : 1);
    const pulseT = Math.min((now - pulseStart) / 180, 1);
    const pulse = 1 + 0.02 * (1 - pulseT) * (1 - pulseT);
    const flashT = Math.min((now - flashStart) / 260, 1);
    const flash = (1 - flashT) * (1 - flashT);
    const ascendT = Math.min((now - ascendStart) / 900, 1);
    const ascendGlow = (1 - ascendT) * (1 - ascendT);
    const r = ringR * pulse;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = GOLD;
    ctx.lineCap = 'round';
    ctx.globalAlpha = Math.min(
      1,
      0.34 +
        (calm ? 0 : 0.08 * Math.sin(now * 0.0015)) +
        ringActivity * 0.1 +
        flash * 0.45 +
        ascendGlow * 0.6
    );
    ctx.lineWidth = 1.2;
    for (const k of [1, 0.723]) {
      ctx.beginPath();
      ctx.arc(0, 0, r * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 24; i++) {
      ctx.save();
      ctx.rotate(ringAngle + (i / 24) * Math.PI * 2);
      ctx.translate(0, -r * 0.862);
      ctx.scale(r / 512, r / 512);
      ctx.lineWidth = 4;
      drawRune(ctx, (i * 7 + 3) % 5);
      ctx.restore();
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // Ореол и главное число
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.8);
    glow.addColorStop(0, 'rgba(212, 175, 58, 0.16)');
    glow.addColorStop(1, 'rgba(212, 175, 58, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    const popT = Math.min((now - pulseStart) / 120, 1);
    const pop = 1 + 0.08 * (1 - popT) * (1 - popT);
    let size = Math.min(r * 0.85, 130) * pop;
    ctx.font = `${size}px ${FONT_FAMILY}`;
    while (ctx.measureText(numberText).width > r * 1.45 && size > 18) {
      size -= 4;
      ctx.font = `${size}px ${FONT_FAMILY}`;
    }
    ctx.fillStyle = GOLD;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(numberText, cx, cy);

    // Блуждающая руна
    updateRune(now);
    if (runeActive) {
      const t = (now - runeBornAt) / RUNE_LIFE_MS;
      ctx.save();
      ctx.translate(runeX, runeY);
      const k = (32 * (1 + 0.07 * Math.sin(now * 0.004))) / 36;
      ctx.scale(k, k);
      ctx.strokeStyle = GOLD;
      ctx.lineCap = 'round';
      ctx.lineWidth = 5;
      ctx.globalAlpha =
        Math.min(t / 0.1, 1) * Math.min((1 - t) / 0.15, 1) * (0.75 + 0.2 * Math.sin(now * 0.005));
      drawRune(ctx, 2);
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // Искры от тапов
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      const t = (now - p.bornAt) / SPARK_LIFE_MS;
      if (t >= 1) {
        sparks.splice(i, 1);
        continue;
      }
      const sec = (now - p.bornAt) / 1000;
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.arc(
        p.x + p.vx * sec,
        p.y + p.vy * sec + 0.5 * GRAVITY * sec * sec,
        4.5 * (1 - 0.6 * t),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Всплывающие цифры
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      const t = (now - f.bornAt) / FLOAT_MS;
      if (t >= 1) {
        floaters.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = 1 - t;
      ctx.font = `${34 * f.scale}px ${FONT_FAMILY}`;
      ctx.fillStyle = GOLD;
      ctx.fillText(f.text, f.x, f.y - FLOAT_RISE_PX * t);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  return {
    canvas,
    setNumber: (text) => {
      numberText = text;
    },
    setFloatText: (text) => {
      floatText = text;
    },
    setCritFloatText: (text) => {
      critText = text;
    },
    tapFeedback,
    runeHit,
    bonusFeedback,
    ascendFeedback,
    relayout,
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