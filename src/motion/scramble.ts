// 🔀 Text-scramble deterministico (blackden-cinema-v1): i caratteri decodificano da glifi misti al testo finale, da sinistra a
// destra, in 3–4 fotogrammi (~100–130 ms). Puro in funzione di (testo, fotogramma, seme): niente Math.random(), quindi lo stesso
// fotogramma dà sempre lo stesso risultato (render su più macchine, still, test).

/** Solo glifi latini e latin-ext (misti, anche accentati): stanno in Inter e Playfair, niente fallback di font. */
export const GLIFI_SCRAMBLE = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789àèéìòùÀÈÉÌÒÙáíóúçñßøåæœ?/#%&';
export const FRAME_SCRAMBLE_MIN = 3;
export const FRAME_SCRAMBLE_MAX = 4;

/** Hash a 32 bit (FNV-1a) del testo: il seme di uno scramble. */
export function semeDaTesto(testo: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < testo.length; i += 1) {
    h ^= testo.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// mulberry32 a un colpo: (seme, indice) → [0, 1)
function casuale(seme: number, i: number): number {
  let t = (seme + Math.imul(i + 1, 0x6d2b79f5)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Quanti fotogrammi dura (3–4): fuori dall'intervallo si porta dentro. */
export const durataScramble = (frames: number): number => Math.min(FRAME_SCRAMBLE_MAX, Math.max(FRAME_SCRAMBLE_MIN, Math.round(frames)));

/** Quanti caratteri sono già decodificati al fotogramma `frame` (0 = nessuno; da `durata` in poi tutti). */
export function caratteriDecodificati(lunghezza: number, frame: number, durata: number): number {
  const d = durataScramble(durata);
  if (frame >= d) return lunghezza;
  if (frame < 0) return 0;
  return Math.min(lunghezza, Math.floor((lunghezza * frame) / d));
}

/**
 * Il testo al fotogramma `frame` (0 = primo fotogramma dello scramble). Spazi e punteggiatura restano; la lunghezza non cambia mai.
 * Da `durata` fotogrammi in poi (o con frame < 0 prima dell'attacco) vale: dopo = testo finale, prima = stringa vuota.
 */
export function scrambleTesto(testo: string, frame: number, { durata = 4, seme }: { durata?: number; seme?: number } = {}): string {
  if (frame < 0) return '';
  const d = durataScramble(durata);
  if (frame >= d) return testo;
  const s = seme ?? semeDaTesto(testo);
  const chars = Array.from(testo);
  const fatti = caratteriDecodificati(chars.length, frame, d);
  return chars
    .map((c, i) => {
      if (i < fatti || /[\s.,;:!?'’"-]/.test(c)) return c;
      return GLIFI_SCRAMBLE[Math.floor(casuale(s + frame * 7919, i) * GLIFI_SCRAMBLE.length)];
    })
    .join('');
}

/** Vero finché lo scramble è in corso (serve a sapere se mostrare ancora lo slash). */
export const scrambleInCorso = (frame: number, durata: number): boolean => frame >= 0 && frame < durataScramble(durata);

/** Opacità dello slash/quadratino all'attacco: pieno per `frames` fotogrammi, poi spento. */
export const flashAttivo = (frame: number, frames: number): boolean => frame >= 0 && frame < frames;
