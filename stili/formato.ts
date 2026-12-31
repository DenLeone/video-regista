// 📐 Formato del motore unico (11/12): lo stesso StylePack in 9:16 (1080×1920, i valori dello stile così come sono) o in
// 16:9 (1920×1080, posizioni ricavate qui dalla zona `orizzontale` di zone.json) o in 4:3 (1440×1080, girato 16:9 ritagliato sul
// viso, zona `quattroTerzi`: stessa altezza del 16:9, vedi cropX43). Modulo puro: la zona arriva da fuori
// (src/zone.ts in Remotion, scripts/zone.mjs in Node), così i numeri stanno solo in zone.json.
import type { StylePack } from './schema.ts';

export type Formato = '9:16' | '16:9' | '4:3';
export type ZonaOrizzontale = { w: number; h: number; sicura: { x0: number; x1: number; y0: number; y1: number } };

export const formatoValido = (f: unknown): Formato => (f === '16:9' || f === '4:3' ? f : '9:16');
// 16:9 o 4:3 dal brief («Formato: 16:9», «Formato: orizzontale», «Formato: 4:3»); di base 9:16
export const formatoDalBrief = (brief = ''): Formato => {
  const b = String(brief);
  if (/formato\s*:\s*4\s*[:x/]\s*3/i.test(b)) return '4:3';
  return /formato\s*:\s*(16\s*[:x/]\s*9|orizzontal)/i.test(b) ? '16:9' : '9:16';
};
/** Vero per i formati larghi (16:9 e 4:3): girato orizzontale a tutto campo, zona `orizzontale` o `quattroTerzi`. */
export const eOrizzontale = (f: Formato): boolean => f !== '9:16';

export function dimensioni(formato: Formato): { width: number; height: number } {
  if (formato === '4:3') return { width: 1440, height: 1080 };
  return formato === '16:9' ? { width: 1920, height: 1080 } : { width: 1080, height: 1920 };
}

/** La zona sicura del formato largo: `quattroTerzi` per il 4:3, `orizzontale` per il 16:9 (zone.json, mai numeri copiati). */
export function zonaDelFormato(zone: { orizzontale: ZonaOrizzontale; quattroTerzi: ZonaOrizzontale }, formato: Formato): ZonaOrizzontale {
  return formato === '4:3' ? zone.quattroTerzi : zone.orizzontale;
}

/**
 * 4:3 da un girato 16:9: quanta parte della larghezza resta (`vis`, 0,75 per un 16:9 vero), dove parte il ritaglio (`x0`, frazione
 * della larghezza della clip) e la stessa cosa come `object-position` (`pos` 0..1). Il viso `cx` (frazione della clip) va al centro
 * del 4:3, ma il ritaglio resta sempre dentro il fotogramma (mai bande nere).
 */
export function cropX43(cx: number, aspettoSorgente = 16 / 9): { vis: number; x0: number; pos: number } {
  const vis = Math.min(1, 4 / 3 / aspettoSorgente);
  if (vis >= 1) return { vis: 1, x0: 0, pos: 0.5 };
  const c = Number.isFinite(cx) ? cx : 0.5;
  const x0 = Math.min(1 - vis, Math.max(0, c - vis / 2));
  return { vis, x0: +x0.toFixed(4), pos: +(x0 / (1 - vis)).toFixed(4) };
}
/** Una x della clip (frazione) nel fotogramma 4:3 ritagliato (frazione del canvas). */
export const xNelCrop = (x: number, crop: { vis: number; x0: number }): number => Math.min(1, Math.max(0, (x - crop.x0) / crop.vis));

/** 16:9 e 4:3: titolo in alto a sinistra, sottotitoli centrati in basso sopra la barra del lettore, niente taglio dei tasti di IG. */
export function adattaFormato(style: StylePack, formato: Formato, zona: ZonaOrizzontale): StylePack {
  if (!eOrizzontale(formato)) return style;
  const s = zona.sicura;
  const sub = style.subtitles;
  const subSize = Math.round(sub.fontSize * 0.95);
  const righe = 2 * subSize * (sub.lineHeight ?? 1.12);
  return {
    ...style,
    canvas: {
      ...style.canvas,
      width: zona.w,
      height: zona.h,
      safeZone: { xMin: s.x0, xMax: s.x1, yMin: s.y0, yMax: s.y1, uiRightCutX: s.x1, uiRightCutY: s.y1 },
    } as StylePack['canvas'],
    hookTitle: {
      ...style.hookTitle,
      x: s.x0 + 24,
      y: s.y0 + 20,
      fontSize: Math.round(style.hookTitle.fontSize * 0.8),
      maxWidth: Math.min(1100, s.x1 - s.x0 - 48),
      align: 'left',
    },
    subtitles: { ...sub, fontSize: subSize, maxWidth: Math.min(1300, s.x1 - s.x0), y: Math.round(s.y1 - righe - 10) },
  };
}

/** Riquadro delle card dello stile: in 9:16 come sempre (fascia alta, larga quanto la zona sotto i tasti), in 16:9 e 4:3 a destra. */
export function boxCard(style: StylePack, formato: Formato): { left: number; top: number; width: number } {
  const sz = style.canvas.safeZone;
  if (formato !== '9:16') {
    const width = formato === '4:3' ? 420 : 760; // 4:3: a destra del viso centrato restano ~500 px, la card più stretta non lo copre
    return { left: sz.xMax - width - 24, top: sz.yMin + 140, width };
  }
  const width = Math.min(sz.uiRightCutX - sz.xMin - 40, sz.xMax - sz.xMin - 80);
  return {
    left: sz.xMin + Math.round((sz.uiRightCutX - sz.xMin - width) / 2),
    top: Math.max(sz.yMin + 60, Math.min(style.subtitles.y - 520, sz.yMin + 220)),
    width,
  };
}

/**
 * Schermo diviso (`eterno-v1`, 31/12): la metà della persona (`persona`, px) e il riquadro sicuro dell'altra metà (`scena`) per la scheda grande o la
 * clip di un altro. 9:16: scena sopra e persona sotto, così niente finisce sul viso; 16:9 e 4:3: scena a sinistra e persona a destra.
 */
export function metaScena(formato: Formato, zona: { x0: number; y0: number; x1: number; y1: number }): { persona: { left: number; top: number; w: number; h: number }; scena: { x: number; y: number; w: number; h: number } } {
  const { width: W, height: H } = dimensioni(formato);
  if (formato === '9:16') return { persona: { left: 0, top: H / 2, w: W, h: H / 2 }, scena: { x: zona.x0, y: zona.y0, w: zona.x1 - zona.x0, h: H / 2 - 30 - zona.y0 } };
  return { persona: { left: W / 2, top: 0, w: W / 2, h: H }, scena: { x: zona.x0, y: zona.y0, w: W / 2 - 30 - zona.x0, h: zona.y1 - zona.y0 } };
}
