// 🎬 Hollywood layer (3/12): curve pure (secondi o fotogrammi → numeri), usate da src/Hollywood.tsx e provate da
// scripts/hollywood.test.mjs. Niente import: si leggono anche da node. Nessuna tocca i colori del girato (solo sfocatura,
// scala, rotazione e una luce sopra le grafiche: NO COLOR CORRECTION resta).
type Tempo = { at: number; dur: number };

export const expoOut = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * Math.max(0, x)));
const c01 = (x: number) => Math.max(0, Math.min(1, x));

// 🔭 rack focus: mentre c'è una scheda, una mappa o un grafico lo sfondo va fuori fuoco, 0 → 4,5 px con expoOut in 0,4 s;
// torna nitido negli ultimi 0,25 s della grafica (all'uscita è già a fuoco)
export const FUOCO = { px: 4.5, entra: 0.4, esce: 0.25 };
export function fuoco(t: number, grafiche: readonly Tempo[]): number {
  let v = 0;
  for (const g of grafiche) {
    if (t < g.at || t > g.at + g.dur) continue;
    const dentro = expoOut((t - g.at) / FUOCO.entra);
    const fuori = c01((g.at + g.dur - t) / FUOCO.esce);
    v = Math.max(v, FUOCO.px * Math.min(dentro, fuori));
  }
  return +v.toFixed(3);
}

// 🧱 2.5D: le scritte e le schede dietro la persona ritagliata scivolano al contrario dell'avanzamento della camera,
// da +12 a −12 px lungo la clip (Style Guide 4.2: parallasse ±15 px al massimo)
export const PARALLASSE = 12;
export const parallasse = (p: number) => +(PARALLASSE * (1 - 2 * c01(p))).toFixed(3);

// 💥 Camera Impact (solo con «Hollywood: sì»): ai cambi d'atto la camera arriva da 103% e −0,5° e si posa in 10 fotogrammi
export const IMPATTO = { scala: 0.03, gradi: -0.5, len: 10 };
export function impatto(fr: number, cambi: readonly number[]): { scala: number; gradi: number } {
  for (const c of cambi) {
    if (fr < c || fr >= c + IMPATTO.len) continue;
    const e = 1 - Math.pow(1 - (fr - c) / IMPATTO.len, 3); // si posa, senza rimbalzo
    return { scala: +(1 + IMPATTO.scala * (1 - e)).toFixed(4), gradi: +(IMPATTO.gradi * (1 - e)).toFixed(3) };
  }
  return { scala: 1, gradi: 0 };
}

// 🕳️ chiusura: durante l'ultima frase il viso avanza piano. Denis 7/12 (secondo render vero): fino a 106% e sempre, anche senza il
// vuoto (fraseFinale) e con la persona ritagliata (il ritaglio si spinge uguale: src/Hollywood.tsx SpintaFinale), così il finale resta vivo
export const SPINTA_FINALE = 1.06;
// l'ultima frase senza vuoto: dalla prima parola dopo l'ultimo punto, tra 1,2 e 5 s prima della fine; senza punto gli ultimi 2,5 s
export function fraseFinale(parole: readonly { at: number; w: string }[] | undefined, totale: number): Tempo | null {
  if (!(totale >= 4)) return null;
  let at = totale - 2.5;
  const p = parole || [];
  for (let i = p.length - 1; i > 0; i--) if (/[.!?…]["»”]?$/.test(p[i - 1].w) && p[i].at < totale) { at = p[i].at; break; }
  at = Math.min(totale - 1.2, Math.max(totale - 5, at));
  return { at: +at.toFixed(3), dur: +(totale - at).toFixed(3) };
}
export function spintaFinale(t: number, vuoto?: Tempo): number {
  if (!vuoto || t < vuoto.at) return 1;
  const p = c01((t - vuoto.at) / Math.max(0.5, vuoto.dur));
  const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  return +(1 + (SPINTA_FINALE - 1) * e).toFixed(4);
}

// ✨ luce anamorfica (solo con «Hollywood: sì»): una striscia ambra al 22% che attraversa la grafica nei suoi primi 0,6 s
export const LUCE = { colore: '#F5B041', opacita: 0.22, durata: 0.6 };
export function luce(t: number, at: number): number | null {
  const p = (t - at) / LUCE.durata;
  return p < 0 || p > 1 ? null : +p.toFixed(4); // posizione da sinistra (0) a destra (1)
}
