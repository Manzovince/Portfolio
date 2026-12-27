'use strict';
// Baignade : prévisions jour par jour (jusqu'à 15 jours) sur les plages nommées du secteur, et meilleur créneau de 3 h.
// Houle : Météo-France ~9 jours, puis ECMWF recalé sur Météo-France (voir loadWeather dans app.js).

const SWIM_H = 3, SURE = 7;                    // durée du créneau ; au-delà de SURE jours, une simple tendance
let beaches = null, swimSeq = -1, swimCache = new Map();

function loadBeaches() {
  beaches = [];
  for (const p of S.places) {
    if (p.k !== 'plage' || !p.n) continue;
    const e = waterNear(p.x, p.y); if (!e) continue;
    const b = { n: p.n, x: p.x, y: p.y, ex: e[0], ey: e[1], depth: 3, rade: false };
    b.exp = DIRS.map((_, i) => clamp(Math.log(1 + fetchDist(b.ex, b.ey, i * 22.5) / 200) / Math.log(1 + 100000 / 200), 0, 1));
    let bd = 1e18; for (const sc of SECTORS) { const d = (sc.x - b.x) ** 2 + (sc.y - b.y) ** 2; if (d < bd) { bd = d; b.sector = sc; } }
    beaches.push(b);
  }
}
function waterNear(x0, y0) {
  for (let r = 0; r <= 300; r += 20) for (let a = 0; a < 360; a += r ? 15 : 360) {
    const x = x0 + Math.sin(a * RAD) * r, y = y0 + Math.cos(a * RAD) * r, z = zOv(x, y);
    if (z !== null && z <= -1.5) return [x, y];
  }
  return null;
}

// Agrément de baignade, 0–100 : mer sur place 30, vent 18, ressenti de l'air 24, eau 16, soleil 12, moins la pluie.
function swimAt(b, i) {
  const e = estimate(b, i), w = b.sector.w;
  const air = val(w.apparent_temperature, i) ?? 15, temp = val(w.temperature_2m, i) ?? air, cloud = val(w.cloud_cover, i) ?? 50;
  const rain = w.precipitation[i] || 0, storm = (w.weather_code[i] || 0) >= 95;
  let rain48 = 0; for (let k = Math.max(0, i - 48); k < i; k++) rain48 += w.precipitation[k] || 0;
  const wind = e.wind * (0.45 + 0.55 * b.exp[Math.round((((e.wd % 360) + 360) % 360) / 22.5) % 16]);
  const u = (v, a, z) => clamp((v - a) / (z - a), 0, 1);
  let s = 30 * (1 - u(e.hsSpot, 0.1, 1)) + 18 * (1 - u(wind, 4, 20)) + 24 * u(air, 5, 27) + 16 * u(e.sst ?? 16, 12, 25) + 12 * (1 - cloud / 100);
  s -= Math.min(20, rain * 12) + (rain48 > 10 ? 8 : 0);
  if (e.hsSpot > 1) s = Math.min(s, 25);
  if (storm) s = Math.min(s, 10);
  return { s: clamp(s, 0, 100), hs: e.hsSpot, wind: e.wind, wd: e.wd, temp, cloud, rain, sst: e.sst, storm };
}

function swimForecast(sc) {
  if (!beaches) loadBeaches();
  if (swimSeq !== S.wx.seq) { swimCache.clear(); swimSeq = S.wx.seq; }
  const now = Math.floor(Date.now() / 3600000) * 3600000, key = sc.n + now;
  if (swimCache.has(key)) return swimCache.get(key);
  // du plus proche au plus loin du secteur : à égalité, la plage la plus proche passe devant
  const dist = (b) => (b.x - sc.x) ** 2 + (b.y - sc.y) ** 2;
  const mine = beaches.filter((b) => b.sector === sc).sort((a, b) => dist(a) - dist(b)), days = [];
  for (const [rise, set] of S.wx.sun) {
    if (set < now) continue;
    const hours = [];
    for (let k = hourIdx(rise); k <= S.wx.end && S.wx.t[k] + 3600000 <= set; k++) if (S.wx.t[k] >= now) hours.push(k);
    if (S.wx.t[S.wx.end] < set - 3600000) break;                     // journée incomplète en bout de prévision
    const day = { t: rise, off: Math.round((new Date(rise).setHours(12, 0, 0, 0) - new Date().setHours(12, 0, 0, 0)) / 864e5), best: null };
    if (hours.length >= SWIM_H) for (const b of mine) {
      const v = hours.map((k) => swimAt(b, k));
      for (let j = 0; j + SWIM_H <= v.length; j++) {
        const q = v.slice(j, j + SWIM_H), s = q.reduce((a, o) => a + o.s, 0) / SWIM_H;
        if (!day.best || s > day.best.s + 0.5) day.best = { s, b, t0: S.wx.t[hours[j]], q };
      }
    }
    if (day.best) {
      const k0 = hourIdx(day.best.t0), names = new Set();            // plages équivalentes sur ce créneau
      for (const b of mine) { let a = 0; for (let j = 0; j < SWIM_H; j++) a += swimAt(b, k0 + j).s; if (a / SWIM_H > day.best.s - 2) names.add(b.n); }
      day.best.names = [day.best.b.n, ...[...names].filter((n) => n !== day.best.b.n)];
      const { q } = day.best, avg = (f) => q.reduce((a, o) => a + f(o), 0) / q.length;
      Object.assign(day.best, { hs: Math.max(...q.map((o) => o.hs)), wind: avg((o) => o.wind), wd: q[1].wd, temp: avg((o) => o.temp), cloud: avg((o) => o.cloud), rain: q.reduce((a, o) => a + o.rain, 0), sst: q[1].sst, storm: q.some((o) => o.storm) });
    }
    days.push(day);
  }
  const top = (l) => l.filter((d) => d.best).reduce((a, d) => (!a || d.best.s > a.best.s ? d : a), null);
  const best = top(days.filter((d) => d.off < SURE)) || top(days), late = top(days.filter((d) => d.off >= SURE));
  const out = { days, best, late: best && late && late !== best && late.best.s > best.best.s + 5 ? late : null };
  swimCache.set(key, out);
  return out;
}

const dayName = (d, long) => d.off === 0 ? "aujourd'hui" : d.off === 1 ? 'demain' : new Date(d.t).toLocaleDateString('fr-FR', d.off < 7 && long ? { weekday: 'long', day: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' });
const slot = (b) => { const h = new Date(b.t0).getHours(); return `${h} h – ${h + SWIM_H} h`; };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const seaWord = (h) => h < 0.2 ? 'mer calme' : h < 0.5 ? 'mer peu agitée' : h < 1 ? 'mer agitée' : 'mer forte';
const sky = (b) => b.storm ? 'orage' : b.rain > 0.3 ? 'pluie' : b.cloud < 30 ? 'soleil' : b.cloud < 70 ? 'éclaircies' : 'couvert';
const facts = (b) => `${seaWord(b.hs)} (${fr(b.hs)} m) · vent ${Math.round(b.wind)} nd ${card(b.wd)} · ${sky(b)} · air ${Math.round(b.temp)} °C${b.sst == null ? '' : ` · eau ${fr(b.sst)} °C`}`;

const where = (b, max = 3) => { const n = b.names.slice(0, max), more = b.names.length - n.length; return n.join(', ') + (more > 0 ? ` et ${more} autre${more > 1 ? 's' : ''} à l'abri` : ''); };

function renderSwim(sc) {
  const el = $('swim'), f = swimForecast(sc);
  el.hidden = !f.best; $('cSwimMini').textContent = '';
  if (!f.best) return;
  const B = f.best.best;
  $('cSwimMini').innerHTML = `Baignade : au mieux <b>${dayName(f.best)}, ${slot(B)}</b>`;
  $('swimWhen').textContent = `${cap(dayName(f.best, true))}, ${slot(B)}`;
  $('swimWhere').textContent = where(B);
  $('swimFacts').textContent = cap(facts(B));
  $('swimBest').onclick = () => {
    pickTime(B.t0); S.beach = B.b;
    S.view.s = Math.max(S.view.s, VW < 640 ? 0.3 : 0.4); S.view.cx = B.b.x; S.view.cy = B.b.y; clampView();
    if (VW < 640 && !$('cond').classList.contains('closed')) $('condToggle').click();
    draw();
  };
  const cur = new Date(S.t).toDateString(), ol = $('swimDays');
  let sel = null;
  ol.innerHTML = '';
  for (const d of f.days) {
    const dt = new Date(d.t), on = dt.toDateString() === cur, s = d.best ? d.best.s : 0;
    if (on) sel = d;
    const li = document.createElement('li'), bt = document.createElement('button');
    bt.className = (d === f.best ? 'top ' : '') + (d.off >= SURE ? 'late' : '');
    bt.setAttribute('aria-pressed', on);
    bt.setAttribute('aria-label', `${dayName(d, true)} : ${d.best ? `${slot(d.best)}, ${facts(d.best)}` : 'plus de créneau de jour'}`);
    bt.innerHTML = `<span class="col"><i style="height:${s ? Math.round(clamp((s - 30) / 60, 0.06, 1) * 100) : 0}%"></i></span><span class="dn">${dt.toLocaleDateString('fr-FR', { weekday: 'narrow' })}</span><span class="dd">${dt.getDate()}</span>`;
    bt.onclick = () => pickTime(d.off === 0 || !d.best ? null : d.best.t0);
    li.append(bt); ol.append(li);
  }
  let txt = '';
  if (sel && sel !== f.best) txt = sel.best ? `<b>${cap(dayName(sel, true))}, ${slot(sel.best)}</b> · ${esc(where(sel.best, 1))}. ${cap(facts(sel.best))}.` : "Aujourd'hui : plus de créneau de jour.";
  if (sel && sel.off >= SURE) txt += ' Tendance, à confirmer.';
  else if (f.late) txt += `${txt ? ' ' : ''}Peut-être mieux ${dayName(f.late)}, à confirmer.`;
  $('swimDay').innerHTML = txt;
}
function pickTime(t) {
  const now = Math.floor(Date.now() / 3600000) * 3600000;
  S.t = t || now; S.beach = null;
  S.sparkT0 = S.t > now + 45 * 3600000 ? new Date(S.t).setHours(0, 0, 0, 0) - 12 * 3600000 : null;
  renderCond();
}
function drawBeach() {
  const b = S.beach; if (!b) return;
  const [x, y] = toScreen(b.x, b.y);
  g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.lineWidth = 5; g.strokeStyle = T.halo; g.beginPath(); g.arc(x, y, 8, 0, 7); g.stroke();
  g.lineWidth = 2; g.strokeStyle = T.accent; g.beginPath(); g.arc(x, y, 8, 0, 7); g.stroke();
  g.font = '600 12px ' + FONT; g.textAlign = 'left'; g.textBaseline = 'middle'; label(b.n, x + 14, y, T.ink);
  g.restore();
}
