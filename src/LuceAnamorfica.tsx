// ✨ Luce anamorfica (3/12, solo con «Hollywood: sì»): una striscia ambra al 22% in «screen» attraversa il riquadro della grafica nei
// suoi primi 0,6 s. Sta DENTRO il riquadro (scheda, prova, titolo d'apertura), mai sul viso; è luce sopra la grafica, non tocca
// i colori del girato. Va dentro la Sequence della grafica (fotogramma 0 = entrata). Niente import da comune.tsx (eviterebbe un giro).
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { luce, LUCE } from './hollywood';

// `da`: secondi dall'inizio della Sequence (il gancio parte 0,7 s prima del video: la luce va nei primi 0,6 s del video)
export const LuceAnamorfica: React.FC<{ attiva?: boolean; da?: number }> = ({ attiva, da = 0 }) => {
  const fr = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = attiva ? luce(fr / fps, da) : null;
  if (p == null) return null;
  return (
    <AbsoluteFill style={{ overflow: 'hidden', pointerEvents: 'none', mixBlendMode: 'screen' }}>
      <div style={{ position: 'absolute', top: '38%', height: '24%', width: '70%', left: `${-70 + p * 170}%`, opacity: LUCE.opacita,
        background: `linear-gradient(90deg, transparent, ${LUCE.colore} 45%, #FFF4DC 50%, ${LUCE.colore} 55%, transparent)`, filter: 'blur(6px)' }} />
    </AbsoluteFill>
  );
};
