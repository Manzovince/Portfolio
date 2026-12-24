// Panneau de test : heure, météo, passants. Un réglage non touché suit la vraie météo.
const R = 180 / Math.PI, J = 864e5;
const REGL = [ // clé, nom, min, max, pas, unité, lecture de l'état
  ['vent', 'Vent', 0, 50, 1, ' nd', (e) => e.vent], ['vdir', 'Vent, vient de', 0, 359, 1, '°', (e) => (e.vdir + 360) % 360],
  ['houle', 'Houle', 0, 5, .1, ' m', (e) => e.hs], ['hdir', 'Houle, vient de', 0, 359, 1, '°', (e) => (e.hdir + 360) % 360], ['hper', 'Période', 3, 14, .5, ' s', (e) => e.hper],
  ['bas', 'Nuages bas', 0, 100, 1, ' %', (e) => e.c0 * 100], ['moyen', 'Nuages moyens', 0, 100, 1, ' %', (e) => e.c1 * 100], ['haut', 'Nuages hauts', 0, 100, 1, ' %', (e) => e.c2 * 100],
  ['pluie', 'Pluie', 0, 10, .1, ' mm/h', (e) => e.pluie], ['vis', 'Visibilité', .3, 60, .1, ' km', (e) => e.vis / 1000]];
const METEO = {
  'Grand beau': { vent: 5, vdir: 230, houle: .3, hper: 5, bas: 3, moyen: 0, haut: 10, pluie: 0, vis: 55 },
  'Nuageux': { vent: 12, vdir: 240, houle: .8, hper: 6, bas: 45, moyen: 25, haut: 20, pluie: 0, vis: 35 },
  'Couvert': { vent: 10, vdir: 120, houle: .8, hper: 6, bas: 100, moyen: 80, haut: 50, pluie: 0, vis: 15 },
  'Pluie': { vent: 18, vdir: 110, houle: 1.4, hper: 7, bas: 100, moyen: 100, haut: 80, pluie: 3, vis: 8 },
  'Orage': { vent: 28, vdir: 200, houle: 1.6, hper: 6, bas: 95, moyen: 90, haut: 90, pluie: 8, vis: 5, orage: 1 },
  'Mistral': { vent: 35, vdir: 310, houle: 1.5, hdir: 270, hper: 6, bas: 0, moyen: 5, haut: 10, pluie: 0, vis: 60 },
  'Coup de sud-ouest': { vent: 38, vdir: 230, houle: 3, hdir: 230, hper: 9, bas: 55, moyen: 40, haut: 30, pluie: 0, vis: 25 },
  'Brume': { vent: 2, vdir: 180, houle: .2, hper: 5, bas: 30, moyen: 20, haut: 0, pluie: 0, vis: .8 } };
const CSS = `#dbg{position:fixed;z-index:6;top:12px;left:12px;width:300px;max-height:calc(100% - 24px);overflow:auto;box-sizing:border-box;padding:14px;border-radius:12px;background:#10171eee;color:#e8eef2;font:13px/1.4 system-ui,sans-serif;touch-action:pan-y;scrollbar-width:thin}
#dbg[hidden]{display:none}#dbg h2{font-size:13px;margin:14px 0 6px;color:#9fb3c1;font-weight:600}#dbg h2:first-child{margin-top:0}
#dbg button,#dbg input[type=date]{font:inherit;color:inherit;background:#26333e;border:0;border-radius:7px;padding:7px 9px;cursor:pointer;color-scheme:dark}#dbg button:hover{background:#344655}#dbg button[aria-pressed=true]{background:#d8e6ee;color:#10171e}
#dbg :focus-visible{outline:2px solid #8fd0f5;outline-offset:1px}#dbg .l{display:flex;flex-wrap:wrap;gap:5px}#dbg label{display:grid;grid-template-columns:1fr auto;gap:0 8px;margin:5px 0}#dbg label input{grid-column:1/3;width:100%;margin:2px 0;accent-color:#8fd0f5}
#dbg output{font-variant-numeric:tabular-nums}#dbg label.auto output{color:#8b9dab}#dbg .i{margin:10px 0;color:#9fb3c1;font-variant-numeric:tabular-nums}`;
export default function (api) {
  const { Q, C } = api, st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const el = document.createElement('div'); el.id = 'dbg'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Mode debug');
  const lig = (id) => `<div class="l" id="${id}"></div>`;
  el.innerHTML = `<h2>Heure</h2><label><span>Heure</span><output id="dH"></output><input type="range" id="dT" min="0" max="1439" step="1"></label><div class="l"><input type="date" id="dJ" aria-label="Jour"></div>
    <h2>Moment du jour</h2>${lig('dM')}<h2>Vitesse du temps</h2>${lig('dV')}<h2>Météo</h2>${lig('dP')}<div id="dR"></div>${lig('dO')}<h2>Faire passer</h2>${lig('dG')}<p class="i" id="dI" style="position:static;height:auto;padding:0;text-align:left;font-size:12px"></p>
    <div class="l"><button id="dRe">Revenir au réel</button><button id="dL">Copier le lien</button><button id="dF">Fermer (D)</button></div>`;
  document.body.append(el); document.body.classList.add('dbg');
  const $ = (i) => el.querySelector('#' + i), bouton = (ou, nom, f) => { const b = document.createElement('button'); b.textContent = nom; b.onclick = () => { f(b); maj(); }; $(ou).append(b); return b; };
  const minuit = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return +d; }, A = () => api.lieu();
  const haut = (t) => Math.asin(C.soleil(C.jours(t), A().lat, A().lon)[2]) * R;
  // heure du jour où le soleil passe à la hauteur h, en montant ou en descendant
  const passage = (h, monte) => { const m = minuit(api.heure()); for (let i = 1; i < 1440; i++) { const a = haut(m + (i - 1) * 6e4), b = haut(m + i * 6e4); if (monte ? a < h && b >= h : a > h && b <= h) return m + i * 6e4; } return m + 72e6; };
  const midi = () => { const m = minuit(api.heure()); let b = 0, k = 0; for (let i = 600; i < 900; i += 5) { const h = haut(m + i * 6e4); if (h > b) { b = h; k = i; } } return m + k * 6e4; };
  const lune = () => { const [y, w] = api.cadre(); for (let t = Math.ceil(api.heure() / 9e5) * 9e5 + 36e5, f = t + 400 * J; t < f; t += 9e5) { const d = C.jours(t), M = C.lune(d, A().lat, A().lon), h = Math.asin(M[2]) * R; if (h < 2.5 || h > 8.5) continue; const S = C.soleil(d, A().lat, A().lon), e = Math.atan2(M[0], M[1]) - y; if (S[2] < -.22 && Math.abs(Math.atan2(Math.sin(e), Math.cos(e))) < w * .7 && (1 - S[0] * M[0] - S[1] * M[1] - S[2] * M[2]) / 2 > .35) return t; } return null; };
  for (const [n, f] of [['Aube', () => passage(-5, 1)], ['Matin', () => passage(10, 1)], ['Midi', midi], ['Couchant', () => passage(3, 0)], ['Crépuscule', () => passage(-4, 0)], ['Nuit', () => passage(-20, 0)], ['Lune en vue', lune]]) bouton('dM', n, () => { const t = f(); if (t) api.aller(t); });
  const vit = [[1, 'Réelle'], [60, '1 min/s'], [600, '10 min/s'], [3600, '1 h/s']].map(([v, n]) => [v, bouton('dV', n, () => api.aller(api.heure(), v))]);
  for (const [n, o] of Object.entries(METEO)) bouton('dP', n, () => { api.regler('nuages', null); api.regler('orage', null); api.regler('hdir', null); for (const k in o) api.regler(k, o[k]); });
  bouton('dP', 'Vraie météo', () => { for (const k of ['nuages', 'orage', ...REGL.map((r) => r[0])]) api.regler(k, null); });
  const cur = REGL.map(([k, n, a, b, p, u, lit]) => { const l = document.createElement('label'); l.innerHTML = `<span>${n}</span><output></output><input type="range" min="${a}" max="${b}" step="${p}">`; const i = l.querySelector('input'); i.oninput = () => { api.regler(k, i.value); maj(); }; $('dR').append(l); return { k, l, i, o: l.querySelector('output'), p, u, lit }; });
  const or = bouton('dO', 'Éclairs', () => api.regler('orage', Q.has('orage') ? null : 1));
  const pi = bouton('dO', 'Pin et rochers', () => api.regler('pin', Q.get('pin') === '0' ? null : 0));
  for (const [k, n] of [['voilier', 'Voilier'], ['ferry', 'Ferry'], ['dauphin', 'Dauphin'], ['goeland', 'Goéland']]) bouton('dG', n, () => api.passe(k));
  $('dT').oninput = (e) => { api.aller(minuit(api.heure()) + e.target.value * 6e4); maj(); };
  $('dJ').onchange = (e) => { if (!e.target.value) return; const [y, m, d] = e.target.value.split('-').map(Number), h = new Date(api.heure()); h.setFullYear(y, m - 1, d); api.aller(+h); maj(); };
  $('dRe').onclick = () => { api.reel(); maj(); };
  const deux = (x) => String(x).padStart(2, '0'), jour = (d) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
  $('dL').onclick = async (e) => { const d = new Date(api.heure()), q = new URLSearchParams(Q); q.delete('debug'); q.set('t', `${jour(d)}T${deux(d.getHours())}:${deux(d.getMinutes())}`); api.vitesse() !== 1 ? q.set('vitesse', api.vitesse()) : q.delete('vitesse');
    const url = location.origin + location.pathname + '?' + q, b = e.target; try { await navigator.clipboard.writeText(url); b.textContent = 'Lien copié'; } catch { prompt('Lien de cette scène', url); } setTimeout(() => b.textContent = 'Copier le lien', 1500); };
  const basculer = () => { el.hidden = !el.hidden; document.body.classList.toggle('dbg', !el.hidden); if (el.hidden) { api.fermer(); document.activeElement?.blur(); } else maj(); }; $('dF').onclick = basculer;
  let n0 = 0, h0 = performance.now(), ips = 0;
  function maj() {
    if (el.hidden) return; const d = new Date(api.heure()), e = api.etat(); $('dH').textContent = `${deux(d.getHours())}:${deux(d.getMinutes())}`; $('dT').value = d.getHours() * 60 + d.getMinutes(); if (document.activeElement !== $('dJ')) $('dJ').value = jour(d);
    if (e.vent != null) for (const c of cur) { const f = Q.has(c.k) || (Q.has('nuages') && /bas|moyen|haut/.test(c.k)), v = Q.has(c.k) ? +Q.get(c.k) : c.lit(e); c.l.classList.toggle('auto', !f); c.i.value = v; c.o.textContent = (f ? '' : 'réel · ') + v.toFixed(c.p < 1 ? 1 : 0).replace('.', ',') + c.u; }
    vit.forEach(([v, b]) => b.setAttribute('aria-pressed', api.vitesse() === v)); or.setAttribute('aria-pressed', Q.has('orage')); pi.setAttribute('aria-pressed', Q.get('pin') !== '0');
    const c = api.ciel(), k = api.infos(); if (c) $('dI').textContent = `Soleil ${c.h.toFixed(1)}° · Lune ${c.hm.toFixed(1)}°, éclairée à ${Math.round(c.phi * 100)} % · ${ips} images/s · ${k.larg} × ${k.haut}`.replaceAll('.', ',');
  }
  setInterval(() => { const n = api.infos().compte, h = performance.now(); if (h - h0 > 1500) { ips = Math.round((n - n0) / (h - h0) * 1000); n0 = n; h0 = h; } maj(); }, 250); maj();
  return { basculer, ouvert: () => !el.hidden };
}
