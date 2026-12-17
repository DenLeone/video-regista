// Sottotitoli a 3 livelli (`displayMode: "gerarchia-3"`, stile blackden-gerarchia-v1): un blocco alla volta, già impaginato
// da stili/gerarchia.ts (adatta-regia). Qui solo il disegno: testo piatto (niente box, ombra o contorno), parole che si
// accumulano col parlato, entrata dissolvenza + scala 0,97 → 1 (livello 3 solo dissolvenza breve). Il blocco vive in una
// <Sequence> lunga fino al reset: alla fine sparisce tutto in un fotogramma.
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { entrataParola, GERARCHIA, type BloccoOut } from '../../stili/gerarchia.ts';

// metriche verticali di Inter (hhea): con line-height `lh` la prima baseline sta a `sopraBaseline(lh)·fontSize` dal bordo alto
const INTER_HHEA_ASC = 0.96875;
const INTER_HHEA_DISC = 0.2421875;
const sopraBaseline = (lh: number) => (lh - (INTER_HHEA_ASC + INTER_HHEA_DISC)) / 2 + INTER_HHEA_ASC;

type Props = {
  blocco: BloccoOut;
  /** fotogramma assoluto in cui parte la Sequence del blocco. */
  daFotogramma: number;
  fontFamily: string;
  /** livello 1 → (ritaglio della persona) → riga: il ritaglio va tra la parola gigante e le parole piccole. */
  ritaglio?: React.ReactNode;
};

export const GerarchiaCue: React.FC<Props> = ({ blocco, daFotogramma, fontFamily, ritaglio }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = (daFotogramma + frame) / fps;
  const ms = (startSec: number) => (t - startSec) * 1000;
  const l1 = blocco.l1;
  const e1 = entrataParola(ms(l1.startSec), 1);
  const lh = GERARCHIA.interlinea;
  return (
    <>
      {e1.opacita > 0 ? (
        <div
          style={{
            position: 'absolute',
            left: l1.x,
            top: l1.baseline - sopraBaseline(lh) * l1.fontSize,
            fontFamily,
            fontWeight: 700,
            fontSize: l1.fontSize,
            lineHeight: lh,
            letterSpacing: `${GERARCHIA.tracking}em`,
            color: l1.fusione?.colore ?? l1.colore,
            // fusione col fondo (overlay, soft-light, exclusion, multiply): il browser fonde anche i bordi col canale alfa del testo
            ...(l1.fusione && l1.fusione.css !== 'normal' ? { mixBlendMode: l1.fusione.css as React.CSSProperties['mixBlendMode'] } : {}),
            whiteSpace: 'pre',
            opacity: e1.opacita * (l1.fusione?.opacita ?? 1),
            transform: `scale(${e1.scala})`,
            transformOrigin: 'center center',
          }}
        >
          {l1.righe.join('\n')}
        </div>
      ) : null}
      {ritaglio}
      {blocco.riga.map((p) => {
        const e = entrataParola(ms(p.startSec), p.livello);
        if (e.opacita <= 0) return null;
        return (
          <div
            key={p.indice}
            style={{
              position: 'absolute',
              left: p.x,
              top: p.baseline - sopraBaseline(1) * p.fontSize,
              fontFamily,
              fontWeight: p.fontWeight,
              fontSize: p.fontSize,
              lineHeight: 1,
              letterSpacing: `${GERARCHIA.tracking}em`,
              color: p.colore,
              whiteSpace: 'pre',
              opacity: e.opacita,
              transform: `scale(${e.scala})`,
              transformOrigin: 'center center',
            }}
          >
            {p.testo}
          </div>
        );
      })}
    </>
  );
};
