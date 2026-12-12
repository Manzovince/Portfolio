// Socle — le minimum de JS pour les composants interactifs.
// Tabs, dropdown (<details>), menus au clavier, modal (<dialog>), tooltips, toasts. Aucune dépendance.
(() => {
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
    const dismiss = e.target.closest('.alert-close');
    if (dismiss) {
      const alert = dismiss.closest('.alert');
      if (alert && alert.dispatchEvent(new CustomEvent('socle:dismiss', { bubbles: true, cancelable: true }))) {
        alert.classList.add('is-leaving');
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
    b.setAttribute('aria-expanded', open);
    b.setAttribute('aria-label', open ? 'Fermer le menu' : 'Menu');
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

  // Toast : Socle.toast({ title, text, tone: 'success', duration: 4000 })
  function toast({ title = '', text = '', tone = 'neutral', duration = 4000 } = {}) {
    let region = document.querySelector('.toast-region');
    if (!region) {
      region = document.createElement('div');
      region.className = 'toast-region';
      region.setAttribute('role', 'status');
      region.setAttribute('aria-live', 'polite');
      document.body.append(region);
    }
    const el = document.createElement('div');
    el.className = `toast tone-${tone}`;
    el.innerHTML = '<div><strong class="toast-title"></strong><span class="toast-text"></span></div><button class="toast-close" aria-label="Fermer"></button>';
    // Icône Phosphor si dist/icons.css est chargé, sinon le caractère ×
    el.querySelector('.toast-close').innerHTML = hasIcons() ? '<i class="icon ph-x" aria-hidden="true"></i>' : '×';
    el.querySelector('.toast-title').textContent = title;
    el.querySelector('.toast-text').textContent = text;
    let timer, left = duration, start;
    const remove = () => { clearTimeout(timer); el.classList.add('is-leaving'); setTimeout(() => el.remove(), 200); };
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
    const toggles = [...document.querySelectorAll('.sidebar-toggle')].filter((t) => sidebarOf(t) === sb);
    toggles.forEach((t) => t.setAttribute('aria-expanded', open));
    if (open) setTimeout(() => sb.querySelector('[aria-current="page"], a[href], button')?.focus(), 0);
    else if (focusBack && sb.contains(document.activeElement)) toggles[0]?.focus();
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

  const refresh = () => { document.querySelectorAll('input.slider').forEach(fillSlider); tipsAll(); navsAll(); sidebarsAll(); };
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

  window.Socle = { toast, selectTab, refresh, placePopover };
})();
