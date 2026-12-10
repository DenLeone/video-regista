// la parola del gancio nel colore d'accento: quella tra *asterischi*, se no la più lunga (a pari lunghezza l'ultima)
export function parolaAccesa(parole: string[]): number {
  const segnata = parole.findIndex((w) => /^\*.+\*$/.test(w));
  if (segnata >= 0) return segnata;
  let i = -1;
  parole.forEach((w, j) => { if (i < 0 || w.replace(/[^\p{L}\p{N}]/gu, '').length >= parole[i].replace(/[^\p{L}\p{N}]/gu, '').length) i = j; });
  return i;
}

// 10/12 (Rick, 40 anni): tutte le parole tra *asterischi* (anche «*40 ANNI*», su più parole); senza asterischi la più lunga
export function paroleAccese(parole: string[]): Set<number> {
  const accese = new Set<number>();
  let dentro = false;
  parole.forEach((w, j) => {
    if (w.startsWith('*')) dentro = true;
    if (dentro) accese.add(j);
    if (w.length > 1 && w.endsWith('*')) dentro = false;
  });
  return accese.size ? accese : new Set([parolaAccesa(parole)]);
}

// 10/12 (Rick): dove va il gancio in alto a sinistra. Parte dall'alto della zona sicura (il «top» dell'AI non conta: il gancio
// sta sempre in alto); se la faccia lascia poco spazio sopra, prova meno righe e lettere più piccole (fino a `minFs`).
// Solo se sopra non ci sta va sotto il mento; null se non ci sta da nessuna parte. `misura(riga, fsMax)` = fs che fa stare la riga
type Box = { alto: number; basso: number } | null;
export function posaGancio(testo: string, viso: Box, misura: (riga: string, fsMax: number) => number,
  { y0 = 250, fondo = 1450, margine = 30, minFs = 90, maxFs = 170 } = {}) {
  const prove = [11, 16, 24].map((max) => {
    const righe = righeGancio(testo, max);
    const fs = Math.min(maxFs, ...righe.map((r) => misura(r.replace(/\*/g, ''), maxFs)));
    return { righe, fs, alto: righe.length * fs * 0.95 + 20 };
  }).filter((p) => p.fs >= minFs).sort((a, b) => b.fs - a.fs);
  if (!viso || y0 >= viso.basso) return prove[0] ? { ...prove[0], top: y0 } : null;
  // sopra la testa: la prova più grande che ci sta, rimpicciolita quel tanto che serve (mai sotto minFs)
  const spazio = viso.alto - margine - y0;
  const sopra = prove.map((p) => {
    const fs = Math.min(p.fs, Math.floor((spazio - 20) / (p.righe.length * 0.95)));
    return { ...p, fs, alto: p.righe.length * fs * 0.95 + 20 };
  }).filter((p) => p.fs >= minFs).sort((a, b) => b.fs - a.fs)[0];
  if (sopra) return { ...sopra, top: y0 };
  const sotto = viso && prove.find((p) => viso.basso + margine + p.alto <= fondo);
  return sotto ? { ...sotto, top: viso.basso + margine } : null;
}
export function righeGancio(t: string, max: number): string[] {
  const righe: string[] = [];
  for (const p of t.split(/\s+/).filter(Boolean)) {
    const ultima = righe[righe.length - 1];
    if (ultima && ultima.replace(/\*/g, '').length + 1 + p.replace(/\*/g, '').length <= max) righe[righe.length - 1] = `${ultima} ${p}`;
    else righe.push(p);
  }
  return righe.slice(0, 3);
}
