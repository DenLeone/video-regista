// 📛 Lower-third «frameless-bar» (blackden-cinema-v1): nessuno sfondo né card, solo una barra verticale rossa a sinistra e due righe
// (NOME e Ruolo). Qui la geometria pura, dentro le zone sicure del formato (zone.json, già lette dallo stile adattato).

export type ZonaSicura = { xMin: number; xMax: number; yMin: number; yMax: number; uiRightCutX: number; uiRightCutY: number };
export type RigaLowerThird = { left: number; top: number; width: number; height: number };

export const BARRA_PX = 4;
export const ALTEZZA_NOME_PX = 38; // NOME, uppercase Inter 700
export const ALTEZZA_RUOLO_PX = 30; // Ruolo, Inter 500
export const GAP_RIGHE_PX = 4;
export const GAP_BARRA_PX = 16;
export const ARIA_SOPRA_SOTTOTITOLI_PX = 28;

/** Altezza del blocco (barra = nome + ruolo). */
export const altezzaLowerThird = (): number => ALTEZZA_NOME_PX + GAP_RIGHE_PX + ALTEZZA_RUOLO_PX;

/**
 * Il blocco sta a sinistra, sopra la riga dei sottotitoli, dentro la zona sicura. Sotto uiRightCutY non va oltre uiRightCutX (i tasti di
 * Instagram del 9:16); mai sotto il bordo basso della zona. `larghezza` = il testo più largo fra nome e ruolo (misurato).
 */
export function posizioneLowerThird(sz: ZonaSicura, sottotitoliY: number, larghezza: number): RigaLowerThird {
  const h = altezzaLowerThird();
  const top = Math.max(sz.yMin, Math.min(sottotitoliY - ARIA_SOPRA_SOTTOTITOLI_PX - h, sz.yMax - h));
  const limite = top + h > sz.uiRightCutY ? sz.uiRightCutX : sz.xMax;
  const totale = BARRA_PX + GAP_BARRA_PX + larghezza;
  const width = Math.min(totale, limite - sz.xMin);
  return { left: sz.xMin, top, width, height: h };
}
