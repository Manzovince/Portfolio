// Petits détails réalistes communs aux cinq jeux : herbe qui se couche sous les pas et les roues, ombre de contact au pied des choses.
// Aucune dépendance : les jeux branchent les uniforms et collent les morceaux de GLSL dans leurs matériaux.

// ── le passage du joueur : une dizaine de points au sol (x, y, z, force), le premier sous lui ; la force s'éteint en quelques secondes et l'herbe se relève
export const COUCHE_N = 10;
export function creerPassage(rayon = 0.55, duree = 4.5) {
  const v = new Float32Array(COUCHE_N * 4), b = new Float32Array(4), L = []; b[3] = rayon;
  const uniforms = { uPas: { value: v }, uPasB: { value: b } };
  // pose : le joueur touche le sol ; v : sa vitesse, plus il va vite plus les points sont espacés
  function maj(dt, x, y, z, pose, vit = 0) {
    for (const q of L) q.a += dt; while (L.length && L[L.length - 1].a > duree) L.pop();
    const q = L[0]; if (pose) { const pas = Math.max(0.45, vit * duree / (COUCHE_N - 2)); if (q && Math.hypot(q.x - x, q.z - z) > 25) L.length = 0; if (!L.length || !L[0].vif) L.unshift({ x, y, z, a: 0, vif: true, seul: true }); const t = L[0], p = L[1]; t.x = x; t.y = y; t.z = z; t.a = 0; if (t.seul || !p || Math.hypot(p.x - x, p.z - z) > pas) { if (t.seul) { t.seul = false; L.splice(1, 0, { x, y, z, a: 0, fin: true }); } else L.splice(1, 0, { x, y, z, a: 0 }); } } else if (q && q.vif) q.vif = false;
    if (L.length > COUCHE_N) L.length = COUCHE_N;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; v.fill(0); L.forEach((p, i) => { const f = 1 - p.a / duree; v[i * 4] = p.x; v[i * 4 + 1] = p.y; v[i * 4 + 2] = p.z; v[i * 4 + 3] = Math.max(0.001, f * f * (3 - 2 * f)) * (p.fin ? -1 : 1); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); });   // force négative : fin d'un tronçon (saut, départ)
    if (L.length) { b[0] = (x0 + x1) / 2; b[1] = (z0 + z1) / 2; b[2] = Math.hypot(x1 - x0, z1 - z0) / 2 + rayon + 0.2; } else b[2] = 0;
  }
  return { uniforms, maj, vider() { L.length = 0; } };
}
// à coller en tête du vertex shader, puis COUCHE_CORPS après le vent : la touffe se couche en s'écartant du passage
export const COUCHE_TETE = /* glsl */`uniform vec4 uPas[${COUCHE_N}]; uniform vec4 uPasB;
vec3 couchee(vec3 r){ vec3 o = vec3(0.); if (uPasB.z <= 0. || distance(r.xz, uPasB.xy) > uPasB.z) return o;
  for (int i = 0; i < ${COUCHE_N - 1}; i++) { vec4 a = uPas[i], b = uPas[i + 1]; if (a.w <= 0. || b.w == 0.) continue; vec2 ab = b.xz - a.xz; float t = clamp(dot(r.xz - a.xz, ab)/max(dot(ab, ab), 1e-4), 0., 1.); vec2 d = r.xz - a.xz - ab*t; float q = length(d);
    float k = (1. - smoothstep(uPasB.w*0.45, uPasB.w, q))*mix(a.w, abs(b.w), t)*smoothstep(1.4, 0.7, abs(r.y - mix(a.y, b.y, t))); if (k > o.z) o = vec3((d - ab/max(length(ab), 0.01)*0.12)/max(q, 0.12), k); }
  return o; }
`;
export const COUCHE_CORPS = /* glsl */`
#ifdef USE_INSTANCING
{ vec3 cr = (modelMatrix*vec4(instanceMatrix[3].xyz, 1.)).xyz, ck = couchee(cr);
  if (ck.z > 0.) { mat3 cm = mat3(modelMatrix)*mat3(instanceMatrix); vec3 cv = cm*transformed; float ch = max(cv.y, 0.); cv.xz += ck.xy*ch*ck.z*0.8; cv.y -= ch*ck.z*0.74; transformed = inverse(cm)*cv; } }
#endif
`;
// ── ombre de contact : là où deux surfaces se rejoignent en creux (pied d'un rocher, d'un mur, d'une chaussure), la lumière du ciel entre moins.
// La profondeur brute est affine sur un plan : la moyenne de deux points opposés moins le centre ne voit donc que les creux ; on la divise par la pente pour ne pas grossir ceux d'un sol vu en rasant.
// uCreux : x = rayon en part de hauteur d'image à 1 m, y = force (0 : coupé), z = distance où elle s'éteint
export const CREUX_TETE = /* glsl */`uniform vec3 uCreux;
float creux(sampler2D tP, vec2 uv, vec2 ech, float n, float f){
  float d0 = texture2D(tP, uv).r; if (uCreux.y <= 0. || d0 >= 0.99999) return 1.; float z = 2.*n*f/(f + n - (d0*2. - 1.)*(f - n)); if (z > uCreux.z) return 1.;
  float r = min(uCreux.x/z, 0.06), m = z*z*(f - n)/(n*f), s = 0.; vec2 e = vec2(r*ech.y/ech.x, r); if (r*ech.y < 1.2) return 1.; float ja = fract(52.9829189*fract(dot(floor(uv*ech), vec2(0.06711056, 0.00583715)))), jr = fract(ja*7.31 + 0.37);   // tournée et étirée au hasard d'un pixel à l'autre : pas de silhouettes en double
  for (int i = 0; i < 4; i++) { float a = (float(i) + ja)*0.7854; float l = mix(0.35, 1., fract(jr + float(i)*0.382)); vec2 o = vec2(cos(a), sin(a))*e*l; float da = texture2D(tP, uv + o).r, db = texture2D(tP, uv - o).r, sl = (da - db)*0.5*m/(l*0.42*r*z/uCreux.x), c = (d0 - 0.5*(da + db))*m; s += smoothstep(0.05, 0.3, c/sqrt(1. + sl*sl))*smoothstep(0.75, 0.35, c); }
  return 1. - uCreux.y*s*0.25*smoothstep(uCreux.z, uCreux.z*0.5, z); }
`;
export const creuxUniform = () => ({ value: [0, 0, 60] });
// à chaque image : le rayon suit le champ de la caméra
export const reglerCreux = (u, fov, force, rayon = 0.42, loin = 60) => { u.value[0] = rayon * 0.5 / Math.tan(fov * Math.PI / 360); u.value[1] = force; u.value[2] = loin; };
