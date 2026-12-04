// Общий контракт сцены: и WebGL-версия, и запасная 2D обязаны его соблюдать.
// Вынесен в отдельный файл, чтобы scene.ts и flat.ts не ссылались друг на друга по кругу.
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
}