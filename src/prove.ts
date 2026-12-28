// 🗞️ Prove visive (3/12): posto e tempi del documento evidenziato, della mappa e del grafico. Funzioni pure (test in
// scripts/prove-visive.test.mjs). Una prova sta dentro le zone e mai sopra la faccia: col viso misurato va nel posto libero più
// grande (src/viso.ts postoScheda); senza, nella fascia alta y 240–780 (o più alta per un documento verticale).
// percorsi completi: la QA prima del render (scripts/stili/qa-correzioni.mjs) lo importa da Node
import { postoScheda, visoTra, type Punto } from './viso.ts';
import ZONA from '../zone.json' with { type: 'json' };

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

// 28/12: le scritte di mappe e grafici si rimpiccioliscono quanto serve. Larghezza stimata per eccesso (Sofia Sans 800: maiuscole ~0,62 em, miste ~0,56)
const corpo = (testo: string, px: number, spazio: number, em: number) => Math.max(18, Math.min(px, Math.floor(spazio / (Math.max(1, testo.length) * em))));
export const corpoGrafico = (testo: string, px: number, passo: number) => corpo(testo, px, passo - 8, 0.56);
// il nome sotto la barra: su una riga se si legge (24 px), se no a capo tra le parole
export function etichettaGrafico(testo: string, k: number, passo: number): { px: number; aCapo: boolean } {
  const px = corpoGrafico(testo, 28 * k, passo);
  if (px >= 24 || !/\s/.test(testo)) return { px, aCapo: false };
  const lunga = testo.split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a));
  return { px: corpoGrafico(lunga, 23 * k, passo), aCapo: true };
}

// i nomi dei luoghi: a destra dello spillo, a sinistra se è a destra nel riquadro; interi (un nome lungo al centro usciva dal bordo) e, se due
// luoghi sono vicini, il secondo va sotto. Misure in px del riquadro
export function etichetteMappa(px: { x: number; y: number }[], nomi: string[], larg: number, alt: number) {
  const out: { left: number; top: number; w: number; h: number; sinistra: boolean; corpo: number }[] = [];
  px.forEach((q, i) => {
    let sinistra = q.x > larg * 0.7;
    const spazio = (sinistra ? q.x : larg - q.x) - 28 - 28 - 10; // spillo, bordi della targhetta, aria dal bordo
    const c = corpo(nomi[i], 38, spazio, 0.64);
    const w = Math.ceil(nomi[i].length * c * 0.64) + 28, h = Math.ceil(c * 1.25) + 12;
    let left = sinistra ? q.x - 28 - w : q.x + 28, top = q.y - 26;
    if (left < 6 || left + w > larg - 6) { left = Math.max(6, Math.min(larg - w - 6, left)); top = q.y + 22; sinistra = false; } // riquadro stretto: sotto lo spillo
    const p = out[0];
    if (p && left < p.left + p.w && left + w > p.left && top < p.top + p.h + 6 && top + h > p.top - 6) {
      const posti = [p.top + p.h + 6, p.top - h - 6].filter((y) => y >= 6 && y + h <= alt - 6);
      top = posti.sort((a, b) => Math.abs(a - top) - Math.abs(b - top))[0] ?? top;
    }
    out.push({ left, top: Math.max(6, Math.min(alt - h - 6, top)), w, h, sinistra, corpo: c });
  });
  return out;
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
