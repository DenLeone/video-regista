// CLI di render rapido (stills PNG + video MP4 H.264) per il sistema modulare Stili (`stili/`).
// Supporta `--override=<file.json>` per iniettare testi e sfondo reale nei confronti 1:1 di Fase 3.
//
// Uso:
//   node scripts/stili-preview.mjs --style=blackden-v1 --mode=stills --out=/tmp/preview
//   node scripts/stili-preview.mjs --style=blackden-v1 --mode=video --out=/tmp/preview
//   node scripts/stili-preview.mjs --style=test-alt --mode=stills --override=/tmp/override.json --out=/tmp/preview
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { caricaStile } from '../stili/loader.ts';
import { StylePackSchema } from '../stili/schema.ts';
import { DEMO_TIMELINE } from '../src/stili/demoTimeline.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COMPOSITION_ID = 'ParametricStylePreview';

export const STILL_FRAMES = [
  { frame: 15, nome: '01-hook' },
  { frame: 45, nome: '02-parola-attiva' },
  { frame: 75, nome: '03-punch-in' },
  { frame: 115, nome: '04-card-prova' },
  { frame: 155, nome: '05-chiusura' },
];

export function parseArgs(argv) {
  const opts = {
    style: '',
    styleFile: '',
    mode: 'stills',
    out: '',
    frames: null,
    override: '',
    safeZone: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--safe-zone') {
      opts.safeZone = true;
      continue;
    }
    const eqIdx = arg.indexOf('=');
    const key = eqIdx >= 0 ? arg.slice(0, eqIdx) : arg;
    const val = eqIdx >= 0 ? arg.slice(eqIdx + 1) : argv[i + 1];
    if (eqIdx < 0 && key.startsWith('--')) i += 1;

    if (key === '--style') opts.style = String(val || '').trim();
    else if (key === '--style-file') opts.styleFile = String(val || '').trim();
    else if (key === '--mode') opts.mode = String(val || '').trim().toLowerCase();
    else if (key === '--out') opts.out = String(val || '').trim();
    else if (key === '--override') opts.override = String(val || '').trim();
    else if (key === '--frames') {
      const parsed = String(val || '')
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n >= 0 && n < 180);
      if (parsed.length === 0) throw new Error('Valore --frames non valido (attesi interi 0..179 separati da virgola)');
      opts.frames = parsed.map((frame) => {
        const known = STILL_FRAMES.find((f) => f.frame === frame);
        return { frame, nome: known ? known.nome : `frame-${String(frame).padStart(3, '0')}` };
      });
    } else if (key === '--help' || key === '-h') {
      opts.help = true;
    } else {
      throw new Error(`Opzione sconosciuta: ${arg}`);
    }
  }

  if (!opts.help) {
    if (!opts.style && !opts.styleFile) {
      throw new Error('Manca --style=<id> oppure --style-file=<path> (es. --style=blackden-v1)');
    }
    if (opts.mode !== 'stills' && opts.mode !== 'video') {
      throw new Error(`--mode deve essere "stills" oppure "video" (ricevuto "${opts.mode}")`);
    }
    if (!opts.out) opts.out = path.join(os.tmpdir(), 'stili-preview', opts.style || 'custom');
  }
  return opts;
}

function caricaStileDaOpzioni(opts) {
  if (opts.styleFile) {
    const resolved = path.resolve(opts.styleFile);
    if (!fs.existsSync(resolved)) {
      throw new Error(`File --style-file non trovato: ${resolved}`);
    }
    const raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    return StylePackSchema.parse(raw);
  }
  return caricaStile(opts.style);
}

function imageFileToDataUrl(filePath) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Immagine di sfondo override non trovata: ${resolved}`);
  }
  const ext = path.extname(resolved).toLowerCase();
  const mime =
    ext === '.jpg' || ext === '.jpeg'
      ? 'image/jpeg'
      : ext === '.webp'
        ? 'image/webp'
        : 'image/png';
  const b64 = fs.readFileSync(resolved).toString('base64');
  return `data:${mime};base64,${b64}`;
}

export function caricaOverride(overridePath) {
  if (!overridePath) return {};
  const resolved = path.resolve(overridePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`File --override non trovato: ${resolved}`);
  }
  const raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  const baseDir = path.dirname(resolved);
  const srcTimeline = raw.timeline && typeof raw.timeline === 'object' ? raw.timeline : raw;

  const timeline = {
    ...DEMO_TIMELINE,
    durationSec: typeof srcTimeline.durationSec === 'number' ? srcTimeline.durationSec : DEMO_TIMELINE.durationSec,
    punchInAtSec: typeof srcTimeline.punchInAtSec === 'number' ? srcTimeline.punchInAtSec : DEMO_TIMELINE.punchInAtSec,
    punchInDurationSec:
      typeof srcTimeline.punchInDurationSec === 'number'
        ? srcTimeline.punchInDurationSec
        : DEMO_TIMELINE.punchInDurationSec,
    // `hook: null` / `card: null` = il video clonato non ha titolo / card: niente demo al loro posto.
    hook:
      srcTimeline.hook === null
        ? null
        : srcTimeline.hook
          ? { ...DEMO_TIMELINE.hook, ...srcTimeline.hook }
          : DEMO_TIMELINE.hook,
    card:
      srcTimeline.card === null
        ? null
        : srcTimeline.card
          ? { ...DEMO_TIMELINE.card, ...srcTimeline.card }
          : DEMO_TIMELINE.card,
    words: Array.isArray(srcTimeline.words) && srcTimeline.words.length > 0 ? srcTimeline.words : DEMO_TIMELINE.words,
  };

  let backgroundImageDataUrl;
  if (typeof raw.backgroundImageDataUrl === 'string' && raw.backgroundImageDataUrl.trim()) {
    backgroundImageDataUrl = raw.backgroundImageDataUrl.trim();
  } else if (typeof raw.backgroundImagePath === 'string' && raw.backgroundImagePath.trim()) {
    const imgPath = raw.backgroundImagePath.trim();
    if (/^(?:data:|https?:\/\/)/i.test(imgPath)) {
      backgroundImageDataUrl = imgPath;
    } else {
      const candidate = path.isAbsolute(imgPath) ? imgPath : path.resolve(baseDir, imgPath);
      backgroundImageDataUrl = imageFileToDataUrl(candidate);
    }
  }

  const backgroundBlurPx =
    typeof raw.backgroundBlurPx === 'number' && raw.backgroundBlurPx >= 0
      ? raw.backgroundBlurPx
      : 0;

  return {
    timeline,
    ...(backgroundImageDataUrl ? { backgroundImageDataUrl } : {}),
    ...(backgroundBlurPx > 0 ? { backgroundBlurPx } : {}),
  };
}

function browserArgs() {
  const exec = process.env.REMOTION_BROWSER || process.env.CHROME_EXECUTABLE || '';
  return exec ? [`--browser-executable=${exec}`] : [];
}

function runNpxRemotion(args) {
  execFileSync('npx', ['--no-install', 'remotion', ...args], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      'Uso: node scripts/stili-preview.mjs (--style=<id> | --style-file=<path>) --mode=stills|video --out=<dir> [--frames=15,45,75,115,155] [--override=<file.json>] [--safe-zone]',
    );
    return;
  }

  const t0 = Date.now();
  const elapsed = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const style = caricaStileDaOpzioni(opts);
  const overrideProps = caricaOverride(opts.override);

  const outDir = path.resolve(opts.out);
  fs.mkdirSync(outDir, { recursive: true });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stili-preview-work-'));
  const propsFile = path.join(tmpDir, 'props.json');
  const bundleDir = path.join(tmpDir, 'bundle');

  try {
    fs.writeFileSync(
      propsFile,
      JSON.stringify({ style, showSafeZone: opts.safeZone, ...overrideProps }),
      'utf8',
    );

    const bArgs = browserArgs();
    const entryPoint = 'src/stili/index.ts';

    if (opts.mode === 'stills') {
      const targets = opts.frames ?? STILL_FRAMES;
      console.log(`[stili-preview] bundle Remotion per "${style.meta.id}" (${targets.length} stills)...`);
      runNpxRemotion(['bundle', entryPoint, `--out-dir=${bundleDir}`, '--log=error']);

      const outputs = [];
      for (const target of targets) {
        const outFile = path.join(outDir, `${style.meta.id}-${target.nome}-f${target.frame}.png`);
        runNpxRemotion([
          'still',
          bundleDir,
          COMPOSITION_ID,
          outFile,
          `--frame=${target.frame}`,
          `--props=${propsFile}`,
          '--image-format=png',
          '--log=error',
          ...bArgs,
        ]);
        outputs.push(outFile);
      }
      console.log(`[stili-preview] completati ${outputs.length} PNG in ${outDir} (${elapsed()})`);
    } else {
      const outFile = path.join(outDir, `${style.meta.id}-preview.mp4`);
      console.log(`[stili-preview] render MP4 H.264 (6s) per "${style.meta.id}"...`);
      runNpxRemotion([
        'render',
        entryPoint,
        COMPOSITION_ID,
        outFile,
        `--props=${propsFile}`,
        '--codec=h264',
        '--pixel-format=yuv420p',
        '--crf=23',
        '--log=error',
        ...bArgs,
      ]);
      console.log(`[stili-preview] video salvato in ${outFile} (${elapsed()})`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(ROOT, 'scripts', 'stili-preview.mjs')
) {
  try {
    main();
  } catch (err) {
    console.error(`[stili-preview] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
