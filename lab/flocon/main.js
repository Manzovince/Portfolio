import {randomVapeur, vapeurParams, humOf, appOf, difOf, fold} from './engine.js?v=2';
import {Run, RAYON} from './run.js?v=2';
import {Renderer} from './render.js?v=2';
import {Verre} from './verre.js?v=2';
import {openMap} from './carte.js?v=2';
import {startTour} from './parcours.js?v=2';

const $ = id => document.getElementById(id), root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const fr = (x, k) => x.toLocaleString('fr-FR', {minimumFractionDigits: k, maximumFractionDigits: k});

export const S = {mode: 'vapeur', rule: [0, 1, 0, 0, 0, 0, 0], seed: 1, h: .3, a: .3, d: .5, w: .6, edited: false};
let run, next = null, pos = 0, playing = false, stopAt = null, speed = 1, vap = false;
let cam = {x: 0, y: 0, s: 40}, auto = true, sel = null, dirty = true, fresh = true;

let R;
try { R = new Renderer($('gl')); } catch (e) { console.error(e); tellMissing(); throw e; }
function tellMissing() { $('tell').hidden = false; $('tell').textContent = 'Ce navigateur ne permet pas l’affichage (WebGL 2 manquant).'; }
const over = $('over').getContext('2d'), curve = $('curve').getContext('2d');

// ---- Vue 3D ------------------------------------------------------------------
let glass = null, solid = false, tilt = {yaw: 0, pitch: 0, zoom: 1, aimYaw: 0, aimPitch: 0, t: 0, still: 0};
const REPOS = {yaw: -.42, pitch: -.62};
export function set3D(on) {
  if (on && !glass) try { glass = new Verre(R); } catch (e) { console.error(e); $('troisd').hidden = true; toast('La vue 3D n’est pas possible sur cet appareil'); return; }
  if (on && !solid) tilt = {yaw: calm ? REPOS.yaw : 0, pitch: calm ? REPOS.pitch : 0, zoom: 1, aimYaw: REPOS.yaw, aimPitch: REPOS.pitch, t: 0, still: 0};
  solid = on; sel = null; if (!on) { auto = true; snap(); }
  $('troisd').setAttribute('aria-pressed', on); $('view').classList.toggle('solid', on); $('vaprow').hidden = on;
  touch(true); if (run) sync();
}
$('troisd').onclick = () => set3D(!solid);
function turn(dt) {
  tilt.still += dt; if (!P.size) tilt.t += dt * Math.min(1, tilt.still / 2);
  const sway = calm ? 0 : Math.sin(tilt.t * .5) * .30, nod = calm ? 0 : Math.sin(tilt.t * .37) * .07, k = calm ? 1 : 1 - Math.exp(-dt * (P.size ? 22 : 4));
  const y = tilt.aimYaw + sway, p = tilt.aimPitch + nod;
  if (Math.abs(y - tilt.yaw) + Math.abs(p - tilt.pitch) > 1e-4) { tilt.yaw += (y - tilt.yaw) * k; tilt.pitch += (p - tilt.pitch) * k; dirty = true; }
}

// ---- Lancer une croissance --------------------------------------------------
export function grow({play = !calm, from = 0} = {}) {
  next = null; run = new Run(S); pos = from; sel = null; auto = true; stopAt = null;
  if (calm && play !== true) { while (!run.work(50)); pos = run.max; play = false; }
  while (run.max < from && !run.ready) run.work(20);
  playing = play; snap(); sync(); touch(true);
}
// Un réglage bouge : le même flocon repousse, au même endroit du temps.
function edit() { if (S.mode === 'vapeur') S.edited = true; next = 'todo'; sync(); touch(); }
export function pickRandom() {
  if (S.mode === 'gel') { let k, now = S.rule.join(''); do { for (const i of [3, 4, 5, 6]) S.rule[i] = Math.random() < .5 ? 1 : 0; S.rule[1] = 1; S.rule[2] = 0; k = S.rule.join(''); } while (k === now); }
  else { Object.assign(S, randomVapeur(1 + Math.floor(Math.random() * 99999)), {edited: false}); }
  grow({play: !calm});
}
export function setMode(m) { S.mode = m; }
export function control(o) {           // utilisé par le parcours
  if ('pos' in o) pos = o.pos; if ('play' in o) playing = o.play; if ('stopAt' in o) stopAt = o.stopAt;
  if ('vap' in o) vap = o.vap; if ('sel' in o) sel = o.sel; if (o.snap) { auto = true; snap(); }
  sync(); touch(true);
}
export function stepBy(k) {
  playing = false; stopAt = null;
  const t = Math.max(0, run.stepAt(pos) + k);
  while (!run.ready && run.lead.step < t) run.work(10);
  pos = Math.min(run.max, run.radiusAt(t)); if (t > run.at[run.max]) pos = run.max;
  touch(true); sync();
}
export const info = () => ({pos, playing, run});

// ---- Caméra : cadre le flocon et recule quand il grandit -----------------------
let W = 1, H = 1, dpr = 1;
const viewR = () => Math.min((run?.R ?? 160) * 1.07 + 2, 5.5 + 1.13 * pos);
function fit() { const r = viewR(); return Math.min(H / 2 / r, W / 2 / (r * .9)); }
function snap() { cam = {x: 0, y: 0, s: fit()}; }
function resize() {
  const b = $('view').getBoundingClientRect(); W = b.width; H = b.height; dpr = Math.min(devicePixelRatio || 1, 2.5);
  for (const c of [$('gl'), $('over')]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  const s = $('strip').getBoundingClientRect(); $('curve').width = Math.round(s.width * dpr); $('curve').height = Math.round(s.height * dpr);
  if (run && auto) snap(); touch();
}
new ResizeObserver(resize).observe($('view'));
function touch(data) { dirty = true; if (data) fresh = true; }

// ---- Boucle ---------------------------------------------------------------
let last = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (ts - last) / 1000 || 0); last = ts;
  if (!run) return;
  if (next === 'todo') next = new Run(S);
  if (next) {
    if (next.work(14)) {
      const f = pos / Math.max(1, run.max), end = pos >= run.max - .01;
      run = next; next = null; pos = end ? run.max : Math.min(run.max, f * run.R); fresh = dirty = true; sync();
    }
  } else if (!run.ready) { run.work(playing ? 8 : 14); dirty = true; if (run.ready) sync(); }
  if (playing) {
    pos += (pos + 5) * .21 * speed * dt;
    const end = stopAt ?? Infinity;
    if (pos >= end) { pos = end; playing = false; stopAt = null; sync(); }
    if (pos >= run.max) { pos = run.max; if (run.ready) { playing = false; sync(); } }
    dirty = true;
  }
  if (solid) turn(dt);
  if (auto) { const s = fit(), k = 1 - Math.exp(-dt * 7); if (Math.abs(cam.s - s) > s * .001 || Math.abs(cam.x) + Math.abs(cam.y) > .01) { cam.s += (s - cam.s) * k; cam.x -= cam.x * k; cam.y -= cam.y * k; dirty = true; } }
  if (!dirty) return;
  dirty = false;
  const moved3D = run.goto(run.stepAt(pos)) || fresh;
  if (moved3D) { R.upload(run.view, t => run.radiusAt(t)); fresh = false; }
  if (solid) { if (moved3D || glass.now !== pos) { glass.shape(pos); glass.now = pos; } glass.draw({...tilt, view: viewR(), night: root.dataset.theme === 'nuit' ? 1 : 0}); }
  else R.draw({x: cam.x, y: cam.y, scale: cam.s, dpr, now: pos, vap: vap && S.mode === 'vapeur' ? 1 : 0, night: root.dataset.theme === 'nuit' ? 1 : 0});
  drawOver(); drawCurve();
  $('step').textContent = run.view.step; $('pos').value = Math.round(pos / run.R * 1000);
  $('pos').setAttribute('aria-valuetext', `pas ${run.view.step}`);
  $('zoom').textContent = cam.s > 24 ? 'Voir le flocon' : 'Voir les cases';
  $('zoom').hidden = solid || auto && cam.s > 24;
}

// ---- Cases : chiffres et explication --------------------------------------------
const K = Math.sqrt(3) / 2;
const toScreen = (q, r) => { const along = q + r / 2, side = r * K; return [W / 2 + (side - cam.x) * cam.s, H / 2 - (along - cam.y) * cam.s]; };
function toCell(px, py) {
  const side = (px - W / 2) / cam.s + cam.x, along = (H / 2 - py) / cam.s + cam.y, r = side / K, q = along - r / 2;
  let a = Math.round(q), b = Math.round(r); const c = Math.round(-q - r), da = Math.abs(a - q), db = Math.abs(b - r), dc = Math.abs(c + q + r);
  if (da > db && da > dc) a = -b - c; else if (db > dc) b = -a - c;
  return [a + 0, b + 0];
}
const idx = (q, r) => { const [d, m] = fold(q, r), g = run.view.g; return d > g.N ? -1 : g.off[d] + m; };
function hexPath(c, x, y, s) { c.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; c.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); } c.closePath(); }
function drawOver() {
  const c = over, v = run.view, css = getComputedStyle(root);
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); $('tell').hidden = !sel;
  if (solid) return;
  if (cam.s >= 26) {
    const [cq, cr] = toCell(W / 2, H / 2), n = Math.ceil(Math.max(W, H) / cam.s * .62) + 1;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `500 ${Math.min(20, cam.s * .34)}px -apple-system,system-ui,sans-serif`;
    c.globalAlpha = Math.min(1, (cam.s - 26) / 8);
    for (let q = cq - n; q <= cq + n; q++) for (let r = cr - n; r <= cr + n; r++) {
      const [x, y] = toScreen(q, r); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
      const i = idx(q, r); if (i < 0 || v.t[i] <= v.step) continue;
      if (S.mode === 'gel') { const k = v.count(i); if (k) { c.fillStyle = css.getPropertyValue(v.p.rule[k] && !v.done ? '--hot' : '--mut'); c.fillText(k, x, y); } }
      else { c.fillStyle = css.getPropertyValue(v.b[i] ? '--ink' : '--mut'); c.fillText(Math.min(99, Math.floor((v.b[i] ? v.v[i] : v.u[i]) * 100)), x, y); }
    }
    c.globalAlpha = 1;
  }
  $('tell').hidden = !sel;
  if (sel) {
    const [q, r] = sel, i = idx(q, r);
    if (cam.s > 9) {
      c.strokeStyle = css.getPropertyValue('--hot'); c.lineWidth = 1.5; c.globalAlpha = .55;
      for (const [a, b] of [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]) { hexPath(c, ...toScreen(q + a, r + b), cam.s * .53); c.stroke(); }
      c.globalAlpha = 1; c.lineWidth = 3;
    } else { c.strokeStyle = css.getPropertyValue('--hot'); c.lineWidth = 2; }
    hexPath(c, ...toScreen(q, r), Math.max(5, cam.s * .53)); c.stroke();
    const say = explain(i).replace(/ ([:;])/g, '\u00a0$1'); if ($('tell').textContent !== say) $('tell').textContent = say;
  }
}
const cases = k => `${k} case${k > 1 ? 's' : ''} gelée${k > 1 ? 's' : ''}`;
function explain(i) {
  const v = run.view; if (i < 0) return 'Hors du nuage calculé.';
  if (i === 0) return 'Le premier grain. Tout part d’ici.';
  const t = v.t[i], ice = t <= v.step;
  if (S.mode === 'gel') {
    if (ice) return `Gelée au pas ${t} : elle touchait ${cases(v.count(i, t - 1))}.`;
    const k = v.count(i); if (!k) return 'Elle ne touche aucune glace : rien ne se passe.';
    if (v.p.rule[k]) return `Elle touche ${cases(k)} : elle gèle au prochain pas.`;
    return `Elle touche ${cases(k)}, et le ${k} n’est pas dans la règle : elle reste vide.`;
  }
  if (ice) return `Gelée au pas ${t}.`;
  if (v.b[i]) return `Eau : ${Math.floor(v.v[i] * 100)}. Elle touche la glace, donc elle garde tout. À 100, elle gèle.`;
  return `Vapeur : ${Math.floor(v.u[i] * 100)}. Loin de la glace, elle partage avec ses voisines.`;
}

// ---- Frise : le temps, et la météo traversée --------------------------------------
function drawCurve() {
  const c = curve, w = c.canvas.width / dpr, h = c.canvas.height / dpr, css = getComputedStyle(root), x = pos / run.R * (w - 12) + 6;
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
  const wave = S.mode === 'vapeur' && S.w > 0;
  const line = (f, col, dash) => { for (const [a, b, al] of [[6, x, 1], [x, w - 6, .32]]) { if (b <= a) continue; c.beginPath(); for (let i = a; ; i = Math.min(b, i + 2)) { c.lineTo(i, f((i - 6) / (w - 12))); if (i >= b) break; } c.globalAlpha = al; c.strokeStyle = css.getPropertyValue(col); c.lineWidth = 2; c.setLineDash(dash); c.stroke(); } c.globalAlpha = 1; c.setLineDash([]); };
  if (wave) { const p = vapeurParams(S), Y = (v, m, a) => h / 2 - Math.max(-1, Math.min(1, (v - m) / a * 1.5)) * (h / 2 - 9); line(t => Y(p.A(t), S.a, .5), '--app', [2, 4]); line(t => Y(p.H(t), S.h, .35), '--hum', []); }
  else line(() => h / 2, '--hum', []);
  c.fillStyle = css.getPropertyValue('--ink'); if (wave) { c.fillRect(x - 1, 2, 2, h - 4); } c.beginPath(); c.arc(x, wave ? h - 6 : h / 2, 6, 0, 7); c.fill();
}

// ---- Panneau -----------------------------------------------------------------
const NOTE = () => {
  const r = S.rule, on = [1, 2, 3, 4, 5, 6].filter(k => r[k]);
  if (!r[1]) return 'Sans le 1, rien ne pousse : autour d’un grain seul, chaque case ne touche qu’une case gelée.';
  if (r[2]) return 'Avec le 1 et le 2, plus rien n’arrête le gel : il ne reste qu’un hexagone plein.';
  if (on.length === 1) return 'La règle la plus simple. Entre deux branches, les cases touchent 2 glaces : elles restent vides, et le trou demeure.';
  return 'Sans le 2, des creux restent ouverts entre les branches. Les autres chiffres décident lesquels se combleront plus tard.';
};
const rosette = k => `<svg viewBox="-19 -19 38 38">${[-1, 0, 1, 2, 3, 4, 5].map(i => { const a = (i * 60 - 90) * Math.PI / 180, x = i < 0 ? 0 : 11 * Math.cos(a), y = i < 0 ? 0 : 11 * Math.sin(a); return `<path class="${i >= 0 && i < k ? 'on' : ''}" d="M${[0, 1, 2, 3, 4, 5].map(j => `${(x + 5.6 * Math.cos(j * Math.PI / 3)).toFixed(1)} ${(y + 5.6 * Math.sin(j * Math.PI / 3)).toFixed(1)}`).join('L')}Z"/>`; }).join('')}</svg>`;
$('counts').innerHTML = [1, 2, 3, 4, 5, 6].map(k => `<button data-k="${k}">${rosette(k)}${k}</button>`).join('');
$('counts').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.rule[b.dataset.k] ^= 1; edit(); };
for (const id of ['h', 'a', 'd', 'w']) $(id).oninput = e => { S[id] = e.target.value / 100; edit(); };
$('vap').onchange = e => { vap = e.target.checked; touch(); };

export function sync() {
  const gel = S.mode === 'gel';
  $('gel').hidden = !gel; $('vapeur').hidden = gel;
  for (const b of $('modes').children) { const on = b.dataset.mode === S.mode; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }
  for (const b of $('counts').children) b.setAttribute('aria-pressed', !!S.rule[b.dataset.k]);
  const on = [1, 2, 3, 4, 5, 6].filter(k => S.rule[k]), many = on.length !== 1 || on[0] > 1;
  $('plural').hidden = $('plural2').hidden = !many; const note = NOTE().replace(/ ([:;])/g, '\u00a0$1'); if ($('note').textContent !== note) $('note').textContent = note;
  const show = {h: Math.round(humOf(S.h) * 100), a: fr(appOf(S.a) * 100, appOf(S.a) < .01 ? 2 : 1), d: fr(difOf(S.d), 1), w: S.w ? Math.round(S.w * 100) + ' %' : 'aucune'};
  for (const id in show) { $(id).value = Math.round(S[id] * 100); $(id).previousElementSibling.textContent = show[id]; }
  $('vap').checked = vap;
  $('name').textContent = gel ? `Règle ${on.join(' ') || 'vide'}` : S.edited ? `D’après le flocon n° ${S.seed}` : `Flocon n° ${S.seed}`;
  $('maplabel').textContent = gel ? 'Les 32 règles d’un coup d’œil' : 'Carte des formes';
  const end = run && run.ready && pos >= run.max - .001;
  $('playicon').setAttribute('d', playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : end ? 'M12 5a7 7 0 1 1-6.6 4.7l1.9.7A5 5 0 1 0 12 7v3.5L6.5 6 12 1.5z' : 'M7 4v16l13-8z');
  $('play').setAttribute('aria-label', playing ? 'Pause' : end ? 'Recommencer' : 'Lecture');
  save();
}
let timer; function save() { if (!$('tour').hidden) return; clearTimeout(timer); timer = setTimeout(() => history.replaceState(null, '', hash()), 250); }
function hash() {
  const vue = solid ? '&vue=3d' : '';
  if (S.mode === 'gel') return '#gel=' + [1, 2, 3, 4, 5, 6].filter(k => S.rule[k]).join('') + vue;
  return `#flocon=${S.seed}` + (S.edited ? ['h', 'a', 'd', 'w'].map(k => `&${k}=${Math.round(S[k] * 100)}`).join('') : '') + vue;
}
let wants3D = false;
function read() {
  const q = new URLSearchParams(location.hash.slice(1)); if (q.has('vue')) wants3D = true;
  if (q.has('gel')) { S.mode = 'gel'; for (let k = 1; k < 7; k++) S.rule[k] = q.get('gel').includes(k) ? 1 : 0; return true; }
  const n = parseInt(q.get('flocon')); if (!(n > 0 && n < 1e9)) return false;
  S.mode = 'vapeur'; Object.assign(S, randomVapeur(n), {edited: false});
  for (const k of ['h', 'a', 'd', 'w']) if (q.has(k)) { const v = +q.get(k); if (v >= 0 && v <= 100) { S[k] = v / 100; S.edited = true; } }
  return true;
}
addEventListener('hashchange', () => { if (read()) grow(); });

$('random').onclick = pickRandom;
$('modes').onclick = e => { const m = e.target.dataset.mode; if (m && m !== S.mode) { S.mode = m; grow(); } };
$('modes').onkeydown = e => { if (/^Arrow/.test(e.key)) { e.preventDefault(); S.mode = S.mode === 'gel' ? 'vapeur' : 'gel'; grow(); $('modes').querySelector('[aria-checked=true]').focus(); } };
function toggle() { if (!playing && run.ready && pos >= run.max - .001) { pos = 0; auto = true; snap(); } playing = !playing; stopAt = null; sync(); touch(); }
$('play').onclick = toggle; $('back').onclick = () => stepBy(-1); $('fwd').onclick = () => stepBy(1);
$('speed').onclick = () => { const L = [1, 3, .25]; speed = L[(L.indexOf(speed) + 1) % 3]; $('speed').textContent = speed < 1 ? '×¼' : '×' + speed; };
$('pos').oninput = e => { playing = false; stopAt = null; pos = Math.min(run.max, e.target.value / 1000 * run.R); sync(); touch(); };
$('theme').onclick = () => { const t = root.dataset.theme === 'nuit' ? 'jour' : 'nuit'; root.dataset.theme = t; localStorage.setItem('flocon-theme', t); chrome(); touch(); };
function chrome() { document.querySelector('meta[name=theme-color]').content = root.dataset.theme === 'nuit' ? '#070e1c' : '#f4f7f8'; } chrome();
$('link').onclick = async () => { history.replaceState(null, '', hash()); try { await navigator.clipboard.writeText(location.href); toast('Lien copié'); } catch { toast('Copie impossible : le lien est dans la barre d’adresse'); } };
let tt; function toast(s) { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 1800); }
$('zoom').onclick = () => { if (cam.s > 24) { auto = true; sel = null; } else { auto = false; cam = {x: 0, y: Math.max(0, pos - 2), s: 46}; } touch(); };
$('openmap').onclick = () => openMap(S, p => { Object.assign(S, p); if (S.mode === 'vapeur') S.edited = true; grow(); });
$('opentour').onclick = () => { set3D(false); startTour(); };
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || $('map').open || /INPUT|BUTTON/.test(e.target.tagName) && !(e.key === 'ArrowLeft' || e.key === 'ArrowRight') || e.target.type === 'range' || e.target.closest?.('#modes')) return;
  if (e.key === ' ') { e.preventDefault(); toggle(); } else if (e.key === 'ArrowRight') stepBy(1); else if (e.key === 'ArrowLeft') stepBy(-1); else if (e.key === 'r' && $('tour').hidden) pickRandom();
});

// ---- Souris et doigts -----------------------------------------------------------
const P = new Map(); let moved = 0, pinch = null; const el = $('view');
const lim = s => Math.max(Math.min(W, H) / 420, Math.min(90, s));
function zoomAt(x, y, s) { if (solid) { tilt.zoom = Math.max(.6, Math.min(5, tilt.zoom * s / cam.s)); touch(); return; } s = lim(s); const wx = (x - W / 2) / cam.s + cam.x, wy = (H / 2 - y) / cam.s + cam.y; cam = {s, x: wx - (x - W / 2) / s, y: wy - (H / 2 - y) / s}; auto = false; touch(); }
const local = e => { const b = el.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
el.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; el.setPointerCapture(e.pointerId); P.set(e.pointerId, local(e)); if (P.size === 1) moved = 0; pinch = null; });
el.addEventListener('pointermove', e => {
  if (!P.has(e.pointerId)) return; const a = P.get(e.pointerId), b = local(e); P.set(e.pointerId, b);
  moved += Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (solid && P.size === 1) { tilt.aimYaw += (b[0] - a[0]) * .008; tilt.aimPitch = Math.max(-1.15, Math.min(1.15, tilt.aimPitch + (b[1] - a[1]) * .008)); tilt.still = 0; touch(); return; }
  if (P.size === 1 && moved > 6) { cam.x -= (b[0] - a[0]) / cam.s; cam.y += (b[1] - a[1]) / cam.s; auto = false; touch(); }
  if (P.size === 2) { const [p, q] = [...P.values()], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (pinch) zoomAt((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, cam.s * d / pinch); pinch = d; moved = 99; }
});
for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, e => {
  if (!P.delete(e.pointerId)) return; pinch = null;
  if (!solid && n === 'pointerup' && moved <= 6 && !P.size) { const c = toCell(...local(e)); sel = sel && sel[0] === c[0] && sel[1] === c[1] ? null : c; touch(); }
});
el.addEventListener('wheel', e => { e.preventDefault(); zoomAt(...local(e), cam.s * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0022))); }, {passive: false});

// ---- Départ ------------------------------------------------------------------
resize();
Object.assign(S, randomVapeur(1 + Math.floor(Math.random() * 99999))); read();
grow(); if (wants3D) set3D(true); requestAnimationFrame(frame);
