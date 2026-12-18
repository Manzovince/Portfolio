/* Socle — symboles militaires (sous-ensemble d'APP-6 / MIL-STD-2525), en SVG, sans dépendance.
   Optionnel : <script src="dist/milsym.js" defer></script> (après ou sans socle.js).

   HTML : <span class="milsym" data-affiliation="friend" data-dimension="land" data-icon="infantry" data-echelon="company"></span>
          attributs facultatifs : data-status="planned", data-hq, data-task-force, data-mono (sans couleur), data-size="48"
   JS :   Socle.milsym({ affiliation, dimension, icon, echelon, status, hq, taskForce, mono, size, label }) → chaîne SVG
          Socle.milsym.render(root?) redessine les .milsym (appelé au chargement et par Socle.refresh()).

   Couvre : 4 affiliations, 4 dimensions, statut présent / prévu, échelons de l'équipe à l'armée, poste de commandement,
   force opérationnelle, et les icônes d'armes les plus courantes. Ce n'est pas la norme complète (pas de code SIDC,
   pas de champs de texte) : pour tout le catalogue, voir la bibliothèque milsymbol (MIT). Tracés à faire relire. */
(() => {
  const AFF = {
    friend: { fill: '#80e0ff', label: 'ami' },
    hostile: { fill: '#ff8080', label: 'hostile' },
    neutral: { fill: '#aaffaa', label: 'neutre' },
    unknown: { fill: '#ffff80', label: 'inconnu' },
  };
  const DIM = { land: 'terrestre', air: 'aérien', sea: 'de surface', subsurface: 'sous-marin' };

  // Cadres dans un repère 200 × 200 (centre 100, 100). box = zone de l'icône ; top = haut du cadre (échelon) ;
  // staff = point d'où part la hampe du poste de commandement ; bottom = bas du cadre.
  const quatrefoil = 'M63,63 C63,20 137,20 137,63 C180,63 180,137 137,137 C137,180 63,180 63,137 C20,137 20,63 63,63 Z';
  const diamond = 'M100,28 L172,100 L100,172 L28,100 Z';
  const FRAMES = {
    land: {
      friend: { d: 'M25,50 H175 V150 H25 Z', box: [25, 50, 175, 150], top: 50, bottom: 150, staff: [25, 150] },
      hostile: { d: diamond, box: [55, 73, 145, 127], top: 28, bottom: 172, staff: [28, 100] },
      neutral: { d: 'M45,45 H155 V155 H45 Z', box: [45, 45, 155, 155], top: 45, bottom: 155, staff: [45, 155] },
      unknown: { d: quatrefoil, box: [55, 70, 145, 130], top: 31, bottom: 169, staff: [31, 100] },
    },
    sea: {
      friend: { d: 'M100,40 A60,60 0 1 1 99.99,40 Z', box: [50, 67, 150, 133], top: 40, bottom: 160, staff: [40, 100] },
      hostile: { d: diamond, box: [55, 73, 145, 127], top: 28, bottom: 172, staff: [28, 100] },
      neutral: { d: 'M45,45 H155 V155 H45 Z', box: [45, 45, 155, 155], top: 45, bottom: 155, staff: [45, 155] },
      unknown: { d: quatrefoil, box: [55, 70, 145, 130], top: 31, bottom: 169, staff: [31, 100] },
    },
    air: {
      friend: { d: 'M45,150 C45,50 85,30 100,30 C115,30 155,50 155,150', box: [60, 65, 140, 135], top: 30, bottom: 150, staff: [45, 150] },
      hostile: { d: 'M45,150 L45,70 L100,20 L155,70 L155,150', box: [60, 70, 140, 135], top: 20, bottom: 150, staff: [45, 150] },
      neutral: { d: 'M45,150 L45,30 L155,30 L155,150', box: [55, 50, 145, 140], top: 30, bottom: 150, staff: [45, 150] },
      unknown: { d: 'M65,150 C10,150 15,60 65,60 C65,10 135,10 135,60 C185,60 190,150 135,150', box: [55, 65, 145, 135], top: 22, bottom: 150, staff: [40, 150] },
    },
  };
  // Sous-marin : cadres aériens retournés (ouverts en haut)
  const flipY = (d) => d.replace(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g, (_, x, y) => `${x},${200 - y}`);
  FRAMES.subsurface = Object.fromEntries(Object.entries(FRAMES.air).map(([k, f]) => [k, {
    d: flipY(f.d), box: [f.box[0], 200 - f.box[3], f.box[2], 200 - f.box[1]],
    top: 200 - f.bottom, bottom: 200 - f.top, staff: [f.staff[0], 200 - f.staff[1]],
  }]));

  // Icônes d'armes : tracées dans la zone [x0, y0, x1, y1] du cadre
  const ICONS = {
    infantry: { label: 'infanterie', draw: ([x0, y0, x1, y1]) => `<path d="M${x0},${y0} L${x1},${y1} M${x0},${y1} L${x1},${y0}"/>` },
    armour: { label: 'blindés', draw: (b) => armour(b) },
    mechanized: { label: 'infanterie mécanisée', draw: (b) => ICONS.infantry.draw(b) + armour(b) },
    recon: { label: 'reconnaissance', draw: ([x0, y0, x1, y1]) => `<path d="M${x0},${y1} L${x1},${y0}"/>` },
    artillery: { label: 'artillerie', draw: (b) => { const [cx, cy, , h] = mid(b); return `<circle cx="${cx}" cy="${cy}" r="${h * 0.13}" fill="currentColor"/>`; } },
    engineer: { label: 'génie', draw: (b) => { const [cx, cy, w, h] = mid(b); const a = w * 0.25, v = h * 0.14;
      return `<path d="M${cx - a},${cy + v} V${cy - v} H${cx + a} V${cy + v} M${cx},${cy - v} V${cy + v}"/>`; } },
    'air-defense': { label: 'défense sol-air', draw: ([x0, y0, x1, y1]) => { const w = x1 - x0, h = y1 - y0;
      return `<path d="M${x0 + w * 0.12},${y1} C${x0 + w * 0.12},${y1 - h * 0.45} ${x1 - w * 0.12},${y1 - h * 0.45} ${x1 - w * 0.12},${y1}"/>`; } },
    medical: { label: 'santé', draw: ([x0, y0, x1, y1]) => { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      return `<path d="M${cx},${y0} V${y1} M${x0},${cy} H${x1}"/>`; } },
    signal: { label: 'transmissions', draw: ([x0, y0, x1, y1]) => { const [cx, cy, w, h] = mid([x0, y0, x1, y1]);
      return `<path d="M${x0},${y0} L${cx + w * 0.1},${cy + h * 0.18} L${cx - w * 0.1},${cy - h * 0.18} L${x1},${y1}"/>`; } },
    supply: { label: 'soutien logistique', draw: ([x0, y0, x1, y1]) => { const y = y1 - (y1 - y0) * 0.25; return `<path d="M${x0},${y} H${x1}"/>`; } },
    'rotary-wing': { label: 'aviation légère (voilure tournante)', draw: (b) => { const [cx, cy, w, h] = mid(b); const a = w * 0.3, v = h * 0.22;
      return `<path d="M${cx - a},${cy - v} L${cx + a},${cy + v} V${cy - v} L${cx - a},${cy + v} Z"/>`; } },
    'fixed-wing': { label: 'aéronef (voilure fixe)', draw: (b) => { const [cx, cy, w, h] = mid(b);
      return `<path d="M${cx - w * 0.32},${cy} H${cx + w * 0.32} M${cx - w * 0.06},${cy - h * 0.3} V${cy + h * 0.3} M${cx - w * 0.16},${cy + h * 0.22} H${cx + w * 0.04}" />`; } },
    combatant: { label: 'bâtiment de combat', draw: (b) => { const [cx, cy, w, h] = mid(b);
      return `<path d="M${cx - w * 0.32},${cy - h * 0.05} H${cx + w * 0.32} L${cx + w * 0.22},${cy + h * 0.25} H${cx - w * 0.22} Z M${cx - w * 0.08},${cy - h * 0.05} V${cy - h * 0.25} H${cx + w * 0.1} V${cy - h * 0.05}"/>`; } },
    none: { label: '', draw: () => '' },
  };
  function mid([x0, y0, x1, y1]) { return [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0]; }
  function armour(b) { const [cx, cy, w, h] = mid(b); const a = w * 0.28, v = h * 0.2;
    return `<rect x="${cx - a}" y="${cy - v}" width="${2 * a}" height="${2 * v}" rx="${v}"/>`; }

  // Échelons (au-dessus du cadre) : n points, n barres ou n croix
  const ECHELONS = {
    team: { label: 'équipe', kind: 'team' },
    squad: { label: 'groupe', kind: 'dot', n: 1 },
    section: { label: 'section (OTAN, ••)', kind: 'dot', n: 2 },
    platoon: { label: 'section, peloton', kind: 'dot', n: 3 },
    company: { label: 'compagnie, escadron, batterie', kind: 'bar', n: 1 },
    battalion: { label: 'bataillon, régiment français', kind: 'bar', n: 2 },
    regiment: { label: 'régiment (OTAN), groupement', kind: 'bar', n: 3 },
    brigade: { label: 'brigade', kind: 'x', n: 1 },
    division: { label: 'division', kind: 'x', n: 2 },
    corps: { label: "corps d'armée", kind: 'x', n: 3 },
    army: { label: 'armée', kind: 'x', n: 4 },
  };
  function echelon(e, top) {
    const y = top - 22; // centre vertical du signe
    if (e.kind === 'team') return `<circle cx="100" cy="${y}" r="9" fill="none"/><path d="M88,${y + 12} L112,${y - 12}"/>`;
    const step = e.kind === 'dot' ? 20 : e.kind === 'bar' ? 14 : 26;
    const xs = Array.from({ length: e.n }, (_, i) => 100 + (i - (e.n - 1) / 2) * step);
    if (e.kind === 'dot') return xs.map((x) => `<circle cx="${x}" cy="${y}" r="7" fill="currentColor" stroke="none"/>`).join('');
    if (e.kind === 'bar') return `<path d="${xs.map((x) => `M${x},${y - 13} V${y + 13}`).join(' ')}"/>`;
    return `<path d="${xs.map((x) => `M${x - 10},${y - 12} L${x + 10},${y + 12} M${x - 10},${y + 12} L${x + 10},${y - 12}`).join(' ')}"/>`;
  }
  const width = (e) => (e.kind === 'team' ? 24 : e.kind === 'dot' ? (e.n - 1) * 20 + 14 : e.kind === 'bar' ? (e.n - 1) * 14 + 4 : (e.n - 1) * 26 + 20);

  function milsym(o = {}) {
    const aff = AFF[o.affiliation] ? o.affiliation : 'friend';
    const dim = FRAMES[o.dimension] ? o.dimension : 'land';
    const f = FRAMES[dim][aff], icon = ICONS[o.icon] || ICONS.none, ech = ECHELONS[o.echelon];
    const planned = o.status === 'planned';
    let top = f.top, bottom = f.bottom, left = 20, right = 180;
    // cadre et icône en noir sur leur fond clair ; sans couleur (mono), et pour ce qui est hors du cadre
    // (échelon, hampe du PC), la couleur du texte : lisible en mode sombre comme en clair
    const ink = o.mono ? '' : ' color="#000"';
    let body = `<g${ink}><path d="${f.d}" fill="${o.mono ? 'none' : AFF[aff].fill}"${planned ? ' stroke-dasharray="10 8"' : ''}/>`;
    body += `<g fill="none">${icon.draw(f.box)}</g></g>`;
    if (ech) { body += echelon(ech, f.top); top = f.top - 40; }
    if (o.taskForce && ech) { const w = width(ech) / 2 + 12, y = f.top - 44; body += `<path d="M${100 - w},${f.top} V${y} H${100 + w} V${f.top}" fill="none"/>`; top = y - 4; }
    if (o.hq) { const [sx, sy] = f.staff; body += `<path d="M${sx},${sy} V${bottom + 50}"/>`; bottom += 52; left = Math.min(left, sx - 4); }
    const label = o.label || [
      icon.label ? `${icon.label[0].toUpperCase()}${icon.label.slice(1)}` : 'Unité', AFF[aff].label, DIM[dim],
      ech && ech.label.split(',')[0].replace(/ \(.*\)/, ''), o.hq && 'poste de commandement', o.taskForce && 'force opérationnelle', planned && 'prévu',
    ].filter(Boolean).join(', ');
    const vw = right - left, vh = bottom + 6 - top, k = (o.size || 48) / 100;
    return `<svg class="milsym-svg" xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top - 4} ${vw} ${vh}" width="${Math.round(vw * k)}" height="${Math.round(vh * k)}" role="img" aria-label="${label.replace(/"/g, '&quot;')}" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
  }

  function render(root = document) {
    for (const el of root.querySelectorAll('.milsym')) {
      const d = el.dataset;
      el.innerHTML = milsym({ affiliation: d.affiliation, dimension: d.dimension, icon: d.icon, echelon: d.echelon, status: d.status,
        hq: 'hq' in d, taskForce: 'taskForce' in d, mono: 'mono' in d, size: +d.size || undefined, label: el.getAttribute('aria-label') || undefined });
      el.removeAttribute('aria-label');
    }
  }
  milsym.render = render;
  milsym.AFFILIATIONS = Object.fromEntries(Object.entries(AFF).map(([k, v]) => [k, v.label]));
  milsym.DIMENSIONS = { ...DIM };
  milsym.ICONS = Object.fromEntries(Object.entries(ICONS).filter(([k]) => k !== 'none').map(([k, v]) => [k, v.label]));
  milsym.ECHELONS = Object.fromEntries(Object.entries(ECHELONS).map(([k, v]) => [k, v.label]));

  window.Socle = window.Socle || {};
  window.Socle.milsym = milsym;
  // Socle.refresh() (socle.js) redessine aussi les symboles
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => render());
  else render();
})();
