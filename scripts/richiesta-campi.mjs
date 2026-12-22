// 🔒 Dati di un giro del Regista che non devono finire su GitHub (22/12): il repo è pubblico, e titolo, env degli step e
// condizioni dei job li legge chiunque. Il bot li tiene nella sua memoria e al workflow manda solo un codice (`richiesta`).
// Modulo puro: lo usano il Worker (telegram/src/index.ts) e il giro (scripts/richiesta.mjs).
export const RISERVATI = ['cartella', 'brief', 'correzione', 'stili', 'style_id', 'telegram', 'archivio', 'r2'];

// inputs di regista.yml → { dati: quelli riservati, pubblici: gli altri }
/** @param {Record<string, unknown>} inputs @returns {{ dati: Record<string, string>, pubblici: Record<string, string> }} */
export function dividi(inputs = {}) {
  /** @type {Record<string, string>} */ const dati = {};
  /** @type {Record<string, string>} */ const pubblici = {};
  for (const [k, v] of Object.entries(inputs)) {
    if (v === undefined || v === null) continue;
    if (!RISERVATI.includes(k)) pubblici[k] = String(v);
    else if (String(v) !== '') dati[k] = String(v);
  }
  // confronto e correzioni restano su una macchina: il job «pezzo» parte subito e col solo codice non può saperlo
  if (dati.stili || dati.correzione) pubblici.macchine = '1';
  return { dati, pubblici };
}

// la coda del giro: stesse regole di `concurrency` in regista.yml (una per cartella; le prove una per stile e tratto).
// Esce dal bot già cifrata (`coda`): GitHub la scrive negli avvisi quando scarta un giro in attesa
/** @param {Record<string, string>} inputs */
export function gruppoGiro({ azione = '', cartella = '', secondi = '', brief = '' } = {}) {
  if (['regia', 'esempi', 'prepara'].includes(azione)) return `${azione}-${cartella}`;
  if (secondi && azione === 'render') return `prova-${cartella}-${secondi}-${brief}`;
  return cartella;
}
