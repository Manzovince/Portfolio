// Capteurs du téléphone → accélération ressentie par les dés dans le repère de l'écran (cm/s²).
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const capteurs = { etat: 'inconnu', vu: 0, gain: 1 }; // inconnu | a-demander | ok | refuse | absent
let brut = { x: 0, y: 0, z: 0 }, grav = null, t0 = 0, simu = null;

function recoit(e) {
  let a = e.acceleration, x, y, z;
  if (a && a.x != null) ({ x, y, z } = a);
  else { // pas de gyroscope : on retire nous-mêmes la gravité avec un filtre lent
    a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
    grav = grav || { x: a.x, y: a.y, z: a.z };
    for (const k of 'xyz') grav[k] += (a[k] - grav[k]) * .08;
    x = a.x - grav.x; y = a.y - grav.y; z = a.z - grav.z;
  }
  if (IOS) { x = -x; y = -y; z = -z; } // Safari donne les axes à l'envers de la norme
  const r = -((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180), c = Math.cos(r), s = Math.sin(r);
  brut = { x: x * c - y * s, y: x * s + y * c, z }; t0 = performance.now();
  capteurs.vu++; capteurs.etat = 'ok';
}
export function prepare() {
  if (typeof DeviceMotionEvent === 'undefined' || !matchMedia('(pointer: coarse)').matches) { capteurs.etat = 'absent'; return; }
  if (typeof DeviceMotionEvent.requestPermission === 'function') capteurs.etat = 'a-demander';
  else ecoute();
}
const ecoute = () => addEventListener('devicemotion', recoit);
/** À appeler dans un geste de l'utilisateur (iPhone). */
export async function demande() {
  if (capteurs.etat === 'ok' || typeof DeviceMotionEvent?.requestPermission !== 'function') return capteurs.etat;
  try { const r = await DeviceMotionEvent.requestPermission(); if (r === 'granted') { ecoute(); capteurs.etat = 'ok'; } else capteurs.etat = 'refuse'; }
  catch { /* pas encore dans un geste valable */ }
  return capteurs.etat;
}
export function simule(duree = .85) { // secousse de secours : espace ou bouton
  const a = Math.random() * 6.28; simu = { t: 0, d: duree, a, f: 26 + Math.random() * 7, p: Math.random() * 6 };
}
export function acceleration(dt) {
  let { x, y, z } = performance.now() - t0 < 120 ? brut : { x: 0, y: 0, z: 0 };
  if (simu) {
    simu.t += dt; const e = Math.sin(Math.min(1, simu.t / simu.d) * Math.PI) ** .5, w = simu.t * simu.f + simu.p, b = simu.a + Math.sin(simu.t * 5) * 1.1;
    x += Math.cos(b) * Math.sin(w) * 42 * e; y += Math.sin(b) * Math.sin(w) * 46 * e; z += Math.cos(w * 1.13) * 26 * e;
    if (simu.t > simu.d) simu = null;
  }
  const n = Math.hypot(x, y, z), seuil = 2.4; // sous ce seuil : tremblement de la main, on l'ignore
  if (n < seuil) return { x: 0, y: 0, z: 0 };
  const k = -Math.min(1, 65 / n) * (n - seuil) / n * 85 * capteurs.gain; // inertie : les dés partent à l'opposé du téléphone
  return { x: x * k, y: y * k, z: z * k };
}
