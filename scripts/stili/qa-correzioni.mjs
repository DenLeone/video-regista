// 🛠️ QA che corregge, prima del render (28/12, Denis: «se rileva un difetto deterministico, auto-fix o scarta l'overlay, invece di un avviso»).
// Due passaggi sui props di ParametricReel, nessuna AI:
//   1. `correggiProps`: geometria e file (niente browser). Loghi e prove contro il viso come si vede a schermo (con push-in e punch-in), mappe vuote,
//      immagini rotte, fondo troppo chiaro sotto i sottotitoli;
//   2. `controllaFotogrammi`: un fotogramma per mappa, grafico, documento, foto e logo, reso davvero a metà misura; se il riquadro è vuoto esce.
// Ogni correzione è { tipo, at, motivo, azione }: mai nomi di file o testi (i log del repo sono pubblici). REGISTA_QA_FIX=0 spegne tutto.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { AR_GRAFICO_SCHERMO, AR_MAPPA, LARGA_MIN, postoProva, postoSchermo } from '../../src/prove.ts';
import { ICONA, postoIcona, visoTra } from '../../src/viso.ts';
import { zoomDelClip } from '../../src/motion/zoom.ts';
import { controllaMappa } from '../mappe-verticali.mjs';
import { ZONA } from '../zone.mjs';
import { renderStillsInsieme } from './qa-visivo.mjs';

export const qaFixAcceso = (env = process.env) => env.REGISTA_QA_FIX !== '0';
const W = ZONA.w, H = ZONA.h;
// dove si suppone la testa se il viso non è misurato: come TESTA['9:16'] di adatta-regia
const TESTA = { alto: 560, basso: 1000, sx: 390, dx: 690 };
const tocca = (p, b) => p.left < b.dx && p.left + p.w > b.sx && p.top < b.basso && p.top + p.h > b.alto;

/**
 * Ingombro del viso come si vede a schermo tra `da` e `a`: piano.viso è misurato sulla clip ferma, ma il motore la ingrandisce (push-in, punch-in 1,18×)
 * intorno agli occhi e la testa sale. null = in quel tratto non c'è nessuno (B-roll). Senza misure: la testa supposta.
 */
export function visoASchermo(props, da, a) {
  const viso = props.prove?.viso || [];
  const box = [];
  props.clips.forEach((c, i) => {
    const x0 = Math.max(da, c.fromSec), x1 = Math.min(a, c.fromSec + c.durSec);
    if (c.broll || x1 - x0 < 0.02) return;
    // solo le misure di questa clip: quelle della clip vicina sono un'altra inquadratura
    const mie = viso.filter(([t, , y]) => y != null && t >= c.fromSec - 0.02 && t <= c.fromSec + c.durSec + 0.02);
    const b = visoTra(mie, x0, x1, W, H) || (mie.length ? visoTra(mie, c.fromSec, c.fromSec + c.durSec, W, H) : TESTA);
    // lo zoom più forte del tratto: fine della clip (push-in) e ogni punch-in che lo tocca
    const tempi = [x0, x1 - 0.001, ...(props.punchIns || []).filter((p) => p.startSec < x1 && p.endSec > x0).map((p) => Math.max(x0, p.startSec))];
    const z = Math.max(...tempi.map((t) => zoomDelClip(c, i, t, props.style, props.punchIns || [])));
    const [fx, fy] = c.fuoco || [0.5, 0.35];
    const px = (v, o) => o + (v - o) * z;
    box.push({ alto: px(b.alto, fy * H), basso: px(b.basso, fy * H), sx: px(b.sx, fx * W), dx: px(b.dx, fx * W) });
  });
  if (!box.length) return null;
  return { alto: Math.min(...box.map((b) => b.alto)), basso: Math.max(...box.map((b) => b.basso)), sx: Math.min(...box.map((b) => b.sx)), dx: Math.max(...box.map((b) => b.dx)) };
}

const PROVE = [['documenti', 'documento'], ['mappe', 'mappa'], ['grafici', 'grafico']];
const arProva = (campo, x) => (campo === 'documenti' ? x.ar || 0.8 : AR_MAPPA);
/** Dove src/ProveVisive.tsx disegna una prova nel motore unico: { pieno, posto }. */
export function postoDellaProva(campo, x, viso) {
  const ar = arProva(campo, x);
  const accanto = x.schermo || !visoTra(viso, x.at, x.at + x.dur) ? null : postoProva(viso, x.at, x.dur, ar);
  if (accanto && accanto.w >= LARGA_MIN) return { pieno: false, posto: accanto };
  return { pieno: true, posto: postoSchermo(campo === 'grafici' ? AR_GRAFICO_SCHERMO : ar, campo === 'documenti' ? 0.92 : 1) };
}

/** null = si può usare; se no il motivo. Un'immagine rotta fermava il render dopo tutto il lavoro, una tutta uguale era un rettangolo vuoto. */
export async function difettoImmagine(file, { logo = false } = {}) {
  if (!fs.existsSync(file) || !fs.statSync(file).size) return 'file mancante';
  if (/\.svg$/i.test(file)) return null; // lo disegna il browser
  try {
    const { channels, isOpaque } = await sharp(file).resize(256, 256, { fit: 'inside' }).stats();
    if (logo) return !isOpaque && channels.length === 4 && channels[3].max < 20 ? 'immagine trasparente' : null; // un logo può essere di un colore solo
    return Math.max(...channels.slice(0, 3).map((c) => c.stdev)) < 1.5 ? 'immagine vuota' : null;
  } catch { return 'immagine illeggibile'; }
}

const lineare = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
export const luminanza = (r, g, b) => 0.2126 * lineare(r) + 0.7152 * lineare(g) + 0.0722 * lineare(b);
export const contrasto = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const lumHex = (h) => luminanza(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
// sotto 2:1 l'avorio non si legge nemmeno con la sua ombra (felpa bianca, finestra); il 3:1 delle linee guida cambierebbe metà del girato
export const CONTRASTO_MIN = 2;

// luminanza mediana della fascia dei sottotitoli in un istante della clip (senza browser: si legge il pezzo già tagliato), o null
export function lumFascia(file, sec, { y, larga, w, h }) {
  const k = 108 / w, W0 = 108, H0 = Math.round((h * k) / 2) * 2, bw = Math.round(larga * k), bh = Math.max(4, Math.round(150 * k));
  const vf = `scale=${W0}:${H0}:force_original_aspect_ratio=increase,crop=${W0}:${H0},crop=${bw}:${bh}:${Math.round((W0 - bw) / 2)}:${Math.min(H0 - bh, Math.round(y * k))}`;
  return new Promise((ok) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-ss', sec.toFixed(2), '-i', file, '-frames:v', '1', '-vf', vf, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
    const orologio = setTimeout(() => p.kill('SIGKILL'), 20_000), pezzi = [];
    p.stdout.on('data', (b) => pezzi.push(b));
    p.on('error', () => { clearTimeout(orologio); ok(null); });
    p.on('close', () => {
      clearTimeout(orologio);
      const b = Buffer.concat(pezzi), l = [];
      for (let i = 0; i + 2 < b.length; i += 3) l.push(luminanza(b[i], b[i + 1], b[i + 2]));
      ok(l.length ? l.sort((x, z) => x - z)[l.length >> 1] : null);
    });
  });
}

async function fondiChiari(props, media, lum) {
  const { style } = props, sub = style.subtitles, { width: w, height: h } = props.formato && props.formato !== '9:16' ? { width: 0, height: 0 } : style.canvas;
  if (!w || style.cinema?.scrimInferiore || props.gerarchia || props.tahrima || !props.words?.length) return []; // hanno già il loro modo di restare leggibili
  const chiaro = lumHex(sub.color), daFare = [];
  props.clips.forEach((c, i) => {
    if (c.orient === 'h' || !props.words.some((p) => p.startSec < c.fromSec + c.durSec && p.endSec > c.fromSec)) return; // orizzontale: in basso c'è la copia sfocata e scura
    const f = path.join(media, c.file);
    if (fs.existsSync(f)) daFare.push({ i, f, tempi: c.durSec > 2 ? [0.25, 0.75] : [0.5] });
  });
  const chiare = [];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let x = daFare.shift(); x; x = daFare.shift()) {
      const c = props.clips[x.i];
      const l = (await Promise.all(x.tempi.map((q) => lum(x.f, c.start + c.durSec * q, { y: sub.y, larga: sub.maxWidth, w, h })))).filter((v) => v != null);
      if (l.some((v) => contrasto(chiaro, v) < CONTRASTO_MIN)) chiare.push(x.i);
    }
  }));
  return chiare.sort((a, b) => a - b);
}

/** Corregge i props sul posto. `media` = cartella dei file (null = non guardarli: chi riunisce i pezzi non li ha). → correzioni */
export async function correggiProps(props, { media = null, lum = lumFascia } = {}) {
  const fatte = [];
  const nota = (tipo, at, motivo, azione) => fatte.push({ tipo, at: +Number(at).toFixed(2), motivo, azione });
  const rotta = async (file, opz) => (media ? difettoImmagine(path.join(media, file), opz) : null);
  const p = props.prove;
  if (p) {
    for (const [campo, tipo] of PROVE) {
      const tenute = [];
      for (let x of p[campo] || []) {
        if (campo === 'mappe') {
          const c = controllaMappa(x);
          if (c.motivo) nota(tipo, x.at, c.motivo, c.mappa ? 'corretta' : 'tolta');
          if (!c.mappa) continue;
          x = c.mappa;
        } else if (campo === 'grafici') {
          if (!x.valori.every((v) => Number.isFinite(v.valore)) || x.valori.every((v) => v.valore === 0)) { nota(tipo, x.at, 'valori vuoti', 'tolto'); continue; }
        } else {
          const motivo = await rotta(x.file);
          if (motivo) { nota(tipo, x.at, motivo, 'tolto'); continue; }
        }
        const dove = postoDellaProva(campo, x, p.viso), viso = dove.pieno ? null : visoASchermo(props, x.at, x.at + x.dur);
        if (viso && tocca(dove.posto, viso)) { nota(tipo, x.at, 'toccava il viso', 'a tutto schermo'); x = { ...x, schermo: true }; }
        tenute.push(x);
      }
      p[campo] = tenute;
    }
    const icone = [];
    for (const ic of p.icone || []) {
      const motivo = await rotta(ic.file, { logo: true });
      if (motivo) { nota('logo', ic.at, motivo, 'tolto'); continue; }
      const fondo = props.style.subtitles.y - 60, da = ic.at, a = ic.at + ic.dur, viso = visoASchermo(props, da, a);
      const riq = (o) => ({ left: o.cx - o.lato / 2, top: o.cy - o.lato / 2 - 6, w: o.lato, h: o.lato + 12 }); // ondeggia di 6 px
      const prima = postoIcona(visoTra(p.viso, da, a), ZONA, fondo), posto = postoIcona(viso, ZONA, fondo);
      if (viso && tocca(riq(posto), viso)) { nota('logo', da, 'nessun posto fuori dal viso', 'tolto'); continue; }
      if (viso && tocca(riq(prima), viso)) nota('logo', da, 'toccava il viso', 'spostato');
      icone.push({ ...ic, posto });
    }
    p.icone = icone;
    if (!PROVE.some(([campo]) => p[campo].length) && !icone.length) delete props.prove;
  }
  if (props.inserti?.length) {
    const tenuti = [];
    for (const x of props.inserti) {
      const motivo = x.tipo === 'immagine' ? await rotta(x.file) : media && !fs.existsSync(path.join(media, x.file)) ? 'file mancante' : null;
      if (motivo) nota('foto', x.fromSec, motivo, 'tolta'); else tenuti.push(x);
    }
    props.inserti = tenuti;
  }
  if (media) for (const i of await fondiChiari(props, media, lum)) { props.clips[i].fondoChiaro = true; nota('sottotitoli', props.clips[i].fromSec, 'fondo troppo chiaro', 'ombra più forte'); }
  return fatte;
}

// ---------- 2. i fotogrammi veri ----------
export const FOTOGRAMMI_MAX = 10;
export const TETTO_FOTOGRAMMI_MS = 60_000;

/** Un istante per ogni elemento da guardare, quando la sua entrata è finita: { tipo, campo, i, at, sec, box }. `tratto` = [da, a] s: solo gli elementi tutti lì dentro. */
export function daGuardare(props, tratto = null) {
  const p = props.prove, out = [];
  const metti = (tipo, campo, i, at, dur, box) => {
    if (tratto && (at < tratto[0] || at + dur > tratto[1])) return; // a cavallo di due macchine: deciderebbero in due
    out.push({ tipo, campo, i, at, sec: Math.max(at, Math.min(at + dur * 0.85, at + 2.2, at + dur - 0.25)), box });
  };
  for (const [campo, tipo] of p ? [PROVE[1], PROVE[2], PROVE[0]] : []) (p[campo] || []).forEach((x, i) => metti(tipo, campo, i, x.at, x.dur, postoDellaProva(campo, x, p.viso).posto));
  // la foto: il centro dello schermo, che c'è in tutti e due i modi
  if (props.formato === '9:16') (props.inserti || []).forEach((x, i) => metti('foto', 'inserti', i, x.fromSec, x.durSec, { left: 200, top: 480, w: 680, h: 560 }));
  (p?.icone || []).forEach((x, i) => { const o = x.posto || ICONA; metti('logo', 'icone', i, x.at, x.dur, { left: o.cx - o.lato / 2, top: o.cy - o.lato / 2, w: o.lato, h: o.lato }); });
  return out.slice(0, FOTOGRAMMI_MAX);
}

const vicino = (d, i, [r, g, b], tol) => Math.abs(d[i] - r) <= tol && Math.abs(d[i + 1] - g) <= tol && Math.abs(d[i + 2] - b) <= tol;
/** Il riquadro di un fotogramma è vuoto? null = si vede qualcosa; se no il motivo. */
export async function difettoRiquadro(png, tipo, box, larghezza = W) {
  const meta = await sharp(png).metadata(), k = meta.width / larghezza, dentro = 0.06; // via il bordo arrotondato
  const r = { left: Math.round((box.left + box.w * dentro) * k), top: Math.round((box.top + box.h * dentro) * k), width: Math.round(box.w * (1 - 2 * dentro) * k), height: Math.round(box.h * (1 - 2 * dentro) * k) };
  const { data: d, info } = await sharp(png).extract(r).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = info.width * info.height;
  let ambra = 0, somma = 0, quadrati = 0;
  const mappa = [0, 0, 0]; // mare, terra, paese del luogo (src/MappaVerticale.tsx)
  for (let i = 0; i < d.length; i += 3) {
    const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    somma += l; quadrati += l * l;
    if (vicino(d, i, [245, 176, 65], 30)) ambra++;
    if (tipo === 'mappa') { if (vicino(d, i, [12, 17, 24], 4)) mappa[0]++; else if (vicino(d, i, [26, 31, 39], 4)) mappa[1]++; else if (vicino(d, i, [43, 49, 59], 4)) mappa[2]++; }
  }
  const scarto = Math.sqrt(Math.max(0, quadrati / n - (somma / n) ** 2));
  if (tipo === 'mappa') return mappa.sort((x, y) => y - x)[1] < n * 0.02 ? 'mappa vuota nel fotogramma' : ambra < 12 ? 'luogo non visibile nel fotogramma' : null;
  if (tipo === 'grafico') return ambra < n * 0.0005 ? 'grafico vuoto nel fotogramma' : null;
  return scarto < 2 ? 'riquadro vuoto nel fotogramma' : null;
}

/** Rende un fotogramma per elemento e toglie dai props quelli vuoti. → { guardati, correzioni }. Se il browser non parte lancia: decide chi chiama. */
export async function controllaFotogrammi(props, { entryPoint, propsPath, dir, tratto = null, rendi = renderStillsInsieme, tettoMs = TETTO_FOTOGRAMMI_MS }) {
  const fps = props.fps || 30, totale = Math.round(props.durationSec * fps);
  const targets = daGuardare(props, tratto).map((x, n) => ({ ...x, frame: Math.min(totale - 1, Math.round(x.sec * fps)), outPng: path.join(dir, `controllo-${n}.png`) }));
  if (!targets.length) return { guardati: 0, correzioni: [] };
  fs.mkdirSync(dir, { recursive: true });
  for (const t of targets) fs.rmSync(t.outPng, { force: true });
  await rendi({ entryPoint, composition: 'ParametricReel', propsPath, targets, scala: 0.5, scadenza: Date.now() + tettoMs });
  const visti = targets.filter((t) => fs.existsSync(t.outPng)), vuoti = [];
  for (const t of visti) { const motivo = await difettoRiquadro(t.outPng, t.tipo, t.box); if (motivo) vuoti.push({ ...t, motivo }); }
  for (const campo of new Set(vuoti.map((v) => v.campo))) {
    const da = campo === 'inserti' ? props : props.prove;
    da[campo] = da[campo].filter((_, i) => !vuoti.some((v) => v.campo === campo && v.i === i));
  }
  return { guardati: visti.length, correzioni: vuoti.map((v) => ({ tipo: v.tipo, at: +v.at.toFixed(2), motivo: v.motivo, azione: 'tolto' })) };
}

export const rigaCorrezioni = (c) => c.map((x) => `${x.tipo} a ${x.at} s: ${x.motivo}, ${x.azione}`).join('; ');
