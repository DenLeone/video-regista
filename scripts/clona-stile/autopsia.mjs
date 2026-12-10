// Fase 2 Clonatore di Stili — Autopsia deterministica (zero chiamate AI).
// Estrae: tagli (FFmpeg scdet), profilo energetico audio + picchi SFX, 5 frame chiave nitidi,
// filmstrip d'entrata 3-frame (0ms/+60ms/+120ms) e top 8 candidati #HEX reali.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { supportaFiltro, trovaFfmpeg } from './scarica.mjs';

export const KEY_FRAME_SLOTS = [
  '01_hook',
  '02_sub_attivo',
  '03_cambio_scena',
  '04_inserto_o_card',
  '05_chiusura',
];

function round3(n) {
  return Number(Number(n || 0).toFixed(3));
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

// ── 1. Rilevamento tagli (FFmpeg scdet, con fallback raw frame-diff se ffmpeg minimale) ──
export function parseScdetStderr(stderrText) {
  const cuts = [];
  const lines = String(stderrText || '').split('\n');
  for (const line of lines) {
    // Formato FFmpeg scdet: "lavfi.scd.score: 45.123, lavfi.scd.time: 2.000"
    const m = /lavfi\.scd\.time:\s*([0-9]+(?:\.[0-9]+)?)/i.exec(line);
    if (!m) continue;
    const t = Number(m[1]);
    if (!Number.isFinite(t) || t < 0.15) continue;
    if (cuts.length === 0 || t - cuts[cuts.length - 1] >= 0.25) {
      cuts.push(round3(t));
    }
  }
  return cuts;
}

const muxerCache = new Map();

function supportaMuxer(ffmpegBin, muxerName) {
  const key = `${ffmpegBin}:muxer:${muxerName}`;
  if (muxerCache.has(key)) return muxerCache.get(key);
  let ok = false;
  try {
    const out = execFileSync(ffmpegBin, ['-hide_banner', '-muxers'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    ok = new RegExp(`\\s${muxerName}\\s`).test(out);
  } catch {
    ok = false;
  }
  muxerCache.set(key, ok);
  return ok;
}

function analyzeRgbFrameSequence(rawBuffers, { width, height, fps, expectedDurationSec = null }) {
  const frames = [];
  let prevBuf = null;
  const bandY0 = Math.floor(height * 0.14);
  const bandY1 = Math.floor(height * 0.82);
  const expectedCount =
    expectedDurationSec != null && expectedDurationSec > 0
      ? Math.round(expectedDurationSec * fps)
      : rawBuffers.length;
  const leadOffset = Math.max(0, rawBuffers.length - expectedCount);

  for (let i = 0; i < rawBuffers.length; i += 1) {
    const buf = rawBuffers[i];
    const t = round3(Math.max(0, (i - leadOffset) / fps));

    let lumaSum = 0;
    const pixelCount = width * height;
    const gray = new Float32Array(pixelCount);
    for (let p = 0; p < pixelCount; p += 1) {
      const idx = p * 3;
      const y = 0.299 * buf[idx] + 0.587 * buf[idx + 1] + 0.114 * buf[idx + 2];
      gray[p] = y;
      lumaSum += y;
    }
    const lumaMean = lumaSum / pixelCount;

    let lapSum = 0;
    let lapSqSum = 0;
    let lapN = 0;
    for (let y = 1; y < height - 1; y += 2) {
      const row = y * width;
      for (let x = 1; x < width - 1; x += 2) {
        const p = row + x;
        const lap = gray[p - width] + gray[p + width] + gray[p - 1] + gray[p + 1] - 4 * gray[p];
        lapSum += lap;
        lapSqSum += lap * lap;
        lapN += 1;
      }
    }
    const lapMean = lapN > 0 ? lapSum / lapN : 0;
    const sharpness = lapN > 0 ? Math.max(0, lapSqSum / lapN - lapMean * lapMean) : 0;

    let diffFromPrev = 0;
    let bandDiffFromPrev = 0;
    if (prevBuf) {
      let fullDiff = 0;
      let bandDiff = 0;
      let bandPixels = 0;
      for (let y = 0; y < height; y += 2) {
        const inBand = y >= bandY0 && y <= bandY1;
        const row = y * width;
        for (let x = 0; x < width; x += 2) {
          const idx = (row + x) * 3;
          const d =
            (Math.abs(buf[idx] - prevBuf[idx]) +
              Math.abs(buf[idx + 1] - prevBuf[idx + 1]) +
              Math.abs(buf[idx + 2] - prevBuf[idx + 2])) /
            3;
          fullDiff += d;
          if (inBand) {
            bandDiff += d;
            bandPixels += 1;
          }
        }
      }
      const sampled = Math.ceil(height / 2) * Math.ceil(width / 2);
      diffFromPrev = (fullDiff / Math.max(1, sampled) / 255) * 100;
      bandDiffFromPrev = (bandDiff / Math.max(1, bandPixels) / 255) * 100;
    }

    frames.push({
      t,
      lumaMean: round3(lumaMean),
      sharpness: round3(sharpness),
      diffFromPrev: round3(diffFromPrev),
      bandDiffFromPrev: round3(bandDiffFromPrev),
      buf: Buffer.from(buf),
    });
    prevBuf = buf;
  }

  return frames;
}

async function scanRgbFrames(
  videoPath,
  { width = 160, height = 284, fps = 5, maxSec = null, expectedDurationSec = null, ffmpegBin },
) {
  if (supportaMuxer(ffmpegBin, 'rawvideo')) {
    const args = ['-v', 'error', '-i', videoPath];
    if (maxSec != null) args.push('-t', String(maxSec));
    args.push(
      '-vf',
      `scale=${width}:${height}`,
      '-r',
      String(fps),
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    );
    const res = spawnSync(ffmpegBin, args, { maxBuffer: 256 * 1024 * 1024 });
    if (res.status !== 0) {
      const err = res.stderr ? String(res.stderr).trim().split('\n')[0] : `exit ${res.status}`;
      throw new Error(`Scansione frame ffmpeg fallita: ${err}`);
    }
    const raw = res.stdout;
    const frameSize = width * height * 3;
    const count = Math.floor(raw.length / frameSize);
    const buffers = [];
    for (let i = 0; i < count; i += 1) {
      buffers.push(raw.subarray(i * frameSize, (i + 1) * frameSize));
    }
    return analyzeRgbFrameSequence(buffers, {
      width,
      height,
      fps,
      expectedDurationSec: maxSec ?? expectedDurationSec,
    });
  }

  // Fallback per build minimali di ffmpeg (es. Remotion compositor senza muxer rawvideo)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-frames-'));
  try {
    const args = ['-v', 'error', '-i', videoPath];
    if (maxSec != null) args.push('-t', String(maxSec));
    args.push(
      '-vf',
      `scale=${width}:${height}`,
      '-r',
      String(fps),
      '-f',
      'image2',
      path.join(tmpDir, 'f%05d.jpg'),
    );
    execFileSync(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const files = fs
      .readdirSync(tmpDir)
      .filter((f) => f.endsWith('.jpg'))
      .sort();
    const buffers = [];
    for (const file of files) {
      const buf = await sharp(path.join(tmpDir, file))
        .resize(width, height, { fit: 'fill' })
        .removeAlpha()
        .raw()
        .toBuffer();
      buffers.push(buf);
    }
    return analyzeRgbFrameSequence(buffers, {
      width,
      height,
      fps,
      expectedDurationSec: maxSec ?? expectedDurationSec,
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function frameVisualDistance(bufA, bufB) {
  if (!bufA || !bufB || bufA.length !== bufB.length) return 0;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < bufA.length; i += 12) {
    sum +=
      Math.abs(bufA[i] - bufB[i]) +
      Math.abs(bufA[i + 1] - bufB[i + 1]) +
      Math.abs(bufA[i + 2] - bufB[i + 2]);
    n += 3;
  }
  return n > 0 ? (sum / n / 255) * 100 : 0;
}

export async function rilevaTagli(videoPath, durationSec, opz = {}) {
  const ffmpegBin = opz.ffmpegBin ?? trovaFfmpeg();
  const threshold = opz.threshold ?? 8;

  let cutsSec = [];
  let method = 'scdet';

  if (supportaFiltro(ffmpegBin, 'scdet')) {
    const res = spawnSync(
      ffmpegBin,
      ['-hide_banner', '-i', videoPath, '-vf', `scdet=threshold=${threshold}`, '-an', '-f', 'null', '-'],
      { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
    );
    if (res.status !== 0) {
      throw new Error(`FFmpeg scdet fallito (exit ${res.status})`);
    }
    cutsSec = parseScdetStderr(res.stderr);
  } else {
    method = 'frame-diff';
    const frames = await scanRgbFrames(videoPath, {
      width: 120,
      height: 214,
      fps: 10,
      expectedDurationSec: durationSec,
      ffmpegBin,
    });
    for (const fr of frames) {
      if (fr.t < 0.15) continue;
      if (fr.diffFromPrev >= threshold) {
        if (cutsSec.length === 0 || fr.t - cutsSec[cutsSec.length - 1] >= 0.25) {
          cutsSec.push(fr.t);
        }
      }
    }
  }

  const totalCuts = cutsSec.length;
  const avgShotDurationSec =
    durationSec > 0 ? round3(durationSec / (totalCuts + 1)) : 0;

  return {
    cutsSec,
    totalCuts,
    avgShotDurationSec,
    method,
  };
}

function extractWavPcm(wavBuf) {
  // Trova il chunk "data" nel file WAV (funziona anche con chunk LIST/INFO extra)
  let offset = 12;
  while (offset + 8 <= wavBuf.length) {
    const id = wavBuf.toString('ascii', offset, offset + 4);
    const size = wavBuf.readUInt32LE(offset + 4);
    if (id === 'data') {
      return wavBuf.subarray(offset + 8, Math.min(wavBuf.length, offset + 8 + size));
    }
    offset += 8 + size + (size % 2);
  }
  return wavBuf.subarray(Math.min(44, wavBuf.length));
}

// ── 2. Profilo energetico audio (finestre 50ms) & picchi SFX sincronizzati ai tagli ──
export function analizzaAudio(videoPath, hasAudio, cutsSec = [], opz = {}) {
  const sampleStepMs = 50;
  if (!hasAudio) {
    return {
      hasAudio: false,
      sampleStepMs,
      meanRmsDb: null,
      peakRmsDb: null,
      sfxPeaksSec: [],
      sfxSyncedToCutsCount: 0,
      sfxSyncedToCutsRatio: 0,
    };
  }

  const ffmpegBin = opz.ffmpegBin ?? trovaFfmpeg();
  const sampleRate = 16000;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-wav-'));
  const wavPath = path.join(tmpDir, 'audio.wav');
  let pcm;
  try {
    execFileSync(
      ffmpegBin,
      ['-y', '-v', 'error', '-i', videoPath, '-vn', '-ac', '1', '-ar', String(sampleRate), '-c:a', 'pcm_s16le', '-f', 'wav', wavPath],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    pcm = extractWavPcm(fs.readFileSync(wavPath));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  const totalSamples = Math.floor(pcm.length / 2);
  const windowSamples = Math.round((sampleRate * sampleStepMs) / 1000); // 800 campioni = 50ms
  const windows = [];

  for (let start = 0; start + windowSamples <= totalSamples; start += windowSamples) {
    let sqSum = 0;
    let peak = 0;
    for (let i = 0; i < windowSamples; i += 1) {
      const sample = pcm.readInt16LE((start + i) * 2) / 32768;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
      sqSum += sample * sample;
    }
    const rms = Math.sqrt(sqSum / windowSamples);
    const rmsDb = rms > 1e-6 ? 20 * Math.log10(rms) : -96;
    const peakDb = peak > 1e-6 ? 20 * Math.log10(peak) : -96;
    windows.push({
      t: round3((start / sampleRate) + sampleStepMs / 2000),
      rmsDb: round3(rmsDb),
      peakDb: round3(peakDb),
    });
  }

  if (windows.length === 0) {
    return {
      hasAudio: true,
      sampleStepMs,
      meanRmsDb: -96,
      peakRmsDb: -96,
      sfxPeaksSec: [],
      sfxSyncedToCutsCount: 0,
      sfxSyncedToCutsRatio: 0,
    };
  }

  const rmsValues = windows.map((w) => w.rmsDb);
  const meanRmsDb = round3(rmsValues.reduce((a, b) => a + b, 0) / rmsValues.length);
  const peakRmsDb = round3(Math.max(...rmsValues));

  // Individua picchi improvvisi (+8 dB rispetto al contesto ±0.5s, sopra -32 dBFS, cooldown 250ms)
  const sfxPeaksSec = [];
  for (let i = 0; i < windows.length; i += 1) {
    const cur = windows[i];
    if (cur.rmsDb < -32) continue;

    const neighbors = [];
    for (let j = Math.max(0, i - 10); j <= Math.min(windows.length - 1, i + 10); j += 1) {
      if (Math.abs(j - i) <= 2) continue;
      neighbors.push(windows[j].rmsDb);
    }
    const baseline = neighbors.length ? median(neighbors) : meanRmsDb;
    const prevDb = i > 0 ? windows[i - 1].rmsDb : -96;
    const nextDb = i + 1 < windows.length ? windows[i + 1].rmsDb : -96;
    const isLocalMax = cur.rmsDb >= prevDb && cur.rmsDb >= nextDb;

    if (isLocalMax && cur.rmsDb >= baseline + 8) {
      if (sfxPeaksSec.length === 0 || cur.t - sfxPeaksSec[sfxPeaksSec.length - 1] >= 0.25) {
        sfxPeaksSec.push(cur.t);
      }
    }
  }

  const syncWindowSec = 0.15;
  let synced = 0;
  for (const peakT of sfxPeaksSec) {
    if (cutsSec.some((cutT) => Math.abs(cutT - peakT) <= syncWindowSec)) {
      synced += 1;
    }
  }

  const sfxSyncedToCutsRatio =
    sfxPeaksSec.length > 0 ? round3(synced / sfxPeaksSec.length) : 0;

  return {
    hasAudio: true,
    sampleStepMs,
    meanRmsDb,
    peakRmsDb,
    sfxPeaksSec,
    sfxSyncedToCutsCount: synced,
    sfxSyncedToCutsRatio,
  };
}

// ── 3. Selezione intelligente di 5 timestamp chiave ──
function pickBestFrame(frames, tMin, tMax, scoreFn) {
  const inWindow = frames.filter((f) => f.t >= tMin && f.t <= tMax);
  const pool = inWindow.length > 0 ? inWindow : frames;
  if (pool.length === 0) return null;

  // Scarta frame neri o flash bianchi se esistono alternative pulite
  const clean = pool.filter((f) => f.lumaMean >= 14 && f.lumaMean <= 242);
  const candidates = clean.length > 0 ? clean : pool;

  let best = candidates[0];
  let bestScore = -Infinity;
  for (const fr of candidates) {
    const s = scoreFn(fr);
    if (s > bestScore) {
      bestScore = s;
      best = fr;
    }
  }
  return best;
}

function sharpnessStabilityScore(fr) {
  // Premia frame nitidi e fermi (penalizza motion blur/transizioni ad alta diff)
  const motionPenalty = 1 + fr.diffFromPrev * 0.25;
  return (fr.sharpness + 1) / motionPenalty;
}

export function selezionaTimestampChiave(frames, durationSec, cutsSec = []) {
  const dur = Math.max(0.5, durationSec);
  const safeEnd = Math.max(0.1, dur - 0.12);

  // 01_hook: nitido tra 0.5s e 2.2s
  const hookMin = Math.min(0.5, dur * 0.12);
  const hookMax = Math.min(2.2, Math.max(hookMin + 0.2, dur * 0.38));
  const hookFrame = pickBestFrame(frames, hookMin, hookMax, sharpnessStabilityScore);

  // 02_sub_attivo: nitido tra 2.5s e 6.0s (adattato se il video dura < 6s)
  const subMin = dur >= 5.5 ? 2.5 : Math.min(dur * 0.25, safeEnd);
  const subMax = dur >= 5.5 ? Math.min(6.0, safeEnd) : Math.min(dur * 0.55, safeEnd);
  const subFrame = pickBestFrame(frames, subMin, subMax, (fr) => {
    const distBonus = hookFrame && Math.abs(fr.t - hookFrame.t) < 0.35 ? 0.2 : 1;
    return sharpnessStabilityScore(fr) * distBonus;
  });

  // 03_cambio_scena: subito dopo uno dei primi tagli (cut + 0.35s)
  const chosenCut = cutsSec.find((c) => c >= 0.8 && c + 0.35 <= safeEnd) ?? cutsSec.find((c) => c + 0.35 <= safeEnd);
  const cutTarget = chosenCut != null ? clamp(chosenCut + 0.35, 0.35, safeEnd) : clamp(dur * 0.45, 0.35, safeEnd);
  const sceneFrame = pickBestFrame(
    frames,
    Math.max(0.1, cutTarget - 0.18),
    Math.min(safeEnd, cutTarget + 0.18),
    sharpnessStabilityScore,
  );

  // 04_inserto_o_card: tra 5s e 18s (o fascia 55%..90% su clip brevi) con max variazione rispetto all'hook
  const cardMin = dur >= 7.0 ? 5.0 : Math.min(dur * 0.55, safeEnd);
  const cardMax = dur >= 7.0 ? Math.min(18.0, safeEnd) : Math.min(dur * 0.88, safeEnd);
  const cardFrame = pickBestFrame(frames, cardMin, cardMax, (fr) => {
    const dist = hookFrame ? frameVisualDistance(hookFrame.buf, fr.buf) : 0;
    const sharpFactor = Math.log10(fr.sharpness + 10);
    return (dist + 1) * sharpFactor;
  });

  // 05_chiusura: parte finale della finestra analizzata
  const closeMin = Math.max(dur * 0.82, dur - 3.0);
  const closeFrame = pickBestFrame(frames, Math.min(closeMin, safeEnd), safeEnd, sharpnessStabilityScore);

  const selected = {
    '01_hook': hookFrame?.t ?? clamp(0.8, 0, safeEnd),
    '02_sub_attivo': subFrame?.t ?? clamp(dur * 0.4, 0, safeEnd),
    '03_cambio_scena': sceneFrame?.t ?? cutTarget,
    '04_inserto_o_card': cardFrame?.t ?? clamp(dur * 0.7, 0, safeEnd),
    '05_chiusura': closeFrame?.t ?? safeEnd,
  };

  return selected;
}

export function esportaFramePng(videoPath, timeSec, outPng, opz = {}) {
  const ffmpegBin = opz.ffmpegBin ?? trovaFfmpeg();
  fs.mkdirSync(path.dirname(path.resolve(outPng)), { recursive: true });
  execFileSync(
    ffmpegBin,
    ['-y', '-v', 'error', '-ss', String(Math.max(0, timeSec)), '-i', videoPath, '-frames:v', '1', outPng],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  if (!fs.existsSync(outPng)) {
    throw new Error(`Impossibile estrarre il frame a t=${timeSec}s`);
  }
  return outPng;
}

// ── 4. Filmstrip d'entrata 3-frame (t0, t0 + 60ms, t0 + 120ms) ──
export async function creaFilmstripEntrata(videoPath, durationSec, outPng, opz = {}) {
  const ffmpegBin = opz.ffmpegBin ?? trovaFfmpeg();
  const scanLimit = Math.min(3.5, Math.max(0.4, durationSec - 0.14));
  const fastFrames = await scanRgbFrames(videoPath, {
    width: 144,
    height: 256,
    fps: 25,
    maxSec: scanLimit,
    ffmpegBin,
  });

  const diffs = fastFrames.slice(1).map((f) => f.bandDiffFromPrev);
  const baseDiff = median(diffs);
  const spikeThreshold = Math.max(1.8, baseDiff * 2.8);

  let t0 = clamp(0.2, 0, Math.max(0, durationSec - 0.16));
  for (let i = 1; i < fastFrames.length; i += 1) {
    const fr = fastFrames[i];
    if (fr.bandDiffFromPrev >= spikeThreshold && fr.lumaMean >= 12) {
      t0 = clamp(fr.t, 0, Math.max(0, durationSec - 0.16));
      break;
    }
  }

  const maxT = Math.max(0, durationSec - 0.04);
  const timestampsSec = [
    round3(clamp(t0, 0, maxT)),
    round3(clamp(t0 + 0.06, 0, maxT)),
    round3(clamp(t0 + 0.12, 0, maxT)),
  ];
  const labels = [
    `0ms (t=${timestampsSec[0].toFixed(2)}s)`,
    `+60ms (t=${timestampsSec[1].toFixed(2)}s)`,
    `+120ms (t=${timestampsSec[2].toFixed(2)}s)`,
  ];

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'filmstrip-'));
  const panelW = 540;
  const panelH = 960;
  const headerH = 48;

  try {
    const buffers = [];
    for (let i = 0; i < 3; i += 1) {
      const framePath = path.join(tmpDir, `f${i}.png`);
      esportaFramePng(videoPath, timestampsSec[i], framePath, { ffmpegBin });
      const buf = await sharp(framePath)
        .resize(panelW, panelH, { fit: 'cover' })
        .png()
        .toBuffer();
      buffers.push(buf);
    }

    const totalW = panelW * 3;
    const totalH = headerH + panelH;
    const headerSvg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}">
        <rect x="0" y="0" width="${totalW}" height="${headerH}" fill="#141416" />
        ${labels
          .map(
            (lbl, idx) =>
              `<text x="${idx * panelW + panelW / 2}" y="32" text-anchor="middle" font-family="monospace, sans-serif" font-size="22" font-weight="700" fill="${idx === 0 ? '#FFFFFF' : '#F5B041'}">${lbl}</text>`,
          )
          .join('\n')}
        <line x1="${panelW}" y1="0" x2="${panelW}" y2="${totalH}" stroke="#F5B041" stroke-width="3" />
        <line x1="${panelW * 2}" y1="0" x2="${panelW * 2}" y2="${totalH}" stroke="#F5B041" stroke-width="3" />
      </svg>`,
    );

    fs.mkdirSync(path.dirname(path.resolve(outPng)), { recursive: true });
    await sharp({
      create: {
        width: totalW,
        height: totalH,
        channels: 4,
        background: { r: 16, g: 16, b: 18, alpha: 1 },
      },
    })
      .composite([
        { input: buffers[0], left: 0, top: headerH },
        { input: buffers[1], left: panelW, top: headerH },
        { input: buffers[2], left: panelW * 2, top: headerH },
        { input: headerSvg, left: 0, top: 0 },
      ])
      .png({ compressionLevel: 6 })
      .toFile(outPng);

    return {
      t0Sec: timestampsSec[0],
      timestampsSec,
      width: totalW,
      height: totalH,
      file: path.basename(outPng),
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ── 5. Estrazione top 8 candidati #HEX reali dalle bande grafiche (hook + sottotitoli) ──
function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, v: max };
}

function isSkinTone(r, g, b, hsv, luma) {
  return (
    hsv.h >= 10 &&
    hsv.h <= 38 &&
    hsv.s >= 0.15 &&
    hsv.s <= 0.58 &&
    luma >= 65 &&
    luma <= 215 &&
    r > g &&
    g > b
  );
}

function rgbToHex(r, g, b) {
  const to2 = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${to2(r)}${to2(g)}${to2(b)}`.toUpperCase();
}

export async function estraiColoriCandidati(pngPaths, maxColors = 8) {
  const buckets = new Map();
  const quant = 12;

  for (const pngPath of pngPaths) {
    if (!fs.existsSync(pngPath)) continue;
    const { data, info } = await sharp(pngPath)
      .resize(360, 640, { fit: 'fill' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const w = info.width;
    const h = info.height;
    // Campiona la fascia hook (y 11%..48%) e la fascia sottotitoli (y 50%..82%) dentro x 5%..95%
    const x0 = Math.floor(w * 0.05);
    const x1 = Math.floor(w * 0.95);
    const y0 = Math.floor(h * 0.11);
    const y1 = Math.floor(h * 0.82);

    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        const idx = (y * w + x) * 3;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        const hsv = rgbToHsv(r, g, b);

        if (isSkinTone(r, g, b, hsv, luma)) continue;

        const isVeryBright = luma >= 215;
        const isVeryDark = luma <= 35;
        const isVivid = hsv.s >= 0.42 && luma >= 45 && luma <= 245;
        if (!isVeryBright && !isVeryDark && !isVivid) continue;

        // Peso maggiore ai colori saturi (accenti/evidenziazioni spesso occupano meno pixel dello sfondo scuro)
        const weight = isVivid ? 4 : isVeryBright ? 2 : 1;
        const kr = Math.floor(r / quant);
        const kg = Math.floor(g / quant);
        const kb = Math.floor(b / quant);
        const key = `${kr},${kg},${kb}`;

        let entry = buckets.get(key);
        if (!entry) {
          entry = { rSum: 0, gSum: 0, bSum: 0, count: 0, score: 0 };
          buckets.set(key, entry);
        }
        entry.rSum += r;
        entry.gSum += g;
        entry.bSum += b;
        entry.count += 1;
        entry.score += weight;
      }
    }
  }

  const ranked = Array.from(buckets.values())
    .map((e) => ({
      r: e.rSum / e.count,
      g: e.gSum / e.count,
      b: e.bSum / e.count,
      score: e.score,
    }))
    .sort((a, b) => b.score - a.score);

  const selected = [];
  for (const cand of ranked) {
    const tooClose = selected.some((prev) => {
      const dr = prev.r - cand.r;
      const dg = prev.g - cand.g;
      const db = prev.b - cand.b;
      return Math.sqrt(dr * dr + dg * dg + db * db) < 36;
    });
    if (tooClose) continue;
    selected.push(cand);
    if (selected.length >= maxColors) break;
  }

  return selected.map((c) => rgbToHex(c.r, c.g, c.b));
}

// ── Orchestratore autopsia completa ──
export async function eseguiAutopsia({
  videoPath,
  meta,
  outDir,
  warnings = [],
  originalMeta = null,
  trimmed = false,
  resized = false,
  ffmpegBin,
}) {
  const bin = ffmpegBin ?? trovaFfmpeg();
  fs.mkdirSync(outDir, { recursive: true });
  const rawDir = path.join(outDir, 'raw');
  fs.mkdirSync(rawDir, { recursive: true });

  // 1. Tagli
  const cuts = await rilevaTagli(videoPath, meta.durationSec, { ffmpegBin: bin });

  // 2. Audio & picchi SFX
  const audio = analizzaAudio(videoPath, meta.hasAudio, cuts.cutsSec, { ffmpegBin: bin });

  // 3. Scansione veloce + 5 frame chiave nitidi
  const scannedFrames = await scanRgbFrames(videoPath, {
    width: 144,
    height: 256,
    fps: 5,
    ffmpegBin: bin,
  });
  const keyTimestamps = selezionaTimestampChiave(scannedFrames, meta.durationSec, cuts.cutsSec);

  const keyFrames = [];
  for (const slot of KEY_FRAME_SLOTS) {
    const timeSec = keyTimestamps[slot];
    const filePath = path.join(rawDir, `${slot}.png`);
    esportaFramePng(videoPath, timeSec, filePath, { ffmpegBin: bin });
    keyFrames.push({
      slot,
      timeSec,
      rawFile: `raw/${slot}.png`,
      gridFile: `griglia/${slot}.png`,
    });
  }

  // 4. Filmstrip d'entrata 3-frame (0ms, +60ms, +120ms)
  const filmstripPath = path.join(outDir, 'filmstrip_entry.png');
  const filmstrip = await creaFilmstripEntrata(videoPath, meta.durationSec, filmstripPath, {
    ffmpegBin: bin,
  });

  // 5. Top 8 candidati #HEX reali
  const hexSources = [
    path.join(rawDir, '01_hook.png'),
    path.join(rawDir, '02_sub_attivo.png'),
    path.join(rawDir, '04_inserto_o_card.png'),
  ];
  const candidateHexColors = await estraiColoriCandidati(hexSources, 8);

  const autopsia = {
    versione: '2.0.0',
    generatoIl: new Date().toISOString(),
    video: {
      width: meta.width,
      height: meta.height,
      fps: meta.fps,
      durationSec: meta.durationSec,
      hasAudio: meta.hasAudio,
      trimmed,
      resized,
      original: originalMeta
        ? {
            width: originalMeta.width,
            height: originalMeta.height,
            fps: originalMeta.fps,
            durationSec: originalMeta.durationSec,
          }
        : null,
    },
    warnings,
    cuts: {
      cutsSec: cuts.cutsSec,
      totalCuts: cuts.totalCuts,
      avgShotDurationSec: cuts.avgShotDurationSec,
      method: cuts.method,
    },
    audio,
    keyFrames,
    filmstrip,
    candidateHexColors,
  };

  fs.writeFileSync(
    path.join(outDir, 'autopsia.json'),
    `${JSON.stringify(autopsia, null, 2)}\n`,
    'utf8',
  );

  return autopsia;
}
