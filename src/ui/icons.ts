type Segment = [number, number, number, number];

// Руны в сетке 24×24 (начертания старшего футарка): у каждого генератора своя
const RUNES: Record<string, Segment[]> = {
  exile: [[8, 3, 8, 21], [8, 9, 16, 4], [8, 15, 16, 10]],
  digger: [[7, 3, 7, 21], [7, 3, 17, 9], [17, 9, 17, 21]],
  altar: [[8, 3, 8, 21], [8, 8, 16, 12], [16, 12, 8, 16]],
  forge: [[8, 3, 8, 21], [8, 3, 16, 8], [8, 10, 16, 15]],
  vault: [[7, 3, 7, 21], [7, 3, 16, 8], [16, 8, 7, 13], [7, 13, 17, 21]],
  circle: [[16, 5, 8, 12], [8, 12, 16, 19]],
  bastion: [[6, 5, 18, 19], [18, 5, 6, 19]],
  obelisk: [[8, 3, 8, 21], [8, 3, 16, 9], [16, 9, 8, 15]],
  rift: [[12, 3, 12, 21], [12, 12, 5, 5], [12, 12, 19, 5]],
  abyss: [[12, 3, 18, 9], [18, 9, 12, 15], [12, 15, 6, 9], [6, 9, 12, 3], [12, 15, 7, 21], [12, 15, 17, 21]],
  prestige: [[6, 5, 6, 19], [18, 5, 18, 19], [6, 5, 18, 19], [18, 5, 6, 19]],
};

const SVG_OPEN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';

export function runeSvg(id: string): string {
  const segments = RUNES[id] ?? RUNES.exile ?? [];
  const d = segments.map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join('');
  return `${SVG_OPEN.replace('<svg ', '<svg width="22" height="22" ')}<path d="${d}"/></svg>`;
}

const SPEAKER = '<path d="M4 9v6h4l5 4V5L8 9H4z"/>';

export const SOUND_ON_SVG =
  `${SVG_OPEN.replace('<svg ', '<svg width="20" height="20" ')}${SPEAKER}` +
  '<path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>';

export const SOUND_OFF_SVG =
  `${SVG_OPEN.replace('<svg ', '<svg width="20" height="20" ')}${SPEAKER}` +
  '<path d="M17 9.5l4 5M21 9.5l-4 5"/></svg>';


export const GEAR_SVG =
  `${SVG_OPEN.replace('<svg ', '<svg width="20" height="20" ')}<circle cx="12" cy="12" r="3.2"/>` +
  '<path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>';