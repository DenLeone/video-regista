// Fase 3 Clonatore di Stili — Orchestratore AI a loop chiuso:
// Autopsia 30fps -> 1 chiamata Gemini (video+audio) -> backdrop anti-fantasma -> v0 NVIDIA Vision ->
// loop 1..maxIterations (render still -> side-by-side <800KB -> Critico Vision -> Patcher Code) con
// best-of rollback e early stop (>= 9.0) -> output finale style.json + report.json + sbs_best.jpg + preview_side_by_side.mp4.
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
import { chiamaNvidiaNim } from '../lib/nvidia-nim.mjs';
import { analizzaVideoConGemini } from './analizza-gemini.mjs';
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
const BLACKDEN_V1_PATH = path.join(ROOT, 'stili', 'blackden-v1', 'style.json');
const EARLY_STOP_SCORE = 9.0;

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

function defaultCloneBase(styleId) {
  const base = JSON.parse(fs.readFileSync(BLACKDEN_V1_PATH, 'utf8'));
  base.meta.id = styleId;
  base.meta.nome = styleId;
  base.meta.descrizione = `Stile clonato automaticamente (${styleId}).`;
  base.meta.creatoDa = 'clonato';
  base.meta.mode = 'clone';
  base.meta.fixture = false;
  base.meta.unsupportedFeatures = [];
  return base;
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

  const bgFallback = normalizzaHex(fallbackColors[0], '#141416');
  const accentFallback = normalizzaHex(fallbackColors[1], '#F5B041');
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
    enabled: h.enabled !== undefined ? Boolean(h.enabled) : true,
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
  const sDisplayMode = ['single-word', 'highlight-line', 'progressive-build', 'active-pill'].includes(s.displayMode)
    ? s.displayMode
    : 'highlight-line';

  const subObj = {
    fontId: sFont,
    fontSize: Math.round(clamp(s.fontSize, 24, 140, 60)),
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
    bgColor: normalizzaHex(c.bgColor, bgFallback),
    textColor: normalizzaHex(c.textColor, textFallback),
    accentColor: normalizzaHex(c.accentColor, accentFallback),
    kickerItalic: c.kickerItalic !== undefined ? Boolean(c.kickerItalic) : true,
    borderPx: Number(clamp(c.borderPx, 0, 16, 1).toFixed(1)),
    borderColor: normalizzaHex(c.borderColor, textFallback),
    borderRadius: Math.round(clamp(c.borderRadius, 0, 64, 16)),
    rotationDeg: Number(clamp(c.rotationDeg, -15, 15, 0).toFixed(2)),
    paddingPx: Math.round(clamp(c.paddingPx, 8, 96, 36)),
    shadow: sanitizeShadow(c.shadow, '0 16px 40px rgba(0, 0, 0, 0.55)'),
    entryAnimation: sanitizeAnim(c.entryAnimation, base.cards.entryAnimation),
  };
  if (c.secondaryAccentColor) cardObj.secondaryAccentColor = normalizzaHex(c.secondaryAccentColor, '#7FA6C9');
  if (c.kickerFontId) cardObj.kickerFontId = risolviFontId(c.kickerFontId, 'playfair-display');
  if (c.bodyFontId) cardObj.bodyFontId = risolviFontId(c.bodyFontId, sFont);
  if (c.monoFontId) cardObj.monoFontId = risolviFontId(c.monoFontId, 'jetbrains-mono');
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
    popOnHook: x.popOnHook !== undefined ? Boolean(x.popOnHook) : true,
    popOnActiveWord: Boolean(x.popOnActiveWord),
    gainDb: Number(clamp(x.gainDb, -40, 6, -16).toFixed(1)),
  };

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

export function costruisciOverrideDaGemini(overrideTesti, backdropFile = 'backdrop.png') {
  const wordsRaw = Array.isArray(overrideTesti?.subtitleWords) && overrideTesti.subtitleWords.length >= 3
    ? overrideTesti.subtitleWords.slice(0, 12)
    : ['Cambiando', 'solo', 'questo', 'file', 'cambia', 'lo', 'stile', 'intero'];

  // Distribuisce le parole tra 0.2s e 5.8s facendo cadere activeWordIndex intorno a t=1.5s (frame 45)
  const n = wordsRaw.length;
  const startTotal = 0.2;
  const endTotal = 5.8;
  const step = (endTotal - startTotal) / n;
  const words = wordsRaw.map((text, idx) => ({
    text,
    startSec: Number((startTotal + idx * step).toFixed(3)),
    endSec: Number((startTotal + (idx + 1) * step).toFixed(3)),
  }));

  const accentWords = overrideTesti?.hookAccentWord
    ? [String(overrideTesti.hookAccentWord).trim()]
    : [];

  return {
    timeline: {
      durationSec: 6.0,
      hook: {
        text: overrideTesti?.hookText || 'QUESTO TEST DIMOSTRA TUTTO',
        accentWords,
        startSec: 0,
        endSec: 2.5,
      },
      punchInAtSec: 2.5,
      punchInDurationSec: 1.0,
      words,
      card: {
        kicker: 'Prova visiva',
        metric: '1:1',
        title: overrideTesti?.cardTitle || 'Dato chiave del video',
        body: overrideTesti?.cardBody || 'Dettaglio visivo estratto dal riferimento.',
        startSec: 3.5,
        endSec: 4.9,
      },
    },
    backgroundImagePath: backdropFile,
    backgroundBlurPx: 0,
  };
}

async function fileToJpegDataUrl(filePath, maxWidth = 1088, quality = 78) {
  const buf = await sharp(filePath)
    .resize({ width: maxWidth, withoutEnlargement: true })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

export function renderizzaStillClone({ styleFile, overridePath, outDir, frames = '15,45,115' }) {
  fs.mkdirSync(outDir, { recursive: true });
  execFileSync(
    process.execPath,
    [
      path.join(ROOT, 'scripts', 'stili-preview.mjs'),
      `--style-file=${styleFile}`,
      '--mode=stills',
      `--frames=${frames}`,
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
  return {
    hookPng: findFrame(15),
    subPng: findFrame(45),
    cardPng: findFrame(115),
  };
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

function promptGeneraV0({ styleId, autopsia, geminiAnalysis }) {
  const fontSummary = FONT_IDS.map((id) => `${id} (weights: ${FONT_CATALOG[id].weights.join(',')})`).join('; ');
  return [
    'Sei un ingegnere di motion design. Devi generare il file StylePack JSON v0 che clona 1:1 lo stile grafico visibile nei contact sheet allegati.',
    `ID stile: "${styleId}". Imposta sempre meta.mode = "clone" e meta.creatoDa = "clonato".`,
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
    `CATALOGO CHIUSO FontId (USA SOLO QUESTI ID E PESI): ${fontSummary}`,
    '',
    'Leggi le coordinate X (0..1080) e Y (0..1920) direttamente dal righello 100px sulle immagini allegate.',
    'Restituisci SOLO un oggetto JSON valido conforme a StylePackSchema con blocchi:',
    'meta, canvas, hookTitle, subtitles, cards, motion, sfxProfile.',
  ].join('\n');
}

function promptCritico({ styleJson }) {
  return [
    'Sei un critico visivo spietato di motion design. Confronta ORIGINALE (sinistra) vs CLONE (destra) nelle immagini side-by-side con griglia righello 100px.',
    `Catalogo chiuso FontId ammessi: ${FONT_IDS.join(', ')}.`,
    'StylePack JSON attuale del CLONE:',
    JSON.stringify(styleJson),
    '',
    'Valuta fedeltà 1:1 su: posizione X/Y sul righello, font/peso/corsivo, dimensione, colore testo e parola attiva, stroke, ombra/box, displayMode sottotitoli, card e grana.',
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

async function costruisciSbsIterazione({ origFrames, cloneStills, outSbsJpg }) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-sbs-'));
  try {
    const pairs = [
      { label: 'HOOK · Orig | Clone', orig: origFrames.hookPng, clone: cloneStills.hookPng },
      { label: 'SUB · Orig | Clone', orig: origFrames.subPng, clone: cloneStills.subPng },
      { label: 'CARD · Orig | Clone', orig: origFrames.cardPng, clone: cloneStills.cardPng },
    ].filter((p) => p.orig && p.clone && fs.existsSync(p.orig) && fs.existsSync(p.clone));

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
    console.log(`[stili:clona] [2/5] Analisi Gemini ok (${gemRes.model})`);
    const geminiAnalysis = gemRes.analysis;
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
        esportaFrameEsatto(prep.normalizedPath, Math.round(sec * TARGET_FPS), dest);
        return dest;
      }
      return pickStatePath(fallbackFrac);
    };

    const origFrames = {
      hookPng: extractOrFallback(geminiAnalysis.anchorSec.hookSec, 'orig_hook.png', 0.05),
      subPng: extractOrFallback(geminiAnalysis.anchorSec.subSec, 'orig_sub.png', 0.35),
      cardPng: extractOrFallback(geminiAnalysis.anchorSec.cardSec, 'orig_card.png', 0.7),
    };

    // 4. Sfondo pulito anti-doppio-testo (backdrop.png) + override.json
    const backdropPath = path.join(resolvedOut, 'backdrop.png');
    await generaBackdropPulito(origFrames.hookPng, backdropPath);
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

    let currentStyle = validated.data;

    // 6. Loop Visivo Chiuso (1..maxIterations) con best-of rollback & early stop >= 9.0
    const renderStillsFn = deps.renderStills ?? renderizzaStillClone;
    const renderVideoFn = deps.renderVideo ?? renderizzaVideoClone;
    const composeVideoFn = deps.composeSideBySideVideo ?? componiVideoSideBySide;

    const filmstripJpegs = [];
    for (const key of ['hook', 'sub', 'card']) {
      const fInfo = autopsia.filmstrips?.[key];
      const p = fInfo ? path.join(autopsiaDir, fInfo.file) : null;
      if (p && fs.existsSync(p)) filmstripJpegs.push(await fileToJpegDataUrl(p, 1080, 70));
    }

    let best = null;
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
        frames: '15,45,115',
      });

      // Contact sheet Side-by-Side JPEG (< 800 KB) con righello 100px
      const sbsPath = path.join(iterDir, 'sbs.jpg');
      await costruisciSbsIterazione({ origFrames, cloneStills, outSbsJpg: sbsPath });

      // Agente Critico (NVIDIA Vision)
      const sbsDataUrl = await fileToJpegDataUrl(sbsPath, 1080, 80);
      const critRes = await callNim({
        role: 'vision',
        systemPrompt: 'Rispondi esclusivamente con JSON strutturato {score, summary, diffs, unsupportedFeatures}.',
        userPrompt: promptCritico({ styleJson: currentStyle }),
        images: [sbsDataUrl, ...filmstripJpegs],
        responseFormatJson: true,
      });
      modelsUsed.push(`${critRes.provider}:${critRes.model}`);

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
      });
      console.log(
        `[stili:clona] [4/5] Iterazione ${iter}/${maxIterations}: score ${critique.score}/10 (${critique.diffs.length} diff, ${critRes.provider}:${critRes.model})`,
      );

      if (critique.score >= EARLY_STOP_SCORE || critique.diffs.length === 0) {
        break;
      }

      // Agente Patcher (NVIDIA Code): JSON Merge Patch parziale solo sui campi in diffs
      if (iter < maxIterations) {
        const patchRes = await callNim({
          role: 'code',
          systemPrompt: 'Restituisci esclusivamente un JSON Merge Patch parziale (RFC 7396) per i diffs richiesti.',
          userPrompt: promptPatcher({ styleJson: currentStyle, diffs: critique.diffs }),
          responseFormatJson: true,
        });
        modelsUsed.push(`${patchRes.provider}:${patchRes.model}`);

        const patchedRaw = applicaMergePatch(currentStyle, isPlainObject(patchRes.json) ? patchRes.json : {});
        const sanitized = sanitizzaStylePack(patchedRaw, {
          styleId: slug,
          mode: 'clone',
          fallbackColors: autopsia.candidateHexColors || [],
          unsupportedFeatures: Array.from(allUnsupported),
        });
        const reval = StylePackSchema.safeParse(sanitized);
        if (reval.success) {
          currentStyle = reval.data;
        }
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
      earlyStopped: best.score >= EARLY_STOP_SCORE || best.critique.diffs.length === 0,
      iterations: iterationsLog,
      modelsUsed: Array.from(new Set(modelsUsed)),
      unsupportedFeatures: finalStyle.meta.unsupportedFeatures,
      warnings: prep.warnings,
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
