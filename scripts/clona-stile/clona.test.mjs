// Test unitari 100% offline per Fase 3 Clonatore di Stili:
// - client NVIDIA NIM (JSON extraction, backoff 429, fallback CODE -> CODE_FALLBACK -> Gemini);
// - analisi video+audio Gemini (mock File API + generateContent + DELETE);
// - backdrop anti-doppio-testo (nessun testo fantasma nel centro);
// - JSON Merge Patch parziale + sanitizzazione Zod su fontId/pesi/hex invalidi;
// - loop chiuso 3 iterazioni con best-of rollback (7.0 -> 8.8 -> 6.5 => sceglie iter 2);
// - early stop quando score >= 9.0 (Patcher non chiamato);
// - rifinisciStile (mode: clone) e personalizzaStile (mode: produzione + clamp zone.json);
// - CLI unificata + salvaStileInLibreria + componiVideoSideBySide.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { StylePackSchema } from '../../stili/schema.ts';
import {
  chiamaNvidiaNim,
  DEFAULT_NVIDIA_MODEL_CODE,
  DEFAULT_NVIDIA_MODEL_CODE_FALLBACK,
  DEFAULT_NVIDIA_MODEL_VISION,
  DEFAULT_NVIDIA_MODEL_VISION_FALLBACK,
  estraiJsonDaTesto,
  motivoSicuro,
} from '../lib/nvidia-nim.mjs';
import { analizzaVideoConGemini, inizioBuco, MAX_SEGMENTI, unisciSegmenti } from './analizza-gemini.mjs';
import { parseCliArgs, salvaStileInLibreria } from './cli.mjs';
import {
  applicaMergePatch,
  applicaVincoliGemini,
  clonaStile,
  componiVideoSideBySide,
  costruisciOverrideDaGemini,
  defaultCloneBase,
  generaBackdropPulito,
  momentiRappresentativi,
  sanitizzaStylePack,
} from './clona.mjs';
import { MAX_JPEG_BYTES } from './griglia.mjs';
import { personalizzaStile, rifinisciStile } from './modifica.mjs';
import { trovaFfmpeg } from './scarica.mjs';

function makeResponse(status, body, headers = {}) {
  const textBody = typeof body === 'string' ? body : JSON.stringify(body);
  const lowerHeaders = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]),
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) => lowerHeaders[String(name).toLowerCase()] ?? null,
    },
    text: async () => textBody,
    json: async () => JSON.parse(textBody),
  };
}

async function creaFrameSintetico(outPng, { bgHex = '#1A2230', textBandColor = null } = {}) {
  const overlay = textBandColor
    ? `<rect x="120" y="340" width="840" height="220" fill="${textBandColor}" />
       <rect x="140" y="1220" width="800" height="180" fill="${textBandColor}" />`
    : '';
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">
      <rect width="1080" height="1920" fill="${bgHex}" />
      ${overlay}
    </svg>`,
  );
  await sharp(svg).png().toFile(outPng);
  return outPng;
}

async function creaMiniMp4Sintetico(outMp4, bgHex = '#141416') {
  const ffmpeg = trovaFfmpeg();
  const framePng = `${outMp4}.png`;
  await sharp({
    create: { width: 360, height: 640, channels: 3, background: bgHex },
  })
    .png()
    .toFile(framePng);
  try {
    execFileSync(
      ffmpeg,
      [
        '-y',
        '-v',
        'error',
        '-loop',
        '1',
        '-framerate',
        '30',
        '-i',
        framePng,
        '-t',
        '1.5',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'ultrafast',
        outMp4,
      ],
      { stdio: 'pipe' },
    );
  } finally {
    fs.rmSync(framePng, { force: true });
  }
  return outMp4;
}

// ── 1. Client NVIDIA NIM: JSON extraction, backoff 429, fallback chain ──

test('estraiJsonDaTesto estrae JSON anche con blocchi <think>, markdown fence o prosa', () => {
  const rawThink = '<think>ragiono sui pixel...</think>\n```json\n{"score": 8.5, "diffs": []}\n```';
  assert.deepEqual(estraiJsonDaTesto(rawThink), { score: 8.5, diffs: [] });

  const rawProse = 'Ecco il patch richiesto: {"subtitles": {"y": 1440}} grazie!';
  assert.deepEqual(estraiJsonDaTesto(rawProse), { subtitles: { y: 1440 } });
});

test('chiamaNvidiaNim applica backoff esponenziale su HTTP 429 e poi risponde', async () => {
  let calls = 0;
  const waits = [];
  const mockFetch = async () => {
    calls += 1;
    if (calls <= 2) {
      return makeResponse(429, { error: 'rate limited' });
    }
    return makeResponse(200, {
      choices: [{ message: { content: '{"ok": true, "step": 3}' } }],
    });
  };

  const res = await chiamaNvidiaNim({
    role: 'code',
    userPrompt: 'test',
    env: { NVIDIA_API_KEY: 'test-key-fake' },
    fetchImpl: mockFetch,
    sleep: async (ms) => waits.push(ms),
    baseDelayMs: 100,
    maxRetries: 3,
    allowGeminiFallback: false,
  });

  assert.equal(calls, 3);
  assert.deepEqual(waits, [100, 200]);
  assert.equal(res.provider, 'nvidia');
  assert.equal(res.model, DEFAULT_NVIDIA_MODEL_CODE);
  assert.deepEqual(res.json, { ok: true, step: 3 });
});

test('chiamaNvidiaNim fa fallback CODE -> CODE_FALLBACK -> Gemini su errori persistenti', async () => {
  const visited = [];
  const mockFetch = async (url, opts) => {
    const parsedBody = opts?.body ? JSON.parse(opts.body) : {};
    if (String(url).includes('nvidia.com')) {
      visited.push(`nvidia:${parsedBody.model}`);
      if (parsedBody.model === DEFAULT_NVIDIA_MODEL_CODE) {
        return makeResponse(500, 'internal error');
      }
      if (parsedBody.model === DEFAULT_NVIDIA_MODEL_CODE_FALLBACK) {
        return makeResponse(404, 'model slug changed');
      }
    }
    if (String(url).includes('generativelanguage.googleapis.com')) {
      visited.push('gemini');
      return makeResponse(200, {
        candidates: [{ content: { parts: [{ text: '{"patched": true}' }] } }],
      });
    }
    return makeResponse(500, 'unexpected');
  };

  const res = await chiamaNvidiaNim({
    role: 'code',
    userPrompt: 'applica patch',
    env: {
      NVIDIA_API_KEY: 'test-nvidia-fake',
      GEMINI_API_KEY: 'test-gemini-fake',
    },
    fetchImpl: mockFetch,
    sleep: async () => {},
    baseDelayMs: 10,
    maxRetries: 1,
  });

  assert.deepEqual(visited, [
    `nvidia:${DEFAULT_NVIDIA_MODEL_CODE}`,
    `nvidia:${DEFAULT_NVIDIA_MODEL_CODE_FALLBACK}`,
    'gemini',
  ]);
  assert.equal(res.provider, 'gemini-fallback');
  assert.deepEqual(res.json, { patched: true });
  assert.equal(res.fallbackChain.length, 2);
});

test('chiamaNvidiaNim passa subito a Gemini se manca NVIDIA_API_KEY', async () => {
  const mockFetch = async (url) => {
    assert.ok(String(url).includes('generativelanguage.googleapis.com'));
    return makeResponse(200, {
      candidates: [{ content: { parts: [{ text: '{"via":"gemini"}' }] } }],
    });
  };

  const res = await chiamaNvidiaNim({
    role: 'vision',
    userPrompt: 'analizza',
    env: { GEMINI_API_KEY: 'test-gemini-fake' },
    fetchImpl: mockFetch,
    sleep: async () => {},
  });

  assert.equal(res.provider, 'gemini-fallback');
  assert.deepEqual(res.json, { via: 'gemini' });
  assert.equal(res.model, 'gemini-flash-latest');
  assert.match(res.fallbackChain[0], /NVIDIA_API_KEY assente/);
});

test('chiamaNvidiaNim fallback Gemini ruota modello su 404 e chiave GRATIS -> GEMINI_API_KEY su 503', async () => {
  const attempts = [];
  const mockFetch = async (url, opts) => {
    const key = opts?.headers?.['x-goog-api-key'] || '';
    const model = /\/models\/([^:]+):/.exec(String(url))?.[1] || '';
    attempts.push(`${key}:${model}`);
    if (key === 'key-gratis' && model === 'gemini-flash-latest') {
      return makeResponse(404, '{"error":{"code":404,"message":"model retired"}}');
    }
    if (key === 'key-gratis' && (model === 'gemini-3.5-flash-lite' || model === 'gemini-flash-lite-latest')) {
      return makeResponse(503, '{"error":{"code":503,"message":"high demand"}}');
    }
    if (key === 'key-paid' && model === 'gemini-flash-latest') {
      return makeResponse(200, {
        candidates: [{ content: { parts: [{ text: '{"ok":true,"source":"paid"}' }] } }],
      });
    }
    return makeResponse(500, 'unexpected');
  };

  const res = await chiamaNvidiaNim({
    role: 'vision',
    userPrompt: 'critica',
    env: { GEMINI_API_KEY_GRATIS: 'key-gratis', GEMINI_API_KEY: 'key-paid' },
    fetchImpl: mockFetch,
    sleep: async () => {},
    baseDelayMs: 5,
    maxRetries: 1,
  });

  assert.equal(res.provider, 'gemini-fallback');
  assert.equal(res.model, 'gemini-flash-latest');
  assert.deepEqual(res.json, { ok: true, source: 'paid' });
  assert.ok(attempts.includes('key-gratis:gemini-flash-latest'));
  assert.ok(attempts.includes('key-gratis:gemini-3.5-flash-lite'));
  assert.ok(attempts.includes('key-gratis:gemini-flash-lite-latest'));
  assert.ok(attempts.includes('key-paid:gemini-flash-latest'));
});

// ── 2. Analisi Video+Audio Gemini (mock File API) ──

test('analizzaVideoConGemini carica il file, esegue 1 chiamata e cancella il file remoto', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-gem-test-'));
  try {
    const fakeMp4 = path.join(tmpDir, 'sample.mp4');
    fs.writeFileSync(fakeMp4, Buffer.from('000000206674797069736f6d', 'hex'));

    let deletedRemote = false;
    let pollCount = 0;

    const mockFetch = async (url, opts = {}) => {
      const method = (opts.method || 'GET').toUpperCase();
      if (String(url).includes('/upload/v1beta/files')) {
        return makeResponse(200, {}, { 'x-goog-upload-url': 'https://mock.upload/session-1' });
      }
      if (String(url) === 'https://mock.upload/session-1') {
        return makeResponse(200, {
          file: { name: 'files/mock123', uri: 'https://mock.uri/files/mock123', state: 'PROCESSING' },
        });
      }
      if (method === 'GET' && String(url).endsWith('/v1beta/files/mock123')) {
        pollCount += 1;
        return makeResponse(200, {
          name: 'files/mock123',
          uri: 'https://mock.uri/files/mock123',
          state: 'ACTIVE',
        });
      }
      if (method === 'POST' && String(url).includes(':generateContent')) {
        return makeResponse(200, {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      overrideTesti: {
                        hookText: 'NON CREDERAI A QUESTO',
                        hookAccentWord: 'QUESTO',
                        subtitleWords: ['Questo', 'test', 'estrae', 'ogni', 'dettaglio', 'visivo'],
                        activeWordIndex: 2,
                        cardTitle: 'Risultato reale',
                        cardBody: 'Confronto diretto sul riferimento.',
                      },
                      anchorSec: { hookSec: 0.7, subSec: 1.8, cardSec: 4.1 },
                      motionAndFeel: {
                        displayMode: 'active-pill',
                        entryAnimationType: 'pop',
                        entryDurationMs: 180,
                        jumpCutZooms: [1.0, 1.07],
                        punchInZoom: 1.16,
                        punchInEverySec: 4.5,
                        filmGrainOpacity: 0.03,
                        sfxProfile: {
                          whooshOnCard: true,
                          popOnHook: true,
                          popOnActiveWord: false,
                          gainDb: -15,
                        },
                      },
                      unsupportedFeatures: ['testo dietro la testa con rotoscoping'],
                    }),
                  },
                ],
              },
            },
          ],
        });
      }
      if (method === 'DELETE' && String(url).endsWith('/v1beta/files/mock123')) {
        deletedRemote = true;
        return makeResponse(200, {});
      }
      throw new Error(`Unexpected mockFetch call: ${method} ${url}`);
    };

    const res = await analizzaVideoConGemini({
      videoPath: fakeMp4,
      autopsia: { video: { durationSec: 12 }, cuts: { cutsSec: [2.4] }, audio: {}, colorsByRegion: {} },
      env: { GEMINI_API_KEY: 'test-gemini-fake' },
      fetchImpl: mockFetch,
      sleep: async () => {},
    });

    assert.equal(pollCount, 1);
    assert.equal(deletedRemote, true);
    assert.equal(res.analysis.overrideTesti.hookText, 'NON CREDERAI A QUESTO');
    assert.equal(res.analysis.motionAndFeel.displayMode, 'active-pill');
    assert.deepEqual(res.analysis.unsupportedFeatures, ['testo dietro la testa con rotoscoping']);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('analizzaVideoConGemini riprova HTTP 503 con backoff e fa fallback da GEMINI_API_KEY_GRATIS a GEMINI_API_KEY', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-gem-503-'));
  try {
    const fakeMp4 = path.join(tmpDir, 'sample.mp4');
    fs.writeFileSync(fakeMp4, Buffer.from('000000206674797069736f6d', 'hex'));

    const waits = [];
    const keysUsed = [];
    const mockFetch = async (url, opts = {}) => {
      const method = (opts.method || 'GET').toUpperCase();
      const key = opts.headers?.['x-goog-api-key'] || '';
      if (String(url).includes('/upload/v1beta/files')) {
        return makeResponse(200, {}, { 'x-goog-upload-url': `https://mock.upload/${key}` });
      }
      if (String(url).startsWith('https://mock.upload/')) {
        return makeResponse(200, {
          file: { name: `files/${key}`, uri: `https://mock.uri/${key}`, state: 'ACTIVE' },
        });
      }
      if (method === 'DELETE') return makeResponse(200, {});
      if (method === 'POST' && String(url).includes(':generateContent')) {
        keysUsed.push(key);
        if (key === 'free-key') {
          return makeResponse(503, '{"error":{"code":503,"message":"high demand"}}');
        }
        return makeResponse(200, {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      overrideTesti: {
                        hookText: 'FALLBACK PAGATO OK',
                        hookAccentWord: 'OK',
                        subtitleWords: ['Fallback', 'su', 'chiave', 'pagata', 'riuscito'],
                        activeWordIndex: 1,
                        cardTitle: 'OK',
                        cardBody: 'Funziona.',
                      },
                      anchorSec: { hookSec: 0.5, subSec: 1.5, cardSec: 3.5 },
                      motionAndFeel: {
                        displayMode: 'highlight-line',
                        entryAnimationType: 'pop',
                        entryDurationMs: 180,
                        jumpCutZooms: [1.0, 1.08],
                        punchInZoom: 1.15,
                        punchInEverySec: 5,
                        filmGrainOpacity: 0,
                        sfxProfile: { whooshOnCard: false, popOnHook: true, popOnActiveWord: false, gainDb: -16 },
                      },
                      unsupportedFeatures: [],
                    }),
                  },
                ],
              },
            },
          ],
        });
      }
      throw new Error(`Unexpected mock call: ${method} ${url}`);
    };

    const res = await analizzaVideoConGemini({
      videoPath: fakeMp4,
      autopsia: { video: { durationSec: 10 }, cuts: { cutsSec: [] }, audio: {}, colorsByRegion: {} },
      env: {
        GEMINI_API_KEY_GRATIS: 'free-key',
        GEMINI_API_KEY: 'paid-key',
        CLONA_GEMINI_MODELS: 'gemini-2.5-flash,gemini-2.5-flash-lite',
      },
      fetchImpl: mockFetch,
      sleep: async (ms) => waits.push(ms),
      maxRetries: 1,
      baseDelayMs: 50,
    });

    assert.ok(waits.includes(50), 'deve attendere backoff su 503');
    assert.ok(keysUsed.includes('free-key') && keysUsed.includes('paid-key'), 'deve fare fallback da free-key a paid-key');
    assert.equal(res.analysis.overrideTesti.hookText, 'FALLBACK PAGATO OK');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ── 3. Backdrop anti-doppio-testo ──

test('generaBackdropPulito produce 1080x1920 fedele ai margini senza scritte fantasma al centro', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-backdrop-'));
  try {
    const origHook = path.join(tmpDir, 'orig_hook.png');
    const backdrop = path.join(tmpDir, 'backdrop.png');
    // Sfondo scuro #1A2230 con blocchi testo bianchissimi #FFFFFF al centro
    await creaFrameSintetico(origHook, { bgHex: '#1A2230', textBandColor: '#FFFFFF' });

    const info = await generaBackdropPulito(origHook, backdrop);
    const meta = await sharp(backdrop).metadata();
    assert.equal(meta.width, 1080);
    assert.equal(meta.height, 1920);
    assert.equal(info.palette.top, '#1a2230');

    // Verifica che nel centro (dove prima c'era il blocco bianco #FFFFFF a y=340..560) non resti alcun pixel bianco fantasma
    const centerSample = await sharp(backdrop)
      .extract({ left: 300, top: 400, width: 480, height: 120 })
      .stats();
    assert.ok(
      centerSample.channels[0].max < 90 && centerSample.channels[1].max < 90,
      `Trovati pixel chiari fantasma nel centro del backdrop: max R=${centerSample.channels[0].max}`,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ── 4. JSON Merge Patch parziale + Sanitizzazione Zod ──

test('applicaMergePatch aggiorna solo i campi in patch e sanitizzaStylePack ripara font/pesi/hex invalidi', () => {
  const dirty = sanitizzaStylePack(
    {
      hookTitle: {
        fontId: 'font-inventato-inesistente',
        fontWeight: 950,
        color: '#fff',
        accentColor: 'ffe600',
        y: 160,
      },
      subtitles: {
        fontId: 'anton', // Anton supporta solo weight 400
        fontWeight: 900,
        y: 1680,
      },
      motion: {
        punchInZoom: 4.5, // fuori limite max 1.5
        filmGrainOpacity: 0.9, // fuori limite max 0.25
      },
    },
    { styleId: 'creator-clean', mode: 'clone' },
  );

  const parsed = StylePackSchema.parse(dirty);
  assert.equal(parsed.meta.mode, 'clone');
  assert.equal(parsed.hookTitle.fontId, 'montserrat');
  assert.equal(parsed.hookTitle.color, '#FFFFFF');
  assert.equal(parsed.hookTitle.accentColor, '#FFE600');
  assert.equal(parsed.subtitles.fontId, 'anton');
  assert.equal(parsed.subtitles.fontWeight, 400);
  assert.equal(parsed.subtitles.y, 1680); // consentito in mode: clone
  assert.equal(parsed.motion.punchInZoom, 1.5);
  assert.equal(parsed.motion.filmGrainOpacity, 0.25);

  const patched = applicaMergePatch(parsed, {
    subtitles: { y: 1440, activeWordColor: '#00FF88' },
  });
  assert.equal(patched.subtitles.y, 1440);
  assert.equal(patched.subtitles.activeWordColor, '#00FF88');
  assert.equal(patched.subtitles.fontId, 'anton'); // campo non toccato preservato
  assert.equal(patched.hookTitle.y, 160); // blocco non toccato preservato
});

// ── 5. Loop Chiuso 3 iterazioni con Best-of Rollback + Early Stop ──

async function creaFixtureAutopsia(tmpDir) {
  const autopsiaDir = path.join(tmpDir, 'autopsia');
  fs.mkdirSync(path.join(autopsiaDir, 'raw'), { recursive: true });
  const rawHook = path.join(autopsiaDir, 'raw', 'state_01.png');
  const rawSub = path.join(autopsiaDir, 'raw', 'state_02.png');
  const rawCard = path.join(autopsiaDir, 'raw', 'state_03.png');
  await creaFrameSintetico(rawHook, { bgHex: '#181E2B', textBandColor: '#FFFFFF' });
  await creaFrameSintetico(rawSub, { bgHex: '#181E2B', textBandColor: '#FFE600' });
  await creaFrameSintetico(rawCard, { bgHex: '#181E2B', textBandColor: '#7FA6C9' });

  const sheetJpg = path.join(autopsiaDir, 'contact_griglia_01.jpg');
  await sharp(rawHook).resize(540, 960).jpeg({ quality: 75 }).toFile(sheetJpg);

  const fakeCloneStill = path.join(tmpDir, 'clone_still.png');
  await creaFrameSintetico(fakeCloneStill, { bgHex: '#181E2B', textBandColor: '#F4F1EA' });

  const fakeMp4 = path.join(tmpDir, 'fake.mp4');
  fs.writeFileSync(fakeMp4, Buffer.from('mock-mp4-bytes'));

  const autopsia = {
    video: { width: 1080, height: 1920, fps: 30, durationSec: 6, hasAudio: false },
    cuts: { cutsSec: [2.5], avgShotDurationSec: 3.0 },
    audio: { sfxSyncedToCutsRatio: 0.5, sfxSyncedToGraphicsRatio: 0.5 },
    colorsByRegion: { hook: ['#FFFFFF'], subtitles: ['#FFE600'], cards: ['#7FA6C9'] },
    candidateHexColors: ['#181E2B', '#FFE600', '#FFFFFF'],
    states: [
      { id: 'state_01', rawFile: 'raw/state_01.png', gridFile: 'griglia/state_01.png', frameIdx: 15, timeSec: 0.5 },
      { id: 'state_02', rawFile: 'raw/state_02.png', gridFile: 'griglia/state_02.png', frameIdx: 45, timeSec: 1.5 },
      { id: 'state_03', rawFile: 'raw/state_03.png', gridFile: 'griglia/state_03.png', frameIdx: 115, timeSec: 3.83 },
    ],
    filmstrips: {},
    contactSheets: [{ file: 'contact_griglia_01.jpg', kind: 'griglia', bytes: fs.statSync(sheetJpg).size }],
  };

  return { autopsia, fakeCloneStill, fakeMp4 };
}

test('clonaStile: loop dalla migliore (7.0 -> 8.2 -> 6.5 -> 7.5), niente titolo/card se Gemini non li vede', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-rollback-'));
  try {
    const { autopsia, fakeCloneStill, fakeMp4 } = await creaFixtureAutopsia(tmpDir);
    const outDir = path.join(tmpDir, 'out');
    let visionCall = 0;
    let codeCall = 0;
    const patcherInputs = [];
    const criticPrompts = [];
    const stillFrames = [];

    const mockNim = async ({ role, userPrompt }) => {
      if (role === 'vision') {
        visionCall += 1;
        if (visionCall === 1) {
          // v0 iniziale
          return {
            provider: 'nvidia',
            model: 'mock-vision',
            json: {
              hookTitle: { fontId: 'montserrat', fontWeight: 900, y: 260, color: '#FFFFFF', accentColor: '#FFE600' },
              subtitles: { fontId: 'montserrat', fontWeight: 800, y: 1300, activeWordColor: '#FFE600' },
            },
          };
        }
        // Iter 1 = 7.0, Iter 2 = 8.2 (BEST), Iter 3 = 6.5 (regressione), Iter 4 = 7.5
        const scores = [7.0, 8.2, 6.5, 7.5];
        const targets = [1420, 1580, 1500, 1420];
        const idx = visionCall - 2;
        criticPrompts.push(userPrompt);
        return {
          provider: 'nvidia',
          model: 'mock-vision',
          json: {
            score: scores[idx],
            summary: `Iterazione ${idx + 1} valutata`,
            diffs: [
              {
                path: 'subtitles.y',
                current: 1300,
                target: targets[idx],
                reason: `Sposta sottotitoli a y=${targets[idx]}`,
              },
            ],
            unsupportedFeatures: idx === 0 ? ['particelle 3D custom'] : [],
          },
        };
      }

      // Agente Patcher (role === 'code'): si salva lo StylePack ricevuto
      codeCall += 1;
      const righe = userPrompt.split('\n');
      patcherInputs.push(JSON.parse(righe[righe.indexOf('StylePack JSON corrente:') + 1]));
      return {
        provider: 'nvidia',
        model: 'mock-code',
        json: { subtitles: { y: [1420, 1580, 1500][codeCall - 1] } },
      };
    };

    const res = await clonaStile({
      input: fakeMp4,
      styleId: 'creator-rollback',
      outDir,
      maxIterations: 4,
      deps: {
        preparaVideo: () => ({
          normalizedPath: fakeMp4,
          normalizedMeta: { width: 1080, height: 1920, fps: 30, durationSec: 6, hasAudio: false },
          warnings: [],
        }),
        runAutopsia: async ({ out }) => {
          fs.cpSync(path.join(tmpDir, 'autopsia'), out, { recursive: true });
          return { autopsia };
        },
        analizzaGemini: async () => ({
          model: 'gemini-2.5-flash',
          analysis: {
            overrideTesti: {
              hasHookTitle: false,
              hookText: null,
              hookAccentWord: null,
              subtitleWords: ['Uno', 'due', 'tre', 'quattro', 'cinque', 'sei'],
              activeWordIndex: 2,
              hasCard: false,
              cardTitle: null,
              cardBody: null,
              sampleSegments: [
                { words: ['QUESTO', 'CAMBIA', 'TUTTO'], accentWords: ['cambia'], startSec: 0.4 },
                { words: ['DAVVERO', 'TUTTO'], accentWords: [], startSec: 2.1 },
                { words: ['GUARDA', 'QUI'], accentWords: ['QUI'], startSec: 4.0 },
              ],
            },
            tipografia: {
              layoutType: 'kinetic-stack',
              fontFamilyGuess: 'Montserrat Black',
              fontId: 'montserrat',
              fontWeight: 900,
              uppercase: true,
              lineHeightFeel: 'overlapping',
              primaryTextColor: '#FFFFFF',
              secondaryAccentColor: '#7FC8FF',
              textPositionYPercent: 50,
              alignment: 'center',
            },
            anchorSec: { hookSec: null, subSec: null, cardSec: null },
            motionAndFeel: {
              displayMode: 'highlight-line',
              entryAnimationType: 'pop',
              entryDurationMs: 180,
              jumpCutZooms: [1.0, 1.08],
              punchInZoom: 1.16,
              punchInEverySec: 5,
              filmGrainOpacity: 0.02,
              sfxProfile: { whooshOnCard: false, popOnHook: true, popOnActiveWord: false, gainDb: -16 },
            },
            unsupportedFeatures: [],
          },
        }),
        chiamaNvidiaNim: mockNim,
        renderStills: async ({ frames }) => {
          stillFrames.push(frames);
          return frames.map(() => fakeCloneStill);
        },
        renderVideo: async ({ outDir: vOut }) => {
          fs.mkdirSync(vOut, { recursive: true });
          const p = path.join(vOut, 'clone.mp4');
          fs.writeFileSync(p, Buffer.from('clone-mp4'));
          return p;
        },
        composeSideBySideVideo: async (_orig, cloneVid, outMp4) => {
          fs.copyFileSync(cloneVid, outMp4);
          return { outMp4, stacked: true, bytes: fs.statSync(outMp4).size };
        },
      },
    });

    assert.equal(res.report.bestIteration, 2);
    assert.equal(res.report.bestScore, 8.2);
    assert.equal(res.report.earlyStopped, false);
    assert.equal(res.report.iterations.length, 4);
    assert.equal(codeCall, 3);

    // Il patcher riparte sempre dalla migliore: dopo l'iter 3 (6.5, y=1580) riceve ancora lo stile dell'iter 2 (y=1420).
    assert.equal(patcherInputs[0].subtitles.y, 1300);
    assert.equal(patcherInputs[1].subtitles.y, 1420);
    assert.equal(patcherInputs[2].subtitles.y, 1420);
    assert.notEqual(patcherInputs[2].subtitles.y, 1580);

    // Best-of rollback verificato: il style.json finale ha subtitles.y dell'iter 2 (1420), NON dell'iter 3 (1580)!
    assert.equal(res.style.subtitles.y, 1420);

    // Niente titolo né card se Gemini non li vede; layout impilato forzato da Gemini.
    assert.equal(res.style.hookTitle.enabled, false);
    assert.equal(res.style.cards.enabled, false);
    assert.equal(res.style.subtitles.displayMode, 'kinetic-stack');
    assert.equal(res.style.subtitles.lineHeight, 0.78);
    assert.equal(res.style.subtitles.accentColor, '#7FC8FF');
    const override = JSON.parse(fs.readFileSync(path.join(outDir, 'override.json'), 'utf8'));
    assert.equal(override.timeline.hook, null);
    assert.equal(override.timeline.card, null);
    assert.deepEqual(
      override.timeline.words.map((w) => w.text),
      ['QUESTO', 'CAMBIA', 'TUTTO', 'DAVVERO', 'TUTTO', 'GUARDA', 'QUI'],
    );
    assert.deepEqual(override.timeline.words.filter((w) => w.accent).map((w) => w.text), ['CAMBIA', 'QUI']);
    const overrideTesto = JSON.stringify(override);
    assert.ok(!overrideTesto.includes('Prova visiva'));
    assert.ok(!overrideTesto.includes('1:1'));

    // 3 momenti FRAME 1/2/3, tutti sottotitoli (niente titolo né card), e dati Gemini al critico.
    assert.equal(stillFrames[0].length, 3);
    assert.equal(new Set(stillFrames[0]).size, 3);
    assert.ok(criticPrompts[0].includes('"layoutType":"kinetic-stack"'));
    assert.ok(criticPrompts[0].includes('"hasHookTitle":false'));
    assert.ok(fs.existsSync(path.join(outDir, 'gemini.json')));
    assert.equal(res.style.meta.mode, 'clone');
    assert.deepEqual(res.style.meta.unsupportedFeatures, ['particelle 3D custom']);

    assert.ok(fs.existsSync(res.stylePath));
    assert.ok(fs.existsSync(res.reportPath));
    assert.ok(fs.existsSync(res.sbsBestPath));
    assert.ok(fs.statSync(res.sbsBestPath).size <= MAX_JPEG_BYTES);
    assert.ok(fs.existsSync(res.previewVideoPath));
    assert.ok(fs.existsSync(path.join(outDir, 'backdrop.png')));
    assert.ok(fs.existsSync(path.join(outDir, 'override.json')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('clonaStile fa early stop immediato quando score >= 8.5 senza chiamare il Patcher', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-early-'));
  try {
    const { autopsia, fakeCloneStill, fakeMp4 } = await creaFixtureAutopsia(tmpDir);
    const outDir = path.join(tmpDir, 'out');
    let visionCall = 0;
    let patcherCalls = 0;
    const stillFrames = [];

    const res = await clonaStile({
      input: fakeMp4,
      styleId: 'creator-early',
      outDir,
      maxIterations: 3,
      deps: {
        preparaVideo: () => ({
          normalizedPath: fakeMp4,
          normalizedMeta: { width: 1080, height: 1920, fps: 30, durationSec: 6, hasAudio: false },
          warnings: [],
        }),
        runAutopsia: async ({ out }) => {
          fs.cpSync(path.join(tmpDir, 'autopsia'), out, { recursive: true });
          return { autopsia };
        },
        analizzaGemini: async () => ({
          model: 'gemini-2.5-flash',
          analysis: {
            overrideTesti: {
              hookText: 'EARLY STOP TEST',
              hookAccentWord: 'STOP',
              subtitleWords: ['Subito', 'perfetto', 'al', 'primo', 'giro'],
              activeWordIndex: 1,
              cardTitle: 'Perfetto',
              cardBody: 'Nessuna patch necessaria.',
            },
            anchorSec: { hookSec: null, subSec: null, cardSec: null },
            motionAndFeel: {
              displayMode: 'single-word',
              entryAnimationType: 'pop',
              entryDurationMs: 160,
              jumpCutZooms: [1.0, 1.05],
              punchInZoom: 1.12,
              punchInEverySec: 6,
              filmGrainOpacity: 0,
              sfxProfile: { whooshOnCard: false, popOnHook: false, popOnActiveWord: false, gainDb: -18 },
            },
            unsupportedFeatures: [],
          },
        }),
        chiamaNvidiaNim: async ({ role }) => {
          if (role === 'code') {
            patcherCalls += 1;
            return { provider: 'nvidia', model: 'mock-code', json: {} };
          }
          visionCall += 1;
          if (visionCall === 1) {
            return {
              provider: 'nvidia',
              model: 'mock-vision',
              json: { subtitles: { displayMode: 'single-word', y: 1200 } },
            };
          }
          return {
            provider: 'nvidia',
            model: 'mock-vision',
            json: {
              score: 8.6,
              summary: 'Clone già praticamente indistinguibile.',
              diffs: [{ path: 'subtitles.y', current: 1200, target: 1205, reason: 'micro-margine' }],
              unsupportedFeatures: [],
            },
          };
        },
        renderStills: async ({ frames }) => {
          stillFrames.push(frames);
          return frames.map(() => fakeCloneStill);
        },
        renderVideo: async ({ outDir: vOut }) => {
          fs.mkdirSync(vOut, { recursive: true });
          const p = path.join(vOut, 'clone.mp4');
          fs.writeFileSync(p, Buffer.from('clone-mp4'));
          return p;
        },
        composeSideBySideVideo: async (_orig, cloneVid, outMp4) => {
          fs.copyFileSync(cloneVid, outMp4);
          return { outMp4, stacked: true, bytes: fs.statSync(outMp4).size };
        },
      },
    });

    assert.equal(res.report.iterations.length, 1);
    assert.equal(res.report.bestScore, 8.6);
    assert.equal(res.report.earlyStopped, true);
    assert.equal(patcherCalls, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ── 6. rifinisciStile & personalizzaStile ──

test('rifinisciStile mantiene mode: clone e personalizzaStile passa a mode: produzione dentro zone.json', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-mod-'));
  try {
    // Stile clone fuori da zone.json (hookTitle.y = 140 < 240, subtitles.y = 1680 > 1530, maxWidth = 1000)
    const startStyle = StylePackSchema.parse(
      sanitizzaStylePack(
        {
          hookTitle: { enabled: true, fontId: 'montserrat', fontWeight: 900, y: 140, x: 540, maxWidth: 960, align: 'center' },
          subtitles: { fontId: 'montserrat', fontWeight: 800, y: 1680, maxWidth: 1000, activeWordColor: '#FFE600' },
        },
        { styleId: 'creator-mod', mode: 'clone' },
      ),
    );
    const startPath = path.join(tmpDir, 'start_style.json');
    fs.writeFileSync(startPath, JSON.stringify(startStyle, null, 2), 'utf8');

    const fakeStill = await creaFrameSintetico(path.join(tmpDir, 'still.png'));

    // A) rifinisciStile (rimane in mode: clone)
    const rifOut = path.join(tmpDir, 'rifinisci');
    const rifRes = await rifinisciStile({
      stylePath: startPath,
      feedback: 'alza i sottotitoli di 40px e usa font oswald',
      outDir: rifOut,
      deps: {
        chiamaNvidiaNim: async () => ({
          provider: 'nvidia',
          model: 'mock-code',
          json: { subtitles: { y: 1640, fontId: 'oswald', fontWeight: 700 } },
        }),
        renderStills: async () => ({ hookPng: fakeStill, subPng: fakeStill, cardPng: fakeStill }),
        renderVideo: async ({ outDir: vOut }) => {
          fs.mkdirSync(vOut, { recursive: true });
          const p = path.join(vOut, 'rif.mp4');
          fs.writeFileSync(p, Buffer.from('rif-mp4'));
          return p;
        },
      },
    });

    assert.equal(rifRes.style.meta.mode, 'clone');
    assert.equal(rifRes.style.subtitles.y, 1640);
    assert.equal(rifRes.style.subtitles.fontId, 'oswald');
    assert.ok(fs.existsSync(rifRes.sbsBestPath));
    assert.ok(fs.existsSync(rifRes.previewVideoPath));
    assert.ok(fs.existsSync(rifRes.reportPath));

    // B) personalizzaStile (passa automaticamente a mode: produzione e clampa dentro zone.json)
    const persOut = path.join(tmpDir, 'personalizza');
    const persRes = await personalizzaStile({
      stylePath: rifRes.stylePath,
      istruzione: 'tieni tutto identico ma applica palette blackden-v1',
      outDir: persOut,
      deps: {
        chiamaNvidiaNim: async ({ userPrompt }) => {
          // Verifica che nel prompt vengano passati i token blackden-v1
          assert.ok(userPrompt.includes('#F5B041'));
          assert.ok(userPrompt.includes('#F4F1EA'));
          return {
            provider: 'nvidia',
            model: 'mock-code',
            json: {
              canvas: { backgroundColor: '#141416' },
              hookTitle: { color: '#F4F1EA', accentColor: '#F5B041' },
              subtitles: { color: '#F4F1EA', activeWordColor: '#F5B041' },
            },
          };
        },
        renderVideo: async ({ outDir: vOut }) => {
          fs.mkdirSync(vOut, { recursive: true });
          const p = path.join(vOut, 'pers.mp4');
          fs.writeFileSync(p, Buffer.from('pers-mp4'));
          return p;
        },
      },
    });

    assert.equal(persRes.style.meta.mode, 'produzione');
    // Validato rigorosamente con i vincoli zone.json
    StylePackSchema.parse(persRes.style);
    assert.ok(persRes.style.hookTitle.y >= 240, `hookTitle.y deve essere >= 240, trovato ${persRes.style.hookTitle.y}`);
    assert.ok(persRes.style.subtitles.y <= 1530, `subtitles.y deve essere <= 1530, trovato ${persRes.style.subtitles.y}`);
    assert.ok(persRes.style.subtitles.maxWidth <= 860, `sotto y=970 maxWidth <= 860, trovato ${persRes.style.subtitles.maxWidth}`);
    assert.equal(persRes.style.subtitles.activeWordColor, '#F5B041');
    assert.ok(persRes.safeZoneModifiche.length >= 2);
    assert.ok(fs.existsSync(persRes.previewVideoPath));
    assert.ok(fs.existsSync(persRes.reportPath));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ── 7. CLI unificata + salvaStileInLibreria + componiVideoSideBySide ──

test('parseCliArgs supporta clona/rifinisci/personalizza e salvaStileInLibreria scrive style.json validato', () => {
  const c = parseCliArgs(['--action=clona', '--input=clip.mp4', '--id=creator-x', '--max-iterations=2', '--save']);
  assert.equal(c.action, 'clona');
  assert.equal(c.id, 'creator-x');
  assert.equal(c.maxIterations, 2);
  assert.equal(c.save, true);

  const r = parseCliArgs(['--action=rifinisci', '--style=a.json', '--feedback=alza 40px']);
  assert.equal(r.action, 'rifinisci');
  assert.equal(r.feedback, 'alza 40px');

  const p = parseCliArgs(['--action=personalizza', '--style=a.json', '--istruzione=palette blackden-v1']);
  assert.equal(p.action, 'personalizza');
  assert.equal(p.istruzione, 'palette blackden-v1');

  assert.throws(() => parseCliArgs(['--action=clona', '--input=clip.mp4']), /--id/);
  assert.throws(() => parseCliArgs(['--action=rifinisci', '--style=a.json']), /--feedback/);

  const tmpStili = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-save-'));
  try {
    const validStyle = StylePackSchema.parse(sanitizzaStylePack({}, { styleId: 'nuovo-stile', mode: 'clone' }));
    const saved = salvaStileInLibreria(validStyle, { stiliDir: tmpStili });
    assert.equal(saved, path.join(tmpStili, 'nuovo-stile', 'style.json'));
    assert.ok(fs.existsSync(saved));
  } finally {
    fs.rmSync(tmpStili, { recursive: true, force: true });
  }
});

test('componiVideoSideBySide produce un MP4 valido (hstack o fallback build minimale)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-hstack-'));
  try {
    const v1 = await creaMiniMp4Sintetico(path.join(tmpDir, 'orig.mp4'), '#141416');
    const v2 = await creaMiniMp4Sintetico(path.join(tmpDir, 'clone.mp4'), '#223344');
    const out = path.join(tmpDir, 'sbs.mp4');

    const res = componiVideoSideBySide(v1, v2, out, { hasAudio: false });
    assert.ok(fs.existsSync(out));
    assert.ok(res.bytes > 1000);
    assert.ok(res.bytes < 12 * 1024 * 1024);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('defaultCloneBase: base neutra senza residui di blackden-v1', () => {
  const base = StylePackSchema.parse(defaultCloneBase('clone-neutro'));
  const json = JSON.stringify(base).toLowerCase();
  for (const residuo of ['#f5b041', '#141416', 'playfair', 'jetbrains']) {
    assert.equal(json.includes(residuo), false, `residuo blackden: ${residuo}`);
  }
  assert.equal(base.hookTitle.enabled, false);
  assert.equal(base.cards.enabled, false);
  assert.equal(base.subtitles.color, '#FFFFFF');
  assert.equal(base.motion.filmGrainOpacity, 0);
});

test('costruisciOverrideDaGemini: titolo e card solo se Gemini li ha visti', () => {
  const senza = costruisciOverrideDaGemini({
    hasHookTitle: false,
    hookText: 'Prova visiva',
    hasCard: false,
    cardTitle: '1:1',
    subtitleWords: ['uno', 'due', 'tre'],
  });
  assert.equal(senza.timeline.hook, null);
  assert.equal(senza.timeline.card, null);
  assert.deepEqual(senza.timeline.words.map((w) => w.text), ['uno', 'due', 'tre']);

  const con = costruisciOverrideDaGemini({
    hasHookTitle: true,
    hookText: 'Titolo vero',
    hasCard: true,
    cardTitle: 'Card vera',
    subtitleWords: ['uno'],
  });
  assert.equal(con.timeline.hook.text, 'Titolo vero');
  assert.equal(con.timeline.card.title, 'Card vera');
});

test('costruisciOverrideDaGemini: testo vero corto (1,6 s) allungato su tutto il clone, non si ferma dopo due parole', () => {
  // Giro reale 10/12: «This is the» 0–0,4 s, «most» 0,4–1,0, «powerful» 1,0–1,6 → dopo 1,6 s il clone restava vuoto.
  const ov = {
    sampleSegments: [
      { words: ['This', 'is', 'the'], startSec: 0, endSec: 0.4, segmentMode: 'kinetic-stack' },
      { words: ['most'], accentWords: ['most'], startSec: 0.4, endSec: 1.0, segmentMode: 'kinetic-stack' },
      { words: ['powerful'], accentWords: ['powerful'], startSec: 1.0, endSec: 1.6, segmentMode: 'kinetic-stack' },
    ],
  };
  const { words } = costruisciOverrideDaGemini(ov).timeline;
  assert.equal(words.length, 5);
  assert.equal(words.at(-1).endSec, 5.8, 'l\'ultima parola arriva a fine finestra');
  assert.ok(words[0].endSec - words[0].startSec > 0.4, 'parole leggibili, non 0,13 s');
  for (let i = 1; i < words.length; i += 1) assert.ok(words[i].startSec >= words[i - 1].startSec);
  // Il confronto con l'originale usa sempre i secondi veri del riferimento.
  const momenti = momentiRappresentativi({ overrideTesti: ov });
  assert.deepEqual(momenti.map((m) => Number(m.origSec.toFixed(3))), [0.387, 0.52, 1.12]);
});
test('momentiRappresentativi: 3 frame distinti ordinati titolo, sottotitoli, card', () => {
  const momenti = momentiRappresentativi({
    overrideTesti: {
      hasHookTitle: true,
      hookText: 'Titolo',
      hasCard: true,
      cardTitle: 'Card',
      sampleSegments: [{ words: ['una', 'frase', 'vera'], accentWords: ['frase'], startSec: 3 }],
    },
    anchorSec: { hookSec: 1, cardSec: 9 },
  });
  assert.deepEqual(momenti.map((m) => m.tipo), ['titolo', 'sottotitoli', 'card']);
  assert.deepEqual(momenti.map((m) => m.label), ['FRAME 1', 'FRAME 2', 'FRAME 3']);
  assert.equal(new Set(momenti.map((m) => m.cloneFrame)).size, 3);
  assert.equal(momenti[1].origSec, 3.6, 'FRAME 2 a metà del segmento vero (3 s + 3 parole)');

  const soloParole = momentiRappresentativi({ overrideTesti: { subtitleWords: 'a b c d e f g h'.split(' ') } });
  assert.equal(soloParole.length, 3);
  assert.ok(soloParole.every((m) => m.tipo === 'sottotitoli'));
  assert.equal(new Set(soloParole.map((m) => m.cloneFrame)).size, 3);
});

test('normalizzaAnalisiGemini: il parlato animato dei primi 2 s non diventa un titolo (kinetic-stack)', async () => {
  const { normalizzaAnalisiGemini } = await import('./analizza-gemini.mjs');
  const a = normalizzaAnalisiGemini({
    meccaniche: { openingMechanic: 'hook-title', emphasisMechanic: 'card' },
    overrideTesti: {
      hasHookTitle: true,
      hookText: 'Most powerful editing pack ever.',
      hasCard: false,
      sampleSegments: [
        { words: ['Most', 'powerful', 'editing', 'pack', 'ever.'], startSec: 0.2, endSec: 1.8, segmentMode: 'kinetic-stack' },
        { words: ['and', 'it', 'is', 'free'], startSec: 2.4, endSec: 3.4, segmentMode: 'word-pop' },
        { words: ['troppo', 'tardi'], startSec: 7, endSec: 8 },
      ],
    },
  });
  assert.equal(a.overrideTesti.hasHookTitle, false);
  assert.equal(a.meccaniche.openingMechanic, 'kinetic-stack');
  assert.equal(a.meccaniche.emphasisMechanic, 'color-accent', 'card senza card');
  assert.equal(a.overrideTesti.sampleSegments.length, 2, 'solo la finestra 0–6 s');
  assert.equal(a.overrideTesti.sampleSegments[0].endSec, 1.8);

  const conTitolo = normalizzaAnalisiGemini({
    overrideTesti: {
      hasHookTitle: true,
      hookText: 'Il trucco che nessuno usa',
      sampleSegments: [{ words: ['oggi', 'provo', 'questa', 'cosa'], startSec: 0.3, endSec: 1.5 }],
    },
  });
  assert.equal(conTitolo.overrideTesti.hasHookTitle, true);
  assert.equal(conTitolo.meccaniche.openingMechanic, 'hook-title');
});

test('applicaVincoliGemini scrive le regole e la pila kinetic; sanitizzaStylePack le tiene', () => {
  const gemini = {
    overrideTesti: {
      hasHookTitle: false,
      hasCard: false,
      sampleSegments: [
        { words: ['Most', 'powerful', 'editing', 'pack', 'ever.'], startSec: 0.2, endSec: 1.8, segmentMode: 'kinetic-stack' },
        { words: ['free'], startSec: 2.4, endSec: 3, segmentMode: 'word-pop' },
      ],
    },
    tipografia: { layoutType: 'kinetic-stack' },
    meccaniche: { openingMechanic: 'kinetic-stack', emphasisMechanic: 'word-pop' },
  };
  const base = StylePackSchema.parse(sanitizzaStylePack(defaultCloneBase(), { styleId: 'clone-k', mode: 'clone' }));
  const out = StylePackSchema.parse(applicaVincoliGemini(base, gemini));
  assert.equal(out.hookTitle.enabled, false);
  assert.equal(out.cards.enabled, false);
  assert.equal(out.subtitles.displayMode, 'kinetic-stack');
  assert.ok(out.subtitles.lineHeight >= 0.74 && out.subtitles.lineHeight <= 0.82);
  assert.ok(out.subtitles.fontSize >= 95 && out.subtitles.fontSize <= 130);
  assert.deepEqual(out.rules, {
    usesHookTitle: false,
    usesCards: false,
    openingMechanic: 'kinetic-stack',
    emphasisMechanic: 'word-pop',
    captionFlow: { mode: 'kinetic-stack', maxWordsPerCue: 5, stackVertical: true, allowModeSwitch: true },
  });

  const tenuto = sanitizzaStylePack(out, { styleId: 'clone-k', mode: 'clone' });
  assert.deepEqual(tenuto.rules, out.rules);
  const rotto = sanitizzaStylePack({ ...out, rules: { openingMechanic: 'boh' } }, { styleId: 'clone-k', mode: 'clone' });
  assert.equal(rotto.rules, undefined);

  // Tempi veri: le parole del clone seguono startSec/endSec del riferimento e portano il segmentMode.
  const momenti = momentiRappresentativi({ overrideTesti: gemini.overrideTesti });
  assert.equal(momenti[0].tipo, 'sottotitoli');
  assert.ok(Math.abs(momenti[0].origSec - (0.2 + 4 * 0.32 + 0.12)) < 1e-6);
});

test('motivoSicuro: mai chiavi NVIDIA/Gemini o Bearer nel log, una riga corta', () => {
  const m = motivoSicuro(new Error('HTTP 401 nvapi-AbC123_xyz key=AIzaSyDUMMYDUMMYDUMMY12345\nAuthorization: Bearer segreto123 ' + 'x'.repeat(300)));
  assert.ok(!/AbC123|SyDUMMY|segreto123/.test(m));
  assert.ok(!m.includes('\n'));
  assert.ok(m.length <= 160);
});

test('chiamaNvidiaNim visione: timeout = 1 solo tentativo, poi subito il VLM di riserva; tentativo registrato', async () => {
  const chiamate = [];
  const mockFetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    chiamate.push(body);
    if (body.model === DEFAULT_NVIDIA_MODEL_VISION) {
      // Non risponde mai: aspetta l'abort del timeout.
      await new Promise((_, reject) => opts.signal.addEventListener('abort', () => reject(new Error('aborted'))));
    }
    return makeResponse(200, { choices: [{ message: { content: '{"score": 7}' } }] });
  };
  const avvisi = [];
  const warnPrima = console.warn;
  console.warn = (m) => avvisi.push(String(m));
  try {
    const res = await chiamaNvidiaNim({
      role: 'vision',
      userPrompt: 'critica',
      images: ['data:image/jpeg;base64,' + Buffer.alloc(3000).toString('base64')],
      env: { NVIDIA_API_KEY: 'nvapi-finta' },
      fetchImpl: mockFetch,
      sleep: async () => {},
      timeoutMs: 30,
      allowGeminiFallback: false,
    });
    assert.equal(res.model, DEFAULT_NVIDIA_MODEL_VISION_FALLBACK);
    assert.deepEqual(chiamate.map((c) => c.model), [DEFAULT_NVIDIA_MODEL_VISION, DEFAULT_NVIDIA_MODEL_VISION_FALLBACK]);
    assert.equal(res.tentativi.length, 1);
    const t = res.tentativi[0];
    assert.equal(t.model, DEFAULT_NVIDIA_MODEL_VISION);
    assert.equal(t.status, 'timeout');
    assert.equal(typeof t.latencyMs, 'number');
    assert.equal(t.imageKB, 3);
    assert.match(t.reason, /Timeout/);
    assert.ok(avvisi.some((a) => a.includes('tentativo fallito')), 'il fallback non è silenzioso');
    assert.ok(!avvisi.join(' ').includes('nvapi-finta'));
    // Nemotron visivo: tetto al ragionamento e spazio per il JSON (prova 10/12: con 4096 token risposta vuota).
    assert.equal(chiamate[0].chat_template_kwargs?.reasoning_budget, 2048);
    assert.ok(chiamate[0].max_tokens >= 8192);
  } finally {
    console.warn = warnPrima;
  }
});

test('chiamaNvidiaNim: risposta vuota (finish=length) passa al modello dopo senza ritentare', async () => {
  const modelli = [];
  const mockFetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    modelli.push(body.model);
    if (modelli.length === 1) return makeResponse(200, { choices: [{ message: { content: '' }, finish_reason: 'length' }] });
    return makeResponse(200, { choices: [{ message: { content: '{"ok": 1}' } }] });
  };
  const res = await chiamaNvidiaNim({
    role: 'code', userPrompt: 'x', env: { NVIDIA_API_KEY: 'k' }, fetchImpl: mockFetch, sleep: async () => {}, allowGeminiFallback: false,
  });
  assert.deepEqual(modelli, [DEFAULT_NVIDIA_MODEL_CODE, DEFAULT_NVIDIA_MODEL_CODE_FALLBACK]);
  assert.match(res.tentativi[0].reason, /finish=length/);
});

test('estrazione 0–6 s: max 12 segmenti; buco dopo 1,6 s con testo a schermo → completamento unito in ordine', () => {
  assert.equal(MAX_SEGMENTI, 12);
  const analysis = {
    overrideTesti: {
      sampleSegments: [
        { words: ['This', 'is', 'the'], startSec: 0, endSec: 0.4, segmentMode: 'kinetic-stack' },
        { words: ['most'], startSec: 0.4, endSec: 1.0, segmentMode: 'kinetic-stack' },
        { words: ['powerful'], startSec: 1.0, endSec: 1.6, segmentMode: 'kinetic-stack' },
      ],
    },
  };
  const autopsia = { graphicEntries: [{ region: 'subtitles', timeSec: 0.1 }, { region: 'subtitles', timeSec: 2.4 }] };
  assert.equal(inizioBuco(analysis, autopsia), 1.6);
  assert.equal(inizioBuco(analysis, { graphicEntries: [{ region: 'subtitles', timeSec: 0.1 }] }), null, 'niente testo dopo: nessun buco');
  const unita = unisciSegmenti(analysis, {
    sampleSegments: [
      { words: ['vecchio'], startSec: 0.2, endSec: 0.5 },
      { words: ['phone'], startSec: 1.6, endSec: 2.4 },
      { words: ['ever', 'made'], startSec: 2.4, endSec: 3.5 },
    ],
  }, autopsia);
  const segs = unita.overrideTesti.sampleSegments;
  assert.deepEqual(segs.map((s) => s.words.join(' ')), ['This is the', 'most', 'powerful', 'phone', 'ever made']);
});

test('distribuisciParole: testo estratto fino a 3,5 s resta coi tempi veri (niente stretch); 24 parole al massimo', () => {
  const ov = {
    sampleSegments: [
      { words: ['This', 'is', 'the'], startSec: 0, endSec: 0.4, segmentMode: 'kinetic-stack' },
      { words: ['most'], startSec: 0.4, endSec: 1.0, segmentMode: 'kinetic-stack' },
      { words: ['powerful'], startSec: 1.0, endSec: 1.6, segmentMode: 'kinetic-stack' },
      { words: ['phone', 'ever', 'made'], startSec: 1.6, endSec: 3.5, segmentMode: 'kinetic-stack' },
    ],
  };
  const { words } = costruisciOverrideDaGemini(ov).timeline;
  assert.equal(words.length, 8);
  assert.equal(words[0].startSec, 0);
  assert.equal(words.at(-1).endSec, 3.5, 'sincronia col riferimento: nessun allungamento');
  const lunghi = { sampleSegments: Array.from({ length: 10 }, (_, i) => ({ words: ['a', 'b', 'c'], startSec: i * 0.55, endSec: i * 0.55 + 0.5 })) };
  assert.equal(costruisciOverrideDaGemini(lunghi).timeline.words.length, 24);
});
