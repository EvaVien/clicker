import { init as initAudio } from '../audio/synth';

let orientationLockTried = false;

// Портрет-only: манифест плюс lock после первого жеста. Где не поддерживается, молча пропускаем.
function lockPortrait(): void {
  if (orientationLockTried) return;
  orientationLockTried = true;
  try {
    const orientation = screen.orientation as unknown as {
      lock?: (type: string) => Promise<void>;
    };
    orientation.lock?.('portrait-primary')?.catch(() => {});
  } catch {
    // не поддерживается: ничего страшного
  }
}

export function bindInput(
  canvas: HTMLCanvasElement,
  onTap: (x: number, y: number) => void
): void {
  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) return; // второй палец не считаем
    e.preventDefault();
    initAudio(); // внутри жеста: создаёт звук при первом тапе
    lockPortrait();
    onTap(e.clientX, e.clientY);
  });

  // Запасные "будильники" для iOS: там звук иногда разрешается только в конце касания
  canvas.addEventListener('pointerup', () => initAudio());
  canvas.addEventListener('touchend', () => initAudio());

  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}