// Feuille quadrillée tenue « au crayon » : cases cochées, valeurs barrées, bâtons, gomme.
import { OBJETS, SAC } from './decks.js';

export const ABREV = new Proxy({}, { get: (_, k) => OBJETS[k]?.abrev ?? String(k).slice(0, 3) });

const C = 20;                       // taille d'un carreau (px), aligné sur le quadrillage
const MINE = '#3d3d3d';

function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
function alea(cle) {
  let a = hash(cle);
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - .5; };
}
// un trait de crayon légèrement tremblé
function trait(x1, y1, x2, y2, r, w = 1.5, o = .85) {
  const j = 1.4, mx = (x1 + x2) / 2 + r() * 2.5, my = (y1 + y2) / 2 + r() * 2.5;
  return `<path d="M${x1 + r() * j},${y1 + r() * j} Q${mx},${my} ${x2 + r() * j},${y2 + r() * j}" stroke="${MINE}" stroke-width="${w}" opacity="${o}" fill="none" stroke-linecap="round"/>`;
}
function boite(x, y, etat, r) {
  const m = 4, a = [x + m, y + m], b = [x + C - m, y + C - m];
  let s = trait(a[0], a[1], b[0], a[1], r, 1.1, .7) + trait(b[0], a[1], b[0], b[1], r, 1.1, .7) +
          trait(b[0], b[1], a[0], b[1], r, 1.1, .7) + trait(a[0], b[1], a[0], a[1], r, 1.1, .7);
  if (etat === 'x') s += trait(a[0] - 1, a[1] - 1, b[0] + 1, b[1] + 1, r, 1.7) + trait(b[0] + 1, a[1] - 1, a[0] - 1, b[1] + 1, r, 1.7);
  if (etat === 'g') s += `<rect x="${a[0] - 2}" y="${a[1] - 2}" width="${C - 2 * m + 4}" height="${C - 2 * m + 4}" rx="4" fill="#9a9a9a" opacity=".16"/>` +
    trait(a[0], a[1], b[0], b[1], r, 1.2, .18) + trait(b[0], a[1], a[0], b[1], r, 1.2, .18);
  if (etat === 'o') s += `<ellipse cx="${x + C / 2}" cy="${y + C / 2}" rx="${C * .62}" ry="${C * .55}" fill="none" stroke="${MINE}" stroke-width="1.3" opacity=".8" transform="rotate(${r() * 30} ${x + C / 2} ${y + C / 2})"/>`;
  return s;
}
function rangee(etats, cle, labels = []) {
  const r = alea(cle);
  const w = etats.length * C;
  return `<svg width="${w}" height="${C}" viewBox="0 0 ${w} ${C}" class="rg">${etats.map((e, i) =>
    boite(i * C, 0, e, r) + (labels[i] ? `<text x="${i * C + C / 2}" y="${C / 2 + 4}" text-anchor="middle" class="lb">${labels[i]}</text>` : '')).join('')}</svg>`;
}
function batons(n, barres, cle) {     // bâtons de comptage, les utilisés barrés
  const r = alea(cle);
  let s = '';
  for (let k = 0; k < n; k++) {
    const x = 6 + k * 9 + Math.floor(k / 5) * 6;
    s += trait(x, 3, x + r() * 2, C - 3, r, 1.5);
    if (k < barres) s += trait(x - 4, C - 5, x + 5, 5, r, 1.3, .7);
  }
  const w = Math.max(C, 12 + n * 9 + Math.floor(n / 5) * 6);
  return `<svg width="${w}" height="${C}" class="rg">${s}</svg>`;
}

// ───── Trace (ce que le crayon a déjà écrit) ─────
export function nouvelleTrace(S) {
  const init = (max, v) => Array.from({ length: max }, (_, i) => (i < v ? '' : 'x'));
  return { pv: init(S.R.pvMax, S.pv), lum: init(S.R.torcheMax, S.torche), or: [S.or], lignes: [], boss: [], gommes: new Set(), occ: new Set() };
}
function maj(arr, v) {
  for (let i = 0; i < arr.length; i++) {
    if (i < v) { if (arr[i] === 'x') arr[i] = 'g'; }
    else arr[i] = 'x';
  }
}
export function noter(T, texte) { T.lignes.push(texte); }

export function feuilleHTML(S, T, placement = null) {
  maj(T.pv, S.pv); maj(T.lum, S.torche);
  if (T.or[T.or.length - 1] !== S.or) T.or.push(S.or);
  const prog = Array.from({ length: S.total }, (_, i) => (i < S.profondeur ? 'x' : i === S.profondeur && !S.fini ? 'o' : ''));
  const labels = Array.from({ length: S.total }, (_, i) => (i === S.total - 1 ? 'G' : ''));
  const ors = T.or.slice(-6).map((v, k, a) => (k < a.length - 1 ? `<s>${v}</s>` : `<b>${v}</b>`)).join(' ');
  const sac = `<div class="ln"><span class="et">Sac</span></div><div class="ln sacln"><span class="et"></span>${sacSVG(S, T, placement)}</div>`;
  let boss = '';
  if (S.courante.bossPv) {
    const max = S.courante.bossPv;
    boss = `<div class="ln"><span class="et">${S.R.bossNom || 'Boss'}</span>${rangee(Array.from({ length: max }, (_, i) => (i < max - Math.max(0, S.bossPv) ? 'x' : '')), 'boss')}</div>`;
  }
  const noir = S.torche <= 0 ? `<div class="ln note">${S.R.lumiere || 'torche'} éteinte : −1 aux dés, −1 PV par carte</div>` : '';
  const bonus = S.bonus ? `<div class="ln note">prochain jet <span class="cercle">+${S.bonus}</span></div>` : '';
  return `<div class="papier">
    <h3>Feuille d’aventure</h3>
    <div class="ln"><span class="et">Vie</span>${rangee(T.pv, 'pv')}</div>
    <div class="ln"><span class="et">Lumière</span>${rangee(T.lum, 'lum')}</div>
    <div class="ln"><span class="et">Or</span><span class="val">${ors}</span></div>
    ${sac}
    ${boss}${noir}${bonus}
    <div class="ln sep"><span class="et">Donjon</span></div>
    ${Array.from({ length: Math.ceil(prog.length / 14) }, (_, k) =>
      `<div class="ln prog"><span class="et"></span>${rangee(prog.slice(k * 14, k * 14 + 14), 'prog' + k, labels.slice(k * 14, k * 14 + 14))}</div>`).join('')}
    <div class="ln sep"><span class="et">Notes</span></div>
    <ol class="notes">${T.lignes.slice(-11).map(l => `<li>${l}</li>`).join('')}</ol>
  </div>`;
}

// Le sac : 5×6 carreaux du quadrillage, les objets dessinés au crayon, les cases libérées gommées.
export function sacSVG(S, T, placement = null) {
  const apercu = placement && placement.apercu;
  const W = SAC.cols * C, H = SAC.lignes * C, r = alea('sac');
  const occ = new Set();
  for (let i = 0; i < SAC.lignes; i++) for (let j = 0; j < SAC.cols; j++) if (S.sac[i][j]) occ.add(i + ',' + j);
  for (const k of T.occ) if (!occ.has(k)) T.gommes.add(k);
  for (const k of occ) T.gommes.delete(k);
  T.occ = occ;
  let g = '';
  for (const k of T.gommes) { const [i, j] = k.split(',').map(Number); g += `<rect x="${j * C + 2}" y="${i * C + 2}" width="${C - 4}" height="${C - 4}" rx="4" fill="#9a9a9a" opacity=".15"/>`; }
  g += trait(0, 0, W, 0, r, 1.8) + trait(W, 0, W, H, r, 1.8) + trait(W, H, 0, H, r, 1.8) + trait(0, H, 0, 0, r, 1.8);
  for (const [id, it] of Object.entries(S.inst)) {
    const ri = alea('i' + id), set = new Set(it.cs.map(c => c + ''));
    const m = 3;
    for (const [i, j] of it.cs) {
      const x = j * C, y = i * C;
      if (!set.has([i - 1, j] + '')) g += trait(x + m, y + m, x + C - m, y + m, ri, 1.4);
      if (!set.has([i + 1, j] + '')) g += trait(x + m, y + C - m, x + C - m, y + C - m, ri, 1.4);
      if (!set.has([i, j - 1] + '')) g += trait(x + m, y + m, x + m, y + C - m, ri, 1.4);
      if (!set.has([i, j + 1] + '')) g += trait(x + C - m, y + m, x + C - m, y + C - m, ri, 1.4);
    }
    const [i0, j0] = it.cs[0];
    const usable = (it.obj === 'potion' || it.obj === 'torche') && !S.fini;
    g += `<text x="${j0 * C + C / 2}" y="${i0 * C + C / 2 + 4}" text-anchor="middle" class="lb">${ABREV[it.obj]}</text>`;
    g += `<g class="inst ${usable ? 'usable' : ''}" data-inst="${id}">${it.cs.map(([i, j]) => `<rect x="${j * C}" y="${i * C}" width="${C}" height="${C}" fill="transparent"/>`).join('')}</g>`;
  }
  if (apercu) g += apercu.cs.map(([i, j]) => `<rect x="${j * C + 3}" y="${i * C + 3}" width="${C - 6}" height="${C - 6}" rx="3" fill="${apercu.ok ? '#3d3d3d' : '#b8402f'}" opacity=".3"/>`).join('');
  let zones = '';
  if (placement) for (let i = 0; i < SAC.lignes; i++) for (let j = 0; j < SAC.cols; j++) zones += `<rect class="z" data-r="${i}" data-c="${j}" x="${j * C}" y="${i * C}" width="${C}" height="${C}" fill="transparent"/>`;
  return `<svg width="${W}" height="${H}" class="rg sac">${g}<g class="zones">${zones}</g></svg>`;
}

// Petite vignette d'une forme (pour le choix de placement)
export function formeSVG(forme, obj) {
  const r = alea('f' + obj), H = (Math.max(...forme.map(c => c[0])) + 1) * C, W = (Math.max(...forme.map(c => c[1])) + 1) * C;
  return `<svg width="${W}" height="${H}" class="rg">${forme.map(([i, j]) => boite(j * C, i * C, '', r)).join('')}</svg>`;
}
