// 🔒 Giri doc169 e tre-reel (28/12): il repo è pubblico e GitHub scrive nel log il valore di ogni `env:` di uno step. Nomi, brief e
// titoli si leggono dal file dell'evento, mai da `env:`; e di quello che stampano gli script escono solo le righe «[pubblico]»
// (MUTO_SOLO in scripts/muto.sh). Tutto il resto sta nel registro su Drive.
import fs from 'node:fs';
import { perLog } from './log-pubblico.mjs';

// { VARIABILE: 'input del workflow' }: riempie solo quelle che mancano, così in locale valgono ancora le variabili d'ambiente
export function datiDaEvento(mappa) {
  let inputs = {};
  try { inputs = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).inputs || {}; } catch { /* in locale non c'è */ }
  for (const [k, input] of Object.entries(mappa)) if (process.env[k] === undefined && inputs[input]) process.env[k] = String(inputs[input]);
}

// una riga che può leggere chiunque: solo fasi, conteggi e durate
export const pubblico = (testo) => console.log(`[pubblico] ${testo}`);

// un errore col motivo che si può dire a tutti; `dettaglio` (nomi, percorsi) va solo nel registro
export const errore = (motivo, dettaglio = '') => Object.assign(new Error(dettaglio ? `${motivo}: ${dettaglio}` : motivo), { pubblico: motivo });
// di un errore non previsto non si sa cosa c'è scritto: fuori va solo il tipo
export const motivo = (e) => e?.pubblico || (/^Command failed/.test(e?.message || '') || e instanceof SyntaxError ? perLog(e) : `errore ${/^[A-Z_]+$/.test(e?.code || '') ? e.code : 'non previsto'}`);

export function fallito(e) {
  console.error(e);
  console.log(`::error::[pubblico] ${motivo(e)}. Dettagli nel registro su Drive`);
  process.exitCode = 1;
}
