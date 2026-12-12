// ✨ Halation / glow ottico (stile blackden-cinema-v1): bagliore multi-strato dello STESSO colore dell'elemento, mai un'ombra
// dura né un contorno. Fonte unica delle stringhe: lo stile (style.json) le copia e un test controlla che siano uguali.
// Puro (solo stringhe): importabile da Remotion e da Node.

export type TipoGlow = 'bianco' | 'rosso';

/** Bloom bianco morbido e diffuso (testi bianchi). */
export const GLOW_BIANCO = ['0 0 12px rgba(255,255,255,0.45)', '0 0 28px rgba(255,255,255,0.20)'] as const;
/** Halation rossa intensa (parola hero, barra del lower-third). */
export const GLOW_ROSSO = [
  '0 0 10px rgba(230,30,30,0.95)',
  '0 0 26px rgba(230,30,30,0.65)',
  '0 0 54px rgba(230,30,30,0.35)',
] as const;

/** Ombra nera morbidissima e diffusa SOTTO il glow bianco (leggibilità sui chiari): mai un contorno duro. */
export const OMBRA_MORBIDA = ['0 2px 18px rgba(0,0,0,0.72)', '0 0 40px rgba(0,0,0,0.52)'] as const;
/** Glow bianco + ombra morbida (i testi bianchi dello stile Cinema Glow). */
export const BIANCO_LEGGIBILE = [...GLOW_BIANCO, ...OMBRA_MORBIDA] as const;

export const glowStrati = (tipo: TipoGlow): readonly string[] => (tipo === 'rosso' ? GLOW_ROSSO : GLOW_BIANCO);

/** Valore CSS di `text-shadow` / `box-shadow` (strati separati da virgola). */
export const glowCss = (tipo: TipoGlow): string => glowStrati(tipo).join(', ');
/** Valore CSS del bianco leggibile (glow + ombra morbida sotto). */
export const biancoLeggibileCss = (): string => BIANCO_LEGGIBILE.join(', ');
