// Procedural scene illustrations (SVG strings), deterministic per scene.
// Shared by the app and the printable cards.

const W = 360, H = 220;

const BG = {
  1: ['#8fdcd2', '#2b8ea6', '#1d6f8c'],
  2: ['#2a78a0', '#114a78', '#0a2f55'],
  3: ['#0d2a4c', '#071a33', '#040d1e'],
  4: ['#08101f', '#03060e', '#010205'],
};
const FLOOR = { 1: '#e8dcb4', 2: '#3d5f6e', 3: '#1d2a36', 4: '#141a22' };

function rng(seed) {
  let s = 0;
  for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const f = n => Math.round(n * 10) / 10;

function floorPath(r, y0, amp, steps = 8) {
  let d = `M0 ${H} L0 ${f(y0 + (r() - .5) * amp)}`;
  for (let i = 1; i <= steps; i++) {
    const x = (W / steps) * i, cx = x - W / steps / 2;
    d += ` Q${f(cx)} ${f(y0 + (r() - .5) * amp * 2)} ${f(x)} ${f(y0 + (r() - .5) * amp)}`;
  }
  return d + ` L${W} ${H} Z`;
}

function fish(x, y, s, c, flip) {
  const k = flip ? -1 : 1;
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(k * s)} ${f(s)})" fill="${c}">` +
    `<ellipse cx="0" cy="0" rx="6" ry="2.6"/><path d="M5 0 L10 -3 L10 3 Z"/></g>`;
}

function snow(r, n, c, o) {
  let s = '';
  for (let i = 0; i < n; i++) s += `<circle cx="${f(r() * W)}" cy="${f(r() * H)}" r="${f(.4 + r() * 1.1)}" fill="${c}" opacity="${f(o * (.3 + r() * .7))}"/>`;
  return s;
}

const MOTIFS = {
  recif(r) {
    let s = `<path d="${floorPath(r, 188, 6)}" fill="${FLOOR[1]}"/>`;
    const cols = ['#e9846b', '#f2b56b', '#c86fa0', '#e7a07a', '#9fc08a'];
    for (let i = 0; i < 9; i++) {
      const x = 20 + r() * 320, y = 180 + r() * 10, R = 12 + r() * 20, c = cols[i % cols.length];
      s += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(R)}" ry="${f(R * .7)}" fill="${c}"/>`;
      s += `<path d="M${f(x - R * .6)} ${f(y)} q${f(R * .3)} -${f(R * .4)} ${f(R * .6)} 0 t${f(R * .6)} 0" stroke="#00000022" fill="none" stroke-width="1.5"/>`;
    }
    for (let i = 0; i < 4; i++) {
      const x = 30 + r() * 300, y = 185;
      s += `<path d="M${f(x)} ${y} l-6 -22 m6 22 l0 -30 m0 0 l-5 -10 m5 10 l6 -9 m-6 21 l9 -18" stroke="#f08d8d" stroke-width="3" stroke-linecap="round" fill="none"/>`;
    }
    for (let i = 0; i < 7; i++) s += fish(40 + r() * 280, 60 + r() * 90, 1 + r(), '#ffd36b', r() > .5);
    return s;
  },
  kelp(r) {
    let s = `<path d="${floorPath(r, 200, 5)}" fill="#c9b98a"/>`;
    for (let i = 0; i < 9; i++) {
      const x = 15 + i * 40 + r() * 14, w = 5 + r() * 5, c = r() > .5 ? '#b58a2c' : '#8f6d24';
      let d = `M${f(x)} 205`;
      for (let y = 180; y > -10; y -= 30) d += ` Q${f(x + (r() - .5) * 40)} ${y + 15} ${f(x + (r() - .5) * 14)} ${y}`;
      s += `<path d="${d}" stroke="${c}" stroke-width="${f(w)}" fill="none" stroke-linecap="round" opacity=".9"/>`;
      for (let k = 0; k < 4; k++) s += `<ellipse cx="${f(x + (r() - .5) * 20)}" cy="${f(30 + r() * 150)}" rx="9" ry="3" fill="${c}" transform="rotate(${f(-30 + r() * 60)} ${f(x)} ${f(100)})" opacity=".8"/>`;
    }
    s += `<ellipse cx="200" cy="120" rx="16" ry="8" fill="#d97a5a" opacity=".85"/>`;
    return s;
  },
  herbier(r) {
    let s = `<path d="${floorPath(r, 196, 4)}" fill="#d9cfa2"/>`;
    for (let i = 0; i < 70; i++) {
      const x = r() * W, h = 18 + r() * 26, b = (r() - .3) * 14;
      s += `<path d="M${f(x)} 205 q${f(b / 2)} -${f(h / 2)} ${f(b)} -${f(h)}" stroke="${r() > .5 ? '#4d8f4f' : '#3b7a45'}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
    }
    s += `<g transform="translate(150 110) rotate(-8)"><ellipse rx="34" ry="20" fill="#6b5a35"/><path d="M-20 -6 L0 -16 L20 -6 L10 10 L-10 10 Z" fill="#8a744a"/>` +
      `<ellipse cx="38" cy="-2" rx="9" ry="7" fill="#7d8a5a"/><path d="M-6 16 l-22 16 l10 -2 Z M10 -16 l24 -16 l-6 10 Z" fill="#7d8a5a"/></g>`;
    s += `<path d="M285 175 l30 -18 l12 8 l-26 22 Z" fill="#aab4b8" opacity=".9"/>`;
    return s;
  },
  epave(r) {
    let s = `<path d="${floorPath(r, 192, 6)}" fill="${FLOOR[2]}"/>`;
    s += `<g transform="rotate(-12 180 160)"><path d="M40 150 L300 140 L280 190 L70 196 Z" fill="#26343c"/>` +
      `<path d="M40 150 L300 140" stroke="#4a6470" stroke-width="3"/><path d="M180 145 L172 40" stroke="#2b3b43" stroke-width="5"/>` +
      `<path d="M172 40 L80 146 M172 40 L270 141 M172 70 L120 146" stroke="#2b3b43" stroke-width="1.5"/>`;
    for (let i = 0; i < 6; i++) s += `<circle cx="${90 + i * 32}" cy="168" r="5" fill="#0b1820" stroke="#5c7a86" stroke-width="1.5"/>`;
    s += `<path d="M215 150 l20 30 l14 -34 Z" fill="#071017"/></g>`;
    for (let i = 0; i < 14; i++) s += `<circle cx="${f(60 + r() * 240)}" cy="${f(140 + r() * 30)}" r="${f(2 + r() * 3)}" fill="${r() > .5 ? '#e67a9a' : '#f0b26a'}"/>`;
    return s;
  },
  tombant(r) {
    let d = 'M0 0 L130 0';
    for (let y = 20; y <= H; y += 20) d += ` L${f(110 + r() * 40)} ${y}`;
    let s = `<path d="${d} L0 ${H} Z" fill="#163a52"/>`;
    for (let i = 0; i < 6; i++) {
      const x = 90 + r() * 40, y = 20 + i * 34;
      for (let k = -3; k <= 3; k++) s += `<path d="M${f(x)} ${f(y)} l${f(26 + r() * 6)} ${f(k * 7)}" stroke="#c46a7e" stroke-width="1.6" opacity=".85"/>`;
    }
    s += `<path d="M230 70 q40 -26 80 0 q-24 6 -32 20 l-8 26 l-8 -26 q-8 -14 -32 -20 Z" fill="#0b2a42" opacity=".85"/>`;
    return s;
  },
  station(r) {
    let s = `<path d="${floorPath(r, 196, 5)}" fill="${FLOOR[2]}"/>`;
    const mod = (x, y, rot) => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-38" y="-16" width="76" height="32" rx="16" fill="#8a9aa0"/>` +
      `<rect x="-38" y="-4" width="76" height="3" fill="#6c7b80"/><circle cx="-18" cy="0" r="5" fill="#ffe28a"/><circle cx="4" cy="0" r="5" fill="#26343c"/>` +
      `<path d="M-26 16 l-6 22 M26 16 l6 22" stroke="#5c6a70" stroke-width="3"/></g>`;
    s += mod(80, 150, 0) + mod(190, 140, 0) + mod(300, 178, 24);
    s += `<path d="M240 110 L240 70 L280 70 L280 110" stroke="#5c6a70" stroke-width="4" fill="none"/><path d="M260 70 L260 90" stroke="#5c6a70" stroke-width="2"/>` +
      `<path d="M248 90 q12 -12 24 0 l2 22 l-28 0 Z" fill="#c9a24a"/>`;
    s += `<circle cx="80" cy="150" r="14" fill="#ff5a4a" opacity=".2"/><circle cx="190" cy="140" r="16" fill="#ffe28a" opacity=".15"/>`;
    s += `<ellipse cx="310" cy="196" rx="50" ry="10" fill="#4f6d78" opacity=".6"/>`;
    return s;
  },
  grotte(r) {
    let s = `<ellipse cx="180" cy="52" rx="110" ry="18" fill="#cfe6ee" opacity=".55"/><ellipse cx="180" cy="50" rx="80" ry="10" fill="#fff" opacity=".35"/>`;
    let d = `M0 0 L${W} 0 L${W} ${H} L0 ${H} Z M60 ${H}`;
    d += ` Q20 120 70 50 Q180 -10 290 50 Q340 120 300 ${H} Z`;
    s += `<path d="${d}" fill="#0a1d2c" fill-rule="evenodd"/>`;
    for (let i = 0; i < 18; i++) s += `<path d="M${f(80 + r() * 200)} ${f(30 + r() * 20)} l3 ${f(10 + r() * 14)} l3 -${f(10 + r() * 14)}" fill="#a8d4e0" opacity=".5"/>`;
    s += `<ellipse cx="270" cy="170" rx="16" ry="12" fill="#000"/>`;
    return s;
  },
  banc(r) {
    let s = '';
    for (let i = 0; i < 260; i++) {
      const t = r() * Math.PI * 2, y = r() * H, w = 30 + (y / H) * 40 + r() * 10;
      s += fish(180 + Math.cos(t) * w, y + Math.sin(t) * 6, .6, '#d8e6ee', Math.sin(t) > 0);
    }
    return `<path d="${floorPath(r, 210, 4)}" fill="${FLOOR[2]}"/>` + s;
  },
  arche(r) {
    let s = `<path d="${floorPath(r, 196, 6)}" fill="${FLOOR[2]}"/>`;
    s += `<path d="M60 205 L80 70 Q180 10 280 70 L300 205 L250 205 L240 100 Q180 60 120 100 L110 205 Z" fill="#1a2630"/>`;
    for (let x = 70; x < 300; x += 14) s += `<path d="M${x} 205 L${x + 8} 70" stroke="#2e3e4a" stroke-width="1.4" opacity=".6"/>`;
    s += `<path d="M120 205 L120 110 Q180 70 240 110 L240 205 Z" fill="#05101c" opacity=".7"/>`;
    return s;
  },
  canyon(r) {
    let s = `<path d="M0 0 L120 0 L100 80 L140 150 L120 ${H} L0 ${H} Z" fill="#132c47" stroke="#28507a" stroke-width="2"/><path d="M${W} 0 L250 0 L270 70 L220 140 L250 ${H} L${W} ${H} Z" fill="#132c47" stroke="#28507a" stroke-width="2"/>`;
    for (let i = 0; i < 40; i++) s += `<circle cx="${f(r() * W)}" cy="${f(r() * H)}" r="${f(1 + r() * 2.5)}" fill="${r() > .5 ? '#5cf2d6' : '#6aa8ff'}" opacity="${f(.4 + r() * .6)}"/>`;
    let d = 'M150 20';
    for (let i = 1; i < 14; i++) d += ` L${f(150 + Math.sin(i * .7) * 30)} ${20 + i * 13}`;
    s += `<path d="${d}" stroke="#7fe8ff" stroke-width="1" fill="none" opacity=".6"/>`;
    for (let i = 1; i < 14; i++) s += `<circle cx="${f(150 + Math.sin(i * .7) * 30)}" cy="${20 + i * 13}" r="3" fill="#7fe8ff"/>`;
    return s;
  },
  module(r) {
    let s = `<path d="${floorPath(r, 192, 4)}" fill="${FLOOR[3]}"/>`;
    s += `<g transform="rotate(-14 180 150)"><rect x="90" y="120" width="180" height="56" rx="28" fill="#c9733a"/><rect x="90" y="140" width="180" height="4" fill="#9a5326"/>` +
      `<circle cx="150" cy="148" r="12" fill="#ffd27a" stroke="#6b3a1a" stroke-width="3"/><rect x="236" y="130" width="22" height="34" rx="4" fill="#6b3a1a"/></g>`;
    s += `<circle cx="196" cy="108" r="30" fill="#ff3b30" opacity=".18"/><circle cx="196" cy="108" r="6" fill="#ff5a4a"/>`;
    return s;
  },
  eponges(r) {
    let s = `<path d="${floorPath(r, 198, 4)}" fill="${FLOOR[3]}"/>`;
    for (let i = 0; i < 9; i++) {
      const x = 20 + i * 38 + r() * 10, h = 60 + r() * 90, w = 14 + r() * 10, y = 200 - h;
      s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(w / 2)}" fill="#cfefff" opacity=".12" stroke="#cfefff" stroke-opacity=".6"/>`;
      for (let k = y + 8; k < 200; k += 9) s += `<path d="M${f(x)} ${f(k)} l${f(w)} 6 M${f(x + w)} ${f(k)} l-${f(w)} 6" stroke="#cfefff" stroke-opacity=".25" stroke-width=".8"/>`;
    }
    return s;
  },
  baleine(r) {
    let s = `<path d="${floorPath(r, 195, 4)}" fill="${FLOOR[3]}"/>`;
    s += `<path d="M40 175 Q180 140 330 172" stroke="#e8e2d0" stroke-width="5" fill="none"/>`;
    for (let i = 0; i < 14; i++) {
      const x = 70 + i * 17, y = 160 - Math.sin(i / 13 * Math.PI) * 14;
      s += `<path d="M${x} ${f(y)} q14 -30 4 -60" stroke="#e8e2d0" stroke-width="3" fill="none" opacity="${f(.6 + r() * .4)}"/>`;
    }
    s += `<path d="M20 180 q10 -26 34 -10 q-6 14 -34 10 Z" fill="#e8e2d0"/>`;
    s += `<path d="M180 70 q40 -10 90 6 q-12 4 -16 10 l10 10 l-22 -8 q-34 6 -62 -4 Z" fill="#45525c" opacity=".9"/>`;
    return s;
  },
  saumure(r) {
    let s = `<path d="${floorPath(r, 165, 6)}" fill="${FLOOR[3]}"/>`;
    s += `<defs><linearGradient id="br" x1="0" x2="1"><stop offset="0" stop-color="#8fa6b8"/><stop offset=".5" stop-color="#e2eef6"/><stop offset="1" stop-color="#7d94a6"/></linearGradient></defs>`;
    s += `<ellipse cx="180" cy="186" rx="150" ry="22" fill="url(#br)" opacity=".75"/>`;
    for (let i = 0; i < 40; i++) {
      const t = r() * Math.PI * 2;
      s += `<ellipse cx="${f(180 + Math.cos(t) * 152)}" cy="${f(186 + Math.sin(t) * 24)}" rx="3" ry="1.6" fill="#2a2030"/>`;
    }
    s += `<path d="M120 120 q30 -12 60 0 q-30 10 -60 0 Z M180 120 l14 -4 l-4 4 l4 4 Z" fill="#e8e4ee" opacity=".7"/>`;
    return s;
  },
  fumeur(r) {
    let s = `<path d="${floorPath(r, 196, 6)}" fill="${FLOOR[4]}"/>`;
    for (const [x, h] of [[90, 120], [180, 160], [270, 100]]) {
      s += `<path d="M${x - 16} 205 L${x - 7} ${205 - h} L${x + 7} ${205 - h} L${x + 16} 205 Z" fill="#3a302a" stroke="#5a4636"/>`;
      for (let k = 0; k < 9; k++) s += `<circle cx="${f(x + (r() - .5) * k * 6)}" cy="${f(205 - h - k * 14)}" r="${f(6 + k * 2)}" fill="#4a3f38" opacity="${f(.75 - k * .07)}"/>`;
      for (let k = 0; k < 7; k++) {
        const wx = x - 30 + r() * 60;
        s += `<path d="M${f(wx)} 205 l0 -${f(14 + r() * 10)}" stroke="#eee" stroke-width="2.5"/><circle cx="${f(wx)}" cy="${f(190 - r() * 6)}" r="3" fill="#e0344a"/>`;
      }
    }
    s += `<circle cx="180" cy="200" r="80" fill="#ff7a3a" opacity=".06"/>`;
    return s;
  },
  plaine(r) {
    let s = `<path d="M0 120 L${W} 115 L${W} ${H} L0 ${H} Z" fill="${FLOOR[4]}"/>`;
    for (let i = 0; i < 90; i++) {
      const y = 120 + r() * 100, sz = 1 + (y - 120) / 30;
      s += `<ellipse cx="${f(r() * W)}" cy="${f(y)}" rx="${f(sz * 2.2)}" ry="${f(sz * 1.2)}" fill="#05070a"/>`;
    }
    s += `<path d="M150 ${H} L190 120 M180 ${H} L196 120" stroke="#2a323c" stroke-width="3" opacity=".8"/>`;
    return s;
  },
  fosse(r) {
    let s = `<path d="M0 150 Q100 140 190 152 L215 ${H} L0 ${H} Z" fill="${FLOOR[4]}"/>`;
    s += `<defs><linearGradient id="vd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000"/></linearGradient></defs>`;
    s += `<rect x="190" y="130" width="170" height="90" fill="url(#vd)"/>`;
    s += `<g transform="translate(150 96)"><ellipse rx="13" ry="11" fill="#f1b9b0"/><ellipse cx="-13" cy="-4" rx="7" ry="4" fill="#f1b9b0"/>` +
      `<ellipse cx="13" cy="-4" rx="7" ry="4" fill="#f1b9b0"/><path d="M-10 8 q-4 12 -8 14 M0 10 q0 12 -2 14 M10 8 q4 12 8 14" stroke="#f1b9b0" stroke-width="3" fill="none"/>` +
      `<circle cx="-4" cy="-1" r="1.6" fill="#222"/><circle cx="4" cy="-1" r="1.6" fill="#222"/></g>`;
    return s;
  },
};

export function sceneArt(scene, id = scene.name) {
  const r = rng(id), d = scene.depth, [a, b, c] = BG[d];
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${scene.name}">`;
  s += `<defs><linearGradient id="bg${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>` +
    `<radialGradient id="lamp${id}" cx=".5" cy=".55" r=".6"><stop offset="0" stop-color="#fff6d8" stop-opacity=".22"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0"/></radialGradient></defs>`;
  s += `<rect width="${W}" height="${H}" fill="url(#bg${id})"/>`;
  if (d === 1) {
    for (let i = 0; i < 5; i++) {
      const x = r() * W;
      s += `<path d="M${f(x)} 0 L${f(x + 30)} 0 L${f(x + 90)} ${H} L${f(x + 40)} ${H} Z" fill="#fff" opacity=".07"/>`;
    }
    s += `<path d="M0 6 Q45 0 90 6 T180 6 T270 6 T360 6" stroke="#fff" stroke-opacity=".35" fill="none" stroke-width="2"/>`;
  }
  if (d >= 3) s += snow(r, 50, '#cfe6ff', .5);
  else if (d === 2) s += snow(r, 25, '#cfe6ff', .35);
  s += (MOTIFS[scene.art] || (() => ''))(r);
  if (d >= 3) s += `<rect width="${W}" height="${H}" fill="url(#lamp${id})"/>`;
  return s + '</svg>';
}
