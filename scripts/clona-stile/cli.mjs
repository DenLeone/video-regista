// Fase 2 Clonatore di Stili — CLI completa `stili:autopsia`.
// Uso:
//   npm run stili:autopsia -- --input=<path_o_url> --out=/tmp/autopsia
// Output in --out: autopsia.json, raw/, griglia/, crop/, filmstrip_entry.png.
// Repo pubblico: nei log solo misure e conteggi, mai URL o cookie.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eseguiAutopsia } from './autopsia.mjs';
import { applicaGrigliaRighello, estraiCropTesto } from './griglia.mjs';
import { preparaVideo } from './scarica.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CROP_SLOTS = ['01_hook', '02_sub_attivo', '04_inserto_o_card'];

export function parseCliArgs(argv) {
  const opts = {
    input: '',
    out: path.join(os.tmpdir(), 'autopsia'),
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
    else throw new Error(`Opzione sconosciuta: ${arg}`);
  }

  if (!opts.help && !opts.input) {
    throw new Error('Manca --input=<path_o_url>');
  }
  if (!opts.out) {
    opts.out = path.join(os.tmpdir(), 'autopsia');
  }
  return opts;
}

export async function runAutopsiaPipeline({ input, out, keepVideo = false, ffmpegBin, ffprobeBin, ytdlpBin }) {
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
      outDir,
      ffmpegBin,
    });

    const grigliaDir = path.join(outDir, 'griglia');
    const cropDir = path.join(outDir, 'crop');
    fs.mkdirSync(grigliaDir, { recursive: true });
    fs.mkdirSync(cropDir, { recursive: true });

    for (const kf of autopsia.keyFrames) {
      const rawPath = path.join(outDir, kf.rawFile);
      const gridPath = path.join(outDir, kf.gridFile);
      await applicaGrigliaRighello(rawPath, gridPath);
    }

    const cropFiles = [];
    for (const slot of CROP_SLOTS) {
      const rawPath = path.join(outDir, 'raw', `${slot}.png`);
      if (!fs.existsSync(rawPath)) continue;
      const cropPath = path.join(cropDir, `${slot}.png`);
      await estraiCropTesto(rawPath, cropPath);
      cropFiles.push(`crop/${slot}.png`);
    }

    autopsia.cropFiles = cropFiles;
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
  console.log(`  Video:     ${v.width}x${v.height} @ ${v.fps} fps · ${v.durationSec}s (audio: ${v.hasAudio ? 'sì' : 'no'})`);
  if (v.trimmed || v.resized) {
    console.log(`  Normalizz: trimmed=${v.trimmed ? 'sì (30s)' : 'no'}, resized=${v.resized ? 'sì (1080x1920)' : 'no'}`);
  }
  console.log(`  Tagli:     ${c.totalCuts} (${c.method}) · durata media shot ${c.avgShotDurationSec}s`);
  if (a.hasAudio) {
    console.log(
      `  Audio:     RMS medio ${a.meanRmsDb} dB · picco ${a.peakRmsDb} dB · ${a.sfxPeaksSec.length} picchi SFX (sync tagli: ${Math.round(a.sfxSyncedToCutsRatio * 100)}%)`,
    );
  }
  console.log(`  Frame:     ${autopsia.keyFrames.length} raw + ${autopsia.keyFrames.length} griglia + ${(autopsia.cropFiles || []).length} crop + ${autopsia.filmstrip.file}`);
  console.log(`  Colori:    ${autopsia.candidateHexColors.join(', ') || '(nessuno)'}`);
  for (const w of autopsia.warnings) {
    console.log(`  Warning:   ${w}`);
  }
  console.log(`  Output:    ${outDir}\n`);
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Uso: npm run stili:autopsia -- --input=<path_o_url> --out=/tmp/autopsia [--keep-video]');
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
    console.error(`[stili:autopsia] Errore: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
