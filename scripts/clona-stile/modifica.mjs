// Fase 3 Clonatore di Stili — Modalità `rifinisci` (in clone 1:1) e `personalizza` (passaggio a produzione + zone.json).
// Propedeutiche ai comandi del bot Telegram (Fase 4A).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONT_CATALOG, FONT_IDS } from '../../stili/fonts.ts';
import { adattaAZoneProduzione, StylePackSchema } from '../../stili/schema.ts';
import { chiamaNvidiaNim } from '../lib/nvidia-nim.mjs';
import { esportaFrameEsatto } from './autopsia.mjs';
import {
  applicaMergePatch,
  componiVideoSideBySide,
  renderizzaStillClone,
  renderizzaVideoClone,
  sanitizzaStylePack,
} from './clona.mjs';
import {
  componiContactSheet,
  componiSideBySideJpeg,
  MAX_JPEG_BYTES,
} from './griglia.mjs';
import { ispezionaVideo } from './scarica.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BLACKDEN_V1_PATH = path.join(ROOT, 'stili', 'blackden-v1', 'style.json');

function fontCatalogPrompt() {
  return FONT_IDS.map((id) => `${id} (${FONT_CATALOG[id].category}, weights: ${FONT_CATALOG[id].weights.join(',')})`).join('; ');
}

function readStyleFile(stylePath) {
  const resolved = path.resolve(stylePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`File style.json non trovato: ${resolved}`);
  }
  const raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  return StylePackSchema.parse(raw);
}

export async function rifinisciStile({
  stylePath,
  feedback,
  overridePath = '',
  origVideoPath = '',
  outDir,
  env = process.env,
  fetchImpl = globalThis.fetch,
  sleep = undefined,
  deps = {},
}) {
  const t0 = Date.now();
  if (!feedback || !String(feedback).trim()) {
    throw new Error('Manca --feedback (istruzione di rifinitura)');
  }
  const currentStyle = readStyleFile(stylePath);
  const resolvedOut = path.resolve(outDir);
  fs.mkdirSync(resolvedOut, { recursive: true });

  const callNim = deps.chiamaNvidiaNim
    ? deps.chiamaNvidiaNim
    : (opts) => chiamaNvidiaNim({ ...opts, env, fetchImpl, ...(sleep ? { sleep } : {}) });

  const patchRes = await callNim({
    role: 'code',
    systemPrompt:
      'Sei un editor JSON chirurgico di stili video. Applica esattamente il feedback dell\'utente restituendo SOLO un JSON Merge Patch parziale (RFC 7396).',
    userPrompt: [
      'StylePack JSON corrente:',
      JSON.stringify(currentStyle),
      '',
      `Feedback dell'utente: "${String(feedback).trim()}"`,
      '',
      `Catalogo chiuso FontId ammessi: ${fontCatalogPrompt()}`,
      '',
      'Restituisci SOLO il JSON Merge Patch parziale con i soli campi da modificare (colori #RRGGBB/#RRGGBBAA, fontId nel catalogo chiuso).',
    ].join('\n'),
    responseFormatJson: true,
  });

  const patch = patchRes.json && typeof patchRes.json === 'object' ? patchRes.json : {};
  const merged = applicaMergePatch(currentStyle, patch);
  const sanitized = sanitizzaStylePack(merged, {
    styleId: currentStyle.meta.id,
    mode: 'clone',
    unsupportedFeatures: currentStyle.meta.unsupportedFeatures,
  });
  const finalStyle = StylePackSchema.parse(sanitized);

  const finalStylePath = path.join(resolvedOut, 'style.json');
  fs.writeFileSync(finalStylePath, `${JSON.stringify(finalStyle, null, 2)}\n`, 'utf8');

  const renderStillsFn = deps.renderStills ?? renderizzaStillClone;
  const renderVideoFn = deps.renderVideo ?? renderizzaVideoClone;
  const composeVideoFn = deps.composeSideBySideVideo ?? componiVideoSideBySide;

  const effOverride = overridePath && fs.existsSync(path.resolve(overridePath)) ? path.resolve(overridePath) : '';
  const cloneStills = await renderStillsFn({
    styleFile: finalStylePath,
    overridePath: effOverride,
    outDir: path.join(resolvedOut, 'stills'),
    frames: '15,45,115',
  });

  const sbsBestPath = path.join(resolvedOut, 'sbs_best.jpg');
  const effOrigVideo = origVideoPath && fs.existsSync(path.resolve(origVideoPath)) ? path.resolve(origVideoPath) : '';

  if (effOrigVideo && cloneStills.hookPng) {
    const tmpOrig = fs.mkdtempSync(path.join(os.tmpdir(), 'rifinisci-orig-'));
    try {
      const origHook = path.join(tmpOrig, 'orig_hook.png');
      esportaFrameEsatto(effOrigVideo, 15, origHook);
      await componiSideBySideJpeg(origHook, cloneStills.hookPng, sbsBestPath, {
        quality: 82,
        maxBytes: MAX_JPEG_BYTES,
      });
    } finally {
      fs.rmSync(tmpOrig, { recursive: true, force: true });
    }
  } else {
    const validStills = [cloneStills.hookPng, cloneStills.subPng, cloneStills.cardPng].filter(
      (p) => p && fs.existsSync(p),
    );
    if (validStills.length > 0) {
      await componiContactSheet(validStills, sbsBestPath, {
        cols: validStills.length >= 2 ? 2 : 1,
        rows: 2,
        quality: 82,
        maxBytes: MAX_JPEG_BYTES,
      });
    }
  }

  const videoTmpDir = path.join(resolvedOut, 'video_tmp');
  const cloneMp4 = await renderVideoFn({
    styleFile: finalStylePath,
    overridePath: effOverride,
    outDir: videoTmpDir,
  });

  const previewPath = path.join(resolvedOut, 'preview_side_by_side.mp4');
  let videoBytes = 0;
  if (effOrigVideo) {
    const origMeta = ispezionaVideo(effOrigVideo);
    const info = await composeVideoFn(effOrigVideo, cloneMp4, previewPath, {
      hasAudio: origMeta.hasAudio,
    });
    videoBytes = info.bytes;
  } else {
    fs.copyFileSync(cloneMp4, previewPath);
    videoBytes = fs.statSync(previewPath).size;
  }
  fs.rmSync(videoTmpDir, { recursive: true, force: true });

  const report = {
    versione: '3.0.0',
    action: 'rifinisci',
    styleId: finalStyle.meta.id,
    mode: finalStyle.meta.mode,
    feedback: String(feedback).trim(),
    patchApplied: patch,
    modelUsed: `${patchRes.provider}:${patchRes.model}`,
    files: {
      style: 'style.json',
      sbsBest: fs.existsSync(sbsBestPath) ? 'sbs_best.jpg' : null,
      previewSideBySide: 'preview_side_by_side.mp4',
      previewBytes: videoBytes,
    },
    elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(2)),
  };

  const reportPath = path.join(resolvedOut, 'report.json');
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  return {
    style: finalStyle,
    stylePath: finalStylePath,
    sbsBestPath,
    previewVideoPath: previewPath,
    reportPath,
    report,
  };
}

export async function personalizzaStile({
  stylePath,
  istruzione,
  outDir,
  env = process.env,
  fetchImpl = globalThis.fetch,
  sleep = undefined,
  deps = {},
}) {
  const t0 = Date.now();
  if (!istruzione || !String(istruzione).trim()) {
    throw new Error('Manca --istruzione per personalizzare lo stile');
  }

  const currentStyle = readStyleFile(stylePath);
  const blackdenV1 = JSON.parse(fs.readFileSync(BLACKDEN_V1_PATH, 'utf8'));
  const resolvedOut = path.resolve(outDir);
  fs.mkdirSync(resolvedOut, { recursive: true });

  const callNim = deps.chiamaNvidiaNim
    ? deps.chiamaNvidiaNim
    : (opts) => chiamaNvidiaNim({ ...opts, env, fetchImpl, ...(sleep ? { sleep } : {}) });

  const patchRes = await callNim({
    role: 'code',
    systemPrompt:
      'Sei un art director JSON. Adatta lo stile clonato secondo l\'istruzione dell\'utente restituendo SOLO un JSON Merge Patch parziale (RFC 7396).',
    userPrompt: [
      'StylePack JSON clonato di partenza:',
      JSON.stringify(currentStyle),
      '',
      'Token ufficiali di riferimento blackden-v1 (da usare se richiesti dall\'istruzione):',
      JSON.stringify({
        canvas: { backgroundColor: blackdenV1.canvas.backgroundColor },
        hookTitle: {
          fontId: blackdenV1.hookTitle.fontId,
          color: blackdenV1.hookTitle.color,
          accentColor: blackdenV1.hookTitle.accentColor,
        },
        subtitles: {
          fontId: blackdenV1.subtitles.fontId,
          color: blackdenV1.subtitles.color,
          activeWordColor: blackdenV1.subtitles.activeWordColor,
        },
        cards: {
          bgColor: blackdenV1.cards.bgColor,
          textColor: blackdenV1.cards.textColor,
          accentColor: blackdenV1.cards.accentColor,
          secondaryAccentColor: blackdenV1.cards.secondaryAccentColor,
          kickerFontId: blackdenV1.cards.kickerFontId,
          monoFontId: blackdenV1.cards.monoFontId,
          borderColor: blackdenV1.cards.borderColor,
        },
        motion: { filmGrainOpacity: blackdenV1.motion.filmGrainOpacity },
      }),
      '',
      `Istruzione dell'utente: "${String(istruzione).trim()}"`,
      '',
      `Catalogo chiuso FontId ammessi: ${fontCatalogPrompt()}`,
      '',
      'Restituisci SOLO il JSON Merge Patch parziale con i campi modificati.',
    ].join('\n'),
    responseFormatJson: true,
  });

  const patch = patchRes.json && typeof patchRes.json === 'object' ? patchRes.json : {};
  const merged = applicaMergePatch(currentStyle, patch);
  const sanitizedClone = sanitizzaStylePack(merged, {
    styleId: currentStyle.meta.id,
    mode: 'clone',
    unsupportedFeatures: currentStyle.meta.unsupportedFeatures,
  });
  const parsedClone = StylePackSchema.parse(sanitizedClone);

  // Passaggio automatico obbligatorio a produzione con clamp dentro zone.json
  const { style: productionStyle, modifiche: safeZoneModifiche } = adattaAZoneProduzione(parsedClone);

  const finalStylePath = path.join(resolvedOut, 'style.json');
  fs.writeFileSync(finalStylePath, `${JSON.stringify(productionStyle, null, 2)}\n`, 'utf8');

  // Render preview pulita da 6s su demoTimeline.ts (senza override)
  const renderVideoFn = deps.renderVideo ?? renderizzaVideoClone;
  const videoTmpDir = path.join(resolvedOut, 'video_tmp');
  const renderedMp4 = await renderVideoFn({
    styleFile: finalStylePath,
    overridePath: '',
    outDir: videoTmpDir,
  });
  const previewPath = path.join(resolvedOut, 'preview_produzione.mp4');
  fs.copyFileSync(renderedMp4, previewPath);
  const videoBytes = fs.statSync(previewPath).size;
  fs.rmSync(videoTmpDir, { recursive: true, force: true });

  const report = {
    versione: '3.0.0',
    action: 'personalizza',
    styleId: productionStyle.meta.id,
    mode: productionStyle.meta.mode,
    istruzione: String(istruzione).trim(),
    patchApplied: patch,
    safeZoneModifiche,
    modelUsed: `${patchRes.provider}:${patchRes.model}`,
    files: {
      style: 'style.json',
      previewProduzione: 'preview_produzione.mp4',
      previewBytes: videoBytes,
    },
    elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(2)),
  };

  const reportPath = path.join(resolvedOut, 'report.json');
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  return {
    style: productionStyle,
    stylePath: finalStylePath,
    previewVideoPath: previewPath,
    safeZoneModifiche,
    reportPath,
    report,
  };
}
