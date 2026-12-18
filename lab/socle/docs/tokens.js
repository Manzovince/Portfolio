// Page « Design tokens » : graphe primitives → alias → sémantiques et tableau des chaînes,
// lus dans les fichiers DTCG et branchés en direct sur le thème (signature, gris, mode, rayons, densité).
// Pages composants : le même graphe, réduit aux tokens que le composant utilise (lus dans dist/socle.css).
(() => {
  const sec = document.getElementById('tokens');
  const root = document.documentElement;
  const $ = (s, el = sec || document) => el.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  const SUB = { fontFamily: 'family', fontSize: 'size', fontWeight: 'weight', lineHeight: 'line-height', letterSpacing: 'letter-spacing' };
  const cssOf = (id) => '--' + id.split('.').map(kebab).join('-');
  const refsIn = (v) => [...new Set([...JSON.stringify(v ?? '').matchAll(/\{([\w.-]+)\}/g)].map((m) => m[1]))];

  // Familles et groupes affichés (chemins DTCG)
  const FAMILIES = [
    { id: 'color', label: 'Couleurs', groups: [
      ['bg', 'Fonds', 'color.bg'], ['border', 'Bordures', 'color.border'], ['text', 'Texte', 'color.text'],
      ['signature', 'Signature', 'color.signature'], ['danger', 'Danger', 'color.danger'], ['success', 'Succès', 'color.success'],
      ['warning', 'Avertissement', 'color.warning'], ['info', 'Info', 'color.info'], ['neutralTone', 'Neutre', 'color.neutralTone'],
      ['shadow', 'Ombres', 'shadow']] },
    { id: 'radius', label: 'Rayons', groups: [['all', 'Rayons', 'radius']] },
    { id: 'space', label: 'Espacements', groups: [['inset', 'Marges internes', 'inset'], ['focus', 'Focus', 'focus']] },
    { id: 'control', label: 'Contrôles', groups: ['xs', 'sm', 'md', 'lg', 'xl'].map((s) => [s, s, `control.${s}`]) },
    { id: 'type', label: 'Typographie', groups: [['heading', 'Titres', 'typography.heading'],
      ['body', 'Texte', 'typography.body'], ['other', 'Légende, code, icônes', 'typography.caption|typography.code|icon']] },
  ];
  const DENSITY = /^(control\.\w+\.(height|paddingX|gap)|inset\.)/;
  const RADIUS = /^radius\.(xs|sm|md|lg|xl|2xl)$/;

  let sem = null, dark = null, core = null; // id → $value
  let fam = 'color', group = 'bg', query = '';

  function flatten(o, p = '', out = {}) {
    for (const [k, v] of Object.entries(o)) {
      if (k.startsWith('$')) continue;
      if (v && typeof v === 'object' && '$value' in v) out[p + k] = v.$value;
      else if (v && typeof v === 'object') flatten(v, p + k + '.', out);
    }
    return out;
  }
  async function load() {
    const base = new URL('tokens/', location.href);
    const j = (f) => fetch(new URL(f, base)).then((r) => r.json());
    const [c, b, d, p] = await Promise.all([j('semantic/color.json'), j('semantic/base.json'), j('semantic/color.dark.json'), j('primitives/core.json')]);
    sem = { ...flatten(c), ...flatten(b) };
    dark = flatten(d);
    core = flatten(p);
  }
  let loading = null;
  const ready = () => (loading ??= load());

  // Valeur DTCG du token selon le thème courant (alias accent/neutral rebranchés en direct)
  const theme = () => ({ mode: root.dataset.theme === 'dark' ? 'dark' : 'light', accent: root.dataset.accent || 'marine', neutral: root.dataset.neutral || 'slate' });
  function valueOf(id) {
    const t = theme();
    let m;
    if ((m = id.match(/^color\.accent\.(\d+)$/))) return t.accent === 'custom' ? '{accent.custom}' : `{color.${t.accent}.${m[1]}}`;
    if (id === 'color.accent.contrast') return t.accent === 'custom' ? '{accent.customContrast}' : sem[id];
    if ((m = id.match(/^color\.neutral\.(\d+)$/))) return `{color.${t.neutral}.${m[1]}}`;
    if (t.mode === 'dark' && id in dark) return dark[id];
    return sem[id];
  }
  const isSem = (id) => id in sem;
  const short = (id) => id.replace(/^color\./, '').replace(/^typography\./, '');

  // Valeur calculée affichée (hex, px…)
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
  const hex = (rgb) => {
    const m = rgb.match(/[\d.]+/g); if (!m) return rgb;
    const [r, g, b, a = 1] = m.map(Number);
    const h = '#' + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
    return a < 1 ? `${h} · ${Math.round(a * 100)} %` : h;
  };
  const kindOf = (id) => /^(color\.|accent\.)/.test(id) || /^color\./.test(id) ? 'color'
    : /^shadow\./.test(id) ? 'shadow' : /^typography\./.test(id) ? 'type'
    : /^(duration|zIndex|easing|ease|opacity)\./.test(id) ? 'raw'
    : /(family|weight|lineHeight|line-height)/i.test(id) || /letterSpacing/.test(id) ? 'raw' : 'length';
  function cssVar(id) {
    if (id === 'accent.custom') return '--accent-custom';
    if (id === 'accent.customContrast') return '--accent-custom-contrast';
    return cssOf(id);
  }
  function computed(id) {
    // la sonde doit être dans une section affichée pour que les longueurs soient calculées
    if (!probe.offsetParent) (document.querySelector('.doc-section:not([hidden])') || document.body).append(probe);
    const k = kindOf(id), v = cssVar(id);
    if (k === 'color') { probe.style.color = `var(${v})`; return hex(getComputedStyle(probe).color); }
    if (k === 'length') { probe.style.width = `var(${v})`; const w = getComputedStyle(probe).width; return /px$/.test(w) ? `${+parseFloat(w).toFixed(2)}px` : getComputedStyle(root).getPropertyValue(v).trim(); }
    if (k === 'type') { probe.style.width = `var(${v}-size)`; return `${+parseFloat(getComputedStyle(probe).width).toFixed(1)}px · ${getComputedStyle(root).getPropertyValue(v + '-weight').trim()}`; }
    if (k === 'shadow') return `${getComputedStyle(root).getPropertyValue(v).split(/,(?![^(]*\))/).length} couche(s)`;
    const raw = getComputedStyle(root).getPropertyValue(v).trim();
    return /family/.test(v) ? raw.split(',')[0].replace(/"/g, '') : raw;
  }
  const preview = (id) => {
    const k = kindOf(id), v = cssVar(id);
    if (k === 'color') return `<span class="tk-sw" style="background:var(${v})"></span>`;
    if (k === 'shadow') return `<span class="tk-sw tk-sw-shadow" style="box-shadow:var(${v})"></span>`;
    if (k === 'type') return `<span class="tk-sw tk-sw-type" style="font:var(${v}-weight) 15px/1 var(${v}-family)">Aa</span>`;
    return '';
  };
  const note = (id) => DENSITY.test(id) ? '× densité' : RADIUS.test(id) ? '× rayons' : '';

  // Chaîne complète d'un token sémantique, pour le tableau
  function chain(id, seen = new Set()) {
    if (seen.has(id)) return [];
    seen.add(id);
    const v = isSem(id) || /^color\.(accent|neutral)\./.test(id) ? valueOf(id) : null;
    if (v == null) return [];
    return refsIn(v).map((r) => ({ id: r, next: chain(r, seen) }));
  }
  const chainHTML = (nodes) => nodes.map((n) => `<code>${esc(short(n.id))}</code>${n.next.length ? ' → ' + (n.next.length > 1 ? '(' + chainHTML(n.next) + ')' : chainHTML(n.next)) : ''}`).join(' + ');

  // ---------- graphe ----------
  function idsOfGroup(f, g) {
    const pre = FAMILIES.find((x) => x.id === f).groups.find((x) => x[0] === g)[2].split('|');
    return Object.keys(sem).filter((id) => pre.some((p) => id === p || id.startsWith(p + '.')));
  }
  // right : sémantiques affichés ; comp : nom du composant (colonne de plus à droite) ;
  // direct : primitives ou alias que le composant lit sans passer par un sémantique
  function graphInto(g, right, comp = null, direct = []) {
    const mid = [], left = [], edges = [], inRight = new Set(right);
    const add = (arr, id) => { if (!arr.includes(id)) arr.push(id); };
    const edge = (a, b) => { if (!edges.some((e) => e[0] === a && e[1] === b)) edges.push([a, b]); };
    for (const id of right) for (const r of refsIn(valueOf(id))) {
      edge(r, id);
      if (inRight.has(r)) continue;
      if (isSem(r)) { add(mid, r); for (const p of refsIn(valueOf(r))) { edge(p, r); if (inRight.has(p)) continue; if (isSem(p)) add(mid, p); else add(left, p); } }
      else add(left, r);
    }
    // 3e niveau éventuel (ex. control.sm.radius → radius.md → radius.6)
    for (const id of [...mid]) for (const p of refsIn(valueOf(id))) { edge(p, id); if (!isSem(p)) add(left, p); }
    if (comp) { for (const id of right) edge(id, '@comp'); for (const id of direct) { add(left, id); edge(id, '@comp'); } }
    const num = (s) => { const m = s.match(/(\d+)$/); return m ? +m[1] : -1; };
    const sortP = (a, b) => a.replace(/\.?\d+$/, '').localeCompare(b.replace(/\.?\d+$/, '')) || num(a) - num(b);
    left.sort(sortP); mid.sort(sortP);
    const col = (ids, layer, title) => `<div class="tk-col" data-layer="${layer}"><p class="caption text-subtle">${title}</p><div class="tk-stack">${ids.map((id) => node(id)).join('')}</div></div>`;
    const cols = [left.length && col(left, 'prim', 'Primitives'), mid.length && col(mid, 'alias', 'Alias'), right.length && col(right, 'sem', 'Sémantiques'),
      comp && `<div class="tk-col" data-layer="comp"><p class="caption text-subtle">Composant</p><div class="tk-stack"><span class="tk-node tk-comp" data-id="@comp" tabindex="0"><span class="tk-name">${esc(comp)}</span><span class="tk-val">${right.length + direct.length} tokens</span></span></div></div>`].filter(Boolean);
    g.innerHTML = `<svg class="tk-lines" aria-hidden="true"></svg>${cols.join('')}`;
    g.classList.toggle('has-alias', !comp && mid.length > 0);
    if (comp) { g.style.gridTemplateColumns = `repeat(${cols.length - 1}, minmax(max-content, 1fr)) minmax(max-content, .6fr)`; g.style.minWidth = ''; }
    g._edges = edges;
    drawLines(g);
  }
  function node(id) {
    const n = note(id);
    return `<button type="button" class="tk-node" data-id="${esc(id)}" title="var(${esc(cssVar(id))}) = ${esc(computed(id))}">${preview(id)}<span class="tk-name">${esc(short(id))}</span><span class="tk-val">${esc(computed(id))}${n ? ` <em>${n}</em>` : ''}</span></button>`;
  }
  function drawLines(g) {
    const svg = $('.tk-lines', g);
    if (!svg || !g.offsetParent) return;
    const box = g.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    const at = (id) => g.querySelector(`.tk-node[data-id="${CSS.escape(id)}"]`);
    svg.innerHTML = g._edges.map(([a, b]) => {
      const A = at(a), B = at(b); if (!A || !B) return '';
      const ra = A.getBoundingClientRect(), rb = B.getBoundingClientRect();
      const x1 = ra.right - box.left, y1 = ra.top + ra.height / 2 - box.top, x2 = rb.left - box.left, y2 = rb.top + rb.height / 2 - box.top;
      const dx = (x2 - x1) / 2;
      return `<path data-a="${esc(a)}" data-b="${esc(b)}" d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}"/>`;
    }).join('');
    highlight(g, g._pinned);
  }
  function linked(g, id) {
    const edges = g._edges, set = new Set([id]);
    const up = (x) => edges.forEach(([a, b]) => { if (b === x && !set.has(a)) { set.add(a); up(a); } });
    const down = (x) => edges.forEach(([a, b]) => { if (a === x && !set.has(b)) { set.add(b); down(b); } });
    up(id); down(id);
    return set;
  }
  function highlight(g, id) {
    const set = id ? linked(g, id) : null;
    g.classList.toggle('is-focus', !!set);
    g.querySelectorAll('.tk-node').forEach((n) => { n.classList.toggle('is-on', !!set && set.has(n.dataset.id)); if (n.tagName === 'BUTTON') n.setAttribute('aria-pressed', String(n.dataset.id === g._pinned)); });
    g.querySelectorAll('.tk-lines path').forEach((p) => p.classList.toggle('is-on', !!set && set.has(p.dataset.a) && set.has(p.dataset.b)));
  }
  // survol, focus et clic (garde la chaîne affichée) ; redessine les liens si la taille change
  function bindGraph(g) {
    g.addEventListener('pointerover', (e) => { const n = e.target.closest('.tk-node'); if (n && !g._pinned) highlight(g, n.dataset.id); });
    g.addEventListener('pointerleave', () => { if (!g._pinned) highlight(g, null); });
    g.addEventListener('focusin', (e) => { const n = e.target.closest('.tk-node'); if (n && !g._pinned) highlight(g, n.dataset.id); });
    g.addEventListener('focusout', () => { if (!g._pinned) highlight(g, null); });
    g.addEventListener('click', (e) => { const n = e.target.closest('.tk-node'); if (!n) return; g._pinned = g._pinned === n.dataset.id ? null : n.dataset.id; highlight(g, g._pinned || n.dataset.id); });
    new ResizeObserver(() => drawLines(g)).observe(g);
  }
  const buildGraph = () => { const g = $('#tk-graph'); g._pinned = null; graphInto(g, idsOfGroup(fam, group)); };

  // ---------- tableau ----------
  function buildTable() {
    const f = FAMILIES.find((x) => x.id === fam);
    const q = query.trim().toLowerCase();
    const rows = f.groups.flatMap(([g]) => idsOfGroup(fam, g)).filter((id) => !q || id.toLowerCase().includes(q) || cssVar(id).includes(q));
    $('#tk-table tbody').innerHTML = rows.map((id) => `<tr>
      <td><button type="button" class="tk-copy" data-copy="var(${esc(cssVar(id))})" title="Copier var(${esc(cssVar(id))})">${preview(id)}<code>${esc(cssVar(id))}</code></button></td>
      <td class="tk-chain">${chainHTML(chain(id))}${note(id) ? ` <span class="text-subtle">${note(id)}</span>` : ''}</td>
      <td class="tk-num">${esc(computed(id))}</td></tr>`).join('') || `<tr><td colspan="3" class="text-muted">Aucun token ne correspond.</td></tr>`;
    $('#tk-count').textContent = `${rows.length} token${rows.length > 1 ? 's' : ''}`;
  }

  // ---------- contrôles ----------
  function themeLine() {
    const t = theme(), cs = getComputedStyle(root);
    const r = cs.getPropertyValue('--theme-radius').trim() || '1', d = cs.getPropertyValue('--theme-density').trim() || '1';
    $('#tk-theme').innerHTML = `Thème actuel : signature <strong>${t.accent === 'custom' ? 'personnalisée' : t.accent}</strong>, gris <strong>${t.neutral}</strong>, mode <strong>${t.mode === 'dark' ? 'sombre' : 'clair'}</strong>, rayons <strong>×${r}</strong>, densité <strong>×${d}</strong>.`;
  }
  function renderGroups() {
    const f = FAMILIES.find((x) => x.id === fam);
    const box = $('#tk-groups');
    box.hidden = f.groups.length < 2;
    box.innerHTML = f.groups.map(([g, label]) => `<label><input type="radio" name="tk-group" value="${g}"${g === group ? ' checked' : ''}>${esc(label)}</label>`).join('');
  }
  function render() {
    if (!sem) return;
    themeLine(); buildGraph(); buildTable();
  }

  let started = false;
  async function start() {
    if (started) return;
    started = true;
    sec.append(probe);
    $('#tk-fams').innerHTML = FAMILIES.map((f) => `<label><input type="radio" name="tk-fam" value="${f.id}"${f.id === fam ? ' checked' : ''}>${f.label}</label>`).join('');
    renderGroups();
    try { await ready(); } catch { $('#tk-graph').innerHTML = '<p class="text-muted">Les fichiers de tokens n\'ont pas pu être lus (page ouverte en file:// ?).</p>'; return; }
    render();
    sec.addEventListener('change', (e) => {
      if (e.target.name === 'tk-fam') { fam = e.target.value; group = FAMILIES.find((x) => x.id === fam).groups[0][0]; renderGroups(); render(); }
      else if (e.target.name === 'tk-group') { group = e.target.value; buildGraph(); }
    });
    $('#tk-search').addEventListener('input', (e) => { query = e.target.value; buildTable(); });
    bindGraph($('#tk-graph'));
    $('#tk-table').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-copy]'); if (!b) return;
      try { await navigator.clipboard.writeText(b.dataset.copy); window.Socle?.toast?.({ title: 'Copié', text: b.dataset.copy }); } catch {}
    });
    // le thème change (panneau) : on rebranche
    let raf = 0;
    new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (!sec.hidden) render(); else dirty = true; }); })
      .observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-accent', 'data-neutral', 'style'] });
  }
  let dirty = false;
  const check = () => { if (!sec.hidden) { if (!started) start(); else if (dirty) { dirty = false; render(); } } };
  if (sec) { new MutationObserver(check).observe(sec, { attributes: true, attributeFilter: ['hidden'] }); check(); }

  /* ---------- pages composants : tokens utilisés ---------- */
  // Préfixes de classes de chaque page ; une classe va à la page du plus long préfixe (.btn-group → button-group, .btn-soft → button)
  const COMP = {
    button: ['btn'], 'button-group': ['btn-group'], link: ['link'], 'nav-link': ['nav-link'], 'skip-link': ['skip-link', 'skip-links'],
    input: ['input'], textarea: ['input-count', 'textarea.input'], 'input-group': ['input-group', 'input-addon', 'input-clear'], 'input-number': ['input-number'],
    select: ['select'], combobox: ['combobox'], datepicker: ['datepicker'], timepicker: ['timepicker'], checkbox: ['checkbox', 'check'], radio: ['radio', 'radio-group'],
    'choice-card': ['choice-card', 'choice-group'], switch: ['switch'], segmented: ['segmented'], slider: ['slider'], upload: ['dropzone', 'file'],
    badge: ['badge'], avatar: ['avatar'], kbd: ['kbd'], 'code-block': ['code-block', 'code-line', 'tok'], card: ['card'], divider: ['divider'], alert: ['alert'], banner: ['banner'], classification: ['classification'],
    progress: ['progress', 'spinner'], skeleton: ['skeleton'], tooltip: ['[data-tooltip]'], tabs: ['tab', 'tabs'], accordion: ['accordion'],
    modal: ['modal'], drawer: ['drawer'], popover: ['popover'], toast: ['toast'], dropdown: ['dropdown', 'menu'], breadcrumb: ['breadcrumb'],
    pagination: ['pagination', 'page'], stepper: ['stepper', 'step'], timeline: ['timeline'], table: ['table', 'th-sort'], list: ['list'],
    field: ['field', 'hint', 'label'], empty: ['empty'], navbar: ['navbar'], sidebar: ['sidebar'],
    'data-table': ['data-table'], auth: ['auth'], footer: ['footer'], 'special-fields': ['otp', 'password', 'strength'],
    'error-summary': ['error-summary'], cookies: ['cookie-banner', 'cookie-list'], 'error-pages': ['error-page'],
  };
  const OWNER = new Map(); // préfixe de classe → page
  const EXTRA = []; // sélecteurs non-classe : [texte, page]
  for (const [page, list] of Object.entries(COMP)) for (const p of list) (/^[a-z][a-z0-9-]*$/.test(p) ? OWNER.set(p, page) : EXTRA.push([p, page]));
  const pageOfClass = (c) => { let best = null, n = 0; for (const [p, page] of OWNER) if ((c === p || c.startsWith(p + '-')) && p.length > n) { best = page; n = p.length; } return best; };
  let cssIndex = null;
  function indexCss() {
    const sheet = [...document.styleSheets].find((x) => x.href?.includes('dist/socle.css'));
    const rules = [], defs = new Map();
    const walk = (list) => { for (const r of list) {
      if (r instanceof CSSStyleRule) {
        const sel = r.selectorText, pages = new Set();
        for (const m of sel.matchAll(/\.([a-z][a-z0-9-]*)/g)) { const p = pageOfClass(m[1]); if (p) pages.add(p); }
        for (const [t, p] of EXTRA) if (sel.includes(t)) pages.add(p);
        rules.push({ sel, text: r.style.cssText, pages });
        for (const prop of r.style) if (prop.startsWith('--')) { if (!defs.has(prop)) defs.set(prop, []); defs.get(prop).push({ sel, pages, val: r.style.getPropertyValue(prop) }); }
      }
      if (r.cssRules) walk(r.cssRules);
    } };
    if (sheet) walk(sheet.cssRules);
    const byVar = new Map();
    for (const id of [...Object.keys(sem), ...Object.keys(core)]) byVar.set(cssVar(id), id);
    return { rules, defs, byVar };
  }
  const varToId = (v) => cssIndex.byVar.get(v) || (v.match(/^--color-([a-z]+)-(\d+|contrast)$/) ? v.slice(2).replace(/-/g, '.') : null);
  function compTokens(page) {
    cssIndex ??= indexCss();
    const used = new Set(), seen = new Set();
    // valeurs par défaut seulement : ton signature, taille md (les variantes .tone-* et .size-* sont ignorées)
    const variant = (sel) => /\.size-(xs|sm|lg|xl)\b/.test(sel) || (/\.tone-/.test(sel) && !/\.tone-signature/.test(sel));
    const keep = (sel) => sel.split(',').some((x) => !variant(x)); // au moins un sélecteur hors variante
    const visit = (v) => {
      if (seen.has(v)) return; seen.add(v);
      const id = varToId(v);
      if (id) { used.add(id); return; }
      for (const d of cssIndex.defs.get(v) || []) if (keep(d.sel) && (!d.pages.size || d.pages.has(page))) for (const m of d.val.matchAll(/var\((--[\w-]+)/g)) visit(m[1]);
    };
    for (const r of cssIndex.rules) if (r.pages.has(page) && keep(r.sel)) for (const m of r.text.matchAll(/var\((--[\w-]+)/g)) visit(m[1]);
    const order = Object.keys(sem);
    const right = [...used].filter(isSem).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return { right, direct: [...used].filter((id) => !isSem(id)) };
  }
  const mainClass = (page) => { const p = COMP[page][0]; return /^[a-z]/.test(p) ? '.' + p : p; };
  function compGraph(s) {
    let box = s.querySelector('.tk-comp-wrap');
    if (!box) {
      box = document.createElement('div');
      box.className = 'tk-comp-wrap';
      box.innerHTML = `<h2 class="h4 doc-sub">Design tokens utilisés</h2>
        <p class="text-sm text-muted">Les tokens que lit le CSS du composant, avec leur chaîne jusqu'aux primitives (ton signature, taille md). Survolez un token pour suivre ses liens ; détails sur la page <a href="#tokens">Design tokens</a>.</p>
        <div class="tk-graph-wrap tk-mini"><div class="tk-graph"></div></div>`;
      s.append(box);
      bindGraph(box.querySelector('.tk-graph'));
    }
    const g = box.querySelector('.tk-graph');
    const { right, direct } = compTokens(s.id);
    if (!right.length && !direct.length) { box.hidden = true; return; }
    graphInto(g, right, mainClass(s.id), direct);
  }
  // Pas de graphe sur les pages Modèles (assemblages) : seulement sur les composants
  const isPattern = (id) => !!document.querySelector(`details[data-key="patterns"] a[href="#${CSS.escape(id)}"]`);
  const shownComp = () => Object.keys(COMP).filter((id) => !isPattern(id)).map((id) => document.getElementById(id)).find((s) => s && !s.hidden);
  async function showComp() {
    const s = shownComp(); if (!s) return;
    try { await ready(); } catch { return; }
    compGraph(s);
  }
  for (const id of Object.keys(COMP)) { const s = document.getElementById(id); if (s) new MutationObserver(() => { if (!s.hidden) showComp(); }).observe(s, { attributes: true, attributeFilter: ['hidden'] }); }
  let craf = 0;
  new MutationObserver(() => { cancelAnimationFrame(craf); craf = requestAnimationFrame(() => { if (sem) showComp(); }); })
    .observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-accent', 'data-neutral', 'style'] });
  showComp();
})();
