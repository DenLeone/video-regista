// 📊 Grafico cinetico (3/12, Style Guide 4.2): fondo #0E0F12, barre o linea bianche disegnate con spring({ damping: 200 })
// in 15 fotogrammi, etichette con cifre tabellari, l'ultimo valore (quello che conta) in ambra.
import React from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { OMBRA_SCHEDA, slancio, via } from './comune';
import { AMBRA, cifra, corpoGrafico, etichettaGrafico, FONDO_GRAFICO, scalaGrafico, type Riquadro } from './prove';
import type { Piano } from './piano';

type Grafico = NonNullable<Piano['grafici']>[number];
const TESTO: React.CSSProperties = { fontFamily: '"Sofia Sans", sans-serif', fontVariantNumeric: 'tabular-nums', color: '#fff' };

export const GraficoCinetico: React.FC<{ g: Grafico; posto: Riquadro; len: number }> = ({ g, posto, len }) => {
  const fr = useCurrentFrame();
  const { fps } = useVideoConfig();
  const entra = slancio(fr, 0, 10), esce = via(fr, len, 6);
  const alti = scalaGrafico(g.valori);
  const n = g.valori.length;
  const k = Math.max(1, posto.h / 540); // a tutto schermo (motore unico) il riquadro è più alto: testi in proporzione
  const pad = { x: 48, top: (g.titolo ? 96 : 40) * k + (k > 1 ? 54 : 0), bottom: 70 * k };
  const W = posto.w - pad.x * 2, H = posto.h - pad.top - pad.bottom;
  const cresce = (i: number) => spring({ frame: fr - 6 - i * 3, fps, config: { damping: 200 }, durationInFrames: 15 });
  const passo = W / n;
  const punti = alti.map((a, i) => ({ x: pad.x + passo * (i + 0.5), y: pad.top + H * (1 - a) }));
  const linea = spring({ frame: fr - 6, fps, config: { damping: 200 }, durationInFrames: 18 });
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: posto.left, top: posto.top, width: posto.w, height: posto.h, borderRadius: 14, overflow: 'hidden',
        backgroundColor: FONDO_GRAFICO, boxShadow: OMBRA_SCHEDA, opacity: entra * (1 - esce), transform: `translateY(${(1 - entra) * 30}px)` }}>
        {g.titolo ? <div style={{ ...TESTO, position: 'absolute', left: pad.x, top: 28 * k, fontSize: corpoGrafico(g.titolo, 42 * k, W), whiteSpace: 'nowrap', fontWeight: 800 }}>{g.titolo}</div> : null}
        <svg width={posto.w} height={posto.h} style={{ position: 'absolute', inset: 0 }}>
          <line x1={pad.x} x2={posto.w - pad.x} y1={pad.top + H} y2={pad.top + H} stroke="rgba(255,255,255,0.25)" strokeWidth={2} />
          {g.forma === 'barre'
            ? alti.map((a, i) => {
              const h = Math.max(4, H * a) * cresce(i);
              return <rect key={i} x={pad.x + passo * i + passo * 0.18} width={passo * 0.64} y={pad.top + H - h} height={h} rx={6} fill={i === n - 1 ? AMBRA : '#fff'} />;
            })
            : <polyline points={punti.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#fff" strokeWidth={6} strokeLinejoin="round" strokeLinecap="round"
              pathLength={1} strokeDasharray="1" strokeDashoffset={1 - linea} />}
          {g.forma === 'linea' ? <circle cx={punti[n - 1].x} cy={punti[n - 1].y} r={14 * cresce(n - 1)} fill={AMBRA} /> : null}
        </svg>
        {g.valori.map((v, i) => {
          const p = punti[i], s = cresce(i), nome = etichettaGrafico(v.etichetta, k, passo), valore = `${cifra(v.valore)}${g.unita ? ` ${g.unita}` : ''}`;
          return (
            <React.Fragment key={i}>
              <div style={{ ...TESTO, position: 'absolute', left: p.x - passo / 2, width: passo, textAlign: 'center', top: (g.forma === 'barre' ? pad.top + H - Math.max(4, H * alti[i]) * s : p.y) - 54 * k,
                fontSize: corpoGrafico(valore, (i === n - 1 ? 44 : 34) * k, passo), whiteSpace: 'nowrap', fontWeight: 800, color: i === n - 1 ? AMBRA : '#fff', opacity: s }}>{valore}</div>
              <div style={{ ...TESTO, position: 'absolute', left: p.x - passo / 2, width: passo, textAlign: 'center', top: pad.top + H + 14 * k, fontSize: nome.px, whiteSpace: nome.aCapo ? 'normal' : 'nowrap', lineHeight: 1.1, fontWeight: 600, opacity: 0.75 }}>{v.etichetta}</div>
            </React.Fragment>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
