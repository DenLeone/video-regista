// Dove sono la punta della testa e il mento (Denis, 28/11: «le scritte mi coprono sempre il volto»). ritaglio.py misura ogni ~0,3 s,
// sul ritaglio della persona, la riga più alta della sagoma e la più bassa della pelle del viso (frazioni dell'altezza).
// Qui le misure dei pezzi diventano una serie sulla timeline finale [[t, cima, mento]] in pixel (fotogramma 1080×1920),
// con una mediana su 5 misure (una mano davanti al viso o un'ombra non fanno saltare le parole).
const ALTEZZA = 1920;
const mediana = (v) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

/** clips: piano.clips con `ritaglio: { da, misure: [[t, cima, mento]] }` (t = secondi dall'inizio del ritaglio). */
export function costruisciMento(clips) {
  const serie = [];
  let t0 = 0;
  for (const c of clips || []) {
    const dur = c.end - c.start;
    const misure = c.ritaglio?.misure;
    if (misure?.length) for (const [t, cima, mento] of misure) serie.push([+(t0 + (c.ritaglio.da || 0) + t).toFixed(2), cima, mento]);
    t0 += Math.max(0, dur);
  }
  serie.sort((a, b) => a[0] - b[0]);
  return serie.map((m, i) => {
    const vicini = serie.slice(Math.max(0, i - 2), i + 3);
    return [m[0], Math.round(mediana(vicini.map((x) => x[1])) * ALTEZZA), Math.round(mediana(vicini.map((x) => x[2])) * ALTEZZA)];
  });
}
