#!/usr/bin/env bash
# avvisa-bot.sh (28/12): manda al bot il JSON letto da stdin (NOTIFY_URL, NOTIFY_TOKEN). Riprova da solo su rete, 429 e 5xx con l'attesa
# che raddoppia (1, 2, 4, 8 s). Mai un errore per chi chiama; se non passa lo scrive nel log col solo codice (repo pubblico: niente testi né indirizzi).
[ -n "${NOTIFY_URL:-}" ] || exit 0
codice=$(curl -s --connect-timeout 10 --max-time 20 --retry 4 --retry-connrefused -o /dev/null -w '%{http_code}' -X POST "$NOTIFY_URL" \
  -H 'content-type: application/json' -H "x-regista-token: ${NOTIFY_TOKEN:-}" --data-binary @- 2>/dev/null) || true
case "$codice" in
  2*) ;;
  *) echo "::warning::avviso al bot non arrivato (HTTP ${codice:-000})" ;;
esac
exit 0
