/* Recherche dans la doc : ⌘K / Ctrl+K ou « / ».
   Index construit à la première ouverture, depuis le DOM : pages du menu (nom FR + nom anglais),
   intertitres de chaque page, et classes/tokens cités dans le code de la page. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

  const dlg = document.createElement('dialog');
  dlg.className = 'modal doc-search';
  dlg.setAttribute('aria-label', 'Rechercher dans la doc');
  dlg.innerHTML = `
    <label class="input-group size-lg doc-search-field"><i class="icon ti-search" aria-hidden="true"></i>
      <input class="input" type="search" placeholder="Composant, classe, token…" autocomplete="off" spellcheck="false"
        role="combobox" aria-expanded="false" aria-controls="doc-search-list" aria-autocomplete="list" aria-label="Rechercher dans la doc">
      <kbd class="kbd">Échap</kbd></label>
    <ul class="doc-search-list" id="doc-search-list" role="listbox" aria-label="Résultats"></ul>
    <p class="doc-search-empty text-subtle" hidden></p>
    <p class="sr-only" aria-live="polite" data-count></p>
    <p class="doc-search-foot text-subtle"><span><kbd class="kbd">↑</kbd><kbd class="kbd">↓</kbd> parcourir</span><span><kbd class="kbd">↵</kbd> ouvrir</span></p>`;
  document.body.append(dlg);
  const input = $('input', dlg), list = $('ul', dlg), empty = $('.doc-search-empty', dlg), count = $('[data-count]', dlg);

  /* ---------- index ---------- */
  let index = null;
  function build() {
    const items = [], codes = new Map(), pages = {}, roots = {};
    let group = '';
    const names = window.DocNames || {};
    for (const el of $$('.doc-nav .doc-nav-head, .doc-nav a[href^="#"]')) {
      if (el.matches('.doc-nav-head')) { group = el.textContent.trim(); continue; }
      const id = el.getAttribute('href').slice(1);
      const sec = document.getElementById(id);
      if (!sec || !sec.matches('.doc-section')) continue;
      const cat = el.closest('.tab-group')?.querySelector('.tab-group-label')?.textContent.trim();
      const where = cat ? `${group} · ${cat}` : group;
      const title = el.textContent.trim();
      const alias = (names[id] || []).filter((n) => n !== title).join(' ');
      items.push({ kind: 'page', id, title, where, keys: norm(`${title} ${alias} ${id}`), alias });
      for (const h of $$('h2, h3', sec)) {
        if (h.closest('.doc-demo, .doc-demo-frame, .doc-bd, dialog, .doc-usage') || h.matches('.doc-title')) continue;
        const t = h.textContent.trim().replace(/\s+/g, ' ');
        if (h.matches('.doc-sub') && ['Exemples', 'Utilisation', 'Builder', 'Tokens'].includes(t)) continue; // intertitres ajoutés par docs.js
        if (t && t.length < 80) items.push({ kind: 'heading', id, el: h, title: t, where: title, keys: norm(t) });
      }
      // classes et tokens : cités dans le texte (poids 5) ou présents dans les exemples (poids 1)
      const k = names[id] ? 3 : 1; // les pages de composants et de modèles l'emportent sur les pages de fond
      const bump = (c, w) => { const m = codes.get(c) || new Map(); m.set(id, (m.get(id) || 0) + w * k); codes.set(c, m); };
      for (const c of $$('code', sec)) {
        if (c.closest('pre')) continue;
        for (const w of c.textContent.split(/[\s,]+/)) {
          const m = w.match(/^(\.?[a-z][a-z0-9-]{1,40}|--[a-z][a-z0-9-]+|data-[a-z-]+)$/);
          if (m) bump(m[1].replace(/^\./, ''), 5);
        }
      }
      const first = new Map();
      for (const el of $$('.doc-demo [class], .doc-demo-frame [class]', sec)) {
        const cl = [...el.classList].filter((c) => !c.startsWith('doc-') && !c.startsWith('ti-'));
        cl.forEach((c) => bump(c, 1));
        if (cl[0]) first.set(cl[0], (first.get(cl[0]) || 0) + 1);
      }
      // classe racine de la page : celle qui porte son nom, sinon la première classe la plus fréquente des exemples
      const guess = id.replace(/button/g, 'btn'); // button → btn, button-group → btn-group
      if (names[id]) roots[id] = codes.get(guess)?.has(id) ? guess : [...first].sort((a, b) => b[1] - a[1])[0]?.[0];
      // texte courant de la page (hors exemples et code), pour un résultat « dans le texte » avec extrait
      const txt = $$('p, li, td, dd', sec).filter((e) => !e.closest('.doc-demo, .doc-demo-frame, .doc-bd, pre, dialog, nav')).map((e) => e.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' · ');
      if (txt) items.push({ kind: 'text', id, title, text: txt, where: where, keys: norm(txt) });
      pages[id] = title;
    }
    // une classe = un résultat, vers la page qui l'utilise le plus
    for (const [c, m] of codes) {
      // d'abord la page dont la classe racine préfixe la classe (btn-outline → Bouton), la plus longue gagne
      const own = Object.entries(roots).filter(([, r]) => r && (c === r || c.startsWith(r + '-'))).sort((a, b) => b[1].length - a[1].length)[0];
      const id = own ? own[0] : [...m].sort((a, b) => b[1] - a[1])[0][0];
      items.push({ kind: 'code', id, title: c, where: pages[id], keys: norm(c) });
    }
    return items;
  }

  /* ---------- recherche ---------- */
  function score(it, words, q) {
    let s = 0;
    for (const w of words) {
      const i = it.keys.indexOf(w);
      if (i < 0) return 0;
      s += i === 0 ? 30 : /[\s-]/.test(it.keys[i - 1]) ? 20 : 8;
    }
    if (it.keys === q || norm(it.title) === q) s += 60;
    return s + { page: 100, heading: 30, code: 20, text: 0 }[it.kind];
  }
  function mark(text, words) {
    const n = norm(text);
    const hits = [];
    for (const w of words) { const i = n.indexOf(w); if (i >= 0) hits.push([i, i + w.length]); }
    hits.sort((a, b) => a[0] - b[0]);
    let out = '', at = 0;
    for (const [a, b] of hits) { if (a < at) continue; out += esc(text.slice(at, a)) + '<mark>' + esc(text.slice(a, b)) + '</mark>'; at = b; }
    return out + esc(text.slice(at));
  }
  function snippet(text, words) {
    const i = norm(text).indexOf(words[0]);
    const a = Math.max(0, i - 40), b = Math.min(text.length, i + words[0].length + 70);
    return (a ? '…' : '') + text.slice(a, b).trim() + (b < text.length ? '…' : '');
  }
  const ICON = { page: 'ti-file-text', heading: 'ti-hash', code: 'ti-code', text: 'ti-align-left' };
  let results = [], active = -1;
  function render() {
    const q = norm(input.value.trim());
    const words = q.split(/\s+/).filter(Boolean);
    if (!words.length) {
      results = [];
      list.innerHTML = '';
      empty.hidden = false;
      empty.textContent = 'Tapez le nom d\'un composant (« bouton », « modal »), une classe (btn-outline) ou un token (--space-04).';
      input.setAttribute('aria-expanded', 'false');
      count.textContent = '';
      setActive(-1);
      return;
    }
    const seen = new Set();
    results = index.map((it) => [it, score(it, words, q)]).filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([it]) => it)
      .filter((it) => { const k = it.kind + it.id + it.title; if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, 40);
    list.innerHTML = results.map((it, i) => `<li role="option" id="ds-opt-${i}" class="doc-search-item" data-i="${i}" aria-selected="false">
      <i class="icon ${ICON[it.kind]}" aria-hidden="true"></i>
      <span class="doc-search-main">${it.kind === 'code' ? `<code>${mark(it.title, words)}</code>` : it.kind === 'text' ? `<span>${esc(it.title)}</span><span class="doc-search-snippet">${mark(snippet(it.text, words), words)}</span>` : `<span>${mark(it.title, words)}</span>`}${it.kind === 'page' && it.alias ? `<span class="doc-search-alias" lang="en">${mark(it.alias, words)}</span>` : ''}</span>
      <span class="doc-search-where">${esc(it.where)}</span></li>`).join('');
    empty.hidden = results.length > 0;
    empty.textContent = results.length ? '' : `Aucun résultat pour « ${input.value.trim()} ».`;
    input.setAttribute('aria-expanded', String(results.length > 0));
    count.textContent = results.length ? `${results.length} résultat${results.length > 1 ? 's' : ''}` : 'Aucun résultat';
    setActive(results.length ? 0 : -1);
  }
  function setActive(i) {
    active = i;
    $$('[role="option"]', list).forEach((li, k) => li.setAttribute('aria-selected', String(k === i)));
    const li = $(`#ds-opt-${i}`, list);
    if (li) { input.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); }
    else input.removeAttribute('aria-activedescendant');
  }
  function go(i) {
    const it = results[i];
    if (!it) return;
    navigated = true;
    dlg.close();
    if (location.hash !== '#' + it.id) location.hash = it.id;
    if (it.kind === 'heading') {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        it.el.setAttribute('tabindex', '-1');
        it.el.scrollIntoView({ block: 'start' });
        it.el.focus({ preventScroll: true });
      }));
    }
  }

  /* ---------- ouverture / clavier ---------- */
  let opener = null, navigated = false;
  function open() {
    if (dlg.open) return;
    index ||= build();
    opener = document.activeElement; navigated = false;
    dlg.showModal();
    input.select();
    render();
  }
  dlg.addEventListener('close', () => { if (!navigated && opener && document.contains(opener)) opener.focus(); });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) { dlg.close(); return; } // clic sur le fond
    const li = e.target.closest('[role="option"]');
    if (li) go(+li.dataset.i);
  });
  list.addEventListener('mousemove', (e) => { const li = e.target.closest('[role="option"]'); if (li && +li.dataset.i !== active) setActive(+li.dataset.i); });
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (results.length) setActive((active + 1) % results.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (results.length) setActive((active - 1 + results.length) % results.length); }
    else if (e.key === 'Enter') { e.preventDefault(); go(active); }
    else if (e.key === 'Home' && e.ctrlKey) { e.preventDefault(); setActive(0); }
  });
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
    if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); dlg.open ? dlg.close() : open(); }
    else if (e.key === '/' && !typing && !dlg.open) { e.preventDefault(); open(); }
  });
  for (const b of $$('[data-search-open]')) {
    b.addEventListener('click', open);
    const k = $('.kbd', b);
    if (k) k.textContent = isMac ? '⌘K' : 'Ctrl K';
    b.setAttribute('aria-keyshortcuts', isMac ? 'Meta+K' : 'Control+K');
  }
  window.DocSearch = { open };
})();
