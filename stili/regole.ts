// Regole di regia di uno stile (`style.rules`): ogni stile decide da sé se ha titolo, card, come apre
// e come mette l'enfasi. Modulo puro (niente zod): lo usano schema, renderer Remotion e adatta-regia.

// 'editorial-lockup' (blackden-cinema-v1, opt-in): le frasi del gancio si incastrano in un lockup a più righe (src/motion/lockup.ts)
export const OPENING_MECHANICS = ['hook-title', 'kinetic-stack', 'word-pop', 'subtitles-only', 'clean-video', 'editorial-lockup'] as const;
export const EMPHASIS_MECHANICS = ['card', 'word-pop', 'color-accent', 'none'] as const;
export const CAPTION_FLOW_MODES = [
  'single-word',
  'highlight-line',
  'progressive-build',
  'active-pill',
  'kinetic-stack',
  'word-pop',
  'gerarchia-3',
  'tahrima',
] as const;

export type OpeningMechanic = (typeof OPENING_MECHANICS)[number];
export type EmphasisMechanic = (typeof EMPHASIS_MECHANICS)[number];
export type CaptionFlowMode = (typeof CAPTION_FLOW_MODES)[number];

export type CaptionFlow = {
  /** Modo dei sottotitoli dopo l'apertura. */
  mode: CaptionFlowMode;
  /** Quante parole al massimo per battuta (in kinetic-stack: quante righe nella pila). */
  maxWordsPerCue: number;
  /** true = una parola per riga (pila verticale). */
  stackVertical: boolean;
  /** true = l'apertura (kinetic-stack) può passare a un altro modo (word-pop) dopo le prime battute. */
  allowModeSwitch: boolean;
};

export type StyleRules = {
  usesHookTitle: boolean;
  usesCards: boolean;
  openingMechanic: OpeningMechanic;
  emphasisMechanic: EmphasisMechanic;
  captionFlow: CaptionFlow;
};

/** La parte di StylePack che serve per risolvere le regole (tipo strutturale: niente import da schema.ts). */
type StileConRegole = {
  hookTitle: { enabled: boolean };
  subtitles: { displayMode?: CaptionFlowMode; maxWordsPerLine: number };
  cards: { enabled?: boolean };
  rules?: Partial<Omit<StyleRules, 'captionFlow'>> & { captionFlow?: Partial<CaptionFlow> };
};

/**
 * Regole effettive di uno stile. Senza `rules` (stili vecchi) le ricava dai campi esistenti, così
 * il comportamento resta identico; con `rules` vince lui, ma un layer spento (`enabled: false`) resta spento.
 */
export function risolviRegole(style: StileConRegole): StyleRules {
  const r = style.rules ?? {};
  const displayMode = style.subtitles.displayMode ?? 'highlight-line';
  const usesHookTitle = (r.usesHookTitle ?? true) && style.hookTitle.enabled === true;
  const usesCards = (r.usesCards ?? true) && style.cards.enabled !== false;
  const openingDefault: OpeningMechanic = usesHookTitle
    ? 'hook-title'
    : displayMode === 'kinetic-stack' || displayMode === 'word-pop'
      ? displayMode
      : 'subtitles-only';
  let openingMechanic = r.openingMechanic ?? openingDefault;
  // Niente titolo = l'apertura non può essere un titolo.
  if (!usesHookTitle && openingMechanic === 'hook-title') openingMechanic = openingDefault;
  let emphasisMechanic = r.emphasisMechanic ?? (usesCards ? 'card' : 'none');
  if (!usesCards && emphasisMechanic === 'card') emphasisMechanic = 'color-accent';
  const cf = r.captionFlow ?? {};
  const mode = cf.mode ?? displayMode;
  return {
    usesHookTitle,
    usesCards,
    openingMechanic,
    emphasisMechanic,
    captionFlow: {
      mode,
      maxWordsPerCue: cf.maxWordsPerCue ?? style.subtitles.maxWordsPerLine,
      stackVertical: cf.stackVertical ?? (mode === 'kinetic-stack' || openingMechanic === 'kinetic-stack'),
      allowModeSwitch: cf.allowModeSwitch ?? false,
    },
  };
}
