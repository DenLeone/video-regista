// Fase 3 Clonatore di Stili — Analisi iniziale video+audio con 1 sola chiamata Gemini.
// Riceve il video normalizzato 1080x1920 (max 30s) + i numeri reali di autopsia.json + il catalogo FontId.
// Restituisce testi reali (overrideTesti), ancore temporali (anchorSec), motionAndFeel e unsupportedFeatures.
// Repo pubblico: mai loggare chiavi API o contenuti sensibili.
import fs from 'node:fs';
import { z } from 'zod';
import { FONT_IDS } from '../../stili/fonts.ts';
import {
  EntryAnimationTypeSchema,
  SubtitleDisplayModeSchema,
} from '../../stili/schema.ts';
import { estraiJsonDaTesto } from '../lib/nvidia-nim.mjs';

const DEFAULT_GEMINI_BASE = 'https://generativelanguage.googleapis.com';
const DEFAULT_GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
];
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const GeminiAnalysisSchema = z.object({
  overrideTesti: z.object({
    hookText: z.string().trim().min(1).max(120),
    hookAccentWord: z.string().trim().max(40).default(''),
    subtitleWords: z.array(z.string().trim().min(1).max(32)).min(3).max(20),
    activeWordIndex: z.number().int().min(0).max(19),
    cardTitle: z.string().trim().min(1).max(90),
    cardBody: z.string().trim().min(1).max(220),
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

export function normalizzaAnalisiGemini(raw, autopsia = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const ov = src.overrideTesti && typeof src.overrideTesti === 'object' ? src.overrideTesti : {};
  const anc = src.anchorSec && typeof src.anchorSec === 'object' ? src.anchorSec : {};
  const mf = src.motionAndFeel && typeof src.motionAndFeel === 'object' ? src.motionAndFeel : {};
  const sfx = mf.sfxProfile && typeof mf.sfxProfile === 'object' ? mf.sfxProfile : {};

  const rawWords = Array.isArray(ov.subtitleWords)
    ? ov.subtitleWords.map((w) => String(w || '').trim()).filter(Boolean).slice(0, 16)
    : [];
  const subtitleWords =
    rawWords.length >= 3
      ? rawWords
      : ['Cambiando', 'solo', 'questo', 'stile', 'cambia', 'tutto', 'il', 'video'];

  const activeWordIndex = Math.max(
    0,
    Math.min(subtitleWords.length - 1, Math.round(Number(ov.activeWordIndex) || 1)),
  );

  const dur = Number(autopsia?.video?.durationSec) || 30;
  const optSec = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? Number(clamp(n, 0, Math.min(30, dur), 0).toFixed(3)) : null;
  };

  const rawJumps = Array.isArray(mf.jumpCutZooms) ? mf.jumpCutZooms : [1.0, 1.08];
  const z0 = Number(clamp(rawJumps[0], 1.0, 1.35, 1.0).toFixed(3));
  const z1 = Number(clamp(rawJumps[1], 1.0, 1.35, 1.08).toFixed(3));

  const normalized = {
    overrideTesti: {
      hookText: String(ov.hookText || 'QUESTO TEST DIMOSTRA TUTTO').trim().slice(0, 120) || 'QUESTO TEST DIMOSTRA TUTTO',
      hookAccentWord: String(ov.hookAccentWord || '').trim().slice(0, 40),
      subtitleWords,
      activeWordIndex,
      cardTitle: String(ov.cardTitle || 'Dato chiave del video').trim().slice(0, 90) || 'Dato chiave del video',
      cardBody: String(ov.cardBody || 'Dettaglio visivo estratto dal riferimento.').trim().slice(0, 220) || 'Dettaglio visivo estratto dal riferimento.',
    },
    anchorSec: {
      hookSec: optSec(anc.hookSec),
      subSec: optSec(anc.subSec),
      cardSec: optSec(anc.cardSec),
    },
    motionAndFeel: {
      displayMode: pickEnum(
        mf.displayMode,
        ['single-word', 'highlight-line', 'progressive-build', 'active-pill'],
        'highlight-line',
      ),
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
        whooshOnCard: Boolean(sfx.whooshOnCard),
        popOnHook: sfx.popOnHook !== undefined ? Boolean(sfx.popOnHook) : true,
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
    'Restituisci SOLO un oggetto JSON valido con questa struttura esatta (nessun testo fuori dal JSON):',
    '{',
    '  "overrideTesti": {',
    '    "hookText": "testo reale del titolo hook iniziale (primi 3s), max 60 caratteri",',
    '    "hookAccentWord": "singola parola evidenziata nel titolo (o stringa vuota)",',
    '    "subtitleWords": ["8-12", "parole", "reali", "dei", "sottotitoli", "nei", "primi", "6-10s"],',
    '    "activeWordIndex": 2,',
    '    "cardTitle": "titolo breve di una card/inserto visto nel video (o breve dato reale)",',
    '    "cardBody": "breve frase descrittiva coerente con il video"',
    '  },',
    '  "anchorSec": {',
    '    "hookSec": 0.8,',
    '    "subSec": 1.6,',
    '    "cardSec": 4.2',
    '  },',
    '  "motionAndFeel": {',
    '    "displayMode": "single-word | highlight-line | progressive-build | active-pill",',
    '    "entryAnimationType": "none | pop | slide-up | fade | expo-out",',
    '    "entryDurationMs": 200,',
    '    "jumpCutZooms": [1.0, 1.08],',
    '    "punchInZoom": 1.15,',
    '    "punchInEverySec": 5,',
    '    "filmGrainOpacity": 0.04,',
    '    "sfxProfile": {',
    '      "whooshOnCard": false,',
    '      "popOnHook": true,',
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
}) {
  const fileMeta = await caricaVideoSuGeminiFileApi(videoPath, {
    apiKey,
    baseUrl,
    fetchImpl,
    sleep,
  });

  const prompt = costruisciPromptGemini(autopsia);
  let lastErr = null;

  try {
    for (const model of models) {
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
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
                maxOutputTokens: 2048,
                responseMimeType: 'application/json',
              },
            }),
          });

          const raw = await res.text();
          if (res.status === 429 || res.status === 503) {
            lastErr = new Error(`Gemini ${model} HTTP ${res.status}: ${raw.slice(0, 180)}`);
            if (attempt < maxRetries) {
              await sleep(baseDelayMs * Math.pow(2, attempt));
              continue;
            }
            break;
          }
          if (!res.ok) {
            lastErr = new Error(`Gemini ${model} HTTP ${res.status}: ${raw.slice(0, 180)}`);
            break;
          }
          const data = JSON.parse(raw);
          const text = (data?.candidates?.[0]?.content?.parts || [])
            .map((p) => p.text || '')
            .join('\n')
            .trim();
          const parsedJson = estraiJsonDaTesto(text);
          return {
            model,
            analysis: normalizzaAnalisiGemini(parsedJson, autopsia),
          };
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err));
          if (attempt < maxRetries) {
            await sleep(baseDelayMs * Math.pow(2, attempt));
            continue;
          }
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
  for (const apiKey of keys) {
    try {
      return await eseguiAnalisiConChiave({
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
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastErr || new Error('Analisi Gemini fallita');
}
