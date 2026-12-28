// Arrivée dans le jeu, la même partout : l'écran de chargement s'efface en fondu pendant que la caméra descend de loin jusqu'au personnage, en tournant un peu.
// prete() la met en place (caméra au loin, immobile derrière le chargement), partir() la lance ; à chaque image : pas(dt), puis vue(…) donne la caméra à utiliser.
export function cameraArrivee({ duree = 4.4, loin = 400, haut = 0.5, tour = 0.9 } = {}) {
  const B = document.body.classList, A = { on: false, e: 1, haut, prete() { A.on = true; A.e = 0; t = 0; va = false; A.haut = haut; vu = false; cote = 1; B.add('arrivee'); }, partir() { va = true; },
    pas(dt) { if (!A.on) return; if (va) t += dt; const u = Math.min(1, t / duree); A.e = u * u * u * (u * (u * 6 - 15) + 10); if (u > 0.82) B.remove('arrivee'); if (u >= 1) A.on = false; },
    // v : la caméra normale du jeu { yaw, pitch, dist } autour du personnage ; le zoom suit une courbe logarithmique, la descente paraît régulière
    vue(v) { const e = A.e; return { yaw: v.yaw + (1 - e) * tour * cote, pitch: A.haut + (v.pitch - A.haut) * e, dist: Math.exp(Math.log(loin) + (Math.log(v.dist) - Math.log(loin)) * Math.pow(e, 0.85)) }; },
    // cherche le départ le plus rasant d'où le relief ne gêne pas, en tournant d'un côté ou de l'autre ; sol(x, z) : hauteur du terrain
    degager(v, f, sol) { if (vu) return; vu = true; const garde = A.e; let mieux = null;
      for (let h = haut; h < 1.25 && !mieux; h += 0.07) for (const s of [1, -1, 1.7, -1.7, 2.6, -2.6]) { A.haut = h; cote = s; let ok = true; for (let e = 0; e < 0.95 && ok; e += 0.1) { A.e = e; const w = A.vue(v), c = Math.cos(w.pitch) * w.dist, m = Math.sin(w.pitch) * w.dist; for (let k = 0.15; k <= 1.01 && ok; k += 0.085) if (f.y + m * k < sol(f.x + Math.sin(w.yaw) * c * k, f.z + Math.cos(w.yaw) * c * k) + Math.min(14, w.dist * 0.16) * k) ok = false; } if (ok) { mieux = [h, s]; break; } }
      [A.haut, cote] = mieux || [1.1, 1]; A.e = garde; } };
  let t = 0, va = false, vu = false, cote = 1; return A;
}
// Le navigateur n'autorise le son et le plein écran qu'après un geste : on attend le premier toucher ou la première touche
export function premierGeste(f) { const g = () => { removeEventListener('pointerup', g, true); removeEventListener('keydown', g, true); f(); }; addEventListener('pointerup', g, true); addEventListener('keydown', g, true); }
// Demande au navigateur de ne pas effacer la sauvegarde quand il manque de place (à appeler au premier geste ; Safari ne garantit rien)
export function garder() { const s = navigator.storage; if (s?.persisted && s.persist) s.persisted().then(p => p || s.persist()).catch(() => {}); }
