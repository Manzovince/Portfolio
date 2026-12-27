import { HORIZONS, COLS, iso, periodOf, isLate, isDoneNow, dayLabel, plannedLabel, horizonMeta, newTask, linksIn, migrate } from './model.js?v=20261227a';

const KEY = 'horizon.v2', OLD_KEY = 'horizon-tasks', UI_KEY = 'horizon-ui', THEME_KEY = 'horizon-theme';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const icon = (name) => `<i class="icon ${name}" aria-hidden="true"></i>`;
const plural = (n, one, many = one + 's') => `${n} ${n > 1 ? many : one}`;
const today = () => new Date();

/* ---------- Données ---------- */
function read(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
function load() {
  const saved = read(KEY);
  if (Array.isArray(saved)) return saved;
  // Première visite depuis l'ancien Horizon : on reprend ses tâches, sans toucher à sa sauvegarde
  const old = migrate(read(OLD_KEY), today());
  if (old.length) localStorage.setItem(KEY, JSON.stringify(old));
  return old;
}
let tasks = [];
try { tasks = load(); } catch { /* stockage bloqué : la page marche, sans rien garder */ }
let warned = false;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(tasks)); warned = false; }
  catch {
    if (!warned) Socle.toast({ title: 'Enregistrement impossible', text: 'Le stockage de ce navigateur est plein ou bloqué. Les changements seront perdus à la fermeture.', tone: 'danger', duration: 0 });
    warned = true;
  }
}
const byId = (id) => tasks.find((t) => t.id === id);
const commit = () => { save(); render(); };

/** Change des tâches et propose d'annuler : seules les tâches touchées reviennent en arrière. */
function change(ids, { title, text = '' }, fn) {
  const before = ids.map((id) => ({ i: tasks.findIndex((t) => t.id === id), t: structuredClone(byId(id)) })).sort((a, b) => a.i - b.i);
  fn();
  commit();
  const el = Socle.toast({ title, text, tone: 'signature', duration: 6000 });
  const undo = document.createElement('button');
  undo.type = 'button'; undo.className = 'btn btn-ghost size-xs toast-undo'; undo.textContent = 'Annuler';
  undo.onclick = () => {
    for (const { i, t } of before) { tasks = tasks.filter((x) => x.id !== t.id); tasks.splice(i, 0, t); }
    commit();
    el.querySelector('.toast-close').click();
  };
  el.querySelector('.toast-close').before(undo);
}

function place(t, col, beforeId = null) {
  tasks = tasks.filter((x) => x !== t);
  t.col = col; t.period = periodOf(col, today());
  const i = beforeId ? tasks.findIndex((x) => x.id === beforeId) : -1;
  if (i < 0) tasks.push(t); else tasks.splice(i, 0, t);
}
const moveTo = (id, col) => change([id], { title: byId(id).col === col ? `Reportée ${HORIZONS[col].to}` : `Déplacée ${HORIZONS[col].to}`, text: byId(id).title }, () => place(byId(id), col));
const removeTask = (id) => change([id], { title: 'Tâche supprimée', text: byId(id).title }, () => { tasks = tasks.filter((t) => t.id !== id); });
function setDone(t, done) {
  t.done = done; t.doneAt = done ? iso(today()) : null;
  if (!done && isLate(t, today())) t.period = periodOf(t.col, today()); // reprise : elle repart sur la période en cours
}

/* ---------- Affichage ---------- */
const ui = { open: { week: true }, done: { today: true }, ...read(UI_KEY) };
const saveUi = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch {} };

$('add-col').innerHTML = COLS.map((c) => `<option value="${c}">${HORIZONS[c].name}</option>`).join('');
$('far').innerHTML = COLS.slice(1).map((c) => `
  <details class="accordion-item" data-col="${c}"${ui.open[c] ? ' open' : ''}>
    <summary><span class="far-name">${HORIZONS[c].name}</span><span class="far-meta" data-meta="${c}"></span><span class="far-count" data-count="${c}"></span></summary>
    <div class="accordion-content" data-body="${c}"></div>
  </details>`).join('');

function taskHTML(t, now) {
  const far = t.col !== 'today', late = isLate(t, now), n = t.steps.length, k = (a) => `data-k="${t.id}:${a}"`;
  const title = esc(t.title || 'Sans titre');
  const meta = [
    late && `<span class="task-late">${esc(plannedLabel(t, now))}</span>`,
    n && `<span>${icon('ti-checklist')}<span class="sr-only">Étapes : </span>${t.steps.filter((s) => s.done).length}/${n}</span>`,
    t.notes.trim() && `<span>${icon('ti-notes')}<span class="sr-only">Avec des notes</span></span>`,
  ].filter(Boolean).join('');
  return `<li class="task${t.done ? ' is-done' : ''}" data-id="${t.id}"${t.done ? '' : ' draggable="true"'}>
    <label class="task-check"><input type="checkbox" class="checkbox" ${k('check')} data-act="check" aria-label="Terminée : ${title}"${t.done ? ' checked' : ''}></label>
    <button type="button" class="task-open" ${k('open')} data-act="open"><span class="task-title">${title}</span>${meta ? `<span class="task-meta">${meta}</span>` : ''}</button>
    <span class="task-actions">
      ${late ? `<button type="button" class="btn btn-outline size-xs" ${k('again')} data-act="again" aria-label="Reporter ${HORIZONS[t.col].to} : ${title}">Reporter</button>` : ''}
      ${far && !t.done && !late ? `<button type="button" class="btn btn-ghost btn-icon tone-neutral size-sm task-hover" ${k('today')} data-act="today" aria-label="Mettre à aujourd'hui : ${title}" data-tooltip="Mettre à aujourd'hui">${icon('ti-sun')}</button>` : ''}
      <button type="button" class="btn btn-ghost btn-icon tone-neutral size-sm task-hover" ${k('menu')} data-act="menu" aria-haspopup="menu" aria-label="Actions : ${title}">${icon('ti-dots')}</button>
    </span></li>`;
}

function bodyHTML(col, now) {
  const mine = tasks.filter((t) => t.col === col), big = col === 'today';
  const late = mine.filter((t) => isLate(t, now)), open = mine.filter((t) => !t.done && !isLate(t, now)), done = mine.filter((t) => isDoneNow(t, now));
  const list = (items, cls, label) => `<ul class="tasks ${cls}" aria-label="${label}">${items.map((t) => taskHTML(t, now)).join('')}</ul>`;
  let h = '';
  if (late.length) {
    h += `<div class="late tone-warning"><div class="late-head"><span class="late-title">${icon('ti-clock-exclamation')}En retard</span>${late.length > 1
      ? `<button type="button" class="btn btn-ghost size-xs" data-act="again-all" data-k="${col}:again-all">Tout reporter</button>` : ''}</div>${list(late, 'tasks-late', 'En retard')}</div>`;
  }
  if (open.length) h += list(open, 'tasks-open', HORIZONS[col].long);
  else if (big && !late.length) {
    const week = tasks.some((t) => t.col === 'week' && !t.done);
    h += done.length
      ? `<div class="empty tone-success"><div class="empty-icon">${icon('ti-circle-check')}</div><h2 class="empty-title">Tout est fait</h2><p class="empty-text">${plural(done.length, 'tâche terminée', 'tâches terminées')} aujourd'hui.</p></div>`
      : `<div class="empty tone-neutral"><div class="empty-icon">${icon('ti-sun')}</div><h2 class="empty-title">Rien de prévu aujourd'hui</h2><p class="empty-text">${week ? 'Ajoutez une tâche, ou choisissez-en une dans la semaine avec le bouton soleil.' : 'Ajoutez une tâche pour commencer la journée.'}</p></div>`;
  } else if (!big && !late.length && !done.length) h += '<p class="far-empty">Rien de prévu.</p>';
  if (!big) h += `<button type="button" class="btn btn-ghost tone-neutral size-sm far-add" data-act="add-here" data-k="${col}:add">${icon('ti-plus')}Ajouter</button>`;
  if (done.length) h += `<details class="done" data-done="${col}"${ui.done[col] ? ' open' : ''}><summary data-k="${col}:done">${icon('ti-chevron-right')}${plural(done.length, 'terminée')}</summary>${list(done, 'tasks-done', 'Terminées')}</details>`;
  return h;
}

let shownDay = '';
function render() {
  const now = today(), board = $('board'), active = document.activeElement;
  // Le contenu est réécrit : on retient où était le focus, et ce qui suivait si l'élément disparaît
  const key = board.contains(active) ? active.dataset.k : null;
  const act = key?.split(':')[1], peers = key ? [...board.querySelectorAll(`[data-k$=":${act}"]`)].map((e) => e.dataset.k) : [];
  shownDay = iso(now);
  for (const col of COLS) {
    board.querySelector(`[data-body="${col}"]`).innerHTML = bodyHTML(col, now);
    if (col === 'today') continue;
    const mine = tasks.filter((t) => t.col === col && !t.done), late = mine.filter((t) => isLate(t, now)).length;
    board.querySelector(`[data-meta="${col}"]`).textContent = horizonMeta(col, now);
    board.querySelector(`[data-count="${col}"]`).innerHTML = (late ? `<span class="badge tone-warning size-sm">${late} en retard</span>` : '')
      + (mine.length ? `<span class="badge tone-neutral size-sm">${mine.length}<span class="sr-only"> à faire</span></span>` : '');
  }
  $('day-date').textContent = horizonMeta('today', now);
  const day = tasks.filter((t) => t.col === 'today'), done = day.filter((t) => isDoneNow(t, now)).length, total = done + day.filter((t) => !t.done).length;
  $('day-progress').innerHTML = total ? `<span id="dp-label">${done} sur ${total}</span><progress class="progress" value="${done}" max="${total}" aria-labelledby="dp-label"></progress>` : '';
  if (key) {
    const find = (k) => [...board.querySelectorAll('[data-k]')].find((e) => e.dataset.k === k);
    const i = peers.indexOf(key);
    (find(key) || [...peers.slice(i + 1), ...peers.slice(0, i).reverse()].map(find).find(Boolean) || $('add-title')).focus({ preventScroll: true });
  }
}

/* ---------- Ajouter ---------- */
const placeholders = { today: 'Ajouter une tâche…', week: 'Ajouter à cette semaine…', month: 'Ajouter à ce mois-ci…', year: 'Ajouter à cette année…', someday: 'Ajouter pour un jour…' };
const syncAdd = () => { $('add-title').placeholder = placeholders[$('add-col').value]; };
$('add-col').addEventListener('change', () => { syncAdd(); $('add-title').focus(); });
$('add').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('add-title'), title = input.value.trim(), col = $('add-col').value;
  input.focus();
  if (!title) return;
  const t = newTask(title, col, today());
  tasks.push(t);
  input.value = '';
  const box = $('far').querySelector(`[data-col="${col}"]`);
  if (box) box.open = true; // la tâche ajoutée doit se voir
  commit();
  const li = document.querySelector(`.task[data-id="${t.id}"]`);
  li?.classList.add('is-new');
  li?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});

/* ---------- Tableau ---------- */
$('board').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.closest('.task')?.dataset.id, act = b.dataset.act;
  if (act === 'open') openTask(id);
  if (act === 'today') moveTo(id, 'today');
  if (act === 'again') moveTo(id, byId(id).col);
  if (act === 'menu') openMenu(b, id);
  if (act === 'again-all') {
    const col = b.closest('[data-col]').dataset.col, late = tasks.filter((t) => t.col === col && isLate(t, today()));
    change(late.map((t) => t.id), { title: `${plural(late.length, 'tâche reportée', 'tâches reportées')} ${HORIZONS[col].to}` }, () => late.forEach((t) => { t.period = periodOf(col, today()); }));
  }
  if (act === 'add-here') { $('add-col').value = b.closest('[data-col]').dataset.col; syncAdd(); $('add-title').focus(); }
});
let settle;
$('board').addEventListener('change', (e) => {
  if (e.target.dataset.act !== 'check') return;
  const li = e.target.closest('.task'), t = byId(li.dataset.id);
  setDone(t, e.target.checked); save();
  li.classList.toggle('is-done', t.done);
  // Le temps de voir la coche avant que la tâche change de place
  clearTimeout(settle); settle = setTimeout(render, 450);
});
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (d.matches?.('#far > details')) { ui.open[d.dataset.col] = d.open; saveUi(); }
  if (d.matches?.('details.done') && d.isConnected) { ui.done[d.dataset.done] = d.open; saveUi(); }
}, true);

/* ---------- Menu d'une tâche (un seul, en couche supérieure : rien ne peut le couper) ---------- */
const menu = $('task-menu');
let menuFor = null, menuBtn = null;
function openMenu(btn, id) {
  const t = byId(id);
  if (menu.matches(':popover-open')) { menu.hidePopover(); if (menuFor === id) return; }
  menuFor = id; menuBtn = btn;
  const item = (a, ic, label, extra = '') => `<button type="button" class="menu-item ${extra}" role="menuitem" data-do="${a}">${icon(ic)}${label}</button>`;
  const near = siblings(t);
  menu.innerHTML = (t.done ? '' : `<span class="menu-label">Déplacer vers</span>${COLS.filter((c) => c !== t.col).map((c) => item(`to:${c}`, HORIZONS[c].icon, HORIZONS[c].long)).join('')}<hr class="menu-sep">`)
    + (near.prev ? item('up', 'ti-arrow-up', 'Monter') : '') + (near.next ? item('down', 'ti-arrow-down', 'Descendre') : '')
    + item('remove', 'ti-trash', 'Supprimer', 'tone-danger');
  menu.showPopover();
  const r = btn.getBoundingClientRect(), m = menu.getBoundingClientRect(), gap = 4;
  menu.style.left = `${Math.max(8, Math.min(r.right - m.width, innerWidth - m.width - 8))}px`;
  menu.style.top = `${r.bottom + gap + m.height > innerHeight - 8 ? Math.max(8, r.top - gap - m.height) : r.bottom + gap}px`;
  menu.querySelector('[role="menuitem"]').focus({ preventScroll: true });
}
function siblings(t) {
  const now = today(), list = tasks.filter((x) => x.col === t.col && !x.done && isLate(x, now) === isLate(t, now)), i = list.indexOf(t);
  return i < 0 ? {} : { prev: list[i - 1], next: list[i + 1] };
}
menu.addEventListener('click', (e) => {
  const a = e.target.closest('[data-do]')?.dataset.do; if (!a) return;
  const t = byId(menuFor), { prev, next } = siblings(t);
  menu.hidePopover(); menuBtn?.focus({ preventScroll: true });
  if (a.startsWith('to:')) moveTo(t.id, a.slice(3));
  if (a === 'remove') removeTask(t.id);
  if (a === 'up' || a === 'down') {
    const i = tasks.indexOf(t), j = tasks.indexOf(a === 'up' ? prev : next);
    [tasks[i], tasks[j]] = [tasks[j], tasks[i]];
    commit();
  }
});
// Échap : le focus revient au bouton (Safari ne le lui donne pas au clic, donc ne sait pas le rendre)
menu.addEventListener('beforetoggle', (e) => { if (e.newState === 'closed' && menu.contains(document.activeElement)) menuBtn?.focus({ preventScroll: true }); });
menu.addEventListener('keydown', (e) => { if (e.key === 'Tab') { e.preventDefault(); menu.hidePopover(); menuBtn?.focus(); } });
addEventListener('scroll', (e) => { if (!menu.contains(e.target) && menu.matches(':popover-open')) menu.hidePopover(); }, true);
addEventListener('resize', () => { if (menu.matches(':popover-open')) menu.hidePopover(); });

/* ---------- Glisser-déposer (à la souris ; au doigt et au clavier, le menu fait pareil) ---------- */
let dragId = null, hoverTimer = null, hoverBox = null;
const clearDrop = () => document.querySelectorAll('.drop-before, .drop-end, .is-over').forEach((el) => el.classList.remove('drop-before', 'drop-end', 'is-over'));
const endHover = () => { clearTimeout(hoverTimer); hoverBox = null; };
// Appelée aussi au dépôt : la ligne est réécrite avant « dragend », qui ne remonte alors plus jusqu'au document
function endDrag() { dragId = null; endHover(); clearDrop(); document.body.classList.remove('is-dragging'); document.querySelector('.is-dragged')?.classList.remove('is-dragged'); }
function dropSpot(e) {
  const zone = e.target.closest?.('[data-col]'); if (!zone) return null;
  const items = [...zone.querySelectorAll('.tasks-open > .task')].filter((li) => li.dataset.id !== dragId && li.getClientRects().length);
  return { zone, items, before: items.find((li) => { const r = li.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }) || null };
}
$('board').addEventListener('dragstart', (e) => {
  const li = e.target.closest?.('.task'); if (!li) return;
  dragId = li.dataset.id;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', byId(dragId).title);
  requestAnimationFrame(() => { if (!dragId) return; li.classList.add('is-dragged'); document.body.classList.add('is-dragging'); });
});
$('board').addEventListener('dragover', (e) => {
  if (!dragId) return;
  clearDrop();
  const s = dropSpot(e); if (!s) return endHover();
  e.preventDefault(); e.dataTransfer.dropEffect = 'move';
  s.zone.classList.add('is-over');
  if (s.before) s.before.classList.add('drop-before'); else s.items.at(-1)?.classList.add('drop-end');
  if (s.zone.matches('details:not([open])')) {
    if (hoverBox !== s.zone) { endHover(); hoverBox = s.zone; hoverTimer = setTimeout(() => { s.zone.open = true; }, 600); }
  } else endHover();
});
$('board').addEventListener('drop', (e) => {
  const s = dragId && dropSpot(e); if (!s) return;
  e.preventDefault();
  const t = byId(dragId);
  endDrag();
  if (!t) return;
  place(t, s.zone.dataset.col, s.before?.dataset.id);
  commit();
});
document.addEventListener('dragend', endDrag);

/* ---------- Détails d'une tâche ---------- */
const drawer = $('task-drawer');
let current = null;
function openTask(id) {
  current = id; drawTask(); drawer.showModal();
  drawer.querySelector('.drawer-header [data-close]').focus(); // pas le titre : le clavier du téléphone couvrirait le panneau
}
function drawTask() {
  const t = byId(current);
  $('td-body').innerHTML = `
    <label class="field"><span class="label">Titre</span><textarea class="input input-grow input-no-resize" id="td-name" rows="1">${esc(t.title)}</textarea></label>
    <div class="field"><span class="label" id="td-col-label">Horizon</span>
      <div class="segmented is-full size-sm" role="radiogroup" aria-labelledby="td-col-label">${COLS.map((c) => `<label><input type="radio" name="td-col" value="${c}"${c === t.col ? ' checked' : ''}>${HORIZONS[c].name}</label>`).join('')}</div></div>
    <div class="field"><span class="label" id="td-steps-label">Étapes</span><ul class="substeps" id="td-steps" aria-labelledby="td-steps-label"></ul>
      <form class="input-group size-sm" id="td-step-add">${icon('ti-plus')}<input class="input" placeholder="Ajouter une étape…" aria-label="Nouvelle étape" autocomplete="off" enterkeyhint="done"></form></div>
    <div class="field"><label class="label" for="td-notes">Notes</label><textarea class="input input-grow input-no-resize" id="td-notes" rows="4">${esc(t.notes)}</textarea><ul class="links" id="td-links" aria-label="Liens des notes"></ul></div>`;
  $('td-foot').innerHTML = `<button type="button" class="btn btn-ghost tone-danger" id="td-remove">${icon('ti-trash')}Supprimer</button>
    <button type="button" class="btn${t.done ? ' btn-soft tone-neutral' : ''}" id="td-done">${t.done ? `${icon('ti-restore')}Reprendre` : `${icon('ti-check')}Terminer`}</button>`;
  drawSteps(); drawLinks();
}
function drawSteps() {
  $('td-steps').innerHTML = byId(current).steps.map((s, i) => `<li class="substep" data-i="${i}"><label class="task-check"><input type="checkbox" class="checkbox" aria-label="Étape terminée : ${esc(s.text)}"${s.done ? ' checked' : ''}></label>
    <input class="input input-borderless size-sm substep-text" value="${esc(s.text)}" aria-label="Étape ${i + 1}"><button type="button" class="btn btn-ghost btn-icon tone-neutral size-sm" aria-label="Supprimer l'étape : ${esc(s.text)}">${icon('ti-x')}</button></li>`).join('');
}
function drawLinks() {
  $('td-links').innerHTML = linksIn(byId(current).notes).map((l) => `<li><a class="link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${icon('ti-external-link')}<span>${esc(l.label)}</span></a></li>`).join('');
}
drawer.addEventListener('input', (e) => {
  const t = byId(current); if (!t) return;
  if (e.target.id === 'td-name') t.title = e.target.value.replace(/\s*\n\s*/g, ' ').trim();
  else if (e.target.id === 'td-notes') { t.notes = e.target.value; drawLinks(); }
  else if (e.target.matches('.substep-text')) t.steps[e.target.closest('.substep').dataset.i].text = e.target.value;
  else return;
  commit();
});
drawer.addEventListener('change', (e) => {
  const t = byId(current); if (!t) return;
  if (e.target.name === 'td-col') place(t, e.target.value);
  else if (e.target.matches('.substep .checkbox')) t.steps[e.target.closest('.substep').dataset.i].done = e.target.checked;
  else return;
  commit();
});
drawer.addEventListener('keydown', (e) => { if (e.target.id === 'td-name' && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); drawer.close(); } });
drawer.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = e.target.querySelector('input'), text = input.value.trim(); if (!text) return;
  byId(current).steps.push({ text, done: false });
  input.value = ''; drawSteps(); commit();
});
drawer.addEventListener('click', (e) => {
  const t = byId(current); if (!t) return;
  const x = e.target.closest('.substep button');
  if (x) { t.steps.splice(x.closest('.substep').dataset.i, 1); drawSteps(); commit(); $('td-step-add').querySelector('input').focus(); }
  if (e.target.closest('#td-remove')) { drawer.close(); removeTask(t.id); }
  if (e.target.closest('#td-done')) { setDone(t, !t.done); drawer.close(); commit(); }
});
drawer.addEventListener('close', () => {
  const t = byId(current), id = current; current = null;
  if (t) {
    t.steps = t.steps.filter((s) => s.text.trim());
    if (!t.title) t.title = 'Sans titre';
    commit();
  }
  // Le tableau a été réécrit pendant l'édition : on rend le focus à la tâche
  [...document.querySelectorAll('[data-k]')].find((el) => el.dataset.k === `${id}:open`)?.focus({ preventScroll: true });
});

/* ---------- Tâches terminées ---------- */
const history = $('history-drawer');
function drawHistory() {
  const now = today(), done = tasks.filter((t) => t.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const groups = Map.groupBy ? Map.groupBy(done, (t) => t.doneAt || '') : done.reduce((m, t) => m.set(t.doneAt || '', [...(m.get(t.doneAt || '') || []), t]), new Map());
  $('hd-body').innerHTML = done.length ? [...groups].map(([day, list]) => {
    const label = day ? dayLabel(day, now) : 'Plus ancien';
    return `<section><h3 class="hist-day">${esc(label.charAt(0).toUpperCase() + label.slice(1))}</h3><ul class="list list-divided">${list.map((t) => `<li class="list-item" data-id="${t.id}">
      <span class="list-item-body">${esc(t.title)}<span class="list-item-desc">${HORIZONS[t.col].name}</span></span>
      <button type="button" class="btn btn-ghost btn-icon tone-neutral size-sm" aria-label="Reprendre : ${esc(t.title)}" data-tooltip="Reprendre" data-tooltip-pos="left">${icon('ti-restore')}</button></li>`).join('')}</ul></section>`;
  }).join('') : `<div class="empty tone-neutral"><div class="empty-icon">${icon('ti-history')}</div><h3 class="empty-title">Aucune tâche terminée</h3><p class="empty-text">Les tâches cochées se retrouvent ici, jour par jour.</p></div>`;
  $('hd-foot').hidden = !done.length;
  $('hd-foot').innerHTML = `<button type="button" class="btn btn-ghost tone-danger" id="hd-clear">${icon('ti-trash')}Tout effacer</button>`;
}
$('open-history').addEventListener('click', () => { drawHistory(); history.showModal(); });
history.addEventListener('click', (e) => {
  const li = e.target.closest('.list-item');
  if (li && e.target.closest('button')) { setDone(byId(li.dataset.id), false); commit(); drawHistory(); history.querySelector('.list-item button, [data-close]').focus(); }
  if (e.target.closest('#hd-clear')) {
    const ids = tasks.filter((t) => t.done).map((t) => t.id);
    history.close();
    change(ids, { title: plural(ids.length, 'tâche effacée', 'tâches effacées') }, () => { tasks = tasks.filter((t) => !t.done); });
  }
});

/* ---------- Thème ---------- */
function syncTheme() {
  const dark = document.documentElement.dataset.theme !== 'light', b = $('theme'), label = dark ? 'Passer en clair' : 'Passer en sombre';
  b.innerHTML = icon(dark ? 'ti-sun-high' : 'ti-moon');
  b.setAttribute('aria-label', label); b.dataset.tooltip = label;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).backgroundColor;
}
$('theme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  syncTheme();
});

/* ---------- Vie de la page ---------- */
// Changement de jour (onglet resté ouvert) et autre onglet
const wake = () => { if (iso(today()) !== shownDay && !dragId) render(); };
setInterval(wake, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  tasks = read(KEY) || [];
  if (current && !byId(current)) drawer.close();
  render();
});

syncAdd(); syncTheme(); render();
