// Контракт сцены: Three.js и 2D-запас реализуют его одинаково.
// setRuneTiming отдаёт управление интервалом рун игре (аудит 3.1),
// scheduleRune планировать следующую руну после поимки.
export interface SceneApi {
  canvas: HTMLCanvasElement;
  setNumber(text: string): void;
  setFloatText(text: string): void;
  setCritFloatText(text: string): void;
  tapFeedback(x: number, y: number, crit?: boolean): void;
  runeHit(x: number, y: number): { x: number; y: number } | null;
  bonusFeedback(x: number, y: number, text: string): void;
  ascendFeedback(): void;
  relayout(): void;
  render(): void;
  setRuneTiming(gap: () => [number, number], onMiss: () => void): void;
  scheduleRune(): void;
}