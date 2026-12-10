// CLI unificata Clonatore di Stili (Fase 2 + Fase 3):
//   npm run stili:autopsia -- --input=<clip.mp4_o_url> --out=/tmp/autopsia [--anchor-frames='...']
//   npm run stili:clona -- --action=clona --input=<file_o_url> --id=<slug> --out=/tmp/clona [--max-iterations=3] [--save]
//   npm run stili:clona -- --action=rifinisci --style=<path> --feedback="..." --out=/tmp/rifinisci [--save]
//   npm run stili:clona -- --action=personalizza --style=<path> --istruzione="..." --out=/tmp/pers [--save]
// Repo pubblico: nei log solo misure e conteggi, mai URL, cookie o chiavi API.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StylePackSchema } from '../../stili/schema.ts';
import { eseguiAutopsia } from './autopsia.mjs';
import { applicaGrigliaRighello, componiContactSheet, estraiCropTesto } from './griglia.mjs';
import { ERR_URL_BLOCKED_USE_MP4, preparaVideo } from './scarica.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VALID_ACTIONS = ['autopsia', 'clona', 'rifinisci', 'personalizza'];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function parseAnchorFrames(rawValue) {
  if (!rawValue) return {};
  const text = String(rawValue).trim();
  if (!text) return {};
  let parsed;
  if (text.startsWith('{')) {
    parsed = JSON.parse(text);
  } else {
    const resolved = path.resolve(text);
    if (!fs.existsSync(resolved)) {
      throw new Error(`File --anchor-frames non trovato: ${resolved}`);
    }
    parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  }
  const out = {};
  for (const key of ['hookFrame', 'subFrame', 'cardFrame']) {
    if (parsed[key] != null) {
      const n = Number(parsed[key]);
      if (!Number.isInteger(n) || n < 0) {
        throw new Error(`--anchor-frames.${key} deve essere un intero >= 0`);
      }
      out[key] = n;
    }
  }
  return out;
}

export function parseCliArgs(argv) {
  const opts = {
    action: 'autopsia',
    input: '',
    id: '',
    style: '',
    feedback: '',
    istruzione: '',
    override: '',
    origVideo: '',
    out: '',
    maxIterations: 3,
    anchorFrames: {},
    keepVideo: false,
    save: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      continue;
    }
    if (arg === '--keep-video') {
      opts.keepVideo = true;
      continue;
    }
    if (arg === '--save') {
      opts.save = true;
      continue;
    }
    const eqIdx = arg.indexOf('=');
    const key = eqIdx >= 0 ? arg.slice(0, eqIdx) : arg;
    const val = eqIdx >= 0 ? arg.slice(eqIdx + 1) : argv[i + 1];
    if (eqIdx < 0 && key.startsWith('--')) i += 1;

    if (key === '--action') opts.action = String(val || '').trim().toLowerCase();
    else if (key === '--input') opts.input = String(val || '').trim();
    else if (key === '--id') opts.id = String(val || '').trim().toLowerCase();
    else if (key === '--style') opts.style = String(val || '').trim();
    else if (key === '--feedback') opts.feedback = String(val || '').trim();
    else if (key === '--istruzione') opts.istruzione = String(val || '').trim();
    else if (key === '--override') opts.override = String(val || '').trim();
    else if (key === '--orig-video') opts.origVideo = String(val || '').trim();
    else if (key === '--out') opts.out = String(val || '').trim();
    else if (key === '--max-iterations') {
      const n = Number(val);
      if (!Number.isInteger(n) || n < 1 || n > 6) {
        throw new Error('--max-iterations deve essere un intero tra 1 e 6');
      }
      opts.maxIterations = n;
    } else if (key === '--anchor-frames') opts.anchorFrames = parseAnchorFrames(val);
    else throw new Error(`Opzione sconosciuta: ${arg}`);
  }

  if (opts.help) return opts;

  if (!VALID_ACTIONS.includes(opts.action)) {
    throw new Error(`--action non valida: "${opts.action}" (attese: ${VALID_ACTIONS.join(', ')})`);
  }

  if (opts.action === 'autopsia' || opts.action === 'clona') {
    if (!opts.input) throw new Error('Manca --input=<path_mp4_o_url>');
  }
  if (opts.action === 'clona') {
    if (!opts.id) throw new Error('Manca --id=<slug> (es. --id=creator-test)');
    if (!SLUG_RE.test(opts.id)) throw new Error(`--id non valido: "${opts.id}" (atteso slug lowercase)`);
  }
  if (opts.action === 'rifinisci') {
    if (!opts.style) throw new Error('Manca --style=<path_style.json>');
    if (!opts.feedback) throw new Error('Manca --feedback="<nota>"');
  }
  if (opts.action === 'personalizza') {
    if (!opts.style) throw new Error('Manca --style=<path_style.json>');
    if (!opts.istruzione) throw new Error('Manca --istruzione="<istruzione>"');
  }

  if (!opts.out) {
    opts.out = path.join(os.tmpdir(), opts.action === 'autopsia' ? 'autopsia' : `stili-${opts.action}`);
  }
  return opts;
}

export function salvaStileInLibreria(styleObj, { stiliDir = path.join(ROOT, 'stili') } = {}) {
  const validated = StylePackSchema.parse(styleObj);
  const slug = validated.meta.id;
  if (!SLUG_RE.test(slug)) {
    throw new Error(`Slug stile non valido per salvataggio: "${slug}"`);
  }
  const targetDir = path.join(stiliDir, slug);
  fs.mkdirSync(targetDir, { recursive: true });
  const targetFile = path.join(targetDir, 'style.json');
  fs.writeFileSync(targetFile, `${JSON.stringify(validated, null, 2)}\n`, 'utf8');
  return targetFile;
}

export async function runAutopsiaPipeline({
  input,
  out,
  anchorFrames = {},
  keepVideo = false,
  ffmpegBin,
  ffprobeBin,
  ytdlpBin,
}) {
  const t0 = Date.now();
  const outDir = path.resolve(out);
  fs.mkdirSync(outDir, { recursive: true });

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-autopsia-work-'));
  try {
    const prep = preparaVideo({ input, workDir, ffmpegBin, ffprobeBin, ytdlpBin });

    const autopsia = await eseguiAutopsia({
      videoPath: prep.normalizedPath,
      meta: prep.normalizedMeta,
      originalMeta: prep.originalMeta,
      warnings: prep.warnings,
      trimmed: prep.trimmed,
      resized: prep.resized,
      anchorFrames,
      outDir,
      ffmpegBin,
    });

    const grigliaDir = path.join(outDir, 'griglia');
    const cropDir = path.join(outDir, 'crop');
    fs.mkdirSync(grigliaDir, { recursive: true });
    fs.mkdirSync(cropDir, { recursive: true });

    const gridPaths = [];
    const gridLabels = [];
    for (const st of autopsia.states) {
      const rawPath = path.join(outDir, st.rawFile);
      const gridPath = path.join(outDir, st.gridFile);
      await applicaGrigliaRighello(rawPath, gridPath);
      gridPaths.push(gridPath);
      gridLabels.push(`${st.id} · f${st.frameIdx} (${st.timeSec}s)`);
    }

    const cropTargets =
      autopsia.states.length <= 4
        ? autopsia.states
        : [
            autopsia.states[0],
            autopsia.states[Math.floor(autopsia.states.length * 0.33)],
            autopsia.states[Math.floor(autopsia.states.length * 0.66)],
            autopsia.states[autopsia.states.length - 1],
          ];

    const cropFiles = [];
    const cropPaths = [];
    const cropLabels = [];
    for (const st of cropTargets) {
      const rawPath = path.join(outDir, st.rawFile);
      const cropRel = `crop/${st.id}.png`;
      const cropPath = path.join(outDir, cropRel);
      await estraiCropTesto(rawPath, cropPath);
      cropFiles.push(cropRel);
      cropPaths.push(cropPath);
      cropLabels.push(`crop ${st.id} · f${st.frameIdx}`);
    }

    const contactSheets = [];
    const maxGridSheets = 2;
    const perSheet = 4;
    for (let s = 0; s < maxGridSheets && s * perSheet < gridPaths.length; s += 1) {
      const slicePaths = gridPaths.slice(s * perSheet, (s + 1) * perSheet);
      const sliceLabels = gridLabels.slice(s * perSheet, (s + 1) * perSheet);
      const file = `contact_griglia_${String(s + 1).padStart(2, '0')}.jpg`;
      const sheetRes = await componiContactSheet(slicePaths, path.join(outDir, file), {
        cols: 2,
        rows: 2,
        quality: 82,
        labels: sliceLabels,
      });
      contactSheets.push({ file, kind: 'griglia', bytes: sheetRes.bytes, width: sheetRes.width, height: sheetRes.height });
    }

    if (cropPaths.length > 0) {
      const file = 'contact_crop_01.jpg';
      const cropSheet = await componiContactSheet(cropPaths.slice(0, 4), path.join(outDir, file), {
        cols: 2,
        rows: 2,
        quality: 82,
        cellWidth: 640,
        cellHeight: 520,
        labels: cropLabels.slice(0, 4),
      });
      contactSheets.push({ file, kind: 'crop', bytes: cropSheet.bytes, width: cropSheet.width, height: cropSheet.height });
    }

    autopsia.cropFiles = cropFiles;
    autopsia.contactSheets = contactSheets;
    fs.writeFileSync(
      path.join(outDir, 'autopsia.json'),
      `${JSON.stringify(autopsia, null, 2)}\n`,
      'utf8',
    );

    if (keepVideo) {
      fs.copyFileSync(prep.normalizedPath, path.join(outDir, 'normalizzato.mp4'));
    }

    return {
      autopsia,
      outDir,
      elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(2)),
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

function stampaRiepilogoAutopsia({ autopsia, outDir, elapsedSec }) {
  const v = autopsia.video;
  const c = autopsia.cuts;
  const a = autopsia.audio;
  console.log(`\n[stili:autopsia] Completata in ${elapsedSec}s`);
  console.log(`  Video:     ${v.width}x${v.height} @ ${v.fps} fps · ${v.durationSec}s (${v.scannedFrames} frame scansionati, audio: ${v.hasAudio ? 'sì' : 'no'})`);
  if (v.trimmed || v.resized) {
    console.log(`  Normalizz: trimmed=${v.trimmed ? 'sì (30s)' : 'no'}, resized=${v.resized ? 'sì (1080x1920)' : 'no'}`);
  }
  console.log(`  Tagli:     ${c.totalCuts} (${c.method}) · durata media shot ${c.avgShotDurationSec}s${c.strongestCut ? ` · cut_pre/post @ f${c.strongestCut.frameIdx}` : ''}`);
  if (a.hasAudio) {
    console.log(
      `  Audio 33m: RMS ${a.meanRmsDb} dB · picco ${a.peakRmsDb} dB · ${a.sfxPeaksSec.length} picchi SFX (sync tagli: ${Math.round(a.sfxSyncedToCutsRatio * 100)}%, sync grafiche: ${Math.round(a.sfxSyncedToGraphicsRatio * 100)}%)`,
    );
  }
  console.log(`  Grafiche:  ${autopsia.graphicEntries.length} entrate stabili (>=150ms) · ${autopsia.states.length} stati unici · 3 micro-filmstrip 6-frame`);
  console.log(`  Sheet JPG: ${(autopsia.contactSheets || []).map((s) => `${s.file} (${Math.round(s.bytes / 1024)}KB)`).join(', ')}`);
  console.log(`  #HEX hook: ${(autopsia.colorsByRegion?.hook || []).join(', ') || '(nessuno)'}`);
  console.log(`  #HEX sub:  ${(autopsia.colorsByRegion?.subtitles || []).join(', ') || '(nessuno)'}`);
  console.log(`  #HEX card: ${(autopsia.colorsByRegion?.cards || []).join(', ') || '(nessuno)'}`);
  for (const w of autopsia.warnings) {
    console.log(`  Warning:   ${w}`);
  }
  console.log(`  Output:    ${outDir}\n`);
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      [
        'Uso:',
        '  npm run stili:autopsia -- --input=<clip.mp4_o_url> --out=/tmp/autopsia [--anchor-frames=\'{"hookFrame":4}\']',
        '  npm run stili:clona -- --action=clona --input=<file_o_url> --id=<slug> --out=/tmp/clona [--max-iterations=3] [--save]',
        '  npm run stili:clona -- --action=rifinisci --style=<path> --feedback="..." [--override=<path>] [--orig-video=<path>] --out=/tmp/rifinisci [--save]',
        '  npm run stili:clona -- --action=personalizza --style=<path> --istruzione="..." --out=/tmp/pers [--save]',
      ].join('\n'),
    );
    return;
  }

  if (opts.action === 'autopsia') {
    const res = await runAutopsiaPipeline(opts);
    stampaRiepilogoAutopsia(res);
    return;
  }

  if (opts.action === 'clona') {
    const { clonaStile } = await import('./clona.mjs');
    const res = await clonaStile({
      input: opts.input,
      styleId: opts.id,
      outDir: opts.out,
      maxIterations: opts.maxIterations,
    });
    if (opts.save) {
      const savedPath = salvaStileInLibreria(res.style);
      console.log(`[stili:clona] Stile salvato in libreria: ${savedPath}`);
    }
    console.log(
      `[stili:clona] Completato "${res.style.meta.id}" · best iter #${res.report.bestIteration} (score ${res.report.bestScore}/10) in ${res.report.elapsedSec}s -> ${opts.out}`,
    );
    return;
  }

  if (opts.action === 'rifinisci') {
    const { rifinisciStile } = await import('./modifica.mjs');
    const res = await rifinisciStile({
      stylePath: opts.style,
      feedback: opts.feedback,
      overridePath: opts.override,
      origVideoPath: opts.origVideo,
      outDir: opts.out,
    });
    if (opts.save) {
      const savedPath = salvaStileInLibreria(res.style);
      console.log(`[stili:clona] Stile salvato in libreria: ${savedPath}`);
    }
    console.log(`[stili:clona] Rifinitura completata per "${res.style.meta.id}" in ${res.report.elapsedSec}s -> ${opts.out}`);
    return;
  }

  if (opts.action === 'personalizza') {
    const { personalizzaStile } = await import('./modifica.mjs');
    const res = await personalizzaStile({
      stylePath: opts.style,
      istruzione: opts.istruzione,
      outDir: opts.out,
    });
    if (opts.save) {
      const savedPath = salvaStileInLibreria(res.style);
      console.log(`[stili:clona] Stile produzione salvato in libreria: ${savedPath}`);
    }
    console.log(
      `[stili:clona] Personalizzazione produzione completata per "${res.style.meta.id}" (${res.safeZoneModifiche.length} adattamenti safeZone) in ${res.report.elapsedSec}s -> ${opts.out}`,
    );
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(ROOT, 'scripts', 'clona-stile', 'cli.mjs')
) {
  main().catch((err) => {
    if (err && err.code === ERR_URL_BLOCKED_USE_MP4) {
      console.error(`[stili:autopsia] ${ERR_URL_BLOCKED_USE_MP4}: ${err.message}`);
      process.exit(2);
    }
    console.error(`[stili:clona] Errore: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
