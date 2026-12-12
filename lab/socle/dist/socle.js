// Socle — le minimum de JS pour les composants interactifs.
// Tabs, dropdown (<details>), modal (<dialog>) et toasts. Aucune dépendance.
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
    if (e.key === 'Escape') {
      for (const d of document.querySelectorAll('details.dropdown[open]')) { d.open = false; d.querySelector('summary').focus(); }
    }
  });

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
    const remove = () => { el.classList.add('is-leaving'); setTimeout(() => el.remove(), 200); };
    el.querySelector('.toast-close').onclick = remove;
    region.append(el);
    if (duration) setTimeout(remove, duration);
    return el;
  }

  // Slider : remplit la piste jusqu'au curseur (WebKit n'a pas de pseudo-élément pour ça)
  function fillSlider(el) {
    const min = +el.min || 0, max = el.max === '' ? 100 : +el.max;
    el.style.setProperty('--fill', ((el.value - min) / (max - min)) * 100 + '%');
  }
  const refresh = () => document.querySelectorAll('input.slider').forEach(fillSlider);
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

  let iconsLoaded;
  function hasIcons() {
    if (iconsLoaded === undefined) {
      const i = document.createElement('i'); i.className = 'ph-x'; document.body.append(i);
      iconsLoaded = getComputedStyle(i, '::before').content !== 'none'; i.remove();
    }
    return iconsLoaded;
  }

  window.Socle = { toast, selectTab, refresh, placePopover };
})();
