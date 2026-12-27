// Monde physique (Rapier). Unité : le centimètre. z = vers l'œil. La table est l'écran, à l'échelle réelle.
import RAPIER from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.12.0/rapier.es.js';
import { lire } from './geo.js?v=2';

const G = 620, DT = 1 / 240, PLAFOND = 5.2;
export const TIENT = 2.3; // hauteur d'un dé tenu au doigt
let R, world, queue, fixes = [], acc = 0;
export const des = new Set();
const parHandle = new Map();
export const etat = { roule: false, calme: 0, bascules: 0, portes: 0, forces: 0 };
let mat = { fric: .45, rest: .35, grav: 1 }, bornes = null;
let onRest = () => {}, onChoc = () => {};
export const surRepos = f => { onRest = f; }, surChoc = f => { onChoc = f; };

export async function init() {
  await RAPIER.init(); R = RAPIER;
  world = new R.World({ x: 0, y: 0, z: -G }); world.timestep = DT;
  queue = new R.EventQueue(true);
}
const quatZ = n => { // rotation qui amène +z sur n
  const w = 1 + n[2]; if (w < 1e-6) return { x: 1, y: 0, z: 0, w: 0 };
  const l = Math.hypot(-n[1], n[0], w); return { x: -n[1] / l, y: n[0] / l, z: 0, w: w / l };
};
/** Les parois suivent la pyramide de vision : un dé ne sort jamais de l'écran, même en l'air. */
export function cadre(b, D) {
  bornes = { ...b, D };
  for (const c of fixes) world.removeCollider(c, false);
  fixes = [];
  const T = 12, mur = (p, n) => {
    const q = quatZ(n);
    const c = world.createCollider(R.ColliderDesc.cuboid(70, 70, T).setTranslation(p[0] - n[0] * T, p[1] - n[1] * T, p[2] - n[2] * T).setRotation(q).setFriction(mat.fric).setRestitution(mat.rest).setFrictionCombineRule(R.CoefficientCombineRule.Average));
    fixes.push(c); return c;
  };
  const N = (a, b, c) => { const l = Math.hypot(a, b, c); return [a / l, b / l, c / l]; };
  mur([0, 0, 0], [0, 0, 1]).sol = true;
  mur([0, 0, PLAFOND], [0, 0, -1]);
  mur([b.x1, 0, 0], N(-D, 0, -b.x1)); mur([b.x0, 0, 0], N(D, 0, b.x0));
  mur([0, b.y1, 0], N(0, -D, -b.y1)); mur([0, b.y0, 0], N(0, D, b.y0));
  for (const d of des) {
    const p = d.body.translation(), m = d.rayon * .8;
    const x = Math.max(b.x0 + m, Math.min(b.x1 - m, p.x)), y = Math.max(b.y0 + m, Math.min(b.y1 - m, p.y));
    if (x !== p.x || y !== p.y) { d.body.setTranslation({ x, y, z: p.z + .05 }, true); d.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
  }
}
export function matiere(m) { mat = m; for (const c of fixes) { c.setFriction(m.fric); c.setRestitution(m.rest); } }

export function ajoute(d, { geo, k, dens = 1, rest = .35, fric = .4, pos, rot }) {
  const b = bornes, a = pos || { x: b.x0 + (b.x1 - b.x0) * (.2 + .6 * Math.random()), y: b.y0 + (b.y1 - b.y0) * (.25 + .5 * Math.random()), z: 2.6 };
  const q = rot || quatAlea();
  d.body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(a.x, a.y, a.z).setRotation(q).setCcdEnabled(true).setLinearDamping(.25));
  d.prev = { x: 0, y: 0, z: 0 }; d.repos = 0; d.gene = 0; d.guide = null;
  des.add(d); forme(d, { geo, k, dens, rest, fric });
  if (!pos) d.body.setAngvel({ x: alea(14), y: alea(14), z: alea(6) }, true);
}
export function forme(d, { geo, k, dens = 1, rest = .35, fric = .4 }) {
  if (d.col) { parHandle.delete(d.col.handle); world.removeCollider(d.col, true); }
  const pts = geo.hull.map(v => v * k);
  d.guide = null; d.fric = fric; d.rest = rest; d.geo = geo; d.k = k; d.rayon = geo.rayon * k; d.h = geo.hauteur * k;
  // pièce : l'enveloppe fine tremble au contact, un cylindre est stable
  const desc = geo.n === 2 ? R.ColliderDesc.roundCylinder(d.h - .03 * k, geo.rayon * k - .03 * k, .03 * k).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }) : R.ColliderDesc.convexHull(pts);
  d.col = world.createCollider(desc.setDensity(dens).setRestitution(rest).setFriction(fric)
    .setFrictionCombineRule(R.CoefficientCombineRule.Average).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), d.body);
  // les dés presque ronds rouleraient sans fin : on les freine davantage
  d.plat = geo.n === 2; d.body.setAngularDamping(d.plat ? 1.8 : geo.slots.length > 16 ? 1.1 : .35);
  parHandle.set(d.col.handle, d); d.body.wakeUp();
}
export function retire(d) { parHandle.delete(d.col.handle); world.removeRigidBody(d.body); des.delete(d); for (const e of des) e.body.wakeUp(); }
export function garde(d, on) { libere(d); d.garde = on; d.body.setBodyType(on ? R.RigidBodyType.Fixed : R.RigidBodyType.Dynamic, true); d.repos = 0; }

const alea = a => (Math.random() * 2 - 1) * a;
export function quatAlea() {
  const u = Math.random(), v = Math.random() * 6.2832, w = Math.random() * 6.2832, a = Math.sqrt(1 - u), b = Math.sqrt(u);
  return { x: a * Math.sin(v), y: a * Math.cos(v), z: b * Math.sin(w), w: b * Math.cos(w) };
}
export function lance(d, vx, vy, force = 1) {
  if (d.garde) return;
  libere(d);
  const sp = Math.hypot(vx, vy), w = sp / Math.max(.5, d.h) * .8;
  d.body.setLinvel({ x: vx, y: vy, z: 40 * force + Math.random() * 40 }, true);
  d.body.setAngvel({ x: -vy / (sp || 1) * w + alea(12), y: vx / (sp || 1) * w + alea(12), z: alea(9) }, true);
  d.repos = 0; etat.roule = true;
}
export function lanceTous(vx, vy) { for (const d of des) if (!d.tenu) lance(d, vx * (.8 + Math.random() * .4) + alea(20), vy * (.8 + Math.random() * .4) + alea(20), 1.6); }

/** a : accélération ressentie (cm/s²) dans le repère de l'écran, déjà filtrée. */
export function pas(dt, a) {
  acc = Math.min(acc + dt, .05);
  const fort = Math.hypot(a.x, a.y, a.z), secoue = fort > 500;
  world.gravity.x = a.x; world.gravity.y = a.y; world.gravity.z = -G * mat.grav + a.z;
  if (fort > 60) for (const d of des) if (!d.garde) d.body.wakeUp();
  if (secoue) etat.roule = true;
  while (acc >= DT) {
    acc -= DT;
    for (const d of des) {
      if (d.garde) continue;
      if (d.tenu || secoue) libere(d); else if (d.guide || penche(d)) { bascule(d); const v = d.body.linvel(); d.prev.x = v.x; d.prev.y = v.y; d.prev.z = v.z; continue; }
      if (d.tenu) {
        const p = d.body.translation(), t = d.tenu, f = 26;
        let vx = (t.x - p.x) * f, vy = (t.y - p.y) * f, vz = (TIENT - p.z) * f; const s = Math.hypot(vx, vy), m = 260; if (s > m) { vx *= m / s; vy *= m / s; }
        d.body.setLinvel({ x: vx, y: vy, z: Math.min(90, vz) }, true);
        const w = d.body.angvel(), c = s > 45 ? .9 : 0; // remuer le doigt fait tourner le dé, le tenir immobile le fige
        d.body.setAngvel({ x: w.x * .97 + (-vy * .28 * c - w.x) * .02, y: w.y * .97 + (vx * .28 * c - w.y) * .02, z: w.z * .97 }, true);
      } else if (secoue) {
        const w = d.body.angvel(), j = Math.min(1, fort / 3000) * 1.6;
        d.body.setAngvel({ x: w.x + alea(j), y: w.y + alea(j), z: w.z + alea(j) }, true);
      }
      const v = d.body.linvel();
      if (!d.tenu && !secoue && v.x * v.x + v.y * v.y + v.z * v.z < 80) { // presque posé à plat : on éteint les tremblements
        const w = d.body.angvel(); if (w.x * w.x + w.y * w.y + w.z * w.z < 60 && d.body.translation().z < d.h + .04 && lire(d.geo, d.body.rotation()).dot > .994) { d.body.setAngvel({ x: w.x * .88, y: w.y * .88, z: w.z * .94 }, true); d.body.setLinvel({ x: v.x * .95, y: v.y * .95, z: v.z }, true); }
      }
      d.prev.x = v.x; d.prev.y = v.y; d.prev.z = v.z;
      const s = Math.hypot(v.x, v.y, v.z); if (s > 320) d.body.setLinvel({ x: v.x * 320 / s, y: v.y * 320 / s, z: v.z * 320 / s }, true);
    }
    world.step(queue);
    queue.drainCollisionEvents((h1, h2, on) => {
      if (!on) return;
      const A = parHandle.get(h1), B = parHandle.get(h2);
      let f = 0, dir = null, q = A || B;
      for (const d of [A, B]) if (d && !d.garde) { const v = d.body.linvel(), x = v.x - d.prev.x, y = v.y - d.prev.y, z = v.z - d.prev.z, n = Math.hypot(x, y, z); if (n > f) { f = n; dir = { x, y, z }; q = d; } }
      if (f > 6) onChoc({ d: q, autre: A && B ? (q === A ? B : A) : null, force: f, dir, p: q.body.translation() });
    });
  }
  // repos
  let bouge = secoue, n = 0;
  for (const d of des) {
    if (d.garde) continue;
    n++;
    if (d.tenu) { bouge = true; d.repos = 0; continue; }
    const v = d.body.linvel(), w = d.body.angvel();
    if (Math.hypot(v.x, v.y, v.z) < 2.5 && Math.hypot(w.x, w.y, w.z) < 1.1) d.repos += dt; else d.repos = 0;
    if (d.guide || malPose(d)) d.repos = 0; // un dé de travers n'est jamais au repos : penche() va le prendre en charge
    if (d.repos < .16) bouge = true;
  }
  if (bouge) { etat.calme = 0; return true; }
  etat.calme += dt;
  if (etat.roule && etat.calme > .05) {
    etat.roule = false;
    if (n || des.size) onRest();
  }
  return etat.calme < .3;
}

// ————— Dé de travers (en appui sur un voisin ou une paroi, ou perché) : jamais relancé. Il finit de tomber sur la face
// vers laquelle il penche déjà, en glissant vers la place libre la plus proche.
const malPose = d => d.body.translation().z > d.h + .06 || lire(d.geo, d.body.rotation()).dot < .9995;
function penche(d) {
  const v = d.body.linvel(), w = d.body.angvel();
  if (v.x * v.x + v.y * v.y + v.z * v.z > 150 || !malPose(d)) { d.gene = 0; return false; }
  // presque arrêté : on agit vite ; encore en rotation (pièce qui tourne sur la tranche) : on lui laisse une demi-seconde
  d.gene += w.x * w.x + w.y * w.y + w.z * w.z < 40 ? DT : DT / 5;
  if (d.gene < .1) return false;
  d.guide = { t: 0, vu: 0, but: null };
  const c = d.col, m = R.CoefficientCombineRule.Min; c.setFriction(0); c.setFrictionCombineRule(m); c.setRestitution(0); c.setRestitutionCombineRule(m);
  etat.bascules++; etat.roule = true; return true;
}
function libere(d) {
  d.gene = 0; if (!d.guide) return; d.guide = null;
  const c = d.col, m = R.CoefficientCombineRule.Average; c.setSensor(false); c.setFriction(d.fric); c.setFrictionCombineRule(m); c.setRestitution(d.rest); c.setRestitutionCombineRule(m);
}
/** Place libre la plus proche, ou null si le dé est déjà à l'aise. */
function place(d) {
  const b = bornes, m = d.rayon, p = d.body.translation(), e = Math.max(p.z, m) / b.D; // les parois penchent vers l'intérieur : plus haut, moins de place
  const bx = x => Math.max(b.x0 * (1 - e) + m, Math.min(b.x1 * (1 - e) - m, x)), by = y => Math.max(b.y0 * (1 - e) + m, Math.min(b.y1 * (1 - e) - m, y));
  const jeu = (x, y) => { let j = 9; for (const e of des) if (e !== d) { const q = e.guide?.but || e.body.translation(); j = Math.min(j, Math.hypot(q.x - x, q.y - y) - e.rayon - m); } return j; };
  const x0 = bx(p.x), y0 = by(p.y); let mieux = { x: x0, y: y0 }, max = jeu(x0, y0);
  if (max >= 0) return Math.hypot(x0 - p.x, y0 - p.y) < .02 ? null : mieux;
  const loin = Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
  for (let r = .1; r < loin; r += .15) for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12, x = bx(p.x + Math.cos(a) * r), y = by(p.y + Math.sin(a) * r), j = jeu(x, y);
    if (j >= 0) return { x, y };
    if (j > max) { max = j; mieux = { x, y }; }
  }
  return mieux; // table pleine : l'endroit le moins encombré
}
function bascule(d) {
  const g = d.guide, p = d.body.translation(), q = d.body.rotation(), v = d.body.linvel(), w = d.body.angvel(), [a, b, c] = d.geo.slots[lire(d.geo, q).slot].dir; // la face la plus haute du moment : jamais contre la gravité
  g.t += DT; if ((g.vu -= DT) <= 0) { g.vu = .2; g.but = place(d); }
  // direction de la face visée dans le monde, puis rotation qui la ramène vers le haut
  const tx = 2 * (q.y * c - q.z * b), ty = 2 * (q.z * a - q.x * c), tz = 2 * (q.x * b - q.y * a);
  const sx = a + q.w * tx + q.y * tz - q.z * ty, sy = b + q.w * ty + q.z * tx - q.x * tz, sz = c + q.w * tz + q.x * ty - q.y * tx;
  const s = Math.hypot(sx, sy), ang = Math.atan2(s, sz), dx = g.but ? g.but.x - p.x : 0, dy = g.but ? g.but.y - p.y : 0, dist = Math.hypot(dx, dy);
  if (ang < .008 && p.z < d.h + .03) { d.body.setAngvel({ x: 0, y: 0, z: w.z * .5 }, true); d.body.setLinvel({ x: v.x * .3, y: v.y * .3, z: v.z }, true); libere(d); return; }
  // hauteur du centre quand le dé touche la table dans son orientation actuelle
  const ux = 2 * (q.x * q.z - q.w * q.y), uy = 2 * (q.y * q.z + q.w * q.x), uz = 1 - 2 * (q.x * q.x + q.y * q.y), H = d.geo.hull; let bas = 0;
  for (let i = 0; i < H.length; i += 3) bas = Math.max(bas, -(H[i] * ux + H[i + 1] * uy + H[i + 2] * uz));
  bas *= d.k;
  const force = g.t > 3; // dernier recours : posé d'office
  if (force || (ang < .2 && dist < .03 && p.z < bas + .05)) { // presque à plat et à l'aise : on le couche en douceur, sans laisser le contact le faire vibrer
    const h = (force ? ang : Math.max(.006, ang * .08)) / 2, k = Math.sin(Math.min(h, ang / 2)) / (s || 1), W = Math.cos(Math.min(h, ang / 2)), X = sy * k, Y = -sx * k;
    d.body.setRotation({ w: W * q.w - X * q.x - Y * q.y, x: W * q.x + X * q.w + Y * q.z, y: W * q.y - X * q.z + Y * q.w, z: W * q.z + X * q.y - Y * q.x }, true);
    d.body.setTranslation(force ? { x: p.x + dx, y: p.y + dy, z: d.h + .01 } : { x: p.x, y: p.y, z: p.z + (bas + .004 - p.z) * .3 }, true);
    d.body.setLinvel({ x: 0, y: 0, z: 0 }, true); d.body.setAngvel({ x: 0, y: 0, z: 0 }, true); if (force) { etat.forces++; libere(d); } return;
  }
  const f = Math.min(9, ang * 16) / (s || 1), tw = .07; // vitesse de rotation visée, approchée en douceur
  d.body.setAngvel({ x: w.x + (sy * f - w.x) * tw, y: w.y + (-sx * f - w.y) * tw, z: w.z * .985 }, true);
  let vm = Math.min(18, dist * 14) / (dist || 1), vz = v.z;
  // une arête arrondie tient en équilibre sur son méplat : on porte le dé à la hauteur exacte qui le laisse tourner
  if (ang > .02 && p.z < bas + .015) vz = Math.max(vz, Math.min(12, (bas + .015 - p.z) * 60) + G * DT);
  const porte = g.t > .9 && dist > .1; // coincé : il passe par-dessus ses voisins
  if (porte !== !!g.porte) { g.porte = porte; d.col.setSensor(porte); if (porte) etat.portes++; }
  if (porte) {
    let haut = 0; for (const e of des) if (e !== d) haut = Math.max(haut, e.body.translation().z + e.rayon);
    haut = Math.min(PLAFOND - d.rayon, haut + d.rayon); vz += (Math.min(30, (haut - p.z) * 12) + G * DT - vz) * .2; vm *= Math.min(1, Math.max(.1, p.z / haut));
  }
  d.body.setLinvel({ x: v.x + (dx * vm - v.x) * .06, y: v.y + (dy * vm - v.y) * .06, z: vz }, true);
}
