// blackden-tahrima-v1 (`displayMode: "tahrima"`, Fase 1, solo 9:16): un blocco alla volta, già impaginato da stili/tahrima.ts. Qui solo il
// disegno dei beat: talking_head (testo nello spazio libero), collage (girato scurito + persona ritagliata + targhette oro),
// split_scene (due B-roll con wipe + persona al centro con contorno oro netto), negativo tipografico (fondo rosso scuro + parola
// gigante semitrasparente) e il flash invertito (1–2 fotogrammi). Tutto minuscolo; il blocco vive in una <Sequence> lunga fino al reset
// (a fine blocco sparisce tutto in un fotogramma, taglio netto).
import React from 'react';
import { Loop, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORI, entrataTesto, geoDi, lineaVisibile, rettCard, TAHRIMA, TAHRIMA_169, type BloccoTahrima, type ClipB, type Linea, type ZonaTesto } from '../../stili/tahrima.ts';

const ease = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;

type Props = {
  blocco: BloccoTahrima;
  /** fotogramma assoluto in cui parte la Sequence del blocco. */
  daFotogramma: number;
  fontSans: string;
  fontSerif: string;
  /** persona ritagliata (webm con alfa) già in <Sequence>, solo per i beat che la usano. */
  ritaglio?: React.ReactNode;
};

// (il contorno oro dello split non è più un filtro SVG per fotogramma: lo disegna ritaglio.py dentro il ritaglio, vedi fileContorno)

// 9:16: due pannelli uno sopra l'altro (il primo entra da sinistra, il secondo da destra: wipe orizzontale). 16:9: uno a sinistra e uno a destra
// (divisione verticale), il primo entra dall'alto e il secondo dal basso (wipe verticale).
const Pannello: React.FC<{ clip: ClipB; fps: number; pos: number; da: 'sinistra' | 'destra'; progresso: number; verticale?: boolean; W: number; H: number }> = ({ clip, fps, pos, da, progresso, verticale, W, H }) => {
  const p = Math.round(progresso * 1000) / 10;
  const lunghezza = Math.max(1, Math.round((clip.end - clip.start) * fps));
  const riquadro = verticale ? { left: pos, width: W / 2, top: 0, height: H } : { left: 0, width: W, top: pos, height: H / 2 };
  const clipPath = verticale ? (da === 'sinistra' ? `inset(0 0 ${100 - p}% 0)` : `inset(${100 - p}% 0 0 0)`) : da === 'sinistra' ? `inset(0 ${100 - p}% 0 0)` : `inset(0 0 0 ${100 - p}%)`;
  return (
    <div style={{ position: 'absolute', ...riquadro, overflow: 'hidden', background: COLORI.nero, clipPath }}>
      <Loop durationInFrames={lunghezza}>
        <OffthreadVideo src={staticFile(`media/${clip.file}`)} startFrom={Math.round(clip.start * fps)} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </Loop>
    </div>
  );
};

export const TahrimaCue: React.FC<Props> = ({ blocco, daFotogramma, fontSans, fontSerif, ritaglio }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const T = geoDi(blocco.formato);
  const verticale = T.formato === '16:9';
  const t = (daFotogramma + frame) / fps;
  const ms = (startSec: number) => (t - startSec) * 1000;
  const k = blocco.chiave;
  const neg = blocco.beat === 'beat_negativo_rombo';
  const lh = T.interlinea;

  // ---- chiave: pop 96 → 100% + dissolvenza; evidenziatore o barra con la loro espansione
  const e = entrataTesto(ms(k.startSec), 'chiave');
  const righe = k.righe;
  const pad = T.barraPad;
  const aDestra = k.dx != null;
  const pBarra = ease(ms(k.startSec) / T.barraMs), pEvid = ease(ms(k.startSec) / T.evidenziatoreMs);
  // ogni riga è un elemento largo quanto il suo testo (misura vera del browser): evidenziatore e barra lo seguono esattamente
  const chiave =
    e.opacita > 0 ? (
      <div
        style={{
          position: 'absolute', top: k.y, ...(aDestra ? { right: T.W - (k.dx as number) } : { left: k.x }), display: 'flex', flexDirection: 'column',
          alignItems: aDestra ? 'flex-end' : 'flex-start', opacity: e.opacita, transform: `scale(${e.scala})`, transformOrigin: aDestra ? 'right center' : 'left center',
        }}
      >
        {righe.map((r, i) => (
          <span
            key={i}
            style={{
              position: 'relative', display: 'inline-block', whiteSpace: 'pre', textTransform: 'lowercase', fontFamily: fontSans, fontWeight: 900,
              fontSize: k.fontSize, lineHeight: lh, letterSpacing: `${T.tracking}em`, color: k.colore,
              ...(k.trattamento === 'barra' ? { padding: `0 ${pad}px`, margin: `0 -${pad}px` } : {}),
            }}
          >
            {k.trattamento === 'barra' ? (
              <i style={{ position: 'absolute', left: 0, right: 0, top: '2%', bottom: '2%', background: k.barra === 'oro' ? blocco.accento : COLORI.nero, transformOrigin: aDestra ? 'right center' : 'left center', transform: `scaleX(${pBarra})` }} />
            ) : null}
            {k.trattamento === 'evidenziatore' ? (
              <i style={{ position: 'absolute', left: 0, right: 0, top: '40%', height: '40%', background: blocco.accento, transformOrigin: 'left center', transform: `scaleX(${pEvid})` }} />
            ) : null}
            <span style={{ position: 'relative' }}>{r}</span>
          </span>
        ))}
      </div>
    ) : null;

  // ---- supporto e connettori: parola per parola (dissolvenza + salita di 8 px)
  const parola = (p: { testo: string; startSec: number }, i: number) => {
    const en = entrataTesto(ms(p.startSec), 'testo');
    return (
      <span key={i} style={{ display: 'inline-block', opacity: en.opacita, transform: `translateY(${en.dy}px)`, marginRight: '0.26em' }}>
        {p.testo}
      </span>
    );
  };
  const zona = (z: ZonaTesto | null, serif: boolean) => {
    if (!z) return null;
    return z.linee.map((l: Linea, i: number) => {
      const primo = l.parole[0]?.startSec ?? blocco.startSec;
      const plate = serif && z.targhetta;
      const en = entrataTesto(ms(primo), 'testo');
      const padX = Math.round(z.fontSize * 0.45), padY = Math.round(z.fontSize * 0.12);
      // etichetta opaca dietro la riga (testo scuro sulla sagoma → bianca; testo chiaro sui B-roll → nera): mai testo libero su fondo che non si legge
      const eti = !serif && l.etichetta && lineaVisibile(l, t) ? l.etichetta : null;
      const padE = !serif && l.etichetta ? Math.round(z.fontSize * 0.2) : 0; // lo spazio resta, l'etichetta compare con la prima parola
      return (
        <div
          key={i}
          style={{
            position: 'absolute', ...(l.dx != null ? { right: T.W - l.dx + (plate ? -padX : 0) - padE } : { left: (plate ? l.x - padX : l.x) - padE }), top: plate ? l.y - padY : l.y, whiteSpace: 'nowrap', textTransform: 'lowercase',
            fontFamily: serif ? fontSerif : fontSans, fontStyle: serif ? 'italic' : 'normal', fontWeight: serif ? 400 : 800,
            fontSize: z.fontSize, lineHeight: serif ? 1.25 : 1, letterSpacing: serif ? '0em' : '-0.02em', color: l.colore ?? z.colore,
            ...(eti ? { background: eti === 'bianca' ? COLORI.bianco : COLORI.nero, padding: `0 ${padE}px`, color: eti === 'bianca' ? COLORI.inchiostro : COLORI.bianco } : {}),
            ...(plate
              ? {
                  background: blocco.accento, padding: `${padY}px ${padX}px`,
                  transform: `rotate(${z.angolo}deg) translateY(${en.dy}px)`, transformOrigin: 'center center', opacity: lineaVisibile(l, t) ? 1 : 0,
                }
              : {}),
          }}
        >
          {l.parole.map(parola)}
        </div>
      );
    });
  };

  const wipeP = ease(ms(blocco.startSec) / T.wipeMs);

  return (
    <>
      {blocco.sfondo === 'scuro' ? (
        // collage sul girato vero: velo scuro + vignetta (il volto resta naturale, il testo chiaro e le targhette risaltano)
        <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.34) 55%, rgba(0,0,0,0.62) 100%)` }} />
      ) : null}
      {blocco.sfondo === 'rosso' ? (
        <>
          <div style={{ position: 'absolute', inset: 0, background: COLORI.rossoScuro }} />
          <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse at 50% 42%, ${blocco.rosso}59 0%, ${blocco.rosso}00 68%)` }} />
        </>
      ) : null}
      {blocco.split ? (
        <>
          <Pannello clip={blocco.split.a} fps={fps} pos={0} da="sinistra" progresso={wipeP} verticale={verticale} W={T.W} H={T.H} />
          <Pannello clip={blocco.split.b} fps={fps} pos={verticale ? T.W / 2 : T.H / 2} da="destra" progresso={wipeP} verticale={verticale} W={T.W} H={T.H} />
        </>
      ) : null}
      {neg && blocco.fantasma ? (
        <div
          style={{
            position: 'absolute', left: blocco.fantasma.x, top: blocco.fantasma.y, fontFamily: fontSans, fontWeight: 900, fontSize: blocco.fantasma.fontSize,
            lineHeight: 1, letterSpacing: `${T.tracking}em`, color: COLORI.bianco, opacity: 0.16 * ease(ms(blocco.startSec) / 150), whiteSpace: 'nowrap', textTransform: 'lowercase',
          }}
        >
          {blocco.fantasma.testo}
        </div>
      ) : null}
      {ritaglio && blocco.maschera ? ritaglio : null}
      {chiave}
      {zona(blocco.supporto, false)}
      {zona(blocco.connettori, true)}
      {blocco.flash && frame < T.flashFrame ? <div style={{ position: 'absolute', inset: 0, background: '#FFFFFF', mixBlendMode: 'difference' }} /> : null}
    </>
  );
};

/** BLACK DEN piccolo in basso al centro, ~40% di opacità, per tutto il video (dentro la zona sicura del formato). */
export const TahrimaWatermark: React.FC<{ fontFamily: string; sfondoChiaro?: boolean; formato?: string }> = ({ fontFamily, sfondoChiaro, formato }) => {
  const G = geoDi(formato);
  return (
    <div
      style={{
        position: 'absolute', left: 0, width: G.W, top: G.watermark.y, textAlign: 'center', fontFamily, fontWeight: 900,
        fontSize: G.watermark.fontSize, letterSpacing: '0.34em', color: sfondoChiaro ? COLORI.inchiostro : COLORI.bianco, opacity: G.watermark.opacita,
      }}
    >
      {G.watermark.testo}
    </div>
  );
};

/**
 * Video verticale (9:16) dentro un montaggio 16:9 (solo blackden-tahrima-v1): una card che fluttua al centro del fotogramma. Mantiene il rapporto
 * 9:16 originale (mai ritagliata né deformata, l'altezza è il 78% del fotogramma), angoli arrotondati, ombra morbida e un filetto sottile; entra con
 * ease-out e poi ha una micro-fluttuazione lenta (pochi pixel, periodo di qualche secondo). Il testo dei beat sta ai lati, mai sopra (stili/tahrima.ts).
 */
export const CardVerticale: React.FC<{ src: string; startFrom?: number; endAt?: number; muted?: boolean }> = ({ src, startFrom, endAt, muted = true }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const G = TAHRIMA_169;
  const r = rettCard(G);
  const t = frame / fps;
  const p = ease(t / 0.28);
  const fluttua = Math.sin((t * 2 * Math.PI) / 6.5) * 5;
  const inclina = Math.sin((t * 2 * Math.PI) / 9 + 1) * 0.3;
  return (
    <div
      style={{
        position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: G.card.raggio, overflow: 'hidden', background: COLORI.nero,
        boxShadow: '0 34px 90px rgba(0,0,0,0.55), 0 8px 24px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.14)',
        opacity: p, transform: `translateY(${(1 - p) * 18 + fluttua}px) scale(${0.96 + 0.04 * p}) rotate(${inclina}deg)`,
      }}
    >
      <OffthreadVideo src={src} {...(startFrom ? { startFrom } : {})} {...(endAt ? { endAt } : {})} muted={muted} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
    </div>
  );
};

/** Velo scuro e sfocato dietro la card: la camera (o il fondo sfocato) resta visibile ma scurita, mai barre nere piatte. */
export const VeloCard: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = ease(frame / fps / 0.28);
  return <div style={{ position: 'absolute', inset: 0, background: `rgba(0,0,0,${TAHRIMA_169.card.velo * p})`, backdropFilter: `blur(${Math.round(12 * p)}px)` }} />;
};
