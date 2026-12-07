// 🎚️ Curve di volume di musica e fondo della stanza (3/12), in secondi. Funzioni pure: src/comune.tsx le usa fotogramma per
// fotogramma, scripts/volumi.test.mjs le prova. Niente import: si leggono anche da node.
// - Sotto la voce la musica scende al 40% (circa −8 dB) con rampe di 0,3 s (Style Guide 5.3).
// - 🌊 Alzata: nelle pause senza voce più lunghe di 1,2 s (di solito un B-roll muto) la musica sale di +6 dB (×2, mai oltre 1) e
//   torna giù prima che la voce riprenda: l'alzata è finita 150 ms prima della prima parola, poi parte il solito abbassamento.
// - Chiusura (Denis 7/12): la musica sfuma in 0,4 s e finisce con l'ultima parola (`fineMusica`, `USCITA_VOCE`).
// - 🕳️ Vuoto (Music Vacuum Drop): musica e fondo a zero 0,40 s prima della frase finale; la musica non torna, il fondo sì con la frase.
export const SOTTO_VOCE = 0.4;
export const RAMPA = 0.3;
export const ALZATA = { min: 1.2, guadagno: 2, anticipo: 0.15 };
export const VUOTO = 0.4;
// 7/12 (Denis): ingresso della musica in 0,5 s (Style Guide 5.3: niente fade-in lunghi); nei video senza voce niente taglio
// secco (non c'è una frase finale da lasciare nuda): la musica sfuma negli ultimi 2 s
export const INGRESSO = 0.5, USCITA = 2;
// «Voice-First» (Denis 7/12, secondo render vero): la voce va a −14 LUFS e la musica 21 dB sotto (≈ −35 LUFS). Il livello vero lo
// calcola scripts/mix-finale.mjs misurando musica e voce con ebur128 (volumeMusicaMisurata); questo è il valore di partenza per il
// brano preparato a −18 LUFS: −18 + 20·log10(0,141) ≈ −35
export const VOCE_LUFS = -14, DISTACCO_MUSICA = 21;
export const LIVELLO_MUSICA = 0.141;
// chiusura (Denis 7/12): niente taglio secco 1–2 s prima (lasciava un vuoto), la musica sfuma in 0,4 s e finisce con la voce
export const USCITA_VOCE = 0.4;
// la fine della musica col parlato: la fine dell'ultima parola, mai dopo la fine del video
export const fineMusica = (parlato: readonly Tratto[], totale: number): number => Math.min(totale, parlato[parlato.length - 1][1]);

type Tratto = readonly [number, number];

// 1 = sta parlando, 0 = pausa, con la rampa ai bordi
export function quantoParla(t: number, parlato: readonly Tratto[], rampa = RAMPA): number {
  let v = 0;
  for (const [a, b] of parlato) {
    if (t < a - rampa) break;
    v = Math.max(v, Math.max(0, Math.min((t - (a - rampa)) / rampa, ((b + rampa) - t) / rampa, 1)));
  }
  return v;
}

// le pause lunghe tra un tratto parlato e il successivo (non prima del primo né dopo l'ultimo)
export function alzate(parlato: readonly Tratto[], min = ALZATA.min): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 1; i < parlato.length; i++) if (parlato[i][0] - parlato[i - 1][1] > min) out.push([parlato[i - 1][1], parlato[i][0]]);
  return out;
}

// quanto dell'alzata c'è a t (0 → 1): sale in RAMPA dall'inizio della pausa, scende in RAMPA e finisce `anticipo` prima della voce
export function quantoAlzata(t: number, pause: readonly Tratto[]): number {
  let v = 0;
  for (const [a, b] of pause) {
    const fine = b - ALZATA.anticipo;
    v = Math.max(v, Math.max(0, Math.min((t - a) / RAMPA, (fine - t) / RAMPA, 1)));
  }
  return v;
}

// sidechain (4/12): la musica si mixa dopo il render (scripts/mix-finale.mjs) e la abbassa un compressore guidato dalla voce;
// qui restano livello, alzate, ingresso e chiusura (la curva che mix-finale.mjs rifà in ffmpeg)
// (il vuoto finale non spegne più la musica: resta solo per il fondo della stanza, volumeAmbiente)
export function volumeMusica(t: number, m: { volume: number; parlato: readonly Tratto[]; sidechain?: boolean }, totale: number, _vuoto?: number): number {
  if (!m.parlato.length) return Math.min(1, m.volume) * Math.min(1, t / INGRESSO) * Math.max(0, Math.min(1, (totale - t) / USCITA));
  const fine = fineMusica(m.parlato, totale);
  if (t >= fine) return 0;
  const sotto = m.sidechain ? m.volume : m.volume * (1 - (1 - SOTTO_VOCE) * quantoParla(t, m.parlato));
  const alzato = Math.min(1, sotto * (1 + (ALZATA.guadagno - 1) * quantoAlzata(t, alzate(m.parlato))));
  return alzato * Math.min(1, t / INGRESSO) * Math.min(1, (fine - t) / USCITA_VOCE);
}

// fondo della stanza: metà volume mentre si parla, pieno nelle pause; zero nei 0,40 s del vuoto
export function volumeAmbiente(t: number, parlato: readonly Tratto[], vuoto?: number): number {
  if (vuoto != null && t >= vuoto - VUOTO && t < vuoto) return 0;
  return 1 - 0.5 * quantoParla(t, parlato);
}
