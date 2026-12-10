// Fase 2 Clonatore di Stili — CLI completa `stili:autopsia`.
// Uso:
//   npm run stili:autopsia -- --input=<clip.mp4_o_url> --out=/tmp/autopsia [--anchor-frames='{"hookFrame":4}']
// Output in --out: autopsia.json, raw/, griglia/, crop/, filmstrip_{hook,sub,card}.png, contact_*.jpg.
// Repo pubblico: nei log solo misure e conteggi, mai URL o cookie.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eseguiAutopsia } from './autopsia.mjs';
import { applicaGrigliaRighello, componiContactSheet, estraiCropTesto } from './griglia.mjs';
import { ERR_URL_BLOCKED_USE_MP4, preparaVideo } from './scarica.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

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
    input: '',
    out: path.join(os.tmpdir(), 'autopsia'),
    anchorFrames: {},
    keepVideo: false,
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
    const eqIdx = arg.indexOf('=');
    const key = eqIdx >= 0 ? arg.slice(0, eqIdx) : arg;
    const val = eqIdx >= 0 ? arg.slice(eqIdx + 1) : argv[i + 1];
    if (eqIdx < 0 && key.startsWith('--')) i += 1;

    if (key === '--input') opts.input = String(val || '').trim();
    else if (key === '--out') opts.out = String(val || '').trim();
    else if (key === '--anchor-frames') opts.anchorFrames = parseAnchorFrames(val);
    else throw new Error(`Opzione sconosciuta: ${arg}`);
  }

  if (!opts.help && !opts.input) {
    throw new Error('Manca --input=<path_mp4_o_url>');
  }
  if (!opts.out) {
    opts.out = path.join(os.tmpdir(), 'autopsia');
  }
  return opts;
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

    // Crop testo 2x sui primi 4 stati più rappresentativi distribuiti lungo la timeline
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

    // Contact sheet JPEG anti-413 (< 800 KB ciascuno) per NVIDIA NIM Vision (Fase 3)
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

function stampaRiepilogo({ autopsia, outDir, elapsedSec }) {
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
      'Uso: npm run stili:autopsia -- --input=<clip.mp4_o_url> --out=/tmp/autopsia [--anchor-frames=\'{"hookFrame":4,"subFrame":45,"cardFrame":105}\'] [--keep-video]',
    );
    return;
  }
  const res = await runAutopsiaPipeline(opts);
  stampaRiepilogo(res);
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
    console.error(`[stili:autopsia] Errore: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
