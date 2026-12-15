// Traduction de la doc (français par défaut). En anglais, chaque élément qui contient du texte est
// traduit d'un bloc : ses éléments enfants deviennent des repères {0}, {1}… et sont réutilisés tels
// quels (écouteurs et références conservés). Le dictionnaire (docs/i18n-en.js) n'est chargé qu'en anglais ;
// les contenus ajoutés ensuite (builder, toasts, panneau) sont traduits à la volée.
(() => {
  const KEY = 'socle-doc-lang';
  const SKIP = 'script, style, pre, code, kbd, textarea, svg .icon, [translate="no"], [data-cat]';
  const ATTRS = ['aria-label', 'placeholder', 'title', 'alt', 'data-tooltip'];
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  const wordy = (s) => /\p{L}{2}/u.test(s);
  let lang = 'fr';
  try { if (localStorage.getItem(KEY) === 'en') lang = 'en'; } catch {}

  // Parcourt node et appelle fn(type, élément, clé, attribut?) pour chaque texte traduisible
  function walk(node, fn) {
    if (node.nodeType !== 1 || node.matches(SKIP)) return;
    for (const a of ATTRS) {
      const v = node.getAttribute(a);
      if (v && wordy(v)) fn('attr', node, norm(v), a);
    }
    if (node.tagName === 'OPTION' || node.tagName === 'TITLE') { const k = norm(node.textContent); if (wordy(k)) fn('text', node, k); return; }
    let hasText = false;
    for (const c of node.childNodes) if (c.nodeType === 3 && wordy(c.data)) { hasText = true; break; }
    if (hasText) {
      let i = 0;
      const k = norm([...node.childNodes].map((c) => (c.nodeType === 3 ? c.data : c.nodeType === 1 ? `{${i++}}` : '')).join(''));
      fn('block', node, k);
    }
    for (const c of node.children) walk(c, fn);
  }
  const keys = (root = document.body) => {
    const out = new Set();
    walk(root, (t, el, k) => out.add(k));
    return [...out];
  };

  let dict = null, rules = [];
  const tr = (k) => {
    if (dict[k] !== undefined) return dict[k];
    for (const [re, rep] of rules) if (re.test(k)) return k.replace(re, rep);
    return null;
  };
  function apply(root) {
    walk(root, (type, el, k, attr) => {
      const t = tr(k);
      if (t == null) return;
      if (type === 'attr') el.setAttribute(attr, t);
      else if (type === 'text') el.textContent = t;
      else {
        const kids = [...el.children];
        const lead = /^\s/.test(el.firstChild?.data || '') ? ' ' : '';
        const parts = t.split(/\{(\d+)\}/);
        const nodes = parts.map((p, i) => (i % 2 ? kids[+p] : document.createTextNode(i === 0 ? lead + p : p))).filter(Boolean);
        // les enfants non repris (ne devrait pas arriver) restent en fin de bloc
        for (const c of kids) if (!nodes.includes(c)) nodes.push(c);
        el.replaceChildren(...nodes);
      }
    });
  }

  let obs = null;
  function start() {
    document.documentElement.lang = 'en';
    apply(document.body);
    const t = document.querySelector('title'); if (t) apply(t);
    obs = new MutationObserver((list) => {
      const roots = new Set();
      for (const m of list) {
        const el = m.type === 'characterData' ? m.target.parentElement : m.target;
        if (el) roots.add(el);
      }
      for (const el of roots) if (el.isConnected) apply(el);
      obs.takeRecords();
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  const base = document.currentScript?.src;

  function set(l) {
    try { localStorage.setItem(KEY, l); } catch {}
    if (l === lang && (l === 'fr' || obs)) return;
    if (l === 'fr') { location.reload(); return; } // retour au français : la page d'origine
    lang = l;
    const s = document.createElement('script');
    const u = new URL('i18n-en.js', base); u.search = new URL(base).search; // même ?v= que i18n.js
    s.src = u.href;
    const go = () => { dict = window.SOCLE_I18N_EN.dict; rules = window.SOCLE_I18N_EN.rules || []; start(); document.dispatchEvent(new CustomEvent('socle:lang', { detail: 'en' })); };
    if (window.SOCLE_I18N_EN) go(); else { s.onload = go; document.head.append(s); }
  }

  window.DocI18n = { get lang() { return lang; }, set, keys, walk };
  const boot = () => { if (lang === 'en') { lang = 'fr'; set('en'); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
