# Construction

Les lignes de construction prolongent les bords d'un élément au-delà de sa boîte, comme les traits d'une épure : elles montrent que tout est aligné sur la même grille.

**Fournir** : la classe `.bp-construct` sur l'élément (elle le passe en `position: relative`). Aucun balisage en plus : un seul `::before` dessine huit segments qui partent exactement des quatre bords et s'estompent vers l'extérieur. Ils ne passent jamais à l'intérieur de la boîte.

- `.bp-construct` : 32px (4 pas) dans les deux sens, en `line-strong` estompé. Le réglage par défaut, pour la plupart des contrôles et panneaux.
- `.bp-construct--long` : `space-10` dans les deux sens. Pour l'élément principal d'une vue.
- `.bp-construct--full` : les bords traversent tout le conteneur, en `line`. **Exige un parent `.bp-canvas`** (ou `overflow: clip`) qui rogne les lignes ; une ou deux par vue au plus, sur les éléments qui structurent la page.
- `.bp-construct--h` / `--v` : seulement les horizontales ou seulement les verticales. `--v` sur une rangée de boutons, `--h` sur une pile de notes ou de lignes.
- `.bp-construct--strong` : lignes en `accent`, pour un élément sélectionné ou à l'étude (une seule par vue).
- `.bp-construct--flush` : pour une enveloppe sans bordure propre (autour d'un tableau, d'une image) : le prolongement part du bord de la boîte.
- Variables : `--bp-ext-x`, `--bp-ext-y` (longueurs, multiples de `pitch-minor`), `--bp-cl` (couleur, un token), `--bp-bw` (épaisseur de la bordure de l'élément, 1px par défaut), `--bp-lw` (épaisseur du prolongement).

**Alignement** : un pseudo-élément absolu se place depuis le bord intérieur de la bordure ; `.bp-construct` recule donc de `--bp-bw` pour que chaque prolongement continue exactement le bord extérieur. Cartouche, feuille et champ en erreur (bordure `stroke-rule`) sont réglés d'office à 2px ; un composant maison à bordure épaisse doit régler `--bp-bw` et `--bp-lw` lui-même.

**Règles**
- L'élément doit avoir un contour (`stroke-hair`) : la ligne prolonge un bord, elle n'en invente pas.
- Prévoir l'espace : les prolongements débordent de `--bp-ext-x`. En bord de page, mettre `overflow-x: clip` sur `body` ou un `.bp-canvas`.
- `.bp-construct` utilise `::before` ; `.bp-marks` utilise `::after`. Les deux se combinent. Ne pas l'appliquer à un élément qui dessine déjà son propre `::before` (`Tag`, cases à cocher) sans vérifier le rendu.
- Les prolongements sont du décor (`line-strong` estompé, `line` ou `accent`), jamais porteurs d'information. Ils restent plus visibles que la grille, qui ne doit jamais rivaliser avec eux.
