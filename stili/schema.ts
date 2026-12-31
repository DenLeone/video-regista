// Schema Zod blindato per il sistema modulare Stili (`stili/`).
// Supporta modalità "produzione" (vincoli tassativi zone.json) e "clone" (canvas 1080x1920 libero per replica 1:1).
// Solo TypeScript cancellabile: importabile sia da Remotion (Webpack) sia da Node (--experimental-strip-types).
import { z } from 'zod';
import { FONT_IDS, supportsWeight } from './fonts.ts';
import { EMPHASIS_MECHANICS, OPENING_MECHANICS, risolviRegole } from './regole.ts';

// Limiti tassativi da `zone.json` (verticale 1080×1920): in modalità "produzione" si possono solo stringere.
export const SAFE_ZONE_BOUNDS = {
  xMin: 60,
  xMax: 1020,
  yMin: 240,
  yMax: 1530,
  uiRightCutX: 920,
  uiRightCutY: 970,
} as const;

export const HEX_COLOR_RE = /^#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEMVER_RE = /^\d+\.\d+(?:\.\d+)?$/;
const SAFE_SHADOW_RE = /^(?:none|[0-9a-zA-Z#(),.\-+%\s]+)$/;

export const HexColorSchema = z
  .string()
  .regex(HEX_COLOR_RE, 'Colore hex non valido (atteso #RRGGBB o #RRGGBBAA)');

const SingleShadowSchema = z
  .string()
  .trim()
  .min(1)
  .max(320)
  .regex(SAFE_SHADOW_RE, 'Valore shadow CSS non valido');

export const ShadowSchema = z.union([
  SingleShadowSchema,
  z.array(SingleShadowSchema).min(1).max(6),
]);

export const FontIdSchema = z.enum(FONT_IDS);

export const FontWeightSchema = z
  .number()
  .int()
  .min(100)
  .max(900)
  .refine((w) => w % 100 === 0, 'fontWeight deve essere un multiplo di 100 (100–900)');

export const StyleModeSchema = z.enum(['clone', 'produzione']);
export type StyleMode = z.infer<typeof StyleModeSchema>;

export const SubtitleDisplayModeSchema = z.enum([
  'single-word',
  'highlight-line',
  'progressive-build',
  'active-pill',
  'kinetic-stack',
  'word-pop',
  // 16/12 (blackden-gerarchia-v1, opt-in): 3 livelli tipografici, parola gigante dietro la persona (stili/gerarchia.ts)
  'gerarchia-3',
  // 17/12 (blackden-tahrima-v1, opt-in): edit editoriale da podcast, beat visivi per frase (stili/tahrima.ts)
  'tahrima',
]);
export type SubtitleDisplayMode = z.infer<typeof SubtitleDisplayModeSchema>;

// 'settle' (11/12): leggibile e opaco dal fotogramma 0, si posa in SPRING_CRISP (14 px e 1,5%): il gancio di blackden-v1
// resta «già leggibile, senza animazione d'entrata» (Style Guide 2.2) ma non è una scritta morta
export const EntryAnimationTypeSchema = z.enum(['none', 'pop', 'slide-up', 'fade', 'expo-out', 'settle']);

export const EntryAnimationSchema = z
  .object({
    type: EntryAnimationTypeSchema,
    durationMs: z.number().min(0).max(2000),
    overshoot: z.number().min(0).max(0.5).default(0),
  })
  .strict();

export const BackgroundBoxSchema = z
  .object({
    color: HexColorSchema,
    paddingX: z.number().min(0).max(80),
    paddingY: z.number().min(0).max(80),
    radius: z.number().min(0).max(64),
  })
  .strict();

export const SafeZoneSchema = z
  .object({
    xMin: z.number().int().min(0).max(540),
    xMax: z.number().int().min(200).max(1080),
    yMin: z.number().int().min(0).max(1200),
    yMax: z.number().int().min(300).max(1920),
    uiRightCutX: z.number().int().min(200).max(1080),
    uiRightCutY: z.number().int().min(200).max(1920),
  })
  .strict()
  .superRefine((sz, ctx) => {
    if (sz.xMax - sz.xMin < 200) {
      ctx.addIssue({
        code: 'custom',
        path: ['xMax'],
        message: 'safeZone troppo stretta in larghezza (min 200 px)',
      });
    }
    if (sz.yMax - sz.yMin < 300) {
      ctx.addIssue({
        code: 'custom',
        path: ['yMax'],
        message: 'safeZone troppo bassa in altezza (min 300 px)',
      });
    }
    if (sz.uiRightCutX <= sz.xMin || sz.uiRightCutX > sz.xMax) {
      ctx.addIssue({
        code: 'custom',
        path: ['uiRightCutX'],
        message: 'uiRightCutX deve stare tra xMin e xMax',
      });
    }
    if (sz.uiRightCutY <= sz.yMin || sz.uiRightCutY > sz.yMax) {
      ctx.addIssue({
        code: 'custom',
        path: ['uiRightCutY'],
        message: 'uiRightCutY deve stare tra yMin e yMax',
      });
    }
  });

export const MetaSchema = z
  .object({
    id: z.string().min(2).max(64).regex(SLUG_RE, 'id deve essere uno slug lowercase (es. blackden-v1)'),
    nome: z.string().trim().min(1).max(80),
    versione: z.string().regex(SEMVER_RE, 'versione non valida (es. 1.0.0)'),
    descrizione: z.string().trim().min(1).max(400),
    creatoDa: z.enum(['manuale', 'clonato']),
    mode: StyleModeSchema.default('produzione'),
    unsupportedFeatures: z.array(z.string().trim().min(1)).default([]),
    fixture: z.boolean().default(false),
  })
  .strict();

export const CanvasSchema = z
  .object({
    width: z.literal(1080),
    height: z.literal(1920),
    fps: z.literal(30),
    backgroundColor: HexColorSchema.default('#141416'),
    safeZone: SafeZoneSchema,
  })
  .strict();

export const HookTitleSchema = z
  .object({
    enabled: z.boolean(),
    fontId: FontIdSchema,
    fontSize: z.number().min(28).max(240),
    fontWeight: FontWeightSchema,
    accentFontId: FontIdSchema.optional(),
    accentFontWeight: FontWeightSchema.optional(),
    accentItalic: z.boolean().optional(),
    uppercase: z.boolean(),
    letterSpacing: z.number().min(-0.15).max(0.4),
    lineHeight: z.number().min(0.8).max(2.0),
    x: z.number().min(0).max(1080),
    y: z.number().min(0).max(1920),
    maxWidth: z.number().min(160).max(1080),
    align: z.enum(['left', 'center', 'right']),
    color: HexColorSchema,
    accentColor: HexColorSchema,
    accentMaxWords: z.number().int().min(0).max(5).default(1),
    strokePx: z.number().min(0).max(24),
    strokeColor: HexColorSchema,
    shadow: ShadowSchema,
    backgroundBox: BackgroundBoxSchema.optional(),
    entryAnimation: EntryAnimationSchema,
  })
  .strict()
  .superRefine((h, ctx) => {
    if (!supportsWeight(h.fontId, h.fontWeight, 'normal')) {
      ctx.addIssue({
        code: 'custom',
        path: ['fontWeight'],
        message: `Peso ${h.fontWeight} non supportato dal font "${h.fontId}"`,
      });
    }
    const accentFont = h.accentFontId ?? h.fontId;
    if (h.accentFontWeight != null && !supportsWeight(accentFont, h.accentFontWeight, 'normal')) {
      ctx.addIssue({
        code: 'custom',
        path: ['accentFontWeight'],
        message: `Peso accento ${h.accentFontWeight} non supportato dal font "${accentFont}"`,
      });
    }
  });

export const SubtitleTextTransformSchema = z.enum(['none', 'uppercase', 'lowercase']);
export const TextAlignSchema = z.enum(['left', 'center', 'right']);

export const SubtitlesSchema = z
  .object({
    fontId: FontIdSchema,
    fontSize: z.number().min(24).max(220),
    fontWeight: FontWeightSchema,
    accentFontId: FontIdSchema.optional(),
    accentFontWeight: FontWeightSchema.optional(),
    accentItalic: z.boolean().optional(),
    displayMode: SubtitleDisplayModeSchema.default('highlight-line'),
    uppercase: z.boolean(),
    /** Se presente vince su `uppercase` (none | uppercase | lowercase). */
    textTransform: SubtitleTextTransformSchema.optional(),
    letterSpacing: z.number().min(-0.15).max(0.4),
    /** Interlinea delle righe impilate (kinetic-stack: fino a 0.72, anche sovrapposte). Assente = 1.15. */
    lineHeight: z.number().min(0.6).max(2.0).optional(),
    /** Allineamento del blocco sottotitoli. Assente = center. */
    align: TextAlignSchema.optional(),
    y: z.number().min(0).max(1920),
    maxWidth: z.number().min(200).max(1080),
    maxWordsPerLine: z.number().int().min(1).max(8),
    color: HexColorSchema,
    /** Colore delle parole marcate `accent` nella timeline (es. la parola chiave in azzurro). */
    accentColor: HexColorSchema.optional(),
    activeWordColor: HexColorSchema,
    activeWordBg: HexColorSchema.optional(),
    activeWordScale: z.number().min(1.0).max(1.25),
    strokePx: z.number().min(0).max(24),
    strokeColor: HexColorSchema,
    shadow: ShadowSchema,
    entryAnimation: EntryAnimationSchema,
    /** gerarchia-3: fusione delle parole giganti col fondo (stili/gerarchia.ts, FusioneModo). Assente = bianco/overlay alternati. */
    fusioneGiganti: z
      .object({
        sequenza: z.array(z.enum(['solido', 'overlay', 'softlight', 'exclusion', 'burn_scuro'])).min(1).max(8),
        /** assente = opacità di base di ogni modalità (exclusion 0,88). */
        opacita: z.number().min(0.2).max(1).optional(),
      })
      .strict()
      .optional(),
    /** tahrima: colori configurabili (accento caldo di base oro, rosso solo sui beat negativi). */
    tahrima: z.object({ accento: HexColorSchema.optional(), rosso: HexColorSchema.optional() }).strict().optional(),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (!supportsWeight(s.fontId, s.fontWeight, 'normal')) {
      ctx.addIssue({
        code: 'custom',
        path: ['fontWeight'],
        message: `Peso ${s.fontWeight} non supportato dal font "${s.fontId}"`,
      });
    }
    const accentFont = s.accentFontId ?? s.fontId;
    if (s.accentFontWeight != null && !supportsWeight(accentFont, s.accentFontWeight, 'normal')) {
      ctx.addIssue({
        code: 'custom',
        path: ['accentFontWeight'],
        message: `Peso accento ${s.accentFontWeight} non supportato dal font "${accentFont}"`,
      });
    }
  });

export const CardsSchema = z
  .object({
    /** false = il video non ha card: nessun renderer la disegna. Assente = true (retrocompatibile). */
    enabled: z.boolean().default(true),
    bgColor: HexColorSchema,
    textColor: HexColorSchema,
    accentColor: HexColorSchema,
    secondaryAccentColor: HexColorSchema.optional(),
    kickerFontId: FontIdSchema.optional(),
    kickerItalic: z.boolean().default(true),
    bodyFontId: FontIdSchema.optional(),
    monoFontId: FontIdSchema.optional(),
    borderPx: z.number().min(0).max(16),
    borderColor: HexColorSchema,
    borderRadius: z.number().min(0).max(64),
    rotationDeg: z.number().min(-15).max(15),
    paddingPx: z.number().int().min(8).max(96),
    shadow: ShadowSchema,
    entryAnimation: EntryAnimationSchema,
  })
  .strict();

export const MotionSchema = z
  .object({
    jumpCutZooms: z.tuple([z.number().min(1.0).max(1.35), z.number().min(1.0).max(1.35)]),
    punchInZoom: z.number().min(1.0).max(1.5),
    punchInEverySec: z.number().min(1).max(30),
    // 11/12 (Denis, dopo il Gate): avanzamento continuo 1,00 → pushInZoom su ogni clip parlata al posto dello zoom alternato
    // a ogni taglio; con pushInZoom il punch-in resta solo sull'enfasi (parole chiave, punchline) e non c'è la cadenza fissa
    pushInZoom: z.number().min(1.0).max(1.15).optional(),
    filmGrainOpacity: z.number().min(0).max(0.25),
  })
  .strict();

export const SfxProfileSchema = z
  .object({
    whooshOnCard: z.boolean(),
    popOnHook: z.boolean(),
    popOnActiveWord: z.boolean(),
    gainDb: z.number().min(-40).max(6),
    // 11/12 motore unico (src/motion/sfx.ts): un soffio sui punch-in (spento: Style Guide 5.5, niente suono a ogni taglio),
    // un click sui moduli callout/card-prodotto, un soffio sulle scene a tutto schermo
    onPunchIn: z.boolean().default(false),
    onModulo: z.boolean().default(true),
    onFullscreen: z.boolean().default(true),
  })
  .strict();

/** Regole di regia dello stile: decidono quali moduli esistono (titolo, card) e come apre ed enfatizza. */
export const RulesSchema = z
  .object({
    usesHookTitle: z.boolean(),
    usesCards: z.boolean(),
    openingMechanic: z.enum(OPENING_MECHANICS),
    emphasisMechanic: z.enum(EMPHASIS_MECHANICS),
    captionFlow: z
      .object({
        mode: SubtitleDisplayModeSchema,
        maxWordsPerCue: z.number().int().min(1).max(8),
        stackVertical: z.boolean(),
        allowModeSwitch: z.boolean(),
      })
      .strict()
      .optional(),
  })
  .strict();

/**
 * «Cinema Glow» (blackden-cinema-v1): blocco OPZIONALE e senza default (uno stile che non lo ha resta byte per byte com'era).
 * Attiva i mattoni di src/motion/: lockup editoriale in apertura, scramble e halation (glow).
 */
export const CinemaSchema = z
  .object({
    paletta: z.object({ bianco: HexColorSchema, rosso: HexColorSchema, grigio: HexColorSchema }).strict(),
    lockup: z
      .object({
        enabled: z.boolean(),
        /** le frasi del gancio cominciano nei primi N secondi (una che comincia dentro finisce intera). */
        finestraSec: z.number().min(2).max(10),
        leadFontId: FontIdSchema,
        leadFontWeight: FontWeightSchema,
        leadFontSize: z.number().min(24).max(160),
        heroFontId: FontIdSchema,
        heroFontWeight: FontWeightSchema,
        heroItalic: z.boolean(),
        /** corpo della parola hero in multipli del lead-in (~2,2). */
        heroScale: z.number().min(1.2).max(3.5),
        letterSpacing: z.number().min(-0.15).max(0.4),
      })
      .strict(),
    scramble: z
      .object({
        /** fotogrammi dello scramble (3–4, ~100–130 ms a 30 fps). */
        frames: z.number().int().min(3).max(4),
        /** quadratino bianco (2 fotogrammi) all'ingresso della prima frase dopo il gancio. */
        quadratino: z.boolean(),
      })
      .strict(),
    halation: z.object({ bianco: z.boolean(), rosso: z.boolean() }).strict(),
    /** gradiente scuro morbidissimo solo sul bordo inferiore, acceso mentre ci sono sottotitoli (leggibilità su scene chiare, niente box né contorni). */
    scrimInferiore: z
      .object({
        /** da dove parte (% dell'altezza, trasparente fino a lì). */
        inizioPct: z.number().min(40).max(95),
        /** opacità del nero sul bordo basso. */
        alfa: z.number().min(0.05).max(0.8),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((c, ctx) => {
    const peso = (path: (string | number)[], id: Parameters<typeof supportsWeight>[0], w: number, italic: boolean) => {
      if (!supportsWeight(id, w, italic ? 'italic' : 'normal')) {
        ctx.addIssue({ code: 'custom', path, message: `Peso ${w}${italic ? ' italic' : ''} non supportato dal font "${id}"` });
      }
    };
    peso(['lockup', 'leadFontWeight'], c.lockup.leadFontId, c.lockup.leadFontWeight, false);
    peso(['lockup', 'heroFontWeight'], c.lockup.heroFontId, c.lockup.heroFontWeight, c.lockup.heroItalic);
  });
export type Cinema = z.infer<typeof CinemaSchema>;

/** ✂️ Parlato (31/12, scripts/taglio-fine.mjs): bordi sul suono vero, esitazioni via, giunti cuciti al campione. Facoltativo: senza, il taglio di sempre */
export const ParlatoSchema = z.object({ fine: z.boolean(), pausaMax: z.number().min(0.2).max(0.6) }).strict();

/** 🎬 Regole editoriali (31/12, scripts/stili/eterno.mjs): grafiche solo con un ruolo, clip di un altro ferma quando parla Denis, sottotitoli mirati */
export const EditorialeSchema = z.object({
  grafiche: z.object({ alMinuto: z.number().min(0.5).max(12), secondiMin: z.number().min(2).max(10), battutaMin: z.number().min(1.5).max(6), grandeMin: z.number().min(6).max(13), secondiMax: z.number().min(6).max(15) }).strict(),
  sottotitoli: z.enum(['spenti', 'enfasi', 'tutti']),
  enfasiAlMinuto: z.number().min(0).max(20),
  bloccaRiferimento: z.boolean(),
}).strict();

export const StylePackSchema = z
  .object({
    meta: MetaSchema,
    canvas: CanvasSchema,
    hookTitle: HookTitleSchema,
    subtitles: SubtitlesSchema,
    cards: CardsSchema,
    motion: MotionSchema,
    sfxProfile: SfxProfileSchema,
    /** Facoltativo (retrocompatibile): senza, le regole si ricavano da hookTitle.enabled e cards.enabled. */
    rules: RulesSchema.optional(),
    /** Facoltativo (opt-in): mattoni «Cinema Glow». Senza, nessun comportamento cambia. */
    cinema: CinemaSchema.optional(),
    parlato: ParlatoSchema.optional(),
    editoriale: EditorialeSchema.optional(),
  })
  .strict()
  .superRefine((pack, ctx) => {
    const hookAttivo = risolviRegole(pack).usesHookTitle;
    const isProduction = pack.meta.mode === 'produzione';
    const sz = pack.canvas.safeZone;

    // In modalità "produzione" i vincoli di zone.json sono tassativi.
    // In modalità "clone" le coordinate possono coprire l'intero canvas 1080×1920 per replica 1:1.
    if (isProduction) {
      if (sz.xMin < SAFE_ZONE_BOUNDS.xMin) {
        ctx.addIssue({
          code: 'custom',
          path: ['canvas', 'safeZone', 'xMin'],
          message: `safeZone.xMin (${sz.xMin}) viola zone.json (min ${SAFE_ZONE_BOUNDS.xMin})`,
        });
      }
      if (sz.xMax > SAFE_ZONE_BOUNDS.xMax) {
        ctx.addIssue({
          code: 'custom',
          path: ['canvas', 'safeZone', 'xMax'],
          message: `safeZone.xMax (${sz.xMax}) viola zone.json (max ${SAFE_ZONE_BOUNDS.xMax})`,
        });
      }
      if (sz.yMin < SAFE_ZONE_BOUNDS.yMin) {
        ctx.addIssue({
          code: 'custom',
          path: ['canvas', 'safeZone', 'yMin'],
          message: `safeZone.yMin (${sz.yMin}) viola zone.json (min ${SAFE_ZONE_BOUNDS.yMin})`,
        });
      }
      if (sz.yMax > SAFE_ZONE_BOUNDS.yMax) {
        ctx.addIssue({
          code: 'custom',
          path: ['canvas', 'safeZone', 'yMax'],
          message: `safeZone.yMax (${sz.yMax}) viola zone.json (max ${SAFE_ZONE_BOUNDS.yMax})`,
        });
      }
      if (sz.uiRightCutX > SAFE_ZONE_BOUNDS.uiRightCutX) {
        ctx.addIssue({
          code: 'custom',
          path: ['canvas', 'safeZone', 'uiRightCutX'],
          message: `safeZone.uiRightCutX (${sz.uiRightCutX}) viola zone.json (max ${SAFE_ZONE_BOUNDS.uiRightCutX})`,
        });
      }
      if (sz.uiRightCutY > SAFE_ZONE_BOUNDS.uiRightCutY) {
        ctx.addIssue({
          code: 'custom',
          path: ['canvas', 'safeZone', 'uiRightCutY'],
          message: `safeZone.uiRightCutY (${sz.uiRightCutY}) viola zone.json (max ${SAFE_ZONE_BOUNDS.uiRightCutY})`,
        });
      }
      if (sz.xMax - sz.xMin < 300) {
        ctx.addIssue({
          code: 'custom',
          path: ['canvas', 'safeZone', 'xMax'],
          message: 'safeZone troppo stretta in produzione (min 300 px)',
        });
      }
      if (sz.yMax - sz.yMin < 400) {
        ctx.addIssue({
          code: 'custom',
          path: ['canvas', 'safeZone', 'yMax'],
          message: 'safeZone troppo bassa in produzione (min 400 px)',
        });
      }

      if (hookAttivo) {
        const h = pack.hookTitle;
        const rightLimit = h.y >= sz.uiRightCutY ? sz.uiRightCutX : sz.xMax;
        if (h.y < sz.yMin || h.y > sz.yMax) {
          ctx.addIssue({
            code: 'custom',
            path: ['hookTitle', 'y'],
            message: `hookTitle.y (${h.y}) fuori dalla safeZone [${sz.yMin}, ${sz.yMax}]`,
          });
        }
        const leftEdge = h.align === 'left' ? h.x : h.align === 'center' ? h.x - h.maxWidth / 2 : h.x - h.maxWidth;
        const rightEdge = h.align === 'left' ? h.x + h.maxWidth : h.align === 'center' ? h.x + h.maxWidth / 2 : h.x;
        if (leftEdge < sz.xMin || rightEdge > rightLimit) {
          ctx.addIssue({
            code: 'custom',
            path: ['hookTitle', 'x'],
            message: `hookTitle [${leftEdge}..${rightEdge}] esce dalla safeZone orizzontale [${sz.xMin}..${rightLimit}]`,
          });
        }
      }

      const sub = pack.subtitles;
      const subRightLimit = sottotitoliSottoTaglio(sub, sz) ? sz.uiRightCutX : sz.xMax;
      if (sub.y < sz.yMin || sub.y > sz.yMax) {
        ctx.addIssue({
          code: 'custom',
          path: ['subtitles', 'y'],
          message: `subtitles.y (${sub.y}) fuori dalla safeZone [${sz.yMin}, ${sz.yMax}]`,
        });
      }
      if (sub.maxWidth > subRightLimit - sz.xMin) {
        ctx.addIssue({
          code: 'custom',
          path: ['subtitles', 'maxWidth'],
          message: `subtitles.maxWidth (${sub.maxWidth}) supera la larghezza utile (${subRightLimit - sz.xMin} px)`,
        });
      }
    } else {
      // Modalità "clone": controllo base che resti sul canvas 1080×1920
      if (hookAttivo) {
        const h = pack.hookTitle;
        const leftEdge = h.align === 'left' ? h.x : h.align === 'center' ? h.x - h.maxWidth / 2 : h.x - h.maxWidth;
        const rightEdge = h.align === 'left' ? h.x + h.maxWidth : h.align === 'center' ? h.x + h.maxWidth / 2 : h.x;
        if (leftEdge < 0 || rightEdge > pack.canvas.width) {
          ctx.addIssue({
            code: 'custom',
            path: ['hookTitle', 'x'],
            message: `hookTitle [${leftEdge}..${rightEdge}] esce dal canvas [0..${pack.canvas.width}]`,
          });
        }
      }
    }
  });

export type EntryAnimation = z.infer<typeof EntryAnimationSchema>;
export type SafeZone = z.infer<typeof SafeZoneSchema>;
export type StylePack = z.infer<typeof StylePackSchema>;
export type StyleRulesInput = z.infer<typeof RulesSchema>;
export type StylePackInput = z.input<typeof StylePackSchema>;

// Vero se il blocco sottotitoli può scendere sotto uiRightCutY (tasti di Instagram a destra):
// decide il bordo basso, non solo `y` (il bordo alto). kinetic-stack cresce verso il basso.
export function sottotitoliSottoTaglio(
  sub: Pick<StylePack['subtitles'], 'y' | 'fontSize' | 'lineHeight' | 'displayMode'>,
  sz: Pick<SafeZone, 'uiRightCutY'>,
): boolean {
  if (sub.y >= sz.uiRightCutY || sub.displayMode === 'kinetic-stack') return true;
  return sub.y + sub.fontSize * (sub.lineHeight ?? 1.12) * 2 >= sz.uiRightCutY;
}

// Converte uno stile "clone" (coordinate libere) in "produzione" clampando tutto dentro zone.json.
export function adattaAZoneProduzione(style: StylePack): { style: StylePack; modifiche: string[] } {
  const next: StylePack = structuredClone(style);
  const modifiche: string[] = [];

  if (next.meta.mode !== 'produzione') {
    modifiche.push(`meta.mode: "${next.meta.mode}" -> "produzione"`);
    next.meta.mode = 'produzione';
  }

  const sz = next.canvas.safeZone;
  const clampField = (label: string, cur: number, min: number, max: number, apply: (v: number) => void) => {
    const clamped = Math.round(Math.max(min, Math.min(max, cur)));
    if (clamped !== cur) {
      apply(clamped);
      modifiche.push(`${label}: ${cur} -> ${clamped}`);
    }
  };

  clampField('canvas.safeZone.xMin', sz.xMin, SAFE_ZONE_BOUNDS.xMin, 400, (v) => { sz.xMin = v; });
  clampField('canvas.safeZone.xMax', sz.xMax, Math.max(sz.xMin + 300, 600), SAFE_ZONE_BOUNDS.xMax, (v) => { sz.xMax = v; });
  clampField('canvas.safeZone.yMin', sz.yMin, SAFE_ZONE_BOUNDS.yMin, 700, (v) => { sz.yMin = v; });
  clampField('canvas.safeZone.yMax', sz.yMax, Math.max(sz.yMin + 400, 900), SAFE_ZONE_BOUNDS.yMax, (v) => { sz.yMax = v; });
  clampField(
    'canvas.safeZone.uiRightCutX',
    sz.uiRightCutX,
    Math.min(sz.xMax, Math.max(sz.xMin + 200, 500)),
    Math.min(sz.xMax, SAFE_ZONE_BOUNDS.uiRightCutX),
    (v) => { sz.uiRightCutX = v; },
  );
  clampField(
    'canvas.safeZone.uiRightCutY',
    sz.uiRightCutY,
    Math.min(sz.yMax - 1, Math.max(sz.yMin + 100, 600)),
    Math.min(sz.yMax - 1, SAFE_ZONE_BOUNDS.uiRightCutY),
    (v) => { sz.uiRightCutY = v; },
  );

  // Adatta hookTitle dentro safeZone
  if (next.hookTitle.enabled) {
    const h = next.hookTitle;
    clampField('hookTitle.y', h.y, sz.yMin, sz.yMax, (v) => { h.y = v; });
    const rightLimit = h.y >= sz.uiRightCutY ? sz.uiRightCutX : sz.xMax;
    const availW = rightLimit - sz.xMin;
    clampField('hookTitle.maxWidth', h.maxWidth, 160, availW, (v) => { h.maxWidth = v; });

    if (h.align === 'left') {
      clampField('hookTitle.x', h.x, sz.xMin, rightLimit - h.maxWidth, (v) => { h.x = v; });
    } else if (h.align === 'center') {
      clampField(
        'hookTitle.x',
        h.x,
        Math.ceil(sz.xMin + h.maxWidth / 2),
        Math.floor(rightLimit - h.maxWidth / 2),
        (v) => { h.x = v; },
      );
    } else {
      clampField('hookTitle.x', h.x, sz.xMin + h.maxWidth, rightLimit, (v) => { h.x = v; });
    }
  }

  // Adatta subtitles dentro safeZone (rispettando uiRightCutX sotto uiRightCutY)
  const sub = next.subtitles;
  clampField('subtitles.y', sub.y, sz.yMin, sz.yMax, (v) => { sub.y = v; });
  const subRightLimit = sottotitoliSottoTaglio(sub, sz) ? sz.uiRightCutX : sz.xMax;
  clampField('subtitles.maxWidth', sub.maxWidth, 200, subRightLimit - sz.xMin, (v) => { sub.maxWidth = v; });

  return {
    style: StylePackSchema.parse(next),
    modifiche,
  };
}
