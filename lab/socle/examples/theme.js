// Exemples Socle : applique le thème réglé dans la doc (localStorage "socle-theme")
// et ajoute une petite barre pour passer d'un exemple à l'autre.
(() => {
  const root = document.documentElement;
  const PAIR = {
    mauve: ['transversal', 'tomato', 'red', 'ruby', 'crimson', 'pink', 'plum', 'purple', 'violet'],
    slate: ['marine', 'air', 'iris', 'indigo', 'blue', 'sky', 'cyan'],
    sage: ['terre', 'mint', 'teal', 'jade', 'green'],
    olive: ['grass', 'lime'],
    sand: ['yellow', 'amber', 'orange', 'brown', 'gold', 'bronze'],
  };
  const pairOf = (h) => Object.keys(PAIR).find((g) => PAIR[g].includes(h)) || 'gray';
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const read = () => { try { return JSON.parse(localStorage.getItem('socle-theme') || '{}'); } catch { return {}; } };

  function apply(s = read()) {
    const mode = s.mode || 'auto';
    root.dataset.theme = mode === 'auto' ? (dark.matches ? 'dark' : 'light') : mode;
    const accent = s.accent || 'marine';
    root.dataset.accent = accent;
    if (accent === 'custom' && s.custom) {
      root.style.setProperty('--accent-custom', s.custom);
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(s.custom.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      root.style.setProperty('--accent-custom-contrast', 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? 'rgba(0, 0, 0, 0.9)' : '#fff');
    }
    root.dataset.neutral = s.neutralAuto === false ? s.neutral : accent === 'custom' ? 'gray' : pairOf(accent);
    root.dataset.iconWeight = s.icon || 'regular';
    root.style.setProperty('--theme-radius', s.radius ?? 1);
    if ((s.density ?? 1) >= 1.3) { root.dataset.density = 'terrain'; root.style.setProperty('--theme-density', 1); }
    else { delete root.dataset.density; root.style.setProperty('--theme-density', s.density ?? 1); }
    root.style.fontSize = s.font && s.font !== 100 ? s.font + '%' : '';
    document.dispatchEvent(new CustomEvent('socle:theme'));
  }
  apply();
  dark.addEventListener('change', () => apply());
  addEventListener('storage', (e) => e.key === 'socle-theme' && apply());

  // Panneau de réglages complet, partagé avec la doc (chargé à la demande de la page)
  function loadPanel() {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = '../docs/theme-panel.css';
    document.head.append(css);
    const js = document.createElement('script');
    js.src = '../docs/theme-panel.js';
    document.body.append(js);
  }

  addEventListener('DOMContentLoaded', () => {
    const here = location.pathname.split('/').pop();
    const bar = document.createElement('nav');
    bar.className = 'ex-switcher';
    bar.setAttribute('aria-label', 'Exemples Socle');
    const links = [
      ['../index.html', 'ti-book', 'Doc'],
      ['dashboard.html', 'ti-chart-line', 'Dashboard'],
      ['incidents.html', 'ti-alarm', 'Incidents'],
      ['vitrine.html', 'ti-building-store', 'Vitrine'],
    ];
    bar.innerHTML = links.map(([href, icon, label]) =>
      `<a href="${href}" ${href === here ? 'aria-current="page"' : ''} data-tooltip="${label}"><i class="icon ${icon}" aria-hidden="true"></i><span class="sr-only">${label}</span></a>`).join('') +
      '<span class="divider-vertical"></span><button type="button" data-tooltip="Thème" aria-label="Réglages du thème" data-theme-toggle aria-controls="theme-panel" aria-expanded="false"><i class="icon ti-palette" aria-hidden="true"></i></button>';
    document.body.append(bar);
    loadPanel();
  });
})();
