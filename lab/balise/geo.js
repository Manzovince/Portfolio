// Calculs géographiques, GPX, estimation de durée, soleil.
export const rad = d => d * Math.PI / 180;
const deg = r => r * 180 / Math.PI;
const R = 6371000;

export function dist(a, b) {
  const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function bearing(a, b) {
  const f1 = rad(a[0]), f2 = rad(b[0]), dl = rad(b[1] - a[1]);
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

// ---------- GPX ----------
export function parseGpx(text, fallbackName = 'Parcours') {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Ce fichier GPX est illisible.');
  const read = el => {
    const e = el.getElementsByTagName('ele')[0];
    const t = el.getElementsByTagName('time')[0];
    return [+el.getAttribute('lat'), +el.getAttribute('lon'),
      e ? parseFloat(e.textContent) : null, t ? Date.parse(t.textContent) || null : null];
  };
  let pts = [...doc.getElementsByTagName('trkpt')].map(read);
  if (pts.length < 2) pts = [...doc.getElementsByTagName('rtept')].map(read);
  pts = pts.filter(p => isFinite(p[0]) && isFinite(p[1])).map(p => [p[0], p[1], isFinite(p[2]) ? p[2] : null]);
  if (pts.length < 2) throw new Error('Aucune trace trouvée dans ce fichier.');
  const wpts = [...doc.getElementsByTagName('wpt')].map(el => ({
    lat: +el.getAttribute('lat'), lon: +el.getAttribute('lon'),
    name: el.getElementsByTagName('name')[0]?.textContent?.trim() || '',
  })).filter(w => isFinite(w.lat) && isFinite(w.lon));
  const nameEl = doc.querySelector('metadata > name') || doc.querySelector('trk > name') || doc.querySelector('rte > name');
  const name = nameEl?.textContent?.trim() || fallbackName;
  return { name, pts: decimate(pts, 3), wpts };
}

export function decimate(pts, min) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) if (dist(out[out.length - 1], pts[i]) >= min) out.push(pts[i]);
  out.push(pts[pts.length - 1]);
  return out;
}

export function toGpx(name, track) {
  const esc = s => String(s).replace(/[<&>"]/g, c => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;', '"': '&quot;' }[c]));
  const pts = track.map(p => `      <trkpt lat="${p[0].toFixed(6)}" lon="${p[1].toFixed(6)}">` +
    (p[2] != null ? `<ele>${p[2].toFixed(1)}</ele>` : '') +
    (p[3] ? `<time>${new Date(p[3]).toISOString()}</time>` : '') + '</trkpt>').join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Balise" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${esc(name)}</name></metadata>
  <trk><name>${esc(name)}</name>
    <trkseg>
${pts}
    </trkseg>
  </trk>
</gpx>
`;
}

// ---------- Analyse d'un tracé ----------
export function analyse(pts) {
  const n = pts.length;
  const cum = new Float64Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + dist(pts[i - 1], pts[i]);
  const total = cum[n - 1];

  // altitudes : interpolation des trous
  const known = [];
  for (let i = 0; i < n; i++) if (pts[i][2] != null) known.push(i);
  const hasEle = known.length >= Math.max(2, n * 0.5);
  const raw = new Float64Array(n);
  if (hasEle) {
    let k = 0;
    for (let i = 0; i < n; i++) {
      while (k < known.length - 1 && known[k + 1] <= i) k++;
      const a = known[k], b = known[Math.min(k + 1, known.length - 1)];
      if (i <= a || a === b) raw[i] = pts[a][2];
      else raw[i] = pts[a][2] + (pts[b][2] - pts[a][2]) * (cum[i] - cum[a]) / ((cum[b] - cum[a]) || 1);
    }
  }
  // lissage sur ±30 m
  const ele = new Float64Array(n);
  let lo = 0, hi = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    while (hi < n && cum[hi] <= cum[i] + 30) sum += raw[hi++];
    while (cum[lo] < cum[i] - 30) sum -= raw[lo++];
    ele[i] = sum / (hi - lo);
  }
  // dénivelés cumulés avec hystérésis de 2 m
  const cumUp = new Float64Array(n), cumDown = new Float64Array(n);
  let up = 0, down = 0, ref = ele[0];
  for (let i = 1; i < n; i++) {
    const d = ele[i] - ref;
    if (d >= 2) { up += d; ref = ele[i]; } else if (d <= -2) { down -= d; ref = ele[i]; }
    cumUp[i] = up; cumDown[i] = down;
  }
  let min = Infinity, max = -Infinity;
  for (const e of ele) { if (e < min) min = e; if (e > max) max = e; }
  return { pts, cum, total, ele, cumUp, cumDown, up, down, min, max, hasEle,
    loop: dist(pts[0], pts[n - 1]) < 250 };
}

function idxAt(cum, along) {
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= along) lo = m; else hi = m; }
  return lo;
}
export function valueAt(arr, cum, along) {
  along = Math.max(0, Math.min(cum[cum.length - 1], along));
  const i = idxAt(cum, along), j = Math.min(i + 1, cum.length - 1);
  const t = (along - cum[i]) / ((cum[j] - cum[i]) || 1);
  return arr[i] + (arr[j] - arr[i]) * t;
}
export function pointAt(r, along) {
  along = Math.max(0, Math.min(r.total, along));
  const i = idxAt(r.cum, along), j = Math.min(i + 1, r.pts.length - 1);
  const t = (along - r.cum[i]) / ((r.cum[j] - r.cum[i]) || 1);
  return [r.pts[i][0] + (r.pts[j][0] - r.pts[i][0]) * t, r.pts[i][1] + (r.pts[j][1] - r.pts[i][1]) * t];
}

// Projection d'une position sur le tracé. `hint` = progression précédente :
// on préfère rester près d'elle (boucles, allers-retours qui se superposent).
export function snap(r, p, hint) {
  const kx = Math.cos(rad(p[0])) * 111320, ky = 110574;
  let best = null;
  for (let i = 0; i < r.pts.length - 1; i++) {
    const A = r.pts[i], B = r.pts[i + 1];
    const ax = (A[1] - p[1]) * kx, ay = (A[0] - p[0]) * ky;
    const dx = (B[1] - A[1]) * kx, dy = (B[0] - A[0]) * ky;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    const along = r.cum[i] + t * (r.cum[i + 1] - r.cum[i]);
    let score = d;
    if (hint != null && (along < hint - 250 || along > hint + 1500)) score += 120;
    if (!best || score < best.score) best = { score, d, along, lat: A[0] + t * (B[0] - A[0]), lon: A[1] + t * (B[1] - A[1]) };
  }
  return best;
}

// Durée de marche (norme DIN 33466) : 4 km/h à plat, 300 m/h en montée, 500 m/h en descente.
export function estimateH(m, up, down, pace = 1) {
  const h = m / 4000, v = up / 300 + down / 500;
  return (Math.max(h, v) + Math.min(h, v) / 2) / pace;
}

// Altitudes manquantes : API Open-Meteo (modèle Copernicus 90 m)
export async function fillElevation(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  const N = Math.min(300, pts.length);
  const idx = [];
  for (let k = 0; k < N; k++) {
    const target = cum[cum.length - 1] * k / (N - 1);
    idx.push(Math.min(pts.length - 1, idxAt(cum, target)));
  }
  const ele = [];
  for (let s = 0; s < idx.length; s += 100) {
    const chunk = idx.slice(s, s + 100);
    const url = 'https://api.open-meteo.com/v1/elevation?latitude=' + chunk.map(i => pts[i][0].toFixed(5)).join(',') +
      '&longitude=' + chunk.map(i => pts[i][1].toFixed(5)).join(',');
    const res = await fetch(url);
    if (!res.ok) throw new Error('Altitudes indisponibles');
    ele.push(...(await res.json()).elevation);
  }
  const sc = idx.map(i => cum[i]);
  return pts.map((p, i) => [p[0], p[1], Math.round(valueAt(ele, sc, cum[i]))]);
}

// ---------- Soleil (équation de lever/coucher, précision ~1 min) ----------
export function sunTimes(date, lat, lon) {
  const noon = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const n = Math.round(noon / 864e5 + 2440587.5 - 2451545 + 0.0008);
  const Js = n - lon / 360;
  const M = (357.5291 + 0.98560028 * Js) % 360;
  const C = 1.9148 * Math.sin(rad(M)) + 0.02 * Math.sin(rad(2 * M)) + 0.0003 * Math.sin(rad(3 * M));
  const L = (M + C + 180 + 102.9372) % 360;
  const Jt = 2451545 + Js + 0.0053 * Math.sin(rad(M)) - 0.0069 * Math.sin(rad(2 * L));
  const sd = Math.sin(rad(L)) * Math.sin(rad(23.4397));
  const cd = Math.cos(Math.asin(sd));
  const cw = (Math.sin(rad(-0.833)) - Math.sin(rad(lat)) * sd) / (Math.cos(rad(lat)) * cd);
  if (cw < -1 || cw > 1) return null;
  const w = deg(Math.acos(cw));
  const toDate = J => new Date((J - 2440587.5) * 864e5);
  return { rise: toDate(Jt - w / 360), set: toDate(Jt + w / 360) };
}

// ---------- Tuiles pour le hors-ligne ----------
export function tilesAlong(pts, zMin, zMax, pad = 1) {
  const set = new Set();
  for (let z = zMin; z <= zMax; z++) {
    const n = 2 ** z;
    const pr = z >= 15 ? 0 : pad;
    for (const p of pts) {
      const x = Math.floor((p[1] + 180) / 360 * n);
      const s = Math.sin(rad(p[0]));
      const y = Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n);
      for (let dx = -pr; dx <= pr; dx++) for (let dy = -pr; dy <= pr; dy++) set.add(`${z}/${x + dx}/${y + dy}`);
    }
  }
  return [...set].map(k => { const [z, x, y] = k.split('/').map(Number); return { z, x, y }; });
}
