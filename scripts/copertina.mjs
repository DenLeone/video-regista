// 🖼 Copertina automatica 9:16 (12/12): anche per i montaggi 4:3 e 16:9 la copertina esce 1080×1920. Il fotogramma scelto (16:9) si ritaglia a
// pieno schermo centrato sul viso già rilevato (piano.viso), con viso e titolo dentro la fascia centrale di zone.json (copertina.fascia,
// y 15%–82%: né TikTok né il ritaglio 3:4 della griglia Instagram li mozzano). 16:9 solo per Kal Orizzontale (YouTube). Moduli puri.
import { ZONA } from './zone.mjs';

export const COPERTINA = ZONA.copertina; // { w: 1080, h: 1920, fascia: { y0, y1 } }
export const ASPETTO_9_16 = 9 / 16;
export const ZOOM_MAX = 1.6;

/** Solo Kal Orizzontale (YouTube) tiene la copertina 16:9; ogni altro stile e formato (anche 4:3 e 16:9 di ParametricReel) esce 9:16. */
export const composizioneCopertina = (stile) => (stile === 'KalOrizzontale' ? 'CopertinaOrizzontale' : 'Copertina');

const mediana = (a) => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)];

/**
 * Il viso al tempo `t` (secondi del video finito) da piano.viso [t, x, y, s] (frazioni del fotogramma; y = centro del viso, s = altezza):
 * mediana delle misure entro `finestraSec`. Nessuna misura: null (si ritaglia al centro).
 */
export function visoAlTempo(viso, t, finestraSec = 0.75) {
  const v = (Array.isArray(viso) ? viso : []).filter((p) => p && p[2] != null && Math.abs(p[0] - t) <= finestraSec);
  if (!v.length) return null;
  return { x: mediana(v.map((p) => p[1])), y: mediana(v.map((p) => p[2])), s: mediana(v.map((p) => p[3])) };
}

const pari = (n) => Math.round(n / 2) * 2;

/**
 * Il ritaglio 9:16 di un fotogramma orizzontale `frame` {w, h} (px), a pieno schermo, centrato sul viso. Restituisce {x, y, w, h, zoom, viso, fascia}:
 * - x: il viso al centro in orizzontale, sempre dentro il fotogramma (mai bande);
 * - zoom 1 = tutta l'altezza del fotogramma; se capelli e mento non stanno nella fascia (y 15%–82% della copertina) si ingrandisce fino a
 *   ZOOM_MAX e si sposta in verticale, al minimo che serve;
 * - senza viso: centro 50%, zoom 1 (`viso: false`).
 * Un fotogramma già verticale (h ≥ w) non si ritaglia: {x:0, y:0, w, h}.
 */
export function cropCopertina916(frame, viso, { fascia = COPERTINA.fascia } = {}) {
  const { w, h } = frame;
  if (h >= w) return { x: 0, y: 0, w, h, zoom: 1, viso: Boolean(viso), fascia: true };
  const trovo = (z) => {
    const hSrc = h / z, wSrc = hSrc * ASPETTO_9_16;
    const x0 = Math.min(w - wSrc, Math.max(0, (viso ? viso.x : 0.5) * w - wSrc / 2));
    if (!viso) return { z, hSrc, wSrc, x0, y0: 0, ok: true };
    // capelli (y − 0,75 s) e mento (y + 0,6 s) nella copertina: da y0 a y1 della fascia
    const alto = (viso.y - 0.75 * viso.s) * h, basso = (viso.y + 0.6 * viso.s) * h;
    const lo = Math.max(0, basso - fascia.y1 * hSrc); // il mento non oltre il bordo basso della fascia
    const hi = Math.min(h - hSrc, alto - fascia.y0 * hSrc); // i capelli non sopra il bordo alto
    if (lo <= hi) return { z, hSrc, wSrc, x0, y0: (lo + hi) / 2, ok: true };
    return { z, hSrc, wSrc, x0, y0: Math.min(h - hSrc, Math.max(0, (lo + hi) / 2)), ok: false };
  };
  let r = trovo(1);
  for (let z = 1.05; !r.ok && z <= ZOOM_MAX + 1e-9; z += 0.05) r = trovo(z);
  const wOut = pari(r.wSrc), hOut = pari(r.hSrc);
  return { x: Math.min(w - wOut, Math.max(0, pari(r.x0))), y: Math.min(h - hOut, Math.max(0, pari(r.y0))), w: wOut, h: hOut, zoom: Number(r.z.toFixed(2)), viso: Boolean(viso), fascia: r.ok };
}

/** Filtro ffmpeg: ritaglio + scala a 1080×1920 (lanczos). */
export const filtroCopertina916 = (c) => `crop=${c.w}:${c.h}:${c.x}:${c.y},scale=${COPERTINA.w}:${COPERTINA.h}:flags=lanczos`;
