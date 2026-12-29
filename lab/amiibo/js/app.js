(() => {
  const { Emulateur, SERVICE, lireDump, simulateur } = Loop;
  const $ = id => document.getElementById(id);
  const SIM = new URLSearchParams(location.search).has('sim');
  const nomAppareil = () => loop?.nom || 'AmiiboLink';
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 && mot !== 'amiibo' ? 's' : ''}`;
  const avis = (title, text = '', tone = 'success') => Socle.toast({ title, text, tone, duration: tone === 'success' ? 4000 : 9000 });

  // ---------- Bibliothèque (IndexedDB) ----------
  let base = null, amiibo = [], loop = null, occupe = false;
  const choisis = new Set();
  const PLACES = 26; // emplacements en mode séquentiel, d'après TagMo
  const MODES = ['Manuel : un seul amiibo. Un appui sur le bouton lui donne un nouveau numéro de série.', 'Séquentiel : 26 amiibo. Un appui sur le bouton passe au suivant.', 'Automatique : un seul amiibo. Son numéro de série change à chaque lecture.'];
  let mode = null;
  const ouvrir = () => new Promise((ok, ko) => {
    const r = indexedDB.open(SIM ? 'boucle-sim' : 'boucle', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('amiibo', { keyPath: 'cle' });
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
  const ecrire = f => new Promise((ok, ko) => {
    if (!base) return ok();
    const t = base.transaction('amiibo', 'readwrite'); f(t.objectStore('amiibo'));
    t.oncomplete = ok; t.onerror = t.onabort = () => ko(t.error);
  });
  const nomDe = a => a.propre ?? NOMS[a.id]?.[0] ?? a.fichier.replace(/\.bin$/i, '');
  const detail = a => a.fichier ?? [a.serieNom + (a.ref ? `, n° ${a.ref}` : ''), !NOMS[a.id]?.[1] || NOMS[a.id][1] === NOMS[a.id][0] ? '' : NOMS[a.id][1]].filter(Boolean).join(' · ');
  // Tes fichiers d'abord, puis le catalogue dans l'ordre des séries
  const trier = () => amiibo.sort((a, b) => (a.rang ?? -1) - (b.rang ?? -1) || nomDe(a).localeCompare(nomDe(b), 'fr', { numeric: true }));

  // ---------- Catalogue ----------
  const octets = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
  function chargerCatalogue({ series, fiches, bins }) {
    const tout = octets(bins);
    const cat = fiches.map(([s, ref, propre], i) => {
      const { tag, id, uid } = lireDump(tout.slice(i * 540, (i + 1) * 540));
      return { cle: `${id}-${uid}`, id, tag, ref, rang: i, serie: String(s), groupe: `g:${series[s][0]}`, serieNom: series[s][1], propre };
    });
    const cles = new Set(cat.map(a => a.cle));
    amiibo = [...amiibo.filter(a => !cles.has(a.cle)), ...cat]; trier();
    $('serie').replaceChildren(new Option('Toutes les séries', ''), new Option('Mes fichiers', 'moi'), ...[...new Set(series.map(x => x[0]))].map(g => {
      const o = document.createElement('optgroup'); o.label = g;
      o.append(new Option(`Tout ${g}`, `g:${g}`), ...series.flatMap(([gr, n], i) => gr === g ? new Option(n, i) : []));
      return o;
    }));
    afficher();
  }

  async function ajouter(fichiers) {
    const bins = fichiers.filter(f => /\.bin$/i.test(f.name) && !f.name.startsWith('._'));
    if (!bins.length) return avis('Aucun .bin trouvé', 'Si tes amiibo sont dans un .zip, décompresse-le d’abord.', 'warning');
    const connus = new Set(amiibo.map(a => a.cle)), neufs = [], refus = [];
    let doublons = 0;
    for (const f of bins) {
      try {
        const { tag, id, uid } = lireDump(new Uint8Array(await f.arrayBuffer()));
        const cle = `${id}-${uid}`;
        if (connus.has(cle)) { doublons++; continue; }
        connus.add(cle); neufs.push({ cle, id, tag, fichier: f.name });
      } catch (e) { refus.push(`${f.name} : ${e.message}`); }
    }
    amiibo.push(...neufs); trier(); afficher();
    try { await ecrire(s => neufs.forEach(a => s.put(a))); }
    catch { avis('Liste non mémorisée', 'Il faudra rajouter les fichiers à la prochaine ouverture.', 'warning'); }
    if (neufs.length) avis(`${pluriel(neufs.length, 'amiibo')} ajouté${neufs.length > 1 ? 's' : ''}`, doublons ? `${pluriel(doublons, 'doublon')} ignoré${doublons > 1 ? 's' : ''}.` : '');
    else if (doublons) avis('Déjà dans la liste', '', 'neutral');
    if (refus.length) { console.warn('Fichiers refusés\n' + refus.join('\n')); avis(`${pluriel(refus.length, 'fichier')} refusé${refus.length > 1 ? 's' : ''}`, refus.slice(0, 3).join(' · ') + (refus.length > 3 ? ' …' : ''), 'warning'); }
  }

  // ---------- Vue ----------
  const CLE_VUE = 'amiibo-vue';
  let grille = false; try { grille = localStorage.getItem(CLE_VUE) === 'grille'; } catch {}
  for (const r of document.querySelectorAll('[name=vue]')) {
    r.checked = (r.value === 'grille') === grille;
    r.onchange = () => { grille = r.value === 'grille'; try { localStorage.setItem(CLE_VUE, r.value); } catch {} afficher(); };
  }
  // Images d'AmiiboAPI, servies par jsDelivr (copie automatique de leur dépôt, gardée une semaine par le navigateur)
  const IMAGES = 'https://cdn.jsdelivr.net/gh/N3evin/AmiiboAPI@master/images/icon_';
  const SANS_IMAGE = '026a000100000502'; // objets Happy Home Designer
  function vignette(a) {
    const v = document.createElement('span'); v.className = 'vignette'; v.setAttribute('aria-hidden', 'true');
    if (a.id !== SANS_IMAGE) {
      const i = new Image(); i.loading = 'lazy'; i.decoding = 'async'; i.referrerPolicy = 'no-referrer'; i.alt = '';
      i.src = `${IMAGES}${a.id.slice(0, 8)}-${a.id.slice(8)}.png`;
      i.onerror = () => { v.textContent = nomDe(a)[0]; }; v.append(i);
    } else v.textContent = nomDe(a)[0];
    return v;
  }

  function afficher() {
    const simple = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const q = simple($('recherche').value.trim());
    const s = $('serie').value;
    const vus = amiibo.filter(a => (!s || (s === 'moi' ? !a.serie : a.serie === s || a.groupe === s)) && simple([nomDe(a), detail(a), NOMS[a.id]?.[1], a.groupe].join(' ')).includes(q));
    $('compte').textContent = vus.length === amiibo.length ? pluriel(vus.length, 'amiibo') : `${vus.length} sur ${amiibo.length}`;
    $('rien').hidden = vus.length > 0;
    $('rien').textContent = q ? 'Aucun amiibo ne correspond.' : 'Aucun fichier à toi pour l’instant. Dépose des .bin sur la page pour les ajouter.';
    $('liste').classList.toggle('en-grille', grille);
    const envoyes = new Set(Object.values(lireEnvois()).flat().map(x => x.cle));
    $('liste').replaceChildren(...vus.map(a => {
      const li = document.createElement('li');
      li.innerHTML = '<label><input class="checkbox" type="checkbox"><span class="textes"><span class="nom"></span><span class="fichier"></span></span></label><button class="btn btn-soft size-sm" type="button">Envoyer</button>';
      li.querySelector('.nom').textContent = nomDe(a);
      li.querySelector('.fichier').textContent = grille ? (envoyes.has(a.cle) ? 'Déjà envoyé' : a.fichier ?? a.serieNom + (a.ref ? `, n° ${a.ref}` : '')) : (envoyes.has(a.cle) ? 'Déjà envoyé · ' : '') + detail(a);
      if (grille) li.querySelector('.textes').before(vignette(a));
      const c = li.querySelector('input'); c.checked = choisis.has(a);
      c.onchange = () => { c.checked ? choisis.add(a) : choisis.delete(a); barre(); };
      const b = li.querySelector('button'); b.setAttribute('aria-label', `Envoyer ${nomDe(a)}`); b.onclick = () => envoyer([a]);
      return li;
    }));
    barre();
  }
  function barre() {
    const n = choisis.size, trop = n > PLACES;
    $('barre').hidden = !n; document.body.classList.toggle('avec-barre', n > 0);
    $('choisis').textContent = trop ? `${n} sélectionnés, ${PLACES} au maximum` : `${n} sélectionné${n > 1 ? 's' : ''}`;
    $('envoyer-tout').disabled = trop; $('envoyer-tout').textContent = n > 1 ? 'Envoyer à la suite' : 'Envoyer';
    $('retirer').hidden = ![...choisis].some(a => !a.serie);
  }

  // ---------- Déjà envoyés ----------
  // Aucun des deux appareils n'a de commande de lecture : on retient ce que ce navigateur lui a envoyé.
  // seq : séquentiel (26 places, les plus anciens partent) ; seul : manuel ou automatique ; flou : mode jamais choisi ici.
  // Clés « boucle » : ancien nom de l’app, gardé pour ne pas perdre l’historique ni les fichiers
  const CLE_ENVOIS = SIM ? 'boucle-envois-sim' : 'boucle-envois';
  const GROUPES = { seq: 'En séquentiel, dans l’ordre du bouton', seul: 'En manuel ou automatique', flou: 'Mode non choisi ici' };
  function lireEnvois() {
    let e; try { e = JSON.parse(localStorage.getItem(CLE_ENVOIS)); } catch {}
    return { seq: [], seul: [], flou: [], ...e };
  }
  function noter(a) {
    const e = lireEnvois(), g = mode === null ? 'flou' : mode === 1 ? 'seq' : 'seul';
    e[g] = [...e[g], { cle: a.cle, nom: nomDe(a), quand: Date.now() }].slice(g === 'seul' ? -1 : -PLACES);
    try { localStorage.setItem(CLE_ENVOIS, JSON.stringify(e)); } catch {}
  }
  function montrerEnvois() {
    const e = lireEnvois(), n = e.seq.length + e.seul.length + e.flou.length;
    $('envois').hidden = !n && !loop; $('voir-envois').hidden = !n; $('vider').hidden = !loop; $('vider').textContent = `Vider l’${nomAppareil()}`;
    $('envois-texte').textContent = n ? `Déjà envoyé${n > 1 ? 's' : ''} sur l’appareil : ${pluriel(n, 'amiibo')}` : 'Aucun amiibo envoyé depuis ce navigateur.';
    $('envois-liste').replaceChildren(...Object.keys(GROUPES).filter(g => e[g].length).flatMap(g => {
      const h = document.createElement('h3'), ol = document.createElement('ol'); ol.className = 'envoyes';
      h.textContent = GROUPES[g] + (g === 'seq' ? ` : ${e.seq.length} sur ${PLACES}` : '');
      ol.append(...e[g].map(x => {
        const li = document.createElement('li'), d = document.createElement('span'); d.className = 'firmware';
        d.textContent = new Date(x.quand).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        li.append(x.nom, ' ', d); return li;
      }));
      return [h, ol];
    }));
  }

  // ---------- Connexion ----------
  function etat() {
    $('etat').textContent = loop ? `${loop.nom} connecté` : 'Appareil non connecté';
    $('connecter').textContent = loop ? 'Déconnecter' : 'Connecter';
    $('connecter').classList.toggle('btn-soft', !!loop);
    $('reglages').hidden = !loop; $('firmware').textContent = loop?.firmware ?? '';
    if (loop) $('autre-nom').hidden = true;
    montrerEnvois();
  }
  function montrerMode(m) {
    mode = m; for (const r of document.querySelectorAll('[name=mode]')) r.checked = +r.value === m && m !== null;
    $('mode-texte').textContent = MODES[m] ?? 'Choisis « Séquentiel » pour garder plusieurs amiibo sur l’appareil.';
  }
  async function connecter(tous = false) {
    if (loop) return true;
    if (occupe) return false;
    occupe = true; $('connecter').setAttribute('aria-busy', 'true');
    try {
      const appareil = SIM ? simulateur({ videMuet: new URLSearchParams(location.search).has('muet'), type: new URLSearchParams(location.search).get('sim') === 'loop' ? 'AmiLoop' : 'AmiiboLink' }) : await navigator.bluetooth.requestDevice(tous
        ? { acceptAllDevices: true, optionalServices: [SERVICE] }
        : { filters: [...['amiibo', 'Amiibo', 'AMIIBO', 'AmiLoop', 'Amiloop', 'amiloop', 'AMILOOP'].map(namePrefix => ({ namePrefix })), { services: [SERVICE] }], optionalServices: [SERVICE] });
      if (SIM) window.appareilSimule = appareil;
      const l = new Emulateur(appareil);
      await l.connecter(() => { if (loop === l) { loop = null; etat(); avis(`${l.nom || 'Appareil'} déconnecté`, '', 'neutral'); } });
      loop = l; montrerMode(null); etat();
      return true;
    } catch (e) {
      $('autre-nom').hidden = false;
      if (e.name !== 'NotFoundError') avis('Connexion impossible', e.message, 'danger'); // NotFoundError : fenêtre fermée
      return false;
    } finally { occupe = false; $('connecter').removeAttribute('aria-busy'); }
  }

  // ---------- Envoi ----------
  async function envoyer(liste) {
    if (!(await connecter()) || occupe) return;
    occupe = true;
    const dlg = $('envoi'), stop = $('envoi-stop'), serie = liste.length > 1;
    let faits = 0, net = true, arret = false;
    stop.hidden = !serie; stop.disabled = false; stop.textContent = 'Arrêter';
    stop.onclick = () => { arret = true; stop.disabled = true; stop.textContent = 'Arrêt après celui-ci'; };
    $('envoi-titre').textContent = nomDe(liste[0]); $('envoi-texte').textContent = 'Préparation'; $('envoi-barre').value = 0;
    dlg.showModal();
    try {
      // Hors séquentiel, chaque envoi remplacerait le précédent
      if (serie && mode !== 1) { await loop.mode(1); montrerMode(1); }
      for (const [i, a] of liste.entries()) {
        if (arret) break;
        if (!loop) throw new Error('Connexion perdue.');
        $('envoi-titre').textContent = nomDe(a);
        $('envoi-texte').textContent = serie ? `Envoi ${i + 1} sur ${liste.length}` : 'Envoi en cours';
        net = await loop.envoyer(a.tag, p => $('envoi-barre').value = (i + p) / liste.length) && net;
        noter(a); faits++; choisis.delete(a);
      }
      const titre = liste.length > 1 ? `${faits} sur ${liste.length} envoyés` : `${nomDe(liste[0])} envoyé`;
      net ? avis(titre) : avis(titre, `L’${nomAppareil()} a donné une réponse inhabituelle : vérifie que l’amiibo passe bien.`, 'warning');
    } catch (e) {
      avis('Envoi interrompu', `${e.message} ${serie ? `${faits} sur ${liste.length} envoyés, les autres restent sélectionnés. ` : ''}Reconnecte l’appareil et recommence.`, 'danger');
    } finally { dlg.close(); occupe = false; afficher(); montrerEnvois(); }
  }

  // ---------- Remise à zéro ----------
  $('vider').onclick = () => { if (loop && !occupe) { $('vider-titre').textContent = `Vider l’${loop.nom} ?`; $('confirmer').showModal(); } };
  $('vider-non').onclick = () => $('confirmer').close();
  $('vider-oui').onclick = async () => {
    if (!loop) { $('confirmer').close(); return avis('Rien n’a été vidé', 'L’appareil n’est plus connecté.', 'danger'); }
    if (occupe) return;
    occupe = true; $('vider-oui').setAttribute('aria-busy', 'true');
    const nom = loop.nom;
    try {
      if (await loop.vider()) {
        try { localStorage.removeItem(CLE_ENVOIS); } catch {}
        avis(`${nom} vidé`, 'La liste des amiibo envoyés est vidée aussi.');
      } else avis('Demande envoyée, sans confirmation', `L’${nom} n’a pas répondu. Vérifie en jeu qu’il est vide, puis vide la liste avec « Voir ».`, 'warning');
      montrerMode(null); // la remise à zéro peut changer le mode
    } catch (e) { avis('Rien n’a été confirmé', `${e.message} Reconnecte l’appareil et recommence.`, 'danger'); }
    finally { occupe = false; $('vider-oui').removeAttribute('aria-busy'); $('confirmer').close(); afficher(); montrerEnvois(); }
  };

  // ---------- Dépôt de fichiers et de dossiers ----------
  async function parcourir(entree) {
    if (entree.isFile) return [await new Promise((ok, ko) => entree.file(ok, ko))];
    const lecteur = entree.createReader(), out = [];
    for (;;) { // readEntries rend 100 entrées au plus à la fois
      const lot = await new Promise((ok, ko) => lecteur.readEntries(ok, ko));
      if (!lot.length) return out;
      for (const e of lot) out.push(...await parcourir(e));
    }
  }
  addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('depot'); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('depot'); });
  addEventListener('drop', async e => {
    e.preventDefault(); document.body.classList.remove('depot');
    const entrees = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
    try { ajouter((await Promise.all(entrees.map(parcourir))).flat()); }
    catch (err) { avis('Lecture impossible', err.message, 'danger'); }
  });
  for (const b of document.querySelectorAll('[data-ajout]')) b.onclick = () => $(`choix-${b.dataset.ajout}`).click();
  for (const id of ['choix-fichiers', 'choix-dossier']) $(id).onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) ajouter(f); };

  $('recherche').oninput = $('serie').onchange = afficher;
  // ---------- Paramètres ----------
  // Le thème suit le système ; il n'est retenu que s'il en diffère
  const systeme = matchMedia('(prefers-color-scheme: dark)'), racine = document.documentElement;
  const montrerTheme = () => { $('sombre').checked = (racine.dataset.theme ?? (systeme.matches ? 'dark' : 'light')) === 'dark'; };
  systeme.addEventListener('change', montrerTheme); montrerTheme();
  $('sombre').onchange = () => {
    const t = $('sombre').checked ? 'dark' : 'light', garder = $('sombre').checked !== systeme.matches;
    if (garder) racine.dataset.theme = t; else delete racine.dataset.theme;
    try { garder ? localStorage.setItem('amiibo-theme', t) : localStorage.removeItem('amiibo-theme'); } catch {}
  };
  $('ouvrir-param').onclick = () => $('param').showModal(); $('fermer-param').onclick = () => $('param').close();
  $('ouvrir-tuto').onclick = () => { $('param').close(); $('tuto').showModal(); $('tuto').scrollTop = 0; }; $('fermer-tuto').onclick = () => $('tuto').close();
  $('voir-envois').onclick = () => { montrerEnvois(); $('envoyes').showModal(); $('envoyes').scrollTop = 0; };
  $('fermer-envoyes').onclick = () => $('envoyes').close();
  $('oublier').onclick = () => { try { localStorage.removeItem(CLE_ENVOIS); } catch {} $('envoyes').close(); afficher(); montrerEnvois(); avis('Liste vidée', 'L’appareil n’a pas été modifié.'); };
  $('connecter').onclick = () => { if (!loop) return connecter(); const l = loop; loop = null; l.deconnecter(); etat(); };
  $('tous').onclick = () => connecter(true);
  $('envoyer-tout').onclick = () => envoyer(amiibo.filter(a => choisis.has(a)));
  $('annuler').onclick = () => { choisis.clear(); afficher(); };
  $('retirer').onclick = async () => {
    const partis = [...choisis].filter(a => !a.serie); amiibo = amiibo.filter(a => !partis.includes(a)); partis.forEach(a => choisis.delete(a)); afficher();
    await ecrire(s => partis.forEach(a => s.delete(a.cle)));
    avis(`${pluriel(partis.length, 'amiibo')} retiré${partis.length > 1 ? 's' : ''}`, 'Tes fichiers .bin ne sont pas touchés.');
  };
  for (const r of document.querySelectorAll('[name=mode]')) r.onchange = async () => {
    try { await loop.mode(+r.value); montrerMode(+r.value); }
    catch (e) { montrerMode(mode); avis('Mode non changé', e.message, 'danger'); }
  };
  $('envoi').addEventListener('cancel', e => e.preventDefault());

  if (!SIM && !navigator.bluetooth) { $('incompatible').hidden = false; $('connecter').disabled = true; $('brave').hidden = !navigator.brave; $('autres').hidden = !!navigator.brave; }
  etat();
  chargerCatalogue(CATALOGUE);
  afficher();
  ouvrir().then(b => { base = b; const r = b.transaction('amiibo').objectStore('amiibo').getAll(); r.onsuccess = () => { const cles = new Set(amiibo.map(a => a.cle)); amiibo.push(...r.result.filter(a => !cles.has(a.cle))); trier(); afficher(); }; })
    .catch(() => {});
})();
