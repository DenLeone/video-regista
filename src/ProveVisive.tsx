// 🗞️ Le prove visive del piano (documenti, mappe, grafici) nel loro posto: dentro le zone e mai sopra la faccia (src/prove.ts).
import React from 'react';
import { Sequence } from 'remotion';
import { f } from './comune';
import { DocumentoEvidenziato } from './DocumentoEvidenziato';
import { GraficoCinetico } from './GraficoCinetico';
import { MappaVerticale } from './MappaVerticale';
import { AR_MAPPA, postoProva } from './prove';
import { LuceAnamorfica } from './LuceAnamorfica';
import type { Piano } from './piano';

export const ProveVisive: React.FC<{ piano: Piano }> = ({ piano }) => {
  const pezzo = (key: string, at: number, dur: number, ar: number, dentro: (posto: NonNullable<ReturnType<typeof postoProva>>, len: number) => React.ReactNode) => {
    const posto = postoProva(piano.viso, at, dur, ar);
    const len = Math.max(2, f(dur));
    return posto ? (
      <Sequence key={key} from={f(at)} durationInFrames={len}>
        {dentro(posto, len)}
        <div style={{ position: 'absolute', left: posto.left, top: posto.top, width: posto.w, height: posto.h, borderRadius: 14, overflow: 'hidden' }}><LuceAnamorfica attiva={piano.hollywood} /></div>
      </Sequence>
    ) : null;
  };
  return (
    <>
      {(piano.documenti || []).map((d, i) => pezzo(`d${i}`, d.at, d.dur, d.ar || 0.8, (p, len) => <DocumentoEvidenziato d={d} posto={p} len={len} />))}
      {(piano.mappe || []).map((m, i) => pezzo(`m${i}`, m.at, m.dur, AR_MAPPA, (p, len) => <MappaVerticale m={m} posto={p} len={len} />))}
      {(piano.grafici || []).map((g, i) => pezzo(`g${i}`, g.at, g.dur, AR_MAPPA, (p, len) => <GraficoCinetico g={g} posto={p} len={len} />))}
    </>
  );
};
