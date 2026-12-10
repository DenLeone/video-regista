// Helper puri condivisi tra ParametricStyleRenderer.tsx e i test Node (--experimental-strip-types).
import type { FontLoadRequest } from '../../stili/fonts.ts';
import type { StylePack } from '../../stili/schema.ts';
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
  if (displayMode === 'progressive-build') {
    return activeLine.filter((w) => timeSec >= w.startSec);
  }
  return [...activeLine];
}
