// Vue 3D inclinée autour d'un spot : relief 10 m (Litto3D / IGN), relief ×1,5, surface de l'eau translucide.
import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';

export function open(canvas, { sp, half, step, zf, depthColor, T }) {
  const EX = 2, n = Math.round(half * 2 / step) + 1;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const dark = T.bg !== '#f6f5f1';
  scene.background = new THREE.Color(T.bg);
  scene.fog = new THREE.Fog(T.bg, half * 3.5, half * 7);

  // grille : x vers l'est, z vers le sud (repère three), y vers le haut
  const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3);
  const paper = T.paper.map((c) => c / 255), high = T.high.map((c) => c / 255);
  let zmin = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + i * step, y = half - j * step;
    let z = zf(sp.x + x, sp.y + y); if (z === null || isNaN(z)) z = 0;
    zmin = Math.min(zmin, z);
    const k = (j * n + i) * 3;
    pos[k] = x; pos[k + 1] = z * EX; pos[k + 2] = -y;
    if (z > 0) { const f = Math.min(1, z / 400); col[k] = paper[0] + (high[0] - paper[0]) * f; col[k + 1] = paper[1] + (high[1] - paper[1]) * f; col[k + 2] = paper[2] + (high[2] - paper[2]) * f; }
    else { const c = depthColor(-z); col[k] = c[0] / 255; col[k + 1] = c[1] / 255; col[k + 2] = c[2] / 255; }
  }
  const idx = [];
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  scene.add(ground);
  // bords du bloc, comme une maquette découpée
  const base = zmin * EX - 40, sk = [], edge = (a) => [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]];
  const sides = [[...Array(n).keys()].map((i) => i), [...Array(n).keys()].map((i) => i * n + n - 1), [...Array(n).keys()].map((i) => (n - 1) * n + n - 1 - i), [...Array(n).keys()].map((i) => (n - 1 - i) * n)];
  for (const sd of sides) for (let k = 0; k < sd.length - 1; k++) {
    const A = edge(sd[k]), B = edge(sd[k + 1]);
    sk.push(...A, ...B, A[0], base, A[2], B[0], base, B[2], A[0], base, A[2], ...B);
  }
  const skg = new THREE.BufferGeometry(); skg.setAttribute('position', new THREE.Float32BufferAttribute(sk, 3)); skg.computeVertexNormals();
  scene.add(new THREE.Mesh(skg, new THREE.MeshBasicMaterial({ color: dark ? 0x0e141b : 0xd9d5cb, side: THREE.DoubleSide })));

  // isobathes tous les 10 m : lignes posées sur le fond
  const lines = [];
  for (let L = 10; L < -zmin; L += 10) {
    const segs = [], zL = -L;
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const p = (a) => [pos[a * 3], pos[a * 3 + 1] / EX, pos[a * 3 + 2]];
      const q = [p(j * n + i), p(j * n + i + 1), p((j + 1) * n + i + 1), p((j + 1) * n + i)];
      const cut = [];
      for (let e = 0; e < 4; e++) { const A = q[e], B = q[(e + 1) % 4]; if ((A[1] > zL) !== (B[1] > zL)) { const f = (zL - A[1]) / (B[1] - A[1]); cut.push(A[0] + (B[0] - A[0]) * f, zL * EX + 0.6, A[2] + (B[2] - A[2]) * f); } }
      if (cut.length >= 6) segs.push(...cut.slice(0, 6));
    }
    if (!segs.length) continue;
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    const ls = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: dark ? 0xbcd6ea : 0x1d3f5c, transparent: true, opacity: L % 50 === 0 ? 0.55 : 0.22 }));
    scene.add(ls); lines.push(ls);
  }

  // surface de l'eau
  const water = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), new THREE.MeshBasicMaterial({ color: dark ? 0x7fb3d9 : 0x4f8fbf, transparent: true, opacity: dark ? 0.1 : 0.14, depthWrite: false, side: THREE.DoubleSide }));
  water.rotation.x = -Math.PI / 2; scene.add(water);

  // repère du spot : fil vertical jusqu'au fond
  const zs = zf(sp.ex ?? sp.x, sp.ey ?? sp.y) ?? 0, mx = (sp.ex ?? sp.x) - sp.x, my = (sp.ey ?? sp.y) - sp.y;
  const pin = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(mx, 40, -my), new THREE.Vector3(mx, Math.min(0, zs) * EX, -my)]), new THREE.LineBasicMaterial({ color: 0xb4513a }));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12), new THREE.MeshBasicMaterial({ color: 0xb4513a }));
  ball.position.set(mx, 40, -my); scene.add(pin, ball);

  scene.add(new THREE.HemisphereLight(dark ? 0x9fb4c8 : 0xffffff, dark ? 0x10161e : 0x8a8f96, dark ? 0.8 : 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, dark ? 1.3 : 2.2); sun.position.set(-900, 500, -700); scene.add(sun);   // lumière rasante du nord-ouest

  const camera = new THREE.PerspectiveCamera(45, 1, 5, 20000);
  // caméra côté terre, regardant vers le large
  const sea = (sp.sea ?? 180) * Math.PI / 180, dist = 2300;
  camera.position.set(mx - Math.sin(sea) * dist * 0.6, 1500, -my + Math.cos(sea) * dist * 0.6);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(mx + Math.sin(sea) * 200, Math.min(0, zs) * EX * 0.5, -my - Math.cos(sea) * 200);
  controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 150; controls.maxDistance = 6000;
  controls.update();

  let alive = true;
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  size(); addEventListener('resize', size);
  renderer.setAnimationLoop(() => { if (!alive) return; controls.update(); renderer.render(scene, camera); });
  return {
    dispose() {
      alive = false; renderer.setAnimationLoop(null); removeEventListener('resize', size); controls.dispose();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      renderer.dispose();
    },
  };
}
