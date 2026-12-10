// Battuta in colonna (una parola per riga), condivisa da ParametricStyleRenderer e ParametricReelComposition.
// kinetic-stack: le parole si accumulano dall'alto, interlinea stretta (0.74–0.82), tracking -0.04em.
// word-pop per battuta: una parola sola, grande, centrata, nel colore d'accento.
import React from 'react';
import { measureText } from '@remotion/layout-utils';
import type { StylePack } from '../../stili/schema.ts';
import {
  resolveStackWordColor,
  resolveSubtitleTextTransform,
  stackBox,
  stackLineHeight,
  STACK_LETTER_SPACING_EM,
  type CueMode,
} from './parametricHelpers.ts';

type StackWord = { text: string; startSec: number; endSec: number; accent?: boolean; mode?: CueMode };
type WordAnim = { opacity: number; translateY: number; scale: number };

export const StackedCue: React.FC<{
  style: StylePack;
  /** Battuta intera (per l'altezza della pila e i colori). */
  cue: readonly StackWord[];
  /** Parole già entrate (prefisso della battuta). */
  visible: readonly StackWord[];
  fontFamily: string;
  textShadow?: string;
  strokeStyle: React.CSSProperties;
  animFor: (w: StackWord) => WordAnim;
}> = ({ style, cue, visible, fontFamily, textShadow, strokeStyle, animFor }) => {
  const sub = style.subtitles;
  const isWordPop = cue[0]?.mode === 'word-pop';
  const baseSize = isWordPop ? Math.round(sub.fontSize * Math.max(1.2, sub.activeWordScale)) : sub.fontSize;
  const textTransform = resolveSubtitleTextTransform(sub);
  const lineHeight = stackLineHeight(style);
  const measure = (text: string, size: number) =>
    measureText({
      text: textTransform === 'uppercase' ? text.toUpperCase() : text,
      fontFamily,
      fontSize: size,
      fontWeight: String(sub.fontWeight),
      letterSpacing: `${STACK_LETTER_SPACING_EM}em`,
      validateFontIsLoaded: false,
    }).width;
  const overshoot = 1 + sub.entryAnimation.overshoot;
  const firstBox = stackBox(style, cue.length, baseSize);
  const widest = Math.max(1, ...cue.map((w) => measure(w.text, baseSize) * overshoot + 4));
  const fontSize = widest > firstBox.width ? Math.floor((baseSize * firstBox.width) / widest) : baseSize;
  const box = fontSize === baseSize ? firstBox : stackBox(style, cue.length, fontSize);
  const align = sub.align ?? 'center';

  return (
    <div
      style={{
        position: 'absolute',
        left: box.left,
        top: box.top,
        width: box.width,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-start',
        alignItems: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center',
      }}
    >
      {visible.map((w, idx) => {
        const anim = animFor(w);
        return (
          <span
            key={`${w.text}-${idx}`}
            style={{
              display: 'block',
              fontFamily,
              fontSize,
              fontWeight: sub.fontWeight,
              letterSpacing: `${STACK_LETTER_SPACING_EM}em`,
              lineHeight,
              textTransform,
              whiteSpace: 'nowrap',
              color: resolveStackWordColor(sub, cue, idx),
              opacity: anim.opacity,
              transform: `translateY(${anim.translateY}px) scale(${anim.scale})`,
              textShadow,
              ...strokeStyle,
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};
