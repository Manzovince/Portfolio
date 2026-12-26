// Page Assets, la même dans les cinq jeux Grand Air : barre du haut (recherche, lumière, options du jeu), catégories, vignettes 3D, grande vue. Fichier partagé : l'original est dans commun/js/
// Le jeu fournit la liste et le rendu ; tout le reste (défilement, recherche, clavier, doigts, rotation) est ici. Les couleurs viennent du :root de chaque jeu.
// J : { nom, titre (page à part), lien: { t, href, neuf }, exemple, adresse (nom de l'élément dans l'URL), taille: [l, h] des vignettes, lot (vignettes par image),
//   items: [{ cat, n, d, badge, a, p }] : a et p sont l'angle et la hauteur de départ de la caméra, dessine(it, vue, l, h, t, dt) rend l'image et renvoie sa toile,
//   heure: { min, max, val(), change(h) }, choix: [{ nom, options: [[valeur, texte]], val(), change(v), touche }], tiroir: { nom, el }, limites: { p: [bas, haut], z: [loin, près] },
//   actions(it): [{ t, on, clic, touche, carte }], infos(it), ouvre(it), ferme(it) }
export function vitrine(racine, J) {
  const D = document, borne = (v, a, b) => Math.min(b, Math.max(a, v)), plat = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), calme = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const el = (t, c, h = '') => { const e = D.createElement(t); if (c) e.className = c; e.innerHTML = h; return e; }, ico = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`, hm = v => { const m = Math.round((v % 24) * 60); return `${Math.floor(m / 60) % 24} h ${String(m % 60).padStart(2, '0')}`; };
  const [pMin, pMax] = J.limites?.p || [-0.3, 1.45], [zMin, zMax] = J.limites?.z || [0.4, 3.3];
  if (!D.getElementById('vt-css')) { const s = el('style'); s.id = 'vt-css'; s.textContent = CSS_VITRINE; D.head.append(s); }
  racine.classList.add('vt'); racine.replaceChildren();

  // ── barre du haut
  const page = el('div', 'vt-page'), barre = el('header', 'vt-barre'), cats = el('div', 'vt-cats'), corps = el('div', 'vt-corps'), vide = el('p', 'vt-vide', 'Rien ne correspond.'); vide.hidden = true; cats.setAttribute('role', 'navigation'); cats.setAttribute('aria-label', 'Catégories');
  if (J.titre) barre.append(el('h1', '', J.nom));
  const cherche = el('label', 'vt-q', `<input type="search" placeholder="Chercher${J.exemple ? ` (${J.exemple})` : ''}" aria-label="Chercher un élément" autocomplete="off" spellcheck="false"><kbd>/</kbd>`), champ = cherche.firstChild, compte = el('span', 'vt-n'); compte.setAttribute('role', 'status'); barre.append(cherche, compte);
  let hr = null, hrv = null; if (J.heure) { const l = el('label', 'vt-h', `<span>Lumière</span><input type="range" aria-label="Heure de la lumière" min="${J.heure.min}" max="${J.heure.max}" step="0.25"><output></output>`); [, hr, hrv] = l.children; hr.oninput = () => { J.heure.change(+hr.value); hrv.textContent = hm(+hr.value); redessine(); }; barre.append(l); }
  const choix = (J.choix || []).map(c => { const s = el('div', 'vt-seg'); s.setAttribute('role', 'group'); s.setAttribute('aria-label', c.nom); for (const [v, t] of c.options) { const b = el('button', '', t); b.type = 'button'; b.dataset.v = v; b.onclick = () => regle(c, v); s.append(b); } barre.append(s); return { c, s }; });
  const regle = (c, v) => { c.change(v); redessine(); majBarre(); if (ouvert) fiche(); };
  let bT = null; if (J.tiroir) { bT = el('button', 'vt-b', ico('M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z') + J.tiroir.nom); bT.type = 'button'; bT.onclick = () => tiroir(!racine.classList.contains('vt-ouvert')); barre.append(bT); }
  if (J.lien) { const a = el('a', 'vt-lien', J.lien.t); a.href = J.lien.href; if (J.lien.neuf) a.target = '_blank'; barre.append(a); }
  const majBarre = () => { if (hr && D.activeElement !== hr) { const v = J.heure.val(); if (+hr.dataset.v !== v) { hr.dataset.v = hr.value = v; hrv.textContent = hm(v); } } for (const { c, s } of choix) for (const b of s.children) { const on = b.dataset.v === String(c.val()); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } };
  page.append(barre, cats, el('p', 'vt-aide', '<span>Survoler : l’élément tourne</span><span>Glisser : tourner autour</span><span>Cliquer : grande vue</span>'), corps, vide); racine.append(page);
  if (J.tiroir) { const t = el('aside', 'vt-tiroir'), x = el('button', 'vt-x', ico('M6 6l12 12M18 6L6 18')); x.setAttribute('aria-label', 'Fermer les réglages'); x.onclick = () => { tiroir(false); bT.focus(); }; t.append(el('h2', '', J.tiroir.nom), x, J.tiroir.el); racine.append(t); }
  function tiroir(v) { racine.classList.toggle('vt-ouvert', v); bT.classList.toggle('on', v); bT.setAttribute('aria-expanded', v); }
  // les catégories restent collées sous la barre, quelle que soit sa hauteur
  const cale = () => { page.style.setProperty('--vt-b', barre.offsetHeight + 'px'); page.style.setProperty('--vt-c', barre.offsetHeight + cats.offsetHeight + 'px'); }; new ResizeObserver(cale).observe(barre); cale();

  // ── vignettes
  let items = [], tetes = [], survol = null, ouvert = null, mots = [], tM = 0, onK = -1;
  const yeux = new IntersectionObserver(L => { for (const e of L) if (e.target.vt) e.target.vt.vu = e.isIntersecting; }, { root: page, rootMargin: '250px' });
  const origine = it => { it.vue = { a: it.a ?? 0.6, p: it.p ?? 0.3, z: 1 }; it.main = false; it.sale = true; };
  function redessine(it) { if (it) it.sale = true; else for (const i of items) i.sale = true; }
  function remplir(L) {
    const haut = page.scrollTop; if (ouvert) fermer(); yeux.disconnect(); corps.replaceChildren(); cats.replaceChildren(); items = L; tetes = []; survol = null; onK = -1;
    for (const c of new Set(L.map(i => i.cat))) {
      const I = L.filter(i => i.cat === c), sec = el('section', 'vt-sec', `<h2>${c}<small>${I.length}</small></h2>`), g = el('div', 'vt-g'), b = el('button', '', `${c}<small>${I.length}</small>`); b.type = 'button';
      b.onclick = () => page.scrollTo({ top: sec.offsetTop - (barre.offsetHeight * (getComputedStyle(barre).position === 'sticky')) - cats.offsetHeight - 10, behavior: calme ? 'auto' : 'smooth' });
      for (const it of I) { origine(it); it.cle = plat(`${it.n} ${it.d || ''} ${c}`); const k = it.el = el('figure', 'vt-k', `<canvas></canvas><figcaption><b>${it.n}</b>${it.badge ? `<i>${it.badge}</i>` : ''}${it.d ? `<span>${it.d}</span>` : ''}</figcaption>`); k.vt = it; k.tabIndex = 0; k.setAttribute('role', 'button'); k.setAttribute('aria-label', it.n); carte(it, k); g.append(k); yeux.observe(k); }
      sec.append(g); corps.append(sec); cats.append(b); tetes.push({ sec, b, I });
    }
    filtrer(); page.scrollTop = haut; espion();
  }
  function carte(it, k) {
    let g = null, bouge = false; const cv = k.firstChild;
    k.onpointerenter = e => { if (e.pointerType === 'mouse') survol = it; }; k.onpointerleave = () => { if (survol === it) survol = null; };
    cv.onpointerdown = e => { bouge = false; if (e.pointerType !== 'mouse' || e.button) return; g = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = e => { if (!g) return; const dx = e.clientX - g[0], dy = e.clientY - g[1]; if (!bouge && Math.hypot(dx, dy) < 4) return; bouge = it.main = it.sale = true; g = [e.clientX, e.clientY]; it.vue.a -= dx * 0.012; it.vue.p = borne(it.vue.p + dy * 0.008, pMin, pMax); };
    cv.onpointerup = cv.onpointercancel = () => { g = null; };
    k.onclick = () => { if (!bouge) ouvrir(it); bouge = false; }; k.onkeydown = e => { if (e.target === k && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); ouvrir(it); } };
    const A = (J.actions?.(it) || []).findIndex(a => a.carte); if (A >= 0) { const b = el('button', 'vt-in'); b.type = 'button'; const m = () => { const a = J.actions(it)[A]; b.textContent = a.t; b.classList.toggle('on', !!a.on); b.setAttribute('aria-pressed', !!a.on); }; b.onclick = e => { e.stopPropagation(); J.actions(it)[A].clic(); it.sale = true; m(); }; it.majCarte = m; m(); k.append(b); }
  }
  const visibles = () => items.filter(i => !i.el.hidden);
  function filtrer() {
    mots = plat(champ.value).split(/\s+/).filter(Boolean); let n = 0; for (const i of items) { i.el.hidden = !mots.every(m => i.cle.includes(m)); if (!i.el.hidden) n++; }
    for (const t of tetes) t.sec.hidden = t.b.hidden = !t.I.some(i => !i.el.hidden); compte.textContent = mots.length ? `${n} sur ${items.length}` : `${items.length} éléments`; vide.hidden = n > 0; espion();
  }
  champ.oninput = () => { page.scrollTop = 0; filtrer(); };
  // la catégorie qu'on est en train de voir s'allume, et reste visible dans la rangée
  function espion() {
    const V = tetes.map((t, i) => i).filter(i => !tetes[i].sec.hidden); if (!V.length || !page.clientHeight) return; const lim = cats.getBoundingClientRect().bottom + 60; let k = V[0]; for (const i of V) if (tetes[i].sec.getBoundingClientRect().top < lim) k = i;
    if (page.scrollTop > 4 && page.scrollTop + page.clientHeight >= page.scrollHeight - 4) k = V.at(-1); if (k === onK && tetes[k].b.classList.contains('on')) return; onK = k; tetes.forEach((t, i) => t.b.classList.toggle('on', i === k));
    const b = tetes[k].b; cats.scrollTo({ left: b.offsetLeft - (cats.clientWidth - b.offsetWidth) / 2, behavior: calme ? 'auto' : 'smooth' });
  }
  page.addEventListener('scroll', espion, { passive: true });

  // ── grande vue
  const gv = el('section', 'vt-gv', `<div class="vt-boite"><div class="vt-scene"><canvas></canvas><button class="vt-rond" data-s="-1" aria-label="Précédent">${ico('M15 5l-7 7 7 7')}</button><button class="vt-rond" data-s="1" aria-label="Suivant">${ico('M9 5l7 7-7 7')}</button><button class="vt-rond vt-fx" aria-label="Fermer">${ico('M6 6l12 12M18 6L6 18')}</button></div><div class="vt-info"><div><h3></h3><p></p><p class="vt-m"></p></div><div class="vt-act"></div></div><p class="vt-touches"><span>Glisser : tourner</span><span>Molette : zoom</span></p></div>`);
  gv.hidden = true; gv.tabIndex = -1; gv.setAttribute('role', 'dialog'); gv.setAttribute('aria-modal', 'true'); racine.append(gv);
  const gc = gv.querySelector('canvas'), act = gv.querySelector('.vt-act'), aide = gv.querySelector('.vt-touches'), pts = new Map(); let tourne = !calme, e0 = 0;
  const actions = it => [...(J.choix || []).filter(c => c.pour?.(it)).map(c => { const i = c.options.findIndex(o => String(o[0]) === String(c.val())), o = c.options[(i + 1) % c.options.length]; return { t: o[1], touche: c.touche, clic: () => regle(c, o[0]) }; }), ...(J.actions?.(it) || []), { t: 'Rotation', on: tourne, touche: ' ', clic: () => { tourne = !tourne; } }, { t: 'Vue d’origine', touche: '0', clic: () => origine(it) }];
  function fiche() {
    const it = ouvert, V = visibles(), q = s => gv.querySelector(s), foc = [...act.children].indexOf(D.activeElement); gv.setAttribute('aria-label', it.n); q('h3').textContent = it.n; q('p').textContent = it.d || ''; q('p').hidden = !it.d; q('.vt-m').textContent = [it.cat, J.infos?.(it)].filter(Boolean).join(', ');
    const A = actions(it); act.replaceChildren(...A.map(a => { const b = el('button', a.on ? 'on' : '', a.t); b.type = 'button'; if (a.on !== undefined) b.setAttribute('aria-pressed', !!a.on); b.onclick = () => { a.clic(); it.sale = true; it.majCarte?.(); if (ouvert) fiche(); }; return b; }), el('span', '', `${V.indexOf(it) + 1} / ${V.length}`)); if (foc >= 0) act.children[Math.min(foc, A.length - 1)].focus();
    const T = [['← →', 'élément voisin'], ...A.filter(a => a.touche).map(a => [a.touche === ' ' ? 'Espace' : a.touche.toUpperCase(), a.court || a.t.toLowerCase()]), ['Échap', 'fermer']]; aide.replaceChildren(...['Glisser : tourner', 'Molette : zoom'].map(s => el('span', '', s)), ...T.map(([k, s]) => el('span', '', `<kbd>${k}</kbd> ${s}`)));
  }
  function ouvrir(it) {
    if (ouvert) { J.ferme?.(ouvert); ouvert.sale = true; } ouvert = it; survol = null; J.ouvre?.(it); gv.hidden = false; page.inert = true; if (J.adresse) history.replaceState(null, '', '#' + encodeURIComponent(it.n)); fiche(); if (!gv.contains(D.activeElement)) gv.focus({ preventScroll: true });
  }
  function fermer() { const it = ouvert; if (!it) return; J.ferme?.(it); ouvert = null; it.sale = true; pts.clear(); gv.hidden = true; page.inert = false; if (J.adresse) history.replaceState(null, '', location.pathname + location.search); it.el.focus({ preventScroll: true }); if (!it.vu) it.el.scrollIntoView({ block: 'center' }); }
  const pas = s => { const V = visibles(); if (V.length) ouvrir(V[(V.indexOf(ouvert) + s + V.length) % V.length]); };
  gv.querySelector('.vt-fx').onclick = fermer; for (const b of gv.querySelectorAll('[data-s]')) b.onclick = () => pas(+b.dataset.s); gv.onclick = e => { if (e.target === gv) fermer(); };
  gc.onpointerdown = e => { gc.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); e0 = 0; };
  gc.onpointermove = e => { const q = pts.get(e.pointerId); if (!q || !ouvert) return; const v = ouvert.vue, dx = e.clientX - q[0], dy = e.clientY - q[1]; q[0] = e.clientX; q[1] = e.clientY; ouvert.main = true; if (pts.size > 1) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (e0) v.z = borne(v.z * d / e0, zMin, zMax); e0 = d; } else { v.a -= dx * 0.008; v.p = borne(v.p + dy * 0.006, pMin, pMax); } };
  gc.onpointerup = gc.onpointercancel = e => { pts.delete(e.pointerId); e0 = 0; }; gc.addEventListener('wheel', e => { e.preventDefault(); if (ouvert) ouvert.vue.z = borne(ouvert.vue.z * Math.exp(-e.deltaY * 0.0014), zMin, zMax); }, { passive: false }); gc.ondblclick = () => origine(ouvert);

  // ── clavier : la page passe avant le jeu, sauf Échap quand rien n'est ouvert
  const clavier = e => {
    if (!racine.isConnected) return removeEventListener('keydown', clavier, true); if (racine.offsetParent === null && getComputedStyle(racine).position !== 'fixed') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return; const saisie = /^(INPUT|SELECT|TEXTAREA)$/.test(D.activeElement?.tagName || '');
    if (ouvert) {
      const f = { Escape: fermer, ArrowLeft: () => pas(-1), ArrowRight: () => pas(1) }[e.key], a = actions(ouvert).find(q => q.touche && q.touche === e.key.toLowerCase());
      if (e.key === 'Tab') { const B = [...gv.querySelectorAll('button')], i = B.indexOf(D.activeElement); e.preventDefault(); B[(i + (e.shiftKey ? -1 : 1) + B.length) % B.length].focus(); } else if (f) { e.preventDefault(); f(); } else if (a && !(e.key === ' ' && D.activeElement?.matches('button:focus-visible'))) { e.preventDefault(); a.clic(); ouvert.sale = true; ouvert.majCarte?.(); fiche(); }
      return e.stopImmediatePropagation();
    }
    if (e.target === champ) { if (e.key === 'Escape') { champ.value = ''; filtrer(); champ.blur(); e.preventDefault(); } return e.stopImmediatePropagation(); }
    if (e.key === '/' && !saisie) { e.preventDefault(); champ.focus(); champ.select(); return e.stopImmediatePropagation(); }
    if (e.key === 'Escape' && racine.classList.contains('vt-ouvert')) { tiroir(false); bT.focus(); return e.stopImmediatePropagation(); }
    if (saisie && racine.contains(D.activeElement) && e.key !== 'Escape') return e.stopImmediatePropagation();
    const c = !saisie && (J.choix || []).find(q => q.touche === e.key.toLowerCase()); if (c) { const i = c.options.findIndex(o => String(o[0]) === String(c.val())); regle(c, c.options[(i + 1) % c.options.length][0]); }
  };
  addEventListener('keydown', clavier, true); addEventListener('resize', () => { redessine(); espion(); });

  // ── à chaque image : la grande vue seule, sinon la vignette survolée puis celles à refaire, parmi les visibles
  const peint = (it, cv, w, h, t, dt) => { const s = J.dessine(it, it.vue, w, h, t, dt); if (!s) return; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } cv.getContext('2d').drawImage(s, 0, 0, w, h); };
  function image(dt, t) {
    if ((tM -= dt) < 0) { tM = 0.25; majBarre(); espion(); }
    if (ouvert) { const r = gc.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(r.width * k), h = Math.round(r.height * k); if (tourne && !pts.size) ouvert.vue.a += dt * 0.25; if (w > 8 && h > 8) peint(ouvert, gc, w, h, t, dt); return; }
    const fin = performance.now() + 9; let n = J.lot || 8; if (survol && !calme) { if (!survol.main) survol.vue.a += dt * 0.5; survol.sale = true; }
    for (const it of survol ? [survol, ...items] : items) {
      if (!it.sale || !it.vu || it.el.hidden) continue; it.sale = false; const cv = it.el.firstChild; let [w, h] = J.taille || [0, 0]; if (!w) { w = Math.round(cv.clientWidth * Math.min(1.5, devicePixelRatio || 1)); h = Math.round(w * 0.75); } if (w) peint(it, cv, w, h, t, dt); if (!--n || performance.now() > fin) break;
    }
  }
  remplir(J.items); majBarre(); const lien = J.adresse && decodeURIComponent(location.hash.slice(1)), i0 = lien && items.find(i => i.n === lien); if (i0) ouvrir(i0);
  return { image, redessine, remplir, fermer, ouvrir, maj: majBarre, get ouvert() { return ouvert; }, get survol() { return survol; }, get items() { return items; } };
}
const CSS_VITRINE = `.vt.vt{position:relative;padding:0;overflow:hidden;background:var(--creme);color:var(--nuit);font:15px/1.35 var(--f)}.vt.vt.on,.vt.vt-seul{display:flex}.vt.vt-seul{position:fixed;inset:0}
.vt [hidden]{display:none!important}.vt button{touch-action:manipulation}.vt svg{width:22px;height:22px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.vt kbd{font:600 12px/1 var(--f);padding:3px 6px;border-radius:4px;background:var(--creme2);color:var(--nuit)}
.vt-page{position:relative;flex:1;min-width:0;height:100%;overflow:hidden auto;scrollbar-width:thin;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
.vt-barre{position:sticky;top:0;z-index:3;display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px;padding:max(12px,env(safe-area-inset-top)) var(--d) 8px var(--g);background:var(--creme)}
.vt-barre h1{margin:0 6px 0 0;font:400 30px/1 var(--fc);transform:skewX(-9deg);transform-origin:left bottom}
.vt-q{position:relative;flex:1 1 190px;max-width:340px}.vt-q input{width:100%;height:42px;padding:0 38px 0 13px;border:0;border-radius:6px;background:#fffaf0;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--nuit) 28%,transparent);font:16px var(--f);color:inherit;-webkit-appearance:none;appearance:none;-webkit-user-select:text;user-select:text}.vt-q input:placeholder-shown{text-overflow:ellipsis}.vt-q input::placeholder{color:var(--gris);opacity:1}.vt-q input::-webkit-search-cancel-button{display:none}.vt-q kbd{position:absolute;right:10px;top:50%;transform:translateY(-50%);pointer-events:none}.vt-q input:focus+kbd{opacity:0}
.vt-n{color:var(--gris);font-size:14px;white-space:nowrap;font-variant-numeric:tabular-nums}.vt-h{display:flex;align-items:center;gap:10px;font-size:14px;white-space:nowrap}.vt-h input{width:120px;height:28px;margin:0;accent-color:var(--rouge)}.vt-h output{min-width:52px;font-weight:600;font-variant-numeric:tabular-nums}
.vt-seg{display:flex;background:var(--creme2);border-radius:6px;padding:3px}.vt-seg button{padding:6px 12px;min-height:36px;border-radius:4px;font-size:14px}.vt-seg button.on{background:var(--nuit);color:#fff}
.vt-b{display:flex;align-items:center;gap:8px;min-height:42px;padding:0 14px 0 11px;border-radius:6px;background:var(--creme2);font-size:14px}.vt-b.on{background:var(--nuit);color:var(--creme)}.vt-lien{margin-left:auto;display:inline-flex;align-items:center;min-height:42px;color:var(--rouge);font-weight:600;font-size:14px;text-decoration:none;white-space:nowrap}.vt-lien:hover{text-decoration:underline;text-underline-offset:3px}
.vt-cats{position:sticky;top:var(--vt-b,62px);z-index:2;display:flex;gap:5px;padding:2px var(--d) 10px var(--g);background:var(--creme);box-shadow:0 1px 0 color-mix(in srgb,var(--nuit) 16%,transparent);overflow:auto hidden;scrollbar-width:none}.vt-cats::-webkit-scrollbar{display:none}.vt-cats button{flex:none;min-height:38px;padding:0 13px;border-radius:19px;background:var(--creme2);font-size:14px;white-space:nowrap}.vt-cats button.on{background:var(--nuit);color:var(--creme)}.vt-cats small,.vt-sec h2 small{margin-left:6px;font-size:12px;font-weight:400;opacity:.75}
.vt-aide,.vt-touches{display:flex;flex-wrap:wrap;gap:4px 18px;margin:0;color:var(--gris);font-size:13px}.vt-aide{padding:12px var(--d) 0 var(--g)}.vt-corps{padding:0 var(--d) calc(var(--b) + 24px) var(--g)}.vt-vide{margin:0;padding:60px 20px;text-align:center;color:var(--gris)}
.vt .vt-sec h2{margin:20px 0 10px;font-size:18px;font-weight:600;line-height:1.2}.vt-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}
.vt-k{position:relative;margin:0;background:#fffaf0;border-radius:8px;overflow:hidden;cursor:pointer;transition:transform .15s,box-shadow .15s}.vt-k canvas{display:block;width:100%;aspect-ratio:4/3;background:var(--creme2)}.vt-k figcaption{padding:9px 12px 11px;line-height:1.25}.vt-k b{font-weight:600}.vt-k i{margin-left:7px;font-style:normal;font-size:12.5px;color:var(--rouge)}.vt-k figcaption span{display:block;margin-top:3px;font-size:13px;color:var(--gris)}
.vt-in{position:absolute;top:8px;right:8px;min-height:32px;padding:0 11px;border-radius:16px;background:var(--creme);font-size:13px}.vt-in.on{background:var(--nuit);color:var(--creme)}
@media(hover:hover){.vt-k canvas,.vt-scene canvas{cursor:grab}.vt-k canvas:active,.vt-scene canvas:active{cursor:grabbing}.vt-k:hover{transform:translateY(-2px);box-shadow:0 3px 0 var(--nuit)}.vt-cats button:not(.on):hover,.vt-b:not(.on):hover,.vt-act button:not(.on):hover{background:color-mix(in srgb,var(--creme2) 88%,var(--nuit))}}
.vt-gv{outline:0;position:absolute;inset:0;z-index:6;display:grid;place-items:center;padding:20px;background:color-mix(in srgb,var(--nuit) 72%,transparent)}.vt-boite{width:min(1100px,100%);max-height:100%;display:flex;flex-direction:column;background:var(--creme);border-radius:8px;overflow:hidden}.vt-scene{position:relative;min-height:0;flex:0 1 auto;display:flex}.vt-scene canvas{display:block;width:100%;aspect-ratio:16/10;max-height:calc(100vh - 190px);touch-action:none;background:var(--creme2)}
.vt-rond{position:absolute;top:calc(50% - 23px);width:46px;height:46px;border-radius:50%;display:grid;place-items:center;background:var(--nuit);color:var(--creme)}.vt-rond[data-s="-1"]{left:12px}.vt-rond[data-s="1"]{right:12px}.vt-rond.vt-fx{top:12px;right:12px}
.vt-info{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px;padding:14px 18px 12px}.vt-info>div:first-child{flex:1 1 240px;min-width:0}.vt-info h3{margin:0;font-size:21px;font-weight:600;line-height:1.15}.vt-info p{margin:3px 0 0;font-size:14px}.vt-info .vt-m{color:var(--gris);font-size:13px}.vt-act{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.vt-act button{min-height:40px;padding:0 14px;border-radius:6px;background:var(--creme2);font-size:14px}.vt-act button.on{background:var(--nuit);color:var(--creme)}.vt-act span{margin-left:6px;font-size:14px;color:var(--gris);font-variant-numeric:tabular-nums}.vt-touches{padding:0 18px 14px}
.vt-tiroir{display:none;position:relative;flex:none;width:320px;height:100%;overflow:hidden auto;scrollbar-width:thin;padding:max(16px,env(safe-area-inset-top)) max(18px,env(safe-area-inset-right)) 24px 18px;border-left:2px solid var(--nuit);background:var(--creme)}.vt-ouvert .vt-tiroir{display:block}.vt-tiroir>h2{margin:0 0 6px;font-size:18px;font-weight:600;line-height:34px}.vt-x{position:absolute;top:max(12px,env(safe-area-inset-top));right:10px;width:42px;height:42px;display:grid;place-items:center}
@media(min-width:1000px){.vt.vt{--g:24px;--d:24px}.vt-barre{padding-top:16px}}
@media(max-width:760px){.vt-barre{gap:6px 14px}.vt-q{order:3;flex:1 0 200px;max-width:none}.vt-barre:has(.vt-seg) .vt-q{flex-basis:100%}.vt-b{order:3}.vt-h{order:4;flex:1 1 130px}.vt-h>span{display:none}.vt-h input{flex:1;min-width:60px;width:0}.vt-seg{order:5}.vt-lien{order:1}.vt-g{grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:9px}.vt-k figcaption span{display:none}.vt-tiroir{position:absolute;inset:0 0 0 auto;z-index:5;width:min(340px,100%)}}
@media(max-width:760px),(max-height:520px){.vt-gv{padding:0}.vt-boite{width:100%;height:100%;border-radius:0}.vt-scene{flex:1}.vt-scene canvas{aspect-ratio:auto;height:100%;max-height:none}.vt-touches,.vt-aide{display:none}.vt-info{padding:10px var(--d) max(10px,var(--b)) var(--g)}}
@media(max-height:520px){.vt-barre{position:static}.vt-cats{top:0;padding-top:8px}.vt .vt-sec h2{margin-top:14px}.vt-info h3{font-size:18px}}
@media(hover:none){.vt kbd,.vt-aide,.vt-touches{display:none}}
@media(prefers-reduced-motion:reduce){.vt-k{transition:none}}`;
