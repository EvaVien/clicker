// Все константы звука в одном месте: громкость и тон подбирай на слух
const CLICK_VOLUME = 0.3;
const CLICK_MS = 8;
const CLICK_LOWPASS_HZ = 2000;
const THUD_VOLUME = 0.7;
const THUD_HZ = 60;
const THUD_MS = 30;

let muted = false;

export function setMuted(value: boolean): void {
  muted = value;
}

let ctx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

// Вызывается из обработчика жеста: создаёт контекст и "будит" его.
// До первого жеста не вызывается, поэтому до него тишина и нет предупреждений в консоли.
export function init(): void {
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx = new Ctor();

    // Белый шум 50 мс, сгенерированный кодом (это не файл)
    const length = Math.floor(ctx.sampleRate * 0.05);
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') void ctx.resume();
}

function playClick(volume: number): void {
  if (!ctx || !noiseBuffer || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = CLICK_LOWPASS_HZ;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + CLICK_MS / 1000);
  source.connect(lowpass);
  lowpass.connect(gain);
  gain.connect(ctx.destination);
  source.start(t);
  source.stop(t + CLICK_MS / 1000 + 0.005);
}

function playThud(): void {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = THUD_HZ;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(THUD_VOLUME, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + THUD_MS / 1000);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + THUD_MS / 1000 + 0.005);
}

// Звук обычного тапа. Крит: щелчок громче
export function playTap(crit = false): void {
  if (muted) return;
  playClick(crit ? CLICK_VOLUME * 2.2 : CLICK_VOLUME);
  playThud();
}

// Звук руны: тихий золотой перезвон из трёх нот
const RUNE_VOLUME = 0.4;
export function playRune(): void {
  if (muted || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const notes: [number, number][] = [[660, 0], [990, 0.07], [1320, 0.14]];
  for (const [freq, delay] of notes) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t + delay);
    gain.gain.exponentialRampToValueAtTime(RUNE_VOLUME, t + delay + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t + delay);
    osc.stop(t + delay + 0.4);
  }
}

// Звук покупки: короткий монетный щелчок, тише тапа
const BUY_VOLUME = 0.22;
export function playBuy(): void {
  if (muted || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1200, t);
  osc.frequency.exponentialRampToValueAtTime(1800, t + 0.05);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(BUY_VOLUME, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.1);
}

// Ритуал вознесения: низкий уход вниз, затем восходящий перезвон
const ASCEND_VOLUME = 0.35;
export function playAscend(): void {
  if (muted || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const fall = ctx.createOscillator();
  fall.type = 'sine';
  fall.frequency.setValueAtTime(220, t);
  fall.frequency.exponentialRampToValueAtTime(40, t + 0.5);
  const fallGain = ctx.createGain();
  fallGain.gain.setValueAtTime(0.5, t);
  fallGain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
  fall.connect(fallGain);
  fallGain.connect(ctx.destination);
  fall.start(t);
  fall.stop(t + 0.6);
  const notes: [number, number][] = [[523, 0.55], [784, 0.7], [1046, 0.85]];
  for (const [freq, delay] of notes) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t + delay);
    gain.gain.exponentialRampToValueAtTime(ASCEND_VOLUME, t + delay + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t + delay);
    osc.stop(t + delay + 0.65);
  }
}
// Звук достижения: короткий двухнотный перезвон
const ACH_VOLUME = 0.3;
export function playAchievement(): void {
  if (muted || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const notes: [number, number][] = [[880, 0], [1174, 0.1]];
  for (const [freq, delay] of notes) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t + delay);
    gain.gain.exponentialRampToValueAtTime(ACH_VOLUME, t + delay + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t + delay);
    osc.stop(t + delay + 0.45);
  }
}