// Le traileur de la famille : modèle repris de Lisière (makeMarin('trail'), src/08d-marin.js), animation adaptée à l'effort. L'avant regarde vers −z.
// X (tenue d'explorateur) est resté dans le modèle : c'est une future tenue à gagner.
import { THREE, mergeGeometries } from './geo.js?v=2'; import { patch } from './gl.js?v=2'; import { hauteur } from './monde.js?v=2'; import { clamp, lerp, smooth } from './util.js?v=2';
const MARIN_K = 1.2, MARIN_HIP = 0.6, _v = new THREE.Vector3();
export function creerCoureur(tenue = 'trail') {
  const X = tenue === 'explo', T = tenue === 'trail';   // T : le traileur
  const TAU = Math.PI * 2, C = h => new THREE.Color(h);
  const lam = o => patch(new THREE.MeshLambertMaterial(o), { lum: 0.12 });
  const group = new THREE.Group(), root = new THREE.Group(), body = new THREE.Group(); root.scale.setScalar(MARIN_K); group.add(root); body.position.y = MARIN_HIP; root.add(body);
  const skin = lam({ color: 0xf0c3a0 }), navy = lam({ color: 0x24375e }), red = lam({ color: 0xc7372f }), redD = lam({ color: 0xb53029 }), dark = lam({ color: 0x1d2026 }), hairM = lam({ color: 0x5a3b26 }),
    cream = lam({ color: 0xf6f3ec }), rope = lam({ color: 0xd9c49a }), striped = lam({ vertexColors: true }),
    toile = lam({ color: 0x98a072 }), toileD = lam({ color: 0x77815a }), culotte = lam({ color: 0x7b5b3c }), cuir = lam({ color: 0x8a5530 }), cuirD = lam({ color: 0x5b3820 }), paille = lam({ color: 0xcfa96a, side: THREE.DoubleSide }), moutarde = lam({ color: 0xe3a82b }), sacM = lam({ color: 0xb5402b }), sacD = lam({ color: 0x963322 }), laiton = lam({ color: 0xd8b04a }), laine = lam({ color: 0xece2cc }), gomme = lam({ color: 0x2f2a26 }), natte = lam({ color: 0x4f7d7a }), alu = lam({ color: 0xb9c6cc }),
    tech = lam({ color: 0x2fa39a }), techD = lam({ color: 0x1f7f7a }), corail = lam({ color: 0xff6a3d }), corailD = lam({ color: 0xdb4f27 }), encre = lam({ color: 0x23272f }), encreD = lam({ color: 0x353b46 }), blanc = lam({ color: 0xf4f3ee }), jaune = lam({ color: 0xf4cf3a }), flasque = lam({ color: 0x9fd6ea });
  // marinière : rayures en couleurs de sommets
  const stripes = (geo, y0, y1, n) => {
    const g = geo.toNonIndexed(), P = g.attributes.position, c = new Float32Array(P.count * 3), w = C('#f6f3ec'), b = C('#2b4c8c');
    for (let i = 0; i < P.count; i += 3) { const t = ((P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3 - y0) / (y1 - y0), k = Math.floor(t * n + 1e-6) % 2 === 0 ? w : b; for (let j = 0; j < 3; j++) c.set([k.r, k.g, k.b], (i + j) * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
  };
  // révolution d'un profil [rayon, y], aplati d'avant en arrière
  const lat = (pts, seg = 16, sz = 1) => {
    if (pts[pts.length - 1][1] < pts[0][1]) pts = pts.slice().reverse();   // de bas en haut, sinon faces à l'envers
    const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg); g.scale(1, 1, sz); return g; };
  const add = (geo, m, x, y, z, parent) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = me.receiveShadow = true; parent.add(me); return me; };
  // boîte aux arêtes arrondies
  const coussin = (w, h, d, r) => { const g = new THREE.BoxGeometry(w, h, d, 6, 6, 6), p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3(), e = [w / 2 - r, h / 2 - r, d / 2 - r];
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); c.set(clamp(v.x, -e[0], e[0]), clamp(v.y, -e[1], e[1]), clamp(v.z, -e[2], e[2])); v.sub(c).normalize().multiplyScalar(r).add(c); p.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals(); return g; };
  const lien = (pts, r, n = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n, r, 6);
  const torso = new THREE.Group(); body.add(torso);
  // buste : rangées du profil calées sur les bords des rayures pour qu'elles restent nettes
  const bustP = [[0.158, -0.01], [0.16, 0.05], [0.15, 0.14], [0.163, 0.25], [0.175, 0.34], [0.172, 0.4], [0.155, 0.46], [0.115, 0.51], [0.07, 0.535]];
  const rAt = y => { for (let i = 1; i < bustP.length; i++) if (y <= bustP[i][1]) { const [r0, y0] = bustP[i - 1], [r1, y1] = bustP[i]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); } return 0.07; };
  const ys = new Set(); for (let y = -0.01; y < 0.535; y += 0.0122) ys.add(+y.toFixed(4)); for (let k = 0; k <= 11; k++) ys.add(+(k * 0.44 / 9).toFixed(4)); ys.add(0.535);
  if (X) {
    add(lat([[0.001, -0.01], ...bustP, [0.001, 0.54]], 22, 0.8), toile, 0, 0, 0, torso);   // chemise
    add(new THREE.BoxGeometry(0.024, 0.32, 0.012).rotateX(-0.03), toileD, 0, 0.23, -0.134, torso);   // boutonnière
    for (const y of [0.13, 0.22, 0.31]) add(new THREE.SphereGeometry(0.008, 6, 5), laine, 0, y, -0.144, torso);
    for (const q of [-1, 1]) { add(coussin(0.066, 0.07, 0.02, 0.009).rotateY(-q * 0.42), toileD, q * 0.076, 0.31, -0.122, torso); }   // poches de poitrine
    add(lat([[0.1, 0.45], [0.118, 0.488], [0.1, 0.535], [0.07, 0.545]], 16, 0.88), moutarde, 0, 0, 0, torso);   // foulard noué, la pointe devant
    add(new THREE.ConeGeometry(0.092, 0.15, 3).rotateX(Math.PI).scale(1, 1, 0.35).rotateX(0.24), moutarde, 0, 0.425, -0.132, torso);
  } else if (T) {   // tee-shirt ajusté, gilet : deux pans devant, empiècement derrière, flasques aux épaules, sangles
    add(lat([[0.001, -0.01], ...bustP, [0.001, 0.54]], 22, 0.8), tech, 0, 0, 0, torso);
    for (const q of [-1, 1]) {
      add(lien([[q * 0.098, 0.18, -0.134], [q * 0.1, 0.3, -0.142], [q * 0.104, 0.42, -0.126], [q * 0.102, 0.515, -0.045], [q * 0.098, 0.515, 0.045], [q * 0.09, 0.43, 0.13]], 0.026), encre, 0, 0, 0, torso);
      add(new THREE.CapsuleGeometry(0.026, 0.085, 4, 10), flasque, q * 0.098, 0.3, -0.164, torso); add(new THREE.CylinderGeometry(0.011, 0.014, 0.03, 8), corail, q * 0.098, 0.372, -0.164, torso); add(new THREE.CylinderGeometry(0.031, 0.03, 0.07, 12), encreD, q * 0.098, 0.266, -0.162, torso);
      add(lien([[q * 0.098, 0.2, -0.135], [q * 0.158, 0.19, -0.06], [q * 0.16, 0.19, 0.04], [q * 0.1, 0.2, 0.13]], 0.013), encre, 0, 0, 0, torso);
    }
    for (const y of [0.225, 0.4]) add(new THREE.CapsuleGeometry(0.007, 0.15, 2, 6).rotateZ(Math.PI / 2), corail, 0, y, -0.146, torso);
    add(coussin(0.25, 0.31, 0.085, 0.036), encre, 0, 0.325, 0.152, torso); add(coussin(0.18, 0.13, 0.04, 0.018), encreD, 0, 0.27, 0.195, torso); add(coussin(0.13, 0.02, 0.012, 0.005), corail, 0, 0.325, 0.216, torso);
    for (const q of [-1, 1]) { add(new THREE.CylinderGeometry(0.009, 0.009, 0.25, 8).rotateZ(Math.PI / 2), alu, 0, 0.145 + q * 0.012, 0.165, torso); add(new THREE.CapsuleGeometry(0.015, 0.045, 3, 8).rotateZ(Math.PI / 2), encre, q * 0.13, 0.145 + q * 0.012, 0.165, torso); }   // bâtons pliés
    add(lat([[0.078, 0.475], [0.09, 0.505], [0.08, 0.545], [0.064, 0.552]], 16, 0.88), jaune, 0, 0, 0, torso);   // tour de cou
  } else add(stripes(lat([[0.001, -0.01], ...[...ys].filter(y => y <= 0.535).sort((a, b) => a - b).map(y => [rAt(y), y]), [0.001, 0.54]], 22, 0.8), 0, 0.44, 9), striped, 0, 0, 0, torso);
  if (!X && !T) add(lat([[0.072, 0.47], [0.082, 0.535], [0.07, 0.548]], 14, 0.85), cream, 0, 0, 0, torso);                       // col bateau
  add(new THREE.CylinderGeometry(0.05, 0.056, 0.1, 10).translate(0, 0.57, 0), skin, 0, 0, 0, torso);                 // cou
  add(lat([[0.001, -0.12], [0.15, -0.12], [0.172, -0.08], [0.172, 0.0], [0.163, 0.05], [0.001, 0.05]], 18, 0.85), X ? culotte : T ? encre : navy, 0, 0, 0, torso);   // short
  if (X) { add(lat([[0.16, 0.028], [0.17, 0.032], [0.17, 0.06], [0.16, 0.064]], 22, 0.85), cuirD, 0, 0, 0, torso); add(new THREE.BoxGeometry(0.04, 0.034, 0.012), laiton, 0, 0.046, -0.146, torso); add(coussin(0.05, 0.065, 0.035, 0.012), cuir, 0.15, 0.02, -0.075, torso).rotation.y = -1; }   // ceinture, boucle, pochette
  else if (T) {   // ceinture et dossard
    add(new THREE.TorusGeometry(0.16, 0.008, 4, 22).rotateX(Math.PI / 2).scale(1, 1, 0.85), corail, 0, 0.045, 0, torso);
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96; const g = cv.getContext('2d'); g.fillStyle = '#f8f6ef'; g.fillRect(0, 0, 128, 96); g.fillStyle = '#ff6a3d'; g.fillRect(0, 0, 128, 20); g.fillStyle = '#23272f'; g.font = '700 62px Futura, "Avenir Next", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('40', 64, 60);
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; add(new THREE.PlaneGeometry(0.15, 0.112).rotateY(Math.PI).rotateX(0.05), lam({ map: tx }), 0, -0.012, -0.156, torso);
  } else add(new THREE.TorusGeometry(0.158, 0.012, 4, 22).rotateX(Math.PI / 2).scale(1, 1, 0.85), rope, 0, 0.045, 0, torso);   // cordelette
  // tête, bonnet de laine côtelé, pompon, mèches
  const head = new THREE.Group(); head.position.set(0, 0.6, 0); torso.add(head);
  add(new THREE.SphereGeometry(0.17, 16, 12), skin, 0, 0.02, 0, head);
  const rib = (g, n, amp) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = 1 + Math.cos(Math.atan2(z, x) * n) * amp; p.setX(i, x * k); p.setZ(i, z * k); } g.computeVertexNormals(); return g; };
  if (X) {   // chapeau d'explorateur : large bord relevé sur les côtés, calotte pincée, ruban de cuir
    const bord = lat([[0.165, 0.0], [0.21, 0.004], [0.262, 0.0], [0.298, -0.006], [0.303, 0.002], [0.262, 0.012], [0.21, 0.017], [0.165, 0.02]].reverse(), 36), bp = bord.attributes.position;
    for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i), q = Math.max(0, (Math.hypot(x, z) - 0.17) / 0.13), k = x * x / (x * x + z * z + 1e-6); bp.setY(i, bp.getY(i) + q * q * (k * 0.06 - (1 - k) * 0.03)); }
    bord.computeVertexNormals(); const chap = new THREE.Group(); chap.position.set(0, 0.075, 0.008); chap.rotation.x = 0.07; head.add(chap); add(bord, paille, 0, 0, 0, chap);
    const cal = lat([[0.182, 0.0], [0.18, 0.05], [0.17, 0.1], [0.152, 0.142], [0.12, 0.163], [0.06, 0.16], [0.001, 0.15]], 32, 1.06), cp = cal.attributes.position;
    for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), h = clamp((y - 0.06) / 0.1), pince = Math.exp(-((z + 0.12) ** 2) / 0.006); cp.setX(i, x * (1 - h * pince * 0.34)); cp.setY(i, y - h * Math.exp(-(x * x) / 0.0012) * 0.03); }
    cal.computeVertexNormals(); add(cal, paille, 0, 0, 0, chap);
    add(lat([[0.183, 0.012], [0.189, 0.016], [0.188, 0.046], [0.181, 0.05]], 32, 1.06), cuirD, 0, 0, 0, chap);
    add(new THREE.SphereGeometry(0.03, 8, 6).scale(0.22, 1.9, 0.75).rotateX(0.5), lam({ color: 0xf3ecdc }), 0.187, 0.075, 0.03, chap); add(new THREE.SphereGeometry(0.012, 8, 6).scale(0.6, 1, 1), laiton, 0.193, 0.03, 0.02, chap);   // plume et bouton
  } else if (T) {   // casquette légère, visière devant ; lunettes de sport remontées dessus
    const cq = new THREE.Group(); cq.position.set(0, 0.055, 0.006); cq.rotation.x = 0.06; head.add(cq);
    add(new THREE.SphereGeometry(0.183, 28, 10, 0, TAU, 0, Math.PI * 0.5).scale(1, 0.86, 1.02), blanc, 0, 0, 0, cq); add(new THREE.TorusGeometry(0.182, 0.009, 6, 32).rotateX(Math.PI / 2).scale(1, 1, 1.02), corail, 0, 0.004, 0, cq);
    const vis = new THREE.CylinderGeometry(0.15, 0.15, 0.012, 28, 1, false, Math.PI / 2, Math.PI).scale(1, 1, 1), vp = vis.attributes.position; for (let i = 0; i < vp.count; i++) vp.setY(i, vp.getY(i) - vp.getX(i) ** 2 * 1.5); vis.computeVertexNormals(); add(vis, corail, 0, 0.004, -0.145, cq);
    add(new THREE.SphereGeometry(0.013, 8, 6), corail, 0, 0.158, 0, cq);
    const lun = new THREE.Group(); lun.position.set(0, 0.066, 0); lun.rotation.x = 0.16; cq.add(lun); add(new THREE.TorusGeometry(0.176, 0.024, 8, 28, Math.PI * 0.72).rotateX(Math.PI / 2).rotateY(Math.PI * 0.86).scale(1, 1, 1.03), lam({ color: 0x3b2f63, emissive: 0x5a2f6a, emissiveIntensity: 0.35 }), 0, 0, 0, lun); add(new THREE.TorusGeometry(0.178, 0.006, 6, 32).rotateX(Math.PI / 2).scale(1, 1, 1.03), encre, 0, 0.012, 0, lun);
    add(new THREE.CapsuleGeometry(0.036, 0.09, 4, 10).rotateX(-0.6), hairM, 0, -0.01, 0.205, head); add(new THREE.TorusGeometry(0.03, 0.01, 6, 12).rotateX(0.9), jaune, 0, 0.045, 0.178, head);   // queue de cheval
  } else {
  add(rib(new THREE.SphereGeometry(0.18, 48, 10, 0, TAU, 0, Math.PI * 0.55), 24, 0.018), red, 0, 0.04, 0.01, head);
  add(rib(new THREE.TorusGeometry(0.172, 0.037, 8, 64).rotateX(Math.PI / 2), 32, 0.022), redD, 0, 0.05, 0.01, head);
  add(new THREE.SphereGeometry(0.03, 8, 6), red, 0, 0.205, 0.01, head);
  for (let k = 0; k < 9; k++) { const a = k * 2.4, e = (k / 8 - 0.4) * 2.2; add(new THREE.SphereGeometry(0.017, 6, 5), red, Math.cos(a) * Math.cos(e) * 0.026, 0.21 + Math.sin(e) * 0.024, 0.01 + Math.sin(a) * Math.cos(e) * 0.026, head); }
  }
  for (const s of [-1, 1]) { add(new THREE.SphereGeometry(0.04, 8, 6).scale(0.4, 1, 0.9), hairM, s * 0.158, 0.02, -0.045, head); add(new THREE.SphereGeometry(0.03, 8, 6).scale(0.5, 0.8, 1), hairM, s * 0.12, 0.025, -0.115, head); }
  add(new THREE.SphereGeometry(0.176, 24, 8, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.42, Math.PI * 0.2), hairM, 0, 0.03, 0.03, head);
  // visage
  const eyes = [], cheek = lam({ color: 0xe9988a }), spark = lam({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.4 });
  for (const s of [-1, 1]) {
    const e = add(new THREE.SphereGeometry(0.022, 10, 8), dark, s * 0.065, 0.0, -0.155, head); eyes.push(e); add(new THREE.SphereGeometry(0.0065, 6, 4), spark, 0.007, 0.008, -0.018, e);
    add(new THREE.SphereGeometry(0.025, 8, 6), cheek, s * 0.1, -0.05, -0.135, head).scale.set(1.3, 0.6, 0.5);
    add(new THREE.SphereGeometry(0.036, 8, 6).scale(0.45, 1, 0.8), skin, s * 0.166, -0.01, 0.01, head);
    add(new THREE.CapsuleGeometry(0.008, 0.036, 2, 6).rotateZ(Math.PI / 2 - s * 0.15), hairM, s * 0.066, 0.047, -0.151, head);
  }
  add(new THREE.SphereGeometry(0.028, 8, 6).scale(0.9, 1, 1.1), skin, 0, -0.025, -0.168, head);
  add(new THREE.TorusGeometry(0.024, 0.0055, 4, 10, Math.PI * 0.7).rotateZ(-Math.PI * 0.85), lam({ color: 0x9a4a3e }), 0, -0.045, -0.153, head);
  // bras
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.2, 0.4, 0); torso.add(sh);
    if (X) { add(new THREE.CapsuleGeometry(0.059, 0.12, 4, 12).translate(0, -0.09, 0), toile, 0, 0, 0, sh); add(lat([[0.05, -0.2], [0.066, -0.196], [0.068, -0.158], [0.056, -0.152]], 14), toileD, 0, 0, 0, sh); }   // manches retroussées
    else if (T) { add(new THREE.CapsuleGeometry(0.058, 0.09, 4, 12).translate(0, -0.075, 0), tech, 0, 0, 0, sh); add(lat([[0.05, -0.155], [0.064, -0.152], [0.065, -0.128], [0.056, -0.124]], 14), techD, 0, 0, 0, sh); add(new THREE.CapsuleGeometry(0.043, 0.12, 4, 10).translate(0, -0.13, 0), skin, 0, 0, 0, sh); }   // manches courtes
    else add(stripes(new THREE.CapsuleGeometry(0.058, 0.13, 3, 10, 12).translate(0, -0.095, 0), -0.2, 0.0, 3), striped, 0, 0, 0, sh);
    const el = new THREE.Group(); el.position.y = -0.21; sh.add(el);
    add(lat([[0.001, 0.035], [0.03, 0.03], [0.044, 0.005], [0.046, -0.04], [0.036, -0.15], [0.031, -0.19], [0.022, -0.215], [0.001, -0.22]], 12), skin, 0, 0, 0, el);
    add(new THREE.SphereGeometry(0.041, 12, 10), skin, 0, 0, 0, el);
    add(new THREE.SphereGeometry(0.042, 12, 10).scale(0.78, 1.2, 0.98), skin, 0, -0.212, -0.004, el);
    add(new THREE.SphereGeometry(0.018, 6, 5).scale(1, 1.4, 1), skin, s * -0.022, -0.19, -0.03, el);
    if (T && s < 0) { add(new THREE.TorusGeometry(0.036, 0.009, 6, 18).rotateX(Math.PI / 2), encre, 0, -0.155, 0, el); add(new THREE.CylinderGeometry(0.02, 0.02, 0.014, 14).rotateZ(Math.PI / 2), corail, -0.041, -0.155, 0, el); add(new THREE.CylinderGeometry(0.015, 0.015, 0.016, 14).rotateZ(Math.PI / 2), flasque, -0.042, -0.155, 0, el); }   // montre
    arms.push({ sh, el, s });
  }
  // jambes et espadrilles (semelle de corde, toile bleue)
  const legs = [], canvasM = lam({ color: 0x2b4c8c }), jute = lam({ color: 0xc4ad80 }), stitch = lam({ color: 0xe8e2d4 });
  for (const s of [-1, 1]) {
    const hp = new THREE.Group(); hp.position.set(s * 0.085, -0.04, 0); body.add(hp);
    add(lat([[0.001, 0.02], [0.07, 0.0], [0.068, -0.12], [0.056, -0.24], [0.054, -0.27], [0.03, -0.31], [0.001, -0.315]], 14), skin, 0, 0, 0, hp);
    add(lat([[0.078, 0.06], [0.082, -0.02], [0.084, -0.09], [0.072, -0.09]], 14).translate(s * 0.008, 0, 0), X ? culotte : T ? encre : navy, 0, 0, 0, hp);
    if (T) add(new THREE.BoxGeometry(0.008, 0.11, 0.035), corail, s * 0.09, -0.03, 0, hp);   // liseré du short
    if (X) { add(lat([[0.07, -0.128], [0.088, -0.124], [0.089, -0.09], [0.08, -0.084]], 14).translate(s * 0.008, 0, 0), toileD, 0, 0, 0, hp); add(coussin(0.03, 0.075, 0.075, 0.01), culotte, s * 0.088, -0.045, 0, hp); }   // revers, poche à soufflet
    const kn = new THREE.Group(); kn.position.y = -0.27; hp.add(kn);
    add(lat([[0.001, 0.045], [0.03, 0.04], [0.054, 0.0], [0.058, -0.07], [0.042, -0.18], [0.034, -0.23], [0.001, -0.24]], 14), skin, 0, 0, 0, kn);
    add(new THREE.SphereGeometry(0.051, 14, 10), skin, 0, 0, 0, kn);
    const ft = new THREE.Group(); ft.position.y = -0.24; kn.add(ft);
    if (X) {   // chaussures de randonnée : semelle crantée, tige montante, laçage rouge, chaussette de laine
      add(new THREE.CylinderGeometry(0.054, 0.056, 0.026, 18).scale(1, 1, 2.05), gomme, 0, -0.038, -0.034, ft);
      for (let k = 0; k < 5; k++) add(new THREE.BoxGeometry(0.112 - Math.abs(k - 2) * 0.012, 0.012, 0.014), gomme, 0, -0.047, -0.034 + (k - 2) * 0.042, ft);
      add(new THREE.SphereGeometry(0.055, 16, 10, 0, TAU, 0, Math.PI / 2).scale(0.98, 1.02, 1.95), cuir, 0, -0.027, -0.034, ft);
      add(new THREE.SphereGeometry(0.05, 14, 8, 0, TAU, 0, Math.PI / 2).scale(1.02, 0.8, 0.95), cuirD, 0, -0.026, -0.094, ft);   // bout renforcé
      add(lat([[0.05, -0.03], [0.056, 0.0], [0.054, 0.045], [0.058, 0.07]], 16, 1.08), cuir, 0, 0, 0.004, ft); add(new THREE.TorusGeometry(0.054, 0.013, 6, 18).rotateX(Math.PI / 2).scale(1, 1, 1.08), cuirD, 0, 0.074, 0.004, ft);   // tige, col matelassé
      for (const [y, z] of [[0.05, -0.056], [0.028, -0.058], [0.012, -0.07], [0.002, -0.088]]) add(new THREE.CapsuleGeometry(0.005, 0.05, 2, 6).rotateZ(Math.PI / 2), red, 0, y + 0.004, z - 0.002, ft);
      for (const q of [-1, 1]) add(new THREE.TorusGeometry(0.014, 0.004, 4, 10), red, q * 0.016, 0.062, -0.066, ft);   // nœud
      add(rib(lat([[0.04, -0.2], [0.055, -0.19], [0.058, -0.13], [0.056, -0.1]], 40), 20, 0.03), laine, 0, 0, 0, kn); add(new THREE.TorusGeometry(0.056, 0.012, 6, 20).rotateX(Math.PI / 2), laine, 0, -0.1, 0, kn); add(new THREE.TorusGeometry(0.0585, 0.005, 4, 20).rotateX(Math.PI / 2), red, 0, -0.123, 0, kn);
    } else if (T) {   // chaussures de trail : grosse semelle claire, crampons, tige vive, chaussettes hautes
      add(new THREE.CylinderGeometry(0.056, 0.058, 0.034, 18).scale(1, 1, 2.05), blanc, 0, -0.034, -0.036, ft);
      for (let k = 0; k < 6; k++) add(new THREE.BoxGeometry(0.108 - Math.abs(k - 2.5) * 0.012, 0.012, 0.014), encre, 0, -0.05, -0.036 + (k - 2.5) * 0.036, ft);
      add(new THREE.SphereGeometry(0.054, 16, 10, 0, TAU, 0, Math.PI / 2).scale(0.98, 1.05, 1.95), corail, 0, -0.02, -0.036, ft); add(new THREE.SphereGeometry(0.05, 14, 8, 0, TAU, 0, Math.PI / 2).scale(1.03, 0.62, 0.8), encre, 0, -0.019, -0.106, ft);
      add(lat([[0.05, -0.02], [0.052, 0.01], [0.05, 0.03]], 16, 1.08), corailD, 0, 0, 0.006, ft); add(new THREE.TorusGeometry(0.047, 0.01, 6, 18).rotateX(Math.PI / 2).scale(1, 1, 1.1), encre, 0, 0.032, 0.006, ft);
      for (const [y, z] of [[0.036, -0.05], [0.026, -0.064], [0.014, -0.078]]) add(new THREE.CapsuleGeometry(0.0045, 0.042, 2, 6).rotateZ(Math.PI / 2), jaune, 0, y, z, ft);
      add(lat([[0.037, -0.235], [0.045, -0.19], [0.06, -0.1], [0.061, -0.07]], 20), blanc, 0, 0, 0, kn); add(new THREE.TorusGeometry(0.0605, 0.007, 5, 20).rotateX(Math.PI / 2), corail, 0, -0.08, 0, kn);
    } else {
    add(new THREE.CylinderGeometry(0.048, 0.05, 0.026, 14).scale(1, 1, 2.05), rope, 0, -0.038, -0.038, ft);
    add(new THREE.SphereGeometry(0.049, 12, 8, 0, TAU, 0, Math.PI / 2).scale(0.98, 0.78, 2), canvasM, 0, -0.026, -0.04, ft);
    for (const y of [-0.031, -0.045]) add(new THREE.TorusGeometry(0.05, 0.0055, 4, 24).rotateX(Math.PI / 2).scale(1, 1, 2.05), jute, 0, y, -0.038, ft);
    add(new THREE.TorusGeometry(0.046, 0.004, 4, 20, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 1, 1.6), stitch, 0, -0.024, -0.052, ft);
    }
    legs.push({ hp, kn, ft, s });
  }
  if (X) {   // sac à dos : corps, rabat, poche, bretelles, natte roulée dessous, gourde ; le bâton de la lanterne passe à droite
    const sac = new THREE.Group(); torso.add(sac);
    add(coussin(0.27, 0.34, 0.15, 0.045), sacM, 0, 0.29, 0.207, sac); add(coussin(0.288, 0.095, 0.182, 0.04), sacD, 0, 0.455, 0.208, sac); add(coussin(0.19, 0.14, 0.06, 0.024), sacD, 0, 0.215, 0.295, sac);
    for (const q of [-1, 1]) {
      add(coussin(0.02, 0.2, 0.012, 0.005), cuir, q * 0.062, 0.365, 0.302, sac); add(new THREE.BoxGeometry(0.03, 0.024, 0.012), laiton, q * 0.062, 0.32, 0.311, sac);   // sangles du rabat, boucles
      add(lien([[q * 0.095, 0.44, 0.135], [q * 0.1, 0.515, 0.05], [q * 0.103, 0.522, -0.03], [q * 0.104, 0.46, -0.112], [q * 0.108, 0.35, -0.13], [q * 0.12, 0.23, -0.106], [q * 0.15, 0.15, -0.035], [q * 0.143, 0.14, 0.07], [q * 0.12, 0.15, 0.14]], 0.017), cuir, 0, 0, 0, sac);
    }
    add(new THREE.TorusGeometry(0.03, 0.007, 5, 12, Math.PI), cuirD, 0, 0.498, 0.17, sac);   // poignée
    add(new THREE.CylinderGeometry(0.052, 0.052, 0.32, 16).rotateZ(Math.PI / 2), natte, 0, 0.07, 0.212, sac);
    for (const q of [-1, 1]) { add(new THREE.CylinderGeometry(0.038, 0.038, 0.006, 14).rotateZ(Math.PI / 2), laine, q * 0.161, 0.07, 0.212, sac); add(new THREE.CylinderGeometry(0.02, 0.02, 0.008, 12).rotateZ(Math.PI / 2), natte, q * 0.163, 0.07, 0.212, sac); add(new THREE.TorusGeometry(0.054, 0.008, 5, 18).rotateY(Math.PI / 2), cuirD, q * 0.085, 0.07, 0.212, sac); }
    add(new THREE.CylinderGeometry(0.033, 0.033, 0.13, 14), alu, -0.166, 0.235, 0.212, sac); add(lat([[0.033, 0], [0.022, 0.018], [0.016, 0.022], [0.016, 0.036], [0.001, 0.037]], 14), cuirD, -0.166, 0.3, 0.212, sac); add(new THREE.CylinderGeometry(0.037, 0.035, 0.06, 14), sacD, -0.166, 0.19, 0.212, sac);
  }

  // une seule forme par articulation : 12 dessins au lieu de 130
  const uni = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { lum: 0.12 }), G = []; group.updateMatrixWorld(true); group.traverse(o => { if (o.isGroup) G.push(o); });
  const absorbe = (g, cible, m, L) => { for (const c of [...g.children]) { c.updateMatrix(); const k = m.clone().multiply(c.matrix); if (c.isGroup) { if (!vifs.has(c)) absorbe(c, cible, k, L); continue; } if (!c.isMesh || eyes.includes(c) || c.material.map) continue; const q = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone(), n = q.attributes.position.count, A = new Float32Array(n * 3), v = q.attributes.color, r = c.material.color; for (let i = 0; i < n; i++) { A[i * 3] = r.r * (v ? v.getX(i) : 1); A[i * 3 + 1] = r.g * (v ? v.getY(i) : 1); A[i * 3 + 2] = r.b * (v ? v.getZ(i) : 1); } for (const t of Object.keys(q.attributes)) if (t !== 'position' && t !== 'normal') q.deleteAttribute(t); q.setAttribute('color', new THREE.BufferAttribute(A, 3)); L.push(q.applyMatrix4(k)); c.removeFromParent(); } };
  const vifs = new Set([body, torso, head]); arms.forEach(a => vifs.add(a.sh).add(a.el)); legs.forEach(l => vifs.add(l.hp).add(l.kn).add(l.ft));
  for (const g of vifs) { const L = []; absorbe(g, g, new THREE.Matrix4(), L); if (L.length) { const m = new THREE.Mesh(mergeGeometries(L), uni); m.castShadow = m.receiveShadow = true; g.add(m); } }
  // carte tenue à deux mains, visible quand on la consulte
  const feuille = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.006, 0.24), lam({ color: 0xf3ecd8 })); feuille.position.set(0, 0.2, -0.36); feuille.rotation.x = 0.5; feuille.visible = false; feuille.castShadow = true; torso.add(feuille);

  const st = { blink: 2, a: 0, run: 0, air: 0, las: 0, mains: 0, treb: 0, carte: 0, drop: 0, assis: 0, t: 0 };
  // S : le coureur (course.js) ; o.carte : il lit la carte ; o.assis : il est assis sur le rondin du bivouac
  function animer(S, dt, o = {}) {
    if (dt <= 0) return; const L = (a, b, k) => a + (b - a) * Math.min(1, dt * k); st.t += dt; const t = st.t, v = S.v, ph = S.ph;
    group.position.set(S.x, S.y, S.z); group.rotation.y = S.cap + Math.PI;
    const a = st.a = L(st.a, clamp(v / 1.3), 9), run = st.run = L(st.run, smooth(2.45, 3.85, v * (S.pente > 0.05 ? 1 + S.pente * 1.6 : 1)), 6), vif = smooth(3.5, 6, v), spr = smooth(6.4, 8.6, v); st.air = L(st.air, S.air ? 1 : 0, 13); st.treb = L(st.treb, S.treb > 0 ? 1 : 0, S.treb > 0 ? 16 : 5); st.carte = L(st.carte, o.carte ? 1 : 0, 7); st.assis = L(st.assis, o.assis ? 1 : 0, 6); const as = st.assis;
    const las = st.las = L(st.las, S.vide || S.souffle < 0.2 ? 1 : 0, 2.2), rai = smooth(0.2, 0.36, S.pente) * (1 - run) * a, desc = smooth(-0.12, -0.35, S.pente) * run, A = (0.48 + run * 0.2 + vif * 0.1 + spr * 0.2) * a, hal = 0.5 - 0.5 * Math.cos(t * lerp(2.1, 7.5, 1 - S.souffle));   // le buste se soulève au rythme du souffle
    let pitch = -(0.05 + run * 0.12 + vif * 0.04 + spr * 0.09) * a - clamp(S.pente, -0.3, 0.5) * 0.34 * a - rai * 0.22, headX = Math.sin(t * 0.8) * 0.03 + run * 0.1 * a + rai * 0.2; const hipX = [0, 0], knee = [0, 0], footX = [0, 0], armX = [0, 0], armZ = [0.1, 0.1], elb = [0, 0];
    for (let i = 0; i < 2; i++) { const p = ph + i * Math.PI, sw = Math.cos(p); hipX[i] = Math.sin(p) * A + (clamp(S.pente, 0, 0.5) * 0.45 + spr * 0.28) * a * Math.max(0, sw); knee[i] = -(Math.pow(Math.max(0, sw), 1.4) * (0.85 + run * 0.6 + vif * 0.2 + spr * 0.3) + 0.08 + desc * 0.16) * a; footX[i] = clamp(-(hipX[i] + knee[i]) * 0.7 + Math.max(0, sw) * 0.25 * a - Math.max(0, -Math.sin(p)) * Math.max(0, -sw) * 0.5 * a, -0.9, 0.6);
      armX[i] = -Math.sin(p) * (0.36 + run * 0.34 + vif * 0.12 + spr * 0.34) * a; elb[i] = 0.18 + run * (1.05 + spr * 0.3) * a + Math.max(0, armX[i]) * 0.5; armZ[i] += desc * 0.42;
      if (rai > 0.01) { armX[i] = lerp(armX[i], 0.42 + Math.sin(p) * 0.22, rai); elb[i] = lerp(elb[i], 0.32, rai); armZ[i] = lerp(armZ[i], 0.05, rai); }   // forte pente : les mains poussent sur les cuisses
      const rep = las * (1 - a); if (rep > 0.01) { hipX[i] = lerp(hipX[i], 0.5, rep); knee[i] = lerp(knee[i], -0.36, rep); footX[i] = lerp(footX[i], -0.14, rep); armX[i] = lerp(armX[i], 0.95, rep); elb[i] = lerp(elb[i], 0.12, rep); armZ[i] = lerp(armZ[i], 0.08, rep); }
      if (st.air > 0.01) { hipX[i] = lerp(hipX[i], 0.75 - i * 1.15, st.air); knee[i] = lerp(knee[i], -0.75, st.air); footX[i] = lerp(footX[i], -0.3, st.air); armX[i] = lerp(armX[i], i ? 0.8 : -0.4, st.air); armZ[i] = lerp(armZ[i], 0.6, st.air); elb[i] = lerp(elb[i], 0.7, st.air); }
      if (st.treb > 0.01) { armX[i] = lerp(armX[i], 1.1 + Math.sin(t * 17 + i * 2) * 0.5, st.treb); armZ[i] = lerp(armZ[i], 0.95, st.treb); elb[i] = lerp(elb[i], 0.25, st.treb); }
      if (st.carte > 0.01) { armX[i] = lerp(armX[i], 0.62, st.carte); elb[i] = lerp(elb[i], 0.95, st.carte); armZ[i] = lerp(armZ[i], -0.12, st.carte); }
      if (as > 0.01) { hipX[i] = lerp(hipX[i], 1.68 - i * 0.08, as); knee[i] = lerp(knee[i], -1.58 + i * 0.2, as); footX[i] = lerp(footX[i], -0.06, as); armX[i] = lerp(armX[i], 0.82 + Math.sin(t * 0.7 + i) * 0.03, as); elb[i] = lerp(elb[i], 0.5, as); armZ[i] = lerp(armZ[i], 0.02, as); } }
    pitch = lerp(pitch, -0.62, las * (1 - a)); pitch -= st.treb * 0.42; headX += st.carte * -0.3 + las * (1 - a) * 0.25 + st.treb * 0.3; feuille.visible = st.carte > 0.5; pitch = lerp(pitch, -0.2, as); headX = lerp(headX, -0.02 + Math.sin(t * 0.35) * 0.08, as);
    const bob = Math.abs(Math.cos(ph)) * (0.03 + run * 0.045) * a - desc * 0.03, twist = Math.sin(ph) * (0.12 + run * 0.05) * a, roll = Math.cos(ph) * 0.035 * a - clamp(S.vire * v * 0.022, -0.3, 0.3) + S.eq * Math.sin(t * 11) * 0.12;
    body.position.y = lerp(MARIN_HIP + bob - las * (1 - a) * 0.05, 0.31, as); body.rotation.x = L(body.rotation.x, pitch, 9); torso.rotation.y = L(torso.rotation.y, twist, 12); body.rotation.z = L(body.rotation.z, roll, 9); torso.scale.setScalar(1 + hal * 0.022 * (1.2 - S.souffle)); head.rotation.x = L(head.rotation.x, headX, 6); head.rotation.y = L(head.rotation.y, -twist * 0.8, 10);
    legs.forEach((l, i) => { l.bh = L(l.bh ?? 0, hipX[i], 20 + spr * 16); l.bk = L(l.bk ?? 0, knee[i], 20 + spr * 16); l.bf = L(l.bf ?? 0, footX[i], 12); l.hp.rotation.x = l.bh - body.rotation.x * 0.85; l.kn.rotation.x = l.bk; l.ft.rotation.x = l.bf; });
    // pieds posés sur le relief : le bassin descend vers le pied le plus bas, l'autre jambe plie, semelle à plat
    const ik = !S.air && as < 0.05, gy = [0, 0], sl = [0, 0]; if (ik) { root.updateMatrixWorld(true); const fx = Math.sin(S.cap), fz = Math.cos(S.cap); legs.forEach((l, i) => { l.ft.getWorldPosition(_v); gy[i] = clamp((hauteur(_v.x, _v.z) - S.y) / MARIN_K, -0.3, 0.3); sl[i] = Math.atan2(hauteur(_v.x + fx * 0.15, _v.z + fz * 0.15) - hauteur(_v.x - fx * 0.15, _v.z - fz * 0.15), 0.3); }); }
    st.drop = L(st.drop, ik ? Math.min(gy[0], gy[1], 0) * (1 - run * 0.45) : 0, 12); body.position.y += st.drop;
    legs.forEach((l, i) => { const app = Math.max(0, -Math.cos(ph + i * Math.PI)) * a + 1 - a; l.ik = L(l.ik ?? 0, ik ? Math.max(0, gy[i] - st.drop) : 0, 16); l.sl = L(l.sl ?? 0, ik ? clamp(sl[i], -0.6, 0.6) * app : 0, 12); if (l.ik < 0.002 && Math.abs(l.sl) < 0.002) return;
      const A = 0.27, B = 0.29, k0 = -l.bk, d0 = Math.sqrt(A * A + B * B + 2 * A * B * Math.cos(k0)), d1 = Math.max(0.3, d0 - l.ik), k1 = Math.acos(clamp((d1 * d1 - A * A - B * B) / (2 * A * B), -1, 1)), al = k => Math.atan2(B * Math.sin(k), A + B * Math.cos(k)), dh = al(k1) - al(k0), dk = -(k1 - k0); l.hp.rotation.x += dh; l.kn.rotation.x += dk; l.ft.rotation.x = l.bf - dh - dk + l.sl; });
    arms.forEach((q, i) => { q.sh.rotation.x = L(q.sh.rotation.x, armX[i], 13 + spr * 14); q.sh.rotation.z = L(q.sh.rotation.z, armZ[i] * q.s, 10); q.el.rotation.x = L(q.el.rotation.x, elb[i], 12); });
    st.blink -= dt; if (st.blink < 0) st.blink = 2 + Math.random() * 3; eyes.forEach(e => { e.scale.y = st.blink < 0.12 ? 0.2 : 1; });
  }
  return { group, animer };
}
