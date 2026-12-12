// Exemples Socle : applique le thème réglé dans la doc (localStorage "socle-theme")
// et ajoute une petite barre pour passer d'un exemple à l'autre.
(() => {
  const root = document.documentElement;
  const PAIR = {
    mauve: ['tomato', 'red', 'ruby', 'crimson', 'pink', 'plum', 'purple', 'violet'],
    slate: ['iris', 'indigo', 'blue', 'sky', 'cyan'],
    sage: ['mint', 'teal', 'jade', 'green'],
    olive: ['grass', 'lime'],
    sand: ['yellow', 'amber', 'orange', 'brown', 'gold', 'bronze'],
  };
  const pairOf = (h) => Object.keys(PAIR).find((g) => PAIR[g].includes(h)) || 'gray';
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const read = () => { try { return JSON.parse(localStorage.getItem('socle-theme') || '{}'); } catch { return {}; } };

  function apply(s = read()) {
    const mode = s.mode || 'auto';
    root.dataset.theme = mode === 'auto' ? (dark.matches ? 'dark' : 'light') : mode;
    const accent = s.accent || 'indigo';
    root.dataset.accent = accent;
    if (accent === 'custom' && s.custom) {
      root.style.setProperty('--accent-custom', s.custom);
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(s.custom.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      root.style.setProperty('--accent-custom-contrast', 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? 'rgba(0, 0, 0, 0.9)' : '#fff');
    }
    root.dataset.neutral = s.neutralAuto === false ? s.neutral : accent === 'custom' ? 'gray' : pairOf(accent);
    root.dataset.iconWeight = s.icon || 'regular';
    root.style.setProperty('--theme-radius', s.radius ?? 1);
    root.style.setProperty('--theme-density', s.density ?? 1);
    root.style.fontSize = s.font && s.font !== 100 ? s.font + '%' : '';
    document.dispatchEvent(new CustomEvent('socle:theme'));
  }
  apply();
  dark.addEventListener('change', () => apply());
  addEventListener('storage', (e) => e.key === 'socle-theme' && apply());

  // Bascule clair/sombre rapide depuis la barre des exemples (enregistrée comme dans la doc)
  function toggleMode() {
    const s = read();
    s.mode = root.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('socle-theme', JSON.stringify(s));
    apply(s);
  }

  addEventListener('DOMContentLoaded', () => {
    const here = location.pathname.split('/').pop();
    const bar = document.createElement('nav');
    bar.className = 'ex-switcher';
    bar.setAttribute('aria-label', 'Exemples Socle');
    const links = [
      ['../index.html', 'ph-book-open', 'Doc'],
      ['dashboard.html', 'ph-chart-line-up', 'Dashboard'],
      ['incidents.html', 'ph-siren', 'Incidents'],
      ['vitrine.html', 'ph-storefront', 'Vitrine'],
    ];
    bar.innerHTML = links.map(([href, icon, label]) =>
      `<a href="${href}" ${href === here ? 'aria-current="page"' : ''} data-tooltip="${label}"><i class="icon ${icon}" aria-hidden="true"></i><span class="sr-only">${label}</span></a>`).join('') +
      '<span class="divider-vertical"></span><button type="button" data-tooltip="Clair / sombre" aria-label="Basculer clair ou sombre"><i class="icon ph-circle-half" aria-hidden="true"></i></button>';
    bar.querySelector('button').onclick = toggleMode;
    document.body.append(bar);
  });
})();
