// 🌑 Scrim inferiore (blackden-cinema-v1): gradiente scuro cinematografico molto morbido agganciato SOLO al bordo basso, acceso mentre ci sono
// sottotitoli. Niente box, niente contorno: serve a tenere leggibile il bianco su scene luminose (felpa panna, divano chiaro).
// Puro: importabile da Remotion e da Node.

/** `linear-gradient` dal trasparente (a `inizioPct`%) al nero con opacità `alfa` sul bordo basso. */
export const gradienteScrim = (inizioPct: number, alfa: number): string =>
  `linear-gradient(to bottom, rgba(0,0,0,0) ${inizioPct}%, rgba(0,0,0,${alfa}) 100%)`;

/** Gli intervalli in cui c'è almeno un sottotitolo: parole vicine (pausa ≤ `unisciSec`) fanno un solo intervallo, con un po' di coda. */
export function intervalliSottotitoli(words: readonly { startSec: number; endSec: number }[], unisciSec = 0.9, codaSec = 0.3): [number, number][] {
  const out: [number, number][] = [];
  for (const w of [...words].sort((a, b) => a.startSec - b.startSec)) {
    const ultimo = out[out.length - 1];
    if (ultimo && w.startSec - ultimo[1] + codaSec <= unisciSec) ultimo[1] = Math.max(ultimo[1], w.endSec + codaSec);
    else out.push([w.startSec, w.endSec + codaSec]);
  }
  return out;
}

/** Opacità dello scrim al tempo `t`: 1 dentro un intervallo, sfumato in entrata e in uscita (`rampaSec`). */
export function opacitaScrim(t: number, intervalli: readonly (readonly [number, number])[], rampaSec = 0.25): number {
  let best = 0;
  for (const [a, b] of intervalli) {
    const v = t >= a ? (t <= b ? 1 : 1 - (t - b) / rampaSec) : 1 - (a - t) / rampaSec;
    best = Math.max(best, Math.min(1, Math.max(0, v)));
  }
  return best;
}
