// Fase 3 Clonatore di Stili — Analisi iniziale video+audio con 1 sola chiamata Gemini.
// Riceve il video normalizzato 1080x1920 (max 30s) + i numeri reali di autopsia.json + il catalogo FontId.
// Restituisce testi reali (overrideTesti, titolo e card solo se esistono), tipografia, ancore temporali (anchorSec),
// motionAndFeel e unsupportedFeatures.
// Repo pubblico: mai loggare chiavi API o contenuti sensibili.
import fs from 'node:fs';
import { z } from 'zod';
import { FONT_IDS } from '../../stili/fonts.ts';
import {
  EntryAnimationTypeSchema,
  SubtitleDisplayModeSchema,
} from '../../stili/schema.ts';
import { EMPHASIS_MECHANICS, OPENING_MECHANICS } from '../../stili/regole.ts';
import { estraiJsonDaTesto, registraTentativo } from '../lib/nvidia-nim.mjs';

const DEFAULT_GEMINI_BASE = 'https://generativelanguage.googleapis.com';
const DEFAULT_GEMINI_MODELS = [
  'gemini-flash-latest',
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
];
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const HexSchema = z.string().regex(/^#[0-9A-F]{6}$/);

export const LAYOUT_TYPES = ['kinetic-stack', 'word-pop', 'sottotitoli-classici', 'editoriale-card'];

// I segmenti d'esempio servono solo alla finestra del clone (0–6 s).
export const FINESTRA_SEGMENTI_SEC = 6.0;
// Il testo che compare nei primi 2 s: se è il parlato animato, non è un titolo.
const APERTURA_SEC = 2.0;
export const SEGMENT_MODES = ['kinetic-stack', 'word-pop'];
// Quanti gruppi di testo al massimo nei 6 s (prima erano 5 e il modello si fermava a 1,6 s).
export const MAX_SEGMENTI = 12;

const SampleSegmentSchema = z.object({
  words: z.array(z.string().trim().min(1).max(32)).min(1).max(16),
  accentWords: z.array(z.string().trim().min(1).max(32)).max(6).default([]),
  startSec: z.number().min(0).max(FINESTRA_SEGMENTI_SEC).nullable().default(null),
  endSec: z.number().min(0).max(FINESTRA_SEGMENTI_SEC).nullable().default(null),
  segmentMode: z.enum(SEGMENT_MODES).nullable().default(null),
});

export const GeminiAnalysisSchema = z.object({
  overrideTesti: z.object({
    /** false = il video non ha un titolo hook: hookText è null e il clone non ne inventa uno. */
    hasHookTitle: z.boolean(),
    hookText: z.string().trim().min(1).max(120).nullable(),
    hookAccentWord: z.string().trim().max(40).default(''),
    subtitleWords: z.array(z.string().trim().min(1).max(32)).min(3).max(20),
    activeWordIndex: z.number().int().min(0).max(19),
    /** false = il video non ha card/inserti grafici: cardTitle e cardBody sono null. */
    hasCard: z.boolean(),
    cardTitle: z.string().trim().min(1).max(90).nullable(),
    cardBody: z.string().trim().min(1).max(220).nullable(),
    /** TUTTI i gruppi di testo veri tra 0 e 6 s, in ordine, con le parole evidenziate (colore d'accento). */
    sampleSegments: z.array(SampleSegmentSchema).max(MAX_SEGMENTI).default([]),
  }),
  /** Le meccaniche di regia viste nel video (diventano style.rules del clone). */
  meccaniche: z.object({
    openingMechanic: z.enum(OPENING_MECHANICS),
    emphasisMechanic: z.enum(EMPHASIS_MECHANICS),
  }),
  tipografia: z.object({
    layoutType: z.enum(LAYOUT_TYPES),
    fontFamilyGuess: z.string().trim().max(60).default(''),
    /** FontId del catalogo più vicino a fontFamilyGuess (null se nessuno somiglia). */
    fontId: z.enum(FONT_IDS).nullable().default(null),
    fontWeight: z.number().int().min(100).max(900),
    uppercase: z.boolean(),
    lineHeightFeel: z.enum(['overlapping', 'tight', 'normal']),
    primaryTextColor: HexSchema.nullable().default(null),
    secondaryAccentColor: HexSchema.nullable().default(null),
    textPositionYPercent: z.number().min(0).max(100).nullable().default(null),
    alignment: z.enum(['left', 'center', 'right']),
  }),
  anchorSec: z.object({
    hookSec: z.number().min(0).max(30).nullable().default(null),
    subSec: z.number().min(0).max(30).nullable().default(null),
    cardSec: z.number().min(0).max(30).nullable().default(null),
  }),
  motionAndFeel: z.object({
    displayMode: SubtitleDisplayModeSchema.default('highlight-line'),
    entryAnimationType: EntryAnimationTypeSchema.default('pop'),
    entryDurationMs: z.number().min(0).max(1500).default(200),
    jumpCutZooms: z.tuple([z.number().min(1.0).max(1.35), z.number().min(1.0).max(1.35)]),
    punchInZoom: z.number().min(1.0).max(1.5),
    punchInEverySec: z.number().min(1).max(30),
    filmGrainOpacity: z.number().min(0).max(0.25),
    sfxProfile: z.object({
      whooshOnCard: z.boolean(),
      popOnHook: z.boolean(),
      popOnActiveWord: z.boolean(),
      gainDb: z.number().min(-40).max(6),
    }),
  }),
  unsupportedFeatures: z.array(z.string().trim().min(1)).default([]),
});

function clamp(n, min, max, fallback) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function pickEnum(val, allowed, fallback) {
  const s = String(val || '').trim();
  return allowed.includes(s) ? s : fallback;
}

/** Testo facoltativo: stringa pulita o null (mai un testo inventato al posto di uno assente). */
function testoONull(val, max) {
  if (val === null || val === undefined) return null;
  const t = String(val).trim().slice(0, max);
  return t ? t : null;
}

function hexONull(val) {
  const t = String(val || '').trim().toUpperCase();
  if (/^#[0-9A-F]{6}$/.test(t)) return t;
  if (/^#[0-9A-F]{3}$/.test(t)) return `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}`;
  return null;
}

function booleanoONull(val) {
  if (typeof val === 'boolean') return val;
  if (val === 'true') return true;
  if (val === 'false') return false;
  return null;
}

/** «Montserrat ExtraBold» → 'montserrat'; «Bebas Neue» → 'bebas-neue'. null se nessun FontId somiglia. */
export function fontIdDaNome(nome) {
  const slug = String(nome || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) return null;
  if (FONT_IDS.includes(slug)) return slug;
  // Il nome più lungo del catalogo contenuto nel testo vince («proxima/montserrat bold» → montserrat).
  const trovati = FONT_IDS.filter((id) => slug.includes(id)).sort((a, b) => b.length - a.length);
  return trovati[0] ?? null;
}

const LAYOUT_TO_DISPLAY_MODE = {
  'kinetic-stack': 'kinetic-stack',
  'word-pop': 'word-pop',
};

const tokenTesto = (t) =>
  String(t || '')
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);

/** true se almeno metà delle parole del «titolo» sono parole dette e animate nei primi 2 s. */
export function titoloEParlato(hookText, segmentiApertura) {
  const titolo = tokenTesto(hookText);
  if (!titolo.length || !segmentiApertura.length) return false;
  const parlato = new Set(segmentiApertura.flatMap((seg) => seg.words.flatMap(tokenTesto)));
  return titolo.filter((w) => parlato.has(w)).length / titolo.length >= 0.5;
}

export function normalizzaAnalisiGemini(raw, autopsia = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const ov = src.overrideTesti && typeof src.overrideTesti === 'object' ? src.overrideTesti : {};
  const tp = src.tipografia && typeof src.tipografia === 'object' ? src.tipografia : src;
  const anc = src.anchorSec && typeof src.anchorSec === 'object' ? src.anchorSec : {};
  const mf = src.motionAndFeel && typeof src.motionAndFeel === 'object' ? src.motionAndFeel : {};
  const sfx = mf.sfxProfile && typeof mf.sfxProfile === 'object' ? mf.sfxProfile : {};

  const dur = Number(autopsia?.video?.durationSec) || 30;
  const optSec = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? Number(clamp(n, 0, Math.min(30, dur), 0).toFixed(3)) : null;
  };

  const pulisciParole = (arr, maxLen) =>
    Array.isArray(arr)
      ? arr.map((w) => String(w || '').trim().slice(0, 32)).filter(Boolean).slice(0, maxLen)
      : [];

  const rawSegments = Array.isArray(ov.sampleSegments ?? src.sampleSegments)
    ? (ov.sampleSegments ?? src.sampleSegments)
    : [];
  const sampleSegments = rawSegments
    .map((seg) => {
      const s = seg && typeof seg === 'object' ? seg : {};
      const words = pulisciParole(
        Array.isArray(s.words) ? s.words : String(s.text || '').split(/\s+/),
        16,
      );
      const startSec = optSec(s.startSec);
      let endSec = optSec(s.endSec);
      if (startSec !== null && endSec !== null && endSec <= startSec) endSec = null;
      return {
        words,
        accentWords: pulisciParole(s.accentWords, 6),
        startSec,
        endSec: endSec === null ? null : Math.min(FINESTRA_SEGMENTI_SEC, endSec),
        segmentMode: pickEnum(s.segmentMode ?? s.mode, SEGMENT_MODES, null),
      };
    })
    // Solo la finestra 0–6 s del clone.
    .filter((seg) => seg.words.length > 0 && (seg.startSec === null || seg.startSec < FINESTRA_SEGMENTI_SEC))
    .slice(0, MAX_SEGMENTI);

  const rawWords = pulisciParole(ov.subtitleWords, 16);
  const dalleFrasi = sampleSegments.flatMap((seg) => seg.words).slice(0, 16);
  const subtitleWords =
    rawWords.length >= 3
      ? rawWords
      : dalleFrasi.length >= 3
        ? dalleFrasi
        : ['Cambiando', 'solo', 'questo', 'stile', 'cambia', 'tutto', 'il', 'video'];

  const activeWordIndex = Math.max(
    0,
    Math.min(subtitleWords.length - 1, Math.round(Number(ov.activeWordIndex) || 1)),
  );

  // Titolo e card: senza testo vero non esistono (mai più «Prova visiva» o titoli inventati).
  const hookText = testoONull(ov.hookText, 120);
  let hasHookTitle = (booleanoONull(ov.hasHookTitle ?? src.hasHookTitle) ?? Boolean(hookText)) && Boolean(hookText);
  const cardTitle = testoONull(ov.cardTitle, 90);
  const cardBody = testoONull(ov.cardBody, 220);
  const hasCard = (booleanoONull(ov.hasCard ?? src.hasCard) ?? Boolean(cardTitle)) && Boolean(cardTitle);
  const layoutType = pickEnum(tp.layoutType, LAYOUT_TYPES, 'sottotitoli-classici');

  // Meccaniche di regia: apertura ed enfasi.
  const mec = src.meccaniche && typeof src.meccaniche === 'object' ? src.meccaniche : {};
  const layoutMode = SEGMENT_MODES.includes(layoutType) ? layoutType : null;
  let openingMechanic = pickEnum(mec.openingMechanic, OPENING_MECHANICS, null);
  // Regola dura anti-falso-titolo: se il «titolo» sono le stesse parole del parlato animato dei primi 2 s,
  // non è un titolo ma l'apertura kinetic-stack (mai duplicare quelle parole come hook).
  const segApertura = sampleSegments.filter((seg) => seg.startSec !== null && seg.startSec < APERTURA_SEC);
  if (hasHookTitle && titoloEParlato(hookText, segApertura)) {
    hasHookTitle = false;
    openingMechanic = 'kinetic-stack';
  }
  if (openingMechanic === 'hook-title' && !hasHookTitle) openingMechanic = null;
  if (openingMechanic && openingMechanic !== 'hook-title') hasHookTitle = false;
  if (!openingMechanic) {
    openingMechanic = hasHookTitle ? 'hook-title' : segApertura[0]?.segmentMode ?? layoutMode ?? 'subtitles-only';
  }
  let emphasisMechanic = pickEnum(mec.emphasisMechanic, EMPHASIS_MECHANICS, null);
  if (!emphasisMechanic) {
    const ciSonoAccenti = sampleSegments.some((seg) => seg.accentWords.length > 0);
    emphasisMechanic = hasCard ? 'card' : layoutType === 'word-pop' ? 'word-pop' : ciSonoAccenti ? 'color-accent' : 'none';
  }
  if (emphasisMechanic === 'card' && !hasCard) emphasisMechanic = 'color-accent';

  const rawJumps = Array.isArray(mf.jumpCutZooms) ? mf.jumpCutZooms : [1.0, 1.08];
  const z0 = Number(clamp(rawJumps[0], 1.0, 1.35, 1.0).toFixed(3));
  const z1 = Number(clamp(rawJumps[1], 1.0, 1.35, 1.08).toFixed(3));

  const fontFamilyGuess = String(tp.fontFamilyGuess || '').trim().slice(0, 60);
  const yPct = tp.textPositionYPercent;

  const normalized = {
    overrideTesti: {
      hasHookTitle,
      hookText: hasHookTitle ? hookText : null,
      hookAccentWord: hasHookTitle ? String(ov.hookAccentWord || '').trim().slice(0, 40) : '',
      subtitleWords,
      activeWordIndex,
      hasCard,
      cardTitle: hasCard ? cardTitle : null,
      cardBody: hasCard ? cardBody : null,
      sampleSegments,
    },
    meccaniche: { openingMechanic, emphasisMechanic },
    tipografia: {
      layoutType,
      fontFamilyGuess,
      fontId: fontIdDaNome(fontFamilyGuess),
      fontWeight: Math.round(clamp(tp.fontWeight, 100, 900, 700) / 100) * 100,
      uppercase: Boolean(tp.uppercase),
      lineHeightFeel: pickEnum(tp.lineHeightFeel, ['overlapping', 'tight', 'normal'], 'normal'),
      primaryTextColor: hexONull(tp.primaryTextColor),
      secondaryAccentColor: hexONull(tp.secondaryAccentColor),
      textPositionYPercent:
        yPct === null || yPct === undefined || yPct === ''
          ? null
          : Number(clamp(yPct, 0, 100, 50).toFixed(1)),
      alignment: pickEnum(tp.alignment, ['left', 'center', 'right'], 'center'),
    },
    anchorSec: {
      hookSec: hasHookTitle ? optSec(anc.hookSec) : null,
      subSec: optSec(anc.subSec),
      cardSec: hasCard ? optSec(anc.cardSec) : null,
    },
    motionAndFeel: {
      // Il layout visto vince sul displayMode generico (kinetic-stack / word-pop).
      displayMode:
        LAYOUT_TO_DISPLAY_MODE[layoutType] ??
        pickEnum(mf.displayMode, SubtitleDisplayModeSchema.options, 'highlight-line'),
      entryAnimationType: pickEnum(
        mf.entryAnimationType ?? mf.animationType,
        ['none', 'pop', 'slide-up', 'fade', 'expo-out'],
        'pop',
      ),
      entryDurationMs: Math.round(clamp(mf.entryDurationMs ?? mf.durationMs, 0, 1500, 200)),
      jumpCutZooms: [z0, z1],
      punchInZoom: Number(clamp(mf.punchInZoom, 1.0, 1.5, 1.15).toFixed(3)),
      punchInEverySec: Number(clamp(mf.punchInEverySec, 1, 30, 5).toFixed(2)),
      filmGrainOpacity: Number(clamp(mf.filmGrainOpacity, 0, 0.25, 0).toFixed(3)),
      sfxProfile: {
        whooshOnCard: hasCard && Boolean(sfx.whooshOnCard),
        popOnHook: hasHookTitle && (sfx.popOnHook !== undefined ? Boolean(sfx.popOnHook) : true),
        popOnActiveWord: Boolean(sfx.popOnActiveWord),
        gainDb: Number(clamp(sfx.gainDb, -40, 6, -16).toFixed(1)),
      },
    },
    unsupportedFeatures: Array.isArray(src.unsupportedFeatures)
      ? src.unsupportedFeatures.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 12)
      : [],
  };

  return GeminiAnalysisSchema.parse(normalized);
}

/**
 * Riepilogo per i log della CI (repo pubblico): solo flag, enum, numeri e colori, mai i testi trascritti.
 */
export function riepilogoAnalisiGemini(analysis) {
  const ov = analysis.overrideTesti;
  const tp = analysis.tipografia;
  const mf = analysis.motionAndFeel;
  return [
    `titolo=${ov.hasHookTitle ? 'sì' : 'no'}`,
    `card=${ov.hasCard ? 'sì' : 'no'}`,
    `layout=${tp.layoutType}`,
    `apertura=${analysis.meccaniche?.openingMechanic}`,
    `enfasi=${analysis.meccaniche?.emphasisMechanic}`,
    `modo=${mf.displayMode}`,
    `font=${tp.fontId ?? 'n.d.'}/${tp.fontWeight}`,
    `maiuscole=${tp.uppercase ? 'sì' : 'no'}`,
    `interlinea=${tp.lineHeightFeel}`,
    `colori=${tp.primaryTextColor ?? 'n.d.'}+${tp.secondaryAccentColor ?? 'n.d.'}`,
    `y=${tp.textPositionYPercent ?? 'n.d.'}%`,
    `allineamento=${tp.alignment}`,
    `segmenti=${ov.sampleSegments.length}`,
    `animazione=${mf.entryAnimationType}`,
  ].join(' · ');
}

export function costruisciPromptGemini(autopsia) {
  const cuts = autopsia?.cuts || {};
  const audio = autopsia?.audio || {};
  const colors = autopsia?.colorsByRegion || {};
  const summary = {
    durationSec: autopsia?.video?.durationSec ?? 0,
    cutsSec: cuts.cutsSec || [],
    avgShotDurationSec: cuts.avgShotDurationSec ?? 0,
    sfxSyncedToCutsRatio: audio.sfxSyncedToCutsRatio ?? 0,
    sfxSyncedToGraphicsRatio: audio.sfxSyncedToGraphicsRatio ?? 0,
    colorsByRegion: colors,
  };

  return [
    'Sei un analista senior di motion design verticale 9:16 (Reels/TikTok/Shorts).',
    'Guarda e ascolta TUTTO il video allegato. Un sistema deterministico ha già misurato questi dati oggettivi:',
    JSON.stringify(summary),
    '',
    `Catalogo chiuso dei FontId disponibili nel nostro motore: ${FONT_IDS.join(', ')}.`,
    '',
    'REGOLE IMPORTANTI:',
    '- PRIMA classifica le meccaniche di regia (meccaniche), POI compila solo i blocchi che esistono davvero.',
    '- meccaniche.openingMechanic: "hook-title" (un titolo fisso diverso dal parlato), "kinetic-stack" (le parole dette compaiono impilate una per riga), "word-pop" (una parola grande alla volta), "subtitles-only" (solo sottotitoli normali), "clean-video" (nessun testo).',
    '- meccaniche.emphasisMechanic: "card" (riquadri con dati), "word-pop" (la parola chiave esplode da sola al centro), "color-accent" (la parola chiave cambia colore), "none".',
    '- REGOLA DURA: se il testo dei primi 2 secondi è il parlato animato (es. «Most / powerful / editing / pack / ever.» detto e mostrato parola per parola), NON è un titolo: hasHookTitle=false, hookText=null, openingMechanic="kinetic-stack". Mai ripetere quelle parole come titolo.',
    '- Descrivi SOLO quello che vedi. Se il video NON ha un titolo grande iniziale, hasHookTitle=false e hookText=null.',
    '- Se il video NON ha card, riquadri o inserti grafici con dati, hasCard=false e cardTitle=null e cardBody=null.',
    '- Non inventare mai titoli o card per riempire i campi.',
    '- layoutType: "kinetic-stack" se le parole si accumulano impilate su più righe strette; "word-pop" se compaiono 1–2 parole grandi alla volta; "editoriale-card" se il video è fatto di card/riquadri; altrimenti "sottotitoli-classici".',
    '- sampleSegments: TUTTI i gruppi di parole VERI come appaiono a schermo insieme tra 0.0 e 6.0 secondi, in ordine di tempo, SENZA saltarne nessuno fino a 6.0 s (di solito 4–12 gruppi; se il testo continua fino a 6 s, l\'ultimo gruppo deve arrivare vicino a 6.0). Per ognuno: testo esatto, startSec ed endSec veri, segmentMode ("kinetic-stack" se impilate, "word-pop" se una parola grande sola) e le parole colorate diversamente in accentWords.',
    '- textPositionYPercent: dove sta il centro del testo dei sottotitoli, 0 = in alto, 100 = in basso.',
    '- Colori in esadecimale #RRGGBB.',
    '',
    'Restituisci SOLO un oggetto JSON valido con questa struttura esatta (nessun testo fuori dal JSON):',
    '{',
    '  "overrideTesti": {',
    '    "hasHookTitle": false,',
    '    "hookText": null,',
    '    "hookAccentWord": "",',
    '    "subtitleWords": ["8-12", "parole", "reali", "dei", "sottotitoli", "nei", "primi", "6-10s"],',
    '    "activeWordIndex": 2,',
    '    "hasCard": false,',
    '    "cardTitle": null,',
    '    "cardBody": null,',
    '    "sampleSegments": [',
    '      { "words": ["parole", "vere", "del", "segmento"], "accentWords": ["vere"], "startSec": 1.2, "endSec": 2.1, "segmentMode": "kinetic-stack | word-pop" }',
    '    ]',
    '  },',
    '  "meccaniche": {',
    '    "openingMechanic": "hook-title | kinetic-stack | word-pop | subtitles-only | clean-video",',
    '    "emphasisMechanic": "card | word-pop | color-accent | none"',
    '  },',
    '  "tipografia": {',
    '    "layoutType": "kinetic-stack | word-pop | sottotitoli-classici | editoriale-card",',
    '    "fontFamilyGuess": "nome del font più simile (es. Montserrat, Poppins, Inter, Anton, Bebas Neue, Oswald)",',
    '    "fontWeight": 800,',
    '    "uppercase": false,',
    '    "lineHeightFeel": "overlapping | tight | normal",',
    '    "primaryTextColor": "#FFFFFF",',
    '    "secondaryAccentColor": "#7FD4FF",',
    '    "textPositionYPercent": 50,',
    '    "alignment": "left | center | right"',
    '  },',
    '  "anchorSec": {',
    '    "hookSec": null,',
    '    "subSec": 1.6,',
    '    "cardSec": null',
    '  },',
    '  "motionAndFeel": {',
    '    "displayMode": "single-word | highlight-line | progressive-build | active-pill | kinetic-stack | word-pop",',
    '    "entryAnimationType": "none | pop | slide-up | fade | expo-out",',
    '    "entryDurationMs": 200,',
    '    "jumpCutZooms": [1.0, 1.08],',
    '    "punchInZoom": 1.15,',
    '    "punchInEverySec": 5,',
    '    "filmGrainOpacity": 0.0,',
    '    "sfxProfile": {',
    '      "whooshOnCard": false,',
    '      "popOnHook": false,',
    '      "popOnActiveWord": false,',
    '      "gainDb": -16',
    '    }',
    '  },',
    '  "unsupportedFeatures": [',
    '    "lista in italiano di eventuali effetti non replicabili dal motore parametrico (es. testo dietro la testa con rotoscoping, transizione 3D custom), vuota se tutto replicabile"',
    '  ]',
    '}',
  ].join('\n');
}

async function caricaVideoSuGeminiFileApi(videoPath, { apiKey, baseUrl, fetchImpl, sleep }) {
  const bytes = fs.readFileSync(videoPath);
  const startRes = await fetchImpl(`${baseUrl}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': apiKey,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(bytes.length),
      'X-Goog-Upload-Header-Content-Type': 'video/mp4',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: 'clona-stile-riferimento' } }),
  });

  if (!startRes.ok) {
    throw new Error(`Gemini File API start HTTP ${startRes.status}`);
  }
  const uploadUrl = startRes.headers?.get?.('x-goog-upload-url');
  if (!uploadUrl) {
    throw new Error('Gemini File API non ha restituito x-goog-upload-url');
  }

  const uploadRes = await fetchImpl(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(bytes.length),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: bytes,
  });
  const uploadText = await uploadRes.text();
  if (!uploadRes.ok) {
    throw new Error(`Gemini File API upload HTTP ${uploadRes.status}: ${uploadText.slice(0, 160)}`);
  }

  let fileMeta = JSON.parse(uploadText).file;
  for (let i = 0; fileMeta?.state === 'PROCESSING' && i < 40; i += 1) {
    await sleep(2500);
    const pollRes = await fetchImpl(`${baseUrl}/v1beta/${fileMeta.name}`, {
      headers: { 'x-goog-api-key': apiKey },
    });
    const pollText = await pollRes.text();
    if (!pollRes.ok) {
      throw new Error(`Gemini File API poll HTTP ${pollRes.status}`);
    }
    fileMeta = JSON.parse(pollText);
  }

  if (fileMeta?.state !== 'ACTIVE' || !fileMeta?.uri) {
    throw new Error(`Gemini File API stato non attivo: ${fileMeta?.state || 'sconosciuto'}`);
  }
  return fileMeta;
}

// Il primo secondo in cui l'autopsia vede comparire una grafica dopo l'ultimo gruppo estratto (entro 6 s):
// vuol dire che il modello si è fermato prima della fine del testo. null = copertura completa.
export function inizioBuco(analysis, autopsia) {
  const segs = analysis?.overrideTesti?.sampleSegments || [];
  const fine = segs.reduce((m, seg) => (typeof seg.endSec === 'number' ? Math.max(m, seg.endSec) : m), 0);
  if (segs.length === 0 || fine >= FINESTRA_SEGMENTI_SEC - 0.4) return null;
  const dopo = (autopsia?.graphicEntries || [])
    .map((e) => e.timeSec)
    .filter((t) => typeof t === 'number' && t > fine + 0.3 && t < FINESTRA_SEGMENTI_SEC - 0.2)
    .sort((a, b) => a - b);
  return dopo.length > 0 ? Number(fine.toFixed(2)) : null;
}

export function costruisciPromptCompletamento(daSec) {
  return [
    'Guarda il video allegato. Ti serve SOLO il testo a schermo (sottotitoli e scritte animate).',
    `Elenca TUTTI i gruppi di parole che compaiono tra ${daSec.toFixed(1)} e ${FINESTRA_SEGMENTI_SEC.toFixed(1)} secondi, in ordine, senza saltarne nessuno.`,
    'Per ognuno: testo esatto (words), startSec ed endSec veri, segmentMode ("kinetic-stack" se impilate, "word-pop" se una parola grande sola) e le parole colorate diversamente in accentWords.',
    'Restituisci SOLO JSON: { "sampleSegments": [ { "words": ["..."], "accentWords": [], "startSec": 0, "endSec": 0, "segmentMode": "kinetic-stack" } ] }',
  ].join('\n');
}

// Unisce i gruppi del completamento dopo quelli già estratti (solo quelli che iniziano dopo la fine vera).
export function unisciSegmenti(analysis, extraRaw, autopsia) {
  const segs = analysis.overrideTesti.sampleSegments;
  const fine = segs.reduce((m, seg) => (typeof seg.endSec === 'number' ? Math.max(m, seg.endSec) : m), 0);
  const extra = normalizzaAnalisiGemini({ overrideTesti: { sampleSegments: extraRaw?.sampleSegments || [] } }, autopsia)
    .overrideTesti.sampleSegments.filter((seg) => seg.startSec !== null && seg.startSec >= fine - 0.05);
  const tutti = [...segs, ...extra].slice(0, MAX_SEGMENTI);
  return normalizzaAnalisiGemini({ ...analysis, overrideTesti: { ...analysis.overrideTesti, sampleSegments: tutti } }, autopsia);
}

const ANALISI_TIMEOUT_MS = 150_000;

async function eseguiAnalisiConChiave({
  videoPath,
  autopsia,
  apiKey,
  baseUrl,
  models,
  fetchImpl,
  sleep,
  maxRetries,
  baseDelayMs,
  tentativi,
  etichettaChiave,
}) {
  const fileMeta = await caricaVideoSuGeminiFileApi(videoPath, {
    apiKey,
    baseUrl,
    fetchImpl,
    sleep,
  });

  const chiama = async (model, prompt) => {
    const t0 = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`Timeout dopo ${ANALISI_TIMEOUT_MS}ms`)), ANALISI_TIMEOUT_MS);
    try {
      const res = await fetchImpl(`${baseUrl}/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: {
          'x-goog-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { file_data: { mime_type: 'video/mp4', file_uri: fileMeta.uri } },
                { text: prompt },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.15,
            maxOutputTokens: 8192,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      });
      const raw = await res.text();
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}: ${raw.slice(0, 160)}`);
        err.status = res.status;
        throw err;
      }
      const data = JSON.parse(raw);
      const text = (data?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || '')
        .join('\n')
        .trim();
      if (!text) throw new Error(`risposta vuota (finish=${data?.candidates?.[0]?.finishReason ?? 'n.d.'})`);
      return estraiJsonDaTesto(text);
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err));
      e.latencyMs = Date.now() - t0;
      throw e;
    } finally {
      clearTimeout(timer);
    }
  };

  const prompt = costruisciPromptGemini(autopsia);
  let lastErr = null;

  try {
    for (const model of models) {
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        try {
          let analysis = normalizzaAnalisiGemini(await chiama(model, prompt), autopsia);
          const daSec = inizioBuco(analysis, autopsia);
          if (daSec !== null) {
            console.warn(`[analisi] testo dopo ${daSec}s non estratto: chiedo i gruppi fino a ${FINESTRA_SEGMENTI_SEC}s`);
            try {
              analysis = unisciSegmenti(analysis, await chiama(model, costruisciPromptCompletamento(daSec)), autopsia);
            } catch (err) {
              const voce = registraTentativo(tentativi, { model, chiave: etichettaChiave, fase: 'completamento', err });
              console.warn(`[analisi] completamento fallito: ${JSON.stringify(voce)}`);
            }
          }
          return { model, analysis };
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err));
          const voce = registraTentativo(tentativi, { model, chiave: etichettaChiave, fase: 'analisi', err: lastErr });
          console.warn(`[analisi] tentativo fallito: ${JSON.stringify(voce)}`);
          // Solo 429/503 meritano un altro tentativo sullo stesso modello; timeout e altri errori passano al prossimo.
          if ((lastErr.status === 429 || lastErr.status === 503) && attempt < maxRetries) {
            await sleep(baseDelayMs * Math.pow(2, attempt));
            continue;
          }
          break;
        }
      }
    }
    throw lastErr || new Error('Analisi Gemini fallita su tutti i modelli');
  } finally {
    if (fileMeta?.name) {
      try {
        await fetchImpl(`${baseUrl}/v1beta/${fileMeta.name}`, {
          method: 'DELETE',
          headers: { 'x-goog-api-key': apiKey },
        });
      } catch {
        // pulizia best-effort: i file Gemini scadono comunque dopo 48h
      }
    }
  }
}

export async function analizzaVideoConGemini({
  videoPath,
  autopsia,
  env = process.env,
  fetchImpl = globalThis.fetch,
  sleep = defaultSleep,
  maxRetries = 2,
  baseDelayMs = 2000,
}) {
  const keys = Array.from(
    new Set(
      [env.GEMINI_API_KEY_GRATIS, env.GEMINI_API_KEY]
        .map((k) => String(k || '').trim())
        .filter(Boolean),
    ),
  );
  if (keys.length === 0) {
    throw new Error('Manca GEMINI_API_KEY (o GEMINI_API_KEY_GRATIS) per l\'analisi video+audio iniziale');
  }
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error(`Video non trovato per analisi Gemini: ${videoPath}`);
  }

  const baseUrl = String(env.GEMINI_URL || DEFAULT_GEMINI_BASE).replace(/\/+$/, '').replace(/\/v1beta$/, '');
  const models = String(env.CLONA_GEMINI_MODELS || DEFAULT_GEMINI_MODELS.join(','))
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  let lastErr = null;
  const tentativi = [];
  for (const [idx, apiKey] of keys.entries()) {
    try {
      const res = await eseguiAnalisiConChiave({
        tentativi,
        etichettaChiave: `chiave ${idx + 1}/${keys.length}`,
        videoPath,
        autopsia,
        apiKey,
        baseUrl,
        models,
        fetchImpl,
        sleep,
        maxRetries,
        baseDelayMs,
      });
      return { ...res, tentativi };
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (!tentativi.some((t) => t.chiave === `chiave ${idx + 1}/${keys.length}`)) {
        const voce = registraTentativo(tentativi, { model: 'file-api', chiave: `chiave ${idx + 1}/${keys.length}`, fase: 'caricamento', err: lastErr });
        console.warn(`[analisi] tentativo fallito: ${JSON.stringify(voce)}`);
      }
    }
  }
  if (lastErr) lastErr.tentativi = tentativi;
  throw lastErr || new Error('Analisi Gemini fallita');
}
