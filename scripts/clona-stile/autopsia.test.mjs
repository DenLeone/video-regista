import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import {
  FILMSTRIP_FRAMES,
  MAX_UNIQUE_STATES,
  parseScdetStderr,
  rilevaEntrateGrafiche,
} from './autopsia.mjs';
import { parseAnchorFrames, parseCliArgs, runAutopsiaPipeline } from './cli.mjs';
import { componiContactSheet, componiSideBySide, componiSideBySideJpeg, MAX_JPEG_BYTES } from './griglia.mjs';
import {
  classifyDownloadError,
  ERR_URL_BLOCKED_USE_MP4,
  isUrl,
  preparaVideo,
  trovaFfmpeg,
  validaIngresso,
} from './scarica.mjs';

async function generaClipSintetica(dir) {
  const ffmpegBin = trovaFfmpeg();
  const s0 = path.join(dir, 's0.png');
  const s1 = path.join(dir, 's1.png');
  const s2 = path.join(dir, 's2.png');
  const s3 = path.join(dir, 's3.png');

  // Frame iniziale pulito (0.0-0.2s) prima della comparsa dell'hook (simula entrata grafica netta)
  await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">
      <rect width="1080" height="1920" fill="#141416"/>
    </svg>`),
  )
    .png()
    .toFile(s0);

  // Scena 1 (0.2-2.0s): sfondo scuro #141416, hook bianco + oro #F5B041, sottotitolo in basso
  await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">
      <rect width="1080" height="1920" fill="#141416"/>
      <rect x="80" y="270" width="900" height="220" rx="16" fill="#1E1E24"/>
      <text x="110" y="370" font-family="sans-serif" font-size="96" font-weight="900" fill="#FFFFFF">QUESTO TEST</text>
      <text x="110" y="465" font-family="sans-serif" font-size="96" font-weight="900" fill="#F5B041">DIMOSTRA</text>
      <text x="540" y="1290" text-anchor="middle" font-family="sans-serif" font-size="60" font-weight="700" fill="#FFFFFF">PRIMA FRASE ATTIVA</text>
    </svg>`),
  )
    .png()
    .toFile(s1);

  // Scena 2 (2.0-4.0s): taglio netto su B-roll luminoso + badge giallo #FFE600
  await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">
      <rect width="1080" height="1920" fill="#D8E4F2"/>
      <circle cx="540" cy="760" r="240" fill="#1E4C9A"/>
      <rect x="180" y="1210" width="720" height="110" rx="18" fill="#000000"/>
      <text x="540" y="1285" text-anchor="middle" font-family="sans-serif" font-size="68" font-weight="900" fill="#FFE600">PAROLA ATTIVA</text>
    </svg>`),
  )
    .png()
    .toFile(s2);

  // Scena 3 (4.0-6.0s): taglio netto con card ad alto contrasto #FFE600 + accento #FF2E63
  await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">
      <rect width="1080" height="1920" fill="#2A0B18"/>
      <rect x="90" y="420" width="820" height="480" rx="28" fill="#FFE600" stroke="#000000" stroke-width="8"/>
      <text x="140" y="590" font-family="monospace, sans-serif" font-size="112" font-weight="900" fill="#FF2E63">1,18x</text>
      <text x="140" y="700" font-family="sans-serif" font-size="48" font-weight="700" fill="#000000">CARD DI PROVA</text>
      <text x="540" y="1300" text-anchor="middle" font-family="sans-serif" font-size="62" font-weight="900" fill="#FFFFFF">CHIUSURA NETTA</text>
    </svg>`),
  )
    .png()
    .toFile(s3);

  const segments = [
    [s0, path.join(dir, 'v0.mp4'), '0.2'],
    [s1, path.join(dir, 'v1.mp4'), '1.8'],
    [s2, path.join(dir, 'v2.mp4'), '2'],
    [s3, path.join(dir, 'v3.mp4'), '2'],
  ];
  for (const [img, out, dur] of segments) {
    execFileSync(
      ffmpegBin,
      [
        '-y',
        '-v',
        'error',
        '-loop',
        '1',
        '-i',
        img,
        '-t',
        dur,
        '-r',
        '30',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        out,
      ],
      { stdio: 'pipe' },
    );
  }

  const listFile = path.join(dir, 'list.txt');
  fs.writeFileSync(listFile, segments.map(([, out]) => `file '${out}'`).join('\n') + '\n', 'utf8');

  // Audio PCM 6s @ 16kHz: fondo basso + 2 picchi SFX sincronizzati ai tagli a t=2.0s e t=4.0s
  const sr = 16000;
  const samples = sr * 6;
  const pcm = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i += 1) {
    const t = i / sr;
    const inBurst = (t >= 1.97 && t <= 2.04) || (t >= 3.97 && t <= 4.04);
    const amp = inBurst ? 0.65 : 0.004;
    const val = Math.round(Math.sin(2 * Math.PI * (inBurst ? 880 : 180) * t) * amp * 32767);
    pcm.writeInt16LE(val, i * 2);
  }
  const pcmPath = path.join(dir, 'audio.s16le');
  fs.writeFileSync(pcmPath, pcm);

  const clipPath = path.join(dir, 'clip-sintetica.mp4');
  execFileSync(
    ffmpegBin,
    [
      '-y',
      '-v',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listFile,
      '-f',
      's16le',
      '-ar',
      String(sr),
      '-ac',
      '1',
      '-i',
      pcmPath,
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-shortest',
      clipPath,
    ],
    { stdio: 'pipe' },
  );
  return clipPath;
}

test('scarica: validaIngresso e errore strutturato ERR_URL_BLOCKED_USE_MP4 su blocchi IG/TikTok', () => {
  assert.equal(isUrl('https://www.instagram.com/reel/abc/'), true);
  assert.equal(isUrl('/tmp/video.mp4'), false);

  const ok = validaIngresso({ width: 1080, height: 1920, durationSec: 12, fps: 30 });
  assert.deepEqual(ok, { warnings: [], needsTrim: false, needsResize: false, needsFps: false });

  const bad = validaIngresso({ width: 1920, height: 1080, durationSec: 2.1, fps: 60 });
  assert.equal(bad.warnings.length, 2);
  assert.equal(bad.needsResize, true);
  assert.equal(bad.needsFps, true);

  for (const blockedMsg of [
    'ERROR: [Instagram] abc: Login required to view this content',
    'ERROR: HTTP Error 429: Too Many Requests (rate-limit)',
    'ERROR: [TikTok] Blocked IP address from datacenter',
  ]) {
    const err = classifyDownloadError(blockedMsg);
    assert.equal(err.code, ERR_URL_BLOCKED_USE_MP4);
    assert.match(err.message, /clip MP4 tagliata a 15–20s/);
  }
});

test('autopsia: rilevaEntrateGrafiche ignora movimento continuo (mani) e accetta testo statico >= 5 frame', () => {
  const mkMask = (len, startIdx, widthPx) => {
    const mask = new Uint8Array(len);
    for (let i = startIdx; i < Math.min(len, startIdx + widthPx); i += 1) mask[i] = 1;
    return { mask, inkRatio: widthPx / len };
  };
  const empty = { mask: new Uint8Array(1000), inkRatio: 0 };

  // 20 frame: in banda "hook" un blocco si sposta ogni frame (mano -> scartato);
  // in banda "subtitles" un testo compare al frame 4 e resta fermo per 10 frame (accettato!)
  const fakeFrames = Array.from({ length: 20 }, (_, i) => ({
    frameIdx: i,
    t: Number((i / 30).toFixed(3)),
    lumaMean: 80,
    masks: {
      hook: i >= 3 ? mkMask(1000, (i * 45) % 850, 40) : empty,
      subtitles: i >= 4 ? mkMask(1000, 200, 60) : empty,
      card: empty,
    },
  }));

  const entries = rilevaEntrateGrafiche(fakeFrames);
  assert.equal(entries.some((e) => e.region === 'hook'), false, 'movimento continuo non deve scattare');
  const subEntry = entries.find((e) => e.region === 'subtitles');
  assert.ok(subEntry, 'testo statico >= 5 frame deve essere rilevato');
  assert.equal(subEntry.frameIdx, 4);
  assert.ok(subEntry.staticFrames >= 5);
  assert.equal(typeof subEntry.stabilizationMs, 'number');
});

test('autopsia & cli: parseScdetStderr, parseAnchorFrames e parseCliArgs', () => {
  const sample = [
    '[scdet @ 0x1] lavfi.scd.score: 30.2, lavfi.scd.time: 0.050',
    '[scdet @ 0x1] lavfi.scd.score: 48.1, lavfi.scd.time: 2.000',
    '[scdet @ 0x1] lavfi.scd.score: 14.0, lavfi.scd.time: 2.080',
    '[scdet @ 0x1] lavfi.scd.score: 52.7, lavfi.scd.time: 4.033',
  ].join('\n');
  assert.deepEqual(parseScdetStderr(sample), [2, 4.033]);

  assert.deepEqual(parseAnchorFrames('{"hookFrame":4,"subFrame":45,"cardFrame":105}'), {
    hookFrame: 4,
    subFrame: 45,
    cardFrame: 105,
  });
  assert.throws(() => parseAnchorFrames('{"hookFrame":-2}'), /intero >= 0/);

  const parsed = parseCliArgs([
    '--input=/tmp/a.mp4',
    '--out=/tmp/out',
    '--anchor-frames={"hookFrame":6}',
  ]);
  assert.equal(parsed.input, '/tmp/a.mp4');
  assert.deepEqual(parsed.anchorFrames, { hookFrame: 6 });
  assert.throws(() => parseCliArgs(['--out=/tmp/out']), /Manca --input/);
});

test('pipeline completa 30fps: stati unici, 3 micro-filmstrip 6-frame, cut_pre/post, #HEX per regione e contact sheet JPEG <800KB', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-autopsia-v2-'));
  try {
    const clipPath = await generaClipSintetica(tmp);
    const outDir = path.join(tmp, 'out');
    const { autopsia } = await runAutopsiaPipeline({
      input: clipPath,
      out: outDir,
      anchorFrames: { cardFrame: 120 },
    });

    // autopsia.json e scansione densa a 30 fps (~180 frame per 6s)
    const parsed = JSON.parse(fs.readFileSync(path.join(outDir, 'autopsia.json'), 'utf8'));
    assert.equal(parsed.video.width, 1080);
    assert.equal(parsed.video.height, 1920);
    assert.ok(parsed.video.scannedFrames >= 150, `attesi ~180 frame @ 30fps, trovati ${parsed.video.scannedFrames}`);

    // Tagli con cutsFrame[] e cutsSec[] + cut_pre / cut_post
    assert.ok(parsed.cuts.totalCuts >= 2, `attesi >= 2 tagli, trovati ${parsed.cuts.totalCuts}`);
    assert.equal(parsed.cuts.cutsFrame.length, parsed.cuts.cutsSec.length);
    assert.ok(parsed.cuts.strongestCut, 'atteso strongestCut con cut_pre/post');
    assert.ok(fs.existsSync(path.join(outDir, 'raw', 'cut_pre.png')));
    assert.ok(fs.existsSync(path.join(outDir, 'raw', 'cut_post.png')));

    // Audio 33ms + sync tagli e grafiche
    assert.equal(parsed.audio.sampleStepMs, 33);
    assert.ok(parsed.audio.sfxPeaksSec.length >= 2);
    assert.ok(parsed.audio.sfxSyncedToCutsRatio >= 0.5);
    assert.equal(typeof parsed.audio.sfxSyncedToGraphicsRatio, 'number');

    // Entrate grafiche stabili rilevate
    assert.ok(parsed.graphicEntries.length >= 1, 'attesa almeno una entrata grafica stabile');

    // Stati visivi unici deduplicati (1..14), ognuno 1080x1920 in raw/ e griglia/
    assert.ok(parsed.states.length >= 2 && parsed.states.length <= MAX_UNIQUE_STATES);
    for (const st of parsed.states) {
      const rawPng = path.join(outDir, st.rawFile);
      const gridPng = path.join(outDir, st.gridFile);
      assert.ok(fs.existsSync(rawPng));
      assert.ok(fs.existsSync(gridPng));
      const gm = await sharp(gridPng).metadata();
      assert.equal(gm.width, 1080);
      assert.equal(gm.height, 1920);
    }

    // 3 micro-filmstrip da 6 frame consecutivi @ 30 fps (0ms..+166ms) + rispetto --anchor-frames
    for (const key of ['hook', 'sub', 'card']) {
      const fsInfo = parsed.filmstrips[key];
      assert.equal(fsInfo.frameIndices.length, FILMSTRIP_FRAMES);
      const fsPath = path.join(outDir, fsInfo.file);
      assert.ok(fs.existsSync(fsPath), `manca ${fsInfo.file}`);
      const fm = await sharp(fsPath).metadata();
      assert.equal(fm.width, 360 * FILMSTRIP_FRAMES);
    }
    assert.equal(parsed.filmstrips.card.anchorFrameIdx, 120);

    // Colori #HEX separati per regione
    for (const region of ['hook', 'subtitles', 'cards']) {
      assert.ok(Array.isArray(parsed.colorsByRegion[region]) && parsed.colorsByRegion[region].length >= 1);
      for (const hex of parsed.colorsByRegion[region]) {
        assert.match(hex, /^#[0-9A-F]{6}$/);
      }
    }

    // Contact sheet JPEG anti-413 (< 800 KB)
    assert.ok(parsed.contactSheets.length >= 2);
    for (const sheet of parsed.contactSheets) {
      const sp = path.join(outDir, sheet.file);
      assert.ok(fs.existsSync(sp), `manca ${sheet.file}`);
      const stat = fs.statSync(sp);
      assert.ok(stat.size > 0 && stat.size <= MAX_JPEG_BYTES, `${sheet.file} troppo grande: ${stat.size} byte`);
    }

    // componiContactSheet + componiSideBySide + componiSideBySideJpeg (< 800 KB)
    const firstRaw = path.join(outDir, parsed.states[0].rawFile);
    const lastRaw = path.join(outDir, parsed.states[parsed.states.length - 1].rawFile);

    const sbsPng = path.join(outDir, 'side-by-side.png');
    await componiSideBySide(firstRaw, lastRaw, sbsPng);
    const sbsMeta = await sharp(sbsPng).metadata();
    assert.equal(sbsMeta.width, 2160);
    assert.equal(sbsMeta.height, 1920);

    const sbsJpg = path.join(outDir, 'side-by-side.jpg');
    const jpgInfo = await componiSideBySideJpeg(firstRaw, lastRaw, sbsJpg);
    assert.ok(jpgInfo.bytes > 0 && jpgInfo.bytes <= MAX_JPEG_BYTES);
    const jpgMeta = await sharp(sbsJpg).metadata();
    assert.equal(jpgMeta.format, 'jpeg');

    const extraSheet = path.join(outDir, 'custom_sheet.jpg');
    const csInfo = await componiContactSheet([firstRaw, lastRaw], extraSheet, { cols: 2, rows: 1, quality: 82 });
    assert.ok(csInfo.bytes > 0 && csInfo.bytes <= MAX_JPEG_BYTES);
    assert.ok(autopsia.states.length >= 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('scarica: normalizza video orizzontale breve emettendo warning espliciti', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-norm-test-'));
  try {
    const ffmpegBin = trovaFfmpeg();
    const img = path.join(tmp, 'h.png');
    await sharp({
      create: { width: 640, height: 360, channels: 3, background: { r: 24, g: 30, b: 44 } },
    })
      .png()
      .toFile(img);

    const src = path.join(tmp, 'orizz.mp4');
    execFileSync(
      ffmpegBin,
      ['-y', '-v', 'error', '-loop', '1', '-i', img, '-t', '1.8', '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', src],
      { stdio: 'pipe' },
    );

    const prep = preparaVideo({ input: src, workDir: path.join(tmp, 'work') });
    assert.equal(prep.warnings.length, 2);
    assert.equal(prep.resized, true);
    assert.equal(prep.normalizedMeta.width, 1080);
    assert.equal(prep.normalizedMeta.height, 1920);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
