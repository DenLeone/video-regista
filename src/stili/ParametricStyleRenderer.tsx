// Motore grafico parametrico Remotion (Fase 1 del sistema Stili).
// Legge ESCLUSIVAMENTE `style: StylePack` e `timeline: DemoTimeline`: zero colori, font, dimensioni o animazioni hardcoded.
import React, { useMemo, useState } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import {
  fontFamilyCss,
  loadRemotionFonts,
  type FontId,
  type FontLoadRequest,
} from '../../stili/fonts.ts';
import type { EntryAnimation, StylePack } from '../../stili/schema.ts';
import { DEMO_TIMELINE, type DemoTimeline, type DemoWord } from './demoTimeline.ts';

export type ParametricStyleRendererProps = {
  style: StylePack;
  timeline?: DemoTimeline;
  showSafeZone?: boolean;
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

function collectStyleFontRequests(style: StylePack): FontLoadRequest[] {
  const reqs: FontLoadRequest[] = [
    { fontId: style.hookTitle.fontId, weights: [style.hookTitle.fontWeight] },
    { fontId: style.subtitles.fontId, weights: [style.subtitles.fontWeight] },
  ];
  if (style.cards.kickerFontId) {
    reqs.push({
      fontId: style.cards.kickerFontId,
      weights: [400, 600],
      italic: style.cards.kickerItalic,
    });
  }
  if (style.cards.bodyFontId) {
    reqs.push({ fontId: style.cards.bodyFontId, weights: [400, 600, 700] });
  }
  if (style.cards.monoFontId) {
    reqs.push({ fontId: style.cards.monoFontId, weights: [400, 700] });
  }
  return reqs;
}

function groupSubtitleLines(words: readonly DemoWord[], maxWordsPerLine: number): DemoWord[][] {
  const lines: DemoWord[][] = [];
  const step = Math.max(1, maxWordsPerLine);
  for (let i = 0; i < words.length; i += step) {
    lines.push(words.slice(i, i + step));
  }
  return lines;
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
  if (timeSec >= timeline.card.endSec) {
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

  const subtitleLines = useMemo(
    () => groupSubtitleLines(timeline.words, style.subtitles.maxWordsPerLine),
    [timeline.words, style.subtitles.maxWordsPerLine],
  );

  const activeLine = useMemo(() => {
    for (const line of subtitleLines) {
      const start = line[0].startSec;
      const end = line[line.length - 1].endSec;
      if (timeSec >= start && timeSec <= end) return line;
    }
    return null;
  }, [subtitleLines, timeSec]);

  // Hook title state
  const showHook =
    style.hookTitle.enabled &&
    timeSec >= timeline.hook.startSec &&
    timeSec < timeline.hook.endSec;
  const hookLocalFrame = frame - Math.round(timeline.hook.startSec * fps);
  const hookAnim = computeEntryAnimation(style.hookTitle.entryAnimation, hookLocalFrame, fps);

  const hookWords = useMemo(() => {
    const tokens = timeline.hook.text.split(/\s+/).filter(Boolean);
    const accentSet = new Set(timeline.hook.accentWords.map(normalizeToken));
    let accented = 0;
    return tokens.map((word) => {
      const wantsAccent = accentSet.has(normalizeToken(word));
      const isAccent = wantsAccent && accented < style.hookTitle.accentMaxWords;
      if (isAccent) accented += 1;
      return { word, isAccent };
    });
  }, [timeline.hook.text, timeline.hook.accentWords, style.hookTitle.accentMaxWords]);

  const hookLeft =
    style.hookTitle.align === 'left'
      ? style.hookTitle.x
      : style.hookTitle.align === 'center'
        ? style.hookTitle.x - style.hookTitle.maxWidth / 2
        : style.hookTitle.x - style.hookTitle.maxWidth;

  // Proof card state
  const showCard = timeSec >= timeline.card.startSec && timeSec < timeline.card.endSec;
  const cardLocalFrame = frame - Math.round(timeline.card.startSec * fps);
  const cardAnim = computeEntryAnimation(style.cards.entryAnimation, cardLocalFrame, fps);

  const cardWidth = Math.min(sz.uiRightCutX - sz.xMin - 40, sz.xMax - sz.xMin - 80);
  const cardLeft = sz.xMin + Math.round((sz.uiRightCutX - sz.xMin - cardWidth) / 2);
  const cardTop = Math.max(sz.yMin + 60, Math.min(style.subtitles.y - 520, sz.yMin + 220));

  // Subtitle positioning inside safeZone (respecting UI right cut below uiRightCutY)
  const subRightLimit = style.subtitles.y >= sz.uiRightCutY ? sz.uiRightCutX : sz.xMax;
  const subRegionWidth = subRightLimit - sz.xMin;
  const subLeft = sz.xMin + Math.round((subRegionWidth - style.subtitles.maxWidth) / 2);
  const subLocalFrame = activeLine ? frame - Math.round(activeLine[0].startSec * fps) : 0;
  const subAnim = computeEntryAnimation(style.subtitles.entryAnimation, subLocalFrame, fps);

  const kickerFont = fontFor(style.cards.kickerFontId ?? style.subtitles.fontId);
  const bodyFont = fontFor(style.cards.bodyFontId ?? style.subtitles.fontId);
  const monoFont = fontFor(style.cards.monoFontId ?? style.hookTitle.fontId);
  const cardKickerColor = style.cards.secondaryAccentColor ?? style.cards.accentColor;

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
      {/* Sfondo studio sintetico + sagoma soggetto soggetti a jump-cut e punch-in */}
      <AbsoluteFill
        style={{
          transform: `scale(${cameraZoom})`,
          transformOrigin: '50% 44%',
          background: `radial-gradient(ellipse 85% 65% at 50% 38%, ${withAlpha(style.cards.accentColor, 0.16)} 0%, ${withAlpha(style.cards.textColor, 0.05)} 36%, ${bg} 78%)`,
        }}
      >
        {/* Luce di taglio laterale da studio derivata dai colori dello stile */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `linear-gradient(160deg, ${withAlpha(cardKickerColor, 0.14)} 0%, ${withAlpha(bg, 0)} 45%, ${withAlpha(bg, 0.72)} 100%)`,
          }}
        />
        {/* Sagoma mezzobusto sintetica per verificare framing e punch-in senza girato vero */}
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

      {/* Hook Title (0 – 2.5s) */}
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
              textShadow: style.hookTitle.shadow !== 'none' ? style.hookTitle.shadow : undefined,
              ...textStrokeStyle(style.hookTitle.strokePx, style.hookTitle.strokeColor),
            }}
          >
            {hookWords.map((item, idx) => (
              <span
                key={`${item.word}-${idx}`}
                style={{
                  color: item.isAccent ? style.hookTitle.accentColor : style.hookTitle.color,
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

      {/* Card di prova (3.5s – 4.9s) */}
      {showCard && (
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
            boxShadow: style.cards.shadow !== 'none' ? style.cards.shadow : undefined,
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
            {timeline.card.kicker}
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
            {timeline.card.metric}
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
            {timeline.card.title}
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
            {timeline.card.body}
          </div>
        </div>
      )}

      {/* Sottotitoli sincronizzati parola per parola */}
      {activeLine && (
        <div
          style={{
            position: 'absolute',
            left: subLeft,
            top: style.subtitles.y,
            width: style.subtitles.maxWidth,
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            alignItems: 'center',
            gap: `${Math.round(style.subtitles.fontSize * 0.26)}px`,
            opacity: subAnim.opacity,
            transform: `translateY(${subAnim.translateY}px) scale(${subAnim.scale})`,
          }}
        >
          {activeLine.map((w, idx) => {
            const isActive = timeSec >= w.startSec && timeSec < w.endSec;
            const hasBg = Boolean(isActive && style.subtitles.activeWordBg);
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
                  fontFamily: fontFor(style.subtitles.fontId),
                  fontSize: style.subtitles.fontSize,
                  fontWeight: style.subtitles.fontWeight,
                  letterSpacing: `${style.subtitles.letterSpacing}em`,
                  textTransform: style.subtitles.uppercase ? 'uppercase' : 'none',
                  lineHeight: 1.15,
                  color: isActive ? style.subtitles.activeWordColor : style.subtitles.color,
                  backgroundColor: hasBg ? style.subtitles.activeWordBg : undefined,
                  padding: hasBg
                    ? `${Math.round(style.subtitles.fontSize * 0.08)}px ${Math.round(style.subtitles.fontSize * 0.2)}px`
                    : undefined,
                  marginLeft: scaleMarginX || undefined,
                  marginRight: scaleMarginX || undefined,
                  borderRadius: hasBg ? Math.round(style.subtitles.fontSize * 0.18) : undefined,
                  transform: isActive ? `scale(${style.subtitles.activeWordScale})` : 'scale(1)',
                  textShadow: style.subtitles.shadow !== 'none' ? style.subtitles.shadow : undefined,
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
