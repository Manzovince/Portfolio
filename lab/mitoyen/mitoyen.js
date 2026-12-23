/* Mitoyen : comportements. À charger dans le <head>, sans defer,
   pour appliquer thème, palette et densité avant le premier affichage. */
(() => {
  const CLE = 'mitoyen', racine = document.documentElement;
  const DEFAUTS = { theme: 'auto', palette: 'neutre', densite: 'confortable' };
  let r = { ...DEFAUTS };
  try { r = { ...r, ...JSON.parse(localStorage.getItem(CLE)) }; } catch {}

  const appliquer = () => { for (const k in DEFAUTS) racine.dataset[k] = r[k]; };
  appliquer();
  const cocher = () => document.querySelectorAll('[data-reglage]').forEach(g => {
    const i = g.querySelector(`input[value="${r[g.dataset.reglage]}"]`); if (i) i.checked = true;
    const s = g.querySelector('select'); if (s) s.value = r[g.dataset.reglage];
  });
  function regler(cle, valeur) {
    r[cle] = valeur; appliquer(); cocher();
    try { localStorage.setItem(CLE, JSON.stringify(r)); } catch {}
  }

  const $ = (s, el = document) => el.querySelector(s);
  const trait = () => parseFloat(getComputedStyle(racine).getPropertyValue('--trait')) || 1;

  /* colle une couche contre son déclencheur : les deux partagent le trait */
  function accoler(el, cible) {
    const c = cible.getBoundingClientRect(), t = trait(), e = el.getBoundingClientRect();
    const x = Math.min(c.left - t, innerWidth - e.width), dessous = c.bottom + e.height <= innerHeight || c.top < e.height;
    el.style.left = Math.max(0, x) + 'px';
    el.style.top = Math.round(dessous ? c.bottom : c.top - e.height) + 'px';
  }

  let annonce, minuterie;
  function annoncer(texte, action) {
    if (!annonce) {
      annonce = document.createElement('div');
      annonce.className = 'annonce rang'; annonce.popover = 'manual'; annonce.setAttribute('role', 'status');
      document.body.append(annonce);
    }
    clearTimeout(minuterie);
    if (annonce.matches(':popover-open')) annonce.hidePopover();
    annonce.replaceChildren(); annonce.showPopover();
    const p = Object.assign(document.createElement('p'), { className: 'cellule etire', textContent: texte });
    annonce.append(p);
    if (action) {
      const b = Object.assign(document.createElement('button'), { className: 'bouton accent', type: 'button', textContent: action.label });
      b.onclick = () => { annonce.hidePopover(); action.faire(); };
      annonce.append(b);
    }
    minuterie = setTimeout(() => annonce.hidePopover(), action ? 7000 : 3500);
  }

  function choisirOnglet(o, focus) {
    const liste = o.closest('[role="tablist"]');
    liste.querySelectorAll('[role="tab"]').forEach(t => {
      const on = t === o; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1;
      const p = document.getElementById(t.getAttribute('aria-controls')); if (p) p.hidden = !on;
    });
    if (focus) o.focus();
    o.dispatchEvent(new CustomEvent('onglet', { bubbles: true }));
  }

  function trier(th) {
    const table = th.closest('table'), i = [...th.parentNode.children].indexOf(th), corps = table.tBodies[0];
    const sens = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
    th.parentNode.querySelectorAll('[aria-sort]').forEach(x => x.setAttribute('aria-sort', 'none'));
    th.setAttribute('aria-sort', sens);
    const val = tr => tr.cells[i].dataset.valeur ?? tr.cells[i].textContent.trim();
    [...corps.rows].sort((a, b) => val(a).localeCompare(val(b), 'fr', { numeric: true }) * (sens === 'ascending' ? 1 : -1))
      .forEach(tr => corps.append(tr));
  }

  const remplir = c => c.style.setProperty('--v', (c.value - (c.min || 0)) / ((c.max || 100) - (c.min || 0)) * 100 + '%');

  document.addEventListener('change', e => {
    const g = e.target.closest('[data-reglage]'); if (g) regler(g.dataset.reglage, e.target.value);
  });
  document.addEventListener('input', e => {
    if (!e.target.matches('.curseur')) return;
    remplir(e.target);
    const s = document.querySelector(`output[for="${e.target.id}"]`); if (s) s.textContent = e.target.value;
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) { if (e.target.matches('dialog.boite')) e.target.close(); return; }
    if (b.matches('[role="tab"]')) choisirOnglet(b);
    if (b.parentNode?.matches?.('th[aria-sort]')) trier(b.parentNode);
    if (b.dataset.ouvre) document.getElementById(b.dataset.ouvre).showModal();
    if (b.hasAttribute('data-ferme')) b.closest('dialog').close();
    if (b.dataset.annonce) annoncer(b.dataset.annonce);
    if (b.dataset.pas) {
      const i = $('input', b.closest('.compteur')); b.dataset.pas > 0 ? i.stepUp() : i.stepDown();
      i.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const m = b.closest('.menu'); if (m) m.hidePopover();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') cacher();
    const o = e.target.closest?.('[role="tab"]'); if (!o) return;
    const t = [...o.closest('[role="tablist"]').querySelectorAll('[role="tab"]')], i = t.indexOf(o);
    const n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: t.length - 1 }[e.key];
    if (n !== undefined) { e.preventDefault(); choisirOnglet(t[(n + t.length) % t.length], true); }
  });
  document.addEventListener('toggle', e => {
    if (!e.target.matches?.('.menu') || e.newState !== 'open') return;
    const d = $(`[popovertarget="${e.target.id}"]`); if (d) accoler(e.target, d);
  }, true);

  /* infobulles */
  let bulle;
  const cacher = () => { if (bulle?.matches(':popover-open')) bulle.hidePopover(); };
  const montrer = e => {
    const c = e.target.closest?.('[data-bulle]'); if (!c) return;
    if (!bulle) { bulle = document.createElement('div'); bulle.className = 'bulle'; bulle.popover = 'manual'; bulle.setAttribute('aria-hidden', 'true'); document.body.append(bulle); }
    cacher(); bulle.textContent = c.dataset.bulle; bulle.showPopover(); accoler(bulle, c);
  };
  document.addEventListener('pointerover', montrer);
  document.addEventListener('focusin', montrer);
  document.addEventListener('pointerout', e => { if (e.target.closest?.('[data-bulle]')) cacher(); });
  document.addEventListener('focusout', cacher);
  addEventListener('scroll', () => { cacher(); document.querySelectorAll('.menu:popover-open').forEach(m => m.hidePopover()); }, { passive: true });

  document.addEventListener('DOMContentLoaded', () => { cocher(); document.querySelectorAll('.curseur').forEach(remplir); });

  window.Mitoyen = { regler, annoncer, choisirOnglet, remplir, reglages: () => ({ ...r }) };
})();
