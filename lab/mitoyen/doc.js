/* Le code affiché est lu dans l'exemple lui-même : il ne peut pas être périmé. */
document.addEventListener('DOMContentLoaded', () => {
  const propre = html => {
    const l = html.replace(/ style="--v: ?[\d.]+%;?"/g, '').replace(/^\s*\n|\s+$/g, '').split('\n');
    const m = Math.min(...l.filter(x => x.trim()).map(x => x.match(/^ */)[0].length));
    return l.map(x => x.slice(m)).join('\n');
  };
  document.querySelectorAll('.specimen').forEach(s => {
    const copie = s.cloneNode(true);
    copie.querySelectorAll('.deroulant').forEach(x => { x.classList.remove('pret'); x.querySelectorAll('button, .liste').forEach(y => y.remove()); });
    const texte = propre(copie.innerHTML), d = document.createElement('details');
    d.className = 'code';
    d.innerHTML = '<summary><i class="ico ico-plus" aria-hidden="true"></i>Voir le code</summary><pre tabindex="0"><code></code></pre><button type="button" class="bouton petit"><i class="ico ico-copier" aria-hidden="true"></i>Copier</button>';
    d.querySelector('code').textContent = texte;
    d.querySelector('button').onclick = () => navigator.clipboard.writeText(texte)
      .then(() => Mitoyen.annoncer('Code copié.'), () => Mitoyen.annoncer('Copie refusée par le navigateur : sélectionne le code à la main.'));
    s.append(d);
  });
  const tete = document.querySelector('.entete-doc'), nav = document.querySelector('.sommaire');
  const mesurer = () => {
    const s = document.documentElement.style;
    s.setProperty('--haut', tete.offsetHeight + 'px'); s.setProperty('--haut-sommaire', nav.offsetHeight + 'px');
  };
  const o = new ResizeObserver(mesurer); o.observe(tete); o.observe(nav);

  /* suivi de lecture : la section active est la dernière passée sous la barre collée */
  const liens = [...nav.querySelectorAll('a')];
  const sections = liens.map(a => document.querySelector(a.hash));
  let actif = -1, vise = -1;
  const suivre = () => {
    const bord = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    let i = sections.findLastIndex(s => s.getBoundingClientRect().top <= bord + 24);
    /* en bas de page, les dernières sections ne peuvent plus atteindre la barre */
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) i = Math.max(vise, i, vise < 0 ? sections.length - 1 : 0);
    if (i === actif) return;
    actif = i;
    liens.forEach((a, j) => j === i ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
    if (i < 0) return nav.scrollTo({ left: 0, top: 0 });
    const a = liens[i].getBoundingClientRect(), n = nav.getBoundingClientRect();
    nav.scrollBy({ left: a.left - n.left - (n.width - a.width) / 2, top: a.top - n.top - (n.height - a.height) / 2 });
  };
  nav.addEventListener('click', e => { const a = e.target.closest('a'); if (a) { vise = liens.indexOf(a); actif = -2; requestAnimationFrame(suivre); } });
  for (const t of ['wheel', 'touchmove', 'keydown']) addEventListener(t, () => { vise = -1; }, { passive: true });
  addEventListener('scroll', suivre, { passive: true }); addEventListener('resize', suivre); suivre();

  /* compositeur de trames */
  const c = document.querySelector('#compositeur'), $ = s => c.querySelector(s);
  const composer = () => {
    const h = +$('[name="c-h"]:checked').value, p = +$('[name="c-p"]:checked').value;
    const classes = [h && 'hachure', ['', '', 'double', 'triple', 'quadruple'][h], p && 'points', p === 2 && 'quinconce'].filter(Boolean).join(' ');
    const style = [h && `--angle: ${$('#c-angle').value}deg; --pas: ${$('#c-pas').value}px`, p && `--pas-points: ${$('#c-pp').value}px; --point: ${$('#c-pt').value}px`].filter(Boolean).join('; ');
    $('#c-apercu').className = 'apercu ' + classes; $('#c-apercu').style.cssText = style;
    $('#c-angle').disabled = $('#c-pas').disabled = !h; $('#c-pp').disabled = $('#c-pt').disabled = !p;
    $('#c-code').textContent = classes ? `<div class="${classes}" style="${style}"></div>` : '<div></div>';
  };
  c.addEventListener('input', composer); composer();
  $('#c-copier').onclick = () => navigator.clipboard.writeText($('#c-code').textContent)
    .then(() => Mitoyen.annoncer('Code copié.'), () => Mitoyen.annoncer('Copie refusée par le navigateur : sélectionne le code à la main.'));

  /* icônes : un clic copie la balise */
  document.querySelectorAll('[data-ico]').forEach(b => {
    const code = `<i class="ico ico-${b.dataset.ico}" aria-hidden="true"></i>`;
    b.onclick = () => navigator.clipboard.writeText(code).then(() => Mitoyen.annoncer(`Icône ${b.dataset.ico} copiée.`), () => Mitoyen.annoncer(code));
  });
});
