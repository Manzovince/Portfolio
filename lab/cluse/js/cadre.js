// Cadrage quand l'écran est plus haut que large (téléphone droit) : on ouvre l'angle vertical pour garder assez de paysage sur les côtés, sans dépasser environ 72°.
// k : part de la largeur perdue que l'on rattrape (0 : rien, 1 : toute)
const demi = Math.PI / 360;
export const angleVertical = (fov, aspect, k = 0.75) => { if (aspect >= 1) return fov; const t = Math.tan(fov * demi); return Math.atan(Math.max(t, Math.min(0.72, t * Math.pow(aspect, -k)))) / demi; };
