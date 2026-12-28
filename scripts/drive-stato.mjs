// Registri e stati JSON su Drive (28/12): «il file non c'è» e «Drive non risponde» sono due cose diverse. Prima ogni errore valeva «vuoto», e
// chi riscriveva il file dopo cancellava tutto quello che c'era (05 · Archivio, Shop, piano editoriale, Ispettore).
//   assente (codice 3 o 4 di rclone, o «not found»)  → `vuoto`
//   rete, quota, permessi                            → qualche prova, poi DriveIlleggibile
//   JSON rotto, 0 byte, soli spazi                   → DriveIlleggibile («{}» invece è un registro vuoto valido)
// Sincrono, come chi lo usa. Repo pubblico: i messaggi di DriveIlleggibile non hanno mai nomi, percorsi o pezzi di testo.
import { ritentaSyncConBackoff } from './resilienza.mjs';

export class DriveIlleggibile extends Error {
  /** motivo: 'rete' | 'rotto' */
  constructor(motivo) { super(motivo === 'rotto' ? 'file vuoto o JSON non valido' : 'Drive non risponde'); this.name = 'DriveIlleggibile'; this.motivo = motivo; }
}

export function fileAssente(e) {
  return [3, 4].includes(e?.status ?? e?.exitCode) || /not found/i.test(String(e?.stderr || e?.message || ''));
}

/** leggi() → testo del file o un errore di rclone. DRIVE_ATTESA_MS=0 toglie le pause (prove con lo script intero). */
export function leggiTestoDrive(leggi, { prove = 3, attesaMs = Number(process.env.DRIVE_ATTESA_MS ?? 2000), pausa } = {}) {
  try {
    return String(ritentaSyncConBackoff(leggi, { tentativi: prove, baseMs: attesaMs, ritentaSe: (e) => !fileAssente(e), ...(pausa ? { sleepSync: pausa } : {}) }));
  } catch (e) {
    if (fileAssente(e)) return null;
    throw new DriveIlleggibile('rete');
  }
}

export function leggiJsonDrive(leggi, vuoto, opzioni) {
  const testo = leggiTestoDrive(leggi, opzioni);
  if (testo === null) return vuoto;
  try { return JSON.parse(testo); } catch { throw new DriveIlleggibile('rotto'); }
}
