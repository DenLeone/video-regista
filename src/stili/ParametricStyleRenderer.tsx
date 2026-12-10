// Motore grafico parametrico Remotion (sistema Stili).
// Legge ESCLUSIVAMENTE `style: StylePack`, `timeline` (o override) e sfondo opzionale: zero colori, font, dimensioni o animazioni hardcoded.
import React, { useMemo, useState } from 'react';
import { AbsoluteFill, Easing, Img, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import {
  fontFamilyCss,
  loadRemotionFonts,
  type FontId,
} from '../../stili/fonts.ts';
import { sottotitoliSottoTaglio, type EntryAnimation, type StylePack } from '../../stili/schema.ts';
import { DEMO_TIMELINE, type DemoTimeline, type DemoWord } from './demoTimeline.ts';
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
} from './parametricHelpers.ts';
import { StackedCue } from './StackedCue.tsx';

export type ParametricStyleRendererProps = {
  style: StylePack;
  timeline?: DemoTimeline;
  showSafeZone?: boolean;
  /** Data URI o URL immagine reale da usare al posto dello sfondo studio sintetico (per confronti 1:1 di Fase 3). */
  backgroundImageDataUrl?: string;
  /** Eventuale sfocatura (px) applicata allo sfondo reale. */
  backgroundBlurPx?: number;
};

type AnimationState = {
  opacity: number;
  translateY: number;
  scale: number;
};

function withAlpha(hexColor: string, alpha: number): string {
  const clean = hexColor.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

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

  // anim.type === 'pop'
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

function normalizeToken(token: string): string {
  return token.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
}

function resolveCameraZoom(style: StylePack, timeline: DemoTimeline, timeSec: number): number {
  const [zA, zB] = style.motion.jumpCutZooms;
  const punchStart = timeline.punchInAtSec;
  const punchEnd = punchStart + timeline.punchInDurationSec;
  if (timeSec >= punchStart && timeSec < punchEnd) {
    return style.motion.punchInZoom;
  }
  if (timeSec < punchStart) {
    return timeSec < punchStart / 2 ? zA : zB;
  }
  if (timeline.card && timeSec >= timeline.card.endSec) {
    return zB;
  }
  return zA;
}

function textStrokeStyle(strokePx: number, strokeColor: string): React.CSSProperties {
  if (strokePx <= 0) return {};
  return {
    WebkitTextStroke: `${strokePx}px ${strokeColor}`,
    paintOrder: 'stroke fill',
  };
}

export const ParametricStyleRenderer: React.FC<ParametricStyleRendererProps> = ({
  style,
  timeline = DEMO_TIMELINE,
  showSafeZone = false,
  backgroundImageDataUrl,
  backgroundBlurPx = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const timeSec = frame / fps;

  // Registra delayRender() in modo sincrono prima del primo fotogramma: Chromium non fa mai fallback su Arial.
  const [loadedFamilies, setLoadedFamilies] = useState<Partial<Record<FontId, string>>>({});
  useState(() => {
    const requests = collectStyleFontRequests(style);
    loadRemotionFonts(requests)
      .then((families) => setLoadedFamilies(families))
      .catch(() => {
        // cancelRender è già stato invocato da loadRemotionFonts in caso di errore.
      });
    return true;
  });

  const fontFor = (id: FontId): string => loadedFamilies[id] ?? fontFamilyCss(id);

  const sz = style.canvas.safeZone;
  const bg = style.canvas.backgroundColor;
  const cameraZoom = resolveCameraZoom(style, timeline, timeSec);
  const styleMode = styleRules(style).captionFlow.mode;

  // Battute: blocchi da maxWordsPerLine; staccano anche quando cambia il modo per parola (kinetic-stack / word-pop).
  const subtitleLines = useMemo(() => groupSubtitleCues(timeline.words, style), [timeline.words, style]);

  const activeLine = useMemo(() => {
    for (const line of subtitleLines) {
      const start = line[0].startSec;
      const end = line[line.length - 1].endSec;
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

  // Hook title state (solo se le regole dello stile usano il titolo)
  const hook = timeline.hook;
  const showHook =
    hookEnabled(style) &&
    hook !== null &&
    timeSec >= hook.startSec &&
    timeSec < hook.endSec;
  const hookLocalFrame = frame - Math.round((hook?.startSec ?? 0) * fps);
  const hookAnim = computeEntryAnimation(style.hookTitle.entryAnimation, hookLocalFrame, fps);

  const hookWords = useMemo(() => {
    if (!hook) return [];
    const tokens = hook.text.split(/\s+/).filter(Boolean);
    const accentSet = new Set(hook.accentWords.map(normalizeToken));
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

  // Proof card state
  const card = cardsEnabled(style) ? timeline.card : null;
  const showCard = card !== null && timeSec >= card.startSec && timeSec < card.endSec;
  const cardLocalFrame = frame - Math.round((card?.startSec ?? 0) * fps);
  const cardAnim = computeEntryAnimation(style.cards.entryAnimation, cardLocalFrame, fps);

  const cardWidth = Math.min(sz.uiRightCutX - sz.xMin - 40, sz.xMax - sz.xMin - 80);
  const cardLeft = sz.xMin + Math.round((sz.uiRightCutX - sz.xMin - cardWidth) / 2);
  const cardTop = Math.max(sz.yMin + 60, Math.min(style.subtitles.y - 520, sz.yMin + 220));

  // Subtitle positioning: in "produzione" rispetta safeZone + uiRightCutX; in "clone" centra sul canvas
  const isClone = style.meta.mode === 'clone';
  const subLeftBound = isClone ? 0 : sz.xMin;
  const subRightLimit = isClone
    ? style.canvas.width
    : sottotitoliSottoTaglio(style.subtitles, sz)
      ? sz.uiRightCutX
      : sz.xMax;
  const subRegionWidth = Math.max(style.subtitles.maxWidth, subRightLimit - subLeftBound);
  const subLeft = subLeftBound + Math.round((subRegionWidth - style.subtitles.maxWidth) / 2);

  const activeWord = visibleSubWords.find((w) => timeSec >= w.startSec && timeSec < w.endSec) ?? visibleSubWords[visibleSubWords.length - 1] ?? null;
  const subAnimAnchorSec =
    displayMode === 'single-word' && activeWord
      ? activeWord.startSec
      : activeLine
        ? activeLine[0].startSec
        : 0;
  const subLocalFrame = activeLine ? frame - Math.round(subAnimAnchorSec * fps) : 0;
  const subAnim = computeEntryAnimation(style.subtitles.entryAnimation, subLocalFrame, fps);
  const perWordAnim = subtitleAnimatesPerWord(displayMode);
  const subTextTransform = resolveSubtitleTextTransform(style.subtitles);
  const subLineHeight = style.subtitles.lineHeight ?? 1.15;
  const subAlign = style.subtitles.align ?? 'center';
  const subJustify =
    subAlign === 'left' ? 'flex-start' : subAlign === 'right' ? 'flex-end' : 'center';

  const kickerFont = fontFor(style.cards.kickerFontId ?? style.subtitles.fontId);
  const bodyFont = fontFor(style.cards.bodyFontId ?? style.subtitles.fontId);
  const monoFont = fontFor(style.cards.monoFontId ?? style.hookTitle.fontId);
  const cardKickerColor = style.cards.secondaryAccentColor ?? style.cards.accentColor;

  const hookShadow = formatShadow(style.hookTitle.shadow);
  const subShadow = formatShadow(style.subtitles.shadow);
  const cardShadow = formatShadow(style.cards.shadow);

  const isPunchIn =
    timeSec >= timeline.punchInAtSec &&
    timeSec < timeline.punchInAtSec + timeline.punchInDurationSec;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: bg,
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* Sfondo reale (confronto 1:1 Fase 3) oppure sfondo studio sintetico + sagoma */}
      {backgroundImageDataUrl ? (
        <AbsoluteFill
          style={{
            transform: `scale(${cameraZoom})`,
            transformOrigin: '50% 44%',
          }}
        >
          <Img
            src={backgroundImageDataUrl}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: backgroundBlurPx > 0 ? `blur(${backgroundBlurPx}px)` : undefined,
            }}
          />
        </AbsoluteFill>
      ) : (
        <AbsoluteFill
          style={{
            transform: `scale(${cameraZoom})`,
            transformOrigin: '50% 44%',
            background: `radial-gradient(ellipse 85% 65% at 50% 38%, ${withAlpha(style.cards.accentColor, 0.16)} 0%, ${withAlpha(style.cards.textColor, 0.05)} 36%, ${bg} 78%)`,
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `linear-gradient(160deg, ${withAlpha(cardKickerColor, 0.14)} 0%, ${withAlpha(bg, 0)} 45%, ${withAlpha(bg, 0.72)} 100%)`,
            }}
          />
          <svg
            width={style.canvas.width}
            height={style.canvas.height}
            viewBox={`0 0 ${style.canvas.width} ${style.canvas.height}`}
            style={{ position: 'absolute', inset: 0 }}
          >
            <circle
              cx={style.canvas.width * 0.5}
              cy={style.canvas.height * 0.42}
              r={138}
              fill={withAlpha(style.cards.textColor, 0.11)}
              stroke={withAlpha(style.cards.accentColor, isPunchIn ? 0.55 : 0.22)}
              strokeWidth={isPunchIn ? 4 : 2}
            />
            <path
              d={`M ${style.canvas.width * 0.22} ${style.canvas.height * 0.92} Q ${style.canvas.width * 0.5} ${style.canvas.height * 0.56} ${style.canvas.width * 0.78} ${style.canvas.height * 0.92} Z`}
              fill={withAlpha(style.cards.textColor, 0.09)}
              stroke={withAlpha(style.cards.textColor, 0.16)}
              strokeWidth={2}
            />
          </svg>
        </AbsoluteFill>
      )}

      {/* Safe-zone guida opzionale */}
      {showSafeZone && (
        <div
          style={{
            position: 'absolute',
            left: sz.xMin,
            top: sz.yMin,
            width: sz.xMax - sz.xMin,
            height: sz.yMax - sz.yMin,
            border: `2px dashed ${withAlpha(style.hookTitle.accentColor, 0.55)}`,
            boxSizing: 'border-box',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: sz.uiRightCutX - sz.xMin,
              top: sz.uiRightCutY - sz.yMin,
              width: sz.xMax - sz.uiRightCutX,
              height: sz.yMax - sz.uiRightCutY,
              backgroundColor: withAlpha(style.hookTitle.accentColor, 0.12),
              borderLeft: `2px dashed ${withAlpha(style.hookTitle.accentColor, 0.65)}`,
              borderTop: `2px dashed ${withAlpha(style.hookTitle.accentColor, 0.65)}`,
              boxSizing: 'border-box',
            }}
          />
        </div>
      )}

      {/* Hook Title (supporta font misti sulle parole enfatizzate e ombre multilivello/glow) */}
      {showHook && (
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
              backgroundColor: style.hookTitle.backgroundBox?.color,
              padding: style.hookTitle.backgroundBox
                ? `${style.hookTitle.backgroundBox.paddingY}px ${style.hookTitle.backgroundBox.paddingX}px`
                : undefined,
              borderRadius: style.hookTitle.backgroundBox?.radius,
              fontFamily: fontFor(style.hookTitle.fontId),
              fontSize: style.hookTitle.fontSize,
              fontWeight: style.hookTitle.fontWeight,
              lineHeight: style.hookTitle.lineHeight,
              letterSpacing: `${style.hookTitle.letterSpacing}em`,
              textTransform: style.hookTitle.uppercase ? 'uppercase' : 'none',
              textShadow: hookShadow,
              ...textStrokeStyle(style.hookTitle.strokePx, style.hookTitle.strokeColor),
            }}
          >
            {hookWords.map((item, idx) => (
              <span
                key={`${item.word}-${idx}`}
                style={{
                  color: item.isAccent ? style.hookTitle.accentColor : style.hookTitle.color,
                  fontFamily:
                    item.isAccent && style.hookTitle.accentFontId
                      ? fontFor(style.hookTitle.accentFontId)
                      : undefined,
                  fontWeight:
                    item.isAccent && style.hookTitle.accentFontWeight
                      ? style.hookTitle.accentFontWeight
                      : undefined,
                  fontStyle: item.isAccent && style.hookTitle.accentItalic ? 'italic' : 'normal',
                  marginRight: idx < hookWords.length - 1 ? '0.22em' : 0,
                  display: 'inline-block',
                }}
              >
                {item.word}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Card di prova */}
      {showCard && card && (
        <div
          style={{
            position: 'absolute',
            left: cardLeft,
            top: cardTop,
            width: cardWidth,
            backgroundColor: style.cards.bgColor,
            color: style.cards.textColor,
            border: `${style.cards.borderPx}px solid ${style.cards.borderColor}`,
            borderRadius: style.cards.borderRadius,
            padding: style.cards.paddingPx,
            boxSizing: 'border-box',
            boxShadow: cardShadow,
            opacity: cardAnim.opacity,
            transform: `translateY(${cardAnim.translateY}px) scale(${cardAnim.scale}) rotate(${style.cards.rotationDeg}deg)`,
            transformOrigin: 'center center',
          }}
        >
          <div
            style={{
              fontFamily: kickerFont,
              fontStyle: style.cards.kickerItalic ? 'italic' : 'normal',
              fontSize: Math.round(style.subtitles.fontSize * 0.62),
              color: cardKickerColor,
              marginBottom: Math.round(style.cards.paddingPx * 0.35),
            }}
          >
            {card.kicker}
          </div>
          <div
            style={{
              fontFamily: monoFont,
              fontWeight: 700,
              fontSize: Math.round(style.hookTitle.fontSize * 0.78),
              lineHeight: 1.05,
              color: style.cards.accentColor,
              marginBottom: Math.round(style.cards.paddingPx * 0.4),
            }}
          >
            {card.metric}
          </div>
          <div
            style={{
              width: Math.round(cardWidth * 0.22),
              height: Math.max(2, style.cards.borderPx + 2),
              backgroundColor: style.cards.accentColor,
              marginBottom: Math.round(style.cards.paddingPx * 0.4),
            }}
          />
          <div
            style={{
              fontFamily: bodyFont,
              fontWeight: 700,
              fontSize: Math.round(style.subtitles.fontSize * 0.72),
              lineHeight: 1.2,
              color: style.cards.textColor,
              marginBottom: Math.round(style.cards.paddingPx * 0.25),
            }}
          >
            {card.title}
          </div>
          <div
            style={{
              fontFamily: bodyFont,
              fontWeight: 400,
              fontSize: Math.round(style.subtitles.fontSize * 0.56),
              lineHeight: 1.38,
              color: withAlpha(style.cards.textColor, 0.85),
            }}
          >
            {card.body}
          </div>
        </div>
      )}

      {/* Sottotitoli sincronizzati (single-word, highlight-line, progressive-build, active-pill, kinetic-stack, word-pop) */}
      {stacked && activeLine && visibleSubWords.length > 0 && (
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
      )}
      {!stacked && visibleSubWords.length > 0 && (
        <div
          style={{
            position: 'absolute',
            left: subLeft,
            top: style.subtitles.y,
            width: style.subtitles.maxWidth,
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: subJustify,
            alignItems: 'center',
            columnGap: `${Math.round(style.subtitles.fontSize * 0.26)}px`,
            // kinetic-stack: righe impilate strette, decide solo lineHeight.
            rowGap: displayMode === 'kinetic-stack' ? 0 : `${Math.round(style.subtitles.fontSize * 0.26)}px`,
            opacity: perWordAnim ? 1 : subAnim.opacity,
            transform: perWordAnim
              ? undefined
              : `translateY(${subAnim.translateY}px) scale(${subAnim.scale})`,
          }}
        >
          {visibleSubWords.map((w, idx) => {
            const isActive =
              displayMode === 'single-word' ||
              (timeSec >= w.startSec && timeSec < w.endSec);
            const showPill =
              isActive &&
              (displayMode === 'active-pill' || Boolean(style.subtitles.activeWordBg));
            const pillBg = showPill
              ? style.subtitles.activeWordBg ?? style.subtitles.activeWordColor
              : undefined;
            const wordColor = showPill && !style.subtitles.activeWordBg
              ? style.cards.bgColor
              : resolveSubtitleWordColor(style.subtitles, w, isActive);
            const wordAnim = perWordAnim
              ? computeEntryAnimation(
                  style.subtitles.entryAnimation,
                  frame - Math.round(w.startSec * fps),
                  fps,
                )
              : null;
            const activeScale = isActive ? style.subtitles.activeWordScale : 1;

            const scaleExtra = isActive ? Math.max(0, style.subtitles.activeWordScale - 1) : 0;
            const scaleMarginX =
              scaleExtra > 0
                ? Math.round(style.subtitles.fontSize * scaleExtra * Math.max(1.2, w.text.length * 0.28))
                : 0;
            return (
              <span
                key={`${w.text}-${idx}`}
                style={{
                  display: 'inline-block',
                  fontFamily:
                    isActive && style.subtitles.accentFontId
                      ? fontFor(style.subtitles.accentFontId)
                      : fontFor(style.subtitles.fontId),
                  fontSize: style.subtitles.fontSize,
                  fontWeight:
                    isActive && style.subtitles.accentFontWeight
                      ? style.subtitles.accentFontWeight
                      : style.subtitles.fontWeight,
                  fontStyle: isActive && style.subtitles.accentItalic ? 'italic' : 'normal',
                  letterSpacing: `${style.subtitles.letterSpacing}em`,
                  textTransform: subTextTransform,
                  lineHeight: subLineHeight,
                  color: wordColor,
                  opacity: wordAnim ? wordAnim.opacity : undefined,
                  backgroundColor: pillBg,
                  padding: showPill
                    ? `${Math.round(style.subtitles.fontSize * 0.08)}px ${Math.round(style.subtitles.fontSize * 0.2)}px`
                    : undefined,
                  marginLeft: scaleMarginX || undefined,
                  marginRight: scaleMarginX || undefined,
                  borderRadius: showPill ? Math.round(style.subtitles.fontSize * 0.18) : undefined,
                  transform: wordAnim
                    ? `translateY(${wordAnim.translateY}px) scale(${activeScale * wordAnim.scale})`
                    : `scale(${activeScale})`,
                  textShadow: subShadow,
                  ...textStrokeStyle(style.subtitles.strokePx, style.subtitles.strokeColor),
                }}
              >
                {w.text}
              </span>
            );
          })}
        </div>
      )}

      {/* Grana pellicola parametrica (assente quando filmGrainOpacity === 0) */}
      {style.motion.filmGrainOpacity > 0 && (
        <svg
          width={style.canvas.width}
          height={style.canvas.height}
          style={{
            position: 'absolute',
            inset: 0,
            opacity: style.motion.filmGrainOpacity,
            mixBlendMode: 'overlay',
            pointerEvents: 'none',
          }}
        >
          <filter id={`style-grain-${style.meta.id}`}>
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.82"
              numOctaves={3}
              seed={(frame % 24) + 1}
              stitchTiles="stitch"
            />
          </filter>
          <rect
            width="100%"
            height="100%"
            filter={`url(#style-grain-${style.meta.id})`}
          />
        </svg>
      )}
    </AbsoluteFill>
  );
};
