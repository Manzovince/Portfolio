// Gestion d'incidents d'exemple : données fictives, filtres, détail en Drawer, déclaration en Modal.
(() => {
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  // Sévérité et statut : couleur + icône + texte, jamais la couleur seule
  const SEV = {
    SEV1: ['tone-danger badge-solid', 'ti-alert-octagon'],
    SEV2: ['tone-danger', 'ti-alert-triangle'],
    SEV3: ['tone-warning', 'ti-alert-circle'],
    SEV4: ['tone-neutral', 'ti-info-circle'],
  };
  const STATUS = {
    triage: ['Triage', 'tone-neutral', 'ti-search'],
    investigating: ['Investigation', 'tone-warning', 'ti-spy'],
    mitigated: ['Atténué', 'tone-info', 'ti-shield-check'],
    resolved: ['Résolu', 'tone-success', 'ti-circle-check'],
  };
  const ME = 'Camille L.';
  const INCIDENTS = [
    { id: 'INC-2041', title: 'Paiements refusés en Europe', sev: 'SEV1', status: 'investigating', service: 'Paiements', owner: 'Yanis B.', min: 47, cause: 'Certificat expiré chez le fournisseur de 3-D Secure (supposé)' },
    { id: 'INC-2040', title: 'Latence élevée sur la recherche', sev: 'SEV2', status: 'mitigated', service: 'Recherche', owner: 'Camille L.', min: 95 },
    { id: 'INC-2039', title: 'E-mails de confirmation en retard', sev: 'SEV2', status: 'investigating', service: 'Notifications', owner: 'Inès D.', min: 130 },
    { id: 'INC-2038', title: 'Images produit absentes sur iOS', sev: 'SEV3', status: 'triage', service: 'CDN', owner: 'Noé F.', min: 22 },
    { id: 'INC-2037', title: 'Export CSV vide pour certains comptes', sev: 'SEV4', status: 'triage', service: 'Back-office', owner: 'Camille L.', min: 300 },
    { id: 'INC-2036', title: 'Connexions SSO échouées (Okta)', sev: 'SEV2', status: 'resolved', service: 'Authentification', owner: 'Yanis B.', min: 74 },
    { id: 'INC-2035', title: 'Webhooks dupliqués', sev: 'SEV3', status: 'resolved', service: 'API publique', owner: 'Inès D.', min: 210 },
    { id: 'INC-2034', title: 'Tableau de bord lent le lundi matin', sev: 'SEV4', status: 'resolved', service: 'Back-office', owner: 'Noé F.', min: 1440 },
  ];
  const SERVICES = [
    ['API publique', 'ok'], ['Paiements', 'down'], ['Recherche', 'degraded'], ['Notifications', 'degraded'],
    ['Authentification', 'ok'], ['CDN', 'ok'], ['Back-office', 'ok'],
  ];
  const SVC = { ok: ['Opérationnel', 'tone-success', 'ti-circle-check'], degraded: ['Dégradé', 'tone-warning', 'ti-alert-triangle'], down: ['Panne', 'tone-danger', 'ti-circle-x'] };

  const badge = (cls, icon, text) => { const b = el('span', 'badge size-sm ' + cls); b.innerHTML = `<i class="icon ${icon}" aria-hidden="true"></i>`; b.append(text); return b; };
  const dur = (m) => (m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${Math.round(m / 1440)} j`);
  const initials = (n) => n.split(/[\s.]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2);

  /* ---------- liste ---------- */
  function render() {
    const st = document.querySelector('[name=f-status]:checked').value;
    const sev = $('#f-sev').value, q = $('#f-q').value.trim().toLowerCase(), mine = $('#f-mine').checked;
    const rows = INCIDENTS.filter((i) =>
      (st === 'all' || (st === 'resolved') === (i.status === 'resolved')) &&
      (!sev || i.sev === sev) && (!mine || i.owner === ME) &&
      (!q || [i.id, i.title, i.service].join(' ').toLowerCase().includes(q)));
    $('#rows').replaceChildren(...rows.map((i) => {
      const tr = el('tr'); tr.tabIndex = 0; tr.dataset.id = i.id;
      const t = el('td'); const tt = el('div', 'inc-title'); tt.append(el('strong', '', i.title), el('span', '', i.id)); t.append(tt);
      const s = el('td'); s.append(badge(SEV[i.sev][0], SEV[i.sev][1], i.sev));
      const [sl, sc, si] = STATUS[i.status]; const stt = el('td'); stt.append(badge(sc, si, sl));
      const o = el('td'); const ow = el('span', 'inc-owner'); ow.append(el('span', 'avatar size-xs tone-neutral', initials(i.owner)), i.owner); o.append(ow);
      tr.append(t, s, stt, el('td', 'text-muted', i.service), o, el('td', 'num', dur(i.min)));
      return tr;
    }));
    $('#rows').closest('.table-wrap').hidden = !rows.length;
    $('#no-rows').hidden = !!rows.length;
    const open = INCIDENTS.filter((i) => i.status !== 'resolved').length;
    $('#k-open').textContent = open; $('#nav-open').textContent = open;
    const bySev = ['SEV1', 'SEV2'].map((v) => [v, INCIDENTS.filter((i) => i.status !== 'resolved' && i.sev === v).length]).filter(([, c]) => c);
    $('#k-open-detail').textContent = bySev.length ? 'dont ' + bySev.map(([v, c]) => `${c} ${v}`).join(' et ') : 'aucun SEV1 ni SEV2';
  }

  /* ---------- services ---------- */
  function renderServices() {
    $('#services').replaceChildren(...SERVICES.map(([name, s]) => {
      const li = el('li'); li.append(el('span', '', name), badge(SVC[s][1], SVC[s][2], SVC[s][0])); return li;
    }));
    $('#uptime').replaceChildren(...Array.from({ length: 30 }, (_, d) => {
      const b = el('span', d === 29 ? 'is-down' : d === 17 ? 'is-warn' : '');
      b.dataset.tooltip = d === 29 ? "Aujourd'hui : panne paiements" : d === 17 ? 'Il y a 12 jours : webhooks dupliqués' : `Il y a ${29 - d} jour${29 - d > 1 ? 's' : ''} : aucun incident`;
      if (d > 24) b.dataset.tooltipPos = 'left'; else if (d < 5) b.dataset.tooltipPos = 'right';
      return b;
    }));
  }

  /* ---------- détail ---------- */
  let current;
  function openDetail(id) {
    const i = INCIDENTS.find((x) => x.id === id); if (!i) return;
    current = i;
    $('#d-id').textContent = `${i.id} · ouvert il y a ${dur(i.min)}`;
    $('#d-title').textContent = i.title;
    const [sl, sc, si] = STATUS[i.status];
    $('#d-badges').replaceChildren(badge(SEV[i.sev][0], SEV[i.sev][1], i.sev), badge(sc, si, sl));
    const meta = [['Service', i.service], ['Responsable', i.owner], ['Cause', i.cause || 'À déterminer'], ['Canal', '#' + i.id.toLowerCase()]];
    $('#d-meta').replaceChildren(...meta.flatMap(([k, v]) => [el('dt', '', k), el('dd', '', v)]));
    const order = ['triage', 'investigating', 'mitigated', 'resolved'];
    const at = order.indexOf(i.status);
    const steps = [
      ['Détecté', `Alerte « taux d'erreur > 5 % » · il y a ${dur(i.min)}`],
      ['Investigation', at >= 1 ? `${i.owner} a pris l'incident` : 'En attente de prise en charge'],
      ['Atténué', at >= 2 ? 'Trafic basculé, impact réduit' : 'Contournement à trouver'],
      ['Résolu', at >= 3 ? 'Cause corrigée, post-mortem à rédiger' : 'Post-mortem ensuite'],
    ];
    $('#d-steps').replaceChildren(...steps.map(([l, d], k) => {
      const li = el('li', 'step' + (k < at || i.status === 'resolved' ? ' is-done' : ''));
      if (k === at && i.status !== 'resolved') li.setAttribute('aria-current', 'step');
      const lab = el('span', 'step-label', l); lab.append(el('span', 'step-desc', d));
      li.append(el('span', 'step-marker', k + 1), lab); return li;
    }));
    $('#d-resolve').hidden = i.status === 'resolved';
    Socle.selectTab($('#t-timeline'));
    $('#detail').showModal();
  }

  $('#rows').addEventListener('click', (e) => { const tr = e.target.closest('tr'); if (tr) openDetail(tr.dataset.id); });
  $('#rows').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.id) openDetail(e.target.dataset.id); });
  document.querySelectorAll('[data-open]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); openDetail(a.dataset.open); }));

  $('#d-resolve').addEventListener('click', () => {
    current.status = 'resolved';
    $('#detail').close();
    if (current.id === 'INC-2041') { $('#major').hidden = true; SERVICES[1][1] = 'ok'; renderServices(); }
    render();
    Socle.toast({ title: `${current.id} résolu`, text: 'Pensez à planifier le post-mortem.', tone: 'success' });
  });
  $('#d-addnote').addEventListener('click', () => {
    const v = $('#d-note').value.trim();
    if (!v) { $('#d-note').setAttribute('aria-invalid', 'true'); $('#d-note').focus(); return; }
    $('#d-note').removeAttribute('aria-invalid');
    const li = el('li', 'step is-done'); const lab = el('span', 'step-label', 'Note'); lab.append(el('span', 'step-desc', `${ME} : ${v}`));
    li.append(el('span', 'step-marker', '•'), lab);
    $('#d-steps').querySelector('[aria-current]')?.before(li) ?? $('#d-steps').append(li);
    $('#d-note').value = '';
    Socle.toast({ title: 'Note publiée', text: `Visible dans #${current.id.toLowerCase()}.`, tone: 'neutral', duration: 2500 });
  });

  /* ---------- déclarer ---------- */
  $('#dec-service').append(...SERVICES.map(([n]) => el('option', '', n)));
  $('#declare-form').addEventListener('submit', (e) => {
    const f = new FormData(e.target);
    const id = 'INC-' + (2042 + INCIDENTS.length - 8);
    INCIDENTS.unshift({ id, title: f.get('title'), sev: f.get('sev'), status: 'triage', service: f.get('service'), owner: f.get('owner').replace(' (astreinte)', ''), min: 0 });
    e.target.reset();
    document.querySelector('[name=f-status][value=open]').checked = true;
    render();
    Socle.toast({ title: `${id} déclaré`, text: f.get('page') ? "L'astreinte est appelée." : "L'astreinte n'a pas été appelée.", tone: 'danger' });
  });
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !e.target.closest('input, textarea, select, dialog[open]')) { e.preventDefault(); $('#declare').showModal(); }
  });

  /* ---------- filtres ---------- */
  document.querySelectorAll('[name=f-status]').forEach((r) => r.addEventListener('change', render));
  ['#f-sev', '#f-mine'].forEach((s) => $(s).addEventListener('change', render));
  $('#f-q').addEventListener('input', render);
  $('#reset').addEventListener('click', () => {
    $('#f-sev').value = ''; $('#f-q').value = ''; $('#f-mine').checked = false;
    document.querySelector('[name=f-status][value=all]').checked = true; render();
  });

  render();
  renderServices();
})();
