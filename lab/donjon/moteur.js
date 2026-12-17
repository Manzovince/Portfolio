// Moteur de règles — pur, sans DOM : sert au jeu ET à la simulation.
import { CARTES, BOSS, FACES, REGLES, SAC, FORMES, OBJETS } from './decks.js';

// ───── Sac (grille) ─────
export function rotations(obj) {
  const out = [], vus = new Set();
  let f = FORMES[obj];
  for (let r = 0; r < 4; r++) {
    const mr = Math.min(...f.map(c => c[0])), mc = Math.min(...f.map(c => c[1]));
    const n = f.map(([a, b]) => [a - mr, b - mc]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    const k = JSON.stringify(n);
    if (!vus.has(k)) { vus.add(k); out.push(n); }
    f = f.map(([a, b]) => [b, -a]);
  }
  return out;
}
export function cases(forme, r, c) { return forme.map(([a, b]) => [a + r, b + c]); }
export function tient(s, cs) { return cs.every(([r, c]) => r >= 0 && c >= 0 && r < SAC.lignes && c < SAC.cols && !s.sac[r][c]); }
export function placer(s, obj, cs) {
  if (!tient(s, cs)) return false;
  const id = ++s.nInst;
  s.inst[id] = { obj, cs };
  for (const [r, c] of cs) s.sac[r][c] = id;
  s.objets[obj] = (s.objets[obj] || 0) + 1; s.recus[obj] = (s.recus[obj] || 0) + 1;
  return true;
}
export function jeter(s, id) {
  const it = s.inst[id]; if (!it) return;
  for (const [r, c] of it.cs) s.sac[r][c] = null;
  delete s.inst[id];
  s.objets[it.obj]--;
}
function retirer(s, obj) {
  const id = Object.keys(s.inst).reverse().find(k => s.inst[k].obj === obj);
  if (id) jeter(s, id);
}
function placerAuto(s, obj) {
  for (let r = 0; r < SAC.lignes; r++) for (let c = 0; c < SAC.cols; c++)
    for (const f of rotations(obj)) if (placer(s, obj, cases(f, r, c))) return true;
  s.perdus++;
  return false;
}


export function rngSeed(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const d6 = rng => 1 + Math.floor(rng() * 6);
export const ligne = v => (v <= 1 ? 0 : v <= 3 ? 1 : v <= 5 ? 2 : 3); // 1 | 2-3 | 4-5 | 6
export const LIGNES = ['1', '2-3', '4-5', '6'];
export const face = (carte, cote) => FACES[carte[cote]];

export function creerPartie(opts = {}) {
  const R = { ...REGLES, ...(opts.regles || {}) };
  const rng = opts.rng || rngSeed(opts.seed ?? (Math.random() * 2 ** 32));
  const pool = [...(opts.cartes || CARTES)];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const pioche = pool.slice(0, R.longueur);
  pioche.push(opts.boss || BOSS);
  const s = {
    R, rng, pioche, pv: R.pv, torche: R.torche, or: R.or, objets: {}, recus: {}, manuel: !!opts.manuel, aPlacer: [], perdus: 0,
    sac: Array.from({ length: SAC.lignes }, () => Array(SAC.cols).fill(null)), inst: {}, nInst: 0,
    bonus: 0, profondeur: 0, total: pioche.length, carte: null, cote: 'recto', courante: null,
    utilisees: new Set(), bossPv: 0, fini: null, cause: null, journal: [], visites: [], jetsNoir: 0, jets: 0, flips: 0,
  };
  for (const [o, n] of Object.entries(R.objets)) for (let k = 0; k < n; k++) placerAuto(s, o);
  piocher(s);
  return s;
}

function entrer(s) {
  s.courante = face(s.carte, s.cote);
  if (s.courante.bossPv) s.bossPv = s.courante.bossPv;
  s.visites.push({ id: s.courante.id, titre: s.courante.titre, cote: s.cote, pv: 0 });
}

function piocher(s) {
  s.carte = s.pioche.shift();
  s.cote = 'recto';
  s.utilisees = new Set();
  entrer(s);
}

export function retourner(s) {
  s.cote = s.cote === 'recto' ? 'verso' : 'recto';
  s.flips++;
  entrer(s);
}

function avancer(s, skip = 0) {
  s.profondeur++;
  if (s.torche <= 0 && s.R.noirPv) {           // on trébuche dans le noir
    s.pv -= s.R.noirPv; s.visites[s.visites.length - 1].pv -= s.R.noirPv;
    if (s.pv <= 0) { s.pv = 0; s.fini = 'mort'; s.cause = 'Obscurité'; return; }
  }
  s.torche = Math.max(0, s.torche - s.R.usureTorche);
  for (let k = 0; k < skip && s.pioche.length > 1; k++) { s.pioche.shift(); s.profondeur++; } // jamais le Gardien
  piocher(s);
}

export function modificateur(s) {
  return s.bonus + (s.torche <= 0 ? s.R.noir : 0);
}

export function actionsDispo(s) {
  return s.courante.actions.map((a, i) => {
    let ok = true, raison = '';
    if (a.once && s.utilisees.has(`${s.cote}${i}`)) { ok = false; raison = 'déjà fait'; }
    else if ((a.use && !s.objets[a.use]) || (a.need && !s.objets[a.need])) { ok = false; raison = 'objet manquant'; }
    else if (a.prix && s.or < a.prix) { ok = false; raison = 'pas assez d’or'; }
    return { i, a, ok, raison };
  });
}

// Résout une action. `de` : valeur imposée (dé lancé par l'interface ou dé physique), sinon tirée.
// `differer` : ne retourne pas la carte tout de suite (l'interface le fait après l'animation).
export function jouer(s, i, de, differer = false) {
  if (s.fini) return null;
  const a = s.courante.actions[i];
  const carte = s.courante;
  let res, brut = null, mod = 0, eff = null, l = null;
  if (a.auto) res = a.auto;
  else {
    brut = de ?? d6(s.rng);
    mod = modificateur(s);
    s.jets++; if (s.torche <= 0) s.jetsNoir++;
    eff = Math.max(1, Math.min(6, brut + mod));
    l = ligne(eff);
    res = a.table[l];
    s.bonus = 0;
  }
  if (a.once) s.utilisees.add(`${s.cote}${i}`);
  if (a.use) retirer(s, a.use);
  const avant = s.pv;
  appliquer(s, res);
  const delta = s.pv - avant;
  s.visites[s.visites.length - 1].pv += delta;
  const entree = { num: s.carte.num, cote: s.cote, carte: carte.titre, action: a.label, i, brut, mod, eff, ligne: l, res, delta };
  s.journal.push(entree);
  if (s.pv <= 0) { s.pv = 0; s.fini = 'mort'; s.cause = carte.titre; }
  else if (carte.bossPv && s.bossPv <= 0) { s.fini = 'victoire'; }
  else if (res.flip) { if (!differer) retourner(s); }
  else if (res.go) avancer(s, res.skip || 0);
  return entree;
}

function appliquer(s, e) {
  const R = s.R;
  if (e.pv) s.pv = Math.min(R.pvMax, s.pv + e.pv);
  if (e.torche) s.torche = Math.max(0, Math.min(R.torcheMax, s.torche + e.torche));
  if (e.or) s.or = Math.max(0, s.or + e.or);
  if (e.bonus) s.bonus += e.bonus;
  if (e.boss) s.bossPv += e.boss;
  for (const g of [].concat(e.gain || [])) { if (s.manuel) s.aPlacer.push(g); else placerAuto(s, g); }
}

export function utiliserObjet(s, id) {
  if (s.fini || !s.objets[id]) return null;
  if (id === 'potion') { retirer(s, 'potion'); s.pv = Math.min(s.R.pvMax, s.pv + s.R.potionSoin); return `${OBJETS.potion.nom.toLowerCase()} pris, +${s.R.potionSoin} PV`; }
  if (id === 'torche') { retirer(s, 'torche'); s.torche = Math.min(s.R.torcheMax, s.torche + s.R.torcheRecharge); return `${OBJETS.torche.nom.toLowerCase()} utilisée, +${s.R.torcheRecharge} lumière`; }
  return null;
}

// ───────────── Bot ─────────────
export const STRATEGIES = {
  equilibre: { nom: 'Équilibré', pv: 1, t: 0.35, or: 0.15, prog: 0.6, flip: 0.9, potion: 4, torche: 0 },
  prudent: { nom: 'Prudent', pv: 1.8, t: 0.45, or: 0.08, prog: 0.3, flip: 0.3, potion: 6, torche: 1 },
  temeraire: { nom: 'Téméraire', pv: 0.5, t: 0.2, or: 0.3, prog: 1.2, flip: 1.5, potion: 2, torche: 0 },
  hasard: { nom: 'Au hasard', hasard: true, potion: 3, torche: 0 },
};
const VAL = g => OBJETS[g]?.val ?? 1.5;

function valeur(s, e, W) {
  if (s.pv + (e.pv || 0) <= 0) return -1000;
  const bas = s.pv <= 4 ? 2 : 1;
  let v = 0;
  if (e.pv) v += (e.pv > 0 ? Math.min(e.pv, s.R.pvMax - s.pv) : e.pv) * W.pv * bas;
  if (e.torche) v += e.torche * W.t * (s.torche <= 3 ? 2 : 1);
  if (e.or) v += e.or * W.or;
  for (const g of [].concat(e.gain || [])) v += VAL(g) / (1 + (s.objets[g] || 0));
  if (e.bonus) v += e.bonus * 0.8;
  if (e.boss) v += -e.boss * 4;
  if (e.skip) v += e.skip * W.prog;
  if (e.go) v += W.prog;
  if (e.flip) v += W.flip;      // le bot ne connaît pas le verso : il parie sur une découverte
  return v;
}

export function choisir(s, W) {
  if (s.pv <= W.potion && s.objets.potion > 0) return { objet: 'potion' };
  if (s.torche <= W.torche && s.objets.torche > 0) return { objet: 'torche' };
  const dispo = actionsDispo(s).filter(d => d.ok);
  if (W.hasard) return { action: dispo[Math.floor(s.rng() * dispo.length)].i };
  const mod = modificateur(s);
  let best = null, bv = -Infinity;
  for (const { i, a } of dispo) {
    let v;
    if (a.auto) v = valeur(s, a.auto, W);
    else {
      v = 0;
      for (let f = 1; f <= 6; f++) v += valeur(s, a.table[ligne(Math.max(1, Math.min(6, f + mod)))], W) / 6;
    }
    if (a.use) v -= VAL(a.use) / (1 + s.objets[a.use]) * 0.5;
    v += s.rng() * 0.01;
    if (v > bv) { bv = v; best = i; }
  }
  return { action: best };
}

export function partieBot(W, opts = {}) {
  const s = creerPartie(opts);
  let pas = 0, potions = 0, torches = 0;
  while (!s.fini && pas++ < 400) {
    const c = choisir(s, W);
    if (c.objet) { utiliserObjet(s, c.objet); c.objet === 'potion' ? potions++ : torches++; }
    else jouer(s, c.action);
  }
  if (!s.fini) { s.fini = 'bloqué'; s.cause = s.courante.titre; }
  return { s, potions, torches };
}

export function simuler(n, W, opts = {}) {
  const rng = rngSeed(opts.seed ?? 12345);
  const A = { n, victoires: 0, profondeur: 0, pvFin: 0, or: 0, potions: 0, torches: 0, flips: 0,
    jets: 0, jetsNoir: 0, causes: {}, mortA: Array(40).fill(0), faces: {} };
  for (let k = 0; k < n; k++) {
    const { s, potions, torches } = partieBot(W, { ...opts, rng });
    if (s.fini === 'victoire') { A.victoires++; A.pvFin += s.pv; A.or += s.or; }
    else { A.causes[s.cause] = (A.causes[s.cause] || 0) + 1; A.mortA[Math.min(39, s.profondeur)]++; }
    A.profondeur += s.profondeur; A.potions += potions; A.torches += torches; A.flips += s.flips;
    A.jets += s.jets; A.jetsNoir += s.jetsNoir;
    s.visites.forEach((v, idx) => {
      const c = (A.faces[v.titre] ||= { vues: 0, morts: 0, pv: 0, verso: 0 });
      c.vues++; c.pv += v.pv; if (v.cote === 'verso') c.verso++;
      if (s.fini !== 'victoire' && idx === s.visites.length - 1) c.morts++;
    });
  }
  return A;
}
