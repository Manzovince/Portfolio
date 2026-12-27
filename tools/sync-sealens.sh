#!/bin/bash
# Copies sealens.art (its own repo) into apps/sealens, served at /sealens/.
# Run it again after any change to sealens.art (prints sold in tirages.json included),
# then commit and push. Never edit apps/sealens by hand.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
src="${1:-$here/../../Sealens_ALL/Sealens}"
dest="$here/apps/sealens"

[ -f "$src/tirages.json" ] || { echo "sealens.art not found in $src" >&2; exit 1; }
mkdir -p "$dest"
rsync -a --delete --exclude .git --exclude .gitignore --exclude .DS_Store "$src/" "$dest/"

# Sharing image and print links point to this copy; the canonical stays sealens.art
perl -pi -e 's#https://sealens\.art/photos/#https://manzovince.com/sealens/photos/#; s#^(\s*)(<meta property="og:url")#$1<link rel="canonical" href="https://sealens.art/">\n$1$2#' "$dest/index.html"
perl -pi -e 's#https://sealens\.art/\#tirages#https://manzovince.com/sealens/\#tirages#' "$dest/script.js"

grep -q 'rel="canonical"' "$dest/index.html"
grep -q 'manzovince.com/sealens/photos/' "$dest/index.html"
grep -q 'manzovince.com/sealens/#tirages' "$dest/script.js"
echo "apps/sealens is up to date"
