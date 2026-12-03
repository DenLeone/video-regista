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
