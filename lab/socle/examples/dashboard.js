// Dashboard d'exemple : situation logistique d'un groupement de soutien fictif.
// Données inventées, filtres qui pilotent toute la page.
(() => {
  const $ = (s) => document.querySelector(s);
  const num = (v, d = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const tons = (v) => num(v, v < 100 ? 1 : 0) + ' t';
  const int = (v) => num(Math.round(v));

  // Générateur pseudo-aléatoire stable (mêmes chiffres à chaque chargement)
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const DAYS = 180;
  // Tonnes livrées par jour : creux le week-end, hausse progressive (montée en puissance d'exercice)
  const base = Array.from({ length: DAYS }, (_, i) => {
    const week = [1.1, 1.15, 1.2, 1.1, 1, 0.55, 0.45][i % 7];
    return (11 + i * 0.045) * week * (0.85 + rnd() * 0.3);
  });
  const SHARE = { all: 1, a: 0.36, b: 0.4, c: 0.24 };
  const today = new Date(2026, 11, 11);
  const dayLabel = (offset) => new Date(today - offset * 864e5).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

  const REQUESTS = [
    ['DR-0831', 'Compagnie Alpha', 'todo', 'Il y a 5 min', 4.2],
    ['DR-0830', 'Escadron Charlie', 'todo', 'Il y a 18 min', 12.8],
    ['DR-0829', 'Compagnie Bravo', 'done', 'Il y a 42 min', 6.5],
    ['DR-0828', 'Compagnie Alpha', 'blocked', 'Il y a 1 h', 18],
    ['DR-0827', 'Compagnie Bravo', 'done', 'Il y a 2 h', 3.1],
    ['DR-0826', 'Escadron Charlie', 'todo', 'Il y a 3 h', 0.8],
    ['DR-0825', 'Compagnie Alpha', 'done', 'Hier', 9.4],
    ['DR-0824', 'Compagnie Bravo', 'todo', 'Hier', 5.6],
  ];
  const STATUS = {
    todo: ['À traiter', 'tone-warning', 'ti-clock'],
    done: ['Livrée', 'tone-success', 'ti-check'],
    blocked: ['Bloquée', 'tone-danger', 'ti-alert-triangle'],
  };

  function render() {
    const n = +document.querySelector('[name=period]:checked').value;
    const k = SHARE[$('#unit').value];
    const cur = base.slice(DAYS - n).map((v) => v * k);
    const prev = base.slice(DAYS - 2 * n, DAYS - n).map((v) => v * k * 0.97);
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const total = sum(cur), totalPrev = sum(prev);
    const pct = (a, b) => ((a - b) / b) * 100;
    const fmtPct = (p) => (p > 0 ? '+' : '') + num(p, 1) + ' %';

    // ---- tuiles de stat : [libellé, icône, valeur, évolution, la hausse est-elle bonne, tendance]
    const avail = 82 + (n === 7 ? 1.5 : 0), availPrev = 79.5;
    const staff = 412 * k, staffPrev = 405 * k;
    const fuel = total * 0.62, fuelPrev = totalPrev * 0.6;
    const delay = 18.5 - (n === 7 ? 1.2 : 0), delayPrev = 21;
    const tiles = [
      ['Disponibilité du parc', 'ti-truck', num(avail, 1) + ' %', pct(avail, availPrev), true, cur.map((v, i) => 78 + ((v * 13 + i) % 7))],
      ['Effectif présent', 'ti-users-group', int(staff), pct(staff, staffPrev), true, cur.map((v, i) => 395 + ((v * 7 + i * 3) % 20))],
      ['Carburant consommé', 'ti-gas-station', num(fuel, 0) + ' m³', pct(fuel, fuelPrev), false, cur.map((v) => v * 0.62)],
      ['Délai de ravitaillement', 'ti-clock-hour-4', num(delay, 1) + ' h', pct(delay, delayPrev), false, cur.map((v, i) => 17 + ((v * 11 + i) % 6))],
    ];
    $('#stats').replaceChildren(...tiles.map(([label, icon, value, d, upIsGood, spark]) => {
      const card = document.createElement('article');
      card.className = 'card stat';
      const good = (d >= 0) === upIsGood;
      card.innerHTML = `<span class="stat-label"><i class="icon ${icon}" aria-hidden="true"></i></span>
        <span class="stat-value"></span>
        <div class="stat-foot"><span><span class="delta ${good ? 'is-good' : 'is-bad'}"><i class="icon ${d >= 0 ? 'ti-arrow-up-right' : 'ti-arrow-down-right'}" aria-hidden="true"></i>${fmtPct(d)}</span> vs période précédente</span><div class="stat-spark"></div></div>`;
      card.querySelector('.stat-label').append(label);
      card.querySelector('.stat-value').textContent = value;
      Charts.sparkline(card.querySelector('.stat-spark'), spark.slice(-12));
      return card;
    }));

    // ---- ravitaillement livré
    const labels = cur.map((_, i) => dayLabel(n - 1 - i));
    $('#rav-total').textContent = tons(total);
    const d = pct(total, totalPrev);
    $('#rav-delta').className = 'delta ' + (d >= 0 ? 'is-good' : 'is-bad');
    $('#rav-delta').innerHTML = `<i class="icon ${d >= 0 ? 'ti-arrow-up-right' : 'ti-arrow-down-right'}" aria-hidden="true"></i>${fmtPct(d)}`;
    $('#rav-sub').textContent = `${n} derniers jours, en tonnes par jour · ${$('#unit').selectedOptions[0].text.toLowerCase()}`;
    const series = [
      { name: 'Cette période', values: cur, cls: 'ch-current' },
      { name: 'Période précédente', values: prev, cls: 'ch-previous' },
    ];
    if (n > 30) { // 90 jours : agrégé par semaine pour rester lisible
      const wk = (a) => Array.from({ length: Math.ceil(a.length / 7) }, (_, i) => sum(a.slice(i * 7, i * 7 + 7)));
      series.forEach((s) => (s.values = wk(s.values)));
      labels.splice(0, labels.length, ...series[0].values.map((_, i) => dayLabel(n - 1 - i * 7)));
      $('#rav-sub').textContent = $('#rav-sub').textContent.replace('par jour', 'par semaine (date de début)');
    }
    Charts.line($('#rav-chart'), { labels, series, format: tons, axisFormat: (v) => num(v) + ' t' });
    Charts.table($('#rav-table'), ['Date', 'Cette période', 'Période précédente'], labels.map((l, i) => [l, tons(series[0].values[i]), tons(series[1].values[i])]));

    // ---- consommation par classe d'approvisionnement (une seule série : une seule couleur, classée)
    Charts.bars($('#classes'), [
      ['Carburant', 0.38], ['Vivres', 0.21], ['Pièces détachées', 0.14], ['Eau', 0.12], ['Munitions d\'exercice', 0.08],
    ].map(([label, s]) => ({ label, value: total * s })), tons);

    // ---- acheminement : une totalité en trois parts (couleurs catégorielles fixes)
    Charts.segbar($('#modes'), [
      { label: 'Route', value: total * 0.71, cls: 'ch-s1' },
      { label: 'Rail', value: total * 0.22, cls: 'ch-s2' },
      { label: 'Air', value: total * 0.07, cls: 'ch-s3' },
    ], tons);
  }

  // ---- table des demandes + onglets
  let filter = 'all';
  function renderRequests() {
    const rows = REQUESTS.filter((r) => filter === 'all' || r[2] === filter);
    $('#requests').replaceChildren(...rows.map(([id, unit, st, date, vol]) => {
      const [label, tone, icon] = STATUS[st];
      const tr = document.createElement('tr');
      tr.innerHTML = `<td><a class="link link-plain fw-semibold" href="#"></a></td><td><span class="dash-unit"><span class="avatar avatar-square size-xs tone-neutral"></span><span></span></span></td>
        <td><span class="badge ${tone} size-sm"><i class="icon ${icon}" aria-hidden="true"></i>${label}</span></td><td class="text-muted"></td><td class="num"></td>
        <td class="num"><details class="dropdown align-end"><summary class="btn btn-ghost btn-icon tone-neutral size-xs" aria-label="Actions"><i class="icon ti-dots" aria-hidden="true"></i></summary>
        <div class="menu" role="menu"><a class="menu-item" role="menuitem" href="#"><i class="icon ti-eye" aria-hidden="true"></i>Voir</a><a class="menu-item" role="menuitem" href="#"><i class="icon ti-printer" aria-hidden="true"></i>Bordereau d'expédition</a><hr class="menu-sep"><a class="menu-item tone-danger" role="menuitem" href="#"><i class="icon ti-circle-x" aria-hidden="true"></i>Annuler</a></div></details></td>`;
      tr.querySelector('a').textContent = id;
      tr.querySelector('.avatar').textContent = unit.split(' ')[1][0];
      tr.querySelector('.dash-unit > span:last-child').textContent = unit;
      tr.cells[3].textContent = date;
      tr.cells[4].textContent = tons(vol);
      return tr;
    }));
    $('#req-count').textContent = `${rows.length} demande${rows.length > 1 ? 's' : ''} sur 312`;
  }

  for (const t of document.querySelectorAll('#req-tabs .tab')) {
    t.addEventListener('click', () => { filter = t.dataset.f; renderRequests(); });
  }
  for (const i of document.querySelectorAll('[name=period]')) i.addEventListener('change', render);
  $('#unit').addEventListener('change', render);
  $('#export').addEventListener('click', () => Socle.toast({ title: 'Export lancé', text: 'Le compte rendu (CSV) sera disponible dans Rapports.', tone: 'success' }));

  // Les graphiques lisent les couleurs du thème : redessiner si le thème change
  document.addEventListener('socle:theme', () => requestAnimationFrame(render));

  render();
  renderRequests();
})();
