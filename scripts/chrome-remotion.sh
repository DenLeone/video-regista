#!/usr/bin/env bash
# chrome-remotion.sh (11/12, Step 3): Chrome Headless Shell di Remotion (~92 MB) in cache tra un giro e l'altro.
# Remotion lo scaricava dentro render/QA a ogni giro, e `npm ci` svuota node_modules: la cache sta fuori
# (~/.cache/regista-chrome, chiave = package-lock.json nel workflow, quindi cambia con la versione di Remotion)
# e qui si rimette in node_modules/.remotion, dove Remotion lo cerca. Non ferma mai il giro: se qualcosa non va,
# il browser si scarica come prima. Va lanciato DOPO npm ci. Nel log solo numeri.
CACHE="${CHROME_CACHE_DIR:-$HOME/.cache/regista-chrome}"
DEST="${REMOTION_DIR:-node_modules/.remotion}"
t0=$SECONDS
if [ -d "$CACHE/chrome-headless-shell" ]; then
  mkdir -p "$DEST" && cp -a "$CACHE/chrome-headless-shell" "$DEST/" \
    && echo "chrome di Remotion: dalla cache ($(( SECONDS - t0 )) s)" && exit 0
  rm -rf "$DEST/chrome-headless-shell"
fi
if npx --no-install remotion browser ensure > /dev/null 2>&1 && [ -d "$DEST/chrome-headless-shell" ]; then
  mkdir -p "$CACHE" && cp -a "$DEST/chrome-headless-shell" "$CACHE/" || true
  echo "chrome di Remotion: scaricato e messo in cache ($(( SECONDS - t0 )) s)"
else
  echo "::warning::chrome di Remotion non messo in cache: si scarica dentro il render"
fi
exit 0
