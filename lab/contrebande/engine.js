// Règles de Contrebande. Partagé par l'app, le simulateur et node : aucun accès au DOM.
(function (root) {
  const TRAITS = ['lourd', 'odorant', 'bruyant', 'fragile'];
  // Le cœur du jeu : une marchandise légale ordinaire a UN trait, une interdite ordinaire en a DEUX.
  // Une cale qui fraude en dit donc un peu plus que sa déclaration, sauf si elle se fait passer pour une légale à plusieurs traits.
  const GOODS = {
    sel:        { nom: 'Sel',        legal: true,  t: [1, 0, 0, 0] },
    fromage:    { nom: 'Fromage',    legal: true,  t: [0, 1, 0, 0] },
    poules:     { nom: 'Poules',     legal: true,  t: [0, 0, 1, 0] },
    vaisselle:  { nom: 'Vaisselle',  legal: true,  t: [0, 0, 0, 1] },
    or:         { nom: 'Or',         legal: false, t: [1, 0, 1, 0] },
    statue:     { nom: 'Statue',     legal: false, t: [1, 0, 0, 1] },
    perroquets: { nom: 'Perroquets', legal: false, t: [0, 1, 1, 0] },
    rhum:       { nom: 'Rhum',       legal: false, t: [0, 1, 0, 1] },
    // Objets en plus, désactivables un par un. ecart : différence avec le prix ordinaire. poids : fréquence dans la pioche.
    poudre:     { nom: 'Poudre',         legal: false, t: [1, 1, 0, 0], plus: 1, poids: 1, ecart: 0 },
    boite:      { nom: 'Boîte à musique', legal: false, t: [0, 0, 1, 1], plus: 1, poids: 1, ecart: 0 },
    plumes:     { nom: 'Plumes',         legal: true,  t: [0, 0, 0, 0], plus: 1, poids: .5, ecart: -1 },
    tabac:      { nom: 'Tabac',          legal: false, t: [0, 1, 0, 0], plus: 1, poids: .5, ecart: -1 },
    elephant:   { nom: 'Éléphanteau',    legal: false, t: [1, 1, 1, 0], plus: 1, poids: .4, ecart: 3 },
    // Légales particulières : à un trait elles valent un peu plus, à plusieurs elles ressemblent à de la contrebande.
    cafe:       { nom: 'Café',           legal: true,  t: [0, 1, 0, 0], plus: 1, poids: .5, ecart: 1 },
    tambour:    { nom: 'Tambour',        legal: true,  t: [0, 0, 1, 0], plus: 1, poids: .5, ecart: 1 },
    cloche:     { nom: 'Cloche',         legal: true,  t: [1, 0, 1, 0], plus: 1, poids: .5, ecart: 1 },
    miroir:     { nom: 'Miroir',         legal: true,  t: [1, 0, 0, 1], plus: 1, poids: .5, ecart: 1 },
    parfum:     { nom: 'Parfum',         legal: true,  t: [0, 1, 0, 1], plus: 1, poids: .5, ecart: 1 },
    vache:      { nom: 'Vache',          legal: true,  t: [1, 1, 1, 0], plus: 1, poids: .4, ecart: 2 },
    piano:      { nom: 'Piano',          legal: true,  t: [1, 0, 1, 1], plus: 1, poids: .4, ecart: 2 },
  };
  const LEGAL = Object.keys(GOODS).filter(k => GOODS[k].legal && !GOODS[k].plus);
  const CONTRA = Object.keys(GOODS).filter(k => !GOODS[k].legal && !GOODS[k].plus);
  const PLUS = Object.keys(GOODS).filter(k => GOODS[k].plus);
  const MER = ['tempete', 'troc', 'pirates', 'tresor', 'mouette', 'passager', 'maree', 'phare', 'chat', 'piege'];
  const PASSAGE = 3; // ce que rapporte un passager clandestin
  const DOUANE = TRAITS.concat('loupe', 'encre', 'rumeur', 'lettre');
  const DEFAULTS = {
    caisses: 3,            // caisses chargées par bateau (1 à 5) ; on en pioche le double, et au moins 4
    main: 'pioche',        // pioche : 3 légales + 3 interdites | libre : tout est disponible
    evenements: 2,         // tirages au hasard en mer, parmi `mer`
    mer: MER.slice(),
    pouvoirs: 2,           // pouvoirs que la douane peut utiliser à chaque manche, parmi `douane`
    douane: DOUANE.slice(),
    objets: PLUS.slice(),  // objets en plus autorisés
    contra: CONTRA.slice(), // interdites de base autorisées ; les légales de base restent toujours
    pots: true,            // pots-de-vin
    fouilles: 0,           // 0 = auto (1, puis 2 à partir de 5 bateaux)
    legal: 2, contre: 6,   // prix de vente d'une caisse
    amende: 3,             // par caisse interdite trouvée, versée à la douane
    prime: 2,              // versée par la banque à la douane, par caisse saisie
    erreur: 4,             // versé par la douane au bateau fouillé à tort
    bourse: 10,            // écus de départ
  };
  const config = c => Object.assign({}, DEFAULTS, c || {});
  // Règles venues d'un lien ou du stockage : on borne tout.
  const LIMITS = { caisses: [1, 5], evenements: [0, 5], pouvoirs: [0, 6], fouilles: [0, 3], legal: [1, 5], contre: [2, 12], amende: [0, 10], prime: [0, 6], erreur: [0, 10], bourse: [0, 30] };
  function clean(c) {
    const o = config(); c = c && typeof c === 'object' ? c : {};
    for (const k in LIMITS) if (Number.isFinite(+c[k]) && c[k] != null) o[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], Math.round(+c[k])));
    if (c.main === 'libre') o.main = 'libre';
    if (c.pots === false) o.pots = false;
    if (Array.isArray(c.objets)) o.objets = PLUS.filter(g => c.objets.includes(g));
    else if (c.bourse != null) o.objets = []; // règles complètes enregistrées avant l'arrivée des objets
    if (Array.isArray(c.contra)) { o.contra = CONTRA.filter(g => c.contra.includes(g)); if (!goods(o).some(g => !GOODS[g].legal)) o.contra = CONTRA.slice(); } // sans rien d'interdit, il n'y a plus de jeu
    if (Array.isArray(c.mer)) o.mer = MER.filter(a => c.mer.includes(a));
    if (Array.isArray(c.douane)) o.douane = c.douane.includes('vedette') && c.douane.length === 6 ? DOUANE.slice() : DOUANE.filter(a => c.douane.includes(a)); // la vedette n'existe plus : « tous les pouvoirs » reste « tous »
    return o;
  }
  const pick = (a, r) => a[Math.floor(r() * a.length)];
  const shuffle = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const count = gs => { const s = [0, 0, 0, 0]; for (const g of gs) for (let i = 0; i < 4; i++) s[i] += GOODS[g].t[i]; return s; };
  const goods = cfg => LEGAL.concat(cfg.contra || CONTRA, cfg.objets || []);
  const main = cfg => Math.max(4, 2 * cfg.caisses);
  const declarables = cfg => LEGAL.concat((cfg.objets || []).filter(g => GOODS[g].legal));
  const prix = (cfg, g) => Math.max(0, (GOODS[g].legal ? cfg.legal : cfg.contre) + (GOODS[g].ecart || 0));
  const draw = (a, r) => { let u = r() * a.reduce((s, g) => s + (GOODS[g].poids || 1), 0); for (const g of a) if ((u -= GOODS[g].poids || 1) < 0) return g; return a[a.length - 1]; };
  const nbFouilles = (cfg, boats) => cfg.fouilles || (boats >= 5 ? 2 : 1);

  // Réserve commune : seules les légales de base existent en plusieurs exemplaires.
  // On pioche à son tour, parmi ce que les bateaux déjà chargés n'ont pas pris.
  const multiple = g => LEGAL.includes(g);
  function deal(cfg, R, b, r) {
    const pris = new Set(R.boats.flatMap(x => x === b ? [] : x.crates.map(c => c.g)));
    const libre = goods(cfg).filter(g => multiple(g) || !pris.has(g));
    if (cfg.main === 'libre') return b.hand = libre;
    const hand = [], tire = ok => { const g = draw(libre.filter(g => ok(g) && (multiple(g) || !hand.includes(g))), r); if (g) hand.push(g); };
    for (let i = 0; i < main(cfg) / 2; i++) tire(g => !GOODS[g].legal);
    while (hand.length < main(cfg)) tire(g => GOODS[g].legal); // réserve d'interdites vide : on complète en légal
    return b.hand = shuffle(hand, r);
  }
  function newRound(cfg, n, officer, r) {
    const boats = [];
    for (let k = 1; k < n; k++) boats.push({ p: (officer + k) % n, hand: [], crates: [], decl: [], read: {}, bribe: 0, passed: false, searched: null });
    return { officer, boats, delta: new Array(n).fill(0), events: drawEvents(cfg, r), ev: 0, powers: Math.min(cfg.pouvoirs, pouvoirs(cfg, n - 1).length), used: [], searches: nbFouilles(cfg, n - 1) };
  }
  // Le chat n'a d'effet que sur le chien : il ne vient pas si la douane ne peut pas s'en servir.
  const poolMer = cfg => cfg.mer.filter(t => (cfg.caisses > 1 || !['pirates', 'tempete'].includes(t)) && (t !== 'chat' || (cfg.pouvoirs > 0 && cfg.douane.includes('odorant'))));
  // Tirage sans répétition tant qu'il reste des événements différents. Les pirates laissent toujours une caisse : inutiles s'il n'y en a qu'une.
  function drawEvents(cfg, r) {
    const pool = poolMer(cfg), out = [];
    while (pool.length && out.length < cfg.evenements) out.push(...shuffle(pool, r));
    return out.slice(0, cfg.evenements).map(type => ({ type }));
  }
  const load = (b, goods, decl) => { b.crates = goods.map(g => ({ g, st: 'bord', de: b.p })); b.decl = decl.slice(); };
  const aboard = b => b.crates.filter(c => c && c.st === 'bord');
  const contraCount = b => aboard(b).filter(c => !GOODS[c.g].legal).length;
  // Avec un chat à bord, le chien ne dit rien : null, jamais un faux zéro.
  function measure(b, t, ouiNon) { if (t === 1 && b.chat) return null; const v = count(aboard(b).map(c => c.g))[t]; return ouiNon ? Math.min(1, v) : v; }
  // Ce que laissent attendre les étiquettes des caisses encore à bord : [minimum, maximum], car une caisse sans étiquette peut tout contenir.
  function attendu(b, t, ouiNon) {
    const A = b.crates.map((c, j) => c.st === 'bord' ? b.decl[j] || null : 0).filter(x => x !== 0), lo = count(A.filter(Boolean))[t], hi = lo + A.filter(x => !x).length;
    return ouiNon ? [Math.min(1, lo), Math.min(1, hi)] : [lo, hi];
  }
  // Écart entre un relevé et ce qu'on attendait au moment du relevé
  function ecart(b, t) { const v = b.read[t], a = b.att && b.att[t]; return v == null || !a ? 0 : v < a[0] ? a[0] - v : v > a[1] ? v - a[1] : 0; }
  const auQuai = b => !b.passed && b.searched == null;
  // Un seul bateau : le nombre exact de caisses. Tous les bateaux : seulement oui (1) ou non (0) pour chacun.
  function readTrait(R, t, seul) {
    for (const b of seul ? [seul] : R.boats) if (auQuai(b)) { b.read[t] = measure(b, t, !seul); (b.att || (b.att = {}))[t] = attendu(b, t, !seul); (b.ouiNon || (b.ouiNon = {}))[t] = !seul; }
  }
  // Loupe : chaque bateau a-t-il au moins une caisse qui réunit ces deux traits ? Oui ou non, jamais de nombre.
  const paire = (g, t, u) => !!(GOODS[g].t[t] && GOODS[g].t[u]);
  function loupe(R, t, u) {
    for (const b of R.boats) if (auQuai(b)) {
      const v = aboard(b).some(c => paire(c.g, t, u)), E = b.crates.map((c, j) => c.st === 'bord' ? b.decl[j] || null : 0).filter(x => x !== 0), dit = E.some(g => g && paire(g, t, u));
      b.combo = { t, u, v, off: v ? !dit && !E.includes(null) : dit };
    }
    return true;
  }
  // Encre : une étiquette fausse au hasard, parmi tous les bateaux. Fausse ne veut pas dire interdite.
  function encre(R, r) {
    const L = R.boats.flatMap((b, i) => auQuai(b) ? b.crates.map((c, j) => c.st === 'bord' && b.decl[j] && b.decl[j] !== c.g ? { i, j } : null).filter(Boolean) : []);
    if (!L.length) return false;
    const x = pick(L, r); R.boats[x.i].crates[x.j].faux = true; return x;
  }
  // Pouvoirs de la douane, une fois chacun par manche. Ils portent sur les bateaux encore à quai.
  // Avec deux bateaux seulement, la rumeur désignerait la fraude à coup sûr.
  const pouvoirs = (cfg, boats) => cfg.douane.filter(id => id !== 'rumeur' || boats > 2);
  // a et b : les deux traits pour la loupe, les deux bateaux pour la rumeur, le hasard pour l'encre.
  // Pour les quatre traits, a est le bateau visé, ou rien pour interroger tous les bateaux.
  function power(cfg, R, id, a, b) {
    if (R.powers < 1 || R.used.includes(id) || !pouvoirs(cfg, R.boats.length).includes(id)) return null;
    if (TRAITS.includes(id) && a && !auQuai(a)) return null;
    R.powers--; R.used.push(id);
    if (id === 'lettre') return lettre(R);
    if (id === 'loupe') return loupe(R, a, b);
    if (id === 'encre') return encre(R, a);
    if (id === 'rumeur') return Math.sign(contraCount(a) - contraCount(b));
    readTrait(R, TRAITS.indexOf(id), a); return true;
  }
  const lettre = R => R.boats.filter(auQuai).reduce((s, b) => s + contraCount(b), 0);
  const throwCrate = (b, i) => { b.crates[i].st = 'mer'; };
  // Pirates : chaque bateau perd la caisse choisie par le bateau du dessus, sauf si c'est sa dernière.
  const pillable = b => aboard(b).length > 1;
  // Tempête : une caisse au hasard, d'un bateau au hasard, tombe à la mer. Jamais la dernière d'un bateau.
  function tempete(R, r) {
    const L = R.boats.map((b, i) => i).filter(i => pillable(R.boats[i])); if (!L.length) return null;
    const i = pick(L, r), b = R.boats[i], j = pick(b.crates.map((c, k) => c.st === 'bord' ? k : -1).filter(k => k >= 0), r); throwCrate(b, j); return { i, j };
  }
  function pirates(R, choix) { R.boats.forEach((b, i) => { if (choix[i] != null && pillable(b)) { b.crates[choix[i]].st = 'mer'; b.crates[choix[i]].vol = true; } }); }
  // Trésor : une caisse surprise, une fois sur deux interdite, tirée de ce que personne n'a embarqué. Elle n'a pas d'étiquette.
  function tresor(cfg, R, b, r) {
    const pris = new Set(R.boats.flatMap(x => x.crates.map(c => c.g))), libre = goods(cfg).filter(g => multiple(g) || !pris.has(g));
    const bad = r() < .5, L = libre.filter(g => !GOODS[g].legal === bad);
    if (b.crates.length < b.decl.length) b.decl.splice(b.crates.length, 0, null);
    b.crates.push({ g: draw(L.length ? L : libre, r), st: 'bord', de: b.p, tresor: true });
  }
  // Mouette : une seule étiquette arrachée, sur un bateau au hasard. Le contenu reste secret, on ne sait plus ce qui était déclaré.
  function mouette(R, r) {
    const L = R.boats.map((b, i) => ({ i, A: b.crates.map((c, j) => c.st === 'bord' && b.decl[j] ? j : -1).filter(j => j >= 0) })).filter(x => x.A.length); if (!L.length) return null;
    const { i, A } = pick(L, r), j = pick(A, r); R.boats[i].decl[j] = null; return { i, j };
  }
  // Passager clandestin : il paie le bateau s'il passe sans fouille, la douane sinon. Personne ne sait où il est avant la fouille ou le bilan.
  function passager(R, r) { const i = Math.floor(r() * R.boats.length); R.boats[i].passager = (R.boats[i].passager || 0) + 1; return i; }
  // Chat : il s'installe sur un bateau, à la vue de tous. Il n'occupe pas de caisse.
  function chat(R, r) { const T = R.boats.map((b, i) => i), L = T.filter(i => !R.boats[i].chat), i = pick(L.length ? L : T, r); R.boats[i].chat = true; return i; }
  // Colis piégé : accroché à une caisse encore à bord, en secret. Il la suit partout, même après un troc.
  function piege(R, r) { const L = R.boats.flatMap(b => aboard(b)).filter(c => !c.piege); if (!L.length) return false; pick(L, r).piege = true; return true; }
  // Marée noire : une marchandise interdite se vend le double cette manche, qu'elle soit à bord ou non.
  function maree(cfg, R, r) { return R.cours = pick(goods(cfg).filter(g => !GOODS[g].legal), r); }
  const vente = (cfg, R, g) => prix(cfg, g) * (R.cours === g ? 2 : 1);
  // Chaque bateau donne une caisse au suivant. choix[i] = numéro de caisse, ou null s'il n'a plus rien.
  function troc(R, choix) {
    const given = R.boats.map((b, i) => choix[i] == null ? null : b.crates[choix[i]]);
    const n = R.boats.length;
    R.boats.forEach((b, i) => { if (choix[i] != null) b.crates[choix[i]] = null; });
    R.boats.forEach((b, i) => {
      const c = given[(i - 1 + n) % n];
      if (!c) return;
      c.troc = true;
      const hole = b.crates.indexOf(null);
      if (hole >= 0) b.crates[hole] = c; else b.crates.push(c);
    });
    R.boats.forEach(b => { b.crates = b.crates.filter(Boolean); });
  }
  const pay = (R, from, to, v) => { R.delta[from] -= v; R.delta[to] += v; };
  function openCrate(cfg, R, b, i) {
    const c = b.crates[i], bad = !GOODS[c.g].legal;
    if (c.piege && !c.vu) { pay(R, R.officer, b.p, cfg.erreur); b.piege = true; }
    c.vu = true;
    if (bad) { c.st = 'saisi'; pay(R, b.p, R.officer, cfg.amende); R.delta[R.officer] += cfg.prime; }
    return bad;
  }
  function acceptBribe(R, b, v) { b.bribe = v; b.passed = true; pay(R, b.p, R.officer, v); }
  // Ce que la fouille rapporterait à la douane
  function valeurFouille(cfg, b) {
    const f = contraCount(b);
    return f * (cfg.amende + cfg.prime) - (!f ? cfg.erreur : 0) - aboard(b).filter(c => c.piege && !c.vu).length * cfg.erreur + (b.passager || 0) * PASSAGE;
  }
  function search(cfg, R, b) {
    let found = 0; R.delta[R.officer] += (b.passager || 0) * PASSAGE;
    b.crates.forEach((c, i) => { if (c.st === 'bord' && openCrate(cfg, R, b, i)) found++; });
    if (!found) pay(R, R.officer, b.p, cfg.erreur);
    b.searched = found; R.searches--;
    return found;
  }
  function settle(cfg, R) {
    for (const b of R.boats) { b.vente = aboard(b).reduce((s, c) => s + vente(cfg, R, c.g), 0); R.delta[b.p] += b.vente + (b.searched == null ? (b.passager || 0) * PASSAGE : 0); }
    return R.delta;
  }
  const duree = (cfg, boats) => (boats * (10 + 5 * cfg.caisses) + cfg.evenements * 35 + cfg.pouvoirs * 20 + (cfg.pots ? 100 : 70) + 30) / 60;

  root.CB = { TRAITS, GOODS, LEGAL, CONTRA, PLUS, goods, declarables, prix, valeurFouille, multiple, MER, DOUANE, auQuai, power, pouvoirs, DEFAULTS, LIMITS, config, clean, pick, shuffle, count, deal, newRound, drawEvents, load, aboard, contraCount, measure, attendu, ecart, pillable, tempete, pirates, tresor, mouette, passager, chat, piege, poolMer, maree, vente, PASSAGE, readTrait, lettre, throwCrate, troc, openCrate, acceptBribe, search, settle, nbFouilles, duree };
})(typeof globalThis !== 'undefined' ? globalThis : self);
