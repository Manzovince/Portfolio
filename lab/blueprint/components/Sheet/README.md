# Sheet

La feuille : le support de toute page Blueprint, une grille de construction encadrée d'un double trait et de coordonnées de zone.

**Fournir** : le contenu, posé dans `.bp-sheet__frame`. Les coordonnées (`.bp-sheet__x` en chiffres, `.bp-sheet__y` en lettres) sont optionnelles et décoratives.

- `.bp-grid` dessine la grille mineure (`pitch-minor`, `grid-minor`) et majeure (`pitch-major`, `grid-major`). `.bp-grid--major` n'en garde que le pas majeur pour les zones chargées.
- `.bp-axis` trace une ligne d'axe (trait mixte, `line`) ; `.bp-rule` un séparateur plein (`line-strong`).
- Cadre extérieur en `stroke-rule` et `ink`, cadre intérieur en `stroke-hair` et `line-strong`.

**À faire** : aligner chaque élément sur un multiple de `pitch-minor`. **À éviter** : poser la grille sous du texte long ; utiliser `paper-raised` pour lui donner un fond plein.
