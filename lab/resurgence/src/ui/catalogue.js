import { CLADES, SPECIES, BY_ID } from '../data/species.js';
import { esc } from '../render/svg.js';
import { nbFiches, totalEspeces } from '../core/story.js';

export function dessineCatalogue(app, elt) {
  const s = app.s;
  const h = [];
  h.push(`<div class="taxo-head">RELEVÉ 4402 · ${nbFiches(s)} fiche(s) versée(s) sur ${totalEspeces} taxons pressentis.
    ${s.flags.kesseli ? 'Épithète <i>kesseli</i> conservée.' : ''}</div>`);

  for (const c of CLADES) {
    const sp = SPECIES.filter((x) => x.clade === c.id);
    const connus = sp.filter((x) => s.fiches[x.id]).length;
    const titre = c.secret && !s.fiches.noyau ? c.secret : c.nom;
    h.push(`<div class="clade"><h3>${esc(titre)} — ${connus}/${sp.length}</h3>`);
    for (const x of sp) {
      const fiche = !!s.fiches[x.id];
      const vu = !!s.apercus[x.id];
      if (!fiche && !vu) {
        h.push(`<div class="sp is-unknown"><div class="sp-nom">— non identifié —</div></div>`);
        continue;
      }
      const ouvert = app.ouvert.has(x.id);
      h.push(`<div class="sp ${fiche ? '' : 'is-seen'}" data-sp="${x.id}">
        <div class="sp-nom">${esc(x.nom)}</div>
        <div class="sp-bin">${esc(x.binom)}</div>
        ${ouvert ? corps(s, x) : ''}
      </div>`);
    }
    h.push('</div>');
  }
  h.push(`<div class="taxo-head">${esc(c_note(s))}</div>`);
  elt.innerHTML = h.join('');

  elt.querySelectorAll('.sp[data-sp]').forEach((n) => {
    n.onclick = (ev) => {
      const lien = ev.target.closest('.sp-link');
      const id = lien ? lien.dataset.go : n.dataset.sp;
      if (lien) { app.ouvert.add(id); app.rendu(); scroll(elt, id); return; }
      app.ouvert.has(id) ? app.ouvert.delete(id) : app.ouvert.add(id);
      app.rendu();
    };
  });
}

function corps(s, x) {
  if (!s.fiches[x.id]) return `<div class="sp-body"><p><i>${esc(x.apercu)}</i></p>
    <div class="sp-meta">Échantillon aperçu — analyse requise pour verser la fiche.</div></div>`;
  const liens = (x.liens || []).filter((l) => s.fiches[l] || s.apercus[l]);
  return `<div class="sp-body">${x.fiche.map((p) => `<p>${esc(p)}</p>`).join('')}
    <div class="sp-meta">${esc(x.taille)} · ${esc(x.habitat)}<br>
    rendement — énergie ${x.rendement.energie} · oxygène ${x.rendement.oxygene}
    ${x.outil ? `<br>emploi — ${esc(x.outil.nom.toLowerCase())}` : ''}
    ${liens.length ? '<br>renvois — ' + liens.map((l) =>
      `<span class="sp-link" data-go="${l}">${esc(BY_ID[l].nom)}</span>`).join(' · ') : ''}
    </div></div>`;
}

const c_note = (s) => {
  const n = nbFiches(s);
  if (n >= totalEspeces) return 'Relevé complet. Toutes les portes du massif ont été ouvertes.';
  if (n >= 16) return 'Relevé suffisant pour une publication en clair.';
  if (n >= 8) return 'Relevé partiel. Les corrélations commencent à tenir.';
  return 'Relevé embryonnaire.';
};

function scroll(elt, id) {
  const n = elt.querySelector(`.sp[data-sp="${id}"]`);
  if (n) n.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
