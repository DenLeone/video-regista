#!/usr/bin/env bash
# Check del bot (11/12, Step 2): typecheck + test di telegram/ su una COPIA PULITA del repo, senza node_modules,
# come gira davvero in .github/workflows/bot.yml (che non fa npm install). Lo stesso script gira in CI e in
# `npm run app:check` (dentro `npm run controlli`): dopo la #63 il bot è caduto su main perché un modulo importato
# da regista.mjs voleva zod, e in locale node_modules lo nascondeva.
# Copia = file tracciati + file nuovi non ignorati (le modifiche non ancora committate contano).
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
DIR=$(mktemp -d "${TMPDIR:-/tmp}/bot-check-XXXXXX")
trap 'rm -rf "$DIR"' EXIT
cd "$ROOT"
git ls-files -z -co --exclude-standard | tar --null -T - -cf - 2>/dev/null | tar -xf - -C "$DIR"
cd "$DIR"
if [ -e node_modules ]; then echo "bot-check: node_modules nella copia pulita" >&2; exit 1; fi
t0=$SECONDS
npx --yes -p typescript@5.9.3 tsc -p telegram/tsconfig.json --noEmit
node --experimental-strip-types --import ./telegram/test/register.mjs --test telegram/test/*.test.ts
echo "bot-check: copia pulita senza node_modules, tipi e test ok in $(( SECONDS - t0 )) s"
