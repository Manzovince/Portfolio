// Lieux à découvrir et leurs secrets : détection, carnet et repères. Fichier partagé : l’original est dans commun/js/, les jeux n’en ont qu’une copie
import { fichesCarnet } from './carnet.js?v=23';
// L : les lieux { id, nom, x, z, r, indice, s: [nom du secret, indice, réussite] } ; E.lieux et E.trouves : ce que la sauvegarde retient
export function decouvrir(L, E, x, z, quand) { for (const l of L) if (!E.lieux.includes(l.id) && Math.hypot(l.x - x, l.z - z) < l.r) { E.lieux.push(l.id); quand(l); } }
export const inconnuProche = (L, E, x, z, m = 150) => { let b = null; for (const l of L) { const d = Math.hypot(l.x - x, l.z - z); if (d < m && !E.lieux.includes(l.id)) { m = d; b = l; } } return b; };
export const carnetLieux = (L, E) => `<h2>Lieux spéciaux, ${E.lieux.length} sur ${L.length}</h2><p class="pt">Loin des pistes. Un petit rond apparaît sur la boussole quand tu en approches.</p>${fichesCarnet(L.map(l => ({ vu: E.lieux.includes(l.id), n: l.nom, t: E.trouves.includes(l.id) ? `Secret trouvé : ${l.s[0].toLowerCase()}.` : `Un secret t’attend. ${l.s[1]}`, img: 'lieu-' + l.id, n0: 'Pas encore trouvé', t0: l.indice })))}`;
