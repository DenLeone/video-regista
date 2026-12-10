// Fase 2 Clonatore di Stili — Ingresso video (file locale o URL via yt-dlp),
// ispezione ffprobe, validazione e normalizzazione a 1080x1920 (max 30s).
// Repo pubblico: mai stampare cookie o URL sensibili nei log.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const TARGET_WIDTH = 1080;
export const TARGET_HEIGHT = 1920;
export const MAX_DURATION_SEC = 30;
export const MIN_DURATION_WARNING_SEC = 3;

const filterCache = new Map();

function canExec(bin, args = ['-version']) {
  try {
    execFileSync(bin, args, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function remotionCompositorBinary(name) {
  const platform = process.platform;
  const arch = process.arch;
  const candidates = [];
  if (platform === 'linux' && arch === 'x64') {
    candidates.push(`@remotion/compositor-linux-x64-gnu/${name}`);
    candidates.push(`@remotion/compositor-linux-x64-musl/${name}`);
  } else if (platform === 'linux' && arch === 'arm64') {
    candidates.push(`@remotion/compositor-linux-arm64-gnu/${name}`);
    candidates.push(`@remotion/compositor-linux-arm64-musl/${name}`);
  } else if (platform === 'darwin') {
    candidates.push(`@remotion/compositor-darwin-${arch}/${name}`);
  } else if (platform === 'win32') {
    candidates.push(`@remotion/compositor-win32-${arch}-msvc/${name}.exe`);
  }
  for (const rel of candidates) {
    const full = path.join(ROOT, 'node_modules', rel);
    if (fs.existsSync(full) && canExec(full)) return full;
  }
  return null;
}

export function trovaFfmpeg() {
  if (process.env.FFMPEG_BIN && canExec(process.env.FFMPEG_BIN)) return process.env.FFMPEG_BIN;
  if (canExec('ffmpeg')) return 'ffmpeg';
  const bundled = remotionCompositorBinary('ffmpeg');
  if (bundled) return bundled;
  throw new Error('ffmpeg non trovato nel PATH né nel pacchetto Remotion');
}

export function trovaFfprobe() {
  if (process.env.FFPROBE_BIN && canExec(process.env.FFPROBE_BIN)) return process.env.FFPROBE_BIN;
  if (canExec('ffprobe')) return 'ffprobe';
  const bundled = remotionCompositorBinary('ffprobe');
  if (bundled) return bundled;
  throw new Error('ffprobe non trovato nel PATH né nel pacchetto Remotion');
}

export function supportaFiltro(ffmpegBin, filterName) {
  const key = `${ffmpegBin}:${filterName}`;
  if (filterCache.has(key)) return filterCache.get(key);
  let supported = false;
  try {
    const out = execFileSync(ffmpegBin, ['-hide_banner', '-filters'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const rx = new RegExp(`\\s${filterName}\\s`);
    supported = rx.test(out);
  } catch {
    supported = false;
  }
  filterCache.set(key, supported);
  return supported;
}

export function isUrl(input) {
  return /^https?:\/\//i.test(String(input || '').trim());
}

function parseFps(rateStr) {
  const raw = String(rateStr || '').trim();
  if (!raw || raw === '0/0') return 30;
  if (raw.includes('/')) {
    const [num, den] = raw.split('/').map(Number);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return Number((num / den).toFixed(3));
    }
    return 30;
  }
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Number(n.toFixed(3)) : 30;
}

export function ispezionaVideo(videoPath, opz = {}) {
  if (!fs.existsSync(videoPath)) {
    throw new Error(`File video non trovato: ${videoPath}`);
  }
  const ffprobeBin = opz.ffprobeBin ?? trovaFfprobe();
  const stdout = execFileSync(
    ffprobeBin,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', videoPath],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const info = JSON.parse(stdout);
  const streams = Array.isArray(info.streams) ? info.streams : [];
  const vStream = streams.find((s) => s.codec_type === 'video');
  if (!vStream) {
    throw new Error('Nessuna traccia video trovata nel file fornito');
  }
  const aStream = streams.find((s) => s.codec_type === 'audio');

  let width = Number(vStream.width) || 0;
  let height = Number(vStream.height) || 0;
  const sideData = Array.isArray(vStream.side_data_list) ? vStream.side_data_list : [];
  const rotEntry = sideData.find((d) => typeof d.rotation === 'number');
  const rotTag = Number(vStream.tags?.rotate ?? rotEntry?.rotation ?? 0);
  if (Math.abs(rotTag) === 90 || Math.abs(rotTag) === 270) {
    [width, height] = [height, width];
  }

  const durationSec = Number(
    (Number(info.format?.duration) || Number(vStream.duration) || 0).toFixed(3),
  );
  const fps = parseFps(vStream.avg_frame_rate || vStream.r_frame_rate);

  return {
    width,
    height,
    fps,
    durationSec,
    hasAudio: Boolean(aStream),
    codec: vStream.codec_name ?? null,
  };
}

export function validaIngresso(meta, opz = {}) {
  const maxDurationSec = opz.maxDurationSec ?? MAX_DURATION_SEC;
  const warnings = [];
  if (!meta.width || !meta.height) {
    throw new Error('Risoluzione video non valida (width o height = 0)');
  }
  if (meta.height <= meta.width) {
    warnings.push(
      `Aspect ratio non verticale (${meta.width}x${meta.height}): il video verrà normalizzato a ${TARGET_WIDTH}x${TARGET_HEIGHT}.`,
    );
  }
  if (meta.durationSec < MIN_DURATION_WARNING_SEC) {
    warnings.push(
      `Durata inferiore a ${MIN_DURATION_WARNING_SEC}s (${meta.durationSec.toFixed(2)}s): tagli e ritmo potrebbero essere incompleti.`,
    );
  }
  const needsTrim = meta.durationSec > maxDurationSec + 0.05;
  const needsResize = meta.width !== TARGET_WIDTH || meta.height !== TARGET_HEIGHT;
  return { warnings, needsTrim, needsResize };
}

function classifyDownloadError(stderrText) {
  const msg = String(stderrText || '');
  if (/ENOENT|not found/i.test(msg)) {
    return 'yt-dlp non trovato nel PATH: installa yt-dlp per scaricare video da URL.';
  }
  if (/login required|sign in|cookies|rate-limit|checkpoint|authentication|private/i.test(msg)) {
    return 'Download bloccato o contenuto privato/protetto da login: imposta YTDLP_COOKIES_B64 oppure fornisci un file .mp4 locale.';
  }
  if (/404|not available|unavailable|removed|deleted|doesn't exist/i.test(msg)) {
    return 'Video non disponibile o rimosso sulla piattaforma di origine.';
  }
  if (/geo|country|region/i.test(msg)) {
    return 'Video non scaricabile per restrizioni geografiche.';
  }
  const firstLine = msg
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.startsWith('ERROR:')) || msg.trim().split('\n')[0] || 'errore sconosciuto';
  return `Download video fallito via yt-dlp (${firstLine.slice(0, 180)}).`;
}

export function scaricaUrl(url, destMp4, opz = {}) {
  const ytdlpBin = opz.ytdlpBin ?? process.env.YTDLP_BIN ?? 'yt-dlp';
  const cookiesB64 = String(opz.cookiesB64 ?? process.env.YTDLP_COOKIES_B64 ?? '').trim();
  fs.mkdirSync(path.dirname(path.resolve(destMp4)), { recursive: true });

  let cookieFile = null;
  try {
    const args = [
      '--no-playlist',
      '--no-warnings',
      '--quiet',
      '-f',
      'bv*[ext=mp4][vcodec^=avc1][height<=1920]+ba[ext=m4a]/bv*[height<=1920]+ba/b[ext=mp4][height<=1920]/b',
      '--merge-output-format',
      'mp4',
      '-o',
      destMp4,
    ];

    if (cookiesB64) {
      cookieFile = path.join(os.tmpdir(), `ytdlp-cookies-${process.pid}-${Date.now()}.txt`);
      const decoded = Buffer.from(cookiesB64, 'base64');
      fs.writeFileSync(cookieFile, decoded, { mode: 0o600 });
      args.push('--cookies', cookieFile);
    }

    args.push(url);
    execFileSync(ytdlpBin, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: opz.timeoutMs ?? 120_000,
    });

    if (!fs.existsSync(destMp4)) {
      throw new Error('yt-dlp terminato senza produrre il file MP4 atteso.');
    }
    return destMp4;
  } catch (err) {
    const stderr = err?.stderr ? String(err.stderr) : err instanceof Error ? err.message : String(err);
    throw new Error(classifyDownloadError(stderr));
  } finally {
    if (cookieFile && fs.existsSync(cookieFile)) {
      fs.rmSync(cookieFile, { force: true });
    }
  }
}

export function normalizzaVideo(inputPath, outMp4, meta, opz = {}) {
  const maxDurationSec = opz.maxDurationSec ?? MAX_DURATION_SEC;
  const ffmpegBin = opz.ffmpegBin ?? trovaFfmpeg();
  const { needsTrim, needsResize } = validaIngresso(meta, { maxDurationSec });

  fs.mkdirSync(path.dirname(path.resolve(outMp4)), { recursive: true });
  if (!needsTrim && !needsResize) {
    if (path.resolve(inputPath) !== path.resolve(outMp4)) {
      fs.copyFileSync(inputPath, outMp4);
    }
    return { normalizedPath: outMp4, trimmed: false, resized: false };
  }

  const args = ['-y', '-v', 'error', '-i', inputPath];
  if (needsTrim) {
    args.push('-t', String(maxDurationSec));
  }

  if (needsResize) {
    const hasPad = supportaFiltro(ffmpegBin, 'pad');
    const hasSetsar = supportaFiltro(ffmpegBin, 'setsar');
    const vf = hasPad
      ? `scale=${TARGET_WIDTH}:${TARGET_HEIGHT}:force_original_aspect_ratio=decrease,pad=${TARGET_WIDTH}:${TARGET_HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=black${hasSetsar ? ',setsar=1' : ''}`
      : `scale=${TARGET_WIDTH}:${TARGET_HEIGHT}`;
    args.push('-vf', vf);
  }

  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p');
  if (meta.hasAudio) {
    args.push('-c:a', 'aac', '-b:a', '128k');
  } else {
    args.push('-an');
  }
  args.push('-movflags', '+faststart', outMp4);

  execFileSync(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  return { normalizedPath: outMp4, trimmed: needsTrim, resized: needsResize };
}

export function preparaVideo({ input, workDir, maxDurationSec = MAX_DURATION_SEC, ffmpegBin, ffprobeBin, ytdlpBin }) {
  if (!input || !String(input).trim()) {
    throw new Error('Manca --input (file .mp4 locale oppure URL video)');
  }
  fs.mkdirSync(workDir, { recursive: true });
  const inputStr = String(input).trim();
  const fromUrl = isUrl(inputStr);

  const sourcePath = fromUrl
    ? scaricaUrl(inputStr, path.join(workDir, 'sorgente.mp4'), { ytdlpBin })
    : path.resolve(inputStr);

  if (!fs.existsSync(sourcePath)) {
    throw new Error(`File video non trovato: ${sourcePath}`);
  }

  const originalMeta = ispezionaVideo(sourcePath, { ffprobeBin });
  const { warnings, needsTrim, needsResize } = validaIngresso(originalMeta, { maxDurationSec });
  const normalizedTarget = path.join(workDir, 'normalizzato.mp4');
  const norm = normalizzaVideo(sourcePath, normalizedTarget, originalMeta, {
    maxDurationSec,
    ffmpegBin,
  });
  const normalizedMeta = needsTrim || needsResize
    ? ispezionaVideo(norm.normalizedPath, { ffprobeBin })
    : originalMeta;

  return {
    isUrl: fromUrl,
    sourcePath,
    normalizedPath: norm.normalizedPath,
    originalMeta,
    normalizedMeta,
    warnings,
    trimmed: norm.trimmed,
    resized: norm.resized,
  };
}
