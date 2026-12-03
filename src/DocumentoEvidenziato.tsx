// 🗞️ Documento evidenziato (3/12, Style Guide 4.2): ritaglio o screenshot appena inclinato (3° → 1,5°) e micro-zoom 100 → 105%;
// una striscia ambra #F5B041 passa da sinistra a destra sulle parole mentre Denis le dice (multiply: il testo resta nero e leggibile).
// Tutto dal fotogramma (useCurrentFrame), niente animazioni CSS.
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { f, OMBRA_SCHEDA, RifinituraScheda, slancio, via } from './comune';
import { AMBRA, passataEvidenziatore, pendenzaDocumento, type Riquadro } from './prove';
import type { Piano } from './piano';

type Documento = NonNullable<Piano['documenti']>[number];

export const DocumentoEvidenziato: React.FC<{ d: Documento; posto: Riquadro; len: number }> = ({ d, posto, len }) => {
  const fr = useCurrentFrame();
  const entra = slancio(fr, 0, 12), esce = via(fr, len, 6);
  const { gradi, zoom } = pendenzaDocumento(fr / Math.max(1, len));
  const t = d.at + fr / f(1);
  // senza box: le righe evidenziate una sotto l'altra nel terzo centrale del foglio
  const righe = d.evidenzia.map((e, i) => ({ e, box: e.box ?? [0.36 + i * 0.1, 0.08, 0.36 + i * 0.1 + 0.07, 0.92] as [number, number, number, number] }));
  return (
    <AbsoluteFill style={{ perspective: 1800 }}>
      <div style={{
        position: 'absolute', left: posto.left, top: posto.top, width: posto.w, height: posto.h, overflow: 'hidden', borderRadius: 14,
        backgroundColor: '#F4F1EA', boxShadow: OMBRA_SCHEDA, opacity: entra * (1 - esce),
        transform: `translateY(${(1 - entra) * 40}px) rotateX(${(gradi * 0.4).toFixed(3)}deg) rotateY(${(-gradi).toFixed(3)}deg) rotateZ(${(-gradi * 0.25).toFixed(3)}deg) scale(${zoom})`,
      }}>
        <Img src={staticFile(`media/${d.file}`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        {righe.map(({ e, box }, i) => {
          const p = passataEvidenziatore(t, e);
          const [y0, x0, y1, x1] = box;
          return (
            <div key={i} style={{
              position: 'absolute', left: `${x0 * 100}%`, top: `${y0 * 100}%`, height: `${(y1 - y0) * 100}%`,
              width: `${(x1 - x0) * 100 * p}%`, backgroundColor: AMBRA, mixBlendMode: 'multiply', opacity: 0.85, borderRadius: 4,
            }} />
          );
        })}
        <RifinituraScheda />
      </div>
    </AbsoluteFill>
  );
};
