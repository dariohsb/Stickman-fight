#!/usr/bin/env bash
# Builds the CrazyGames edition (in English, PEGI 12, CrazyGames SDK v3, fonts embedded):
#   dist/crazygames/index.html  (PEGI 12 switch and SDK switch always on, no external fonts)
#   dist/huesos-rotos-crazygames.zip  (index.html at the root, ready to upload)
set -euo pipefail
cd "$(dirname "$0")/.."
out=dist/crazygames
rm -rf "$out" && mkdir -p "$out"
python3 - <<'PY'
import base64
src=open('index.html',encoding='utf-8').read()
def rep(a,b):
    global src
    assert src.count(a)==1, 'not found: '+a[:60]
    src=src.replace(a,b)
rep("const ED12=/[?&]pegi=12(&|$)/.test(location.search)||false;","const ED12=true;")
rep("const CGB=/[?&]cg=1(&|$)/.test(location.search)||false;","const CGB=true;")
# fonts: Latin subset inlined instead of Google Fonts
b64=lambda f:base64.b64encode(open('tools/fonts/'+f,'rb').read()).decode()
rng="U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"
css=("<style>@font-face{font-family:'Bungee';font-style:normal;font-weight:400;font-display:swap;src:url(data:font/woff2;base64,%s) format('woff2');unicode-range:%s}"
     "@font-face{font-family:'Rubik';font-style:normal;font-weight:400 800;font-display:swap;src:url(data:font/woff2;base64,%s) format('woff2');unicode-range:%s}</style>")%(b64('bungee-latin.woff2'),rng,b64('rubik-latin.woff2'),rng)
rep('<link rel="preconnect" href="https://fonts.googleapis.com">\n','')
rep('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n','')
rep('<link href="https://fonts.googleapis.com/css2?family=Bungee&family=Rubik:wght@400;600;800&display=swap" rel="stylesheet">',css)
open('dist/crazygames/index.html','w',encoding='utf-8').write(src)
PY
# English: the portal edition is in English (tools/i18n)
python3 tools/i18n/apply.py < "$out/index.html" > "$out/en.html" && mv "$out/en.html" "$out/index.html"
rm -f dist/huesos-rotos-crazygames.zip
(cd "$out" && python3 -c "import zipfile;z=zipfile.ZipFile('../huesos-rotos-crazygames.zip','w',zipfile.ZIP_DEFLATED);z.write('index.html');z.close()")
echo "Listo: $out/index.html y dist/huesos-rotos-crazygames.zip"
