import * as P from './phys.js?v=1';
import * as VUE from './view.js?v=1';
import * as M from './motion.js?v=1';
import * as SON from './audio.js?v=1';
import { lire } from './geo.js?v=1';
import { valeur } from './faces.js?v=1';
import { MAX, E, sauve, ecrit, type, valide } from './store.js?v=1';
import { PAR_ID as STY } from './styles.js?v=1';
import { PAR_ID as TAB, couleurDe } from './tables.js?v=1';
import * as UI from './ui.js?v=1';

const $ = s => document.querySelector(s), toile = $('#table');
const des = []; // dés sur la table
let T = TAB.feutre, sale = 3, ppcm = 60, lancer = false;


// ————— Dés
const tailleK = () => { // réduit les dés quand la table se remplit
  const { W, H } = VUE.dims(), aire = (W / ppcm) * (H / ppcm); let s = 0;
  for (const d of des) { const r = VUE.geoDe(type(d.t).n, d.s).rayon; s += Math.PI * r * r; }
  return E.reg.taille * Math.min(1, Math.sqrt(.27 * aire / Math.max(.1, s) / (E.reg.taille ** 2)) * 1);
};
const props = d => { const S = STY[d.s]; return { geo: VUE.geoDe(type(d.t).n, d.s), k: d.k0, dens: S.dens || 1, rest: S.rest ?? .38, fric: S.fric ?? .4 }; };
function habille(d) {
  if (d.mesh) VUE.cache(d.mesh);
  d.mesh = VUE.creeMesh(type(d.t), d.s, d.c, d.k0); VUE.montre(d.mesh); VUE.anneau(d.mesh, d.garde, d.geo?.rayon * d.k0); sale = 3;
}
function dimensionne() { // applique la taille commune à tous
  const k = Math.round(tailleK() * 40) / 40;
  for (const d of des) if (d.k0 !== k || !d.body) { d.k0 = k; if (d.body) { P.forme(d, props(d)); habille(d); } }
  return k;
}
function pose(d, pos) { des.push(d); d.k0 = null; dimensionne(); d.k0 = d.k0 ?? tailleK(); if (d.garde) d.garde = false; P.ajoute(d, { ...props(d), pos }); habille(d); }
const garde = () => { E.des = des.map(({ t, s, c }) => ({ t, s, c })); sauve(); };

const jeu = {
  des, get table() { return T; },
  ajoute(t, s = E.sty[0], c = E.sty[1]) { if (des.length >= MAX) return null; const d = { t, s, c }; pose(d); P.etat.roule = true; lancer = false; garde(); UI.maj(); return d; },
  retire(d) { const i = des.indexOf(d); if (i < 0) return; des.splice(i, 1); P.retire(d); VUE.cache(d.mesh); dimensionne(); garde(); resultat(false); UI.maj(); sale = 3; },
  vide() { while (des.length) { const d = des.pop(); P.retire(d); VUE.cache(d.mesh); } garde(); resultat(false); UI.maj(); sale = 3; },
  style(cibles, s, c) { E.sty = [s, c]; for (const d of cibles) { d.s = s; d.c = c; P.forme(d, props(d)); habille(d); } dimensionne(); if (cibles.length) P.etat.roule = P.etat.roule || false; garde(); },
  rafraichit(id) { for (const d of des) if (d.t === id) { P.forme(d, props(d)); habille(d); } dimensionne(); resultat(false); garde(); },
  change(id, coul) { E.table = [id, coul]; T = VUE.changeTable(id, coul); P.matiere({ fric: T.fric, rest: T.rest, grav: T.legere || 1 }); UI.couleurs(T, couleurDe(T, coul)); sauve(); sale = 3; },
  garde(d, on = !d.garde) { P.garde(d, on); VUE.anneau(d.mesh, on, d.rayon); SON.tic(on ? 1.4 : 1); sale = 3; },
  relance(d) { if (d.garde) jeu.garde(d, false); const a = Math.random() * 6.28; P.lance(d, Math.cos(a) * 90, Math.sin(a) * 90, 2.6); lancer = true; },
  secoue() { if (des.some(d => !d.garde)) { M.simule(); lancer = true; } },
  charge(j) { while (des.length) { const d = des.pop(); P.retire(d); VUE.cache(d.mesh); } jeu.change(...j.table); for (const x of j.des.filter(valide)) pose({ t: x.t, s: x.s, c: x.c }); if (j.des[0]) E.sty = [j.des[0].s, j.des[0].c]; P.etat.roule = true; lancer = true; garde(); UI.maj(); },
  taille() { dimensionne(); sauve(); sale = 3; },
};

// ————— Résultat
function lecture() { return des.map(d => { const l = lire(d.geo, d.body.rotation()), f = type(d.t).faces[l.value]; return { d, f, v: valeur(f), garde: !!d.garde }; }); }
function resultat(note) {
  const r = lecture(), n = r.filter(x => x.v !== null), som = n.length ? n.reduce((s, x) => s + x.v, 0) : null;
  if (note && r.length) { E.histo.unshift({ t: Date.now(), f: r.map(x => ({ ...x.f, g: x.garde ? 1 : 0 })), s: som }); E.histo.length = Math.min(E.histo.length, 80); sauve(); }
  UI.total(r, som);
}
P.surRepos(() => { resultat(lancer); lancer = false; UI.maj('histo'); });
P.surChoc(({ d, autre, force, dir, p }) => {
  SON.choc(STY[d.s].son, T.son, force, d.rayon, !!autre);
  if (force > 110 && navigator.vibrate && P.etat.roule && M.capteurs.etat === 'ok') navigator.vibrate(6);
  for (const q of [d, autre]) if (q && STY[q.s].mou) { const k = q.body.rotation(); q.axe = new VUE.THREE.Vector3(dir.x, dir.y, dir.z).normalize().applyQuaternion(new VUE.THREE.Quaternion(k.x, k.y, k.z, k.w).invert()); q.sv = (q.sv || 0) - Math.min(9, force * .06); }
  if (T.eau && !autre && p.z < d.h * 1.9) VUE.ride(p.x, p.y, Math.min(1, force / 130));
});

// ————— Doigts
const doigts = new Map();
const monde = (e, z = 0) => { const { W, H, D } = VUE.dims(), k = (D - z) / D / ppcm; return { x: (e.clientX - W / 2) * k, y: (H / 2 - e.clientY) * k }; };
const sous = e => { let m = null, b = 1e9; const { W, H, D } = VUE.dims(); for (const d of des) { const p = d.body.translation(), k = D / (D - p.z) * ppcm, r = Math.hypot(W / 2 + p.x * k - e.clientX, H / 2 - p.y * k - e.clientY), lim = Math.max(26, d.rayon * k * .95); if (r < lim && r < b) { b = r; m = d; } } return m; };
toile.addEventListener('pointerdown', e => {
  lache(e.pointerId); // un appui précédent dont le relâchement s'est perdu
  SON.reveille(); UI.fermeMenu(); if (UI.ouverte()) { UI.ferme(); if (!sous(e)) return; }
  try { toile.setPointerCapture(e.pointerId); } catch { }
  const d = sous(e), q = { d: d && !d.tenu ? d : null, x0: e.clientX, y0: e.clientY, t0: performance.now(), pts: [[e.clientX, e.clientY, performance.now()]], bouge: false };
  if (q.d) q.long = setTimeout(() => { if (!q.bouge && doigts.get(e.pointerId) === q) { q.fini = true; relache(q); UI.menu(q.d, e.clientX, e.clientY); } }, 480);
  doigts.set(e.pointerId, q);
});
toile.addEventListener('pointermove', e => {
  const q = doigts.get(e.pointerId); if (!q || q.fini) return;
  if (e.pointerType === 'mouse' && !e.buttons) return lache(e.pointerId); // bouton relâché hors de la page
  q.pts.push([e.clientX, e.clientY, performance.now()]); if (q.pts.length > 12) q.pts.shift();
  if (!q.bouge && Math.hypot(e.clientX - q.x0, e.clientY - q.y0) > 7) { q.bouge = true; clearTimeout(q.long); if (q.d && !q.d.garde) { toile.classList.add('tient'); q.tire = true; } }
  if (q.tire) { q.d.tenu = monde(e, P.TIENT); q.d.body.wakeUp(); }
});
const vitesse = q => { const n = performance.now(), a = q.pts.find(p => n - p[2] < 90) || q.pts[q.pts.length - 1], b = q.pts[q.pts.length - 1], dt = Math.max(16, b[2] - a[2]) / 1000; return n - b[2] > 90 ? [0, 0] : [(b[0] - a[0]) / dt / ppcm, -(b[1] - a[1]) / dt / ppcm]; };
const borne = (x, y, m) => { const s = Math.hypot(x, y); return s > m ? [x * m / s, y * m / s] : [x, y]; };
function relache(q) { if (q.d) q.d.tenu = null; toile.classList.remove('tient'); }
// Repose sans lancer : le relâchement peut se perdre (fenêtre quittée, geste interrompu), le dé ne doit jamais rester en l'air
function lache(id) { const q = doigts.get(id); if (!q) return; doigts.delete(id); clearTimeout(q.long); if (q.tire && !q.fini) { relache(q); P.etat.roule = true; q.d.body.wakeUp(); } }
const lacheTout = () => { for (const id of [...doigts.keys()]) lache(id); };
function fin(e) {
  const q = doigts.get(e.pointerId); if (!q) return; doigts.delete(e.pointerId); clearTimeout(q.long); if (q.fini) return;
  const [vx, vy] = borne(...vitesse(q).map(v => v * 1.7), 230), s = Math.hypot(vx, vy);
  if (q.tire) { relache(q); if (s > 22) { P.lance(q.d, vx, vy); lancer = true; } else { P.etat.roule = true; lancer = lancer || false; } }
  else if (!q.bouge && q.d && e.type === 'pointerup') jeu.garde(q.d);
  else if (q.bouge && !q.d && s > 35) { P.lanceTous(vx, vy); lancer = true; }
}
toile.addEventListener('pointerup', fin); toile.addEventListener('pointercancel', fin);
toile.addEventListener('lostpointercapture', e => lache(e.pointerId));
for (const n of ['blur', 'pagehide']) addEventListener(n, lacheTout);
document.addEventListener('visibilitychange', () => { if (document.hidden) lacheTout(); });
for (const n of ['touchend', 'touchcancel']) addEventListener(n, e => { if (!e.touches.length) setTimeout(lacheTout); });
addEventListener('keydown', e => { if (e.code === 'Space' && !/INPUT|BUTTON/.test(document.activeElement?.tagName)) { e.preventDefault(); SON.reveille(); jeu.secoue(); } if (e.code === 'Escape') { UI.fermeMenu(); UI.ferme(); } });

// ————— Capteurs : l'iPhone exige un geste avant de donner l'accès
const geste = async () => { SON.reveille(); if (M.capteurs.etat === 'a-demander') { await M.demande(); UI.indice(); } };
addEventListener('touchend', geste); addEventListener('click', geste);
addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());

// ————— Cadre et boucle
let bas = 60;
function cadre() {
  const w = innerWidth, h = innerHeight, cs = getComputedStyle(document.documentElement), pxVar = v => { const e = document.createElement('i'); e.style.cssText = `position:fixed;height:${v}`; document.body.append(e); const r = e.offsetHeight; e.remove(); return r; };
  ppcm = 60 * Math.min(1.75, Math.max(1, Math.min(w, h) / 430)); bas = $('#barre').offsetHeight;
  const haut = pxVar('env(safe-area-inset-top, 0px)') * .8;
  VUE.cadreVisible(haut / ppcm, bas / ppcm);
  VUE.taille(w, h, Math.min(devicePixelRatio || 1, 2.5), ppcm);
  P.cadre({ x0: -w / 2 / ppcm, x1: w / 2 / ppcm, y0: -h / 2 / ppcm + bas / ppcm, y1: h / 2 / ppcm - haut / ppcm }, VUE.dims().D);
  jeu.change(...E.table); if (des.length) { for (const d of des) habille(d); dimensionne(); } sale = 3;
}
let av = 0, temps = 0, vue1 = false;
function image(t) {
  requestAnimationFrame(image);
  const dt = Math.min(.05, (t - av) / 1000 || .016); av = t; if (document.hidden) return; temps += dt;
  M.capteurs.gain = E.reg.force;
  const a = M.acceleration(dt), fort = Math.hypot(a.x, a.y, a.z);
  if (fort > 900 && des.some(d => !d.garde)) { if (!lancer) UI.secoue(); lancer = true; }
  let vif = P.pas(dt, a);
  UI.roule(P.etat.roule);
  for (const d of des) {
    const p = d.body.translation(), q = d.body.rotation(); d.mesh.position.set(p.x, p.y, p.z); d.mesh.quaternion.set(q.x, q.y, q.z, q.w);
    if (STY[d.s].mou) { d.sx = d.sx || 0; d.sv = ((d.sv || 0) - d.sx * 900 * dt) * Math.exp(-7 * dt); d.sx = Math.max(-.32, Math.min(.32, d.sx + d.sv * dt)); if (d.axe) d.mesh.userData.M.userData.u.uW.value.set(d.axe.x, d.axe.y, d.axe.z, d.sx); if (Math.abs(d.sx) > .002 || Math.abs(d.sv) > .02) vif = true; }
    if (T.trace && p.z < d.h * 1.25) { const m = d.marque; if (!m || Math.hypot(m.x - p.x, m.y - p.y) > .06 || m.z - p.z > .02) { VUE.traces.marque(p.x, p.y, Math.min(d.h, d.rayon * .8), Math.max(0, 1 - (p.z - d.h) / d.h * 3)); d.marque = { x: p.x, y: p.y, z: p.z }; } }
  }
  if (T.trace && fort > 1500) VUE.traces.estompe(.05);
  const travaux = UI.travaille();
  if (vif || travaux || sale > 0 || T.anime) { if (sale > 0) sale--; VUE.dessine(temps, des.map(d => d.mesh)); }
  if (!vue1) { vue1 = true; $('#attente').classList.add('fini'); setTimeout(() => $('#attente').remove(), 400); }
}

(async () => {
  await P.init(); VUE.init(toile); M.prepare(); UI.init(jeu);
  cadre(); let tr = 0; addEventListener('resize', () => { clearTimeout(tr); tr = setTimeout(cadre, 120); });
  toile.addEventListener('webglcontextlost', e => { e.preventDefault(); ecrit(); location.reload(); });
  for (const x of E.des) pose({ ...x }); P.etat.roule = true;
  requestAnimationFrame(image); UI.indice();
  window.__cornet = { jeu, P, VUE, M, E, lecture, UI };
})().catch(e => { $('#attente').textContent = 'Chargement impossible'; console.error(e); });
