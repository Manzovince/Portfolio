// Affichage facultatif (heure, date, mesures) et choix du style. Rien par défaut : la vue reste nue.
const CLE = 'fenetre.options';
export const INFOS = { heure: 'Heure', date: 'Date', ciel: 'Temps', air: 'Température de l’air', eau: 'Température de l’eau', vent: 'Vent', houle: 'Houle', soleil: 'Lever ou coucher du soleil' };
const DIR = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'], NOMS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
const quart = (d) => Math.round((((d % 360) + 360) % 360) / 45) % 8, vir = (x, n = 0) => x.toFixed(n).replace('.', ',').replace(/^-(0(,0+)?)$/, '$1');
const svg = (d, s = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${s}>${d}</svg>`;
const SOL = '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>', LUN = '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>', NUA = '<path d="M7 18h10a4 4 0 0 0 .6-7.95A5.8 5.8 0 0 0 6.5 9.6 4.2 4.2 0 0 0 7 18z"/>', NUH = '<path d="M7 15h10a3.8 3.8 0 0 0 .6-7.55A5.6 5.6 0 0 0 6.8 7 4 4 0 0 0 7 15z"/>';
const TH = '<path d="M10 13.5V5.5a2 2 0 1 1 4 0v8a4 4 0 1 1-4 0z"/><path d="M12 9v7"/>', VAG = '<path d="M3 9c2 0 2-1.6 4.5-1.6S10 9 12 9s2-1.6 4.5-1.6S19 9 21 9M3 14c2 0 2-1.6 4.5-1.6S10 14 12 14s2-1.6 4.5-1.6S19 14 21 14M3 19c2 0 2-1.6 4.5-1.6S10 19 12 19s2-1.6 4.5-1.6S19 19 21 19"/>', MER = '<path d="M12 3.5s-5 5.6-5 9a5 5 0 0 0 10 0c0-3.400-5-9-5-9z"/>', FL = '<path d="M12 21V4M6 10l6-6 6 6"/>';
const CSS = `#inf{position:fixed;left:max(28px,env(safe-area-inset-left));z-index:3;pointer-events:none;font:400 clamp(15px,1.6vmin,22px)/1.35 system-ui,sans-serif;color:#fff;font-variant-numeric:tabular-nums;--o:#0a1520;text-shadow:0 0 .5em color-mix(in srgb,var(--o) 55%,transparent),0 0 .12em color-mix(in srgb,var(--o) 45%,transparent);transition:color .6s}
#inf.h{top:max(24px,env(safe-area-inset-top))}#inf.b{bottom:max(24px,env(safe-area-inset-bottom))}#inf.f{color:#0c1a24;--o:#f4efe2}#inf.c{left:calc(1.7vmax + 22px)}#inf.c.h{top:calc(1.7vmax + 18px)}#inf.c.b{bottom:calc(1.7vmax + 18px)}#inf.v::before{content:'';position:absolute;inset:-14px -18px;z-index:-1;background:var(--o);opacity:.6;filter:blur(16px)}#inf .H{font-size:2.5em;line-height:1;font-weight:300;letter-spacing:-.01em;margin-left:-.04em}#inf .D{margin-top:.35em}#inf .D::first-letter{text-transform:uppercase}
#inf ul{list-style:none;margin:0;padding:0;display:grid;gap:.3em}#inf *+ul{margin-top:.9em}#inf li{display:flex;align-items:center;gap:.55em}#inf svg,#opt svg{width:1.45em;height:1.45em;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;flex:none}#inf svg{width:1.2em;height:1.2em;stroke-width:1.5}
#opt{position:fixed;top:12px;right:12px;width:290px;max-width:calc(100% - 24px);max-height:calc(100% - 24px);overflow:auto;box-sizing:border-box;padding:16px;border-radius:12px;background:#10171ef2;color:#e8eef2;font:15px/1.4 system-ui,sans-serif;z-index:5;touch-action:pan-y}#opt[hidden]{display:none}
#opt h2{font-size:15px;font-weight:600;margin:16px 0 6px}#opt h2:first-child{margin-top:0}#opt label{display:flex;align-items:center;gap:10px;min-height:36px;cursor:pointer}#opt input{width:20px;height:20px;margin:0;accent-color:#8fd0f5;flex:none}
#opt button{font:inherit;color:inherit;background:#26333e;border:0;border-radius:8px;min-height:40px;padding:0 14px;cursor:pointer;margin:12px 6px 0 0}#opt button:hover{background:#344655}#opt :focus-visible{outline:2px solid #8fd0f5;outline-offset:2px}`;
export default function (api, STYLES) {
  let R = { infos: [], pos: 'h', style: '' }; try { R = { ...R, ...JSON.parse(localStorage.getItem(CLE)) }; } catch {}
  const q = new URLSearchParams(location.search); if (q.has('infos')) R.infos = q.get('infos') === 'tout' ? Object.keys(INFOS) : q.get('infos').split(',').filter((k) => INFOS[k]); if (q.has('style')) R.style = q.get('style');
  if (!STYLES[R.style]) R.style = '';
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const inf = document.createElement('div'); inf.id = 'inf'; document.body.append(inf); let el = null, sol = null, dernier = '';
  const garder = () => { try { localStorage.setItem(CLE, JSON.stringify(R)); } catch {} };
  const hm = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  function maj() {
    const a = (k) => R.infos.includes(k), t = api.heure(), d = new Date(t); inf.hidden = !R.infos.length; if (inf.hidden) { inf.innerHTML = dernier = ''; return; }
    const m = api.mesures(t), jour = api.hauteur(t) > -.8, l = [], add = (i, s) => l.push(`<li>${i}<span>${s}</span></li>`), rien = 'non disponible';
    if (a('ciel')) { const c = Math.max(m.c0, m.c1 * .8, m.c2 * .45), x = m.orage ? ['Orage', svg(NUH + '<path d="m12.500 13-2.500 4h4l-2.500 4"/>')] : m.pluie > .1 ? ['Pluie', svg(NUH + '<path d="M8.500 18l-.8 2.500M12.500 18l-.8 2.500M16.500 18l-.8 2.500"/>')] : m.vis < 1500 ? ['Brume', svg('<path d="M4 8h16M6 12h12M4 16h16"/>')] : c > .85 ? ['Couvert', svg(NUA)] : c > .35 ? ['Nuageux', svg(NUA)] : [jour ? 'Beau temps' : 'Ciel clair', svg(jour ? SOL : LUN)]; add(x[1], x[0] + (a('air') && m.air != null ? `, ${vir(m.air)}°` : '')); }
    if (a('air') && (!a('ciel') || m.air == null)) add(svg(TH), 'Air ' + (m.air == null ? rien : `${vir(m.air)}°`));
    if (a('eau')) add(svg(MER), 'Mer ' + (m.eau == null ? rien : `${vir(m.eau)}°`));
    const de = (x) => `<span aria-label="de ${NOMS[quart(x)]}">${DIR[quart(x)]}</span>`;
    if (a('vent')) add(svg(FL, ` style="transform:rotate(${Math.round(m.vdir + 180)}deg)"`), m.vent < 1 ? 'Pas de vent' : `${vir(m.vent)} nd ${de(m.vdir)}`);
    if (a('houle')) add(svg(VAG), `${vir(m.hs, 1)} m ${de(m.hdir)}, ${vir(m.hper)} s`);
    if (a('soleil')) { if (!sol || t > sol.t || t < sol.de) { sol = { de: t, t: t + 864e5, monte: true, ok: false }; let h0 = api.hauteur(t); for (let i = 1; i <= 1440; i++) { const h = api.hauteur(t + i * 6e4); if ((h0 < -.833) !== (h < -.833)) { sol = { de: t, t: t + i * 6e4, monte: h > h0, ok: true }; break; } h0 = h; } }
      if (sol.ok) add(svg(`<path d="M3 18h18M7 18a5 5 0 0 1 10 0"/><path d="${sol.monte ? 'M12 10V4M9.500 6.500 12 4l2.500 2.500' : 'M12 4v6M9.500 7.500 12 10l2.500-2.500'}"/>`), `<span aria-label="${sol.monte ? 'Lever' : 'Coucher'} du soleil à ${hm(new Date(sol.t))}">${hm(new Date(sol.t))}</span>`); }
    const h = (a('heure') ? `<div class="H">${hm(d)}</div>` : '') + (a('date') ? `<div class="D">${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>` : '') + (l.length ? `<ul>${l.join('')}</ul>` : '');
    if (h !== dernier) inf.innerHTML = dernier = h; inf.classList.toggle('h', R.pos === 'h'); inf.classList.toggle('c', ['aquarelle', 'estampe', 'affiche'].includes(R.style)); inf.classList.toggle('v', ['gravure', 'points', 'pixel'].includes(R.style)); inf.classList.toggle('b', R.pos === 'b');
  }
  function basculer() {
    if (!el) { el = document.createElement('div'); el.id = 'opt'; el.hidden = true; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Options');
      const li = (type, n, k, nom, on) => `<label><input type="${type}" name="${n}" value="${k}"${on ? ' checked' : ''}>${nom}</label>`;
      el.innerHTML = `<h2>Afficher</h2>${Object.entries(INFOS).map(([k, n]) => li('checkbox', 'i', k, n, R.infos.includes(k))).join('')}<button data-a="tout">Tout</button><button data-a="rien">Rien</button><h2>Position</h2>${li('radio', 'p', 'h', 'En haut à gauche', R.pos === 'h')}${li('radio', 'p', 'b', 'En bas à gauche', R.pos === 'b')}<h2>Style</h2>${li('radio', 's', '', 'Réaliste', !R.style)}${Object.entries(STYLES).map(([k, [n]]) => li('radio', 's', k, n, R.style === k)).join('')}<button data-a="fermer">Fermer</button>`;
      const lireTout = () => { R.infos = [...el.querySelectorAll('[name=i]:checked')].map((x) => x.value); R.pos = el.querySelector('[name=p]:checked').value; R.style = el.querySelector('[name=s]:checked').value; garder(); maj(); };
      el.onchange = lireTout; el.onclick = (e) => { const a = e.target.dataset.a; if (a === 'fermer') basculer(); else if (a) { el.querySelectorAll('[name=i]').forEach((x) => x.checked = a === 'tout'); lireTout(); } }; document.body.append(el); }
    el.hidden = !el.hidden; if (el.hidden) document.activeElement?.blur(); else el.querySelector('input').focus({ preventScroll: true });
  }
  maj(); setInterval(maj, 1000);
  return { basculer, maj, ouvert: () => !!el && !el.hidden, style: () => R.style, actif: () => !!R.infos.length, zone: () => inf.getBoundingClientRect(), fonce(l) { const f = inf.classList.contains('f'); inf.classList.toggle('f', f ? l > .40 : l > .48); } };
}
