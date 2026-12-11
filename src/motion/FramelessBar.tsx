// 📛 Lower-third «frameless-bar» (blackden-cinema-v1): niente sfondo né card. Barra verticale rossa con halation + NOME (Inter 700,
// maiuscolo) e Ruolo (Inter 500, grigio chiaro). Entrano insieme: testo con text-scramble di 4 fotogrammi, barra che si apre in verticale.
import React, { useMemo } from 'react';
import { measureText } from '@remotion/layout-utils';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import type { FontId } from '../../stili/fonts.ts';
import type { StylePack } from '../../stili/schema.ts';
import { glowCss } from './halation.ts';
import { ALTEZZA_NOME_PX, ALTEZZA_RUOLO_PX, BARRA_PX, GAP_BARRA_PX, GAP_RIGHE_PX, altezzaLowerThird, posizioneLowerThird } from './lowerThird.ts';
import { scrambleTesto } from './scramble.ts';

type Props = { nome: string; ruolo: string; startSec: number; style: StylePack; fontFor: (id: FontId) => string };
const APERTURA_BARRA_FRAME = 4;

export const FramelessBar: React.FC<Props> = ({ nome, ruolo, startSec, style, fontFor }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cn = style.cinema;
  const lt = cn?.lowerThird;
  const NOME = nome.toUpperCase();
  const pos = useMemo(() => {
    if (!lt) return null;
    const w = (testo: string, size: number, id: FontId, peso: number) =>
      measureText({ text: testo, fontFamily: fontFor(id), fontSize: size, fontWeight: String(peso), letterSpacing: `${lt.letterSpacing}em`, validateFontIsLoaded: false }).width;
    const larghezza = Math.max(w(NOME, ALTEZZA_NOME_PX, lt.nomeFontId, lt.nomeFontWeight), w(ruolo, ALTEZZA_RUOLO_PX, lt.ruoloFontId, lt.ruoloFontWeight));
    return posizioneLowerThird(style.canvas.safeZone, style.subtitles.y, larghezza);
  }, [lt, NOME, ruolo, style.canvas.safeZone, style.subtitles.y, fontFor]);
  if (!cn || !lt || !lt.enabled || !pos) return null;
  const f = frame - Math.round(startSec * fps);
  if (f < 0) return null;
  const apertura = Math.min(1, (f + 1) / APERTURA_BARRA_FRAME);
  const h = altezzaLowerThird();
  const base: React.CSSProperties = { position: 'absolute', whiteSpace: 'nowrap', letterSpacing: `${lt.letterSpacing}em`, lineHeight: 1, textShadow: cn.halation.bianco ? glowCss('bianco') : undefined };
  return (
    <div style={{ position: 'absolute', left: pos.left, top: pos.top, width: pos.width, height: h }}>
      <div style={{ position: 'absolute', left: 0, top: (h * (1 - apertura)) / 2, width: BARRA_PX, height: h * apertura, backgroundColor: cn.paletta.rosso, boxShadow: cn.halation.rosso ? glowCss('rosso') : undefined }} />
      <div style={{ ...base, left: BARRA_PX + GAP_BARRA_PX, top: 0, fontFamily: fontFor(lt.nomeFontId), fontWeight: lt.nomeFontWeight, fontSize: ALTEZZA_NOME_PX, color: cn.paletta.bianco }}>
        {scrambleTesto(NOME, f, { durata: cn.scramble.frames })}
      </div>
      <div style={{ ...base, left: BARRA_PX + GAP_BARRA_PX, top: ALTEZZA_NOME_PX + GAP_RIGHE_PX, fontFamily: fontFor(lt.ruoloFontId), fontWeight: lt.ruoloFontWeight, fontSize: ALTEZZA_RUOLO_PX, color: cn.paletta.grigio }}>
        {scrambleTesto(ruolo, f, { durata: cn.scramble.frames })}
      </div>
    </div>
  );
};
