// Orari di uscita (blackden-v1, 10/12), sempre in ora di Roma (mai UTC): Reel 18:00–19:00, 4–5 a settimana.
// I caroselli «Parte 2» (13:30, 17:30, 20:30 il giorno dopo il Reel) li programma il bot Squadra.
export const FUSO = 'Europe/Rome';
export const FINESTRA_REEL = { da: 18, a: 19 } as const;

/** Ora e minuti a Roma per un istante (ora legale compresa). */
export function oraRoma(quando: Date = new Date()): { ora: number; minuti: number } {
  const p = new Intl.DateTimeFormat('it-IT', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(quando);
  const n = (t: string) => Number(p.find((x) => x.type === t)?.value || 0);
  return { ora: n('hour'), minuti: n('minute') };
}

/** Riga per la schermata di pubblicazione: dentro o fuori la finestra consigliata dei Reel. */
export function avvisoFinestraReel(quando: Date = new Date()): string {
  const { ora } = oraRoma(quando);
  return ora >= FINESTRA_REEL.da && ora < FINESTRA_REEL.a
    ? '🕕 <i>Sei nella finestra consigliata (18:00–19:00, ora di Roma).</i>'
    : '🕕 <i>Finestra consigliata per i Reel: 18:00–19:00, ora di Roma (4–5 a settimana).</i>';
}
