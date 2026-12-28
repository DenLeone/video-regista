// 🗺️ Mappa verticale (3/12): confini Natural Earth già ritagliati dal montaggio (scripts/mappe-verticali.mjs, niente rete nel
// render). La vista parte larga e stringe sul luogo (o sui due luoghi della rotta) con una curva che si posa; spillo che pulsa,
// etichetta bianca su fondo nero (alto contrasto). La rotta si disegna da un luogo all'altro.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { f, OMBRA_SCHEDA, slancio, via } from './comune';
import { AMBRA, AR_MAPPA, etichetteMappa, inPixel, vistaMappa, type Riquadro } from './prove';
import type { Piano } from './piano';

type Mappa = NonNullable<Piano['mappe']>[number];
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

export const MappaVerticale: React.FC<{ m: Mappa; posto: Riquadro; len: number }> = ({ m, posto, len }) => {
  const fr = useCurrentFrame();
  const entra = slancio(fr, 0, 10), esce = via(fr, len, 6);
  const zoom = interpolate(fr, [0, Math.min(f(1.4), len * 0.6)], [0, 1], { ...clamp, easing: Easing.bezier(0.16, 1, 0.3, 1) });
  const v = vistaMappa(m.da, m.a, zoom);
  const h = v.w / AR_MAPPA;
  const px = m.punti.map((p) => inPixel(v, p.x, p.y, posto.w));
  const nomi = etichetteMappa(px, m.punti.map((p) => p.nome), posto.w, posto.h);
  const rotta = m.rotta && m.punti.length === 2 ? interpolate(fr, [f(0.5), f(1.4)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) }) : 0;
  const [a, b] = m.punti;
  const arco = a && b ? `M${a.x} ${a.y}Q${(a.x + b.x) / 2} ${Math.min(a.y, b.y) - Math.hypot(b.x - a.x, b.y - a.y) * 0.25} ${b.x} ${b.y}` : '';
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: posto.left, top: posto.top, width: posto.w, height: posto.h, overflow: 'hidden', borderRadius: 14,
        backgroundColor: '#0C1118', boxShadow: OMBRA_SCHEDA, opacity: entra * (1 - esce), transform: `translateY(${(1 - entra) * 30}px)` }}>
        <svg width={posto.w} height={posto.h} viewBox={`${v.cx - v.w / 2} ${v.cy - h / 2} ${v.w} ${h}`} preserveAspectRatio="xMidYMid slice">
          {m.forme.map((s, i) => (
            <path key={i} d={s.d} fill={s.casa ? '#2B313B' : '#1A1F27'} stroke="rgba(255,255,255,0.35)" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
          ))}
          {arco ? <path d={arco} fill="none" stroke={AMBRA} strokeWidth={5} strokeLinecap="round" vectorEffect="non-scaling-stroke" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - rotta} /> : null}
        </svg>
        {m.punti.map((p, i) => {
          const q = px[i];
          const pulsa = ((fr - f(0.8)) % f(1.2)) / f(1.2);
          const arriva = slancio(fr, f(0.7) + i * f(0.6), 8);
          const n = nomi[i];
          return (
            <React.Fragment key={i}>
              {fr > f(0.8) ? <div style={{ position: 'absolute', left: q.x - 40, top: q.y - 40, width: 80, height: 80, borderRadius: 40, border: `4px solid ${AMBRA}`,
                transform: `scale(${(0.3 + pulsa * 0.9).toFixed(3)})`, opacity: (1 - pulsa) * arriva }} /> : null}
              <div style={{ position: 'absolute', left: q.x - 12, top: q.y - 12, width: 24, height: 24, borderRadius: 12, backgroundColor: AMBRA,
                border: '4px solid #fff', transform: `scale(${arriva})` }} />
              <div style={{ position: 'absolute', top: n.top, ...(n.sinistra ? { right: posto.w - q.x + 28 } : { left: n.left }), opacity: arriva,
                padding: '6px 14px', backgroundColor: '#000', color: '#fff', fontFamily: '"Sofia Sans", sans-serif', fontWeight: 800, fontSize: n.corpo,
                letterSpacing: '0.02em', textTransform: 'uppercase', whiteSpace: 'nowrap', borderRadius: 6 }}>{p.nome}</div>
            </React.Fragment>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
