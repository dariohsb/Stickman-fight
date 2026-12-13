#!/usr/bin/env bash
# Builds the PEGI 12 edition for web portals such as CrazyGames:
#   dist/crazygames/index.html  (the game with the PEGI 12 switch always on)
#   dist/huesos-rotos-crazygames.zip  (index.html at the root, ready to upload)
set -euo pipefail
cd "$(dirname "$0")/.."
out=dist/crazygames
rm -rf "$out" && mkdir -p "$out"
python3 - <<'PY'
src=open('index.html',encoding='utf-8').read()
a="const ED12=/[?&]pegi=12(&|$)/.test(location.search)||false;"
assert src.count(a)==1, 'PEGI 12 switch not found'
open('dist/crazygames/index.html','w',encoding='utf-8').write(src.replace(a,"const ED12=true;"))
PY
rm -f dist/huesos-rotos-crazygames.zip
(cd "$out" && python3 -c "import zipfile;z=zipfile.ZipFile('../huesos-rotos-crazygames.zip','w',zipfile.ZIP_DEFLATED);z.write('index.html');z.close()")
echo "Listo: $out/index.html y dist/huesos-rotos-crazygames.zip"
