#!/usr/bin/env bash
# rclone a versione fissa, con l'impronta controllata (29/12). Prima ogni giro eseguiva da root l'ultimo install.sh del sito, sulla stessa
# macchina che subito dopo riceve l'accesso a Drive. Per aggiornare: versione e impronta (SHA256SUMS della release su GitHub), anche nel Dockerfile.
set -euo pipefail
VERSIONE=1.76.1
IMPRONTA=76e009a1d5d9325eeec3f9e0f6140c48f7b06a8cc66cec4d8ce8f1024ffa6c31
command -v rclone > /dev/null && exit 0
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
curl -fsSL --retry 4 --retry-all-errors --max-time 120 -o "$dir/r.zip" "https://github.com/rclone/rclone/releases/download/v$VERSIONE/rclone-v$VERSIONE-linux-amd64.zip"
echo "$IMPRONTA  $dir/r.zip" | sha256sum -c --quiet
unzip -q -j "$dir/r.zip" "rclone-v$VERSIONE-linux-amd64/rclone" -d "$dir"
$([ "$(id -u)" = 0 ] || echo sudo) install -m 755 "$dir/rclone" /usr/local/bin/rclone
