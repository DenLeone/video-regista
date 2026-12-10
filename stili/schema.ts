// Schema Zod blindato per il sistema modulare Stili (`stili/`).
// Solo TypeScript cancellabile: importabile sia da Remotion (Webpack) sia da Node (--experimental-strip-types).
import { z } from 'zod';
import { FONT_IDS, supportsWeight } from './fonts.ts';

// Limiti tassativi da `zone.json` (verticale 1080×1920): gli stili possono solo stringere, mai allargare.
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

export const ShadowSchema = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .regex(SAFE_SHADOW_RE, 'Valore shadow CSS non valido');

export const FontIdSchema = z.enum(FONT_IDS);

export const FontWeightSchema = z
  .number()
  .int()
  .min(100)
  .max(900)
  .refine((w) => w % 100 === 0, 'fontWeight deve essere un multiplo di 100 (100–900)');

export const EntryAnimationTypeSchema = z.enum(['none', 'pop', 'slide-up', 'fade', 'expo-out']);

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
    xMin: z.number().int().min(SAFE_ZONE_BOUNDS.xMin).max(400),
    xMax: z.number().int().min(600).max(SAFE_ZONE_BOUNDS.xMax),
    yMin: z.number().int().min(SAFE_ZONE_BOUNDS.yMin).max(700),
    yMax: z.number().int().min(900).max(SAFE_ZONE_BOUNDS.yMax),
    uiRightCutX: z.number().int().min(500).max(SAFE_ZONE_BOUNDS.uiRightCutX),
    uiRightCutY: z.number().int().min(600).max(SAFE_ZONE_BOUNDS.uiRightCutY),
  })
  .strict()
  .superRefine((sz, ctx) => {
    if (sz.xMax - sz.xMin < 300) {
      ctx.addIssue({
        code: 'custom',
        path: ['xMax'],
        message: 'safeZone troppo stretta in larghezza (min 300 px)',
      });
    }
    if (sz.yMax - sz.yMin < 400) {
      ctx.addIssue({
        code: 'custom',
        path: ['yMax'],
        message: 'safeZone troppo bassa in altezza (min 400 px)',
      });
    }
    if (sz.uiRightCutX <= sz.xMin || sz.uiRightCutX > sz.xMax) {
      ctx.addIssue({
        code: 'custom',
        path: ['uiRightCutX'],
        message: 'uiRightCutX deve stare tra xMin e xMax',
      });
    }
    if (sz.uiRightCutY <= sz.yMin || sz.uiRightCutY >= sz.yMax) {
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
    uppercase: z.boolean(),
    letterSpacing: z.number().min(-0.15).max(0.4),
    lineHeight: z.number().min(0.8).max(2.0),
    x: z.number().min(0).max(1080),
    y: z.number().min(0).max(1920),
    maxWidth: z.number().min(160).max(960),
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
  });

export const SubtitlesSchema = z
  .object({
    fontId: FontIdSchema,
    fontSize: z.number().min(24).max(140),
    fontWeight: FontWeightSchema,
    uppercase: z.boolean(),
    letterSpacing: z.number().min(-0.15).max(0.4),
    y: z.number().min(0).max(1920),
    maxWidth: z.number().min(200).max(960),
    maxWordsPerLine: z.number().int().min(1).max(8),
    color: HexColorSchema,
    activeWordColor: HexColorSchema,
    activeWordBg: HexColorSchema.optional(),
    activeWordScale: z.number().min(1.0).max(1.25),
    strokePx: z.number().min(0).max(24),
    strokeColor: HexColorSchema,
    shadow: ShadowSchema,
    entryAnimation: EntryAnimationSchema,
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
  });

export const CardsSchema = z
  .object({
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
    filmGrainOpacity: z.number().min(0).max(0.25),
  })
  .strict();

export const SfxProfileSchema = z
  .object({
    whooshOnCard: z.boolean(),
    popOnHook: z.boolean(),
    popOnActiveWord: z.boolean(),
    gainDb: z.number().min(-40).max(6),
  })
  .strict();

export const StylePackSchema = z
  .object({
    meta: MetaSchema,
    canvas: CanvasSchema,
    hookTitle: HookTitleSchema,
    subtitles: SubtitlesSchema,
    cards: CardsSchema,
    motion: MotionSchema,
    sfxProfile: SfxProfileSchema,
  })
  .strict()
  .superRefine((pack, ctx) => {
    const sz = pack.canvas.safeZone;

    // Controllo coordinate hookTitle rispetto alla safeZone
    if (pack.hookTitle.enabled) {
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

    // Controllo coordinate subtitles rispetto alla safeZone (incluso taglio UI destra sotto uiRightCutY)
    const sub = pack.subtitles;
    const subRightLimit = sub.y >= sz.uiRightCutY ? sz.uiRightCutX : sz.xMax;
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
  });

export type EntryAnimation = z.infer<typeof EntryAnimationSchema>;
export type SafeZone = z.infer<typeof SafeZoneSchema>;
export type StylePack = z.infer<typeof StylePackSchema>;
export type StylePackInput = z.input<typeof StylePackSchema>;
