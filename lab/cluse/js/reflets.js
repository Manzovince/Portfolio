// Reflets des lacs : le paysage est rendu une seconde fois par une caméra miroir passée sous le plan de l'eau, dans une petite image,
// une image sur deux, seulement quand un lac est à l'écran et assez près. D'après Lisière (15b-reflets.js), pour des lacs à des altitudes différentes :
// c'est le lac visible le plus proche qui reflète, les autres gardent leur ciel uni.
import * as THREE from 'three';
// uniforms à donner au matériau de l'eau : image, matrice monde → image, (altitude du plan, force, brume), couleur de brume
export const REFLET = { tRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflP: { value: new THREE.Vector3(-999, 0, 0) }, uReflB: { value: new THREE.Color() } };
// à mettre en tête du fragment shader ; vW : point de l'eau, g : pente des vaguelettes, ciel : ce que l'eau reflétait jusque-là
export const REFLET_TETE = /* glsl */`uniform sampler2D tRefl; uniform mat4 uReflM; uniform vec3 uReflP, uReflB;
vec3 refleter(vec3 w, vec2 g, vec3 ciel){ float pl = smoothstep(.7, .08, abs(w.y - uReflP.x)); if (uReflP.y <= 0. || pl <= 0.) return ciel;   // l'effet s'efface peu à peu quand la rivière quitte le niveau du lac
  vec4 h = uReflM*vec4(w, 1.); vec2 q = h.xy/h.w + g*vec2(0.16, 0.34); vec4 r = texture2D(tRefl, clamp(q, 0.002, 0.998))*0.5 + texture2D(tRefl, clamp(q + vec2(0., 0.006), 0.002, 0.998))*0.25 + texture2D(tRefl, clamp(q - vec2(0., 0.006), 0.002, 0.998))*0.25;
  return mix(ciel, mix(r.rgb, uReflB*r.a, uReflP.z) + ciel*(1. - r.a), uReflP.y*pl); }
`;
// o : { renderer, scene, camera, lacs, portee, joueur (uniform du disque de transparence), taille }
export function creerReflets({ renderer, scene, camera, lacs, portee = 300, joueur, taille = 0.5, loin = camera.far }) {
  const C = new THREE.PerspectiveCamera(), fr = new THREE.Frustum(), M = new THREE.Matrix4(), sp = new THREE.Sphere(), p = new THREE.Vector3(), d = new THREE.Vector3(), u = new THREE.Vector3(), pl = new THREE.Plane(), n = new THREE.Vector3(), a4 = new THREE.Vector4(), q4 = new THREE.Vector4(), garde = new THREE.Vector3(); let rt = null, k = 0, lac = null, im = 0;
  camera.layers.enable(1);   // couche 1 : ce qui ne se reflète pas (herbes, eau)
  const choisir = () => { fr.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); let b = null, m = portee; for (const L of lacs) { const e = L.r * Math.max(L.ax || 1, L.az || 1), D = L.bord ? L.bord(camera.position) : Math.hypot(L.x - camera.position.x, L.z - camera.position.z) - e; if (D > m || camera.position.y < L.y + 0.3) continue; sp.center.set(L.x, L.y, L.z); sp.radius = e; if (fr.intersectsSphere(sp)) { m = Math.max(0, D); b = L; } } return b; };
  return { rendre(actif, w, h, brume, kb) {
    const v = actif ? choisir() : null; if (v && v !== lac && k <= 0) lac = v; k = v && v === lac ? Math.min(1, k + 0.04) : Math.max(0, k - 0.04); REFLET.uReflP.value.y = k; if (k <= 0 || !lac) return; REFLET.uReflB.value.copy(brume); REFLET.uReflP.value.z = kb; REFLET.uReflP.value.x = lac.y; if (im++ & 1 && REFLET.tRefl.value) return;
    const rw = Math.max(64, Math.round(w * taille)), rh = Math.max(64, Math.round(h * taille)); if (!rt || rt.width !== rw || rt.height !== rh) { rt?.dispose(); rt = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType }); REFLET.tRefl.value = rt.texture; }
    // caméra miroir : position, regard et haut symétriques par rapport au plan de l'eau
    C.fov = camera.fov; C.aspect = camera.aspect; C.near = camera.near; C.far = loin; C.updateProjectionMatrix(); p.copy(camera.position); p.y = 2 * lac.y - p.y; d.set(0, 0, -1).applyQuaternion(camera.quaternion); d.y = -d.y; u.set(0, 1, 0).applyQuaternion(camera.quaternion); u.y = -u.y;
    C.position.copy(p); C.up.copy(u); C.lookAt(p.add(d)); C.updateMatrixWorld(); REFLET.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(C.projectionMatrix).multiply(C.matrixWorldInverse);
    // plan de coupe oblique (Eric Lengyel) : rien de ce qui est sous l'eau n'apparaît dans le reflet
    pl.setFromNormalAndCoplanarPoint(n.set(0, 1, 0), p.set(0, lac.y - 0.05, 0)).applyMatrix4(C.matrixWorldInverse); a4.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); const e = C.projectionMatrix.elements;
    q4.set((Math.sign(a4.x) + e[8]) / e[0], (Math.sign(a4.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); a4.multiplyScalar(2 / a4.dot(q4)); e[2] = a4.x; e[6] = a4.y; e[10] = a4.z + 1; e[14] = a4.w; C.projectionMatrixInverse.copy(C.projectionMatrix).invert();
    if (joueur) { garde.copy(joueur.value); joueur.value.set(-9999, -9999, 0); } renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, C); if (joueur) joueur.value.copy(garde);
  }, get k() { return k; }, get lac() { return lac; } };
}
