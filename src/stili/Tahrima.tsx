// blackden-tahrima-v1 (`displayMode: "tahrima"`, Fase 1, solo 9:16): un blocco alla volta, già impaginato da stili/tahrima.ts. Qui solo il
// disegno dei beat: talking_head (testo nello spazio libero), collage_bianco (fondo bianco + persona ritagliata + targhette oro),
// split_scene (due B-roll con wipe + persona al centro con contorno oro netto), negativo tipografico (fondo rosso scuro + parola
// gigante semitrasparente) e il flash invertito (1–2 fotogrammi). Tutto minuscolo; il blocco vive in una <Sequence> lunga fino al reset
// (a fine blocco sparisce tutto in un fotogramma, taglio netto).
import React from 'react';
import { Loop, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORI, entrataTesto, TAHRIMA, type BloccoTahrima, type ClipB, type Linea, type ZonaTesto } from '../../stili/tahrima.ts';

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

// contorno spesso e netto sul canale alfa (non un'ombra sfocata): dilata la sagoma, la colora e ci rimette sopra la persona
const Contorno: React.FC<{ id: string; colore: string; px: number }> = ({ id, colore, px }) => (
  <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden>
    <defs>
      <filter id={id} x="-6%" y="-6%" width="112%" height="112%" colorInterpolationFilters="sRGB">
        <feMorphology in="SourceAlpha" operator="dilate" radius={px} result="spessa" />
        <feFlood floodColor={colore} floodOpacity="1" result="colore" />
        <feComposite in="colore" in2="spessa" operator="in" result="bordo" />
        <feMerge>
          <feMergeNode in="bordo" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
  </svg>
);

const Pannello: React.FC<{ clip: ClipB; fps: number; top: number; da: 'sinistra' | 'destra'; progresso: number }> = ({ clip, fps, top, da, progresso }) => {
  const p = Math.round(progresso * 1000) / 10;
  const lunghezza = Math.max(1, Math.round((clip.end - clip.start) * fps));
  return (
    <div
      style={{
        position: 'absolute', left: 0, width: TAHRIMA.W, top, height: TAHRIMA.H / 2, overflow: 'hidden', background: COLORI.nero,
        clipPath: da === 'sinistra' ? `inset(0 ${100 - p}% 0 0)` : `inset(0 0 0 ${100 - p}%)`,
      }}
    >
      <Loop durationInFrames={lunghezza}>
        <OffthreadVideo src={staticFile(`media/${clip.file}`)} startFrom={Math.round(clip.start * fps)} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </Loop>
    </div>
  );
};

export const TahrimaCue: React.FC<Props> = ({ blocco, daFotogramma, fontSans, fontSerif, ritaglio }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const T = TAHRIMA;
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
              <i style={{ position: 'absolute', left: 0, right: 0, top: '2%', bottom: '2%', background: COLORI.nero, transformOrigin: aDestra ? 'right center' : 'left center', transform: `scaleX(${pBarra})` }} />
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
      const eti = !serif && l.etichetta ? l.etichetta : null;
      const padE = eti ? Math.round(z.fontSize * 0.2) : 0;
      return (
        <div
          key={i}
          style={{
            position: 'absolute', ...(l.dx != null ? { right: T.W - l.dx + (plate ? -padX : 0) - padE } : { left: (plate ? l.x - padX : l.x) - padE }), top: plate ? l.y - padY : l.y, whiteSpace: 'nowrap', textTransform: 'lowercase',
            fontFamily: serif ? fontSerif : fontSans, fontStyle: serif ? 'italic' : 'normal', fontWeight: serif ? 400 : 800,
            fontSize: z.fontSize, lineHeight: serif ? 1.25 : 1, letterSpacing: serif ? '0em' : '-0.02em', color: z.colore,
            ...(eti ? { background: eti === 'bianca' ? COLORI.bianco : COLORI.nero, padding: `0 ${padE}px`, color: eti === 'bianca' ? COLORI.inchiostro : COLORI.bianco } : {}),
            ...(plate
              ? {
                  background: blocco.accento, padding: `${padY}px ${padX}px`,
                  transform: `rotate(${z.angolo}deg) translateY(${en.dy}px)`, transformOrigin: 'center center', opacity: en.opacita > 0 ? 1 : 0,
                }
              : {}),
          }}
        >
          {l.parole.map(parola)}
        </div>
      );
    });
  };

  const fusoIdOro = 'tahrima-contorno-oro';
  const fusoIdInk = 'tahrima-contorno-ink';
  const wipeP = ease(ms(blocco.startSec) / T.wipeMs);

  return (
    <>
      {blocco.sfondo === 'bianco' ? <div style={{ position: 'absolute', inset: 0, background: COLORI.bianco }} /> : null}
      {blocco.sfondo === 'rosso' ? (
        <>
          <div style={{ position: 'absolute', inset: 0, background: COLORI.rossoScuro }} />
          <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse at 50% 42%, ${blocco.rosso}59 0%, ${blocco.rosso}00 68%)` }} />
        </>
      ) : null}
      {blocco.split ? (
        <>
          <Pannello clip={blocco.split.a} fps={fps} top={0} da="sinistra" progresso={wipeP} />
          <Pannello clip={blocco.split.b} fps={fps} top={T.H / 2} da="destra" progresso={wipeP} />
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
      {ritaglio && blocco.maschera ? (
        <>
          <Contorno id={fusoIdOro} colore={blocco.accento} px={5} />
          <Contorno id={fusoIdInk} colore={COLORI.inchiostro} px={3} />
          <div style={{ position: 'absolute', inset: 0, filter: `url(#${blocco.beat === 'split_scene' ? fusoIdOro : fusoIdInk})` }}>{ritaglio}</div>
        </>
      ) : null}
      {chiave}
      {zona(blocco.supporto, false)}
      {zona(blocco.connettori, true)}
      {blocco.flash && frame < T.flashFrame ? <div style={{ position: 'absolute', inset: 0, background: '#FFFFFF', mixBlendMode: 'difference' }} /> : null}
    </>
  );
};

/** BLACK DEN piccolo in basso al centro, ~40% di opacità, per tutto il video (dentro la zona sicura). */
export const TahrimaWatermark: React.FC<{ fontFamily: string; sfondoChiaro?: boolean }> = ({ fontFamily, sfondoChiaro }) => (
  <div
    style={{
      position: 'absolute', left: 0, width: TAHRIMA.W, top: TAHRIMA.watermark.y, textAlign: 'center', fontFamily, fontWeight: 900,
      fontSize: TAHRIMA.watermark.fontSize, letterSpacing: '0.34em', color: sfondoChiaro ? COLORI.inchiostro : COLORI.bianco, opacity: TAHRIMA.watermark.opacita,
    }}
  >
    {TAHRIMA.watermark.testo}
  </div>
);
