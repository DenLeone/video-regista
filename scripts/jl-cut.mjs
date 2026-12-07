// ✂️ J-cut e L-cut programmatici (7/12). Sui tagli tra due clip parlate l'immagine resta secca (Style Guide 2.6: jump-cut
// secco) e si sposta solo l'audio, di 0,3–0,5 s, e solo dentro un silenzio vero:
// - J-cut: l'audio della clip dopo entra `d` prima del taglio. Serve silenzio nella coda della clip prima (non si toglie
//   nessuna parola) e nella sorgente della clip dopo, nei `d` secondi prima del suo punto d'ingresso (non si sente una parola tolta);
// - L-cut: l'audio della clip prima continua `d` dopo il taglio. Serve silenzio nella sorgente dopo il punto d'uscita della
//   clip prima e nella testa della clip dopo.
// Le parole restano tutte al loro posto (sottotitoli e grafiche non si spostano): cambia solo il respiro, la stanza, il fiato.
// Nel cambio un micro-crossfade di 4 fotogrammi (src/comune.tsx, Clips). Si preferisce il J-cut; se non c'è spazio, L; se no taglio com'era.
// parole = [{ w, s, e }] in secondi della sorgente (come analisi.sorgenti[].parole).

export const JL = { min: 0.3, max: 0.5, aria: 0.08, crossfade: 4 };

// quanto silenzio c'è nella sorgente prima e dopo t (fino alla parola più vicina); una parola a cavallo di t → 0 e 0
export function silenzi(parole = [], t) {
  let prima = Infinity, dopo = Infinity;
  for (const p of parole) {
    if (p.e <= t) prima = Math.min(prima, t - p.e);
    else if (p.s >= t) dopo = Math.min(dopo, p.s - t);
    else return { prima: 0, dopo: 0 };
  }
  return { prima, dopo };
}

// una clip che può avere J/L: la persona che parla, con l'audio suo, non B-roll, non muta, non al rallentatore
export const parlata = (c, s) => Boolean(c && s && !c.broll && !c.audio && !c.muto && !(c.lento > 1) && s.parole?.length);

// il taglio tra a e b (clip con start/end nella sorgente, prima del taglio dei pezzi): { tipo: 'J' | 'L', d } o null
export function taglioJL(a, sa, b, sb, fps = 30) {
  if (!parlata(a, sa) || !parlata(b, sb)) return null;
  const fuori = silenzi(sa.parole, a.end), dentro = silenzi(sb.parole, b.start);
  // ogni clip tiene almeno 0,3 s del suo audio
  const lungo = Math.min(a.end - a.start, b.end - b.start) - JL.min;
  const giu = (x) => Math.floor(Math.min(JL.max, x - JL.aria, lungo) * fps + 1e-6) / fps;
  // il pezzo si taglia più lungo: serve sorgente prima del punto d'ingresso (J) e dopo quello d'uscita (L), più metà crossfade
  const mezzo = JL.crossfade / 2 / fps;
  const j = giu(Math.min(fuori.prima, dentro.prima, b.start - mezzo + JL.aria));
  if (j >= JL.min - 1e-6) return { tipo: 'J', d: +j.toFixed(3) };
  const l = giu(Math.min(fuori.dopo, dentro.dopo, (sa.durata ?? Infinity) - a.end - mezzo + JL.aria));
  if (l >= JL.min - 1e-6) return { tipo: 'L', d: +l.toFixed(3) };
  return null;
}

// per ogni clip: { inizio, fine } in secondi = di quanto l'audio parte prima (−) o dopo (+) dell'immagine, e finisce prima (−)
// o dopo (+). null per le clip senza J/L. `sorgenteDi(c)` = la sorgente della clip (con .parole)
export function pianoJL(clips, sorgenteDi, fps = 30) {
  const out = clips.map(() => null);
  for (let i = 1; i < clips.length; i++) {
    const t = taglioJL(clips[i - 1], sorgenteDi(clips[i - 1]), clips[i], sorgenteDi(clips[i]), fps);
    if (!t) continue;
    out[i - 1] ||= { inizio: 0, fine: 0 };
    out[i] ||= { inizio: 0, fine: 0 };
    if (t.tipo === 'J') { out[i - 1].fine = -t.d; out[i].inizio = -t.d; } else { out[i - 1].fine = t.d; out[i].inizio = t.d; }
  }
  return out;
}

// i secondi in più da tagliare davanti e dietro al pezzo: l'audio che anticipa o prosegue, più metà del crossfade
export function maniglie(jl, fps = 30) {
  if (!jl) return { testa: 0, coda: 0 };
  const mezzo = JL.crossfade / 2 / fps;
  return {
    // solo dove l'audio esce dall'immagine: J all'inizio (parte prima), L alla fine (finisce dopo)
    testa: +(jl.inizio < 0 ? -jl.inizio + mezzo : 0).toFixed(3),
    coda: +(jl.fine > 0 ? jl.fine + mezzo : 0).toFixed(3),
  };
}
