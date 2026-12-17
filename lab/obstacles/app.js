/* Obstacles — moteur : écrans, effets, chrono, erreurs, scores. */
const $ = s => document.querySelector(s);
const screens = ['home', 'brief', 'play', 'debrief'];
const show = id => screens.forEach(s => $('#' + s).hidden = s !== id);

/* ---------- scores (préférence locale, facultative) ---------- */
const KEY = 'obstacles.v1';
let scores = {};
try { scores = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { scores = {}; }
const saveScores = () => { try { localStorage.setItem(KEY, JSON.stringify(scores)); } catch (e) {} };
const fmt = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/* ---------- accueil ---------- */
function renderHome() {
  const cats = [...new Set(LEVELS.map(l => l.cat))];
  $('#level-list').innerHTML = cats.map(c => `<h2 class="cat-title">${c}</h2><div class="levels">${
    LEVELS.filter(l => l.cat === c).map(l => {
      const s = scores[l.id] || {};
      const chip = (m, lab) => s[m] ? `<span class="chip done">${lab} ${fmt(s[m].t)}</span>` : `<span class="chip">${lab} —</span>`;
      return `<button class="lvl" data-id="${l.id}"><span class="lvl-name">${l.title}</span><span class="lvl-who">${l.persona}</span>
        <span class="lvl-times">${chip('bad', 'Ordinaire')}${chip('good', 'Accessible')}</span></button>`;
    }).join('')}</div>`).join('');
  document.querySelectorAll('.lvl').forEach(b => b.onclick = () => openBrief(b.dataset.id));
  show('home');
}
$('#reset-scores').onclick = () => { scores = {}; saveScores(); renderHome(); };

/* ---------- briefing ---------- */
let cur = null;
function openBrief(id) {
  cur = LEVELS.find(l => l.id === id);
  $('#brief-cat').textContent = cur.cat;
  $('#brief-title').textContent = cur.title;
  $('#brief-persona').textContent = cur.persona;
  $('#brief-how').textContent = cur.how;
  show('brief');
  $('#go-bad').focus();
}
$('#go-bad').onclick = () => start(false);
$('#go-good').onclick = () => start(true);
$('#brief-back').onclick = renderHome;

/* ---------- partie ---------- */
const stage = $('#stage');
let good = false, t0 = 0, errors = 0, timer = null, variant = null, cleanup = [], levelTimers = [];
const api = {
  notice,
  timeout: (fn, ms) => levelTimers.push(setTimeout(fn, ms)),
  interval: (fn, ms) => levelTimers.push(setInterval(fn, ms)),
};
const clearLevelTimers = () => { levelTimers.forEach(t => { clearTimeout(t); clearInterval(t); }); levelTimers = []; };

function phoneFX(level) {
  if (level.effect === 'sun') return '<div class="sun-glare"></div>';
  if (level.effect === 'crack') return `<div class="crack-layer">
    <div class="dead"></div>
    <svg class="crack" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><g>
      <path d="M78 84 L60 70 L48 66 L30 52 L18 49 L4 38"/><path d="M78 84 L74 58 L77 44 L70 26 L73 8"/>
      <path d="M78 84 L90 66 L97 60"/><path d="M78 84 L52 90 L36 99"/><path d="M78 84 L66 100"/>
      <path d="M48 66 L44 54 L46 44"/><path d="M30 52 L26 62 L14 70"/><path d="M74 58 L86 50 L100 47"/>
      <path d="M70 26 L58 22 L50 12"/><path d="M78 84 L93 88 L100 95"/></g></svg>
  </div>`;
  if (level.effect === 'gloves') return '<div class="osk" hidden></div>';
  return '';
}

function sceneHTML(level, isGood, peek = false) {
  const cls = { couleurs: 'color', dmla: 'dmla', glaucome: 'glau', cataracte: 'cata', tremblements: 'trem', clavier: 'kbd', dyslexie: 'dys', tdah: 'tdah', soleil: 'sun', fissure: 'crack', lecteur: 'sr', dyscalculie: 'dysc', gants: 'glove' }[level.id];
  if (level.phone) return `<div class="scene phone-scene ${isGood ? 'ui-good' : 'ui-bad'} lv-${cls}">
    <div class="mission"><h4>Votre mission</h4>${level.mission(isGood)}</div>
    <div class="phone">
      <div class="screen"><div class="site">
        <div class="site-head"><span class="site-logo">${level.site}</span><span style="font-size:13px">☰</span></div>
        <form class="form" novalidate ${peek ? '' : 'id="lvform"'}>${level.form(isGood)}</form>
      </div></div>
      ${peek ? '' : phoneFX(level)}
      <div class="rotate-block"><span>📱 ↻</span><p>Pour une meilleure expérience, veuillez tourner votre appareil en mode portrait.</p></div>
    </div>
  </div>`;
  return `<div class="scene ${isGood ? 'ui-good' : 'ui-bad'} lv-${cls}${level.sticky ? ' sticky-mission' : ''}" style="position:relative">
    <div class="mission"><h4>Votre mission</h4>${level.mission(isGood)}</div>
    <div class="site">
      <div class="site-head"><span class="site-logo">${level.site}</span><span style="font-size:13px">Mon compte</span></div>
      ${level.before ? level.before(isGood) : ''}
      <form class="form" novalidate ${peek ? '' : 'id="lvform"'}>${level.form(isGood)}</form>
    </div>
  </div>`;
}

function start(isGood) {
  good = isGood; errors = 0;
  clearLevelTimers();
  stage.innerHTML = sceneHTML(cur, good);
  const root = stage.querySelector('.scene');
  $('#hud-title').textContent = cur.title;
  $('#hud-mode').textContent = good ? 'Interface accessible' : 'Interface ordinaire';
  $('#hud-mode').classList.toggle('good', good);
  $('#hud-err').textContent = '0';
  // variantes (couleurs)
  const vw = $('#hud-variant-wrap'), vs = $('#hud-variant');
  if (cur.variants) {
    vs.innerHTML = cur.variants.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    vs.value = variant && cur.variants.some(x => x[0] === variant) ? variant : cur.variants[0][0];
    vw.hidden = false;
  } else vw.hidden = true;
  $('#hud-rotate').hidden = !cur.rotate;
  show('play');
  stage.scrollTop = 0;
  cur.setup && cur.setup(root, good, api);
  root.querySelector('#lvform').addEventListener('submit', onSubmit);
  applyEffect();
  t0 = performance.now();
  clearInterval(timer);
  timer = setInterval(() => $('#hud-time').textContent = fmt(performance.now() - t0), 250);
  $('#hud-time').textContent = '0:00';
  if (cur.effect === 'keyboard') notice('🖱️ La souris est désactivée : utilisez Tab', 3000);
}
$('#hud-variant').onchange = e => { variant = e.target.value; applyEffect(); };
$('#hud-rotate').onclick = () => { const ph = stage.querySelector('.phone'); ph && ph.classList.toggle('landscape'); };
$('#hud-quit').onclick = () => finish(false);

/* ---------- erreurs ---------- */
function clearErrors(root) {
  root.querySelectorAll('.is-err').forEach(x => x.classList.remove('is-err'));
  root.querySelectorAll('.err-msg, .err-summary, .bad-banner, .corner-banner, .toast').forEach(x => x.remove());
}
function onSubmit(e) {
  e.preventDefault();
  const root = stage.querySelector('.scene'), form = e.target;
  clearErrors(root);
  const errs = cur.validate(root, good);
  if (!errs.length) return finish(true);
  errors++; $('#hud-err').textContent = errors;
  const wrap = f => root.querySelector(`[data-f="${f}"]`);
  errs.forEach(er => wrap(er.f) && wrap(er.f).classList.add('is-err'));
  if (good) {
    errs.forEach(er => { const w = wrap(er.f); if (w) w.insertAdjacentHTML('beforeend', `<p class="err-msg">${er.msg}</p>`); });
    form.insertAdjacentHTML('afterbegin', `<div class="err-summary" tabindex="-1"><b>${errs.length} ${errs.length > 1 ? 'champs à corriger' : 'champ à corriger'} :</b><ul>${errs.map(er => `<li>${er.msg}</li>`).join('')}</ul></div>`);
    const sum = form.querySelector('.err-summary'); sum.focus(); sum.scrollIntoView({ block: 'center' });
    cur.onErrors && cur.onErrors(root, errs, good);
  } else if (cur.errorMode === 'banner') {
    form.insertAdjacentHTML('afterbegin', '<div class="bad-banner">Erreur de saisie.</div>');
  } else if (cur.errorMode === 'corner') {
    const first = errs[0];
    root.insertAdjacentHTML('beforeend', `<div class="corner-banner">⚠ Le formulaire n'a pas pu être envoyé.</div><div class="toast">${first.msg.replace(/ :.*/, '')}</div>`);
    const toast = root.querySelector('.toast');
    setTimeout(() => { toast.style.opacity = 0; setTimeout(() => toast.remove(), 500); }, 3500);
  }
  // errorMode 'color' : seulement la bordure rouge
}

/* ---------- fin et débrief ---------- */
function finish(success) {
  clearInterval(timer);
  clearLevelTimers();
  const t = performance.now() - t0;
  removeEffect();
  const mode = good ? 'good' : 'bad';
  scores[cur.id] = scores[cur.id] || {};
  if (success) {
    const prev = scores[cur.id][mode];
    if (!prev || t < prev.t) scores[cur.id][mode] = { t, e: errors };
    saveScores();
  }
  const last = { mode, success, t, e: errors };
  stage.innerHTML = '';
  renderDebrief(last);
}

function renderDebrief(last) {
  const s = scores[cur.id] || {};
  $('#db-cat').textContent = cur.cat;
  $('#db-title').textContent = cur.title + (last.success ? ' — mission réussie' : ' — abandon');
  const box = (m, lab) => {
    const isLast = last.mode === m;
    if (isLast && !last.success) return `<div class="score abandon">${lab}<b>Abandon après ${fmt(last.t)}</b>${last.e} erreur(s)</div>`;
    const r = isLast ? last : s[m];
    if (!r) return `<div class="score">${lab}<b>—</b>pas encore joué</div>`;
    return `<div class="score ${m === 'good' ? 'good' : ''}">${lab}${isLast ? '' : ' (meilleur)'}<b>${fmt(r.t)}</b>${r.e} erreur(s)</div>`;
  };
  let html = box('bad', 'Interface ordinaire') + box('good', 'Interface accessible');
  const b = last.mode === 'bad' && last.success ? last : s.bad, g = last.mode === 'good' && last.success ? last : s.good;
  if (b && g && b.t > g.t) html += `<div class="score"><span>Gain</span><b>${Math.round((1 - g.t / b.t) * 100)} %</b>de temps en moins</div>`;
  $('#db-scores').innerHTML = html;
  const li = arr => arr.map(([t, w]) => `<li>${t}${w ? ` <span class="wcag" title="Critère WCAG">WCAG ${w}</span>` : ''}</li>`).join('');
  $('#db-bad').innerHTML = li(cur.debrief.bad);
  $('#db-good').innerHTML = li(cur.debrief.good);
  $('#db-real').textContent = cur.debrief.real;
  const idx = LEVELS.indexOf(cur), next = LEVELS[idx + 1];
  const acts = [];
  if (last.mode === 'bad') acts.push(['Rejouer avec l\'interface accessible', 'btn btn-alt', () => start(true)]);
  else acts.push(['Rejouer l\'interface ordinaire', 'btn', () => start(false)]);
  acts.push(['Recommencer', 'btn ghost', () => start(good)]);
  if (next) acts.push([`Niveau suivant : ${next.title}`, 'btn ghost', () => openBrief(next.id)]);
  acts.push(['Accueil', 'btn ghost', renderHome]);
  $('#db-actions').innerHTML = '';
  acts.forEach(([l, c, fn]) => { const x = document.createElement('button'); x.className = c; x.textContent = l; x.onclick = fn; $('#db-actions').append(x); });
  $('#db-peek').innerHTML = sceneHTML(cur, last.mode === 'good', true);
  $('.db-peek').open = false;
  show('debrief');
  window.scrollTo(0, 0);
  $('#db-actions button').focus();
}

/* ---------- notifications ---------- */
let noticeT = null;
function notice(msg, ms = 1600) {
  const n = $('#notice'); n.textContent = msg; n.classList.add('show');
  clearTimeout(noticeT); noticeT = setTimeout(() => n.classList.remove('show'), ms);
}

/* ---------- effets ---------- */
const fx = { dmla: $('#fx-dmla'), glau: $('#fx-glau'), glare: $('#fx-glare'), catcher: $('#fx-catcher'), cursor: $('#fx-cursor') };
const docEl = document.documentElement;
let gaze = { x: innerWidth / 2, y: innerHeight / 2 };
const setGaze = (x, y) => { gaze = { x, y }; docEl.style.setProperty('--gx', x + 'px'); docEl.style.setProperty('--gy', y + 'px'); };

function on(target, ev, fn, opt) { target.addEventListener(ev, fn, opt); cleanup.push(() => target.removeEventListener(ev, fn, opt)); }

function removeEffect() {
  cleanup.forEach(f => f()); cleanup = [];
  stage.style.filter = '';
  stage.style.cursor = '';
  Object.values(fx).forEach(el => el.setAttribute('hidden', ''));
  cancelAnimationFrame(tremorRAF);
}

function applyEffect() {
  removeEffect();
  const e = cur.effect;
  if (e === 'color') stage.style.filter = `url(#cb-${$('#hud-variant').value})`;
  if (e === 'dmla' || e === 'glau') {
    setGaze(innerWidth / 2, innerHeight / 2);
    fx[e].hidden = false;
    on(window, 'mousemove', ev => setGaze(ev.clientX, ev.clientY));
    on(stage, 'focusin', ev => { const r = ev.target.getBoundingClientRect(); setGaze(r.left + Math.min(r.width / 2, 120), r.top + r.height / 2); });
  }
  if (e === 'cata') { stage.style.filter = 'blur(1.7px) contrast(.7) brightness(1.08) sepia(.45) saturate(.8)'; fx.glare.hidden = false; }
  if (e === 'tremor') startTremor();
  if (e === 'dyslexia') startDyslexia(good ? 0.35 : 1);
  if (e === 'adhd') startADHD();
  if (e === 'sr') startScreenReader();
  if (e === 'gloves') startGloves();
  if (e === 'dyscalc') startDyscalc(good ? 0.35 : 1);
  if (e === 'sun') stage.querySelector('.screen').style.filter = 'contrast(.5) brightness(1.3) saturate(.5)';
  if (e === 'crack') {
    const dead = stage.querySelector('.dead');
    const swallow = ev => { ev.preventDefault(); ev.stopPropagation(); if (ev.type === 'mousedown') notice('👆 Rien ne se passe : cette zone de l\'écran ne répond plus'); };
    ['mousedown', 'click', 'wheel'].forEach(t => on(dead, t, swallow));
  }
  if (e === 'keyboard') {
    const block = ev => { if (ev.type === 'click' && ev.detail === 0) return; ev.preventDefault(); ev.stopPropagation(); if (ev.type === 'mousedown') notice('🖱️ Souris indisponible : utilisez le clavier'); };
    ['mousedown', 'click', 'dblclick', 'contextmenu'].forEach(t => on(stage, t, block, true));
    stage.style.cursor = 'not-allowed';
  }
}

/* tremblement : pointeur décalé de 4 à 6 Hz + à-coups, clic au point tremblant */
let tremorRAF = 0;
function startTremor() {
  const real = { x: innerWidth / 2, y: innerHeight / 2 };
  let jerk = { x: 0, y: 0 }, fake = { ...real };
  fx.catcher.hidden = false; fx.cursor.removeAttribute('hidden');
  on(window, 'mousemove', ev => { real.x = ev.clientX; real.y = ev.clientY; });
  const loop = t => {
    const s = t / 1000;
    if (Math.random() < 0.012) jerk = { x: (Math.random() - .5) * 46, y: (Math.random() - .5) * 46 };
    jerk.x *= 0.9; jerk.y *= 0.9;
    const ax = 8 * Math.sin(s * 2 * Math.PI * 5.1) + 4 * Math.sin(s * 2 * Math.PI * 4.3 + 1.3);
    const ay = 7 * Math.sin(s * 2 * Math.PI * 5.6 + .7) + 4 * Math.cos(s * 2 * Math.PI * 3.9);
    fake = { x: real.x + ax + jerk.x, y: real.y + ay + jerk.y };
    fx.cursor.style.transform = `translate(${fake.x - 2}px, ${fake.y - 2}px)`;
    tremorRAF = requestAnimationFrame(loop);
  };
  tremorRAF = requestAnimationFrame(loop);
  on(fx.catcher, 'mousedown', ev => {
    ev.preventDefault();
    fx.catcher.style.pointerEvents = 'none'; fx.cursor.style.display = 'none';
    const el = document.elementFromPoint(fake.x, fake.y);
    fx.catcher.style.pointerEvents = ''; fx.cursor.style.display = '';
    if (!el || !stage.contains(el)) return;
    const ctl = el.closest('input, select, textarea, button, label, a, [tabindex]');
    if (!ctl) return;
    if (ctl.matches('input[type=text], input[type=email], input[type=tel], textarea, select')) ctl.focus();
    else { ctl.focus && ctl.focus(); ctl.click(); }
  });
  on(fx.catcher, 'wheel', ev => { stage.scrollBy(0, ev.deltaY); }, { passive: true });
  // touche parfois frappée deux fois
  on(stage, 'keydown', ev => {
    const t = ev.target;
    if (ev.key.length !== 1 || ev.ctrlKey || ev.metaKey || !t.matches('input[type=text], input[type=email]')) return;
    if (Math.random() < 0.08) {
      ev.preventDefault();
      const a = t.selectionStart, b = t.selectionEnd;
      t.setRangeText(ev.key + ev.key, a, b, 'end');
    }
  });
}

/* dyslexie (métaphore) : lettres en miroir b/d p/q et lettres voisines inversées dans les mots */
const textState = new WeakMap();
function startDyslexia(rate) {
  const mirror = { b: 'd', d: 'b', p: 'q', q: 'p' };
  const scrambleWord = w => {
    if (w.length < 4 || Math.random() > 0.1 * rate) return w;
    const a = [...w], i = 1 + Math.floor(Math.random() * (a.length - 3));
    [a[i], a[i + 1]] = [a[i + 1], a[i]];
    return a.join('');
  };
  const tick = () => {
    const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
    const nodes = []; let n;
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(n => {
      if (!n.nodeValue.trim() || n.parentElement.closest('option, script, style')) return;
      let st = textState.get(n);
      if (!st || n.nodeValue !== st.last) st = { orig: n.nodeValue };
      const out = st.orig.replace(/\p{L}+/gu, scrambleWord).replace(/[bdpq]/g, c => Math.random() < 0.07 * rate ? mirror[c] : c);
      st.last = out; textState.set(n, st); n.nodeValue = out;
    });
  };
  const id = setInterval(tick, 170);
  cleanup.push(() => clearInterval(id));
}

/* TDAH : interruptions du téléphone et des pensées, dans les deux interfaces */
function startADHD() {
  const msgs = ['📱 Maman : tu as pensé à appeler le dentiste ?', '💬 Groupe Escalade · 14 nouveaux messages', '💭 J\'ai bien éteint le four ?',
    '📦 Votre colis arrive aujourd\'hui entre 9 h et 18 h', '💭 Il faut que je réponde à Sam…', '🎧 Nouvel épisode de votre podcast',
    '💭 C\'était quoi le nom de ce film, déjà ?', '📧 3 nouveaux e-mails', '💭 Je mangerais bien quelque chose', '📱 Jules a publié une story'];
  let i = Math.floor(Math.random() * msgs.length), to;
  const box = document.createElement('div'); box.id = 'fx-notifs'; document.body.append(box);
  const pop = () => {
    const el = document.createElement('div'); el.className = 'notif'; el.textContent = msgs[i++ % msgs.length]; box.append(el);
    setTimeout(() => el.classList.add('out'), 4300); setTimeout(() => el.remove(), 4800);
  };
  const next = () => { to = setTimeout(() => { pop(); next(); }, 7000 + Math.random() * 7000); };
  to = setTimeout(() => { pop(); next(); }, 3500);
  cleanup.push(() => { clearTimeout(to); box.remove(); });
}

/* ---------- lecteur d'écran simulé ---------- */
let srMuted = false;
function srName(el) {
  if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
  const lb = el.getAttribute('aria-labelledby');
  if (lb) return lb.split(' ').map(id => document.getElementById(id)?.textContent || '').join(' ').trim();
  if (el.matches('input, select, textarea')) {
    const l = el.id && stage.querySelector(`label[for="${el.id}"]`) || el.closest('label');
    if (l) { const c = l.cloneNode(true); c.querySelectorAll('input, select, .hint').forEach(x => x.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); }
    return el.title || '';
  }
  if (el.tagName === 'IMG') return el.hasAttribute('alt') ? el.alt : (el.dataset.file || 'image');
  const img = el.querySelector('img');
  const txt = el.textContent.replace(/[^\p{L}\p{N}€'’,:.()–-]+/gu, ' ').trim();
  if (txt) return txt;
  if (img) return img.hasAttribute('alt') ? img.alt : (img.dataset.file || 'image');
  return '';
}
function srDescribe(el) {
  const name = srName(el), parts = [];
  const tag = el.tagName, type = (el.type || '').toLowerCase();
  if (tag === 'A') parts.push(name, 'lien');
  else if (tag === 'BUTTON') parts.push(name, 'bouton', el.getAttribute('aria-pressed') === 'true' ? 'enfoncé' : '');
  else if (tag === 'IMG') parts.push(name, 'image');
  else if (tag === 'SELECT') parts.push(name, 'liste déroulante', el.selectedOptions[0]?.textContent || '');
  else if (type === 'checkbox') parts.push(name, 'case à cocher', el.checked ? 'cochée' : 'non cochée');
  else if (type === 'radio') {
    const grp = [...stage.querySelectorAll(`input[name="${el.name}"]`)];
    parts.push(name, 'bouton radio', el.checked ? 'sélectionné' : 'non sélectionné', `${grp.indexOf(el) + 1} sur ${grp.length}`);
  } else if (tag === 'INPUT' || tag === 'TEXTAREA') parts.push(name, 'zone d\'édition', el.required || el.getAttribute('aria-required') === 'true' ? 'obligatoire' : '', el.value ? el.value : 'vide');
  else if (/^H\d$/.test(tag)) parts.push(name, 'titre niveau ' + tag[1]);
  else if (el.classList.contains('err-summary')) parts.push('alerte', [el.querySelector('b'), ...el.querySelectorAll('li')].map(x => x.textContent.trim()).join(' '));
  else parts.push(el.textContent.replace(/\s+/g, ' ').trim());
  if (good) { const w = el.closest('.is-err'); const m = w && w.querySelector('.err-msg'); if (m && el.matches('input, select')) parts.push('non valide', m.textContent); }
  return parts.filter(Boolean).join(', ');
}
function srSay(text) {
  const cap = $('#sr-caption .sr-lines');
  if (cap) { const p = document.createElement('p'); p.textContent = '🔊 ' + text; cap.append(p); while (cap.children.length > 3) cap.firstElementChild.remove(); }
  if (srMuted || !('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; u.rate = 1.15;
  speechSynthesis.speak(u);
}
function startScreenReader() {
  const box = document.createElement('div'); box.id = 'sr-caption';
  box.innerHTML = `<div class="sr-head"><span>Ce que dit le lecteur d'écran</span><button type="button" class="sr-mute">${srMuted ? '🔇 Voix coupée' : '🔊 Voix active'}</button></div><div class="sr-lines"></div>`;
  document.body.append(box);
  box.querySelector('.sr-mute').onclick = e => { srMuted = !srMuted; e.target.textContent = srMuted ? '🔇 Voix coupée' : '🔊 Voix active'; if (srMuted && window.speechSynthesis) speechSynthesis.cancel(); };
  cleanup.push(() => { box.remove(); window.speechSynthesis && speechSynthesis.cancel(); });
  const block = ev => { if (ev.type === 'click' && ev.detail === 0) return; ev.preventDefault(); ev.stopPropagation(); if (ev.type === 'mousedown') notice('🖱️ Vous ne voyez pas l\'écran : utilisez Tab et les flèches'); };
  ['mousedown', 'click', 'dblclick', 'contextmenu'].forEach(t => on(stage, t, block, true));
  stage.style.cursor = 'none';
  let lastGroup = null;
  on(stage, 'focusin', ev => {
    const el = ev.target, fs = el.closest('fieldset');
    let pre = '';
    if (fs !== lastGroup) { lastGroup = fs; if (fs && fs.querySelector('legend')) pre = 'groupe ' + fs.querySelector('legend').textContent.replace(/\s+/g, ' ').trim() + ', '; }
    srSay(pre + srDescribe(el));
  });
  on(stage, 'change', ev => { if (ev.target.type === 'checkbox') srSay(srDescribe(ev.target)); });
  // curseur virtuel : ↓ ↑ lisent la page élément par élément
  let vc = -1;
  const readable = () => [...stage.querySelectorAll('.site h1,.site h2,.site h3,.site .fake-h,.site .site-logo,.site p,.site li,.site legend,.site .lab,.site .day-h,.site label:not(:has(input)),.site a,.site button,.site input,.site select,.site [tabindex]:not([tabindex="-1"]),.site .bad-banner,.site .err-summary,.site img')]
    .filter(el => !el.closest('[hidden]') && !(el.matches('p, li') && el.closest('.err-summary') && !el.matches('.err-summary')) && !(el.matches('label') && el.querySelector('input')));
  on(stage, 'keydown', ev => {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    const a = document.activeElement;
    if (a && a.matches('input[type=text], input[type=email], input[type=tel], input[type=radio], select, textarea')) return;
    ev.preventDefault();
    const list = readable();
    if (a && list.includes(a)) vc = list.indexOf(a);
    vc = Math.max(0, Math.min(list.length - 1, vc + (ev.key === 'ArrowDown' ? 1 : -1)));
    const el = list[vc];
    if (el.matches('a, button, input, select, [tabindex]')) el.focus(); else { a && a.blur && a.blur(); srSay(srDescribe(el)); }
  }, true);
  srSay('Page MonPanier. Appuyez sur Tab ou sur la flèche bas pour commencer.');
}

/* ---------- gants : doigt gros et imprécis, clavier à l'écran ---------- */
const KB = {
  alpha: ['azertyuiop', 'qsdfghjklm', 'wxcvbn-\''],
  num: ['1234567890', '-/:;()€&@', '.,?!\''],
  tel: ['123', '456', '789'],
};
function startGloves() {
  const phone = stage.querySelector('.phone'), screen = phone.querySelector('.screen'), osk = phone.querySelector('.osk');
  let active = null, mode = 'alpha';
  const draw = () => {
    if (mode === 'tel') osk.innerHTML = KB.tel.map(r => `<div class="kr">${[...r].map(k => `<span class="k big" data-k="${k}">${k}</span>`).join('')}</div>`).join('') +
      `<div class="kr"><span class="k big fn" data-k="back">⌫</span><span class="k big" data-k="0">0</span><span class="k big fn" data-k="ok">OK</span></div>`;
    else osk.innerHTML = KB[mode].map(r => `<div class="kr">${[...r].map(k => `<span class="k" data-k="${k}">${k}</span>`).join('')}</div>`).join('') +
      `<div class="kr"><span class="k fn" data-k="${mode === 'alpha' ? 'num' : 'alpha'}">${mode === 'alpha' ? '123' : 'ABC'}</span><span class="k space" data-k=" ">espace</span><span class="k fn" data-k="back">⌫</span><span class="k fn" data-k="ok">OK</span></div>`;
  };
  const openKb = inp => {
    active = inp; mode = inp.type === 'tel' ? 'tel' : 'alpha'; draw();
    osk.hidden = false; phone.classList.add('kb-open');
    setTimeout(() => inp.scrollIntoView({ block: 'center' }), 0);
  };
  const closeKb = () => { osk.hidden = true; phone.classList.remove('kb-open'); active && active.blur(); active = null; };
  const press = k => {
    if (!active) return;
    if (k === 'num' || k === 'alpha') { mode = k; return draw(); }
    if (k === 'ok') return closeKb();
    if (k === 'back') active.value = active.value.slice(0, -1); else active.value += k;
    active.dispatchEvent(new Event('input', { bubbles: true }));
  };
  // doigt
  const finger = document.createElement('div'); finger.className = 'finger'; document.body.append(finger);
  cleanup.push(() => finger.remove());
  fx.catcher.hidden = false;
  on(window, 'mousemove', ev => { finger.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px)`; });
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.4;
  on(fx.catcher, 'mousedown', ev => {
    ev.preventDefault();
    if (Math.random() < 0.18) { ripple(ev.clientX, ev.clientY, true); return notice('🧤 Le gant n\'a pas été détecté', 1100); }
    const x = ev.clientX + gauss() * 20, y = ev.clientY + 8 + gauss() * 20;
    ripple(x, y);
    fx.catcher.style.pointerEvents = 'none';
    const el = document.elementFromPoint(x, y);
    fx.catcher.style.pointerEvents = '';
    if (!el || !phone.contains(el)) return;
    const key = el.closest('.k');
    if (key) return press(key.dataset.k);
    const ctl = el.closest('input, select, button, label, a');
    if (!ctl) return;
    if (ctl.matches('input[type=text], input[type=tel], input[type=email]')) { ctl.focus(); openKb(ctl); }
    else { if (active && !osk.contains(ctl)) closeKb(); ctl.click(); }
  });
  on(fx.catcher, 'wheel', ev => screen.scrollBy(0, ev.deltaY), { passive: true });
  on(document, 'keydown', ev => {
    if (!stage.contains(document.activeElement) && document.activeElement !== document.body) return;
    if (ev.key.length === 1 || ['Backspace', 'Tab', 'Enter'].includes(ev.key)) { ev.preventDefault(); notice('📱 Vous êtes sur un téléphone : utilisez le clavier de l\'écran', 1500); }
  }, true);
  function ripple(x, y, miss) {
    const r = document.createElement('div'); r.className = 'tap' + (miss ? ' miss' : ''); r.style.left = x + 'px'; r.style.top = y + 'px';
    document.body.append(r); setTimeout(() => r.remove(), 450);
  }
}

/* ---------- dyscalculie (métaphore) : chiffres inversés ou confondus ---------- */
function startDyscalc(rate) {
  const conf = { 6: '9', 9: '6', 2: '5', 5: '2', 1: '7', 7: '1', 3: '8', 8: '3' };
  const mutate = run => {
    const a = [...run];
    if (a.length > 1 && Math.random() < 0.22 * rate) { const i = Math.floor(Math.random() * (a.length - 1)); [a[i], a[i + 1]] = [a[i + 1], a[i]]; }
    return a.map(c => Math.random() < 0.05 * rate && conf[c] ? conf[c] : c).join('');
  };
  const tick = () => {
    const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
    const nodes = []; let n;
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(n => {
      if (!/\d/.test(n.nodeValue) || n.parentElement.closest('option, script, style')) return;
      let st = textState.get(n);
      if (!st || n.nodeValue !== st.last) st = { orig: n.nodeValue };
      const out = st.orig.replace(/\d+/g, mutate);
      st.last = out; textState.set(n, st); n.nodeValue = out;
    });
  };
  const id = setInterval(tick, 260);
  cleanup.push(() => clearInterval(id));
}

renderHome();
