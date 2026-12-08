// 🛍 Editoriale Shop (8/12): i fotogrammi del girato di Denis per le slide.
// 1. elenca i .mp4/.mov della cartella Drive (link di Denis) e ne scarica pochi (limiti di numero e di peso: il runner ha ~14 GB)
// 2. ffmpeg: un fotogramma ogni 1,5 s, piccolo (512 px), HDR → SDR come il Regista (mai altre correzioni di colore)
// 3. scarta neri, mossi/sfocati e transizioni (tieniFrame: regola pura sui numeri di ffmpeg)
// 4. Gemini Vision sceglie la copertina (Denis col prodotto, nitida) e 1–2 dettagli (close up o B-roll)
// Senza cartella o senza video: niente fotogrammi, le slide usano ritagli delle schermate (ritaglio in shop.mjs).
// Nei log solo numeri (repo pubblico): mai nomi di file.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { perFiltro } from '../scripts/colore.mjs';

export const PASSO_S = 1.5;
export const LIMITI_VIDEO = { quanti: 4, byte: 6e9, frameVideo: 80, candidati: 36 };
// nitidezza: % di pixel di bordo ×2,55 (prova 8/12 a 512 px: testsrc2 nitido ~3,1, sfocato con boxblur=6 ~1,1)
export const SOGLIE = { nero: 22, nitidezza: 1.2, relativa: 0.5, scena: 0.45 };
const REMOTE = () => process.env.RCLONE_REMOTE || 'gdrive';
const VIDEO = /\.(mp4|mov)$/i;
const run = (cmd, args) => String(execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }));

// ID della cartella da un link di Drive (…/folders/<id>, ?id=<id>) o l'ID nudo; '' se non si capisce
export function idCartella(link) {
  const t = String(link || '').trim();
  const m = /\/folders\/([\w-]{10,})/.exec(t) || /[?&]id=([\w-]{10,})/.exec(t);
  if (m) return m[1];
  return /^[\w-]{20,}$/.test(t) ? t : '';
}

// quali video scaricare: i più leggeri prima, al massimo `quanti` e `byte` in tutto
export function videoDaScaricare(voci, lim = LIMITI_VIDEO) {
  const ok = voci.filter((v) => !v.IsDir && VIDEO.test(v.Name) && v.Size > 0).sort((a, b) => a.Size - b.Size);
  const out = [];
  let tot = 0;
  for (const v of ok) {
    if (out.length >= lim.quanti || tot + v.Size > lim.byte) break;
    out.push(v); tot += v.Size;
  }
  return out;
}

// l'uscita di `metadata=print` di ffmpeg → [{ n, valori: { chiave: numero } }] in ordine di fotogramma
export function leggiMetadati(testo) {
  const out = [];
  for (const riga of String(testo || '').split('\n')) {
    if (/^frame:\d+/.test(riga)) out.push({ n: Number(/^frame:(\d+)/.exec(riga)[1]), valori: {} });
    else if (out.length) {
      const m = /^lavfi\.([\w.]+)=(-?[\d.]+)/.exec(riga.trim());
      if (m) out[out.length - 1].valori[m[1]] = Number(m[2]);
    }
  }
  return out;
}

// tieni o scarta un fotogramma (pura): luma = luminosità media 0–255, nitidezza = media dei bordi (edgedetect),
// scena/scenaDopo = quanto cambia rispetto al fotogramma prima e a quello dopo (0–1). Una transizione (dissolvenza,
// colpo di frusta, flash) è diversa sia da chi viene prima sia da chi viene dopo; un taglio netto no.
export function tieniFrame({ luma, nitidezza, scena = 0, scenaDopo = 0 }, s = SOGLIE) {
  if (!(luma >= s.nero)) return 'nero';
  if (!(nitidezza >= s.nitidezza)) return 'sfocato';
  if (scena > s.scena && scenaDopo > s.scena) return 'transizione';
  return '';
}

// unisce le due letture di ffmpeg (prima: luma e scena; dopo edgedetect: nitidezza) e applica tieniFrame
// la nitidezza minima sale a metà della mediana del video: un fotogramma molto più morbido degli altri è mosso
export function valutaFrame(prima, bordi) {
  const nit = bordi.map((b) => b.valori['signalstats.YAVG']).filter(Number.isFinite).sort((a, b) => a - b);
  const mediana = nit.length ? nit[Math.floor(nit.length / 2)] : 0;
  const s = { ...SOGLIE, nitidezza: Math.max(SOGLIE.nitidezza, SOGLIE.relativa * mediana) };
  return prima.map((f, i) => {
    const st = { luma: f.valori['signalstats.YAVG'], nitidezza: bordi[i]?.valori['signalstats.YAVG'],
      scena: i ? (f.valori.scene_score ?? 0) : 0, scenaDopo: prima[i + 1]?.valori.scene_score ?? 0 };
    return { i, ...st, scarto: tieniFrame(st, s) };
  });
}

// al massimo `max` elementi presi a distanza regolare (per Vision: richiesta sotto i 20 MB)
export function sparsi(lista, max) {
  if (lista.length <= max) return lista;
  return Array.from({ length: max }, (_, k) => lista[Math.floor((k * lista.length) / max)]);
}

// il piccolo (512 px) accanto al grande: quello che va a Gemini
export const piccolo = (f) => f.replace(/\.jpg$/, '_p.jpg');

// estrae i fotogrammi di un video in dir/<tag>_NNNN.jpg (lato corto 1080, per le slide) e dir/<tag>_NNNN_p.jpg
// (512 px, per Gemini), li valuta e restituisce i grandi da tenere
export function estraiFrame(file, dir, tag, { exec = run, filtroColore = null } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const tec = filtroColore ? filtroColore(file) : 'format=yuv420p';
  const schema = path.join(dir, `${tag}_%04d.jpg`);
  exec('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `${tec},fps=1/${PASSO_S},scale='if(gt(iw,ih),-2,1080)':'if(gt(iw,ih),1080,-2)'`,
    '-frames:v', String(LIMITI_VIDEO.frameVideo), '-q:v', '3', schema]);
  exec('ffmpeg', ['-v', 'error', '-y', '-i', schema, '-vf', 'scale=512:-2', '-q:v', '5', path.join(dir, `${tag}_%04d_p.jpg`)]);
  const fA = path.join(dir, `${tag}_a.txt`), fB = path.join(dir, `${tag}_b.txt`);
    // una passata sui piccoli: prima luma e cambio scena, poi i bordi (più bordi = più nitido)
  exec('ffmpeg', ['-v', 'error', '-y', '-i', path.join(dir, `${tag}_%04d_p.jpg`), '-vf',
    `select='gte(scene,0)',signalstats,metadata=print:file='${perFiltro(fA)}',edgedetect=low=0.1:high=0.3,signalstats,metadata=print:file='${perFiltro(fB)}'`,
    '-f', 'null', '-']);
  const leggi = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
  const voti = valutaFrame(leggiMetadati(leggi(fA)), leggiMetadati(leggi(fB)));
  const grande = (i) => path.join(dir, `${tag}_${String(i + 1).padStart(4, '0')}.jpg`);
  return { tenuti: voti.filter((v) => !v.scarto).map((v) => grande(v.i)).filter((f) => fs.existsSync(f)), scartati: voti.filter((v) => v.scarto).length };
}

export const PROMPT_FRAME = (n) => `Sei il photo editor di itsblackden. Ti mando ${n} fotogrammi (numerati da 0 nell'ordine) del girato di un video su un prodotto.
Scegli:
- "copertina": il fotogramma migliore per la copertina di un carosello verticale: Denis (il creator) insieme al prodotto, nitido, ben esposto, composizione pulita. Se Denis non c'è in nessuno, il prodotto più bello e nitido.
- "dettagli": 1 o 2 fotogrammi diversi dalla copertina: close up del prodotto o B-roll che mostra come funziona o un dettaglio.
Mai fotogrammi mossi, neri, sfocati o a metà di una transizione.
Rispondi solo JSON: {"copertina": <numero>, "dettagli": [<numero>, ...], "motivo": "<breve>"}`;

// Gemini sceglie fra i candidati; se risponde male: il primo e quelli a metà e a tre quarti
export async function scegliFrame(candidati, { gemini, leggiFile = (f) => fs.readFileSync(fs.existsSync(piccolo(f)) ? piccolo(f) : f) } = {}) {
  if (!candidati.length) return { copertina: null, dettagli: [] };
  const riserva = () => ({ copertina: candidati[0], dettagli: [...new Set([candidati[Math.floor(candidati.length / 2)], candidati[Math.floor((candidati.length * 3) / 4)]])].filter((f) => f !== candidati[0]).slice(0, 2) });
  let r = null;
  try {
    r = await gemini(PROMPT_FRAME(candidati.length), { immagini: candidati.map((f) => ({ mime: 'image/jpeg', dati: leggiFile(f).toString('base64') })) });
  } catch { return riserva(); }
  const ok = (n) => Number.isInteger(n) && n >= 0 && n < candidati.length;
  if (!r || !ok(r.copertina)) return riserva();
  const dettagli = [...new Set((Array.isArray(r.dettagli) ? r.dettagli : []).filter(ok).filter((n) => n !== r.copertina))].slice(0, 2);
  return { copertina: candidati[r.copertina], dettagli: dettagli.map((n) => candidati[n]) };
}

// tutto il giro: cartella Drive → { copertina, dettagli } (percorsi locali) oppure null se non c'è niente da usare
// rclone, exec, gemini e probe si passano da fuori (prove con finti)
export async function frameShop({ cartella, tmp, rclone, exec = run, gemini, filtroColore = null, log = () => {} }) {
  const id = idCartella(cartella);
  if (!id) { log('cartella: nessuna, uso le schermate'); return null; }
  let voci = [];
  try { voci = JSON.parse(rclone('lsjson', `${REMOTE()}:`, '--drive-root-folder-id', id, '--files-only')); } catch { log('cartella: non leggibile, uso le schermate'); return null; }
  const scelti = videoDaScaricare(voci);
  log(`video nella cartella: ${voci.filter((v) => VIDEO.test(v.Name)).length}, scaricati: ${scelti.length}`);
  if (!scelti.length) return null;
  const dirV = path.join(tmp, 'video'), dirF = path.join(tmp, 'frame');
  fs.mkdirSync(dirV, { recursive: true });
  let candidati = [], scartati = 0;
  for (const [k, v] of scelti.entries()) {
    const locale = path.join(dirV, `v${k}${path.extname(v.Name).toLowerCase()}`);
    try {
      rclone('copyto', `${REMOTE()}:${v.Path || v.Name}`, locale, '--drive-root-folder-id', id);
      const e = estraiFrame(locale, dirF, `v${k}`, { exec, filtroColore });
      candidati.push(...e.tenuti); scartati += e.scartati;
    } catch { log(`video ${k + 1}: fotogrammi non estratti`); }
    fs.rmSync(locale, { force: true }); // via subito: il disco del runner è poco
  }
  log(`fotogrammi buoni: ${candidati.length}, scartati: ${scartati}`);
  candidati = sparsi(candidati, LIMITI_VIDEO.candidati);
  if (!candidati.length) return null;
  return scegliFrame(candidati, { gemini });
}
