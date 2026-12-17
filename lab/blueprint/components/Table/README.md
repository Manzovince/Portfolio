# Table

Le tableau : une nomenclature à cellules entièrement tracées, chaque ligne de 32px (4 pas).

**Fournir** : un `<table class="bp-table">` avec `<thead>`. Mettre `.num` sur les colonnes numériques (mono, chiffres tabulaires, alignés à droite).

- En-têtes en `label` sur `paper-sunken` ; corps en `body-sm` sur `paper-raised` ; tous les traits en `line-strong`.
- Survol et ligne choisie (`aria-selected="true"`) : `accent-wash`, avec un trait `accent` en tête de ligne pour la sélection.
- Première colonne : le numéro de repère, qui renvoie aux `Callout` de la vue.
