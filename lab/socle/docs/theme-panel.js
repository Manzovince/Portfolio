// Panneau de réglages du thème, partagé par la doc et les exemples.
// Lit/écrit localStorage "socle-theme", applique le thème sur <html> et émet `socle:theme`.
// Si la page n'a pas de #theme-panel, il est créé en panneau flottant à droite (exemples).
// Ouvert/fermé par tout élément [data-theme-toggle].
(() => {
  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const SIGS = ['marine', 'terre', 'air', 'transversal']; // signatures principales
  const HUES = [...SIGS, 'tomato', 'red', 'ruby', 'crimson', 'pink', 'plum', 'purple', 'violet', 'iris', 'indigo', 'blue', 'sky',
    'cyan', 'teal', 'jade', 'mint', 'green', 'grass', 'lime', 'yellow', 'amber', 'orange', 'brown', 'gold', 'bronze'];
  const GRAYS = ['gray', 'mauve', 'slate', 'sage', 'olive', 'sand'];
  // Gris accordés recommandés par Radix
  const PAIR = {
    mauve: ['transversal', 'tomato', 'red', 'ruby', 'crimson', 'pink', 'plum', 'purple', 'violet'],
    slate: ['marine', 'air', 'iris', 'indigo', 'blue', 'sky', 'cyan'],
    sage: ['terre', 'mint', 'teal', 'jade', 'green'],
    olive: ['grass', 'lime'],
    sand: ['yellow', 'amber', 'orange', 'brown', 'gold', 'bronze'],
  };
  const pairOf = (hue) => Object.keys(PAIR).find((g) => PAIR[g].includes(hue)) || 'gray';
  const BRIGHT = ['sky', 'mint', 'lime', 'yellow', 'amber'];

  const DEFAULT = { mode: 'auto', accent: 'marine', custom: '#e54d2e', neutral: 'slate', neutralAuto: true, radius: 1, density: 1, font: 100, icon: 'regular' };
  let state = { ...DEFAULT };
  try { state = { ...DEFAULT, ...JSON.parse(localStorage.getItem('socle-theme') || '{}') }; } catch {}

  /* ---------- contraste ---------- */
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;top:0;left:0;forced-color-adjust:none';
  document.body.append(probe);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  function rgbaOf(cssColor) {
    probe.style.color = cssColor;
    const c = getComputedStyle(probe).color; probe.style.color = '';
    ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  }
  const relLum = ([r, g, b]) => [r, g, b].map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  function contrast(fg, bg) {
    const a = fg[3] ?? 1, top = [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a));
    const x = relLum(top), y = relLum(bg);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  const luminance = (hex) => relLum([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  const ratioTxt = (r) => r.toFixed(2).replace('.', ',') + ':1';
  const verdict = (r) => r >= 4.5 ? '<span class="badge tone-success size-sm"><i class="icon ti-check" aria-hidden="true"></i>AA</span>'
    : r >= 3 ? '<span class="badge tone-warning size-sm"><i class="icon ti-typography" aria-hidden="true"></i>Gros texte</span>'
    : '<span class="badge tone-danger size-sm"><i class="icon ti-x" aria-hidden="true"></i>Insuffisant</span>';
  const verdictWord = (r) => (r >= 4.5 ? 'conforme AA' : r >= 3 ? 'gros texte seulement' : 'insuffisant');

  /* ---------- markup ---------- */
  const ICONS = ['light', 'regular', 'bold', 'fill'];
  const MARKUP = `
    <div class="drawer-header">
      <h2 class="drawer-title" id="t-title">Thème</h2>
      <button class="btn btn-ghost btn-icon tone-neutral size-lg doc-theme-close" aria-label="Fermer le panneau" data-theme-toggle><i class="icon ti-x" aria-hidden="true"></i></button>
    </div>
    <div class="drawer-body">
    <div class="doc-theme-group">
      <span class="label">Apparence</span>
      <div class="segmented is-full size-sm" role="radiogroup" aria-label="Apparence" id="t-mode">
        <label><input type="radio" name="t-mode" value="light">Clair</label><label><input type="radio" name="t-mode" value="dark">Sombre</label><label><input type="radio" name="t-mode" value="auto">Auto</label>
      </div>
    </div>
    <div class="doc-theme-group">
      <span class="label">Couleur signature</span>
      <div id="t-accent"><div class="doc-sigs" id="t-sigs"></div><span class="caption text-subtle doc-swatches-label">Autres teintes</span><div class="doc-swatches" id="t-hues"></div></div>
      <p class="caption doc-contrast-live" id="t-contrast" aria-live="polite"></p>
      <label class="check size-sm doc-custom"><input type="color" id="t-custom" value="#e54d2e"> Couleur personnalisée</label>
    </div>
    <div class="doc-theme-group">
      <div class="doc-theme-head"><span class="label">Gris</span><label class="check size-sm"><input type="checkbox" class="checkbox" id="t-neutral-auto" checked> Accordé à la signature</label></div>
      <div class="doc-grays" id="t-neutral"></div>
    </div>
    <div class="doc-theme-group">
      <span class="label">Graisse des icônes</span>
      <div class="segmented is-full size-sm" role="radiogroup" aria-label="Graisse des icônes" id="t-icon">
        ${ICONS.map((w) => { const n = w[0].toUpperCase() + w.slice(1); return `<label title="${n}"><input type="radio" name="t-icon" value="${w}"><i class="icon icon-${w} ti-star" aria-hidden="true"></i><span class="sr-only">${n}</span></label>`; }).join('')}
      </div>
    </div>
    <div class="doc-theme-group">
      <label class="label" for="t-radius">Rayons <output id="t-radius-out" class="doc-out"></output></label>
      <input type="range" class="slider size-sm" id="t-radius" min="0" max="3" step="0.25" value="1">
    </div>
    <div class="doc-theme-group">
      <label class="label" for="t-density">Densité des composants <output id="t-density-out" class="doc-out"></output></label>
      <input type="range" class="slider size-sm" id="t-density" min="0.75" max="1.3" step="0.05" value="1" aria-describedby="t-density-hint">
      <p class="hint" id="t-density-hint">Tout à droite : réglage terrain (gants, véhicule, extérieur), contrôles de 44 px minimum et espaces resserrés.</p>
    </div>
    <div class="doc-theme-group">
      <label class="label" for="t-font">Taille du texte <output id="t-font-out" class="doc-out"></output></label>
      <input type="range" class="slider size-sm" id="t-font" min="87.5" max="125" step="6.25" value="100">
    </div>
    </div>
    <div class="drawer-footer doc-theme-actions">
      <button class="btn btn-soft size-sm doc-theme-random" id="t-random"><i class="icon ti-arrows-shuffle" aria-hidden="true"></i>Thème aléatoire</button>
      <button class="btn btn-outline tone-neutral size-sm" id="t-reset">Réinitialiser</button>
      <button class="btn size-sm" id="t-copy">Copier le thème</button>
    </div>`;

  let panel = $('#theme-panel');
  if (!panel) {
    panel = document.createElement('dialog');
    panel.className = 'drawer doc-theme';
    panel.id = 'theme-panel';
    panel.setAttribute('aria-labelledby', 't-title');
    ($('.doc') || document.body).append(panel);
  }
  if (!panel.children.length) panel.innerHTML = MARKUP;

  /* ---------- application ---------- */
  const dark = matchMedia('(prefers-color-scheme: dark)');
  function apply() {
    root.dataset.theme = state.mode === 'auto' ? (dark.matches ? 'dark' : 'light') : state.mode;
    root.dataset.accent = state.accent;
    if (state.accent === 'custom') {
      root.style.setProperty('--accent-custom', state.custom);
      root.style.setProperty('--accent-custom-contrast', luminance(state.custom) > 0.45 ? 'rgba(0, 0, 0, 0.9)' : '#fff');
    } else {
      root.style.removeProperty('--accent-custom');
      root.style.removeProperty('--accent-custom-contrast');
    }
    root.dataset.neutral = state.neutralAuto ? (state.accent === 'custom' ? 'gray' : pairOf(state.accent)) : state.neutral;
    root.dataset.iconWeight = state.icon;
    root.style.setProperty('--theme-radius', state.radius);
    // tout à droite du curseur (1,3) : réglage terrain, qui remplace la densité
    if (state.density >= 1.3) { root.dataset.density = 'terrain'; root.style.setProperty('--theme-density', 1); }
    else { delete root.dataset.density; root.style.setProperty('--theme-density', state.density); }
    root.style.fontSize = state.font === 100 ? '' : state.font + '%';
    localStorage.setItem('socle-theme', JSON.stringify(state));
    syncPanel();
    document.dispatchEvent(new CustomEvent('socle:theme'));
  }
  dark.addEventListener('change', () => state.mode === 'auto' && apply());

  /* ---------- contrôles ---------- */
  const accentBox = $('#t-accent', panel);
  for (const h of HUES) {
    const b = document.createElement('button');
    b.dataset.v = h; b.onclick = () => { state.accent = h; apply(); };
    if (SIGS.includes(h)) { b.className = 'doc-sig'; b.innerHTML = `<i style="background:var(--color-${h}-9)"></i>${h[0].toUpperCase() + h.slice(1)}`; $('#t-sigs', panel).append(b); }
    else { b.style.background = `var(--color-${h}-9)`; b.title = h; b.setAttribute('aria-label', h); $('#t-hues', panel).append(b); }
  }
  const neutralBox = $('#t-neutral', panel);
  for (const g of GRAYS) {
    const b = document.createElement('button');
    const tint = { gray: 'pur', mauve: 'violacé', slate: 'bleuté', sage: 'vert froid', olive: 'vert-jaune', sand: 'chaud' }[g];
    b.className = 'doc-gray'; b.dataset.v = g;
    b.innerHTML = `<span><b>${g}</b> <span class="text-muted">${tint}</span></span><span class="doc-gray-strip">${[3, 6, 8, 9, 11, 12].map((i) => `<i style="background:var(--color-${g}-${i})"></i>`).join('')}</span>`;
    b.onclick = () => { state.neutral = g; state.neutralAuto = false; apply(); };
    neutralBox.append(b);
  }
  $('#t-custom', panel).addEventListener('input', (e) => { state.custom = e.target.value; state.accent = 'custom'; apply(); });
  $('#t-custom', panel).addEventListener('click', () => { if (state.accent !== 'custom') { state.accent = 'custom'; apply(); } });
  $('#t-neutral-auto', panel).addEventListener('change', (e) => { state.neutralAuto = e.target.checked; if (!state.neutralAuto) state.neutral = root.dataset.neutral; apply(); });
  for (const i of $$('#t-mode input', panel)) i.onchange = () => { state.mode = i.value; apply(); };
  for (const i of $$('#t-icon input', panel)) i.onchange = () => { state.icon = i.value; apply(); };
  const range = (id, key, fmt) => {
    const el = $('#' + id, panel);
    el.addEventListener('input', () => { state[key] = parseFloat(el.value); apply(); });
    return () => { el.value = state[key]; $('#' + id + '-out', panel).textContent = fmt(state[key]); };
  };
  const syncRanges = [
    range('t-radius', 'radius', (v) => (v === 0 ? 'carrés' : '×' + v)),
    range('t-density', 'density', (v) => (v >= 1.3 ? 'Terrain' : '×' + v.toFixed(2))),
    range('t-font', 'font', (v) => Math.round(16 * v / 100 * 10) / 10 + ' px'),
  ];
  function syncPanel() {
    for (const i of $$('#t-mode input', panel)) i.checked = i.value === state.mode;
    for (const i of $$('#t-icon input', panel)) i.checked = i.value === state.icon;
    for (const b of $$('button', accentBox)) b.setAttribute('aria-pressed', b.dataset.v === state.accent);
    for (const b of $$('[data-accent-pick]')) b.setAttribute('aria-pressed', b.dataset.accentPick === state.accent);
    liveContrast();
    for (const b of $$('button', neutralBox)) b.setAttribute('aria-pressed', b.dataset.v === root.dataset.neutral);
    $('.doc-custom', panel).classList.toggle('is-on', state.accent === 'custom');
    $('#t-custom', panel).value = state.custom;
    $('#t-neutral-auto', panel).checked = state.neutralAuto;
    syncRanges.forEach((f) => f());
    window.Socle?.refresh();
  }
  // Cartes de signature hors panneau (page Couleurs) : <button data-accent-pick="terre">
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-accent-pick]'); if (b) { state.accent = b.dataset.accentPick; apply(); } });
  $('#t-reset', panel).onclick = () => { state = { ...DEFAULT }; apply(); };
  // Thème aléatoire : signature, gris, icônes, rayons, densité (l'apparence clair/sombre et la taille du texte restent)
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  $('#t-random', panel).onclick = () => {
    const custom = Math.random() < 0.15;
    const hsl = (h, s, l) => { const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
      return '#' + [0, 8, 4].map((n) => Math.round(f(n) * 255).toString(16).padStart(2, '0')).join(''); };
    const auto = Math.random() < 0.6;
    state = {
      ...state,
      accent: custom ? 'custom' : pick(HUES.filter((h) => h !== state.accent)),
      custom: custom ? hsl(Math.random() * 360, 0.55 + Math.random() * 0.3, 0.42 + Math.random() * 0.12) : state.custom,
      neutralAuto: auto,
      neutral: auto ? state.neutral : pick(GRAYS),
      icon: pick(ICONS),
      radius: pick([0, 0.5, 0.75, 1, 1, 1.5, 2, 3]),
      density: pick([0.85, 0.9, 1, 1, 1.1, 1.15]),
    };
    apply();
  };
  $('#t-copy', panel).onclick = async () => {
    const attrs = [`data-theme="${state.mode === 'auto' ? 'auto' : state.mode}"`, `data-accent="${state.accent}"`, `data-neutral="${root.dataset.neutral}"`];
    if (state.icon !== 'regular') attrs.push(`data-icon-weight="${state.icon}"`);
    if (state.density >= 1.3) attrs.push('data-density="terrain"');
    const vars = [`--theme-radius: ${state.radius};`];
    if (state.density < 1.3) vars.push(`--theme-density: ${state.density};`);
    if (state.accent === 'custom') vars.push(`--accent-custom: ${state.custom};`, `--accent-custom-contrast: ${root.style.getPropertyValue('--accent-custom-contrast')};`);
    if (state.font !== 100) vars.push(`font-size: ${state.font}%;`);
    const txt = `<html ${attrs.join(' ').replace('data-theme="auto" ', '')}>\n\n:root {\n  ${vars.join('\n  ')}\n}`;
    try { await navigator.clipboard.writeText(txt); window.Socle?.toast({ title: 'Thème copié', text: 'Attributs HTML et variables CSS dans le presse-papiers.', tone: 'success' }); }
    catch { window.Socle?.toast({ title: 'Copie impossible', text: txt, tone: 'danger', duration: 10000 }); }
  };
  // Contraste du texte sur l'aplat de la signature, en direct sous les pastilles
  function liveContrast() {
    const bg = rgbaOf('var(--color-accent-solid)'), fg = rgbaOf('var(--color-accent-on-solid)');
    const r = contrast(fg, bg), isDark = fg[0] < 128;
    $('#t-contrast', panel).innerHTML = `${verdict(r)} <span>Texte ${isDark ? 'foncé' : 'blanc'} sur l'aplat : <b>${ratioTxt(r)}</b>${r < 4.5 ? ' (AA demande 4,5:1)' : ''}</span>`;
    for (const b of $$('button', accentBox)) {
      const h = b.dataset.v, hr = contrast(BRIGHT.includes(h) ? [0, 0, 0, 0.9] : [255, 255, 255, 1], rgbaOf(`var(--color-${h}-solid)`));
      b.classList.toggle('is-low', hr < 4.5);
      if (!SIGS.includes(h)) b.title = `${h} · texte ${ratioTxt(hr)}${hr < 4.5 ? ' · insuffisant pour du texte courant' : ''}`;
      b.setAttribute('aria-label', `${h}, contraste du texte ${ratioTxt(hr)}, ${verdictWord(hr)}`);
    }
  }

  /* ---------- ouverture ----------
     Le panneau est un tiroir du DS (<dialog class="drawer">).
     Doc sur grand écran : ouvert sans voile (show()), il devient une colonne qu'on peut masquer (choix mémorisé).
     Ailleurs : tiroir modal (showModal()) sans voile, Échap et focus gardé dedans. */
  const layout = panel.closest('.doc');
  const wide = matchMedia('(min-width: 1201px)');
  const DOCK_KEY = 'socle-theme-panel';
  const dockable = () => !!layout && wide.matches;
  const docked = () => dockable() && !layout.classList.contains('is-theme-hidden');
  const syncExpanded = () => $$('[data-theme-toggle][aria-controls="theme-panel"]').forEach((b) => b.setAttribute('aria-expanded', panel.open));
  function place() {
    if (docked()) { if (panel.matches(':modal')) panel.close(); if (!panel.open) panel.show(); }
    else if (panel.open && !panel.matches(':modal')) panel.close();
    syncExpanded();
  }
  function setDocked(show, focus) {
    layout.classList.toggle('is-theme-hidden', !show);
    try { localStorage.setItem(DOCK_KEY, show ? 'shown' : 'hidden'); } catch {}
    place();
    if (focus) setTimeout(() => (show ? $('#t-mode input:checked', panel) : $('.doc-topbar-theme'))?.focus(), 0);
  }
  try { if (layout && localStorage.getItem(DOCK_KEY) === 'hidden') layout.classList.add('is-theme-hidden'); } catch {}
  function setOpen(open) {
    if (dockable()) { setDocked(open, true); return; }
    if (open && !panel.open) { panel.showModal(); setTimeout(() => $('#t-mode input:checked', panel)?.focus(), 0); }
    else if (!open && panel.open) panel.close();
    syncExpanded();
  }
  panel.addEventListener('close', syncExpanded);
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-theme-toggle]')) { setOpen(!panel.open || (dockable() && !docked())); return; }
    // clic sur le voile du tiroir modal : on le referme
    if (e.target === panel && panel.matches(':modal')) {
      const r = panel.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) panel.close();
    }
  });
  wide.addEventListener('change', place);

  window.SocleTheme = { open: () => setOpen(true), close: () => setOpen(false), apply, contrast, rgbaOf, ratioTxt, verdict, HUES, BRIGHT };
  apply();
  place();
})();
