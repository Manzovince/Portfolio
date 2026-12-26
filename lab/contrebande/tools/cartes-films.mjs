// Version cartes + films : le deck d'objets et le simulateur. node tools/cartes-films.mjs [joueurs] [caisses]
// Les pages superposition.html et aides.html lisent OBJETS d'ici : changer une valeur ici, puis relancer les deux scripts PDF.
export const OBJETS = [ // nom, exemplaires, points, spécificités (lourd, odorant, bruyant, fragile), interdit
  ['Sel', 2, 1, '1000'], ['Fromage', 2, 1, '0100'], ['Poules', 2, 1, '0010'], ['Vaisselle', 2, 2, '0001'], ['Œufs', 2, 2, '0001'], ['Café', 2, 2, '0100'], ['Tambour', 2, 2, '0010'],
  ['Plumes', 1, 1, '0000'], ['Cloche', 1, 2, '1010'], ['Huîtres', 1, 2, '1100'], ['Chèvre', 1, 2, '0110'], ['Vache', 1, 2, '1110'], ['Miroir', 1, 3, '1001'], ['Parfum', 1, 3, '0101'], ['Horloge', 1, 3, '0011'], ['Piano', 1, 3, '1011'],
  ['Tabac', 1, 4, '0100', 1], ['Canon', 1, 4, '1000', 1], ['Pétards', 1, 4, '0010', 1], ['Faux papiers', 1, 3, '0000', 1], ['Or', 1, 5, '1010', 1], ['Perroquets', 1, 5, '0110', 1], ['Poudre', 1, 5, '1100', 1],
  ['Vase ancien', 1, 5, '0001', 1], ['Statue', 1, 6, '1001', 1], ['Rhum', 1, 6, '0101', 1], ['Boîte à musique', 1, 6, '0011', 1], ['Éléphanteau', 1, 7, '1110', 1], ['Alambic', 1, 7, '1101', 1],
];
// Dessin de chaque objet (icons.js) : ceux de l'app par leur nom, les autres ici
export const DESSINS = { 'Œufs': 'oeufs', 'Huîtres': 'huitres', 'Chèvre': 'chevre', 'Horloge': 'horloge', 'Canon': 'canon', 'Pétards': 'petards', 'Faux papiers': 'papiers', 'Vase ancien': 'vase', 'Alambic': 'alambic' };
export const FILMS = [['Pesée', [0]], ['Chien', [1]], ['Grand silence', [2]], ['Toc toc', [3]], ['Cale', [0, 1]], ['Vacarme', [0, 2]], ['Grue', [0, 3]], ['Flair', [1, 2]], ['Bouchon', [1, 3]], ['Grelot', [2, 3]], ['Houle', [3], 'casse'], ['Taxe au poids', [0], 'casse'], ['Quarantaine', [1], 'casse'], ['Tapage', [2], 'casse'], ['Scanner', [], 'scanner'], ['Scanner bis', [], 'scanner'], ['Scanner en panne', [], 'scanner'], ['Pari ✓', [], 'pari'], ['Pari ✗', [], 'pari'], ['Double', [], 'double'], ['Quitte', [], 'double']];
// Deck Interrogatoire, en papier : la douane en pioche 2 et en garde 1, entre les annonces et les films. Les réponses sont toujours vraies.
export const INTERROGATOIRE = ['Ligne de flottaison', 'Vent du large', 'Silence à bord', 'Mer agitée', 'Lettre anonyme', 'Estimation', 'Fouille renforcée'];
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export function simuler(n, caisses, { bonus = 0, films = 1, inter = true, sans = [], contre = 'non', parties = 4000, seed = 1 } = {}) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)], mel = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const O = OBJETS.map(([nom, q, v, t, f], i) => ({ i, nom, q, v: v + (f ? bonus : 0), t: [...t].map(Number), f: !!f })), N = O.length, LEG = O.filter(o => !o.f);
  const Q = new Map(), q = k => Q.get(k) || Q.set(k, { m: 2, c: 0 }).get(k), learn = (k, x) => { const e = q(k); e.c++; e.m += (x - e.m) * Math.max(.004, 1 / (e.c + 3)); };
  const choose = (ks, T = .15) => { if (r() < .03) return pick(ks); const m = ks.map(k => q(k).m), b = Math.max(...m), w = m.map(x => Math.exp((x - b) / T)); let u = r() * w.reduce((a, x) => a + x, 0); for (let i = 0; i < w.length; i++) if ((u -= w[i]) <= 0) return ks[i]; return ks.at(-1); };
  const vu = O.map(() => Float64Array.from(O, o => o.f ? .15 : 0)); LEG.forEach(o => { vu[o.i][o.i] = 2; }); // ce que la douane a appris : que cache vraiment chaque annonce ?
  const mens = LEG.length && O.map(o => LEG.map(x => [x, x.q * Math.exp(-1.2 * x.t.reduce((s, t, i) => s + Math.abs(t - o.t[i]), 0))])), tirage = l => { let u = r() * l.reduce((s, x) => s + x[1], 0); for (const [x, w] of l) if ((u -= w) <= 0) return x; return l.at(-1)[0]; };
  const norme = d => { const s = d.reduce((a, x) => a + x, 0) || 1; return d.map(x => x / s); };
  const S = { c: 0, f: 0, sais: 0, fou: 0, just: 0, gl: 0, gi: 0, m: 0, gd: 0, gb: 0, use: FILMS.map(() => 0), offre: 0, acc: 0, court: 0, obj: O.map(() => [0, 0, 0]), ecart: 0, p: 0, inter: INTERROGATOIRE.map(() => 0), force: [0, 0], has: 0, det: 0 };
  for (let p = 0; p < parties; p++) {
    const ok = p > parties * .4; let D = mel(O.flatMap(o => Array(o.q).fill(o))); const pts = Array(n).fill(0);
    for (let of = 0; of < n; of++) {
      const K = [], g = Array(n).fill(0), tr = []; let court = false;
      for (let k = 1; k < n; k++) {
        const j = (of + k) % n, M = D.splice(0, 4); if (M.length < caisses) { court = true; continue; } if (M.length < 4) court = true;
        const F = M.filter(o => o.f).sort((a, b) => b.v - a.v), L = M.filter(o => !o.f).sort((a, b) => b.v - a.v), ks = [];
        for (let i = Math.max(0, caisses - L.length); i <= Math.min(caisses, F.length); i++) { const pris = [...F.slice(0, i), ...L.slice(0, caisses - i)]; ks.push([`P${i}|${F.slice(0, caisses).map(o => o.v)}|${L.slice(0, caisses).map(o => o.v)}`, pris]); }
        const c = choose(ks.map(x => x[0])), pris = ks.find(x => x[0] === c)[1]; tr.push([c, j]); M.filter(o => !pris.includes(o)).forEach(o => D.push(o));
        pris.forEach(o => K.push({ j, o, v: o.v, dit: o.f ? tirage(mens[o.i]) : o, la: true }));
      }
      if (court && ok) S.court++; mel(D);
      for (const k of K) { k.d = norme([...vu[k.dit.i]]); const l = vu[k.dit.i]; for (let i = 0; i < N; i++) l[i] *= .997; l[k.o.i]++; }
      const E = d => d.reduce((s, x, i) => s + (O[i].f ? x * O[i].v : 0), 0), V = d => d.reduce((s, x, i) => s + x * O[i].v, 0), rel = 1 / (n - 1);
      // valeur d'un film sur une caisse : ce que la fouille rapportera en plus, et ce que l'effet fait perdre aux autres
      const lecture = (d, lu) => d.map((x, i) => x * (O[i].f === !!lu ? 2 / 3 : 1 / 3)), Ek = k => (k.m || 1) * E(k.d); // un scanner sur trois ment
      const issue = (f, k) => { const [, z, eff] = FILMS[f], nb = o => z.reduce((s, t) => s + o.t[t], 0), out = []; if (eff === 'pari') return [[.5, 0, V(k.d) * (1 + rel)], [.5, 0, 0]]; if (eff === 'double') return [[.5, 2 * E(k.d), -V(k.d) * rel], [.5, 0, V(k.d) * rel]]; if (eff === 'scanner') return [0, 1].map(lu => { const d = lecture(k.d, lu), p = d.reduce((s, x) => s + x, 0); return [p, E(norme(d)), 0]; }); for (let a = 0; a <= z.length; a++) { const d = k.d.map((x, i) => nb(O[i]) === a ? x : 0), s = d.reduce((u, x) => u + x, 0); if (s < 1e-6) continue; const e = norme(d);
        if (!eff || !a) out.push([s, E(e), 0]); else out.push([s, 0, V(e) * rel]); } return out; };
      if (inter && K.length) {
        const c = choose(mel(INTERROGATOIRE.map((_, i) => i).filter(i => i < 6 || caisses > 1)).slice(0, 2).map(i => 'I' + i)), q = +c[1]; tr.push([c, of]); if (ok) S.inter[q]++;
        const js = [...new Set(K.map(k => k.j))], j = js.map(j => [j, K.filter(k => k.j === j).reduce((s, k) => s + E(k.d), 0) + r() * .3]).sort((a, b) => b[1] - a[1])[0][0], L = K.filter(k => k.j === j);
        const garde = poids => { if (L.length === 1) { L[0].d = norme(L[0].d.map((x, i) => x * poids(O[i]) + 1e-9)); return; } const [a, b] = L, A = O.map(() => 1e-9), B = O.map(() => 1e-9); O.forEach((x, i) => O.forEach((y, m) => { const p = a.d[i] * b.d[m] * poids(x, y); A[i] += p; B[m] += p; })); a.d = norme(A); b.d = norme(B); };
        if (q < 4) { const n = L.reduce((s, k) => s + k.o.t[q], 0); garde((x, y) => +(x.t[q] + (y ? y.t[q] : 0) === n)); }
        else if (q === 5) { const g5 = L.reduce((s, k) => s + k.o.v, 0) > 5; garde((x, y) => +(x.v + (y ? y.v : 0) > 5 === g5)); }
        else if (q === 4) { // total des interdits de tous les bateaux
          const T = K.filter(k => k.o.f).length, p = K.map(k => k.d.reduce((s, x, i) => s + (O[i].f ? x : 0), 0)), loi = l => l.reduce((d, x) => { const e = Array(d.length + 1).fill(0); d.forEach((y, i) => { e[i] += y * (1 - x); e[i + 1] += y * x; }); return e; }, [1]);
          const post = p.map((x, m) => { const l = loi(p.filter((_, i) => i !== m)), a = x * (l[T - 1] || 0), b = (1 - x) * (l[T] || 0); return (a + 1e-9) / (a + b + 2e-9); }); K.forEach((k, m) => { k.d = norme(k.d.map((x, i) => x * (O[i].f ? post[m] / (p[m] + 1e-9) : (1 - post[m]) / (1 - p[m] + 1e-9)))); });
        } else { // le joueur choisit : un objet légal s'il en a un, sinon le moins cher
          const m = L.length < 2 ? L[0] : L.slice().sort((a, b) => a.o.f - b.o.f || (a.o.f ? a.v - b.v : r() - .5))[0], w = L.find(k => k !== m); if (ok) S.force[+m.o.f]++;
          if (w) w.d = norme(w.d.map((x, i) => x * (m.o.f ? (O[i].f && O[i].v >= m.v ? 1 : 0) : O[i].f ? 1 : .5) + 1e-9)); m.d = m.d.map(() => 0); m.vu = true;
          if (m.o.f) { g[of] += m.v; m.la = false; m.pris = true; }
        }
      }
      const main = mel(FILMS.map((_, i) => i).filter(i => !sans.includes(i))).slice(0, 4), util = (f, k) => { const reste = Math.max(0, ...K.filter(x => x !== k && x.la).map(Ek)); return issue(f, k).reduce((s, [p, e, x]) => s + p * (Math.max(reste, e) * (1 + rel) + x), 0); };
      const hasard = Math.max(0, ...K.map(k => E(k.d)));
      for (let u = 0; u < films; u++) {
        let best = null; for (const f of main) for (const k of K) if (k.la && !k.vu) { const x = util(f, k) + r() * .25; if (!best || x > best[0]) best = [x, f, k]; } if (!best) break;
        const [, f, k] = best, [, z, eff] = FILMS[f], nb = o => z.reduce((s, t) => s + o.t[t], 0), a = nb(k.o); main.splice(main.indexOf(f), 1); k.vu = true; if (ok) S.use[f]++;
        if (eff === 'pari') { k.la = false; if (FILMS[f][0] === 'Pari ✓') { g[of] += k.v; k.pris = true; } else k.sauf = true; continue; }
        if (eff === 'scanner') { k.d = norme(lecture(k.d, k.o.f !== (FILMS[f][0] === 'Scanner en panne'))); continue; }
        if (eff === 'double') { if (FILMS[f][0] === 'Double') { k.m = 2; k.v *= 2; } else { k.v = 0; k.d = k.d.map(() => 0); } continue; }
        k.d = norme(k.d.map((x, i) => nb(O[i]) === a ? x + 1e-9 : 0)); if (!eff || !a) continue;
        k.v = 0; k.d = k.d.map(() => 0); // objet défaussé
      }
      const cib = K.filter(k => k.la).sort((a, b) => Ek(b) - Ek(a) + (r() - .5) * .1)[0]; let vise = cib;
      if (cib && Ek(cib) > .05) {
        const autre = K.find(k => k !== cib && k.j === cib.j && k.la); let fini = false;
        if (autre && contre !== 'non') { // contester : offrir l'autre caisse ; la douane prend l'offre (elle la garde quoi qu'il y ait) ou ouvre quand même
          const kk = `C${+cib.o.f}|${cib.v}|${autre.v}|`, c = choose([kk + 'offre', kk + 'non']); tr.push([c, cib.j]);
          if (c.endsWith('offre')) { const e = `A${Math.round(Ek(cib))}|${Math.round((autre.m || 1) * V(autre.d))}|`, a = choose([e + 'oui', e + 'non']); if (ok) S.offre++; if (a.endsWith('oui')) { g[of] += autre.v; autre.la = false; fini = true; if (ok) S.acc++; learn(a, autre.v); } else { const amende = contre === 'amende' && !cib.o.f ? 2 : 0; g[of] -= amende; g[cib.j] += amende; learn(a, (cib.o.f ? cib.v : 0) - amende); } } }
        if (!fini) { if (ok) { S.fou++; S.just += cib.o.f; S.has += K.filter(k => k.o.f).length / K.length; } if (cib.o.f) { g[of] += cib.v; cib.la = false; cib.pris = true; } }
      }
      for (const k of K) if (k.la || k.sauf) g[k.j] += k.v; else if (!k.pris) D.push(k.o);
      tr.forEach(([k, j]) => learn(k, g[j]));
      if (ok) { S.m++; S.gd += g[of]; S.gb += (g.reduce((a, x) => a + x, 0) - g[of]) / (n - 1); for (const k of K) { S.c++; const x = k.la || k.sauf ? k.v : 0, a = S.obj[k.o.i]; a[0]++; a[1] += x; a[2] += !!k.pris; if (k.o.f) { S.f++; S.gi += x; } else S.gl += x; } }
      g.forEach((x, i) => { pts[i] += x; });
      D = D.concat([]); mel(D);
    }
    if (ok) { S.p++; const w = pts.slice().sort((a, b) => b - a); S.ecart += w[0] - w[1]; }
  }
  const nu = S.use.reduce((a, x) => a + x, 0) || 1, A = x => Math.round(x * 10) / 10;
  return { fraude: A(100 * S.f / S.c), gainLegal: A(S.gl / (S.c - S.f)), gainInterdit: A(S.gi / S.f), fouilleJuste: A(100 * S.just / S.fou), auHasard: A(100 * S.has / S.fou), douane: A(S.gd / S.m), bateau: A(S.gb / S.m), offre: A(100 * S.offre / S.m), acceptee: A(100 * S.acc / (S.offre || 1)), manque: A(100 * S.court / S.m), ecart: A(S.ecart / S.p), inter: S.inter.map(x => A(100 * x / S.m)), force: A(100 * S.force[1] / (S.force[0] + S.force[1] || 1)), films: S.use.map(x => A(100 * x / nu)), objets: S.obj.map(([c, g, s]) => [A(100 * c / S.c), A(g / c)]) };
}
if (typeof process !== 'undefined' && process.argv[1]?.endsWith('cartes-films.mjs')) {
  const n = +process.argv[2] || 3, c = +process.argv[3] || 1, x = simuler(n, c, { parties: c === 1 ? 6000 : 3000, contre: 'oui' }), { films, objets, inter, ...R } = x;
  console.log(n, 'joueurs,', c, 'caisse(s)', JSON.stringify(R)); console.log(FILMS.map((f, i) => f[0] + ' ' + films[i] + ' %').join(', ')); console.log(INTERROGATOIRE.map((f, i) => f + ' ' + inter[i] + ' %').join(', ')); console.log(OBJETS.map((o, i) => `${o[0]} ${objets[i].join('% → ')}`).join(', '));
}
