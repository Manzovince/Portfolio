// Doc Socle : textes d'usage et "component builder" de chaque page.
// Chaque entrée : usage { do, dont }, controls (réglages) et render(state) -> HTML (aperçu = code affiché).
window.DocBuilder = (() => {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cx = (...a) => a.filter(Boolean).join(' ');
  const sz = (s) => (s.size && s.size !== 'md' ? 'size-' + s.size : '');
  const tn = (s, def = 'brand') => (s.tone && s.tone !== def ? 'tone-' + s.tone : '');
  const ic = (n, extra) => (n ? `<i class="${cx('icon', 'ph-' + n, extra)}" aria-hidden="true"></i>` : '');
  const list = (csv) => String(csv).split(',').map((x) => x.trim()).filter(Boolean);
  const attr = (cond, a) => (cond ? ' ' + a : '');

  // Réglages communs
  const SIZE = { k: 'size', label: 'Taille', type: 'seg', options: ['xs', 'sm', 'md', 'lg', 'xl'], value: 'md' };
  const TONES = [['brand', 'Marque'], ['neutral', 'Neutre'], ['danger', 'Danger'], ['success', 'Succès'], ['warning', 'Avertissement'], ['info', 'Info']];
  const TONE = { k: 'tone', label: 'Ton', type: 'select', options: TONES, value: 'brand' };
  const ICONS = ['plus', 'check', 'arrow-right', 'download-simple', 'upload-simple', 'trash', 'pencil-simple', 'gear', 'heart', 'star',
    'magnifying-glass', 'bell', 'user', 'folder', 'house', 'paper-plane-tilt', 'sparkle', 'info', 'warning', 'calendar'];
  const ICON = (value = '', k = 'icon', label = 'Icône') => ({ k, label, type: 'icon', value });
  const text = (k, label, value) => ({ k, label, type: 'text', value });
  const toggle = (k, label, value = false) => ({ k, label, type: 'toggle', value });
  const seg = (k, label, options, value) => ({ k, label, type: 'seg', options, value: value ?? (Array.isArray(options[0]) ? options[0][0] : options[0]) });
  const select = (k, label, options, value) => ({ k, label, type: 'select', options, value: value ?? (Array.isArray(options[0]) ? options[0][0] : options[0]) });
  const num = (k, label, min, max, value, step = 1) => ({ k, label, type: 'range', min, max, value, step });
  const STATE = seg('state', 'État', [['normal', 'Normal'], ['error', 'Erreur'], ['disabled', 'Désactivé']]);

  const P = {};

  /* ============================== Composants ============================== */

  P.button = {
    js: false,
    usage: {
      do: ['Un seul bouton plein (solid) par zone : c\'est l\'action principale.', 'Un verbe précis : « Enregistrer », « Inviter », pas « OK ».', 'Ton danger pour les actions destructrices, de préférence confirmées.'],
      dont: ['Un bouton pour naviguer vers une autre page : utiliser un lien.', 'Un bouton icône sans aria-label.'],
    },
    controls: [text('label', 'Texte', 'Enregistrer'), seg('variant', 'Variante', [['', 'Solid'], ['btn-soft', 'Soft'], ['btn-outline', 'Outline'], ['btn-ghost', 'Ghost']]),
      TONE, SIZE, ICON(''), seg('iconPos', 'Position de l\'icône', [['before', 'Avant'], ['after', 'Après']]), toggle('iconOnly', 'Icône seule'),
      seg('state', 'État', [['normal', 'Normal'], ['busy', 'Chargement'], ['disabled', 'Désactivé']])],
    render: (s) => {
      const c = cx('btn', s.variant, s.iconOnly && 'btn-icon', tn(s), sz(s));
      const a = attr(s.state === 'busy', 'aria-busy="true"') + attr(s.state === 'disabled', 'disabled');
      if (s.iconOnly) return `<button class="${c}" aria-label="${esc(s.label)}"${a}>${ic(s.icon || 'plus')}</button>`;
      const i = ic(s.icon);
      return `<button class="${c}"${a}>${s.iconPos === 'before' ? i : ''}${esc(s.label)}${s.iconPos === 'after' ? i : ''}</button>`;
    },
  };

  P['button-group'] = {
    js: true,
    usage: {
      do: ['Pour 2 à 5 actions liées à un même objet, ou des réglages bascule (gras, italique).', 'role="group" et un aria-label qui dit ce que le groupe fait.', 'La même variante et le même ton pour tous les boutons du groupe.'],
      dont: ['Pour choisir une seule option parmi plusieurs : utiliser un Segmented control.', 'Mélanger un bouton plein et des contours : l\'action principale se met à part.', 'Plus de 5 boutons : regrouper la suite dans un Menu déroulant.'],
    },
    controls: [seg('variant', 'Variante', [['', 'Plein'], ['btn-soft', 'Doux'], ['btn-outline', 'Contour']], 'btn-outline'), TONE,
      num('count', 'Boutons', 2, 4, 3), toggle('iconOnly', 'Icônes seules'), toggle('pressed', 'Boutons bascule (aria-pressed)'), toggle('split', 'Split button (menu à la fin)'), toggle('vertical', 'Vertical (.btn-group-vertical)'), SIZE],
    stage: 'tall',
    render: (s) => {
      const B = s.pressed
        ? [['Gras', 'text-b'], ['Italique', 'text-italic'], ['Souligné', 'text-underline'], ['Liste', 'list-bullets']]
        : [['Modifier', 'pencil-simple'], ['Dupliquer', 'copy'], ['Archiver', 'archive'], ['Exporter', 'download-simple']];
      const c = cx('btn', s.variant, s.iconOnly && 'btn-icon', tn(s));
      const btns = B.slice(0, s.count).map(([l, i], k) => {
        const p = s.pressed ? ` aria-pressed="${k === 0}"` : '';
        return s.iconOnly ? `  <button class="${c}"${p} aria-label="${l}">${ic(i)}</button>` : `  <button class="${c}"${p}>${ic(i)}${l}</button>`;
      });
      if (s.split) btns.push(`  <details class="dropdown align-end">
    <summary class="${cx('btn', s.variant, 'btn-icon', tn(s))}" aria-label="Plus d'actions">${ic('caret-down')}</summary>
    <div class="menu" role="menu">
      <button class="menu-item" role="menuitem">Déplacer</button>
      <button class="menu-item tone-danger" role="menuitem">Supprimer</button>
    </div>
  </details>`);
      return `<div class="${cx('btn-group', s.vertical && 'btn-group-vertical', sz(s))}" role="group" aria-label="${s.pressed ? 'Mise en forme' : 'Actions'}">\n${btns.join('\n')}\n</div>`;
    },
  };

  P.link = {
    usage: {
      do: ['Pour aller ailleurs : une autre page, une section, un site externe.', '.link-external pour un site externe, avec target="_blank" et rel="noopener".', '.link-muted pour les liens secondaires (pied de page, mentions).'],
      dont: ['Un lien pour déclencher une action (enregistrer, supprimer) : c\'est un bouton.', '« Cliquez ici » : le texte du lien doit dire où il mène.'],
    },
    controls: [text('label', 'Texte', 'le guide de démarrage'), select('variant', 'Style', [['', 'Par défaut'], ['link-muted', 'Discret'], ['link-plain', 'Sans soulignement'], ['link-muted link-plain', 'Discret sans soulignement']]),
      toggle('external', 'Lien externe'), TONE],
    render: (s) => `<p>Lisez <a class="${cx('link', s.variant, s.external && 'link-external', tn(s))}" href="${s.external ? 'https://exemple.fr' : '#'}"${s.external ? ' target="_blank" rel="noopener"' : ''}>${esc(s.label)}</a> avant de commencer.</p>`,
  };

  P['nav-link'] = {
    usage: {
      do: ['aria-current="page" sur le lien de la page affichée.', 'Une icône par lien, ou aucune : pas de mélange dans une même liste.', 'Un compteur (badge) seulement s\'il demande une action.'],
      dont: ['Des nav-links pour des actions : utiliser des boutons ou un menu.'],
    },
    controls: [text('label', 'Texte', 'Projets'), ICON('folder'), text('badge', 'Compteur', '12'), toggle('current', 'Page active', true), TONE, SIZE],
    stage: 'narrow',
    render: (s) => `<nav class="stack" style="--gap: var(--space-01)" aria-label="Exemple">
  <a class="${cx('nav-link', tn(s), sz(s))}" href="#"${s.current ? ' aria-current="page"' : ''}>${ic(s.icon)}${esc(s.label)}${s.badge ? `<span class="badge tone-neutral size-sm">${esc(s.badge)}</span>` : ''}</a>
  <a class="${cx('nav-link', tn(s), sz(s))}" href="#">${ic(s.icon && 'gear')}Réglages</a>
</nav>`,
  };

  P['skip-link'] = {
    usage: {
      do: ['Le premier élément focalisable de la page, avant le logo.', 'Un texte qui dit où il mène : « Aller au contenu ».', 'tabindex="-1" sur la cible si ce n\'est pas un champ, pour que le focus y aille vraiment.'],
      dont: ['Le masquer avec display: none ou visibility: hidden : il ne recevrait plus le focus.', 'Plus de trois liens : on cherche à gagner du temps.'],
    },
    controls: [text('label', 'Texte', 'Aller au contenu'), text('target', 'Cible (id)', 'contenu'), seg('tone', 'Couleur', [['', 'Inversée'], ['brand', 'Marque'], ['neutral', 'Neutre']]), toggle('icon', 'Icône', false), toggle('second', 'Deuxième lien (recherche)', false), SIZE],
    stage: 'narrow',
    render: (s) => {
      const one = (label, target, icon) => `<a class="${cx('skip-link', s.tone && 'tone-' + s.tone, sz(s))}" href="#${esc(target)}">${s.icon ? ic(icon) : ''}${esc(label)}</a>`;
      const links = s.second
        ? `<nav class="skip-links" aria-label="Accès rapide">\n  ${one(s.label, s.target, 'arrow-down')}\n  ${one('Aller à la recherche', 'recherche', 'magnifying-glass')}\n</nav>`
        : one(s.label, s.target, 'arrow-down');
      return `<!-- Premier élément du <body> -->
${links}
<!-- … en-tête, navigation … -->
<main id="${esc(s.target)}" tabindex="-1">…</main>`;
    },
  };

  P.input = {
    usage: {
      do: ['Toujours un libellé visible (voir le pattern Champ de formulaire).', 'Le bon type : email, tel, number, search… le clavier mobile s\'adapte.', 'aria-invalid="true" pour une erreur, avec un message qui dit comment corriger.'],
      dont: ['Le placeholder comme seul libellé : il disparaît à la saisie.', 'Désactiver un champ sans dire pourquoi.', 'Un champ sur une ligne pour un texte long : utiliser une Zone de texte.'],
    },
    controls: [select('type', 'Type', ['text', 'email', 'password', 'search', 'number', 'tel']), text('placeholder', 'Placeholder', 'Ada Lovelace'), text('value', 'Valeur', ''), STATE, SIZE],
    stage: 'narrow',
    render: (s) => {
      const a = attr(s.placeholder, `placeholder="${esc(s.placeholder)}"`) + attr(s.state === 'error', 'aria-invalid="true"') + attr(s.state === 'disabled', 'disabled');
      return `<input class="${cx('input', sz(s))}" type="${s.type}"${s.value ? ` value="${esc(s.value)}"` : ''}${a} aria-label="Nom">`;
    },
  };

  P.textarea = {
    js: true,
    usage: {
      do: ['Pour un texte libre de plus d\'une phrase : un message, une description, une adresse.', 'Une hauteur de départ qui laisse voir 3 à 5 lignes, ou .input-grow.', 'Un compteur (data-count + maxlength) quand la limite compte vraiment : un message, une bio.'],
      dont: ['Retirer la poignée sans hauteur auto : un long texte devient pénible à relire.', 'Un compteur sur un champ sans limite utile : il ajoute du bruit.', 'Une zone de texte pour une valeur courte (nom, ville) : utiliser un Champ texte.'],
    },
    controls: [text('label', 'Libellé', 'Message'), text('placeholder', 'Placeholder', 'Votre message…'), text('value', 'Valeur', ''),
      toggle('grow', 'Hauteur auto', true), toggle('handle', 'Poignée de redimensionnement', true), toggle('count', 'Compteur', true), num('max', 'Limite (maxlength)', 50, 500, 280, 10), STATE, SIZE],
    stage: 'narrow',
    render: (s) => {
      const a = (s.count ? ` maxlength="${s.max}" data-count` : '') + attr(s.placeholder, `placeholder="${esc(s.placeholder)}"`) + attr(s.state === 'error', 'aria-invalid="true"') + attr(s.state === 'disabled', 'disabled');
      return `<label class="field" style="width: 100%">
  <span class="label">${esc(s.label)}</span>
  <textarea class="${cx('input', s.grow && 'input-grow', !s.handle && 'input-no-resize', sz(s))}"${a}>${esc(s.value)}</textarea>
</label>`;
    },
  };

  P.select = {
    usage: {
      do: ['Pour choisir une option parmi beaucoup (plus de 5).', 'Une option par défaut sensée, ou une première option « Choisir… ».'],
      dont: ['Moins de 5 options : préférer des radios ou un segmented control, visibles d\'un coup.', 'Un select pour naviguer entre des pages.'],
    },
    controls: [text('options', 'Options (séparées par des virgules)', 'France, Belgique, Suisse, Canada'), STATE, SIZE],
    stage: 'narrow',
    render: (s) => `<select class="${cx('select', sz(s))}" aria-label="Pays"${attr(s.state === 'error', 'aria-invalid="true"')}${attr(s.state === 'disabled', 'disabled')}>
${list(s.options).map((o) => `  <option>${esc(o)}</option>`).join('\n')}
</select>`,
  };

  P.checkbox = {
    usage: {
      do: ['Pour des choix indépendants, ou un seul oui/non qui s\'applique à l\'envoi d\'un formulaire.', 'L\'état indéterminé pour une case « tout sélectionner » partielle.'],
      dont: ['Pour un réglage qui s\'applique tout de suite : utiliser un Switch.', 'Pour un choix exclusif : utiliser des radios.'],
    },
    controls: [text('label', 'Libellé', 'J\'accepte les conditions'), seg('checked', 'Valeur', [['on', 'Coché'], ['off', 'Non coché'], ['mixed', 'Indéterminé']]), toggle('disabled', 'Désactivé'), TONE, SIZE],
    render: (s) => `<label class="${cx('check', tn(s), sz(s))}"><input type="checkbox" class="checkbox"${attr(s.checked === 'on', 'checked')}${attr(s.disabled, 'disabled')}${attr(s.checked === 'mixed', 'data-indeterminate')}> ${esc(s.label)}</label>${s.checked === 'mixed' ? '\n<!-- indéterminé : input.indeterminate = true en JS -->' : ''}`,
    after: (stage) => stage.querySelectorAll('[data-indeterminate]').forEach((i) => (i.indeterminate = true)),
  };

  P.radio = {
    usage: {
      do: ['Pour un choix exclusif entre 2 et 6 options, toutes visibles.', 'Toujours dans un fieldset avec une légende.', 'Une option cochée par défaut quand c\'est possible.'],
      dont: ['Plus de 6 options : utiliser un Select.', 'Un radio seul : utiliser une checkbox.'],
    },
    controls: [text('legend', 'Légende', 'Livraison'), text('options', 'Options (séparées par des virgules)', 'Standard, Express, Retrait en magasin'), seg('dir', 'Disposition', [['col', 'Colonne'], ['row', 'Ligne']]),
      toggle('disabledLast', 'Dernière option désactivée'), TONE, SIZE],
    render: (s) => {
      const o = list(s.options);
      return `<fieldset class="${cx('radio-group', s.dir === 'row' && 'row', tn(s), sz(s))}">
  <legend class="label">${esc(s.legend)}</legend>
${o.map((x, i) => `  <label class="check"><input type="radio" class="radio" name="bd-radio"${attr(i === 0, 'checked')}${attr(s.disabledLast && i === o.length - 1, 'disabled')}> ${esc(x)}</label>`).join('\n')}
</fieldset>`;
    },
  };

  P['choice-card'] = {
    js: false,
    usage: {
      do: ['Pour 2 à 6 options qu\'on compare avant de choisir : une offre, un mode de livraison, des modules.', 'Un titre court et une ligne qui fait la différence (prix, délai, limite).', 'La même position de contrôle pour toutes les cartes d\'un groupe.'],
      dont: ['Un lien ou un bouton dans la carte : le clic coche la carte, il ne doit pas faire autre chose.', 'Des cartes pour un simple oui / non : utiliser un Switch ou une Checkbox.', 'Plus de 6 options : préférer une liste de radios ou un Select.'],
    },
    controls: [seg('type', 'Contrôle', [['radio', 'Radio'], ['checkbox', 'Checkbox']]),
      select('pos', 'Position', [['top-left', 'Haut gauche'], ['top-right', 'Haut droite'], ['bottom-left', 'Bas gauche'], ['bottom-right', 'Bas droite'], ['top', 'Haut, centré'], ['bottom', 'Bas, centré'], ['left', 'Gauche, centré'], ['right', 'Droite, centré']], 'top-right'),
      toggle('desc', 'Description', true), toggle('icon', 'Icône', false), toggle('disabled', 'Une option désactivée'), num('items', 'Cartes', 2, 4, 3), TONE, SIZE],
    render: (s) => {
      const O = [['Découverte', '1 projet, 2 membres. Gratuit.', 'rocket-launch'], ['Équipe', 'Projets illimités, 10 membres.', 'users-three'], ['Entreprise', 'SSO et support dédié.', 'buildings'], ['Sur mesure', 'Parlons de votre projet.', 'chat-circle']];
      const radio = s.type === 'radio';
      const cards = O.slice(0, s.items).map(([t, d, i], k) => {
        const a = (k === 1 ? ' checked' : '') + (s.disabled && k === s.items - 1 ? ' disabled' : '');
        return `  <label class="${cx('choice-card', s.pos !== 'top-left' && 'choice-card-' + s.pos)}">
    <input type="${s.type}" class="${s.type}"${radio ? ' name="offre"' : ''}${a}>
    <span class="choice-card-body">${s.icon ? ic(i) : ''}<span class="choice-card-title">${t}</span>${s.desc ? `<span class="choice-card-desc">${d}</span>` : ''}</span>
  </label>`;
      });
      return `<fieldset class="${cx('choice-group', tn(s), sz(s))}">\n  <legend class="label">${radio ? 'Offre' : 'Options'}</legend>\n${cards.join('\n')}\n</fieldset>`;
    },
  };

  P.switch = {
    usage: {
      do: ['Pour un réglage qui prend effet immédiatement (notifications, mode sombre).', 'Un libellé qui décrit l\'état activé : « Notifications », pas « Activer/désactiver ».'],
      dont: ['Dans un formulaire à valider : utiliser une checkbox.'],
    },
    controls: [text('label', 'Libellé', 'Notifications'), toggle('checked', 'Activé', true), toggle('disabled', 'Désactivé'), TONE, SIZE],
    render: (s) => `<label class="${cx('check', tn(s), sz(s))}"><input type="checkbox" role="switch" class="switch"${attr(s.checked, 'checked')}${attr(s.disabled, 'disabled')}> ${esc(s.label)}</label>`,
  };

  P.segmented = {
    usage: {
      do: ['Pour basculer entre 2 et 5 vues ou périodes d\'un même contenu.', 'Des libellés courts et de longueur proche.', '.segmented-vertical quand les libellés ne tiennent pas sur une ligne : dans un panneau de réglages, une barre latérale.'],
      dont: ['Pour naviguer entre des contenus différents : utiliser des Tabs.', 'Plus de 5 options.'],
    },
    controls: [text('options', 'Options (séparées par des virgules)', 'Jour, Semaine, Mois, Année'), num('selected', 'Option choisie', 1, 5, 2), toggle('full', 'Pleine largeur (.is-full)'), toggle('vertical', 'Verticale (.segmented-vertical)'), SIZE],
    render: (s) => {
      const o = list(s.options).slice(0, 5);
      return `<div class="${cx('segmented', s.vertical && 'segmented-vertical', s.full && 'is-full', sz(s))}" role="radiogroup" aria-label="Période">
${o.map((x, i) => `  <label><input type="radio" name="bd-seg"${attr(i === Math.min(s.selected, o.length) - 1, 'checked')}>${esc(x)}</label>`).join('\n')}
</div>`;
    },
  };

  P.slider = {
    js: true,
    usage: {
      do: ['Pour une valeur approximative dans une plage (volume, budget, zoom).', 'Afficher la valeur choisie à côté du libellé.'],
      dont: ['Pour une valeur exacte : un Input type number est plus rapide.'],
    },
    controls: [text('label', 'Libellé', 'Volume'), num('value', 'Valeur', 0, 100, 60), num('step', 'Pas', 1, 25, 1), toggle('showValue', 'Afficher la valeur', true), toggle('disabled', 'Désactivé'), TONE, SIZE],
    stage: 'narrow',
    render: (s) => `<label class="field">
  <span class="label"${s.showValue ? ' style="display:flex;justify-content:space-between"' : ''}>${esc(s.label)}${s.showValue ? ` <span class="text-muted fw-regular">${s.value}</span>` : ''}</span>
  <input type="range" class="${cx('slider', tn(s), sz(s))}" min="0" max="100" step="${s.step}" value="${s.value}"${attr(s.disabled, 'disabled')}>
</label>`,
    after: (stage) => {
      Socle.refresh();
      const r = stage.querySelector('input'), v = stage.querySelector('.label span');
      if (r && v) r.addEventListener('input', () => (v.textContent = r.value));
    },
  };

  P.upload = {
    js: true,
    usage: {
      do: ['Dire les formats et la taille maximum acceptés.', 'Montrer chaque fichier avec sa progression et une façon de le retirer.'],
      dont: ['Cacher l\'input : il reste cliquable et accessible au clavier dans la zone.'],
    },
    controls: [text('title', 'Titre', 'Choisir des fichiers'), text('rest', 'Suite', 'ou les glisser ici'), text('hint', 'Aide', 'PNG, JPG ou PDF · 10 Mo maximum'), ICON('upload-simple'),
      toggle('multiple', 'Plusieurs fichiers', true), toggle('disabled', 'Désactivé'), TONE],
    render: (s) => `<label class="${cx('dropzone', tn(s))}">
  <input type="file"${attr(s.multiple, 'multiple')}${attr(s.disabled, 'disabled')}>
  ${ic(s.icon)}
  <span><strong>${esc(s.title)}</strong> ${esc(s.rest)}</span>
  ${s.hint ? `<span class="hint">${esc(s.hint)}</span>` : ''}
</label>`,
  };

  P.badge = {
    usage: {
      do: ['Pour un statut ou une catégorie courte : un ou deux mots.', 'Le ton suit le sens : succès, avertissement, erreur.', 'Une icône ou un point en plus de la couleur pour un statut.'],
      dont: ['Un badge cliquable : utiliser un bouton.', 'Une phrase entière.'],
    },
    controls: [text('label', 'Texte', 'En ligne'), seg('variant', 'Variante', [['', 'Soft'], ['badge-solid', 'Solid'], ['badge-outline', 'Outline']]), toggle('pill', 'Arrondi (pill)'),
      seg('lead', 'Devant', [['none', 'Rien'], ['dot', 'Point'], ['icon', 'Icône']], 'dot'), ICON('check'), { ...TONE, value: 'success' }, SIZE],
    render: (s) => `<span class="${cx('badge', s.variant, s.pill && 'badge-pill', tn(s), sz(s))}">${s.lead === 'dot' ? '<span class="dot"></span>' : s.lead === 'icon' ? ic(s.icon) : ''}${esc(s.label)}</span>`,
  };

  P.avatar = {
    usage: {
      do: ['Initiales en repli quand il n\'y a pas de photo.', 'Carré pour une organisation ou un projet, rond pour une personne.', 'alt vide sur l\'image si le nom est écrit à côté.'],
      dont: ['Plus de 5 avatars dans un groupe : finir par « +N ».'],
    },
    controls: [seg('content', 'Contenu', [['initials', 'Initiales'], ['icon', 'Icône'], ['image', 'Image']]), text('initials', 'Initiales', 'CL'), ICON('user'),
      seg('shape', 'Forme', [['', 'Rond'], ['avatar-square', 'Carré']]), toggle('group', 'Groupe'), TONE, SIZE],
    render: (s) => {
      const img = `<img alt="" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' fill='%23f5d90a'/%3E%3Ccircle cx='20' cy='16' r='7' fill='%23a35829'/%3E%3Cpath d='M6 40c2-9 8-13 14-13s12 4 14 13z' fill='%23a35829'/%3E%3C/svg%3E">`;
      const inner = s.content === 'image' ? img : s.content === 'icon' ? ic(s.icon) : esc(s.initials);
      const one = `<span class="${cx('avatar', s.shape, tn(s), sz(s))}">${inner}</span>`;
      if (!s.group) return one;
      return `<div class="avatar-group">
  ${one}
  <span class="${cx('avatar', s.shape, 'tone-success', sz(s))}">NO</span>
  <span class="${cx('avatar', s.shape, 'tone-warning', sz(s))}">IN</span>
  <span class="${cx('avatar', s.shape, 'tone-neutral', sz(s))}">+3</span>
</div>`;
    },
  };

  P.kbd = {
    usage: {
      do: ['Une touche par <kbd>, et « + » entre les touches d\'un raccourci.', 'Les symboles de la plateforme (⌘ sur Mac, Ctrl ailleurs).'],
      dont: ['Pour du code ou une valeur : utiliser <code>.'],
    },
    controls: [text('keys', 'Touches (séparées par des espaces)', '⌘ K'), seg('join', 'Entre les touches', [['', 'Espace'], ['+', '+']]), text('label', 'Texte devant', 'Rechercher :'),
      seg('size', 'Taille du texte', [['text-sm', 'sm'], ['', 'md'], ['text-lg', 'lg']], '')],
    render: (s) => `<p${s.size ? ` class="${s.size}"` : ''}>${esc(s.label)} ${String(s.keys).split(/\s+/).filter(Boolean).map((k) => `<kbd class="kbd">${esc(k)}</kbd>`).join(s.join ? ' + ' : ' ')}</p>`,
  };

  P.card = {
    usage: {
      do: ['Pour regrouper un contenu et ses actions (une offre, un projet, un réglage).', '.card-elevated pour ce qui flotte au-dessus du reste.', 'Un texte alternatif qui décrit l\'image, ou alt="" si elle est purement décorative.'],
      dont: ['Des cartes dans des cartes.', 'Rendre toute la carte cliquable et y mettre aussi des boutons.'],
    },
    controls: [text('title', 'Titre', 'Abonnement Pro'), text('body', 'Texte', 'Projets illimités, export des tokens et support prioritaire.'), seg('variant', 'Style', [['', 'Bordure'], ['card-elevated', 'Ombre']]),
      seg('media', 'Image', [['', 'Aucune'], ['full', 'Pleine largeur'], ['inset', 'Encadrée']]), toggle('badge', 'Badge'), toggle('footer', 'Actions en pied', true)],
    stage: 'narrow',
    render: (s) => `<div class="${cx('card', s.variant)}">
${s.media ? `  <img class="${cx('card-media', s.media === 'inset' && 'card-media-inset')}" src="docs/img/paysage.svg" alt="Montagnes au bord d'un lac" width="640" height="360">\n` : ''}${s.badge ? '  <span class="badge tone-success" style="align-self: flex-start">Actif</span>\n' : ''}  <h3 class="card-title">${esc(s.title)}</h3>
  <p class="text-muted text-sm">${esc(s.body)}</p>${s.footer ? `
  <div class="card-footer"><button class="btn btn-ghost tone-neutral size-sm">Plus tard</button><button class="btn size-sm">Passer en Pro</button></div>` : ''}
</div>`,
  };

  P.divider = {
    usage: {
      do: ['Pour séparer deux groupes qui n\'ont pas déjà un espacement ou un titre.', 'Avec libellé pour un choix alternatif : « ou continuer avec ».'],
      dont: ['Un trait entre chaque élément d\'une liste : l\'espacement suffit souvent.'],
    },
    controls: [seg('type', 'Type', [['h', 'Horizontal'], ['label', 'Avec libellé'], ['v', 'Vertical']]), text('label', 'Libellé', 'ou continuer avec')],
    stage: 'narrow',
    render: (s) => s.type === 'v'
      ? `<div class="row">
  <a class="link link-muted text-sm" href="#">Aide</a>
  <span class="divider-vertical" role="separator" aria-orientation="vertical"></span>
  <a class="link link-muted text-sm" href="#">Confidentialité</a>
</div>`
      : s.type === 'label' ? `<div class="divider-label" role="separator">${esc(s.label)}</div>` : '<p class="text-sm text-muted">Au-dessus</p>\n<hr class="divider">\n<p class="text-sm text-muted">En dessous</p>',
  };

  const ALERT_ICON = { brand: 'sparkle', neutral: 'bell', danger: 'x-circle', success: 'check-circle', warning: 'warning', info: 'info' };
  P.alert = {
    usage: {
      do: ['Un titre qui dit ce qui se passe, un texte qui dit quoi faire.', 'role="alert" pour une erreur urgente, role="status" sinon.', 'Une icône en plus de la couleur.'],
      dont: ['Plusieurs alertes pleines sur une même page : garder le plein pour ce qui est le plus grave.', 'Pour un retour bref après une action : utiliser un Toast.', 'Plusieurs alertes empilées en haut d\'une page.', 'Une croix sur une erreur bloquante : elle doit rester tant que le problème existe.'],
    },
    controls: [seg('variant', 'Style', [['soft', 'Doux'], ['solid', 'Plein'], ['outline', 'Contour'], ['bar', 'Barre']]), text('title', 'Titre', 'Quota bientôt atteint'), text('body', 'Texte', 'Il vous reste 3 exports ce mois-ci.'), { ...TONE, value: 'warning' }, toggle('icon', 'Icône', true), toggle('close', 'Croix de fermeture', true)],
    render: (s) => `<div class="${cx('alert', s.variant !== 'soft' && 'alert-' + s.variant, 'tone-' + s.tone)}" role="${s.tone === 'danger' ? 'alert' : 'status'}">
${s.icon ? `  ${ic(ALERT_ICON[s.tone], 'alert-icon')}\n` : ''}  <div><strong class="alert-title">${esc(s.title)}</strong>${esc(s.body)}</div>
${s.close ? `  <button class="btn btn-ghost btn-icon size-xs alert-close" aria-label="Fermer l'alerte">${ic('x')}</button>\n` : ''}</div>`,
  };

  P['input-number'] = {
    js: true,
    usage: {
      do: ['Pour de petites quantités qu\'on ajuste d\'un cran : invités, exemplaires, étapes.', 'min, max et step sur le champ : les boutons s\'arrêtent aux bornes.', 'L\'unité en .input-addon après le bouton +.'],
      dont: ['Pour un numéro (téléphone, code postal, carte) : un champ texte avec inputmode="numeric".', 'Pour une grande plage : préférer un Slider ou une saisie libre.'],
    },
    controls: [text('label', 'Libellé', 'Quantité'), num('value', 'Valeur', 0, 20, 2), num('min', 'Minimum', 0, 10, 1), num('max', 'Maximum', 5, 20, 10), seg('step', 'Pas', [['1', '1'], ['0.5', '0,5'], ['5', '5']]), text('unit', 'Unité', ''), STATE, SIZE],
    stage: 'narrow',
    render: (s) => `<label class="field" style="width: 180px">
  <span class="label">${esc(s.label)}</span>
  <div class="${cx('input-group input-number', sz(s))}">
    <button class="btn btn-ghost btn-icon tone-neutral size-xs" data-step="-1" tabindex="-1" aria-label="Diminuer">${ic('minus')}</button>
    <input class="input" type="number" value="${s.value}" min="${s.min}" max="${s.max}" step="${s.step}"${attr(s.state === 'error', 'aria-invalid="true"')}${attr(s.state === 'disabled', 'disabled')}>
    <button class="btn btn-ghost btn-icon tone-neutral size-xs" data-step="1" tabindex="-1" aria-label="Augmenter">${ic('plus')}</button>${s.unit ? `\n    <span class="input-addon">${esc(s.unit)}</span>` : ''}
  </div>
</label>`,
  };

  P.combobox = {
    js: true,
    usage: {
      do: ['Au-delà d\'une dizaine d\'options, quand on connaît ce qu\'on cherche.', 'Un libellé visible et un placeholder qui dit qu\'on peut taper.', 'Le <label for> à côté du .combobox, pas autour : un label n\'englobe que son champ.', 'data-value sur les options si la valeur envoyée diffère du texte.'],
      dont: ['Pour 2 à 6 options : un Radio ou un Segmented control montre tout d\'un coup.', 'Des options avec icônes ou deux lignes : le filtre ne garde que le texte.'],
    },
    controls: [text('label', 'Libellé', 'Pays'), text('options', 'Options (séparées par des virgules)', 'Allemagne, Belgique, Canada, Espagne, France, Italie, Portugal, Québec, Suisse'), text('placeholder', 'Placeholder', 'Tapez pour filtrer…'), toggle('icon', 'Icône loupe', true), SIZE],
    stage: 'narrow',
    render: (s) => `<div class="field">
  <label class="label" for="cb-demo">${esc(s.label)}</label>
  <div class="combobox">
    <div class="${cx('input-group', sz(s))}">${s.icon ? '\n      ' + ic('magnifying-glass') : ''}
      <input class="input" role="combobox" id="cb-demo" placeholder="${esc(s.placeholder)}">
      <button class="btn btn-ghost btn-icon tone-neutral size-xs combobox-toggle" tabindex="-1" aria-label="Afficher les options">${ic('caret-down')}</button>
    </div>
    <ul class="menu combobox-list" role="listbox" aria-label="${esc(s.label)}">
${list(s.options).map((o) => `      <li role="option">${esc(o)}</li>`).join('\n')}
    </ul>
  </div>
</div>`,
  };

  P.datepicker = {
    js: true,
    usage: {
      do: ['Pour une date proche ou à situer dans la semaine : rendez-vous, départ, échéance.', 'Le format attendu (jj/mm/aaaa) en placeholder : il disparaît dès qu\'on tape, la saisie guidée prend le relais.', 'data-min, data-max et data-disabled-days plutôt qu\'un message d\'erreur après coup.', 'Laisser la saisie au clavier : c\'est souvent le plus rapide.'],
      dont: ['Pour une date de naissance : trois champs jour, mois, année ou un champ seul, plus rapides que des dizaines de clics.', 'Un champ en lecture seule qui oblige à passer par le calendrier.'],
    },
    controls: [seg('kind', 'Type', [['day', 'Date'], ['range', 'Période'], ['month', 'Mois'], ['year', 'Année']]), text('label', 'Libellé', 'Date de départ'), toggle('hint', 'Aide sur le format'), toggle('future', 'À partir d\'aujourd\'hui'), toggle('weekdays', 'Jours ouvrés seulement'), toggle('inline', 'Calendrier seul'), SIZE, { ...TONE, value: 'brand' }],
    stage: 'narrow',
    render: (s) => {
      const range = s.kind === 'range', mode = s.kind === 'month' || s.kind === 'year' ? s.kind : '';
      const data = `${mode ? ` data-mode="${mode}"` : ''}${s.future ? ' data-min="today"' : ''}${s.weekdays && !mode ? ' data-disabled-days="0,6"' : ''}`;
      const cls = (base) => cx(base, range && 'datepicker-range', sz(s), s.tone && s.tone !== 'brand' ? 'tone-' + s.tone : '');
      if (s.inline) return `<div class="${cls('datepicker datepicker-inline')}"${data} data-label="${esc(s.label)}"></div>`;
      const fmt = mode === 'month' ? 'mm/aaaa' : mode === 'year' ? 'aaaa' : 'jj/mm/aaaa';
      const btn = `<button type="button" class="btn btn-ghost btn-icon tone-neutral size-xs datepicker-toggle" aria-label="${range ? 'Choisir les dates' : mode === 'month' ? 'Choisir un mois' : mode === 'year' ? 'Choisir une année' : 'Choisir une date'}">${ic('calendar-blank')}</button>`;
      const hint = s.hint ? `\n  <span class="hint" id="dp-demo-hint">Format : ${fmt}</span>` : '';
      const desc = (extra) => [extra, s.hint && 'dp-demo-hint'].filter(Boolean).join(' ');
      if (range) return `<div class="field">
  <span class="label" id="dp-demo-l">${esc(s.label)}</span>${hint}
  <div class="${cls('datepicker')}"${data}>
    <div class="input-group">
      <input class="input" aria-label="Départ" aria-describedby="${desc('dp-demo-l')}" placeholder="Départ">
      <span class="datepicker-range-sep" aria-hidden="true">→</span>
      <input class="input" aria-label="Arrivée" aria-describedby="${desc('dp-demo-l')}" placeholder="Arrivée">
      ${btn}
    </div>
  </div>
</div>`;
      return `<div class="field">
  <label class="label" for="dp-demo">${esc(s.label)}</label>${hint}
  <div class="${cls('datepicker')}"${data}>
    <div class="input-group">
      <input class="input" id="dp-demo" inputmode="numeric" autocomplete="off" placeholder="${fmt}"${s.hint ? ' aria-describedby="dp-demo-hint"' : ''}>
      ${btn}
    </div>
  </div>
</div>`;
    },
  };

  P.timepicker = {
    js: true,
    usage: {
      do: ['Un pas des minutes (data-step) adapté au métier : 15 min pour un rendez-vous, 5 pour un horaire précis.', 'data-min et data-max pour les heures d\'ouverture.', 'Laisser taper une heure précise : les colonnes ne sont qu\'une aide.'],
      dont: ['Pour une durée (1 h 30) : un Number input avec l\'unité.', 'Un pas de 1 minute sans raison : 60 valeurs à faire défiler.'],
    },
    controls: [text('label', 'Libellé', 'Heure du rendez-vous'), seg('step', 'Pas des minutes', [['1', '1 min'], ['5', '5 min'], ['15', '15 min'], ['30', '30 min']], '5'), toggle('hours', 'Heures de bureau (08:00–18:00)', true), SIZE],
    stage: 'narrow',
    render: (s) => `<div class="field">
  <label class="label" for="tp-demo">${esc(s.label)}</label>
  <div class="${cx('timepicker', sz(s))}" ${s.step !== '5' ? ` data-step="${s.step}"` : ''}${s.hours ? ' data-min="08:00" data-max="18:00"' : ''} style="max-width: 9rem">
    <div class="input-group">
      <input class="input" id="tp-demo" placeholder="hh:mm">
      <button type="button" class="btn btn-ghost btn-icon tone-neutral size-xs timepicker-toggle" aria-label="Afficher les heures">${ic('clock')}</button>
    </div>
  </div>
</div>`,
  };

  P.banner = {
    js: true,
    usage: {
      do: ['Une seule phrase, et au plus un lien ou un bouton.', 'Tout en haut de la page, avant la navbar.', 'data-dismiss-key pour qu\'une annonce fermée ne revienne pas.'],
      dont: ['Pour un message lié à une partie de la page : utiliser une Alert à cet endroit.', 'Plusieurs bandeaux empilés.', 'Une croix sur une information indispensable (compte suspendu, mode démo obligatoire).'],
    },
    controls: [text('text', 'Texte', 'Les tableaux se trient maintenant par colonne.'), toggle('solid', 'Plein'), { ...TONE, value: 'brand' }, toggle('icon', 'Icône', true), toggle('link', 'Lien', true), toggle('close', 'Croix de fermeture', true)],
    stage: 'flush',
    render: (s) => `<div class="${cx('banner', s.solid && 'banner-solid', 'tone-' + s.tone)}" role="region" aria-label="Annonce">
  <div class="banner-content">${s.icon ? ic(ALERT_ICON[s.tone] || 'sparkle') : ''}<p>${esc(s.text)}</p>${s.link ? '<a class="link" href="#">En savoir plus</a>' : ''}</div>${s.close ? `
  <button class="btn btn-ghost btn-icon size-xs banner-close" aria-label="Fermer l'annonce">${ic('x')}</button>` : ''}
</div>`,
  };

  P['input-group'] = {
    js: true,
    usage: {
      do: ['Une icône qui dit à quoi sert le champ : recherche, e-mail, lien.', 'Un préfixe ou une unité fixe (https://, €, km) en .input-addon plutôt que dans la valeur.', 'Le bouton .input-clear sur une recherche : il n\'apparaît que s\'il y a du texte.'],
      dont: ['Une icône à la place du libellé : le champ garde un label visible ou un aria-label.', 'Plus d\'un élément de chaque côté du champ.'],
    },
    controls: [seg('start', 'Début', [['icon', 'Icône'], ['addon', 'Préfixe'], ['none', 'Rien']]), seg('end', 'Fin', [['clear', 'Effacer'], ['kbd', 'Raccourci'], ['addon', 'Unité'], ['button', 'Bouton'], ['none', 'Rien']]),
      text('placeholder', 'Placeholder', 'Rechercher…'), text('value', 'Valeur', 'Atlas'), STATE, SIZE],
    stage: 'narrow',
    render: (s) => {
      const start = { icon: '  ' + ic('magnifying-glass') + '\n', addon: '  <span class="input-addon">https://</span>\n', none: '' }[s.start];
      const end = {
        clear: `  <button class="btn btn-ghost btn-icon tone-neutral size-xs input-clear" aria-label="Effacer">${ic('x')}</button>\n`,
        kbd: '  <kbd class="kbd">⌘K</kbd>\n', addon: '  <span class="input-addon">€</span>\n',
        button: `  <button class="btn btn-soft size-xs">${ic('copy')}Copier</button>\n`, none: '',
      }[s.end];
      const input = `<input class="input"${s.end === 'clear' ? ' type="search"' : ''} placeholder="${esc(s.placeholder)}"${s.value ? ` value="${esc(s.value)}"` : ''} aria-label="Rechercher"${attr(s.state === 'error', 'aria-invalid="true"')}${attr(s.state === 'disabled', 'disabled')}>`;
      return `<div class="${cx('input-group', sz(s))}">\n${start}  ${input}\n${end}</div>`;
    },
  };

  P.stat = {
    usage: {
      do: ['Quatre tuiles au plus sur une rangée, pour les chiffres qu\'on regarde en premier.', 'Une évolution avec sa référence (« vs période précédente »).', 'La couleur selon le jugement : une baisse du délai est verte.'],
      dont: ['Une couleur seule pour dire si c\'est bien : le signe et la flèche restent.', 'Des décimales inutiles : 82 % plutôt que 82,04 %.'],
    },
    controls: [text('label', 'Libellé', 'Disponibilité du parc'), text('value', 'Valeur', '82,0 %'), num('delta', 'Évolution (%)', -20, 20, 3.1, 0.1),
      toggle('invert', 'Une baisse est une bonne nouvelle'), toggle('spark', 'Mini-courbe', true), toggle('icon', 'Icône', true)],
    stage: 'narrow',
    render: (s) => {
      const d = Number(s.delta), good = s.invert ? d < 0 : d > 0;
      const cls = d === 0 ? 'is-flat' : good ? 'is-good' : 'is-bad';
      const arrow = d > 0 ? 'arrow-up-right' : d < 0 ? 'arrow-down-right' : 'minus';
      const txt = (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(d).toFixed(1).replace('.', ',') + ' %';
      const ys = [24, 20, 26, 18, 22, 14, 17, 10, 13, 6, 8], pts = (d < 0 ? ys.slice().reverse() : ys).map((y, i) => `${i * 10},${y}`).join(' ');
      const spark = s.spark ? `\n    <svg class="stat-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>` : '';
      return `<article class="card stat">
  <span class="stat-label">${s.icon ? ic('gauge') : ''}${esc(s.label)}</span>
  <span class="stat-value">${esc(s.value)}</span>
  <div class="stat-foot">
    <span><span class="delta ${cls}">${ic(arrow)}${txt}</span> vs période précédente</span>${spark}
  </div>
</article>`;
    },
  };

  P.timeline = {
    usage: {
      do: ['Du plus récent au plus ancien, avec une heure relative (« il y a 5 min »).', 'Qui a fait quoi : le nom en gras, l\'action en texte courant.', 'Un ton sur les événements qui comptent (résolu, alerte), neutre pour le reste.'],
      dont: ['Des étapes à suivre dans l\'ordre : c\'est un Stepper.', 'Un fil sans fin : paginer ou proposer « Voir tout ».'],
    },
    controls: [num('items', 'Événements', 2, 5, 4), seg('marker', 'Marqueur', [['icon', 'Icônes'], ['dot', 'Points'], ['avatar', 'Avatars']]), toggle('tones', 'Tons', true)],
    stage: 'narrow',
    render: (s) => {
      const E = [['check', 'success', 'NO', 'Noé', 'a résolu l\'incident', 'il y a 5 min'], ['chat-text', 'neutral', 'CL', 'Camille', 'a ajouté une note', 'il y a 20 min'],
        ['arrows-left-right', 'info', 'SA', 'Sacha', 'a basculé le trafic', 'il y a 35 min'], ['warning', 'warning', 'IN', 'Inès', 'a déclaré l\'incident', 'il y a 47 min'],
        ['bell-ringing', 'danger', 'SV', 'Supervision', 'a déclenché une alerte', 'il y a 52 min']];
      const items = E.slice(0, s.items).map(([icon, tone, ini, who, what, when]) => {
        const t = s.tones && tone !== 'neutral' ? ' tone-' + tone : '';
        const marker = s.marker === 'avatar' ? `<span class="avatar size-sm">${ini}</span>` : `<span class="timeline-marker">${s.marker === 'icon' ? ic(icon) : ''}</span>`;
        return `  <li class="timeline-item${t}">\n    ${marker}\n    <div class="timeline-body"><strong>${who}</strong> ${what}<time>${when}</time></div>\n  </li>`;
      });
      return `<ol class="timeline">\n${items.join('\n')}\n</ol>`;
    },
  };

  P.list = {
    js: false,
    usage: {
      do: ['<ul> quand l\'ordre ne compte pas, <ol> pour des étapes ou un classement.', 'Des éléments courts et de même forme (tous des noms, ou tous des phrases).', '.list-check pour comparer des offres ; .is-off dit ce qui n\'est pas inclus, la croix ne suffit pas seule : le texte reste lisible.'],
      dont: ['Plus de deux niveaux de sous-listes.', 'Une liste pour mettre en page des blocs sans rapport : utiliser une grille.', 'Une liste à un seul élément.'],
    },
    controls: [seg('kind', 'Type', [['ul', 'Puces'], ['ol', 'Numéros'], ['check', 'Coches'], ['plain', 'Sans marqueur'], ['divided', 'Séparée'], ['rich', 'Lignes riches']]),
      num('items', 'Éléments', 2, 6, 4), toggle('nested', 'Sous-liste (puces, numéros)'), TONE, SIZE],
    render: (s) => {
      const T = ['Projets illimités', '10 membres', 'Historique sur 90 jours', 'Connexion d\'entreprise (SSO)', 'Support prioritaire', 'Export des données'];
      const c = (extra) => cx('list', extra, tn(s), sz(s));
      if (s.kind === 'rich') {
        const R = [['CL', 'Camille Laurent', 'camille@exemple.fr', 'Admin'], ['YB', 'Yanis Benali', 'yanis@exemple.fr', 'Membre'], ['AM', 'Awa Marchand', 'awa@exemple.fr', 'Membre'],
          ['TN', 'Théo Nguyen', 'theo@exemple.fr', 'Invité'], ['LR', 'Léa Rossi', 'lea@exemple.fr', 'Membre'], ['MD', 'Malik Diop', 'malik@exemple.fr', 'Membre']];
        return `<ul class="${c('list-divided')}">\n${R.slice(0, s.items).map(([i, n, m, r]) => `  <li class="list-item">
    <span class="list-item-media"><span class="avatar">${i}</span></span>
    <span class="list-item-body"><span class="list-item-title">${n}</span><span class="list-item-desc">${m}</span></span>
    <span class="list-item-end"><span class="badge tone-neutral size-sm">${r}</span></span>
  </li>`).join('\n')}\n</ul>`;
      }
      const tag = s.kind === 'ol' ? 'ol' : 'ul';
      const extra = { check: 'list-check', plain: 'list-plain', divided: 'list-divided' }[s.kind];
      const sub = s.nested && (s.kind === 'ul' || s.kind === 'ol')
        ? `\n    <${tag} class="list">\n      <li>Lecture seule</li>\n      <li>Commentaires</li>\n    </${tag}>\n  ` : '';
      const items = T.slice(0, s.items).map((t, i) => `  <li${s.kind === 'check' && i === 3 ? ' class="is-off"' : ''}>${t}${i === 1 ? sub : ''}</li>`);
      return `<${tag} class="${c(extra)}">\n${items.join('\n')}\n</${tag}>`;
    },
  };

  P['desc-list'] = {
    usage: {
      do: ['Pour la fiche d\'un objet : ses propriétés et leurs valeurs.', 'Des libellés courts, toujours dans le même ordre d\'une fiche à l\'autre.', 'En colonnes pour 3 à 6 chiffres résumés en haut d\'une page.'],
      dont: ['Pour comparer plusieurs objets : utiliser un Table.', 'Des valeurs vides : afficher « — » ou « À déterminer ».'],
    },
    controls: [seg('layout', 'Disposition', [['rows', 'Lignes'], ['stacked', 'Colonnes']]), num('items', 'Paires', 2, 6, 4)],
    render: (s) => {
      const D = [['Service', 'Paiements'], ['Responsable', 'Camille L.'], ['Gravité', '<span class="badge tone-danger size-sm">SEV1</span>'],
        ['Ouvert', '12 déc., 14 h 02'], ['Canal', '<a class="link" href="#">#inc-2041</a>'], ['Cause', 'À déterminer']];
      return `<dl class="${cx('desc-list', s.layout === 'stacked' && 'desc-list-stacked')}">\n${D.slice(0, s.items).map(([k, v]) => `  <div><dt>${k}</dt><dd>${v}</dd></div>`).join('\n')}\n</dl>`;
    },
  };

  P['page-header'] = {
    usage: {
      do: ['Un seul par page, en haut du contenu, avec le titre en h1.', 'L\'action principale à droite, en bouton plein ; les secondaires avant elle.', 'Un fil d\'Ariane quand la page est profonde dans l\'arborescence.'],
      dont: ['Plus de trois actions : regrouper les autres dans un Dropdown.', 'Répéter le titre de la navbar sans rien ajouter.'],
    },
    controls: [text('title', 'Titre', 'Projets'), toggle('crumb', 'Fil d\'Ariane', true), toggle('desc', 'Description', true), seg('actions', 'Actions', [['two', 'Deux'], ['one', 'Une'], ['none', 'Aucune']])],
    render: (s) => {
      const acts = s.actions === 'none' ? '' : `\n  <div class="page-header-actions">\n${s.actions === 'two' ? `    <button class="btn btn-outline tone-neutral">${ic('download-simple')}Exporter</button>\n` : ''}    <button class="btn">${ic('plus')}Nouveau</button>\n  </div>`;
      return `<header class="page-header">
  <div class="page-header-text">${s.crumb ? `\n    <nav class="breadcrumb size-sm" aria-label="Fil d'Ariane"><ol><li><a href="#">Espace</a></li><li aria-current="page">${esc(s.title)}</li></ol></nav>` : ''}
    <h1 class="h2 page-header-title">${esc(s.title)}</h1>${s.desc ? '\n    <p class="page-header-desc">Tous les projets de l\'équipe, actifs et archivés.</p>' : ''}
  </div>${acts}
</header>`;
    },
  };

  P.progress = {
    usage: {
      do: ['Une barre avec valeur quand la durée est connue (import, envoi).', 'Un spinner pour une attente courte et inconnue.', 'aria-busy="true" sur un bouton qui attend : il garde sa taille.'],
      dont: ['Un spinner plein écran pour une attente de moins d\'une seconde.'],
    },
    controls: [seg('type', 'Type', [['bar', 'Barre'], ['spinner', 'Spinner'], ['busy', 'Bouton occupé']]), num('value', 'Valeur (barre)', 0, 100, 64), toggle('indeterminate', 'Indéterminée'),
      toggle('label', 'Libellé (barre)', true), TONE, SIZE],
    stage: 'narrow',
    render: (s) => {
      if (s.type === 'spinner') return `<span class="${cx('spinner', s.tone !== 'neutral' && 'text-accent', sz(s))}" role="status" aria-label="Chargement"></span>`;
      if (s.type === 'busy') return `<button class="${cx('btn', tn(s), sz(s))}" aria-busy="true">Enregistrer</button>`;
      const bar = `<progress class="${cx('progress', tn(s), sz(s))}"${s.indeterminate ? '' : ` value="${s.value}" max="100"`}>${s.indeterminate ? '' : s.value + ' %'}</progress>`;
      return s.label ? `<label class="field">
  <span class="label" style="display:flex;justify-content:space-between">Import <span class="text-muted fw-regular">${s.indeterminate ? '…' : s.value + ' %'}</span></span>
  ${bar}
</label>` : bar;
    },
  };

  P.skeleton = {
    usage: {
      do: ['Reprendre la forme du contenu attendu, pour éviter un saut à l\'affichage.', 'aria-busy="true" et un aria-label sur le conteneur.'],
      dont: ['Pour un chargement de moins de 300 ms : rien n\'afficher est plus calme.'],
    },
    controls: [seg('layout', 'Forme', [['text', 'Texte'], ['profile', 'Profil'], ['media', 'Média']]), num('lines', 'Lignes', 1, 6, 3)],
    stage: 'narrow',
    render: (s) => {
      const lines = Array.from({ length: s.lines }, (_, i) => `    <span class="skeleton skeleton-text"${i === s.lines - 1 && s.lines > 1 ? ' style="width: 60%"' : ''}></span>`).join('\n');
      const head = s.layout === 'profile' ? '  <div class="row"><span class="skeleton skeleton-circle"></span><div style="flex: 1"><span class="skeleton skeleton-text" style="width: 50%"></span></div></div>\n'
        : s.layout === 'media' ? '  <span class="skeleton" style="height: 120px"></span>\n' : '';
      return `<div class="card" aria-busy="true" aria-label="Chargement">
${head}  <div>
${lines}
  </div>
</div>`;
    },
  };

  P.tooltip = {
    js: true,
    usage: {
      do: ['Pour nommer un bouton icône ou préciser un terme : quelques mots.', 'Rendre l\'élément focusable (bouton, lien, ou tabindex="0") pour que le clavier l\'atteigne.'],
      dont: ['Une information indispensable : elle est invisible au toucher.', 'Des liens ou des boutons dans une infobulle : utiliser un Popover.'],
    },
    controls: [text('label', 'Texte', 'Copier le lien'), seg('pos', 'Position', [['', 'Haut'], ['bottom', 'Bas'], ['left', 'Gauche'], ['right', 'Droite']]),
      seg('trigger', 'Sur', [['icon', 'Bouton icône'], ['btn', 'Bouton'], ['badge', 'Badge']])],
    stage: 'roomy',
    render: (s) => {
      const t = ` data-tooltip="${esc(s.label)}"${s.pos ? ` data-tooltip-pos="${s.pos}"` : ''}`;
      if (s.trigger === 'btn') return `<button class="btn btn-outline tone-neutral"${t}>Survoler</button>`;
      if (s.trigger === 'badge') return `<span class="badge tone-info" tabindex="0"${t}>Bêta</span>`;
      return `<button class="btn btn-soft tone-neutral btn-icon" aria-label="${esc(s.label)}"${t}>${ic('copy')}</button>`;
    },
  };

  P.tabs = {
    js: true,
    usage: {
      do: ['Pour des contenus de même niveau qu\'on consulte l\'un après l\'autre.', 'Des libellés courts ; l\'onglet actif reste visible.', 'Soulignés sous un titre de page ; pilules dans une carte ou une zone déjà délimitée ; encadrés pour des documents ou des vues qu\'on ouvre comme des fichiers ; verticaux pour des réglages ou une navigation à plusieurs niveaux.'],
      dont: ['Plus de 6 onglets, ou des étapes à suivre dans l\'ordre (utiliser un Stepper).', 'Pour filtrer une même liste : un Segmented control est plus clair.'],
    },
    controls: [seg('style', 'Style', [['line', 'Soulignés'], ['pill', 'Pilules'], ['enclosed', 'Encadrés'], ['vertical', 'Vertical']]),
      seg('levels', 'Niveaux (style vertical)', [['none', 'Aucun'], ['fixed', 'Fixe'], ['fold', 'Pliable'], ['nested', 'Imbriqués']], 'fold'),
      text('tabs', 'Onglets (séparés par des virgules)', 'Général, Profil, Sécurité, Facturation'), num('selected', 'Onglet actif', 1, 6, 1), TONE, SIZE],
    render: (s) => {
      const t = list(s.tabs).slice(0, 6), sel = Math.min(s.selected, t.length) - 1;
      const vert = s.style === 'vertical';
      const tab = (i, pad) => `${pad}<button class="tab" role="tab" aria-selected="${i === sel}" aria-controls="bd-tp-${i}" id="bd-tb-${i}"${i === sel ? '' : ' tabindex="-1"'}>${esc(t[i])}</button>`;
      const caret = '<i class="icon ph-caret-down" aria-hidden="true"></i>';
      let items;
      if (!vert || s.levels === 'none' || t.length < 2) items = t.map((_, i) => tab(i, '    ')).join('\n');
      else {
        const rest = t.map((_, i) => i).slice(1);
        if (s.levels === 'fixed') items = `${tab(0, '    ')}
    <div class="tab-group" role="group" aria-labelledby="bd-tg-1">
      <span class="tab-group-label" id="bd-tg-1">Compte</span>
${rest.map((i) => tab(i, '      ')).join('\n')}
    </div>`;
        else if (s.levels === 'fold' || rest.length < 2) items = `${tab(0, '    ')}
    <details class="tab-group" open>
      <summary class="tab-group-label">Compte${caret}</summary>
${rest.map((i) => tab(i, '      ')).join('\n')}
    </details>`;
        else items = `${tab(0, '    ')}
    <details class="tab-group" open>
      <summary class="tab-group-label">Compte${caret}</summary>
${tab(rest[0], '      ')}
      <details class="tab-group" open>
        <summary class="tab-group-label">Avancé${caret}</summary>
${rest.slice(1).map((i) => tab(i, '        ')).join('\n')}
      </details>
    </details>`;
      }
      return `<div class="${cx('tabs', vert && 'tabs-vertical')}">
  <div class="${cx('tab-list', s.style !== 'line' && 'tab-list-' + s.style, s.tone !== 'brand' && 'tone-' + s.tone, sz(s))}" role="tablist"${vert ? ' aria-orientation="vertical"' : ''} aria-label="Compte">
${items}
  </div>
${t.map((x, i) => `  <div class="tab-panel" role="tabpanel" id="bd-tp-${i}" aria-labelledby="bd-tb-${i}"${i === sel ? '' : ' hidden'}><p class="text-muted">Contenu « ${esc(x)} ».</p></div>`).join('\n')}
</div>`;
    },
  };

  const FAQ = [['Puis-je utiliser Socle sans framework ?', 'Oui : une feuille CSS et un petit script optionnel.'], ['Comment changer la couleur de marque ?', 'Ajoutez data-accent="teal" sur &lt;html&gt;.'],
    ['Le mode sombre est-il automatique ?', 'Oui, il suit le système.'], ['Les icônes sont-elles incluses ?', 'Oui, Phosphor, dans un fichier à part.']];
  P.accordion = {
    usage: {
      do: ['Pour une FAQ ou des sections secondaires qu\'on ouvre à la demande.', 'Un même name pour n\'en ouvrir qu\'un à la fois.'],
      dont: ['Cacher une information que tout le monde doit lire.', 'Un seul panneau : un simple <details> suffit.'],
    },
    controls: [num('count', 'Panneaux', 2, 4, 3), toggle('exclusive', 'Un seul ouvert à la fois', true), toggle('firstOpen', 'Premier ouvert', true)],
    render: (s) => `<div class="accordion">
${FAQ.slice(0, s.count).map(([q, a], i) => `  <details class="accordion-item"${s.exclusive ? ' name="bd-faq"' : ''}${s.firstOpen && i === 0 ? ' open' : ''}>
    <summary>${q}</summary>
    <div class="accordion-content">${a}</div>
  </details>`).join('\n')}
</div>`,
  };

  P.modal = {
    js: true,
    usage: {
      do: ['Pour une décision ou une saisie courte qui bloque la suite.', 'Un titre qui pose la question, des boutons qui y répondent (« Supprimer », pas « OK »).', 'La croix en dernier dans le HTML, pour que le focus aille au contenu.'],
      dont: ['Un long formulaire ou de la navigation : utiliser une page ou un Drawer.', 'Ouvrir une modale sans action de l\'utilisateur.'],
    },
    controls: [text('title', 'Titre', 'Supprimer « Socle » ?'), text('body', 'Texte', 'Le projet et ses 12 fichiers seront supprimés définitivement.'), text('confirm', 'Bouton principal', 'Supprimer'),
      { ...TONE, value: 'danger', label: 'Ton du bouton principal' }, seg('width', 'Largeur', [['modal-sm', 'sm'], ['', 'md'], ['modal-lg', 'lg']], ''), toggle('cancel', 'Bouton Annuler', true), toggle('close', 'Croix de fermeture', true), toggle('backdrop', 'Fond assombri', true)],
    render: (s) => `<button class="btn btn-outline tone-neutral" data-modal="bd-modal">Ouvrir la modale</button>
<dialog class="${cx('modal', s.width, !s.backdrop && 'modal-no-backdrop')}" id="bd-modal" aria-labelledby="bd-modal-title">
  <h2 class="modal-title" id="bd-modal-title">${esc(s.title)}</h2>
  <p class="text-muted">${esc(s.body)}</p>
  <div class="modal-actions">${s.cancel ? '<button class="btn btn-ghost tone-neutral" data-close>Annuler</button>' : ''}<button class="${cx('btn', tn(s))}" data-close>${esc(s.confirm)}</button></div>${s.close ? `
  <button type="button" class="btn btn-ghost btn-icon tone-neutral size-sm modal-close" aria-label="Fermer" data-close>${ic('x')}</button>` : ''}
</dialog>`,
  };

  P.drawer = {
    js: true,
    usage: {
      do: ['Pour des filtres, un détail ou un menu, sans quitter la page.', '.drawer-bottom sur mobile, plus facile à atteindre au pouce.'],
      dont: ['Une confirmation rapide : utiliser une Modal.', 'Ouvrir un drawer depuis un drawer.'],
    },
    controls: [seg('side', 'Côté', [['', 'Droite'], ['drawer-left', 'Gauche'], ['drawer-bottom', 'Bas']]), text('title', 'Titre', 'Filtres'), toggle('footer', 'Actions en pied', true), toggle('backdrop', 'Fond assombri', true)],
    render: (s) => `<button class="btn btn-outline tone-neutral" data-modal="bd-drawer">Ouvrir le drawer</button>
<dialog class="${cx('drawer', s.side, !s.backdrop && 'drawer-no-backdrop')}" id="bd-drawer" aria-labelledby="bd-drawer-title">
  <div class="drawer-header"><h2 class="drawer-title" id="bd-drawer-title">${esc(s.title)}</h2><button class="btn btn-ghost btn-icon tone-neutral size-sm" aria-label="Fermer" data-close>${ic('x')}</button></div>
  <div class="drawer-body">
    <label class="field"><span class="label">Recherche</span><input class="input" placeholder="Nom du projet"></label>
  </div>${s.footer ? `
  <div class="drawer-footer"><button class="btn btn-ghost tone-neutral" data-close>Réinitialiser</button><button class="btn" data-close>Appliquer</button></div>` : ''}
</dialog>`,
  };

  P.popover = {
    js: true,
    usage: {
      do: ['Pour un petit panneau lié à un bouton : partage, réglage rapide, détails.', 'data-placement="bottom-end" pour un bouton au bord droit.'],
      dont: ['Une liste d\'actions : utiliser un Dropdown menu.', 'Un contenu long ou une décision importante : utiliser une Modal.'],
    },
    controls: [text('trigger', 'Bouton', 'Partager'), text('title', 'Titre', 'Lien de partage'), seg('placement', 'Alignement', [['', 'Gauche'], ['bottom-end', 'Droite']]),
      seg('content', 'Contenu', [['form', 'Formulaire'], ['text', 'Texte']])],
    stage: 'tall',
    render: (s) => `<button class="btn btn-outline tone-neutral" popovertarget="bd-pop">${esc(s.trigger)}</button>
<div class="popover" popover id="bd-pop"${s.placement ? ` data-placement="${s.placement}"` : ''}>
  <strong class="popover-title">${esc(s.title)}</strong>
${s.content === 'form' ? `  <div class="stack" style="--gap: var(--space-04)">
    <input class="input size-sm" value="socle.app/p/8f3k" readonly aria-label="Lien">
    <label class="check size-sm"><input type="checkbox" role="switch" class="switch" checked> Lecture seule</label>
    <button class="btn size-sm" popovertarget="bd-pop" popovertargetaction="hide">Copier</button>
  </div>` : '  <p class="text-sm text-muted">Toute personne avec le lien peut voir le projet.</p>'}
</div>`,
  };

  P.toast = {
    js: true,
    usage: {
      do: ['Pour confirmer une action qui vient d\'avoir lieu : « Fichier exporté ».', 'Une durée plus longue (ou 0) si le toast contient une erreur à lire. Le décompte s\'arrête au survol et au focus.'],
      dont: ['Une information à garder sous les yeux : utiliser une Alert.', 'Plusieurs toasts d\'un coup pour une seule action.'],
    },
    controls: [text('title', 'Titre', 'Fichier exporté'), text('body', 'Texte', 'tokens.json est prêt.'), { ...TONE, value: 'success' }, num('duration', 'Durée (s, 0 = reste affiché)', 0, 10, 4)],
    render: (s) => `<div class="toast tone-${s.tone}" style="animation: none; max-width: 360px"><div><strong class="toast-title">${esc(s.title)}</strong><span class="toast-text">${esc(s.body)}</span></div><button class="toast-close" aria-label="Fermer">${ic('x')}</button></div>
<button class="btn btn-soft tone-neutral" data-bd-toast>Afficher le toast</button>`,
    code: (s) => `Socle.toast({\n  title: '${s.title.replace(/'/g, "\\'")}',\n  text: '${s.body.replace(/'/g, "\\'")}',\n  tone: '${s.tone}',\n  duration: ${s.duration * 1000},\n});`,
    codeLang: 'js',
    after: (stage, s) => stage.querySelector('[data-bd-toast]').addEventListener('click', () => Socle.toast({ title: s.title, text: s.body, tone: s.tone, duration: s.duration * 1000 })),
  };

  P.dropdown = {
    js: true,
    usage: {
      do: ['Pour 3 à 8 actions liées à un objet (« … » sur une ligne de tableau).', 'Les actions destructrices en dernier, séparées et en ton danger.', 'Garder role="menu" et role="menuitem" : socle.js s\'en sert pour la navigation aux flèches.'],
      dont: ['Pour choisir une valeur dans un formulaire : utiliser un Select.', 'Une seule action : mettre un bouton.'],
    },
    controls: [text('trigger', 'Bouton', 'Actions'), seg('variant', 'Bouton', [['btn-outline', 'Outline'], ['btn-soft', 'Soft'], ['btn-ghost', 'Ghost']]), seg('align', 'Alignement', [['', 'Gauche'], ['align-end', 'Droite']]),
      toggle('icons', 'Icônes', true), toggle('shortcuts', 'Raccourcis'), toggle('label', 'Titre de groupe'), toggle('danger', 'Action destructrice', true)],
    stage: 'tall',
    // l'aperçu montre le menu ouvert, et le rouvre à chaque réglage
    after: (stage) => stage.querySelector('details.dropdown')?.setAttribute('open', ''),
    render: (s) => {
      const items = [['pencil-simple', 'Renommer', 'R'], ['copy', 'Dupliquer', '⌘D'], ['share-network', 'Partager', '']];
      return `<details class="${cx('dropdown', s.align)}">
  <summary class="${cx('btn', s.variant, 'tone-neutral')}">${esc(s.trigger)} ${ic('caret-down')}</summary>
  <div class="menu" role="menu">
${s.label ? '    <span class="menu-label">Projet</span>\n' : ''}${items.map(([i, l, k]) => `    <button class="menu-item" role="menuitem">${s.icons ? ic(i) : ''}${l}${s.shortcuts && k ? ` <kbd>${k}</kbd>` : ''}</button>`).join('\n')}${s.danger ? `
    <hr class="menu-sep">
    <button class="menu-item tone-danger" role="menuitem">${s.icons ? ic('trash') : ''}Supprimer</button>` : ''}
  </div>
</details>`;
    },
  };

  P.breadcrumb = {
    usage: {
      do: ['Pour situer une page dans une hiérarchie de 3 niveaux ou plus.', 'aria-current="page" sur le dernier élément, qui n\'est pas un lien.'],
      dont: ['Pour un parcours en étapes : utiliser un Stepper.'],
    },
    controls: [text('items', 'Niveaux (séparés par des virgules)', 'Accueil, Projets, Socle, Réglages'), SIZE],
    render: (s) => {
      const it = list(s.items);
      return `<nav class="${cx('breadcrumb', sz(s))}" aria-label="Fil d'Ariane">
  <ol>
${it.map((x, i) => (i === it.length - 1 ? `    <li aria-current="page">${esc(x)}</li>` : `    <li><a href="#">${esc(x)}</a></li>`)).join('\n')}
  </ol>
</nav>`;
    },
  };

  P.pagination = {
    usage: {
      do: ['Pour de longues listes où l\'on veut revenir à une page précise.', 'Toujours montrer la première et la dernière page.'],
      dont: ['Pour un fil d\'actualité : un bouton « Charger plus » est plus simple.'],
    },
    controls: [num('total', 'Nombre de pages', 2, 30, 12), num('current', 'Page courante', 1, 30, 1),
      seg('arrows', 'Flèches', [['icon', 'Icône'], ['label', 'Avec texte'], ['none', 'Aucune']]), toggle('ends', 'Première et dernière page', false),
      seg('mode', 'Pages', [['pages', 'Numéros'], ['compact', 'Compact']]), toggle('outline', 'Cadres'),
      seg('tone', 'Ton', [['brand', 'Marque'], ['neutral', 'Neutre']]), SIZE],
    render: (s) => {
      const n = s.total, c = Math.min(s.current, n);
      const dis = (b) => (b ? ' aria-disabled="true"' : '');
      const out = [];
      if (s.ends) out.push(`  <a class="page" href="#" aria-label="Première page"${dis(c === 1)}>${ic('caret-double-left')}</a>`);
      if (s.arrows === 'icon') out.push(`  <a class="page" href="#" aria-label="Page précédente"${dis(c === 1)}>${ic('caret-left')}</a>`);
      if (s.arrows === 'label') out.push(`  <a class="page" href="#"${dis(c === 1)}>${ic('caret-left')}<span>Précédent</span></a>`);
      if (s.mode === 'compact') out.push(`  <span class="page-status" aria-current="page">Page ${c} sur ${n}</span>`);
      else {
        const pages = [...new Set([1, c - 1, c, c + 1, n].filter((p) => p >= 1 && p <= n))].sort((a, b) => a - b);
        let prev = 0;
        for (const p of pages) { if (p - prev > 1) out.push('  <span class="page-ellipsis">…</span>'); out.push(`  <a class="page" href="#"${p === c ? ' aria-current="page"' : ''}>${p}</a>`); prev = p; }
      }
      if (s.arrows === 'label') out.push(`  <a class="page" href="#"${dis(c === n)}><span>Suivant</span>${ic('caret-right')}</a>`);
      if (s.arrows === 'icon') out.push(`  <a class="page" href="#" aria-label="Page suivante"${dis(c === n)}>${ic('caret-right')}</a>`);
      if (s.ends) out.push(`  <a class="page" href="#" aria-label="Dernière page"${dis(c === n)}>${ic('caret-double-right')}</a>`);
      return `<nav class="${cx('pagination', s.outline && 'pagination-outline', tn(s), sz(s))}" aria-label="Pagination">
${out.join('\n')}
</nav>`;
    },
  };

  P.stepper = {
    usage: {
      do: ['Pour un parcours de 3 à 6 étapes dans un ordre fixe (commande, inscription).', 'Des libellés courts ; le détail dans .step-desc.'],
      dont: ['Pour des sections consultables dans n\'importe quel ordre : utiliser des Tabs.'],
    },
    controls: [text('steps', 'Étapes (séparées par des virgules)', 'Compte, Équipe, Paiement, Confirmation'), num('current', 'Étape en cours', 1, 6, 3),
      seg('dir', 'Orientation', [['', 'Horizontale'], ['stepper-vertical', 'Verticale']]), toggle('desc', 'Descriptions'), SIZE],
    render: (s) => {
      const st = list(s.steps).slice(0, 6), c = Math.min(s.current, st.length);
      return `<ol class="${cx('stepper', s.dir, sz(s))}">
${st.map((x, i) => `  <li class="${cx('step', i + 1 < c && 'is-done')}"${i + 1 === c ? ' aria-current="step"' : ''}><span class="step-marker">${i + 1}</span><span class="step-label">${esc(x)}${s.desc ? `<span class="step-desc">${i + 1 < c ? 'Terminé' : i + 1 === c ? 'En cours' : 'À venir'}</span>` : ''}</span></li>`).join('\n')}
</ol>`;
    },
  };

  P.table = {
    usage: {
      do: ['Pour comparer des lignes sur plusieurs colonnes.', 'Chiffres alignés à droite avec .num ; statuts en badges.', 'Toujours dans un .table-wrap : il défile sur petit écran.'],
      dont: ['Pour une mise en page : utiliser une grille.', 'Plus de 7 ou 8 colonnes sur mobile.'],
    },
    controls: [num('rows', 'Lignes', 1, 6, 4), toggle('badges', 'Colonne statut', true), toggle('num', 'Colonne chiffrée', true), toggle('wrap', 'Conteneur .table-wrap', true), SIZE],
    render: (s) => {
      const R = [['Refonte du site', 'success', 'Livré', 'Camille', '12 400 €'], ['Application mobile', 'warning', 'En cours', 'Noé', '38 900 €'], ['Design system', 'brand', 'Nouveau', 'Inès', '8 150 €'],
        ['Migration API', 'danger', 'Bloqué', 'Sacha', '21 000 €'], ['Site vitrine', 'success', 'Livré', 'Lou', '6 300 €'], ['Intranet', 'neutral', 'Brouillon', 'Yanis', '15 000 €']];
      const i = s.wrap ? '  ' : '';
      const head = `${i}  <thead><tr><th>Projet</th>${s.badges ? '<th>Statut</th>' : ''}<th>Responsable</th>${s.num ? '<th class="num">Budget</th>' : ''}</tr></thead>`;
      const body = R.slice(0, s.rows).map(([p, t, l, r, b]) => `${i}    <tr><td>${p}</td>${s.badges ? `<td><span class="${cx('badge', t !== 'brand' && 'tone-' + t)}">${l}</span></td>` : ''}<td>${r}</td>${s.num ? `<td class="num">${b}</td>` : ''}</tr>`).join('\n');
      const table = `${i}<table class="${cx('table', !s.wrap && sz(s))}">\n${head}\n${i}  <tbody>\n${body}\n${i}  </tbody>\n${i}</table>`;
      return s.wrap ? `<div class="${cx('table-wrap', sz(s))}">\n${table}\n</div>` : table;
    },
  };

  /* ============================== Patterns ============================== */

  P.field = {
    usage: {
      do: ['Un libellé court au-dessus du champ, une aide en dessous si besoin.', 'Le message d\'erreur remplace l\'aide et dit comment corriger.', '<label class="field"> relie le libellé au champ sans id.'],
      dont: ['Signaler une erreur par la couleur seule.', 'Valider pendant la saisie avant que la personne ait fini.'],
    },
    controls: [text('label', 'Libellé', 'E-mail'), seg('control', 'Champ', [['input', 'Input'], ['select', 'Select'], ['textarea', 'Textarea'], ['slider', 'Slider']]), text('hint', 'Aide', 'On ne la partage avec personne.'),
      toggle('error', 'En erreur'), text('errorText', 'Message d\'erreur', 'Adresse incomplète.'), SIZE],
    stage: 'narrow',
    render: (s) => {
      const inv = s.error ? ' aria-invalid="true"' : '', c = sz(s);
      const ctl = {
        input: `<input class="${cx('input', c)}" type="email" placeholder="nom@exemple.fr"${inv}>`,
        select: `<select class="${cx('select', c)}"${inv}><option>Lecture</option><option>Édition</option></select>`,
        textarea: `<textarea class="${cx('input', c)}" placeholder="Votre message…"${inv}></textarea>`,
        slider: `<input type="range" class="${cx('slider', c)}" value="60"${inv}>`,
      }[s.control];
      const hint = s.error ? s.errorText : s.hint;
      return `<label class="field">
  <span class="label">${esc(s.label)}</span>
  ${ctl}${hint ? `\n  <span class="hint">${esc(hint)}</span>` : ''}
</label>`;
    },
    after: () => Socle.refresh(),
  };

  P.empty = {
    usage: {
      do: ['Dire pourquoi c\'est vide, puis proposer l\'action qui en sort.', 'Différencier « pas encore de contenu » et « aucun résultat pour ces filtres ».'],
      dont: ['Un écran vide sans action, ou une illustration qui prend toute la place.'],
    },
    controls: [ICON('tray'), text('title', 'Titre', 'Aucun projet'), text('body', 'Texte', 'Créez votre premier projet pour inviter l\'équipe.'), text('action', 'Action principale', 'Nouveau projet'),
      toggle('secondary', 'Action secondaire', true), toggle('bordered', 'Bordure', true), TONE],
    render: (s) => `<div class="${cx('empty', s.bordered && 'empty-bordered', tn(s))}">
  <div class="empty-icon">${ic(s.icon || 'tray')}</div>
  <h3 class="empty-title">${esc(s.title)}</h3>
  <p class="empty-text">${esc(s.body)}</p>
  <div class="empty-actions">${s.action ? `<button class="btn">${esc(s.action)}</button>` : ''}${s.secondary ? '<button class="btn btn-ghost tone-neutral">Importer</button>' : ''}</div>
</div>`,
  };

  P.navbar = {
    js: true,
    usage: {
      do: ['Pour un site ou une app avec 2 à 6 sections principales.', 'navbar-sticky pour la garder visible au défilement.', 'navbar-sm pour une interface dense (outil, back-office), navbar-lg pour un site vitrine.', 'Laisser socle.js gérer le mode mobile : le bouton menu apparaît seul quand les liens ne tiennent plus.'],
      dont: ['Plus de 6 liens : préférer une Sidebar.'],
    },
    controls: [seg('size', 'Taille', [['sm', 'sm'], ['', 'md'], ['lg', 'lg']], ''), text('brand', 'Marque', 'Socle'), text('links', 'Liens (séparés par des virgules)', 'Tableau de bord, Projets, Équipe, Rapports'), num('active', 'Lien actif', 1, 6, 1),
      toggle('menu', 'Menu sur le 2e lien', true), toggle('search', 'Bouton recherche', true), toggle('avatar', 'Avatar', true), toggle('cta', 'Bouton d\'action')],
    stage: 'flush',
    render: (s) => {
      const l = list(s.links).slice(0, 6);
      const z = { sm: 'size-xs', lg: 'size-md' }[s.size] || 'size-sm'; // contrôles d'un cran sous la barre
      return `<header class="navbar${s.size ? ' navbar-' + s.size : ''}">
  <a class="navbar-brand" href="#"><span class="avatar avatar-square ${z}">${ic('cube')}</span>${esc(s.brand)}</a>
  <nav class="navbar-links" aria-label="Principale">
${l.map((x, i) => {
  const cur = i + 1 === s.active ? ' aria-current="page"' : '';
  if (s.menu && i === 1) return `    <details class="dropdown">
      <summary class="nav-link"${cur}>${esc(x)}${ic('caret-down')}</summary>
      <div class="menu" role="menu">
        <a class="menu-item" role="menuitem" href="#">${ic('folder')}Tout voir</a>
        <a class="menu-item" role="menuitem" href="#">${ic('star')}Favoris</a>
        <a class="menu-item" role="menuitem" href="#">${ic('archive')}Archivés</a>
      </div>
    </details>`;
  return `    <a class="nav-link" href="#"${cur}>${esc(x)}</a>`;
}).join('\n')}
  </nav>
  <div class="navbar-end">${s.search ? `\n    <button class="btn btn-ghost btn-icon tone-neutral ${z}" aria-label="Rechercher">${ic('magnifying-glass')}</button>` : ''}${s.cta ? `\n    <button class="btn ${z}">Essai gratuit</button>` : ''}${s.avatar ? `\n    <span class="avatar ${z}">CL</span>` : ''}
  </div>
</header>`;
    },
  };

  P.sidebar = {
    usage: {
      do: ['Pour une application avec beaucoup de sections, groupées par libellé.', 'Une icône par lien et la page active en aria-current="page".', 'sidebar-responsive + un bouton sidebar-toggle : sous 900 px elle s\'ouvre en panneau.'],
      dont: ['Pour un site vitrine : une Navbar suffit.'],
    },
    controls: [text('brand', 'Marque', 'Socle'), num('items', 'Liens', 2, 6, 4), num('active', 'Lien actif', 1, 6, 1), toggle('badges', 'Compteurs', true), toggle('group', 'Groupe avec libellé', true), toggle('footer', 'Pied (profil)', true), toggle('responsive', 'Responsive (panneau sous 900 px)', true)],
    stage: 'flush',
    js: true,
    render: (s) => {
      const L = [['house', 'Tableau de bord'], ['folder', 'Projets', '12'], ['users', 'Équipe'], ['chart-bar', 'Rapports', 'Nouveau'], ['calendar', 'Planning'], ['tray', 'Boîte de réception', '3']];
      const btn = s.responsive ? `<!-- dans la barre du haut, visible sous 900 px -->
<button class="btn btn-ghost btn-icon tone-neutral size-sm sidebar-toggle" aria-controls="app-sidebar" aria-label="Menu">${ic('list')}</button>

` : '';
      return `${btn}<aside class="sidebar${s.responsive ? ' sidebar-responsive" id="app-sidebar' : ''}" style="height: 380px">
  <div class="sidebar-header"><span class="avatar avatar-square size-sm">${ic('cube')}</span><strong>${esc(s.brand)}</strong></div>
  <nav class="sidebar-nav" aria-label="Application">
${L.slice(0, s.items).map(([i, l, b], k) => `    <a class="nav-link" href="#"${k + 1 === s.active ? ' aria-current="page"' : ''}>${ic(i)}${l}${s.badges && b ? `<span class="badge tone-neutral size-sm">${b}</span>` : ''}</a>`).join('\n')}${s.group ? `
    <span class="sidebar-label">Espace</span>
    <a class="nav-link" href="#">${ic('gear')}Réglages</a>` : ''}
  </nav>${s.footer ? `
  <div class="sidebar-footer"><span class="avatar size-sm">CL</span><div class="text-sm"><strong>Camille L.</strong><br><span class="text-muted">Admin</span></div></div>` : ''}
</aside>`;
    },
  };

  /* ============================== Patterns de page ============================== */

  P['data-table'] = {
    js: true,
    usage: {
      do: ['Pour une liste qu\'on parcourt, trie et traite par lots.', 'La recherche à gauche, les filtres à côté, l\'action principale à droite.', 'data-sort sur les cellules dont le texte trie mal (dates relatives, durées).'],
      dont: ['Des actions groupées sans confirmation quand elles détruisent.', 'Trier côté navigateur une liste paginée par le serveur : trier côté serveur.'],
    },
    controls: [toggle('search', 'Recherche', true), toggle('filters', 'Filtres', true), toggle('select', 'Sélection de lignes', true), toggle('sort', 'Colonnes triables', true), toggle('footer', 'Pied et pagination', true), { ...SIZE, value: 'sm' }],
    render: (s) => {
      // une taille pour tout le tableau ; boutons de lot et badges un cran plus petits
      const SZ = ['xs', 'sm', 'md', 'lg', 'xl'], si = Math.max(0, SZ.indexOf(s.size || 'sm'));
      const z = (d = 0) => { const v = SZ[Math.max(0, si + d)]; return v === 'md' ? '' : ' size-' + v; };
      const zc = (d) => z(d).trim();
      const R = [['DR-0831', 'Compagnie Alpha', 'todo', 'il y a 5 min', 5, '4,2 t'], ['DR-0830', 'Escadron Charlie', 'todo', 'il y a 18 min', 18, '12,8 t'],
        ['DR-0829', 'Compagnie Bravo', 'done', 'il y a 42 min', 42, '6,5 t'], ['DR-0828', 'Compagnie Alpha', 'blocked', 'il y a 1 h', 60, '18,0 t'], ['DR-0827', 'Compagnie Bravo', 'done', 'il y a 2 h', 120, '3,1 t']];
      const ST = { todo: ['warning', 'clock', 'À traiter'], done: ['success', 'check', 'Livrée'], blocked: ['danger', 'warning', 'Bloquée'] };
      const th = (label, cls = '') => s.sort ? `<th${cls ? ` class="${cls}"` : ''} aria-sort="none"><button class="th-sort">${label}</button></th>` : `<th${cls ? ` class="${cls}"` : ''}>${label}</th>`;
      const toolbar = s.search || s.filters ? `
  <div class="data-table-toolbar">${s.search ? `
    <div class="input-group${z()}">${ic('magnifying-glass')}<input class="input" type="search" placeholder="Rechercher une demande…" aria-label="Rechercher"></div>` : ''}${s.filters ? `
    <select class="select${z()}" aria-label="Statut" style="width: auto"><option>Tous les statuts</option><option>À traiter</option><option>Livrée</option><option>Bloquée</option></select>` : ''}
    <div class="data-table-toolbar-end"><button class="btn${z()}">${ic('plus')}Nouvelle demande</button></div>
  </div>` : '';
      const bulk = s.select ? `
  <div class="data-table-bulk" hidden>
    <span><span data-selected-count>0</span> sélectionnée(s)</span>
    <button class="btn btn-soft${z(-1)}">${ic('check')}Valider</button>
    <button class="btn btn-soft tone-danger${z(-1)}">${ic('trash')}Annuler</button>
    <button class="btn btn-ghost tone-neutral${z(-1)}" data-select-none>Tout désélectionner</button>
  </div>` : '';
      const rows = R.map(([id, unit, st, when, mins, vol]) => {
        const [tone, icon, label] = ST[st];
        return `        <tr>${s.select ? `<td class="col-check"><input type="checkbox" class="checkbox${z()}" data-select-row aria-label="Sélectionner ${id}"></td>` : ''}<td><a class="link" href="#">${id}</a></td><td>${unit}</td><td><span class="badge tone-${tone} ${z(-1)}">${ic(icon)}${label}</span></td><td data-sort="${String(mins).padStart(4, '0')}">${when}</td><td class="num">${vol}</td></tr>`;
      }).join('\n');
      return `<div class="${cx('data-table', zc(0))}">${toolbar}${bulk}
  <div class="table-wrap">
    <table class="table${z()}">
      <thead><tr>${s.select ? '<th class="col-check"><input type="checkbox" class="checkbox${z()}" data-select-all aria-label="Tout sélectionner"></th>' : ''}${th('Demande')}${th('Unité')}${th('Statut')}${th('Date')}${th('Volume', 'num')}</tr></thead>
      <tbody>
${rows}
      </tbody>
    </table>
  </div>${s.footer ? `
  <div class="data-table-footer">
    <span>5 demandes sur 312</span>
    <nav class="pagination${z()}" aria-label="Pagination"><a class="page" href="#" aria-label="Précédent">${ic('caret-left')}</a><a class="page" href="#" aria-current="page">1</a><a class="page" href="#">2</a><a class="page" href="#">3</a><a class="page" href="#" aria-label="Suivant">${ic('caret-right')}</a></nav>
  </div>` : ''}
</div>`;
    },
  };

  P.auth = {
    usage: {
      do: ['Un seul objectif par page : se connecter, ou créer un compte.', 'autocomplete="email" et "current-password" pour que le navigateur remplisse.', 'Le lien vers l\'autre parcours sous la carte.'],
      dont: ['Masquer le mot de passe sans moyen de l\'afficher.', 'Des erreurs vagues : dire quoi corriger, sans révéler si le compte existe.'],
    },
    controls: [seg('mode', 'Parcours', [['login', 'Connexion'], ['signup', 'Inscription']]), toggle('providers', 'MinDefConnect', true), toggle('remember', 'Se souvenir de moi', true)],
    stage: 'flush',
    render: (s) => {
      const signup = s.mode === 'signup';
      return `<main class="auth">
  <div class="auth-card">
    <div class="auth-header">
      <span class="avatar avatar-square">${ic('cube')}</span>
      <h1 class="h4">${signup ? 'Créer un compte' : 'Se connecter'}</h1>
      <p>${signup ? 'Gratuit pendant 30 jours, sans carte bancaire.' : 'Content de vous revoir.'}</p>
    </div>${s.providers ? `
    <div class="auth-providers">
      <button class="btn btn-outline tone-neutral">${ic('shield-check')}Se connecter avec MinDefConnect</button>
    </div>
    <div class="divider-label" role="separator">ou avec un e-mail</div>` : ''}
    <form class="auth-form">${signup ? `
      <label class="field"><span class="label">Nom</span><input class="input" autocomplete="name"></label>` : ''}
      <label class="field"><span class="label">E-mail</span><input class="input" type="email" autocomplete="email" placeholder="vous@exemple.fr"></label>
      <label class="field"><span class="label">Mot de passe</span><input class="input" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}">${signup ? '<span class="hint">12 caractères au moins.</span>' : ''}</label>${!signup && s.remember ? `
      <div class="auth-row"><label class="check"><input type="checkbox" class="checkbox"> Se souvenir de moi</label><a class="link" href="#">Mot de passe oublié ?</a></div>` : ''}
      <button class="btn" type="submit">${signup ? 'Créer mon compte' : 'Se connecter'}</button>
    </form>
    <p class="auth-footer">${signup ? 'Déjà un compte ? <a class="link" href="#">Se connecter</a>' : 'Pas encore de compte ? <a class="link" href="#">Créer un compte</a>'}</p>
  </div>
</main>`;
    },
  };

  P.settings = {
    usage: {
      do: ['Une section par thème, avec une phrase qui dit à quoi elle sert.', 'Un interrupteur pour ce qui s\'applique tout de suite, un bouton Enregistrer pour un formulaire.', 'Les réglages dangereux (supprimer le compte) en dernier, en ton danger.'],
      dont: ['Une seule page interminable sans navigation.', 'Mélanger enregistrement immédiat et bouton Enregistrer dans la même section.'],
    },
    controls: [toggle('nav', 'Navigation à gauche', true), toggle('danger', 'Zone sensible', true)],
    render: (s) => `<div class="settings">${s.nav ? `
  <nav class="settings-nav" aria-label="Réglages">
    <a class="nav-link" href="#" aria-current="page">${ic('user')}Profil</a>
    <a class="nav-link" href="#">${ic('bell')}Notifications</a>
    <a class="nav-link" href="#">${ic('lock')}Sécurité</a>
    <a class="nav-link" href="#">${ic('credit-card')}Facturation</a>
  </nav>` : ''}
  <div class="settings-main">
    <section class="settings-section">
      <div class="settings-section-head">
        <h2 class="settings-section-title">Profil</h2>
        <p class="settings-section-desc">Ce que voient les autres membres de l'équipe.</p>
      </div>
      <div class="settings-section-body">
        <label class="field"><span class="label">Nom</span><input class="input" value="Camille Laurent"></label>
        <label class="field"><span class="label">Fonction</span><input class="input" value="Responsable logistique"></label>
        <div class="settings-actions"><button class="btn btn-ghost tone-neutral">Annuler</button><button class="btn">Enregistrer</button></div>
      </div>
    </section>
    <section class="settings-section">
      <div class="settings-section-head">
        <h2 class="settings-section-title">Notifications</h2>
        <p class="settings-section-desc">Appliqué tout de suite.</p>
      </div>
      <div class="settings-section-body">
        <div class="settings-row"><div class="settings-row-text"><strong>Résumé quotidien</strong><span>Un e-mail chaque matin à 8 h.</span></div><input type="checkbox" role="switch" class="switch" checked aria-label="Résumé quotidien"></div>
        <div class="settings-row"><div class="settings-row-text"><strong>Mentions</strong><span>Quand quelqu'un vous cite.</span></div><input type="checkbox" role="switch" class="switch" checked aria-label="Mentions"></div>
        <div class="settings-row"><div class="settings-row-text"><strong>Nouveautés du produit</strong><span>Une fois par mois au plus.</span></div><input type="checkbox" role="switch" class="switch" aria-label="Nouveautés du produit"></div>
      </div>
    </section>${s.danger ? `
    <section class="settings-section">
      <div class="settings-section-head">
        <h2 class="settings-section-title">Supprimer le compte</h2>
        <p class="settings-section-desc">Définitif : vos projets seront effacés après 30 jours.</p>
      </div>
      <div class="settings-section-body"><div><button class="btn btn-outline tone-danger">${ic('trash')}Supprimer mon compte</button></div></div>
    </section>` : ''}
  </div>
</div>`,
  };

  P.footer = {
    usage: {
      do: ['Toujours les liens légaux : plan du site, accessibilité (avec le niveau de conformité), mentions légales, données personnelles, gestion des cookies, paramètres d\'affichage.', 'Le numéro de version du site, discret, en bas.', 'Les sites externes en .link-external avec target="_blank" : le lecteur d\'écran annonce le nouvel onglet.', 'footer-sm dans une application, footer-lg sur un site vitrine.'],
      dont: ['Répéter toute la navigation principale.', 'Cacher les liens légaux dans un menu.', 'Des icônes de réseaux sans aria-label.'],
    },
    controls: [seg('size', 'Taille', [['sm', 'sm'], ['', 'md'], ['lg', 'lg']], ''), num('cols', 'Colonnes de liens', 0, 3, 3), toggle('brand', 'Marque et phrase', true),
      toggle('external', 'Colonne sites externes', true), toggle('social', 'Réseaux sociaux (sous la marque)', true), text('version', 'Version', '2.4.1')],
    stage: 'flush',
    render: (s) => {
      const C = [['Produit', ['Fonctionnalités', 'Tarifs', 'Nouveautés']], ['Ressources', ['Guides', 'Blog', 'État du service']], ['Société', ['À propos', 'Recrutement', 'Contact']]];
      const grid = s.brand || s.social || s.external || s.cols > 0;
      const soc = s.social ? `
        <div class="footer-social"><a class="btn btn-ghost btn-icon tone-neutral size-sm" href="#" aria-label="GitHub">${ic('github-logo')}</a><a class="btn btn-ghost btn-icon tone-neutral size-sm" href="#" aria-label="LinkedIn">${ic('linkedin-logo')}</a></div>` : '';
      const ext = [['Service public', 'https://www.service-public.fr'], ['Légifrance', 'https://www.legifrance.gouv.fr'], ['CNIL', 'https://www.cnil.fr']];
      return `<footer class="${cx('footer', s.size && 'footer-' + s.size)}">
  <div class="footer-inner">${grid ? `
    <div class="footer-grid">${s.brand || s.social ? `
      <div class="footer-brand">${s.brand ? `<span class="navbar-brand"><span class="avatar avatar-square size-sm">${ic('cube')}</span>Socle</span><p>Une base simple et accessible pour construire des interfaces.</p>` : ''}${soc}
      </div>` : ''}
${C.slice(0, s.cols).map(([t, links]) => `      <nav class="footer-col" aria-label="${t}"><span class="footer-title">${t}</span>${links.map((l) => `<a href="#">${l}</a>`).join('')}</nav>`).join('\n')}${s.external ? `
      <nav class="footer-col" aria-label="Sites externes"><span class="footer-title">Sites externes</span>${ext.map(([t, u]) => `<a class="link-external" href="${u}" target="_blank" rel="noopener">${t}</a>`).join('')}</nav>` : ''}
    </div>` : ''}
    <div class="footer-bottom">
      <nav aria-label="Informations légales">
        <ul class="footer-legal">
          <li><a href="#">Plan du site</a></li>
          <li><a href="#">Accessibilité : partiellement conforme</a></li>
          <li><a href="#">Mentions légales</a></li>
          <li><a href="#">Données personnelles</a></li>
          <li><a href="#">Gestion des cookies</a></li>
          <li><button type="button">${ic('gear-six')}Paramètres d'affichage</button></li>
        </ul>
      </nav>
      <span>© 2026 Socle</span>
      <span class="footer-version">Version ${esc(s.version)}</span>
    </div>
  </div>
</footer>`;
    },
  };

  /* ============================== Moteur ============================== */

  const opt = (o) => (Array.isArray(o) ? o : [o, o]);
  function control(id, c, state, onChange) {
    const wrap = document.createElement('div');
    wrap.className = 'field doc-bd-field';
    const name = `bd-${id}-${c.k}`;
    const lab = `<span class="label">${esc(c.label)}</span>`;
    if (c.type === 'seg') {
      // libellés trop longs pour une ligne du panneau : options empilées
      const vert = c.options.map(opt).reduce((n, [, l]) => n + String(l).length, 0) > 28;
      wrap.innerHTML = `${lab}<div class="segmented is-full size-xs${vert ? ' segmented-vertical' : ''}" role="radiogroup" aria-label="${esc(c.label)}">${c.options.map(opt).map(([v, l]) => `<label><input type="radio" name="${name}" value="${esc(v)}"${v === state[c.k] ? ' checked' : ''}>${esc(l)}</label>`).join('')}</div>`;
      wrap.addEventListener('change', (e) => onChange(c.k, e.target.value));
    } else if (c.type === 'select' || c.type === 'icon') {
      const opts = c.type === 'icon' ? [['', 'Aucune'], ...ICONS.map((n) => [n, n])] : c.options.map(opt);
      wrap.innerHTML = `${lab}<div class="doc-bd-select">${c.type === 'icon' ? `<i class="icon ph-${state[c.k] || 'prohibit'}" aria-hidden="true"></i>` : ''}<select class="select size-sm">${opts.map(([v, l]) => `<option value="${esc(v)}"${v === state[c.k] ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
      wrap.querySelector('select').addEventListener('change', (e) => {
        if (c.type === 'icon') wrap.querySelector('.icon').className = `icon ph-${e.target.value || 'prohibit'}`;
        onChange(c.k, e.target.value);
      });
      wrap.querySelector('select').setAttribute('aria-label', c.label);
    } else if (c.type === 'text') {
      wrap.innerHTML = `${lab}<input class="input size-sm" value="${esc(state[c.k])}">`;
      wrap.querySelector('input').setAttribute('aria-label', c.label);
      wrap.addEventListener('input', (e) => onChange(c.k, e.target.value));
    } else if (c.type === 'toggle') {
      wrap.className = 'doc-bd-field';
      wrap.innerHTML = `<label class="check size-sm"><input type="checkbox" role="switch" class="switch"${state[c.k] ? ' checked' : ''}> ${esc(c.label)}</label>`;
      wrap.addEventListener('change', (e) => onChange(c.k, e.target.checked));
    } else if (c.type === 'range') {
      wrap.innerHTML = `<span class="label doc-bd-range">${esc(c.label)} <span class="text-muted fw-regular">${state[c.k]}</span></span><input type="range" class="slider size-sm" min="${c.min}" max="${c.max}" step="${c.step}" value="${state[c.k]}">`;
      wrap.querySelector('input').setAttribute('aria-label', c.label);
      wrap.addEventListener('input', (e) => { wrap.querySelector('.label span').textContent = e.target.value; onChange(c.k, +e.target.value); });
    }
    return wrap;
  }

  /* Exemple redimensionnable (docs.js) : une iframe (pour que les @media du design system réagissent à sa largeur),
     élargie ou rétrécie en tirant la poignée de droite (ou flèches au clavier, double-clic = pleine largeur). */
  function resizableFrame(stage, opts, fill) {
    stage.innerHTML = `<div class="doc-bd-frame"><div class="doc-bd-view"><iframe class="doc-bd-iframe" title="Aperçu"></iframe></div><span class="doc-bd-width" aria-hidden="true"></span>
      <div class="doc-bd-handle" role="separator" aria-orientation="vertical" aria-label="Largeur de l'aperçu" tabindex="0"></div></div>`;
    const wrap = stage.firstElementChild, view = wrap.firstElementChild, f = view.firstElementChild, handle = wrap.querySelector('.doc-bd-handle'), out = wrap.querySelector('.doc-bd-width');
    const css = [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => `<link rel="stylesheet" href="${l.href}">`).join('');
    const js = [...document.scripts].map((x) => x.src).filter((x) => /(dist\/socle|docs\/i18n)\.js/.test(x)).map((x) => `<script src="${x}"><\/script>`).join('');
    f.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">${css}
<style>html, body { margin: 0; background: transparent; } body { overflow: hidden; } .doc-demo { border: 0; border-radius: 0; }</style></head>
<body><div class="${opts.rootClass}"></div>${js}</body></html>`;
    // width = null : « plein écran », largeur logique = au moins opts.desktop (px), réduite à l'échelle pour tenir ;
    // sinon largeur choisie à la poignée, à l'échelle 1.
    const GRIP = 16, MIN = 320, desk = opts.desktop || 0;
    let root = null, width = null, H = 240;
    const avail = () => wrap.parentElement.clientWidth - parseFloat(getComputedStyle(wrap.parentElement).paddingLeft) * 2 - GRIP - 2; // - bordure de .doc-bd-view
    const layout = () => {
      const A = avail(), L = width ?? Math.max(A, desk), k = Math.min(1, A / L);
      f.style.width = `${L}px`; f.style.height = `${H}px`; f.style.transform = k < 1 ? `scale(${k})` : '';
      view.style.width = `${Math.round(L * k)}px`; view.style.height = `${Math.ceil(H * k)}px`;
      out.textContent = k < 1 ? `${L} px · ${Math.round(k * 100)} %` : `${Math.round(L)} px`;
      handle.setAttribute('aria-valuenow', Math.round(L)); handle.setAttribute('aria-valuetext', out.textContent);
    };
    const setW = (w) => { width = w == null || w >= avail() ? null : Math.max(MIN, Math.round(w)); layout(); };
    const shown = () => view.getBoundingClientRect().width;
    const sync = () => { if (!root) return; for (const a of document.documentElement.attributes) f.contentDocument.documentElement.setAttribute(a.name, a.value); };
    const fit = () => { if (root) { H = Math.ceil(root.getBoundingClientRect().height); layout(); } };
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault(); handle.setPointerCapture(e.pointerId); wrap.classList.add('is-dragging');
      const x0 = e.clientX, w0 = shown();
      const move = (ev) => setW(w0 + ev.clientX - x0);
      const up = () => { wrap.classList.remove('is-dragging'); handle.removeEventListener('pointermove', move); };
      handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up, { once: true }); handle.addEventListener('pointercancel', up, { once: true });
    });
    handle.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 100 : 20, w = shown();
      if (e.key === 'ArrowLeft') setW(w - step); else if (e.key === 'ArrowRight') setW(w + step); else if (e.key === 'Home') setW(MIN); else if (e.key === 'End') setW(null); else return;
      e.preventDefault();
    });
    handle.addEventListener('dblclick', () => setW(null));
    new ResizeObserver(() => setW(width)).observe(stage);
    document.addEventListener('socle:theme', sync);
    document.addEventListener('socle:lang', (e) => f.contentWindow?.DocI18n?.set(e.detail));
    const paint = () => { if (!root) return; fill(root); f.contentWindow.Socle?.refresh(); fit(); };
    f.addEventListener('load', () => {
      root = f.contentDocument.body.firstElementChild;
      sync(); new f.contentWindow.ResizeObserver(fit).observe(root); paint();
    }, { once: true });
    layout();
    return { paint };
  }

  /* Un exemple affiché dans la doc reste un fragment de page : son <main> devient un <div>, son <h1> un <h2>
     (la page de doc a déjà les siens), et un id déjà pris ailleurs est renommé, liens compris.
     Le code montré, lui, garde le HTML d'origine. */
  let demoN = 0;
  function demoSafe(root) {
    const swap = (el, tag) => {
      const n = document.createElement(tag);
      for (const a of el.attributes) n.setAttribute(a.name, a.value);
      n.append(...el.childNodes);
      el.replaceWith(n);
    };
    root.querySelectorAll('main').forEach((el) => swap(el, 'div'));
    root.querySelectorAll('h1').forEach((el) => swap(el, 'h2'));
    root.querySelectorAll('[id]').forEach((el) => {
      const id = el.id;
      if (document.querySelectorAll(`#${CSS.escape(id)}`).length < 2) return;
      const nid = `demo${++demoN}-${id}`;
      el.id = nid;
      root.querySelectorAll(`[href="#${CSS.escape(id)}"]`).forEach((a) => a.setAttribute('href', '#' + nid));
      root.querySelectorAll(`[for="${CSS.escape(id)}"]`).forEach((l) => l.htmlFor = nid);
      for (const attr of ['aria-controls', 'aria-labelledby', 'aria-describedby'])
        root.querySelectorAll(`[${attr}~="${CSS.escape(id)}"]`).forEach((x) => x.setAttribute(attr, x.getAttribute(attr).split(/\s+/).map((v) => (v === id ? nid : v)).join(' ')));
    });
  }

  function mount(id, section) {
    const cfg = P[id];
    if (!cfg) return;
    const state = Object.fromEntries(cfg.controls.map((c) => [c.k, c.value]));
    const box = document.createElement('div');
    box.className = 'doc-bd';
    box.innerHTML = `<div class="doc-bd-main">
        <div class="doc-bd-stage${cfg.stage ? ' is-' + cfg.stage : ''}"></div>
        <div class="doc-bd-code"><pre class="doc-code"><code></code></pre><button type="button" class="btn btn-soft tone-neutral size-xs doc-bd-copy">${ic('copy')}Copier</button></div>
      </div>
      <div class="doc-bd-controls" aria-label="Réglages"></div>`;
    const stage = box.querySelector('.doc-bd-stage'), code = box.querySelector('code'), ctrls = box.querySelector('.doc-bd-controls');
    let html = '';
    const draw = () => {
      html = cfg.render(state);
      // une modale ou un drawer ouvert reste ouvert pendant les réglages
      const wasOpen = !!stage.querySelector('dialog[open]');
      stage.innerHTML = html;
      demoSafe(stage);
      if (wasOpen) stage.querySelector('dialog')?.showModal();
      code.textContent = cfg.code ? cfg.code(state) : html;
      cfg.after?.(stage, state);
      Socle.refresh();
    };
    for (const c of cfg.controls) ctrls.append(control(id, c, state, (k, v) => { state[k] = v; draw(); }));
    box.querySelector('.doc-bd-copy').addEventListener('click', async () => {
      const t = code.textContent;
      try { await navigator.clipboard.writeText(t); Socle.toast({ title: 'Code copié', text: 'Il est prêt à coller dans votre projet.', tone: 'success', duration: 2500 }); }
      catch { Socle.toast({ title: 'Copie impossible', text: 'Sélectionnez le code à la main.', tone: 'danger' }); }
    });
    section.append(box);
    draw();
  }

  return { pages: P, mount, resizableFrame, demoSafe };
})();
