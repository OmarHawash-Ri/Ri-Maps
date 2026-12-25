#!/usr/bin/env bash
# Builds the whole website into site-dist/: the front page, and the app under /app/. Any static host can serve it.
# SITE=https://example.com sets the address used for link previews. BASE=/ri-maps/ is for an address with a folder,
# as GitHub gives. Once the project is on GitHub, the download buttons point at its releases (or set REPO=owner/name).
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf site-dist
BASE="${BASE:-/}"
REPO="${REPO:-$(git remote get-url origin 2>/dev/null | sed -nE 's#.*github\.com[^:/]*[:/]([^/]+/[^/]+)$#\1#p' | sed 's/\.git$//' || true)}"
REPO="${REPO:-OmarHawash-Ri/Ri-Maps}"
BASE="$BASE" npx vite build --mode site
cp -r site/index.html site/privacy.html site/404.html site/site.css site/site.js site/_headers site/media site-dist/
cp public/icon.svg public/icon-192.png public/icon-512.png site-dist/
cp node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2 site-dist/geist.woff2
rm -f site-dist/app/_redirects
# Spotify comes back to /app/callback after signing in.
mkdir -p site-dist/app/callback site-dist/download
cp site-dist/app/index.html site-dist/app/callback/index.html
cp release/Ri-Maps.apk site-dist/download/ri-maps.apk
apk=$(( ($(stat -c %s release/Ri-Maps.apk) + 524288) / 1048576 ))
if [ -n "$REPO" ]; then
  apkurl="https://github.com/$REPO/releases/latest/download/Ri-Maps.apk"
  ipatext="The full app, with Apple’s map, widgets and spoken turns. It isn’t in the App Store yet, so you install the file yourself with AltStore or Sideloadly. On a free Apple account it needs renewing every 7 days."
  ipaaction="<a class=\"button\" href=\"https://github.com/$REPO/releases/latest\">$(cat site/apple.svg)Get it on GitHub</a>"
else
  apkurl="/download/ri-maps.apk"
  ipatext="The full iPhone app, with Apple’s map, widgets and spoken turns over your music, is on its way."
  ipaaction='<span class="soon">Coming soon</span>'
fi
python3 - "$apkurl" "$apk" "$ipatext" "$ipaaction" "${SITE:-}" "$BASE" <<'PY'
import re, sys
apkurl, apk, ipatext, ipaaction, site, base = sys.argv[1:]
for name in ['index.html', 'privacy.html', '404.html']:
    page = open(f'site-dist/{name}').read()
    for mark, value in [('%APKURL%', apkurl), ('%APK%', apk), ('%IPATEXT%', ipatext), ('%IPAACTION%', ipaaction), ('%SITE%', site.rstrip('/'))]:
        page = page.replace(mark, value)
    open(f'site-dist/{name}', 'w').write(re.sub(r'(href|src|poster)="/(?!/)', rf'\1="{base}', page))
PY
touch site-dist/.nojekyll
cp site/robots.txt site/sitemap.xml site/llms.txt site-dist/
# Lets Bing and others be told at once when a page changes (indexnow.org).
cp site/indexnow.key "site-dist/$(cat site/indexnow.key).txt"
# GitHub serves a domain of our own when this file names it.
host="${SITE#*://}"; host="${host%%/*}"
case "$host" in ''|*.github.io) ;; *) echo "$host" > site-dist/CNAME ;; esac
echo "Built site-dist ($(du -sh site-dist | cut -f1))"
