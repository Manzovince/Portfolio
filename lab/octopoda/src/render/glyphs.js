import { el, n } from './svg.js';

/**
 * Item glyphs, drawn inside a 24x24 box centred on the origin's cell.
 * Deliberately line-art so they read on top of a translucent card stack.
 */
const GLYPHS = {
  shell: (c) =>
    `<path d="M12 21 C4 21 2 13 5 7 C7 3 17 3 19 7 C22 13 20 21 12 21 Z" fill="none" stroke="${c}" stroke-width="1.6"/>
     <path d="M12 21 V5 M12 21 C9 16 7.5 10 7.5 5.5 M12 21 C15 16 16.5 10 16.5 5.5" fill="none" stroke="${c}" stroke-width="1.1" opacity=".75"/>`,
  pearl: (c) =>
    `<circle cx="12" cy="13" r="7" fill="none" stroke="${c}" stroke-width="1.6"/>
     <path d="M8.5 10.5 A5 5 0 0 1 12.5 8" fill="none" stroke="${c}" stroke-width="1.2" opacity=".7"/>
     <path d="M4 19 Q12 23 20 19" fill="none" stroke="${c}" stroke-width="1.2" opacity=".5"/>`,
  coral: (c) =>
    `<path d="M12 22 V12 M12 15 L7 9 M12 14 L17 8 M7 9 V5 M17 8 V4.5 M12 12 V6" fill="none" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/>
     <circle cx="7" cy="4.2" r="1.4" fill="${c}"/><circle cx="17" cy="3.7" r="1.4" fill="${c}"/><circle cx="12" cy="5.2" r="1.4" fill="${c}"/>`,
  amphora: (c) =>
    `<path d="M9 4 H15 M10 4 C10 8 6 9 6 13 C6 18 8.5 21 12 21 C15.5 21 18 18 18 13 C18 9 14 8 14 4" fill="none" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/>
     <path d="M10 5.5 C6.5 6.5 5 9 6.5 11 M14 5.5 C17.5 6.5 19 9 17.5 11" fill="none" stroke="${c}" stroke-width="1.2" opacity=".75"/>`,
  chest: (c) =>
    `<path d="M4 11 H20 V20 H4 Z" fill="none" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/>
     <path d="M4 11 C4 6.5 7.5 4.5 12 4.5 C16.5 4.5 20 6.5 20 11" fill="none" stroke="${c}" stroke-width="1.6"/>
     <path d="M4 14.5 H20" stroke="${c}" stroke-width="1.2" opacity=".7"/>
     <rect x="10.5" y="13" width="3" height="4" rx="1" fill="none" stroke="${c}" stroke-width="1.3"/>`,
};

export function itemGlyph(key, color, cx, cy, size) {
  const draw = GLYPHS[key] || GLYPHS.pearl;
  const s = size / 24;
  return el('g', { transform: `translate(${n(cx - size / 2)} ${n(cy - size / 2)}) scale(${n(s)})` }, draw(color));
}
