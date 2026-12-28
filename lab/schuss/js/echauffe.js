// Échauffement : prépare les effets graphiques en tâche de fond, avant que l'objet qui s'en sert n'arrive à l'écran.
// Sans lui, le premier objet d'un genre nouveau (une pluie, une grille de rivaux, un biome) fige l'image de 0,1 à 0,3 s, le temps de fabriquer son programme.
// La carte graphique travaille à côté : on demande au plus un programme à la fois, et on n'y touche qu'une fois prêt.
export function creerEchauffe(THREE, renderer, scene, camera) {
  const vus = new Map(), deja = new WeakSet(), file = [], prets = new WeakSet(), prof = new Map(), cible = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), OMBRE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
  let attente = null, enCours = null, n = 0;
  const genre = m => (m.isInstancedMesh ? 'i' : m.isSkinnedMesh ? 's' : 'm') + (m.instanceColor ? 'c' : '') + (m.geometry.attributes.tangent ? 't' : '') + (m.geometry.attributes.color?.itemSize || 0) + Object.keys(m.geometry.morphAttributes || {}).length;
  const ombre = (m, a) => { // la même matière d'ombre que three.js choisira (voir WebGLShadowMap)
    const cd = m.customDepthMaterial, side = a.shadowSide ?? OMBRE[a.side], map = a.alphaTest > 0 ? a.map : null; if (cd) { cd.side = side; cd.map = a.map; cd.alphaTest = a.alphaTest; return cd; }
    const k = side + '|' + (map ? map.uuid + a.alphaTest : ''); let d = prof.get(k); if (!d) prof.set(k, d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side, map, alphaTest: map ? a.alphaTest : 0 })); return d; };
  // note les matières encore jamais vues sous cet objet ; cacher : l'objet n'apparaît qu'une fois prêt (au plus 1,5 s), pour ce qui arrive en marchant
  const montrer = s => { const L = vus.get(s); vus.set(s, 0); if (L) for (const m of L) m.visible = true; };
  function noter(racine, cacher = false) { racine.traverse(m => { if (!m.material || !m.geometry || deja.has(m)) return; deja.add(m); const g = genre(m); for (const a of [m.material].flat()) {
    const s = a.uuid + g + (m.castShadow ? 'o' : ''); let L = vus.get(s); if (L === 0) continue; if (L === undefined) { vus.set(s, L = []); if (m.castShadow) file.push([m, a, true, null, 0]); file.push([m, a, false, s, performance.now()]); } if (cacher && m.visible) { L.push(m); m.visible = false; } } }); }
  function lancer([m, a, o]) { // fabrique le programme sans l'attendre
    const e = m.children, x = m.material, f = scene.fog, v = scene.environment, rt = renderer.getRenderTarget(), av = renderer.info.programs.length;
    m.children = []; m.material = o ? ombre(m, a) : a; if (o) { scene.fog = null; scene.environment = null; } renderer.setRenderTarget(cible);
    try { renderer.compile(m, camera, scene); } finally { m.children = e; m.material = x; scene.fog = f; scene.environment = v; renderer.setRenderTarget(rt); }
    return renderer.info.programs.slice(av);
  }
  // à appeler une fois par image, avant le rendu
  function pas(budget = 1.5) {
    const t0 = performance.now();
    if (attente) { attente = attente.filter(p => { if (prets.has(p)) return false; if (!p.isReady()) return true; prets.add(p); p.getUniforms(); p.getAttributes(); n++; return false; }); if (attente.length && !(enCours[4] && t0 - enCours[4] > 1500)) return; attente = null; if (enCours[3]) montrer(enCours[3]); return; }
    while (file.length && performance.now() - t0 < budget) { enCours = file.shift(); const q = lancer(enCours); if (q.length) { attente = q; return; } if (enCours[3]) montrer(enCours[3]); }
  }
  return { noter, pas, get reste() { return file.length + (attente ? 1 : 0); }, get faits() { return n; } };
}
