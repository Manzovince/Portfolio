import { ZONES, nodeOf } from '../data/zones.js';
import { BY_ID } from '../data/species.js';
import { SYSTEMES, OUTILS, COUT, SEUIL_BAS, PLEIN } from '../config.js';
import { K, capaciteSoute, souteLibre } from '../core/state.js';
import { coutVoyage, blocage, aligne, cap } from '../core/nav.js';
import { signaturesVisibles, prelevable } from '../core/scan.js';
import { ciblesOutil } from '../core/samples.js';
import { nbFiches, totalEspeces, estAuRelais } from '../core/story.js';
import { esc } from '../render/svg.js';

/* ------------------------------------------------------------------- jauges */

export function dessineJauges(app) {
  const s = app.s;
  const proj = coutProjete(s);
  maj('g-ox', s.ox, proj.ox, unite(s, 'ox'));
  maj('g-en', s.en, proj.en, unite(s, 'en'));

  function maj(id, val, cout, pied) {
    const g = document.getElementById(id);
    g.classList.toggle('is-low', val <= SEUIL_BAS);
    g.querySelector('.g-head b').textContent = Math.round(val) + '%';
    g.querySelector('.g-bar i').style.width = Math.max(0, val) + '%';
    const u = g.querySelector('.g-bar u');
    if (cout > 0.2 && cout <= val) {
      u.style.left = (val - cout) + '%'; u.style.width = cout + '%'; u.hidden = false;
    } else u.hidden = true;
    g.querySelector('[data-foot]').textContent = pied;
  }
}

/** Ce que le trajet visé coûterait, pour l'afficher en creux dans la jauge. */
function coutProjete(s) {
  if (!s.cible || s.cible === s.node) return { en: 0, ox: 0 };
  const to = nodeOf(s.zone, s.cible);
  if (!to) return { en: 0, ox: 0 };
  const c = coutVoyage(s, nodeOf(s.zone, s.node), to);
  return { en: Math.max(0, c.en), ox: Math.max(0, c.ox) };
}

function unite(s, quoi) {
  const z = ZONES[s.zone];
  if (quoi === 'ox') {
    if (z.o2 < 0) return 'milieu aérien — recharge';
    if (s.systemes.filtre) return `milieu noyé ×${z.o2.toFixed(2)} · filtre −35 %`;
    return `milieu noyé ×${z.o2.toFixed(2)}`;
  }
  return z.mesure === 'altitude' ? `ascension ×${z.energie.toFixed(2)}` : `traction ×${z.energie.toFixed(2)}`;
}

/* -------------------------------------------------------------------- soute */

export function dessineSoute(app, elt) {
  const s = app.s;
  const cap_ = capaciteSoute(s);
  const h = [];
  for (let i = 0; i < 8; i++) {
    if (i >= cap_) { h.push('<div class="slot is-locked"></div>'); continue; }
    const e = s.soute[i];
    if (!e) { h.push('<div class="slot"></div>'); continue; }
    const sp = BY_ID[e.sp];
    const connu = !!s.fiches[e.sp];
    h.push(`<button class="slot is-full ${e.outil ? 'is-tool' : ''}" data-uid="${e.uid}"
      title="${esc(connu ? sp.nom + ' — ' + sp.binom : 'échantillon non identifié')}">${
      connu ? `<b>${esc(code(sp))}</b>` : '<i>?</i>'}</button>`);
  }
  elt.innerHTML = h.join('');
  elt.querySelectorAll('[data-uid]').forEach((b) => { b.onclick = () => app.ouvreEchantillon(b.dataset.uid); });
}

/** Trois lettres de genre : ça tient dans la case et ça se lit comme un bocal. */
const code = (sp) => sp.binom.split(' ')[0].slice(0, 3).toUpperCase();

/* ----------------------------------------------------------------- systèmes */

export function dessineSystemes(app, elt) {
  const s = app.s;
  elt.innerHTML = Object.entries(SYSTEMES).map(([k, v]) => {
    const on = !!s.systemes[k];
    const indice = on ? v.desc
      : v.par ? (s.apercus[v.par] ? `pièce repérée — analyser ${BY_ID[v.par].nom.toLowerCase()}` : 'pièce non identifiée')
      : 'assemblage possible au relais';
    return `<div class="sys ${on ? 'on' : ''}"><span class="dot"></span>
      <div><b>${esc(v.nom)}</b><span>${esc(indice)}</span></div></div>`;
  }).join('');
}

export function dessineProgres(app, elt) {
  const s = app.s;
  const f = nbFiches(s), t = totalEspeces;
  const secteurs = Object.values(ZONES).filter((z) => z.nodes.some((n) => s.visites[K(z.id, n.id)])).length;
  const noeuds = Object.keys(s.visites).length;
  elt.innerHTML = `<b>${f}</b> / ${t} fiches
    <div class="pbar"><i style="width:${Math.round((f / t) * 100)}%"></i></div>
    <b>${secteurs}</b> / 7 secteurs · <b>${noeuds}</b> nœuds`;
}

/* ------------------------------------------------------------------ lecture */

export function dessineLecture(app, elt) {
  const s = app.s;
  const z = ZONES[s.zone];
  const id = s.cible || s.node;
  const nd = nodeOf(s.zone, id);
  if (!nd || !s.vus[K(z.id, id)]) {
    elt.innerHTML = `<div class="read-empty">Aucun réflecteur sélectionné.<br>
      Lancez une sonde, puis désignez un point sur la vitre.</div>`;
    return;
  }
  const connu = !!s.visites[K(z.id, id)];
  const ici = id === s.node;
  const m = z.mesure === 'altitude' ? 'ALTITUDE' : 'PROFONDEUR';
  const zval = z.mesure === 'altitude'
    ? (nd.z >= 0 ? '+' : '−') + Math.abs(nd.z) : '−' + nd.z;

  const champs = connu ? [
    [m, zval, 'm'], ['TEMPÉRATURE', nd.t.toFixed(1), '°C'], ['pH', nd.ph.toFixed(1), ''],
    ['SALINITÉ', nd.sal.toFixed(1), 'g/L'], ['LUMINANCE', nd.lux, 'lx'],
    ['COURANT', nd.cour.toFixed(1), 'm/s'],
  ] : [[m, zval, 'm'], ['DISTANCE', Math.round(dist(nodeOf(s.zone, s.node), nd)), 'u'],
       ['CAP', String(Math.round(cap(nodeOf(s.zone, s.node), nd))).padStart(3, '0'), '°']];

  const sig = signaturesVisibles(s, nd);
  const notes = [];
  if (nd.relais) notes.push('relais — recharge complète');
  if (nd.lien) notes.push('passage vers ' + ZONES[nd.lien.zone].nom.toLowerCase());
  if (nd.requis && !s.systemes[nd.requis]) notes.push('verrouillé — ' + SYSTEMES[nd.requis].nom.toLowerCase());
  if (nd.verrou && !s.flags['ouvert:' + K(z.id, nd.id)])
    notes.push('obstrué — ' + OUTILS[nd.verrou.outil].nom.toLowerCase() + ' requis');
  if (nd.sombre && !s.flags['eclaire:' + K(z.id, nd.id)]) notes.push('aveugle — aucune lumière pour la sonde bio');
  if (connu) notes.push(nd.sub);

  elt.innerHTML = `
    <div class="read-title">${esc(connu ? nd.nom : 'Réflecteur ' + nd.id.toUpperCase())}${ici ? ' ·' : ''}</div>
    <div class="read-sub">${esc(notes.join(' · ') || '—')}</div>
    <div class="read-grid">${champs.map(([l, v, u]) =>
      `<div><span>${esc(l)}</span><b>${esc(v)}${u ? `<em>${esc(u)}</em>` : ''}</b></div>`).join('')}</div>
    ${sig.length ? `<div class="read-sub" style="margin:10px 0 0">${sig.map((sg) =>
      `${s.sigPris[sg.id] && !sg.renouv ? '○' : '●'} ${esc(s.fiches[sg.sp] ? BY_ID[sg.sp].nom : 'signature organique')}`
      ).join('<br>')}</div>` : ''}
    ${connu && nd.verrou && !s.flags['ouvert:' + K(z.id, nd.id)]
      ? `<div class="read-sub" style="margin:10px 0 0;color:var(--bad)">${esc(nd.verrou.txt)}</div>` : ''}`;
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/* ------------------------------------------------------------------ actions */

export function dessineActions(app, elt) {
  const s = app.s;
  const z = ZONES[s.zone];
  const ici = nodeOf(s.zone, s.node);
  const gel = app.journal.actif || !!s.fin;
  const h = [];
  const B = (act, arg, label, sous, chaud, off) =>
    h.push(`<button class="btn ${chaud ? 'btn-hot' : ''}" data-act="${act}" data-arg="${arg || ''}"
      ${off || gel ? 'disabled' : ''}>${esc(label)}${sous ? `<small>${esc(sous)}</small>` : ''}</button>`);

  // — se déplacer
  if (s.cible && s.cible !== s.node) {
    const to = nodeOf(s.zone, s.cible);
    const bl = blocage(s, to);
    const c = coutVoyage(s, ici, to);
    const al = aligne(s, ici, to);
    const cout = `${c.en > 0 ? '−' : '+'}${Math.abs(c.en)} én · ${c.ox > 0 ? '−' : '+'}${Math.abs(c.ox)} ox`;
    B('engager', '', 'Engager', bl ? bl : al ? cout : 'cap non aligné', al && !bl, !!bl || !al);
  }

  if (ici.lien) {
    const dz = ZONES[ici.lien.zone];
    B('transit', '', 'Franchir', dz.nom + ` · −${COUT.transit.en} én · −${COUT.transit.ox} ox`,
      false, s.en < COUT.transit.en || s.ox < COUT.transit.ox);
  }

  if (ici.relais && (s.ox < PLEIN - 0.5 || s.en < PLEIN - 0.5)) B('recharge', '', 'Recharger', 'réserves au plein', true);

  // l'offre du carter a pu être déclinée : l'établi ne se démonte pas pour autant
  if (ici.relais && !s.systemes.carter && s.flags['carter-differe'] && nbFiches(s) >= 5)
    B('carter', '', 'Renforcer le carter', 'six heures · −25 én · profondeur admissible 900 m', false, s.en < 30);

  // — prélever
  for (const sg of signaturesVisibles(s, ici)) {
    if (!prelevable(s, sg)) continue;
    const nom = s.fiches[sg.sp] ? BY_ID[sg.sp].nom : 'signature organique';
    B('preleve', sg.id, 'Prélever', `${nom} · −${COUT.prelevement.en} én`, false,
      souteLibre(s) <= 0 || s.en < COUT.prelevement.en);
  }

  // — employer un outil dont la cible est à portée
  const vus = new Set();
  for (const e of s.soute) {
    if (!e.outil || vus.has(e.outil)) continue;
    const cibles = e.outil === 'crampons' ? [ici] : ciblesOutil(s, e.outil);
    if (!cibles.length) continue;
    if (e.outil === 'crampons' && s.systemes.crampons) continue;
    vus.add(e.outil);
    B('outil', e.uid + '|' + (cibles[0] ? cibles[0].id : ''), 'Employer',
      `${OUTILS[e.outil].nom.toLowerCase()} — ${OUTILS[e.outil].usage}`, false, s.en < COUT.outil.en);
  }

  if (!h.length) h.push(`<div class="read-empty" style="font-size:10px">Rien à faire ici.<br>
    Sondez, ou désignez un réflecteur.</div>`);
  elt.innerHTML = h.join('');
  elt.querySelectorAll('[data-act]').forEach((b) => { b.onclick = () => app.action(b.dataset.act, b.dataset.arg); });
}
