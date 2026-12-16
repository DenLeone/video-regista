// Stabilità e resilienza della pipeline video su file pesanti (1–3 GB, 4K, VFR iPhone, 10-bit Sony):
// - controlli preventivi su codec, framerate (VFR), profondità bit (10-bit) e peso;
// - log esplicito degli errori ffmpeg/ffprobe (cattura stderr invece del solo exit code);
// - retry con backoff esponenziale su chiamate Drive (rclone) e API;
// - checkpoint intermedi atomici su disco (trascrizione e piano) per non ripartire da zero;
// - gestione memoria / concorrenza adattiva e pulizia dei temporanei.
// Modulo puro Node.js (zero dipendenze esterne: compatibile con `app:check` senza node_modules).

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

export const SOGLIA_FILE_PESANTE_BYTE = 800 * MB; // 800 MB+ (copre file 1–3 GB)
export const LIMITE_GROQ_AUDIO_BYTE = 24 * MB; // margine sotto i 25 MB dell'API Groq Whisper

/** Normalizza gli fps sorgente in un framerate CFR sicuro per il montaggio. */
export function normalizzaFpsSicuro(fpsVal) {
  const f = Number(fpsVal) || 0;
  if (!(f > 0)) return 30;
  if (f < 24.5) return 24;
  if (f < 26) return 25;
  if (f < 48) return 30;
  if (f < 55) return 25;
  return 30;
}

/**
 * Controllo preventivo su un file video già sondato da `probe()`.
 * Segnala file corrotti/incompatibili, VFR (iPhone), 10-bit (Sony/HDR) e file 4K pesanti (1–3 GB).
 */
export function ispezionaMediaPreventivo(info, { file = '', byte = 0 } = {}) {
  const errori = [];
  const avvisi = [];
  const nome = file ? path.basename(String(file)) : 'video';
  const dimByte = Number(byte || info?.byte || 0);

  if (!info || !info.video) {
    errori.push(`${nome}: nessuno stream video valido rilevato`);
    return {
      ok: false,
      vfr: false,
      dieciBit: false,
      quattroK: false,
      pesante: dimByte >= SOGLIA_FILE_PESANTE_BYTE,
      codec: '',
      fpsSicuro: 30,
      avvisi,
      errori,
    };
  }

  const durata = Number(info.durata);
  if (!Number.isFinite(durata) || durata <= 0) {
    errori.push(`${nome}: durata non valida (${info.durata})`);
  }
  const w = Number(info.w) || 0;
  const h = Number(info.h) || 0;
  if (w <= 0 || h <= 0) {
    errori.push(`${nome}: risoluzione non valida (${w}x${h})`);
  }

  const codec = String(info.codec || '').toLowerCase();
  const pix = String(info.colore?.pix || '').toLowerCase();
  const bitDepth = Number(info.bitDepth) || (/10/.test(pix) ? 10 : /12/.test(pix) ? 12 : 8);
  const dieciBit = bitDepth >= 10 || /10|12|p010|p016/.test(pix);

  const avgFps = Number(info.avgFps ?? info.fps) || 0;
  const rFps = Number(info.rFps) || 0;
  const scartoFps = rFps > 0 && avgFps > 0 ? Math.abs(rFps - avgFps) / Math.max(rFps, avgFps) : 0;
  const vfr = Boolean(
    info.vfr
    || (rFps > 0 && avgFps > 0 && scartoFps > 0.03)
    || (rFps > 120 && avgFps > 0 && avgFps <= 65),
  );
  const quattroK = Math.max(w, h) >= 3840;
  const pesante = dimByte >= SOGLIA_FILE_PESANTE_BYTE;
  const fpsSicuro = normalizzaFpsSicuro(avgFps || rFps);

  if (vfr) {
    avvisi.push(`${nome}: framerate variabile VFR rilevato (avg ${avgFps.toFixed(2)} vs nom ${rFps.toFixed(2)} fps) → forzo CFR ${fpsSicuro} fps`);
  }
  if (dieciBit) {
    avvisi.push(`${nome}: sorgente ${bitDepth}-bit (${pix || 'pix_fmt n/d'}, codec ${codec || 'n/d'}) → conversione sicura a yuv420p`);
  }
  if (quattroK && pesante) {
    avvisi.push(`${nome}: file 4K pesante (${(dimByte / GB).toFixed(2)} GB) → parallelismo ridotto per sicurezza RAM`);
  } else if (pesante) {
    avvisi.push(`${nome}: file pesante (${(dimByte / GB).toFixed(2)} GB)`);
  }
  if (codec && !['h264', 'hevc', 'h265', 'prores', 'vp9', 'av1', 'mpeg4', 'mjpeg'].includes(codec)) {
    avvisi.push(`${nome}: codec non standard (${codec}), verifico compatibilità in transcodifica`);
  }

  return {
    ok: errori.length === 0,
    vfr,
    dieciBit,
    quattroK,
    pesante,
    codec,
    fpsSicuro,
    avvisi,
    errori,
  };
}

/**
 * Calcola quanti processi ffmpeg paralleli lanciare in base al peso dei file e alla RAM libera.
 * Evita picchi OOM sui runner GitHub (7 GB RAM) quando si elaborano clip 4K 10-bit da 1–3 GB.
 */
export function calcolaConcorrenzaFfmpeg(
  sorgenti = [],
  { defaultLavoratori = 4, memoriaLiberaByte = os.freemem() } = {},
) {
  const base = Math.max(1, Number(defaultLavoratori) || 4);
  const video = (sorgenti || []).filter((s) => s && s.tipo === 'video');
  const maxByte = video.reduce((m, s) => Math.max(m, Number(s.byte) || 0), 0);
  const haPesante = maxByte >= SOGLIA_FILE_PESANTE_BYTE;
  const haUltraPesante = maxByte >= 2 * GB;
  const ha4k10bit = video.some((s) => s.preventivo?.quattroK && s.preventivo?.dieciBit);

  if (memoriaLiberaByte < 1.5 * GB || (haUltraPesante && ha4k10bit)) return 1;
  if (haPesante || ha4k10bit || memoriaLiberaByte < 3 * GB) return Math.min(base, 2);
  return base;
}

/**
 * Calcola la concorrenza sicura per Remotion (`--concurrency=...`).
 * Su file 4K/pesanti o poca RAM evita `--concurrency=100%` che fa crashare Chromium per OOM.
 */
export function calcolaConcorrenzaRemotion(
  sorgenti = [],
  { cpuCount = os.availableParallelism(), memoriaLiberaByte = os.freemem() } = {},
) {
  const cpu = Math.max(1, Number(cpuCount) || 2);
  const video = (sorgenti || []).filter((s) => s && s.tipo === 'video');
  const haPesante = video.some((s) => (Number(s.byte) || 0) >= SOGLIA_FILE_PESANTE_BYTE || s.preventivo?.quattroK);
  if (memoriaLiberaByte < 2 * GB) return '1';
  if (haPesante && memoriaLiberaByte < 6 * GB) return String(Math.max(1, Math.min(2, Math.floor(cpu / 2))));
  return '100%';
}

/** Estrae le ultime righe utili dallo stderr di ffmpeg/ffprobe/rclone. */
export function estraiRigheErroreFfmpeg(stderr, maxRighe = 8) {
  const righe = String(stderr || '')
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter((r) => r && !/^frame=\s*\d+/.test(r));
  if (!righe.length) return '';
  return righe.slice(-maxRighe).join(' | ');
}

/**
 * Esegue un comando async catturando gli ultimi `maxBufferStderr` byte di stderr.
 * Se fallisce, logga esplicitamente l'errore e lo include in Error.message.
 */
export function eseguiConStderr(
  cmd,
  args,
  { cwd, env, log = null, inoltraStderr = true, maxBufferStderr = 32768 } = {},
) {
  return new Promise((ok, ko) => {
    let errBuf = '';
    const c = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'ignore', 'pipe'] });
    c.stderr.on('data', (chunk) => {
      const s = chunk.toString('utf8');
      if (inoltraStderr) process.stderr.write(s);
      errBuf += s;
      if (errBuf.length > maxBufferStderr) errBuf = errBuf.slice(-maxBufferStderr);
    });
    c.on('error', (e) => ko(new Error(`${cmd} non avviato: ${e.message}`)));
    c.on('close', (code, signal) => {
      if (code === 0) return ok();
      const dettaglio = estraiRigheErroreFfmpeg(errBuf);
      const motivo = signal ? `terminato dal segnale ${signal}` : `terminato con codice ${code}`;
      const msg = dettaglio ? `${cmd} ${motivo}: ${dettaglio}` : `${cmd} ${motivo}`;
      if (typeof log === 'function') log(`errore ${cmd}:`, msg);
      const err = new Error(msg);
      err.exitCode = code;
      err.stderr = errBuf;
      ko(err);
    });
  });
}

/**
 * Esegue un comando sincrono catturando stdout e stderr (usato per ffmpeg/ffprobe/rclone).
 * Se fallisce, include nel messaggio le ultime righe reali di stderr.
 */
export function eseguiSyncConStderr(cmd, args, { cwd, env, maxBuffer = 1 << 28 } = {}) {
  const r = spawnSync(cmd, args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer,
  });
  if (r.error) {
    const err = new Error(`${cmd} non avviato: ${r.error.message}`);
    err.cause = r.error;
    throw err;
  }
  if (r.status !== 0) {
    const dettaglio = estraiRigheErroreFfmpeg(r.stderr);
    const motivo = r.signal ? `terminato dal segnale ${r.signal}` : `terminato con codice ${r.status}`;
    const err = new Error(dettaglio ? `${cmd} ${motivo}: ${dettaglio}` : `${cmd} ${motivo}`);
    err.exitCode = r.status;
    err.stderr = r.stderr || '';
    throw err;
  }
  return String(r.stdout ?? '');
}

const PATTERN_TRANSITORI_DRIVE = [
  /\b429\b/,
  /\b50[0234]\b/,
  /rate\s*limit/i,
  /userRateLimitExceeded/i,
  /quotaExceeded/i,
  /backendError/i,
  /internalError/i,
  /too many requests/i,
  /connection reset/i,
  /broken pipe/i,
  /unexpected eof/i,
  /\beof\b/i,
  /i\/o timeout/i,
  /timed?\s*out/i,
  /tls handshake/i,
  /dial tcp/i,
  /temporary failure/i,
  /try again/i,
  /connection refused/i,
  /context deadline exceeded/i,
  /service unavailable/i,
  /bad gateway/i,
];

const PATTERN_DEFINITIVI_DRIVE = [
  /directory not found/i,
  /object not found/i,
  /file not found/i,
  /doesn't exist/i,
  /permission denied/i,
  /invalid_grant/i,
  /unauthorized/i,
  /\b404\b/,
];

/** Riconosce gli errori transitori di rclone / Google Drive / R2 su cui ha senso ritentare. */
export function eErroreTransitorioDrive(errOrMsg) {
  const msg = String(errOrMsg?.stderr || errOrMsg?.message || errOrMsg || '');
  if (!msg) return false;
  if (PATTERN_DEFINITIVI_DRIVE.some((re) => re.test(msg))) return false;
  return PATTERN_TRANSITORI_DRIVE.some((re) => re.test(msg));
}

function dormiSync(ms) {
  const durata = Math.max(0, Math.round(ms));
  if (durata <= 0) return;
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, durata);
  } catch {
    const fine = Date.now() + durata;
    while (Date.now() < fine) { /* fallback senza SharedArrayBuffer */ }
  }
}

/** Retry async con backoff esponenziale. */
export async function ritentaConBackoff(
  fn,
  {
    tentativi = 4,
    baseMs = 1500,
    maxMs = 20000,
    fattore = 2,
    ritentaSe = () => true,
    onRetry = null,
    sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)),
  } = {},
) {
  const max = Math.max(1, tentativi);
  for (let i = 1; ; i++) {
    try {
      return await fn(i);
    } catch (e) {
      if (i >= max || !ritentaSe(e, i)) throw e;
      const attesaMs = Math.min(maxMs, Math.round(baseMs * (fattore ** (i - 1))));
      if (typeof onRetry === 'function') onRetry(e, i, attesaMs);
      await sleep(attesaMs);
    }
  }
}

/** Retry sincrono con backoff esponenziale (per `rclone(...)` sincrono). */
export function ritentaSyncConBackoff(
  fn,
  {
    tentativi = 4,
    baseMs = 1500,
    maxMs = 15000,
    fattore = 2,
    ritentaSe = () => true,
    onRetry = null,
    sleepSync = dormiSync,
  } = {},
) {
  const max = Math.max(1, tentativi);
  for (let i = 1; ; i++) {
    try {
      return fn(i);
    } catch (e) {
      if (i >= max || !ritentaSe(e, i)) throw e;
      const attesaMs = Math.min(maxMs, Math.round(baseMs * (fattore ** (i - 1))));
      if (typeof onRetry === 'function') onRetry(e, i, attesaMs);
      sleepSync(attesaMs);
    }
  }
}

// ---------- Checkpoint intermedi atomici su disco ----------

function slugCartella(nome) {
  const pulito = String(nome || 'default')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return pulito || 'default';
}

export function dirCheckpoint(cartella, baseDir) {
  const root = baseDir || process.env.REGISTA_CHECKPOINT_DIR || path.join(os.tmpdir(), 'video-regista-checkpoints');
  return path.join(root, slugCartella(cartella));
}

/**
 * Salva un checkpoint JSON in modo atomico (file temporaneo + rename) così un crash a metà non lo corrompe.
 */
export function salvaCheckpoint(cartella, nome, dati, { baseDir } = {}) {
  const dir = dirCheckpoint(cartella, baseDir);
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, `${nome}.json`);
  const tmp = path.join(dir, `.${nome}.${process.pid}.${Date.now()}.tmp`);
  const payload = {
    versione: 1,
    cartella: String(cartella || ''),
    salvatoIl: new Date().toISOString(),
    ...dati,
  };
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 1), 'utf8');
  fs.renameSync(tmp, dest);
  return dest;
}

/**
 * Legge e valida un checkpoint salvato. Restituisce `null` se assente, corrotto o non valido.
 */
export function leggiCheckpoint(cartella, nome, { baseDir, valida = null } = {}) {
  const file = path.join(dirCheckpoint(cartella, baseDir), `${nome}.json`);
  if (!fs.existsSync(file)) return null;
  try {
    const dati = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!dati || typeof dati !== 'object') return null;
    if (typeof valida === 'function' && !valida(dati)) return null;
    return dati;
  } catch {
    return null;
  }
}

/** Rimuove i checkpoint di una cartella a montaggio completato. */
export function pulisciCheckpoint(cartella, { baseDir } = {}) {
  const dir = dirCheckpoint(cartella, baseDir);
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch { /* non bloccante */ }
}

// ---------- Pulizia temporanei e telemetria memoria ----------

function misuraPercorso(p) {
  try {
    const st = fs.statSync(p);
    if (st.isFile()) return st.size;
    if (st.isDirectory()) {
      let tot = 0;
      for (const x of fs.readdirSync(p)) tot += misuraPercorso(path.join(p, x));
      return tot;
    }
  } catch { /* già sparito */ }
  return 0;
}

/** Rimuove file e directory temporanee senza mai lanciare errori; restituisce i byte liberati. */
export function pulisciTemporanei({ dirs = [], files = [], log = null } = {}) {
  let liberati = 0;
  for (const f of files) {
    if (!f || !fs.existsSync(f)) continue;
    liberati += misuraPercorso(f);
    try { fs.rmSync(f, { force: true }); } catch { /* ignora */ }
  }
  for (const d of dirs) {
    if (!d || !fs.existsSync(d)) continue;
    liberati += misuraPercorso(d);
    try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* ignora */ }
  }
  if (typeof log === 'function' && liberati > 0) {
    log(`pulizia temporanei: liberati ${(liberati / MB).toFixed(1)} MB`);
  }
  return liberati;
}

export function memoriaProcessoMb() {
  const m = process.memoryUsage();
  return {
    rssMb: Math.round(m.rss / MB),
    heapUsedMb: Math.round(m.heapUsed / MB),
    freeSysMb: Math.round(os.freemem() / MB),
  };
}
