// Un vrai d6 en 3D (CSS) : lancé sur le tapis, il roule, rebondit et s'arrête sur la face tirée.
const PIPS = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
// orientation de chaque face sur le cube, et rotation du cube pour la présenter de face
const FACE_TR = { 1: 'rotateY(0deg)', 6: 'rotateY(180deg)', 2: 'rotateY(90deg)', 5: 'rotateY(-90deg)', 3: 'rotateX(90deg)', 4: 'rotateX(-90deg)' };
const MONTRE = { 1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [-90, 0], 4: [90, 0] };

export function creerDe(hote) {
  hote.innerHTML = `<div class="tapis"><div class="ombre-de"></div><div class="vol"><div class="cube">${
    [1, 2, 3, 4, 5, 6].map(n => `<div class="fd" style="transform:${FACE_TR[n]} translateZ(var(--demi))">${
      Array.from({ length: 9 }, (_, k) => `<i class="${PIPS[n].includes(k + 1) ? 'p' : ''}"></i>`).join('')}</div>`).join('')
  }</div></div></div>`;
  const vol = hote.querySelector('.vol'), cube = hote.querySelector('.cube'), ombre = hote.querySelector('.ombre-de');
  let pose = 1;
  const repos = (v, rz = 0) => `rotateZ(${rz}deg) rotateX(-14deg) rotateY(12deg) rotateX(${MONTRE[v][0]}deg) rotateY(${MONTRE[v][1]}deg)`;
  cube.style.transform = repos(1);

  function lancer(v) {
    const larg = hote.clientWidth;
    const depart = -(larg / 2 - 34), rz = (Math.random() - .5) * 24;
    const tours = () => (2 + Math.floor(Math.random() * 3)) * 360 * (Math.random() < .5 ? -1 : 1);
    const [ax, ay] = [tours(), tours()];
    const d = 1250 + Math.random() * 300;
    // trajectoire : arrivée en cloche puis rebonds de plus en plus petits
    const xs = [depart, depart * .55, depart * .25, depart * .1, depart * .03, 0];
    const ys = [-46, 0, -24, 0, -7, 0];
    const off = [0, .32, .52, .7, .84, 1];
    vol.animate(xs.map((x, k) => ({ transform: `translate(${x}px, ${ys[k]}px)`, offset: off[k], easing: ys[k] < 0 ? 'ease-in' : 'ease-out' })), { duration: d, fill: 'forwards' });
    ombre.animate(xs.map((x, k) => ({ transform: `translate(${x}px, 0) scale(${1 + ys[k] / 110})`, opacity: .25 + ys[k] / 300, offset: off[k] })), { duration: d, fill: 'forwards' });
    const fin = repos(v, rz);
    const debut = `rotateZ(${rz}deg) rotateX(-14deg) rotateY(12deg) rotateX(${MONTRE[v][0] + ax}deg) rotateY(${MONTRE[v][1] + ay}deg)`;
    const anim = cube.animate([{ transform: debut }, { transform: fin }], { duration: d * .95, easing: 'cubic-bezier(.15,.6,.25,1)', fill: 'forwards' });
    pose = v;
    return new Promise(res => anim.finished.then(() => { cube.style.transform = fin; res(v); }));
  }
  return { lancer, get valeur() { return pose; } };
}
