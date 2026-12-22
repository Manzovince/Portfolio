// Le corps du gabian : vol plané, atterrissage, marche, nage. Il ne décide de rien : on lui passe des commandes (joueur ou vie.js).
import * as THREE from 'three';
import { height } from './scene.js?v=2';
import { waveJS } from './commun.js?v=2';
const HAIE = -.5;   // marque des haies : du feuillage, mais plein
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), vers = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), ecart = a => Math.atan2(Math.sin(a), Math.cos(a));

// cartes des volumes, île par île : le dessus des choses pleines (toits, murs, rochers) et les voûtes sous lesquelles on passe (pins, arches, auvents)
const PAS = .5, cartes = [];
export function releve(iles) {
  for (const I of iles) {
    const g = I.mesh.geometry.attributes, p = g.position.array, inf = g.aInf.array, c = I.foyers ? [-215, -205, 215, 70] : [I.x - I.r * 1.45, I.z - I.r * 1.45, I.x + I.r * 1.45, I.z + I.r * 1.45], NX = Math.ceil((c[2] - c[0]) / PAS), NZ = Math.ceil((c[3] - c[1]) / PAS);
    const C = { x: c[0], z: c[1], NX, NZ, plein: new Float32Array(NX * NZ).fill(-99), haut: new Float32Array(NX * NZ).fill(-99), bas: new Float32Array(NX * NZ).fill(999) }; cartes.push(C);
    for (let k = 0; k < p.length; k += 9) {
      const m = inf[k + 1]; if (inf[k + 2] === -.125 || m === 1 && inf[k + 2] !== -.25) continue; const voute = inf[k + 2] !== HAIE && (m === 5 || m === 7 || inf[k + 2] === -.25);
      const ax = (p[k] - C.x) / PAS, ay = p[k + 1], az = (p[k + 2] - C.z) / PAS, bx = (p[k + 3] - C.x) / PAS, by = p[k + 4], bz = (p[k + 5] - C.z) / PAS, cx = (p[k + 6] - C.x) / PAS, cy = p[k + 7], cz = (p[k + 8] - C.z) / PAS;
      const D = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(D) < 1e-6 || (!voute && Math.max(ay, by, cy) < 0)) continue;
      const i1 = Math.min(NX - 1, Math.floor(Math.max(ax, bx, cx))), j1 = Math.min(NZ - 1, Math.floor(Math.max(az, bz, cz)));
      for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz))); j <= j1; j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= i1; i++) {
        const u = ((bz - cz) * (i - cx) + (cx - bx) * (j - cz)) / D, v = ((cz - az) * (i - cx) + (ax - cx) * (j - cz)) / D; if (u < 0 || v < 0 || u + v > 1) continue;
        const y = u * ay + v * by + (1 - u - v) * cy, q = j * NX + i; if (voute) { if (y > C.haut[q]) C.haut[q] = y; if (y < C.bas[q]) C.bas[q] = y; } else if (y > C.plein[q]) C.plein[q] = y;
      }
    }
  }
}
const cellule = (x, z) => { for (const C of cartes) { const i = Math.round((x - C.x) / PAS), j = Math.round((z - C.z) / PAS); if (i >= 0 && j >= 0 && i < C.NX && j < C.NZ) return [C, j * C.NX + i]; } return null; };
// hauteur de ce qui porte en (x, z) pour quelqu'un qui est à la hauteur y
export function solide(x, z, y = 999) { const h = height(x, z), c = cellule(x, z); if (!c) return h; const s = Math.max(h, c[0].plein[c[1]]); return y > c[0].bas[c[1]] - .25 ? Math.max(s, c[0].haut[c[1]]) : s; }
export const plafond = (x, z) => { const c = cellule(x, z); return c ? c[0].bas[c[1]] : 999; };
export const degage = (a, b, n = 12) => { for (let i = 1; i < n; i++) { const k = i / n, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k; if (solide(x, z, y) > y + .1) return false; } return true; };

// une porte qui s'ouvre : on vide ce coin de la carte
export function ouvre(x0, z0, x1, z1, oui = true) { for (let x = x0; x <= x1; x += PAS / 2) for (let z = z0; z <= z1; z += PAS / 2) { const c = cellule(x, z); if (c) c[0].plein[c[1]] = oui ? -99 : height(x, z) + 3; } }
export const PATTES = .278 * 1.25;
export function creeVol(oiseau, ascendances, signale) {
  const p = new THREE.Vector3(), S = { p, cap: 0, tangage: 0, roulis: 0, v: 11, effort: 0, mode: 'vol', pres: 0, geste: null, depuis: 0, allure: 0 }; let regard = 0, visee = 0, pause = 0, phase = 0, pasPhase = 0, att = null, leve = 0, deploie = 1;
  S.place = (x, y, z, cap) => { p.set(x, y, z); S.cap = cap; S.mode = 'vol'; S.v = 11; S.tangage = S.roulis = 0; att = null; };
  const mode = m => { if (m === S.mode) return; const avant = S.mode; S.mode = m; S.depuis = 0; S.allure = 0; S.geste = null; signale(m, avant); };
  const envol = () => { mode('vol'); S.v = 6.8; S.tangage = .5; p.y += .2; S.pres = -.9; leve = .9; };
  // se poser précisément : une courbe douce de l'endroit où l'on est jusqu'au point choisi
  S.poseSur = (x, z, h) => { const y = solide(x, z, h), eau = y < .05, b = new THREE.Vector3(x, eau ? .1 : y + PATTES, z), d = p.distanceTo(b); if (d > 22 || p.y < b.y - 1.5) return false; const T = clamp(d / 6.5, .9, 3.4), a = p.clone(), va = new THREE.Vector3(Math.sin(S.cap) * Math.cos(S.tangage), Math.sin(S.tangage), Math.cos(S.cap) * Math.cos(S.tangage)).multiplyScalar(S.v * T), e = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize(), vb = new THREE.Vector3(e.x * 1.2, -1.1, e.z * 1.2).multiplyScalar(T); va.clampLength(0, d * 1.6);
    const f = k => { const q = k * k, c = q * k; return new THREE.Vector3().addScaledVector(a, 2 * c - 3 * q + 1).addScaledVector(va, c - 2 * q + k).addScaledVector(b, 3 * q - 2 * c).addScaledVector(vb, c - q); };
    for (let i = 1; i < 16; i++) { const q = f(i / 18); if (Math.max(solide(q.x, q.z, q.y), 0) > q.y) return false; } att = { f, T, k: 0, eau }; mode('atterrit'); return true; };
  S.avance = (t, dt, c) => { const n = Math.max(1, Math.ceil(dt / .02)); for (let i = 0; i < n; i++) pas(t, dt / n, c); montre(t, dt); };
  function pas(t, dt, c) {
    S.depuis += dt; leve = Math.max(0, leve - dt);
    if (S.mode === 'atterrit') {
      att.k = Math.min(1, att.k + dt / att.T); const q = att.f(att.k), dx = q.x - p.x, dz = q.z - p.z; if (Math.hypot(dx, dz) > 1e-4) S.cap += ecart(Math.atan2(dx, dz) - S.cap) * (1 - Math.exp(-9 * dt)); S.v = q.distanceTo(p) / dt; S.tangage = vers(S.tangage, att.k > .55 ? .55 : (q.y - p.y) / Math.max(.05, q.distanceTo(p)) * .6, 5, dt); S.roulis = vers(S.roulis, 0, 4, dt); S.effort = vers(S.effort, att.k > .5 ? 1.1 : .2, 6, dt); p.copy(q);
      if (c.bat) { att = null; mode('vol'); S.v = 8; S.tangage = .4; return; } if (att.k >= 1) { const e = att.eau; att = null; mode(e ? 'eau' : 'sol'); } return;
    }
    if (S.mode === 'sol' || S.mode === 'eau') {
      S.v = 0; S.roulis = vers(S.roulis, 0, 6, dt); S.tangage = vers(S.tangage, 0, 6, dt); S.effort = 0; const nage = S.mode === 'eau', but = (c.marche || 0) * (nage ? 1.1 : 1.75); S.allure = vers(S.allure, but, but ? 5 : 8, dt);
      if (c.marche && c.cap !== undefined) S.cap += ecart(c.cap - S.cap) * (1 - Math.exp(-(nage ? 2.5 : 7) * dt));
      if (c.bat && S.depuis > .25) return envol();
      if (S.allure > .02) {
        const d = S.allure * dt, pied = p.y - PATTES, tente = a => { const x = p.x + Math.sin(S.cap + a) * d, z = p.z + Math.cos(S.cap + a) * d, h = solide(x + Math.sin(S.cap + a) * .12, z + Math.cos(S.cap + a) * .12, pied + .6), ok = nage ? h < .25 : h - pied < .5; if (ok) { p.x = x; p.z = z; } return ok; }; S.bute = !tente(0); if (S.bute) tente(.9) || tente(-.9);
      }
      const h = solide(p.x, p.z, p.y + .3), eau = waveJS(p.x, p.z, t) * .75;
      if (nage) { p.x += Math.sin(t * .3) * .04 * dt; p.y = vers(p.y, eau + .07, 12, dt); if (h > -.02) mode('sol'); }
      else if (h < -.12) mode('eau'); else if (p.y - PATTES - h > .75) { envol(); S.v = 6; S.tangage = -.1; p.y -= .2; } else p.y = vers(p.y, h + PATTES, 16, dt);
      return;
    }
    let vire = c.x || 0, monte = c.y || 0; const dx = -p.x, dz = 35 - p.z, loin = ((dx / 1.17) ** 4 + (dz / 1.3) ** 4) ** .25;
    if (loin > 470) { const e = ecart(Math.atan2(dx, dz) - S.cap), k = clamp((loin - 470) / 40, 0, 1); vire = vire * (1 - k) - clamp(e * 1.5, -1, 1) * k; } if (p.y > 110) monte = Math.min(monte, (125 - p.y) / 15);
    const dessous = Math.max(solide(p.x, p.z, p.y), 0), marge = p.y - dessous, bas = marge < 4 && monte < -.2;
    S.roulis = vers(S.roulis, vire * .95, 3.6, dt); S.cap -= Math.sin(S.roulis) * 1.55 * dt * clamp(13 / S.v, .7, 1.3);
    let cible = monte > 0 ? monte * .55 : monte * .85; if (!monte) cible = -.02; if (bas) cible = Math.max(cible, -.12 - marge * .13); if (leve > 0) cible = Math.max(cible, .3); S.tangage = vers(S.tangage, cible, 3, dt);
    const s = Math.sin(S.tangage), besoin = clamp((11 - S.v) * .4, 0, .5) + Math.max(0, monte) * .75 + (c.bat ? 1 : 0) + (leve > 0 ? .7 : 0); S.effort = vers(S.effort, bas ? .7 : Math.min(besoin, 1.4), 5, dt);
    S.v += (-8.5 * s + (bas ? 0 : S.effort * 7) - .012 * S.v * S.v - (bas ? (S.v - 5.5) * 1.1 : 0)) * dt; S.v = clamp(S.v, 5, 27);
    // les ascendances : l'air chaud qui monte au-dessus des îles
    S.porte = 0; for (const [ax, az, r, f = 3.4, haut = 78] of ascendances) { const d = Math.hypot(p.x - ax, p.z - az); if (d < r && p.y < haut && plafond(p.x, p.z) > 900) S.porte = Math.max(S.porte, (1 - (d / r) ** 2) * f * (f > 4 ? clamp((p.y - 1) / 14, 0, 1) * clamp((haut - p.y) / 10, 0, 1) : 1)); }
    const co = Math.cos(S.tangage), nx = p.x + Math.sin(S.cap) * co * S.v * dt, nz = p.z + Math.cos(S.cap) * co * S.v * dt, y0 = p.y; p.y += (s * S.v + S.porte) * dt; const toit = plafond(p.x, p.z); if (y0 <= toit - .25 && p.y > toit - .3 && solide(p.x, p.z, y0) < y0) { p.y = Math.max(y0 - .02, toit - .3); S.tangage = Math.min(S.tangage, -.03); }
    // un mur devant : on glisse le long, du côté le plus dégagé, et on garde ce côté tant qu'on y touche (sinon, dans un angle, il hésite sans fin)
    S.longe = (S.longe || 0) - dt;
    const sx = Math.sin(S.cap), sz = Math.cos(S.cap), mur = (x, z) => solide(x, z, p.y) > p.y + .25;
    if (solide(nx + sx * .9, nz + sz * .9, p.y) > p.y + .9 || mur(nx, nz)) {
      const cote = a => solide(p.x + Math.sin(S.cap + a) * 3, p.z + Math.cos(S.cap + a) * 3, p.y); if (!(S.longe > 0)) S.bord = cote(.9) < cote(-.9) ? 1 : -1; S.longe = .7; S.cap += S.bord * 3.4 * dt; S.v = Math.max(6, S.v - 14 * dt); if ((plafond(p.x, p.z) > 900 || y0 > plafond(p.x, p.z) || solide(nx + sx * .9, nz + sz * .9, p.y) < p.y + 1.5) && (p.y + 3.5 * dt < plafond(p.x, p.z) - .3 || y0 > plafond(p.x, p.z))) p.y += 3.5 * dt;   // sous une voûte, on n'escalade pas les murs
      if (!mur(nx, nz)) { p.x = nx; p.z = nz; } else if (!mur(nx, p.z)) p.x = nx; else if (!mur(p.x, nz)) p.z = nz;
    } else { p.x = nx; p.z = nz; }
    const s2 = solide(p.x, p.z, p.y), plancher = Math.max(s2, waveJS(p.x, p.z, t)) + .4;
    if (p.y < plancher) { p.y = Math.min(plancher, p.y + 12 * dt); if (s2 <= p.y + .1) S.tangage = Math.max(S.tangage, -.02); }
    S.pres = S.pres < 0 ? Math.min(0, S.pres + dt) : p.y < plancher + .25 && monte < -.2 ? S.pres + dt : 0; if (S.pres > .2 && S.v < 9.5 && (s2 < 0 || p.y - s2 < .9)) mode(s2 < -.05 ? 'eau' : 'sol');
  }
  function montre(t, dt) {
    const o = oiseau, au = S.mode === 'sol' || S.mode === 'eau', nage = S.mode === 'eau', e = clamp(S.effort, 0, 1.2), g = S.geste; phase += dt * (7 + 7 * e); deploie = vers(deploie, au ? 0 : 1, 12, dt); const ouvert = deploie > .35 || (g?.nom === 'etire');
    o.position.copy(p); if (!au) o.position.y += Math.sin(phase + 2.2) * -.05 * e; else if (nage) o.position.y += Math.sin(t * 1.3) * .015; pasPhase += S.allure * dt * 9.2;
    const m = clamp(S.allure / 1.2, 0, 1), pic = g?.nom === 'pique' ? Math.max(0, Math.sin(clamp(g.k, 0, 1) * Math.PI * 3)) * .9 : 0, cri = g?.nom === 'crie' ? Math.sin(clamp(g.k, 0, 1) * Math.PI) : 0, lisse = g?.nom === 'lisse' ? Math.sin(clamp(g.k, 0, 1) * Math.PI) : 0; if (g) { g.k += dt / g.T; if (g.k >= 1) S.geste = null; }
    o.rotation.set(au ? (nage ? 0 : -.13 + .05 * m) + pic * .75 - cri * .2 : -S.tangage * .85, S.cap, S.roulis + (au && !nage ? Math.sin(pasPhase) * .028 * m : 0)); if (au && !nage) o.position.y += (Math.abs(Math.cos(pasPhase)) * .010 - .004) * m + Math.sin(t * 1.7) * .0025 * (1 - m);
    const amp = clamp(e * 1.5, 0, 1), b = Math.sin(phase) * amp, r = Math.sin(phase - 1.1) * amp, pique = clamp(-S.tangage * 1.6 - .25, 0, 1), pli = 1 - deploie;
    for (const { s, epaule, main } of o.ailes) { epaule.visible = ouvert; for (const a of [epaule, main]) a.children.forEach(q => { if (q.isMesh) q.visible = ouvert; }); if (g?.nom === 'etire' && au) { const k = Math.sin(clamp(g.k, 0, 1) * Math.PI); epaule.rotation.set(0, s * (1 - k) * .9, s * (.3 + k * .5)); main.rotation.set(0, s * (1 - k) * 1.4, s * -.1); } else { epaule.rotation.set(0, s * (pique * -.25 - pli * .3), s * (.22 + b * .62 - pique * .1 + pli * .6) + S.roulis * -.09); main.rotation.set(0, s * (pique * .85 + pli * 1.5), s * (-.25 + r * .5 + Math.sin(t * 1.7 + s) * .02)); } }
    o.repliees.visible = !ouvert; o.queue.scale.set(au ? .42 : 1 + Math.abs(S.roulis) * .15 + (S.mode === 'atterrit' ? .35 : 0), 1, 1); o.cou.visible = au; o.nuque.visible = !au;
    o.pattes.forEach((q, i) => { const f = pasPhase + i * Math.PI; q.cuisse.visible = !nage; q.cuisse.children.forEach(a => { if (a.isMesh) a.visible = !nage; }); q.tarse.children.forEach(a => a.visible = !nage); if (au) { const lever = Math.max(0, Math.cos(f)); q.cuisse.rotation.x = .13 - .05 * m - pic * .75 + cri * .2 + (Math.sin(f) * -.56 - lever * .12) * m; q.tarse.rotation.x = lever ** 1.4 * .95 * m; } else { const a = S.mode === 'atterrit' ? 1 - clamp((S.effort - .4) * 1.6, 0, 1) : leve > 0 ? .3 : 1; q.cuisse.rotation.x = vers(q.cuisse.rotation.x, 1.5 * a - .3 * (1 - a), 6, dt); q.tarse.rotation.x = vers(q.tarse.rotation.x, 0, 6, dt); } });
    const T = o.tete; if (au) { // la tête reste presque immobile en marchant ; à l'arrêt, il regarde par à-coups, comme un oiseau
      pause -= dt; if (pause < 0) { pause = .9 + Math.random() * 3; visee = Math.random() < .35 ? 0 : (Math.random() * 2 - 1) * 1.05; } regard = vers(regard, m > .15 ? 0 : visee, 9, dt); const hoche = Math.sin(pasPhase * 2) * .006 * m, reg = regard; T.position.set(0, .225 - pic * .05 + cri * .03, .305 + hoche + pic * .06); T.rotation.set(pic * .5 - cri * .75 + .1, reg * (1 - lisse) * (1 - pic) + lisse * 2.5, lisse * .3 - (nage ? 0 : Math.sin(pasPhase) * .028 * m)); } else { T.position.set(0, .05, .365); T.rotation.set(S.tangage * .5, -S.roulis * .35, -S.roulis * .5); }
    S.pasPhase = pasPhase;
  }
  return S;
}
