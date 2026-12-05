type Segment = [number, number, number, number];

// Руны старшего футарка в сетке 24×24: у каждой ступени своя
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
  necropolis: [[7, 3, 7, 21], [17, 3, 17, 21], [7, 9, 17, 15]],
  heart: [[16, 3, 8, 10], [8, 10, 16, 14], [16, 14, 8, 21]],
  prestige: [[6, 5, 6, 19], [18, 5, 18, 19], [6, 5, 18, 19], [18, 5, 6, 19]],
};

// Цвет ступени: холодный пепел внизу → жар, лёд, безда и добела вверху
const TIER_COLORS: Record<string, string> = {
  exile: '#8fa0bd',
  digger: '#c98f4e',
  altar: '#e8b64c',
  forge: '#ff7a2f',
  vault: '#4fd08a',
  circle: '#46c8e8',
  bastion: '#7c8cff',
  obelisk: '#b98cff',
  rift: '#ff5fa2',
  abyss: '#e0453a',
  necropolis: '#9be8c9',
  heart: '#ffe9b0',
  prestige: '#b98cff',
};

export function tierColor(id: string): string {
  return TIER_COLORS[id] ?? '#e8b64c';
}

// Оттенки ступени считаем здесь, а не через color-mix: работает и на старых iOS
export function tierTints(id: string): { base: string; soft: string; line: string; glow: string } {
  const hex = tierColor(id);
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return {
    base: hex,
    soft: `rgba(${r}, ${g}, ${b}, 0.14)`,
    line: `rgba(${r}, ${g}, ${b}, 0.42)`,
    glow: `rgba(${r}, ${g}, ${b}, 0.26)`,
  };
}

function svg(size: number, body: string): string {
  return (
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" ` +
    'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" ' +
    `stroke-linejoin="round" aria-hidden="true">${body}</svg>`
  );
}

export function runeSvg(id: string, size = 22): string {
  const segments = RUNES[id] ?? RUNES.exile ?? [];
  const d = segments.map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join('');
  return svg(size, `<path d="${d}"/>`);
}

const SPEAKER = '<path d="M4 9v6h4l5 4V5L8 9H4z"/>';
export const SOUND_ON_SVG = svg(
  20,
  SPEAKER + '<path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/>'
);
export const SOUND_OFF_SVG = svg(20, SPEAKER + '<path d="M17 9.5l4 5M21 9.5l-4 5"/>');

export const GEAR_SVG = svg(
  20,
  '<circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="6.6"/>' +
    '<path d="M12 2.6v2.8M12 18.6v2.8M2.6 12h2.8M18.6 12h2.8' +
    'M5.4 5.4l2 2M16.6 16.6l2 2M5.4 18.6l2-2M16.6 7.4l2-2"/>'
);

export const STAR_SVG = svg(
  16,
  '<path d="M12 3l2.6 5.6 6.1.8-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.4l6.1-.8z"/>'
);

export const ESSENCE_SVG = svg(16, runeSvg('prestige', 16).replace(/^<svg[^>]*>|<\/svg>$/g, ''));

export const TARGET_SVG = svg(
  16,
  '<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="3.4"/><path d="M12 1.6v3M12 19.4v3M1.6 12h3M19.4 12h3"/>'
);

export const CLOSE_SVG = svg(20, '<path d="M6 6l12 12M18 6L6 18"/>');

export const COPY_SVG = svg(
  18,
  '<rect x="9" y="9" width="11" height="11" rx="2.4"/><path d="M15 5.6A2.6 2.6 0 0 0 12.4 3H6.6A2.6 2.6 0 0 0 4 5.6v5.8A2.6 2.6 0 0 0 6.6 14"/>'
);

export const LOCK_SVG = svg(
  18,
  '<rect x="4.5" y="10.5" width="15" height="10" rx="2.6"/><path d="M8 10.5V7.6a4 4 0 0 1 8 0v2.9"/>'
);

export const CHECK_SVG = svg(18, '<path d="M4.5 12.5l5 5 10-11"/>');