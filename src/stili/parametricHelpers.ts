// Helper puri condivisi tra ParametricStyleRenderer.tsx e i test Node (--experimental-strip-types).
import type { FontLoadRequest } from '../../stili/fonts.ts';
import { risolviRegole, type StyleRules } from '../../stili/regole.ts';
import type { StylePack } from '../../stili/schema.ts';
import { eStopWord } from '../motion/lockup.ts';
import type { DemoWord } from './demoTimeline.ts';

export function formatShadow(shadow: string | readonly string[]): string | undefined {
  if (Array.isArray(shadow)) {
    const joined = shadow
      .map((s) => s.trim())
      .filter((s) => s && s !== 'none')
      .join(', ');
    return joined || undefined;
  }
  const s = String(shadow || '').trim();
  return !s || s === 'none' ? undefined : s;
}

export function collectStyleFontRequests(style: StylePack): FontLoadRequest[] {
  const reqs: FontLoadRequest[] = [
    {
      fontId: style.hookTitle.fontId,
      weights: [style.hookTitle.fontWeight],
      italic: Boolean(!style.hookTitle.accentFontId && style.hookTitle.accentItalic),
    },
    {
      fontId: style.subtitles.fontId,
      weights: [style.subtitles.fontWeight],
      italic: Boolean(!style.subtitles.accentFontId && style.subtitles.accentItalic),
    },
  ];
  if (style.hookTitle.accentFontId) {
    reqs.push({
      fontId: style.hookTitle.accentFontId,
      weights: [style.hookTitle.accentFontWeight ?? style.hookTitle.fontWeight],
      italic: Boolean(style.hookTitle.accentItalic),
    });
  } else if (style.hookTitle.accentFontWeight) {
    reqs.push({
      fontId: style.hookTitle.fontId,
      weights: [style.hookTitle.accentFontWeight],
      italic: Boolean(style.hookTitle.accentItalic),
    });
  }
  if (style.subtitles.accentFontId) {
    reqs.push({
      fontId: style.subtitles.accentFontId,
      weights: [style.subtitles.accentFontWeight ?? style.subtitles.fontWeight],
      italic: Boolean(style.subtitles.accentItalic),
    });
  } else if (style.subtitles.accentFontWeight) {
    reqs.push({
      fontId: style.subtitles.fontId,
      weights: [style.subtitles.accentFontWeight],
      italic: Boolean(style.subtitles.accentItalic),
    });
  }
  if (style.cards.enabled !== false && style.cards.kickerFontId) {
    reqs.push({
      fontId: style.cards.kickerFontId,
      weights: [400, 600],
      italic: style.cards.kickerItalic,
    });
  }
  if (style.cards.enabled !== false && style.cards.bodyFontId) {
    reqs.push({ fontId: style.cards.bodyFontId, weights: [400, 600, 700] });
  }
  if (style.cards.enabled !== false && style.cards.monoFontId) {
    reqs.push({ fontId: style.cards.monoFontId, weights: [400, 700] });
  }
  // blackden-cinema-v1 (opt-in): i corpi e gli italic dei mattoni «Cinema Glow» si caricano davvero, mai un fallback silenzioso
  // (senza Playfair italic 800 il browser inventerebbe un finto corsivo)
  const cn = style.cinema;
  if (cn) {
    if (cn.lockup.enabled) {
      reqs.push({ fontId: cn.lockup.leadFontId, weights: [cn.lockup.leadFontWeight] });
      reqs.push({ fontId: cn.lockup.heroFontId, weights: [cn.lockup.heroFontWeight], italic: cn.lockup.heroItalic });
    }
  }
  return reqs;
}

export function resolveVisibleSubtitleWords(
  activeLine: readonly DemoWord[] | null,
  displayMode: StylePack['subtitles']['displayMode'],
  timeSec: number,
): DemoWord[] {
  if (!activeLine || activeLine.length === 0) return [];
  if (displayMode === 'single-word') {
    const active = activeLine.find((w) => timeSec >= w.startSec && timeSec < w.endSec);
    if (active) return [active];
    const started = activeLine.filter((w) => timeSec >= w.startSec);
    return started.length > 0 ? [started[started.length - 1]] : [];
  }
  if (displayMode === 'progressive-build' || displayMode === 'kinetic-stack') {
    // kinetic-stack: le parole si accumulano una dopo l'altra e vanno a capo impilate.
    return activeLine.filter((w) => timeSec >= w.startSec);
  }
  if (displayMode === 'word-pop') {
    // 1–2 parole grandi: la coppia (a due a due nella riga) che contiene la parola attiva.
    let idx = activeLine.findIndex((w) => timeSec >= w.startSec && timeSec < w.endSec);
    if (idx < 0) {
      for (let i = activeLine.length - 1; i >= 0; i -= 1) {
        if (timeSec >= activeLine[i].startSec) {
          idx = i;
          break;
        }
      }
    }
    if (idx < 0) return [];
    const pairStart = idx - (idx % 2);
    return activeLine.slice(pairStart, pairStart + 2).filter((w) => timeSec >= w.startSec);
  }
  return [...activeLine];
}

/** Regole di regia effettive dello stile (`style.rules`, o ricavate dai campi per gli stili vecchi). */
export function styleRules(style: StylePack): StyleRules {
  return risolviRegole(style);
}

/** La card si disegna solo se le regole dello stile la usano (`rules.usesCards` e `cards.enabled`). */
export function cardsEnabled(style: StylePack): boolean {
  return risolviRegole(style).usesCards;
}

/** Il titolo d'apertura si disegna solo se le regole dello stile lo usano (`rules.usesHookTitle` e `hookTitle.enabled`). */
export function hookEnabled(style: StylePack): boolean {
  return risolviRegole(style).usesHookTitle;
}

/** Modo per battuta: una parola può chiedere `kinetic-stack` o `word-pop` anche se lo stile ha un altro modo. */
export type CueMode = 'kinetic-stack' | 'word-pop';

type CueWord = { readonly text: string; readonly startSec: number; readonly endSec: number; readonly mode?: CueMode };

/** Parola che chiude una frase (punto, esclamativo, interrogativo, puntini), anche seguita da virgolette o parentesi. */
export const FINE_FRASE = /[.!?…]["'’”»)\]]*$/;

/**
 * Raggruppa le parole in battute. Stacca quando: la battuta è piena, la pausa supera `pauseSec`, cambia il
 * modo della parola. Una parola `word-pop` è sempre una battuta da sola. Senza `mode` sulle parole il risultato
 * è quello di prima (blocchi da `maxWordsPerLine`, più la pausa se data).
 */
export function groupSubtitleCues<W extends CueWord>(
  words: readonly W[],
  style: StylePack,
  pauseSec: number | null = null,
): W[][] {
  const rules = risolviRegole(style);
  const lineStep = Math.max(1, style.subtitles.maxWordsPerLine);
  const stackStep = Math.max(1, rules.captionFlow.maxWordsPerCue);
  const cues: W[][] = [];
  let current: W[] = [];
  for (const w of words) {
    const prev = current[current.length - 1];
    const mode = w.mode ?? null;
    const limit = mode === 'word-pop' ? 1 : mode === 'kinetic-stack' ? stackStep : lineStep;
    const stacca =
      current.length >= limit ||
      (prev !== undefined && (prev.mode ?? null) !== mode) ||
      (prev !== undefined && prev.mode === 'word-pop') ||
      // blackden-cinema-v1 (opt-in): dopo . ! ? … si chiude SEMPRE la riga: una frase nuova non parte mai in coda alla precedente
      (style.cinema !== undefined && prev !== undefined && FINE_FRASE.test(prev.text)) ||
      (prev !== undefined && pauseSec !== null && w.startSec - prev.endSec > pauseSec);
    if (stacca && current.length > 0) {
      cues.push(current);
      current = [];
    }
    current.push(w);
  }
  if (current.length > 0) cues.push(current);
  // blackden-cinema-v1 (opt-in): una riga non finisce con un articolo, una congiunzione o un ausiliare («euro e»): quella parola
  // passa all'inizio della riga dopo (se la pausa fra le due è breve). Gli altri stili non entrano mai qui.
  if (style.cinema) {
    for (let i = 0; i < cues.length - 1; i += 1) {
      const cue = cues[i];
      const next = cues[i + 1];
      while (cue.length > 1 && eStopWord(cue[cue.length - 1].text) && !FINE_FRASE.test(cue[cue.length - 1].text) && !/[,;:]$/.test(cue[cue.length - 1].text) && (pauseSec === null || next[0].startSec - cue[cue.length - 1].endSec <= pauseSec) && (cue[0].mode ?? null) === (next[0].mode ?? null)) {
        next.unshift(cue.pop() as W);
      }
    }
  }
  return cues;
}

/** Modo effettivo della battuta: quello delle sue parole, se no il modo dello stile. */
export function cueDisplayMode(
  cue: readonly CueWord[] | null,
  displayMode: NonNullable<StylePack['subtitles']['displayMode']>,
): NonNullable<StylePack['subtitles']['displayMode']> {
  return cue?.[0]?.mode ?? displayMode;
}

/** true = la battuta va disegnata in colonna (una parola per riga): kinetic-stack verticale o word-pop per battuta. */
export function cueIsStacked(cue: readonly CueWord[] | null, style: StylePack): boolean {
  if (!cue || cue.length === 0) return false;
  if (cue[0].mode === 'word-pop') return true;
  const mode = cueDisplayMode(cue, risolviRegole(style).captionFlow.mode);
  return mode === 'kinetic-stack' && risolviRegole(style).captionFlow.stackVertical;
}

/** Interlinea della pila kinetic: stretta, sempre tra 0.74 e 0.82. */
export const STACK_LETTER_SPACING_EM = -0.04;
export function stackLineHeight(style: StylePack): number {
  const lh = style.subtitles.lineHeight ?? 0.78;
  return Math.min(0.82, Math.max(0.74, lh));
}

/**
 * Riquadro della pila: centrata in orizzontale sul canvas, centro verticale tra y 850 e 1050 (da `subtitles.y`).
 * In produzione resta nelle zone: dentro yMin–yMax e, se scende sotto il taglio dei tasti, larga al massimo
 * fino a `uiRightCutX` (simmetrica attorno al centro).
 */
export function stackBox(
  style: StylePack,
  rows: number,
  fontSize: number,
): { left: number; top: number; width: number; centerY: number } {
  const sz = style.canvas.safeZone;
  const isClone = style.meta.mode === 'clone';
  const height = rows * fontSize * stackLineHeight(style);
  let centerY = Math.min(1050, Math.max(850, style.subtitles.y));
  if (!isClone) {
    const minC = sz.yMin + height / 2;
    const maxC = sz.yMax - height / 2;
    centerY = minC <= maxC ? Math.min(maxC, Math.max(minC, centerY)) : (sz.yMin + sz.yMax) / 2;
  }
  const centerX = isClone ? style.canvas.width / 2 : (sz.xMin + sz.xMax) / 2;
  let half = Math.min(style.subtitles.maxWidth / 2, centerX - (isClone ? 0 : sz.xMin));
  if (!isClone) {
    half = Math.min(half, sz.xMax - centerX);
    if (centerY + height / 2 > sz.uiRightCutY) half = Math.min(half, sz.uiRightCutX - centerX);
  }
  half = Math.max(1, Math.floor(half));
  return { left: Math.round(centerX - half), top: Math.round(centerY - height / 2), width: half * 2, centerY };
}

/**
 * Colore di una parola nella pila: la parola enfatica (accent) prende l'accento; se la battuta non ne ha,
 * solo l'ultima parola della battuta prende il colore secondario. Le altre restano nel colore base.
 * In word-pop (una parola) la parola è sempre nel colore d'accento.
 */
export function resolveStackWordColor(
  subtitles: StylePack['subtitles'],
  cue: readonly { accent?: boolean; mode?: CueMode }[],
  index: number,
): string {
  const word = cue[index];
  const accent = subtitles.accentColor ?? subtitles.activeWordColor;
  if (word.mode === 'word-pop') return accent;
  if (word.accent) return accent;
  const cueHasAccent = cue.some((w) => w.accent);
  if (!cueHasAccent && index === cue.length - 1) return subtitles.activeWordColor;
  return subtitles.color;
}

/** `textTransform` vince su `uppercase` (retrocompatibile: senza textTransform decide uppercase). */
export function resolveSubtitleTextTransform(
  subtitles: StylePack['subtitles'],
): 'none' | 'uppercase' | 'lowercase' {
  return subtitles.textTransform ?? (subtitles.uppercase ? 'uppercase' : 'none');
}

/** Nei modi kinetic-stack e word-pop ogni parola entra con la sua animazione (pop parola per parola). */
export function subtitleAnimatesPerWord(displayMode: StylePack['subtitles']['displayMode']): boolean {
  return displayMode === 'kinetic-stack' || displayMode === 'word-pop';
}

/** Colore di una parola: accento della timeline > parola attiva > colore base. */
export function resolveSubtitleWordColor(
  subtitles: StylePack['subtitles'],
  word: { accent?: boolean },
  isActive: boolean,
): string {
  if (word.accent && subtitles.accentColor) return subtitles.accentColor;
  return isActive ? subtitles.activeWordColor : subtitles.color;
}
