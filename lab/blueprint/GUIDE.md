Blueprint est un système de planche à dessin : chaque interface est une feuille quadrillée sur laquelle on construit, au trait, avec des cotes, des repères et un cartouche. Rien n'est arrondi, rien ne flotte : tout se pose sur la grille.

## Principes

1. **La grille d'abord.** Toute dimension est un multiple de `pitch-minor` (8px). Hauteur des contrôles = `pitch-major` (40px = 5 pas). Les hauteurs de ligne du texte sont des multiples de 8.
2. **Zéro rayon.** `radius-0` est le seul rayon. Pas de cercle, pas de pilule : un choix exclusif est un losange, un repère est un carré.
3. **Le trait plutôt que l'ombre.** Aucune ombre portée. Un élément se détache par son contour (`stroke-hair`, `stroke-rule`) et son fond (`paper-raised`), jamais par une élévation.
4. **Montrer la construction.** Les bords des éléments se prolongent en lignes de construction (`.bp-construct`), comme sur une épure : on voit que tout s'aligne sur la même grille. Lignes d'axe (`.bp-axis`), repères d'angle (`.bp-marks`), cotes (`Dimension`) et hachures (`.bp-hatch`) complètent le langage : chacun mesure, désigne ou signale quelque chose.
5. **Un crayon par thème.** `accent` est la seule couleur d'identité d'un thème ; tout le reste est papier, grille et encre.

## Thèmes

Cinq thèmes partagent les mêmes noms de tokens ; seul le papier change. Basculer avec `data-theme` sur `<html>`.

| Thème | Papier | Encre | Crayon (`accent`) |
| --- | --- | --- | --- |
| `papier` (défaut) | crème de calque | bleu-noir | bleu crayon |
| `sepia` | papier d'archive | brun | terre de Sienne |
| `ocean` | bleu de cyanotype | blanc | jaune craie |
| `foret` | vert sapin | blanc vert | vert lime |
| `carbone` | graphite | blanc | cyan DAO |

- `paper` est le sol ; `paper-raised` les panneaux et champs ; `paper-sunken` les pistes, le code et les en-têtes de tableau.
- `grid-minor` et `grid-major` ne servent qu'à la grille. `line` trace la construction (décor, sans exigence de contraste) ; `line-strong` trace tout ce qui délimite un contrôle (3:1 minimum).
- Texte : `ink` pour le courant, `ink-muted` pour le secondaire — 4,5:1 sur `paper`, `paper-raised` et `paper-sunken` dans chaque thème. `ink-subtle` est réservé aux marques (coordonnées, graduations), jamais au texte qu'on doit lire.
- `accent` est aussi lisible comme texte (liens, onglet actif). Sur un aplat `accent`, écrire en `on-accent`.
- États : `ok`, `warn`, `redline`. Chacun s'accompagne toujours d'un mot ou d'un glyphe (`✓`, `!`, `×`) ; la couleur ne porte jamais l'information seule.

## Typographie

Trois voix, comme sur une planche :

- **Titrage** — Barlow Condensed (`--font-display`) : `display-xl` pour le titre de feuille (capitales), `display` pour les sections, `title` pour les panneaux.
- **Texte** — IBM Plex Sans (`--font-sans`) : `body` 15/24 pour le courant, `body-sm` 13/16 pour l'aide et les tableaux, `heading` pour les intertitres.
- **Annotation** — IBM Plex Mono (`--font-mono`) : `label` (11px, capitales, interlettrage 0,08em) pour les labels, boutons, en-têtes et cartouche ; `annot` pour les valeurs de cote, coordonnées et numéros ; `code` pour les valeurs techniques.

Les trois familles sont servies par Google Fonts (chargées en tête de `components/bundle.css`).

## Rédaction

- Labels courts, en capitales, au nom : « ÉCHELLE », « RÉVISION », « LONG. MM ».
- Boutons : un verbe d'abord, à l'infinitif ou à l'impératif court : « Exporter », « Nouvelle feuille ».
- Nombres à la française : virgule décimale, espace des milliers (`1 240,00`), unités explicites dans l'en-tête de champ ou de colonne. Dates ISO (`2026-10-24`).
- Repères numérotés sur deux chiffres (`01`, `02`), feuilles en `04 / 12`, références de détail en `D-04`.
- Ton technique et précis, sans emphase. Pas d'emoji.

## Espacement et mise en page

- Échelle : `space-0.5` (4), `space-1` (8), `space-2` (16), `space-3` (24), `space-5` (40), `space-10` (80). Les noms comptent des pas mineurs.
- Contrôles : `pitch-major` de haut, `space-2` de padding horizontal. Panneaux : `space-3` de padding. Sections : `space-5` d'écart.
- Une page est une `Sheet` : cadre `stroke-rule` en `ink`, cadre intérieur `stroke-hair` en `line-strong`, grille dessous. Les zones de lecture longue reposent sur `paper-raised`, pas sur la grille.

## Trait, formes et états

- `stroke-hair` (1px) pour construire et cerner ; `stroke-rule` (2px) pour le cadre de feuille, l'onglet actif, l'erreur et le focus. `mark-size` (8px) règle repères d'angle, flèches de cote et graduations.
- Survol : fond `accent-wash`. Pression : décalage de 1px. Désactivé : hachures `line` et texte `ink-subtle`.
- Focus clavier : contour plein `focus` en `stroke-rule`, décalé de 2px, au moins 3:1 sur chaque surface du thème.
- Mouvement : minimal et en escalier (`steps()`), jamais d'élasticité.

## Lignes de construction

- Mettre `.bp-construct` sur les panneaux, cartouches, tableaux et notes : leurs bords se prolongent de 32px en `line-strong`, estompés.
- L'élément principal d'une vue prend `.bp-construct--long` ; un ou deux éléments qui structurent la page prennent `.bp-construct--full`, dont les bords traversent tout le conteneur `.bp-canvas` en `line`.
- Rangées de boutons : `--v` (seulement les verticales). Piles de notes ou de lignes : `--h`.
- Les prolongements débordent de la boîte : laisser au moins `--bp-ext-x` d'air autour, et `overflow-x: clip` sur `body`.
- Jamais sur un conteneur qui défile : le prolongement s'y ajouterait au défilement. Les lignes vont sur une enveloppe, le défilement sur un enfant.
- Placer les éléments sur des multiples de `pitch-minor` : les lignes de deux éléments voisins doivent tomber sur la même droite.

## Iconographie

Pas de jeu d'icônes : des glyphes typographiques en mono, comme des annotations — `+` ajouter, `×` supprimer ou erreur, `✓` validé, `!` attention, `i` information, `→` suivant, `↓` exporter, `Ø` diamètre, `±` tolérance. Les formes graphiques (losange, carré plein, flèche de cote) sont construites en CSS à partir des tokens.

## Consommer le système

Charger `tokens.css` puis `components/bundle.css`, poser `data-theme` sur `<html>`, et composer avec les classes `bp-*` documentées dans chaque composant. Aucune bibliothèque JavaScript n'est requise.
