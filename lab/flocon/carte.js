// Carte : beaucoup de petits flocons côte à côte, dessinés avec le même rendu que le grand.
import {Run} from './run.js?v=1';
import {Renderer} from './render.js?v=1';
import {humOf, appOf, difOf} from './engine.js?v=1';
const $ = id => document.getElementById(id), PX = 200;
let R, canvas, job = 0;
const cache = new Map();

export function openMap(S, choose) {
  const gel = S.mode === 'gel', grid = $('mg'), mine = ++job, todo = [];
  if (!R) { canvas = document.createElement('canvas'); canvas.width = canvas.height = PX; R = new Renderer(canvas); }
  const night = document.documentElement.dataset.theme === 'nuit' ? 1 : 0;
  grid.textContent = ''; $('map').className = gel ? '' : 'carre';
  $('mt').textContent = gel ? 'Les 32 règles' : 'Carte des formes';
  const add = (p, label, text, current) => {
    const b = document.createElement('button'), c = document.createElement('canvas'); c.width = c.height = PX;
    b.append(c); if (text) b.append(text); b.setAttribute('aria-label', label); if (current) b.setAttribute('aria-current', 'true');
    b.onclick = () => { $('map').close(); choose(p); };
    grid.append(b); todo.push({c, s: {...S, ...p}});
  };
  if (gel) {
    $('mi').textContent = 'Toutes les règles qui contiennent le 1 (sans lui, rien ne pousse). Dès que le 2 s’y ajoute, tout devient hexagone plein. La teinte indique l’âge de la glace.';
    grid.style.gridTemplateColumns = 'repeat(auto-fill,minmax(82px,1fr))';
    const now = S.rule.join('');
    for (const two of [0, 1]) for (let k = 0; k < 16; k++) {
      const rule = [0, 1, two, k & 1, k >> 1 & 1, k >> 2 & 1, k >> 3 & 1], t = [1, 2, 3, 4, 5, 6].filter(i => rule[i]).join(' ');
      add({rule}, 'Règle ' + t, t, rule.join('') === now);
    }
  } else {
    $('mi').textContent = `Chaque flocon pousse dans un air constant, avec la diffusion actuelle (${difOf(S.d).toLocaleString('fr-FR', {maximumFractionDigits: 1})}). Vers la droite, l’air est plus humide. Vers le haut, l’apport contre la glace augmente. Choisis-en un pour le faire pousser.`;
    const X = 7, Y = 6; grid.style.gridTemplateColumns = `repeat(${X},1fr)`;
    const near = (v, n) => Math.round(v * (n - 1));
    for (let y = Y - 1; y >= 0; y--) for (let x = 0; x < X; x++) {
      const p = {h: Math.round(x / (X - 1) * 100) / 100, a: y / (Y - 1), w: 0};
      add(p, `Humidité ${Math.round(humOf(p.h) * 100)}, apport ${(appOf(p.a) * 100).toLocaleString('fr-FR')}`, '', S.w === 0 && near(S.h, X) === x && near(S.a, Y) === y);
    }
  }
  $('map').showModal();
  let k = 0, run = null;
  const tick = () => {
    if (mine !== job || !$('map').open) return;
    const end = performance.now() + 12;
    while (k < todo.length && performance.now() < end) {
      const {c, s} = todo[k], key = gel ? s.rule.join('') : [s.h, s.a, s.d].join();
      run ||= cache.get(key) || new Run({...s, seed: 1}, gel ? 44 : 60);
      if (!run.work(6)) continue;
      cache.set(key, run); run.goto(run.lead.step);
      R.upload(run.view, t => run.radiusAt(t));
      R.draw({scale: PX / 2 / (run.R + 3), now: run.max, night});
      c.getContext('2d').drawImage(canvas, 0, 0); run = null; k++;
    }
    if (k < todo.length) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
$('mapx').onclick = () => $('map').close();
$('map').onclick = e => { if (e.target === $('map')) $('map').close(); };
