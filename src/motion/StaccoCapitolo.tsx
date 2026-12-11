// 🔖 StaccoCapitolo (a tutto schermo, 1–1,8 s): quando Denis cambia argomento. Carta scura con micro-grana, griglia
// tipografica netta (filetti sottili ai margini), numero in mono, occhiello in corsivo, titolo condensato MAIUSCOLO.
// Ingressi sfalsati in SPRING_CRISP (filetti, numero, occhiello, titolo a 3 fotogrammi l'uno); stacco netto dentro e fuori.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { crisp, tra } from './curves.ts';
import { alfa, Grana, type Formato, type TemaGrafiche } from './tema.tsx';

export const StaccoCapitolo: React.FC<{
  titolo: string;
  numero?: number;
  occhiello?: string;
  formato: Formato;
  /** zona sicura del formato: i testi stanno dentro. */
  zona: { xMin: number; xMax: number; yMin: number; yMax: number; uiRightCutX: number };
  tema: TemaGrafiche;
}> = ({ titolo, numero, occhiello, formato, zona, tema }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const v = formato === '9:16';
  const sx = zona.xMin + 24;
  const dx = Math.min(zona.xMax, zona.uiRightCutX) - 24;
  const larga = dx - sx;
  const filetto = crisp(frame, fps, 0, 10);
  const num = crisp(frame, fps, 3, 10);
  const occ = crisp(frame, fps, 6, 10);
  const tit = crisp(frame, fps, 9, 12);
  // in 9:16 il titolo può andare su due righe (la parola più lunga o metà del titolo per riga): grande come una copertina
  const perRiga = v ? Math.max(...titolo.split(/\s+/).map((p) => p.length), Math.ceil(titolo.length / 2)) : titolo.length;
  const titoloSize = Math.min(v ? 190 : 170, Math.floor(larga / Math.max(3, perRiga * 0.42)));
  const centroY = v ? Math.round((zona.yMin + Math.min(zona.yMax, 1180)) / 2) : Math.round((zona.yMin + zona.yMax) / 2);
  const entra = (p: number, dy = 30): React.CSSProperties => ({ opacity: Math.min(1, p * 1.6), transform: `translateY(${tra(p, dy, 0)}px)` });
  return (
    <AbsoluteFill style={{ backgroundColor: tema.sfondo }}>
      <Grana frame={frame} w={width} h={height} />
      {/* griglia: due filetti verticali ai margini della zona e uno orizzontale sopra il titolo */}
      <div style={{ position: 'absolute', left: sx, top: zona.yMin, width: 1, height: (zona.yMax - zona.yMin) * filetto, backgroundColor: alfa(tema.testo, 0.16) }} />
      <div style={{ position: 'absolute', left: dx, top: zona.yMin, width: 1, height: (zona.yMax - zona.yMin) * filetto, backgroundColor: alfa(tema.testo, 0.16) }} />
      <div style={{ position: 'absolute', left: sx, top: centroY - 36, width: larga * filetto, height: 2, backgroundColor: alfa(tema.testo, 0.5) }} />
      {numero != null ? (
        <div style={{ position: 'absolute', left: sx + 4, top: centroY - 36 - 70, fontFamily: tema.fontMono, fontWeight: 700, fontSize: 48, color: tema.numeri, ...entra(num) }}>
          {String(numero).padStart(2, '0')}
        </div>
      ) : null}
      {occhiello ? (
        <div style={{ position: 'absolute', right: width - dx, top: centroY - 36 - 64, fontFamily: tema.fontOcchiello, fontStyle: 'italic', fontSize: 40, color: alfa(tema.testo, 0.8), ...entra(occ) }}>
          {occhiello}
        </div>
      ) : null}
      <div style={{
        position: 'absolute', left: sx, top: centroY - 10, width: larga, fontFamily: tema.fontTitolo, fontWeight: 900, fontSize: titoloSize,
        lineHeight: 0.92, textTransform: 'uppercase', color: tema.testo, letterSpacing: '-0.01em', ...entra(tit, 44),
      }}>
        {titolo}
      </div>
    </AbsoluteFill>
  );
};
