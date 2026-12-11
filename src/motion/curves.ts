// 🎚️ Curve del motore unico (11/12): due molle `spring()` di Remotion, deterministiche (dipendono solo dal fotogramma),
// al posto di transizioni CSS e curve sparse. Niente `animate-*`, niente `transition`.
// - SPRING_CRISP (smorzamento ≈ 0,87 del critico: si posa senza rimbalzo visibile, < 0,5%): gancio, callout, card 2.5D, scene
//   a tutto schermo, sottotitoli. Style Guide 4.4: entrata veloce che si posa piano, niente overshoot.
// - SPRING_POP (≈ 0,58: un colpo di ~10% e si ferma): solo word-pop e accenti brevi, dove lo stile lo chiede.
import { spring } from 'remotion';

export const SPRING_CRISP = { damping: 24, stiffness: 240, mass: 0.8 } as const;
export const SPRING_POP = { damping: 15, stiffness: 240, mass: 0.7 } as const;

type Molla = typeof SPRING_CRISP | typeof SPRING_POP;

/**
 * Avanzamento 0 → 1 di una molla dal fotogramma `da` (prima: 0). Con `durataFrame` la molla è stirata in quel numero di
 * fotogrammi (il tempo dello stile), senza cambiare la forma.
 */
export function molla(frame: number, fps: number, config: Molla, da = 0, durataFrame?: number): number {
  const f = frame - da;
  if (f <= 0) return 0;
  return spring({ frame: f, fps, config, ...(durataFrame && durataFrame > 0 ? { durationInFrames: durataFrame } : {}) });
}

export const crisp = (frame: number, fps: number, da = 0, durataFrame?: number) => molla(frame, fps, SPRING_CRISP, da, durataFrame);
export const pop = (frame: number, fps: number, da = 0, durataFrame?: number) => molla(frame, fps, SPRING_POP, da, durataFrame);

/** da a → b con l'avanzamento p (anche oltre 1 per il colpo di SPRING_POP). */
export const tra = (p: number, a: number, b: number) => a + (b - a) * p;
