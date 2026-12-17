# Button

Le bouton : un rectangle de `pitch-major` de haut, contour `stroke-hair`, libellé en `label` (mono, capitales).

**Fournir** : un libellé verbe d'abord (« Exporter », « Nouvelle feuille »), éventuellement un glyphe `.bp-glyph` (`+`, `×`, `→`, `↓`) avant le texte.

- `.bp-btn` : secondaire, `paper-raised` contour `line-strong`, survol `accent-wash`.
- `.bp-btn--primary` : aplat `accent`, texte `on-accent`. **Un seul par vue.**
- `.bp-btn--ghost` : contour pointillé, pour les actions de repli.
- `.bp-btn--danger` : texte et contour `redline`, toujours avec un verbe explicite.
- `.bp-btn--sm` : 32px, dans les tableaux et barres d'outils.
- Désactivé : hachures `line`, texte `ink-subtle` — la hachure dit « hors service » comme sur un plan.
- Pression : décalage de 1px, aucune ombre. Focus : `focus` en `stroke-rule`, décalé de 2px.
