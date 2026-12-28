// 🙂 Dove sta la testa di Denis nel video montato (19/11, zone.json: «mai grafiche sopra la faccia»).
// Usa il rilevatore di volti che c'è già (pc/rotolo/viso.py, YuNet, modello nel repo) e dà, per ogni momento, il punto
// più alto della testa. Ultron lo usa per far stare le animazioni tra la zona sicura in alto e la testa.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ZONA } from './zone.mjs';

const QUI = path.dirname(fileURLToPath(import.meta.url));
const VISO = path.join(QUI, '..', 'pc', 'rotolo', 'viso.py');

// Python con OpenCV (9/12, AIDEN v3 senza viso): sul runner di GitHub il Python di sistema non accetta pip install
// (come per MediaPipe in regista.mjs), quindi se cv2 manca si prepara un ambiente a parte, una volta per giro
let pyViso;
const haCv2 = (py) => spawnSync(py, ['-c', 'import cv2, numpy'], { stdio: 'ignore' }).status === 0;
export function pythonViso() {
  if (pyViso !== undefined) return pyViso;
  const py = process.env.PYTHON || 'python3';
  if (haCv2(py)) return (pyViso = py);
  spawnSync(py, ['-m', 'pip', 'install', '--quiet', 'opencv-python-headless', 'numpy'], { stdio: 'ignore', timeout: 240_000 });
  if (haCv2(py)) return (pyViso = py);
  const venv = path.join(os.tmpdir(), 'venv-viso'), vpy = path.join(venv, 'bin', 'python');
  if (!fs.existsSync(vpy)) spawnSync(py, ['-m', 'venv', venv], { stdio: 'ignore' });
  if (fs.existsSync(vpy) && !haCv2(vpy)) spawnSync(vpy, ['-m', 'pip', 'install', '--quiet', 'opencv-python-headless', 'numpy'], { stdio: 'ignore', timeout: 240_000 });
  return (pyViso = haCv2(vpy) ? vpy : null);
}

// traccia del viso: [{t, x, y, s}] in frazioni del fotogramma, o null se non si riesce / nessun viso
export function tracciaViso(video, dir) {
  const py = pythonViso();
  if (!py) { console.log('[viso] OpenCV non installabile: viso non misurato'); return null; }
  const out = path.join(dir, 'viso.json');
  const r = spawnSync(py, [VISO, video, out, '--passo', '0.5'], { encoding: 'utf8', timeout: 600_000 });
  if (r.status !== 0 || !fs.existsSync(out) || /nessun viso|modello YuNet assente/.test(r.stdout || '')) return null;
  try { return JSON.parse(fs.readFileSync(out, 'utf8')).punti || null; } catch { return null; }
}

// 🙂 Viso da pochi fotogrammi (15/12): su un file da 2,3 GB `tracciaViso` decodifica tutto il video (3 minuti, poi falliva e il log non diceva perché).
// Qui si estraggono `n` fotogrammi campione con un salto diretto (`-ss` prima di `-i`: nessuna decodifica del resto), ridotti a 540 px e in 8 bit,
// si montano in un mini-video da 1 fotogramma al secondo e il rilevatore di sempre gira su quello. Dà { punti: [{t,x,y,s}] nei secondi della
// sorgente, ms } oppure { punti: null, motivo, ms } con il motivo esatto: mai un errore, mai un silenzio.
export const tempiCampione = (durata, n = 6) => Array.from({ length: n }, (_, k) => +(durata * (k + 0.5) / n).toFixed(2));
export function tracciaVisoCampioni(video, durata, dir, { n = 6 } = {}) {
  const t0 = Date.now();
  const fine = (r) => ({ ...r, ms: Date.now() - t0 });
  if (!(durata > 0)) return fine({ punti: null, motivo: `durata non valida (${durata})` });
  const tempi = tempiCampione(durata, n);
  const buoni = [];
  for (const [k, t] of tempi.entries()) {
    const img = path.join(dir, `campione-${String(k).padStart(2, '0')}.png`);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', video, '-frames:v', '1', '-vf', 'scale=540:-2', '-pix_fmt', 'yuv420p', img], { encoding: 'utf8', timeout: 60_000 });
    if (r.status === 0 && fs.existsSync(img) && fs.statSync(img).size > 0) buoni.push({ t, img });
    else if (k === 0) return fine({ punti: null, motivo: `ffmpeg non estrae il fotogramma a ${t} s: ${String(r.stderr || r.error?.message || `uscita ${r.status}`).split('\n').filter(Boolean).pop()?.slice(0, 160)}` });
  }
  if (buoni.length < 2) return fine({ punti: null, motivo: `solo ${buoni.length} fotogrammi estratti su ${n}` });
  // mini-video: i fotogrammi in fila, uno al secondo
  const lista = path.join(dir, 'campioni.txt');
  fs.writeFileSync(lista, buoni.map((b) => `file '${b.img}'\nduration 1`).join('\n') + `\nfile '${buoni.at(-1).img}'\n`);
  const mini = path.join(dir, 'campioni.mp4');
  const m = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lista, '-vf', 'fps=1,scale=540:-2,format=yuv420p', '-t', String(buoni.length), mini], { encoding: 'utf8', timeout: 60_000 });
  if (m.status !== 0 || !fs.existsSync(mini)) return fine({ punti: null, motivo: `mini-video non creato: ${String(m.stderr || m.error?.message || '').split('\n').filter(Boolean).pop()?.slice(0, 160)}` });
  const py = pythonViso();
  if (!py) return fine({ punti: null, motivo: 'OpenCV non disponibile (cv2 non installabile sul runner)' });
  const out = path.join(dir, 'viso-campioni.json');
  const r = spawnSync(py, [VISO, mini, out, '--passo', '1'], { encoding: 'utf8', timeout: 120_000 });
  if (r.status !== 0) return fine({ punti: null, motivo: `rilevatore uscito con ${r.status}: ${String(r.stderr || r.error?.message || '').split('\n').filter(Boolean).pop()?.slice(0, 160)}` });
  if (/modello YuNet assente/.test(r.stdout || '')) return fine({ punti: null, motivo: 'modello YuNet assente' });
  if (/nessun viso/.test(r.stdout || '')) return fine({ punti: null, motivo: `nessun viso nei ${buoni.length} fotogrammi` });
  let punti;
  try { punti = JSON.parse(fs.readFileSync(out, 'utf8')).punti; } catch (e) { return fine({ punti: null, motivo: `risultato illeggibile: ${e.message}` }); }
  // il fotogramma i del mini-video è il campione i: tempi veri della sorgente
  return fine({ punti: punti.filter((p) => p.y != null && buoni[Math.round(p.t)]).map((p) => ({ t: buoni[Math.round(p.t)].t, x: p.x, y: p.y, s: p.s })) });
}

// ingombro del viso tra at e at+dur (unione di tutte le posizioni), in pixel del video w×h: {alto, basso, sx, dx}
// alto = capelli (¼ di viso sopra la fronte), basso = mento + collo corto; larghezza ≈ 0,8 dell'altezza del viso
export function visoNelTempo(punti, at, dur, w, h) {
  const v = (punti || []).filter((p) => p.y != null && p.t >= at - 0.5 && p.t <= at + dur + 0.5);
  if (!v.length) return null;
  return {
    alto: Math.min(...v.map((p) => (p.y - 0.75 * p.s) * h)),
    basso: Math.max(...v.map((p) => (p.y + 0.6 * p.s) * h)),
    sx: Math.min(...v.map((p) => p.x * w - 0.5 * p.s * h)),
    dx: Math.max(...v.map((p) => p.x * w + 0.5 * p.s * h)),
  };
}

// dove mettere la fascia di un'animazione (f.w × f.h): solo sopra la testa, dal bordo alto della zona sicura
// (Style Guide 4.3, Denis 4/12: «solo nella fascia alta, sopra la testa; mai sul viso, di lato o sul busto»).
// null = sopra la testa non ci sta almeno al 45%: la grafica si scarta. Senza viso trovato si suppone la testa a 560–1000 px, centrata.
const MARGINE = 60; // Style Guide 4.3: almeno 60 px d'aria sopra la testa
export function postoFascia({ viso, w, h, f }) {
  const k = h / ZONA.h, s = ZONA.sicura;
  const V = viso || { alto: 560 * k, basso: 1000 * k, sx: 390 * (w / ZONA.w), dx: 690 * (w / ZONA.w) };
  const x0 = s.x0 * k, x1 = s.x1 * k, y0 = Math.ceil(s.y0 * k), m = MARGINE * k;
  const rapporto = f.h / f.w, piena = w; // a scala 1 la fascia è larga quanto il video
  const pari = (n) => Math.round(n / 2) * 2;
  const lw = x1 - x0, lh = V.alto - m - y0;
  if (lw <= 0 || lh <= 0) return null;
  const scala = Math.min(lw / piena, lh / (piena * rapporto));
  if (scala < 0.45) return null;
  const sw = pari(piena * scala), sh = pari(piena * rapporto * scala);
  return { posto: 'sopra', x: Math.round(x0 + (lw - sw) / 2), y: y0, sw, sh, scala: +scala.toFixed(2) };
}

// 6/12 orizzontale 16:9 (Kal Orizzontale, src/KalOrizzontale.tsx): margine del 5% (96 px), in alto la parola grande
// (fino a y 215), in basso i sottotitoli (da y ~900). L'animazione (fascia f.w × f.h su un video largo 1920) sta ACCANTO
// alla testa, dal lato con più spazio, tra la parola grande e i sottotitoli; mai sulla faccia. null = non ci sta almeno al 50%.
// Senza viso trovato si suppone la testa al centro (x 38–62%, y 15–75%).
export const ORIZZONTALE = { margine: 96, y0: 215, y1: 900, w: 1920 };
export function postoOrizzontale({ viso, w, h, f }) {
  const k = w / ORIZZONTALE.w, m = MARGINE * k;
  const V = viso || { alto: 0.15 * h, basso: 0.75 * h, sx: 0.38 * w, dx: 0.62 * w };
  const x0 = ORIZZONTALE.margine * k, x1 = w - ORIZZONTALE.margine * k, y0 = ORIZZONTALE.y0 * k, y1 = ORIZZONTALE.y1 * k;
  const piena = f.w * k, rapporto = f.h / f.w, pari = (n) => Math.floor(n / 2) * 2; // per difetto: mai 1 px oltre i bordi
  const lato = (rx0, rx1) => {
    const lw = rx1 - rx0, lh = y1 - y0;
    if (lw <= 0) return null;
    const scala = Math.min(1, lw / piena, lh / (piena * rapporto));
    const sw = pari(piena * scala), sh = pari(piena * rapporto * scala);
    return { posto: 'accanto', x: Math.round(rx0 + (lw - sw) / 2), y: Math.round(y0 + (lh - sh) / 2), sw, sh, scala: +scala.toFixed(2) };
  };
  const migliore = [lato(x0, V.sx - m), lato(V.dx + m, x1)].filter(Boolean).sort((a, b) => b.scala - a.scala)[0];
  return migliore && migliore.scala >= 0.5 ? migliore : null;
}
