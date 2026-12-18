/* Page « Design » : fichier de tokens pour Figma (plugin Tokens Studio, format W3C DTCG).
   Les couleurs sont lues dans la feuille socle.css elle-même, rendue dans un cadre caché pour chaque
   mode et chaque signature : le fichier correspond toujours exactement au site, sans étape de build.
   Le reste (espacements, rayons, typographie, ombres) vient de dist/tokens.resolved.json. */
(() => {
  const btn = document.getElementById('figma-download');
  if (!btn) return;
  const SIGS = [['marine', 'Marine'], ['terre', 'Terre'], ['air', 'Air'], ['transversal', 'Transversal']];
  const MODES = [['light', 'Clair'], ['dark', 'Sombre']];
  // rôles sémantiques uniquement (pas les 30 échelles Radix brutes)
  const GROUPS = ['neutral-tone', 'bg', 'border', 'text', 'accent', 'neutral', 'signature', 'danger', 'success', 'warning', 'info'];
  const WEIGHTS = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold' };
  const camel = (s) => s.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

  // n'importe quelle couleur CSS (oklab, color-mix résolu…) → #rrggbb ou #rrggbbaa
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const hex = (css) => {
    ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = css; ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return '#' + [r, g, b, ...(a < 255 ? [a] : [])].map((v) => v.toString(16).padStart(2, '0')).join('');
  };
  const px = (v) => {
    if (typeof v === 'number') return `${v}px`;
    const m = String(v).match(/^(-?[\d.]+)(px|rem)$/);
    return m ? `${+(Number(m[1]) * (m[2] === 'rem' ? 16 : 1)).toFixed(2)}px` : null;
  };
  const pct = (v) => {
    const m = String(v).match(/^(-?[\d.]+)(em)?$/);
    return m ? `${+(Number(m[1]) * 100).toFixed(2)}%` : null;
  };
  const put = (obj, path, tok) => {
    let o = obj;
    path.slice(0, -1).forEach((k) => (o = o[k] ??= {}));
    o[path[path.length - 1]] = tok;
  };

  // la feuille rendue avec un mode et une signature donnés
  const frame = (theme, accent) => new Promise((res, rej) => {
    const f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    f.style.cssText = 'position:absolute;width:10px;height:10px;left:-9999px;top:0;border:0;visibility:hidden';
    f.srcdoc = `<!doctype html><html data-theme="${theme}" data-accent="${accent}"><head><link rel="stylesheet" href="${new URL('dist/socle.css', location.href)}"></head><body><i id="p"></i></body></html>`;
    f.onload = () => res(f);
    f.onerror = rej;
    document.body.append(f);
  });
  const varNames = (doc) => {
    const names = new Set();
    const walk = (rules) => {
      for (const r of rules) {
        if (r.cssRules) walk(r.cssRules);
        if (r.style && /:root/.test(r.selectorText || '')) {
          for (const p of r.style) if (p.startsWith('--color-')) names.add(p);
        }
      }
    };
    for (const s of doc.styleSheets) { try { walk(s.cssRules); } catch { /* feuille inaccessible */ } }
    return [...names];
  };
  const tokenPath = (name) => {
    const rest = name.slice('--color-'.length);
    if (rest === 'white' || rest === 'black') return ['color', rest];
    const g = GROUPS.find((x) => rest.startsWith(x + '-'));
    if (!g) return null;
    const key = rest.slice(g.length + 1);
    if (g === 'accent' || g === 'neutral') { if (!/^(\d+|contrast)$/.test(key)) return null; } // échelle 1-12 + texte sur aplat
    return ['color', camel(g), camel(key)];
  };

  function baseSet(r) {
    const out = {};
    for (const [k, v] of Object.entries(r)) {
      const p = k.split('.');
      let tok = null;
      if (p[0] === 'typography') {
        tok = { $type: 'typography', $value: { fontFamily: [].concat(v.fontFamily)[0], fontWeight: WEIGHTS[v.fontWeight] || String(v.fontWeight), fontSize: px(v.fontSize), lineHeight: pct(v.lineHeight), letterSpacing: pct(v.letterSpacing ?? 0) } };
      } else if (k === 'font.family.sans' || k === 'font.family.mono') tok = { $type: 'fontFamilies', $value: [].concat(v)[0] };
      else if (p[0] === 'font' && p[1] === 'weight') tok = { $type: 'fontWeights', $value: WEIGHTS[v] || String(v) };
      else if (p[0] === 'font' && p[1] === 'size') tok = { $type: 'fontSizes', $value: px(v) };
      else if (p[0] === 'font' && p[1] === 'lineHeight') tok = { $type: 'lineHeights', $value: pct(v) };
      else if (p[0] === 'font' && p[1] === 'letterSpacing') tok = { $type: 'letterSpacing', $value: pct(v) };
      else if (p[0] === 'space' || p[0] === 'inset') tok = { $type: 'spacing', $value: px(v) };
      else if (p[0] === 'radius' && !/^\d+$/.test(p[1])) tok = { $type: 'borderRadius', $value: px(v) };
      else if (p[0] === 'size') tok = { $type: 'sizing', $value: px(v) };
      else if (p[0] === 'borderWidth') tok = { $type: 'borderWidth', $value: px(v) };
      else if (p[0] === 'control') {
        const t = { height: 'sizing', iconSize: 'sizing', paddingX: 'spacing', gap: 'spacing', fontSize: 'fontSizes', radius: 'borderRadius' }[p[2]];
        if (t) tok = { $type: t, $value: px(v) };
      }
      if (!tok || tok.$value == null || (tok.$type === 'typography' && !tok.$value.fontSize)) continue;
      put(out, p, tok);
    }
    return out;
  }
  const shadows = (r) => {
    const out = {};
    for (const n of ['sm', 'md', 'lg']) {
      const v = r[`shadow.${n}`];
      if (Array.isArray(v)) out[n] = { $type: 'boxShadow', $value: v.map((s) => ({ x: px(s.offsetX), y: px(s.offsetY), blur: px(s.blur), spread: px(s.spread), color: hex(s.color), type: 'dropShadow' })) };
    }
    return out;
  };

  async function build() {
    const resolved = await fetch('dist/tokens.resolved.json', { cache: 'no-cache' }).then((r) => r.json());
    const file = { 'Socle/Base': baseSet(resolved.light) };
    const themes = [];
    for (const [mode, modeName] of MODES) {
      for (const [sig, sigName] of SIGS) {
        const f = await frame(mode, sig);
        try {
          const doc = f.contentDocument, probe = doc.getElementById('p'), cs = f.contentWindow.getComputedStyle(probe);
          const set = {};
          for (const name of varNames(doc)) {
            const path = tokenPath(name);
            if (!path) continue;
            probe.style.color = `var(${name})`;
            put(set, path, { $type: 'color', $value: hex(cs.color) });
          }
          set.shadow = shadows(resolved[mode]);
          const setName = `Socle/${modeName}/${sigName}`;
          file[setName] = set;
          themes.push({ id: `${mode}-${sig}`, name: `${modeName} · ${sigName}`, selectedTokenSets: { 'Socle/Base': 'enabled', [setName]: 'enabled' } });
        } finally { f.remove(); }
      }
    }
    file.$themes = themes;
    file.$metadata = { tokenSetOrder: Object.keys(file).filter((k) => !k.startsWith('$')) };
    return file;
  }

  btn.addEventListener('click', async () => {
    const label = btn.querySelector('strong span'), was = label.textContent;
    btn.setAttribute('aria-busy', 'true'); label.textContent = 'Préparation…';
    try {
      const file = await build();
      const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'socle.tokens.json' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      window.Socle?.toast({ tone: 'success', title: 'Fichier prêt', text: 'socle.tokens.json est dans vos téléchargements.', duration: 3000 });
    } catch (e) {
      console.error(e);
      window.Socle?.toast({ tone: 'danger', title: 'Préparation impossible', text: 'Ouvrez la doc via un serveur (pas en file://) et réessayez.' });
    } finally { btn.removeAttribute('aria-busy'); label.textContent = was; }
  });
  window.SocleFigma = { build }; // pour vérifier le contenu depuis la console
})();
