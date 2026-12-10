import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { KEY_FRAME_SLOTS, parseScdetStderr } from './autopsia.mjs';
import { parseCliArgs, runAutopsiaPipeline } from './cli.mjs';
import { componiSideBySide } from './griglia.mjs';
import {
  isUrl,
  preparaVideo,
  scaricaUrl,
  trovaFfmpeg,
  validaIngresso,
} from './scarica.mjs';

async function generaClipSintetica(dir) {
  const ffmpegBin = trovaFfmpeg();
  const s1 = path.join(dir, 's1.png');
  const s2 = path.join(dir, 's2.png');
  const s3 = path.join(dir, 's3.png');

  // Scena 1 (0-2s): sfondo scuro #141416, hook bianco + oro #F5B041, sottotitolo in basso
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

  // Scena 2 (2-4s): taglio netto su B-roll luminoso + badge giallo #FFE600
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

  // Scena 3 (4-6s): taglio netto con card ad alto contrasto #FFE600 + accento #FF2E63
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

  // Video 6s (3 clip da 2s ciascuna -> 2 tagli netti a 2.0s e 4.0s)
  const v1 = path.join(dir, 'v1.mp4');
  const v2 = path.join(dir, 'v2.mp4');
  const v3 = path.join(dir, 'v3.mp4');
  for (const [img, out] of [
    [s1, v1],
    [s2, v2],
    [s3, v3],
  ]) {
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
        '2',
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
  fs.writeFileSync(listFile, `file '${v1}'\nfile '${v2}'\nfile '${v3}'\n`, 'utf8');

  // Audio PCM sintetico 6s @ 16kHz: fondo basso (-46 dBFS) + 2 picchi SFX a t=2.0s e t=4.0s (durata 80ms)
  const sr = 16000;
  const totalSec = 6;
  const samples = sr * totalSec;
  const pcm = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i += 1) {
    const t = i / sr;
    const inBurst = (t >= 1.96 && t <= 2.06) || (t >= 3.96 && t <= 4.06);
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

test('scarica: validaIngresso, isUrl e gestione errori parlanti yt-dlp', () => {
  assert.equal(isUrl('https://www.instagram.com/reel/abc/'), true);
  assert.equal(isUrl('/tmp/video.mp4'), false);

  const ok = validaIngresso({ width: 1080, height: 1920, durationSec: 12 });
  assert.deepEqual(ok, { warnings: [], needsTrim: false, needsResize: false });

  const bad = validaIngresso({ width: 1920, height: 1080, durationSec: 2.1 });
  assert.equal(bad.warnings.length, 2);
  assert.match(bad.warnings[0], /non verticale/i);
  assert.match(bad.warnings[1], /inferiore a 3s/i);
  assert.equal(bad.needsResize, true);
  assert.equal(bad.needsTrim, false);

  const longVid = validaIngresso({ width: 720, height: 1280, durationSec: 45 });
  assert.equal(longVid.needsTrim, true);
  assert.equal(longVid.needsResize, true);

  assert.throws(
    () =>
      scaricaUrl('https://example.com/reel/1', path.join(os.tmpdir(), 'nope.mp4'), {
        ytdlpBin: 'yt-dlp-binario-inesistente-xyz',
        cookiesB64: Buffer.from('# fake cookie\n').toString('base64'),
      }),
    /yt-dlp non trovato/,
  );
});

test('autopsia: parseScdetStderr filtra t<0.15s e deduplica tagli vicini', () => {
  const sample = [
    '[scdet @ 0x1] lavfi.scd.score: 30.2, lavfi.scd.time: 0.050',
    '[scdet @ 0x1] lavfi.scd.score: 48.1, lavfi.scd.time: 2.000',
    '[scdet @ 0x1] lavfi.scd.score: 14.0, lavfi.scd.time: 2.080',
    '[scdet @ 0x1] lavfi.scd.score: 52.7, lavfi.scd.time: 4.033',
  ].join('\n');
  assert.deepEqual(parseScdetStderr(sample), [2, 4.033]);
});

test('cli: parseCliArgs valida --input, --out e opzioni sconosciute', () => {
  const parsed = parseCliArgs(['--input=/tmp/a.mp4', '--out=/tmp/out']);
  assert.equal(parsed.input, '/tmp/a.mp4');
  assert.equal(parsed.out, '/tmp/out');
  assert.equal(parsed.keepVideo, false);

  assert.throws(() => parseCliArgs(['--out=/tmp/out']), /Manca --input/);
  assert.throws(() => parseCliArgs(['--input=a.mp4', '--boh=1']), /Opzione sconosciuta/);
});

test('pipeline completa stili:autopsia + componiSideBySide su clip sintetica 1080x1920', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clona-autopsia-test-'));
  try {
    const clipPath = await generaClipSintetica(tmp);
    const outDir = path.join(tmp, 'out');
    const { autopsia } = await runAutopsiaPipeline({ input: clipPath, out: outDir });

    // autopsia.json presente e valido
    const jsonPath = path.join(outDir, 'autopsia.json');
    assert.ok(fs.existsSync(jsonPath));
    const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    assert.equal(parsed.video.width, 1080);
    assert.equal(parsed.video.height, 1920);
    assert.equal(parsed.video.hasAudio, true);
    assert.ok(parsed.video.durationSec >= 5.5 && parsed.video.durationSec <= 6.5);

    // Rilevamento tagli (attesi almeno i 2 tagli a ~2.0s e ~4.0s)
    assert.ok(parsed.cuts.totalCuts >= 2, `attesi >= 2 tagli, trovati ${parsed.cuts.totalCuts}`);
    assert.ok(parsed.cuts.cutsSec.some((t) => Math.abs(t - 2.0) <= 0.35), `manca taglio ~2s in ${parsed.cuts.cutsSec}`);
    assert.ok(parsed.cuts.cutsSec.some((t) => Math.abs(t - 4.0) <= 0.35), `manca taglio ~4s in ${parsed.cuts.cutsSec}`);
    assert.ok(parsed.cuts.avgShotDurationSec > 0);

    // Profilo audio & picchi SFX sincronizzati ai tagli
    assert.equal(parsed.audio.hasAudio, true);
    assert.ok(parsed.audio.sfxPeaksSec.length >= 2, `attesi >= 2 picchi SFX, trovati ${parsed.audio.sfxPeaksSec}`);
    assert.ok(parsed.audio.sfxSyncedToCutsRatio >= 0.5, `ratio sync troppo basso: ${parsed.audio.sfxSyncedToCutsRatio}`);

    // 5 PNG in raw/ e griglia/ tutti 1080x1920
    assert.equal(parsed.keyFrames.length, 5);
    for (const slot of KEY_FRAME_SLOTS) {
      const rawPng = path.join(outDir, 'raw', `${slot}.png`);
      const gridPng = path.join(outDir, 'griglia', `${slot}.png`);
      assert.ok(fs.existsSync(rawPng), `manca ${rawPng}`);
      assert.ok(fs.existsSync(gridPng), `manca ${gridPng}`);

      const rawMeta = await sharp(rawPng).metadata();
      const gridMeta = await sharp(gridPng).metadata();
      assert.equal(rawMeta.width, 1080);
      assert.equal(rawMeta.height, 1920);
      assert.equal(gridMeta.width, 1080);
      assert.equal(gridMeta.height, 1920);
      assert.notDeepEqual(fs.readFileSync(rawPng), fs.readFileSync(gridPng));
    }

    // Filmstrip d'entrata 3-frame orizzontale
    const filmstripPath = path.join(outDir, 'filmstrip_entry.png');
    assert.ok(fs.existsSync(filmstripPath));
    const fsMeta = await sharp(filmstripPath).metadata();
    assert.ok(fsMeta.width > fsMeta.height, `filmstrip deve essere orizzontale (${fsMeta.width}x${fsMeta.height})`);
    assert.equal(parsed.filmstrip.timestampsSec.length, 3);

    // Crop testo 2x
    assert.ok(Array.isArray(parsed.cropFiles) && parsed.cropFiles.length >= 2);
    for (const rel of parsed.cropFiles) {
      const p = path.join(outDir, rel);
      assert.ok(fs.existsSync(p), `manca ${p}`);
      const cm = await sharp(p).metadata();
      assert.equal(cm.width, 1920);
    }

    // Candidati #HEX reali
    assert.ok(parsed.candidateHexColors.length >= 3 && parsed.candidateHexColors.length <= 8);
    for (const hex of parsed.candidateHexColors) {
      assert.match(hex, /^#[0-9A-F]{6}$/);
    }

    // componiSideBySide -> PNG 2160x1920 valido
    const sbsPath = path.join(outDir, 'side-by-side.png');
    await componiSideBySide(
      path.join(outDir, 'raw', '01_hook.png'),
      path.join(outDir, 'raw', '04_inserto_o_card.png'),
      sbsPath,
    );
    assert.ok(fs.existsSync(sbsPath));
    const sbsMeta = await sharp(sbsPath).metadata();
    assert.equal(sbsMeta.width, 2160);
    assert.equal(sbsMeta.height, 1920);
    assert.ok(autopsia.keyFrames.length === 5);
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
