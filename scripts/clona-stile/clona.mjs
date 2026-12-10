// Fase 3 Clonatore di Stili — Orchestratore AI a loop chiuso:
// Autopsia 30fps -> 1 chiamata Gemini (video+audio, salvata in gemini.json) -> sfondo da un fotogramma vero sfocato ->
// v0 NVIDIA Vision su base NEUTRA (niente blackden-v1) -> loop 1..maxIterations (3 momenti FRAME 1/2/3 ->
// side-by-side <800KB -> Critico Vision -> Patcher Code sempre sulla migliore) con early stop (>= 8.5) ->
// output finale style.json + report.json + sbs_best.jpg + preview_side_by_side.mp4.
// Titolo e card entrano nel clone solo se Gemini li ha visti davvero (hasHookTitle / hasCard).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { z } from 'zod';
import {
  FONT_CATALOG,
  FONT_IDS,
  isFontId,
  resolveFontWeight,
} from '../../stili/fonts.ts';
import {
  HEX_COLOR_RE,
  StylePackSchema,
} from '../../stili/schema.ts';
import { RulesSchema } from '../../stili/schema.ts';
import { chiamaNvidiaNim } from '../lib/nvidia-nim.mjs';
import { analizzaVideoConGemini, normalizzaAnalisiGemini, riepilogoAnalisiGemini } from './analizza-gemini.mjs';
import { esportaFrameEsatto } from './autopsia.mjs';
import { runAutopsiaPipeline } from './cli.mjs';
import {
  componiContactSheet,
  componiSideBySideJpeg,
  MAX_JPEG_BYTES,
} from './griglia.mjs';
import {
  preparaVideo,
  supportaFiltro,
  TARGET_FPS,
  trovaFfmpeg,
} from './scarica.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const EARLY_STOP_SCORE = 8.5;
const DISPLAY_MODES = ['single-word', 'highlight-line', 'progressive-build', 'active-pill', 'kinetic-stack', 'word-pop'];
const LINE_HEIGHT_DA_FEEL = { overlapping: 0.78, tight: 0.92, normal: 1.15 };

export const CritiqueSchema = z.object({
  score: z.number().min(0).max(10),
  summary: z.string().trim().min(1).max(600),
  diffs: z
    .array(
      z.object({
        path: z.string().trim().min(1).max(120),
        current: z.unknown(),
        target: z.unknown(),
        reason: z.string().trim().min(1).max(300),
      }),
    )
    .default([]),
  unsupportedFeatures: z.array(z.string().trim().min(1)).default([]),
});

function clamp(n, min, max, fallback) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

// RFC 7396 JSON Merge Patch: aggiorna solo i campi presenti in patch (null rimuove campi opzionali).
export function applicaMergePatch(target, patch) {
  if (!isPlainObject(patch)) return patch;
  const base = isPlainObject(target) ? structuredClone(target) : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete base[key];
    } else if (isPlainObject(value)) {
      base[key] = applicaMergePatch(base[key], value);
    } else {
      base[key] = structuredClone(value);
    }
  }
  return base;
}

export function normalizzaHex(value, fallback = '#FFFFFF') {
  const s = String(value || '').trim();
  if (HEX_COLOR_RE.test(s)) return s.toUpperCase();
  const short = /^#([0-9A-Fa-f]{3})$/.exec(s);
  if (short) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const bare = /^([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.exec(s);
  if (bare) return `#${bare[1]}`.toUpperCase();
  return fallback;
}

export function risolviFontId(rawId, fallback = 'montserrat') {
  const s = String(rawId || '').trim().toLowerCase();
  if (isFontId(s)) return s;
  const norm = (v) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
  const target = norm(s);
  if (target) {
    for (const id of FONT_IDS) {
      if (norm(id) === target || norm(FONT_CATALOG[id].family) === target) return id;
    }
    for (const id of FONT_IDS) {
      if (norm(id).includes(target) || norm(FONT_CATALOG[id].family).includes(target)) return id;
    }
  }
  return fallback;
}

// Base NEUTRA del clone: nessun titolo, nessuna card, sans geometrico bianco, niente grana né zoom.
// Non parte più da blackden-v1: lo stile clonato prende solo quello che si vede nel video di riferimento.
export function defaultCloneBase(styleId) {
  return {
    meta: {
      id: styleId,
      nome: styleId,
      versione: '1.0.0',
      descrizione: `Stile clonato automaticamente (${styleId}).`,
      creatoDa: 'clonato',
      mode: 'clone',
      unsupportedFeatures: [],
      fixture: false,
    },
    canvas: {
      width: 1080,
      height: 1920,
      fps: 30,
      backgroundColor: '#000000',
      safeZone: { xMin: 60, xMax: 1020, yMin: 240, yMax: 1530, uiRightCutX: 920, uiRightCutY: 970 },
    },
    hookTitle: {
      enabled: false,
      fontId: 'montserrat',
      fontSize: 96,
      fontWeight: 800,
      uppercase: false,
      letterSpacing: 0,
      lineHeight: 1.05,
      x: 540,
      y: 290,
      maxWidth: 880,
      align: 'center',
      color: '#FFFFFF',
      accentColor: '#FFFFFF',
      accentMaxWords: 0,
      strokePx: 0,
      strokeColor: '#000000',
      shadow: '0 2px 8px rgba(0, 0, 0, 0.5)',
      entryAnimation: { type: 'none', durationMs: 0, overshoot: 0 },
    },
    subtitles: {
      fontId: 'montserrat',
      fontSize: 64,
      fontWeight: 800,
      displayMode: 'highlight-line',
      uppercase: false,
      letterSpacing: 0,
      y: 1280,
      maxWidth: 820,
      maxWordsPerLine: 3,
      color: '#FFFFFF',
      activeWordColor: '#FFFFFF',
      activeWordScale: 1.0,
      strokePx: 0,
      strokeColor: '#000000',
      shadow: '0 2px 8px rgba(0, 0, 0, 0.5)',
      entryAnimation: { type: 'pop', durationMs: 160, overshoot: 0.1 },
    },
    cards: {
      enabled: false,
      bgColor: '#000000',
      textColor: '#FFFFFF',
      accentColor: '#FFFFFF',
      kickerItalic: false,
      borderPx: 0,
      borderColor: '#FFFFFF',
      borderRadius: 12,
      rotationDeg: 0,
      paddingPx: 32,
      shadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
      entryAnimation: { type: 'fade', durationMs: 200, overshoot: 0 },
    },
    motion: { jumpCutZooms: [1.0, 1.0], punchInZoom: 1.0, punchInEverySec: 5, filmGrainOpacity: 0 },
    sfxProfile: { whooshOnCard: false, popOnHook: false, popOnActiveWord: false, gainDb: -16 },
  };
}

function sanitizeAnim(rawAnim, fallback) {
  const a = isPlainObject(rawAnim) ? rawAnim : {};
  const allowed = ['none', 'pop', 'slide-up', 'fade', 'expo-out'];
  const type = allowed.includes(a.type) ? a.type : fallback.type;
  return {
    type,
    durationMs: Math.round(clamp(a.durationMs, 0, 2000, fallback.durationMs)),
    overshoot: Number(clamp(a.overshoot, 0, 0.5, fallback.overshoot ?? 0).toFixed(3)),
  };
}

function sanitizeShadow(rawShadow, fallback) {
  if (Array.isArray(rawShadow)) {
    const clean = rawShadow.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 6);
    if (clean.length > 0) return clean;
  }
  if (typeof rawShadow === 'string' && rawShadow.trim()) {
    return rawShadow.trim().slice(0, 320);
  }
  return fallback;
}

// Sanitizzatore deterministico pre-Zod: ripara font fuori catalogo, pesi non supportati, hex corti e limiti numerici.
export function sanitizzaStylePack(
  raw,
  { styleId, mode = 'clone', unsupportedFeatures = [], fallbackColors = [] } = {},
) {
  const base = defaultCloneBase(styleId || 'stile-clonato');
  const merged = applicaMergePatch(base, isPlainObject(raw) ? raw : {});

  const bgFallback = normalizzaHex(fallbackColors[0], '#000000');
  const accentFallback = normalizzaHex(fallbackColors[1], '#FFFFFF');
  const textFallback = '#FFFFFF';

  // meta
  merged.meta = {
    id: styleId || merged.meta.id,
    nome: String(merged.meta?.nome || styleId || 'Stile Clonato').trim().slice(0, 80) || 'Stile Clonato',
    versione: /^\d+\.\d+(?:\.\d+)?$/.test(String(merged.meta?.versione || '')) ? String(merged.meta.versione) : '1.0.0',
    descrizione: String(merged.meta?.descrizione || `Stile clonato (${styleId})`).trim().slice(0, 400),
    creatoDa: 'clonato',
    mode,
    unsupportedFeatures: Array.from(
      new Set([
        ...(Array.isArray(merged.meta?.unsupportedFeatures) ? merged.meta.unsupportedFeatures : []),
        ...unsupportedFeatures,
      ].map((s) => String(s || '').trim()).filter(Boolean)),
    ),
    fixture: false,
  };

  // canvas
  const sz = isPlainObject(merged.canvas?.safeZone) ? merged.canvas.safeZone : base.canvas.safeZone;
  const xMin = Math.round(clamp(sz.xMin, 0, 540, 60));
  const xMax = Math.round(clamp(sz.xMax, Math.max(200, xMin + 200), 1080, 1020));
  const yMin = Math.round(clamp(sz.yMin, 0, 1200, 240));
  const yMax = Math.round(clamp(sz.yMax, Math.max(300, yMin + 300), 1920, 1530));
  merged.canvas = {
    width: 1080,
    height: 1920,
    fps: 30,
    backgroundColor: normalizzaHex(merged.canvas?.backgroundColor, bgFallback),
    safeZone: {
      xMin,
      xMax,
      yMin,
      yMax,
      uiRightCutX: Math.round(clamp(sz.uiRightCutX, Math.min(xMax, Math.max(200, xMin + 1)), xMax, Math.min(920, xMax))),
      uiRightCutY: Math.round(clamp(sz.uiRightCutY, Math.min(yMax, Math.max(200, yMin + 1)), yMax, Math.min(970, yMax))),
    },
  };

  // hookTitle
  const h = isPlainObject(merged.hookTitle) ? merged.hookTitle : base.hookTitle;
  const hFont = risolviFontId(h.fontId, 'montserrat');
  const hWeight = resolveFontWeight(hFont, Number(h.fontWeight) || 800, 'normal');
  const hMaxW = Math.round(clamp(h.maxWidth, 160, 1080, 880));
  const hAlign = ['left', 'center', 'right'].includes(h.align) ? h.align : 'center';
  const hXMin = hAlign === 'left' ? 0 : hAlign === 'center' ? Math.ceil(hMaxW / 2) : hMaxW;
  const hXMax = hAlign === 'left' ? 1080 - hMaxW : hAlign === 'center' ? Math.floor(1080 - hMaxW / 2) : 1080;

  const hookObj = {
    enabled: Boolean(h.enabled),
    fontId: hFont,
    fontSize: Math.round(clamp(h.fontSize, 28, 240, 96)),
    fontWeight: hWeight,
    uppercase: Boolean(h.uppercase),
    letterSpacing: Number(clamp(h.letterSpacing, -0.15, 0.4, 0).toFixed(3)),
    lineHeight: Number(clamp(h.lineHeight, 0.8, 2.0, 1.05).toFixed(3)),
    x: Math.round(clamp(h.x, hXMin, hXMax, hAlign === 'center' ? 540 : 80)),
    y: Math.round(clamp(h.y, 0, 1920, 290)),
    maxWidth: hMaxW,
    align: hAlign,
    color: normalizzaHex(h.color, textFallback),
    accentColor: normalizzaHex(h.accentColor, accentFallback),
    accentMaxWords: Math.round(clamp(h.accentMaxWords, 0, 5, 1)),
    strokePx: Number(clamp(h.strokePx, 0, 24, 0).toFixed(1)),
    strokeColor: normalizzaHex(h.strokeColor, '#000000'),
    shadow: sanitizeShadow(h.shadow, '0 4px 16px rgba(0, 0, 0, 0.55)'),
    entryAnimation: sanitizeAnim(h.entryAnimation, base.hookTitle.entryAnimation),
  };
  if (h.accentFontId) {
    const af = risolviFontId(h.accentFontId, hFont);
    hookObj.accentFontId = af;
    if (h.accentFontWeight != null) {
      hookObj.accentFontWeight = resolveFontWeight(af, Number(h.accentFontWeight), 'normal');
    }
  } else if (h.accentFontWeight != null) {
    hookObj.accentFontWeight = resolveFontWeight(hFont, Number(h.accentFontWeight), 'normal');
  }
  if (typeof h.accentItalic === 'boolean') hookObj.accentItalic = h.accentItalic;
  if (isPlainObject(h.backgroundBox)) {
    hookObj.backgroundBox = {
      color: normalizzaHex(h.backgroundBox.color, '#11131CE6'),
      paddingX: Math.round(clamp(h.backgroundBox.paddingX, 0, 80, 24)),
      paddingY: Math.round(clamp(h.backgroundBox.paddingY, 0, 80, 16)),
      radius: Math.round(clamp(h.backgroundBox.radius, 0, 64, 14)),
    };
  }
  merged.hookTitle = hookObj;

  // subtitles
  const s = isPlainObject(merged.subtitles) ? merged.subtitles : base.subtitles;
  const sFont = risolviFontId(s.fontId, 'montserrat');
  const sWeight = resolveFontWeight(sFont, Number(s.fontWeight) || 700, 'normal');
  const sDisplayMode = DISPLAY_MODES.includes(s.displayMode) ? s.displayMode : 'highlight-line';

  const subObj = {
    fontId: sFont,
    fontSize: Math.round(clamp(s.fontSize, 24, 220, 64)),
    fontWeight: sWeight,
    displayMode: sDisplayMode,
    uppercase: Boolean(s.uppercase),
    letterSpacing: Number(clamp(s.letterSpacing, -0.15, 0.4, 0).toFixed(3)),
    y: Math.round(clamp(s.y, 0, 1920, 1280)),
    maxWidth: Math.round(clamp(s.maxWidth, 200, 1080, 820)),
    maxWordsPerLine: Math.round(clamp(s.maxWordsPerLine, 1, 8, 3)),
    color: normalizzaHex(s.color, textFallback),
    activeWordColor: normalizzaHex(s.activeWordColor, accentFallback),
    activeWordScale: Number(clamp(s.activeWordScale, 1.0, 1.25, 1.05).toFixed(3)),
    strokePx: Number(clamp(s.strokePx, 0, 24, 0).toFixed(1)),
    strokeColor: normalizzaHex(s.strokeColor, '#000000'),
    shadow: sanitizeShadow(s.shadow, '0 2px 8px rgba(0, 0, 0, 0.65)'),
    entryAnimation: sanitizeAnim(s.entryAnimation, base.subtitles.entryAnimation),
  };
  if (s.activeWordBg) subObj.activeWordBg = normalizzaHex(s.activeWordBg, '#000000CC');
  if (['none', 'uppercase', 'lowercase'].includes(s.textTransform)) subObj.textTransform = s.textTransform;
  if (s.lineHeight != null && Number.isFinite(Number(s.lineHeight))) {
    subObj.lineHeight = Number(clamp(s.lineHeight, 0.6, 2.0, 1.15).toFixed(3));
  }
  if (['left', 'center', 'right'].includes(s.align)) subObj.align = s.align;
  if (s.accentColor) subObj.accentColor = normalizzaHex(s.accentColor, accentFallback);
  if (s.accentFontId) {
    const af = risolviFontId(s.accentFontId, sFont);
    subObj.accentFontId = af;
    if (s.accentFontWeight != null) {
      subObj.accentFontWeight = resolveFontWeight(af, Number(s.accentFontWeight), 'normal');
    }
  } else if (s.accentFontWeight != null) {
    subObj.accentFontWeight = resolveFontWeight(sFont, Number(s.accentFontWeight), 'normal');
  }
  if (typeof s.accentItalic === 'boolean') subObj.accentItalic = s.accentItalic;
  merged.subtitles = subObj;

  // cards
  const c = isPlainObject(merged.cards) ? merged.cards : base.cards;
  const cardObj = {
    enabled: Boolean(c.enabled),
    bgColor: normalizzaHex(c.bgColor, bgFallback),
    textColor: normalizzaHex(c.textColor, textFallback),
    accentColor: normalizzaHex(c.accentColor, accentFallback),
    kickerItalic: Boolean(c.kickerItalic),
    borderPx: Number(clamp(c.borderPx, 0, 16, 1).toFixed(1)),
    borderColor: normalizzaHex(c.borderColor, textFallback),
    borderRadius: Math.round(clamp(c.borderRadius, 0, 64, 16)),
    rotationDeg: Number(clamp(c.rotationDeg, -15, 15, 0).toFixed(2)),
    paddingPx: Math.round(clamp(c.paddingPx, 8, 96, 36)),
    shadow: sanitizeShadow(c.shadow, '0 16px 40px rgba(0, 0, 0, 0.55)'),
    entryAnimation: sanitizeAnim(c.entryAnimation, base.cards.entryAnimation),
  };
  if (c.secondaryAccentColor) cardObj.secondaryAccentColor = normalizzaHex(c.secondaryAccentColor, accentFallback);
  if (c.kickerFontId) cardObj.kickerFontId = risolviFontId(c.kickerFontId, sFont);
  if (c.bodyFontId) cardObj.bodyFontId = risolviFontId(c.bodyFontId, sFont);
  if (c.monoFontId) cardObj.monoFontId = risolviFontId(c.monoFontId, sFont);
  merged.cards = cardObj;

  // motion
  const m = isPlainObject(merged.motion) ? merged.motion : base.motion;
  const jumps = Array.isArray(m.jumpCutZooms) ? m.jumpCutZooms : [1.0, 1.08];
  merged.motion = {
    jumpCutZooms: [
      Number(clamp(jumps[0], 1.0, 1.35, 1.0).toFixed(3)),
      Number(clamp(jumps[1], 1.0, 1.35, 1.08).toFixed(3)),
    ],
    punchInZoom: Number(clamp(m.punchInZoom, 1.0, 1.5, 1.15).toFixed(3)),
    punchInEverySec: Number(clamp(m.punchInEverySec, 1, 30, 5).toFixed(2)),
    filmGrainOpacity: Number(clamp(m.filmGrainOpacity, 0, 0.25, 0).toFixed(3)),
  };

  // sfxProfile
  const x = isPlainObject(merged.sfxProfile) ? merged.sfxProfile : base.sfxProfile;
  merged.sfxProfile = {
    whooshOnCard: Boolean(x.whooshOnCard),
    popOnHook: Boolean(x.popOnHook),
    popOnActiveWord: Boolean(x.popOnActiveWord),
    gainDb: Number(clamp(x.gainDb, -40, 6, -16).toFixed(1)),
  };

  // rules: le regole di regia del clone restano solo se valide (se no lo stile ricava le regole dai blocchi).
  const rules = RulesSchema.safeParse(merged.rules);
  if (rules.success) merged.rules = rules.data;
  else delete merged.rules;

  return merged;
}

// ── Sfondo pulito anti-doppio-testo (backdrop.png 1080x1920) ──
// Campiona solo le fasce perimetrali senza testo del frame hook originale -> gradiente pulito senza scritte fantasma.
export async function generaBackdropPulito(origHookPng, outBackdropPng) {
  fs.mkdirSync(path.dirname(path.resolve(outBackdropPng)), { recursive: true });
  const { data, info } = await sharp(origHookPng)
    .resize(180, 320, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;

  const sampleBandMedian = (boxes) => {
    const rs = [];
    const gs = [];
    const bs = [];
    for (const [x0, y0, x1, y1] of boxes) {
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const idx = (y * w + x) * 3;
          rs.push(data[idx]);
          gs.push(data[idx + 1]);
          bs.push(data[idx + 2]);
        }
      }
    }
    const med = (arr) => {
      if (!arr.length) return 20;
      arr.sort((a, b) => a - b);
      return arr[Math.floor(arr.length / 2)];
    };
    return [med(rs), med(gs), med(bs)];
  };

  // Fasce senza testo: margine superiore (0..10%), bordi laterali centrali (0..6% e 94..100%), fascia inferiore (88..100%)
  const topRgb = sampleBandMedian([[0, 0, w, Math.floor(h * 0.1)]]);
  const midRgb = sampleBandMedian([
    [0, Math.floor(h * 0.35), Math.max(4, Math.floor(w * 0.06)), Math.floor(h * 0.65)],
    [Math.min(w - 4, Math.floor(w * 0.94)), Math.floor(h * 0.35), w, Math.floor(h * 0.65)],
  ]);
  const botRgb = sampleBandMedian([[0, Math.floor(h * 0.88), w, h]]);

  const toHex = ([r, g, b]) =>
    `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

  const cTop = toHex(topRgb);
  const cMid = toHex(midRgb);
  const cBot = toHex(botRgb);

  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${cTop}" />
          <stop offset="50%" stop-color="${cMid}" />
          <stop offset="100%" stop-color="${cBot}" />
        </linearGradient>
        <radialGradient id="studioVignette" cx="50%" cy="44%" r="65%">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.06" />
          <stop offset="100%" stop-color="#000000" stop-opacity="0.28" />
        </radialGradient>
      </defs>
      <rect width="1080" height="1920" fill="url(#bgGrad)" />
      <rect width="1080" height="1920" fill="url(#studioVignette)" />
    </svg>`,
  );

  await sharp(svg).png({ compressionLevel: 6 }).toFile(outBackdropPng);
  return { outBackdropPng, palette: { top: cTop, mid: cMid, bottom: cBot } };
}

// Sfondo da un fotogramma VERO del riferimento: ridotto a 27x48 e sfocato forte (nessun testo o dettaglio leggibile),
// un po' scurito perché i sottotitoli del clone si leggano. Se qualcosa va storto si torna al gradiente pulito.
export async function generaBackdropDaFrame(framePng, outBackdropPng) {
  fs.mkdirSync(path.dirname(path.resolve(outBackdropPng)), { recursive: true });
  try {
    const tiny = await sharp(framePng).resize(27, 48, { fit: 'cover' }).removeAlpha().blur(1.2).png().toBuffer();
    await sharp(tiny)
      .resize(1080, 1920, { fit: 'fill', kernel: 'cubic' })
      .blur(24)
      .modulate({ brightness: 0.72 })
      .png({ compressionLevel: 6 })
      .toFile(outBackdropPng);
    return { outBackdropPng, source: 'frame' };
  } catch {
    const res = await generaBackdropPulito(framePng, outBackdropPng);
    return { ...res, source: 'gradiente' };
  }
}

const CLONE_DURATA_SEC = 6.0;
const PAROLE_INIZIO_SEC = 0.2;
const PAROLE_FINE_SEC = 5.8;
// Massimo di parole del clone (l'analisi ora estrae fino a 12 segmenti su 0–6 s).
const PAROLE_MAX = 24;
// Sotto questa fine l'estrazione è quasi certamente incompleta: solo allora si allunga (ripiego estremo).
export const STRETCH_SOTTO_SEC = 2.0;
const normParola = (w) => String(w || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// Parole del clone dai sampleSegments veri (con accento sulle parole evidenziate), altrimenti da subtitleWords.
// Restituisce anche dove inizia e finisce ogni segmento, per scegliere i momenti FRAME 1/2/3.
function distribuisciParole(overrideTesti) {
  const segs = Array.isArray(overrideTesti?.sampleSegments)
    ? overrideTesti.sampleSegments.filter((seg) => Array.isArray(seg?.words) && seg.words.length > 0)
    : [];
  const items = [];
  const ranges = [];
  if (segs.length > 0) {
    for (const seg of segs) {
      if (items.length >= PAROLE_MAX) break;
      const accenti = new Set((seg.accentWords || []).map(normParola).filter(Boolean));
      const startIdx = items.length;
      for (const w of seg.words.slice(0, PAROLE_MAX - items.length)) {
        items.push({ text: String(w), accent: accenti.has(normParola(w)), mode: seg.segmentMode || null });
      }
      ranges.push({
        startIdx,
        endIdx: items.length,
        origSec: typeof seg.startSec === 'number' ? seg.startSec : null,
        endSec: typeof seg.endSec === 'number' ? seg.endSec : null,
      });
    }
  } else {
    const raw = Array.isArray(overrideTesti?.subtitleWords) && overrideTesti.subtitleWords.length >= 3
      ? overrideTesti.subtitleWords.slice(0, 12)
      : ['Cambiando', 'solo', 'questo', 'file', 'cambia', 'lo', 'stile', 'intero'];
    for (const w of raw) items.push({ text: String(w), accent: false });
  }
  const step = (PAROLE_FINE_SEC - PAROLE_INIZIO_SEC) / items.length;
  const tempi = items.map((_, idx) => [PAROLE_INIZIO_SEC + idx * step, PAROLE_INIZIO_SEC + (idx + 1) * step]);
  // Tempi veri del riferimento: le parole di ogni segmento divise in parti uguali tra il suo startSec e endSec
  // (solo se i segmenti sono in ordine e non si sovrappongono, se no restano distribuite su tutta la finestra).
  const conTempi = ranges.length > 0 && ranges.every((r, i) =>
    r.origSec !== null && r.endSec !== null && r.endSec > r.origSec && (i === 0 || r.origSec >= ranges[i - 1].endSec));
  // origInizio: il secondo vero di ogni parola nel riferimento (per il confronto FRAME 1/2/3).
  const origInizio = items.map(() => null);
  if (conTempi) {
    // Di base tempi veri (il confronto side-by-side resta sincronizzato). Solo se il testo estratto finisce
    // prima di STRETCH_SOTTO_SEC (estrazione rotta, es. 5 parole in 1,6 s) il clone lo allunga fino a PAROLE_FINE_SEC.
    const fineVera = ranges[ranges.length - 1].endSec;
    const scala = fineVera < STRETCH_SOTTO_SEC ? PAROLE_FINE_SEC / fineVera : 1;
    for (const r of ranges) {
      const passo = (r.endSec - r.origSec) / (r.endIdx - r.startIdx);
      for (let i = r.startIdx; i < r.endIdx; i += 1) {
        origInizio[i] = r.origSec + (i - r.startIdx) * passo;
        tempi[i] = [origInizio[i] * scala, (origInizio[i] + passo) * scala];
      }
    }
  }
  const words = items.map((it, idx) => ({
    text: it.text,
    startSec: Number(Math.min(CLONE_DURATA_SEC, tempi[idx][0]).toFixed(3)),
    endSec: Number(Math.min(CLONE_DURATA_SEC, tempi[idx][1]).toFixed(3)),
    ...(it.accent ? { accent: true } : {}),
    ...(it.mode ? { mode: it.mode } : {}),
  }));
  return { words, ranges, conTempi, origInizio };
}

export function costruisciOverrideDaGemini(overrideTesti, backdropFile = 'backdrop.png') {
  const { words } = distribuisciParole(overrideTesti);
  const hookText = overrideTesti?.hasHookTitle ? String(overrideTesti.hookText || '').trim() : '';
  const cardTitle = overrideTesti?.hasCard ? String(overrideTesti.cardTitle || '').trim() : '';

  return {
    timeline: {
      durationSec: CLONE_DURATA_SEC,
      // Titolo e card solo se esistono nel riferimento: null = il clone non li disegna.
      hook: hookText
        ? {
            text: hookText,
            accentWords: overrideTesti?.hookAccentWord ? [String(overrideTesti.hookAccentWord).trim()] : [],
            startSec: 0,
            endSec: 2.5,
          }
        : null,
      punchInAtSec: 2.5,
      punchInDurationSec: 1.0,
      words,
      card: cardTitle
        ? {
            kicker: '',
            metric: '',
            title: cardTitle,
            body: String(overrideTesti?.cardBody || '').trim(),
            startSec: 3.5,
            endSec: 4.9,
          }
        : null,
    },
    backgroundImagePath: backdropFile,
    backgroundBlurPx: 0,
  };
}

// 3 momenti rappresentativi FRAME 1/2/3: per ognuno il fotogramma del clone e il secondo del video originale
// dove si vede la stessa cosa (titolo, un segmento di sottotitoli, la card). origSec null = ripiego sull'autopsia.
export function momentiRappresentativi(analysis, { fps = 30 } = {}) {
  const ov = analysis?.overrideTesti ?? {};
  const anc = analysis?.anchorSec ?? {};
  const { words, ranges, conTempi, origInizio } = distribuisciParole(ov);
  const momenti = [];
  const frameDi = (sec) => Math.max(0, Math.min(Math.round(CLONE_DURATA_SEC * fps) - 1, Math.round(sec * fps)));

  if (ov.hasHookTitle && ov.hookText) {
    momenti.push({ cloneFrame: frameDi(0.6), origSec: anc.hookSec ?? null, tipo: 'titolo' });
  }
  const slotSottotitoli = 3 - momenti.length - (ov.hasCard && ov.cardTitle ? 1 : 0);
  // Segmenti veri: il clone a fine segmento (tutte le sue parole già entrate), l'originale poco dopo l'inizio.
  const scelti = [];
  if (ranges.length > 0) {
    const idx = ranges.length <= slotSottotitoli
      ? ranges.map((_, i) => i)
      : Array.from({ length: slotSottotitoli }, (_, k) =>
          Math.round((k * (ranges.length - 1)) / Math.max(1, slotSottotitoli - 1)));
    for (const i of Array.from(new Set(idx))) {
      const r = ranges[i];
      const last = words[r.endIdx - 1];
      scelti.push({
        cloneFrame: frameDi(last.startSec + 0.12),
        origSec: r.origSec !== null
          ? (conTempi ? origInizio[r.endIdx - 1] + 0.12 : r.origSec + 0.6)
          : (i === 0 ? anc.subSec ?? null : null),
        tipo: 'sottotitoli',
      });
    }
  }
  const frazioni = [0.3, 0.55, 0.8];
  for (let k = 0; scelti.length < slotSottotitoli && k < frazioni.length; k += 1) {
    const w = words[Math.min(words.length - 1, Math.floor(words.length * frazioni[k]))];
    const f = frameDi(w.startSec + 0.12);
    if (scelti.some((m) => m.cloneFrame === f)) continue;
    scelti.push({ cloneFrame: f, origSec: k === 0 && scelti.length === 0 ? anc.subSec ?? null : null, tipo: 'sottotitoli' });
  }
  momenti.push(...scelti);
  if (ov.hasCard && ov.cardTitle) {
    momenti.push({ cloneFrame: frameDi(4.3), origSec: anc.cardSec ?? null, tipo: 'card' });
  }
  return momenti.slice(0, 3).map((m, i) => ({ ...m, label: `FRAME ${i + 1}` }));
}

// Immagini per il critico VLM: larghezza e qualità ridotte (Telegram usa sempre sbs_best.jpg originale).
export const VLM_MAX_WIDTH = 720;
export const VLM_JPEG_QUALITY = 78;
// Un solo tentativo per modello sul timeout, poi subito il VLM di riserva.
export const CRITICO_TIMEOUT_MS = 120_000;

async function fileToJpegDataUrl(filePath, maxWidth = 1088, quality = 78) {
  const buf = await sharp(filePath)
    .resize({ width: maxWidth, withoutEnlargement: true })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

// Restituisce i PNG nello stesso ordine di `frames` (null se un fotogramma manca).
export function renderizzaStillClone({ styleFile, overridePath, outDir, frames = [15, 45, 115] }) {
  const lista = (Array.isArray(frames) ? frames : String(frames).split(',')).map((f) => Number(f));
  fs.mkdirSync(outDir, { recursive: true });
  execFileSync(
    process.execPath,
    [
      path.join(ROOT, 'scripts', 'stili-preview.mjs'),
      `--style-file=${styleFile}`,
      '--mode=stills',
      `--frames=${lista.join(',')}`,
      ...(overridePath ? [`--override=${overridePath}`] : []),
      `--out=${outDir}`,
    ],
    { cwd: ROOT, stdio: 'pipe' },
  );
  const files = fs.readdirSync(outDir).filter((f) => f.endsWith('.png')).sort();
  const findFrame = (num) => {
    const match = files.find((f) => f.endsWith(`-f${num}.png`));
    return match ? path.join(outDir, match) : null;
  };
  return lista.map((num) => findFrame(num));
}

export function renderizzaVideoClone({ styleFile, overridePath, outDir }) {
  fs.mkdirSync(outDir, { recursive: true });
  execFileSync(
    process.execPath,
    [
      path.join(ROOT, 'scripts', 'stili-preview.mjs'),
      `--style-file=${styleFile}`,
      '--mode=video',
      ...(overridePath ? [`--override=${overridePath}`] : []),
      `--out=${outDir}`,
    ],
    { cwd: ROOT, stdio: 'pipe' },
  );
  const mp4 = fs.readdirSync(outDir).find((f) => f.endsWith('.mp4'));
  if (!mp4) throw new Error(`Nessun MP4 prodotto in ${outDir}`);
  return path.join(outDir, mp4);
}

// Unisce i primi 6s del video originale (sinistra) + video clone 6s (destra) in preview_side_by_side.mp4 (<12 MB).
export function componiVideoSideBySide(origVideoPath, cloneVideoPath, outMp4, opz = {}) {
  const ffmpegBin = opz.ffmpegBin ?? trovaFfmpeg();
  const hasAudio = opz.hasAudio ?? true;
  fs.mkdirSync(path.dirname(path.resolve(outMp4)), { recursive: true });

  const hasHstack = supportaFiltro(ffmpegBin, 'hstack');
  if (!hasHstack) {
    // Fallback su build minimale di ffmpeg: copia la preview clone da 6s
    fs.copyFileSync(cloneVideoPath, outMp4);
    return { outMp4, stacked: false, bytes: fs.statSync(outMp4).size };
  }

  // 540x960 + 540x960 = 1080x960 H.264 leggero (< 12 MB, ideale per Telegram)
  const filter =
    '[0:v]trim=0:6,setpts=PTS-STARTPTS,scale=540:960:force_original_aspect_ratio=decrease,pad=540:960:(ow-iw)/2:(oh-ih)/2:black[v0];' +
    '[1:v]trim=0:6,setpts=PTS-STARTPTS,scale=540:960:force_original_aspect_ratio=decrease,pad=540:960:(ow-iw)/2:(oh-ih)/2:black[v1];' +
    '[v0][v1]hstack=inputs=2[v]';

  const args = [
    '-y',
    '-v',
    'error',
    '-i',
    origVideoPath,
    '-i',
    cloneVideoPath,
    '-filter_complex',
    filter,
    '-map',
    '[v]',
  ];

  if (hasAudio) {
    args.push('-map', '0:a:0?', '-c:a', 'aac', '-b:a', '96k');
  } else {
    args.push('-an');
  }

  args.push(
    '-t',
    '6',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '26',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    outMp4,
  );

  execFileSync(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  return { outMp4, stacked: true, bytes: fs.statSync(outMp4).size };
}

// Dati di Gemini utili a sintetizzatore e critico (solo struttura e tipografia, niente testo lungo).
function datiGeminiPerPrompt(geminiAnalysis) {
  const ov = geminiAnalysis?.overrideTesti ?? {};
  return {
    hasHookTitle: Boolean(ov.hasHookTitle),
    hasCard: Boolean(ov.hasCard),
    meccaniche: geminiAnalysis?.meccaniche ?? null,
    tipografia: geminiAnalysis?.tipografia ?? null,
    displayMode: geminiAnalysis?.motionAndFeel?.displayMode ?? null,
    entryAnimationType: geminiAnalysis?.motionAndFeel?.entryAnimationType ?? null,
    esempiSegmenti: (ov.sampleSegments || []).slice(0, 3).map((seg) => ({ words: seg.words, accentWords: seg.accentWords })),
  };
}

const CAMPI_SOTTOTITOLI_NUOVI = [
  'subtitles.displayMode: highlight-line | progressive-build | single-word | phrase-block | kinetic-stack (parole impilate una per riga, interlinea stretta) | word-pop (1-2 parole grandi al centro con pop)',
  'subtitles.textTransform: none | uppercase | lowercase',
  'subtitles.lineHeight: 0.6..2.0 (0.72-0.85 = righe che quasi si toccano)',
  'subtitles.align: left | center | right',
  'subtitles.accentColor: #RRGGBB per le parole d\'accento (es. una parola su tre in azzurro)',
  'subtitles.fontSize: 24..220; subtitles.letterSpacing negativo per testo compatto',
  'hookTitle.enabled e cards.enabled: false se l\'originale NON ha titolo o card',
];

const PATH_CORREGGIBILI = [
  'hookTitle.enabled', 'cards.enabled', 'subtitles.displayMode', 'subtitles.lineHeight', 'subtitles.textTransform',
  'subtitles.y', 'subtitles.fontSize', 'subtitles.fontId', 'subtitles.fontWeight', 'subtitles.align',
  'subtitles.color', 'subtitles.activeWordColor', 'subtitles.accentColor', 'subtitles.letterSpacing',
];

function promptGeneraV0({ styleId, autopsia, geminiAnalysis }) {
  const fontSummary = FONT_IDS.map((id) => `${id} (weights: ${FONT_CATALOG[id].weights.join(',')})`).join('; ');
  return [
    'Sei un ingegnere di motion design. Devi generare il file StylePack JSON v0 che riproduce lo stile grafico visibile nei contact sheet allegati.',
    `ID stile: "${styleId}". Imposta sempre meta.mode = "clone" e meta.creatoDa = "clonato".`,
    'Parti da una base NEUTRA: aggiungi titolo, card, grana o vignetta SOLO se si vedono nel riferimento.',
    '',
    'Dati deterministici estratti dal video:',
    JSON.stringify({
      colorsByRegion: autopsia.colorsByRegion,
      cutsSec: autopsia.cuts.cutsSec,
      avgShotDurationSec: autopsia.cuts.avgShotDurationSec,
      sfxSyncedToCutsRatio: autopsia.audio.sfxSyncedToCutsRatio,
      motionAndFeel: geminiAnalysis.motionAndFeel,
      unsupportedFeatures: geminiAnalysis.unsupportedFeatures,
    }),
    '',
    'Analisi di Gemini (struttura e tipografia del riferimento):',
    JSON.stringify(datiGeminiPerPrompt(geminiAnalysis)),
    '',
    `CATALOGO CHIUSO FontId (USA SOLO QUESTI ID E PESI): ${fontSummary}`,
    'Campi utili dei sottotitoli:',
    ...CAMPI_SOTTOTITOLI_NUOVI.map((c) => `- ${c}`),
    '',
    'Leggi le coordinate X (0..1080) e Y (0..1920) direttamente dal righello 100px sulle immagini allegate.',
    'Restituisci SOLO un oggetto JSON valido conforme a StylePackSchema con blocchi:',
    'meta, canvas, hookTitle, subtitles, cards, motion, sfxProfile.',
  ].join('\n');
}

function promptCritico({ styleJson, geminiAnalysis }) {
  return [
    'Sei un critico visivo spietato di motion design. Confronta ORIGINALE (sinistra) vs CLONE (destra) nelle immagini side-by-side FRAME 1/2/3 con griglia righello 100px.',
    `Catalogo chiuso FontId ammessi: ${FONT_IDS.join(', ')}.`,
    'Analisi di Gemini del riferimento (fonte affidabile su presenza di titolo/card e tipografia):',
    JSON.stringify(datiGeminiPerPrompt(geminiAnalysis)),
    'Se l\'originale non ha titolo o card, hookTitle.enabled / cards.enabled devono essere false.',
    'StylePack JSON attuale del CLONE:',
    JSON.stringify(styleJson),
    '',
    'Valuta fedeltà su: posizione X/Y sul righello, font/peso, maiuscole, interlinea, dimensione, colore testo, parola attiva e parole d\'accento, stroke, ombra/box, displayMode, presenza di titolo e card, grana.',
    `Nei diffs usa preferibilmente questi path: ${PATH_CORREGGIBILI.join(', ')}.`,
    'Restituisci SOLO JSON con questa forma esatta:',
    '{',
    '  "score": 8.2,',
    '  "summary": "sintesi breve delle differenze principali",',
    '  "diffs": [',
    '    { "path": "subtitles.y", "current": 1350, "target": 1440, "reason": "Originale centrato su linea y=1440 del righello" }',
    '  ],',
    '  "unsupportedFeatures": []',
    '}',
  ].join('\n');
}

function promptPatcher({ styleJson, diffs }) {
  return [
    'Sei un patcher JSON chirurgico. Ricevi uno StylePack JSON valido e una lista di diffs dal Critico.',
    `Catalogo chiuso FontId ammessi: ${FONT_IDS.join(', ')}.`,
    'Campi utili dei sottotitoli:',
    ...CAMPI_SOTTOTITOLI_NUOVI.map((c) => `- ${c}`),
    'StylePack JSON corrente:',
    JSON.stringify(styleJson),
    '',
    'Diffs da applicare:',
    JSON.stringify(diffs),
    '',
    'Restituisci SOLO un JSON Merge Patch parziale (RFC 7396) contenente ESCLUSIVAMENTE i campi elencati in diffs.',
    'Non riscrivere i blocchi non menzionati. Usa solo FontId del catalogo chiuso e colori #RRGGBB o #RRGGBBAA.',
  ].join('\n');
}

// Vincoli deterministici dall'analisi di Gemini: titolo e card esistono solo se Gemini li ha visti,
// i layout impilati forzano il modo; interlinea e colore d'accento solo se il modello non li ha già messi.
export function applicaVincoliGemini(style, geminiAnalysis) {
  const ov = geminiAnalysis?.overrideTesti ?? {};
  const tp = geminiAnalysis?.tipografia ?? {};
  const out = structuredClone(style);
  out.hookTitle.enabled = Boolean(ov.hasHookTitle) && out.hookTitle.enabled !== false;
  out.cards.enabled = Boolean(ov.hasCard) && out.cards.enabled !== false;
  if (tp.layoutType === 'kinetic-stack' || tp.layoutType === 'word-pop') {
    out.subtitles.displayMode = tp.layoutType;
  }
  if (out.subtitles.lineHeight === undefined && LINE_HEIGHT_DA_FEEL[tp.lineHeightFeel]) {
    out.subtitles.lineHeight = LINE_HEIGHT_DA_FEEL[tp.lineHeightFeel];
  }
  if (out.subtitles.accentColor === undefined && tp.secondaryAccentColor) {
    out.subtitles.accentColor = normalizzaHex(tp.secondaryAccentColor, out.subtitles.activeWordColor);
  }
  if (out.subtitles.textTransform === undefined && tp.uppercase) {
    out.subtitles.textTransform = 'uppercase';
  }
  // Ultimo: le regole di regia viste da Gemini comandano lo stile (foglio bianco, niente struttura blackden-v1).
  const mec = geminiAnalysis?.meccaniche;
  if (mec) {
    const segs = ov.sampleSegments ?? [];
    const kinetic = mec.openingMechanic === 'kinetic-stack' || out.subtitles.displayMode === 'kinetic-stack';
    if (kinetic) {
      // Pila vera: una parola per riga, righe che quasi si toccano, corpo grande e peso pieno.
      out.subtitles.displayMode = 'kinetic-stack';
      out.subtitles.lineHeight = Number(clamp(out.subtitles.lineHeight, 0.74, 0.82, 0.78).toFixed(3));
      out.subtitles.fontSize = Math.round(clamp(out.subtitles.fontSize, 95, 130, 110));
      out.subtitles.fontWeight = resolveFontWeight(out.subtitles.fontId, 900, 'normal');
      out.subtitles.letterSpacing = -0.04;
    }
    const modi = new Set(segs.map((seg) => seg.segmentMode).filter(Boolean));
    if (mec.emphasisMechanic === 'word-pop') modi.add('word-pop');
    const mode = kinetic ? 'kinetic-stack' : out.subtitles.displayMode;
    out.rules = {
      usesHookTitle: mec.openingMechanic === 'hook-title' && out.hookTitle.enabled,
      usesCards: out.cards.enabled,
      openingMechanic: mec.openingMechanic,
      emphasisMechanic: mec.emphasisMechanic,
      captionFlow: {
        mode,
        maxWordsPerCue: Math.max(1, Math.min(8, Math.max(...segs.map((seg) => seg.words.length), out.subtitles.maxWordsPerLine))),
        stackVertical: kinetic,
        allowModeSwitch: modi.size > 1 || (kinetic && modi.has('word-pop')),
      },
    };
    if (!out.rules.usesHookTitle) out.hookTitle.enabled = false;
    if (!out.rules.usesCards) out.cards.enabled = false;
    if (out.rules.openingMechanic === 'hook-title' && !out.rules.usesHookTitle) out.rules.openingMechanic = 'subtitles-only';
    if (out.rules.emphasisMechanic === 'card' && !out.rules.usesCards) out.rules.emphasisMechanic = 'color-accent';
  }
  return out;
}

function promptRiparaZod({ rawStyle, zodErrors }) {
  return [
    'Il seguente StylePack JSON ha fallito la validazione Zod. Correggi SOLO i campi errati restituendo lo StylePack JSON valido completo.',
    `Catalogo chiuso FontId: ${FONT_IDS.join(', ')}.`,
    `Errori Zod: ${zodErrors}`,
    'JSON attuale:',
    JSON.stringify(rawStyle),
  ].join('\n');
}

function normalizzaCritica(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const diffs = Array.isArray(src.diffs)
    ? src.diffs
        .filter((d) => isPlainObject(d) && typeof d.path === 'string' && d.path.trim())
        .map((d) => ({
          path: d.path.trim().slice(0, 120),
          current: d.current ?? null,
          target: d.target ?? null,
          reason: String(d.reason || 'Allineamento visivo al riferimento').trim().slice(0, 300),
        }))
    : [];
  return CritiqueSchema.parse({
    score: Number(clamp(src.score, 0, 10, 5.0).toFixed(2)),
    summary: String(src.summary || 'Valutazione visiva completata.').trim().slice(0, 600),
    diffs,
    unsupportedFeatures: Array.isArray(src.unsupportedFeatures)
      ? src.unsupportedFeatures.map((s) => String(s || '').trim()).filter(Boolean)
      : [],
  });
}

async function costruisciSbsIterazione({ momenti, origFrames, cloneStills, outSbsJpg }) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-sbs-'));
  try {
    const pairs = momenti
      .map((m, i) => ({ label: `${m.label} · Orig | Clone`, orig: origFrames[i], clone: cloneStills[i] }))
      .filter((p) => p.orig && p.clone && fs.existsSync(p.orig) && fs.existsSync(p.clone));

    if (pairs.length === 0) {
      throw new Error('Nessuna coppia Orig/Clone valida per comporre il side-by-side');
    }

    if (pairs.length === 1) {
      return await componiSideBySideJpeg(pairs[0].orig, pairs[0].clone, outSbsJpg, {
        quality: 82,
        maxBytes: MAX_JPEG_BYTES,
      });
    }

    const pairJpgs = [];
    const labels = [];
    for (let i = 0; i < pairs.length; i += 1) {
      const pOut = path.join(tmpDir, `pair_${i}.jpg`);
      await componiSideBySideJpeg(pairs[i].orig, pairs[i].clone, pOut, {
        quality: 84,
        maxBytes: 600 * 1024,
        width: 1200,
      });
      pairJpgs.push(pOut);
      labels.push(pairs[i].label);
    }

    return await componiContactSheet(pairJpgs, outSbsJpg, {
      cols: 1,
      rows: pairJpgs.length,
      quality: 80,
      maxBytes: MAX_JPEG_BYTES,
      cellWidth: 1080,
      cellHeight: 960,
      labels,
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function clonaStile({
  input,
  styleId,
  outDir,
  maxIterations = 3,
  env = process.env,
  fetchImpl = globalThis.fetch,
  sleep = undefined,
  deps = {},
}) {
  const t0 = Date.now();
  const slug = String(styleId || 'stile-clonato').trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error(`styleId non valido: "${styleId}" (atteso slug lowercase, es. creator-x)`);
  }

  const resolvedOut = path.resolve(outDir);
  fs.mkdirSync(resolvedOut, { recursive: true });
  const autopsiaDir = path.join(resolvedOut, 'autopsia');

  // 1. Prepara video + Autopsia deterministica 30 fps
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-stile-work-'));
  const modelsUsed = [];
  // Ogni tentativo fallito (sanitizzato: model, status, latencyMs, imageKB, reason) finisce in report.json.
  const tentativiModelli = [];
  const raccogliTentativi = (lista, fase) => {
    for (const t of Array.isArray(lista) ? lista : []) tentativiModelli.push({ fase, ...t });
  };
  const allUnsupported = new Set();

  try {
    const prep = deps.preparaVideo
      ? deps.preparaVideo({ input, workDir })
      : preparaVideo({ input, workDir });

    const { autopsia } = deps.runAutopsia
      ? await deps.runAutopsia({ input: prep.normalizedPath, out: autopsiaDir })
      : await runAutopsiaPipeline({ input: prep.normalizedPath, out: autopsiaDir });
    console.log(`[stili:clona] [1/5] Autopsia 30fps ok (${autopsia.states?.length ?? 0} stati, ${autopsia.cuts?.count ?? 0} tagli)`);

    // 2. 1 sola chiamata Gemini su video+audio normalizzato
    const gemRes = deps.analizzaGemini
      ? await deps.analizzaGemini({ videoPath: prep.normalizedPath, autopsia })
      : await analizzaVideoConGemini({
          videoPath: prep.normalizedPath,
          autopsia,
          env,
          fetchImpl,
          ...(sleep ? { sleep } : {}),
        });
    modelsUsed.push(`gemini:${gemRes.model}`);
    raccogliTentativi(gemRes.tentativi, 'analisi');
    console.log(`[stili:clona] [2/5] Analisi Gemini ok (${gemRes.model})`);
    const geminiAnalysis = normalizzaAnalisiGemini(gemRes.analysis, autopsia);
    // Analisi completa solo nella cartella di lavoro (non va sul ramo bozza); nel log solo il riepilogo.
    fs.writeFileSync(path.join(resolvedOut, 'gemini.json'), `${JSON.stringify(geminiAnalysis, null, 2)}\n`, 'utf8');
    console.log(`[stili:clona] Gemini: ${riepilogoAnalisiGemini(geminiAnalysis)}`);
    for (const u of geminiAnalysis.unsupportedFeatures || []) allUnsupported.add(u);

    // 3. Ancore frame originali (usa anchorSec di Gemini se disponibili, altrimenti stati autopsia)
    const origAnchorDir = path.join(resolvedOut, 'orig_anchors');
    fs.mkdirSync(origAnchorDir, { recursive: true });
    const pickStatePath = (frac) => {
      const st = autopsia.states[Math.min(autopsia.states.length - 1, Math.floor(autopsia.states.length * frac))];
      return st ? path.join(autopsiaDir, st.rawFile) : null;
    };
    const extractOrFallback = (sec, outName, fallbackFrac) => {
      if (typeof sec === 'number' && Number.isFinite(sec) && fs.existsSync(prep.normalizedPath)) {
        const dest = path.join(origAnchorDir, outName);
        try {
          esportaFrameEsatto(prep.normalizedPath, Math.round(sec * TARGET_FPS), dest);
          return dest;
        } catch {
          // fotogramma non estraibile: si usa lo stato dell'autopsia più vicino
        }
      }
      return pickStatePath(fallbackFrac);
    };

    // FRAME 1/2/3: titolo (se c'è), segmenti di sottotitoli veri, card (se c'è).
    const momenti = momentiRappresentativi(geminiAnalysis, { fps: TARGET_FPS });
    const durataOrig = Number(autopsia.video?.durationSec) || null;
    const ripieghi = [0.2, 0.5, 0.8];
    const origFrames = momenti.map((m, i) => {
      const sec = typeof m.origSec === 'number' && durataOrig !== null
        ? Math.min(Math.max(0, m.origSec), Math.max(0, durataOrig - 0.1))
        : m.origSec;
      return extractOrFallback(sec, `orig_frame_${i + 1}.png`, ripieghi[i] ?? 0.5);
    });

    // 4. Sfondo da un fotogramma vero (sfocato e scurito) + override.json
    const backdropPath = path.join(resolvedOut, 'backdrop.png');
    const fotogrammaSfondo = origFrames.find((f) => f && fs.existsSync(f));
    if (fotogrammaSfondo) {
      await generaBackdropDaFrame(fotogrammaSfondo, backdropPath);
    } else {
      await sharp({ create: { width: 1080, height: 1920, channels: 3, background: '#1a1a1a' } }).png().toFile(backdropPath);
    }
    const overrideObj = costruisciOverrideDaGemini(geminiAnalysis.overrideTesti, 'backdrop.png');
    const overridePath = path.join(resolvedOut, 'override.json');
    fs.writeFileSync(overridePath, `${JSON.stringify(overrideObj, null, 2)}\n`, 'utf8');

    // 5. Generazione v0 (NVIDIA Vision in mode: "clone")
    const v0Images = [];
    for (const sheet of autopsia.contactSheets || []) {
      const p = path.join(autopsiaDir, sheet.file);
      if (fs.existsSync(p)) v0Images.push(await fileToJpegDataUrl(p, 1088, 80));
    }
    for (const key of ['hook', 'sub', 'card']) {
      const fInfo = autopsia.filmstrips?.[key];
      const p = fInfo ? path.join(autopsiaDir, fInfo.file) : null;
      if (p && fs.existsSync(p)) v0Images.push(await fileToJpegDataUrl(p, 1200, 74));
    }

    const callNim = deps.chiamaNvidiaNim
      ? deps.chiamaNvidiaNim
      : (opts) => chiamaNvidiaNim({ ...opts, env, fetchImpl, ...(sleep ? { sleep } : {}) });

    const v0Res = await callNim({
      role: 'vision',
      systemPrompt: 'Rispondi esclusivamente con un oggetto JSON StylePack valido.',
      userPrompt: promptGeneraV0({ styleId: slug, autopsia, geminiAnalysis }),
      images: v0Images,
      responseFormatJson: true,
    });
    modelsUsed.push(`${v0Res.provider}:${v0Res.model}`);
    raccogliTentativi(v0Res.tentativi, 'v0');
    console.log(`[stili:clona] [3/5] StylePack v0 generato (${v0Res.provider}:${v0Res.model})`);

    let candidateRaw = sanitizzaStylePack(v0Res.json, {
      styleId: slug,
      mode: 'clone',
      fallbackColors: autopsia.candidateHexColors || [],
      unsupportedFeatures: Array.from(allUnsupported),
    });

    let validated = StylePackSchema.safeParse(candidateRaw);
    if (!validated.success) {
      const zodErrText = validated.error.issues
        .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
        .join('; ');
      const repairRes = await callNim({
        role: 'code',
        systemPrompt: 'Ripara gli errori Zod nello StylePack JSON restituendo solo JSON valido.',
        userPrompt: promptRiparaZod({ rawStyle: candidateRaw, zodErrors: zodErrText }),
        responseFormatJson: true,
      });
      modelsUsed.push(`${repairRes.provider}:${repairRes.model}`);
      raccogliTentativi(repairRes.tentativi, 'riparazione');
      candidateRaw = sanitizzaStylePack(repairRes.json, {
        styleId: slug,
        mode: 'clone',
        fallbackColors: autopsia.candidateHexColors || [],
        unsupportedFeatures: Array.from(allUnsupported),
      });
      validated = StylePackSchema.safeParse(candidateRaw);
      if (!validated.success) {
        throw new Error(`StylePack v0 invalido anche dopo retry di riparazione: ${validated.error.message}`);
      }
    }

    let currentStyle = StylePackSchema.parse(applicaVincoliGemini(validated.data, geminiAnalysis));

    // 6. Loop visivo (1..maxIterations): si patcha sempre la migliore, early stop a >= EARLY_STOP_SCORE
    const renderStillsFn = deps.renderStills ?? renderizzaStillClone;
    const renderVideoFn = deps.renderVideo ?? renderizzaVideoClone;
    const composeVideoFn = deps.composeSideBySideVideo ?? componiVideoSideBySide;

    const filmstripJpegs = [];
    for (const key of ['hook', 'sub', 'card']) {
      const fInfo = autopsia.filmstrips?.[key];
      const p = fInfo ? path.join(autopsiaDir, fInfo.file) : null;
      // Copia leggera solo per il critico VLM (meno tile visivi e payload ~3-4x più piccolo).
      if (p && fs.existsSync(p)) filmstripJpegs.push(await fileToJpegDataUrl(p, VLM_MAX_WIDTH, 70));
    }

    let best = null;
    let earlyStopped = false;
    const iterationsLog = [];

    for (let iter = 1; iter <= maxIterations; iter += 1) {
      const iterDir = path.join(resolvedOut, `iter_${iter}`);
      fs.mkdirSync(iterDir, { recursive: true });
      const iterStylePath = path.join(iterDir, 'style.json');
      fs.writeFileSync(iterStylePath, `${JSON.stringify(currentStyle, null, 2)}\n`, 'utf8');

      // Render still chiave del clone
      const cloneStills = await renderStillsFn({
        styleFile: iterStylePath,
        overridePath,
        outDir: path.join(iterDir, 'stills'),
        frames: momenti.map((m) => m.cloneFrame),
      });

      // Contact sheet Side-by-Side JPEG (< 800 KB) con righello 100px
      const sbsPath = path.join(iterDir, 'sbs.jpg');
      await costruisciSbsIterazione({ momenti, origFrames, cloneStills, outSbsJpg: sbsPath });

      // Agente Critico (NVIDIA Vision)
      // sbs.jpg resta in alta qualità per Telegram; al VLM va una copia ridotta.
      const sbsDataUrl = await fileToJpegDataUrl(sbsPath, VLM_MAX_WIDTH, VLM_JPEG_QUALITY);
      const critRes = await callNim({
        timeoutMs: CRITICO_TIMEOUT_MS,
        role: 'vision',
        systemPrompt: 'Rispondi esclusivamente con JSON strutturato {score, summary, diffs, unsupportedFeatures}.',
        userPrompt: promptCritico({ styleJson: currentStyle, geminiAnalysis }),
        images: [sbsDataUrl, ...filmstripJpegs],
        responseFormatJson: true,
      });
      modelsUsed.push(`${critRes.provider}:${critRes.model}`);
      raccogliTentativi(critRes.tentativi, `critico-${iter}`);
      console.log(
        `[stili:clona] critico: ${JSON.stringify({ model: `${critRes.provider}:${critRes.model}`, latencyMs: critRes.latencyMs ?? null, imageKB: critRes.imageKB ?? null })}`,
      );

      const critique = normalizzaCritica(critRes.json);
      for (const u of critique.unsupportedFeatures) allUnsupported.add(u);
      fs.writeFileSync(path.join(iterDir, 'critique.json'), `${JSON.stringify(critique, null, 2)}\n`, 'utf8');

      const improved = !best || critique.score > best.score;
      if (improved) {
        best = {
          iter,
          score: critique.score,
          style: structuredClone(currentStyle),
          sbsPath,
          critique,
        };
      }

      iterationsLog.push({
        iter,
        score: critique.score,
        diffsCount: critique.diffs.length,
        summary: critique.summary,
        isBest: improved,
        criticModel: `${critRes.provider}:${critRes.model}`,
        latencyMs: critRes.latencyMs ?? null,
        imageKB: critRes.imageKB ?? null,
      });
      console.log(
        `[stili:clona] [4/5] Iterazione ${iter}/${maxIterations}: score ${critique.score}/10 (${critique.diffs.length} diff, ${critRes.provider}:${critRes.model})`,
      );

      if (critique.score >= EARLY_STOP_SCORE) {
        earlyStopped = true;
        break;
      }

      // Agente Patcher (NVIDIA Code): si riparte SEMPRE dalla migliore iterazione con i suoi diffs,
      // così un giro peggiore non diventa la nuova base.
      const diffsDaApplicare = best.critique.diffs;
      if (diffsDaApplicare.length === 0) {
        earlyStopped = true;
        break;
      }
      if (iter < maxIterations) {
        const patchRes = await callNim({
          role: 'code',
          systemPrompt: 'Restituisci esclusivamente un JSON Merge Patch parziale (RFC 7396) per i diffs richiesti.',
          userPrompt: promptPatcher({ styleJson: best.style, diffs: diffsDaApplicare }),
          responseFormatJson: true,
        });
        modelsUsed.push(`${patchRes.provider}:${patchRes.model}`);
        raccogliTentativi(patchRes.tentativi, 'patcher');

        const patchedRaw = applicaMergePatch(best.style, isPlainObject(patchRes.json) ? patchRes.json : {});
        const sanitized = sanitizzaStylePack(patchedRaw, {
          styleId: slug,
          mode: 'clone',
          fallbackColors: autopsia.candidateHexColors || [],
          unsupportedFeatures: Array.from(allUnsupported),
        });
        const reval = StylePackSchema.safeParse(sanitized);
        currentStyle = reval.success
          ? StylePackSchema.parse(applicaVincoliGemini(reval.data, geminiAnalysis))
          : structuredClone(best.style);
      }
    }

    // 7. Output Finale Unico dalla migliore iterazione (best-of rollback garantito)
    const finalStyle = StylePackSchema.parse(
      sanitizzaStylePack(best.style, {
        styleId: slug,
        mode: 'clone',
        fallbackColors: autopsia.candidateHexColors || [],
        unsupportedFeatures: Array.from(allUnsupported),
      }),
    );

    const finalStylePath = path.join(resolvedOut, 'style.json');
    fs.writeFileSync(finalStylePath, `${JSON.stringify(finalStyle, null, 2)}\n`, 'utf8');

    const finalSbsPath = path.join(resolvedOut, 'sbs_best.jpg');
    fs.copyFileSync(best.sbsPath, finalSbsPath);

    // Render 1 sola volta del video 6s del clone + hstack con i primi 6s originali
    console.log(`[stili:clona] [5/5] Render video side-by-side (best iter #${best.iter}, score ${best.score}/10)...`);
    const cloneVideoDir = path.join(resolvedOut, 'video_clone_tmp');
    const cloneVideoPath = await renderVideoFn({
      styleFile: finalStylePath,
      overridePath,
      outDir: cloneVideoDir,
    });
    const finalSbsMp4 = path.join(resolvedOut, 'preview_side_by_side.mp4');
    const videoInfo = await composeVideoFn(prep.normalizedPath, cloneVideoPath, finalSbsMp4, {
      hasAudio: prep.normalizedMeta.hasAudio,
    });
    fs.rmSync(cloneVideoDir, { recursive: true, force: true });

    const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(2));
    const report = {
      versione: '3.0.0',
      action: 'clona',
      styleId: slug,
      bestIteration: best.iter,
      bestScore: best.score,
      earlyStopped,
      iterations: iterationsLog,
      modelsUsed: Array.from(new Set(modelsUsed)),
      unsupportedFeatures: finalStyle.meta.unsupportedFeatures,
      warnings: prep.warnings,
      tentativiModelli,
      files: {
        style: 'style.json',
        sbsBest: 'sbs_best.jpg',
        previewSideBySide: 'preview_side_by_side.mp4',
        previewBytes: videoInfo.bytes,
      },
      elapsedSec,
    };

    const reportPath = path.join(resolvedOut, 'report.json');
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

    return {
      style: finalStyle,
      stylePath: finalStylePath,
      sbsBestPath: finalSbsPath,
      previewVideoPath: finalSbsMp4,
      reportPath,
      report,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
