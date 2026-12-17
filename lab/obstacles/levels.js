/* Obstacles — définition des niveaux.
   Chaque niveau : mission(good) / form(good) en HTML, setup(root, good, api) pour les interactions,
   validate(root, good) → [{f, msg}] (f = data-f du bloc fautif), errorMode pour l'interface ordinaire. */

const norm = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const digits = s => (s || '').replace(/\D/g, '');
const val = (root, name) => { const el = root.querySelector(`[name="${name}"]`); return el ? el.value : ''; };
const checkedVal = (root, name) => { const el = root.querySelector(`[name="${name}"]:checked`); return el ? el.value : ''; };
const req = good => good ? ' <span class="hint">(obligatoire)</span>' : '';

/* sélection simple dans un groupe de boutons (créneaux, flacons, cartes, jours) */
function pickGroup(root, sel, key, opts = {}) {
  root.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => {
    if (b.disabled) return;
    root.querySelectorAll(sel).forEach(x => { x.classList.remove('sel'); x.setAttribute('aria-pressed', 'false'); });
    b.classList.add('sel'); b.setAttribute('aria-pressed', 'true');
    root.dataset[key] = b.dataset.v;
    opts.onPick && opts.onPick(b);
  }));
}

const LEVELS = [
/* ───────────────────────── VUE : couleurs ───────────────────────── */
{
  id: 'couleurs', cat: 'Vue', title: 'Vision des couleurs',
  persona: 'Lucas, 34 ans, deutéranope. Il prend rendez-vous chez l\'ophtalmologiste.',
  how: 'L\'écran est filtré pour simuler une vision des couleurs atypique. Vous pouvez changer de type pendant la partie (protanopie, deutéranopie, tritanopie, achromatopsie).',
  effect: 'color',
  variants: [['deut', 'Deutéranopie (vert)'], ['prot', 'Protanopie (rouge)'], ['trit', 'Tritanopie (bleu)'], ['achro', 'Achromatopsie (aucune)']],
  site: 'Clinique de la Vision',
  errorMode: 'color',
  mission: () => `<p>Prenez rendez-vous pour un contrôle.</p><ul>
    <li>Nom : <b>Lucas Martin</b></li>
    <li>Créneau : <b>le premier créneau libre du jeudi</b></li>
    <li>Votre collyre : <b>celui au bouchon vert</b></li></ul>`,
  form(good) {
    const days = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven'], hours = ['9h', '10h', '11h', '14h', '15h', '16h'];
    const free = { Lun: [0, 0, 1, 0, 1, 0], Mar: [1, 0, 0, 1, 0, 0], Mer: [0, 1, 0, 0, 0, 1], Jeu: [0, 0, 0, 1, 1, 0], Ven: [1, 1, 0, 0, 0, 1] };
    let grid = '<div></div>' + days.map(d => `<div class="hd">${d}</div>`).join('');
    hours.forEach((h, i) => {
      grid += `<div class="hr">${h}</div>`;
      days.forEach(d => {
        const f = free[d][i];
        grid += `<button type="button" class="slot ${f ? 'free' : 'taken'}" data-v="${d}-${h}" data-free="${f}" ${good && !f ? 'disabled' : ''} aria-pressed="false" ${good ? `aria-label="${d} ${h}, ${f ? 'libre' : 'complet'}"` : ''}>${h}</button>`;
      });
    });
    const caps = [['orange', '#e6862a'], ['vert', '#3aa04a'], ['rouge', '#d7322b'], ['marron', '#8a5a2b']];
    const bottles = caps.map(([n, c]) => `<button type="button" class="bottle" data-v="${n}" aria-pressed="false">
        <span class="cap" style="background:${c}"></span><span class="body">Rx</span>${good ? `<span class="tag">Bouchon ${n}</span>` : ''}</button>`).join('');
    return `
      <div class="f" data-f="nom"><label for="c-nom">Nom${req(good)}</label><input id="c-nom" name="nom" type="text" autocomplete="off"></div>
      <fieldset class="f" data-f="slot"><legend>Choisissez un créneau</legend>
        <p class="${good ? 'hint' : ''}" style="margin:0 0 6px;font-size:${good ? 15 : 13}px">${good ? 'Les créneaux complets sont barrés et ne peuvent pas être choisis.' : 'Créneaux disponibles en vert, complets en rouge.'}</p>
        <div class="slots box-err">${grid}</div></fieldset>
      <fieldset class="f" data-f="bottle"><legend>Collyre utilisé actuellement</legend><div class="bottles box-err">${bottles}</div></fieldset>
      <button class="submit" type="submit">Confirmer le rendez-vous</button>`;
  },
  setup(root) { pickGroup(root, '.slot', 'slot'); pickGroup(root, '.bottle', 'bottle'); },
  validate(root) {
    const e = [];
    if (!norm(val(root, 'nom')).includes('martin')) e.push({ f: 'nom', msg: 'Indiquez votre nom : Lucas Martin.' });
    const s = root.dataset.slot;
    const btn = s && root.querySelector(`.slot[data-v="${s}"]`);
    if (!s) e.push({ f: 'slot', msg: 'Choisissez un créneau.' });
    else if (btn.dataset.free === '0') e.push({ f: 'slot', msg: 'Ce créneau est complet : choisissez un créneau libre.' });
    else if (s !== 'Jeu-14h') e.push({ f: 'slot', msg: 'Ce n\'est pas le premier créneau libre du jeudi.' });
    if (root.dataset.bottle !== 'vert') e.push({ f: 'bottle', msg: root.dataset.bottle ? 'Ce n\'est pas le collyre au bouchon vert.' : 'Choisissez votre collyre.' });
    return e;
  },
  debrief: {
    bad: [['Créneaux libres et complets distingués seulement par le vert et le rouge', '1.4.1'],
          ['Flacons reconnaissables seulement à la couleur du bouchon', '1.4.1'],
          ['Erreurs signalées par une bordure rouge, sans texte', '1.4.1 · 3.3.1']],
    good: [['Un texte (« Libre », « Complet ») et un motif barré en plus de la couleur', '1.4.1'],
           ['Le nom de la couleur écrit à côté du bouchon', '1.4.1'],
           ['Messages d\'erreur écrits, avec une icône', '3.3.1']],
    real: 'Environ 8 % des hommes et 0,5 % des femmes ont une vision des couleurs atypique, le plus souvent sur l\'axe rouge-vert. Beaucoup ne le découvrent qu\'à l\'âge adulte. Les bouchons des collyres contre le glaucome sont réellement codés par couleur, et les confusions sont connues. Essayez les autres types avec le menu « Type » du bandeau.'
  }
},

/* ───────────────────────── VUE : DMLA ───────────────────────── */
{
  id: 'dmla', cat: 'Vue', title: 'DMLA',
  persona: 'Jeanne, 74 ans, dégénérescence maculaire. Elle renouvelle sa carte de transport.',
  how: 'Une tache masque le centre de votre vision : elle suit la souris (ou l\'élément actif au clavier). Votre vision périphérique, elle, fonctionne.',
  effect: 'dmla',
  site: 'Réseau Transports',
  errorMode: 'banner',
  mission: good => `<p>Renouvelez votre carte de transport.</p><ul>
    <li>Numéro de carte : <span class="big-num"><b>7302 8841 5519</b></span></li>
    <li>Date de naissance : <b>12/03/1951</b></li>
    <li>Forfait : <b>Senior Liberté, zones 1 à 5</b></li></ul>`,
  form(good) {
    const opts = [['lib13', 'Liberté', '1 à 3'], ['lib15', 'Liberté', '1 à 5'], ['sol15', 'Solidarité', '1 à 5'], ['lib25', 'Liberté', '2 à 5'], ['ann15', 'Annuel', '1 à 5'], ['lib14', 'Liberté', '1 à 4']];
    const list = opts.map(([v, n, z]) => good
      ? `<label><input type="radio" name="tarif" value="${v}"> <span>Senior <b>${n}</b> — zones <b>${z}</b></span></label>`
      : `<label><input type="radio" name="tarif" value="${v}"> Forfait Senior ${n} — zones ${z} — tarif réduit sous conditions de ressources ou d'âge</label>`).join('');
    return good ? `
      <div class="f" data-f="num"><label for="d-num">Numéro de carte${req(good)}</label><span class="hint">12 chiffres, au dos de la carte. Les espaces sont acceptés.</span><input id="d-num" name="num" type="text" inputmode="numeric" autocomplete="off"></div>
      <div class="f" data-f="naiss"><label for="d-naiss">Date de naissance${req(good)}</label><span class="hint">Exemple : 25/12/1950</span><input id="d-naiss" name="naiss" type="text" autocomplete="off"></div>
      <fieldset class="f tarifs" data-f="tarif"><legend>Forfait${req(good)}</legend>${list}</fieldset>
      <button class="submit" type="submit">Renouveler ma carte</button>`
    : `
      <div class="f" data-f="num"><input name="num" type="text" placeholder="N° de carte" autocomplete="off"></div>
      <div class="f" data-f="naiss"><input name="naiss" type="text" placeholder="JJ/MM/AAAA" autocomplete="off"></div>
      <fieldset class="f tarifs" data-f="tarif"><legend style="font-size:13px">Sélectionnez votre forfait</legend>${list}</fieldset>
      <button class="submit" type="submit" style="font-size:13px;padding:6px 14px">Valider</button>`;
  },
  validate(root) {
    const e = [];
    if (digits(val(root, 'num')) !== '730288415519') e.push({ f: 'num', msg: 'Numéro de carte incorrect : 7302 8841 5519.' });
    if (digits(val(root, 'naiss')) !== '12031951') e.push({ f: 'naiss', msg: 'Date de naissance incorrecte : 12/03/1951.' });
    const t = checkedVal(root, 'tarif');
    if (t !== 'lib15') e.push({ f: 'tarif', msg: t ? 'Ce n\'est pas le forfait Senior Liberté zones 1 à 5.' : 'Choisissez un forfait.' });
    return e;
  },
  debrief: {
    bad: [['Texte gris clair de 13 px : contraste insuffisant', '1.4.3'],
          ['Pas d\'étiquette : la consigne est dans le champ et disparaît à la saisie', '3.3.2'],
          ['Six options longues qui ne diffèrent que d\'un ou deux mots', ''],
          ['Un message d\'erreur vague, loin des champs', '3.3.1']],
    good: [['Grand texte, fort contraste : lisible avec la vision périphérique', '1.4.3 · 1.4.4'],
           ['Étiquettes visibles et exemple de format', '3.3.2'],
           ['Options courtes, ce qui change est mis en gras', ''],
           ['L\'erreur est indiquée sous le champ concerné', '3.3.1']],
    real: 'La DMLA est la première cause de malvoyance après 50 ans en France (environ 1,5 million de personnes). La vision centrale disparaît, la périphérie reste. Les personnes apprennent à regarder « à côté » (vision excentrée) : essayez de placer la souris à côté du texte plutôt que dessus. Zoom, loupes et synthèse vocale sont très utilisés, d\'où l\'importance d\'une page qui s\'agrandit sans se casser.'
  }
},

/* ───────────────────────── VUE : glaucome ───────────────────────── */
{
  id: 'glaucome', cat: 'Vue', title: 'Glaucome',
  persona: 'Karim, 58 ans, glaucome avancé. Il se fait livrer ses courses.',
  how: 'Vision en tunnel : vous ne voyez qu\'une petite zone autour de la souris (ou de l\'élément actif au clavier). Le reste de l\'écran est noir.',
  effect: 'glau',
  site: 'MonMarché livraison',
  errorMode: 'corner',
  mission: () => `<p>Renseignez votre adresse de livraison.</p><ul>
    <li>Nom : <b>Karim Benali</b></li>
    <li>Adresse : <b>12 rue des Lilas, 69003 Lyon</b></li>
    <li>Créneau : <b>samedi matin</b></li>
    <li>Digicode : <b>4B21</b></li></ul>`,
  form(good) {
    const cren = [['sam-matin', 'Samedi matin (9h–12h)'], ['sam-am', 'Samedi après-midi (14h–18h)'], ['lun-soir', 'Lundi soir (18h–21h)']]
      .map(([v, l]) => `<label><input type="radio" name="cren" value="${v}"> ${l}</label>`).join(good ? '' : '<br>');
    if (good) return `
      <div class="f" data-f="nom"><label for="g-nom">Nom${req(true)}</label><input id="g-nom" name="nom" type="text" autocomplete="off"></div>
      <div class="f" data-f="rue"><label for="g-rue">Numéro et rue${req(true)}</label><input id="g-rue" name="rue" type="text" autocomplete="off"></div>
      <div class="f" data-f="cp"><label for="g-cp">Code postal${req(true)}</label><input id="g-cp" name="cp" type="text" inputmode="numeric" autocomplete="off"></div>
      <div class="f" data-f="ville"><label for="g-ville">Ville${req(true)}</label><input id="g-ville" name="ville" type="text" autocomplete="off"></div>
      <div class="f" data-f="digi"><label for="g-digi">Digicode${req(true)}</label><input id="g-digi" name="digi" type="text" autocomplete="off"></div>
      <fieldset class="f slotpick" data-f="cren"><legend>Créneau de livraison${req(true)}</legend>${cren}</fieldset>
      <button class="submit" type="submit">Valider la livraison</button>`;
    return `<div class="spread">
      <div class="f" data-f="nom" style="grid-column:1"><label>Nom</label><input name="nom" type="text" autocomplete="off"></div>
      <div class="f" data-f="rue" style="grid-column:2"><label>Adresse</label><input name="rue" type="text" autocomplete="off"></div>
      <div class="f" data-f="cp" style="grid-column:3"><label>CP</label><input name="cp" type="text" autocomplete="off"></div>
      <div class="f" data-f="ville" style="grid-column:1"><label>Ville</label><input name="ville" type="text" autocomplete="off"></div>
      <fieldset class="f" data-f="cren" style="grid-column:2"><legend>Créneau</legend>${cren}</fieldset>
      <div class="f f-far" data-f="digi" style="grid-column:3;margin-top:120px"><label>Digicode / interphone</label><input name="digi" type="text" autocomplete="off"></div>
      <div style="grid-column:1"><button class="submit" type="submit">OK</button></div>
    </div>`;
  },
  validate(root) {
    const e = [];
    if (!norm(val(root, 'nom')).includes('benali')) e.push({ f: 'nom', msg: 'Nom attendu : Karim Benali.' });
    if (!norm(val(root, 'rue')).includes('12 rue des lilas')) e.push({ f: 'rue', msg: 'Adresse attendue : 12 rue des Lilas.' });
    if (digits(val(root, 'cp')) !== '69003') e.push({ f: 'cp', msg: 'Code postal attendu : 69003.' });
    if (norm(val(root, 'ville')) !== 'lyon') e.push({ f: 'ville', msg: 'Ville attendue : Lyon.' });
    if (checkedVal(root, 'cren') !== 'sam-matin') e.push({ f: 'cren', msg: 'Choisissez le créneau du samedi matin.' });
    if (val(root, 'digi').replace(/\s/g, '').toUpperCase() !== '4B21') e.push({ f: 'digi', msg: 'Le digicode est obligatoire : 4B21.' });
    return e;
  },
  debrief: {
    bad: [['Champs éparpillés sur toute la largeur de l\'écran', '1.3.2'],
          ['Message d\'erreur dans un coin, loin des champs', '3.3.1'],
          ['Notification qui disparaît toute seule, en bas à droite', '2.2.1'],
          ['Bouton d\'envoi isolé, loin du dernier champ', '']],
    good: [['Une seule colonne étroite : un parcours de haut en bas', '1.3.2'],
           ['Résumé des erreurs en haut + message sous chaque champ', '3.3.1'],
           ['Aucun message éphémère', '2.2.1'],
           ['Champs obligatoires annoncés dans l\'étiquette', '3.3.2']],
    real: 'En France, environ un million de personnes ont un glaucome, et une partie l\'ignore : la perte commence par la périphérie, sans douleur, et le cerveau compense longtemps. Les personnes balaient l\'écran du regard ; tout ce qui apparaît loin du point fixé (pop-ups, notifications, erreurs) passe facilement inaperçu.'
  }
},

/* ───────────────────────── VUE : cataracte ───────────────────────── */
{
  id: 'cataracte', cat: 'Vue', title: 'Cataracte',
  persona: 'Monique, 70 ans, cataracte aux deux yeux, opération prévue dans six mois. Elle s\'inscrit à la médiathèque.',
  how: 'Vision voilée et jaunie, contrastes écrasés, éblouissement.',
  effect: 'cata',
  site: 'Médiathèque municipale',
  errorMode: 'banner',
  mission: () => `<p>Inscrivez-vous à la médiathèque.</p><ul>
    <li>Prénom : <b>Monique</b> · Nom : <b>Roux</b></li>
    <li>E-mail : <b>monique.roux@exemple.fr</b></li>
    <li>Carte : <b>Adulte</b></li>
    <li><b>Ne vous abonnez pas</b> à la lettre d'information</li></ul>`,
  form(good) {
    const cards = ['Jeune', 'Adulte', 'Famille', 'Senior'].map(c => `<button type="button" class="cardopt" data-v="${norm(c)}" aria-pressed="false">${c}</button>`).join('');
    const field = (name, label, type = 'text') => good
      ? `<div class="f" data-f="${name}"><label for="k-${name}">${label}${req(true)}</label><input id="k-${name}" name="${name}" type="${type}" autocomplete="off"></div>`
      : `<div class="f" data-f="${name}"><input name="${name}" type="${type}" placeholder="${label}" autocomplete="off"></div>`;
    return `
      <div class="row">${field('prenom', 'Prénom')}${field('nom', 'Nom')}</div>
      ${field('email', 'Adresse e-mail', 'email')}
      <fieldset class="f" data-f="carte"><legend>Type de carte</legend><div class="cards box-err">${cards}</div></fieldset>
      <div class="f" data-f="nl"><label class="nl"><input type="checkbox" name="nl" ${good ? '' : 'checked'}> Je souhaite recevoir la lettre d'information et les offres de nos partenaires</label></div>
      <button class="submit" type="submit">S'inscrire</button>`;
  },
  setup(root) { pickGroup(root, '.cardopt', 'carte'); },
  validate(root) {
    const e = [];
    if (norm(val(root, 'prenom')) !== 'monique') e.push({ f: 'prenom', msg: 'Prénom attendu : Monique.' });
    if (norm(val(root, 'nom')) !== 'roux') e.push({ f: 'nom', msg: 'Nom attendu : Roux.' });
    if (norm(val(root, 'email')) !== 'monique.roux@exemple.fr') e.push({ f: 'email', msg: 'E-mail attendu : monique.roux@exemple.fr' });
    if (root.dataset.carte !== 'adulte') e.push({ f: 'carte', msg: 'Choisissez la carte Adulte.' });
    if (root.querySelector('[name="nl"]').checked) e.push({ f: 'nl', msg: 'La case de la lettre d\'information est cochée : décochez-la.' });
    return e;
  },
  debrief: {
    bad: [['Gris clair sur fond clair, partout', '1.4.3'],
          ['Bordures des champs presque invisibles', '1.4.11'],
          ['Bouton pâle qui ressemble à un bouton désactivé', '1.4.11'],
          ['Option choisie à peine plus foncée que les autres', '1.4.11'],
          ['Case d\'abonnement précochée et quasi invisible (dark pattern)', '']],
    good: [['Texte foncé, contraste d\'au moins 4,5:1', '1.4.3'],
           ['Bordures et états visibles (contraste ≥ 3:1)', '1.4.11'],
           ['Sélection marquée par une coche et une couleur franche', '1.4.1'],
           ['Rien n\'est précoché', '']],
    real: 'La cataracte touche une grande partie des plus de 65 ans. C\'est l\'opération la plus pratiquée en France (plus de 800 000 par an), mais on vit souvent des mois voire des années avec avant d\'être opéré. Vision voilée, couleurs jaunies, éblouissement : les faibles contrastes disparaissent. Les designs « épurés » en gris clair sont parmi les obstacles les plus courants.'
  }
},

/* ───────────────────────── VUE : lecteur d'écran ───────────────────────── */
{
  id: 'lecteur', cat: 'Vue', title: 'Lecteur d\'écran',
  persona: 'Paul, 45 ans, aveugle depuis l\'enfance. Il fait ses courses en ligne avec un lecteur d\'écran.',
  how: 'L\'écran est noir. Un lecteur d\'écran lit à voix haute (et en sous-titres) l\'élément sur lequel vous êtes. Tab et Maj+Tab : passer d\'un élément actif à l\'autre. Flèches ↓ ↑ : lire la page ligne par ligne. Entrée ou Espace : activer. Mettez le son.',
  effect: 'sr',
  site: 'MonPanier',
  errorMode: 'banner',
  mission: () => `<p>Validez votre commande de courses.</p><ul>
    <li>Code postal : <b>75011</b> · Ville : <b>Paris</b></li>
    <li>Créneau : <b>mardi, 18 h – 20 h</b></li>
    <li>Paiement : <b>à la livraison</b></li></ul>`,
  before(good) {
    const card = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 6h18v12H3z" fill="none" stroke="#333" stroke-width="2"/></svg>');
    return good
      ? `<div class="topbar"><a href="#"><img src="${card}" alt="MonPanier, accueil" width="24" height="24"></a><span><button type="button" aria-label="Rechercher">🔍</button><button type="button" aria-label="Panier, 12 articles">🛒</button><button type="button" aria-label="Menu">☰</button></span></div><h2>Livraison de votre commande</h2>`
      : `<div class="topbar"><a href="#"><img src="${card}" data-file="logo_final_v3.png" width="24" height="24"></a><span><button type="button">🔍</button><button type="button">🛒</button><button type="button">☰</button></span></div><div class="fake-h">Livraison de votre commande</div>`;
  },
  form(good) {
    const days = [['lun', 'Lundi'], ['mar', 'Mardi'], ['mer', 'Mercredi']], hrs = [['18', '18 h – 20 h'], ['20', '20 h – 22 h']];
    if (good) return `
      <div class="f" data-f="cp"><label for="r-cp">Code postal</label><input id="r-cp" name="cp" type="text" required aria-required="true" autocomplete="off"></div>
      <div class="f" data-f="ville"><label for="r-ville">Ville</label><input id="r-ville" name="ville" type="text" required aria-required="true" autocomplete="off"></div>
      <fieldset class="f radios" data-f="creneau"><legend>Créneau de livraison</legend>${days.map(([d, D]) => hrs.map(([h, H]) => `<label><input type="radio" name="creneau" value="${d}-${h}"> ${D}, ${H}</label>`).join('')).join('')}</fieldset>
      <fieldset class="f radios" data-f="paiement"><legend>Paiement</legend><label><input type="radio" name="paiement" value="carte"> Carte bancaire, maintenant</label><label><input type="radio" name="paiement" value="livraison"> À la livraison</label></fieldset>
      <button class="submit" type="submit">Valider la commande</button>`;
    return `
      <div class="f" data-f="cp"><div class="lab">Code postal</div><input name="cp" type="text" autocomplete="off"></div>
      <div class="f" data-f="ville"><div class="lab">Ville</div><input name="ville" type="text" autocomplete="off"></div>
      <div class="f" data-f="creneau"><div class="lab">Créneau</div><div class="days box-err">${days.map(([d, D]) => `<div class="day-col"><div class="day-h">${D}</div>${hrs.map(([h, H]) => `<div class="chipdiv" tabindex="0" data-v="${d}-${h}">${H}</div>`).join('')}</div>`).join('')}</div></div>
      <div class="f" data-f="paiement"><div class="lab">Paiement</div><div class="icons box-err"><button type="button" class="ico" data-v="carte">💳</button><button type="button" class="ico" data-v="livraison">🚚</button></div></div>
      <p class="links">Pour vider le panier, <a href="#" class="vider">cliquez ici</a>.</p>
      <p class="links">Pour valider votre commande, <a href="#" class="valider">cliquez ici</a>.</p>`;
  },
  setup(root, good, api) {
    root.querySelectorAll('a[href="#"]').forEach(a => a.addEventListener('click', e => e.preventDefault()));
    if (good) return;
    root.querySelectorAll('.chipdiv').forEach(c => {
      c.addEventListener('click', () => { root.querySelectorAll('.chipdiv').forEach(x => x.classList.remove('sel')); c.classList.add('sel'); root.dataset.creneau = c.dataset.v; });
      c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.click(); } });
    });
    pickGroup(root, '.ico', 'paiement');
    root.querySelector('.valider').addEventListener('click', () => root.querySelector('#lvform').requestSubmit());
    root.querySelector('.vider').addEventListener('click', () => {
      root.querySelectorAll('input').forEach(i => i.value = ''); delete root.dataset.creneau; delete root.dataset.paiement;
      root.querySelectorAll('.sel').forEach(x => x.classList.remove('sel'));
    });
  },
  validate(root, good) {
    const e = [];
    if (digits(val(root, 'cp')) !== '75011') e.push({ f: 'cp', msg: 'Code postal attendu : 75011.' });
    if (norm(val(root, 'ville')) !== 'paris') e.push({ f: 'ville', msg: 'Ville attendue : Paris.' });
    const c = good ? checkedVal(root, 'creneau') : root.dataset.creneau;
    if (c !== 'mar-18') e.push({ f: 'creneau', msg: c ? 'Ce n\'est pas le créneau du mardi 18 h – 20 h.' : 'Choisissez un créneau.' });
    const p = good ? checkedVal(root, 'paiement') : root.dataset.paiement;
    if (p !== 'livraison') e.push({ f: 'paiement', msg: p ? 'Ce n\'est pas le paiement à la livraison.' : 'Choisissez un mode de paiement.' });
    return e;
  },
  debrief: {
    bad: [['Champs sans étiquette : « zone d\'édition », sans savoir laquelle', '1.3.1 · 4.1.2'],
          ['Boutons-icônes sans nom : « bouton, bouton, bouton »', '1.1.1 · 4.1.2'],
          ['Créneaux « maison » : ni rôle, ni état, le jour n\'est pas annoncé', '1.3.1 · 4.1.2'],
          ['Deux liens « cliquez ici », dont un qui vide le panier', '2.4.4'],
          ['Erreur affichée à l\'écran mais jamais annoncée', '4.1.3']],
    good: [['Chaque champ a une étiquette reliée', '1.3.1 · 3.3.2'],
           ['Images et boutons-icônes ont un nom', '1.1.1 · 4.1.2'],
           ['Boutons radio natifs regroupés sous une légende : rôle, état et position annoncés', '1.3.1 · 4.1.2'],
           ['Liens et boutons qui disent ce qu\'ils font', '2.4.4'],
           ['Erreurs annoncées dès l\'envoi', '4.1.3 · 3.3.1']],
    real: 'Plus d\'un million de personnes vivent avec une déficience visuelle en France. Les utilisateurs expérimentés de lecteurs d\'écran (NVDA, JAWS, VoiceOver, TalkBack) écoutent souvent la voix à deux ou trois fois la vitesse normale et sautent de titre en titre : ce qui les bloque, ce n\'est pas l\'écran noir, c\'est un code mal balisé. Les mêmes balises servent aussi à la commande vocale, aux assistants et au référencement.'
  }
},

/* ───────────────────────── MOTRICITÉ : tremblements ───────────────────────── */
{
  id: 'tremblements', cat: 'Motricité', title: 'Tremblements',
  persona: 'Bernard, 67 ans, maladie de Parkinson. Il commande ses médicaments en ligne.',
  how: 'Votre pointeur tremble, et il arrive qu\'une touche soit frappée deux fois. Le clic part là où se trouve le pointeur au moment où vous appuyez.',
  effect: 'tremor',
  site: 'Pharma Express',
  errorMode: 'banner',
  mission: () => `<p>Commandez vos médicaments en retrait.</p><ul>
    <li>Quantité : <b>3 boîtes</b></li>
    <li>Retrait : <b>le 18 décembre</b></li>
    <li>À la <b>Pharmacie du Marché</b></li>
    <li>Cochez <b>« J'ai lu la notice »</b>, puis validez</li></ul>`,
  form(good) {
    let cal = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(d => `<span style="text-align:center;font-size:${good ? 14 : 10}px">${d}</span>`).join('');
    cal += '<span></span>'; // le 1er décembre 2026 est un mardi
    for (let d = 1; d <= 31; d++) {
      const off = d < 17 || d % 7 === 6; // dimanches : 6, 13, 20, 27
      cal += `<button type="button" class="day" data-v="${d}" ${off ? 'disabled' : ''} aria-pressed="false" ${good ? `aria-label="${d} décembre"` : ''}>${d}</button>`;
    }
    const ph = [['gare', 'Pharmacie de la Gare'], ['marche', 'Pharmacie du Marché'], ['centre', 'Pharmacie du Centre']]
      .map(([v, l]) => `<label><input type="radio" name="pharma" value="${v}"> ${l}</label>`).join('');
    const sz = good ? 18 : 13;
    return `
      <div class="f" data-f="qty"><span class="lab" style="font-size:${sz}px">Paracétamol 1000 mg — 8 comprimés</span>
        <div class="qty"><button type="button" class="qbtn" data-d="-1" aria-label="Retirer une boîte">−</button><span class="qval" aria-live="polite">1</span><button type="button" class="qbtn" data-d="1" aria-label="Ajouter une boîte">+</button>${good ? '<span class="hint">boîtes</span>' : ''}</div></div>
      <fieldset class="f" data-f="day"><legend style="font-size:${sz}px">Date de retrait — décembre 2026</legend><div class="cal box-err">${cal}</div></fieldset>
      <fieldset class="f pharma" data-f="pharma"><legend style="font-size:${sz}px">Pharmacie</legend>${ph}</fieldset>
      <div class="f" data-f="notice"><label class="notice"><input type="checkbox" name="notice"> J'ai lu la notice</label></div>
      <div class="actions">${good
        ? '<button class="submit" type="submit">Valider la commande</button><button type="button" class="clear">Vider le panier</button>'
        : '<button type="button" class="clear">Vider le panier</button><button class="submit" type="submit">Valider</button>'}</div>`;
  },
  setup(root, good, api) {
    root.dataset.qty = '1';
    const out = root.querySelector('.qval');
    root.querySelectorAll('.qbtn').forEach(b => b.addEventListener('click', () => {
      const q = Math.max(0, Math.min(9, +root.dataset.qty + +b.dataset.d));
      root.dataset.qty = q; out.textContent = q;
    }));
    pickGroup(root, '.day', 'day');
    const clear = root.querySelector('.clear');
    let armed = null;
    const doClear = () => {
      root.dataset.qty = '0'; out.textContent = '0'; delete root.dataset.day;
      root.querySelectorAll('.day.sel').forEach(x => x.classList.remove('sel'));
      root.querySelectorAll('input').forEach(i => i.checked = false);
      api.notice('🗑 Panier vidé');
    };
    clear.addEventListener('click', () => {
      if (!good) return doClear();
      if (armed) { clearTimeout(armed); armed = null; clear.textContent = 'Vider le panier'; return doClear(); }
      clear.textContent = 'Confirmer : tout vider ?';
      armed = setTimeout(() => { armed = null; clear.textContent = 'Vider le panier'; }, 3500);
    });
  },
  validate(root) {
    const e = [];
    if (root.dataset.qty !== '3') e.push({ f: 'qty', msg: `Quantité : ${root.dataset.qty} boîte(s), il en faut 3.` });
    if (root.dataset.day !== '18') e.push({ f: 'day', msg: root.dataset.day ? 'Ce n\'est pas le 18 décembre.' : 'Choisissez une date de retrait.' });
    if (checkedVal(root, 'pharma') !== 'marche') e.push({ f: 'pharma', msg: 'Choisissez la Pharmacie du Marché.' });
    if (!root.querySelector('[name="notice"]').checked) e.push({ f: 'notice', msg: 'Cochez « J\'ai lu la notice ».' });
    return e;
  },
  debrief: {
    bad: [['Boutons de 16 px, collés les uns aux autres', '2.5.8'],
          ['Calendrier aux cases minuscules', '2.5.8'],
          ['« Vider le panier » collé à « Valider », sans confirmation', '3.3.4'],
          ['Cases à cocher de 11 px', '2.5.8']],
    good: [['Cibles d\'au moins 44 px, bien espacées', '2.5.5 · 2.5.8'],
           ['Tout le libellé est cliquable, pas seulement la case', '1.3.1'],
           ['Action destructive éloignée et confirmée', '3.3.4'],
           ['Tout fonctionne aussi au clavier', '2.1.1']],
    real: 'Environ 270 000 personnes vivent avec la maladie de Parkinson en France, et le tremblement essentiel est encore plus répandu. Le tremblement s\'aggrave souvent avec le stress et la fatigue… ou un chronomètre. Beaucoup utilisent le clavier, la commande vocale ou des réglages système (filtre des touches répétées, délai de clic). Ici aussi, la touche Tab fonctionnait : l\'avez-vous essayée ?'
  }
},

/* ───────────────────────── MOTRICITÉ : clavier seul ───────────────────────── */
{
  id: 'clavier', cat: 'Motricité', title: 'Clavier seul',
  persona: 'Sofia, 29 ans, ne peut pas utiliser de souris depuis un accident. Elle s\'inscrit à une association.',
  how: 'La souris est désactivée dans la page. Utilisez Tab et Maj+Tab pour vous déplacer, Entrée, Espace et les flèches pour agir.',
  effect: 'keyboard',
  site: 'Les Amis du Rail',
  errorMode: 'banner',
  mission: () => `<p>Adhérez à l'association.</p><ul>
    <li>Nom : <b>Sofia Lopes</b></li>
    <li>E-mail : <b>sofia.lopes@exemple.fr</b></li>
    <li>Pays : <b>Belgique</b></li>
    <li>Acceptez la charte, puis envoyez</li></ul>`,
  form(good) {
    const pays = ['France', 'Belgique', 'Suisse', 'Canada', 'Luxembourg'];
    if (good) return `
      <div class="f" data-f="nom"><label for="b-nom">Nom${req(true)}</label><input id="b-nom" name="nom" type="text" autocomplete="off"></div>
      <div class="f" data-f="email"><label for="b-email">E-mail${req(true)}</label><input id="b-email" name="email" type="email" autocomplete="off"></div>
      <div class="f" data-f="pays"><label for="b-pays">Pays${req(true)}</label><select id="b-pays" name="pays"><option value="">Choisir…</option>${pays.map(p => `<option>${p}</option>`).join('')}</select></div>
      <div class="f" data-f="cgu"><label class="cgu"><input type="checkbox" name="cgu"> J'accepte la charte de l'association</label></div>
      <button class="submit" type="submit">Envoyer mon adhésion</button>`;
    return `
      <div class="f" data-f="nom"><label>Nom</label><input name="nom" type="text" autocomplete="off"></div>
      <div class="f" data-f="email"><label>E-mail</label><input name="email" type="email" tabindex="2" autocomplete="off"></div>
      <div class="f" data-f="pays"><label>Pays</label><div class="dd box-err" tabindex="0"><span class="dd-val">Choisir…</span><ul class="dd-list" hidden>${pays.map(p => `<li>${p}</li>`).join('')}</ul></div></div>
      <div class="f" data-f="cgu"><div class="fakecheck" tabindex="0"><span class="bx box-err"></span> J'accepte la charte de l'association</div></div>
      <button class="submit" type="submit" tabindex="1">Envoyer</button>`;
  },
  before(good) {
    const nav = ['Accueil', 'L\'association', 'Agenda', 'Sorties', 'Voyages', 'Maquettes', 'Archives', 'Photos', 'Boutique', 'Partenaires', 'Presse', 'Contact'];
    return `${good ? '<a href="#adhesion" class="skip">Aller au formulaire</a>' : ''}
      <nav class="nav">${nav.map(n => `<a href="#">${n}</a>`).join('')}</nav>
      <div class="promo">🚂 Sortie vapeur le 14 janvier ! <a href="#">Programme</a> <a href="#">Tarifs</a> <a href="#">S'inscrire à la sortie</a></div>
      <h3 id="adhesion" tabindex="-1" style="font-size:${good ? 22 : 16}px">Bulletin d'adhésion</h3>`;
  },
  setup(root, good) {
    root.querySelectorAll('a[href="#"]').forEach(a => a.addEventListener('click', e => e.preventDefault()));
    const skip = root.querySelector('.skip');
    if (skip) skip.addEventListener('click', e => { e.preventDefault(); root.querySelector('#adhesion').focus(); });
    if (good) return;
    const dd = root.querySelector('.dd'), list = dd.querySelector('.dd-list'), items = [...list.children];
    let hl = -1;
    const paint = () => items.forEach((li, i) => li.classList.toggle('hl', i === hl));
    dd.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (list.hidden) { list.hidden = false; hl = Math.max(0, hl); paint(); }
        else { if (hl >= 0) { root.dataset.pays = items[hl].textContent; dd.querySelector('.dd-val').textContent = items[hl].textContent; } list.hidden = true; }
      } else if (!list.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault(); hl = (hl + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; paint();
      } else if (e.key === 'Escape') list.hidden = true;
    });
    dd.addEventListener('blur', () => { list.hidden = true; });
    const fc = root.querySelector('.fakecheck');
    fc.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); root.dataset.cgu = root.dataset.cgu ? '' : '1'; fc.querySelector('.bx').textContent = root.dataset.cgu ? '✓' : ''; }
    });
  },
  validate(root, good) {
    const e = [];
    if (norm(val(root, 'nom')) !== 'sofia lopes') e.push({ f: 'nom', msg: 'Nom attendu : Sofia Lopes.' });
    if (norm(val(root, 'email')) !== 'sofia.lopes@exemple.fr') e.push({ f: 'email', msg: 'E-mail attendu : sofia.lopes@exemple.fr' });
    const p = good ? val(root, 'pays') : root.dataset.pays;
    if (p !== 'Belgique') e.push({ f: 'pays', msg: 'Choisissez la Belgique.' });
    const c = good ? root.querySelector('[name="cgu"]').checked : !!root.dataset.cgu;
    if (!c) e.push({ f: 'cgu', msg: 'Acceptez la charte de l\'association.' });
    return e;
  },
  debrief: {
    bad: [['Aucun focus visible : impossible de savoir où l\'on est', '2.4.7'],
          ['Ordre de tabulation incohérent (le bouton Envoyer passe en premier)', '2.4.3'],
          ['15 liens à traverser avant le formulaire, pas de lien d\'évitement', '2.4.1'],
          ['Liste et case « maison » qui ne réagissent qu\'à Entrée (pas à Espace)', '2.1.1 · 4.1.2']],
    good: [['Focus très visible', '2.4.7'],
           ['Ordre de tabulation = ordre de lecture', '2.4.3'],
           ['Premier Tab : « Aller au formulaire »', '2.4.1'],
           ['Composants natifs (liste, case à cocher) qui marchent d\'office au clavier', '2.1.1 · 4.1.2']],
    real: 'Le clavier, ou ce qui l\'émule (contacteurs, commande vocale, joystick, suivi du regard), est l\'outil de nombreuses personnes avec un handicap moteur, et de toutes les personnes aveugles qui utilisent un lecteur d\'écran. Un poignet dans le plâtre ou un trackpad en panne suffisent aussi à s\'en rendre compte.'
  }
},

/* ───────────────────────── NEURODÉVELOPPEMENT : dyslexie ───────────────────────── */
{
  id: 'dyslexie', cat: 'Neurodéveloppement', title: 'Dyslexie',
  persona: 'Thomas, 41 ans, dyslexique. Il inscrit sa fille à la cantine.',
  how: 'Pendant la lecture, des lettres s\'inversent (b/d, p/q) et l\'ordre des lettres se mélange à l\'intérieur des mots. Les champs que vous tapez, eux, restent normaux.',
  effect: 'dyslexia',
  site: 'Mairie — Services périscolaires',
  errorMode: 'banner',
  mission: () => `<p>Inscrivez votre fille à la cantine.</p><ul>
    <li>Référence du dossier : <b class="ref">bq-8pd9-db6</b></li>
    <li>Enfant : <b>Chloé Bernard</b>, classe de <b>CE2 B</b></li>
    <li>Jours : <b>lundi, mardi et jeudi</b></li>
    <li>Allergie : <b>arachide</b></li></ul>`,
  form(good) {
    const classes = ['CE1 B', 'CE2 A', 'CE2 B', 'CM1 B', 'CE2 D'];
    const jours = ['lundi', 'mardi', 'jeudi', 'vendredi'];
    if (good) return `
      <div class="intro"><p>Ce formulaire prend environ 2 minutes.</p><ol><li>Vérifiez le dossier.</li><li>Choisissez la classe et les jours.</li><li>Indiquez les allergies.</li></ol></div>
      <div class="f" data-f="ref"><label for="y-ref">Référence du dossier</label><span class="hint">Remplie automatiquement depuis le lien reçu par e-mail.</span><input id="y-ref" name="ref" type="text" value="bq-8pd9-db6" readonly></div>
      <div class="f" data-f="enfant"><label for="y-enfant">Prénom et nom de l'enfant${req(true)}</label><input id="y-enfant" name="enfant" type="text" autocomplete="off"></div>
      <div class="f" data-f="classe"><label for="y-classe">Classe${req(true)}</label><select id="y-classe" name="classe"><option value="">Choisir…</option>${classes.map(c => `<option>${c}</option>`).join('')}</select></div>
      <fieldset class="f jours" data-f="jours"><legend>Jours de cantine${req(true)}</legend>${jours.map(j => `<label><input type="checkbox" name="jours" value="${j}"> ${j[0].toUpperCase() + j.slice(1)}</label>`).join('')}</fieldset>
      <div class="f" data-f="allergie"><label for="y-all">Allergie alimentaire</label><span class="hint">Pas besoin d'une orthographe parfaite : choisissez dans la liste ou tapez librement.</span><input id="y-all" name="allergie" type="text" list="y-all-list" autocomplete="off">
        <datalist id="y-all-list"><option>Arachide</option><option>Fruits à coque</option><option>Gluten</option><option>Lait</option><option>Œuf</option><option>Poisson</option></datalist></div>
      <button class="submit" type="submit">Envoyer l'inscription</button>`;
    return `
      <p class="pavé">Conformément au règlement intérieur de la restauration scolaire adopté par délibération du conseil municipal, les responsables légaux sont tenus de procéder à l'inscription de l'enfant préalablement à toute fréquentation du service, en renseignant l'intégralité des rubriques ci-dessous. La référence du dossier doit être recopiée à l'identique telle qu'elle figure sur le courrier de confirmation. La classe correspond à celle mentionnée sur le certificat de scolarité. Les allergies alimentaires doivent être déclarées en respectant la terminologie médicale ; toute déclaration non conforme ne pourra être prise en compte par le prestataire.</p>
      <div class="f" data-f="ref"><label>RÉFÉRENCE DU DOSSIER</label><input name="ref" type="text" autocomplete="off"></div>
      <div class="f" data-f="enfant"><label>NOM ET PRÉNOM DE L'ENFANT</label><input name="enfant" type="text" autocomplete="off"></div>
      <fieldset class="f" data-f="classe"><legend>CLASSE</legend><div class="inline">${classes.map(c => `<label><input type="radio" name="classe" value="${c}"> ${c}</label>`).join('')}</div></fieldset>
      <fieldset class="f" data-f="jours"><legend>JOURS DE FRÉQUENTATION</legend><div class="inline">${jours.map(j => `<label><input type="checkbox" name="jours" value="${j}"> ${j.toUpperCase()}</label>`).join('')}</div></fieldset>
      <div class="f" data-f="allergie"><label>ALLERGIES (TERMINOLOGIE MÉDICALE)</label><input name="allergie" type="text" autocomplete="off"></div>
      <button class="submit" type="submit">VALIDER</button>`;
  },
  validate(root, good) {
    const e = [];
    if (norm(val(root, 'ref')).replace(/[^a-z0-9]/g, '') !== 'bq8pd9db6') e.push({ f: 'ref', msg: 'La référence ne correspond à aucun dossier.' });
    const enf = norm(val(root, 'enfant'));
    if (!(enf.includes('chloe') && enf.includes('bernard'))) e.push({ f: 'enfant', msg: 'Indiquez le prénom et le nom : Chloé Bernard.' });
    const cl = good ? val(root, 'classe') : checkedVal(root, 'classe');
    if (cl !== 'CE2 B') e.push({ f: 'classe', msg: cl ? 'Ce n\'est pas la classe de CE2 B.' : 'Choisissez la classe.' });
    const js = [...root.querySelectorAll('[name="jours"]:checked')].map(x => x.value).join(',');
    if (js !== 'lundi,mardi,jeudi') e.push({ f: 'jours', msg: 'Cochez lundi, mardi et jeudi.' });
    const a = norm(val(root, 'allergie'));
    const okAll = good ? lev(a, 'arachide') <= 2 || a.includes('arachide') : a === 'arachide';
    if (!okAll) e.push({ f: 'allergie', msg: good ? 'Allergie attendue : arachide.' : 'Terminologie non reconnue.' });
    return e;
  },
  debrief: {
    bad: [['Long paragraphe justifié, phrases administratives', '3.1.5'],
          ['Étiquettes en MAJUSCULES : les mots perdent leur silhouette', ''],
          ['Recopier une référence pleine de b, d, p, q', '3.3.8'],
          ['Orthographe exacte exigée, message d\'erreur incompréhensible', '3.3.3']],
    good: [['Consignes courtes, en étapes, texte aligné à gauche', '3.1.5 · 1.4.8'],
           ['Police sans empattement, grand interlignage et espacement', '1.4.12'],
           ['Référence pré-remplie : rien à recopier', '3.3.7 · 3.3.8'],
           ['Liste de suggestions et tolérance aux fautes', '3.3.3']],
    real: 'On estime qu\'environ 5 à 10 % de la population est dyslexique, à des degrés très variables. Ce que vous avez vu est une métaphore : les lettres ne « bougent » pas vraiment, mais lire demande un effort de décodage beaucoup plus grand, qui fatigue vite et laisse moins d\'attention pour le sens. L\'interface accessible réduit cet effort (c\'est pourquoi les lettres s\'y mélangeaient moins), elle ne le supprime pas. Synthèse vocale, correcteurs et autocomplétion font partie des outils du quotidien.'
  }
},

/* ───────────────────────── NEURODÉVELOPPEMENT : TDAH ───────────────────────── */
{
  id: 'tdah', cat: 'Neurodéveloppement', title: 'TDAH',
  persona: 'Léa, 26 ans, TDAH. Elle remplit sa demande d\'aide au logement… enfin, elle essaie.',
  how: 'Votre téléphone et vos pensées vous interrompent régulièrement : impossible de les couper. Le site, lui, peut ajouter ses propres distractions… ou pas.',
  effect: 'adhd',
  site: 'Aides Logement — Demande en ligne',
  errorMode: 'banner',
  sticky: true,
  mission: () => `<p>Faites votre demande d'aide au logement.</p><ul class="cols">
    <li>Nom : <b>Léa Moreau</b></li>
    <li>Née le : <b>08/07/2000</b></li>
    <li>Situation : <b>étudiante</b></li>
    <li>Logement : <b>3 impasse des Roses, 31000 Toulouse</b></li>
    <li>Entrée dans le logement : <b>01/09/2026</b></li>
    <li>Colocation : <b>non</b></li>
    <li>Loyer hors charges : <b>540 €</b> · Charges : <b>60 €</b></li></ul>`,
  form(good) {
    const f = (name, label, hint = '') => `<div class="f" data-f="${name}"><label for="h-${name}">${label}${req(good)}</label>${hint && good ? `<span class="hint">${hint}</span>` : ''}<input id="h-${name}" name="${name}" type="text" autocomplete="off"></div>`;
    const radios = (name, label, opts) => `<fieldset class="f radios" data-f="${name}"><legend>${label}${req(good)}</legend>${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}"> ${l}</label>`).join('')}</fieldset>`;
    const s1 = f('nom', 'Nom et prénom') + f('naiss', 'Date de naissance', 'Exemple : 25/12/1999') +
      radios('situation', 'Situation', [['salariee', 'Salariée'], ['etudiante', 'Étudiante'], ['emploi', 'Demandeuse d\'emploi'], ['autre', 'Autre']]);
    const s2 = f('rue', 'Numéro et voie') + `<div class="row">${f('cp', 'Code postal')}${f('ville', 'Ville')}</div>` +
      f('entree', 'Date d\'entrée dans le logement', 'Exemple : 15/10/2025') + radios('coloc', 'Vivez-vous en colocation ?', [['oui', 'Oui'], ['non', 'Non']]);
    const s3 = f('loyer', 'Loyer mensuel hors charges (€)') + f('charges', 'Charges mensuelles (€)');
    if (good) return `
      <div class="steps-head"><span class="step-label">Étape <b class="step-n">1</b> sur 3 — <span class="step-name">Vous</span></span><span class="saved">✓ Brouillon enregistré</span></div>
      <div class="progress"><i style="width:33%"></i></div>
      <div class="step" data-step="1">${s1}<div class="nav-steps"><span></span><button type="button" class="next">Suivant →</button></div></div>
      <div class="step" data-step="2" hidden>${s2}<div class="nav-steps"><button type="button" class="prev">← Précédent</button><button type="button" class="next">Suivant →</button></div></div>
      <div class="step" data-step="3" hidden>${s3}<div class="nav-steps"><button type="button" class="prev">← Précédent</button><button class="submit" type="submit">Envoyer ma demande</button></div></div>`;
    return `
      <div class="carousel"><span class="car-msg">🏠 NOUVEAU : simulez vos droits en 2 minutes !</span></div>
      <h3 style="font-size:15px;margin:8px 0 0">Vous</h3>${s1}
      <h3 style="font-size:15px;margin:8px 0 0">Votre logement</h3>${s2}
      <h3 style="font-size:15px;margin:8px 0 0">Vos dépenses</h3>${s3}
      <button class="submit" type="submit">Envoyer</button>`;
  },
  setup(root, good, api) {
    if (good) {
      const names = ['Vous', 'Votre logement', 'Vos dépenses'];
      const go = n => {
        root.querySelectorAll('.step').forEach(s => s.hidden = +s.dataset.step !== n);
        root.querySelector('.step-n').textContent = n;
        root.querySelector('.step-name').textContent = names[n - 1];
        root.querySelector('.progress i').style.width = (n * 33.4) + '%';
        const first = root.querySelector(`.step[data-step="${n}"] input`); first && first.focus();
      };
      root._go = go;
      root.querySelectorAll('.next').forEach(b => b.onclick = () => go(+b.closest('.step').dataset.step + 1));
      root.querySelectorAll('.prev').forEach(b => b.onclick = () => go(+b.closest('.step').dataset.step - 1));
      const saved = root.querySelector('.saved');
      root.addEventListener('input', () => { saved.textContent = 'Enregistrement…'; api.timeout(() => saved.textContent = '✓ Brouillon enregistré', 600); });
      return;
    }
    // ---- interface ordinaire : ses propres distractions ----
    const msgs = ['🏠 NOUVEAU : simulez vos droits en 2 minutes !', '📣 Webinaire jeudi : tout savoir sur vos aides', '⭐ 9 utilisateurs sur 10 recommandent notre service', '📱 Téléchargez notre application !'];
    let mi = 0; const car = root.querySelector('.car-msg');
    api.interval(() => { mi = (mi + 1) % msgs.length; car.classList.remove('slide'); void car.offsetWidth; car.textContent = msgs[mi]; car.classList.add('slide'); }, 2800);
    const layer = document.createElement('div'); layer.className = 'distract'; root.append(layer);
    const add = html => { const d = document.createElement('div'); d.innerHTML = html; const el = d.firstElementChild; layer.append(el); return el; };
    // bandeau cookies
    const ck = add(`<div class="cookie"><p><b>🍪 Nous respectons votre vie privée.</b> Nous et nos 847 partenaires utilisons des traceurs pour personnaliser votre expérience, mesurer l'audience et vous proposer des contenus adaptés.</p>
      <div class="ck-btns"><button type="button" class="ck-yes">Tout accepter</button><button type="button" class="ck-perso">Personnaliser</button><a href="#" class="ck-no">Continuer sans accepter</a></div>
      <div class="ck-panel" hidden>${['Mesure d\'audience', 'Publicité personnalisée', 'Réseaux sociaux', 'Partenaires', 'Géolocalisation'].map(p => `<label><input type="checkbox" checked> ${p}</label>`).join('')}<button type="button" class="ck-save">Enregistrer mes choix</button></div></div>`);
    ck.querySelector('.ck-yes').onclick = () => ck.remove();
    ck.querySelector('.ck-save').onclick = () => ck.remove();
    ck.querySelector('.ck-no').onclick = e => { e.preventDefault(); ck.remove(); };
    ck.querySelector('.ck-perso').onclick = () => ck.querySelector('.ck-panel').hidden = false;
    // enquête de satisfaction
    api.timeout(() => {
      const m = add(`<div class="modal-back"><div class="modal"><button type="button" class="x" aria-label="Fermer">×</button><h3>Votre avis compte ! 💬</h3><p>Comment évaluez-vous votre expérience sur notre site ?</p><div class="stars">${'<button type="button">★</button>'.repeat(5)}</div><button type="button" class="big">Répondre au questionnaire (5 min)</button></div></div>`);
      m.querySelector('.x').onclick = () => m.remove();
      m.querySelectorAll('.stars button, .big').forEach(b => b.onclick = () => { m.querySelector('.modal').innerHTML = '<h3>Merci !</h3><p>Une dernière question : recommanderiez-vous notre site à un proche ?</p><button type="button" class="big">Fermer</button>'; m.querySelector('.big').onclick = () => m.remove(); });
    }, 14000);
    // chat
    api.timeout(() => add(`<div class="chat"><b>Nina</b> 👋 Bonjour ! Je suis votre assistante virtuelle. Une question sur vos droits ?</div>`), 26000);
    // session expirée : tout est effacé
    api.timeout(() => {
      root.querySelectorAll('#lvform input[type=text]').forEach(i => i.value = '');
      root.querySelectorAll('#lvform input[type=radio]').forEach(i => i.checked = false);
      const m = add(`<div class="modal-back"><div class="modal"><h3>Session expirée</h3><p>Pour votre sécurité, votre session a expiré après une période d'inactivité. Les informations saisies n'ont pas été enregistrées.</p><button type="button" class="big">Recommencer</button></div></div>`);
      m.querySelector('.big').onclick = () => { m.remove(); root.closest('#stage').scrollTop = 0; };
    }, 75000);
  },
  onErrors(root, errs, good) {
    if (!good) return;
    const w = root.querySelector(`[data-f="${errs[0].f}"]`);
    const st = w && w.closest('.step');
    if (st && st.hidden) { root._go(+st.dataset.step); root.querySelector('.err-summary').focus(); }
  },
  validate(root) {
    const e = [];
    if (!norm(val(root, 'nom')).includes('moreau')) e.push({ f: 'nom', msg: 'Nom attendu : Léa Moreau.' });
    if (digits(val(root, 'naiss')) !== '08072000') e.push({ f: 'naiss', msg: 'Date de naissance attendue : 08/07/2000.' });
    if (checkedVal(root, 'situation') !== 'etudiante') e.push({ f: 'situation', msg: 'Situation attendue : étudiante.' });
    if (!norm(val(root, 'rue')).includes('3 impasse des roses')) e.push({ f: 'rue', msg: 'Adresse attendue : 3 impasse des Roses.' });
    if (digits(val(root, 'cp')) !== '31000') e.push({ f: 'cp', msg: 'Code postal attendu : 31000.' });
    if (norm(val(root, 'ville')) !== 'toulouse') e.push({ f: 'ville', msg: 'Ville attendue : Toulouse.' });
    if (digits(val(root, 'entree')) !== '01092026') e.push({ f: 'entree', msg: 'Date d\'entrée attendue : 01/09/2026.' });
    if (checkedVal(root, 'coloc') !== 'non') e.push({ f: 'coloc', msg: 'Colocation : non.' });
    if (digits(val(root, 'loyer')) !== '540') e.push({ f: 'loyer', msg: 'Loyer attendu : 540 €.' });
    if (digits(val(root, 'charges')) !== '60') e.push({ f: 'charges', msg: 'Charges attendues : 60 €.' });
    return e;
  },
  debrief: {
    bad: [['Bandeau cookies, enquête, chat : le site ajoute ses propres interruptions', '2.2.4'],
          ['Bandeau qui défile en continu en haut de page', '2.2.2'],
          ['Un seul long formulaire, sans repère d\'avancement', '2.4.8'],
          ['Session expirée : tout est effacé, sans prévenir', '2.2.1 · 2.2.6']],
    good: [['Aucune interruption ajoutée par le site', '2.2.4'],
           ['Rien ne bouge tout seul', '2.2.2'],
           ['Étapes courtes avec « Étape 2 sur 3 » et barre de progression', '2.4.8'],
           ['Brouillon enregistré en continu : on peut s\'interrompre sans rien perdre', '2.2.6']],
    real: 'Le TDAH concerne environ 3 % des adultes. Ce n\'est pas un manque de volonté : c\'est une régulation différente de l\'attention, souvent accompagnée de difficultés de mémoire de travail. Les interruptions du quotidien (téléphone, pensées) ne disparaissent pas, et chaque reprise coûte cher. Un site ne peut pas les supprimer, mais il peut ne pas en rajouter, et surtout rendre la reprise facile : savoir où l\'on en est, et ne jamais perdre ce qui a été saisi.'
  }
},

/* ───────────────────────── NEURODÉVELOPPEMENT : dyscalculie ───────────────────────── */
{
  id: 'dyscalculie', cat: 'Neurodéveloppement', title: 'Dyscalculie',
  persona: 'Nadia, 35 ans, dyscalculique. Elle rembourse à Julie sa part du week-end.',
  how: 'Les chiffres se dérobent : deux chiffres voisins s\'inversent, un 6 devient un 9. Calculer et retenir un nombre demande un gros effort.',
  effect: 'dyscalc',
  site: 'Ma Banque',
  errorMode: 'banner',
  mission: () => `<p>Faites un virement à Julie.</p><ul>
    <li>Le gîte a coûté <b>252 €</b> pour <b>4 personnes</b> : remboursez <b>votre part</b></li>
    <li>IBAN de Julie : <b class="iban">FR76 3000 6000 0112 3456 7890 189</b></li>
    <li>Date du virement : <b>dimanche 20 décembre 2026</b></li>
    <li>Validez avec le code reçu par SMS</li></ul>`,
  form(good) {
    if (good) {
      const dates = [['17', 'Aujourd\'hui', 'jeu. 17 déc.'], ['18', 'Demain', 'ven. 18 déc.'], ['19', '', 'sam. 19 déc.'], ['20', '', 'dim. 20 déc.'], ['21', '', 'lun. 21 déc.']];
      return `
      <fieldset class="f radios" data-f="benef"><legend>Bénéficiaire${req(true)}</legend>
        <label><input type="radio" name="benef" value="julie"> Julie Martin <span class="hint">IBAN se terminant par 189</span></label>
        <label><input type="radio" name="benef" value="karim"> Karim Benali <span class="hint">IBAN se terminant par 422</span></label>
        <label><input type="radio" name="benef" value="leo"> Léo Garnier <span class="hint">IBAN se terminant par 817</span></label></fieldset>
      <div class="f" data-f="montant"><label for="m-montant">Montant (€)${req(true)}</label>
        <div class="split"><b>Partager une dépense</b>
          <div class="row"><div class="f"><label for="m-total">Total (€)</label><input id="m-total" type="text" inputmode="decimal" autocomplete="off"></div><div class="f"><label for="m-pers">Nombre de personnes</label><input id="m-pers" type="text" inputmode="numeric" autocomplete="off"></div></div>
          <p class="split-out" aria-live="polite"></p></div>
        <input id="m-montant" name="montant" type="text" inputmode="decimal" autocomplete="off"></div>
      <fieldset class="f" data-f="date"><legend>Date du virement${req(true)}</legend><div class="dates box-err">${dates.map(([v, a, b]) => `<button type="button" class="date-opt" data-v="${v}" aria-pressed="false">${a ? `<b>${a}</b><br>` : ''}${b}</button>`).join('')}</div></fieldset>
      <div class="f" data-f="code"><label for="m-code">Code de confirmation${req(true)}</label><button type="button" class="get-code">Recevoir le code par SMS</button><input id="m-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code"><span class="hint code-note"></span></div>
      <button class="submit" type="submit">Valider le virement</button>`;
    }
    return `
      <div class="f" data-f="iban"><label>IBAN du bénéficiaire</label><input name="iban" type="text" maxlength="34" autocomplete="off"></div>
      <div class="f" data-f="montant"><label>Montant (€)</label><input name="montant" type="text" autocomplete="off"></div>
      <div class="f" data-f="date"><label>Date d'exécution (AAAA-MM-JJ)</label><input name="date" type="text" autocomplete="off"></div>
      <div class="f" data-f="code"><label>Code à 6 chiffres</label><div class="row" style="align-items:center"><input name="code" type="text" autocomplete="off"><button type="button" class="get-code">Recevoir le code</button></div></div>
      <button class="submit" type="submit">Valider le virement</button>`;
  },
  setup(root, good, api) {
    const CODE = '481936';
    root.querySelector('.get-code').addEventListener('click', () => {
      root.dataset.asked = '1';
      root.querySelectorAll('.sms').forEach(x => x.remove());
      root.insertAdjacentHTML('beforeend', `<div class="sms${good ? ' keep' : ''}">📱 <b>Ma Banque</b> : votre code de confirmation est ${CODE}. Ne le communiquez à personne.</div>`);
      if (good) {
        root.querySelector('[name="code"]').value = CODE;
        root.querySelector('.code-note').textContent = 'Code rempli automatiquement depuis votre SMS.';
      } else {
        const sms = root.querySelector('.sms');
        api.timeout(() => { sms.classList.add('out'); api.timeout(() => sms.remove(), 500); }, 5000);
      }
    });
    if (!good) return;
    pickGroup(root, '.date-opt', 'date');
    const tot = root.querySelector('#m-total'), pers = root.querySelector('#m-pers'), out = root.querySelector('.split-out'), m = root.querySelector('#m-montant');
    const calc = () => {
      const t = parseFloat(tot.value.replace(',', '.')), p = parseInt(pers.value, 10);
      if (t > 0 && p > 0) { const r = Math.round(t / p * 100) / 100; out.textContent = `${t} € ÷ ${p} personnes = ${String(r).replace('.', ',')} € chacun. Montant rempli ci-dessous.`; m.value = String(r).replace('.', ','); }
      else out.textContent = '';
    };
    tot.addEventListener('input', calc); pers.addEventListener('input', calc);
  },
  validate(root, good) {
    const e = [];
    if (good) { if (checkedVal(root, 'benef') !== 'julie') e.push({ f: 'benef', msg: 'Choisissez Julie Martin.' }); }
    else if (val(root, 'iban').replace(/\s/g, '').toUpperCase() !== 'FR7630006000011234567890189') e.push({ f: 'iban', msg: 'IBAN invalide.' });
    const mt = parseFloat(val(root, 'montant').replace(/\s|€/g, '').replace(',', '.'));
    if (mt !== 63) e.push({ f: 'montant', msg: good ? 'Votre part : 252 € ÷ 4 = 63 €.' : 'Montant incorrect.' });
    if (good) { if (root.dataset.date !== '20') e.push({ f: 'date', msg: 'Choisissez dimanche 20 décembre.' }); }
    else if (val(root, 'date').trim() !== '2026-12-20') e.push({ f: 'date', msg: 'Format de date invalide.' });
    if (val(root, 'code').replace(/\s/g, '') !== '481936') e.push({ f: 'code', msg: root.dataset.asked ? 'Code incorrect.' : 'Demandez le code par SMS.' });
    return e;
  },
  debrief: {
    bad: [['IBAN de 27 caractères à recopier d\'un seul bloc', '3.3.8'],
          ['Calcul mental demandé : la part de chacun', ''],
          ['Format de date imposé (AAAA-MM-JJ), à l\'envers de l\'habitude', '3.3.3'],
          ['Code SMS à retenir, qui disparaît au bout de 5 secondes', '3.3.8 · 2.2.1'],
          ['Messages d\'erreur vagues : « Montant incorrect »', '3.3.3']],
    good: [['Choisir un contact au lieu de recopier un IBAN', '3.3.8'],
           ['Le calcul de partage est fait par l\'interface, et expliqué', '3.3.3'],
           ['Dates proposées avec le jour de la semaine en toutes lettres', ''],
           ['Code rempli automatiquement depuis le SMS', '3.3.8'],
           ['Erreurs qui donnent la bonne réponse attendue', '3.3.3']],
    real: 'La dyscalculie toucherait environ 3 à 7 % de la population, et elle est bien moins connue que la dyslexie. Ce n\'est pas « être nul en maths » : retenir un numéro, recopier des chiffres dans l\'ordre, estimer une somme ou lire un horaire demande un effort considérable. Les aides qui évitent de recopier, de retenir ou de calculer profitent à tout le monde, en particulier quand on est fatigué ou stressé.'
  }
},

/* ───────────────────────── SITUATIONNEL : plein soleil ───────────────────────── */
{
  id: 'soleil', cat: 'Situationnel', title: 'Plein soleil',
  persona: 'Inès, 31 ans, sur le quai de la gare en plein mois d\'août. Elle achète son billet sur son téléphone.',
  how: 'Le soleil tape sur l\'écran : contraste écrasé, luminosité délavée, reflets qui bougent. Ça arrive à tout le monde.',
  effect: 'sun', phone: true,
  site: 'TrainVite',
  errorMode: 'banner',
  mission: () => `<p>Achetez votre billet.</p><ul>
    <li>Le train <b>direct de 14h12</b> pour Aix-en-Provence</li>
    <li>Tarif : <b>Carte Avantage</b></li>
    <li>E-mail : <b>ines.roche@exemple.fr</b></li></ul>`,
  form(good) {
    const trains = [['1342', '13h42', '14h31', '1 correspondance', '9,50 €'], ['1412', '14h12', '14h48', 'Direct', '8,90 €'], ['1421', '14h21', '15h16', '1 correspondance', '7,40 €'], ['1442', '14h42', '15h18', 'Direct', '8,90 €']];
    const tarifs = [['plein', 'Plein tarif'], ['avantage', 'Carte Avantage'], ['liberte', 'Carte Liberté'], ['abo', 'Abonnement']];
    return `
      <p class="route">Marseille St-Charles → Aix-en-Provence</p>
      <fieldset class="f" data-f="train"><legend>Choisissez votre train${req(good)}</legend><div class="trains box-err">${trains.map(([v, d, a, c, p]) =>
        `<button type="button" class="train" data-v="${v}" aria-pressed="false"><span class="t-time">${d} → ${a}</span><span class="t-info">${c}</span><span class="t-price">${p}</span></button>`).join('')}</div></fieldset>
      <fieldset class="f" data-f="tarif"><legend>Réduction${req(good)}</legend><div class="chips box-err">${tarifs.map(([v, l]) => `<button type="button" class="chip-opt" data-v="${v}" aria-pressed="false">${l}</button>`).join('')}</div></fieldset>
      <div class="f" data-f="email"><label for="s-email">E-mail pour recevoir le billet${req(good)}</label><input id="s-email" name="email" type="email" autocomplete="off" ${good ? '' : 'placeholder="votre@email.fr"'}></div>
      <button class="submit" type="submit">Continuer vers le paiement</button>`;
  },
  setup(root) { pickGroup(root, '.train', 'train'); pickGroup(root, '.chip-opt', 'tarif'); },
  validate(root) {
    const e = [];
    const t = root.dataset.train;
    if (t !== '1412') e.push({ f: 'train', msg: t ? 'Ce n\'est pas le train direct de 14h12.' : 'Choisissez un train.' });
    if (root.dataset.tarif !== 'avantage') e.push({ f: 'tarif', msg: 'Choisissez la Carte Avantage.' });
    if (norm(val(root, 'email')) !== 'ines.roche@exemple.fr') e.push({ f: 'email', msg: 'E-mail attendu : ines.roche@exemple.fr' });
    return e;
  },
  debrief: {
    bad: [['Texte gris clair et fin', '1.4.3'],
          ['Horaires et informations en couleurs pastel', '1.4.3'],
          ['Sélection signalée par une teinte à peine visible', '1.4.11'],
          ['Bouton principal pâle', '1.4.11']],
    good: [['Contraste très élevé, texte en gras', '1.4.3 · 1.4.6'],
           ['Ce qui compte (heure, « Direct ») est écrit gros et foncé', ''],
           ['Sélection marquée par une bordure épaisse et une coche', '1.4.11'],
           ['Bouton plein, foncé, pleine largeur', '1.4.11']],
    real: 'C\'est l\'exemple type du handicap situationnel : tout le monde le vit, en terrasse, sur un quai, à la plage. Les contrastes forts, pensés d\'abord pour les personnes malvoyantes, servent ici à tout le monde. À l\'inverse, un gris clair « élégant » sur l\'écran calibré du designer, dans un bureau, disparaît dès qu\'on sort dehors.'
  }
},

/* ───────────────────────── SITUATIONNEL : écran fissuré ───────────────────────── */
{
  id: 'fissure', cat: 'Situationnel', title: 'Écran fissuré',
  persona: 'Hugo, 19 ans, a fait tomber son téléphone. Un coin de l\'écran ne répond plus. Il déclare le sinistre à son assurance… depuis ce téléphone.',
  how: 'Une zone de l\'écran est morte : on ne la voit plus et elle ne réagit plus au toucher. Vous pouvez pivoter le téléphone avec le bouton du bandeau.',
  effect: 'crack', phone: true, rotate: true,
  site: 'Assur\'Mobile',
  errorMode: 'banner',
  mission: () => `<p>Déclarez le bris d'écran.</p><ul>
    <li>N° de contrat : <b>MX-55120</b></li>
    <li>Date du sinistre : <b>14/12/2026</b></li>
    <li>Type : <b>écran cassé</b></li>
    <li>Certifiez l'exactitude, puis envoyez</li></ul>`,
  form(good) {
    const types = [['ecran', 'Écran cassé'], ['oxyd', 'Oxydation'], ['vol', 'Vol'], ['panne', 'Panne']];
    const base = `
      <div class="f" data-f="contrat"><label for="f-contrat">N° de contrat${req(good)}</label><input id="f-contrat" name="contrat" type="text" autocomplete="off"></div>
      <div class="f" data-f="date"><label for="f-date">Date du sinistre${req(good)}</label>${good ? '<span class="hint">Exemple : 25/12/2026</span>' : ''}<input id="f-date" name="date" type="text" autocomplete="off" ${good ? '' : 'placeholder="JJ/MM/AAAA"'}></div>
      <fieldset class="f types" data-f="type"><legend>Type de sinistre${req(good)}</legend>${types.map(([v, l]) => `<label><input type="radio" name="type" value="${v}"> ${l}</label>`).join('')}</fieldset>`;
    if (good) return base + `
      <div class="f" data-f="certif"><label class="certif"><input type="checkbox" name="certif"> Je certifie l'exactitude des informations</label></div>
      <button class="submit" type="submit">Envoyer ma déclaration</button>`;
    return base + `
      <div class="f" data-f="certif"><div class="switch-row"><span>Je certifie l'exactitude des informations</span><label class="switch"><input type="checkbox" name="certif"><i></i></label></div></div>
      <div class="sticky-foot">
        <div class="app-banner"><span>📲 Installez l'appli Assur'Mobile !</span><button type="button" class="ab-x" aria-label="Fermer">×</button></div>
        <div class="bar"><button type="button" class="back">‹ Retour</button><button class="submit" type="submit">Envoyer</button></div>
      </div>`;
  },
  setup(root, good, api) {
    const x = root.querySelector('.ab-x');
    if (x) x.onclick = () => x.closest('.app-banner').remove();
    const back = root.querySelector('.back');
    if (back) back.onclick = () => api.notice('‹ Retour : vous perdriez votre saisie');
  },
  validate(root) {
    const e = [];
    if (norm(val(root, 'contrat')).replace(/[^a-z0-9]/g, '') !== 'mx55120') e.push({ f: 'contrat', msg: 'N° de contrat attendu : MX-55120.' });
    if (digits(val(root, 'date')) !== '14122026') e.push({ f: 'date', msg: 'Date attendue : 14/12/2026.' });
    if (checkedVal(root, 'type') !== 'ecran') e.push({ f: 'type', msg: 'Choisissez « Écran cassé ».' });
    if (!root.querySelector('[name="certif"]').checked) e.push({ f: 'certif', msg: 'Cochez la case de certification.' });
    return e;
  },
  debrief: {
    bad: [['Bouton « Envoyer » fixé en bas à droite, impossible à déplacer', ''],
          ['Bandeau « Installez l\'appli » fixé, avec une croix minuscule dans le coin', '2.5.8'],
          ['Affichage bloqué en mode portrait', '1.3.4'],
          ['Interrupteur collé au bord droit, seul l\'interrupteur est cliquable', '2.5.8']],
    good: [['Rien n\'est fixé : tout peut défiler hors de la zone morte', ''],
           ['Bouton pleine largeur, dans le fil de la page', '2.5.8'],
           ['La page fonctionne dans les deux orientations', '1.3.4'],
           ['Case à cocher avec tout le libellé cliquable', '1.3.1']],
    real: 'Un écran fissuré, c\'est temporaire, mais ça dure souvent des semaines. La même contrainte est permanente pour d\'autres : une personne dont le téléphone est fixé en paysage sur un fauteuil roulant ne peut pas le faire pivoter (d\'où le critère WCAG 1.3.4), et une personne à l\'amplitude de mouvement réduite n\'atteint pas certains coins de l\'écran. Une interface qui ne fige rien et accepte les deux orientations laisse chacun contourner l\'obstacle.'
  }
},

/* ───────────────────────── SITUATIONNEL : gants ───────────────────────── */
{
  id: 'gants', cat: 'Situationnel', title: 'Avec des gants',
  persona: 'Camille, 27 ans, en exercice en montagne par −12 °C. Elle signale une panne de véhicule depuis son téléphone, sans retirer ses gants.',
  how: 'Votre doigt est gros et imprécis : le toucher part un peu à côté, et parfois l\'écran ne détecte pas le gant. Tout se tape au clavier de l\'écran (le clavier de votre ordinateur ne marche pas ici).',
  effect: 'gloves', phone: true,
  site: 'Signalement',
  errorMode: 'banner',
  mission: () => `<p>Signalez la panne.</p><ul>
    <li>Lieu : <b>Bourg-Saint-Maurice</b></li>
    <li>Véhicules en panne : <b>2</b></li>
    <li>Urgence : <b>moyenne</b></li>
    <li>Téléphone de contact : <b>06 12 34 56 78</b></li></ul>`,
  form(good) {
    const urg = [['faible', 'Faible'], ['moyenne', 'Moyenne'], ['haute', 'Haute'], ['critique', 'Critique']];
    return `
      <div class="f" data-f="lieu"><label for="g-lieu">Lieu${req(good)}</label><input id="g-lieu" name="lieu" type="text" autocomplete="off" ${good ? 'placeholder="Tapez les premières lettres"' : ''}>${good ? '<div class="sugg"></div>' : ''}</div>
      <div class="f" data-f="qty"><span class="lab">Véhicules en panne${req(good)}</span><div class="qty"><button type="button" class="qbtn" data-d="-1" aria-label="Moins">−</button><span class="qval">1</span><button type="button" class="qbtn" data-d="1" aria-label="Plus">+</button></div></div>
      <fieldset class="f urg" data-f="urg"><legend>Urgence${req(good)}</legend>${urg.map(([v, l]) => `<label><input type="radio" name="urg" value="${v}"> ${l}</label>`).join('')}</fieldset>
      <div class="f" data-f="tel"><label for="g-tel">Téléphone de contact${req(good)}</label><input id="g-tel" name="tel" ${good ? 'type="tel" inputmode="tel"' : 'type="text"'} autocomplete="off"></div>
      <button class="submit" type="submit">Envoyer le signalement</button>`;
  },
  setup(root, good) {
    root.dataset.qty = '1';
    const out = root.querySelector('.qval');
    root.querySelectorAll('.qbtn').forEach(b => b.addEventListener('click', () => { const q = Math.max(1, Math.min(9, +root.dataset.qty + +b.dataset.d)); root.dataset.qty = q; out.textContent = q; }));
    if (!good) return;
    const towns = ['Bourg-Saint-Maurice', 'Bourg-Saint-Andéol', 'Bourg-en-Bresse', 'Bourges', 'Bourgoin-Jallieu', 'Albertville', 'Moûtiers', 'Chambéry'];
    const inp = root.querySelector('#g-lieu'), box = root.querySelector('.sugg');
    inp.addEventListener('input', () => {
      const q = norm(inp.value);
      box.innerHTML = q.length < 2 ? '' : towns.filter(t => norm(t).startsWith(q)).slice(0, 4).map(t => `<button type="button" class="sugg-opt">${t}</button>`).join('');
      box.querySelectorAll('.sugg-opt').forEach(b => b.addEventListener('click', () => { inp.value = b.textContent; box.innerHTML = ''; }));
    });
  },
  validate(root) {
    const e = [];
    if (norm(val(root, 'lieu')).replace(/[^a-z]/g, '') !== 'bourgsaintmaurice') e.push({ f: 'lieu', msg: 'Lieu attendu : Bourg-Saint-Maurice.' });
    if (root.dataset.qty !== '2') e.push({ f: 'qty', msg: `Véhicules : ${root.dataset.qty}, il en faut 2.` });
    if (checkedVal(root, 'urg') !== 'moyenne') e.push({ f: 'urg', msg: 'Urgence attendue : moyenne.' });
    if (digits(val(root, 'tel')) !== '0612345678') e.push({ f: 'tel', msg: 'Téléphone attendu : 06 12 34 56 78.' });
    return e;
  },
  debrief: {
    bad: [['Tout se tape lettre par lettre, sans suggestion', '1.3.5'],
          ['Clavier texte pour un numéro de téléphone : il faut passer en mode « 123 »', '1.3.5'],
          ['Petits boutons + / − et petites options collées', '2.5.8'],
          ['Seule la petite pastille des choix est cliquable', '2.5.8']],
    good: [['Suggestions dès les premières lettres', '1.3.5'],
           ['Champ téléphone typé : grand pavé numérique', '1.3.5'],
           ['Grandes cibles bien espacées', '2.5.5 · 2.5.8'],
           ['Toute la ligne d\'un choix est cliquable', '1.3.1']],
    real: 'Gants, mains mouillées ou engourdies par le froid, téléphone utilisé en marchant ou dans un véhicule : tout le monde perd sa précision un jour. C\'est le quotidien de personnes dont la motricité fine est réduite en permanence (arthrose, sclérose en plaques, paralysie cérébrale). Les écrans tactiles capacitifs détectent mal beaucoup de gants, d\'où les touchers ignorés. Les grandes cibles et les champs bien typés servent tout le monde.'
  }
}
];

/* distance de Levenshtein (tolérance aux fautes d'orthographe) */
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
