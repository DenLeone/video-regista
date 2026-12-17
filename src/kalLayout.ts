// Kal, geometria del riquadro (card/B-roll sul tappetino) e dei sottotitoli (15/12): funzioni pure, provate in scripts/taglio.test.mjs.
// Il riquadro resta dov'è (Denis, 23/11: «tre quarti bassi»); i sottotitoli non ci stanno sopra: se la card lascia spazio, vanno subito sotto.
// La zona (zone.json) arriva da chi chiama: così il file non importa il JSON e si può provare con node.
export type Zona = { w: number; sicura: { x0: number; y1: number }; tasti: { x0: number } };

export const R_TOP = 420;
export const Y_SOTTOTITOLI = 1180;

const misure = (z: Zona) => { const x = Math.max(z.sicura.x0, z.w - z.tasti.x0); return { x, w: z.w - 2 * x, h: z.sicura.y1 - R_TOP }; };

// la forma del riquadro: una foto prende la sua proporzione (la più grande che sta nello spazio), un video riempie tutto
export function formaRiquadro(z: Zona, ar: number | null) {
  const R = misure(z);
  const fw = ar ? Math.round(Math.min(R.w, R.h * ar)) : R.w, fh = ar ? Math.round(fw / ar) : R.h;
  return { left: R.x + (R.w - fw) / 2, top: R_TOP + (R.h - fh) / 2, width: fw, height: fh };
}

// il top dei sottotitoli (px su 1920) con un riquadro visibile: subito sotto la card se ci sta (tutto il blocco dentro la zona sicura),
// altrimenti in fondo alla zona sicura, sopra la card (ombra e bianco restano leggibili). Senza riquadro: il posto di sempre.
export function topSottotitoli(z: Zona, forma: { top: number; height: number } | null, altezza: number, standard: number) {
  if (!forma) return standard;
  const sotto = forma.top + forma.height + 24;
  return sotto + altezza <= z.sicura.y1 ? sotto : z.sicura.y1 - altezza;
}
