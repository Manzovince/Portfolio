# Blueprint

Design system « planche à dessin » : grille de 8px, trait, cotes, lignes de construction, zéro arrondi. Cinq thèmes : Papier, Sépia, Océan, Forêt, Carbone.

## Démarrer

Ouvrir dans un navigateur, sans serveur :

- `examples/vitrine.html` : la vitrine complète du système
- `examples/pavillon.html` : une page d'application en situation
- `components/index.html` : le catalogue des 15 composants, avec sélecteur de thème

Les polices viennent de Google Fonts : il faut une connexion pour les voir.

## Modifier

```sh
python3 scripts/build.py   # régénère tokens.css, les aperçus et les pages
python3 scripts/check.py   # contrastes WCAG par thème, rayons, composants complets
```

- Les valeurs sont dans `tokens.json`.
- Le CSS est dans `components/bundle.css`.
- Le guide de marque est dans `GUIDE.md`.
- Les instructions pour Claude Code sont dans `CLAUDE.md`.

## Utiliser dans un projet

```html
<link rel="stylesheet" href="blueprint/tokens.css">
<link rel="stylesheet" href="blueprint/components/bundle.css">
```

Poser `data-theme="papier"` (ou `sepia`, `ocean`, `foret`, `carbone`) sur `<html>`, puis composer avec les classes `bp-*` documentées dans `components/<Composant>/README.md`.
