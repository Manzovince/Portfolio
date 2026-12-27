// Horizon, le modèle : périodes, retards, reprise des tâches de l'ancienne version. Aucune dépendance au DOM.
//
// Une tâche : { id, col, title, notes, steps: [{ text, done }], created, period, done, doneAt }
//   col     un des cinq horizons
//   period  la période visée : 2026-12-27 | 2026-W52 | 2026-12 | 2026 | null (un jour)
//   Une tâche non faite dont la période est passée est en retard.

export const HORIZONS = {
  today: { name: 'Jour', long: "Aujourd'hui", to: "à aujourd'hui", icon: 'ti-sun' },
  week: { name: 'Semaine', long: 'Cette semaine', to: 'à cette semaine', icon: 'ti-calendar-week' },
  month: { name: 'Mois', long: 'Ce mois-ci', to: 'à ce mois-ci', icon: 'ti-calendar-month' },
  year: { name: 'Année', long: 'Cette année', to: 'à cette année', icon: 'ti-calendar-stats' },
  someday: { name: 'Un jour', long: 'Un jour', to: 'à un jour', icon: 'ti-cloud' },
};
export const COLS = Object.keys(HORIZONS);

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

/** Semaine ISO : l'année est celle du jeudi, donc le 1er janvier peut appartenir à l'année d'avant. */
export function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  return { year, week: Math.ceil(((d - Date.UTC(year, 0, 1)) / 864e5 + 1) / 7) };
}

export function periodOf(col, date) {
  if (col === 'today') return iso(date);
  if (col === 'week') { const w = isoWeek(date); return `${w.year}-W${pad(w.week)}`; }
  if (col === 'month') return iso(date).slice(0, 7);
  if (col === 'year') return String(date.getFullYear());
  return null;
}

export const isLate = (t, now) => !t.done && !!t.period && t.period < periodOf(t.col, now);

/** Faite pendant la période en cours de son horizon : elle reste affichée, sinon elle passe dans l'historique. */
export const isDoneNow = (t, now) => t.done && !!t.doneAt
  && (t.col === 'someday' ? t.doneAt === iso(now) : periodOf(t.col, parseDay(t.doneAt)) === periodOf(t.col, now));

const fmt = (d, o) => d.toLocaleDateString('fr-FR', o);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export function dayLabel(day, now) {
  const d = parseDay(day), diff = Math.round((parseDay(iso(now)) - d) / 864e5);
  if (diff === 0) return "aujourd'hui";
  if (diff === 1) return 'hier';
  return fmt(d, { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}

/** « Prévue hier », « Prévue en S51 »… */
export function plannedLabel(t, now) {
  const p = t.period;
  if (!p) return '';
  if (t.col === 'today') { const l = dayLabel(p, now); return l === 'hier' ? 'Prévue hier' : `Prévue ${l}`; }
  if (t.col === 'week') { const [y, w] = p.split('-W'); return `Prévue en S${w}${+y !== isoWeek(now).year ? ' ' + y : ''}`; }
  if (t.col === 'month') { const [y, m] = p.split('-').map(Number); return `Prévue en ${fmt(new Date(y, m - 1, 1), { month: 'long', ...(y !== now.getFullYear() && { year: 'numeric' }) })}`; }
  return `Prévue en ${p}`;
}

/** Le repère de chaque horizon et ce qu'il en reste, aujourd'hui compris. */
export function horizonMeta(col, now) {
  const left = (n) => (n <= 1 ? 'dernier jour' : `encore ${n} jours`);
  if (col === 'today') return cap(fmt(now, { weekday: 'long', day: 'numeric', month: 'long' }));
  if (col === 'week') return `S${pad(isoWeek(now).week)}, ${left(8 - (now.getDay() || 7))}`;
  const monthDays = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
  if (col === 'month') return `${cap(fmt(now, { month: 'long' }))}, ${left(monthDays)}`;
  if (col === 'year') return `${now.getFullYear()}, ${now.getMonth() === 11 ? left(monthDays) : `encore ${12 - now.getMonth()} mois`}`;
  return 'Sans échéance';
}

export function newTask(title, col, now, extra = {}) {
  return { id: crypto.randomUUID(), col, title, notes: '', steps: [], created: iso(now), period: periodOf(col, now), done: false, doneAt: null, ...extra };
}

/** Adresses citées dans les notes, brutes ou en markdown : [texte](https://…). http et https seulement. */
export function linksIn(notes) {
  const out = [], seen = new Set();
  for (const m of notes.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"')\]]+)/g)) {
    const url = (m[2] || m[3]).replace(/[.,;:!?]+$/, '');
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({ url, label: m[1] || url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') });
  }
  return out;
}

/* ---------- Reprise de l'ancien Horizon ---------- */
// Avant : { id, column, done, content } où content est un document markdown « # Titre », avec deux lignes
// « created: 2026-08-16 » / « horizon: W33 », ou les étiquettes [[created:…]] [[horizon:…]] de la version trmnl.
// Encore avant : { text, notes } sans content.
function oldPeriod(col, code, created, now) {
  const base = created ? parseDay(created) : now;
  let m;
  if (col === 'today' && (m = /^D(\d{4})(\d\d)(\d\d)$/.exec(code))) return `${m[1]}-${m[2]}-${m[3]}`;
  if (col === 'year' && (m = /^Y(\d{4})$/.exec(code))) return m[1];
  // W et M n'ont pas d'année : la première période qui ne précède pas la création
  if (col === 'week' && (m = /^W(\d\d)$/.exec(code))) { const w = isoWeek(base); return `${w.year + (+m[1] < w.week ? 1 : 0)}-W${m[1]}`; }
  if (col === 'month' && (m = /^M(\d\d)$/.exec(code))) return `${base.getFullYear() + (+m[1] < base.getMonth() + 1 ? 1 : 0)}-${m[1]}`;
  return periodOf(col, base);
}

export function migrate(old, now) {
  if (!Array.isArray(old)) return [];
  return old.filter((o) => o && typeof o === 'object').map((o) => {
    const col = COLS.includes(o.column) ? o.column : 'someday';
    let body = String(o.content ?? `# ${o.text ?? ''}${o.notes ? `\n\n${o.notes}` : ''}`).replace(/\r\n/g, '\n');
    let title = '';
    const h = /^#[ \t]+(.+)$/m.exec(body);
    if (h) { title = h[1].trim(); body = body.slice(0, h.index) + body.slice(h.index + h[0].length); }
    const take = (key) => {
      let val = '';
      body = body.replace(new RegExp(`\\[\\[${key}:\\s*([^\\]]*)\\]\\]|^${key}:[ \\t]*(.*)$`, 'm'), (_, a, b) => { val = (a ?? b).trim(); return ''; });
      return val;
    };
    const c = take('created'), code = take('horizon');
    const created = /^\d{4}-\d\d-\d\d$/.test(c) ? c : null;
    const steps = [];
    body = body.split('\n').filter((l) => {
      const s = /^\s*[-*] \[([ xX])\]\s*(.+)$/.exec(l);
      if (s) steps.push({ text: s[2].trim(), done: s[1] !== ' ' });
      return !s;
    }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!title) { const [first, ...rest] = body.split('\n'); title = first.trim() || 'Sans titre'; body = rest.join('\n').trim(); }
    return { id: String(o.id ?? crypto.randomUUID()), col, title, notes: body, steps, created: created ?? iso(now),
      period: oldPeriod(col, code, created, now), done: !!o.done, doneAt: null };
  });
}
