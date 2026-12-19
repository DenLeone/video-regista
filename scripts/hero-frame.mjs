// 🦸 Hero Frame (4/12): i tratti migliori dei B-roll (nitidi e fermi) da dare alla regia AI (materialePerAI, scripts/regia.mjs),
// e quelli da evitare (sfocati o mossi). Le misure per secondo le fa scripts/hero-frame.py (Laplaciano + Farneback, OpenCV);
// qui si scelgono le finestre. Una clip si misura una volta sola: il risultato va nella cache per clip (campo `hero`).
// Freno: delle clip oltre MAX_SECONDI si guardano solo i primi MAX_SECONDI (i B-roll 4K lunghi costano CPU).
// Soglie tarate su un video sintetico (fermo, sfocato, tremolante, panoramica lenta): da rivedere sul girato vero.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'hero-frame.py');
export const MAX_SECONDI = 45;
// Thread di ffmpeg se chi chiama non ne dice (HERO_THREADS nell'ambiente lo cambia): metà dei core. Il Regista passa CPU (19/12):
// hero frame parte dopo i fogli provino e ffmpeg non cambia i thread a processo avviato, quindi niente 2+2 in parallelo.
export const CPU = Math.max(1, os.availableParallelism());
export const HERO_THREADS = Math.max(1, Math.min(CPU, Number(process.env.HERO_THREADS) || Math.floor(CPU / 2)));
// nitidezza relativa al 90° percentile della clip (e mai sotto un minimo assoluto, per le clip tutte sfocate); scossa e moto
// in px tra due fotogrammi a 256 px, 4 al secondo: la panoramica lenta ha scossa ~0, il tremolio della mano ≥ 0,6
export const SOGLIE = { nitida: 0.5, sfocata: 0.3, minimo: 15, ferma: 0.4, mossa: 0.6, veloce: 6, finestra: 2, quante: 3 };

const p90 = (v) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * 0.9))] || 0; };
// tratti consecutivi di secondi che rispettano `ok`, lunghi almeno `min` secondi → [[da, a], …]
function tratti(secondi, ok, min) {
  const out = [];
  let da = null;
  secondi.forEach(([t], i) => {
    if (ok(secondi[i]) && da == null) da = t;
    const fine = !ok(secondi[i]) || i === secondi.length - 1;
    if (fine && da != null) { const a = ok(secondi[i]) ? t + 1 : t; if (a - da >= min) out.push([da, a]); da = null; }
  });
  return out;
}

/** misure per secondo [[t, nitidezza, moto, scossa]] → { migliori: [[da, a]] (al massimo 3, in ordine di tempo), evita } */
export function finestreHero(secondi, s = SOGLIE) {
  if (!secondi?.length) return { migliori: [], evita: [] };
  const rif = p90(secondi.map((x) => x[1]));
  const sfocata = (x) => x[1] < Math.max(s.minimo, s.sfocata * rif);
  const mossa = (x) => x[3] > s.mossa || x[2] > s.veloce;
  const buona = (x) => x[1] >= Math.max(s.minimo, s.nitida * rif) && x[3] <= s.ferma && x[2] <= s.veloce;
  const media = ([da, a]) => secondi.filter(([t]) => t >= da && t < a).reduce((m, x) => m + x[1], 0) / Math.max(1, a - da);
  const migliori = tratti(secondi, buona, s.finestra)
    .sort((x, y) => (y[1] - y[0]) * media(y) - (x[1] - x[0]) * media(x)).slice(0, s.quante).sort((x, y) => x[0] - y[0]);
  // un tratto da evitare per ogni difetto: sfocato e mosso attaccati restano due tratti
  const difetto = (x) => (sfocata(x) && mossa(x) ? 'sfocato e mosso' : sfocata(x) ? 'sfocato' : mossa(x) ? 'mosso' : null);
  const evita = ['sfocato', 'mosso', 'sfocato e mosso'].flatMap((d) => tratti(secondi, (x) => difetto(x) === d, 1).map(([da, a]) => [da, a, d]))
    .sort((x, y) => x[0] - y[0]);
  return { migliori, evita };
}

let cv2 = null; // null = non ancora cercato
// «3840×2160 hevc · 29,97 fps · B-frame 2 · 1,3 GB · ffmpeg 88 s (2 thread) + python 4 s»: solo numeri (il log del Regista è pubblico)
export function rigaMisure(m) {
  if (!m) return '';
  const peso = m.byte >= 1e9 ? `${(m.byte / 1e9).toFixed(1)} GB` : m.byte ? `${Math.round(m.byte / 1e6)} MB` : null;
  const parti = [
    m.w && m.h ? `${m.w}×${m.h} ${m.codec || '?'}${m.profilo ? ` ${m.profilo}` : ''}${m.pix_fmt ? ` ${m.pix_fmt}` : ''}` : (m.codec || null),
    m.fps ? `${String(m.fps).replace('.', ',')} fps` : null,
    m.b_frame != null ? `B-frame ${m.b_frame}` : null,
    peso,
    `ffmpeg ${m.s_ffmpeg ?? '?'} s (${m.thread ?? '?'} thread) + python ${m.s_python ?? '?'} s`,
  ].filter(Boolean);
  return parti.join(' · ');
}

/** Misura un B-roll e sceglie le finestre. null se OpenCV o ffmpeg non vanno: il materiale resta come prima.
 *  Asincrona (17/12): le clip si misurano in sottofondo, mentre il resto di «prepara» va avanti. `threads` = tetto al decoder. */
export async function heroFrame(video, { dir = os.tmpdir(), log = () => {}, py = process.env.REGISTA_PYTHON || 'python3', max = MAX_SECONDI, threads = HERO_THREADS } = {}) {
  if (cv2 === null) {
    cv2 = spawnSync(py, ['-c', 'import cv2, numpy'], { stdio: 'ignore' }).status === 0
      || (spawnSync(py, ['-m', 'pip', 'install', '--quiet', 'opencv-python-headless', 'numpy'], { stdio: 'ignore', timeout: 240_000 }),
        spawnSync(py, ['-c', 'import cv2, numpy'], { stdio: 'ignore' }).status === 0);
    if (!cv2) log('hero frame spento: OpenCV non disponibile');
  }
  if (!cv2) return null;
  const lavoro = fs.mkdtempSync(path.join(dir, 'hero-'));
  try {
    const out = path.join(lavoro, 'hero.json');
    const stato = await new Promise((ok) => {
      const c = spawn(py, [SCRIPT, video, out, '--max', String(max), '--threads', String(threads)], { stdio: 'ignore' });
      const tempo = setTimeout(() => c.kill('SIGKILL'), 5 * 60_000);
      c.on('error', () => { clearTimeout(tempo); ok(-1); });
      c.on('close', (code) => { clearTimeout(tempo); ok(code); });
    });
    if (stato !== 0 || !fs.existsSync(out)) return null;
    const j = JSON.parse(fs.readFileSync(out, 'utf8'));
    const riga = rigaMisure(j.misure);
    if (riga) log(`hero frame, clip: ${riga}`);
    return { ...finestreHero(j.secondi), fino: j.fino }; // le misure restano nel log: non vanno nella cache per clip
  } catch { return null; } finally { fs.rmSync(lavoro, { recursive: true, force: true }); }
}
export const azzeraHero = () => { cv2 = null; };

// la riga per il materiale dell'AI; '' se non c'è niente da dire
export function rigaHero(h, durata) {
  if (!h || (!h.migliori?.length && !h.evita?.length)) return '';
  const sec = (x) => `${x[0]}–${x[1]} s`;
  const parti = [];
  if (h.migliori?.length) parti.push(`TRATTI MIGLIORI (nitidi e fermi): ${h.migliori.map(sec).join(', ')}: prendi "da" lì dentro`);
  else parti.push('nessun tratto davvero nitido e fermo: usala corta');
  if (h.evita?.length) parti.push(`evita ${h.evita.map((x) => `${sec(x)} (${x[2]})`).join(', ')}`);
  if (h.fino != null && durata > h.fino + 0.5) parti.push(`guardati solo i primi ${Math.round(h.fino)} s`);
  return parti.join(' · ');
}
