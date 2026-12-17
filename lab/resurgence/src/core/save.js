import { CLE_SAUVEGARDE } from '../config.js';

export function sauve(s) {
  try { localStorage.setItem(CLE_SAUVEGARDE, JSON.stringify(s)); } catch { /* mode privé */ }
}

export function charge() {
  try {
    const raw = localStorage.getItem(CLE_SAUVEGARDE);
    if (!raw) return null;
    const s = JSON.parse(raw);
    return s && s.v === 1 ? s : null;
  } catch { return null; }
}

export function efface() {
  try { localStorage.removeItem(CLE_SAUVEGARDE); } catch { /* rien */ }
}
