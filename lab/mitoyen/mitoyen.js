/* Mitoyen : comportements. À charger dans le <head>, sans defer,
   pour appliquer thème, palette et densité avant le premier affichage. */
(() => {
  const CLE = 'mitoyen', racine = document.documentElement;
  const DEFAUTS = { theme: 'auto', palette: 'neutre', densite: 'confortable' };
  let r = { ...DEFAUTS };
  try { r = { ...r, ...JSON.parse(localStorage.getItem(CLE)) }; } catch {}
  if (r.densite === 'colle') r.densite = 'compact'; // ancien mode retiré

  const appliquer = () => { for (const k in DEFAUTS) racine.dataset[k] = r[k]; };
  appliquer();
  const cocher = () => document.querySelectorAll('[data-reglage]').forEach(g => {
    const i = g.querySelector(`input[value="${r[g.dataset.reglage]}"]`); if (i) i.checked = true;
    const s = g.querySelector('select'); if (s) { s.value = r[g.dataset.reglage]; if (s.parentNode.matches('.deroulant.pret')) synchroniser(s.parentNode); }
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
    const x = Math.min(c.left - t, innerWidth + t - e.width), dessous = c.bottom + e.height <= innerHeight || c.top < e.height;
    el.style.left = Math.max(-t, x) + 'px';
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
    const m = b.closest('.menu'); if (m && !b.matches('[role="combobox"]')) m.hidePopover();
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

  /* liste déroulante : le select garde la valeur et les événements, bouton et liste l'habillent */
  let numero = 0;
  const synchroniser = d => {
    const o = d.querySelector('select').selectedOptions[0];
    d.querySelector('.valeur').textContent = o ? o.textContent : '';
  };
  function habiller(d) {
    if (d.matches('.pret')) return synchroniser(d);
    const s = d.querySelector('select'), id = 'liste-' + ++numero;
    const b = document.createElement('button'), l = document.createElement('div');
    b.type = 'button'; b.className = 'bouton'; b.disabled = s.disabled;
    b.innerHTML = '<span class="valeur coupe"></span><i class="ico ico-bas" aria-hidden="true"></i>';
    l.id = id; l.className = 'liste pile'; l.popover = 'auto'; l.setAttribute('role', 'listbox');
    const nom = s.getAttribute('aria-label') || [...s.labels].map(x => x.textContent.trim()).join(' ');
    for (const [k, v] of Object.entries({ role: 'combobox', 'aria-haspopup': 'listbox', 'aria-controls': id, 'aria-expanded': 'false', 'aria-label': nom })) b.setAttribute(k, v);
    l.setAttribute('aria-label', nom);
    for (const x of s.labels) x.addEventListener('click', e => { e.preventDefault(); b.focus(); });
    b.popoverTargetElement = l; d.append(b, l); d.classList.add('pret'); synchroniser(d);
    new MutationObserver(() => synchroniser(d)).observe(s, { childList: true });

    let actif = -1, frappe = '', delai;
    const ouvert = () => l.matches(':popover-open');
    const activer = (i, defiler = true) => {
      l.children[actif]?.classList.remove('actif'); actif = i;
      const o = l.children[i]; if (!o) return b.removeAttribute('aria-activedescendant');
      o.classList.add('actif'); b.setAttribute('aria-activedescendant', o.id); if (defiler) o.scrollIntoView({ block: 'nearest' });
    };
    const choisir = i => {
      if (!s.options[i] || s.options[i].disabled) return;
      const change = s.selectedIndex !== i; s.selectedIndex = i; synchroniser(d); l.hidePopover(); b.focus();
      if (change) for (const t of ['input', 'change']) s.dispatchEvent(new Event(t, { bubbles: true }));
    };
    const avancer = (i, pas) => { while (s.options[i]?.disabled) i += pas; if (s.options[i]) activer(i); };

    l.addEventListener('beforetoggle', e => {
      if (e.newState !== 'open') return;
      l.replaceChildren(...[...s.options].map((o, i) => {
        const x = document.createElement('div'); x.id = `${id}-${i}`; x.textContent = o.textContent;
        x.setAttribute('role', 'option'); x.setAttribute('aria-selected', i === s.selectedIndex); if (o.disabled) x.setAttribute('aria-disabled', 'true');
        return x;
      }));
      const c = b.getBoundingClientRect(), t = trait();
      l.style.minInlineSize = c.width + 2 * t + 'px'; l.style.left = c.left - t + 'px'; l.style.top = c.bottom + 'px';
      l.style.maxBlockSize = Math.floor(Math.min(innerHeight / 2, Math.max(c.top, innerHeight - c.bottom))) + 'px';
    });
    l.addEventListener('toggle', e => {
      const o = e.newState === 'open'; b.setAttribute('aria-expanded', o);
      if (o) { accoler(l, b); if (actif < 0) activer(s.selectedIndex); } else activer(-1);
    });
    l.addEventListener('pointermove', e => { const o = e.target.closest('[role="option"]'); if (o) activer([...l.children].indexOf(o), false); });
    l.addEventListener('mousedown', e => e.preventDefault());
    l.addEventListener('click', e => { const o = e.target.closest('[role="option"]'); if (o) choisir([...l.children].indexOf(o)); });
    s.addEventListener('change', () => synchroniser(d));
    b.addEventListener('keydown', e => {
      const n = s.options.length, lettre = e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (!ouvert()) {
        if (!lettre && !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        l.showPopover({ source: b }); activer(s.selectedIndex);
        if (e.key.startsWith('Arrow')) return e.preventDefault();
      }
      if (e.key === 'Tab') return l.hidePopover();
      if (e.key === 'Enter' || (e.key === ' ' && !frappe)) { e.preventDefault(); return choisir(actif); }
      const k = { ArrowDown: [actif + 1, 1], ArrowUp: [actif - 1, -1], Home: [0, 1], End: [n - 1, -1] }[e.key];
      if (k) { e.preventDefault(); return avancer(...k); }
      if (lettre || (e.key === ' ' && frappe)) {
        e.preventDefault(); clearTimeout(delai); delai = setTimeout(() => { frappe = ''; }, 700); frappe += e.key;
        const sans = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        const i = [...s.options].findIndex(o => !o.disabled && sans(o.textContent.trim()).startsWith(sans(frappe))); if (i >= 0) activer(i);
      }
    });
  }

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
  addEventListener('scroll', e => { if (e.target.matches?.('.liste')) return; cacher(); document.querySelectorAll('.menu:popover-open, .liste:popover-open').forEach(m => m.hidePopover()); }, { passive: true, capture: true });

  document.addEventListener('DOMContentLoaded', () => { document.querySelectorAll('.deroulant').forEach(habiller); cocher(); document.querySelectorAll('.curseur').forEach(remplir); });

  window.Mitoyen = { habiller, regler, annoncer, choisirOnglet, remplir, reglages: () => ({ ...r }) };
})();
