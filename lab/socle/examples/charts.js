// Petits graphiques SVG pour les exemples Socle (aucune dépendance).
// Couleurs prises dans les tokens via des classes CSS (examples.css), donc elles suivent le thème.
// Règles suivies : traits fins, grille en filet, une seule échelle, légende dès 2 séries,
// étiquettes sélectives, infobulle au survol et au clavier, valeurs aussi disponibles en tableau.
window.Charts = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs = {}, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.append(n);
    return n;
  };

  /* ---------- infobulle partagée ---------- */
  let tip;
  function showTip(x, y, title, rows) {
    if (!tip) { tip = document.createElement('div'); tip.className = 'ch-tip'; tip.setAttribute('role', 'status'); document.body.append(tip); }
    tip.replaceChildren();
    const t = document.createElement('div'); t.className = 'ch-tip-title'; t.textContent = title; tip.append(t);
    for (const r of rows) {
      const row = document.createElement('div'); row.className = 'ch-tip-row';
      const key = document.createElement('i'); key.className = 'ch-key ' + (r.cls || ''); row.append(key);
      const v = document.createElement('strong'); v.textContent = r.value; row.append(v);
      const l = document.createElement('span'); l.textContent = r.label; row.append(l);
      tip.append(row);
    }
    tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.min(innerWidth - w - 8, Math.max(8, x + 14)) + 'px';
    tip.style.top = Math.max(8, y - h - 12) + 'px';
  }
  const hideTip = () => { if (tip) tip.hidden = true; };

  /* ---------- échelle « propre » ---------- */
  function niceTicks(max, count = 4) {
    const raw = max / count, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    const top = Math.ceil(max / step) * step;
    return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  }

  // Redessine quand la largeur change
  function responsive(el, draw) {
    let w = 0;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; draw(w); } });
    ro.observe(el);
    return () => draw(el.clientWidth);
  }

  /* ---------- sparkline (tuile de stat) ---------- */
  function sparkline(el, values) {
    return responsive(el, (W) => {
      el.replaceChildren();
      const H = 32, p = 4, max = Math.max(...values), min = Math.min(...values);
      const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true', class: 'ch' }, el);
      const x = (i) => p + (i * (W - 2 * p)) / (values.length - 1);
      const y = (v) => H - p - ((v - min) / (max - min || 1)) * (H - 2 * p);
      svg('polyline', { points: values.map((v, i) => `${x(i)},${y(v)}`).join(' '), class: 'ch-spark' }, s);
      const i = values.length - 1;
      svg('circle', { cx: x(i), cy: y(values[i]), r: 4, class: 'ch-dot ch-current' }, s);
    });
  }

  /* ---------- courbe : 1 série principale + 1 série de comparaison ---------- */
  function line(el, { labels, series, format, axisFormat, height = 260 }) {
    let state = { i: null };
    return responsive(el, (W) => {
      el.replaceChildren();
      const H = height, m = { t: 16, r: 56, b: 28, l: 48 };
      const iw = W - m.l - m.r, ih = H - m.t - m.b, n = labels.length;
      const ticks = niceTicks(Math.max(...series.flatMap((s) => s.values)));
      const top = ticks.at(-1);
      const x = (i) => m.l + (i * iw) / (n - 1);
      const y = (v) => m.t + ih - (v / top) * ih;
      const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'ch', role: 'img', tabindex: 0,
        'aria-label': `${series[0].name} : ${format(series[0].values.at(-1))} au dernier point. Flèches gauche et droite pour parcourir.` }, el);
      for (const t of ticks) {
        svg('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), class: t === 0 ? 'ch-axis' : 'ch-grid' }, s);
        svg('text', { x: m.l - 8, y: y(t) + 4, 'text-anchor': 'end', class: 'ch-label' }, s).textContent = axisFormat(t);
      }
      const every = Math.ceil(n / Math.max(2, Math.floor(iw / 80)));
      labels.forEach((l, i) => {
        if ((i % every && i !== n - 1) || (i !== n - 1 && n - 1 - i < every * 0.7)) return;
        svg('text', { x: x(i), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle', class: 'ch-label' }, s).textContent = l;
      });
      const pts = (vals) => vals.map((v, i) => `${x(i)},${y(v)}`).join(' ');
      // série principale : aplat léger + trait ; comparaison : trait seul, en retrait
      svg('polygon', { points: `${x(0)},${y(0)} ${pts(series[0].values)} ${x(n - 1)},${y(0)}`, class: 'ch-area ' + series[0].cls }, s);
      for (const se of [...series].reverse()) svg('polyline', { points: pts(se.values), class: 'ch-line ' + se.cls }, s);
      // étiquette de fin, série principale seulement
      const last = series[0].values.at(-1);
      svg('circle', { cx: x(n - 1), cy: y(last), r: 4, class: 'ch-dot ' + series[0].cls }, s);
      svg('text', { x: x(n - 1) + 8, y: y(last) + 4, class: 'ch-value' }, s).textContent = format(last);
      // réticule + infobulle
      const cross = svg('line', { y1: m.t, y2: m.t + ih, class: 'ch-cross', visibility: 'hidden' }, s);
      const dots = series.map((se) => svg('circle', { r: 4, class: 'ch-dot ' + se.cls, visibility: 'hidden' }, s));
      const focus = (i, cx, cy) => {
        state.i = i;
        cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
        series.forEach((se, k) => { dots[k].setAttribute('cx', x(i)); dots[k].setAttribute('cy', y(se.values[i])); dots[k].setAttribute('visibility', 'visible'); });
        const r = s.getBoundingClientRect();
        showTip(cx ?? r.left + x(i), cy ?? r.top + y(series[0].values[i]), labels[i], series.map((se) => ({ label: se.name, value: format(se.values[i]), cls: se.cls })));
      };
      const blur = () => { cross.setAttribute('visibility', 'hidden'); dots.forEach((d) => d.setAttribute('visibility', 'hidden')); hideTip(); };
      s.addEventListener('pointermove', (e) => {
        const r = s.getBoundingClientRect(), px = e.clientX - r.left;
        focus(Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / iw) * (n - 1)))), e.clientX, e.clientY);
      });
      s.addEventListener('pointerleave', blur);
      s.addEventListener('blur', blur);
      s.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        focus(Math.max(0, Math.min(n - 1, (state.i ?? n - 1) + (e.key === 'ArrowRight' ? 1 : -1))));
      });
    });
  }

  /* ---------- barres horizontales classées (une série) ---------- */
  function bars(el, rows, format) {
    el.replaceChildren();
    el.classList.add('ch-bars');
    const max = Math.max(...rows.map((r) => r.value)), total = rows.reduce((a, r) => a + r.value, 0);
    for (const r of rows) {
      const row = document.createElement('div'); row.className = 'ch-bar-row'; row.tabIndex = 0;
      const label = document.createElement('span'); label.className = 'ch-bar-label'; label.textContent = r.label;
      const track = document.createElement('span'); track.className = 'ch-bar-track';
      const bar = document.createElement('span'); bar.className = 'ch-bar'; bar.style.width = (r.value / max) * 100 + '%';
      const val = document.createElement('span'); val.className = 'ch-bar-value'; val.textContent = format(r.value);
      track.append(bar, val); row.append(label, track); el.append(row);
      const show = (e) => { const b = bar.getBoundingClientRect(); showTip(e?.clientX ?? b.right, e?.clientY ?? b.top, r.label, [{ label: `${Math.round((r.value / total) * 100)} % du total`, value: format(r.value), cls: 'ch-s1' }]); };
      row.addEventListener('pointermove', show); row.addEventListener('focus', () => show()); row.addEventListener('pointerleave', hideTip); row.addEventListener('blur', hideTip);
    }
  }

  /* ---------- barre segmentée haute (une totalité en parts) ---------- */
  function segbar(el, parts, format) {
    return responsive(el, () => {
      el.replaceChildren();
      el.classList.add('ch-seg');
      const total = parts.reduce((a, p) => a + p.value, 0);
      const bar = document.createElement('div'); bar.className = 'ch-seg-bar'; bar.setAttribute('role', 'img');
      bar.setAttribute('aria-label', parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)} %`).join(', '));
      const legend = document.createElement('div'); legend.className = 'ch-legend';
      for (const p of parts) {
        const share = Math.round((p.value / total) * 100);
        const b = document.createElement('div'); b.className = 'ch-seg-part ' + p.cls; b.style.flexGrow = p.value; b.tabIndex = 0;
        const t = document.createElement('span'); t.textContent = share + ' %'; b.append(t);
        bar.append(b);
        const show = (e) => { const r = b.getBoundingClientRect(); showTip(e?.clientX ?? r.left + r.width / 2, e?.clientY ?? r.top, p.label, [{ label: share + ' % du total', value: format(p.value), cls: p.cls }]); };
        b.addEventListener('pointermove', show); b.addEventListener('focus', () => show()); b.addEventListener('pointerleave', hideTip); b.addEventListener('blur', hideTip);
        const li = document.createElement('span'); li.className = 'ch-legend-item';
        const sw = document.createElement('i'); sw.className = 'ch-swatch ' + p.cls;
        li.append(sw, document.createTextNode(p.label)); legend.append(li);
      }
      el.append(bar, legend);
      // n'imprime la part que si elle tient dans son bloc
      requestAnimationFrame(() => bar.querySelectorAll('.ch-seg-part').forEach((b) => { const t = b.firstChild; t.hidden = t.offsetWidth + 16 > b.clientWidth; }));
    });
  }

  /* ---------- tableau de données (accès sans survol) ---------- */
  function table(el, head, rows) {
    const t = document.createElement('table'); t.className = 'table';
    const th = t.createTHead().insertRow();
    head.forEach((h, i) => { const c = document.createElement('th'); c.textContent = h; if (i) c.className = 'num'; th.append(c); });
    const tb = t.createTBody();
    for (const r of rows) { const tr = tb.insertRow(); r.forEach((v, i) => { const c = tr.insertCell(); c.textContent = v; if (i) c.className = 'num'; }); }
    el.replaceChildren(t);
  }

  return { sparkline, line, bars, segbar, table, hideTip };
})();
