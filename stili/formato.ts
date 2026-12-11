// 📐 Formato del motore unico (11/12): lo stesso StylePack in 9:16 (1080×1920, i valori dello stile così come sono) o in
// 16:9 (1920×1080, posizioni ricavate qui dalla zona `orizzontale` di zone.json). Modulo puro: la zona arriva da fuori
// (src/zone.ts in Remotion, scripts/zone.mjs in Node), così i numeri stanno solo in zone.json.
import type { StylePack } from './schema.ts';

export type Formato = '9:16' | '16:9';
export type ZonaOrizzontale = { w: number; h: number; sicura: { x0: number; x1: number; y0: number; y1: number } };

export const formatoValido = (f: unknown): Formato => (f === '16:9' ? '16:9' : '9:16');
// 16:9 dal brief («Formato: 16:9», «Formato: orizzontale»); di base 9:16
export const formatoDalBrief = (brief = ''): Formato => (/formato\s*:\s*(16\s*[:x/]\s*9|orizzontal)/i.test(String(brief)) ? '16:9' : '9:16');

export function dimensioni(formato: Formato): { width: number; height: number } {
  return formato === '16:9' ? { width: 1920, height: 1080 } : { width: 1080, height: 1920 };
}

/** 16:9: titolo in alto a sinistra, sottotitoli centrati in basso sopra la barra del lettore, niente taglio dei tasti di IG. */
export function adattaFormato(style: StylePack, formato: Formato, zona: ZonaOrizzontale): StylePack {
  if (formato !== '16:9') return style;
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

/** Riquadro delle card dello stile: in 9:16 come sempre (fascia alta, larga quanto la zona sotto i tasti), in 16:9 a destra. */
export function boxCard(style: StylePack, formato: Formato): { left: number; top: number; width: number } {
  const sz = style.canvas.safeZone;
  if (formato === '16:9') {
    const width = 760;
    return { left: sz.xMax - width - 24, top: sz.yMin + 140, width };
  }
  const width = Math.min(sz.uiRightCutX - sz.xMin - 40, sz.xMax - sz.xMin - 80);
  return {
    left: sz.xMin + Math.round((sz.uiRightCutX - sz.xMin - width) / 2),
    top: Math.max(sz.yMin + 60, Math.min(style.subtitles.y - 520, sz.yMin + 220)),
    width,
  };
}
