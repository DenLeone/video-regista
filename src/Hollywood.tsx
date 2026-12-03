// 🎬 Hollywood layer (3/12): l'obiettivo intorno alle clip (rack focus, vuoto finale, Camera Impact), la profondità 2.5D delle
// grafiche dietro la persona e la luce anamorfica. Tutto dal fotogramma (useCurrentFrame), curve in src/hollywood.ts.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { durataClip, Piano } from './piano';
import { f, schedeInserti, Sfx } from './comune';
import { fuoco, impatto, parallasse, spintaFinale } from './hollywood';
import { tempiProve } from './prove';

// le grafiche che chiedono il fuoco: prove visive e schede (in secondi)
const grafiche = (piano: Piano) => [...tempiProve(piano), ...schedeInserti(piano).map((s) => ({ at: s.from / f(1), dur: s.len / f(1) }))];
const conRitaglio = (piano: Piano) => piano.clips.some((c) => c.ritaglio);

// intorno a <Clips>: lo sfondo va fuori fuoco sotto le grafiche; la spinta finale e la scossa ai cambi d'atto solo senza
// la persona ritagliata (il ritaglio sopra non combacerebbe più), la scossa solo con «Hollywood: sì»
export const Obiettivo: React.FC<{ piano: Piano; children: React.ReactNode }> = ({ piano, children }) => {
  const fr = useCurrentFrame();
  const t = fr / f(1);
  const blur = fuoco(t, grafiche(piano));
  const mobile = !conRitaglio(piano);
  const cambi = piano.hollywood ? (piano.atti || []).map(f) : [];
  const k = mobile ? impatto(fr, cambi) : { scala: 1, gradi: 0 };
  const s = (mobile ? spintaFinale(t, piano.vuoto) : 1) * k.scala;
  return (
    <AbsoluteFill style={{ filter: blur > 0 ? `blur(${blur}px)` : undefined, transform: s !== 1 || k.gradi ? `scale(${s}) rotate(${k.gradi}deg)` : undefined, transformOrigin: '50% 40%' }}>
      {children}
    </AbsoluteFill>
  );
};

// il colpo sotto (sub) ai cambi d'atto, solo con «Hollywood: sì»
export const ColpiAtto: React.FC<{ piano: Piano; sfx: number }> = ({ piano, sfx }) => (
  <>{piano.hollywood && sfx > 0 ? (piano.atti || []).map((a, i) => <Sfx key={`at${i}`} nome="impatto" da={f(a)} volume={0.3 * sfx} />) : null}</>
);

// 🧱 grafiche dietro la persona: scivolano al contrario dell'avanzamento (±12 px lungo la clip in corso)
export const Profondita: React.FC<{ piano: Piano; children: React.ReactNode }> = ({ piano, children }) => {
  const fr = useCurrentFrame();
  let da = 0, len = 1;
  for (const c of piano.clips) { const l = f(durataClip(c)); if (fr < da + l) { len = l; break; } da += l; }
  const dx = parallasse((fr - da) / Math.max(1, len));
  return <AbsoluteFill style={{ transform: `translate(${dx}px, ${(dx / 3).toFixed(2)}px)` }}>{children}</AbsoluteFill>;
};
