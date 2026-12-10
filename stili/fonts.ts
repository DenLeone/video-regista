// Catalogo chiuso di 30 Google Fonts reali per il sistema modulare Stili (`stili/`).
// Solo TypeScript cancellabile (niente enum): importabile anche da Node con --experimental-strip-types.
import { cancelRender, continueRender, delayRender } from 'remotion';

export const FONT_CATEGORIES = ['condensed', 'sans', 'serif', 'mono', 'display'] as const;
export type FontCategory = (typeof FONT_CATEGORIES)[number];

export type FontWeight = 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;
export type FontSubset = 'latin' | 'latin-ext';

type FontCatalogItemBase = {
  readonly family: string;
  readonly category: FontCategory;
  readonly weights: readonly FontWeight[];
  readonly italicWeights: readonly FontWeight[];
  readonly subsets: readonly FontSubset[];
  readonly fallback: string;
};

const W_ALL: readonly FontWeight[] = [100, 200, 300, 400, 500, 600, 700, 800, 900];
const W_200_900: readonly FontWeight[] = [200, 300, 400, 500, 600, 700, 800, 900];
const W_300_900: readonly FontWeight[] = [300, 400, 500, 600, 700, 800, 900];
const W_400_900: readonly FontWeight[] = [400, 500, 600, 700, 800, 900];
const W_100_800: readonly FontWeight[] = [100, 200, 300, 400, 500, 600, 700, 800];
const W_200_800: readonly FontWeight[] = [200, 300, 400, 500, 600, 700, 800];
const W_400_800: readonly FontWeight[] = [400, 500, 600, 700, 800];
const W_100_700: readonly FontWeight[] = [100, 200, 300, 400, 500, 600, 700];
const W_200_700: readonly FontWeight[] = [200, 300, 400, 500, 600, 700];
const W_300_700: readonly FontWeight[] = [300, 400, 500, 600, 700];
const W_400_700: readonly FontWeight[] = [400, 500, 600, 700];
const W_400: readonly FontWeight[] = [400];
const W_NONE: readonly FontWeight[] = [];

const SUB_LATIN_EXT: readonly FontSubset[] = ['latin', 'latin-ext'];
const SUB_LATIN: readonly FontSubset[] = ['latin'];

export const FONT_CATALOG = {
  // ── Condensed (5) ──
  'sofia-sans-extra-condensed': {
    family: 'Sofia Sans Extra Condensed',
    category: 'condensed',
    weights: W_ALL,
    italicWeights: W_ALL,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  'bebas-neue': {
    family: 'Bebas Neue',
    category: 'condensed',
    weights: W_400,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  oswald: {
    family: 'Oswald',
    category: 'condensed',
    weights: W_200_700,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  'barlow-condensed': {
    family: 'Barlow Condensed',
    category: 'condensed',
    weights: W_ALL,
    italicWeights: W_ALL,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  'roboto-condensed': {
    family: 'Roboto Condensed',
    category: 'condensed',
    weights: W_ALL,
    italicWeights: W_ALL,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },

  // ── Sans (11) ──
  inter: {
    family: 'Inter',
    category: 'sans',
    weights: W_ALL,
    italicWeights: W_ALL,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  montserrat: {
    family: 'Montserrat',
    category: 'sans',
    weights: W_ALL,
    italicWeights: W_ALL,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  poppins: {
    family: 'Poppins',
    category: 'sans',
    weights: W_ALL,
    italicWeights: W_ALL,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  'space-grotesk': {
    family: 'Space Grotesk',
    category: 'sans',
    weights: W_300_700,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  'plus-jakarta-sans': {
    family: 'Plus Jakarta Sans',
    category: 'sans',
    weights: W_200_800,
    italicWeights: W_200_800,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  'dm-sans': {
    family: 'DM Sans',
    category: 'sans',
    weights: W_ALL,
    italicWeights: W_ALL,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  rubik: {
    family: 'Rubik',
    category: 'sans',
    weights: W_300_900,
    italicWeights: W_300_900,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  outfit: {
    family: 'Outfit',
    category: 'sans',
    weights: W_ALL,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  manrope: {
    family: 'Manrope',
    category: 'sans',
    weights: W_200_800,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  'work-sans': {
    family: 'Work Sans',
    category: 'sans',
    weights: W_ALL,
    italicWeights: W_ALL,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  'bricolage-grotesque': {
    family: 'Bricolage Grotesque',
    category: 'sans',
    weights: W_200_800,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },

  // ── Serif (4) ──
  'playfair-display': {
    family: 'Playfair Display',
    category: 'serif',
    weights: W_400_900,
    italicWeights: W_400_900,
    subsets: SUB_LATIN_EXT,
    fallback: 'Georgia, serif',
  },
  fraunces: {
    family: 'Fraunces',
    category: 'serif',
    weights: W_ALL,
    italicWeights: W_ALL,
    subsets: SUB_LATIN_EXT,
    fallback: 'Georgia, serif',
  },
  cinzel: {
    family: 'Cinzel',
    category: 'serif',
    weights: W_400_900,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'Georgia, serif',
  },
  'instrument-serif': {
    family: 'Instrument Serif',
    category: 'serif',
    weights: W_400,
    italicWeights: W_400,
    subsets: SUB_LATIN_EXT,
    fallback: 'Georgia, serif',
  },

  // ── Mono (3) ──
  'jetbrains-mono': {
    family: 'JetBrains Mono',
    category: 'mono',
    weights: W_100_800,
    italicWeights: W_100_800,
    subsets: SUB_LATIN_EXT,
    fallback: 'monospace',
  },
  'ibm-plex-mono': {
    family: 'IBM Plex Mono',
    category: 'mono',
    weights: W_100_700,
    italicWeights: W_100_700,
    subsets: SUB_LATIN_EXT,
    fallback: 'monospace',
  },
  'fira-code': {
    family: 'Fira Code',
    category: 'mono',
    weights: W_300_700,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'monospace',
  },

  // ── Display (7) ──
  anton: {
    family: 'Anton',
    category: 'display',
    weights: W_400,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  'archivo-black': {
    family: 'Archivo Black',
    category: 'display',
    weights: W_400,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  syne: {
    family: 'Syne',
    category: 'display',
    weights: W_400_800,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  bangers: {
    family: 'Bangers',
    category: 'display',
    weights: W_400,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
  'permanent-marker': {
    family: 'Permanent Marker',
    category: 'display',
    weights: W_400,
    italicWeights: W_NONE,
    subsets: SUB_LATIN,
    fallback: 'cursive, sans-serif',
  },
  caveat: {
    family: 'Caveat',
    category: 'display',
    weights: W_400_700,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'cursive, sans-serif',
  },
  unbounded: {
    family: 'Unbounded',
    category: 'display',
    weights: W_200_900,
    italicWeights: W_NONE,
    subsets: SUB_LATIN_EXT,
    fallback: 'sans-serif',
  },
} as const satisfies Record<string, FontCatalogItemBase>;

export type FontId = keyof typeof FONT_CATALOG;

export type FontCatalogEntry = FontCatalogItemBase & {
  readonly id: FontId;
};

export const FONT_IDS = Object.keys(FONT_CATALOG) as [FontId, ...FontId[]];

export function isFontId(value: string): value is FontId {
  return Object.prototype.hasOwnProperty.call(FONT_CATALOG, value);
}

export function getFontEntry(id: FontId): FontCatalogEntry {
  return { id, ...FONT_CATALOG[id] };
}

export function getSupportedWeights(id: FontId, style: 'normal' | 'italic' = 'normal'): readonly FontWeight[] {
  const entry = FONT_CATALOG[id];
  return style === 'italic' ? entry.italicWeights : entry.weights;
}

export function supportsWeight(id: FontId, weight: number, style: 'normal' | 'italic' = 'normal'): boolean {
  const weights = getSupportedWeights(id, style);
  return (weights as readonly number[]).includes(weight);
}

export function resolveFontWeight(id: FontId, requested: number, style: 'normal' | 'italic' = 'normal'): FontWeight {
  const weights = getSupportedWeights(id, style);
  const pool = weights.length > 0 ? weights : FONT_CATALOG[id].weights;
  let best = pool[0];
  let bestDiff = Math.abs(best - requested);
  for (const w of pool) {
    const diff = Math.abs(w - requested);
    if (diff < bestDiff) {
      best = w;
      bestDiff = diff;
    }
  }
  return best;
}

export function fontFamilyCss(id: FontId): string {
  const entry = FONT_CATALOG[id];
  return `'${entry.family}', ${entry.fallback}`;
}

type GoogleFontLoadResult = {
  fontFamily: string;
  waitUntilDone: () => Promise<void>;
};

type GoogleFontModule = {
  loadFont: (
    style?: 'normal' | 'italic',
    options?: {
      weights?: readonly string[];
      subsets?: readonly string[];
      ignoreTooManyRequestsWarning?: boolean;
    },
  ) => GoogleFontLoadResult;
};

// Import dinamici con letterali statici: Webpack (@remotion/bundler) include solo i chunk
// necessari e Node (--experimental-strip-types) non paga l'avvio di 30 moduli a import-time.
const GOOGLE_FONT_LOADERS: Record<FontId, () => Promise<GoogleFontModule>> = {
  'sofia-sans-extra-condensed': () => import('@remotion/google-fonts/SofiaSansExtraCondensed') as Promise<GoogleFontModule>,
  'bebas-neue': () => import('@remotion/google-fonts/BebasNeue') as Promise<GoogleFontModule>,
  oswald: () => import('@remotion/google-fonts/Oswald') as Promise<GoogleFontModule>,
  'barlow-condensed': () => import('@remotion/google-fonts/BarlowCondensed') as Promise<GoogleFontModule>,
  'roboto-condensed': () => import('@remotion/google-fonts/RobotoCondensed') as Promise<GoogleFontModule>,
  inter: () => import('@remotion/google-fonts/Inter') as Promise<GoogleFontModule>,
  montserrat: () => import('@remotion/google-fonts/Montserrat') as Promise<GoogleFontModule>,
  poppins: () => import('@remotion/google-fonts/Poppins') as Promise<GoogleFontModule>,
  'space-grotesk': () => import('@remotion/google-fonts/SpaceGrotesk') as Promise<GoogleFontModule>,
  'plus-jakarta-sans': () => import('@remotion/google-fonts/PlusJakartaSans') as Promise<GoogleFontModule>,
  'dm-sans': () => import('@remotion/google-fonts/DMSans') as Promise<GoogleFontModule>,
  rubik: () => import('@remotion/google-fonts/Rubik') as Promise<GoogleFontModule>,
  outfit: () => import('@remotion/google-fonts/Outfit') as Promise<GoogleFontModule>,
  manrope: () => import('@remotion/google-fonts/Manrope') as Promise<GoogleFontModule>,
  'work-sans': () => import('@remotion/google-fonts/WorkSans') as Promise<GoogleFontModule>,
  'bricolage-grotesque': () => import('@remotion/google-fonts/BricolageGrotesque') as Promise<GoogleFontModule>,
  'playfair-display': () => import('@remotion/google-fonts/PlayfairDisplay') as Promise<GoogleFontModule>,
  fraunces: () => import('@remotion/google-fonts/Fraunces') as Promise<GoogleFontModule>,
  cinzel: () => import('@remotion/google-fonts/Cinzel') as Promise<GoogleFontModule>,
  'instrument-serif': () => import('@remotion/google-fonts/InstrumentSerif') as Promise<GoogleFontModule>,
  'jetbrains-mono': () => import('@remotion/google-fonts/JetBrainsMono') as Promise<GoogleFontModule>,
  'ibm-plex-mono': () => import('@remotion/google-fonts/IBMPlexMono') as Promise<GoogleFontModule>,
  'fira-code': () => import('@remotion/google-fonts/FiraCode') as Promise<GoogleFontModule>,
  anton: () => import('@remotion/google-fonts/Anton') as Promise<GoogleFontModule>,
  'archivo-black': () => import('@remotion/google-fonts/ArchivoBlack') as Promise<GoogleFontModule>,
  syne: () => import('@remotion/google-fonts/Syne') as Promise<GoogleFontModule>,
  bangers: () => import('@remotion/google-fonts/Bangers') as Promise<GoogleFontModule>,
  'permanent-marker': () => import('@remotion/google-fonts/PermanentMarker') as Promise<GoogleFontModule>,
  caveat: () => import('@remotion/google-fonts/Caveat') as Promise<GoogleFontModule>,
  unbounded: () => import('@remotion/google-fonts/Unbounded') as Promise<GoogleFontModule>,
};

export type FontLoadRequest = {
  fontId: FontId;
  weights?: readonly number[];
  italic?: boolean;
};

export type RemotionFontHooks = {
  delayRender?: (label?: string) => number;
  continueRender?: (handle: number) => void;
  cancelRender?: (err: unknown) => void;
  loader?: (id: FontId) => Promise<GoogleFontModule>;
};

const resolvedCache = new Map<string, Partial<Record<FontId, string>>>();
const inflightCache = new Map<string, Promise<Partial<Record<FontId, string>>>>();

function normalizeRequests(requests: readonly FontLoadRequest[]): Array<{
  fontId: FontId;
  normalWeights: FontWeight[];
  italicWeights: FontWeight[];
}> {
  const merged = new Map<FontId, { normal: Set<FontWeight>; italic: Set<FontWeight> }>();
  for (const req of requests) {
    if (!isFontId(req.fontId)) {
      throw new Error(`FontId non nel catalogo chiuso: "${String(req.fontId)}"`);
    }
    let bucket = merged.get(req.fontId);
    if (!bucket) {
      bucket = { normal: new Set<FontWeight>(), italic: new Set<FontWeight>() };
      merged.set(req.fontId, bucket);
    }
    const wanted = req.weights && req.weights.length > 0 ? req.weights : [400];
    for (const w of wanted) {
      bucket.normal.add(resolveFontWeight(req.fontId, w, 'normal'));
      if (req.italic && FONT_CATALOG[req.fontId].italicWeights.length > 0) {
        bucket.italic.add(resolveFontWeight(req.fontId, w, 'italic'));
      }
    }
  }
  return Array.from(merged.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fontId, sets]) => ({
      fontId,
      normalWeights: Array.from(sets.normal).sort((a, b) => a - b),
      italicWeights: Array.from(sets.italic).sort((a, b) => a - b),
    }));
}

function cacheKey(norm: ReturnType<typeof normalizeRequests>): string {
  return norm
    .map((n) => `${n.fontId}:n[${n.normalWeights.join(',')}]:i[${n.italicWeights.join(',')}]`)
    .join('|');
}

// Helper Remotion: blocca il render con delayRender() finché ogni font richiesto
// non è scaricato e confermato in document.fonts (zero fallback silenziosi su Arial).
export function loadRemotionFonts(
  requests: readonly FontLoadRequest[],
  hooks: RemotionFontHooks = {},
): Promise<Partial<Record<FontId, string>>> {
  const normalized = normalizeRequests(requests);
  if (normalized.length === 0) return Promise.resolve({});

  const useCustomHooks = Boolean(hooks.delayRender || hooks.continueRender || hooks.cancelRender || hooks.loader);
  const key = cacheKey(normalized);

  if (!useCustomHooks) {
    const cached = resolvedCache.get(key);
    if (cached) return Promise.resolve(cached);
    const inflight = inflightCache.get(key);
    if (inflight) return inflight;
  }

  const startDelay = hooks.delayRender ?? delayRender;
  const finishDelay = hooks.continueRender ?? continueRender;
  const abortDelay = hooks.cancelRender ?? cancelRender;
  const resolveLoader = hooks.loader ?? ((id: FontId) => GOOGLE_FONT_LOADERS[id]());

  const label = `Caricamento font stili: ${normalized.map((n) => n.fontId).join(', ')}`;
  const handle = startDelay(label);

  const job = (async (): Promise<Partial<Record<FontId, string>>> => {
    try {
      const families: Partial<Record<FontId, string>> = {};
      const waitList: Promise<void>[] = [];

      await Promise.all(
        normalized.map(async (item) => {
          const entry = FONT_CATALOG[item.fontId];
          const mod = await resolveLoader(item.fontId);
          const subsets = [...entry.subsets];

          const normalRes = mod.loadFont('normal', {
            weights: item.normalWeights.map(String),
            subsets,
            ignoreTooManyRequestsWarning: true,
          });
          families[item.fontId] = normalRes.fontFamily;
          waitList.push(normalRes.waitUntilDone());

          if (item.italicWeights.length > 0) {
            const italicRes = mod.loadFont('italic', {
              weights: item.italicWeights.map(String),
              subsets,
              ignoreTooManyRequestsWarning: true,
            });
            waitList.push(italicRes.waitUntilDone());
          }
        }),
      );

      await Promise.all(waitList);

      // Conferma esplicita su Chromium FontFaceSet: impedisce il fallback silenzioso su Arial
      if (typeof document !== 'undefined' && document.fonts) {
        await document.fonts.ready;
        const checks: Promise<unknown>[] = [];
        for (const item of normalized) {
          const family = families[item.fontId] ?? FONT_CATALOG[item.fontId].family;
          for (const w of item.normalWeights) {
            const spec = `normal ${w} 48px "${family}"`;
            if (!document.fonts.check(spec)) checks.push(document.fonts.load(spec));
          }
          for (const w of item.italicWeights) {
            const spec = `italic ${w} 48px "${family}"`;
            if (!document.fonts.check(spec)) checks.push(document.fonts.load(spec));
          }
        }
        if (checks.length > 0) {
          await Promise.all(checks);
          await document.fonts.ready;
        }
      }

      if (!useCustomHooks) {
        resolvedCache.set(key, families);
        inflightCache.delete(key);
      }
      finishDelay(handle);
      return families;
    } catch (err) {
      if (!useCustomHooks) inflightCache.delete(key);
      abortDelay(err);
      throw err;
    }
  })();

  if (!useCustomHooks) inflightCache.set(key, job);
  return job;
}
