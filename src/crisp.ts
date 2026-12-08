// Testo «crisp» di Kal Orizzontale (Denis, 8/12, dall'esempio in 12): parole bianche piene, lettere strette, solo le
// parole chiave. Tre posti: davanti (1–2 parole sul petto), dietro (frase grande su 2 righe dietro la testa, con la
// persona ritagliata) e di lato (piccola, lontana dal viso). Qui solo i conti, senza React: si provano coi test.
// come norm di testo.ts (qui senza import: si prova coi test di node)
const norm = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '');

export type Posto = 'davanti' | 'dietro' | 'lato';

// dietro senza ritaglio della persona coprirebbe la faccia: va davanti
export const postoCrisp = (posto: string | undefined, conRitaglio: boolean): Posto =>
  posto === 'lato' ? 'lato' : posto === 'dietro' && conRitaglio ? 'dietro' : 'davanti';

// quando entra ogni parola, in secondi dall'inizio della scritta: sull'accento di Denis se la trova nel parlato,
// se no una ogni 0,18 s. Le parole si costruiscono una alla volta («ARE» → «ARE 10»), mai dopo metà scritta.
export function tempiParole(word: string, at: number, dur: number, parole: { at: number; w: string }[] = []): number[] {
  const pezzi = word.split(/\s+/).filter(Boolean);
  const vicine = parole.filter((p) => p.at >= at - 0.4 && p.at <= at + dur);
  let da = 0;
  return pezzi.map((w, i) => {
    const j = vicine.findIndex((p, k) => k >= da && norm(p.w) === norm(w));
    const t = j >= 0 ? vicine[j].at - at : i * 0.18;
    if (j >= 0) da = j + 1;
    return Math.max(0, Math.min(dur / 2, i === 0 ? 0 : t));
  }).map((t, i, a) => (i > 0 ? Math.max(t, a[i - 1]) : t));
}

// frase dietro la testa: due righe con lo stesso numero di lettere circa («AND THE / LAST TWO»)
export function dueRighe(word: string): string[] {
  const pezzi = word.split(/\s+/).filter(Boolean);
  if (pezzi.length < 2) return [word];
  let meglio = 1, scarto = Infinity;
  for (let i = 1; i < pezzi.length; i++) {
    const d = Math.abs(pezzi.slice(0, i).join(' ').length - pezzi.slice(i).join(' ').length);
    if (d < scarto) { scarto = d; meglio = i; }
  }
  return [pezzi.slice(0, meglio).join(' '), pezzi.slice(meglio).join(' ')];
}
