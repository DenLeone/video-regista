// 🪪 CardProdotto25D (micro-overlay sul soggetto, 2–3,5 s): scheda di prodotto, app o sponsor in 2.5D CSS (niente WebGL):
// prospettiva, inclinazione leggera e ferma (rotateY −6°, rotateX 2°: si posa in SPRING_CRISP da −12°/5°, mai una rotazione
// che gira), ombra morbida e un riflesso che passa una volta. Posizione scelta dal motore fuori dal viso (fascia alta in 9:16).
import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { MISURE_MODULI } from '../../stili/moduli.ts';
import { crisp, tra } from './curves.ts';
import { alfa, uscita, type TemaGrafiche } from './tema.tsx';

export const CARD_25D = MISURE_MODULI['card-prodotto'];

export const CardProdotto25D: React.FC<{
  titolo: string;
  sottotitolo?: string;
  prezzo?: string;
  immagine?: string;
  x: number;
  y: number;
  durata: number;
  tema: TemaGrafiche;
}> = ({ titolo, sottotitolo, prezzo, immagine, x, y, durata, tema }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = crisp(frame, fps, 0, 12);
  const testo = crisp(frame, fps, 4, 10);
  const riflesso = crisp(frame, fps, 6, 18);
  const via = uscita(frame, durata);
  const lato = immagine ? CARD_25D.h - 40 : 0;
  const titoloSize = Math.min(64, Math.floor((CARD_25D.w - 64 - (lato ? lato + 28 : 0)) / Math.max(4, titolo.length * 0.44)));
  return (
    <AbsoluteFill style={{ opacity: via, pointerEvents: 'none', perspective: 1400 }}>
      <div style={{
        position: 'absolute', left: x, top: y, width: CARD_25D.w, height: CARD_25D.h, boxSizing: 'border-box',
        borderRadius: tema.raggio, backgroundColor: tema.sfondo, border: `1px solid ${alfa(tema.testo, 0.18)}`,
        boxShadow: `0 30px 60px ${alfa('#000000', 0.55)}, 0 8px 18px ${alfa('#000000', 0.35)}`,
        transformStyle: 'preserve-3d', transformOrigin: '30% 50%',
        transform: `translateY(${tra(p, 40, 0)}px) rotateY(${tra(p, -12, -6)}deg) rotateX(${tra(p, 5, 2)}deg) scale(${tra(p, 0.96, 1)})`,
        opacity: Math.min(1, p * 1.8), overflow: 'hidden', display: 'flex', alignItems: 'center', gap: 28, padding: 20,
      }}>
        {immagine ? (
          <Img src={staticFile(`media/${immagine}`)} style={{ width: lato, height: lato, objectFit: 'cover', borderRadius: Math.max(8, tema.raggio - 6), flexShrink: 0 }} />
        ) : null}
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minWidth: 0, opacity: testo, transform: `translateX(${tra(testo, 14, 0)}px)` }}>
          <div style={{ fontFamily: tema.fontTitolo, fontWeight: 900, fontSize: titoloSize, lineHeight: 0.95, textTransform: 'uppercase', color: tema.testo, letterSpacing: '-0.01em' }}>{titolo}</div>
          {sottotitolo ? <div style={{ fontFamily: tema.fontCorpo, fontWeight: 500, fontSize: 28, lineHeight: 1.25, color: alfa(tema.testo, 0.78), marginTop: 10 }}>{sottotitolo}</div> : null}
          {prezzo ? <div style={{ fontFamily: tema.fontMono, fontWeight: 700, fontSize: 42, color: tema.numeri, marginTop: 12 }}>{prezzo}</div> : null}
        </div>
        {/* riflesso: una banda chiara che attraversa la scheda una volta sola */}
        <div style={{
          position: 'absolute', inset: 0, pointerEvents: 'none',
          background: `linear-gradient(105deg, transparent 0%, transparent ${tra(riflesso, -40, 110)}%, ${alfa('#FFFFFF', 0.1)} ${tra(riflesso, -25, 125)}%, transparent ${tra(riflesso, -10, 140)}%)`,
        }} />
      </div>
    </AbsoluteFill>
  );
};
