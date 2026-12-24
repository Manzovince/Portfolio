// Parcours : six écrans qui pilotent le même simulateur.
import {S, grow, control, stepBy, info, sync, pickRandom} from './main.js?v=2';
const $ = id => document.getElementById(id);
const simple = () => { S.mode = 'gel'; S.rule = [0, 1, 0, 0, 0, 0, 0]; };
const air = () => { S.mode = 'vapeur'; Object.assign(S, {h: .36, a: .06, d: .38, w: 0, edited: true}); };
const fine = t => t.replace(/ ([;:!?])/g, '\u00a0$1').replace(/ (\d)/g, '\u00a0$1');
const STEPS = [
  {t: 'Un grain de glace', x: ['En gelant, les molécules d’eau s’assemblent en hexagones. On découpe donc le plan en cases à six côtés.', 'Au centre, un seul grain est gelé. Chaque case a six voisines, et ne connaît qu’elles.'],
    go() { simple(); grow({play: false}); control({sel: [0, 0]}); }},
  {t: 'Une seule règle', x: ['Une case vide gèle si elle touche exactement une case gelée. Les chiffres comptent les glaces touchées ; en orange, celles qui vont geler.', 'Avance d’un pas, puis d’un autre. Entre les branches, des cases touchent 2 glaces, puis 4 : elles restent vides, et le trou demeure.'],
    go() { simple(); grow({play: false}); }, a: 'Avancer d’un pas', act: () => stepBy(1)},
  {t: 'On recommence, encore et encore', x: ['Toujours la même règle. Elle ne parle ni de branches, ni de symétrie, ni de flocon.', 'La symétrie vient de là : la règle est la même dans les six directions, donc les six côtés font la même chose au même moment.'],
    go() { simple(); grow({play: true, from: 2}); }, a: 'Revoir', act() { this.go(); }},
  {t: 'De l’eau dans l’air', x: ['Un vrai flocon se nourrit de vapeur. Chaque case contient maintenant une quantité d’eau, qu’elle partage avec ses voisines.', 'Contre la glace, elle garde tout ce qu’elle reçoit, plus un petit apport. À 100, elle gèle. Avance et regarde les chiffres monter.'],
    go() { air(); grow({play: false, from: 1}); control({vap: true}); }, a: 'Avancer de 5 pas', act: () => stepBy(5)},
  {t: 'Les pointes se servent en premier', x: ['La glace vide l’air autour d’elle : la vapeur, en teinte bleue, s’efface près du flocon.', 'Une pointe avance vers de l’air encore chargé, un creux reste à sec. La pointe pousse donc plus vite, et la moindre bosse devient une branche.'],
    go() { air(); grow({play: true, from: 5}); control({vap: true}); }, a: 'Revoir', act() { this.go(); }},
  {t: 'La météo fait le reste', x: ['En tombant, le flocon traverse un air plus ou moins humide. Les deux courbes sous l’image montrent ce qu’il a rencontré.', 'Ses six branches vivent la même météo au même moment : elles se ressemblent. Un autre flocon suit un autre chemin : il sera différent.'],
    go() { S.mode = 'vapeur'; control({vap: false}); pickRandom(); }, a: 'Un autre flocon', act: pickRandom},
];
let i = 0, kept = null;
export function startTour() { kept = {...S, rule: S.rule.slice()}; i = 0; $('tour').hidden = false; $('free').hidden = true; show(); }
function show() {
  const s = STEPS[i];
  $('tn').textContent = `${i + 1} sur ${STEPS.length}`; $('tt').textContent = s.t;
  $('tx').replaceChildren(...s.x.map(t => Object.assign(document.createElement('p'), {textContent: fine(t)})));
  $('ta').hidden = !s.a; $('ta').textContent = s.a || ''; $('tp').disabled = !i; $('tp').style.visibility = i ? '' : 'hidden';
  $('ts').textContent = i === STEPS.length - 1 ? 'À toi' : 'Suivant';
  control({vap: false}); s.go(); $('tt').focus({preventScroll: true}); scrollTo(0, 0); document.querySelector('main').scrollTop = 0;
}
function quit(restore) {
  $('tour').hidden = true; $('free').hidden = false; control({vap: false});
  if (restore) { Object.assign(S, kept); grow(); } else sync();
  $('opentour').focus({preventScroll: true});
}
$('ta').onclick = () => STEPS[i].act();
$('tp').onclick = () => { if (i) { i--; show(); } };
$('ts').onclick = () => { if (i < STEPS.length - 1) { i++; show(); } else quit(false); };
$('tq').onclick = () => quit(true);
