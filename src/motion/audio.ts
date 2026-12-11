// 🎧 Giunti audio del motore unico (11/12): ogni clip parlata suona un fotogramma in più dopo il taglio, sfumata, e la clip
// dopo entra sfumata nello stesso fotogramma: micro-crossfade di 1 fotogramma (33 ms a 30 fps, dentro i 20–40 ms) con
// somma costante, niente click e niente buco. Con un J/L-cut (scripts/jl-cut.mjs) l'audio anticipa o prosegue come in
// src/comune.tsx `audioJL` (crossfade di 4 fotogrammi). Modulo puro: lo provano i test in Node.

export const CROSSFADE_GIUNTO = 1; // fotogrammi
export const CROSSFADE_JL = 4;

/**
 * Finestra dell'audio di una clip lunga `len` fotogrammi, relativa al suo primo fotogramma: `da` (≤ 0), `durata` e il
 * volume per fotogramma della finestra. `jl` in secondi (anticipo dell'inizio, prolungamento della fine).
 */
export function finestraAudio(len: number, fps: number, jl: { inizio: number; fine: number } | null = null) {
  const m = CROSSFADE_JL / 2;
  const prima = jl?.inizio ? Math.round(jl.inizio * fps) + m : 0;
  const dopo = jl?.fine ? Math.round(jl.fine * fps) + m : CROSSFADE_GIUNTO;
  const durata = prima + len + dopo;
  const su = jl?.inizio ? CROSSFADE_JL : CROSSFADE_GIUNTO + 1;
  const giu = jl?.fine ? CROSSFADE_JL : CROSSFADE_GIUNTO + 1;
  return {
    da: 0 - prima, // mai -0
    durata,
    volume: (fr: number) => Math.max(0, Math.min(1, (fr + 1) / su, (durata - fr) / giu)),
  };
}
