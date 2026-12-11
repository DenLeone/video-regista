// ⚖️ ConfrontoGrafico (a tutto schermo, 2,5–4 s): pro/contro, prima/dopo o barre di una metrica. Fondo scuro con micro-grana,
// due colonne (in 9:16 una sopra l'altra dentro la zona dei tasti, in 16:9 affiancate), voci che entrano una dopo l'altra in SPRING_CRISP
// (5 fotogrammi di passo); nelle barre la barra cresce e il numero sale con lei. Il valore più alto prende il colore dei numeri.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { crisp, tra } from './curves.ts';
import { alfa, Grana, type Formato, type TemaGrafiche } from './tema.tsx';

type Voce = { testo: string; valore?: number };
type Colonna = { etichetta: string; voci: Voce[] };

const PASSO = 5;

export const ConfrontoGrafico: React.FC<{
  variante: 'pro-contro' | 'prima-dopo' | 'barre';
  titolo?: string;
  sinistra: Colonna;
  destra?: Colonna;
  unita?: string;
  formato: Formato;
  zona: { xMin: number; xMax: number; yMin: number; yMax: number; uiRightCutX: number };
  tema: TemaGrafiche;
}> = ({ variante, titolo, sinistra, destra, unita = '', formato, zona, tema }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const v = formato === '9:16';
  const sx = zona.xMin + 24;
  const dx = Math.min(zona.xMax, zona.uiRightCutX) - 24;
  const larga = dx - sx;
  const top = v ? zona.yMin + 120 : zona.yMin + 60;
  const tit = crisp(frame, fps, 0, 10);
  const entra = (p: number, dy = 24): React.CSSProperties => ({ opacity: Math.min(1, p * 1.6), transform: `translateY(${tra(p, dy, 0)}px)` });

  const intestazione = titolo ? (
    <div style={{ position: 'absolute', left: sx, top, width: larga, fontFamily: tema.fontTitolo, fontWeight: 900, fontSize: v ? 96 : 88, lineHeight: 0.95, textTransform: 'uppercase', color: tema.testo, ...entra(tit, 30) }}>
      {titolo}
      <div style={{ height: 2, width: larga * tit, backgroundColor: alfa(tema.testo, 0.45), marginTop: 22 }} />
    </div>
  ) : null;
  const corpoTop = top + (titolo ? (v ? 190 : 170) : 0);

  if (variante === 'barre') {
    const voci = sinistra.voci.map((x, i) => ({ ...x, i }));
    const max = Math.max(1, ...voci.map((x) => Math.abs(x.valore ?? 0)));
    const migliore = voci.reduce((m, x) => ((x.valore ?? 0) > (m.valore ?? 0) ? x : m), voci[0]);
    // il blocco sta al centro tra il titolo e i sottotitoli (fascia bassa: in 9:16 da y ≈ 1130, in 16:9 da y ≈ 780)
    const fondo = zona.yMax - (v ? 400 : 220);
    const altezza = Math.min(v ? 230 : 210, (fondo - corpoTop) / voci.length);
    const inizio = corpoTop + Math.max(0, (fondo - corpoTop - altezza * voci.length) / 2);
    const spessore = v ? 22 : 26;
    return (
      <AbsoluteFill style={{ backgroundColor: tema.sfondo }}>
        <Grana frame={frame} w={width} h={height} />
        {intestazione}
        {voci.map((x) => {
          const p = crisp(frame, fps, 6 + x.i * PASSO, 14);
          const val = (x.valore ?? 0) * Math.min(1, p);
          const colore = x === migliore ? tema.numeri : alfa(tema.testo, 0.55);
          return (
            <div key={x.i} style={{ position: 'absolute', left: sx, top: inizio + x.i * altezza, width: larga, ...entra(p, 16) }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
                <span style={{ fontFamily: tema.fontCorpo, fontWeight: 600, fontSize: v ? 40 : 44, color: tema.testo }}>{x.testo}</span>
                <span style={{ fontFamily: tema.fontMono, fontWeight: 700, fontSize: 72, lineHeight: 1, color: colore }}>
                  {Number.isInteger(x.valore ?? 0) ? Math.round(val) : val.toFixed(1)}{unita ? ` ${unita}` : ''}
                </span>
              </div>
              <div style={{ height: spessore, width: larga, backgroundColor: alfa(tema.testo, 0.08), borderRadius: spessore / 2 }}>
                <div style={{ height: spessore, width: (larga * Math.abs(x.valore ?? 0)) / max, borderRadius: spessore / 2, backgroundColor: colore, transform: `scaleX(${Math.min(1, Math.max(0, p))})`, transformOrigin: 'left center' }} />
              </div>
            </div>
          );
        })}
      </AbsoluteFill>
    );
  }

  // pro-contro / prima-dopo: in 16:9 due colonne affiancate; in 9:16 una sopra l'altra a tutta larghezza (testo grande
  // sul telefono), il blocco al centro tra il titolo e i sottotitoli come le barre
  const colonne = [sinistra, destra].filter(Boolean) as Colonna[];
  const gap = v ? 56 : 80;
  const colW = v ? larga : (larga - gap * (colonne.length - 1)) / colonne.length;
  const corpo = v ? 48 : 40;
  const rigaVoce = (v ? 28 : 26) + corpo * 1.2;
  const altezzaColonna = (c: Colonna) => 56 + c.voci.length * rigaVoce;
  const fondo = zona.yMax - (v ? 400 : 220);
  const blocco = v ? colonne.reduce((a, c) => a + altezzaColonna(c), 0) + gap * (colonne.length - 1) : Math.max(...colonne.map(altezzaColonna));
  const inizio = corpoTop + Math.max(0, (fondo - corpoTop - blocco) / 2);
  const posto = (ci: number) => (v ? { left: sx, top: inizio + colonne.slice(0, ci).reduce((a, c) => a + altezzaColonna(c) + gap, 0) } : { left: sx + ci * (colW + gap), top: inizio });
  const segni = variante === 'pro-contro' ? ['+', '–'] : ['', ''];
  const coloriTesta = variante === 'pro-contro' ? [tema.numeri, tema.negativo] : [alfa(tema.testo, 0.6), tema.accento];
  return (
    <AbsoluteFill style={{ backgroundColor: tema.sfondo }}>
      <Grana frame={frame} w={width} h={height} />
      {intestazione}
      {colonne.map((c, ci) => {
        const testa = crisp(frame, fps, 4 + ci * 3, 10);
        return (
          <div key={ci} style={{ position: 'absolute', ...posto(ci), width: colW }}>
            <div style={{ fontFamily: tema.fontCorpo, fontWeight: 600, fontSize: 28, letterSpacing: '0.12em', textTransform: 'uppercase', color: coloriTesta[ci], paddingBottom: 14, borderBottom: `1px solid ${alfa(tema.testo, 0.25)}`, ...entra(testa, 12) }}>
              {c.etichetta}
            </div>
            {c.voci.map((x, i) => {
              const p = crisp(frame, fps, 10 + (i * colonne.length + ci) * PASSO, 12);
              return (
                <div key={i} style={{ display: 'flex', gap: 16, alignItems: 'baseline', marginTop: v ? 28 : 26, ...entra(p, 18) }}>
                  {segni[ci] ? <span style={{ fontFamily: tema.fontMono, fontWeight: 700, fontSize: corpo * 0.9, color: coloriTesta[ci], width: corpo * 0.6, flexShrink: 0 }}>{segni[ci]}</span> : null}
                  <span style={{ fontFamily: tema.fontCorpo, fontWeight: 500, fontSize: corpo, lineHeight: 1.2, color: tema.testo }}>
                    {x.testo}
                    {x.valore != null ? <span style={{ fontFamily: tema.fontMono, color: tema.numeri }}>{` ${x.valore}${unita ? ` ${unita}` : ''}`}</span> : null}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
