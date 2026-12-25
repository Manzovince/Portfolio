// Chocs synthétisés : la matière du dé donne le timbre, la table l'étouffe ou le fait sonner.
let A = null, sortie, bruit, dernier = 0;
export const son = { actif: true };
export function reveille() {
  if (!A) {
    try { A = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const c = A.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 6; sortie = A.createGain(); sortie.gain.value = .8; sortie.connect(c); c.connect(A.destination);
    bruit = A.createBuffer(1, A.sampleRate * .5, A.sampleRate); const d = bruit.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (A.state !== 'running') A.resume();
}
// [fréquences], durée, part de bruit, fréquence du bruit
const DE = { resine: [[2100, 3650, 5200], .035, .7, 3800], bois: [[720, 1310, 2050], .045, .5, 1700], os: [[1500, 2700, 4100], .03, .6, 2800], metal: [[1870, 3120, 4730, 7010], .5, .25, 6000], pierre: [[1150, 2480, 3900], .04, .75, 2400], pixel: 'pixel', papier: [[420], .03, .9, 2600], neon: 'neon', sucre: [[2600], .018, 1, 5200], glace: [[2900, 4600, 6900], .09, .4, 6500], mou: [[210, 330], .05, .5, 700], gelee: 'gelee', laine: [[140], .04, .35, 500] };
// coupe-haut, résonance propre [f, durée, gain], bruit de surface [f, durée, gain]
const TA = { feutre: [2300, [115, .05, .5], null], bois: [9000, [190, .08, .9], null], pierre: [16000, [420, .03, .3], null], papier: [5200, [160, .04, .5], [3200, .03, .25]], neon: [9000, [90, .16, .5], null], herbe: [2600, [110, .05, .4], [2800, .05, .3]], sable: [900, [90, .05, .4], [2400, .09, .6]], neige: [700, [80, .05, .3], [1500, .11, .5]], eau: [1500, null, [900, .16, .5]] };
const osc = (t, f, d, g, type = 'sine', f2) => { const o = A.createOscillator(), v = A.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.0004, t + d); o.connect(v); o.start(t); o.stop(t + d + .02); return v; };
const souffle = (t, f, d, g, q = 1) => { const s = A.createBufferSource(), b = A.createBiquadFilter(), v = A.createGain(); s.buffer = bruit; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.0004, t + d); s.connect(b); b.connect(v); s.start(t, Math.random() * .3); s.stop(t + d + .02); return v; };
export function choc(de, table, force, taille, entreDes) {
  if (!A || !son.actif || A.state !== 'running') return;
  const t = A.currentTime; if (t - dernier < .012) return; dernier = t;
  const g = Math.min(1, force / 190) ** 1.4 * .5, p = (.92 + Math.random() * .16) / Math.pow(Math.max(.5, taille), .5), T = TA[table] || TA.bois, D = DE[de] || DE.resine;
  if (g < .004) return;
  const lp = A.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = entreDes ? 14000 : T[0] * (.6 + .6 * Math.min(1, force / 160)); lp.connect(sortie);
  if (D === 'pixel') osc(t, 620 * p + force * 2, .05, g * .4, 'square', 240 * p).connect(lp);
  else if (D === 'neon') { osc(t, [440, 523, 659, 784, 988][Math.random() * 5 | 0], .22, g * .4, 'triangle').connect(sortie); }
  else if (D === 'gelee') osc(t, 170 * p, .13, g * .9, 'sine', 420 * p).connect(sortie);
  else { D[0].forEach((f, i) => osc(t, f * p * (1 + (Math.random() - .5) * .03), D[1] * (1 - i * .15), g * .42 / (i + 1)).connect(lp)); souffle(t, D[3] * p, .018, g * D[2] * 1.3, .8).connect(lp); }
  if (!entreDes) { if (T[1]) osc(t, T[1][0] * p, T[1][1], g * T[1][2], 'sine', T[1][0] * p * .7).connect(sortie); if (T[2]) souffle(t, T[2][0], T[2][1] * (.7 + force / 200), g * T[2][2], .6).connect(sortie); if (table === 'eau') osc(t, 520 * p, .09, g * .5, 'sine', 1150 * p).connect(sortie); }
}
export const tic = (haut = 1) => { if (A && son.actif && A.state === 'running') osc(A.currentTime, 900 * haut, .04, .08, 'triangle').connect(sortie); };
