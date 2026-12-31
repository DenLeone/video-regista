// Composizione Remotion di produzione `ParametricReel` (1080×1920, durata dinamica).
// Applica ogni blocco di `style: StylePack` (`motion`, `hookTitle`, `subtitles`, `cards`, `sfxProfile`)
// al girato reale prodotto dalla pipeline `video-regista` (clip video, voce, musica, word timestamps, card, inserti).
import React, { useMemo, useState } from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  fontFamilyCss,
  loadRemotionFonts,
  type FontId,
} from '../../stili/fonts.ts';
import { computeEntryAnimation } from '../motion/entrata';
import { sottotitoliSottoTaglio, type StylePack } from '../../stili/schema.ts';
import { measureText } from '@remotion/layout-utils';
import { loadFont as caricaSofia } from '@remotion/google-fonts/SofiaSans';
import { Icone, usaFps } from '../comune';
import type { Piano } from '../piano';
import { tempiProve } from '../prove';
import { ProveVisive } from '../ProveVisive';
import { volumeMusica } from '../volumi';
import { ZONA } from '../zone';
import { adattaFormato, boxCard, dimensioni, formatoValido, metaScena, zonaDelFormato, type Formato } from '../../stili/formato.ts';
import { layerEffettivo, type Modulo } from '../../stili/moduli.ts';
import { finestraAudio } from '../motion/audio';
import { eventiSfx } from '../motion/sfx';
import { origineZoom, zoomDelClip } from '../motion/zoom';
import { CalloutDato } from '../motion/CalloutDato';
import { CardProdotto25D } from '../motion/CardProdotto25D';
import { EditorialLockup } from '../motion/EditorialLockup';
import type { Lockup } from '../motion/lockup.ts';
import { flashAttivo } from '../motion/scramble.ts';
import { gradienteScrim, intervalliSottotitoli, opacitaScrim } from '../motion/scrim.ts';
import { StaccoCapitolo } from '../motion/StaccoCapitolo';
import { ConfrontoGrafico } from '../motion/ConfrontoGrafico';
import type { TemaGrafiche } from '../motion/tema';
import {
  cardsEnabled,
  collectStyleFontRequests,
  cueDisplayMode,
  cueIsStacked,
  formatShadow,
  groupSubtitleCues,
  hookEnabled,
  resolveSubtitleTextTransform,
  resolveSubtitleWordColor,
  resolveVisibleSubtitleWords,
  styleRules,
  subtitleAnimatesPerWord,
  type CueMode,
} from './parametricHelpers.ts';
import { StackedCue } from './StackedCue.tsx';
import { GerarchiaCue } from './GerarchiaCue.tsx';
import { CardVerticale, TahrimaCue, TahrimaWatermark, VeloCard } from './Tahrima.tsx';
import type { BloccoTahrima } from '../../stili/tahrima.ts';
import type { BloccoOut } from '../../stili/gerarchia.ts';
import { InsertoReel, veloSottotitoli, type ReelInserto } from './InsertoReel.tsx';

export type ReelClip = {
  /** fondo troppo chiaro sotto i sottotitoli, misurato prima del render (scripts/stili/qa-correzioni.mjs): ombra più forte solo sulle parole (il girato non si tocca). */
  fondoChiaro?: boolean;
  index: number;
  file: string;
  start: number;
  end: number;
  fromSec: number;
  durSec: number;
  punch: boolean;
  orient: 'v' | 'h';
  audio: { file: string; start: number } | null;
  muto: boolean;
  broll: boolean;
  /** clip della libreria entrata sulla parola (scripts/clip-discorso.mjs): velo scuro sotto i sottotitoli, come sulle foto. */
  stock?: boolean;
  volume: number;
  jl: { inizio: number; fine: number } | null;
  /** 11/12: punto degli occhi (frazioni x, y della clip) su cui si ancora lo zoom; senza, FUOCO_DI_BASE. */
  fuoco?: [number, number];
  /** 4:3 da un girato 16:9: dove parte il ritaglio orizzontale (object-position x, 0..1), uno per clip, centrato sul viso. */
  cropX?: number;
  inserto?: {
    file: string;
    tipo: 'video' | 'immagine';
    orient?: 'v' | 'h';
    scena3d?: string;
    start?: number;
    end?: number;
    audio?: boolean;
  } | null;
};

export type ReelHook = {
  text: string;
  accentWords: string[];
  startSec: number;
  endSec: number;
};

export type ReelWord = {
  text: string;
  startSec: number;
  endSec: number;
  /** Parola da colorare con `subtitles.accentColor`. */
  accent?: boolean;
  /** Modo della battuta per questa parola (apertura kinetic-stack, enfasi word-pop), se diverso da quello dello stile. */
  mode?: CueMode;
};

export type ReelCard = {
  startSec: number;
  endSec: number;
  kicker: string;
  metric: string;
  title: string;
  body: string;
  /** 11/12: posto fuori dal viso (adatta-regia posizionaCard); senza, il riquadro di boxCard. */
  left?: number;
  top?: number;
  /** 🎬 eterno-v1: scheda grande nella metà sua, larga `width` e ingrandita di `scala`. */
  width?: number;
  scala?: number;
};

export type ReelPunchIn = {
  startSec: number;
  endSec: number;
  /** zoom di questo punch-in (la punchline 1,14); senza, style.motion.punchInZoom. */
  zoom?: number;
};

export type ParametricReelProps = {
  style: StylePack;
  fps?: number;
  /** 11/12 motore unico: 9:16 (1080×1920, di base) o 16:9 (1920×1080, stili/formato.ts). */
  formato?: Formato;
  /** grafiche 2.5D scelte dalla regia, già filtrate (anti-spam) e posizionate fuori dal viso (adatta-regia). */
  moduli?: Modulo[];
  durationSec: number;
  clips: ReelClip[];
  ambiente?: { file: string } | null;
  musica?: {
    file: string;
    da: number;
    volume: number;
    parlato: [number, number][];
    sidechain: boolean;
  } | null;
  hook: ReelHook | null;
  words: ReelWord[];
  cards: ReelCard[];
  /** blackden-cinema-v1 (opt-in): frasi del gancio per l'editorial-lockup; assente negli altri stili. */
  lockups?: Lockup[];
  /** 🗞️ documento evidenziato, mappa, grafico e loghi del piano (adatta-regia proveDelPiano), col viso misurato: mai sulla faccia. */
  prove?: Pick<Piano, 'documenti' | 'mappe' | 'grafici' | 'icone' | 'viso'> | null;
  punchIns: ReelPunchIn[];
  /** 🎬 eterno-v1: tratti a schermo diviso, la persona in una metà e la scheda grande o la clip di un altro nell'altra. */
  meta?: { startSec: number; endSec: number }[];
  /** 🖼️ foto e video inseriti sul parlato, col modo già deciso (scripts/stili/inserti-reel.mjs). */
  inserti?: ReelInserto[];
  sfxEnabled?: boolean;
  sfxVolumeScale?: number;
  /** `displayMode: "gerarchia-3"`: blocchi già impaginati (stili/gerarchia.ts) e ritagli della persona per la parola gigante. */
  gerarchia?: { blocchi: BloccoOut[]; ritagli?: { file: string; fromSec: number; toSec: number }[] } | null;
  /** `displayMode: "tahrima"` (blackden-tahrima-v1, 9:16): blocchi con beat già impaginati (stili/tahrima.ts) e ritagli della persona. */
  tahrima?: { blocchi: BloccoTahrima[]; ritagli?: { file: string; fileContorno?: string; fromSec: number; toSec: number }[] } | null;
};

// felpa bianca, finestra: con l'ombra dello stile l'avorio spariva (28/12)
const OMBRA_SU_CHIARO = '0 0 2px rgba(0,0,0,0.95), 0 0 7px rgba(0,0,0,0.85), 0 0 16px rgba(0,0,0,0.7), 0 2px 34px rgba(0,0,0,0.6)';

function textStrokeStyle(strokePx: number, strokeColor: string): React.CSSProperties {
  if (strokePx <= 0) return {};
  return {
    WebkitTextStroke: `${strokePx}px ${strokeColor}`,
    paintOrder: 'stroke fill',
  };
}

function normalizeToken(token: string): string {
  return token.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
}

// Ritaglio della persona (webm con alfa, lungo quanto il modulo) sopra una grafica «dietro di me», con lo stesso zoom del girato
const RitaglioPersona: React.FC<{ src: string; startSec: number; clips: ReelClip[]; stylePack: StylePack; punchIns: ReelPunchIn[]; startFrom?: number }> = ({ src, startSec, clips, stylePack, punchIns, startFrom }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = startSec + frame / fps;
  const i = clips.findIndex((c) => t >= c.fromSec && t < c.fromSec + c.durSec);
  const zoom = i >= 0 ? zoomDelClip(clips[i], i, t, stylePack, punchIns) : 1;
  return (
    <OffthreadVideo src={staticFile(`media/${src}`)} transparent muted {...(startFrom ? { startFrom } : {})}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', ...(clips[i]?.cropX != null ? { objectPosition: `${clips[i].cropX * 100}% 50%` } : {}), transform: `scale(${zoom})`, transformOrigin: origineZoom(clips[i]) }} />
  );
};

// Audio di una clip (la voce a parte o il suono della clip stessa) in un livello suo: la finestra di src/motion/audio.ts
// suona un fotogramma oltre il taglio, sfumata, sopra l'entrata sfumata della clip dopo (micro-crossfade), o segue il J/L-cut
function ClipAudio({ clip, fps }: { clip: ReelClip; fps: number }) {
  if (clip.muto) return null;
  const len = Math.max(1, Math.round(clip.durSec * fps));
  const w = finestraAudio(len, fps, clip.jl);
  const fonte = clip.audio ? clip.audio : { file: clip.file, start: clip.start };
  const inizioFonte = Math.round(fonte.start * fps) + w.da;
  const inizioVideo = Math.round(clip.fromSec * fps) + w.da;
  const taglio = Math.max(0, -inizioFonte, -inizioVideo);
  const base = clip.audio ? 1 : clip.volume ?? 1;
  return (
    <Sequence from={inizioVideo + taglio} durationInFrames={Math.max(1, w.durata - taglio)} layout="none">
      <Audio src={staticFile(`media/${fonte.file}`)} startFrom={inizioFonte + taglio} volume={(fr) => base * w.volume(fr + taglio)} />
    </Sequence>
  );
}

const ClipLayer: React.FC<{
  clip: ReelClip;
  clipIndex: number;
  fps: number;
  stylePack: StylePack;
  punchIns: ReelPunchIn[];
  /** blackden-tahrima-v1 in 16:9: i video verticali (inserti o clip) si vedono come card fluttuante al centro, non ritagliati. */
  cardTahrima?: boolean;
  /** metà schermo della persona, solo nei tratti divisi (eterno-v1). */
  meta?: { left: number; top: number; w: number; h: number } | null;
}> = ({ clip, clipIndex, fps, stylePack, punchIns, cardTahrima = false, meta = null }) => {
  const localFrame = useCurrentFrame();
  const globalSec = clip.fromSec + localFrame / fps;
  const lenFrames = Math.max(1, Math.round(clip.durSec * fps));
  const startFrom = Math.round(clip.start * fps);
  const endAt = startFrom + lenFrames;

  const zoom = zoomDelClip(clip, clipIndex, globalSec, stylePack, punchIns);

  const src = staticFile(`media/${clip.file}`);
  const bg = stylePack.canvas.backgroundColor;
  // l'audio di ogni clip sta in un livello a parte (ClipAudio: micro-crossfade sui giunti), il video è sempre muto.
  // Contenuta sopra una copia sfocata quando l'orientamento della clip non è quello del formato
  const orizzontale = stylePack.canvas.width > stylePack.canvas.height;
  const contenuta = (clip.orient === 'h') !== orizzontale;

  // la persona nella sua metà: stessa misura di sempre, il viso a 45% della metà (il ritaglio scorre, non si ingrandisce)
  const W = stylePack.canvas.width, H = stylePack.canvas.height;
  const scorri = (f: number, intero: number, m: number) => `${(100 * Math.min(1, Math.max(0, (f * intero - 0.45 * m) / Math.max(1, intero - m)))).toFixed(1)}%`;
  const postoViso = meta ? `${meta.w < W ? scorri(clip.fuoco?.[0] ?? 0.5, W, meta.w) : '50%'} ${meta.h < H ? scorri((clip.fuoco?.[1] ?? 0.36) + 0.03, H, meta.h) : '50%'}` : null;

  return (
    <AbsoluteFill style={{ backgroundColor: bg, overflow: 'hidden', ...(meta ? { left: meta.left, top: meta.top, width: meta.w, height: meta.h } : {}) }}>
      {contenuta ? (
        <>
          <OffthreadVideo
            src={src}
            startFrom={startFrom}
            endAt={endAt}
            muted
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: 'blur(40px) brightness(0.55)',
              transform: 'scale(1.15)',
            }}
          />
          {cardTahrima && orizzontale && clip.orient !== 'h' ? (
            <>
              <VeloCard />
              <CardVerticale src={src} startFrom={startFrom} endAt={endAt} />
            </>
          ) : (
          <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
            <OffthreadVideo
              src={src}
              startFrom={startFrom}
              endAt={endAt}
              muted
              style={{
                ...(orizzontale ? { height: '100%' } : { width: '100%' }),
                objectFit: 'contain',
                transform: `scale(${zoom})`,
                transformOrigin: origineZoom(clip),
              }}
            />
          </AbsoluteFill>
          )}
        </>
      ) : (
        <OffthreadVideo
          src={src}
          startFrom={startFrom}
          endAt={endAt}
          muted
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            ...(clip.cropX != null ? { objectPosition: `${clip.cropX * 100}% 50%` } : {}),
            ...(postoViso ? { objectPosition: postoViso } : {}),
            transform: `scale(${zoom})`,
            transformOrigin: origineZoom(clip),
          }}
        />
      )}

      {clip.stock && !stylePack.cinema?.scrimInferiore ? <AbsoluteFill style={{ background: veloSottotitoli(stylePack.subtitles.y, stylePack.canvas.height) }} /> : null}

      {/* gli altri inserti stanno in un livello a parte (InsertoReel), decisi da scripts/stili/inserti-reel.mjs */}
      {clip.inserto && cardTahrima && orizzontale && clip.inserto.tipo === 'video' && clip.inserto.orient === 'v' && !clip.inserto.scena3d ? (
        <>
          <VeloCard />
          <CardVerticale src={staticFile(`media/${clip.inserto.file}`)} startFrom={Math.round((clip.inserto.start || 0) * fps)} muted={!clip.inserto.audio} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};

// etichette di mappe e grafici (src/GraficoCinetico.tsx, MappaVerticale.tsx), come in Cinematico
caricaSofia('normal', { weights: ['600', '800'], subsets: ['latin'] });

export const ParametricReelComposition: React.FC<ParametricReelProps> = ({
  style: styleIn,
  formato: formatoIn = '9:16',
  moduli = [],
  durationSec = 8,
  clips = [],
  ambiente = null,
  musica = null,
  hook = null,
  words = [],
  cards = [],
  lockups = [],
  punchIns = [],
  inserti = [],
  meta = [],
  sfxEnabled = true,
  sfxVolumeScale = 1,
  gerarchia = null,
  tahrima = null,
  prove = null,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  usaFps({ fps }); // i componenti delle prove visive contano i fotogrammi con gli fps del video
  const timeSec = frame / fps;
  // 9:16 = lo stile così com'è; 16:9 = posizioni ricavate dalla zona orizzontale di zone.json (stili/formato.ts)
  const formato = formatoValido(formatoIn);
  const style = useMemo(() => adattaFormato(styleIn, formato, zonaDelFormato(ZONA, formato)), [styleIn, formato]);

  // Precarica in modo sincrono tutti i Google Fonts dello stile (delayRender/continueRender: mai fallback su Arial)
  const [loadedFamilies, setLoadedFamilies] = useState<Partial<Record<FontId, string>>>({});
  useState(() => {
    const requests = collectStyleFontRequests(style);
    loadRemotionFonts(requests)
      .then((families) => setLoadedFamilies(families))
      .catch(() => {
        // cancelRender già invocato da loadRemotionFonts
      });
    return true;
  });

  const fontFor = (id: FontId): string => loadedFamilies[id] ?? fontFamilyCss(id);

  const sz = style.canvas.safeZone;
  const bg = style.canvas.backgroundColor;
  const diviso = meta.some((m) => timeSec >= m.startSec - 0.001 && timeSec < m.endSec - 0.001);
  const styleMode = styleRules(style).captionFlow.mode;

  // Sottotitoli sincronizzati ai word timestamps reali: nuova battuta se piena, pausa > 0.7 s o cambio di modo.
  // gerarchia-3 con i blocchi pronti: i sottotitoli normali non si disegnano (li sostituisce GerarchiaCue, sezione 7g)
  const gerarchiaAttiva = styleMode === 'gerarchia-3' && Boolean(gerarchia?.blocchi?.length);
  // tahrima (17/12): idem, i blocchi con i beat sostituiscono i sottotitoli normali
  const tahrimaAttiva = styleMode === 'tahrima' && Boolean(tahrima?.blocchi?.length);
  const tahrimaCard = tahrimaAttiva && width > height; // 16:9: i video verticali diventano card fluttuanti
  const subtitleLines = useMemo(() => (gerarchiaAttiva || tahrimaAttiva ? [] : groupSubtitleCues(words, style, 0.7)), [words, style, gerarchiaAttiva, tahrimaAttiva]);

  const activeLine = useMemo(() => {
    for (const line of subtitleLines) {
      const start = line[0].startSec;
      const end = line[line.length - 1].endSec + 0.12;
      if (timeSec >= start && timeSec <= end) return line;
    }
    return null;
  }, [subtitleLines, timeSec]);

  const displayMode = cueDisplayMode(activeLine, styleMode);
  const stacked = cueIsStacked(activeLine, style);

  const visibleSubWords = useMemo(
    () => resolveVisibleSubtitleWords(activeLine, displayMode, timeSec),
    [activeLine, displayMode, timeSec],
  );

  // Una parola più larga del box (es. word-pop a 200 px, anche col rimbalzo d'entrata) uscirebbe dalla safe zone:
  // in quel caso rimpicciolisce i sottotitoli quanto basta. Se tutto ci sta resta 1.
  const subFontSize = useMemo(() => {
    const sub = style.subtitles;
    let widest = 0;
    for (const w of visibleSubWords) {
      widest = Math.max(
        widest,
        measureText({
          text: w.text,
          fontFamily: fontFor(sub.fontId),
          fontSize: sub.fontSize,
          fontWeight: String(sub.fontWeight),
          letterSpacing: `${sub.letterSpacing}em`,
          textTransform: resolveSubtitleTextTransform(sub),
          validateFontIsLoaded: false,
        }).width *
          Math.max(1, sub.activeWordScale) *
          (1 + sub.entryAnimation.overshoot) +
          4,
      );
    }
    return widest > sub.maxWidth ? Math.floor((sub.fontSize * sub.maxWidth) / widest) : sub.fontSize;
  }, [visibleSubWords, style.subtitles, loadedFamilies]);

  // Hook title (0..2.5s)
  const showHook =
    Boolean(hook) &&
    hookEnabled(style) &&
    timeSec >= (hook?.startSec ?? 0) &&
    timeSec < (hook?.endSec ?? 2.5);
  const hookLocalFrame = hook ? frame - Math.round(hook.startSec * fps) : 0;
  const hookAnim = computeEntryAnimation(style.hookTitle.entryAnimation, hookLocalFrame, fps);

  const hookWords = useMemo(() => {
    if (!hook) return [];
    const tokens = hook.text.split(/\s+/).filter(Boolean);
    const accentSet = new Set((hook.accentWords || []).map(normalizeToken));
    let accented = 0;
    return tokens.map((word) => {
      const wantsAccent = accentSet.has(normalizeToken(word));
      const isAccent = wantsAccent && accented < style.hookTitle.accentMaxWords;
      if (isAccent) accented += 1;
      return { word, isAccent };
    });
  }, [hook, style.hookTitle.accentMaxWords]);

  // dove finisce il titolo del gancio (righe a capo come nel browser): la scheda di un inserto parte da sotto
  const fondoTitolo = useMemo(() => {
    const h = style.hookTitle;
    let righe = 1, larga = 0;
    for (const { word } of hookWords) {
      const w = measureText({ text: `${word} `, fontFamily: fontFor(h.fontId), fontSize: h.fontSize, fontWeight: String(h.fontWeight), letterSpacing: `${h.letterSpacing}em`, textTransform: h.uppercase ? 'uppercase' : 'none', validateFontIsLoaded: false }).width;
      if (larga && larga + w > h.maxWidth) { righe++; larga = 0; }
      larga += w;
    }
    return h.y + righe * h.fontSize * h.lineHeight;
  }, [hookWords, style.hookTitle, loadedFamilies]);

  const hookLeft =
    style.hookTitle.align === 'left'
      ? style.hookTitle.x
      : style.hookTitle.align === 'center'
        ? style.hookTitle.x - style.hookTitle.maxWidth / 2
        : style.hookTitle.x - style.hookTitle.maxWidth;

  // Card attiva nel frame corrente
  const activeCard = useMemo(
    () =>
      cardsEnabled(style)
        ? cards.find((c) => timeSec >= c.startSec && timeSec < c.endSec) ?? null
        : null,
    [cards, style, timeSec],
  );
  const cardLocalFrame = activeCard ? frame - Math.round(activeCard.startSec * fps) : 0;
  const cardAnim = computeEntryAnimation(style.cards.entryAnimation, cardLocalFrame, fps);

  const { left: cardLeft, top: cardTop, width: cardWidth } = boxCard(style, formato);

  // Posizionamento sottotitoli in safe zone (`zone.json`)
  const subLeftBound = sz.xMin;
  const subRightLimit = sottotitoliSottoTaglio(style.subtitles, sz) ? sz.uiRightCutX : sz.xMax;
  const subRegionWidth = Math.max(style.subtitles.maxWidth, subRightLimit - subLeftBound);
  const subLeft = subLeftBound + Math.round((subRegionWidth - style.subtitles.maxWidth) / 2);

  const activeWord =
    visibleSubWords.find((w) => timeSec >= w.startSec && timeSec < w.endSec) ??
    visibleSubWords[visibleSubWords.length - 1] ??
    null;
  const subAnimAnchorSec =
    displayMode === 'single-word' && activeWord
      ? activeWord.startSec
      : activeLine
        ? activeLine[0].startSec
        : 0;
  const subLocalFrame = activeLine ? frame - Math.round(subAnimAnchorSec * fps) : 0;
  const subAnim = computeEntryAnimation(style.subtitles.entryAnimation, subLocalFrame, fps);
  const perWordAnim = subtitleAnimatesPerWord(displayMode);
  // blackden-cinema-v1 (opt-in): nel progressive-build la riga occupa subito tutta la sua larghezza (le parole non ancora dette sono
  // opacity 0): le parole già comparse non slittano a sinistra a ogni parola nuova. Gli altri stili disegnano solo le parole dette.
  const scrim = style.cinema?.scrimInferiore;
  const intervalliSub = useMemo(() => (scrim ? intervalliSottotitoli(words) : []), [scrim, words]);
  const riservaLarghezza = Boolean(style.cinema) && displayMode === 'progressive-build' && activeLine !== null;
  const subWordsRender = riservaLarghezza && activeLine ? activeLine : visibleSubWords;
  const subAlign = style.subtitles.align ?? 'center';

  const hookShadow = formatShadow(style.hookTitle.shadow);
  const suChiaro = clips.some((c) => c.fondoChiaro && timeSec >= c.fromSec && timeSec < c.fromSec + c.durSec) && !inserti.some((x) => timeSec >= x.fromSec && timeSec < x.fromSec + x.durSec);
  const subShadow = suChiaro ? OMBRA_SU_CHIARO : formatShadow(style.subtitles.shadow);
  const cardShadow = formatShadow(style.cards.shadow);

  const kickerFont = fontFor(style.cards.kickerFontId ?? style.subtitles.fontId);
  const bodyFont = fontFor(style.cards.bodyFontId ?? style.subtitles.fontId);
  const monoFont = fontFor(style.cards.monoFontId ?? style.hookTitle.fontId);
  const cardKickerColor = style.cards.secondaryAccentColor ?? style.cards.accentColor;

  // 🔊 SFX per evento dal pacchetto vero (src/motion/sfx.ts), col pre-lap di 3 fotogrammi; livelli della Style Guide 5.5
  const colpiSfx = useMemo(
    () =>
      sfxEnabled
        ? eventiSfx({
            profilo: style.sfxProfile,
            fps,
            hook: hook && hookEnabled(style) ? hook : null,
            punchIns,
            parolePop: subtitleLines.filter((l) => cueDisplayMode(l, styleMode) === 'word-pop').map((l) => l[0]),
            cards: cardsEnabled(style) ? cards : [],
            moduli,
            scala: sfxVolumeScale,
            extra: tahrimaAttiva ? tahrima!.blocchi.flatMap((b) => b.sfx.map((x) => ({ evento: x.tipo, sec: x.sec })))
              : [...tempiProve(prove || {}).map((x) => ({ evento: 'fullscreen-in' as const, sec: x.at })), ...(prove?.icone || []).map((x) => ({ evento: 'card' as const, sec: x.at }))],
          })
        : [],
    [sfxEnabled, style, fps, hook, punchIns, subtitleLines, styleMode, cards, moduli, sfxVolumeScale, tahrimaAttiva, tahrima, prove],
  );

  // 🧩 grafiche 2.5D (src/motion): colori e font dallo stile
  const tema: TemaGrafiche = {
    sfondo: style.cards.bgColor,
    testo: style.cards.textColor,
    accento: style.cards.accentColor,
    numeri: style.cards.secondaryAccentColor ?? style.cards.accentColor,
    negativo: '#E74C3C',
    fontTitolo: fontFor(style.hookTitle.fontId),
    fontOcchiello: kickerFont,
    fontCorpo: bodyFont,
    fontMono: monoFont,
    raggio: style.cards.borderRadius,
    ombra: cardShadow ?? 'none',
  };
  const renderModulo = (m: Modulo, idx: number) => {
    const da = Math.round(m.startSec * fps);
    const durata = Math.max(1, Math.round((m.endSec - m.startSec) * fps));
    let grafica: React.ReactNode = null;
    if (m.tipo === 'callout') {
      const x = m.x ?? sz.xMin + 40;
      const y = m.y ?? sz.yMin + 40;
      grafica = (
        <CalloutDato valore={m.valore} etichetta={m.etichetta} x={x} y={y} puntaX={m.puntaX} puntaY={m.puntaY} durata={durata} tema={tema} />
      );
    } else if (m.tipo === 'card-prodotto') {
      grafica = (
        <CardProdotto25D titolo={m.titolo} sottotitolo={m.sottotitolo} prezzo={m.prezzo} immagine={m.immagine} x={m.x ?? cardLeft} y={m.y ?? sz.yMin + 20} durata={durata} tema={tema} />
      );
    } else if (m.tipo === 'capitolo') {
      grafica = <StaccoCapitolo titolo={m.titolo} numero={m.numero} occhiello={m.occhiello} formato={formato} zona={sz} tema={tema} />;
    } else {
      grafica = (
        <ConfrontoGrafico variante={m.variante} titolo={m.titolo} sinistra={m.sinistra} destra={m.destra} unita={m.unita} formato={formato} zona={sz} tema={tema} />
      );
    }
    // «Dietro di me» (Step 2): girato → grafica → ritaglio della persona; senza ritaglio la grafica sta davanti
    const dietro = layerEffettivo(m) === 'behind-subject';
    return (
      <Sequence key={`modulo-${idx}`} from={da} durationInFrames={durata}>
        {grafica}
        {dietro && m.foregroundMatteSrc ? (
          <RitaglioPersona src={m.foregroundMatteSrc} startSec={m.startSec} clips={clips} stylePack={style} punchIns={punchIns} />
        ) : null}
      </Sequence>
    );
  };
  const moduliDietro = moduli.filter((m) => layerEffettivo(m) === 'behind-subject');
  const moduliDavanti = moduli.filter((m) => layerEffettivo(m) !== 'behind-subject');

  return (
    <AbsoluteFill style={{ backgroundColor: bg, overflow: 'hidden' }}>
      {/* 1. Girato reale con jumpCutZooms + punchInZoom */}
      {clips.length > 0 ? (
        clips.map((clip, idx) => {
          const fromFrame = Math.round(clip.fromSec * fps);
          const durFrames = Math.max(1, Math.round(clip.durSec * fps));
          return (
            <React.Fragment key={`clip-${idx}-${clip.file}`}>
              <Sequence from={fromFrame} durationInFrames={durFrames}>
                <ClipLayer
                  clip={clip}
                  clipIndex={idx}
                  fps={fps}
                  stylePack={style}
                  punchIns={punchIns}
                  cardTahrima={tahrimaCard}
                  meta={diviso ? metaScena(formato, { x0: sz.xMin, y0: sz.yMin, x1: sz.xMax, y1: sz.yMax }).persona : null}
                />
              </Sequence>
              <ClipAudio clip={clip} fps={fps} />
            </React.Fragment>
          );
        })
      ) : (
        <AbsoluteFill
          style={{
            background: `radial-gradient(ellipse 85% 65% at 50% 40%, ${bg} 0%, #09090B 100%)`,
          }}
        />
      )}

      {/* 1b. 🖼️ Foto e video inseriti sul parlato */}
      {inserti.map((ins, i) => (
        <Sequence key={`inserto-${i}`} from={Math.round(ins.fromSec * fps)} durationInFrames={Math.max(1, Math.round(ins.durSec * fps))}>
          <InsertoReel ins={ins} stylePack={style} fondoTitolo={fondoTitolo} />
        </Sequence>
      ))}

      {/* 2. Fondo stanza & musica (se non in sidechain post-render) */}
      {ambiente?.file ? (
        <Audio src={staticFile(`media/${ambiente.file}`)} volume={0.18} loop />
      ) : null}
      {musica?.file && !musica.sidechain ? (
        <Audio
          src={staticFile(musica.file)}
          startFrom={Math.round(musica.da * fps)}
          volume={(fr) => volumeMusica(fr / fps, musica, durationSec)}
        />
      ) : null}

      {/* 3. SFX per evento (pre-lap: il suono parte 3 fotogrammi prima dello scatto della grafica) */}
      {colpiSfx.map((c, idx) => (
        <Sequence key={`sfx-${idx}`} from={c.frame} durationInFrames={Math.round(fps * 1.2)} layout="none">
          <Audio src={staticFile(`sfx/${c.ruolo}.wav`)} volume={c.volume} />
        </Sequence>
      ))}

      {/* 3b. Moduli «dietro di me»: sopra il girato, sotto il ritaglio della persona */}
      {moduliDietro.map(renderModulo)}

      {/* 4. Grana pellicola (`motion.filmGrainOpacity`) */}
      {style.motion.filmGrainOpacity > 0 ? (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            opacity: style.motion.filmGrainOpacity,
            mixBlendMode: 'overlay',
          }}
        >
          <svg width={width} height={height} xmlns="http://www.w3.org/2000/svg">
            <filter id={`reel-grain-${frame % 6}`}>
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.82"
                numOctaves={2}
                seed={(frame % 6) + 1}
              />
            </filter>
            <rect width={width} height={height} filter={`url(#reel-grain-${frame % 6})`} />
          </svg>
        </AbsoluteFill>
      ) : null}

      {/* 5. Hook Title (0..2.5s) */}
      {showHook && hook ? (
        <div
          style={{
            position: 'absolute',
            left: hookLeft,
            top: style.hookTitle.y,
            width: style.hookTitle.maxWidth,
            textAlign: style.hookTitle.align,
            opacity: hookAnim.opacity,
            transform: `translateY(${hookAnim.translateY}px) scale(${hookAnim.scale})`,
            transformOrigin:
              style.hookTitle.align === 'left'
                ? 'left top'
                : style.hookTitle.align === 'right'
                  ? 'right top'
                  : 'center top',
          }}
        >
          <div
            style={{
              display: 'inline-block',
              maxWidth: '100%',
              backgroundColor: style.hookTitle.backgroundBox?.color ?? 'transparent',
              padding: style.hookTitle.backgroundBox
                ? `${style.hookTitle.backgroundBox.paddingY}px ${style.hookTitle.backgroundBox.paddingX}px`
                : 0,
              borderRadius: style.hookTitle.backgroundBox?.radius ?? 0,
              fontFamily: fontFor(style.hookTitle.fontId),
              fontSize: style.hookTitle.fontSize,
              fontWeight: style.hookTitle.fontWeight,
              letterSpacing: `${style.hookTitle.letterSpacing}em`,
              lineHeight: style.hookTitle.lineHeight,
              textTransform: style.hookTitle.uppercase ? 'uppercase' : 'none',
              color: style.hookTitle.color,
              textShadow: hookShadow,
              ...textStrokeStyle(style.hookTitle.strokePx, style.hookTitle.strokeColor),
            }}
          >
            {hookWords.map(({ word, isAccent }, idx) => (
              <span
                key={`${word}-${idx}`}
                style={
                  isAccent
                    ? {
                        color: style.hookTitle.accentColor,
                        fontFamily: style.hookTitle.accentFontId
                          ? fontFor(style.hookTitle.accentFontId)
                          : undefined,
                        fontWeight: style.hookTitle.accentFontWeight ?? undefined,
                        fontStyle: style.hookTitle.accentItalic ? 'italic' : undefined,
                      }
                    : undefined
                }
              >
                {word}
                {idx < hookWords.length - 1 ? ' ' : ''}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {/* 5b. Editorial lockup (blackden-cinema-v1, opt-in): le frasi del gancio incastrate */}
      {lockups.length > 0 && style.cinema?.lockup.enabled ? <EditorialLockup lockups={lockups} style={style} fontFor={fontFor} /> : null}

      {/* 5c. Quadratino bianco (2 fotogrammi) all'ingresso della prima frase dopo il gancio (blackden-cinema-v1) */}
      {style.cinema?.scramble.quadratino && lockups.length > 0 && words.length > 0 && flashAttivo(frame - Math.round(words[0].startSec * fps), 2) ? (
        <div style={{ position: 'absolute', left: sz.xMin, top: style.subtitles.y + style.subtitles.fontSize * 0.3, width: style.subtitles.fontSize * 0.32, height: style.subtitles.fontSize * 0.32, backgroundColor: style.cinema.paletta.bianco }} />
      ) : null}

      {/* 5d. 🗞️ Prove visive e loghi del piano (23/12): accanto al viso se ci stanno grandi, se no a tutto schermo (src/prove.ts) */}
      {prove ? <ProveVisive piano={prove as Piano} fondo={style.canvas.backgroundColor} /> : null}
      {prove ? <Icone piano={prove as Piano} sopra={style.subtitles.y - 60} /> : null}

      {/* 6. Card Prova / Dati */}
      {activeCard ? (
        <div
          style={{
            position: 'absolute',
            left: activeCard.left ?? cardLeft,
            top: activeCard.top ?? cardTop,
            width: activeCard.width ?? cardWidth,
            backgroundColor: style.cards.bgColor,
            color: style.cards.textColor,
            border:
              style.cards.borderPx > 0
                ? `${style.cards.borderPx}px solid ${style.cards.borderColor}`
                : 'none',
            borderRadius: style.cards.borderRadius,
            padding: style.cards.paddingPx,
            boxShadow: cardShadow,
            opacity: cardAnim.opacity,
            transform: `translateY(${cardAnim.translateY}px) scale(${cardAnim.scale * (activeCard.scala ?? 1)}) rotate(${style.cards.rotationDeg}deg)`,
            transformOrigin: activeCard.scala ? '0 0' : 'center center',
          }}
        >
          {activeCard.kicker ? (
            <div
              style={{
                fontFamily: kickerFont,
                fontStyle: style.cards.kickerItalic ? 'italic' : 'normal',
                fontSize: 30,
                color: cardKickerColor,
                marginBottom: 10,
              }}
            >
              {activeCard.kicker}
            </div>
          ) : null}
          {activeCard.metric ? (
            <div
              style={{
                fontFamily: monoFont,
                fontSize: 68,
                fontWeight: 700,
                color: style.cards.accentColor,
                lineHeight: 1.02,
                marginBottom: 12,
              }}
            >
              {activeCard.metric}
            </div>
          ) : null}
          {activeCard.title ? (
            <div
              style={{
                fontFamily: fontFor(style.hookTitle.fontId),
                fontSize: 44,
                fontWeight: style.hookTitle.fontWeight,
                lineHeight: 1.08,
                color: style.cards.textColor,
                marginBottom: activeCard.body ? 10 : 0,
              }}
            >
              {activeCard.title}
            </div>
          ) : null}
          {activeCard.body ? (
            <div
              style={{
                fontFamily: bodyFont,
                fontSize: 30,
                lineHeight: 1.32,
                color: style.cards.textColor,
                opacity: 0.9,
              }}
            >
              {activeCard.body}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 6b. Moduli davanti (callout, card 2.5D, scene a tutto schermo): uno alla volta, filtrati in adatta-regia */}
      {moduliDavanti.map(renderModulo)}

      {/* 7g. Sottotitoli a 3 livelli (gerarchia-3): un blocco per Sequence, reset netto a fine blocco */}
      {gerarchiaAttiva
        ? gerarchia!.blocchi.map((b, i) => {
            const da = Math.round(b.startSec * fps);
            const durata = Math.max(1, Math.round(b.resetSec * fps) - da);
            // ritaglio della persona sopra la parola gigante, solo dove serve (b.maschera) e dove c'è il file
            const pezzi = b.maschera
              ? (gerarchia!.ritagli ?? [])
                  .map((r) => ({ r, a: Math.max(r.fromSec, b.l1.startSec), z: Math.min(r.toSec, b.resetSec) }))
                  .filter((p) => p.z - p.a > 1 / fps)
              : [];
            return (
              <Sequence key={`gerarchia-${i}`} from={da} durationInFrames={durata}>
                <GerarchiaCue
                  blocco={b}
                  daFotogramma={da}
                  fontFamily={fontFor('inter')}
                  ritaglio={pezzi.map((p, j) => {
                    const daR = Math.round(p.a * fps);
                    return (
                      <Sequence key={j} from={daR - da} durationInFrames={Math.max(1, Math.round(p.z * fps) - daR)}>
                        <RitaglioPersona src={p.r.file} startSec={daR / fps} startFrom={Math.max(0, daR - Math.round(p.r.fromSec * fps))} clips={clips} stylePack={style} punchIns={punchIns} />
                      </Sequence>
                    );
                  })}
                />
              </Sequence>
            );
          })
        : null}

      {/* 7h. blackden-tahrima-v1: un blocco con il suo beat per Sequence (fondo, B-roll, persona ritagliata, testo), watermark per tutto il video */}
      {tahrimaAttiva
        ? tahrima!.blocchi.map((b, i) => {
            const da = Math.round(b.startSec * fps);
            const durata = Math.max(1, Math.round(b.resetSec * fps) - da);
            const pezzi = b.maschera
              ? (tahrima!.ritagli ?? [])
                  .map((r) => ({ r, a: Math.max(r.fromSec, b.startSec), z: Math.min(r.toSec, b.resetSec) }))
                  .filter((p) => p.z - p.a > 1 / fps)
              : [];
            return (
              <Sequence key={`tahrima-${i}`} from={da} durationInFrames={durata}>
                <TahrimaCue
                  blocco={b}
                  daFotogramma={da}
                  fontSans={fontFor('inter')}
                  fontSerif={fontFor('instrument-serif')}
                  ritaglio={pezzi.map((p, j) => {
                    const daR = Math.round(p.a * fps);
                    return (
                      <Sequence key={j} from={daR - da} durationInFrames={Math.max(1, Math.round(p.z * fps) - daR)}>
                        <RitaglioPersona src={b.beat === 'split_scene' && p.r.fileContorno ? p.r.fileContorno : p.r.file} startSec={daR / fps} startFrom={Math.max(0, daR - Math.round(p.r.fromSec * fps))} clips={clips} stylePack={style} punchIns={punchIns} />
                      </Sequence>
                    );
                  })}
                />
              </Sequence>
            );
          })
        : null}
      {tahrimaAttiva ? (
        <TahrimaWatermark fontFamily={fontFor('inter')} formato={tahrima!.blocchi[0]?.formato} />
      ) : null}

      {/* 7. Sottotitoli parola per parola (4 displayMode + font misto + stroke pulito) */}
      {/* 7a. Scrim inferiore (blackden-cinema-v1): gradiente scuro morbidissimo sul bordo basso, solo mentre ci sono sottotitoli */}
      {scrim && words.length > 0 ? (
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: gradienteScrim(scrim.inizioPct, scrim.alfa), opacity: opacitaScrim(timeSec, intervalliSub) }} />
      ) : null}

      {stacked && activeLine && visibleSubWords.length > 0 ? (
        <StackedCue
          style={style}
          cue={activeLine}
          visible={visibleSubWords}
          fontFamily={fontFor(style.subtitles.fontId)}
          textShadow={subShadow}
          strokeStyle={textStrokeStyle(style.subtitles.strokePx, style.subtitles.strokeColor)}
          animFor={(w) =>
            computeEntryAnimation(style.subtitles.entryAnimation, frame - Math.round(w.startSec * fps), fps)
          }
        />
      ) : null}
      {!stacked && visibleSubWords.length > 0 ? (
        <div
          style={{
            position: 'absolute',
            left: subLeft,
            top: style.subtitles.y,
            width: style.subtitles.maxWidth,
            textAlign: subAlign,
            opacity: perWordAnim ? 1 : subAnim.opacity,
            transform: perWordAnim
              ? undefined
              : `translateY(${subAnim.translateY}px) scale(${subAnim.scale})`,
            transformOrigin: 'center center',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent:
              subAlign === 'left' ? 'flex-start' : subAlign === 'right' ? 'flex-end' : 'center',
            alignItems: 'center',
            columnGap: 14,
            // kinetic-stack: righe impilate strette, decide solo lineHeight.
            rowGap: displayMode === 'kinetic-stack' ? 0 : 10,
          }}
        >
          {subWordsRender.map((w, idx) => {
            const isActive = timeSec >= w.startSec && timeSec < w.endSec;
            const scaleBoost = isActive ? style.subtitles.activeWordScale : 1;
            const usePillBg =
              isActive &&
              (displayMode === 'active-pill' || Boolean(style.subtitles.activeWordBg));
            const pillColor =
              style.subtitles.activeWordBg ??
              (displayMode === 'active-pill' ? style.subtitles.activeWordColor : 'transparent');
            const activeTextColor =
              displayMode === 'active-pill' && !style.subtitles.activeWordBg
                ? style.canvas.backgroundColor
                : style.subtitles.activeWordColor;
            const wordAnim = perWordAnim
              ? computeEntryAnimation(
                  style.subtitles.entryAnimation,
                  frame - Math.round(w.startSec * fps),
                  fps,
                )
              : null;
            const extraMarginX =
              scaleBoost > 1 ? Math.round((scaleBoost - 1) * style.subtitles.fontSize * 0.45) : 0;

            return (
              <span
                key={`${w.text}-${idx}`}
                style={{
                  display: 'inline-block',
                  fontFamily:
                    isActive && style.subtitles.accentFontId
                      ? fontFor(style.subtitles.accentFontId)
                      : fontFor(style.subtitles.fontId),
                  fontSize: subFontSize,
                  fontWeight:
                    isActive && style.subtitles.accentFontWeight
                      ? style.subtitles.accentFontWeight
                      : style.subtitles.fontWeight,
                  fontStyle: isActive && style.subtitles.accentItalic ? 'italic' : 'normal',
                  letterSpacing: `${style.subtitles.letterSpacing}em`,
                  lineHeight: style.subtitles.lineHeight ?? 1.12,
                  textTransform: resolveSubtitleTextTransform(style.subtitles),
                  color:
                    usePillBg && isActive
                      ? activeTextColor
                      : resolveSubtitleWordColor(style.subtitles, w, isActive),
                  opacity: riservaLarghezza && timeSec < w.startSec ? 0 : wordAnim ? wordAnim.opacity : undefined,
                  backgroundColor: usePillBg ? pillColor : 'transparent',
                  padding: usePillBg ? '4px 16px' : '0 2px',
                  borderRadius: usePillBg ? 14 : 0,
                  marginLeft: extraMarginX,
                  marginRight: extraMarginX,
                  transform: wordAnim
                    ? `translateY(${wordAnim.translateY}px) scale(${scaleBoost * wordAnim.scale})`
                    : `scale(${scaleBoost})`,
                  transformOrigin: 'center center',
                  textShadow: subShadow,
                  ...textStrokeStyle(style.subtitles.strokePx, style.subtitles.strokeColor),
                }}
              >
                {w.text}
              </span>
            );
          })}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
