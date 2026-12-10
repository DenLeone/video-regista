// Composizione Remotion di produzione `ParametricReel` (1080×1920, durata dinamica).
// Applica ogni blocco di `style: StylePack` (`motion`, `hookTitle`, `subtitles`, `cards`, `sfxProfile`)
// al girato reale prodotto dalla pipeline `video-regista` (clip video, voce, musica, word timestamps, card, inserti).
import React, { useMemo, useState } from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  interpolate,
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
import { sottotitoliSottoTaglio, type EntryAnimation, type StylePack } from '../../stili/schema.ts';
import { measureText } from '@remotion/layout-utils';
import { volumeMusica } from '../volumi';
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

export type ReelClip = {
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
  volume: number;
  jl: { inizio: number; fine: number } | null;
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
};

export type ReelPunchIn = {
  startSec: number;
  endSec: number;
};

export type ParametricReelProps = {
  style: StylePack;
  fps?: number;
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
  punchIns: ReelPunchIn[];
  sfxEnabled?: boolean;
  sfxVolumeScale?: number;
};

type AnimationState = {
  opacity: number;
  translateY: number;
  scale: number;
};

function computeEntryAnimation(
  anim: EntryAnimation,
  localFrame: number,
  fps: number,
): AnimationState {
  if (anim.type === 'none' || anim.durationMs <= 0) {
    return { opacity: 1, translateY: 0, scale: 1 };
  }
  const durationFrames = Math.max(1, (anim.durationMs / 1000) * fps);
  const clamped = Math.max(0, Math.min(durationFrames, localFrame));
  const raw = clamped / durationFrames;

  if (anim.type === 'fade') {
    const p = Easing.out(Easing.quad)(raw);
    return { opacity: p, translateY: 0, scale: 1 };
  }
  if (anim.type === 'slide-up') {
    const p = Easing.bezier(0.16, 1, 0.3, 1)(raw);
    return {
      opacity: interpolate(raw, [0, 0.5, 1], [0, 1, 1], { extrapolateRight: 'clamp' }),
      translateY: (1 - p) * 28,
      scale: 1,
    };
  }
  if (anim.type === 'expo-out') {
    const p = Easing.out(Easing.exp)(raw);
    return {
      opacity: interpolate(raw, [0, 0.4, 1], [0, 1, 1], { extrapolateRight: 'clamp' }),
      translateY: (1 - p) * 40,
      scale: 0.94 + p * 0.06,
    };
  }
  // pop
  const peak = 1 + anim.overshoot;
  const scale = interpolate(raw, [0, 0.65, 1], [0.76, peak, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
  return {
    opacity: interpolate(raw, [0, 0.35, 1], [0, 1, 1], { extrapolateRight: 'clamp' }),
    translateY: (1 - raw) * 12,
    scale,
  };
}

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

function dbToLinear(db: number): number {
  return Math.max(0, Math.min(1, Math.pow(10, db / 20)));
}

function fadeEdge(lenFrames: number, baseVol = 1): (fr: number) => number {
  return (fr: number) =>
    baseVol * Math.max(0, Math.min(1, (fr + 1) / 2, (lenFrames - fr) / 2));
}

const ClipLayer: React.FC<{
  clip: ReelClip;
  clipIndex: number;
  fps: number;
  stylePack: StylePack;
  punchIns: ReelPunchIn[];
}> = ({ clip, clipIndex, fps, stylePack, punchIns }) => {
  const localFrame = useCurrentFrame();
  const globalSec = clip.fromSec + localFrame / fps;
  const lenFrames = Math.max(1, Math.round(clip.durSec * fps));
  const startFrom = Math.round(clip.start * fps);
  const endAt = startFrom + lenFrames;

  const [zA, zB] = stylePack.motion.jumpCutZooms;
  const inPunchWindow =
    !clip.broll &&
    (clip.punch ||
      punchIns.some((p) => globalSec >= p.startSec && globalSec < p.endSec));
  const zoom = clip.broll
    ? 1.0
    : inPunchWindow
      ? stylePack.motion.punchInZoom
      : clipIndex % 2 === 0
        ? zA
        : zB;

  const src = staticFile(`media/${clip.file}`);
  const muteVideo = Boolean(clip.audio || clip.muto);
  const volFn = fadeEdge(lenFrames, clip.volume ?? 1);
  const bg = stylePack.canvas.backgroundColor;

  return (
    <AbsoluteFill style={{ backgroundColor: bg, overflow: 'hidden' }}>
      {clip.orient === 'h' ? (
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
          <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
            <OffthreadVideo
              src={src}
              startFrom={startFrom}
              endAt={endAt}
              muted={muteVideo}
              volume={volFn}
              style={{
                width: '100%',
                objectFit: 'contain',
                transform: `scale(${zoom})`,
                transformOrigin: '50% 42%',
              }}
            />
          </AbsoluteFill>
        </>
      ) : (
        <OffthreadVideo
          src={src}
          startFrom={startFrom}
          endAt={endAt}
          muted={muteVideo}
          volume={volFn}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: `scale(${zoom})`,
            transformOrigin: '50% 42%',
          }}
        />
      )}

      {clip.audio && !clip.muto ? (
        <Audio
          src={staticFile(`media/${clip.audio.file}`)}
          startFrom={Math.round(clip.audio.start * fps)}
          endAt={Math.round(clip.audio.start * fps) + lenFrames}
          volume={fadeEdge(lenFrames, 1)}
        />
      ) : null}

      {clip.inserto ? (
        <InsertoOverlay inserto={clip.inserto} stylePack={stylePack} fps={fps} />
      ) : null}
    </AbsoluteFill>
  );
};

const InsertoOverlay: React.FC<{
  inserto: NonNullable<ReelClip['inserto']>;
  stylePack: StylePack;
  fps: number;
}> = ({ inserto, stylePack, fps }) => {
  const sz = stylePack.canvas.safeZone;
  const maxW = Math.min(sz.uiRightCutX - sz.xMin - 40, sz.xMax - sz.xMin - 80);
  const left = sz.xMin + Math.round((sz.uiRightCutX - sz.xMin - maxW) / 2);
  const top = sz.yMin + 120;

  const src = staticFile(`media/${inserto.scena3d || inserto.file}`);
  const isVideo = Boolean(inserto.scena3d || inserto.tipo === 'video');

  return (
    <div
      style={{
        position: 'absolute',
        left,
        top,
        width: maxW,
        maxHeight: 620,
        borderRadius: stylePack.cards.borderRadius,
        border:
          stylePack.cards.borderPx > 0
            ? `${stylePack.cards.borderPx}px solid ${stylePack.cards.borderColor}`
            : 'none',
        overflow: 'hidden',
        boxShadow: formatShadow(stylePack.cards.shadow),
        transform: `rotate(${stylePack.cards.rotationDeg}deg)`,
        backgroundColor: stylePack.cards.bgColor,
      }}
    >
      {isVideo ? (
        <OffthreadVideo
          src={src}
          startFrom={Math.round((inserto.start || 0) * fps)}
          muted={!inserto.audio}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <Img
          src={src}
          style={{ width: '100%', height: 'auto', maxHeight: 620, objectFit: 'cover', display: 'block' }}
        />
      )}
    </div>
  );
};

export const ParametricReelComposition: React.FC<ParametricReelProps> = ({
  style,
  durationSec = 8,
  clips = [],
  ambiente = null,
  musica = null,
  hook = null,
  words = [],
  cards = [],
  punchIns = [],
  sfxEnabled = true,
  sfxVolumeScale = 1,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const timeSec = frame / fps;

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
  const styleMode = styleRules(style).captionFlow.mode;

  // Sottotitoli sincronizzati ai word timestamps reali: nuova battuta se piena, pausa > 0.7 s o cambio di modo.
  const subtitleLines = useMemo(() => groupSubtitleCues(words, style, 0.7), [words, style]);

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

  const cardWidth = Math.min(sz.uiRightCutX - sz.xMin - 40, sz.xMax - sz.xMin - 80);
  const cardLeft = sz.xMin + Math.round((sz.uiRightCutX - sz.xMin - cardWidth) / 2);
  const cardTop = Math.max(sz.yMin + 60, Math.min(style.subtitles.y - 520, sz.yMin + 220));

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
  const subAlign = style.subtitles.align ?? 'center';

  const hookShadow = formatShadow(style.hookTitle.shadow);
  const subShadow = formatShadow(style.subtitles.shadow);
  const cardShadow = formatShadow(style.cards.shadow);

  const kickerFont = fontFor(style.cards.kickerFontId ?? style.subtitles.fontId);
  const bodyFont = fontFor(style.cards.bodyFontId ?? style.subtitles.fontId);
  const monoFont = fontFor(style.cards.monoFontId ?? style.hookTitle.fontId);
  const cardKickerColor = style.cards.secondaryAccentColor ?? style.cards.accentColor;

  // SFX volume dal profilo dello stile (`gainDb`)
  const sfxGain = sfxEnabled ? dbToLinear(style.sfxProfile.gainDb) * sfxVolumeScale : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: bg, overflow: 'hidden' }}>
      {/* 1. Girato reale con jumpCutZooms + punchInZoom */}
      {clips.length > 0 ? (
        clips.map((clip, idx) => {
          const fromFrame = Math.round(clip.fromSec * fps);
          const durFrames = Math.max(1, Math.round(clip.durSec * fps));
          return (
            <Sequence key={`clip-${idx}-${clip.file}`} from={fromFrame} durationInFrames={durFrames}>
              <ClipLayer
                clip={clip}
                clipIndex={idx}
                fps={fps}
                stylePack={style}
                punchIns={punchIns}
              />
            </Sequence>
          );
        })
      ) : (
        <AbsoluteFill
          style={{
            background: `radial-gradient(ellipse 85% 65% at 50% 40%, ${bg} 0%, #09090B 100%)`,
          }}
        />
      )}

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

      {/* 3. SFX dal profilo dello stile (public/sfx/) */}
      {sfxGain > 0 && style.sfxProfile.popOnHook && hook && hookEnabled(style) ? (
        <Sequence from={Math.max(0, Math.round(hook.startSec * fps))} durationInFrames={Math.round(fps * 0.8)}>
          <Audio src={staticFile('sfx/ui_in.wav')} volume={sfxGain} />
        </Sequence>
      ) : null}
      {sfxGain > 0 && style.sfxProfile.whooshOnCard && cardsEnabled(style)
        ? cards.map((c, idx) => (
            <Sequence
              key={`sfx-card-${idx}`}
              from={Math.max(0, Math.round(c.startSec * fps))}
              durationInFrames={Math.round(fps * 1.0)}
            >
              <Audio src={staticFile('sfx/whoosh.wav')} volume={sfxGain} />
            </Sequence>
          ))
        : null}
      {sfxGain > 0 && style.sfxProfile.popOnActiveWord
        ? subtitleLines.slice(0, 20).map((line, idx) => (
            <Sequence
              key={`sfx-sub-${idx}`}
              from={Math.max(0, Math.round(line[0].startSec * fps))}
              durationInFrames={Math.round(fps * 0.4)}
            >
              <Audio src={staticFile('sfx/colpo.wav')} volume={sfxGain * 0.45} />
            </Sequence>
          ))
        : null}

      {/* 4. Grana pellicola (`motion.filmGrainOpacity`) */}
      {style.motion.filmGrainOpacity > 0 ? (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            opacity: style.motion.filmGrainOpacity,
            mixBlendMode: 'overlay',
          }}
        >
          <svg width="1080" height="1920" xmlns="http://www.w3.org/2000/svg">
            <filter id={`reel-grain-${frame % 6}`}>
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.82"
                numOctaves={2}
                seed={(frame % 6) + 1}
              />
            </filter>
            <rect width="1080" height="1920" filter={`url(#reel-grain-${frame % 6})`} />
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

      {/* 6. Card Prova / Dati */}
      {activeCard ? (
        <div
          style={{
            position: 'absolute',
            left: cardLeft,
            top: cardTop,
            width: cardWidth,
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
            transform: `translateY(${cardAnim.translateY}px) scale(${cardAnim.scale}) rotate(${style.cards.rotationDeg}deg)`,
            transformOrigin: 'center center',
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

      {/* 7. Sottotitoli parola per parola (4 displayMode + font misto + stroke pulito) */}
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
          {visibleSubWords.map((w, idx) => {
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
                  opacity: wordAnim ? wordAnim.opacity : undefined,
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
