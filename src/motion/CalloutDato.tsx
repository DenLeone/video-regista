// 📌 CalloutDato (micro-overlay sul soggetto, 1,5–3 s): il dato chiave detto da Denis in un badge sobrio; con una punta
// (puntaX/puntaY, un oggetto preciso nell'inquadratura) una linea d'ancoraggio sottile. Senza punta solo il badge: una linea
// che indica la testa non dice niente (prova dell'11/12). La posizione la sceglie il motore fuori dal viso (scripts/stili/adatta-regia.mjs
// `posizionaModuli`, con piano.viso e zone.json); qui solo il disegno. Entrata SPRING_CRISP sfalsata: linea, punto, badge.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { MISURE_MODULI } from '../../stili/moduli.ts';
import { crisp, tra } from './curves.ts';
import { alfa, uscita, type TemaGrafiche } from './tema.tsx';

export const CALLOUT = MISURE_MODULI.callout;

export const CalloutDato: React.FC<{
  valore: string;
  etichetta?: string;
  x: number;
  y: number;
  puntaX?: number;
  puntaY?: number;
  durata: number;
  tema: TemaGrafiche;
}> = ({ valore, etichetta, x, y, puntaX, puntaY, durata, tema }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const linea = crisp(frame, fps, 0, 10);
  const punto = crisp(frame, fps, 4, 8);
  const badge = crisp(frame, fps, 2, 10);
  const via = uscita(frame, durata);
  return (
    <AbsoluteFill style={{ opacity: via, pointerEvents: 'none' }}>
      {puntaX != null && puntaY != null ? <Linea x={x} y={y} puntaX={puntaX} puntaY={puntaY} linea={linea} punto={punto} tema={tema} w={width} h={height} /> : null}
      <div style={{
        position: 'absolute', left: x, top: y, width: CALLOUT.w, height: CALLOUT.h, boxSizing: 'border-box',
        padding: '18px 26px', borderRadius: Math.min(tema.raggio, 16), backgroundColor: alfa(tema.sfondo, 0.9),
        border: `1px solid ${alfa(tema.testo, 0.22)}`, boxShadow: tema.ombra,
        opacity: Math.min(1, badge * 1.6), transform: `translateY(${tra(badge, 16, 0)}px)`,
        display: 'flex', flexDirection: 'column', justifyContent: 'center',
      }}>
        {etichetta ? (
          <div style={{ fontFamily: tema.fontCorpo, fontWeight: 500, fontSize: 24, letterSpacing: '0.08em', textTransform: 'uppercase', color: alfa(tema.testo, 0.7), marginBottom: 6 }}>
            {etichetta}
          </div>
        ) : null}
        <div style={{ fontFamily: tema.fontMono, fontWeight: 700, fontSize: Math.min(60, Math.floor((CALLOUT.w - 52) / (valore.length * 0.62))), lineHeight: 1, color: tema.numeri, whiteSpace: 'nowrap' }}>{valore}</div>
      </div>
    </AbsoluteFill>
  );
};

// la linea parte dal bordo del badge più vicino alla punta, si disegna in SPRING_CRISP e finisce in un punto
const Linea: React.FC<{ x: number; y: number; puntaX: number; puntaY: number; linea: number; punto: number; tema: TemaGrafiche; w: number; h: number }> = ({ x, y, puntaX, puntaY, linea, punto, tema, w, h }) => {
  const ax = puntaX < x ? x : puntaX > x + CALLOUT.w ? x + CALLOUT.w : x + CALLOUT.w / 2;
  const ay = puntaY > y + CALLOUT.h ? y + CALLOUT.h : puntaY < y ? y : y + CALLOUT.h / 2;
  const lunghezza = Math.hypot(puntaX - ax, puntaY - ay);
  return (
    <svg width={w} height={h} style={{ position: 'absolute', inset: 0 }}>
      <line x1={ax} y1={ay} x2={puntaX} y2={puntaY} stroke={alfa(tema.testo, 0.8)} strokeWidth={2}
        strokeDasharray={lunghezza} strokeDashoffset={(1 - linea) * lunghezza} />
      <circle cx={puntaX} cy={puntaY} r={7 * punto} fill={tema.numeri} />
      <circle cx={puntaX} cy={puntaY} r={14 * punto} fill="none" stroke={alfa(tema.numeri, 0.45)} strokeWidth={1.5} />
    </svg>
  );
};
