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