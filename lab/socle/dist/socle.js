// Socle — le minimum de JS pour les composants interactifs.
// Tabs, dropdown (<details>), menus au clavier, modal (<dialog>), tooltips, toasts, compteur de caractères. Aucune dépendance.
(() => {
  // Textes lus par les lecteurs d'écran : choisis selon <html lang>, français ou anglais (anglais pour les autres langues).
  // Pour une autre langue ou un autre ton : Socle.strings = { close: 'Schließen', menu: 'Menü', noResults: 'Keine Treffer', results: (n) => `${n} Treffer`,
  //   chars: (n) => `${n} Zeichen`, left: (n) => `noch ${n} Zeichen` }
  const STRINGS = {
    fr: { close: 'Fermer', menu: 'Menu', noResults: 'Aucun résultat', results: (n) => `${n} résultat${n > 1 ? 's' : ''}`,
      chars: (n) => `${n} caractère${n > 1 ? 's' : ''}`, left: (n) => (n ? `${n} caractère${n > 1 ? 's' : ''} restant${n > 1 ? 's' : ''}` : 'Limite atteinte') },
    en: { close: 'Close', menu: 'Menu', noResults: 'No results', results: (n) => `${n} result${n === 1 ? '' : 's'}`,
      chars: (n) => `${n} character${n === 1 ? '' : 's'}`, left: (n) => (n ? `${n} character${n === 1 ? '' : 's'} left` : 'Limit reached') },
  };
  const t = (key, ...args) => {
    const lang = (document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
    const v = window.Socle?.strings?.[key] ?? (STRINGS[lang] || STRINGS.en)[key];
    return typeof v === 'function' ? v(...args) : v;
  };
  // Tabs : .tab-list[role=tablist] > .tab[aria-controls] ; flèches gauche/droite
  function selectTab(tab) {
    const list = tab.closest('[role="tablist"]');
    for (const t of list.querySelectorAll('[role="tab"]')) {
      const on = t === tab;
      t.setAttribute('aria-selected', on);
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    }
  }
  document.addEventListener('click', (e) => {
    const tab = e.target.closest('[role="tab"]');
    if (tab) selectTab(tab);

    // Modal : <button data-modal="id"> ouvre, [data-close] ferme
    const opener = e.target.closest('[data-modal]');
    if (opener) document.getElementById(opener.dataset.modal)?.showModal();
    const closer = e.target.closest('dialog [data-close]');
    if (closer) closer.closest('dialog').close(closer.value || '');
    // clic sur le voile = fermer
    if (e.target.matches('dialog.modal[open], dialog.drawer[open]')) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
    }

    // Alerte : la croix .alert-close la retire (événement « socle:dismiss » annulable)
    // (Bandeau : pareil avec .banner-close ; data-dismiss-key="…" le garde fermé aux visites suivantes)
    const dismiss = e.target.closest('.alert-close, .banner-close');
    if (dismiss) {
      const alert = dismiss.closest('.alert, .banner');
      if (alert && alert.dispatchEvent(new CustomEvent('socle:dismiss', { bubbles: true, cancelable: true }))) {
        if (alert.contains(document.activeElement)) focusNear(alert);
        alert.classList.add('is-leaving');
        const key = alert.dataset.dismissKey;
        if (key) try { localStorage.setItem('socle-dismiss-' + key, '1'); } catch {}
        setTimeout(() => alert.remove(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150);
      }
    }

    // Dropdown : clic hors menu ou sur un item = fermer
    for (const d of document.querySelectorAll('details.dropdown[open]')) {
      if (!d.contains(e.target) || e.target.closest('.menu-item')) d.open = false;
    }
  });
  document.addEventListener('keydown', (e) => {
    const tab = e.target.closest?.('[role="tab"]');
    if (tab && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const tabs = [...tab.closest('[role="tablist"]').querySelectorAll('[role="tab"]')];
      const next = tabs[(tabs.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
      selectTab(next); next.focus();
    }
    // Menu ([role=menu]) : flèches haut/bas, Début/Fin ; Tab referme le dropdown
    const items = (menu) => [...menu.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]')]
      .filter((i) => !i.disabled && i.getAttribute('aria-disabled') !== 'true' && i.offsetParent);
    const menu = e.target.closest?.('[role="menu"]');
    if (menu && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      const list = items(menu), i = list.indexOf(e.target.closest('[role^="menuitem"]'));
      const next = { ArrowDown: list[(i + 1) % list.length], ArrowUp: list[(i - 1 + list.length) % list.length], Home: list[0], End: list.at(-1) }[e.key];
      if (next) { e.preventDefault(); next.focus(); }
    }
    if (menu && e.key === 'Tab') menu.closest('details.dropdown')?.removeAttribute('open');
    // Bouton de dropdown : flèche bas ouvre et va au premier item, Entrée/Espace aussi
    const sum = e.target.closest?.('details.dropdown > summary');
    if (sum) {
      const d = sum.parentElement;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); d.open = true;
        const list = items(d.querySelector('[role="menu"]') || d);
        (e.key === 'ArrowUp' ? list.at(-1) : list[0])?.focus();
      } else if (e.key === 'Enter' || e.key === ' ') d.dataset.kbd = '';
    }
    if (e.key === 'Escape') {
      for (const d of document.querySelectorAll('details.dropdown[open]')) {
        const had = d.contains(document.activeElement);
        d.open = false;
        if (had) d.querySelector('summary').focus();
      }
      // Tooltip : Échap le masque sans déplacer le focus ni la souris (WCAG 1.4.13)
      for (const t of document.querySelectorAll('[data-tooltip]:hover, [data-tooltip]:focus-visible')) t.classList.add('is-tip-hidden');
    }
  });
  // Dropdown ouvert au clavier : focus sur le premier item
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d.matches?.('details.dropdown') || !('kbd' in d.dataset)) return;
    delete d.dataset.kbd;
    if (d.open) d.querySelector('[role="menu"] [role^="menuitem"]:not([disabled])')?.focus();
  }, true);
  // Le tooltip masqué par Échap revient au prochain survol ou focus
  const tipBack = (e) => { const t = e.target.closest?.('.is-tip-hidden'); if (t && !t.contains(e.relatedTarget)) t.classList.remove('is-tip-hidden'); };
  document.addEventListener('mouseout', tipBack);
  document.addEventListener('focusout', tipBack);

  // Tooltip : le texte de data-tooltip doit être lu par les lecteurs d'écran.
  // Sans nom accessible → aria-label ; sinon → aria-describedby vers un texte caché.
  let tipBox, tipN = 0;
  function tipA11y(el) {
    const txt = el.dataset.tooltip;
    if (!txt) return;
    const label = el.getAttribute('aria-label');
    if (label === txt) return;
    if (!label && !el.hasAttribute('aria-labelledby') && !el.textContent.trim()) { el.setAttribute('aria-label', txt); return; }
    let id = el.dataset.tipId;
    if (!id) {
      if (!tipBox) { tipBox = document.createElement('div'); tipBox.hidden = true; tipBox.className = 'socle-tips'; document.body.append(tipBox); }
      id = el.dataset.tipId = 'socle-tip-' + ++tipN;
      const span = document.createElement('span'); span.id = id; tipBox.append(span);
      const by = el.getAttribute('aria-describedby');
      el.setAttribute('aria-describedby', by ? by + ' ' + id : id);
    }
    document.getElementById(id).textContent = txt;
  }
  const tipsAll = (rootEl = document) => rootEl.querySelectorAll?.('[data-tooltip]').forEach(tipA11y);
  // Navbar responsive : si les liens ne tiennent pas entre la marque et les actions, la barre passe en mode mobile
  // (.is-collapsed) : un bouton menu (.navbar-toggle, créé s'il manque) ouvre les liens en panneau sous la barre.
  let navN = 0;
  function navToggle(nav) { return nav.querySelector(':scope > .navbar-toggle'); }
  function setNavOpen(nav, open) {
    nav.classList.toggle('is-open', open);
    const b = navToggle(nav);
    if (!b) return;
    // Le nom ne change pas, seul aria-expanded dit si le menu est ouvert (sinon « Fermer le menu, développé »)
    b.setAttribute('aria-expanded', open);
    if (!b.hasAttribute('aria-label') && !b.hasAttribute('aria-labelledby') && !b.textContent.trim().replace(/[☰×]/g, '')) b.setAttribute('aria-label', t('menu'));
    const i = b.querySelector('.icon');
    if (i) { i.classList.toggle('ph-list', !open); i.classList.toggle('ph-x', open); } else b.textContent = open ? '×' : '☰';
  }
  function fitNavbar(nav) {
    const links = nav.querySelector(':scope > .navbar-links');
    if (!links || !nav.offsetParent) return;
    if (!nav.classList.contains('is-managed')) {
      nav.classList.add('is-managed');
      let b = navToggle(nav);
      if (!b) {
        b = document.createElement('button');
        b.type = 'button'; b.className = 'btn btn-ghost btn-icon tone-neutral size-sm navbar-toggle';
        b.innerHTML = hasIcons() ? '<i class="icon ph-list" aria-hidden="true"></i>' : '☰';
        nav.append(b);
      }
      if (!links.id) links.id = 'socle-nav-' + ++navN;
      b.setAttribute('aria-controls', links.id);
      setNavOpen(nav, false);
    }
    // mesure en mode « large » (synchrone, sans rendu intermédiaire), avec la largeur naturelle des liens
    const was = nav.classList.contains('is-collapsed');
    nav.classList.remove('is-collapsed');
    const w = (el) => el.getBoundingClientRect().width;
    const gapOf = (el) => parseFloat(getComputedStyle(el).columnGap) || 0;
    const kids = [...links.children];
    const items = [...nav.children].filter((c) => getComputedStyle(c).display !== 'none');
    const need = kids.reduce((s, c) => s + w(c), 0) + gapOf(links) * Math.max(0, kids.length - 1)
      + items.filter((c) => c !== links).reduce((s, c) => s + w(c), 0) + gapOf(nav) * Math.max(0, items.length - 1);
    const cs = getComputedStyle(nav);
    const collapse = need > nav.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 0.5;
    nav.classList.toggle('is-collapsed', collapse);
    if (was && !collapse) setNavOpen(nav, false);
  }
  const navRO = new ResizeObserver((entries) => entries.forEach((e) => fitNavbar(e.target)));
  const navsAll = (rootEl = document) => {
    if (rootEl.matches?.('.navbar')) { navRO.observe(rootEl); fitNavbar(rootEl); }
    rootEl.querySelectorAll?.('.navbar').forEach((n) => { navRO.observe(n); fitNavbar(n); });
  };
  document.fonts?.ready.then(() => navsAll());
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('.navbar-toggle');
    if (t) { const nav = t.closest('.navbar'); setNavOpen(nav, !nav.classList.contains('is-open')); return; }
    for (const nav of document.querySelectorAll('.navbar.is-open')) {
      // clic hors de la barre, ou sur un lien (pas sur l'en-tête d'un sous-menu) : on referme
      if (!nav.contains(e.target) || (e.target.closest('a.nav-link, a.menu-item') && nav.querySelector(':scope > .navbar-links').contains(e.target))) setNavOpen(nav, false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    for (const nav of document.querySelectorAll('.navbar.is-open')) {
      if (nav.querySelector('details.dropdown[open]')) continue; // Échap ferme d'abord le sous-menu
      const had = nav.contains(document.activeElement);
      setNavOpen(nav, false);
      if (had) navToggle(nav)?.focus();
    }
  });

  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'attributes') tipA11y(m.target);
      else for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches('[data-tooltip]')) tipA11y(n); tipsAll(n); navsAll(n); }
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-tooltip'] });

  // Focus rendu quand un élément qui le contient disparaît (alerte, bandeau, toast) : WCAG 2.4.3.
  // Vers `back` s'il est encore dans la page, sinon le prochain élément focalisable après `el`, sinon le précédent.
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
  function focusNear(el, back) {
    if (back?.isConnected && !el.contains(back) && !back.closest('[inert]')) { back.focus(); if (document.activeElement === back) return; }
    const all = [...document.querySelectorAll(FOCUSABLE)].filter((f) => !el.contains(f) && !f.closest('[inert], [hidden]') && f.getClientRects().length);
    const after = all.find((f) => el.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING);
    (after || all.findLast((f) => el.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_PRECEDING))?.focus();
  }

  // Toast : Socle.toast({ title, text, tone: 'success', duration: 4000 })
  // La région live existe dès le chargement : un lecteur d'écran n'annonce pas une région ajoutée avec son contenu.
  function toastRegion() {
    let region = document.querySelector('.toast-region');
    if (!region) {
      region = document.createElement('div');
      region.className = 'toast-region';
      region.setAttribute('role', 'status');
      region.setAttribute('aria-live', 'polite');
      document.body.append(region);
    }
    return region;
  }
  function toast({ title = '', text = '', tone = 'neutral', duration = 4000 } = {}) {
    const region = toastRegion(), back = document.activeElement;
    const el = document.createElement('div');
    el.className = `toast tone-${tone}`;
    el.innerHTML = '<div><strong class="toast-title"></strong><span class="toast-text"></span></div><button class="toast-close"></button>';
    el.querySelector('.toast-close').setAttribute('aria-label', t('close'));
    // Icône Phosphor si dist/icons.css est chargé, sinon le caractère ×
    el.querySelector('.toast-close').innerHTML = hasIcons() ? '<i class="icon ph-x" aria-hidden="true"></i>' : '×';
    el.querySelector('.toast-title').textContent = title;
    el.querySelector('.toast-text').textContent = text;
    let timer, left = duration, start;
    const remove = () => { clearTimeout(timer); if (el.contains(document.activeElement)) focusNear(el, back); el.classList.add('is-leaving'); setTimeout(() => el.remove(), 200); };
    // Le compte à rebours s'arrête tant que la souris ou le focus est sur le toast (WCAG 2.2.1)
    const pause = () => { if (!timer) return; clearTimeout(timer); timer = null; left -= Date.now() - start; };
    const resume = () => { if (timer || !duration || el.matches(':hover, :focus-within')) return; start = Date.now(); timer = setTimeout(remove, Math.max(left, 1500)); };
    el.addEventListener('mouseenter', pause); el.addEventListener('focusin', pause);
    el.addEventListener('mouseleave', resume); el.addEventListener('focusout', (e) => { if (!el.contains(e.relatedTarget)) setTimeout(resume); });
    el.querySelector('.toast-close').onclick = remove;
    region.append(el);
    if (duration) { start = Date.now(); timer = setTimeout(remove, duration); }
    return el;
  }

  // Slider : remplit la piste jusqu'au curseur (WebKit n'a pas de pseudo-élément pour ça)
  function fillSlider(el) {
    const min = +el.min || 0, max = el.max === '' ? 100 : +el.max;
    el.style.setProperty('--fill', ((el.value - min) / (max - min)) * 100 + '%');
  }
  // Sidebar responsive : un .sidebar-toggle (aria-controls) ouvre la .sidebar-responsive en panneau sous 900 px.
  const sbMQ = matchMedia('(max-width: 900px)');
  const sidebarOf = (t) => document.getElementById(t.getAttribute('aria-controls')) || document.querySelector('.sidebar-responsive');
  function setSidebar(sb, open, focusBack) {
    if (!sb) return;
    sb.classList.toggle('is-open', open);
    if (!sb._scrim && open) { sb._scrim = document.createElement('div'); sb._scrim.className = 'sidebar-scrim'; document.body.append(sb._scrim); }
    if (sb._scrim) sb._scrim.hidden = !open;
    // Panneau ouvert = le reste de la page est inerte (ni Tab, ni lecteur d'écran), comme derrière une modale
    if (open && !sb._inert) {
      sb._inert = [];
      for (let n = sb; n && n !== document.body; n = n.parentElement)
        for (const sib of n.parentElement.children)
          if (sib !== n && sib !== sb._scrim && !sib.inert && !sib.matches('script, style, .toast-region, dialog[open], [popover]')) { sib.inert = true; sb._inert.push(sib); }
    } else if (!open && sb._inert) { sb._inert.forEach((x) => { x.inert = false; }); sb._inert = null; }
    const toggles = [...document.querySelectorAll('.sidebar-toggle')].filter((t) => sidebarOf(t) === sb);
    toggles.forEach((t) => t.setAttribute('aria-expanded', open));
    if (open) setTimeout(() => sb.querySelector('[aria-current="page"], a[href], button')?.focus(), 0);
    else if (focusBack && (sb.contains(document.activeElement) || document.activeElement === document.body)) toggles[0]?.focus();
  }
  const sidebarsAll = () => document.querySelectorAll('.sidebar-toggle').forEach((t) => {
    if (!t.hasAttribute('aria-expanded')) t.setAttribute('aria-expanded', sidebarOf(t)?.classList.contains('is-open') || false);
  });
  const closeSidebars = (focusBack) => document.querySelectorAll('.sidebar-responsive.is-open').forEach((sb) => setSidebar(sb, false, focusBack));
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('.sidebar-toggle');
    if (t) { const sb = sidebarOf(t); setSidebar(sb, !sb?.classList.contains('is-open')); return; }
    if (e.target.classList?.contains('sidebar-scrim')) { closeSidebars(true); return; }
    const link = e.target.closest?.('.sidebar-responsive.is-open a[href]');
    if (link) setSidebar(link.closest('.sidebar-responsive'), false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.querySelector('.sidebar-responsive.is-open')) closeSidebars(true); });
  sbMQ.addEventListener('change', () => { if (!sbMQ.matches) closeSidebars(false); });

  // Input group : un clic dans le cadre place le curseur ; .input-clear vide le champ (et émet « input »)
  document.addEventListener('click', (e) => {
    const g = e.target.closest?.('.input-group');
    const input = g?.querySelector(':scope > .input');
    if (!input) return;
    if (e.target.closest('.input-clear')) { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); input.focus(); return; }
    if (!e.target.closest('input, button, a, select, textarea, label')) input.focus();
  });

  // Bandeaux déjà fermés (data-dismiss-key)
  const bannersAll = () => document.querySelectorAll('.banner[data-dismiss-key]').forEach((b) => {
    try { if (localStorage.getItem('socle-dismiss-' + b.dataset.dismissKey)) b.remove(); } catch {}
  });

  // Number input : boutons − / + (data-step="-1" / "1"), désactivés aux bornes min / max
  function syncNumber(input) {
    const g = input.closest('.input-number');
    if (!g) return;
    const v = input.valueAsNumber;
    g.querySelector('[data-step="-1"]')?.toggleAttribute('disabled', input.disabled || (input.min !== '' && v <= Number(input.min)));
    g.querySelector('[data-step="1"]')?.toggleAttribute('disabled', input.disabled || (input.max !== '' && v >= Number(input.max)));
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('.input-number [data-step]');
    const input = b?.closest('.input-number').querySelector(':scope > .input');
    if (!input || input.disabled) return;
    if (Number.isNaN(input.valueAsNumber)) input.value = input.min || 0;
    else if (Number(b.dataset.step) > 0) input.stepUp(); else input.stepDown();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  document.addEventListener('input', (e) => { if (e.target.closest?.('.input-number')) syncNumber(e.target); });

  // Combobox : <div class="combobox"> avec un input[role=combobox] et une liste [role=listbox] d'options [role=option]
  let cbN = 0;
  const norm = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const escH = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  function cbParts(el) {
    const box = el.closest('.combobox');
    return box && { box, input: box.querySelector('[role="combobox"]'), list: box.querySelector('[role="listbox"]'), live: box.querySelector(':scope > .combobox-live') };
  }
  function cbInit(box) {
    const { input, list } = cbParts(box) || {};
    if (!input || !list || box.dataset.ready) return;
    box.dataset.ready = '1';
    if (!list.id) list.id = 'socle-cb-' + ++cbN;
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('autocomplete', 'off');
    list.querySelectorAll('[role="option"]').forEach((o, i) => { if (!o.id) o.id = list.id + '-' + i; o.dataset.label ??= o.textContent.trim(); o.classList.add('menu-item'); });
    list.hidden = true;
    // Zone live vide dès le départ (une zone créée avec son texte n'est pas toujours annoncée)
    const live = document.createElement('span');
    live.className = 'combobox-live sr-only'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
    box.append(live);
  }
  const cbOptions = (list) => [...list.querySelectorAll('[role="option"]')];
  const cbVisible = (list) => cbOptions(list).filter((o) => !o.hidden);
  function cbOpen({ input, list }, open) {
    list.hidden = !open;
    input.setAttribute('aria-expanded', open);
    if (!open) { input.removeAttribute('aria-activedescendant'); cbOptions(list).forEach((o) => o.classList.remove('is-active')); }
  }
  function cbFilter(p, q) {
    const n = norm(q.trim());
    let count = 0;
    for (const o of cbOptions(p.list)) {
      const label = o.dataset.label, k = norm(label).indexOf(n);
      o.hidden = n !== '' && k < 0;
      if (!o.hidden) count++;
      o.innerHTML = '<span>' + (n && k >= 0 ? escH(label.slice(0, k)) + '<mark>' + escH(label.slice(k, k + n.length)) + '</mark>' + escH(label.slice(k + n.length)) : escH(label)) + '</span>';
    }
    let empty = p.list.querySelector('.combobox-empty');
    if (!count && !empty) { empty = document.createElement('li'); empty.className = 'combobox-empty'; empty.setAttribute('role', 'presentation'); empty.textContent = p.box.dataset.empty || t('noResults'); p.list.append(empty); }
    if (empty) empty.hidden = count > 0;
    // Nombre de résultats annoncé (zone live du combobox), après une courte pause dans la frappe
    if (p.live) { clearTimeout(p.box._liveT); p.box._liveT = setTimeout(() => { p.live.textContent = n ? (count ? t('results', count) : p.box.dataset.empty || t('noResults')) : ''; }, 500); }
  }
  function cbActive(p, o) {
    cbOptions(p.list).forEach((x) => x.classList.toggle('is-active', x === o));
    if (o) { p.input.setAttribute('aria-activedescendant', o.id); o.scrollIntoView({ block: 'nearest' }); } else p.input.removeAttribute('aria-activedescendant');
  }
  function cbSelect(p, o) {
    cbOptions(p.list).forEach((x) => x.setAttribute('aria-selected', x === o));
    p.input.value = o.dataset.label;
    p.input.dataset.value = o.dataset.value ?? o.dataset.label;
    cbFilter(p, '');
    cbOpen(p, false);
    p.input.dispatchEvent(new Event('change', { bubbles: true }));
    p.box.dispatchEvent(new CustomEvent('socle:select', { bubbles: true, detail: { value: p.input.dataset.value, label: o.dataset.label } }));
  }
  document.addEventListener('input', (e) => {
    const p = e.target.matches?.('.combobox [role="combobox"]') && cbParts(e.target);
    if (!p) return;
    cbInit(p.box); cbFilter(p, p.input.value); cbOpen(p, true); cbActive(p, cbVisible(p.list)[0]);
  });
  document.addEventListener('keydown', (e) => {
    const p = e.target.matches?.('.combobox [role="combobox"]') && cbParts(e.target);
    if (!p) return;
    cbInit(p.box);
    const vis = cbVisible(p.list), cur = vis.findIndex((o) => o.classList.contains('is-active'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (p.list.hidden) { cbFilter(p, ''); cbOpen(p, true); }
      const v = cbVisible(p.list), d = e.key === 'ArrowDown' ? 1 : -1;
      cbActive(p, v[cur < 0 ? (d > 0 ? 0 : v.length - 1) : (cur + d + v.length) % v.length]);
    } else if (e.key === 'Enter' && !p.list.hidden && cur >= 0) { e.preventDefault(); cbSelect(p, vis[cur]); }
    else if (e.key === 'Escape') { if (!p.list.hidden) { e.stopPropagation(); cbOpen(p, false); } else { p.input.value = ''; cbFilter(p, ''); } }
    else if (e.key === 'Tab') cbOpen(p, false);
  });
  document.addEventListener('mousedown', (e) => { if (e.target.closest?.('.combobox [role="listbox"], .combobox-toggle')) e.preventDefault(); });
  document.addEventListener('click', (e) => {
    const o = e.target.closest?.('.combobox [role="option"]');
    if (o) { cbSelect(cbParts(o), o); return; }
    const t = e.target.closest?.('.combobox-toggle');
    if (t) { const p = cbParts(t); cbInit(p.box); cbFilter(p, ''); cbOpen(p, p.list.hidden); p.input.focus(); }
  });
  document.addEventListener('focusout', (e) => {
    const p = e.target.matches?.('.combobox [role="combobox"]') && cbParts(e.target);
    if (p && !p.box.contains(e.relatedTarget)) cbOpen(p, false);
  });
  const combosAll = () => document.querySelectorAll('.combobox').forEach(cbInit);

  // Data table : tri par colonne (th > .th-sort, data-sort sur une cellule pour une autre clé) et sélection de lignes
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('th .th-sort');
    if (btn) {
      const th = btn.closest('th'), table = th.closest('table'), body = table.tBodies[0];
      const idx = [...th.parentElement.children].indexOf(th);
      const dir = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
      th.parentElement.querySelectorAll('th[aria-sort]').forEach((x) => x.setAttribute('aria-sort', 'none'));
      th.setAttribute('aria-sort', dir);
      const key = (tr) => { const c = tr.children[idx]; return c ? (c.dataset.sort ?? c.textContent.trim()) : ''; };
      const rows = [...body.rows].sort((a, b) => key(a).localeCompare(key(b), 'fr', { numeric: true, sensitivity: 'base' }) * (dir === 'ascending' ? 1 : -1));
      body.append(...rows);
      return;
    }
    const none = e.target.closest?.('[data-select-none]');
    if (none) { const box = none.closest('.data-table'); box?.querySelectorAll('[data-select-row]').forEach((r) => { r.checked = false; }); const t = box?.querySelector('table'); if (t) syncSelection(t); }
  });
  function syncSelection(table) {
    const rows = [...table.querySelectorAll('[data-select-row]')], n = rows.filter((r) => r.checked).length;
    rows.forEach((r) => r.closest('tr')?.classList.toggle('is-selected', r.checked));
    const all = table.querySelector('[data-select-all]');
    if (all) { all.checked = n > 0 && n === rows.length; all.indeterminate = n > 0 && n < rows.length; }
    const box = table.closest('.data-table');
    box?.querySelectorAll('[data-selected-count]').forEach((el) => { el.textContent = n; });
    const bulk = box?.querySelector('.data-table-bulk');
    if (bulk) bulk.hidden = n === 0;
  }
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches?.('[data-select-all]')) { const table = t.closest('table'); table.querySelectorAll('[data-select-row]').forEach((r) => { r.checked = t.checked; }); syncSelection(table); }
    else if (t.matches?.('[data-select-row]')) syncSelection(t.closest('table'));
  });

  // Zone de texte : compteur (.input[data-count], limite = maxlength) et hauteur auto (.input-grow) sans field-sizing.
  // Le compteur visible est lu au focus (aria-describedby) ; près de la limite, le reste est annoncé (sans spam : 600 ms après la frappe).
  let countN = 0, countLive = null;
  function countInit(el) {
    if (el._count) return;
    if (!countLive) {
      countLive = document.createElement('span');
      countLive.className = 'sr-only socle-live'; countLive.setAttribute('role', 'status');
      document.body.append(countLive);
    }
    const out = document.createElement('span');
    out.className = 'input-count'; out.id = 'socle-count-' + ++countN; out.setAttribute('aria-hidden', 'true');
    const field = el.parentElement?.matches('.field') ? el.parentElement : null;
    if (field) field.append(out); else el.after(out);
    el.setAttribute('aria-describedby', [el.getAttribute('aria-describedby'), out.id].filter(Boolean).join(' '));
    el._count = out;
    countUpdate(el, true);
  }
  function countUpdate(el, quiet) {
    const out = el._count, n = el.value.length, max = el.maxLength > 0 ? el.maxLength : 0, left = max - n;
    const near = max > 0 && left <= Math.max(10, Math.round(max * 0.1));
    out.textContent = max ? `${n} / ${max}` : t('chars', n);
    out.classList.toggle('is-near', near && left > 0);
    out.classList.toggle('is-full', max > 0 && left <= 0);
    if (quiet || !near) return;
    clearTimeout(el._countT);
    el._countT = setTimeout(() => { countLive.textContent = t('left', Math.max(0, left)); }, 600);
  }
  const GROW = !window.CSS?.supports?.('field-sizing', 'content');
  function grow(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + el.offsetHeight - el.clientHeight + 'px'; }
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el._count) countUpdate(el);
    if (GROW && el.matches?.('textarea.input-grow')) grow(el);
  });

  const refresh = () => { toastRegion(); document.querySelectorAll('.input[data-count]').forEach(countInit); if (GROW) document.querySelectorAll('textarea.input-grow').forEach(grow); document.querySelectorAll('input.slider').forEach(fillSlider); tipsAll(); navsAll(); sidebarsAll(); bannersAll(); combosAll(); document.querySelectorAll('.input-number > .input').forEach(syncNumber); };
  document.addEventListener('input', (e) => { if (e.target.matches?.('input.slider')) fillSlider(e.target); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh); else refresh();

  // Popover : <button popovertarget="id"> + <div popover id="id" class="popover">
  // placé sous le bouton (au-dessus s'il manque de place), aligné à gauche, gardé dans l'écran
  function placePopover(pop) {
    const btn = document.querySelector(`[popovertarget="${pop.id}"]`);
    if (!btn) return;
    const b = btn.getBoundingClientRect(), p = pop.getBoundingClientRect(), gap = 6, m = 8;
    const end = pop.dataset.placement === 'bottom-end';
    let left = end ? b.right - p.width : b.left;
    left = Math.max(m, Math.min(left, innerWidth - p.width - m));
    let top = b.bottom + gap;
    if (top + p.height > innerHeight - m && b.top - gap - p.height > m) top = b.top - gap - p.height;
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }
  document.addEventListener('toggle', (e) => {
    if (e.target.matches?.('.popover[popover]') && e.newState === 'open') placePopover(e.target);
  }, true);
  const replace = () => document.querySelectorAll('.popover:popover-open').forEach(placePopover);
  addEventListener('scroll', replace, true);
  addEventListener('resize', replace);

  // Dropzone : glisser-déposer vers l'<input type="file"> qu'elle contient (déclenche "change")
  const zoneOf = (e) => e.target.closest?.('.dropzone');
  document.addEventListener('dragover', (e) => {
    const z = zoneOf(e);
    if (z && !z.querySelector('input:disabled')) { e.preventDefault(); z.classList.add('is-dragover'); }
  });
  document.addEventListener('dragleave', (e) => {
    const z = zoneOf(e);
    if (z && !z.contains(e.relatedTarget)) z.classList.remove('is-dragover');
  });
  document.addEventListener('drop', (e) => {
    const z = zoneOf(e);
    if (!z) return;
    e.preventDefault();
    z.classList.remove('is-dragover');
    const input = z.querySelector('input[type="file"]');
    if (!input || input.disabled || !e.dataTransfer.files.length) return;
    const dt = new DataTransfer();
    const files = input.multiple ? [...e.dataTransfer.files] : [e.dataTransfer.files[0]];
    files.forEach((f) => dt.items.add(f));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });

  var iconsLoaded; // var : hasIcons() peut être appelé (navbar) avant cette ligne
  function hasIcons() {
    if (iconsLoaded === undefined) {
      const i = document.createElement('i'); i.className = 'ph-x'; document.body.append(i);
      iconsLoaded = getComputedStyle(i, '::before').content !== 'none'; i.remove();
    }
    return iconsLoaded;
  }

  window.Socle = { toast, selectTab, refresh, placePopover, strings: window.Socle?.strings || {} };
})();
