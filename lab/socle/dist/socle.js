// Socle — le minimum de JS pour les composants interactifs.
// Tabs, dropdown (<details>), menus au clavier, modal (<dialog>), tooltips, toasts, compteur de caractères, boutons bascule, liens désactivés. Aucune dépendance.
(() => {
  // Textes lus par les lecteurs d'écran : choisis selon <html lang>, français ou anglais (anglais pour les autres langues).
  // Pour une autre langue ou un autre ton : Socle.strings = { close: 'Schließen', menu: 'Menü', noResults: 'Keine Treffer', results: (n) => `${n} Treffer`,
  //   chars: (n) => `${n} Zeichen`, left: (n) => `noch ${n} Zeichen` }
  const STRINGS = {
    fr: { close: 'Fermer', menu: 'Menu', noResults: 'Aucun résultat', results: (n) => `${n} résultat${n > 1 ? 's' : ''}`,
      chooseDate: 'Choisir une date', calendar: 'Calendrier', prevMonth: 'Mois précédent', nextMonth: 'Mois suivant', prevYear: 'Année précédente', nextYear: 'Année suivante', today: "Aujourd'hui", clear: 'Effacer',
      chooseRange: 'Choisir une période', chooseMonth: 'Choisir un mois', chooseYear: 'Choisir une année', chooseTime: 'Choisir une heure', hours: 'Heures', minutes: 'Minutes', prevYears: 'Années précédentes', nextYears: 'Années suivantes', thisMonth: 'Ce mois-ci', thisYear: 'Cette année', strength: 'Très faible,Faible,Correct,Solide',
      copy: 'Copier', copied: 'Copié', copyFailed: 'Copie impossible', chars: (n) => `${n} caractère${n > 1 ? 's' : ''}`, left: (n) => (n ? `${n} caractère${n > 1 ? 's' : ''} restant${n > 1 ? 's' : ''}` : 'Limite atteinte') },
    en: { close: 'Close', menu: 'Menu', noResults: 'No results', results: (n) => `${n} result${n === 1 ? '' : 's'}`,
      chooseDate: 'Choose a date', calendar: 'Calendar', prevMonth: 'Previous month', nextMonth: 'Next month', prevYear: 'Previous year', nextYear: 'Next year', today: 'Today', clear: 'Clear',
      chooseRange: 'Choose a date range', chooseMonth: 'Choose a month', chooseYear: 'Choose a year', chooseTime: 'Choose a time', hours: 'Hours', minutes: 'Minutes', prevYears: 'Previous years', nextYears: 'Next years', thisMonth: 'This month', thisYear: 'This year', strength: 'Very weak,Weak,Fair,Strong',
      copy: 'Copy', copied: 'Copied', copyFailed: 'Copy failed', chars: (n) => `${n} character${n === 1 ? '' : 's'}`, left: (n) => (n ? `${n} character${n === 1 ? '' : 's'} left` : 'Limit reached') },
  };
  const t = (key, ...args) => {
    const lang = (document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
    const v = window.Socle?.strings?.[key] ?? (STRINGS[lang] || STRINGS.en)[key];
    return typeof v === 'function' ? v(...args) : v;
  };
  // Tabs : .tab-list[role=tablist] > .tab[aria-controls] ; flèches gauche/droite (haut/bas si aria-orientation=vertical)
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
  // Lien désactivé (aria-disabled) ou bouton en attente (aria-busy) : inactifs aussi au clavier (Entrée, Espace, envoi de formulaire).
  // Phase de capture : le clic n'atteint ni l'élément ni les écouteurs de l'app.
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('a[aria-disabled="true"], button[aria-disabled="true"], .btn[aria-busy="true"]')) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  document.addEventListener('click', (e) => {
    const tab = e.target.closest('[role="tab"]');
    if (tab) selectTab(tab);

    // Bouton bascule d'un groupe : aria-pressed inversé au clic
    const tog = e.target.closest('.btn-group > .btn[aria-pressed]');
    if (tog && !tog.disabled) tog.setAttribute('aria-pressed', String(tog.getAttribute('aria-pressed') !== 'true'));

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
    // vertical (aria-orientation) : haut/bas ; les onglets d'un groupe replié sont sautés
    const tlist = tab?.closest('[role="tablist"]');
    const [prevKey, nextKey] = tlist?.getAttribute('aria-orientation') === 'vertical' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    if (tab && (e.key === prevKey || e.key === nextKey)) {
      e.preventDefault();
      const tabs = [...tlist.querySelectorAll('[role="tab"]')].filter((t) => t === tab || t.offsetParent);
      const next = tabs[(tabs.indexOf(tab) + (e.key === nextKey ? 1 : -1) + tabs.length) % tabs.length];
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
      // Menu ouvert dans une modale : Échap ferme le menu seulement (preventDefault empêche la <dialog> de se fermer aussi)
      if (document.querySelector('dialog[open] details.dropdown[open]')) e.preventDefault();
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
    if (i) { i.classList.toggle('ti-menu-2', !open); i.classList.toggle('ti-x', open); } else b.textContent = open ? '×' : '☰';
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
        b.innerHTML = hasIcons() ? '<i class="icon ti-menu-2" aria-hidden="true"></i>' : '☰';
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
    // Icône Tabler si dist/icons.css est chargé, sinon le caractère ×
    el.querySelector('.toast-close').innerHTML = hasIcons() ? '<i class="icon ti-x" aria-hidden="true"></i>' : '×';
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
    else if (e.key === 'Escape') { if (!p.list.hidden) { e.preventDefault(); e.stopPropagation(); cbOpen(p, false); } else { p.input.value = ''; cbFilter(p, ''); } }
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

  // Date picker : <div class="datepicker"> avec un .input et un .datepicker-toggle ; socle.js ajoute le calendrier.
  //   data-mode="month" (mois et année, valeur AAAA-MM) ou "year" (AAAA) ; .datepicker-range : deux .input (début, fin), une période ;
  //   .datepicker-inline (sans champ) : calendrier toujours visible. data-min / data-max (AAAA-MM-JJ ou « today »), data-value,
  //   data-disabled-days="0,6" (0 = dimanche), data-week-start (0 ou 1), data-months (mois affichés côte à côte ; 2 pour une période).
  // Saisie guidée : chiffres seulement, séparateurs ajoutés à mesure. Valeur dans input.dataset.value (et les input[type=hidden]
  // du .datepicker, dans l'ordre) ; le choix émet change et socle:select (detail.value, ou detail.start / detail.end).
  let dpN = 0;
  const dpLang = () => (document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
  const pad = (n) => String(n).padStart(2, '0');
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const keyOf = (d, lvl) => (lvl === 'year' ? String(d.getFullYear()) : lvl === 'month' ? isoOf(d).slice(0, 7) : isoOf(d));
  const dayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const addMonths = (d, n) => { const r = new Date(d.getFullYear(), d.getMonth() + n, 1); r.setDate(Math.min(d.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate())); return r; };
  const monthStart = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
  const parseKey = (s) => {
    if (s === 'today') return dayOf(new Date());
    const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(s || '');
    if (!m) return null;
    const mo = m[2] ? m[2] - 1 : 0, d = new Date(+m[1], mo, m[3] ? +m[3] : 1);
    return d.getMonth() === mo ? d : null;
  };
  const FMT = { day: { day: '2-digit', month: '2-digit', year: 'numeric' }, month: { month: '2-digit', year: 'numeric' }, year: { year: 'numeric' } };
  const dpFmt = (mode) => new Intl.DateTimeFormat(dpLang(), FMT[mode]);
  // Ordre et longueur des groupes de chiffres de la langue (fr : jj/mm/aaaa ; en : mm/jj/aaaa) et séparateur
  function dpPattern(mode) {
    const parts = dpFmt(mode).formatToParts(new Date(2026, 11, 31));
    const order = parts.filter((p) => p.type !== 'literal').map((p) => p.type);
    return { order, lens: order.map((k) => (k === 'year' ? 4 : 2)), sep: (parts.find((p) => p.type === 'literal')?.value || '/').trim() || '/' };
  }
  // Saisie guidée : ne garde que les chiffres et remet les séparateurs (« 16122026 » → « 16/12/2026 ») ;
  // un séparateur tapé après un seul chiffre complète par un zéro (« 4/ » → « 04/ »), comme un premier chiffre
  // trop grand pour sa case (firsts : plus grand premier chiffre possible ; jour 3, mois 1, heure 2, minutes 5)
  function maskInput(input, lens, sep, e, firsts = []) {
    const deleting = e?.inputType?.startsWith('delete');
    const atEnd = (input.selectionStart ?? input.value.length) >= input.value.length;
    let raw = input.value;
    if (atEnd && e?.inputType === 'insertText' && /^[\s/.\-:]$/.test(e.data)) {
      const groups = raw.slice(0, -1).split(/\D+/);
      const last = groups.at(-1);
      if (last.length === 1 && groups.length < lens.length) raw = raw.slice(0, -2) + '0' + last;
    }
    const caretDigits = raw.slice(0, atEnd ? raw.length : input.selectionStart).replace(/\D/g, '').length;
    const digits = raw.replace(/\D/g, '');
    let out = '', i = 0;
    for (let g = 0; g < lens.length && i < digits.length; g++) {
      let part;
      if (firsts[g] != null && lens[g] === 2 && +digits[i] > firsts[g]) { part = '0' + digits[i]; i += 1; }
      else { part = digits.slice(i, i + lens[g]); i += part.length; }
      out += part;
      if (part.length === lens[g] && g < lens.length - 1 && (i < digits.length || !deleting)) out += sep;
    }
    if (out === input.value) return;
    input.value = out;
    let pos = out.length;
    if (!atEnd) { pos = 0; for (let n = 0; pos < out.length && n < caretDigits; pos++) if (/\d/.test(out[pos])) n++; }
    input.setSelectionRange?.(pos, pos);
  }
  // Lettres refusées avant même d'apparaître
  const blockLetters = (e) => { if (e.inputType === 'insertText' && e.data && /[^\d\s/.\-:]/.test(e.data)) e.preventDefault(); };
  function dpParse(text, mode) {
    const s = text.trim();
    if (!s) return null;
    const { order, lens } = dpPattern(mode);
    let nums = s.split(/\D+/).filter(Boolean);
    const total = lens.reduce((a, b) => a + b, 0);
    if (nums.length === 1 && nums[0].length === total && lens.length > 1) { let i = 0; nums = lens.map((l) => nums[0].slice(i, (i += l))); }
    if (nums.length !== order.length) return undefined;
    const v = { day: 1, month: 1 };
    order.forEach((k, i) => { v[k] = +nums[i]; });
    if (v.year < 100) v.year += 2000;
    const d = new Date(v.year, v.month - 1, v.day);
    return d.getFullYear() === v.year && d.getMonth() === v.month - 1 && d.getDate() === v.day ? d : undefined;
  }
  const dpParts = (el) => el.closest('.datepicker')?._dp;
  function dpInit(box) {
    if (box._dp) return box._dp;
    const inputs = [...box.querySelectorAll('.input')], toggle = box.querySelector('.datepicker-toggle');
    const inline = box.classList.contains('datepicker-inline'), range = box.classList.contains('datepicker-range');
    const mode = range ? 'day' : ['month', 'year'].includes(box.dataset.mode) ? box.dataset.mode : 'day';
    const cal = document.createElement('div');
    cal.className = 'datepicker-cal';
    cal.id = 'socle-dp-' + ++dpN;
    const label = t(range ? 'chooseRange' : mode === 'month' ? 'chooseMonth' : mode === 'year' ? 'chooseYear' : 'chooseDate');
    if (inline) { cal.setAttribute('role', 'group'); cal.setAttribute('aria-label', box.dataset.label || t('calendar')); }
    else { cal.setAttribute('role', 'dialog'); cal.setAttribute('aria-label', label); cal.hidden = true; }
    const body = document.createElement('div'), live = document.createElement('span');
    live.className = 'sr-only'; live.setAttribute('aria-live', 'polite');
    cal.append(body, live);
    box.append(cal);
    const s = box._dp = { box, inputs, toggle, cal, body, live, inline, range, mode, level: mode, months: +box.dataset.months || (range ? 2 : 1), value: null, start: null, end: null, hover: null, view: null, focus: null };
    if (toggle) { toggle.setAttribute('aria-haspopup', 'dialog'); toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-controls', cal.id); if (!toggle.getAttribute('type')) toggle.type = 'button'; }
    inputs.forEach((i) => { i.setAttribute('inputmode', 'numeric'); i.autocomplete ||= 'off'; });
    if (range) {
      const [a, b] = (box.dataset.value || '').split('/');
      dpSetRange(s, parseKey(a) || (inputs[0] && dpParse(inputs[0].value, 'day')) || null, parseKey(b) || (inputs[1] && dpParse(inputs[1].value, 'day')) || null, false);
    } else {
      const start = parseKey(box.dataset.value) || (inputs[0] && dpParse(inputs[0].value, mode));
      if (start) dpSet(s, start, false);
    }
    if (inline) { const d = dpClamp(s, s.start || s.value || dayOf(new Date())); s.view = monthStart(d); s.focus = d; dpRender(s); }
    return s;
  }
  const dpMin = (s) => parseKey(s.box.dataset.min), dpMax = (s) => parseKey(s.box.dataset.max);
  // Une date (ou un mois, une année entière selon lvl) hors limites ou un jour de semaine exclu
  function dpOff(s, d, lvl = 'day') {
    const min = dpMin(s), max = dpMax(s);
    const first = lvl === 'year' ? new Date(d.getFullYear(), 0, 1) : lvl === 'month' ? monthStart(d) : d;
    const last = lvl === 'year' ? new Date(d.getFullYear(), 11, 31) : lvl === 'month' ? new Date(d.getFullYear(), d.getMonth() + 1, 0) : d;
    if ((min && last < min) || (max && first > max)) return true;
    return lvl === 'day' && (s.box.dataset.disabledDays || '').split(',').filter(Boolean).map(Number).includes(d.getDay());
  }
  const dpClamp = (s, d) => { const min = dpMin(s), max = dpMax(s); return min && d < min ? min : max && d > max ? max : d; };
  function dpWrite(s, i, d) {
    const input = s.inputs[i], key = d ? keyOf(d, s.mode) : '';
    if (input) { input.value = d ? dpFmt(s.mode).format(d) : ''; input.dataset.value = key; input.removeAttribute('aria-invalid'); }
    const hidden = s.box.querySelectorAll(':scope > input[type="hidden"]')[i];
    if (hidden) hidden.value = key;
  }
  function dpEmit(s, detail) {
    s.writing = true;
    s.inputs.forEach((i) => i.dispatchEvent(new Event('change', { bubbles: true })));
    s.writing = false;
    s.box.dispatchEvent(new CustomEvent('socle:select', { bubbles: true, detail }));
  }
  function dpSet(s, d, emit = true) {
    s.value = d; dpWrite(s, 0, d);
    if (emit) dpEmit(s, { value: d ? keyOf(d, s.mode) : '', date: d });
  }
  function dpSetRange(s, a, b, emit = true) {
    if (a && b && b < a) [a, b] = [b, a];
    s.start = a; s.end = b; dpWrite(s, 0, a); dpWrite(s, 1, b);
    if (emit) dpEmit(s, { start: a ? isoOf(a) : '', end: b ? isoOf(b) : '', value: a && b ? `${isoOf(a)}/${isoOf(b)}` : '' });
  }
  const weekStart = (s) => {
    if (s.box.dataset.weekStart !== undefined) return +s.box.dataset.weekStart;
    const loc = new Intl.Locale(dpLang()), info = loc.getWeekInfo?.() || loc.weekInfo;
    return (info?.firstDay ?? (dpLang() === 'en' ? 7 : 1)) % 7;
  };
  const navBtn = (dir, label) => `<button type="button" class="btn btn-ghost btn-icon tone-neutral size-xs" data-dp-nav="${dir}" aria-label="${label}"><i class="icon ti-chevron-${dir < 0 ? 'left' : 'right'}" aria-hidden="true"></i></button>`;
  const spacer = '<span class="datepicker-spacer" aria-hidden="true"></span>';
  // Libellé de la vue (lu à chaque changement)
  function dpViewLabel(s) {
    const lang = dpLang(), v = s.view;
    if (s.level === 'day') return Array.from({ length: s.months }, (_, m) => new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(addMonths(v, m))).join(' – ');
    if (s.level === 'month') return String(v.getFullYear());
    const y0 = v.getFullYear() - (v.getFullYear() % 12); return `${y0} – ${y0 + 11}`;
  }
  function dpMonthHtml(s, first, isFirst, isLast) {
    const lang = dpLang(), today = isoOf(new Date()), wk = weekStart(s), foc = keyOf(s.focus, 'day');
    const start = addDays(first, -((first.getDay() - wk + 7) % 7));
    const long = new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const wdL = new Intl.DateTimeFormat(lang, { weekday: 'long' }), wdS = new Intl.DateTimeFormat(lang, { weekday: 'short' });
    const titleId = `${s.cal.id}-m${first.getFullYear()}${pad(first.getMonth())}`, title = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(first);
    // Période : début, fin (ou jour survolé en attendant la fin), jours entre les deux
    let a = s.range ? s.start : null, b = s.range ? s.end || (s.start && s.hover) : null;
    if (a && b && b < a) [a, b] = [b, a];
    const sel = !s.range && s.value && isoOf(s.value);
    let h = `<div class="datepicker-month"><div class="datepicker-head">${isFirst ? navBtn(-1, t('prevMonth')) : spacer}<button type="button" class="datepicker-title" id="${titleId}" data-dp-zoom>${title}</button>${isLast ? navBtn(1, t('nextMonth')) : spacer}</div>`;
    h += `<table class="datepicker-grid" role="grid" aria-labelledby="${titleId}"><thead><tr>`;
    for (let i = 0; i < 7; i++) { const d = addDays(start, i); h += `<th scope="col" abbr="${wdL.format(d)}"><span aria-hidden="true">${wdS.format(d).replace('.', '').slice(0, 2)}</span><span class="sr-only">${wdL.format(d)}</span></th>`; }
    h += '</tr></thead><tbody>';
    for (let w = 0; w < 6; w++) {
      h += '<tr>';
      for (let i = 0; i < 7; i++) {
        const d = addDays(start, w * 7 + i), iso = isoOf(d), out = d.getMonth() !== first.getMonth();
        if (out && s.months > 1) { h += '<td></td>'; continue; }
        const isA = a && iso === isoOf(a), isB = b && iso === isoOf(b), inR = a && b && d > a && d < b;
        const td = [inR && 'is-in-range', isA && b && !isB && 'is-range-start', isB && a && !isA && 'is-range-end'].filter(Boolean).join(' ');
        const pressed = iso === sel || (s.range && ((s.start && iso === isoOf(s.start)) || (s.end && iso === isoOf(s.end))));
        h += `<td${td ? ` class="${td}"` : ''}><button type="button" class="datepicker-day${out ? ' is-outside' : ''}" data-key="${iso}" tabindex="${iso === foc ? 0 : -1}" aria-label="${long.format(d)}"${pressed ? ' aria-pressed="true"' : ''}${iso === today ? ' aria-current="date"' : ''}${dpOff(s, d) ? ' disabled' : ''}>${d.getDate()}</button></td>`;
      }
      h += '</tr>';
    }
    return h + '</tbody></table></div>';
  }
  // Vue des mois d'une année, ou de 12 années
  function dpZoomHtml(s) {
    const lang = dpLang(), lvl = s.level, y = s.view.getFullYear(), y0 = y - (y % 12), now = new Date();
    const cur = s.range ? s.start : s.value, foc = keyOf(s.focus, lvl), titleId = s.cal.id + '-zoom';
    const cells = lvl === 'month' ? Array.from({ length: 12 }, (_, m) => new Date(y, m, 1)) : Array.from({ length: 12 }, (_, i) => new Date(y0 + i, 0, 1));
    const short = new Intl.DateTimeFormat(lang, { month: 'short' }), long = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' });
    const title = lvl === 'month' ? `<button type="button" class="datepicker-title" id="${titleId}" data-dp-zoom>${y}</button>` : `<span class="datepicker-title" id="${titleId}">${y0} – ${y0 + 11}</span>`;
    let h = `<div class="datepicker-month"><div class="datepicker-head">${navBtn(-1, t(lvl === 'month' ? 'prevYear' : 'prevYears'))}${title}${navBtn(1, t(lvl === 'month' ? 'nextYear' : 'nextYears'))}</div><table class="datepicker-grid datepicker-grid-zoom" role="grid" aria-labelledby="${titleId}"><tbody>`;
    cells.forEach((d, i) => {
      if (i % 3 === 0) h += '<tr>';
      const k = keyOf(d, lvl), text = lvl === 'month' ? short.format(d).replace('.', '') : d.getFullYear();
      h += `<td><button type="button" class="datepicker-cell" data-key="${k}" tabindex="${k === foc ? 0 : -1}"${lvl === 'month' ? ` aria-label="${long.format(d)}"` : ''}${cur && keyOf(cur, lvl) === k ? ' aria-pressed="true"' : ''}${keyOf(now, lvl) === k ? ' aria-current="date"' : ''}${dpOff(s, d, lvl) ? ' disabled' : ''}>${text}</button></td>`;
      if (i % 3 === 2) h += '</tr>';
    });
    return h + '</tbody></table></div>';
  }
  function dpRender(s) {
    let h = s.level === 'day'
      ? `<div class="datepicker-months">${Array.from({ length: s.months }, (_, m) => dpMonthHtml(s, addMonths(s.view, m), m === 0, m === s.months - 1)).join('')}</div>`
      : dpZoomHtml(s);
    if (!s.inline) {
      const today = s.range ? '' : `<button type="button" class="btn btn-ghost size-xs" data-dp-today>${t(s.mode === 'month' ? 'thisMonth' : s.mode === 'year' ? 'thisYear' : 'today')}</button>`;
      h += `<div class="datepicker-foot">${today}<button type="button" class="btn btn-ghost tone-neutral size-xs" data-dp-clear>${t('clear')}</button></div>`;
    }
    s.body.innerHTML = h;
    s.cal.dataset.level = s.level;
    // Boutons précédent / suivant inactifs au-delà des limites
    const min = dpMin(s), max = dpMax(s), unit = s.level === 'day' ? 1 : s.level === 'month' ? 12 : 144;
    const lastShown = s.level === 'day' ? addMonths(s.view, s.months - 1) : s.view;
    s.body.querySelectorAll('[data-dp-nav]').forEach((b) => {
      const n = +b.dataset.dpNav;
      if (n < 0 && min) b.disabled = s.level === 'day' ? monthStart(s.view) <= monthStart(min) : s.level === 'month' ? s.view.getFullYear() <= min.getFullYear() : s.view.getFullYear() - (s.view.getFullYear() % 12) <= min.getFullYear();
      if (n > 0 && max) b.disabled = s.level === 'day' ? monthStart(lastShown) >= monthStart(max) : s.level === 'month' ? s.view.getFullYear() >= max.getFullYear() : s.view.getFullYear() - (s.view.getFullYear() % 12) + 11 >= max.getFullYear();
      b.dataset.unit = unit;
    });
    const td = s.body.querySelector('[data-dp-today]'); if (td) td.disabled = dpOff(s, dayOf(new Date()), s.mode);
    const label = dpViewLabel(s);
    if (label !== s.lastLabel) { s.lastLabel = label; if (!s.cal.hidden && s.opened) s.live.textContent = label; }
  }
  // Met le focus sur une date et fait suivre la vue
  function dpFocus(s, d, move = true) {
    d = dpClamp(s, d);
    s.focus = d;
    if (s.level === 'day') {
      const first = monthStart(s.view), last = addMonths(first, s.months - 1);
      if (d < first) s.view = monthStart(d);
      else if (monthStart(d) > last) s.view = addMonths(monthStart(d), 1 - s.months);
    } else if (s.level === 'month') s.view = new Date(d.getFullYear(), 0, 1);
    else if (Math.floor(d.getFullYear() / 12) !== Math.floor(s.view.getFullYear() / 12)) s.view = new Date(d.getFullYear(), 0, 1);
    dpRender(s);
    if (move) s.body.querySelector(`[data-key="${keyOf(d, s.level)}"]`)?.focus();
  }
  // grid : met le focus dans le calendrier (bouton, flèche ↓) ; sinon il reste dans le champ (clic dans le champ)
  function dpOpen(s, open, grid = true) {
    if (s.inline || !open === s.cal.hidden) return;
    if (open) {
      document.querySelectorAll('.datepicker').forEach((b) => b._dp && b._dp !== s && dpOpen(b._dp, false));
      const typed = s.inputs[0] && dpParse(s.inputs[0].value, s.mode);
      const d = dpClamp(s, s.range ? s.start || dayOf(new Date()) : typed || s.value || dayOf(new Date()));
      s.level = s.mode; s.hover = null; s.view = s.mode === 'day' ? monthStart(d) : new Date(d.getFullYear(), 0, 1);
      s.cal.hidden = false; s.cal.classList.remove('is-above', 'is-end');
      dpFocus(s, d, grid);
      s.opened = true;
      const r = s.cal.getBoundingClientRect(), b = s.box.getBoundingClientRect();
      if (r.bottom > innerHeight - 8 && b.top - r.height - 8 > 0) s.cal.classList.add('is-above');
      if (r.right > innerWidth - 8) s.cal.classList.add('is-end');
    } else { s.cal.hidden = true; s.opened = false; }
    s.toggle?.setAttribute('aria-expanded', open);
  }
  const dpClose = (s) => { if (s.inline) return; dpOpen(s, false); s.inputs[s.range && s.end ? 1 : 0]?.focus(); };
  // Choix d'une case : un jour, ou un mois / une année (qui choisit, ou ouvre la vue plus fine)
  function dpPick(s, d) {
    if (s.level === 'year' && s.mode !== 'year') { s.level = 'month'; s.view = new Date(d.getFullYear(), 0, 1); dpFocus(s, new Date(d.getFullYear(), s.focus.getMonth(), 1)); return; }
    if (s.level === 'month' && s.mode === 'day') { s.level = 'day'; s.view = monthStart(d); dpFocus(s, new Date(d.getFullYear(), d.getMonth(), Math.min(s.focus.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))); return; }
    if (dpOff(s, d, s.level)) return;
    if (s.range) {
      // Fin choisie si le début existe et qu'on n'en recommence pas un (champ « fin » actif, ou pas encore de fin)
      const toEnd = s.start && d >= s.start && (!s.end || s.active === 1);
      if (!toEnd) { dpSetRange(s, d, null, false); s.hover = null; s.active = 1; dpFocus(s, d); return; }
      dpSetRange(s, s.start, d); s.active = 0;
      if (s.inline) dpFocus(s, d); else dpClose(s);
      return;
    }
    dpSet(s, d);
    if (s.inline) dpFocus(s, d); else dpClose(s);
  }
  // Saisie au clavier : valeur relue à la sortie du champ (ou Entrée) ; une date invalide ou hors limites met aria-invalid
  function dpTyped(s, input) {
    const i = Math.max(0, s.inputs.indexOf(input)), d = dpParse(input.value, s.mode);
    const bad = d === undefined || (d && dpOff(s, d, s.mode)) || (s.range && d && ((i === 1 && s.start && d < s.start) || (i === 0 && s.end && d > s.end)));
    if (bad) { input.setAttribute('aria-invalid', 'true'); return; }
    input.removeAttribute('aria-invalid');
    if (s.range) {
      const a = i === 0 ? d : s.start, b = i === 1 ? d : s.end;
      const k = (x) => (x ? isoOf(x) : '');
      if (k(a) !== k(s.start) || k(b) !== k(s.end)) dpSetRange(s, a, b);
      else dpWrite(s, i, d);
      return;
    }
    if (!d) { if (s.value) dpSet(s, null); return; }
    if (!s.value || keyOf(d, s.mode) !== keyOf(s.value, s.mode)) dpSet(s, d); else dpWrite(s, 0, d);
  }
  document.addEventListener('beforeinput', (e) => { if (e.target.matches?.('.datepicker .input, .timepicker .input')) blockLetters(e); });
  document.addEventListener('input', (e) => {
    const s = e.target.matches?.('.datepicker .input') && dpParts(e.target);
    if (!s) return;
    const { order, lens, sep } = dpPattern(s.mode);
    maskInput(e.target, lens, sep, e, order.map((k) => ({ day: 3, month: 1 })[k]));
    // Calendrier ouvert : il suit la date tapée dès qu'elle est complète
    const d = !s.cal.hidden && dpParse(e.target.value, s.mode);
    if (d && !dpOff(s, d, s.mode)) { s.level = s.mode; dpFocus(s, d, false); }
  });
  document.addEventListener('click', (e) => {
    const box = e.target.closest?.('.datepicker');
    if (!box) return;
    const s = dpInit(box);
    if (e.target.closest('.datepicker-toggle')) { s.active = 0; dpOpen(s, s.cal.hidden); return; }
    const field = s.inputs.indexOf(e.target);
    if (field >= 0) { s.active = field; dpOpen(s, true, false); return; } // clic dans le champ : calendrier ouvert, curseur gardé
    const cell = e.target.closest('.datepicker-day, .datepicker-cell');
    if (cell) { dpPick(s, parseKey(cell.dataset.key)); return; }
    const nav = e.target.closest('[data-dp-nav]');
    if (nav) {
      const n = +nav.dataset.dpNav * +nav.dataset.unit;
      s.view = addMonths(s.view, n);
      dpFocus(s, addMonths(s.focus, n), false);
      (s.body.querySelector(`[data-dp-nav="${nav.dataset.dpNav}"]:not(:disabled)`) || s.body.querySelector('[data-key][tabindex="0"]'))?.focus();
      return;
    }
    if (e.target.closest('[data-dp-zoom]')) { s.level = s.level === 'day' ? 'month' : 'year'; dpFocus(s, s.focus); return; }
    if (e.target.closest('[data-dp-today]')) { s.level = s.mode; dpPick(s, dayOf(new Date())); return; }
    if (e.target.closest('[data-dp-clear]')) { if (s.range) dpSetRange(s, null, null); else dpSet(s, null); dpClose(s); }
  });
  // Période : aperçu jusqu'au jour survolé ou focalisé (classes changées sur place, sans redessiner)
  function dpPaint(s) {
    let a = s.start, b = s.end || (s.start && s.hover);
    if (a && b && b < a) [a, b] = [b, a];
    const ka = a && isoOf(a), kb = b && isoOf(b);
    s.body.querySelectorAll('.datepicker-day').forEach((btn) => {
      const k = btn.dataset.key, td = btn.parentElement;
      td.classList.toggle('is-in-range', !!(a && b && k > ka && k < kb));
      td.classList.toggle('is-range-start', !!(a && b && k === ka && ka !== kb));
      td.classList.toggle('is-range-end', !!(a && b && k === kb && ka !== kb));
    });
  }
  const dpHover = (e) => {
    const day = e.target.closest?.('.datepicker-range .datepicker-day');
    const s = day && dpParts(day);
    if (!s || !s.start || (s.end && s.active !== 1) || day.disabled) return;
    s.hover = parseKey(day.dataset.key);
    if (!s.end) dpPaint(s);
  };
  document.addEventListener('mouseover', dpHover);
  document.addEventListener('focusin', dpHover);
  document.addEventListener('mousedown', (e) => { if (e.target.closest?.('.datepicker-cal') && !e.target.closest('button')) e.preventDefault(); });
  document.addEventListener('keydown', (e) => {
    const box = e.target.closest?.('.datepicker');
    if (!box) return;
    const s = dpInit(box);
    if (s.inputs.includes(e.target)) {
      s.active = s.inputs.indexOf(e.target);
      if (e.key === 'ArrowDown') { e.preventDefault(); if (s.cal.hidden) dpOpen(s, true); else s.body.querySelector('[data-key][tabindex="0"]')?.focus(); }
      else if (e.key === 'Enter') { dpTyped(s, e.target); if (!s.cal.hidden && e.target.getAttribute('aria-invalid') !== 'true') { e.preventDefault(); dpOpen(s, false); } }
      else if (e.key === 'Escape' && !s.cal.hidden) { e.preventDefault(); e.stopPropagation(); dpOpen(s, false); }
      return;
    }
    if (e.key === 'Escape' && !s.inline && !s.cal.hidden) {
      e.preventDefault(); e.stopPropagation();
      if (s.level !== s.mode) { s.level = s.mode; dpFocus(s, s.focus); return; } // Échap remonte d'abord à la vue de départ
      dpOpen(s, false); (s.toggle || s.inputs[0])?.focus(); return;
    }
    if (!e.target.matches('.datepicker-day, .datepicker-cell')) return;
    const f = s.focus, lvl = s.level;
    let moves;
    if (lvl === 'day') {
      const wk = weekStart(s);
      moves = { ArrowLeft: () => addDays(f, -1), ArrowRight: () => addDays(f, 1), ArrowUp: () => addDays(f, -7), ArrowDown: () => addDays(f, 7),
        Home: () => addDays(f, -((f.getDay() - wk + 7) % 7)), End: () => addDays(f, 6 - ((f.getDay() - wk + 7) % 7)),
        PageUp: () => addMonths(f, e.shiftKey ? -12 : -1), PageDown: () => addMonths(f, e.shiftKey ? 12 : 1) };
    } else {
      const u = lvl === 'month' ? 1 : 12;
      moves = { ArrowLeft: () => addMonths(f, -u), ArrowRight: () => addMonths(f, u), ArrowUp: () => addMonths(f, -3 * u), ArrowDown: () => addMonths(f, 3 * u),
        PageUp: () => addMonths(f, -12 * u), PageDown: () => addMonths(f, 12 * u) };
    }
    if (moves[e.key]) { e.preventDefault(); dpFocus(s, moves[e.key]()); }
  });
  document.addEventListener('change', (e) => { const s = e.target.matches?.('.datepicker .input') && dpParts(e.target); if (s && !s.writing) dpTyped(s, e.target); });
  // Focus sorti du sélecteur : ferme. Vérifié un instant après, car redessiner le calendrier retire la case
  // qui avait le focus (le navigateur annonce alors une sortie sans destination) avant de le rendre à la nouvelle.
  document.addEventListener('focusout', (e) => {
    const s = e.target.closest?.('.datepicker') && dpParts(e.target);
    if (!s || s.inline || s.box.contains(e.relatedTarget)) return;
    setTimeout(() => { if (!s.box.contains(document.activeElement)) dpOpen(s, false); });
  });

  // Time picker : <div class="timepicker"> avec un .input (hh:mm) et un .timepicker-toggle ; socle.js ajoute un panneau de deux
  //   colonnes qui défilent : heures, minutes. data-step : minutes entre deux propositions (5 par défaut) ; data-min / data-max (hh:mm).
  //   Valeur dans input.dataset.value (et un input[type=hidden]) ; le choix émet change et socle:select. Toute heure valide peut aussi se taper.
  const toMin = (v) => { const m = /^(\d{1,2}):(\d{2})$/.exec(v || ''); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
  const fromMin = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
  function tpInit(box) {
    if (box._tp) return box._tp;
    const input = box.querySelector('.input'), toggle = box.querySelector('.timepicker-toggle');
    if (!input) return null;
    const step = Math.max(1, +box.dataset.step || 5), min = toMin(box.dataset.min) ?? 0, max = toMin(box.dataset.max) ?? 24 * 60 - 1;
    const panel = document.createElement('div');
    panel.className = 'timepicker-panel'; panel.id = 'socle-tp-' + ++dpN; panel.hidden = true;
    panel.setAttribute('role', 'group'); panel.setAttribute('aria-label', t('chooseTime'));
    const col = (kind, values) => {
      const ul = document.createElement('ul');
      ul.className = 'timepicker-col'; ul.id = `${panel.id}-${kind}`; ul.tabIndex = 0; ul.dataset.kind = kind;
      ul.setAttribute('role', 'listbox'); ul.setAttribute('aria-label', t(kind === 'h' ? 'hours' : 'minutes'));
      for (const v of values) { const li = document.createElement('li'); li.setAttribute('role', 'option'); li.id = `${ul.id}-${v}`; li.dataset.v = v; li.textContent = pad(v); ul.append(li); }
      return ul;
    };
    const hc = col('h', Array.from({ length: 24 }, (_, i) => i)), mc = col('m', Array.from({ length: Math.ceil(60 / step) }, (_, i) => i * step));
    panel.append(hc, mc);
    box.append(panel);
    input.setAttribute('inputmode', 'numeric'); input.autocomplete ||= 'off';
    if (toggle) { if (!toggle.getAttribute('type')) toggle.type = 'button'; toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-controls', panel.id); }
    const s = box._tp = { box, input, toggle, panel, hc, mc, min, max, h: null, m: null };
    if (input.value) tpTyped(s, false);
    return s;
  }
  const tpFits = (s, h, m) => { const v = h * 60 + m; return v >= s.min && v <= s.max; };
  // Colonnes : choix marqué, heures et minutes hors limites grisées, choix centré dans sa colonne
  function tpPaint(s, scroll = true) {
    for (const li of s.hc.children) { const h = +li.dataset.v; li.setAttribute('aria-selected', h === s.h); li.toggleAttribute('aria-disabled', h * 60 + 59 < s.min || h * 60 > s.max); }
    for (const li of s.mc.children) { const m = +li.dataset.v; li.setAttribute('aria-selected', m === s.m); li.toggleAttribute('aria-disabled', s.h != null && !tpFits(s, s.h, m)); }
    for (const [col, v] of [[s.hc, s.h], [s.mc, s.m]]) {
      const li = v != null && col.querySelector(`[data-v="${v}"]`);
      if (li) col.setAttribute('aria-activedescendant', li.id); else col.removeAttribute('aria-activedescendant');
      if (scroll && !s.panel.hidden) { const target = li || col.querySelector('[role="option"]:not([aria-disabled])'); if (target) col.scrollTop = target.offsetTop - col.clientHeight / 2 + target.offsetHeight / 2; }
    }
  }
  function tpOpen(s, open, focusHours = false) {
    if (!open === s.panel.hidden) { if (open && focusHours) s.hc.focus(); return; }
    s.panel.hidden = !open; s.toggle?.setAttribute('aria-expanded', open);
    if (!open) return;
    document.querySelectorAll('.timepicker').forEach((b) => b._tp && b._tp !== s && tpOpen(b._tp, false));
    s.panel.classList.remove('is-above');
    const r = s.panel.getBoundingClientRect();
    if (r.bottom > innerHeight - 8 && s.box.getBoundingClientRect().top - r.height - 8 > 0) s.panel.classList.add('is-above');
    tpPaint(s);
    if (focusHours) s.hc.focus();
  }
  function tpSet(s, h, m, emit = true) {
    s.h = h; s.m = m;
    const v = h == null ? '' : fromMin(h * 60 + (m ?? 0));
    s.input.value = v; s.input.dataset.value = v; s.input.removeAttribute('aria-invalid');
    const hidden = s.box.querySelector(':scope > input[type="hidden"]'); if (hidden) hidden.value = v;
    tpPaint(s, false);
    if (!emit) return;
    s.input.dispatchEvent(new Event('change', { bubbles: true }));
    s.box.dispatchEvent(new CustomEvent('socle:select', { bubbles: true, detail: { value: v } }));
  }
  // Une heure choisie dans la colonne : garde les minutes si elles restent dans les limites, sinon prend la première possible
  function tpPickHour(s, h) {
    const ms = [...s.mc.children].map((li) => +li.dataset.v);
    const m = s.m != null && tpFits(s, h, s.m) ? s.m : ms.find((x) => tpFits(s, h, x)) ?? 0;
    tpSet(s, h, m); tpPaint(s);
  }
  function tpTyped(s, emit = true) {
    const raw = s.input.value.trim();
    if (!raw) { if (s.input.dataset.value) tpSet(s, null, null, emit); return; }
    // « 9 » → 09:00, « 930 » → 09:30, « 09:3 » → 09:30 (minutes complétées à droite)
    const [hh, mm] = raw.split(/\D+/), digits = raw.replace(/\D/g, '');
    const norm = mm !== undefined && hh ? `${hh}:${(mm || '0').padEnd(2, '0')}` : digits.length <= 2 ? `${digits}:00` : `${digits.slice(0, -2)}:${digits.slice(-2)}`, v = toMin(norm);
    if (v == null || v < s.min || v > s.max) { s.input.setAttribute('aria-invalid', 'true'); return; }
    if (fromMin(v) !== s.input.dataset.value) tpSet(s, Math.floor(v / 60), v % 60, emit); else s.input.value = fromMin(v);
  }
  const tpOf = (el) => { const box = el.closest?.('.timepicker'); return box && tpInit(box); };
  document.addEventListener('input', (e) => {
    const s = e.target.matches?.('.timepicker > .input, .timepicker .input-group > .input') && tpOf(e.target);
    if (!s) return;
    maskInput(e.target, [2, 2], ':', e, [2, 5]);
    const v = toMin(e.target.value); // heure complète : les colonnes la suivent
    if (v != null) { s.h = Math.floor(v / 60); s.m = v % 60; tpPaint(s); }
  });
  document.addEventListener('keydown', (e) => {
    const s = e.target.closest?.('.timepicker') && tpOf(e.target);
    if (!s) return;
    if (e.target === s.input) {
      if (e.key === 'ArrowDown') { e.preventDefault(); tpOpen(s, true, true); }
      else if (e.key === 'Enter') { tpTyped(s); if (!s.panel.hidden) { e.preventDefault(); tpOpen(s, false); } }
      else if (e.key === 'Escape' && !s.panel.hidden) { e.preventDefault(); e.stopPropagation(); tpOpen(s, false); }
      return;
    }
    const col = e.target.closest('.timepicker-col');
    if (!col) return;
    const opts = [...col.children].filter((li) => !li.hasAttribute('aria-disabled'));
    const cur = opts.findIndex((li) => li.getAttribute('aria-selected') === 'true');
    const go = (i) => { const li = opts[Math.max(0, Math.min(opts.length - 1, i))]; if (!li) return; if (col === s.hc) tpPickHour(s, +li.dataset.v); else { tpSet(s, s.h ?? Math.floor(s.min / 60), +li.dataset.v); tpPaint(s); } };
    const keys = { ArrowDown: () => go(cur + 1), ArrowUp: () => go(cur < 0 ? 0 : cur - 1), Home: () => go(0), End: () => go(opts.length - 1),
      PageDown: () => go(cur + 5), PageUp: () => go(cur - 5),
      ArrowRight: () => s.mc.focus(), ArrowLeft: () => s.hc.focus(),
      Enter: () => { tpOpen(s, false); s.input.focus(); }, Escape: () => { tpOpen(s, false); s.input.focus(); } };
    if (keys[e.key]) { e.preventDefault(); e.stopPropagation(); keys[e.key](); }
  });
  document.addEventListener('mousedown', (e) => { if (e.target.closest?.('.timepicker-panel [role="option"], .timepicker-toggle')) e.preventDefault(); });
  document.addEventListener('click', (e) => {
    const s = e.target.closest?.('.timepicker') && tpOf(e.target);
    if (!s) return;
    const li = e.target.closest('.timepicker-col [role="option"]');
    if (li) {
      if (li.hasAttribute('aria-disabled')) return;
      if (li.parentElement === s.hc) tpPickHour(s, +li.dataset.v);
      else { tpSet(s, s.h ?? Math.floor(s.min / 60), +li.dataset.v); tpOpen(s, false); s.input.focus(); } // minutes choisies : c'est fini
      return;
    }
    if (e.target.closest('.timepicker-toggle')) { tpOpen(s, s.panel.hidden); s.input.focus(); return; }
    if (e.target === s.input && s.panel.hidden) tpOpen(s, true); // clic dans le champ : panneau ouvert, curseur gardé
  });
  document.addEventListener('change', (e) => { const s = e.target.matches?.('.timepicker .input') && e.target.closest('.timepicker')._tp; if (s && e.target.value !== e.target.dataset.value) tpTyped(s); });
  document.addEventListener('focusout', (e) => {
    const s = e.target.closest?.('.timepicker')?._tp;
    if (!s || s.box.contains(e.relatedTarget)) return;
    setTimeout(() => { if (!s.box.contains(document.activeElement)) tpOpen(s, false); });
  });
  document.addEventListener('click', (e) => { // clic ailleurs (sans prise de focus) : ferme calendriers et listes d'heures
    const path = e.composedPath(); // (la case cliquée a pu être redessinée entre-temps)
    document.querySelectorAll('.datepicker').forEach((b) => b._dp && !path.includes(b) && dpOpen(b._dp, false));
    document.querySelectorAll('.timepicker').forEach((b) => b._tp && !path.includes(b) && tpOpen(b._tp, false));
  });
  const datesAll = () => { document.querySelectorAll('.datepicker').forEach(dpInit); document.querySelectorAll('.timepicker').forEach(tpInit); };
  // Changement de langue (<html lang>) : calendriers redessinés, champs reformatés
  new MutationObserver(() => document.querySelectorAll('.datepicker').forEach((b) => {
    const s = b._dp; if (!s) return;
    if (s.range) { dpWrite(s, 0, s.start); dpWrite(s, 1, s.end); } else if (s.value) dpWrite(s, 0, s.value);
    if (!s.inline) s.cal.setAttribute('aria-label', t(s.range ? 'chooseRange' : s.mode === 'month' ? 'chooseMonth' : s.mode === 'year' ? 'chooseYear' : 'chooseDate'));
    if (s.inline || !s.cal.hidden) dpRender(s);
  })).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

  // Mot de passe : .password-toggle (dans l'input-group) affiche ou masque le texte ; aria-pressed et l'icône suivent.
  // Règles : <ul class="list-check password-rules"> de <li data-rule="length:12 | lower | upper | digit | symbol"> dans le même .field,
  // cochées en direct ; .strength[data-level] (1 à 4) suit la part de règles respectées.
  const PW_RULES = { lower: (v) => /\p{Ll}/u.test(v), upper: (v) => /\p{Lu}/u.test(v), digit: (v) => /\d/.test(v), symbol: (v) => /[^\p{L}\d\s]/u.test(v) };
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('.password-toggle');
    const input = b?.closest('.input-group')?.querySelector(':scope > .input');
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    b.setAttribute('aria-pressed', show);
    const i = b.querySelector('.icon'); if (i) { i.classList.toggle('ti-eye', !show); i.classList.toggle('ti-eye-off', show); }
  });
  function pwCheck(input) {
    const field = input.closest('.field'), rules = field?.querySelectorAll('.password-rules [data-rule]');
    if (!rules?.length) return;
    const v = input.value;
    let ok = 0;
    rules.forEach((li) => {
      const [k, n] = li.dataset.rule.split(':');
      const pass = k === 'length' ? [...v].length >= +n : PW_RULES[k]?.(v) ?? false;
      li.classList.toggle('is-off', !pass); li.classList.toggle('is-ok', pass);
      ok += pass;
    });
    const meter = field.querySelector('.strength');
    if (meter) {
      const level = v ? Math.max(1, Math.round((ok / rules.length) * 4)) : 0;
      meter.dataset.level = level;
      const label = meter.querySelector('.strength-label'), names = (meter.dataset.labels || t('strength')).split(',');
      if (label) label.textContent = level ? names[level - 1] : '';
    }
  }
  document.addEventListener('input', (e) => { if (e.target.matches?.('.field .input') && e.target.closest('.field').querySelector('.password-rules')) pwCheck(e.target); });

  // Code à usage unique : <div class="otp"> de champs d'un caractère ; avance seul, recule avec Retour, accepte un collage.
  // Le code complet est dans .otp[data-value] et émet socle:complete (detail.value).
  const otpInputs = (box) => [...box.querySelectorAll(':scope > .input')];
  function otpSync(box) {
    const v = otpInputs(box).map((i) => i.value).join('');
    box.dataset.value = v;
    if (v.length === otpInputs(box).length) box.dispatchEvent(new CustomEvent('socle:complete', { bubbles: true, detail: { value: v } }));
  }
  document.addEventListener('input', (e) => {
    const box = e.target.closest?.('.otp');
    if (!box || !e.target.matches('.input')) return;
    const ins = otpInputs(box), i = ins.indexOf(e.target), chars = e.target.value.replace(/\s/g, '').split('');
    if (chars.length > 1) { chars.forEach((c, k) => { if (ins[i + k]) ins[i + k].value = c; }); ins[Math.min(i + chars.length, ins.length - 1)].focus(); }
    else if (chars.length === 1 && ins[i + 1]) ins[i + 1].focus();
    otpSync(box);
  });
  document.addEventListener('keydown', (e) => {
    const box = e.target.closest?.('.otp');
    if (!box || !e.target.matches('.input')) return;
    const ins = otpInputs(box), i = ins.indexOf(e.target);
    if (e.key === 'Backspace' && !e.target.value && ins[i - 1]) { e.preventDefault(); ins[i - 1].value = ''; ins[i - 1].focus(); otpSync(box); }
    else if (e.key === 'ArrowLeft' && ins[i - 1]) { e.preventDefault(); ins[i - 1].focus(); }
    else if (e.key === 'ArrowRight' && ins[i + 1]) { e.preventDefault(); ins[i + 1].focus(); }
  });
  document.addEventListener('focusin', (e) => { if (e.target.matches?.('.otp > .input')) e.target.select(); });

  // Résumé d'erreurs : un lien vers un champ y met le focus et montre son libellé (pas seulement un défilement)
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('.error-summary a[href^="#"]');
    const target = a && document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!target) return;
    e.preventDefault();
    (target.closest('.field, fieldset') || target).scrollIntoView({ block: 'center' });
    target.focus({ preventScroll: true });
  });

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

  const refresh = () => { toastRegion(); document.querySelectorAll('.code-block').forEach(codeInit); document.querySelectorAll('.input[data-count]').forEach(countInit); if (GROW) document.querySelectorAll('textarea.input-grow').forEach(grow); document.querySelectorAll('input.slider').forEach(fillSlider); tipsAll(); navsAll(); sidebarsAll(); bannersAll(); combosAll(); datesAll(); document.querySelectorAll('.input-number > .input').forEach(syncNumber); window.Socle?.milsym?.render(); };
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

  // Bloc de code : <div class="code-block" data-lang="HTML"><pre><code>…</code></pre></div> (ou <details class="code-block"> avec <summary>)
  // Ajoute l'en-tête (langue) et le bouton Copier ; .code-block-lines numérote les lignes (le texte copié reste intact).
  function codeInit(box) {
    if (box.dataset.ready) {
      // contenu remplacé depuis (ex. textContent d'un builder) : on recolore / renumérote
      const c = box.querySelector('pre code') || box.querySelector('pre');
      if (c && !c.childElementCount) codeDecorate(box, c);
      return box._codeScroll?.();
    }
    const pre = box.querySelector('pre'), code = pre?.querySelector('code') || pre;
    if (!pre) return;
    box.dataset.ready = '1';
    // défilable au clavier seulement s'il déborde (le contenu peut changer, la page être masquée au départ)
    const scroll = () => { const o = pre.scrollHeight > pre.clientHeight + 1 || pre.scrollWidth > pre.clientWidth + 1; if (o) pre.tabIndex = 0; else pre.removeAttribute('tabindex'); };
    if (window.ResizeObserver) new ResizeObserver(scroll).observe(pre); else scroll();
    box._codeScroll = scroll; // rappelé par Socle.refresh() quand le code change
    const isDetails = box.tagName === 'DETAILS', lang = box.dataset.lang;
    let btn = null;
    if (box.dataset.copy !== 'false') {
      btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn btn-ghost tone-neutral size-xs code-block-copy';
      const label = () => { btn.innerHTML = (hasIcons() ? '<i class="icon ti-copy" aria-hidden="true"></i>' : '') + '<span></span>'; btn.lastChild.textContent = t('copy'); };
      label();
      btn.addEventListener('click', async () => {
        let ok = true;
        try { await navigator.clipboard.writeText(code.textContent); } catch { ok = false; }
        btn.innerHTML = (hasIcons() ? `<i class="icon ${ok ? 'ti-check' : 'ti-x'}" aria-hidden="true"></i>` : '') + '<span role="status"></span>';
        btn.lastChild.textContent = t(ok ? 'copied' : 'copyFailed');
        clearTimeout(btn._t); btn._t = setTimeout(label, 2000);
      });
    }
    if (isDetails) {
      const sum = box.querySelector(':scope > summary');
      if (lang && sum && !sum.querySelector('.code-block-lang')) sum.insertAdjacentHTML('beforeend', '<span class="code-block-lang"></span>'), sum.lastChild.textContent = lang;
      // Copier reste visible replié : il sort du <details> (un bouton dans le <summary> le ferait basculer)
      if (btn) { const wrap = document.createElement('div'); wrap.className = 'code-block-fold'; box.before(wrap); wrap.append(box, btn); }
    } else if (lang) {
      const head = document.createElement('div');
      head.className = 'code-block-head';
      head.innerHTML = '<span class="code-block-lang"></span>';
      head.firstChild.textContent = lang;
      if (btn) head.append(btn);
      pre.before(head);
    } else if (btn) box.append(btn);
    codeDecorate(box, code);
  }
  function codeDecorate(box, code) {
    const lines = box.classList.contains('code-block-lines');
    if (box.classList.contains('code-block-color')) codePaint(code, codeTokens(code.textContent.replace(/\n$/, ''), box.dataset.lang), lines);
    else if (lines) codeLines(code);
  }
  /* Coloration (.code-block-color) : un petit découpage par expressions régulières, sans dépendance.
     Langue lue dans data-lang : HTML/XML/SVG, CSS, JS/JSON/TS, Terminal/Bash/Shell. Autre langue : texte simple. */
  // une déclaration de fonction (hissée) : refresh() tourne avant que le reste du fichier soit évalué
  function codeKw(w) { return /^(?:const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|class|extends|import|export|from|default|async|await|try|catch|finally|throw|typeof|instanceof|in|of|this|null|undefined|true|false)$/.test(w); }
  function codeScan(src, re, classify) {
    var out = [], last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(src))) {
      if (!m[0]) { re.lastIndex++; continue; }
      if (m.index > last) out.push([null, src.slice(last, m.index)]);
      var c = classify(m);
      if (Array.isArray(c[0])) out.push.apply(out, c); else out.push(c);
      last = re.lastIndex;
    }
    if (last < src.length) out.push([null, src.slice(last)]);
    return out;
  }
  function codeTokens(src, lang) {
    lang = (lang || '').toLowerCase();
    if (/html|xml|svg/.test(lang)) {
      return codeScan(src, /<!--[\s\S]*?-->|<\/?[A-Za-z][^>]*>?/g, function (m) {
        if (m[0].startsWith('<!--')) return ['com', m[0]];
        return codeScan(m[0], /(<\/?[\w:-]+)|(\/?>)|("[^"]*"|'[^']*')|([\w:@.-]+)/g, function (t) {
          return [t[1] || t[2] ? 'tag' : t[3] ? 'str' : 'attr', t[0]];
        });
      });
    }
    if (/css/.test(lang)) {
      var depth = 0;
      return codeScan(src, /(\/\*[\s\S]*?\*\/)|("[^"]*"|'[^']*')|(@[\w-]+)|(--[\w-]+)|(#[\da-fA-F]{3,8}\b|(?<![\w-])-?\d*\.?\d+(?:%|[a-z]+)?)|([\w-]+)(?=\s*:(?!:)[^{;]*[;}])|([.#]?[\w-]+)|([{}])/g, function (m) {
        if (m[8]) { depth += m[8] === '{' ? 1 : -1; return ['punc', m[0]]; }
        if (m[7]) return [depth ? null : 'tag', m[0]];
        return [m[1] ? 'com' : m[2] ? 'str' : m[3] ? 'kw' : m[4] ? 'num' : m[5] ? 'num' : 'attr', m[0]];
      });
    }
    if (/js|javascript|json|ts|typescript/.test(lang)) {
      return codeScan(src, /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(`(?:\\[\s\S]|[^`])*`|"(?:\\.|[^"\n])*"|'(?:\\.|[^'\n])*')|(\b\d+\.?\d*\b)|([A-Za-z_$][\w$]*)(?=\s*\()|([A-Za-z_$][\w$]*)/g, function (m) {
        if (m[5]) return [codeKw(m[5]) ? 'kw' : null, m[0]];
        return [m[1] ? 'com' : m[2] ? 'str' : m[3] ? 'num' : codeKw(m[4]) ? 'kw' : 'attr', m[0]];
      });
    }
    if (/terminal|bash|shell|sh|zsh|console/.test(lang)) {
      return codeScan(src, /(#.*$)|("[^"]*"|'[^']*')|((?<=^\s*|[|&;]\s*)[\w./@:-]+)|((?<=\s)--?[\w-]+(?:=\S*)?)|(\$\w+)/gm, function (m) {
        return [m[1] ? 'com' : m[2] ? 'str' : m[3] ? 'kw' : m[4] ? 'attr' : 'num', m[0]];
      });
    }
    return [[null, src]];
  }
  function codePaint(code, toks, lines) {
    var nodes = [], box = code, mk = function () { var l = document.createElement('span'); l.className = 'code-line'; return l; };
    if (lines) { box = mk(); nodes.push(box); }
    toks.forEach(function (tk) {
      tk[1].split('\n').forEach(function (part, i) {
        if (i) {
          if (lines) { box = mk(); nodes.push('\n', box); } else part = '\n' + part;
        }
        if (!part) return;
        var n = part;
        if (tk[0]) { n = document.createElement('span'); n.className = 'tok-' + tk[0]; n.textContent = part; }
        if (lines) box.append(n); else nodes.push(n);
      });
    });
    code.replaceChildren.apply(code, nodes);
  }
  function codeLines(code) {
    const lines = code.textContent.replace(/\n$/, '').split('\n');
    code.replaceChildren(...lines.flatMap((l, i) => { const s = document.createElement('span'); s.className = 'code-line'; s.textContent = l; return i ? ['\n', s] : [s]; }));
  }

  var iconsLoaded; // var : hasIcons() peut être appelé (navbar) avant cette ligne
  function hasIcons() {
    if (iconsLoaded === undefined) {
      const i = document.createElement('i'); i.className = 'icon ti-x'; document.body.append(i);
      iconsLoaded = getComputedStyle(i, '::before').content !== 'none'; i.remove();
    }
    return iconsLoaded;
  }

  // garde ce qu'un autre script a déjà posé (milsym.js chargé avant)
  window.Socle = { ...window.Socle, toast, selectTab, refresh, placePopover, strings: window.Socle?.strings || {} };
})();
