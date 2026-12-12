// Page de documentation : panneau de thème + rendu des fondations à partir des variables CSS.
(() => {
  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const HUES = ['tomato', 'red', 'ruby', 'crimson', 'pink', 'plum', 'purple', 'violet', 'iris', 'indigo', 'blue', 'sky',
    'cyan', 'teal', 'jade', 'mint', 'green', 'grass', 'lime', 'yellow', 'amber', 'orange', 'brown', 'gold', 'bronze'];
  const GRAYS = ['gray', 'mauve', 'slate', 'sage', 'olive', 'sand'];
  // Gris accordés recommandés par Radix
  const PAIR = {
    mauve: ['tomato', 'red', 'ruby', 'crimson', 'pink', 'plum', 'purple', 'violet'],
    slate: ['iris', 'indigo', 'blue', 'sky', 'cyan'],
    sage: ['mint', 'teal', 'jade', 'green'],
    olive: ['grass', 'lime'],
    sand: ['yellow', 'amber', 'orange', 'brown', 'gold', 'bronze'],
  };
  const pairOf = (hue) => Object.keys(PAIR).find((g) => PAIR[g].includes(hue)) || 'gray';

  const DEFAULT = { mode: 'auto', accent: 'indigo', custom: '#e54d2e', neutral: 'slate', neutralAuto: true, radius: 1, density: 1, font: 100, icon: 'regular' };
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
  const verdict = (r) => r >= 4.5 ? '<span class="badge tone-success size-sm"><i class="icon ph-check" aria-hidden="true"></i>AA</span>'
    : r >= 3 ? '<span class="badge tone-warning size-sm"><i class="icon ph-text-aa" aria-hidden="true"></i>Gros texte</span>'
    : '<span class="badge tone-danger size-sm"><i class="icon ph-x" aria-hidden="true"></i>Insuffisant</span>';
  const verdictWord = (r) => (r >= 4.5 ? 'conforme AA' : r >= 3 ? 'gros texte seulement' : 'insuffisant');
  const BRIGHT = ['sky', 'mint', 'lime', 'yellow', 'amber'];
  const TONE_OF = { red: 'danger', green: 'success', amber: 'warning', blue: 'info' };

  /* ---------- application du thème ---------- */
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
    root.style.setProperty('--theme-density', state.density);
    root.style.fontSize = state.font === 100 ? '' : state.font + '%';
    localStorage.setItem('socle-theme', JSON.stringify(state));
    syncPanel();
    requestAnimationFrame(renderValues);
  }
  dark.addEventListener('change', () => state.mode === 'auto' && apply());

  /* ---------- panneau ---------- */
  const accentBox = $('#t-accent');
  for (const h of HUES) {
    const b = document.createElement('button');
    b.style.background = `var(--color-${h}-9)`; b.title = h; b.setAttribute('aria-label', h); b.dataset.v = h;
    b.onclick = () => { state.accent = h; apply(); };
    accentBox.append(b);
  }
  const neutralBox = $('#t-neutral');
  for (const g of GRAYS) {
    const b = document.createElement('button');
    const tint = { gray: 'pur', mauve: 'violacé', slate: 'bleuté', sage: 'vert froid', olive: 'vert-jaune', sand: 'chaud' }[g];
    b.className = 'doc-gray'; b.dataset.v = g;
    b.innerHTML = `<span><b>${g}</b> <span class="text-muted">${tint}</span></span><span class="doc-gray-strip">${[3, 6, 8, 9, 11, 12].map((i) => `<i style="background:var(--color-${g}-${i})"></i>`).join('')}</span>`;
    b.onclick = () => { state.neutral = g; state.neutralAuto = false; apply(); };
    neutralBox.append(b);
  }
  $('#t-custom').addEventListener('input', (e) => { state.custom = e.target.value; state.accent = 'custom'; apply(); });
  $('#t-custom').addEventListener('click', () => { if (state.accent !== 'custom') { state.accent = 'custom'; apply(); } });
  $('#t-neutral-auto').addEventListener('change', (e) => { state.neutralAuto = e.target.checked; if (!state.neutralAuto) state.neutral = root.dataset.neutral; apply(); });
  for (const i of $$('#t-mode input')) i.onchange = () => { state.mode = i.value; apply(); };
  for (const i of $$('#t-icon input')) i.onchange = () => { state.icon = i.value; apply(); };
  const range = (id, key, fmt) => {
    const el = $('#' + id);
    el.addEventListener('input', () => { state[key] = parseFloat(el.value); apply(); });
    return () => { el.value = state[key]; $('#' + id + '-out').textContent = fmt(state[key]); };
  };
  const syncRanges = [
    range('t-radius', 'radius', (v) => (v === 0 ? 'carrés' : '×' + v)),
    range('t-density', 'density', (v) => '×' + v.toFixed(2)),
    range('t-font', 'font', (v) => Math.round(16 * v / 100 * 10) / 10 + ' px'),
  ];
  function syncPanel() {
    for (const i of $$('#t-mode input')) i.checked = i.value === state.mode;
    for (const i of $$('#t-icon input')) i.checked = i.value === state.icon;
    for (const b of $$('button', accentBox)) b.setAttribute('aria-pressed', b.dataset.v === state.accent);
    liveContrast();
    for (const b of $$('button', neutralBox)) b.setAttribute('aria-pressed', b.dataset.v === root.dataset.neutral);
    $('.doc-custom').classList.toggle('is-on', state.accent === 'custom');
    $('#t-custom').value = state.custom;
    $('#t-neutral-auto').checked = state.neutralAuto;
    syncRanges.forEach((f) => f());
    Socle.refresh();
  }
  $('#t-reset').onclick = () => { state = { ...DEFAULT }; apply(); };
  $('#t-copy').onclick = async () => {
    const attrs = [`data-theme="${state.mode === 'auto' ? 'auto' : state.mode}"`, `data-accent="${state.accent}"`, `data-neutral="${root.dataset.neutral}"`];
    if (state.icon !== 'regular') attrs.push(`data-icon-weight="${state.icon}"`);
    const vars = [`--theme-radius: ${state.radius};`, `--theme-density: ${state.density};`];
    if (state.accent === 'custom') vars.push(`--accent-custom: ${state.custom};`, `--accent-custom-contrast: ${root.style.getPropertyValue('--accent-custom-contrast')};`);
    if (state.font !== 100) vars.push(`font-size: ${state.font}%;`);
    const txt = `<html ${attrs.join(' ').replace('data-theme="auto" ', '')}>\n\n:root {\n  ${vars.join('\n  ')}\n}`;
    try { await navigator.clipboard.writeText(txt); Socle.toast({ title: 'Thème copié', text: 'Attributs HTML et variables CSS dans le presse-papiers.', tone: 'success' }); }
    catch { Socle.toast({ title: 'Copie impossible', text: txt, tone: 'danger', duration: 10000 }); }
  };
  // Contraste du texte sur l'aplat de la marque, en direct sous les pastilles
  function liveContrast() {
    const bg = rgbaOf('var(--color-accent-9)'), fg = rgbaOf('var(--color-accent-contrast)');
    const r = contrast(fg, bg), dark = fg[0] < 128;
    $('#t-contrast').innerHTML = `${verdict(r)} <span>Texte ${dark ? 'foncé' : 'blanc'} sur l'aplat : <b>${ratioTxt(r)}</b>${r < 4.5 ? ' (AA demande 4,5:1)' : ''}</span>`;
    for (const b of $$('button', accentBox)) {
      const h = b.dataset.v, hr = contrast(BRIGHT.includes(h) ? [0, 0, 0, 0.9] : [255, 255, 255, 1], rgbaOf(`var(--color-${h}-9)`));
      b.classList.toggle('is-low', hr < 4.5);
      b.title = `${h} · texte ${ratioTxt(hr)}${hr < 4.5 ? ' · insuffisant pour du texte courant' : ''}`;
      b.setAttribute('aria-label', `${h}, contraste du texte ${ratioTxt(hr)}, ${verdictWord(hr)}`);
    }
  }

  // Tableau « Texte sur les aplats » : nuance 9 de chaque échelle, clair et sombre
  fetch(new URL('dist/tokens.resolved.json', document.baseURI)).then((r) => r.json()).then((res) => {
    const W = [255, 255, 255, 1], K = [0, 0, 0, 0.9];
    const worst = (h, fg) => Math.min(...['light', 'dark'].map((m) => contrast(fg, rgbaOf(res[m][`color.${h}.9`]))));
    $('#doc-contrast tbody').innerHTML = HUES.map((h) => {
      const w = worst(h, W), k = worst(h, K), dark = BRIGHT.includes(h), used = dark ? k : w;
      const tone = TONE_OF[h] ? ` <span class="badge badge-outline tone-neutral size-sm">ton ${TONE_OF[h]}</span>` : '';
      return `<tr><td><code>${h}</code>${tone}</td>
        <td><span class="doc-aa" style="background:var(--color-${h}-9);color:${dark ? 'var(--color-black-a-11)' : '#fff'}">Aa</span></td>
        <td><span class="doc-ratio">${ratioTxt(w)}</span>${verdict(w)}</td>
        <td><span class="doc-ratio">${ratioTxt(k)}</span>${verdict(k)}</td>
        <td><span class="doc-ratio">${dark ? 'foncé' : 'blanc'}</span>${verdict(used)}</td></tr>`;
    }).join('');
  }).catch(() => { $('#doc-contrast tbody').innerHTML = '<tr><td colspan="5">Tableau indisponible (ouvrir la doc via un serveur).</td></tr>'; });

  for (const b of $$('[data-theme-toggle]')) b.onclick = () => $('#theme-panel').classList.toggle('is-open');

  /* ---------- fondations ---------- */
  for (const el of $$('.doc-scale')) {
    const name = el.dataset.scale;
    el.innerHTML = `<span>${name}</span>` + Array.from({ length: 12 }, (_, i) =>
      `<div class="doc-chip" style="background:var(--color-${name}-${i + 1});color:var(--color-${i < 8 ? name + '-12' : i < 10 ? (name === 'accent' ? 'accent-contrast' : 'neutral-1') : name + '-1'})" title="--color-${name}-${i + 1}">${i + 1}</div>`).join('');
  }
  for (const el of $$('[data-roles]')) {
    el.innerHTML = el.dataset.roles.split(' ').map((r) =>
      `<div class="doc-role"><i style="background:var(--${r})"></i><code>--${r}</code><small data-hex="--${r}"></small></div>`).join('');
  }

  const SIZES = ['2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl'];
  $('#doc-sizes').innerHTML = SIZES.map((s) => `<div><code>.fs-${s}</code><span class="caption text-subtle" data-px="--font-size-${s}"></span><p class="fs-${s}">Hyperlisible</p></div>`).join('');

  const SPACE = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14'];
  $('#doc-spacing').innerHTML = SPACE.map((s) => `<div><code>--space-${s}</code><span class="text-muted" data-px="--space-${s}"></span><i style="width:var(--space-${s})"></i></div>`).join('');

  const TS = ['xs', 'sm', 'md', 'lg', 'xl'];
  $('#doc-size-table tbody').innerHTML = TS.map((t) => `<tr><td><code>.size-${t}</code></td>
    <td class="num" data-px="--control-${t}-height"></td><td class="num" data-px="--control-${t}-padding-x"></td><td class="num" data-px="--control-${t}-gap"></td>
    <td class="num" data-px="--control-${t}-font-size"></td><td class="num" data-px="--control-${t}-icon-size"></td>
    <td><div class="row" style="--gap: var(--space-03)"><button class="btn size-${t}">Bouton</button><input class="input size-${t}" placeholder="Champ" aria-label="Champ de taille ${t}" style="width: 120px"></div></td></tr>`).join('');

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
  for (const demo of $$('.doc-demo')) {
    const lines = demo.innerHTML.replace(/^\n+|\s+$/g, '').split('\n');
    const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length));
    const code = lines.map((l) => l.slice(indent)).join('\n');
    const d = document.createElement('details');
    d.className = 'doc-snippet';
    d.innerHTML = `<summary>Voir le code</summary><pre class="doc-code"><code>${esc(code)}</code></pre>`;
    demo.after(d);
  }
  $('#cb-indet').indeterminate = true;
  // Démo d'upload : ajoute les fichiers choisis avec une fausse progression
  const sizeTxt = (n) => (n > 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(n / 1e3)) + ' Ko');
  $('#demo-file').addEventListener('change', (e) => {
    for (const f of e.target.files) {
      const li = document.createElement('li');
      li.className = 'file-item';
      const ext = (f.name.split('.').pop() || '').slice(0, 4);
      li.innerHTML = `<span class="file-icon"></span><div class="file-body"><span class="file-name"></span><progress class="progress" value="0" max="100"></progress><span class="file-meta"></span></div><button class="btn btn-ghost btn-icon tone-neutral size-sm" aria-label="Retirer"><i class="icon ph-x" aria-hidden="true"></i></button>`;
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

  /* ---------- galerie d'icônes ---------- */
  fetch('icons/icons.json').then((r) => r.json()).then((list) => {
    const grid = $('#icon-grid'), count = $('#icon-count'), search = $('#icon-search');
    grid.innerHTML = list.map(([n]) => `<button class="doc-icell" data-n="${n}" title="${n}"><i class="icon ph-${n}" aria-hidden="true"></i><span>${n}</span></button>`).join('');
    const cells = [...grid.children];
    const filter = () => {
      const q = search.value.trim().toLowerCase();
      let k = 0;
      list.forEach(([n, tags], i) => {
        const on = !q || n.includes(q) || tags.includes(q);
        cells[i].hidden = !on;
        if (on) k++;
      });
      count.textContent = `${k} icône${k > 1 ? 's' : ''}`;
    };
    search.addEventListener('input', filter);
    filter();
    grid.addEventListener('click', async (e) => {
      const b = e.target.closest('.doc-icell');
      if (!b) return;
      const code = `<i class="icon ph-${b.dataset.n}" aria-hidden="true"></i>`;
      try { await navigator.clipboard.writeText(code); Socle.toast({ title: 'Copié', text: code, tone: 'success', duration: 2500 }); }
      catch { Socle.toast({ title: b.dataset.n, text: code, tone: 'neutral', duration: 6000 }); }
    });
  });

  /* ---------- pages : une section = une page, choisie par le hash ---------- */
  const pages = $$('.doc-main > .doc-section');
  const pageIds = new Set(pages.map((p) => p.id));
  const navLinks = $$('.doc-nav a[href^="#"]').filter((a) => pageIds.has(a.getAttribute('href').slice(1)));
  const order = navLinks.map((a) => a.getAttribute('href').slice(1));
  // groupe de chaque page (Fondations, Composants, Patterns, Ressources) d'après les intertitres du menu
  const groupOf = {};
  let group = '';
  for (const el of $('.doc-nav').children) {
    if (el.matches('.caption')) group = el.textContent.trim();
    else if (el.matches('a[href^="#"]')) groupOf[el.getAttribute('href').slice(1)] = group;
  }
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
      const kind = groupOf[sec.id] === 'Patterns' ? 'Pattern' : 'Composant';
      meta.innerHTML = `<span class="badge badge-pill">${kind}</span><span class="badge badge-pill tone-neutral">${cfg.js ? 'CSS + socle.js' : 'CSS seul'}</span>`;
      h.after(meta);
      const firstDemo = sec.querySelector('.doc-demo');
      if (firstDemo) {
        const t = document.createElement('h2'); t.className = 'h4 doc-sub'; t.textContent = 'Exemples';
        firstDemo.before(t);
      }
      const uh = document.createElement('h2'); uh.className = 'h4 doc-sub'; uh.textContent = 'Utilisation';
      const usage = document.createElement('div'); usage.className = 'doc-usage';
      usage.innerHTML = `<div class="doc-usage-col is-do"><h3><i class="icon ph-check-circle" aria-hidden="true"></i>À faire</h3><ul></ul></div>
        <div class="doc-usage-col is-dont"><h3><i class="icon ph-x-circle" aria-hidden="true"></i>À éviter</h3><ul></ul></div>`;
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
        return `<a class="card" href="#${id}"><span class="caption text-muted">${dir === 'prev' ? 'Précédent' : 'Suivant'}</span><strong>${dir === 'prev' ? '← ' : ''}${esc(label)}${dir === 'next' ? ' →' : ''}</strong></a>`;
      };
      pager.innerHTML = mk(order[k - 1], 'prev') + mk(order[k + 1], 'next');
      sec.append(pager);
    }
  }
  let current = null;
  function show(id) {
    if (!pageIds.has(id)) id = current || 'intro';
    if (id === current) return;
    const first = current === null;
    current = id;
    const sec = pages.find((p) => p.id === id);
    decorate(sec);
    pages.forEach((p) => (p.hidden = p !== sec));
    navLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === '#' + id));
    navLinks.find((a) => a.classList.contains('is-active'))?.scrollIntoView({ block: 'nearest' });
    const title = sec.querySelector('h1, h2')?.textContent.trim();
    document.title = id === 'intro' ? 'Socle — design system' : `${title} — Socle`;
    if (!first) scrollTo({ top: 0, behavior: 'instant' });
    Socle.refresh();
    requestAnimationFrame(renderValues);
  }
  // les liens factices des démos (href="#") ne changent pas de page
  document.addEventListener('click', (e) => { if (e.target.closest('.doc-main a[href="#"]')) e.preventDefault(); });
  addEventListener('hashchange', () => show(location.hash.slice(1)));
  // Lien d'évitement : focus sur le contenu sans passer par le routeur
  $('.skip-link').addEventListener('click', (e) => { e.preventDefault(); $('#contenu').focus(); });
  show(location.hash.slice(1));

  apply();
  document.fonts?.ready.then(renderValues);
})();
