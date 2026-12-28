// Onglet Assets (mode admin) : la liste des éléments de Cluse. La galerie elle-même est partagée (galerie.js, elements.js)
import { THREE } from './geo.js?v=1'; import * as GL from './gl.js?v=1'; import * as D from './decor.js?v=1'; import * as B from './batir.js?v=1'; import * as M from './monde.js?v=1'; import * as O from './ouvrages.js?v=1'; import * as P from './perso.js?v=1'; import * as F from './faune.js?v=1'; import * as FE from './faune-eau.js?v=1'; import * as K from './costume.js?v=1'; import { corps } from './bateau.js?v=1'; import { galerie } from './galerie.js?v=1'; import * as X from './elements.js?v=1';
const { lam } = GL, I = new THREE.Matrix4();
function liste(moi) {
  const m = B.pieces.mats, deux = lam({ side: THREE.DoubleSide }, {}), uni = lam({}, {}), H = { camera: GL.camera, S: {}, P, dessin: P.dessinerMarcheur }, debout = { x: 0, y: 0, z: 0, cap: 0, v: 1.1, ph: 0.9, salut: false };
  // les conifères ont un cœur sombre de loin : il prend la matière du tronc, pas celle des aiguilles
  const sapin = (v, n) => { const N = D.pieces.essences[v].n, mat = [N[0][0].material, N[0][1].material]; return { ...X.arbre(D, v, n), loin: () => X.objet(...N[2].map((q, i) => [q.geometry, mat[Math.min(i, 1)]])) }; };
  const paire = (n, d, i) => ({ cat: 'Nature', n, d, f: () => X.objet([D.pieces.buis[i][0].geometry, D.pieces.buis[i][0].material]), loin: () => X.objet([D.pieces.buis[i][1].geometry, D.pieces.buis[i][0].material]) });
  // le bateau est animé pièce par pièce : on en fige une copie, ramenée à l'origine
  const fige = () => { corps.updateMatrixWorld(true); const inv = corps.matrixWorld.clone().invert(), L = []; corps.traverse(q => { if (q.isMesh) L.push([q.geometry, q.material, [inv.clone().multiply(q.matrixWorld)]]); }); return X.objet(...L); };
  const eau = (k, n, d, o = {}) => ({ cat: 'Animaux', n, d, a: 0.9, ...o, f: () => X.objet([FE.VUES[k](), deux]) });
  const lieu = (t, n, d) => ({ cat: 'Lieux', n, d, f: () => X.objet(...B.atelier(aj => { const L = M.lieux.find(l => l.t === t); B.pieces.lieux[t](L, (q, g, Y) => { if (Y) [].concat(g).forEach(e => e.applyMatrix4(Y)); aj(q, g, I); }); })) });
  return [
    { cat: 'Kayak', n: 'Kayak et pagayeur', d: 'Le geste suit chaque coup de pagaie', a: 0.7, f: fige }, X.simple('Kayak', 'Coque', 'Fond plat, pointes relevées', K.coque, deux), X.simple('Kayak', 'Pagaie', 'Pelles croisées', K.pagaie, deux, { pose: 'air' }), X.simple('Kayak', 'Gilet', 'Le même dans le bateau et à pied', K.gilet, deux, { pose: 'air' }), X.simple('Kayak', 'Casque', '', K.casque, deux, { pose: 'air' }),
    ...['#2f7fb8', '#e8b83a', '#4f9a58', '#d0453a'].map((c, i) => ({ cat: 'Kayak', n: `Kayak de location ${i + 1}`, d: 'Posé près des haltes', f: () => X.objet(...B.pieces.coque(c).map(g => [g, uni])) })),
    { cat: 'Personnages', n: 'Kayakiste à pied', d: 'Garde son casque et sa jupe', a: 0.7, f: () => X.personne(H, moi.tenue, debout, { casque: true, peau: moi.peau }) }, ...P.TENUES.map((t, i) => ({ cat: 'Personnages', n: `Randonneur ${i + 1}`, d: 'Près des haltes, il salue', a: 0.7, f: () => X.personne(H, t, debout, { peau: i % 3 }) })),
    eau('canard', 'Canards', 'Le couple et un caneton'), eau('cygne', 'Cygne', 'Sur les lacs'), eau('heron', 'Héron', 'Pêche au bord, s’envole si on approche'), eau('cincle', 'Cincle plongeur', 'Sur les rochers des rapides'), eau('loutre', 'Loutre', 'Au crépuscule'), eau('castor', 'Castor', 'Près de sa hutte, le soir'), eau('truite', 'Truite', 'Saute sur les lacs', { pose: 'air' }), eau('libellule', 'Libellule', 'Dans les roseaux', { pose: 'air' }), ...X.animaux(F, uni),
    sapin(0, 'Sapin'), sapin(1, 'Grand sapin élancé'), sapin(2, 'Sapin large'), sapin(3, 'Sapin bleuté'), sapin(4, 'Mélèze'), sapin(5, 'Sapin bas'), X.arbre(D, 6, 'Bouleau'), X.arbre(D, 7, 'Chêne'), sapin(8, 'Mélèze doré'), paire('Rhododendron', '', 0), paire('Buisson', '', 1), ...X.herbes(D), ...X.rochers(D),
    { cat: 'Navette', n: 'Minibus et remorque', d: 'Remonte le kayak jusqu’aux lacs', a: 0.8, f: () => X.objet(...B.bus.children.map(q => [q.geometry, q.material])) },
    ...X.batiments({ atelier: B.atelier, pieces: B.pieces }, M), lieu('castors', 'Hutte des castors', 'Au bord de la Sombre'), lieu('perchee', 'Cabane perchée', 'Dans la forêt'), lieu('chapelle', 'Chapelle du Plan', 'Au-dessus du Grand Lac'), lieu('cairn', 'Grand cairn', 'Au-dessus du Lac Blanc'),
    X.simple('Repères', 'Piquet de porte', 'Jaune et noir', O.piquet, uni), { cat: 'Repères', n: 'Banc', d: '', f: () => X.objet(...[O.banc()].flat().map(g => [g, m.uni])) },
  ];
}
let L = null; export const ouvrirAssets = (racine, moi) => galerie(racine, { nom: 'Cluse', exemple: 'loutre, pagaie, sapin', U: GL.U, fond: '#cfe6e6', sol: '#8fa765', items: L ||= liste(moi) });
