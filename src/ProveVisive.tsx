// 🗞️ Le prove visive del piano (documenti, mappe, grafici) nel loro posto: dentro le zone e mai sopra la faccia (src/prove.ts).
import React from 'react';
import { AbsoluteFill, Sequence, useVideoConfig } from 'remotion';
import { f } from './comune';
import { DocumentoEvidenziato } from './DocumentoEvidenziato';
import { GraficoCinetico } from './GraficoCinetico';
import { MappaVerticale } from './MappaVerticale';
import { Grana } from './motion/tema';
import { AR_GRAFICO_SCHERMO, AR_MAPPA, FONDO_GRAFICO, LARGA_MIN, postoProva, postoSchermo } from './prove';
import { LuceAnamorfica } from './LuceAnamorfica';
import { visoTra } from './viso';
import type { Piano } from './piano';

// `fondo`: colore del fondo a tutto schermo (motore unico); senza, la prova sta solo accanto al viso, come prima
export const ProveVisive: React.FC<{ piano: Piano; fondo?: string }> = ({ piano, fondo }) => {
  const { width, height } = useVideoConfig();
  const pezzo = (key: string, { at, dur, schermo }: { at: number; dur: number; schermo?: boolean }, ar: number, dentro: (posto: NonNullable<ReturnType<typeof postoProva>>, len: number) => React.ReactNode) => {
    // motore unico senza viso misurato in quel tratto: a tutto schermo, mai a caso sopra la faccia
    // (`schermo`: lo decide anche la QA quando accanto toccherebbe il viso ingrandito dallo zoom, scripts/stili/qa-correzioni.mjs)
    const accanto = fondo && (schermo || !visoTra(piano.viso, at, at + dur)) ? null : postoProva(piano.viso, at, dur, ar);
    const pieno = Boolean(fondo && !(accanto && accanto.w >= LARGA_MIN));
    const posto = pieno ? postoSchermo(key[0] === 'g' ? AR_GRAFICO_SCHERMO : ar, key[0] === 'd' ? 0.92 : 1) : accanto;
    const len = Math.max(2, f(dur));
    return posto ? (
      <Sequence key={key} from={f(at)} durationInFrames={len}>
        {pieno ? <AbsoluteFill style={{ backgroundColor: key[0] === 'g' ? FONDO_GRAFICO : fondo }}><Grana frame={0} w={width} h={height} /></AbsoluteFill> : null}
        {dentro(posto, len)}
        <div style={{ position: 'absolute', left: posto.left, top: posto.top, width: posto.w, height: posto.h, borderRadius: 14, overflow: 'hidden' }}><LuceAnamorfica attiva={piano.hollywood} /></div>
      </Sequence>
    ) : null;
  };
  return (
    <>
      {(piano.documenti || []).map((d, i) => pezzo(`d${i}`, d, d.ar || 0.8, (p, len) => <DocumentoEvidenziato d={d} posto={p} len={len} />))}
      {(piano.mappe || []).map((m, i) => pezzo(`m${i}`, m, AR_MAPPA, (p, len) => <MappaVerticale m={m} posto={p} len={len} />))}
      {(piano.grafici || []).map((g, i) => pezzo(`g${i}`, g, AR_MAPPA, (p, len) => <GraficoCinetico g={g} posto={p} len={len} />))}
    </>
  );
};
