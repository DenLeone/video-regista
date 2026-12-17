#!/usr/bin/env bash
# Strumenti in cache, prima di apt (lo chiama scripts/programma-video.sh, non questo file).
# Il ffmpeg GPL da GitHub, se c'è, va davanti a quello di Ubuntu: ha arnndn, loudnorm,
# vidstab, libass e libvmaf. Se lo scarico fallisce non si chiama apt da qui: ci pensa
# programma-video.sh, e solo per ffmpeg. In cache anche Montserrat, Source Sans 3,
# PySceneDetect (opencv headless) e auto-editor. Niente Demucs né GPU.
# Il montaggio non cambia: questi programmi devono solo essere nel PATH.
set -euo pipefail

QUI=$(cd "$(dirname "$0")" && pwd)
DIR="${STRUMENTI_DIR:-$HOME/opt/regista-strumenti}"
# build condivisa: i binari statici sono 165 MB l'uno e triplicano la cache
FFMPEG_URL="${FFMPEG_URL:-https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-n8.1-latest-linux64-gpl-shared-8.1.tar.xz}"
INIZIO=$(date +%s)
mkdir -p "$DIR/ffmpeg" "$DIR/fonts" "$DIR/pip"
log() { echo "[strumenti] $*"; }

scarica() {
  local url="$1" dest="$2"
  curl -fL --retry 3 --retry-all-errors --retry-delay 2 --connect-timeout 15 --max-time 180 -o "$dest" "$url"
}

# righe di `ffmpeg -filters`: il nome del filtro è la seconda colonna
ha_filtri() {
  local b="$1" elenco nome
  [ -x "$b" ] || return 1
  elenco="$("$b" -hide_banner -filters 2>/dev/null || true)"
  for nome in arnndn vidstabdetect loudnorm ass libvmaf; do
    grep -Eq "(^|[[:space:]])$nome([[:space:]]|$)" <<<"$elenco" || return 1
  done
}

# toglie solo un nostro link, mai il ffmpeg di apt in /usr/bin
togli_link() {
  local link dest
  for link in /usr/local/bin/ffmpeg /usr/local/bin/ffprobe; do
    [ -L "$link" ] || continue
    dest=$(readlink -f "$link" || true)
    case "$dest" in
      "$DIR"/*) sudo rm -f "$link" ;;
    esac
  done
}

FFBIN="$DIR/ffmpeg/bin/ffmpeg"
ffmpeg_cache=0
if ha_filtri "$FFBIN"; then
  ffmpeg_cache=1
  log "ffmpeg già in cache ($("$FFBIN" -version | head -1))"
else
  log "scarico ffmpeg in cache"
  archivio="$DIR/ffmpeg.tar.xz"
  if scarica "$FFMPEG_URL" "$archivio"; then
    rm -rf "$DIR/ffmpeg"
    mkdir -p "$DIR/ffmpeg"
    if tar -xJf "$archivio" -C "$DIR/ffmpeg" --strip-components=1 && ha_filtri "$FFBIN"; then
      ffmpeg_cache=1
    else
      log "la build scaricata non ha i filtri attesi"
    fi
    rm -f "$archivio"
  else
    log "scarico ffmpeg non riuscito"
  fi
fi
if [ "$ffmpeg_cache" = 1 ]; then
  rm -rf "$DIR/ffmpeg/doc" "$DIR/ffmpeg/man" "$DIR/ffmpeg/include" "$DIR/ffmpeg/presets" "$DIR/ffmpeg/bin/ffplay"
  sudo ln -sfn "$FFBIN" /usr/local/bin/ffmpeg
  sudo ln -sfn "$DIR/ffmpeg/bin/ffprobe" /usr/local/bin/ffprobe
  if [ -d "$DIR/ffmpeg/lib" ]; then
    echo "$DIR/ffmpeg/lib" | sudo tee /etc/ld.so.conf.d/regista-ffmpeg.conf >/dev/null
    sudo ldconfig
    if [ -n "${GITHUB_ENV:-}" ]; then
      echo "LD_LIBRARY_PATH=$DIR/ffmpeg/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" >> "$GITHUB_ENV"
    fi
  fi
  if [ -n "${GITHUB_PATH:-}" ]; then echo "$DIR/ffmpeg/bin" >> "$GITHUB_PATH"; fi
  log "ffmpeg in cache davanti a quello di apt"
else
  togli_link
  log "ffmpeg in cache assente: resta quello di apt"
fi

# il filtro arnndn c'è nella build; senza un modello non toglie il rumore della voce
MODELLO="$DIR/ffmpeg/arnndn/std.rnnn"
if [ ! -s "$MODELLO" ]; then
  mkdir -p "$(dirname "$MODELLO")"
  scarica "https://github.com/richardpl/arnndn-models/raw/master/std.rnnn" "$MODELLO" \
    || log "modello arnndn non scaricato: il filtro resta disponibile"
fi
if [ -s "$MODELLO" ]; then
  sudo mkdir -p /usr/local/share/ffmpeg
  sudo ln -sfn "$MODELLO" /usr/local/share/ffmpeg/std.rnnn
  log "modello denoise voce: /usr/local/share/ffmpeg/std.rnnn"
fi

# Montserrat è il font degli stili. Di riserva: Liberation, e DejaVu nel percorso
# che scripts/regista.mjs e scripts/laboratorio.mjs cercano già.
if [ ! -s "$DIR/fonts/Montserrat[wght].ttf" ]; then
  log "scarico Montserrat e i font di riserva"
  scarica "https://github.com/google/fonts/raw/main/ofl/montserrat/Montserrat%5Bwght%5D.ttf" "$DIR/fonts/Montserrat[wght].ttf"
  scarica "https://github.com/google/fonts/raw/main/ofl/montserrat/Montserrat-Italic%5Bwght%5D.ttf" "$DIR/fonts/Montserrat-Italic[wght].ttf" \
    || log "Montserrat corsivo non scaricato: il romano c'è"
  if [ ! -f /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf ] && [ ! -s "$DIR/fonts/DejaVuSans.ttf" ]; then
    if scarica "https://github.com/dejavu-fonts/dejavu-fonts/releases/download/version_2_37/dejavu-fonts-ttf-2.37.tar.bz2" "$DIR/fonts/dejavu.tar.bz2"; then
      tar -xjf "$DIR/fonts/dejavu.tar.bz2" -C "$DIR/fonts" --wildcards --no-anchored 'DejaVuSans.ttf' --wildcards --no-anchored 'DejaVuSans-Bold.ttf'
      find "$DIR/fonts" -name 'DejaVuSans*.ttf' -exec cp -n {} "$DIR/fonts/" \;
      rm -f "$DIR/fonts/dejavu.tar.bz2"
    else
      log "DejaVu non scaricato"
    fi
  fi
else
  log "font già in cache"
fi
# Source Sans 3 è la riserva sans. Liberation, se c'è già sul sistema, si copia in cache.
if [ ! -s "$DIR/fonts/SourceSans3[wght].ttf" ]; then
  scarica "https://github.com/google/fonts/raw/main/ofl/sourcesans3/SourceSans3%5Bwght%5D.ttf" "$DIR/fonts/SourceSans3[wght].ttf" \
    || log "Source Sans non scaricato: restano Montserrat e DejaVu"
fi
if [ ! -e "$DIR/fonts/LiberationSans-Regular.ttf" ] && [ -f /usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf ]; then
  cp -n /usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf \
    /usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf "$DIR/fonts/" 2>/dev/null || true
fi
sudo mkdir -p /usr/local/share/fonts/regista /usr/share/fonts/truetype/dejavu
sudo cp -a "$DIR/fonts/." /usr/local/share/fonts/regista/
if [ ! -f /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf ]; then
  trovato=$(find "$DIR/fonts" -name 'DejaVuSans.ttf' -print -quit || true)
  if [ -n "$trovato" ]; then sudo cp -n "$(dirname "$trovato")"/DejaVuSans*.ttf /usr/share/fonts/truetype/dejavu/; fi
fi
if [ ! -f /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf ]; then
  trovato=$(find "$DIR/fonts" -name 'DejaVuSans-Bold.ttf' -print -quit || true)
  if [ -n "$trovato" ]; then sudo cp -n "$trovato" /usr/share/fonts/truetype/dejavu/; fi
fi
sudo fc-cache -f >/dev/null || true

# PySceneDetect con OpenCV headless (niente finestra) e auto-editor. Il venv è nella
# cartella in cache: al giro dopo i comandi ci sono già e pip non riparte.
export PATH="$DIR/bin:/usr/local/bin:$PATH"
if [ -x "$DIR/venv/bin/scenedetect" ] && [ -x "$DIR/venv/bin/auto-editor" ]; then
  log "PySceneDetect e auto-editor già in cache"
else
  log "installo PySceneDetect e auto-editor"
  if [ ! -x "$DIR/venv/bin/python" ]; then
    rm -rf "$DIR/venv"
    python3 -m venv "$DIR/venv"
  fi
  "$DIR/venv/bin/pip" install --disable-pip-version-check --cache-dir "$DIR/pip" \
    'scenedetect>=0.6,<0.7' opencv-python-headless 'auto-editor'
  # opencv con GUI non serve e pesa: se un extra lo ha tirato dentro, via
  "$DIR/venv/bin/pip" uninstall -y opencv-python >/dev/null 2>&1 || true
fi
# PySceneDetect 0.6 non accetta --version (è il comando `version`): il controllo
# chiesto da Denis passa lo stesso.
mkdir -p "$DIR/bin"
cat > "$DIR/bin/scenedetect" << EOF
#!/bin/bash
if [ "\${1:-}" = "--version" ] || [ "\${1:-}" = "-V" ]; then
  exec "$DIR/venv/bin/scenedetect" version
fi
exec "$DIR/venv/bin/scenedetect" "\$@"
EOF
chmod +x "$DIR/bin/scenedetect"
sudo ln -sfn "$DIR/bin/scenedetect" /usr/local/bin/scenedetect
sudo ln -sfn "$DIR/venv/bin/auto-editor" /usr/local/bin/auto-editor
# il primo avvio di auto-editor scarica il binario dentro il venv: così finisce in cache
"$DIR/venv/bin/auto-editor" --version >/dev/null
rm -rf "$DIR/pip"
if [ -n "${GITHUB_PATH:-}" ]; then
  echo "$DIR/venv/bin" >> "$GITHUB_PATH"
  echo "$DIR/bin" >> "$GITHUB_PATH"
fi
hash -r

echo "--- controllo ---"
echo "ffmpeg: $(command -v ffmpeg || echo assente)"
ffmpeg -hide_banner -filters 2>/dev/null | grep -E 'arnndn|vidstab|loudnorm|libvmaf|\bass\b' || true
scenedetect --version
auto-editor --version
fc-list : family | grep -i -E 'montserrat|liberation|dejavu' | sort -u || true
manca=0
if bash "$QUI/ffmpeg-pronto.sh"; then
  elenco="$(ffmpeg -hide_banner -filters 2>/dev/null || true)"
  if grep -Eq '(^|[[:space:]])libvmaf([[:space:]]|$)' <<<"$elenco"; then
    log "libvmaf presente"
  elif [ "$ffmpeg_cache" = 1 ]; then
    echo "::error::ffmpeg in cache senza libvmaf"; manca=1
  else
    log "libvmaf non c'è nel ffmpeg di apt: la cache non è disponibile"
  fi
elif [ "$ffmpeg_cache" = 1 ]; then
  echo "::error::ffmpeg in cache senza arnndn, vidstab, loudnorm o libass"
  manca=1
else
  # niente ::error: programma-video.sh prova apt solo se questo ffmpeg non c'è
  log "ffmpeg in cache assente: se serve, il giro usa apt"
fi
scenedetect --version >/dev/null || manca=1
auto-editor --version >/dev/null || manca=1
grep -qi montserrat <<<"$(fc-list : family)" || { echo "::error::font Montserrat assente"; manca=1; }
log "fatti in $(( $(date +%s) - INIZIO )) s"
exit "$manca"
