import React from 'react';
import { AbsoluteFill, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { loadFont as loadSofia } from '@remotion/google-fonts/SofiaSans';
import { Clips, f, MusicaSotto, Ritagli, SuoniScritte, slancio, tempiScritta, usaFps, volumeSfx } from './comune';
import { Clip, durataClip, Keyword, Piano } from './piano';
import { dentro } from './testo';
import { gruppiKal, Tappetino } from './Kal';
import { dueRighe, Posto, postoCrisp, tempiParole } from './crisp';

// Stile "Kal Orizzontale" (Denis, 23/11: il primo video orizzontale per TikTok), 1920x1080.
// Dall'8/12 (il montaggio di Denis di AIDEN e l'esempio in 12): niente parola Tiffany. Sottotitoli parlati bianchi in basso
// (Denis, 8/12: «mancano dei veri e propri sottotitoli»), muti mentre c'è una parola chiave, e le parole chiave
// bianche «crisp» (Sofia Sans Black, lettere strette):
// - davanti: 1–2 parole sul petto, entrano una alla volta sull'accento;
// - dietro: frase grande su due righe dietro la testa (la persona ritagliata ci passa sopra; senza ritaglio va davanti);
// - lato: piccola a sinistra, lontana dal viso.
// Entrano da sfocate a nitide; con `sfoca` escono sfocandosi. La sfocatura è solo sul testo, mai sul video (Denis, 8/12).
// Registrazioni dello schermo e immagini: finestra in alto a sinistra coi bordi sfumati, mentre Denis parla.
// B-roll orizzontali a tutto schermo; i verticali (Insta360) nel riquadro sul tappetino. Lampo bianco all'apertura.
// Eccezione alla Style Guide 3.4 voluta da Denis, solo per questo stile (vedi STYLE-GUIDE.md); i sottotitoli parlati seguono la 3.2.

const { fontFamily: SOFIA } = loadSofia('normal', { weights: ['600', '800', '900'], subsets: ['latin'] });
const L = 1920;
const H = 1080;
const MARGINE = 96; // 5% del lato lungo
const STRETTO = '-0.04em';
const OMBRA = '0 2px 22px rgba(0,0,0,0.35)';
const OMBRA_SOTTO = '0 0 2px rgba(0,0,0,0.75), 0 2px 8px rgba(0,0,0,0.55)';
const Y_SOTTOTITOLI = 950;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
// riquadro dei B-roll verticali, sul tappetino
const R_TOP = 120;
const R_H = H - MARGINE / 2 - R_TOP;
// finestra dello schermo (dal montaggio di Denis: x 150–890, y 265–650)
const F_LEFT = 150;
const F_TOP = 265;
const F_LARGA = 740;

// sottotitolo parlato: una riga in basso, entra da sfocato a nitido come le parole chiave
const Sottotitolo: React.FC<{ testo: string; len: number }> = ({ testo, len }) => {
  const fr = useCurrentFrame();
  const v = Math.min(interpolate(fr, [0, 3], [0, 1], clamp), interpolate(fr, [len - 2, len], [1, 0], clamp));
  // come i sottotitoli di Kal (Style Guide 3.2): niente sfocatura in entrata, solo le parole chiave sfocano
  const fs = dentro(testo, { famiglia: SOFIA, peso: 600 }, 58, 1300);
  return (
    <div style={{ position: 'absolute', top: Y_SOTTOTITOLI - fs * 0.6, left: MARGINE, right: MARGINE, textAlign: 'center',
      fontFamily: SOFIA, fontWeight: 600, fontSize: fs, lineHeight: 1.2, color: '#FFFFFF', textShadow: OMBRA_SOTTO,
      opacity: v }}>
      {testo}
    </div>
  );
};

// una parola dentro la scritta: entra da sfocata a nitida al suo tempo
const ParolaCrisp: React.FC<{ testo: string; da: number }> = ({ testo, da }) => {
  const fr = useCurrentFrame() - da;
  const v = interpolate(fr, [0, 6], [0, 1], clamp);
  return (
    <span style={{ display: 'inline-block', opacity: v, filter: `blur(${(1 - v) * 12}px)`, transform: `translateY(${(1 - v) * 10}px)` }}>
      {testo}
    </span>
  );
};

const Parole: React.FC<{ pezzi: { w: string; da: number }[] }> = ({ pezzi }) => (
  <>{pezzi.map((p, i) => <React.Fragment key={i}>{i ? ' ' : ''}<ParolaCrisp testo={p.w} da={p.da} /></React.Fragment>)}</>
);

const Crisp: React.FC<{ k: Keyword; len: number; posto: Posto; parole: Piano['parole'] }> = ({ k, len, posto, parole }) => {
  const fr = useCurrentFrame();
  const parola = k.word.toUpperCase();
  const tempi = tempiParole(k.word, k.at, k.dur, parole ?? []);
  const pezzi = parola.split(/\s+/).filter(Boolean).map((w, i) => ({ w, da: f(tempi[i] ?? 0) }));
  // uscita: sfocata (solo il testo) o una dissolvenza rapida
  const fuori = interpolate(fr, k.sfoca ? [len - 9, len] : [len - 4, len], [0, 1], clamp);
  const uscita: React.CSSProperties = k.sfoca
    ? { opacity: 1 - fuori, filter: `blur(${fuori * 18}px)`, transform: `scale(${1 + fuori * 0.06})` }
    : { opacity: 1 - fuori };
  const base: React.CSSProperties = { position: 'absolute', fontFamily: SOFIA, fontWeight: 900, color: '#FFFFFF', letterSpacing: STRETTO, textShadow: OMBRA };
  const font = { famiglia: SOFIA, peso: 900 };
  if (posto === 'dietro') {
    const righe = dueRighe(parola);
    const fs = Math.min(...righe.map((r) => dentro(r, font, 230, 1500)));
    let n = 0;
    return (
      <AbsoluteFill style={uscita}>
        <div style={{ ...base, top: 60, left: 0, right: 0, textAlign: 'center', fontSize: fs, lineHeight: 0.92 }}>
          {righe.map((r, i) => {
            const p = pezzi.slice(n, n + r.split(' ').length);
            n += p.length;
            return <div key={i} style={{ whiteSpace: 'nowrap' }}><Parole pezzi={p} /></div>;
          })}
        </div>
      </AbsoluteFill>
    );
  }
  if (posto === 'lato') {
    return (
      <AbsoluteFill style={uscita}>
        <div style={{ ...base, top: 380, left: MARGINE, width: 500, fontSize: 64, lineHeight: 1.02, fontWeight: 800 }}>
          <Parole pezzi={pezzi} />
        </div>
      </AbsoluteFill>
    );
  }
  const fs = dentro(parola, font, 150, 900);
  return (
    <AbsoluteFill style={uscita}>
      <div style={{ ...base, top: 640 - fs / 2, left: 0, right: 0, textAlign: 'center', fontSize: fs, lineHeight: 1, whiteSpace: 'nowrap' }}>
        <Parole pezzi={pezzi} />
      </div>
    </AbsoluteFill>
  );
};

// registrazione dello schermo o immagine: finestra in alto a sinistra, bordi sfumati, Denis resta visibile
const Finestra: React.FC<{ clip: Clip; len: number }> = ({ clip, len }) => {
  const fr = useCurrentFrame();
  const v = Math.min(interpolate(fr, [0, 8], [0, 1], clamp), interpolate(fr, [len - 6, len], [1, 0], clamp));
  const ins = clip.inserto!;
  const ar = ins.ar ?? (ins.orient === 'v' ? 9 / 16 : 16 / 9);
  const width = ar >= 1 ? F_LARGA : Math.round(600 * ar);
  const height = ar >= 1 ? Math.min(450, Math.round(F_LARGA / ar)) : 600;
  const top = ar >= 1 ? F_TOP : 240;
  const sfuma = 'linear-gradient(to right, transparent, #000 7%, #000 93%, transparent), linear-gradient(to bottom, transparent, #000 9%, #000 91%, transparent)';
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: F_LEFT, top, width, height, opacity: v, backgroundColor: '#000',
        WebkitMaskImage: sfuma, WebkitMaskComposite: 'source-in', maskImage: sfuma, maskComposite: 'intersect' }}>
        {ins.tipo === 'immagine'
          ? <Img src={staticFile(`media/${ins.file}`)} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          : <OffthreadVideo src={staticFile(`media/${ins.file}`)} startFrom={f(ins.start || 0)} endAt={f(ins.start || 0) + len} muted
            style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
      </div>
    </AbsoluteFill>
  );
};

// B-roll verticale: nel riquadro sul tappetino (un 9:16 a tutto schermo nel 16:9 si vedrebbe a metà)
const Riquadro: React.FC<{ clip: Clip; len: number }> = ({ clip, len }) => {
  const fr = useCurrentFrame();
  const entra = slancio(fr, 0, 12);
  const width = Math.round(R_H * 9 / 16);
  return (
    <AbsoluteFill>
      <Tappetino larghezza={L} />
      <div style={{ position: 'absolute', left: (L - width) / 2, top: R_TOP, width, height: R_H, borderRadius: 30, overflow: 'hidden',
        backgroundColor: '#0d0d0d', boxShadow: '0 30px 70px rgba(0,0,0,0.55), 0 6px 18px rgba(0,0,0,0.4)',
        transform: `translateY(${(1 - entra) * 80}px) scale(${0.96 + 0.04 * entra})`, opacity: Math.min(1, entra * 2.5) }}>
        <OffthreadVideo src={staticFile(`media/${clip.file}`)} startFrom={f(clip.start)} endAt={f(clip.start) + len} muted
          style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
    </AbsoluteFill>
  );
};

// lampo bianco di mezzo secondo all'apertura (come nel montaggio di Denis)
const Lampo: React.FC = () => {
  const fr = useCurrentFrame();
  return <AbsoluteFill style={{ backgroundColor: '#FFFFFF', opacity: interpolate(fr, [0, 15], [0.9, 0], clamp) }} />;
};

export const KalOrizzontale: React.FC<Piano> = (piano) => {
  usaFps(piano);
  const sfx = volumeSfx(piano);
  const titoli = piano.keywords;
  const gruppi = gruppiKal(piano.parole, titoli);
  let t = 0;
  const pezzi = piano.clips.map((c) => { const da = t; const len = Math.max(1, f(durataClip(c))); t += f(durataClip(c)); return { c, da, len }; });
  // «dietro» solo dove la persona è ritagliata per tutta la scritta
  const posto = (k: Keyword) => postoCrisp(k.posto, pezzi.some(({ c, da }) => c.ritaglio
    && f(k.at) >= da + f(c.ritaglio.da) - 1 && f(k.at + k.dur) <= da + f(c.ritaglio.da + c.ritaglio.dur) + 1));
  const scritte = titoli.map((k) => ({ k, t: tempiScritta(k), posto: posto(k) }));
  const disegna = (dietro: boolean) => scritte.filter((s) => (s.posto === 'dietro') === dietro).map(({ k, t: tm, posto: p }, i) => (
    <Sequence key={`k${p}${i}`} from={tm.from} durationInFrames={tm.len}>
      <Crisp k={k} len={tm.len} posto={p} parole={piano.parole} />
    </Sequence>
  ));

  return (
    <AbsoluteFill style={{ backgroundColor: '#0A0A0A' }}>
      {/* il girato (la voce passa sempre da qui); i B-roll orizzontali sono già qui, a tutto schermo */}
      <Clips piano={{ ...piano, zoomConcetti: false, microPush: false, clips: piano.clips.map((c) => ({ ...c, inserto: undefined, anticipo: undefined })) }} fondo="#0A0A0A" />
      {pezzi.filter(({ c }) => c.broll && c.orient !== 'h' && !c.inserto).map(({ c, da, len }, i) => (
        <Sequence key={`r${i}`} from={da} durationInFrames={len}><Riquadro clip={c} len={len} /></Sequence>
      ))}
      {disegna(true)}
      <Ritagli piano={piano} orizzontali />
      {pezzi.filter(({ c }) => c.inserto).map(({ c, da, len }, i) => (
        <Sequence key={`w${i}`} from={da} durationInFrames={len}><Finestra clip={c} len={len} /></Sequence>
      ))}
      {disegna(false)}
      {gruppi.map((g, i) => {
        const len = Math.max(2, f(g.fine) - f(g.at));
        return <Sequence key={`s${i}`} from={f(g.at)} durationInFrames={len}><Sottotitolo testo={g.testo} len={len} /></Sequence>;
      })}
      {piano.lampo !== false && <Sequence from={0} durationInFrames={15}><Lampo /></Sequence>}
      <MusicaSotto piano={piano} />
      <SuoniScritte scritte={titoli} sfx={sfx} />
    </AbsoluteFill>
  );
};
