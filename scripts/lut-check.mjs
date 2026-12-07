// 🚦 Color Gate (Denis 7/12): prima di mettere una LUT del film look su una clip si guarda cosa le fa. Mai render con colori
// innaturali: la LUT passa, passa ridotta, o per quella clip si scarta (restano i colori del girato, con halation e grana).
// 1. Camera: una LUT fatta per una camera (Sony_ZV_E10_II_*, S-Cinetone, S-Log; Insta360/I-Log; iPhone/Apple Log) non va di
//    default su clip di altri dispositivi o in HDR/HLG/BT.2020 (metadati di ffprobe già letti da probe() in colore.mjs). Se il
//    brief la chiede per nome si prova lo stesso, ma passa comunque dal controllo sotto.
// 2. Fotogrammi campione (20%, 50%, 80% della clip): originale (i colori del pezzo senza film look) contro originale + LUT,
//    misurati in Y'CbCr BT.709 a gamma piena (0–255) come signalstats (YAVG/UAVG/VAVG/SATAVG) e con l'istogramma di Y:
//    a) alte luci bruciate (Y > 245) o neri schiacciati (Y < 16): crescita oltre 12 punti %, o oltre il 20% del fotogramma
//       (se è cresciuto: un fotogramma già buio non boccia la LUT);
//    b) saturazione media (SATAVG) che cresce oltre 1,5 volte e di almeno 8 livelli; dominante: media di Cb/Cr che si sposta di
//       oltre 10 livelli (verde, magenta, ciano, arancio);
//    c) incarnato, se c'è un volto (YuNet, scripts/viso-foto.py): i pixel di pelle dentro il volto devono restare nel range
//       naturale (tinta 100–155°, croma/luminanza 0,08–0,38: niente arancio bruciato, grigiastro, verde o magenta). Conta solo
//       se la pelle era naturale prima della LUT.
// 3. Bocciata → una sola riprova con metà intensità (al massimo 25%); bocciata ancora → niente LUT su quella clip, con il motivo.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HDR } from './colore.mjs';
import { filtroLut } from './film-finish.mjs';
import { NOMI_DISPOSITIVO } from './sorgenti.mjs';

const QUI = path.dirname(fileURLToPath(import.meta.url));

export const SOGLIE = {
  campioni: [0.2, 0.5, 0.8],
  larghezza: 480,
  bruciati: { y: 245, crescita: 12, totale: 20 },     // % di pixel
  schiacciati: { y: 16, crescita: 12, totale: 20 },
  saturazione: { rapporto: 1.5, crescita: 8 },         // SATAVG, livelli 8 bit
  dominante: 10,                                       // spostamento della media di Cb/Cr, livelli 8 bit
  pelle: { tinta: [100, 155], croma: [0.08, 0.38], pixel: 60 },
  riprova: { fattore: 0.5, massimo: 0.25 },
};

/* ---------- 1. camera ---------- */
const CAMERE = [['sony', /sony|zv[ _-]?e10|s[ _-]?cinetone|s[ _-]?log|s[ _-]?gamut|\bfx3|\ba7s/i], ['insta', /insta ?360|i[ _-]?log|\bluna\b/i], ['iphone', /iphone|apple[ _-]?log/i]];
export const cameraDellaLut = (nome = '') => CAMERE.find(([, re]) => re.test(nome))?.[0] || null;

// { ok, motivo }: una LUT generica va su tutto; una LUT di una camera solo su quella camera e mai su clip HDR/BT.2020
export function compatibile(nomeLut, s = {}) {
  const cam = cameraDellaLut(nomeLut);
  if (!cam) return { ok: true };
  const c = s.colore || {};
  if (HDR.includes(c.trc) || /bt2020/i.test(c.primaries || '')) return { ok: false, motivo: `LUT ${NOMI_DISPOSITIVO[cam]} su clip HDR (${c.trc || c.primaries})` };
  if (s.dispositivo !== cam) return { ok: false, motivo: `LUT ${NOMI_DISPOSITIVO[cam]} su clip ${s.nomeDispositivo || s.dispositivo || 'di un altro dispositivo'}` };
  return { ok: true };
}

/* ---------- 2. misure ---------- */
const ycc = (r, g, b) => { const y = 0.2126 * r + 0.7152 * g + 0.0722 * b; return [y, 128 + (b - y) / 1.8556, 128 + (r - y) / 1.5748]; };

// rgb24 → { bruciati, schiacciati (% di pixel), sat (SATAVG), u, v (UAVG, VAVG) }
export function statistiche(rgb, soglie = SOGLIE) {
  const n = rgb.length / 3;
  let br = 0, sc = 0, sat = 0, u = 0, v = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    const [y, cb, cr] = ycc(rgb[i], rgb[i + 1], rgb[i + 2]);
    if (y > soglie.bruciati.y) br++;
    if (y < soglie.schiacciati.y) sc++;
    sat += Math.hypot(cb - 128, cr - 128); u += cb; v += cr;
  }
  return { bruciati: (100 * br) / n, schiacciati: (100 * sc) / n, sat: sat / n, u: u / n, v: v / n };
}

// la pelle nel volto: pixel color pelle dell'ORIGINALE (stessi pixel prima e dopo) nella parte centrale del riquadro del volto
// (niente capelli e sfondo ai bordi). { prima: {tinta, croma}, dopo: {tinta, croma} } o null se è troppo poca
export function pelle(prima, dopo, w, h, volto, soglie = SOGLIE) {
  if (!volto) return null;
  const [fx, fy, fw, fh] = volto;
  const x0 = Math.max(0, Math.round((fx + fw * 0.2) * w)), x1 = Math.min(w, Math.round((fx + fw * 0.8) * w));
  const y0 = Math.max(0, Math.round((fy + fh * 0.3) * h)), y1 = Math.min(h, Math.round((fy + fh * 0.9) * h));
  const somme = [[0, 0, 0], [0, 0, 0]];
  let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * w + x) * 3;
    const a = ycc(prima[i], prima[i + 1], prima[i + 2]);
    if (!(a[0] > 40 && a[1] >= 77 && a[1] <= 127 && a[2] >= 133 && a[2] <= 173)) continue; // pelle (Cb/Cr di Chai e Ngan)
    const b = ycc(dopo[i], dopo[i + 1], dopo[i + 2]);
    for (let k = 0; k < 3; k++) { somme[0][k] += a[k]; somme[1][k] += b[k]; }
    n++;
  }
  if (n < soglie.pelle.pixel) return null;
  const tono = ([y, cb, cr]) => ({ tinta: (Math.atan2(cr / n - 128, cb / n - 128) * 180) / Math.PI, croma: Math.hypot(cb / n - 128, cr / n - 128) / Math.max(1, y / n) });
  return { prima: tono(somme[0]), dopo: tono(somme[1]) };
}
export const pelleNaturale = ({ tinta, croma }, s = SOGLIE.pelle) => tinta >= s.tinta[0] && tinta <= s.tinta[1] && croma >= s.croma[0] && croma <= s.croma[1];
const difettoPelle = ({ tinta, croma }, s = SOGLIE.pelle) =>
  croma < s.croma[0] ? 'grigiastro' : tinta > s.tinta[1] || tinta < -90 ? 'verdastro' : tinta < s.tinta[0] && croma > s.croma[1] ? 'rosso acceso'
    : tinta < s.tinta[0] ? 'magenta' : 'arancio bruciato';

const nomeDominante = (du, dv) => (du <= 0 && dv <= 0 ? 'verde' : du > 0 && dv > 0 ? 'magenta' : du > 0 ? 'ciano' : 'arancio');
const segno = (x) => `${x >= 0 ? '+' : ''}${Math.round(x)}`;

// campioni = [{ prima, dopo, pelle }] (prima/dopo = statistiche) → motivi della bocciatura, [] = passa.
// Per ogni controllo vale il fotogramma peggiore.
export function giudica(campioni, soglie = SOGLIE) {
  const motivi = [];
  for (const [k, nome] of [['bruciati', 'alte luci bruciate'], ['schiacciati', 'neri schiacciati']]) {
    const s = soglie[k];
    const peggio = campioni.map((c) => ({ d: c.dopo[k] - c.prima[k], tot: c.dopo[k] })).sort((a, b) => b.d - a.d)[0];
    const fuori = campioni.find((c) => c.dopo[k] > s.totale && c.dopo[k] - c.prima[k] > 2);
    if (peggio && peggio.d > s.crescita) motivi.push(`${nome} ${segno(peggio.d)}%`);
    else if (fuori) motivi.push(`${nome} al ${Math.round(fuori.dopo[k])}% del fotogramma`);
  }
  const sat = campioni.find((c) => c.dopo.sat > c.prima.sat * soglie.saturazione.rapporto && c.dopo.sat - c.prima.sat > soglie.saturazione.crescita);
  if (sat) motivi.push(`saturazione ${segno((100 * (sat.dopo.sat - sat.prima.sat)) / Math.max(1, sat.prima.sat))}%`);
  const dom = campioni.map((c) => ({ du: c.dopo.u - c.prima.u, dv: c.dopo.v - c.prima.v })).sort((a, b) => Math.hypot(b.du, b.dv) - Math.hypot(a.du, a.dv))[0];
  if (dom && Math.hypot(dom.du, dom.dv) > soglie.dominante) motivi.push(`dominante ${nomeDominante(dom.du, dom.dv)} (Cb ${segno(dom.du)}, Cr ${segno(dom.dv)})`);
  const pel = campioni.map((c) => c.pelle).find((p) => p && pelleNaturale(p.prima, soglie.pelle) && !pelleNaturale(p.dopo, soglie.pelle));
  if (pel) motivi.push(`incarnato fuori range (${difettoPelle(pel.dopo, soglie.pelle)})`);
  return motivi;
}

/* ---------- fotogrammi veri (ffmpeg) ---------- */
// un fotogramma a `t` della clip, coi colori del pezzo (`base`), senza e con la LUT: { w, h, prima, dopo } in rgb24
export function fotogramma({ file, t, base = 'null', lut, intensita, larghezza = SOGLIE.larghezza }) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', t.toFixed(3), '-i', file, '-frames:v', '1', '-filter_complex',
    `[0:v]${base},scale=${larghezza}:-2:flags=area,format=gbrp,split=2[o][l];[l]${filtroLut(lut, intensita)}[c];[o][c]vstack,format=rgb24`,
    '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 });
  if (r.status !== 0 || !r.stdout?.length) throw new Error(`fotogramma a ${t.toFixed(1)} s non letto: ${String(r.stderr || '').split('\n')[0]}`);
  const metà = r.stdout.length / 2;
  return { w: larghezza, h: metà / 3 / larghezza, prima: r.stdout.subarray(0, metà), dopo: r.stdout.subarray(metà) };
}

// volti con YuNet (scripts/viso-foto.py) sugli originali: [[x, y, w, h] | null] in frazioni; senza Python/OpenCV tutti null
export function trovaVolti(foto) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lut-volti-'));
  try {
    const file = foto.map((f, i) => {
      const p = path.join(dir, `${i}.ppm`);
      fs.writeFileSync(p, Buffer.concat([Buffer.from(`P6\n${f.w} ${f.h}\n255\n`), f.prima.subarray(0, f.w * f.h * 3)]));
      return p;
    });
    const r = spawnSync(process.env.PYTHON || 'python3', [path.join(QUI, 'viso-foto.py'), ...file], { encoding: 'utf8', timeout: 120_000 });
    const v = r.status === 0 ? JSON.parse(r.stdout.trim().split('\n').pop()) : null;
    return Array.isArray(v) && v.length === foto.length ? v : foto.map(() => null);
  } catch { return foto.map(() => null); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function prova({ file, tempi, base, lut, intensita, volti, soglie, leggi }) {
  const foto = tempi.map((t) => leggi({ file, t, base, lut, intensita, larghezza: soglie.larghezza }));
  volti ??= trovaVolti(foto);
  const campioni = foto.map((f, i) => ({ prima: statistiche(f.prima, soglie), dopo: statistiche(f.dopo, soglie), pelle: pelle(f.prima, f.dopo, f.w, f.h, volti[i], soglie) }));
  return { motivi: giudica(campioni, soglie), volti };
}

// la LUT su una clip: { ok: true, intensita, ridotta? } oppure { ok: false, motivi }. Non lancia mai: se i fotogrammi non si
// leggono la LUT non si mette (meglio i colori del girato che un rischio)
export function controllaLut({ file, durata, base = 'null', lut, intensita, soglie = SOGLIE, leggi = fotogramma, volti = null }) {
  try {
    const tempi = soglie.campioni.map((x) => Math.max(0, x * durata));
    const prima = prova({ file, tempi, base, lut, intensita, volti, soglie, leggi });
    if (!prima.motivi.length) return { ok: true, intensita };
    const ridotta = +Math.min(intensita * soglie.riprova.fattore, soglie.riprova.massimo).toFixed(3);
    const dopo = prova({ file, tempi, base, lut, intensita: ridotta, volti: prima.volti, soglie, leggi });
    if (!dopo.motivi.length) return { ok: true, intensita: ridotta, ridotta: true, motivi: prima.motivi };
    return { ok: false, motivi: dopo.motivi, motiviPieni: prima.motivi };
  } catch (e) {
    return { ok: false, motivi: [String(e.message || e).slice(0, 120)] };
  }
}
