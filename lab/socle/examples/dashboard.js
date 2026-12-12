// Dashboard d'exemple : données fictives, filtres qui pilotent toute la page.
(() => {
  const $ = (s) => document.querySelector(s);
  const eur = (v) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v);
  const eurK = (v) => (v >= 1000 ? (v / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' k€' : v + ' €');
  const int = (v) => Math.round(v).toLocaleString('fr-FR');

  // Générateur pseudo-aléatoire stable (mêmes chiffres à chaque chargement)
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const DAYS = 180;
  const base = Array.from({ length: DAYS }, (_, i) => {
    const week = [0.8, 0.9, 0.95, 1, 1.15, 1.4, 1.25][i % 7];
    return (900 + i * 4.2) * week * (0.85 + rnd() * 0.3);
  });
  const SHARE = { all: 1, web: 0.58, market: 0.27, shop: 0.15 };
  const today = new Date(2026, 11, 11);
  const dayLabel = (offset) => new Date(today - offset * 864e5).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

  const ORDERS = [
    ['#4831', 'Léa Martin', 'todo', 'Il y a 5 min', 86.4],
    ['#4830', 'Hugo Bernard', 'todo', 'Il y a 18 min', 142],
    ['#4829', 'Chloé Petit', 'sent', 'Il y a 42 min', 39.9],
    ['#4828', 'Nathan Roux', 'issue', 'Il y a 1 h', 210.5],
    ['#4827', 'Manon Girard', 'sent', 'Il y a 2 h', 64],
    ['#4826', 'Louis Fontaine', 'todo', 'Il y a 3 h', 18.5],
    ['#4825', 'Jade Morel', 'sent', 'Hier', 97.2],
    ['#4824', 'Arthur Lefèvre', 'todo', 'Hier', 55],
  ];
  const STATUS = {
    todo: ['À traiter', 'tone-warning', 'ph-clock'],
    sent: ['Expédiée', 'tone-success', 'ph-check'],
    issue: ['Problème', 'tone-danger', 'ph-warning'],
  };

  let draw = {};
  function render() {
    const n = +document.querySelector('[name=period]:checked').value;
    const k = SHARE[$('#channel').value];
    const cur = base.slice(DAYS - n).map((v) => v * k);
    const prev = base.slice(DAYS - 2 * n, DAYS - n).map((v) => v * k * 0.97);
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const total = sum(cur), totalPrev = sum(prev);
    const pct = (a, b) => ((a - b) / b) * 100;
    const fmtPct = (p) => (p > 0 ? '+' : '') + p.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' %';

    // ---- tuiles de stat
    const orders = total / 61, ordersPrev = totalPrev / 63;
    const conv = 2.8 + (n === 7 ? 0.3 : 0), convPrev = 2.6;
    const ret = 4.8, retPrev = 4.1;
    const tiles = [
      ['Commandes', 'ph-receipt', int(orders), pct(orders, ordersPrev), true, cur.map((v) => v / 61)],
      ['Panier moyen', 'ph-shopping-cart', eur(total / orders), pct(61, 63), true, cur.map((v, i) => 55 + ((v + i * 7) % 12))],
      ['Taux de conversion', 'ph-cursor-click', conv.toLocaleString('fr-FR') + ' %', pct(conv, convPrev), true, cur.map((v, i) => 2.4 + ((v * 13 + i) % 9) / 10)],
      ['Taux de retour', 'ph-arrow-u-up-left', ret.toLocaleString('fr-FR') + ' %', pct(ret, retPrev), false, cur.map((v, i) => 3.8 + ((v * 7 + i) % 11) / 10)],
    ];
    $('#stats').replaceChildren(...tiles.map(([label, icon, value, d, upIsGood, spark]) => {
      const card = document.createElement('article');
      card.className = 'card stat';
      const good = (d >= 0) === upIsGood;
      card.innerHTML = `<span class="stat-label"><i class="icon ${icon}" aria-hidden="true"></i></span>
        <span class="stat-value"></span>
        <div class="stat-foot"><span><span class="delta ${good ? 'is-good' : 'is-bad'}"><i class="icon ${d >= 0 ? 'ph-arrow-up-right' : 'ph-arrow-down-right'}" aria-hidden="true"></i>${fmtPct(d)}</span> vs période précédente</span><div class="stat-spark"></div></div>`;
      card.querySelector('.stat-label').append(label);
      card.querySelector('.stat-value').textContent = value;
      Charts.sparkline(card.querySelector('.stat-spark'), spark.slice(-12));
      return card;
    }));

    // ---- chiffre d'affaires
    const labels = cur.map((_, i) => dayLabel(n - 1 - i));
    $('#rev-total').textContent = eur(total);
    const d = pct(total, totalPrev);
    $('#rev-delta').className = 'delta ' + (d >= 0 ? 'is-good' : 'is-bad');
    $('#rev-delta').innerHTML = `<i class="icon ${d >= 0 ? 'ph-arrow-up-right' : 'ph-arrow-down-right'}" aria-hidden="true"></i>${fmtPct(d)}`;
    $('#rev-sub').textContent = `${n} derniers jours, par jour · ${$('#channel').selectedOptions[0].text.toLowerCase()}`;
    const series = [
      { name: 'Cette période', values: cur, cls: 'ch-current' },
      { name: 'Période précédente', values: prev, cls: 'ch-previous' },
    ];
    if (n > 30) { // 90 jours : agrégé par semaine pour rester lisible
      const wk = (a) => Array.from({ length: Math.ceil(a.length / 7) }, (_, i) => sum(a.slice(i * 7, i * 7 + 7)));
      series.forEach((s) => (s.values = wk(s.values)));
      labels.splice(0, labels.length, ...series[0].values.map((_, i) => dayLabel(n - 1 - i * 7)));
      $('#rev-sub').textContent = $('#rev-sub').textContent.replace('par jour', 'par semaine (date de début)');
    }
    Charts.line($('#rev-chart'), { labels, series, format: eur, axisFormat: eurK });
    Charts.table($('#rev-table'), ['Date', 'Cette période', 'Période précédente'], labels.map((l, i) => [l, eur(series[0].values[i]), eur(series[1].values[i])]));

    // ---- meilleures ventes (une seule série : une seule couleur, classée)
    Charts.bars($('#channels'), [
      ['Théière fonte 1 L', 0.14], ['Planche chêne', 0.11], ['Moulin à poivre', 0.09], ['Torchons lin ×3', 0.07], ['Bol grès', 0.05],
    ].map(([label, s]) => ({ label, value: total * s })), eurK);

    // ---- appareils : une totalité en trois parts (couleurs catégorielles fixes)
    Charts.segbar($('#devices'), [
      { label: 'Mobile', value: orders * 0.62, cls: 'ch-s1' },
      { label: 'Ordinateur', value: orders * 0.31, cls: 'ch-s2' },
      { label: 'Tablette', value: orders * 0.07, cls: 'ch-s3' },
    ], (v) => int(v) + ' commandes');
  }

  // ---- table des commandes + onglets
  let filter = 'all';
  function renderOrders() {
    const rows = ORDERS.filter((o) => filter === 'all' || o[2] === filter);
    $('#orders').replaceChildren(...rows.map(([id, name, st, date, amount]) => {
      const [label, tone, icon] = STATUS[st];
      const tr = document.createElement('tr');
      tr.innerHTML = `<td><a class="link link-plain fw-semibold" href="#"></a></td><td><span class="dash-client"><span class="avatar size-xs tone-neutral"></span><span></span></span></td>
        <td><span class="badge ${tone} size-sm"><i class="icon ${icon}" aria-hidden="true"></i>${label}</span></td><td class="text-muted"></td><td class="num"></td>
        <td class="num"><details class="dropdown align-end"><summary class="btn btn-ghost btn-icon tone-neutral size-xs" aria-label="Actions"><i class="icon ph-dots-three" aria-hidden="true"></i></summary>
        <div class="menu" role="menu"><a class="menu-item" role="menuitem" href="#"><i class="icon ph-eye" aria-hidden="true"></i>Voir</a><a class="menu-item" role="menuitem" href="#"><i class="icon ph-printer" aria-hidden="true"></i>Bon de livraison</a><hr class="menu-sep"><a class="menu-item tone-danger" role="menuitem" href="#"><i class="icon ph-x-circle" aria-hidden="true"></i>Annuler</a></div></details></td>`;
      tr.querySelector('a').textContent = id;
      tr.querySelector('.avatar').textContent = name.split(' ').map((w) => w[0]).join('');
      tr.querySelector('.dash-client > span:last-child').textContent = name;
      tr.cells[3].textContent = date;
      tr.cells[4].textContent = eur(amount);
      return tr;
    }));
    $('#orders-count').textContent = `${rows.length} commande${rows.length > 1 ? 's' : ''} sur 1 284`;
  }

  for (const t of document.querySelectorAll('#order-tabs .tab')) {
    t.addEventListener('click', () => { filter = t.dataset.f; renderOrders(); });
  }
  for (const i of document.querySelectorAll('[name=period]')) i.addEventListener('change', render);
  $('#channel').addEventListener('change', render);
  $('#export').addEventListener('click', () => Socle.toast({ title: 'Export lancé', text: 'Vous recevrez le fichier CSV par e-mail.', tone: 'success' }));

  // Les graphiques lisent les couleurs du thème : redessiner si le thème change
  document.addEventListener('socle:theme', () => requestAnimationFrame(render));

  render();
  renderOrders();
})();
