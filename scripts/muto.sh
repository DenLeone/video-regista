#!/usr/bin/env bash
# muto.sh <comando…> (16/11): il repo è PUBBLICO e i log dei giri li legge chiunque. Qui il comando gira con
# tutto l'output in un registro che va SOLO su Drive (12 · Risorse/_registri); nel log di GitHub passano solo
# fasi, tempi, avvisi ed errori (righe brevi, mai trascrizioni, descrizioni o testi dei video).
# Uscita: quella del comando.
# MUTO_SOLO (28/12, doc169 e tre-reel): un'espressione; passano solo le righe che combaciano, qualunque cosa scriva il comando
set -o pipefail
# fuori da work/: il Regista la svuota all'inizio (16/11: il registro spariva e non arrivava su Drive)
_MUTO_DIR="${RUNNER_TEMP:-/tmp}/registri"  # MAI «CARTELLA»: è la variabile del Regista (16/11: la sovrascriveva)
mkdir -p "$_MUTO_DIR"
# 🔒 22/12: cartella, brief e correzione non escono nemmeno dentro un avviso o un errore. Prima del taglio a 200 caratteri:
# un testo tagliato a metà non combacia più con le maschere di GitHub (::add-mask::)
# 28/12: riga per riga, subito. mawk legge a blocchi (serve -W interactive) e `cut` scrive a blocchi: le fasi uscivano tutte insieme alla
# fine, e i giri fermati a 45 minuti (4 tra l'1 e il 15/12) non hanno lasciato nemmeno una riga. Il taglio a 200 lo fa awk
# 28/12: via anche il comando di un «Command failed», i percorsi di Drive e i nomi dei file del girato, che le variabili non dicono
# niente `| grep -q` qui: con pipefail, se grep chiude prima, awk muore di SIGPIPE e ogni tanto si tornava ai blocchi
_muto_awk=(awk); if [[ $(awk -W version 2>/dev/null) == *mawk* ]]; then _muto_awk=(awk -W interactive); fi
_muto_oscura() {
  "${_muto_awk[@]}" 'BEGIN { n = split(ENVIRON["CARTELLA"] "\n" ENVIRON["RICHIESTO"] "\n" ENVIRON["ARCHIVIO"] "\n" ENVIRON["BRIEF_EXTRA"] "\n" ENVIRON["CORREZIONE"] "\n" ENVIRON["SORGENTE"] "\n" ENVIRON["BRIEF"], v, "\n") }
    { for (i = 1; i <= n; i++) { t = v[i]; gsub(/^[ \t\r]+|[ \t\r]+$/, "", t); if (length(t) < 4) continue
        resto = $0; fatto = ""
        while ((p = index(resto, t)) > 0) { fatto = fatto substr(resto, 1, p - 1) "***"; resto = substr(resto, p + length(t)) }
        $0 = fatto resto }
      sub(/Command failed:.*/, "Command failed (dettagli nel registro su Drive)"); sub(/gdrive:.*/, "gdrive:***")
      gsub(/[^\/:«“"(]*\.([mM][pP]4|[mM][oO][vV]|[mM]4[vV]|[mM][kK][vV]|[mM][pP]3|[mM]4[aA]|[wW][aA][vV]|[jJ][pP][eE]?[gG]|[pP][nN][gG]|[hH][eE][iI][cC]|[wW][eE][bB][pP])/, "***")
      print substr($0, 1, 200); fflush() }'
}
_muto_pezzo="${PEZZO:+-pezzo${PEZZO%%/*}}"
_MUTO_REG="$_MUTO_DIR/registro-${GITHUB_WORKFLOW:-giro}-${GITHUB_RUN_ID:-0}-${GITHUB_RUN_ATTEMPT:-1}-${GITHUB_JOB:-job}${_muto_pezzo}${DOC_FASE:+-$DOC_FASE}.txt"
_MUTO_REG="$_MUTO_DIR/$(basename "$_MUTO_REG" | tr ' ' '_')"
_muto_filtro='\[fase\]|\] tempi:|\] fatto|\] archivio:|\] lancio da 05:|\] parlato più recente:|\] B-roll dall.archivio|\] riordino|##\[|::(error|warning)|Error:|ERRORE|[Nn]on riuscit|[Ff]allit|HTTP [0-9]{3}|exit code'
"$@" 2>&1 | tee -a "$_MUTO_REG" \
  | grep --line-buffered -E "${MUTO_SOLO:-$_muto_filtro}" \
  | _muto_oscura
_muto_stato=${PIPESTATUS[0]}
_muto_dove="${DIR_REGISTRI:-12 · Risorse/_registri}"
if command -v rclone >/dev/null 2>&1 && rclone copyto "$_MUTO_REG" "${REGISTA_REMOTE:-gdrive}:$_muto_dove/$(basename "$_MUTO_REG")" >/dev/null 2>&1; then
  echo "registro completo su Drive: $_muto_dove/$(basename "$_MUTO_REG")"
else
  echo "registro completo non salvato su Drive"
fi
exit "$_muto_stato"
