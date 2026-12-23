// Per i test: aggiungiImmagini senza Python né OpenCV. Ogni foto finta passa le misure, regge il taglio e non somiglia alle altre;
// le regole vere stanno in immagini.test.mjs.
import * as genera from './genera.mjs';

export const ANALISI_BUONA = { w: 3000, h: 3000, volti: [], fuoco: [0.5, 0.5], hash: '0', bordo: { colore: [0, 0, 0], uniforme: 0 }, barraStato: false, testo: { righe: 0, area: 0, piccole: 0, bordi: 0 }, nitidezza: 100, luce: 120 };
export const analizzaFinta = async (foto) => foto.map(() => ({ ...ANALISI_BUONA }));
export const similiFinti = async () => [];
export const aggiungiImmagini = (s, o = {}) => genera.aggiungiImmagini(s, { analizza: analizzaFinta, simili: similiFinti, stima: () => ({ x: 0, y: 0, w: 1, h: 1 }), ...o });
