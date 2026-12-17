# Panel

Le panneau : la carte de Blueprint. Un rectangle `paper-raised` cerné de `line-strong`, avec en-tête de `pitch-major`, corps, pied séparé par un trait pointillé.

**Fournir** : un label d'en-tête, une référence courte (`.bp-panel__ref`, `D-04`, `A3`), un corps, des actions de pied facultatives.

- `.bp-marks` ajoute deux repères d'angle (haut-gauche, bas-droite) en `line-strong`, débordant de `mark-size` : à réserver au panneau qui a le focus de la vue.
- Pas d'ombre : un panneau se détache par son trait et son fond, jamais par une élévation.
- Avec `.bp-construct` (ou `--long` pour le panneau principal), ses bords se prolongent en lignes de construction : voir `Construction`.
