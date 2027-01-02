// La fenêtre : vraie mer, vrai ciel. Essais par l'adresse, ex. ?t=2026-12-24T16:40&vent=25&vdir=300&houle=2&nuages=60&pluie=1&vis=4&passe=voilier
import { VERT, FRAG, NW } from './scene.js?v=50';
import { ATLAS, NG, ND, dessiner } from './passants.js?v=50';
import premierPlan from './pin.js?v=50';
import * as C from './ciel.js?v=50';
import peindre, { STYLES } from './styles.js?v=50';
import options from './options.js?v=50';
const { sin, cos, exp, sqrt, max, min, PI, abs, random, log } = Math, R = PI / 180;
const clamp = (x, a, b) => min(b, max(a, x)), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const Q = new URLSearchParams(location.search), num = (k) => Q.has(k) ? +Q.get(k) : null;
let vitesse = num('vitesse') || 1, essai = Q.has('t') || Q.has('debug'), baseSim = Q.has('t') ? +new Date(Q.get('t')) : Date.now(), baseVrai = Date.now(); const depart = Date.now();
const heure = () => baseSim + (Date.now() - baseVrai) * vitesse;
const FPS = num('ips') || 24, MER = [43.055, 5.905], TERRE = [43.075, 5.925];

// ---------- Météo réelle (Open-Meteo), gardée en mémoire en cas de coupure ----------
let W = null; const CLE = 'fenetre.meteo';
try { W = JSON.parse(localStorage.getItem(CLE)); } catch {}
async function charger() {
  const q = ([a, o]) => `latitude=${a}&longitude=${o}&timeformat=unixtime&timezone=UTC&past_days=3&forecast_days=5`;
  const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); const j = await r.json(); if (!j.hourly) throw Error(j.reason || r.status); return j.hourly; };
  try {
    const [m, w, v] = await Promise.all([
      get(`https://marine-api.open-meteo.com/v1/marine?${q(MER)}&cell_selection=sea&hourly=wind_wave_height,wind_wave_direction,wind_wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,sea_surface_temperature`),
      get(`https://api.open-meteo.com/v1/forecast?${q(TERRE)}&hourly=temperature_2m,wind_speed_10m,wind_direction_10m,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation,relative_humidity_2m,weather_code&wind_speed_unit=kn`),
      get(`https://api.open-meteo.com/v1/forecast?${q(TERRE)}&hourly=visibility&models=gfs_seamless,ukmo_seamless`).catch(() => W?.v ?? null)]);
    W = { m, w, v }; try { localStorage.setItem(CLE, JSON.stringify(W)); } catch {}
    return true;
  } catch (e) { console.warn('météo indisponible, on garde la dernière', e.message); return false; }
}
(async function boucle() { const ok = await charger(); setTimeout(boucle, (ok ? 30 : 3) * 6e4); })();
function lire(h, k, t, defaut, angle) { // interpolation horaire ; après la dernière prévision on garde la même heure du dernier jour connu
  if (!h || !h[k]) return defaut; const T = h.time; let x = (t / 1000 - T[0]) / 3600; const n = T.length;
  while (x > n - 1) x -= 24; x = max(0, x); const i = min(n - 2, x | 0), f = x - i; let a = h[k][i], b = h[k][i + 1];
  if (a == null && b == null) return defaut; a ??= b; b ??= a;
  if (angle) b = a + ((b - a + 540) % 360) - 180; return mix(a, b, f);
}
const SAISON = [14, 14, 12, 10, 10, 12, 15, 16, 16, 15, 14, 14]; // clarté de l'eau : même estimation que Sous la surface
let expo = Array(16).fill(1);
const abri = (deg) => { const x = ((deg % 360) + 360) % 360 / 22.5, i = x | 0; return mix(expo[i % 16], expo[(i + 1) % 16], x - i); };
// Visibilité : la valeur par défaut d'Open-Meteo annonce parfois 2 km par temps clair et sec. On croise deux modèles
// avec l'humidité : pas de brume épaisse dans un air sec, et un air très sec porte plus loin que leur plafond (~25 km).
function visibilite(t) {
  const h = lire(W?.w, 'relative_humidity_2m', t, 65), a = lire(W?.v, 'visibility_gfs_seamless', t, null), b = lire(W?.v, 'visibility_ukmo_seamless', t, null), l = [a, b].filter((x) => x != null);
  const v = l.length ? l.reduce((x, y) => x + y) / l.length : mix(35000, 9000, ss(60, 97, h));
  return max(v * mix(2, 1, ss(45, 80, h)), mix(18000, 0, ss(75, 93, h)));
}
function temps(t) {
  const m = W?.m, w = W?.w, o = {};
  o.vent = num('vent') ?? lire(w, 'wind_speed_10m', t, 8); o.vdir = num('vdir') ?? lire(w, 'wind_direction_10m', t, 290, 1);
  o.hs = num('houle') ?? lire(m, 'swell_wave_height', t, .5); o.hdir = num('hdir') ?? lire(m, 'swell_wave_direction', t, 240, 1); o.hper = max(3, num('hper') ?? lire(m, 'swell_wave_period', t, 6));
  const v = num('vent'); o.cs = v != null ? min(3, .0032 * v * v * .8) : lire(m, 'wind_wave_height', t, .2); o.cper = max(1.6, v != null ? 1.5 + v * .12 : lire(m, 'wind_wave_period', t, 2.5));
  o.cdir = v != null ? o.vdir : lire(m, 'wind_wave_direction', t, o.vdir, 1);
  const n = num('nuages'); ['low', 'mid', 'high'].forEach((k, i) => o['c' + i] = clamp((num(['bas', 'moyen', 'haut'][i]) ?? (n != null ? [n, n * .6, n * .5][i] : lire(w, 'cloud_cover_' + k, t, 20))) / 100, 0, 1));
  o.pluie = num('pluie') ?? lire(w, 'precipitation', t, 0); o.vis = num('vis') != null ? num('vis') * 1000 : visibilite(t);
  o.vis = clamp(min(o.vis, o.pluie > .1 ? 14000 / (.5 + o.pluie) : 1e9), 300, 60000);
  const code = w?.weather_code?.[clamp(Math.round((t / 1000 - w.time[0]) / 3600), 0, w.time.length - 1)] ?? 0; o.orage = Q.has('orage') || code >= 95 ? 1 : 0;
  let pl = 0, mis = 0; if (w) { const i = Math.floor((t / 1000 - w.time[0]) / 3600); for (let k = i - 72; k <= i; k++) pl += w.precipitation[k] || 0; for (let k = i - 48; k <= i; k++) if (w.wind_speed_10m[k] >= 15 && w.wind_direction_10m[k] >= 280 && w.wind_direction_10m[k] <= 345) mis++; }
  const h2 = o.hs * max(.12, abri(o.hdir)) ** 1.2;
  o.clair = clamp(SAISON[new Date(t).getMonth()] - min(8, pl * .25) - max(0, h2 - .4) * 4 - max(0, o.vent * abri(o.vdir) - 12) * .25 + (mis > 14 ? 2 : 0), 2, 25);
  return o;
}
let E = null; const ANG = { vdir: 1, hdir: 1, cdir: 1 };
function lisser(c, dt) { if (!E || essai || dt > 60) { E = { ...c }; return; } const k = 1 - exp(-dt / 90); for (const i in c) E[i] += (ANG[i] ? ((c[i] - E[i]) % 360 + 540) % 360 - 180 : c[i] - E[i]) * k; }

// ---------- WebGL ----------
const cv = document.getElementById('c'), gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
const dire = (s) => { const p = document.createElement('p'); p.textContent = s; document.body.append(p); };
if (!gl) { dire('Cet appareil ne sait pas dessiner la fenêtre (WebGL absent).'); throw Error('WebGL absent'); }
cv.addEventListener('webglcontextlost', () => setTimeout(() => location.reload(), 4000));
gl.getExtension('EXT_shader_texture_lod');
function prog() { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(h)); dire('Erreur de dessin.'); throw Error('shader'); } gl.attachShader(p, h); } gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); gl.useProgram(p); return p; }
const P = prog(), loc = {}, u = (n) => loc[n] ??= gl.getUniformLocation(P, n);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
{ const a = gl.getAttribLocation(P, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); }
gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
function tex(n, nom, wrap, filtre) { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtre); gl.uniform1i(u(nom), n); }

// bruit répétable, ramené à une répartition uniforme pour que 40 % de nuages couvrent 40 % du ciel
const NN = 512, bruit = new Uint8Array(NN * NN * 4);
{ let g = 7; const rnd = () => ((g = Math.imul(g ^ g >>> 15, 2246822519) + 0x9e3779b9 | 0) >>> 0) / 2 ** 32;
  for (let c = 0; c < 2; c++) { const v = new Float32Array(NN * NN);
    for (let o = 0, f = 4, a = 1; o < 7; o++, f *= 2, a *= .56) { const G = new Float32Array(f * f * 2); for (let i = 0; i < f * f; i++) { const q = rnd() * 2 * PI; G[2 * i] = cos(q); G[2 * i + 1] = sin(q); }
      for (let y = 0; y < NN; y++) for (let x = 0; x < NN; x++) { const X = x / NN * f, Y = y / NN * f, i = X | 0, j = Y | 0, a0 = X - i, b0 = Y - j, s = a0 * a0 * a0 * (a0 * (a0 * 6 - 15) + 10), t = b0 * b0 * b0 * (b0 * (b0 * 6 - 15) + 10);
        const d = (p, q) => { const k = ((j + q) % f * f + (i + p) % f) * 2; return G[k] * (a0 - p) + G[k + 1] * (b0 - q); };
        v[y * NN + x] += a * mix(mix(d(0, 0), d(1, 0), s), mix(d(0, 1), d(1, 1), s), t); } }
    const ord = Float32Array.from(v).sort(), LUT = 4096, lo = ord[0], hi = ord[ord.length - 1], rang = new Float32Array(LUT + 1); let k = 0;
    for (let i = 0; i <= LUT; i++) { const s = lo + (hi - lo) * i / LUT; while (k < ord.length && ord[k] < s) k++; rang[i] = k / ord.length; }
    for (let i = 0; i < v.length; i++) bruit[i * 4 + c] = rang[(v[i] - lo) / (hi - lo) * LUT | 0] * 255; }
  // pentes du premier bruit dans les canaux bleu et alpha
  for (let y = 0; y < NN; y++) for (let x = 0; x < NN; x++) { const g = (a, b) => bruit[((y + b + NN) % NN * NN + (x + a + NN) % NN) * 4], o = (y * NN + x) * 4; bruit[o + 2] = clamp(127.5 + (g(-1, 0) - g(1, 0)) * 3.2, 0, 255); bruit[o + 3] = clamp(127.5 + (g(0, -1) - g(0, 1)) * 3.2, 0, 255); }
  tex(2, 'uNoise', gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, NN, NN, 0, gl.RGBA, gl.UNSIGNED_BYTE, bruit); gl.generateMipmap(gl.TEXTURE_2D);
  const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); }
const br = (x, y, c) => { x = (x % 1 + 1) % 1 * NN; y = (y % 1 + 1) % 1 * NN; const i = x | 0, j = y | 0, a = x - i, b = y - j, g = (p, q) => bruit[(((j + q) % NN) * NN + (i + p) % NN) * 4 + c]; return mix(mix(g(0, 0), g(1, 0), a), mix(g(0, 1), g(1, 1), a), b) / 255; };
tex(6, 'uFeu', gl.CLAMP_TO_EDGE, gl.LINEAR); tex(5, 'uPin', gl.CLAMP_TO_EDGE, gl.LINEAR); tex(4, 'uPlage', gl.CLAMP_TO_EDGE, gl.LINEAR); tex(0, 'uSky', gl.CLAMP_TO_EDGE, gl.LINEAR); tex(1, 'uPano', gl.CLAMP_TO_EDGE, gl.LINEAR);

// ---------- Passants (dessinés une fois dans passants.js) ----------
tex(3, 'uSpr', gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, dessiner()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D);
const GENRES = { voilier: { d: () => 380 + random() * 900, l: 14.5, h: 18.1, v: () => 1.2 + min(E.vent, 20) * .13 }, ferry: { d: () => 10000 + random() * 2000, l: 100, h: 25, v: () => 10 }, dauphin: { d: () => 95 + random() * 120, l: 3.87, h: 2.27, v: () => 3.2 }, goeland: { d: () => 38 + random() * 70, l: 1.72, h: 1.43, v: () => 9 + random() * 3 } };
const place = [null, null]; let prochain = [40 + random() * 200, 15 + random() * 60];
function lancer(nom, i) { const G = GENRES[nom], s = random() < .5 ? -1 : 1; place[i] = { nom, d: G.d(), v: G.v(), s, l: G.l, h: G.h, az: null, t: 0, z: 0 }; if (nom === 'goeland') place[i].z = A.alt + place[i].d * (.02 + random() * .1); }
function passants(dt, jour, yaw, demi) {
  if (Q.has('passe')) { const n = Q.get('passe'), i = n === 'goeland' ? 1 : 0; if (GENRES[n] && !place[i]) { lancer(n, i); place[i].az = yaw - demi * .4; } }
  else for (let i = 0; i < 2; i++) if (!place[i] && (prochain[i] -= dt) < 0) { const h = new Date(heure()).getHours(), r = random();
    if (i) { if (jour > .3 && E.vent < 35 && E.pluie < 2) lancer('goeland', 1); prochain[1] = 40 + random() * 400; }
    else { if (r < .04 && jour > .4 && E.cs < .7) lancer('dauphin', 0); else if (r < .45 && ((h >= 6 && h < 9) || (h >= 17 && h < 23))) lancer('ferry', 0); else if (jour > .35 && E.vent > 3 && E.vent < 26 && E.hs < 2 && E.pluie < 1) lancer('voilier', 0); prochain[0] = 240 + random() * 900; } }
  for (let i = 0; i < 2; i++) { const p = place[i], s = i ? 'uS1' : 'uS0', q = i ? 'uQ1' : 'uQ0'; if (!p) { gl.uniform4f(u(q), 0, 0, 0, 0); continue; }
    p.t += dt; const w = p.l / 2 / p.d; p.az ??= yaw - p.s * (demi + w * 1.5); p.az += p.s * p.v / p.d * dt; if ((p.az - yaw) * p.s > demi + w * 2) { place[i] = null; continue; }
    let z = p.z, nom = p.nom, haut = p.h; if (nom === 'dauphin') { const c = p.t % 3.6 / 1.35; z = c < 1 ? 0 : -9; nom += min(ND - 1, c * ND | 0); }
    else if (nom === 'goeland') { // bat des ailes, puis plane ailes à peine relevées ; le vent allonge les planés
      z += sin(p.t * .7) * 1.2; p.phi ??= 0; const bat = sin(p.t * .55 + 1) > -.35 + min(E.vent, 30) * .035, REPOS = .30; if (bat || Math.abs(p.phi - REPOS) > .25) { p.phi += dt * 14.5; if (p.phi > 2 * PI) p.phi -= 2 * PI; } nom += Math.floor(p.phi / (2 * PI) * NG) % NG; }
    else z = nom === 'voilier' ? sin(p.t * 1.1) * .10 * (1 + E.hs) - .25 : -2;
    const el = Math.atan((z - A.alt) / p.d - p.d / 14646000), a = ATLAS[nom]; gl.uniform4f(u(s), p.az, el, w, haut / p.d); gl.uniform4f(u(q), a[0] / 2048, a[1] / 1024, a[2] / 2048 * p.s, a[3] / 1024); p.vu = z > -5; if (!p.vu) gl.uniform4f(u(q), 0, 0, 0, 0); }
  const L = 1 - ss(.1, .5, jour); gl.uniform2f(u('uD'), place[0]?.d || 1, place[1]?.d || 1); gl.uniform2f(u('uLamp'), place[0]?.nom === 'ferry' ? L : 0, place[0]?.nom === 'voilier' ? clamp(1.05 - E.vent / 26, .15, 1) : 0);
}

// ---------- Vagues : houle (0-4), mer du vent (5-11); le clapot fin est dans la texture ----------
const ALEA = Array.from({ length: NW }, (_, i) => { const x = sin(i * 91.7 + 3) * 43758.5; return x - Math.floor(x); }), phase = ALEA.map((x) => x * 6.28), vagues = new Float32Array(NW * 4);
function houle(dt) {
  const bande = (i0, n, H, T, dir, ouv, r0, r1) => { let s = 0; const a = []; for (let i = 0; i < n; i++) { const f = n > 1 ? i / (n - 1) : .5, c = exp(-(((f - .45) / .38) ** 2)); a.push(c); s += c * c; }
    const A0 = H / 4 * sqrt(2 / s); for (let i = 0; i < n; i++) { const j = i0 + i, per = T * mix(r0, r1, i / (n - 1)), om = 2 * PI / per, k = om * om / 9.81, d = (dir + 180 + (ALEA[j] * 2 - 1) * ouv) * R;
      phase[j] = (phase[j] - om * dt) % (2 * PI); vagues.set([k * sin(d), k * cos(d), min(a[i] * A0, .16 / k), phase[j]], j * 4); } };
  bande(0, 5, E.hs, E.hper, E.hdir, 16, 1.18, .66); bande(5, 7, max(.03, E.cs), E.cper, E.cdir, 42, 1.15, .5);
  gl.uniform4fv(u('uW'), vagues); gl.uniform1f(u('uHm'), min(A.alt * .6, .62 * Math.hypot(E.hs * max(.2, abri(E.hdir)), E.cs * max(.25, abri(E.cdir)))));
}

// ---------- Lumière ----------
const CAP = (num('cap') ?? 238) * R, lut = new Float32Array(C.LW * C.LH * 3), px8 = new Uint8Array(C.LW * C.LH * 3); let ciel = null, tCiel = -1e9;
const lum = (c) => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
function lumiere(t) {
  const d = C.jours(t), S = C.soleil(d, A.lat, A.lon), M = C.lune(d, A.lat, A.lon), h = Math.asin(S[2]) / R, hm = Math.asin(M[2]) / R;
  const phi = (1 - (S[0] * M[0] + S[1] * M[1] + S[2] * M[2])) / 2, clairLune = phi ** 1.6 * ss(-2, 12, hm);
  const bm = 4e-6 + .00012 / (E.vis / 1000); C.dome(S[2], bm, lut);
  const nuit = [2.2e-6, 3.4e-6, 6.2e-6].map((x) => x * (1 + 9 * clairLune)); let amb = [0, 0, 0], n = 0;
  for (let j = 0; j < C.LH; j++) { const e = (j / (C.LH - 1)) ** 2 * PI / 2, w = sin(e) * cos(e) * (j + .5); for (let i = 0; i < C.LW; i++) { const o = (j * C.LW + i) * 3; for (let k = 0; k < 3; k++) { lut[o + k] += nuit[k] * (1 + .8 * cos(e)); amb[k] += lut[o + k] * w; } n += w; } }
  amb = amb.map((x) => x / n); const T = C.transmis(10, S[2], bm).map((x) => x * C.E0 * ss(-1.2, .3, h));
  const couv = 1 - (1 - E.c0 * .95) * (1 - E.c1 * .8) * (1 - E.c2 * .25), tot = amb.map((x, i) => x + T[i] * max(S[2], 0) / PI), g = lum(tot);
  let gris = tot.map((x, i) => mix(x, g * [.93, 1, 1.1][i], .8) * mix(.8, .42, E.c0)); 
  const jour = h > 12 ? .62 : h > 0 ? mix(.42, .62, h / 12) : h > -6 ? mix(.2, .42, (h + 6) / 6) : h > -12 ? mix(.036, .2, (h + 12) / 6) : h > -18 ? mix(.012, .036, (h + 18) / 6) : .012;
  // l'œil s'adapte aussi à la partie du ciel qu'il regarde
  let vue = 0, nv = 0; const rel = Math.acos(clamp((S[0] * sin(CAP) + S[1] * cos(CAP)) / Math.hypot(S[0], S[1]), -1, 1));
  for (let j = 5; j < 27; j++) for (let a = -.5; a <= .5; a += .1) { const i = Math.round(Math.acos(cos(rel + a)) / PI * (C.LW - 1)), o = (j * C.LW + i) * 3; vue += lum([lut[o], lut[o + 1], lut[o + 2]]); nv++; }
  const D = max(jour, .012 + .022 * clairLune) * mix(1, .8, couv), ex = D / max(lum(amb.map((x, i) => mix(x, gris[i], couv))), mix(vue / nv, lum(gris), couv) * .8), X = (c) => c.map((v) => v * ex);
  let mx = .2; for (const v of lut) mx = max(mx, v * ex); mx = min(mx, 9); for (let i = 0; i < lut.length; i++) px8[i] = min(255, sqrt(lut[i] * ex / mx) * 255 + .5);
  gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, C.LW, C.LH, 0, gl.RGB, gl.UNSIGNED_BYTE, px8);
  gris = X(gris); amb = X(amb); const Sc = X(T), V = (k, v) => gl.uniform3f(u(k), ...v), nuitee = 1 - ss(-14, -5, h);
  V('uSun', S); V('uSunCol', Sc); V('uAmb', amb.map((x, i) => mix(x, gris[i] * 1.1, couv * .8))); V('uGrey', gris); V('uMoon', M);
  const ml = hm < -1 ? 0 : mix(.35, 1.5, nuitee) * ss(-1, 3, hm), ra = ss(0, 25, hm); V('uMoonCol', [ml, ml * mix(.72, .96, ra), ml * mix(.45, .88, ra)]);
  const q = clamp((E.clair - 2) / 16, 0, 1); V('uWater', [mix(.030, .008, q), mix(.062, .050, q), mix(.050, .082, q)]);
  gl.uniform1f(u('uSkyMax'), mx); gl.uniform1f(u('uNight'), nuitee * (1 - .6 * clairLune)); gl.uniformMatrix3fv(u('uStars'), false, C.etoiles(d, A.lat, A.lon));
  ciel = { h, S, M, hm, phi, jour: ss(-7, 4, h), ex };
}
const masque = (V) => { // nuages réellement devant l'astre
  const z = max(V[2], 0) + .045, x = V[0] / z, y = V[1] / z, c = (k, a, b, cov, s) => { const n = br(x * k + a, y * k + b, 0) * .6 + br((x * k + a) * 2.7 + .31, (y * k + b) * 2.7 + .31, 1) * .27 + .065, th = 1 - cov - .3 * s; return ss(th - s * .4, th + s, n) * ss(0, .06, cov); };
  return (1 - .97 * c(.17, der[0], der[1], E.c0, .26)) * (1 - .85 * c(.1, der[2], der[3], E.c1, .42)) * (1 - .3 * E.c2) * exp(-2200 / (E.vis * (max(V[2], 0) + .05))); };
const ride = [0, 0, 0, 0, 0, 0], der = [0, 0, 0, 0, 0, 0], gust = [0, 0, 0, 0]; let mouille = 0, eclair = 0, voitS = null, voitL = 1;

// ---------- Boucle ----------
let A, ech = num('ech') || 1, fixe = Q.has('ech'), larg = 0, haut = 0;
function taille() { const w = innerWidth, h = innerHeight, d = min(devicePixelRatio || 1, 1.5), k = min(1, 1440 / (max(w, h) * d)) * d * ech, W2 = max(2, Math.round(w * k)), H2 = max(2, Math.round(h * k)); if (cv.width !== W2 || cv.height !== H2) { cv.width = W2; cv.height = H2; } larg = W2; haut = H2; gl.viewport(0, 0, W2, H2); }
// cadrage, partagé entre le shader et le premier plan
// Calé sur la photo de référence : 27° de large, cap 239,4, horizon à 46 % du haut. Un écran plus large gagne de la mer à gauche.
function cadrage() { const tx = max(.24, .18 * larg / haut), ty = tx * haut / larg; return { tx, ty, yaw: num('cap') != null ? num('cap') * R : 239.4 * R - Math.atan(tx - .24), sh: ty * (num('bascule') ?? (larg < haut ? .10 : -.072)) }; }
let PLAGE, clePin = '';
function pin() { const k = cadrage(), f = 2048 / max(larg, haut), W = Math.round(larg * f), H = Math.round(haut * f), cle = [W, H, k.yaw, k.sh].join(); if (cle === clePin) return; clePin = cle;
  // de la photo (0..1 en x et y) à l'écran
  const S = W / 2 / k.tx * .48, photo = (x, y) => [(((x - .5) * .48 + Math.tan(239.4 * R - k.yaw)) / k.tx * .5 + .5) * W, (.5 - ((.464 - y) * .36 - k.sh) / k.ty * .5) * H];
  const { sol, feu } = premierPlan(W, H, photo, S);
  gl.activeTexture(gl.TEXTURE5); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sol); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.activeTexture(gl.TEXTURE6); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, feu); }
const style = peindre(gl, VERT, 2), rendre = () => { const k = cadrage(); style(P, opt.style(), larg, haut, tps, (.5 - k.sh / k.ty * .5) * haut); };
let avant = 0, tps = 0, suite = [];
function image(ts) {
  requestAnimationFrame(image); const ecart = ts - avant; if (ecart < 1000 / FPS - 3) return; avant = ts; const dt = min(ecart / 1000, .25); tps = (tps + dt) % 3600;
  if (ecart < 500 && !fixe) { suite.push(ecart); if (suite.length > 90) { const m = suite.sort((a, b) => a - b)[45]; suite = []; if (m > 1300 / FPS && ech > .4) { ech *= .85; taille(); } } }
  const t = heure(); lisser(temps(t), ecart / 1000); if (abs(t - tCiel) > 12000 || !ciel || dt >= .25) { lumiere(t); tCiel = t; }
  const { tx, ty, yaw, sh } = cadrage(), demi = Math.atan(tx); cadre = [yaw, demi];
  gl.uniform2f(u('uTan'), tx, ty); gl.uniform2f(u('uRes'), larg, haut); gl.uniform1f(u('uYaw'), yaw); gl.uniform1f(u('uShift'), sh); if (Q.get('pin') !== '0') pin(); else if (clePin !== 'sans') { clePin = 'sans'; for (const k of [5, 6]) { gl.activeTexture(gl.TEXTURE0 + k); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); } }
  souffle = (souffle + dt * (.5 + E.vent * .035)) % 628.3185; gl.uniform3f(u('uVent'), min(1, .04 + E.vent / 42), souffle, -sin(E.vdir * R - yaw)); gl.uniform1f(u('uAlt'), A.alt); gl.uniform1f(u('uTime'), tps);
  gl.uniform4f(u('uPanoR'), A.a0 * R, A.a1 * R, A.e0 * R, A.e1 * R); houle(dt);
  // ressac : son rythme et sa portée suivent la houle qui arrive vraiment à la plage
  const hp = Math.hypot(E.hs * max(.15, abri(E.hdir)), E.cs * max(.15, abri(E.cdir))); ressac = (ressac + dt / clamp(E.hper * 1.1, 4, 11)) % 64; gl.uniform4f(u('uShore'), ressac, clamp(.5 + 1.9 * hp, .5, 5), clamp(2.2 + 9 * hp, 2.5, 24), clamp((E.clair - 2) / 14, 0, 1));
  // le vent pousse nuages et risées
  const a = E.vdir * R, vx = sin(a) * E.vent * .5144, vy = cos(a) * E.vent * .5144, k = dt * vitesse ** .5; der[0] += vx * k * .17 / 1200; der[1] += vy * k * .17 / 1200; der[2] += vx * k * .1 / 2200; der[3] += vy * k * .1 / 2200; der[4] += vx * k * .05 / 4000; der[5] += vy * k * .11 / 4000;
  gust[0] += vx * dt * .0011 * .6; gust[1] += vy * dt * .0011 * .6; gust[2] += vx * dt * .013 * .05; gust[3] += vy * dt * .013 * .05; for (const x of [der, gust]) for (let i = 0; i < x.length; i++) x[i] %= 1000;
  const dv = Math.hypot(vx, vy) || 1, ax = vx / dv, ay = vy / dv, va = .35 + dv * .06; [[23, 1.5, 1, 0], [9.1, 1, .8, .6], [3.7, .7, .6, -.8]].forEach(([L, f, c, z], i) => { const X = ax * c - ay * z, Y = ax * z + ay * c; ride[2 * i] = (ride[2 * i] - X * va * f / L * dt) % 1; ride[2 * i + 1] = (ride[2 * i + 1] - Y * va * f / L * dt) % 1; });
  gl.uniform4f(u('uRide0'), ...ride.slice(0, 4)); gl.uniform4f(u('uRide1'), ride[4], ride[5], 0, 0); gl.uniform1f(u('uChop'), clamp(.12 + .045 * dv, 0, .75));
  gl.uniform4f(u('uDrift'), der[0] % 1, der[1] % 1, der[2] % 1, der[3] % 1); gl.uniform2f(u('uDriftH'), der[4] % 1, der[5] % 1); gl.uniform4f(u('uGust'), ...gust);
  const s = masque(ciel.S), l = masque(ciel.M), q = voitS == null ? 1 : 1 - exp(-dt / 1.5); voitS = mix(voitS ?? s, s, q); voitL = mix(voitL, l, q); gl.uniform1f(u('uSunSee'), voitS); gl.uniform1f(u('uMoonSee'), voitL * ciel.phi);
  gl.uniform3f(u('uCov'), E.c0, E.c1, E.c2); gl.uniform1f(u('uVis'), E.vis); gl.uniform2f(u('uShelter'), max(.25, abri(E.cdir)), max(.2, abri(E.hdir)));
  const v = E.vent * .5144; gl.uniform1f(u('uFoam'), clamp(3.84e-6 * v ** 3.41 * 2.2, 0, .2)); gl.uniform1f(u('uMicro'), .0012 + .0011 * v);
  const pl = ss(.05, 4, E.pluie); mouille = essai ? ss(.02, 1.5, E.pluie) : max(ss(.02, 1.5, E.pluie), mouille * exp(-dt / 700)); gl.uniform1f(u('uRain'), pl); gl.uniform1f(u('uWet'), mouille);
  if (E.orage && random() < dt / 25) eclair = 1; eclair *= exp(-dt * 7); gl.uniform1f(u('uFlash'), eclair * (random() * .5 + .5) * (E.orage ? 1 : 0));
  passants(dt, ciel.jour, yaw, demi); rendre(); compte++;
  if (opt.actif() && (compte < 12 || ts - tTexte > 900)) { tTexte = ts; // texte clair ou foncé selon ce qu'il y a derrière
    const z = opt.zone(), k = larg / innerWidth, p = new Uint8Array(4); let l = 0; for (let i = 0; i < 9; i++) { gl.readPixels(clamp((z.left + z.width * (i % 3 + .5) / 3) * k, 0, larg - 1) | 0, clamp(haut - (z.top + z.height * ((i / 3 | 0) + .5) / 3) * k, 0, haut - 1) | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); l += (p[0] * .299 + p[1] * .587 + p[2] * .114) / 2295; } opt.fonce(l); }
}
let tTexte = 0, ressac = 0, souffle = 0, compte = 0, cadre = [0, 1];
window.fenetre = () => ({ ...E, ciel, voitS, voitL, larg, haut, ech, compte, passants: place, mesure(n = 30) { const p = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); const a = performance.now(); for (let i = 0; i < n; i++) { rendre(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); } return (performance.now() - a) / n; }, meteo: !!W });
addEventListener('resize', taille);
// ---------- Mode debug : ?debug ou touche D ----------
let panneau = null;
const api = { Q, C, lieu: () => A, heure, etat: () => ({ ...E }), ciel: () => ciel, cadre: () => cadre, infos: () => ({ compte, larg, haut }), vitesse: () => vitesse,
  regler(k, v) { essai = true; v == null ? Q.delete(k) : Q.set(k, v); tCiel = -1e9; voitS = null; },
  aller(t, v = vitesse) { essai = true; baseSim = t; baseVrai = Date.now(); vitesse = v; tCiel = -1e9; voitS = null; },
  reel() { for (const k of [...Q.keys()]) if (k !== 'debug') Q.delete(k); vitesse = 1; baseSim = baseVrai = Date.now(); tCiel = -1e9; voitS = null; E = null; place[0] = place[1] = null; },
  fermer() { if (![...Q.keys()].some((k) => k !== 'debug') && vitesse === 1 && abs(heure() - Date.now()) < 2000) essai = false; },
  passe(nom) { const i = nom === 'goeland' ? 1 : 0; Q.delete('passe'); lancer(nom, i); place[i].az = cadre[0] - cadre[1] * .4; } };
const opt = options({ heure, mesures: (t) => ({ ...temps(t), air: lire(W?.w, 'temperature_2m', t, null), eau: lire(W?.m, 'sea_surface_temperature', t, null) }), hauteur: (t) => Math.asin(C.soleil(C.jours(t), TERRE[0], TERRE[1])[2]) / R }, STYLES);
const debug = async () => { if (!panneau) { panneau = (await import('./debug.js?v=50')).default(api); } else panneau.basculer(); };
addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'o' && !e.metaKey && !e.ctrlKey && !e.altKey && !/date|text/.test(e.target.type || '')) opt.basculer(); if (e.key === 'Escape' && opt.ouvert()) opt.basculer(); if (e.key.toLowerCase() === 'd' && !e.metaKey && !e.ctrlKey && !e.altKey && !/date|text/.test(e.target.type || '')) debug(); });
// plein écran au premier toucher, écran toujours allumé, rechargement chaque nuit si le réseau est là
const veille = () => navigator.wakeLock?.request('screen').catch(() => {}); veille(); document.addEventListener('visibilitychange', () => document.hidden || veille());
// double clic ou appui long : options ; triple clic : debug (le double attend 350 ms qu'un troisième clic arrive)
let appui = 0, clics = 0, dernier = null, attente = 0;
function compter(e) {
  clics = dernier && e.timeStamp - dernier.t < 350 && Math.hypot(e.clientX - dernier.x, e.clientY - dernier.y) < 40 ? clics + 1 : 1;
  dernier = { t: e.timeStamp, x: e.clientX, y: e.clientY }; clearTimeout(attente);
  if (clics === 2) attente = setTimeout(opt.basculer, 350); else if (clics === 3) { dernier = null; debug(); }
}
 for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => clearTimeout(appui)); addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('pointerdown', (e) => { veille(); clearTimeout(appui); if (e.target === cv && e.isPrimary && !e.button) compter(e); if (panneau?.ouvert() || opt.ouvert()) return; if (e.target === cv && clics === 1) appui = setTimeout(opt.basculer, 700); if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch?.(() => {}); });
setInterval(() => { const d = new Date(); if (Date.now() - depart > 72e5 && d.getHours() === 4) fetch('data/panorama.json', { cache: 'no-store' }).then((r) => r.ok && location.reload()).catch(() => {}); }, 6e5);
try {
  A = await (await fetch('data/panorama.json?v=20')).json(); expo = A.expo; const b = new Uint8Array(await (await fetch('data/panorama.bin?v=20')).arrayBuffer());
  gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, A.w, A.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, b);
  gl.activeTexture(gl.TEXTURE4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 256, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, PLAGE = new Uint8Array(await (await fetch('data/plage.bin?v=24')).arrayBuffer())); taille();
  if (!W) await Promise.race([new Promise((r) => { const i = setInterval(() => W && (clearInterval(i), r()), 100); }), new Promise((r) => setTimeout(r, 5000))]);
  requestAnimationFrame(image); if (Q.has('debug')) debug(); if (essai) cv.style.transition = 'none'; setTimeout(() => cv.classList.add('on'), 200);
} catch (e) { console.error(e); dire('La fenêtre n’a pas pu se charger.'); }
