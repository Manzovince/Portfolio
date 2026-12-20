// Page de documentation : panneau de thème + rendu des fondations à partir des variables CSS.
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

  const DEFAULT = { mode: 'auto', accent: 'marine', custom: '#e54d2e', neutral: 'slate', neutralAuto: true, radius: 1, density: 1, font: 100, icon: 'regular' };
  let state = { ...DEFAULT };
  try { state = { ...DEFAULT, ...JSON.parse(localStorage.getItem('socle-theme') || '{}') }; } catch {}

  /* ---------- utilitaires de lecture ---------- */
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;top:0;left:0;forced-color-adjust:none'; // sinon les couleurs forcées faussent la lecture
  document.body.append(probe);
  const px = (expr) => { probe.style.width = expr; const v = parseFloat(getComputedStyle(probe).width); probe.style.width = ''; return Math.round(v * 100) / 100; };
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  function hexOf(cssColor) {
    probe.style.color = cssColor;
    const c = getComputedStyle(probe).color; probe.style.color = '';
    ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    const hex = '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('');
    return a < 255 ? `${hex} ${Math.round((a / 255) * 100)}%` : hex;
  }
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  // Couleur → [r, g, b, a] (0–255, a 0–1), quelle que soit l'écriture (hex, rgba, var())
  function rgbaOf(cssColor) {
    probe.style.color = cssColor;
    const c = getComputedStyle(probe).color; probe.style.color = '';
    ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  }
  const relLum = ([r, g, b]) => [r, g, b].map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  // Contraste WCAG d'un texte (éventuellement translucide) sur un fond opaque
  function contrast(fg, bg) {
    const a = fg[3] ?? 1, top = [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a));
    const x = relLum(top), y = relLum(bg);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  const ratioTxt = (r) => r.toFixed(2).replace('.', ',') + ':1';
  const verdict = (r) => r >= 4.5 ? '<span class="badge tone-success size-sm"><i class="icon ti-check" aria-hidden="true"></i>AA</span>'
    : r >= 3 ? '<span class="badge tone-warning size-sm"><i class="icon ti-typography" aria-hidden="true"></i>Gros texte</span>'
    : '<span class="badge tone-danger size-sm"><i class="icon ti-x" aria-hidden="true"></i>Insuffisant</span>';
  const verdictWord = (r) => (r >= 4.5 ? 'conforme AA' : r >= 3 ? 'gros texte seulement' : 'insuffisant');
  const BRIGHT = ['sky', 'mint', 'lime', 'yellow', 'amber'];
  const TONE_OF = { red: 'danger', green: 'success', amber: 'warning', blue: 'info' };

  /* ---------- thème : géré par theme-panel.js, la doc suit ---------- */
  document.addEventListener('socle:theme', () => requestAnimationFrame(renderValues));

  // Tableau « Texte sur les aplats » : nuance 9 brute de chaque échelle, puis l'aplat que Socle utilise (solid), clair et sombre
  fetch(new URL('dist/tokens.resolved.json', document.baseURI)).then((r) => r.json()).then((res) => {
    const W = [255, 255, 255, 1], K = [0, 0, 0, 0.9];
    const worst = (h, fg, k = '9') => Math.min(...['light', 'dark'].map((m) => contrast(fg, rgbaOf(res[m][`color.${h}.${k}`]))));
    $('#doc-contrast tbody').innerHTML = HUES.map((h) => {
      const w = worst(h, W), k = worst(h, K), dark = BRIGHT.includes(h), used = worst(h, dark ? K : W, 'solid');
      const tone = TONE_OF[h] ? ` <span class="badge badge-outline tone-neutral size-sm">ton ${TONE_OF[h]}</span>` : '';
      return `<tr><td><code>${h}</code>${tone}</td>
        <td><span class="doc-aa" style="background:var(--color-${h}-solid);color:var(--color-${h}-on-solid)">Aa</span></td>
        <td><span class="doc-ratio">${ratioTxt(w)}</span>${verdict(w)}</td>
        <td><span class="doc-ratio">${ratioTxt(k)}</span>${verdict(k)}</td>
        <td><span class="doc-ratio">${dark ? 'foncé' : 'blanc'} ${ratioTxt(used)}</span>${verdict(used)}</td></tr>`;
    }).join('');
  }).catch(() => { $('#doc-contrast tbody').innerHTML = '<tr><td colspan="5">Tableau indisponible (ouvrir la doc via un serveur).</td></tr>'; });


  /* ---------- fondations ---------- */
  for (const el of $$('.doc-scale')) {
    const name = el.dataset.scale;
    el.innerHTML = `<span>${name}</span>` + Array.from({ length: 12 }, (_, i) =>
      `<div class="doc-chip" style="background:var(--color-${name}-${i + 1});color:var(--color-${i < 8 ? name + '-12' : i < 10 ? (name === 'accent' ? 'accent-contrast' : 'neutral-1') : name + '-1'})" title="--color-${name}-${i + 1}">${i + 1}</div>`).join('');
  }
  // Palette complète : toutes les échelles × 12 nuances
  {
    const GRAYS = ['gray', 'mauve', 'slate', 'sage', 'olive', 'sand'];
    const SIGS = ['marine', 'terre', 'air', 'transversal']; // signatures principales
    const HUES = [...SIGS, 'tomato', 'red', 'ruby', 'crimson', 'pink', 'plum', 'purple', 'violet', 'iris', 'indigo', 'blue', 'cyan', 'teal', 'jade', 'green', 'grass', 'bronze', 'gold', 'brown', 'orange', 'amber', 'yellow', 'lime', 'mint', 'sky'];
    const ALPHA = ['black-a', 'white-a'];
    const steps = Array.from({ length: 12 }, (_, i) => i + 1);
    const row = (n) => `<span class="doc-palette-name">${n}</span>` + steps.map((i) =>
      `<button type="button" class="doc-palette-chip${n.endsWith('-a') ? ' is-alpha' : ''}" data-token="--color-${n}-${i}" style="--c:var(--color-${n}-${i})" aria-label="--color-${n}-${i}"></button>`).join('');
    const group = (label, names) => `<span class="doc-palette-group caption text-subtle">${label}</span>` + names.map(row).join('');
    const pal = $('#doc-palette'), info = $('#doc-palette-info');
    pal.innerHTML = '<span></span>' + steps.map((i) => `<span class="doc-palette-step">${i}</span>`).join('')
      + group('Gris', GRAYS) + group('Signatures', SIGS) + group('Couleurs', HUES.filter((h) => !SIGS.includes(h))) + group('Transparents', ALPHA);
    const show = (e) => {
      const b = e.target.closest('.doc-palette-chip');
      if (b) info.innerHTML = `<code>${b.dataset.token}</code> · ${hexOf(`var(${b.dataset.token})`)}`;
    };
    pal.addEventListener('mouseover', show);
    pal.addEventListener('focusin', show);
    pal.addEventListener('click', async (e) => {
      const b = e.target.closest('.doc-palette-chip');
      if (!b) return;
      const code = `var(${b.dataset.token})`;
      try { await navigator.clipboard.writeText(code); Socle.toast({ title: 'Couleur copiée', text: `${code} est dans le presse-papiers.`, tone: 'success', duration: 2500 }); }
      catch { Socle.toast({ title: 'Copie impossible', text: `${b.dataset.token} vaut ${hexOf(code)}.`, tone: 'neutral', duration: 6000 }); }
    });
  }

  for (const el of $$('[data-roles]')) {
    el.innerHTML = el.dataset.roles.split(' ').map((r) =>
      `<div class="doc-role"><i style="background:var(--${r})"></i><code>--${r}</code><small data-hex="--${r}"></small></div>`).join('');
  }

  const SIZES = ['xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl'];
  $('#doc-sizes').innerHTML = SIZES.map((s) => `<div><code>.fs-${s}</code><span class="caption text-subtle" data-px="--font-size-${s}"></span><p class="fs-${s}">Hyperlisible</p></div>`).join('');

  const SPACE = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14'];
  $('#doc-spacing').innerHTML = SPACE.map((s) => `<div><code>--space-${s}</code><span class="text-muted" data-px="--space-${s}"></span><i style="width:var(--space-${s})"></i></div>`).join('');

  const RADII = ['none', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', 'full'];
  $('#doc-radii').innerHTML = RADII.map((r) => `<div style="border-radius:var(--radius-${r})"><span><code>${r}</code> <span class="text-subtle" data-px="--radius-${r}"></span></span></div>`).join('');

  function renderValues() {
    for (const el of $$('[data-hex]')) el.textContent = hexOf(`var(${el.dataset.hex})`);
    for (const el of $$('[data-px]')) {
      const v = px(`var(${el.dataset.px})`);
      el.textContent = v > 5000 ? '∞' : (Number.isInteger(v) ? v : v.toFixed(1)) + ' px';
    }
    for (const el of $$('[data-spec]')) {
      const s = getComputedStyle(el.parentElement.nextElementSibling);
      el.textContent = `${parseFloat(s.fontSize)} px · ${s.fontWeight} · ${(parseFloat(s.lineHeight) / parseFloat(s.fontSize)).toFixed(2)}`;
    }
  }

  /* ---------- démos ---------- */
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // démos générées depuis le builder (data-render="id") : réglages par défaut
  for (const demo of $$('.doc-demo[data-render]')) {
    const cfg = window.DocBuilder?.pages[demo.dataset.render];
    if (cfg) demo.innerHTML = '\n' + cfg.render(Object.fromEntries(cfg.controls.map((c) => [c.k, c.value]))) + '\n';
  }
  for (const demo of $$('.doc-demo')) {
    // le code montré est celui à écrire : sans ce que socle.js ajoute au chargement
    const src = demo.cloneNode(true);
    src.querySelectorAll('.combobox-live, .input-count, .datepicker-cal, .timepicker-panel').forEach((e) => e.remove());
    src.querySelectorAll('.datepicker-toggle').forEach((e) => ['aria-haspopup', 'aria-expanded', 'aria-controls'].forEach((a) => e.removeAttribute(a)));
    src.querySelectorAll('.timepicker .input').forEach((e) => ['inputmode', 'autocomplete', 'data-value'].forEach((a) => e.removeAttribute(a)));
    src.querySelectorAll('.timepicker-toggle').forEach((e) => ['aria-expanded', 'aria-controls'].forEach((a) => e.removeAttribute(a)));
    src.querySelectorAll('[aria-describedby*="socle-count-"]').forEach((e) => {
      const v = e.getAttribute('aria-describedby').split(' ').filter((x) => !x.startsWith('socle-count-')).join(' ');
      if (v) e.setAttribute('aria-describedby', v); else e.removeAttribute('aria-describedby');
    });
    src.querySelectorAll('[data-ready]').forEach((e) => e.removeAttribute('data-ready'));
    src.querySelectorAll('.code-block-head, .code-block-copy').forEach((e) => e.remove());
    src.querySelectorAll('summary > .code-block-lang').forEach((e) => e.remove());
    src.querySelectorAll('.code-block-fold').forEach((e) => e.replaceWith(...e.childNodes));
    src.querySelectorAll('.code-line, [class^="tok-"]').forEach((e) => e.replaceWith(...e.childNodes));
    src.querySelectorAll('.code-block pre[tabindex]').forEach((e) => e.removeAttribute('tabindex'));
    const lines = src.innerHTML.replace(/^\n+|\s+$/g, '').split('\n');
    const indent = (lines.find((l) => l.trim()) || '').match(/^ */)[0].length;
    const code = lines.map((l) => (l.startsWith(" ".repeat(indent)) ? l.slice(indent) : l)).join('\n').replace(/ data-count=""/g, ' data-count');
    const d = document.createElement('details');
    d.className = 'code-block code-block-color doc-snippet';
    d.dataset.lang = 'HTML';
    d.innerHTML = `<summary>Voir le code</summary><pre><code>${esc(code)}</code></pre>`;
    demo.after(d);
    window.DocBuilder?.demoSafe(demo);
  }
  // Exemples responsive : la démo passe dans une iframe qu'on élargit ou rétrécit à la poignée de droite.
  // Valeur = largeur d'écran simulée au départ (au-dessus des @media du composant), 0 = largeur de la zone.
  const RESPONSIVE = { navbar: 0, stepper: 720, table: 0, 'data-table': 0, auth: 0, footer: 0 };
  // + toute démo marquée .doc-resizable (ex. la grille selon la largeur d'écran)
  const resizable = [...Object.entries(RESPONSIVE).map(([id, desktop]) => [$(`section#${CSS.escape(id)} .doc-demo`), desktop]), ...$$('.doc-demo.doc-resizable').map((d) => [d, +d.dataset.desktop || 0])];
  for (const [demo, desktop] of resizable) {
    if (!demo || !window.DocBuilder?.resizableFrame) continue;
    const box = document.createElement('div');
    box.className = 'doc-demo-frame';
    demo.replaceWith(box);
    window.DocBuilder.resizableFrame(box, { rootClass: demo.className, desktop }, (root) => { for (const a of demo.attributes) root.setAttribute(a.name, a.value); root.innerHTML = demo.innerHTML; }).paint();
  }
  $('#cb-indet').indeterminate = true;
  // Démo Motion : les pastilles partent (ou reviennent) toutes en même temps
  $('#doc-motion-play')?.addEventListener('click', () => $('#doc-motion').classList.toggle('is-on'));
  // Démo du code à usage unique : affiche le code complet
  $('#sf-otp')?.addEventListener('socle:complete', (e) => { $('#sf-otp-out').textContent = 'Code saisi : ' + e.detail.value; });
  // Démo du résumé d'erreurs : validation à l'envoi, résumé en tête qui prend le focus, message sous chaque champ
  const esForm = $('#es-form');
  if (esForm) {
    const setErr = (id, msg) => {
      const input = $('#' + id), err = $('#' + id + '-err');
      err.hidden = !msg; err.querySelector('span').textContent = msg || '';
      const ids = (input.getAttribute('aria-describedby') || '').split(' ').filter((x) => x && x !== err.id);
      if (msg) { input.setAttribute('aria-invalid', 'true'); ids.unshift(err.id); } else input.removeAttribute('aria-invalid');
      if (ids.length) input.setAttribute('aria-describedby', ids.join(' ')); else input.removeAttribute('aria-describedby');
    };
    // validate(true) : envoi réel (toast ou focus sur le résumé) ; validate(false) : état « déjà envoyé » affiché au chargement
    const validate = (sent) => {
      const errs = [];
      const nom = $('#es-nom').value.trim(), mail = $('#es-mail').value.trim(), date = $('#es-date'), cgu = $('#es-cgu').checked;
      const check = (id, msg) => { setErr(id, msg); if (msg) errs.push([id, msg]); };
      check('es-nom', nom ? '' : 'Saisissez votre nom complet');
      check('es-mail', /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail) ? '' : !mail ? 'Saisissez votre adresse e-mail' : 'Saisissez une adresse e-mail complète, par exemple nom@exemple.fr');
      check('es-date', date.dataset.value && date.getAttribute('aria-invalid') !== 'true' ? '' : !date.value ? "Saisissez votre date d'arrivée" : "Saisissez une date à partir d'aujourd'hui, par exemple 24/12/2026");
      check('es-cgu', cgu ? '' : "Acceptez les conditions d'utilisation pour continuer");
      const sum = $('#es-summary');
      if (!errs.length) { sum.hidden = true; if (sent) window.Socle?.toast?.({ title: 'Formulaire envoyé', tone: 'success' }); return; }
      $('#es-title').textContent = `${errs.length} erreur${errs.length > 1 ? 's' : ''} à corriger`;
      sum.querySelector('ul').innerHTML = '';
      for (const [id, msg] of errs) { const li = document.createElement('li'), a = document.createElement('a'); a.href = '#' + id; a.textContent = msg; li.append(a); sum.querySelector('ul').append(li); }
      sum.hidden = false; if (sent) sum.focus();
    };
    esForm.addEventListener('submit', (e) => { e.preventDefault(); validate(true); });
    // la démo s'ouvre comme si on venait de cliquer sur « Envoyer » : les erreurs sont déjà visibles
    validate(false);
    esForm.addEventListener('reset', () => { $('#es-summary').hidden = true; ['es-nom', 'es-mail', 'es-date', 'es-cgu'].forEach((id) => setErr(id, '')); });
  }
  // Démo du bandeau cookies : le choix s'affiche dans une notification, le bandeau reste pour la démo
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#cookies [data-ck]');
    if (!b) return;
    const k = b.dataset.ck;
    const n = k === 'all' ? 2 : k === 'none' ? 0 : $$('#ck-modal [data-ck-cat]').filter((c) => c.checked).length;
    if (k !== 'save') $$('#ck-modal [data-ck-cat]').forEach((c) => { c.checked = k === 'all'; });
    window.Socle?.toast?.({ title: 'Choix enregistré', text: `${n} finalité${n > 1 ? 's' : ''} facultative${n > 1 ? 's' : ''} acceptée${n > 1 ? 's' : ''} sur 2.`, tone: 'success' });
  });
  // Démo d'upload : ajoute les fichiers choisis avec une fausse progression
  const sizeTxt = (n) => (n > 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(n / 1e3)) + ' Ko');
  $('#demo-file').addEventListener('change', (e) => {
    for (const f of e.target.files) {
      const li = document.createElement('li');
      li.className = 'file-item';
      const ext = (f.name.split('.').pop() || '').slice(0, 4);
      li.innerHTML = `<span class="file-icon"></span><div class="file-body"><span class="file-name"></span><progress class="progress" value="0" max="100"></progress><span class="file-meta"></span></div><button class="btn btn-ghost btn-icon tone-neutral size-sm" aria-label="Retirer"><i class="icon ti-x" aria-hidden="true"></i></button>`;
      li.querySelector('.file-icon').textContent = ext;
      li.querySelector('.file-name').textContent = f.name;
      li.querySelector('button').onclick = () => li.remove();
      const bar = li.querySelector('progress'), meta = li.querySelector('.file-meta');
      let v = 0;
      const tick = setInterval(() => {
        v = Math.min(100, v + 8 + Math.random() * 18);
        bar.value = v; meta.textContent = `${sizeTxt(f.size)} · ${Math.round(v)} %`;
        if (v >= 100) { clearInterval(tick); bar.remove(); meta.textContent = `${sizeTxt(f.size)} · Envoyé`; li.querySelector('.file-icon').classList.add('tone-success'); }
      }, 250);
      $('#demo-file-list').prepend(li);
    }
    e.target.value = '';
  });
  $('#demo-busy').onclick = (e) => { const b = e.currentTarget; b.setAttribute('aria-busy', 'true'); setTimeout(() => b.removeAttribute('aria-busy'), 1500); };
  for (const b of $$('[data-toast]')) {
    const t = b.dataset.toast;
    b.onclick = () => Socle.toast({
      tone: t,
      title: { neutral: 'Brouillon enregistré', success: 'Paiement reçu', danger: 'Envoi impossible' }[t],
      text: { neutral: 'Dernière sauvegarde il y a un instant.', success: '42,00 € ont été crédités.', danger: 'Le serveur ne répond pas.' }[t],
    });
  }

  /* ---------- pages : une section = une page, choisie par le hash ---------- */
  const pages = $$('.doc-main > .doc-section');
  const pageIds = new Set(pages.map((p) => p.id));
  const navLinks = $$('.doc-nav a[href^="#"]').filter((a) => pageIds.has(a.getAttribute('href').slice(1)));
  const order = navLinks.map((a) => a.getAttribute('href').slice(1));
  // groupe de chaque page (Fondations, Composants, Modèles, Ressources) d'après les intertitres du menu
  const groupOf = {};
  const catOf = {};
  let group = '', sub = '';
  for (const el of $$('.doc-nav-head, .doc-nav a[href^="#"]')) {
    if (el.matches('.doc-nav-head')) { group = el.textContent.trim(); continue; }
    const id = el.getAttribute('href').slice(1);
    groupOf[id] = group;
    catOf[id] = el.closest('.tab-group')?.querySelector('[data-cat]')?.dataset.cat || '';
  }
  // sections du menu pliables (details) : celles qu'on a fermées restent fermées (localStorage), sauf celle de la page affichée
  // par défaut seule « Démarrer » est ouverte ; on retient l'état choisi de chaque section
  const FOLD = 'socle-doc-nav-state';
  const navSections = $$('.doc-nav-section');
  let foldState = {};
  try { foldState = JSON.parse(localStorage.getItem(FOLD)) || {}; } catch {}
  navSections.forEach((d) => { if (d.dataset.key in foldState) d.open = foldState[d.dataset.key]; });
  navSections.forEach((d) => d.addEventListener('toggle', () => {
    foldState[d.dataset.key] = d.open;
    try { localStorage.setItem(FOLD, JSON.stringify(foldState)); } catch {}
  }));
  // menu de gauche repliable, état mémorisé
  const NAVK = 'socle-doc-nav-hidden', docEl = $('.doc');
  // hauteur de la barre du haut : décale le menu, le panneau Thème et les ancres
  const topbar = $('.doc-topbar');
  if (topbar) new ResizeObserver(() => document.documentElement.style.setProperty('--doc-top', topbar.offsetHeight + 'px')).observe(topbar);
  // menu de gauche repliable en un rail étroit (le bouton reste en haut), état mémorisé
  const setNav = (hide) => {
    docEl.classList.toggle('is-nav-hidden', hide);
    $$('[data-nav-toggle]').forEach((b) => {
      b.setAttribute('aria-label', hide ? 'Afficher le menu' : 'Replier le menu');
      b.setAttribute('aria-expanded', String(!hide));
      b.querySelector('.icon').className = 'icon ' + (hide ? 'ti-layout-sidebar-left-expand' : 'ti-layout-sidebar-left-collapse');
    });
  };
  try { if (localStorage.getItem(NAVK) === '1') setNav(true); } catch {}
  $$('[data-nav-toggle]').forEach((b) => b.addEventListener('click', () => {
    const hide = !docEl.classList.contains('is-nav-hidden');
    setNav(hide);
    try { localStorage.setItem(NAVK, hide ? '1' : '0'); } catch {}
  }));
  const B = window.DocBuilder;
  const li = (t) => { const l = document.createElement('li'); l.textContent = t; return l; };
  const decorated = new Set();
  function decorate(sec) {
    if (decorated.has(sec.id)) return;
    decorated.add(sec.id);
    const cfg = B?.pages[sec.id];
    const h = sec.querySelector('h1, h2');
    if (h && sec.id !== 'intro') h.className = 'h1 doc-title';
    if (cfg) {
      const meta = document.createElement('p');
      meta.className = 'doc-meta';
      meta.innerHTML = `<span class="badge badge-pill tone-neutral">${cfg.js ? 'CSS + socle.js' : 'CSS seul'}</span>`;
      h.after(meta);
      const firstDemo = sec.querySelector('.doc-demo, .doc-demo-frame');
      if (firstDemo) {
        const t = document.createElement('h2'); t.className = 'h4 doc-sub'; t.textContent = 'Exemples';
        firstDemo.before(t);
      }
      const uh = document.createElement('h2'); uh.className = 'h4 doc-sub'; uh.textContent = 'Utilisation';
      const usage = document.createElement('div'); usage.className = 'doc-usage';
      usage.innerHTML = `<div class="card card-stripe tone-success doc-usage-col is-do"><h3><i class="icon ti-circle-check" aria-hidden="true"></i>À faire</h3><ul></ul></div>
        <div class="card card-stripe tone-danger doc-usage-col is-dont"><h3><i class="icon ti-circle-x" aria-hidden="true"></i>À éviter</h3><ul></ul></div>`;
      usage.querySelector('.is-do ul').append(...cfg.usage.do.map(li));
      usage.querySelector('.is-dont ul').append(...cfg.usage.dont.map(li));
      const bh = document.createElement('h2'); bh.className = 'h4 doc-sub'; bh.textContent = 'Builder';
      const bp = document.createElement('p'); bp.className = 'text-sm text-muted'; bp.textContent = 'Changez les réglages : l\'aperçu et le code suivent. Le thème du panneau s\'applique aussi.';
      sec.append(uh, usage, bh, bp);
      B.mount(sec.id, sec);
    }
    // page précédente / suivante
    const k = order.indexOf(sec.id);
    if (k >= 0) {
      const pager = document.createElement('nav');
      pager.className = 'doc-pager'; pager.setAttribute('aria-label', 'Pages voisines');
      const mk = (id, dir) => {
        if (!id) return '<span></span>';
        const label = navLinks[order.indexOf(id)].textContent;
        return `<a class="card card-hover" href="#${id}"><span class="caption text-muted">${dir === 'prev' ? 'Précédent' : 'Suivant'}</span><strong>${dir === 'prev' ? '← ' : ''}<span data-name="${id}">${esc(label)}</span>${dir === 'next' ? ' →' : ''}</strong></a>`;
      };
      pager.innerHTML = mk(order[k - 1], 'prev') + mk(order[k + 1], 'next');
      sec.append(pager);
    }
  }
  let current = null;
  function show(id) {
    if (id === 'rayons') id = 'arrondis'; // ancienne adresse de la page
    if (id === 'presentation') id = 'intro'; // fusionnée avec l'accueil
    if (!pageIds.has(id)) id = current || 'intro';
    if (id === current) return;
    const first = current === null;
    current = id;
    const sec = pages.find((p) => p.id === id);
    decorate(sec);
    pages.forEach((p) => (p.hidden = p !== sec));
    // barre du haut : la rubrique de la page affichée est active
    const key = $(`.doc-nav a[href="#${CSS.escape(id)}"]`)?.closest('details')?.dataset.key;
    // menu de gauche : seulement la rubrique choisie dans la barre du haut (l'accueil montre « Démarrer »)
    $$('.doc-nav > .doc-nav-section').forEach((d) => { const on = d.dataset.key === (key || 'start'); d.hidden = !on; if (on) d.open = true; });
    $$('.doc-topbar [data-top]').forEach((a) => { if (a.dataset.top === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    navLinks.forEach((a) => {
      const on = a.getAttribute('href') === '#' + id;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const act = navLinks.find((a) => a.classList.contains('is-active'));
    const fold = act?.closest('.doc-nav-section');
    if (fold && !fold.open) fold.open = true;
    act?.scrollIntoView({ block: 'nearest' });
    const title = sec.querySelector('h1, h2')?.textContent.trim();
    document.title = `Socle - ${id === 'intro' ? $('.doc-nav a[href="#intro"]').textContent.trim() : title}`;
    // nouvelle page : on revient en haut et le focus va sur son titre, que le lecteur d'écran annonce
    if (!first) { scrollTo({ top: 0, behavior: 'instant' }); sec.querySelector('h1')?.focus({ preventScroll: true }); }
    // au chargement, le navigateur saute vers l'ancre de la section (#intro…) : la page doit s'ouvrir tout en haut
    else { history.scrollRestoration = 'manual'; scrollTo(0, 0); addEventListener('load', () => scrollTo(0, 0), { once: true }); }
    Socle.refresh();
    // page Dropdown : le premier exemple arrive ouvert, pour voir le menu sans cliquer
    if (id === 'dropdown') sec.querySelector('.doc-demo details.dropdown')?.setAttribute('open', '');
    requestAnimationFrame(renderValues);
  }
  // builder Dropdown : un clic dans ses réglages ne referme pas l'aperçu (socle.js l'a fermé juste avant : on rouvre)
  document.addEventListener('click', (e) => {
    if (e.target.closest('#dropdown .doc-bd-controls')) $('#dropdown .doc-bd-stage details.dropdown')?.setAttribute('open', '');
  });
  // les liens factices des démos (href="#") ne changent pas de page
  document.addEventListener('click', (e) => { if (e.target.closest('.doc-main a[href="#"]')) e.preventDefault(); });
  // Noms des composants et modèles, catégories du menu (la doc est en français)
  const NAMES = {"button": ["Bouton", "Button"], "button-group": ["Groupe de boutons", "Button group"], "link": ["Lien", "Link"], "nav-link": ["Lien de navigation", "Nav link"], "skip-link": ["Lien d'évitement", "Skip link"], "input": ["Champ texte", "Input"], "textarea": ["Zone de texte", "Textarea"], "input-group": ["Groupe de champ", "Input group"], "input-number": ["Champ nombre", "Number input"], "select": ["Liste déroulante", "Select"], "combobox": ["Liste filtrable", "Combobox"], "datepicker": ["Sélecteur de date", "Date picker"], "timepicker": ["Sélecteur d'heure", "Time picker"], "checkbox": ["Case à cocher", "Checkbox"], "radio": ["Bouton radio", "Radio"], "choice-card": ["Carte de choix", "Choice card"], "switch": ["Interrupteur", "Switch"], "segmented": ["Contrôle segmenté", "Segmented control"], "slider": ["Curseur", "Slider"], "upload": ["Envoi de fichier", "File upload"], "badge": ["Badge", "Badge"], "avatar": ["Avatar", "Avatar"], "kbd": ["Touche", "Kbd"], "code-block": ["Bloc de code", "Code block"], "card": ["Carte", "Card"], "divider": ["Séparateur", "Divider"], "alert": ["Alerte", "Alert"], "banner": ["Bandeau", "Banner"], "progress": ["Chargement & progression", "Spinner & Progress"], "skeleton": ["Squelette", "Skeleton"], "tooltip": ["Info-bulle", "Tooltip"], "tabs": ["Onglets", "Tabs"], "accordion": ["Accordéon", "Accordion"], "modal": ["Fenêtre modale", "Modal"], "drawer": ["Tiroir", "Drawer"], "popover": ["Fenêtre contextuelle", "Popover"], "toast": ["Notification", "Toast"], "dropdown": ["Menu déroulant", "Dropdown menu"], "breadcrumb": ["Fil d'Ariane", "Breadcrumb"], "pagination": ["Pagination", "Pagination"], "stepper": ["Étapes", "Stepper"], "timeline": ["Chronologie", "Timeline"], "table": ["Tableau", "Table"], "list": ["Liste", "List"], "field": ["Champ de formulaire", "Form field"], "empty": ["État vide", "Empty state"], "navbar": ["Barre de navigation", "Navbar"], "sidebar": ["Barre latérale", "Sidebar"], "data-table": ["Tableau de données", "Data table"], "auth": ["Connexion", "Sign-in"], "footer": ["Pied de page", "Footer"], "special-fields": ["Champs spécifiques", "Special fields"], "error-summary": ["Résumé d'erreurs", "Error summary"], "cookies": ["Consentement aux cookies", "Cookie consent"], "error-pages": ["Pages d'erreur", "Error pages"]};
  window.DocNames = NAMES; // pour la recherche (docs/search.js)
  const CATS = { actions: ['Actions', 'Actions'], forms: ['Formulaires', 'Forms'], navigation: ['Navigation', 'Navigation'], feedback: ['Feedback', 'Feedback'], overlays: ['Superpositions', 'Overlays'], data: ['Données', 'Data display'], layout: ['Structure', 'Layout'], shell: ['Mise en page', 'Page layout'], templates: ['Modèles de page', 'Page templates'] };
  function applyNames() {
    for (const [id, pair] of Object.entries(NAMES)) {
      const name = pair[0];
      for (const a of $$(`a[href="#${id}"]`)) if (a.closest('.doc-nav') || pair.includes(a.textContent.trim())) { a.textContent = name; a.translate = false; }
      const h = $(`#${id} > h1`);
      if (h) { h.textContent = name; h.translate = false; }
      $$(`[data-name="${id}"]`).forEach((el) => { el.textContent = name; el.translate = false; });
    }
    $$('[data-cat]').forEach((el) => { const c = CATS[el.dataset.cat]; if (c) el.textContent = c[0]; });
    const h = current && (current === 'intro' ? $('.doc-nav a[href="#intro"]') : $(`#${current} > h1`));
    if (h) document.title = `Socle - ${h.textContent.trim()}`;
  }
  applyNames();

  /* ---------- page Utilitaires : toutes les classes de construction, lues dans dist/socle.css ---------- */
  // Couches socle.base (hors règles de document) et socle.utilities ; sélecteurs d'une seule classe (ou .icon.icon-*).
  function utilRows() {
    const sheet = [...document.styleSheets].find((s) => s.href?.includes('dist/socle.css'));
    if (!sheet) return [];
    const root = getComputedStyle(document.documentElement);
    const resolve = (txt) => txt.replace(/var\((--[a-z0-9-]+)(?:,[^)]*)?\)/g, (m, v) => { const r = root.getPropertyValue(v).trim(); return r && !r.includes('(') && r.length < 24 ? `${m} = ${r}` : m; });
    const rows = [], seen = new Map();
    const walk = (rules, media) => {
      for (const r of rules) {
        if (r instanceof CSSLayerBlockRule) { if (r.name === 'socle.base' || r.name === 'socle.utilities') walk(r.cssRules, media); }
        else if (r instanceof CSSMediaRule) { const m = r.conditionText.match(/min-width:\s*(\d+)px/); if (m) walk(r.cssRules, `≥ ${m[1]} px`); }
        else if (r instanceof CSSStyleRule) {
          for (const sel of r.selectorText.split(',').map((x) => x.trim())) {
            const m = sel.match(/^(?:\.icon)?\.([a-z][a-z0-9-]*)$/);
            if (!m) continue;
            const decl = resolve(r.style.cssText.replace(/;\s*$/, '')); // forme courte (margin, padding, grid-column…), comme écrite
            const prev = seen.get(sel + media); // une classe sur plusieurs règles (.container) : une ligne, déclarations cumulées
            if (prev) { prev.decl += '; ' + decl; continue; }
            const row = { cls: '.' + m[1], decl, media };
            seen.set(sel + media, row); rows.push(row);
          }
        }
      }
    };
    walk(sheet.cssRules, '');
    return rows;
  }
  let utilAll = null;
  function buildUtil() {
    const tb = $('#util-table tbody');
    if (!tb) return;
    utilAll ??= utilRows();
    const q = $('#util-search').value.trim().toLowerCase();
    const list = q ? utilAll.filter((r) => (r.cls + ' ' + r.decl + ' ' + r.media).toLowerCase().includes(q)) : utilAll;
    tb.innerHTML = list.map((r) => `<tr><td><code>${esc(r.cls)}</code>${r.media ? ` <span class="badge badge-outline tone-neutral size-xs">${r.media}</span>` : ''}</td><td class="text-muted"><code class="util-decl">${esc(r.decl)}</code></td></tr>`).join('');
    $('#util-count').textContent = `${list.length} classe${list.length > 1 ? 's' : ''}`;
  }
  $('#util-search')?.addEventListener('input', buildUtil);
  addEventListener('hashchange', () => { if (location.hash === '#utilitaires') buildUtil(); });
  if (location.hash === '#utilitaires') buildUtil(); // les feuilles de style sont chargées avant un script defer

  addEventListener('hashchange', () => show(location.hash.slice(1)));
  // lien vers la page déjà affichée (menu, barre du haut, logo) : pas de saut vers l'ancre de la section, on remonte en haut
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const id = a.getAttribute('href').slice(1);
    const target = id === 'presentation' ? 'intro' : id;
    if (target !== current || !pageIds.has(target)) return;
    e.preventDefault();
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  // Lien d'évitement : focus sur le contenu sans passer par le routeur
  $('.skip-link').addEventListener('click', (e) => { e.preventDefault(); $('#contenu').focus(); });
  show(location.hash.slice(1));

  requestAnimationFrame(renderValues);
  document.fonts?.ready.then(renderValues);
})();

/* ---------- GDH en direct (Rédaction) et symboles militaires (Modèles) ---------- */
(() => {
  const $ = (s) => document.querySelector(s);
  // Groupe date-heure (Zulu) : 181430Z DEC 26
  const gdh = $('#doc-gdh');
  if (gdh) {
    const M = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], p = (n) => String(n).padStart(2, '0');
    const tick = () => { const d = new Date(); gdh.textContent = `${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}Z ${M[d.getUTCMonth()]} ${p(d.getUTCFullYear() % 100)}`; };
    tick(); setInterval(tick, 15000);
  }
  const ms = window.Socle?.milsym;
  if (!ms || !$('#symboles')) return;
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fill = (id, map, empty) => { const sel = $(id); sel.innerHTML = (empty ? `<option value="">${empty}</option>` : '') + Object.entries(map).map(([k, v]) => `<option value="${k}">${v[0].toUpperCase() + v.slice(1)}</option>`).join(''); };
  fill('#ms-affiliation', ms.AFFILIATIONS);
  fill('#ms-dimension', ms.DIMENSIONS);
  fill('#ms-icon', ms.ICONS, 'Aucune');
  fill('#ms-echelon', ms.ECHELONS, 'Aucun');
  $('#ms-icon').value = 'infantry'; $('#ms-echelon').value = 'company';
  const state = () => ({ affiliation: $('#ms-affiliation').value, dimension: $('#ms-dimension').value, icon: $('#ms-icon').value, echelon: $('#ms-echelon').value,
    status: $('#ms-planned').checked ? 'planned' : '', hq: $('#ms-hq').checked, taskForce: $('#ms-tf').checked, mono: $('#ms-mono').checked });
  function update() {
    const s = state();
    $('#ms-preview').innerHTML = ms({ ...s, size: 96 });
    const attrs = [`data-affiliation="${s.affiliation}"`, `data-dimension="${s.dimension}"`, s.icon && `data-icon="${s.icon}"`, s.echelon && `data-echelon="${s.echelon}"`,
      s.status && 'data-status="planned"', s.hq && 'data-hq', s.taskForce && 'data-task-force', s.mono && 'data-mono'].filter(Boolean);
    $('#ms-code').textContent = `<span class="milsym" ${attrs.join(' ')}></span>`;
  }
  for (const el of document.querySelectorAll('.doc-milsym-controls :is(select, input)')) el.addEventListener('input', update);
  update();
  const cell = (svg, name, code) => `<figure class="doc-milsym-cell">${svg}<figcaption><span>${name[0].toUpperCase() + name.slice(1)}</span><code>${esc(code)}</code></figcaption></figure>`;
  $('#ms-icons').innerHTML = Object.entries(ms.ICONS).map(([k, v]) => cell(ms({ icon: k, dimension: ['fixed-wing'].includes(k) ? 'air' : k === 'combatant' ? 'sea' : 'land' }), v, k)).join('');
  $('#ms-echelons').innerHTML = Object.entries(ms.ECHELONS).map(([k, v]) => cell(ms({ icon: 'infantry', echelon: k }), v, k)).join('');
  $('#ms-icon-list').innerHTML = Object.keys(ms.ICONS).map((k) => `<code>${k}</code>`).join(' ');
  $('#ms-echelon-list').innerHTML = Object.keys(ms.ECHELONS).map((k) => `<code>${k}</code>`).join(' ');
})();
