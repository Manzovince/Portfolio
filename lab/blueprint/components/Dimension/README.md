# Dimension

La cote : une ligne de dimension avec lignes d'attache, flèches et valeur. Elle mesure un élément, une largeur de colonne, un écart.

**Fournir** : la largeur (ou hauteur pour `.bp-dim--v`) via le conteneur, et la valeur dans `.bp-dim__val`, en `annot`, virgule décimale, unité implicite ou explicite (`320,00`, `160 ±0,5`, `Ø 24`).

- Trait et flèches en `line-strong`, flèche longue de `mark-size`. Valeur en `ink`.
- `.bp-dim--accent` passe la cote en `accent` : réservé à la cote qu'on veut faire lire en premier, une par vue.

**À éviter** : des cotes décoratives qui ne mesurent rien de réel ; une cote qui croise du texte.
