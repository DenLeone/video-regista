// la parola del gancio nel colore d'accento: quella tra *asterischi*, se no la più lunga (a pari lunghezza l'ultima)
export function parolaAccesa(parole: string[]): number {
  const segnata = parole.findIndex((w) => /^\*.+\*$/.test(w));
  if (segnata >= 0) return segnata;
  let i = -1;
  parole.forEach((w, j) => { if (i < 0 || w.replace(/[^\p{L}\p{N}]/gu, '').length >= parole[i].replace(/[^\p{L}\p{N}]/gu, '').length) i = j; });
  return i;
}
