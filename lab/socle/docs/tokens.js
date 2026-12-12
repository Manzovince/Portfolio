// Page « Design tokens » : graphe primitives → alias → sémantiques et tableau des chaînes,
// lus dans les fichiers DTCG et branchés en direct sur le thème (marque, gris, mode, rayons, densité).
(() => {
  const sec = document.getElementById('tokens');
  if (!sec) return;
  const root = document.documentElement;
  const $ = (s, el = sec) => el.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  const SUB = { fontFamily: 'family', fontSize: 'size', fontWeight: 'weight', lineHeight: 'line-height', letterSpacing: 'letter-spacing' };
  const cssOf = (id) => '--' + id.split('.').map(kebab).join('-');
  const refsIn = (v) => [...new Set([...JSON.stringify(v ?? '').matchAll(/\{([\w.-]+)\}/g)].map((m) => m[1]))];

  // Familles et groupes affichés (chemins DTCG)
  const FAMILIES = [
    { id: 'color', label: 'Couleurs', groups: [
      ['bg', 'Fonds', 'color.bg'], ['border', 'Bordures', 'color.border'], ['text', 'Texte', 'color.text'],
      ['brand', 'Marque', 'color.brand'], ['danger', 'Danger', 'color.danger'], ['success', 'Succès', 'color.success'],
      ['warning', 'Avertissement', 'color.warning'], ['info', 'Info', 'color.info'], ['neutralTone', 'Neutre', 'color.neutralTone'],
      ['shadow', 'Ombres', 'shadow']] },
    { id: 'radius', label: 'Rayons', groups: [['all', 'Rayons', 'radius']] },
    { id: 'space', label: 'Espacements', groups: [['inset', 'Marges internes', 'inset'], ['focus', 'Focus', 'focus']] },
    { id: 'control', label: 'Contrôles', groups: ['xs', 'sm', 'md', 'lg', 'xl'].map((s) => [s, s, `control.${s}`]) },
    { id: 'type', label: 'Typographie', groups: [['display', 'Display', 'typography.display'], ['heading', 'Titres', 'typography.heading'],
      ['body', 'Texte', 'typography.body'], ['other', 'Légende, code, icônes', 'typography.caption|typography.code|icon']] },
  ];
  const DENSITY = /^(control\.\w+\.(height|paddingX|gap)|inset\.)/;
  const RADIUS = /^radius\.(xs|sm|md|lg|xl|2xl)$/;

  let sem = null, dark = null; // id → $value
  let fam = 'color', group = 'bg', query = '', pinned = null;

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
    const [c, b, d] = await Promise.all([j('semantic/color.json'), j('semantic/base.json'), j('semantic/color.dark.json')]);
    sem = { ...flatten(c), ...flatten(b) };
    dark = flatten(d);
  }

  // Valeur DTCG du token selon le thème courant (alias accent/neutral rebranchés en direct)
  const theme = () => ({ mode: root.dataset.theme === 'dark' ? 'dark' : 'light', accent: root.dataset.accent || 'indigo', neutral: root.dataset.neutral || 'slate' });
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
    : /(family|weight|lineHeight|line-height)/i.test(id) || /letterSpacing/.test(id) ? 'raw' : 'length';
  function cssVar(id) {
    if (id === 'accent.custom') return '--accent-custom';
    if (id === 'accent.customContrast') return '--accent-custom-contrast';
    return cssOf(id);
  }
  function computed(id) {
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
  function buildGraph() {
    const right = idsOfGroup(fam, group);
    const mid = [], left = [], edges = [];
    const add = (arr, id) => { if (!arr.includes(id)) arr.push(id); };
    for (const id of right) for (const r of refsIn(valueOf(id))) {
      edges.push([r, id]);
      if (isSem(r)) { add(mid, r); for (const p of refsIn(valueOf(r))) { edges.push([p, r]); if (isSem(p)) { add(mid, p); } else add(left, p); } }
      else add(left, r);
    }
    // 3e niveau éventuel (ex. control.sm.radius → radius.md → radius.6)
    for (const id of [...mid]) for (const p of refsIn(valueOf(id))) { if (!edges.some((e) => e[0] === p && e[1] === id)) edges.push([p, id]); if (!isSem(p)) add(left, p); }
    const num = (s) => { const m = s.match(/(\d+)$/); return m ? +m[1] : -1; };
    const sortP = (a, b) => a.replace(/\.?\d+$/, '').localeCompare(b.replace(/\.?\d+$/, '')) || num(a) - num(b);
    left.sort(sortP); mid.sort(sortP);
    const col = (ids, layer, title) => `<div class="tk-col" data-layer="${layer}"><p class="caption text-subtle">${title}</p><div class="tk-stack">${ids.map((id) => node(id)).join('')}</div></div>`;
    const g = $('#tk-graph');
    g.innerHTML = `<svg class="tk-lines" aria-hidden="true"></svg>${col(left, 'prim', 'Primitives')}${mid.length ? col(mid, 'alias', 'Alias') : ''}${col(right, 'sem', 'Sémantiques')}`;
    g.classList.toggle('has-alias', mid.length > 0);
    g._edges = edges;
    drawLines();
  }
  function node(id) {
    const n = note(id);
    return `<button type="button" class="tk-node" data-id="${esc(id)}" title="var(${esc(cssVar(id))})">${preview(id)}<span class="tk-name">${esc(short(id))}</span><span class="tk-val">${esc(computed(id))}${n ? ` <em>${n}</em>` : ''}</span></button>`;
  }
  function drawLines() {
    const g = $('#tk-graph'), svg = $('.tk-lines', g);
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
    highlight(pinned);
  }
  function linked(id) {
    const edges = $('#tk-graph')._edges, set = new Set([id]);
    const up = (x) => edges.forEach(([a, b]) => { if (b === x && !set.has(a)) { set.add(a); up(a); } });
    const down = (x) => edges.forEach(([a, b]) => { if (a === x && !set.has(b)) { set.add(b); down(b); } });
    up(id); down(id);
    return set;
  }
  function highlight(id) {
    const g = $('#tk-graph');
    const set = id ? linked(id) : null;
    g.classList.toggle('is-focus', !!set);
    g.querySelectorAll('.tk-node').forEach((n) => { n.classList.toggle('is-on', !!set && set.has(n.dataset.id)); n.setAttribute('aria-pressed', String(n.dataset.id === pinned)); });
    g.querySelectorAll('.tk-lines path').forEach((p) => p.classList.toggle('is-on', !!set && set.has(p.dataset.a) && set.has(p.dataset.b)));
  }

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
    $('#tk-theme').innerHTML = `Thème actuel : marque <strong>${t.accent === 'custom' ? 'personnalisée' : t.accent}</strong>, gris <strong>${t.neutral}</strong>, mode <strong>${t.mode === 'dark' ? 'sombre' : 'clair'}</strong>, rayons <strong>×${r}</strong>, densité <strong>×${d}</strong>.`;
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
    try { await load(); } catch { $('#tk-graph').innerHTML = '<p class="text-muted">Les fichiers de tokens n\'ont pas pu être lus (page ouverte en file:// ?).</p>'; return; }
    render();
    sec.addEventListener('change', (e) => {
      if (e.target.name === 'tk-fam') { fam = e.target.value; group = FAMILIES.find((x) => x.id === fam).groups[0][0]; pinned = null; renderGroups(); render(); }
      else if (e.target.name === 'tk-group') { group = e.target.value; pinned = null; buildGraph(); }
    });
    $('#tk-search').addEventListener('input', (e) => { query = e.target.value; buildTable(); });
    const g = $('#tk-graph');
    g.addEventListener('pointerover', (e) => { const n = e.target.closest('.tk-node'); if (n && !pinned) highlight(n.dataset.id); });
    g.addEventListener('pointerleave', () => { if (!pinned) highlight(null); });
    g.addEventListener('focusin', (e) => { const n = e.target.closest('.tk-node'); if (n && !pinned) highlight(n.dataset.id); });
    g.addEventListener('focusout', () => { if (!pinned) highlight(null); });
    g.addEventListener('click', (e) => { const n = e.target.closest('.tk-node'); if (!n) return; pinned = pinned === n.dataset.id ? null : n.dataset.id; highlight(pinned || n.dataset.id); });
    $('#tk-table').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-copy]'); if (!b) return;
      try { await navigator.clipboard.writeText(b.dataset.copy); window.Socle?.toast?.({ title: 'Copié', text: b.dataset.copy }); } catch {}
    });
    // le thème change (panneau) : on rebranche
    let raf = 0;
    new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (!sec.hidden) render(); else dirty = true; }); })
      .observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-accent', 'data-neutral', 'style'] });
    new ResizeObserver(() => drawLines()).observe($('#tk-graph'));
  }
  let dirty = false;
  const check = () => { if (!sec.hidden) { if (!started) start(); else if (dirty) { dirty = false; render(); } } };
  new MutationObserver(check).observe(sec, { attributes: true, attributeFilter: ['hidden'] });
  check();
})();
