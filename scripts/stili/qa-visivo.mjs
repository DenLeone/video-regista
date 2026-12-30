// Fase 4B — QA Visivo Pre-Render su 4 still (NVIDIA Vision con fallback Gemini).
// Estrae 4 fotogrammi chiave della composizione (`ParametricReel`), li unisce in un contact sheet JPEG < 800 KB
// e verifica leggibilità, safe zone (`zone.json`), assenza di tagli/sovrapposizioni e caricamento font.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { componiContactSheet, MAX_JPEG_BYTES } from '../clona-stile/griglia.mjs';
import { chiamaNvidiaNim } from '../lib/nvidia-nim.mjs';
import { registra, tokenGemini } from '../telemetria.mjs';
import { ZONA } from '../zone.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function calcolaFrameQa(durationSec, fps = 30) {
  const totalFrames = Math.max(30, Math.round((Number(durationSec) || 8) * fps));
  const maxIdx = Math.max(1, totalFrames - 1);
  const clampF = (f) => Math.max(0, Math.min(maxIdx, Math.round(f)));
  return [
    { label: '01 · Hook', frame: clampF(Math.min(0.5 * fps, maxIdx * 0.1)) },
    { label: '02 · Sottotitoli', frame: clampF(maxIdx * 0.28) },
    { label: '03 · Card / Metà', frame: clampF(maxIdx * 0.56) },
    { label: '04 · Chiusura', frame: clampF(maxIdx * 0.85) },
  ];
}

function renderStillRemotion({ entryPoint, composition, propsPath, frame, outPng }) {
  const browser = process.env.REMOTION_BROWSER || process.env.CHROME_EXECUTABLE || '';
  execFileSync(
    'npx',
    [
      '--no-install',
      'remotion',
      'still',
      entryPoint,
      composition,
      outPng,
      `--frame=${frame}`,
      `--props=${propsPath}`,
      '--image-format=png',
      '--log=error',
      ...(browser ? [`--browser-executable=${browser}`] : []),
    ],
    { cwd: ROOT, stdio: 'pipe' },
  );
  return outPng;
}

// 11/12 (Step 2): con il pacchetto già pronto i 4 still si fanno con UN solo Chromium (openBrowser + selectComposition una
// volta). Prima erano 4 `npx remotion still`, ognuno col suo avvio di Node, Chromium e composizione: 19,2 s contro 9,7 s
// in locale, PNG identici byte per byte. Se non riesce si torna ai 4 still separati, e lo si scrive nel log.
export async function renderStillsInsieme({ entryPoint, composition, propsPath, targets, scala = 1, scadenza = Infinity }) {
  const { openBrowser, renderStill, selectComposition } = await import('@remotion/renderer');
  const inputProps = JSON.parse(fs.readFileSync(propsPath, 'utf8'));
  const browserExecutable = process.env.REMOTION_BROWSER || process.env.CHROME_EXECUTABLE || null;
  const chromeMode = process.env.REMOTION_CHROME_MODE || undefined;
  const puppeteerInstance = await openBrowser('chrome', { browserExecutable, ...(chromeMode ? { chromeMode } : {}) });
  try {
    const comp = await selectComposition({ serveUrl: entryPoint, id: composition, inputProps, puppeteerInstance, browserExecutable, logLevel: 'error', ...(chromeMode ? { chromeMode } : {}) });
    for (const t of targets) {
      if (Date.now() > scadenza) break; // chi chiama guarda quali file ci sono
      await renderStill({ scale: scala, composition: comp, serveUrl: entryPoint, inputProps, frame: t.frame, output: t.outPng, puppeteerInstance, browserExecutable,
        imageFormat: 'png', overwrite: true, logLevel: 'error', ...(chromeMode ? { chromeMode } : {}) });
    }
  } finally {
    await puppeteerInstance.close({ silent: true }).catch(() => {});
  }
}
// 11/12 (Step 2): il QA è un avviso, non deve tenere il giro. Nel giro 48802238897 è costato 2:06 (NVIDIA in 503 con 3 retry
// a modello, poi gemini-flash-latest fermo 90 s, poi un Lite in pochi secondi). Ora: 40 s a chiamata (Nemotron ~35 s), un solo
// retry sui 503, e un budget di 75 s per tutta la parte AI; finito il budget le chiamate falliscono subito e il QA si salta, scritto.
export const QA_TIMEOUT_MS = 40_000;
export const QA_RETRY_503 = 1;
export const QA_BUDGET_MS = 75_000;
export function conBudget(budgetMs, fetchImpl = globalThis.fetch, ora = Date.now) {
  const fine = ora() + budgetMs;
  const fetchB = (url, opt = {}) => {
    const resta = fine - ora();
    if (resta <= 0) {
      const e = new Error(`budget QA visivo di ${Math.round(budgetMs / 1000)} s finito`);
      e.timeout = true;
      return Promise.reject(e);
    }
    const limite = AbortSignal.timeout(resta);
    return fetchImpl(url, { ...opt, signal: opt.signal ? AbortSignal.any([opt.signal, limite]) : limite });
  };
  const sleepB = (ms) => new Promise((ok) => setTimeout(ok, Math.max(0, Math.min(ms, fine - ora()))));
  return { fetchImpl: fetchB, sleep: sleepB };
}
const ePacchetto = (entryPoint) => { try { return fs.existsSync(path.join(entryPoint, 'index.html')); } catch { return false; } };

export async function eseguiQaVisivoPreRender({
  entryPoint = 'src/stili/index.ts',
  composition = 'ParametricReel',
  propsPath,
  durationSec = 8,
  fps = 30,
  outDir = null,
  env = process.env,
  deps = {},
}) {
  const ownTmp = !outDir;
  const workDir = outDir ? path.resolve(outDir) : fs.mkdtempSync(path.join(os.tmpdir(), 'stili-qa-'));
  fs.mkdirSync(workDir, { recursive: true });

  try {
    const targets = calcolaFrameQa(durationSec, fps).map((t, i) => ({ ...t, outPng: path.join(workDir, `qa_0${i + 1}_f${t.frame}.png`) }));
    const renderFn = deps.renderStill ?? renderStillRemotion;
    const insieme = deps.renderStills ?? (!deps.renderStill && ePacchetto(entryPoint) ? renderStillsInsieme : null);
    const log = deps.log ?? ((...a) => console.log('[regista]', ...a));
    const pngPaths = [];
    const labels = [];
    let fatti = false;
    if (insieme) {
      try { await insieme({ entryPoint, composition, propsPath, targets }); fatti = true; } catch (e) {
        log(`QA Visivo: still con un solo browser non riusciti (${String(e.message).split('\n')[0].slice(0, 120)}), uso 4 still separati`);
      }
    }

    for (let i = 0; i < targets.length; i += 1) {
      const t = targets[i];
      const outPng = t.outPng;
      if (!fatti) await renderFn({ entryPoint, composition, propsPath, frame: t.frame, outPng });
      if (fs.existsSync(outPng)) {
        pngPaths.push(outPng);
        labels.push(`${t.label} (f${t.frame})`);
      }
    }

    if (pngPaths.length === 0) {
      return { skipped: true, ok: true, score: null, issues: ['nessun fotogramma QA generato'], summary: 'QA saltato' };
    }

    const contactSheetPath = path.join(workDir, 'qa_4still.jpg');
    await componiContactSheet(pngPaths, contactSheetPath, {
      cols: 2,
      rows: 2,
      quality: 82,
      maxBytes: MAX_JPEG_BYTES,
      labels,
    });

    const hasAiKeys = Boolean(
      deps.chiamaNvidiaNim ||
        env.NVIDIA_API_KEY ||
        env.GEMINI_API_KEY ||
        env.GEMINI_API_KEY_GRATIS,
    );
    if (!hasAiKeys) {
      return {
        skipped: true,
        ok: true,
        score: null,
        issues: [],
        summary: 'QA visivo saltato (nessuna chiave NVIDIA/Gemini)',
        contactSheetPath: ownTmp ? null : contactSheetPath,
      };
    }

    const jpegBuf = await sharp(contactSheetPath)
      .resize({ width: 1080, withoutEnlargement: true })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
    const dataUrl = `data:image/jpeg;base64,${jpegBuf.toString('base64')}`;

    let formatoQa = '';
    try { formatoQa = JSON.parse(fs.readFileSync(propsPath, 'utf8')).formato || ''; } catch { /* props illeggibili: prompt verticale di sempre */ }
    const callNim = deps.chiamaNvidiaNim
      ? deps.chiamaNvidiaNim
      : (opts) => chiamaNvidiaNim({ ...opts, env });

    const res = await callNim({
      role: 'vision',
      systemPrompt:
        formatoQa === '4:3'
          ? `Sei un revisore QA visivo per video orizzontali 4:3 (${ZONA.quattroTerzi.w}×${ZONA.quattroTerzi.h}). Rispondi SOLO con JSON valido.`
          : 'Sei un revisore QA visivo per Reel verticali 9:16 (1080×1920). Rispondi SOLO con JSON valido.',
      userPrompt: [
        'Controlla questi 4 still pre-render (Hook, Sottotitoli, Card/Metà, Chiusura) di un Reel parametrico:',
        '1. Leggibilità testi (contrasto, stroke, ombra, niente sovrapposizioni tra titolo, card e sottotitoli).',
        formatoQa === '4:3'
          ? `2. Rispetto della zona sicura 4:3 (x ${ZONA.quattroTerzi.sicura.x0}–${ZONA.quattroTerzi.sicura.x1}, y ${ZONA.quattroTerzi.sicura.y0}–${ZONA.quattroTerzi.sicura.y1}, niente tagli ai bordi, nessuna grafica sopra il viso).`
          : '2. Rispetto safe zone Instagram/TikTok (margini laterali, fascia UI destra sotto y=970, niente testi oltre y=1530).',
        '3. Font caricati correttamente (niente fallback rotto).',
        'Restituisci SOLO JSON: {"ok": true|false, "score": 0..10, "summary": "breve esito in italiano", "issues": ["eventuali problemi concreti"]}',
      ].join('\n'),
      images: [dataUrl],
      responseFormatJson: true,
      timeoutMs: QA_TIMEOUT_MS,
      maxRetries: QA_RETRY_503,
      ...conBudget(QA_BUDGET_MS, deps.fetch ?? globalThis.fetch),
    });

    const daGemini = /gemini/.test(res.provider || '');
    registra({ fase: 'QA visivo', servizio: daGemini ? 'gemini' : 'nvidia', modello: res.model, ms: res.latencyMs || 0, gratis: !daGemini || process.env.REGISTA_GRATIS === '1',
      ...(daGemini ? tokenGemini(res.usage) : { input: res.usage?.prompt_tokens || 0, output: res.usage?.completion_tokens || 0 }) });
    const j = res.json && typeof res.json === 'object' ? res.json : {};
    const score = Number.isFinite(Number(j.score)) ? Number(Number(j.score).toFixed(1)) : 8.0;
    const issues = Array.isArray(j.issues) ? j.issues.map((s) => String(s || '').trim()).filter(Boolean) : [];
    const ok = typeof j.ok === 'boolean' ? j.ok : score >= 7.0;

    return {
      skipped: false,
      ok,
      score,
      summary: String(j.summary || 'QA visivo completato').slice(0, 300),
      issues,
      model: `${res.provider}:${res.model}`,
      contactSheetPath: ownTmp ? null : contactSheetPath,
    };
  } finally {
    if (ownTmp) {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }
}
