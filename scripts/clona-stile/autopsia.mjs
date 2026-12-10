// Fase 2 Clonatore di Stili — Autopsia deterministica frame-by-frame @ 30 fps (zero chiamate AI).
// Estrae: tagli (FFmpeg scdet calibrato + incrocio discontinuità audio 33ms), cut_pre/cut_post,
// entrate grafiche immuni a mani/volto/B-roll (stabilità spaziale >= 5 frame / >= 150ms),
// fino a 14 stati visivi unici (dedup pHash + istogramma), 3 micro-filmstrip da 6 frame @ 30 fps
// (filmstrip_hook/sub/card.png) e colori #HEX reali separati per regione (hook, subtitles, cards).
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { supportaFiltro, TARGET_FPS, trovaFfmpeg } from './scarica.mjs';

export const MAX_UNIQUE_STATES = 14;
export const FILMSTRIP_FRAMES = 6;
export const MIN_STATIC_GRAPHIC_FRAMES = 5; // >= 150ms @ 30 fps
export const SYNC_WINDOW_SEC = 0.12; // ±120ms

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

// ── 1. Scansione densa a 30 fps (max 30s = 900 frame) ──
function computePHash16(gray, width, height) {
  // Griglia 16x16 sulla fascia grafica (y 10%..90%) -> 256 bit (32 byte)
  const cells = new Float32Array(256);
  const yStart = Math.floor(height * 0.1);
  const ySpan = Math.max(16, Math.floor(height * 0.8));
  let sum = 0;

  for (let cy = 0; cy < 16; cy += 1) {
    const py = Math.min(height - 1, yStart + Math.floor(((cy + 0.5) * ySpan) / 16));
    const row = py * width;
    for (let cx = 0; cx < 16; cx += 1) {
      const px = Math.min(width - 1, Math.floor(((cx + 0.5) * width) / 16));
      const v = gray[row + px];
      cells[cy * 16 + cx] = v;
      sum += v;
    }
  }
  const mean = sum / 256;
  const bits = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) {
    bits[i] = cells[i] >= mean ? 1 : 0;
  }
  return bits;
}

function computeGraphicHistogram(buf, width, height) {
  // Istogramma compatto RGB 4x4x4 = 64 bin (normalizzato) sulle zone grafiche (y 10%..90%)
  const hist = new Float32Array(64);
  const y0 = Math.floor(height * 0.1);
  const y1 = Math.floor(height * 0.9);
  let total = 0;
  for (let y = y0; y < y1; y += 2) {
    const row = y * width;
    for (let x = 0; x < width; x += 2) {
      const idx = (row + x) * 3;
      const r = buf[idx] >> 6;
      const g = buf[idx + 1] >> 6;
      const b = buf[idx + 2] >> 6;
      hist[(r << 4) | (g << 2) | b] += 1;
      total += 1;
    }
  }
  if (total > 0) {
    for (let i = 0; i < 64; i += 1) hist[i] /= total;
  }
  return hist;
}

function pHashDistance(bitsA, bitsB) {
  let diff = 0;
  for (let i = 0; i < bitsA.length; i += 1) {
    if (bitsA[i] !== bitsB[i]) diff += 1;
  }
  return diff / bitsA.length; // 0..1
}

function histogramDistance(hA, hB) {
  let sum = 0;
  for (let i = 0; i < hA.length; i += 1) {
    sum += Math.abs(hA[i] - hB[i]);
  }
  return sum / 2; // 0..1
}

function buildBandGraphicMask(buf, gray, width, height, yFrac0, yFrac1) {
  const y0 = Math.max(1, Math.floor(height * yFrac0));
  const y1 = Math.min(height - 2, Math.floor(height * yFrac1));
  const x0 = Math.max(1, Math.floor(width * 0.05));
  const x1 = Math.min(width - 2, Math.floor(width * 0.95));
  const rows = y1 - y0;
  const cols = x1 - x0;
  const mask = new Uint8Array(rows * cols);
  let inkCount = 0;

  for (let y = y0; y < y1; y += 1) {
    const gRow = y * width;
    const mRow = (y - y0) * cols;
    for (let x = x0; x < x1; x += 1) {
      const p = gRow + x;
      const idx = p * 3;
      const r = buf[idx];
      const g = buf[idx + 1];
      const b = buf[idx + 2];
      const luma = gray[p];
      const edge =
        Math.abs(luma - gray[p - 1]) +
        Math.abs(luma - gray[p + 1]) +
        Math.abs(luma - gray[p - width]) +
        Math.abs(luma - gray[p + width]);

      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

      // Pixel grafici ad alto contrasto: bordi netti (testo/stroke/card), bianco brillante o accento saturo
      const isGraphic = edge >= 78 || (luma >= 218 && edge >= 24) || (sat >= 0.48 && luma >= 55 && edge >= 20);
      if (isGraphic) {
        mask[mRow + (x - x0)] = 1;
        inkCount += 1;
      }
    }
  }
  return { mask, inkRatio: inkCount / Math.max(1, mask.length) };
}

function maskOverlapIoU(mA, mB) {
  let inter = 0;
  let union = 0;
  for (let i = 0; i < mA.length; i += 1) {
    const a = mA[i];
    const b = mB[i];
    if (a | b) {
      union += 1;
      if (a & b) inter += 1;
    }
  }
  return union === 0 ? 1 : inter / union;
}

function maskNewInkRatio(prevMask, curMask) {
  let added = 0;
  for (let i = 0; i < curMask.length; i += 1) {
    if (curMask[i] && !prevMask[i]) added += 1;
  }
  return added / Math.max(1, curMask.length);
}

function analyzeDenseFrames(rawBuffers, { width, height, fps, expectedDurationSec = null }) {
  const frames = [];
  let prevBuf = null;
  const expectedCount =
    expectedDurationSec != null && expectedDurationSec > 0
      ? Math.round(expectedDurationSec * fps)
      : rawBuffers.length;
  const leadOffset = Math.max(0, rawBuffers.length - expectedCount);

  for (let i = 0; i < rawBuffers.length; i += 1) {
    const buf = rawBuffers[i];
    const frameIdx = Math.max(0, i - leadOffset);
    const t = round3(frameIdx / fps);

    const pixelCount = width * height;
    const gray = new Float32Array(pixelCount);
    let lumaSum = 0;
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
    if (prevBuf) {
      let sum = 0;
      let n = 0;
      for (let p = 0; p < buf.length; p += 6) {
        sum +=
          Math.abs(buf[p] - prevBuf[p]) +
          Math.abs(buf[p + 1] - prevBuf[p + 1]) +
          Math.abs(buf[p + 2] - prevBuf[p + 2]);
        n += 3;
      }
      diffFromPrev = n > 0 ? (sum / n / 255) * 100 : 0;
    }

    const pHash = computePHash16(gray, width, height);
    const hist = computeGraphicHistogram(buf, width, height);
    const hookMask = buildBandGraphicMask(buf, gray, width, height, 0.1, 0.38);
    const cardMask = buildBandGraphicMask(buf, gray, width, height, 0.24, 0.64);
    const subMask = buildBandGraphicMask(buf, gray, width, height, 0.58, 0.9);

    frames.push({
      frameIdx,
      t,
      lumaMean: round3(lumaMean),
      sharpness: round3(sharpness),
      diffFromPrev: round3(diffFromPrev),
      pHash,
      hist,
      masks: {
        hook: hookMask,
        card: cardMask,
        subtitles: subMask,
      },
    });
    prevBuf = buf;
  }

  return frames;
}

export async function scansionaVideo30Fps(
  videoPath,
  { width = 96, height = 170, fps = TARGET_FPS, maxSec = 30, expectedDurationSec = null, ffmpegBin },
) {
  const bin = ffmpegBin ?? trovaFfmpeg();
  const limitSec = expectedDurationSec ? Math.min(maxSec, expectedDurationSec + 0.2) : maxSec;

  if (supportaMuxer(bin, 'rawvideo')) {
    const args = [
      '-v',
      'error',
      '-i',
      videoPath,
      '-t',
      String(limitSec),
      '-vf',
      `scale=${width}:${height}`,
      '-r',
      String(fps),
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    ];
    const res = spawnSync(bin, args, { maxBuffer: 256 * 1024 * 1024 });
    if (res.status !== 0) {
      const err = res.stderr ? String(res.stderr).trim().split('\n')[0] : `exit ${res.status}`;
      throw new Error(`Scansione 30fps ffmpeg fallita: ${err}`);
    }
    const raw = res.stdout;
    const frameSize = width * height * 3;
    const count = Math.floor(raw.length / frameSize);
    const buffers = [];
    for (let i = 0; i < count; i += 1) {
      buffers.push(raw.subarray(i * frameSize, (i + 1) * frameSize));
    }
    return analyzeDenseFrames(buffers, { width, height, fps, expectedDurationSec });
  }

  // Fallback per build minimali di ffmpeg (es. Remotion compositor senza muxer rawvideo)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-30fps-'));
  try {
    const args = [
      '-v',
      'error',
      '-i',
      videoPath,
      '-t',
      String(limitSec),
      '-vf',
      `scale=${width}:${height}`,
      '-r',
      String(fps),
      '-q:v',
      '5',
      '-f',
      'image2',
      path.join(tmpDir, 'f%05d.jpg'),
    ];
    execFileSync(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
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
    return analyzeDenseFrames(buffers, { width, height, fps, expectedDurationSec });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ── 2. Audio campionato ogni 33ms (1 frame @ 30 fps) ──
function extractWavPcm(wavBuf) {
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

export function analizzaAudio33ms(videoPath, hasAudio, opz = {}) {
  const sampleStepMs = 33;
  if (!hasAudio) {
    return {
      hasAudio: false,
      sampleStepMs,
      meanRmsDb: null,
      peakRmsDb: null,
      sfxPeaksSec: [],
      discontinuitiesSec: [],
      sfxSyncedToCutsCount: 0,
      sfxSyncedToCutsRatio: 0,
      sfxSyncedToGraphicsCount: 0,
      sfxSyncedToGraphicsRatio: 0,
    };
  }

  const ffmpegBin = opz.ffmpegBin ?? trovaFfmpeg();
  const sampleRate = 16000;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-33ms-'));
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
  const windowSamples = Math.round(sampleRate / TARGET_FPS); // ~533 campioni = 33.33ms = 1 frame @ 30fps
  const windows = [];

  for (let start = 0; start + windowSamples <= totalSamples; start += windowSamples) {
    let sqSum = 0;
    let peak = 0;
    let zc = 0;
    let prevSample = 0;
    for (let i = 0; i < windowSamples; i += 1) {
      const sample = pcm.readInt16LE((start + i) * 2) / 32768;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
      sqSum += sample * sample;
      if (i > 0 && ((sample >= 0 && prevSample < 0) || (sample < 0 && prevSample >= 0))) zc += 1;
      prevSample = sample;
    }
    const rms = Math.sqrt(sqSum / windowSamples);
    const rmsDb = rms > 1e-6 ? 20 * Math.log10(rms) : -96;
    windows.push({
      frameIdx: windows.length,
      t: round3((start / sampleRate) + 1 / (2 * TARGET_FPS)),
      rmsDb: round3(rmsDb),
      zcr: zc / windowSamples,
    });
  }

  if (windows.length === 0) {
    return {
      hasAudio: true,
      sampleStepMs,
      meanRmsDb: -96,
      peakRmsDb: -96,
      sfxPeaksSec: [],
      discontinuitiesSec: [],
      sfxSyncedToCutsCount: 0,
      sfxSyncedToCutsRatio: 0,
      sfxSyncedToGraphicsCount: 0,
      sfxSyncedToGraphicsRatio: 0,
    };
  }

  const rmsValues = windows.map((w) => w.rmsDb);
  const meanRmsDb = round3(rmsValues.reduce((a, b) => a + b, 0) / rmsValues.length);
  const peakRmsDb = round3(Math.max(...rmsValues));

  const sfxPeaksSec = [];
  const discontinuitiesSec = [];

  for (let i = 0; i < windows.length; i += 1) {
    const cur = windows[i];

    // Discontinuità audio brusca (utile per confermare jump-cut talking-head)
    if (i >= 2 && i + 1 < windows.length) {
      const deltaDb = Math.abs(cur.rmsDb - windows[i - 1].rmsDb);
      const deltaZcr = Math.abs(cur.zcr - windows[i - 1].zcr);
      if ((deltaDb >= 10 && Math.max(cur.rmsDb, windows[i - 1].rmsDb) > -38) || (deltaDb >= 6 && deltaZcr >= 0.08)) {
        if (discontinuitiesSec.length === 0 || cur.t - discontinuitiesSec[discontinuitiesSec.length - 1] >= 0.2) {
          discontinuitiesSec.push(cur.t);
        }
      }
    }

    // Picco SFX improvviso (+8 dB sul contesto locale ±0.5s, sopra -32 dBFS)
    if (cur.rmsDb < -32) continue;
    const neighbors = [];
    for (let j = Math.max(0, i - 15); j <= Math.min(windows.length - 1, i + 15); j += 1) {
      if (Math.abs(j - i) <= 3) continue;
      neighbors.push(windows[j].rmsDb);
    }
    const baseline = neighbors.length ? median(neighbors) : meanRmsDb;
    const prevDb = i > 0 ? windows[i - 1].rmsDb : -96;
    const nextDb = i + 1 < windows.length ? windows[i + 1].rmsDb : -96;
    if (cur.rmsDb >= prevDb && cur.rmsDb >= nextDb && cur.rmsDb >= baseline + 8) {
      if (sfxPeaksSec.length === 0 || cur.t - sfxPeaksSec[sfxPeaksSec.length - 1] >= 0.22) {
        sfxPeaksSec.push(cur.t);
      }
    }
  }

  return {
    hasAudio: true,
    sampleStepMs,
    meanRmsDb,
    peakRmsDb,
    sfxPeaksSec,
    discontinuitiesSec,
    sfxSyncedToCutsCount: 0,
    sfxSyncedToCutsRatio: 0,
    sfxSyncedToGraphicsCount: 0,
    sfxSyncedToGraphicsRatio: 0,
  };
}

// ── 3. Tagli calibrati (FFmpeg scdet + incrocio discontinuità audio 33ms) ──
export function parseScdetEvents(stderrText) {
  const events = [];
  const lines = String(stderrText || '').split('\n');
  for (const line of lines) {
    const m = /lavfi\.scd\.score:\s*([0-9]+(?:\.[0-9]+)?).*lavfi\.scd\.time:\s*([0-9]+(?:\.[0-9]+)?)/i.exec(line);
    if (!m) {
      const mTimeOnly = /lavfi\.scd\.time:\s*([0-9]+(?:\.[0-9]+)?)/i.exec(line);
      if (!mTimeOnly) continue;
      const t = Number(mTimeOnly[1]);
      if (!Number.isFinite(t) || t < 0.15) continue;
      if (events.length === 0 || t - events[events.length - 1].t >= 0.25) {
        events.push({ t: round3(t), score: 15 });
      }
      continue;
    }
    const score = Number(m[1]);
    const t = Number(m[2]);
    if (!Number.isFinite(t) || t < 0.15) continue;
    if (events.length === 0 || t - events[events.length - 1].t >= 0.25) {
      events.push({ t: round3(t), score: round3(score) });
    } else if (score > events[events.length - 1].score) {
      events[events.length - 1] = { t: round3(t), score: round3(score) };
    }
  }
  return events;
}

export function parseScdetStderr(stderrText) {
  return parseScdetEvents(stderrText).map((e) => e.t);
}

export async function rilevaTagli30Fps(videoPath, durationSec, denseFrames, audioInfo, opz = {}) {
  const ffmpegBin = opz.ffmpegBin ?? trovaFfmpeg();
  const strongThreshold = opz.strongThreshold ?? 8;
  const subtleThreshold = opz.subtleThreshold ?? 4.5;
  const audioHints = [...(audioInfo.sfxPeaksSec || []), ...(audioInfo.discontinuitiesSec || [])];
  const hasNearbyAudioHint = (t) => audioHints.some((at) => Math.abs(at - t) <= 0.12);

  let rawEvents = [];
  let method = 'scdet';

  if (supportaFiltro(ffmpegBin, 'scdet')) {
    const res = spawnSync(
      ffmpegBin,
      ['-hide_banner', '-i', videoPath, '-vf', `scdet=threshold=${subtleThreshold}`, '-an', '-f', 'null', '-'],
      { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
    );
    if (res.status !== 0) {
      throw new Error(`FFmpeg scdet fallito (exit ${res.status})`);
    }
    const parsed = parseScdetEvents(res.stderr);
    for (const ev of parsed) {
      // Tagli forti passano sempre; tagli sottili (jump-cut talking-head nella stessa stanza) passano se confermati da audio o picco visivo netto
      if (ev.score >= strongThreshold || hasNearbyAudioHint(ev.t)) {
        rawEvents.push(ev);
      }
    }
  } else {
    method = 'frame-diff-30fps';
    for (const fr of denseFrames) {
      if (fr.t < 0.15) continue;
      if (fr.diffFromPrev >= strongThreshold || (fr.diffFromPrev >= subtleThreshold && hasNearbyAudioHint(fr.t))) {
        rawEvents.push({ t: fr.t, score: fr.diffFromPrev });
      }
    }
  }

  // Anche con scdet, controlla eventuali jump-cut talking-head con salto frame-diff + discontinuità audio entro ±120ms
  for (const fr of denseFrames) {
    if (fr.t < 0.15) continue;
    if (fr.diffFromPrev >= 4.0 && hasNearbyAudioHint(fr.t)) {
      const already = rawEvents.some((e) => Math.abs(e.t - fr.t) < 0.25);
      if (!already) rawEvents.push({ t: fr.t, score: round3(fr.diffFromPrev) });
    }
  }

  rawEvents.sort((a, b) => a.t - b.t);
  const deduped = [];
  for (const ev of rawEvents) {
    if (deduped.length === 0 || ev.t - deduped[deduped.length - 1].t >= 0.25) {
      deduped.push(ev);
    } else if (ev.score > deduped[deduped.length - 1].score) {
      deduped[deduped.length - 1] = ev;
    }
  }

  const cutsSec = deduped.map((e) => e.t);
  const cutsFrame = deduped.map((e) => Math.round(e.t * TARGET_FPS));
  const totalCuts = cutsSec.length;
  const avgShotDurationSec = durationSec > 0 ? round3(durationSec / (totalCuts + 1)) : 0;

  let strongest = null;
  for (const ev of deduped) {
    if (!strongest || ev.score > strongest.score) strongest = ev;
  }

  return {
    cutsFrame,
    cutsSec,
    totalCuts,
    avgShotDurationSec,
    method,
    strongest,
  };
}

// ── 4. Rilevamento entrate grafiche immune a mani, testa e B-roll (stabilità >= 5 frame / >= 150ms) ──
export function rilevaEntrateGrafiche(denseFrames, opz = {}) {
  const minStaticFrames = opz.minStaticFrames ?? MIN_STATIC_GRAPHIC_FRAMES;
  const regions = ['hook', 'subtitles', 'card'];
  const entries = [];

  for (const region of regions) {
    let cooldownUntil = -1;

    for (let i = 2; i + minStaticFrames < denseFrames.length; i += 1) {
      if (i < cooldownUntil) continue;
      const cur = denseFrames[i];
      const prev = denseFrames[i - 2];
      if (cur.lumaMean < 10) continue;

      const curMask = cur.masks[region];
      const prevMask = prev.masks[region];
      const newInk = maskNewInkRatio(prevMask.mask, curMask.mask);

      // Condizione 1: comparsa netta di pixel grafici ad alto contrasto nella banda
      const hasOnset =
        (newInk >= 0.012 && curMask.inkRatio >= 0.015) ||
        (i === 2 && curMask.inkRatio >= 0.025);
      if (!hasOnset) continue;

      // Condizione 2: la grafica comparsa deve stabilizzarsi e restare ferma per almeno 5 frame consecutivi (>=150ms).
      // Mani che gesticolano o testa che si muove cambiano posizione ogni frame -> IoU bassa -> scartate!
      let settleOffset = 0;
      let stableRun = 0;
      let avgStability = 0;

      for (let off = 0; off <= 4; off += 1) {
        const anchorIdx = i + off;
        if (anchorIdx + minStaticFrames >= denseFrames.length) break;
        const anchorMask = denseFrames[anchorIdx].masks[region].mask;
        let run = 0;
        let iouSum = 0;
        for (let k = 1; k <= minStaticFrames; k += 1) {
          const nextMask = denseFrames[anchorIdx + k].masks[region].mask;
          const iou = maskOverlapIoU(anchorMask, nextMask);
          if (iou >= 0.72) {
            run += 1;
            iouSum += iou;
          } else {
            break;
          }
        }
        if (run >= minStaticFrames) {
          settleOffset = off;
          stableRun = run;
          avgStability = iouSum / run;
          break;
        }
      }

      if (stableRun >= minStaticFrames) {
        entries.push({
          region,
          frameIdx: cur.frameIdx,
          timeSec: cur.t,
          stabilizationMs: Math.round((settleOffset / TARGET_FPS) * 1000),
          staticFrames: stableRun,
          confidence: round3(avgStability),
        });
        // Cooldown di 0.8s (24 frame) nella stessa banda per evitare duplicati sulla stessa scritta
        cooldownUntil = i + 24;
      }
    }
  }

  entries.sort((a, b) => a.frameIdx - b.frameIdx);
  return entries;
}

// ── 5. Deduplicazione stati visivi unici (pHash + istogramma, max 14 stati) ──
export function selezionaStatiUnici(denseFrames, { graphicEntries = [], cutsFrame = [], maxStates = MAX_UNIQUE_STATES } = {}) {
  if (denseFrames.length === 0) return [];

  const valid = denseFrames.filter((f) => f.lumaMean >= 12 && f.lumaMean <= 244);
  const pool = valid.length > 0 ? valid : denseFrames;

  const isSimilar = (a, b) => {
    const pDist = pHashDistance(a.pHash, b.pHash);
    const hDist = histogramDistance(a.hist, b.hist);
    return pDist < 0.08 && hDist < 0.09;
  };

  // Raggruppa in cluster sequenziali / percettivi e tieni il frame più nitido e stabile per ogni stato
  const clusters = [];
  for (const fr of pool) {
    const score = (fr.sharpness + 1) / (1 + fr.diffFromPrev * 0.25);
    const match = clusters.find((c) => isSimilar(c.best, fr));
    if (!match) {
      clusters.push({ best: fr, bestScore: score, firstIdx: fr.frameIdx, count: 1 });
    } else {
      match.count += 1;
      if (score > match.bestScore) {
        match.best = fr;
        match.bestScore = score;
      }
    }
  }

  // Assicura la presenza di eventuali frame chiave (entrate grafiche stabilizzate e post-cut)
  const mustIncludeFrames = new Set();
  for (const region of ['hook', 'subtitles', 'card']) {
    const first = graphicEntries.find((e) => e.region === region);
    if (first) mustIncludeFrames.add(first.frameIdx + Math.round((first.stabilizationMs / 1000) * TARGET_FPS) + 2);
  }
  for (const cf of cutsFrame.slice(0, 3)) {
    mustIncludeFrames.add(cf + 4);
  }

  const chosen = clusters.map((c) => c.best);
  for (const targetIdx of mustIncludeFrames) {
    const fr = pool.find((f) => f.frameIdx >= targetIdx) ?? pool[pool.length - 1];
    if (!fr) continue;
    if (!chosen.some((c) => Math.abs(c.frameIdx - fr.frameIdx) <= 4 || isSimilar(c, fr))) {
      chosen.push(fr);
    }
  }

  chosen.sort((a, b) => a.frameIdx - b.frameIdx);

  // Se superano maxStates (14), campiona in modo uniforme lungo la timeline mantenendo inizio e fine
  if (chosen.length <= maxStates) return chosen;
  const reduced = [];
  const step = (chosen.length - 1) / (maxStates - 1);
  for (let i = 0; i < maxStates; i += 1) {
    reduced.push(chosen[Math.round(i * step)]);
  }
  return reduced;
}

export function esportaFrameEsatto(videoPath, frameIdx, outPng, opz = {}) {
  const ffmpegBin = opz.ffmpegBin ?? trovaFfmpeg();
  const timeSec = Math.max(0, frameIdx / TARGET_FPS);
  fs.mkdirSync(path.dirname(path.resolve(outPng)), { recursive: true });
  execFileSync(
    ffmpegBin,
    ['-y', '-v', 'error', '-ss', String(round3(timeSec)), '-i', videoPath, '-frames:v', '1', outPng],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  if (!fs.existsSync(outPng)) {
    // Fallback su frame a ridosso di EOF (es. padding AAC oltre l'ultimo pacchetto video)
    const retrySec = Math.max(0, round3(timeSec - 0.1));
    execFileSync(
      ffmpegBin,
      ['-y', '-v', 'error', '-i', videoPath, '-ss', String(retrySec), '-frames:v', '1', outPng],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
  }
  if (!fs.existsSync(outPng)) {
    throw new Error(`Impossibile estrarre frame #${frameIdx} (t=${timeSec.toFixed(3)}s)`);
  }
  return outPng;
}

// ── 6. Micro-filmstrip da 6 frame consecutivi @ 30 fps (0ms..+166ms) ──
export async function creaMicroFilmstrip6(videoPath, anchorFrameIdx, maxFrameIdx, outPng, opz = {}) {
  const ffmpegBin = opz.ffmpegBin ?? trovaFfmpeg();
  const startFrame = clamp(Math.round(anchorFrameIdx), 0, Math.max(0, maxFrameIdx - (FILMSTRIP_FRAMES - 1)));
  const frameIndices = Array.from({ length: FILMSTRIP_FRAMES }, (_, k) =>
    clamp(startFrame + k, 0, Math.max(0, maxFrameIdx)),
  );
  const msOffsets = [0, 33, 66, 100, 133, 166];

  const panelW = 360;
  const panelH = 640;
  const headerH = 44;
  const totalW = panelW * FILMSTRIP_FRAMES;
  const totalH = headerH + panelH;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'microstrip-'));
  try {
    const buffers = [];
    for (let i = 0; i < FILMSTRIP_FRAMES; i += 1) {
      const fPng = path.join(tmpDir, `f${i}.png`);
      esportaFrameEsatto(videoPath, frameIndices[i], fPng, { ffmpegBin });
      const buf = await sharp(fPng).resize(panelW, panelH, { fit: 'cover' }).png().toBuffer();
      buffers.push(buf);
    }

    const headerSvg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}">
        <rect x="0" y="0" width="${totalW}" height="${headerH}" fill="#141416" />
        ${msOffsets
          .map((ms, idx) => {
            const lbl = idx === 0 ? `0ms (f${frameIndices[idx]})` : `+${ms}ms`;
            return `<text x="${idx * panelW + panelW / 2}" y="29" text-anchor="middle" font-family="monospace, sans-serif" font-size="20" font-weight="700" fill="${idx === 0 ? '#FFFFFF' : '#F5B041'}">${lbl}</text>`;
          })
          .join('\n')}
        ${Array.from({ length: FILMSTRIP_FRAMES - 1 }, (_, k) => {
          const x = (k + 1) * panelW;
          return `<line x1="${x}" y1="0" x2="${x}" y2="${totalH}" stroke="#F5B041" stroke-width="2" />`;
        }).join('\n')}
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
        ...buffers.map((input, idx) => ({ input, left: idx * panelW, top: headerH })),
        { input: headerSvg, left: 0, top: 0 },
      ])
      .png({ compressionLevel: 6 })
      .toFile(outPng);

    return {
      anchorFrameIdx: startFrame,
      frameIndices,
      timestampsSec: frameIndices.map((fi) => round3(fi / TARGET_FPS)),
      width: totalW,
      height: totalH,
      file: path.basename(outPng),
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ── 7. Estrazione #HEX reali separati per regione (hook, subtitles, cards) ──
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

async function sampleRegionHex(pngPaths, { yFrac0, yFrac1, maxColors = 6 }) {
  const buckets = new Map();
  const quant = 12;

  for (const pngPath of pngPaths) {
    if (!pngPath || !fs.existsSync(pngPath)) continue;
    const { data, info } = await sharp(pngPath)
      .resize(360, 640, { fit: 'fill' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const w = info.width;
    const h = info.height;
    const x0 = Math.floor(w * 0.05);
    const x1 = Math.floor(w * 0.95);
    const y0 = Math.floor(h * yFrac0);
    const y1 = Math.floor(h * yFrac1);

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

        const weight = isVivid ? 4 : isVeryBright ? 2 : 1;
        const key = `${Math.floor(r / quant)},${Math.floor(g / quant)},${Math.floor(b / quant)}`;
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

export async function estraiColoriPerRegione(statePngPaths) {
  const [hook, subtitles, cards] = await Promise.all([
    sampleRegionHex(statePngPaths, { yFrac0: 0.1, yFrac1: 0.38, maxColors: 6 }),
    sampleRegionHex(statePngPaths, { yFrac0: 0.58, yFrac1: 0.88, maxColors: 6 }),
    sampleRegionHex(statePngPaths, { yFrac0: 0.24, yFrac1: 0.64, maxColors: 6 }),
  ]);

  const merged = [];
  for (const hex of [...hook, ...subtitles, ...cards]) {
    if (!merged.includes(hex)) merged.push(hex);
    if (merged.length >= 8) break;
  }
  return {
    colorsByRegion: { hook, subtitles, cards },
    candidateHexColors: merged,
  };
}

// ── Orchestratore autopsia frame-by-frame completa ──
export async function eseguiAutopsia({
  videoPath,
  meta,
  outDir,
  warnings = [],
  originalMeta = null,
  trimmed = false,
  resized = false,
  anchorFrames = {},
  ffmpegBin,
}) {
  const bin = ffmpegBin ?? trovaFfmpeg();
  fs.mkdirSync(outDir, { recursive: true });
  const rawDir = path.join(outDir, 'raw');
  fs.mkdirSync(rawDir, { recursive: true });

  // 1. Scansione densa a 30 fps dell'intera finestra normalizzata (max 30s = 900 frame)
  const denseFrames = await scansionaVideo30Fps(videoPath, {
    width: 96,
    height: 170,
    fps: TARGET_FPS,
    maxSec: 30,
    expectedDurationSec: meta.durationSec,
    ffmpegBin: bin,
  });
  const maxFrameIdx = denseFrames.length > 0 ? denseFrames[denseFrames.length - 1].frameIdx : Math.max(0, Math.floor(meta.durationSec * TARGET_FPS) - 1);

  // 2. Audio 33ms (1 frame @ 30fps)
  const audio = analizzaAudio33ms(videoPath, meta.hasAudio, { ffmpegBin: bin });

  // 3. Tagli calibrati + incrocio audio 33ms
  const cuts = await rilevaTagli30Fps(videoPath, meta.durationSec, denseFrames, audio, { ffmpegBin: bin });

  // 4. Rilevamento entrate grafiche immune a mani/volto/B-roll (>= 5 frame statici)
  const graphicEntries = rilevaEntrateGrafiche(denseFrames);

  // Calcola rapporti di sincronia SFX entro ±120ms con tagli e con entrate grafiche
  if (audio.hasAudio && audio.sfxPeaksSec.length > 0) {
    const graphicTimes = graphicEntries.map((e) => e.timeSec);
    let syncedCuts = 0;
    let syncedGraphics = 0;
    for (const peakT of audio.sfxPeaksSec) {
      if (cuts.cutsSec.some((ct) => Math.abs(ct - peakT) <= SYNC_WINDOW_SEC)) syncedCuts += 1;
      if (graphicTimes.some((gt) => Math.abs(gt - peakT) <= SYNC_WINDOW_SEC)) syncedGraphics += 1;
    }
    audio.sfxSyncedToCutsCount = syncedCuts;
    audio.sfxSyncedToCutsRatio = round3(syncedCuts / audio.sfxPeaksSec.length);
    audio.sfxSyncedToGraphicsCount = syncedGraphics;
    audio.sfxSyncedToGraphicsRatio = round3(syncedGraphics / audio.sfxPeaksSec.length);
  }

  // 5. Coppia cut_pre.png / cut_post.png sul taglio più netto (per misurare salto inquadratura/zoom)
  let strongestCut = null;
  if (cuts.strongest) {
    const cutFrame = Math.round(cuts.strongest.t * TARGET_FPS);
    const preFrameIdx = clamp(cutFrame - 2, 0, maxFrameIdx);
    const postFrameIdx = clamp(cutFrame + 2, 0, maxFrameIdx);
    esportaFrameEsatto(videoPath, preFrameIdx, path.join(rawDir, 'cut_pre.png'), { ffmpegBin: bin });
    esportaFrameEsatto(videoPath, postFrameIdx, path.join(rawDir, 'cut_post.png'), { ffmpegBin: bin });
    strongestCut = {
      frameIdx: cutFrame,
      timeSec: cuts.strongest.t,
      score: cuts.strongest.score,
      preFrameIdx,
      postFrameIdx,
      preFile: 'raw/cut_pre.png',
      postFile: 'raw/cut_post.png',
    };
  }

  // 6. Deduplicazione percettiva -> fino a 14 stati visivi unici (raw/state_01.png .. state_NN.png)
  const uniqueFrames = selezionaStatiUnici(denseFrames, {
    graphicEntries,
    cutsFrame: cuts.cutsFrame,
    maxStates: MAX_UNIQUE_STATES,
  });

  const states = [];
  const statePngPaths = [];
  for (let i = 0; i < uniqueFrames.length; i += 1) {
    const fr = uniqueFrames[i];
    const id = `state_${String(i + 1).padStart(2, '0')}`;
    const rawRel = `raw/${id}.png`;
    const fullRaw = path.join(outDir, rawRel);
    esportaFrameEsatto(videoPath, fr.frameIdx, fullRaw, { ffmpegBin: bin });
    statePngPaths.push(fullRaw);
    states.push({
      id,
      frameIdx: fr.frameIdx,
      timeSec: fr.t,
      sharpness: fr.sharpness,
      rawFile: rawRel,
      gridFile: `griglia/${id}.png`,
    });
  }

  // 7. 3 micro-filmstrip da 6 frame consecutivi @ 30 fps (0ms..+166ms), con supporto --anchor-frames
  const resolveAnchor = (overrideVal, region, fallbackFrac, minAfterFrame = 0) => {
    if (Number.isInteger(overrideVal) && overrideVal >= 0) {
      return clamp(overrideVal, 0, maxFrameIdx);
    }
    const found =
      graphicEntries.find((e) => e.region === region && e.frameIdx >= minAfterFrame) ??
      graphicEntries.find((e) => e.region === region);
    if (found) return clamp(found.frameIdx, 0, maxFrameIdx);
    return clamp(Math.round(maxFrameIdx * fallbackFrac), 0, maxFrameIdx);
  };

  const hookAnchor = resolveAnchor(anchorFrames.hookFrame, 'hook', 0.02, 0);
  const subAnchor = resolveAnchor(anchorFrames.subFrame, 'subtitles', 0.25, 0);
  const cardAnchor = resolveAnchor(anchorFrames.cardFrame, 'card', 0.6, hookAnchor + 15);

  const [filmstripHook, filmstripSub, filmstripCard] = await Promise.all([
    creaMicroFilmstrip6(videoPath, hookAnchor, maxFrameIdx, path.join(outDir, 'filmstrip_hook.png'), { ffmpegBin: bin }),
    creaMicroFilmstrip6(videoPath, subAnchor, maxFrameIdx, path.join(outDir, 'filmstrip_sub.png'), { ffmpegBin: bin }),
    creaMicroFilmstrip6(videoPath, cardAnchor, maxFrameIdx, path.join(outDir, 'filmstrip_card.png'), { ffmpegBin: bin }),
  ]);

  // 8. Colori #HEX reali separati per regione (hook, subtitles, cards)
  const { colorsByRegion, candidateHexColors } = await estraiColoriPerRegione(statePngPaths);

  const autopsia = {
    versione: '2.1.0',
    generatoIl: new Date().toISOString(),
    video: {
      width: meta.width,
      height: meta.height,
      fps: meta.fps,
      durationSec: meta.durationSec,
      scannedFrames: denseFrames.length,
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
      cutsFrame: cuts.cutsFrame,
      cutsSec: cuts.cutsSec,
      totalCuts: cuts.totalCuts,
      avgShotDurationSec: cuts.avgShotDurationSec,
      method: cuts.method,
      strongestCut,
    },
    audio,
    graphicEntries,
    states,
    filmstrips: {
      hook: filmstripHook,
      sub: filmstripSub,
      card: filmstripCard,
    },
    colorsByRegion,
    candidateHexColors,
  };

  fs.writeFileSync(
    path.join(outDir, 'autopsia.json'),
    `${JSON.stringify(autopsia, null, 2)}\n`,
    'utf8',
  );

  return autopsia;
}
