// 🗞️ Prove visive (3/12): posto e tempi del documento evidenziato, della mappa e del grafico. Funzioni pure (test in
// scripts/prove-visive.test.mjs). Una prova sta dentro le zone e mai sopra la faccia: col viso misurato va nel posto libero più
// grande (src/viso.ts postoScheda); senza, nella fascia alta y 240–780 (o più alta per un documento verticale).
import { postoScheda, visoTra, type Punto } from './viso';
import { ZONA } from './zone';

export const AMBRA = '#F5B041';
export const FONDO_GRAFICO = '#0E0F12';
export const AR_MAPPA = 16 / 9; // come scripts/mappe-verticali.mjs
export type Riquadro = { left: number; top: number; w: number; h: number };
type Tempo = { at: number; dur: number };

// documento verticale: fino a y 1240 (sotto restano i sottotitoli); mappa e grafico: 960×540
const alto = (ar: number) => (ar >= 1.5 ? 540 : 1000);

export function postoProva(viso: Punto[] | undefined, at: number, dur: number, ar: number): Riquadro | null {
  const box = visoTra(viso, at, at + dur);
  const max = { w: 960, h: alto(ar) };
  if (!box) {
    const w = Math.floor(Math.min(max.w, max.h * ar)), h = Math.floor(w / ar);
    return { left: Math.round(ZONA.sicura.x0 + (960 - w) / 2), top: ZONA.sicura.y0, w, h };
  }
  const p = postoScheda(box, ar, ZONA, 1240, max, 360);
  return p ? { left: p.left, top: p.top, w: p.w, h: p.h } : null; // nessun posto libero: la prova non si vede (mai sulla faccia)
}

// 23/12 (motore unico): accanto a un mezzobusto la prova veniva larga 380 px, illeggibile sul telefono. Sotto LARGA_MIN va a tutto schermo su fondo
// scuro (Style Guide 4.3: «se non ci stanno, a tutto schermo, intere e sopra i sottotitoli»): 960 px sopra la riga dei tasti, se è alta 860 e fino a y 1180
export const LARGA_MIN = 700;
export const AR_GRAFICO_SCHERMO = 960 / 730;
// `scala` < 1 per il documento, che è inclinato e si ingrandisce del 5%: anche così resta nella zona. `daY`: da dove parte (sotto il titolo del gancio);
// `riempi`: tutta la larghezza anche se in basso si taglia (pagina verticale da leggere)
export function postoSchermo(ar: number, scala = 1, daY = ZONA.sicura.y0, riempi = false): Riquadro {
  const { x0, x1 } = ZONA.sicura, y0 = daY, giu = ZONA.tasti.y0;
  const basso = (x1 - x0) / ar > giu - y0; // non ci sta sopra la riga dei tasti: scende, ma sta a sinistra dei tasti
  const larg = (basso ? ZONA.tasti.x0 : x1) - x0, alt = (basso ? 1180 : giu) - y0;
  if (riempi && larg / ar > alt) return { left: x0, top: y0, w: larg, h: alt };
  const w = Math.floor(Math.min(larg, alt * ar) * scala), h = Math.floor(w / ar);
  return { left: Math.round(x0 + (larg - w) / 2), top: Math.round(y0 + (alt - h) / 2), w, h };
}

// quanto della frase evidenziata è stato detto (0 → 1), da sinistra a destra mentre Denis la dice
export function passataEvidenziatore(t: number, e: Tempo): number {
  if (t <= e.at) return 0;
  return Math.min(1, (t - e.at) / Math.max(0.25, e.dur));
}

// inclinazione e micro-zoom del documento: da 3° (Style Guide 4.2: ±2–3°) verso 1,5°, zoom 100 → 105%
export function pendenzaDocumento(p: number): { gradi: number; zoom: number } {
  const x = Math.max(0, Math.min(1, p));
  return { gradi: +(3 - 1.5 * x).toFixed(3), zoom: +(1 + 0.05 * x).toFixed(4) };
}

// la vista della mappa tra la partenza larga e l'arrivo (p 0 → 1, già con la curva)
export function vistaMappa(da: { cx: number; cy: number; w: number }, a: { cx: number; cy: number; w: number }, p: number) {
  const x = Math.max(0, Math.min(1, p));
  // zoom in scala logaritmica: a velocità costante per l'occhio
  const w = Math.exp(Math.log(da.w) + (Math.log(a.w) - Math.log(da.w)) * x);
  return { cx: da.cx + (a.cx - da.cx) * x, cy: da.cy + (a.cy - da.cy) * x, w };
}

// punto della mappa → pixel del riquadro largo `larg`
export function inPixel(v: { cx: number; cy: number; w: number }, x: number, y: number, larg: number) {
  const k = larg / v.w;
  return { x: (x - (v.cx - v.w / 2)) * k, y: (y - (v.cy - v.w / AR_MAPPA / 2)) * k };
}

// altezze delle barre (0–1) e valore più alto; l'ultimo è quello evidenziato in ambra
export function scalaGrafico(valori: { valore: number }[]) {
  const max = Math.max(...valori.map((v) => v.valore), 0), min = Math.min(...valori.map((v) => v.valore), 0);
  const campo = max - min || 1;
  return valori.map((v) => (v.valore - min) / campo);
}

// le prove del piano in un elenco solo (per il fuoco sullo sfondo e per chi deve evitarle)
export function tempiProve(piano: { documenti?: Tempo[]; mappe?: Tempo[]; grafici?: Tempo[] }): Tempo[] {
  return [...(piano.documenti || []), ...(piano.mappe || []), ...(piano.grafici || [])].map((p) => ({ at: p.at, dur: p.dur })).sort((a, b) => a.at - b.at);
}

// numero leggibile: 1.250, 3,5 (italiano, cifre tabellari nel componente)
export const cifra = (v: number) => v.toLocaleString('it-IT', { maximumFractionDigits: 1 });
