import { ZONES, STRATA } from '../data/zones.js';
import { K } from '../core/state.js';
import { zoneOuverte } from '../core/state.js';
import { esc } from '../render/svg.js';

export function dessineCarteGenerale(app, elt) {
  const s = app.s;
  const h = ['<div class="strata">'];
  for (const st of STRATA) {
    const z = ZONES[st.zone];
    const ouvert = zoneOuverte(s, z.id);
    const vus = z.nodes.filter((n) => s.visites[K(z.id, n.id)]).length;
    h.push(`<div class="strat ${ouvert ? '' : 'is-locked'} ${s.zone === z.id ? 'is-here' : ''}">
      <span class="depth">${esc(st.ecart)}</span>
      <h3>${esc(ouvert ? z.nom : '— secteur non atteint —')}</h3>
      <p>${esc(ouvert ? z.resume : 'Aucun relevé.')}</p>
      ${ouvert ? `<div class="bar"><i style="width:${Math.round((vus / z.nodes.length) * 100)}%"></i></div>` : ''}
    </div>`);
  }
  h.push('</div>');
  h.push(`<div class="carte-note">${esc(note(s))}</div>`);
  elt.innerHTML = h.join('');
}

const note = (s) => {
  const n = Object.values(ZONES).filter((z) => zoneOuverte(s, z.id)).length;
  if (s.fiches.noyau) return 'La colonne n’est pas un empilement. C’est un circuit : l’eau tombe de la cime, traverse la roche, ressort à la mer et remonte en brume.';
  if (s.flags.carnet || n >= 4) return 'Sept secteurs relevés séparément. Rien n’oblige à croire qu’ils sont séparés.';
  return 'Colonne verticale du massif de Vaugine, de la cime au fond de fosse.';
};
