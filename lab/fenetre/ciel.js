// Soleil, lune et couleur du ciel (diffusion de Rayleigh, de Mie et ozone).
const { sin, cos, tan, asin, atan2, exp, sqrt, max, min, PI } = Math, R = PI / 180;
export const jours = (t) => t / 864e5 - 10957.5;
const EPS = 23.4397 * R;
export const sideral = (d, lon) => (280.16 + 360.9856235 * d) * R + lon * R;
function local(ra, dec, d, lat, lon) { // vecteur est, nord, haut
  const H = sideral(d, lon) - ra, p = lat * R;
  return [-cos(dec) * sin(H), sin(dec) * cos(p) - cos(dec) * cos(H) * sin(p), sin(dec) * sin(p) + cos(dec) * cos(H) * cos(p)];
}
const equat = (l, b) => [atan2(sin(l) * cos(EPS) - tan(b) * sin(EPS), cos(l)), asin(sin(b) * cos(EPS) + cos(b) * sin(EPS) * sin(l))];
function refr(v) { const h = asin(v[2]); if (h < -.03) return v; const e = h / R, r = 1.02 / tan((e + 10.3 / (e + 5.11)) * R) / 60 * R, h2 = h + r, k = cos(h2) / cos(h); return [v[0] * k, v[1] * k, sin(h2)]; }
export function soleil(d, lat, lon) {
  const M = (357.5291 + .98560028 * d) * R, L = M + (1.9148 * sin(M) + .02 * sin(2 * M) + .0003 * sin(3 * M) + 102.9372 + 180) * R;
  return refr(local(...equat(L, 0), d, lat, lon));
}
export function lune(d, lat, lon) {
  const L = 218.316 + 13.176396 * d, M = (134.963 + 13.064993 * d) * R, F = (93.272 + 13.22935 * d) * R;
  const D = (297.850 + 12.190749 * d) * R, Ms = (357.5291 + .98560028 * d) * R;
  const l = (L + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + .658 * sin(2 * D) + .214 * sin(2 * M) - .186 * sin(Ms)) * R;
  const b = (5.128 * sin(F) + .281 * sin(M + F) + .278 * sin(M - F)) * R, dist = 385001 - 20905 * cos(M);
  const v = local(...equat(l, b), d, lat, lon), h = asin(v[2]), h2 = h - 6371 / dist * cos(h), k = cos(h2) / cos(h);
  return refr([v[0] * k, v[1] * k, sin(h2)]);
}
export function etoiles(d, lat, lon) { // local -> repère du ciel, colonnes pour WebGL
  const t = sideral(d, lon), p = lat * R, s = sin(t), c = cos(t), sp = sin(p), cp = cos(p);
  return [-s, c, 0, -sp * c, -sp * s, cp, cp * c, cp * s, sp];
}
const RE = 6371e3, RA = 6471e3, BR = [5.8e-6, 13.5e-6, 33.1e-6], BO = [.65e-6, 1.881e-6, .085e-6];
export const E0 = 20;
const sph = (h, mu, rad) => { const r = RE + h, b = r * mu, c = r * r - rad * rad, q = b * b - c; return q < 0 ? -1 : -b + sqrt(q); };
function prof(h, mu, n = 8) { // colonnes traversées vers l'espace, ou null dans l'ombre de la Terre
  const r = RE + h, b = r * mu; if (mu < 0 && r * r * (1 - mu * mu) < RE * RE) return null;
  const L = sph(h, mu, RA); let a = 0, m = 0, o = 0;
  for (let i = 0; i < n; i++) { const t0 = (i / n) ** 2 * L, t1 = ((i + 1) / n) ** 2 * L, t = (t0 + t1) / 2, y = sqrt(r * r + t * t + 2 * b * t) - RE, d = t1 - t0;
    a += exp(-y / 8000) * d; m += exp(-y / 1200) * d; o += max(0, 1 - Math.abs(y - 25e3) / 15e3) * d; }
  return [a, m, o];
}
export function transmis(h, mu, bm) { const p = prof(h, max(mu, h > 500 ? mu : -.012 + max(mu + .012, 0)), 24); return p ? BR.map((b, i) => exp(-(b * p[0] + bm * 1.1 * p[1] + BO[i] * p[2]))) : [0, 0, 0]; }
export const LW = 64, LH = 48;
export function dome(sz, bm, out) { // luminances du ciel ; x = écart d'azimut au soleil, y = hauteur
  const sx = sqrt(max(0, 1 - sz * sz)), N = 18, g = .76;
  for (let j = 0; j < LH; j++) { const e = (j / (LH - 1)) ** 2 * PI / 2, vz = sin(e), vh = cos(e), L = sph(2, max(vz, .002), RA);
    const S = []; // les colonnes vers l'observateur ne dépendent que de la hauteur
    let a = 0, m = 0, o = 0;
    for (let i = 0; i < N; i++) { const t0 = (i / N) ** 2 * L, t1 = ((i + 1) / N) ** 2 * L, t = (t0 + t1) / 2, d = t1 - t0;
      const y = max(0, sqrt((RE + 2) ** 2 + t * t + 2 * (RE + 2) * t * max(vz, .002)) - RE), dr = exp(-y / 8000) * d, dm = exp(-y / 1200) * d, doz = max(0, 1 - Math.abs(y - 25e3) / 15e3) * d;
      S.push([t, y, dr, dm, a + dr / 2, m + dm / 2, o + doz / 2]); a += dr; m += dm; o += doz; }
    for (let i = 0; i < LW; i++) { const ca = cos(i / (LW - 1) * PI), mu = vh * sx * ca + vz * sz;
      const pr = .0597 * (1 + mu * mu), pm = .1194 * (1 - g * g) * (1 + mu * mu) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5), c = [0, 0, 0];
      for (const [t, y, dr, dm, A, M, O] of S) { const r = RE + y, up = [vh * t * ca, vh * t * sqrt(1 - ca * ca), RE + 2 + vz * t], ms = (up[0] * sx + up[2] * sz) / r, q = prof(y, ms, 6); if (!q) continue;
        for (let k = 0; k < 3; k++) c[k] += exp(-(BR[k] * (A + q[0]) + bm * 1.1 * (M + q[1]) + BO[k] * (O + q[2]))) * (dr * BR[k] * (pr + .035) + dm * bm * (pm + .02)); }
      const n = (j * LW + i) * 3; for (let k = 0; k < 3; k++) out[n + k] = c[k] * E0; } }
  return out;
}
