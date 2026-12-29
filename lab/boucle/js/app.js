(() => {
  const { AmiLoop, SERVICE, lireDump, simulateur } = Loop;
  const $ = id => document.getElementById(id);
  const SIM = new URLSearchParams(location.search).has('sim');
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
  async function ouvrirCatalogue(mdp) {
    const { iter, salt, iv, ct } = CATALOGUE_CHIFFRE;
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(mdp), 'PBKDF2', false, ['deriveKey']);
    const cle = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: octets(salt), iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    chargerCatalogue(JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: octets(iv) }, cle, octets(ct)))));
    $('verrou').hidden = true;
  }
  function verrouiller() {
    $('serie').replaceChildren(new Option('Mes fichiers', '')); $('verrou').hidden = false;
    $('verrou').onsubmit = async e => {
      e.preventDefault(); const b = e.target.querySelector('button'); b.setAttribute('aria-busy', 'true'); $('verrou-erreur').textContent = '';
      try { await ouvrirCatalogue($('mdp').value); try { sessionStorage.setItem('boucle-mdp', $('mdp').value); } catch {} }
      catch { $('verrou-erreur').textContent = 'Mot de passe incorrect.'; $('mdp').select(); }
      b.removeAttribute('aria-busy');
    };
    let garde; try { garde = sessionStorage.getItem('boucle-mdp'); } catch {}
    if (garde) ouvrirCatalogue(garde).catch(() => {});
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

  function afficher() {
    const simple = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const q = simple($('recherche').value.trim());
    const s = $('serie').value;
    const vus = amiibo.filter(a => (!s || (s === 'moi' ? !a.serie : a.serie === s || a.groupe === s)) && simple([nomDe(a), detail(a), NOMS[a.id]?.[1], a.groupe].join(' ')).includes(q));
    $('compte').textContent = vus.length === amiibo.length ? pluriel(vus.length, 'amiibo') : `${vus.length} sur ${amiibo.length}`;
    $('rien').hidden = vus.length > 0;
    $('rien').textContent = q ? 'Aucun amiibo ne correspond.' : 'Aucun fichier à toi pour l’instant. Dépose des .bin sur la page pour les ajouter.';
    $('liste').replaceChildren(...vus.map(a => {
      const li = document.createElement('li');
      li.innerHTML = '<label><input class="checkbox" type="checkbox"><span class="textes"><span class="nom"></span><span class="fichier"></span></span></label><button class="btn btn-soft size-sm" type="button">Envoyer</button>';
      li.querySelector('.nom').textContent = nomDe(a);
      li.querySelector('.fichier').textContent = detail(a);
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

  // ---------- Connexion ----------
  function etat() {
    $('etat').textContent = loop ? 'AmiLoop connecté' : 'AmiLoop non connecté';
    $('connecter').textContent = loop ? 'Déconnecter' : 'Connecter';
    $('connecter').classList.toggle('btn-soft', !!loop);
    $('reglages').hidden = !loop; $('firmware').textContent = loop?.firmware.replace(/^AmiLoop_FW_/i, 'Firmware ') ?? '';
    if (loop) $('autre-nom').hidden = true;
  }
  function montrerMode(m) {
    mode = m; for (const r of document.querySelectorAll('[name=mode]')) r.checked = +r.value === m && m !== null;
    $('mode-texte').textContent = MODES[m] ?? 'Choisis « Séquentiel » pour garder plusieurs amiibo sur l’AmiLoop.';
  }
  async function connecter(tous = false) {
    if (loop) return true;
    if (occupe) return false;
    occupe = true; $('connecter').setAttribute('aria-busy', 'true');
    try {
      const appareil = SIM ? simulateur() : await navigator.bluetooth.requestDevice(tous
        ? { acceptAllDevices: true, optionalServices: [SERVICE] }
        : { filters: ['AmiLoop', 'Amiloop', 'amiloop', 'AMILOOP'].map(namePrefix => ({ namePrefix })), optionalServices: [SERVICE] });
      if (SIM) window.appareilSimule = appareil;
      const l = new AmiLoop(appareil);
      await l.connecter(() => { if (loop === l) { loop = null; etat(); avis('AmiLoop déconnecté', '', 'neutral'); } });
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
        faits++; choisis.delete(a);
      }
      const titre = liste.length > 1 ? `${faits} sur ${liste.length} envoyés` : `${nomDe(liste[0])} envoyé`;
      net ? avis(titre) : avis(titre, 'L’AmiLoop a donné une réponse inhabituelle : vérifie que l’amiibo passe bien.', 'warning');
    } catch (e) {
      avis('Envoi interrompu', `${e.message} ${serie ? `${faits} sur ${liste.length} envoyés, les autres restent sélectionnés. ` : ''}Reconnecte l’AmiLoop et recommence.`, 'danger');
    } finally { dlg.close(); occupe = false; afficher(); }
  }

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
  $('ouvrir-tuto').onclick = () => { $('tuto').showModal(); $('tuto').scrollTop = 0; }; $('fermer-tuto').onclick = () => $('tuto').close();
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
  globalThis.CATALOGUE ? chargerCatalogue(CATALOGUE) : verrouiller();
  afficher();
  ouvrir().then(b => { base = b; const r = b.transaction('amiibo').objectStore('amiibo').getAll(); r.onsuccess = () => { const cles = new Set(amiibo.map(a => a.cle)); amiibo.push(...r.result.filter(a => !cles.has(a.cle))); trier(); afficher(); }; })
    .catch(() => {});
})();
