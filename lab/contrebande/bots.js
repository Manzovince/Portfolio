// Bots qui apprennent en jouant les uns contre les autres. Rien n'est écrit d'avance :
// ils gardent la moyenne de ce que rapporte chaque choix, et la douane retient ce que valent les indices.
(function (root) {
  const CB = root.CB, { GOODS } = CB;
  const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const OFFRES = [0, 2, 4, 6];

  function simulate(rules, opt) {
    const cfg = CB.config(rules), n = opt.joueurs || 4, r = rng(opt.seed || 1);
    const temp = opt.niveau === 'debutant' ? 2.2 : opt.niveau === 'expert' ? 0.3 : 0.9;
    const DECLS = [], D0 = CB.declarables(cfg);
    const N = cfg.caisses, PLANS = ['honnete', 'appat']; for (let i = 1; i <= N; i++) PLANS.push('c' + i);
    const zeros = n => new Array(n).fill(0);
    (function rec(g, from) { if (g.length === N) return DECLS.push({ g, n: CB.count(g) }); for (let i = from; i < D0.length; i++) rec(g.concat(D0[i]), i); })([], 0);
    const Q = new Map();
    const q = k => { let v = Q.get(k); if (!v) Q.set(k, v = { m: 0, c: 0 }); return v; };
    const learn = (k, x) => { const v = q(k); v.c++; v.m += (x - v.m) * Math.max(0.005, 1 / (v.c + 1)); };
    const choose = ks => {
      if (r() < .04) return Math.floor(r() * ks.length); // un peu de curiosité, sinon un choix malchanceux n'est jamais retenté
      // softmax : plus la température est haute, plus le bot se trompe
      let best = -1e9; const m = ks.map(k => q(k).m); for (const x of m) if (x > best) best = x;
      const w = m.map(x => Math.exp((x - best) / temp)); let s = 0; for (const x of w) s += x;
      let u = r() * s; for (let i = 0; i < w.length; i++) { u -= w[i]; if (u <= 0) return i; } return w.length - 1;
    };
    const ecart = (a, b) => { let d = 0; for (let t = 0; t < 4; t++) d += (a[t] !== b[t] ? 10 : 0) + Math.abs(a[t] - b[t]); return d; };

    function loadBoat(b, plan) {
      const k = plan[0] === 'c' ? +plan[1] : 0;
      const L = b.hand.filter(g => GOODS[g].legal), C = b.hand.filter(g => !GOODS[g].legal), libre = cfg.main === 'libre', kk = Math.min(1, k);
      const take = (src, m) => {
        if (!libre) return CB.shuffle(src, r).slice(0, m);
        const o = []; while (o.length < m) { const g = CB.pick(src, r); if (CB.multiple(g) || !o.includes(g)) o.push(g); } return o;
      };
      const opts = [];
      for (let i = 0; i < 6; i++) {
        const goods = take(C, k).concat(take(L, N - k));
        const D = bestDecl(CB.count(goods)), e = 'E' + kk + Math.min(3, D.d / 10 | 0);
        opts.push({ goods, D, keys: goods.map(g => 'O' + kk + g).concat(e) });
      }
      // Choix de la cale : ce que chaque objet et chaque écart ont rapporté jusqu'ici
      const v = opts.map(o => o.keys.reduce((s, x) => s + q(x).m, 0)), top = Math.max(...v), w = v.map(x => Math.exp((x - top) / temp));
      let u = r() * w.reduce((s, x) => s + x, 0), n = 0; if (r() < .04) n = Math.floor(r() * opts.length); else for (; n < w.length - 1; n++) { u -= w[n]; if (u <= 0) break; }
      const best = opts[n]; let decl = CB.pick(best.D.a, r);
      if (plan === 'appat') { const c = CB.count(best.goods); decl = CB.pick(DECLS.filter(D => ecart(c, D.n) > 0), r).g; }
      b.keys = best.keys; b.goods = best.goods;
      CB.load(b, CB.shuffle(best.goods, r), decl);
    }
    const memo = new Map();
    function bestDecl(c) { const k = c.join(''); let m = memo.get(k); if (!m) { const d = DECLS.map(D => ecart(c, D.n)), lo = Math.min(...d); memo.set(k, m = { d: lo, a: DECLS.filter((D, i) => d[i] === lo).map(D => D.g) }); } return m; }
    // Ce que la douane voit d'un bateau : écart avec la déclaration, caisse perdue, troc, offre.
    const seen = b => { let d = 0; for (const t in b.read) d += CB.ecart(b, t); return Math.min(3, d); };
    const lus = (b, on) => { const n = Object.keys(b.read).filter(t => b.ouiNon[t] === on).length; return n ? (on ? 'w' : 'q') + n : ''; }; // un bateau compté ne vaut pas un bateau qui a juste dit oui ou non
    const sig = (b, o) => 'v' + seen(b) + lus(b, false) + lus(b, true) + (b.read[1] === null ? 'c' : '') + (b.combo ? (b.combo.v ? 'k' : 'n') + (b.combo.off ? '!' : '') : '') + (b.rum != null ? 'r' + b.rum : '') + (b.crates.some(c => c.faux) ? 'x' : '') + (b.jet ? 'j' : '') + (b.crates.some(c => c.troc) ? 't' : '') + (b.crates.some(c => c.tresor) ? 's' : '') + (b.crates.some(c => c.vu) ? 'o' : '') + (b.balance ? 'a' + Math.min(2, b.balance) : '') + 'p' + o;
    const connu = c => c.su || (!c.troc && !c.tresor); // après le phare, tout le monde sait tout ; sinon un joueur ignore ce que contient une caisse reçue ou repêchée
    const seenC = new Map(); // signature -> combien de fois 0, 1, 2, 3 caisses interdites
    const post = s => seenC.get(s) || [1, 1, .5, .2, .1, .1];
    const note = (s, k) => { let v = seenC.get(s); if (!v) seenC.set(s, v = [1, 1, .5, .2, .1, .1]); if (v[0] + v[1] + v[2] + v[3] + v[4] + v[5] > 1500) for (let i = 0; i < 6; i++) v[i] *= .5; v[Math.min(5, k)]++; };
    const belief = s => { const v = post(s), S = v[0] + v[1] + v[2] + v[3] + v[4] + v[5]; return { p0: v[0] / S, k: (v[1] + 2 * v[2] + 3 * v[3] + 4 * v[4] + 5 * v[5]) / S }; };
    // Gain moyen d'une fouille face à cette situation, ajusté si la lettre a donné le total
    const evOf = (s, B, f) => { const v = q('F' + s); return (v.c ? v.m : 1) + (cfg.amende + cfg.prime) * B.k * (f - 1); };

    const S = { manches: 0, plans: zeros(N + 2), gainPlan: zeros(N + 2), gainB: 0, gainD: 0, nB: 0, fouille: 0, juste: 0, hasard: 0, pots: 0, potsV: 0, passeFraude: 0, fraude: 0, parties: 0, dernier: 0, marge: 0, obj: {}, pouv: {}, mer: {}, tresors: [0, 0], balance: [0, 0, 0], vise: [0, 0] };
    const warm = opt.manches * 0.4 | 0;

    function round(officer, count) {
      const R = CB.newRound(cfg, n, officer, r), trace = [];
      R.boats.forEach((b, i) => {
        CB.deal(cfg, R, b, r);
        const nC = b.hand.filter(g => !GOODS[g].legal).length, pl = choose(PLANS.slice(0, 2 + Math.min(N, nC))); b.plan = pl; trace.push([[PLANS[pl]]]); loadBoat(b, PLANS[pl]); if (count) S.plans[pl]++;
      });
      let total = null;
      for (const e of R.events) {
        if (e.type === 'tempete') { const m = CB.tempete(R, r); if (m) R.boats[m.i].jet = true; }
        else if (e.type === 'pirates') CB.pirates(R, R.boats.map(b => CB.pillable(b) ? CB.pick(b.crates.map((c, j) => c.st === 'bord' ? j : -1).filter(j => j >= 0), r) : null));
        else if (e.type === 'mouette') CB.mouette(R, r);
        else if (e.type === 'passager') CB.passager(R, r);
        else if (e.type === 'chat') CB.chat(R, r);
        else if (e.type === 'piege') CB.piege(R, r);
        else if (e.type === 'maree') CB.maree(cfg, R, r);
        else if (e.type === 'phare') { R.phare = true; R.boats.forEach(b => b.crates.forEach(c => { c.su = true; })); }
        else if (e.type === 'tresor') {
          const oui = [];
          R.boats.forEach((b, i) => { const st = 'Z' + Math.min(2, b.crates.filter(c => c.st === 'bord' && connu(c) && !GOODS[c.g].legal).length), ks = [st + ':non', st + ':oui'], c = choose(ks); if (c) oui.push([i, ks[1]]); else trace[i].push([ks[0]]); });
          if (count) S.tresors[1]++;
          if (oui.length) { const [i, k] = CB.pick(oui, r); trace[i].push([k]); CB.tresor(cfg, R, R.boats[i], r); if (count) S.tresors[0]++; }
        }
        else if (e.type === 'troc') CB.troc(R, R.boats.map((b, i) => {
          const A = b.crates.map((c, j) => c.st === 'bord' ? j : -1).filter(j => j >= 0); if (!A.length) return null;
          const bad = A.filter(j => connu(b.crates[j]) && !GOODS[b.crates[j].g].legal), ok = A.filter(j => !bad.includes(j));
          if (!bad.length || !ok.length) return CB.pick(A, r);
          const st = 'X' + bad.length + 'v' + seen(b), ks = [st + ':legal', st + ':interdit'], c = choose(ks); trace[i].push([ks[c]]);
          return CB.pick(c ? bad : ok, r);
        }));
      }
      // Après le phare, chacun peut dénoncer quelqu'un, à raison ou non. Une fois sur cinq, sa mémoire le trahit.
      if (R.phare) {
        const N0 = R.boats.map(b => b.crates.filter(c => c.st === 'bord' && !GOODS[c.g].legal).length), dit = R.boats.map((b, i) => {
          const st = 'I' + Math.min(2, N0[i]), ks = [st + ':rien', st + ':vrai', st + ':faux'], c = choose(ks); trace[i].push([ks[c]]); if (count) S.balance[c]++;
          const L = R.boats.map((x, j) => j).filter(j => j !== i), top = Math.max(...L.map(j => N0[j]));
          return !c ? null : c === 1 ? (top ? CB.pick(r() < .8 ? L.filter(j => N0[j] === top) : L, r) : null) : CB.pick(L.filter(j => N0[j] < top).length ? L.filter(j => N0[j] < top) : L, r);
        });
        dit.forEach(j => { if (j != null) R.boats[j].balance = (R.boats[j].balance || 0) + 1; });
      }
      // La douane choisit ses pouvoirs selon ce qu'ils lui ont rapporté
      const cles = [];
      while (R.powers > 0) {
        const L = CB.pouvoirs(cfg, R.boats.length).filter(id => !R.used.includes(id)); if (!L.length) break; const ks = L.map(id => 'W' + R.used.length + id), n = choose(ks), id = L[n]; cles.push(ks[n]);
        if (id === 'lettre') total = CB.power(cfg, R, id);
        else if (id === 'loupe') { const P = ['01', '02', '03', '12', '13', '23'], kp = P.map(x => 'L' + x), m = choose(kp); cles.push(kp[m]); CB.power(cfg, R, id, +P[m][0], +P[m][1]); }
        else if (id === 'encre') CB.power(cfg, R, id, r);
        else if (id === 'rumeur') { // elle porte sur les deux bateaux les plus suspects
          const [x, y] = R.boats.map(b => ({ b, v: belief(sig(b, 0)).k + r() * temp * .5 })).sort((a, b) => b.v - a.v), v = CB.power(cfg, R, id, x.b, y.b); x.b.rum = v; y.b.rum = -v;
        } else { // un bateau, le plus suspect, avec le nombre exact ; ou tous, avec oui ou non
          const km = ['M' + id + ':un', 'M' + id + ':tous'], m = choose(km); cles.push(km[m]); if (count) S.vise[m]++;
          CB.power(cfg, R, id, m ? null : R.boats.filter((b, i, T) => id !== 'odorant' || !b.chat || T.every(x => x.chat)).map(b => ({ b, v: belief(sig(b, 0)).k + r() * temp * .5 })).sort((a, b) => b.v - a.v)[0].b);
        }
      }
      // Le quai
      const offers = R.boats.map((b, i) => {
        if (!cfg.pots) return 0;
        const st = 'P' + Math.min(2, b.crates.filter(c => c.st === 'bord' && connu(c) && !GOODS[c.g].legal).length) + (R.cours && b.crates.some(c => c.st === 'bord' && connu(c) && c.g === R.cours) ? 'm' : '') + sig(b, ''), ks = OFFRES.map(o => st + ':' + o), c = choose(ks);
        trace[i].push([ks[c]]); return c;
      });
      const sigs = R.boats.map((b, i) => sig(b, offers[i])), real = R.boats.map(b => CB.contraCount(b)), gainF = R.boats.map(b => CB.valeurFouille(cfg, b));
      const B = sigs.map(belief); let f = 1;
      if (total != null) { const s = B.reduce((a, x) => a + x.k, 0); f = Math.min(2.5, total / Math.max(.2, s)); }
      const ev = B.map((x, i) => evOf(sigs[i], x, f) + (r() - .5) * temp * 2);
      const order = ev.map((v, i) => i).sort((a, b) => ev[b] - ev[a]);
      // Accepter une offre si elle vaut mieux que ce que la fouille rapporterait en plus de la meilleure alternative
      for (const i of order.slice().reverse()) {
        const o = OFFRES[offers[i]]; if (!o) continue;
        const rank = order.filter(j => !R.boats[j].passed).indexOf(i);
        const alt = order.filter(j => j !== i && !R.boats[j].passed)[R.searches - 1];
        const loss = rank < R.searches ? Math.max(0, ev[i]) - Math.max(0, alt == null ? 0 : ev[alt]) : 0;
        if (o >= loss) { CB.acceptBribe(R, R.boats[i], o); if (count) { S.pots++; S.potsV += o; } }
      }
      for (const i of order) { if (!R.searches) break; const b = R.boats[i]; if (b.passed || ev[i] <= 0 || !CB.aboard(b).length) continue; 
        // Référence : une fouille au hasard parmi les bateaux encore à quai
        const quai = R.boats.map((x, j) => j).filter(j => !R.boats[j].passed && R.boats[j].searched == null && CB.aboard(R.boats[j]).length);
        const base = quai.filter(j => CB.contraCount(R.boats[j]) > 0).length / quai.length, hit = CB.search(cfg, R, b); if (count) { S.hasard += base; S.fouille++; if (hit) S.juste++; } }
      const d = CB.settle(cfg, R);
      for (const k of cles) learn(k, d[officer]);
      R.boats.forEach((b, i) => { for (const [k] of trace[i]) learn(k, d[b.p]); note(sigs[i], real[i]); learn('F' + sigs[i], gainF[i]); if (offers[i]) learn('F' + sig(b, 0), gainF[i]);
        const plus = d[b.p] - q(PLANS[b.plan]).m; for (const k of b.keys) { const x = q(k); x.c++; x.m += (plus / b.keys.length - x.m) * Math.max(.003, 1 / (x.c + 20)); } if (offers[i]) note(sig(b, 0), real[i]); });
      if (count) {
        S.manches++; S.gainD += d[officer];
        for (const t of new Set(R.events.map(e => e.type))) { const o = S.mer[t] || (S.mer[t] = { n: 0, gB: 0, gD: 0, f: 0, j: 0 }); o.n++; o.gB += (d.reduce((a, x) => a + x, 0) - d[officer]) / R.boats.length; o.gD += d[officer]; for (const b of R.boats) if (b.searched != null) { o.f++; if (b.searched) o.j++; } }
        for (const id of R.used) { const o = S.pouv[id] || (S.pouv[id] = { n: 0, gain: 0 }); o.n++; o.gain += d[officer]; }
        R.boats.forEach((b, i) => { S.nB++; S.gainB += d[b.p]; S.gainPlan[b.plan] += d[b.p];
          for (const g of new Set(b.hand)) { const o = S.obj[g] || (S.obj[g] = { vu: 0, pris: 0, gain: 0 }); o.vu++; if (b.goods.includes(g)) { o.pris++; o.gain += d[b.p]; } } if (real[i]) { S.fraude++; if (!b.searched) S.passeFraude++; } });
      }
      return d;
    }
    for (let i = 0; i < warm; i++) round(i % n, false);
    const tours = opt.tours || (n === 3 ? 2 : 1), games = Math.ceil((opt.manches - warm) / (n * tours));
    for (let g = 0; g < games; g++) {
      const s = new Array(n).fill(0); let lead = -1;
      for (let i = 0; i < n * tours; i++) { if (i === n * tours - 1) lead = s.indexOf(Math.max(...s)); round(i % n, true).forEach((x, j) => s[j] += x); }
      const o = s.slice().sort((a, b) => b - a); S.parties++; S.marge += o[0] - o[1]; if (s[lead] < o[0]) S.dernier++;
    }
    const P = S.plans.map(x => x / S.nB);
    const out = {
      plans: P, gainPlan: S.gainPlan.map((x, i) => S.plans[i] ? x / S.plans[i] : null),
      fraudeurs: P.slice(2).reduce((s, x) => s + x, 0), juste: S.fouille ? S.juste / S.fouille : 0, hasard: S.fouille ? S.hasard / S.fouille : 0,
      fouilles: S.fouille / S.manches, passe: S.fraude ? S.passeFraude / S.fraude : 0, pots: S.pots / S.nB, potMoyen: S.pots ? S.potsV / S.pots : 0,
      gainB: S.gainB / S.nB, gainD: S.gainD / S.manches,
      dernier: S.dernier / S.parties, marge: S.marge / S.parties, duree: CB.duree(cfg, n - 1) * n * tours, manches: S.manches,
    };
    out.mer = cfg.mer.map(id => { const o = S.mer[id]; return o ? { id, freq: o.n / S.manches, gB: o.gB / o.n, gD: o.gD / o.n, juste: o.f ? o.j / o.f : null } : { id, freq: 0, gB: null, gD: null, juste: null }; });
    const Bl = S.balance.reduce((a, x) => a + x, 0); out.balance = Bl ? S.balance.map(x => x / Bl) : null;
    out.vise = S.vise[0] + S.vise[1] ? S.vise[0] / (S.vise[0] + S.vise[1]) : null; // part des pouvoirs de comptage tournés vers un seul bateau
    out.tresor = S.tresors[1] ? S.tresors[0] / S.tresors[1] : null;
    out.pouvoirs = cfg.douane.map(id => { const o = S.pouv[id] || { n: 0, gain: 0 }; return { id, pris: o.n / S.manches, gain: o.n ? o.gain / o.n : null }; });
    out.objets = CB.goods(cfg).map(g => { const o = S.obj[g] || { vu: 0, pris: 0, gain: 0 }; return { g, pris: o.vu ? o.pris / o.vu : 0, gain: o.pris ? o.gain / o.pris : null }; });
    out.flair = out.juste - out.hasard;
    out.checks = verdict(out, cfg); out.score = out.checks.reduce((s, c) => s + c.note, 0) / out.checks.length;
    return out;
  }
  // Fourchettes visées : des choix de conception, pas des vérités.
  const band = (x, a, b, soft) => x >= a && x <= b ? 1 : Math.max(0, 1 - (x < a ? a - x : x - b) / soft);
  function verdict(o) {
    const H = -o.plans.reduce((s, p) => s + (p > 0 ? p * Math.log(p) : 0), 0) / Math.log(o.plans.length);
    return [
      { id: 'fraude', nom: 'Fraudeurs', but: '40 à 75 %', v: o.fraudeurs, note: band(o.fraudeurs, .4, .75, .3) },
      { id: 'juste', nom: 'Fouilles justes', but: '55 à 85 %', v: o.juste, note: band(o.juste, .55, .85, .25) },
      { id: 'flair', nom: 'Apport des pouvoirs', but: '+10 à +35 pts', v: o.flair, note: band(o.flair, .1, .35, .12) },
      { id: 'variete', nom: 'Variété des choix', but: 'plus de 70 %', v: H, note: band(H, .7, 1, .35) },
      { id: 'dernier', nom: 'Renversement final', but: '25 à 55 %', v: o.dernier, note: band(o.dernier, .25, .55, .2) },
      { id: 'douane', nom: 'Douane / bateau', but: '0,6 à 1,5', v: o.gainB > 0 ? o.gainD / o.gainB : 9, note: band(o.gainB > 0 ? o.gainD / o.gainB : 9, .6, 1.5, .6) },
    ];
  }
  const PRESETS = [
    { id: 'reco', nom: 'Recommandé', txt: '2 événements en mer, 2 pouvoirs pour la douane.', c: {} },
    { id: 'base', nom: 'Sans objets en plus', txt: 'Seulement les 8 marchandises de base.', c: { objets: [] } },
    { id: 'calme', nom: 'Mer calme', txt: 'Aucun événement en mer, 2 pouvoirs pour la douane.', c: { evenements: 0 } },
    { id: 'discrete', nom: 'Douane discrète', txt: '2 événements en mer, 1 seul pouvoir.', c: { pouvoirs: 1 } },
    { id: 'zelee', nom: 'Douane zélée', txt: '2 événements en mer, 3 pouvoirs.', c: { pouvoirs: 3 } },
    { id: 'classique', nom: 'Bluff pur', txt: 'Ni événement ni pouvoir, tout à la parole.', c: { evenements: 0, pouvoirs: 0 } },
    { id: 'incorruptible', nom: 'Incorruptible', txt: 'Sans pots-de-vin.', c: { pots: false } },
    { id: 'libre', nom: 'Marché libre', txt: 'On charge ce qu’on veut, sans pioche.', c: { main: 'libre' } },
  ];
  root.CBots = { simulate, PRESETS };
})(typeof globalThis !== 'undefined' ? globalThis : self);
