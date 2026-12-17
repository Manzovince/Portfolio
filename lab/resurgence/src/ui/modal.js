import { BY_ID } from '../data/species.js';
import { OUTILS, COUT, PLEIN } from '../config.js';
import { ciblesOutil } from '../core/samples.js';
import { nodeOf } from '../data/zones.js';
import { esc } from '../render/svg.js';
import { nbFiches, totalEspeces } from '../core/story.js';

const boite = document.getElementById('modal');

export function ferme() { boite.hidden = true; boite.innerHTML = ''; }

function ouvre(html, cablage) {
  boite.innerHTML = `<div class="sheet">${html}</div>`;
  boite.hidden = false;
  boite.onclick = (e) => { if (e.target === boite) ferme(); };
  if (cablage) cablage(boite);
}

/* ------------------------------------------------------- fiche échantillon */

export function ouvreEchantillon(app, uid) {
  const s = app.s;
  const e = s.soute.find((x) => x.uid === uid);
  if (!e) return;
  const sp = BY_ID[e.sp];
  const connu = !!s.fiches[e.sp];
  const cibles = e.outil ? (e.outil === 'crampons' ? [nodeOf(s.zone, s.node)] : ciblesOutil(s, e.outil)) : [];
  const peutOutil = e.outil && (e.outil === 'crampons' ? !s.systemes.crampons : cibles.length > 0);

  ouvre(`
    <h2>${esc(connu ? sp.nom : 'Échantillon non identifié')}</h2>
    <p>${esc(sp.apercu)}</p>
    ${connu ? `<p style="font-size:12px;color:var(--dim)"><i>${esc(sp.binom)}</i> — fiche déjà versée. L’analyser à nouveau n’apprendrait rien.</p>` : ''}
    <h3>Emploi</h3>
    <div class="sheet-act" style="flex-direction:column">
      <button class="btn ${connu ? '' : 'btn-hot'}" data-do="analyse" ${s.en < COUT.analyse.en ? 'disabled' : ''}>
        Analyser<small>${connu ? 'fiche déjà connue — ' : ''}−${COUT.analyse.en} én · 45 min · échantillon consommé</small></button>
      <button class="btn" data-do="en" ${sp.rendement.energie <= 0 ? 'disabled' : ''}>
        Brûler pour l’énergie<small>+${sp.rendement.energie} én · échantillon consommé</small></button>
      <button class="btn" data-do="ox" ${sp.rendement.oxygene <= 0 ? 'disabled' : ''}>
        Brûler pour l’oxygène<small>+${sp.rendement.oxygene} ox · échantillon consommé</small></button>
      ${e.outil ? `<button class="btn" data-do="outil" ${peutOutil ? '' : 'disabled'}>
        Employer — ${esc(OUTILS[e.outil].nom.toLowerCase())}<small>${peutOutil
          ? esc((cibles[0] && cibles[0].nom ? cibles[0].nom + ' — ' : '') + OUTILS[e.outil].usage)
          : 'aucune cible à portée'}</small></button>` : ''}
    </div>
    <div class="sheet-act"><button class="btn" data-do="rien">Refermer la soute</button></div>`,
    (b) => {
      b.querySelectorAll('[data-do]').forEach((btn) => {
        btn.onclick = () => {
          const d = btn.dataset.do;
          ferme();
          if (d === 'rien') return;
          if (d === 'outil') app.action('outil', uid + '|' + (cibles[0] ? cibles[0].id : ''));
          else if (d === 'analyse') app.action('analyse', uid);
          else app.action('convertit', uid + '|' + d);
        };
      });
    });
}

/* ------------------------------------------------------------------- aide */

export function ouvreAide(app) {
  ouvre(`
    <h2>Manuel de bord</h2>
    <p>Vous êtes l’unité d’assistance. Vous ne voyez pas le massif : vous le mesurez.
       Solène Vaury est dedans, et ce que vous lui dites est tout ce qu’elle sait.</p>
    <h3>Se déplacer</h3>
    <p>Sondez pour révéler des réflecteurs. Désignez-en un sur la vitre, alignez le cadran
       sur son relèvement — à la souris, ou avec les flèches — puis engagez.
       On ne rejoint qu’un réflecteur voisin.</p>
    <h3>Prélever, ou survivre</h3>
    <p>La soute tient six échantillons. Chacun peut être <b>analysé</b> — la fiche entre au
       catalogue, l’échantillon disparaît — ou <b>brûlé</b> pour refaire de l’oxygène et de
       l’énergie. Jamais les deux. C’est là tout le jeu.</p>
    <p>Certaines espèces sont des clefs : une lampe vivante éclaire un nœud aveugle, une
       rosette acide dissout un bouchon, un nodule dense fait franchir une pycnocline.</p>
    <h3>Les milieux</h3>
    <p>Le karst noyé dévore l’oxygène. Les salles exondées le rendent. La canopée se paie en
       énergie, parce qu’il faut monter. Les relais rechargent tout, gratuitement.</p>
    <p>Réserve à zéro : la combinaison rapatrie de force au dernier relais et vide la soute.
       Le catalogue, lui, ne se perd jamais.</p>
    <h3>Commandes</h3>
    <div class="keys">
      <kbd>Espace</kbd> sonde topographique<br>
      <kbd>B</kbd> sonde biologique<br>
      <kbd>← →</kbd> cadran de cap · avec <kbd>Maj</kbd> par pas de 5°<br>
      <kbd>Entrée</kbd> engager<br>
      <kbd>Échap</kbd> refermer
    </div>
    <div class="sheet-act"><button class="btn btn-hot" data-close>Reprendre la descente</button></div>`,
    (b) => { b.querySelector('[data-close]').onclick = ferme; });
}

/* ------------------------------------------------------------------- menu */

export function ouvreMenu(app) {
  const s = app.s;
  ouvre(`
    <h2>Mission 4402</h2>
    <p style="font-size:12px;color:var(--dim);font-family:var(--mono)">
      unité : ${esc(s.nom)} · ${esc(String(nbFiches(s)))}/${totalEspeces} fiches ·
      ${Math.floor(s.t / 60)} h de terrain</p>
    <div class="sheet-act" style="flex-direction:column">
      <button class="btn btn-hot" data-do="reprendre">Reprendre</button>
      <button class="btn" data-do="aide">Manuel de bord</button>
      <button class="btn" data-do="neuf">Recommencer la descente<small>le relevé en cours sera perdu</small></button>
    </div>`,
    (b) => {
      b.querySelectorAll('[data-do]').forEach((btn) => {
        btn.onclick = () => {
          const d = btn.dataset.do;
          ferme();
          if (d === 'aide') ouvreAide(app);
          if (d === 'neuf' && confirm('Effacer le relevé en cours et recommencer ?')) app.recommence();
        };
      });
    });
}

export function ouvreFin(app, cle) {
  const s = app.s;
  const titres = {
    transmettre: 'Relevé transmis', effacer: 'Relevé détruit',
    diffuser: 'Relevé diffusé', rester: 'Relevé diffusé — aucun survivant',
  };
  ouvre(`
    <h2>${esc(titres[cle] || 'Fin de mission')}</h2>
    <p style="font-family:var(--mono);font-size:12px;color:var(--dim)">
      ${nbFiches(s)} fiches sur ${totalEspeces} · ${Object.keys(s.visites).length} nœuds relevés ·
      ${Math.floor(s.t / 60)} heures de terrain · unité ${esc(s.nom)}</p>
    <p>${esc(nbFiches(s) >= totalEspeces
      ? 'Le catalogue est complet. Tout ce que ce massif avait à dire a été écrit une fois.'
      : `Il restait ${totalEspeces - nbFiches(s)} taxons pressentis et jamais versés. Ils resteront pressentis.`)}</p>
    <div class="sheet-act">
      <button class="btn btn-hot" data-do="neuf">Redescendre</button>
      <button class="btn" data-do="rester">Rester dans le journal</button>
    </div>`,
    (b) => {
      b.querySelectorAll('[data-do]').forEach((btn) => {
        btn.onclick = () => { ferme(); if (btn.dataset.do === 'neuf') app.recommence(); };
      });
    });
}
