// CLI di smoke test produzione per `ParametricReel` (8 secondi di girato sintetico + sottotitoli sincronizzati + punch-in + card):
//   npm run stili:render-test -- --style=<slug> [--allow-fixture] [--mode=stills|video] [--out=/tmp/render-test]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { trovaFfmpeg } from '../clona-stile/scarica.mjs';
import { adattaRegiaAParametricReel, caricaStileProduzione } from './adatta-regia.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PUBLIC_MEDIA = path.join(ROOT, 'public', 'media');

export function parseRenderTestArgs(argv) {
  const opts = {
    style: '',
    mode: 'stills',
    out: '',
    allowFixture: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { opts.help = true; continue; }
    if (a === '--allow-fixture') { opts.allowFixture = true; continue; }
    const eq = a.indexOf('=');
    const k = eq >= 0 ? a.slice(0, eq) : a;
    const v = eq >= 0 ? a.slice(eq + 1) : argv[i + 1];
    if (eq < 0 && k.startsWith('--')) i += 1;
    if (k === '--style') opts.style = String(v || '').trim();
    else if (k === '--mode') opts.mode = String(v || '').trim().toLowerCase();
    else if (k === '--out') opts.out = String(v || '').trim();
    else throw new Error(`Opzione sconosciuta: ${a}`);
  }
  if (!opts.help) {
    if (!opts.style) throw new Error('Manca --style=<slug> (es. --style=blackden-v1)');
    if (opts.mode !== 'stills' && opts.mode !== 'video') {
      throw new Error(`--mode deve essere "stills" oppure "video" (ricevuto "${opts.mode}")`);
    }
    if (!opts.out) opts.out = path.join(os.tmpdir(), 'stili-render-test', opts.style);
  }
  return opts;
}

export async function creaClipTest8s(outMp4, bgHex = '#191D26') {
  const ffmpeg = trovaFfmpeg();
  const framePng = `${outMp4}.png`;
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">
      <defs>
        <radialGradient id="g" cx="50%" cy="38%" r="60%">
          <stop offset="0%" stop-color="#2B3242" />
          <stop offset="100%" stop-color="${bgHex}" />
        </radialGradient>
      </defs>
      <rect width="1080" height="1920" fill="url(#g)" />
      <ellipse cx="540" cy="700" rx="165" ry="205" fill="#3A4252" opacity="0.55" />
      <path d="M250 1320 Q540 960 830 1320 L830 1920 L250 1920 Z" fill="#2A303E" opacity="0.6" />
    </svg>`,
  );
  await sharp(svg).png().toFile(framePng);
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
        '8.2',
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

export function costruisciPianoTest8s(clipFileName) {
  return {
    titolo: 'Test Reel Parametrico',
    tavola: 'TAV. TEST',
    soggetto: 'SMOKE TEST',
    fps: 30,
    sfx: { volume: 0.7 },
    clips: [
      { file: clipFileName, start: 0, end: 2.8, punch: false, orient: 'v', muto: true },
      { file: clipFileName, start: 2.8, end: 5.4, punch: true, orient: 'v', muto: true },
      { file: clipFileName, start: 5.4, end: 8.0, punch: false, orient: 'v', muto: true },
    ],
    keywords: [
      { at: 0, dur: 2.5, word: 'QUESTO STILE CAMBIA TUTTO', gancio: true, oro: 'CAMBIA' },
      { at: 4.2, dur: 2.0, word: '8 SECONDI', tag: 'PROVA REALE', note: 'Render diretto su ParametricReel' },
    ],
    flickers: [],
    parole: [
      { at: 0.3, dur: 0.4, w: 'Guarda' },
      { at: 0.7, dur: 0.4, w: 'come' },
      { at: 1.1, dur: 0.45, w: 'questo' },
      { at: 1.55, dur: 0.45, w: 'stile' },
      { at: 2.0, dur: 0.45, w: 'si' },
      { at: 2.45, dur: 0.45, w: 'applica' },
      { at: 2.9, dur: 0.45, w: 'diretto' },
      { at: 3.35, dur: 0.45, w: 'al' },
      { at: 3.8, dur: 0.45, w: 'girato' },
      { at: 4.25, dur: 0.45, w: 'vero' },
      { at: 4.7, dur: 0.45, w: 'con' },
      { at: 5.15, dur: 0.45, w: 'punch-in' },
      { at: 5.6, dur: 0.5, w: 'card' },
      { at: 6.1, dur: 0.5, w: 'e' },
      { at: 6.6, dur: 0.55, w: 'sottotitoli' },
      { at: 7.15, dur: 0.6, w: 'sincronizzati.' },
    ],
  };
}

export async function eseguiRenderTest({ style: styleId, mode = 'stills', out, allowFixture = false }) {
  const t0 = Date.now();
  const { style, modifiche } = caricaStileProduzione(styleId, { consentiFixture: allowFixture });
  const outDir = path.resolve(out);
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(PUBLIC_MEDIA, { recursive: true });

  const clipFileName = `_stili_render_test_${process.pid}_${Date.now()}.mp4`;
  const clipAbsPath = path.join(PUBLIC_MEDIA, clipFileName);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stili-render-test-work-'));
  const propsPath = path.join(tmpDir, 'props.json');
  const bundleDir = path.join(tmpDir, 'bundle');

  try {
    await creaClipTest8s(clipAbsPath, style.canvas.backgroundColor);
    const piano = costruisciPianoTest8s(clipFileName);
    const { props } = adattaRegiaAParametricReel({ piano, style });
    fs.writeFileSync(propsPath, JSON.stringify(props), 'utf8');

    const browser = process.env.REMOTION_BROWSER || process.env.CHROME_EXECUTABLE || '';
    const bArgs = browser ? [`--browser-executable=${browser}`] : [];
    const entryPoint = 'src/stili/index.ts';

    execFileSync(
      'npx',
      ['--no-install', 'remotion', 'bundle', entryPoint, `--out-dir=${bundleDir}`, '--log=error'],
      { cwd: ROOT, stdio: 'inherit' },
    );

    const outputs = [];
    if (mode === 'stills') {
      const frames = [
        { frame: 18, name: '01-hook' },
        { frame: 55, name: '02-sub' },
        { frame: 100, name: '03-punch-in' },
        { frame: 145, name: '04-card' },
      ];
      for (const f of frames) {
        const outPng = path.join(outDir, `${style.meta.id}-${f.name}-f${f.frame}.png`);
        execFileSync(
          'npx',
          [
            '--no-install',
            'remotion',
            'still',
            bundleDir,
            'ParametricReel',
            outPng,
            `--frame=${f.frame}`,
            `--props=${propsPath}`,
            '--image-format=png',
            '--log=error',
            ...bArgs,
          ],
          { cwd: ROOT, stdio: 'inherit' },
        );
        outputs.push(outPng);
      }
    } else {
      const outMp4 = path.join(outDir, `${style.meta.id}-reel-test.mp4`);
      execFileSync(
        'npx',
        [
          '--no-install',
          'remotion',
          'render',
          bundleDir,
          'ParametricReel',
          outMp4,
          `--props=${propsPath}`,
          '--codec=h264',
          '--pixel-format=yuv420p',
          '--crf=24',
          '--log=error',
          ...bArgs,
        ],
        { cwd: ROOT, stdio: 'inherit' },
      );
      outputs.push(outMp4);
    }

    const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(1));
    console.log(
      `[stili:render-test] OK "${style.meta.id}" (${mode}, ${outputs.length} file, ${modifiche.length} adattamenti zone) in ${elapsedSec}s -> ${outDir}`,
    );
    return { style, outputs, elapsedSec };
  } finally {
    fs.rmSync(clipAbsPath, { force: true });
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function main() {
  const opts = parseRenderTestArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Uso: npm run stili:render-test -- --style=<slug> [--allow-fixture] [--mode=stills|video] [--out=<dir>]');
    return;
  }
  await eseguiRenderTest(opts);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(ROOT, 'scripts', 'stili', 'render-test.mjs')
) {
  main().catch((err) => {
    console.error(`[stili:render-test] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
