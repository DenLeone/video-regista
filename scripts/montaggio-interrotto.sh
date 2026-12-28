#!/usr/bin/env bash
# montaggio-interrotto.sh (28/12): dopo uno step «Monta» o «Riunisce» fallito. Se il Regista ha già detto l'esito al bot non fa niente;
# se no (ucciso da GitHub allo scadere del tempo, o dal sistema per la memoria) lo dice qui, con l'ultima fase, e salva il registro su Drive.
temp="${RUNNER_TEMP:-/tmp}"
[ ! -f "$temp/regista-avvisato" ] || exit 0
[ ! -f "$temp/richiesta.env" ] || . "$temp/richiesta.env"
reg=$(ls -t "$temp"/registri/registro-*.txt 2>/dev/null | head -n1)
ultima=$(grep -a '\[fase\]' "${reg:-/dev/null}" 2>/dev/null | tail -n1 | sed 's/.*\[fase\] //' | cut -c1-160)
causa="il montaggio si è interrotto prima della fine (tempo massimo o memoria finita)${ultima:+. Ultima fase: $ultima}"
echo "montaggio interrotto senza esito: $([ -n "$ultima" ] && echo 'ultima fase mandata al bot' || echo 'nessuna fase nel registro')"
if [ -n "$reg" ]; then
  rclone copyto "$reg" "gdrive:${DIR_REGISTRI:-12 · Risorse/_registri}/$(basename "$reg")" > /dev/null 2>&1 \
    && echo "registro parziale su Drive" || echo "::warning::registro parziale non salvato su Drive"
fi
jq -n --arg n "${CARTELLA:-—}" --arg r "${RICHIESTO:-}" --arg u "${RUN_URL:-}" --arg id "${GITHUB_RUN_ID:-}" --arg c "$causa" \
  '{tipo: "esito", esito: "⚠️ non montato", nome: $n, richiesto: $r, ok: false, run_url: $u, run_id: $id, testo: ("Errore: " + $c), info: {errore: $c}}' \
  | bash "$(dirname "${BASH_SOURCE[0]}")/avvisa-bot.sh"
