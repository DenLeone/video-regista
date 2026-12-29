// 📤 Pubblicatore: dal video scelto alla copertina 9:16 e a un blocco unico di testo (29/12). Lo avvia il bot Regista (telegram/src/scegli-video.ts)
// con prepara-pubblica.yml; qui non si pubblica niente: lo fa Denis col tasto, dopo (pubblica.yml).
//   elenco   i video di 02, 03, 05 e 29 → al bot (id, percorso, data, peso)
//   prepara  scarica il video scelto, lo ascolta (Whisper) e lo guarda (volti, scritte, nitidezza) SU QUESTA MACCHINA; all'AI vanno il testo detto e
//            un foglio di 8 fotogrammi piccoli. Copertina e testo tornano al bot; i file stanno nella cartella di servizio del video.
// Repo pubblico: nel log solo conteggi. Il video scelto arriva dalla memoria del bot, col codice `richiesta`.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { CARTELLE, candidati, elencoVideo, FILTRI, istanti, leggiRisposta, motori, promptPer, scheda, sfumaDa } from './pubblica-scelta.mjs';
import { filtroTecnico, probe } from './colore.mjs';
import { COPERTINA, cropCopertina916, filtroCopertina916 } from './copertina.mjs';
import { perLog } from './log-pubblico.mjs';
import { MOTORI } from './pubblica-ai.mjs';

const esegui = promisify(execFile), QUI = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(QUI, '..');
const REMOTE = process.env.RCLONE_REMOTE || 'gdrive', PYTHON = process.env.PYTHON || 'python3', MB = 1 << 20;
const log = (...a) => console.log('[pubblicatore]', ...a);
const rclone = async (...a) => (await esegui('rclone', a, { maxBuffer: 256 * MB, timeout: 40 * 60_000 })).stdout;
const ffmpeg = (...a) => esegui('ffmpeg', ['-y', '-v', 'error', '-nostdin', ...a], { timeout: 10 * 60_000 });
const RUN_URL = process.env.RUN_URL || '';

async function alBot(dati, foto) {
  const f = new FormData();
  f.append('dati', JSON.stringify({ ...dati, run_url: RUN_URL }));
  if (foto) f.append('foto', new Blob([fs.readFileSync(foto)], { type: 'image/jpeg' }), 'copertina.jpg');
  for (const pausa of [0, 3000, 10_000]) {
    if (pausa) await new Promise((ok) => setTimeout(ok, pausa));
    const r = await fetch(process.env.NOTIFY_URL.replace(/\/notify$/, '/scegli-video'), { method: 'POST', headers: { 'x-regista-token': process.env.NOTIFY_TOKEN || '' }, body: f, signal: AbortSignal.timeout(120_000) }).catch(() => null);
    log(`bot: ${r?.status || 'non risponde'}`);
    if (r?.ok) { if (process.env.RUNNER_TEMP) fs.writeFileSync(path.join(process.env.RUNNER_TEMP, 'avvisato'), ''); return; }
  }
  throw new Error('il bot non risponde');
}

async function elenco() {
  const letti = await Promise.all(Object.entries(CARTELLE).map(async ([codice, dove]) => {
    try { return [codice, elencoVideo(JSON.parse(await rclone('lsjson', `${REMOTE}:${dove}`, '-R', '--files-only', '--no-mimetype', '--fast-list', '--drive-skip-shortcuts', '--ignore-case', ...FILTRI)))]; }
    catch (e) { log(`cartella ${codice} non letta: ${perLog(e)}`); return [codice, null]; } // null = il bot tiene l'elenco di prima
  }));
  log(letti.map(([c, v]) => `${c}: ${v ? v.length : 'errore'}`).join(', '));
  if (letti.every(([, v]) => !v)) throw new Error('Drive non risponde');
  await alBot({ tipo: 'elenco', cartelle: Object.fromEntries(letti) });
}

/** Perché la voce non è stata trascritta, per il log pubblico: solo il tipo d'errore di Python, mai il messaggio (ha i percorsi). */
export const motivoVoce = (e) => String(e?.stderr || '').trim().split('\n').reverse().map((r) => r.match(/^([\w.]+(?:Error|Exception|Interrupt))\b/)?.[1]).find(Boolean) || perLog(e);

/** Cosa dice: prima il testo del montaggio fatto dal bot (già corretto), se no Whisper qui sulla macchina. L'audio non esce. */
async function ascolta(video, info, casa, dir) {
  if (casa.startsWith(`${CARTELLE['02']}/`)) {
    try { const t = JSON.parse(await rclone('cat', `${REMOTE}:${casa}/_regista/piano.json`)).testo; if (t) { log('testo: dal montaggio'); return String(t); } } catch { /* non c'è: si ascolta */ }
  }
  if (!info.audio) return '';
  const wav = path.join(dir, 'voce.wav'), json = path.join(dir, 'parole.json');
  // i primi 10 minuti bastano per una didascalia. Più tracce (iPhone: audio spaziale che ffmpeg non sempre legge + stereo): la prima che va, come in trascrivi.py
  let letta = false;
  for (let k = 0; k < 4 && !letta; k++) letta = await ffmpeg('-i', video, '-t', '600', '-map', `0:a:${k}`, '-vn', '-ac', '1', '-ar', '16000', wav).then(() => true, () => false);
  if (!letta) throw new Error('nessuna traccia audio leggibile');
  await esegui(PYTHON, [path.join(ROOT, 'pc/trascrivi.py'), wav, json, '--modello', info.durata > 240 ? 'small' : 'medium'], { timeout: 15 * 60_000 });
  const parole = JSON.parse(fs.readFileSync(json, 'utf8'));
  log(`testo: ${parole.length} parole da Whisper`);
  return parole.map((x) => x.w).join('').trim();
}

export async function foglio(foto) {
  const w = 288, h = 512, pezzi = await Promise.all(foto.map(async (f, i) => ({
    left: (i % 4) * w, top: Math.floor(i / 4) * h,
    input: await sharp(f).resize(w, h, { fit: 'contain', background: '#141416' }).composite([{ input: Buffer.from(`<svg width="64" height="48"><rect width="64" height="48" fill="#F5B041"/><text x="32" y="36" font-size="34" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#141416">${i + 1}</text></svg>`), left: 0, top: 0 }]).jpeg().toBuffer(),
  })));
  return sharp({ create: { width: w * Math.min(4, foto.length), height: h * Math.ceil(foto.length / 4), channels: 3, background: '#141416' } }).composite(pezzi).jpeg({ quality: 82 }).toBuffer();
}

/** Il fotogramma pieno → 1080×1920 col titolo (composizione «Copertina», gli stessi colori di blackden-v1) → percorso del jpg */
async function disegna(video, info, c, testi, dir) {
  const grezzo = path.join(dir, 'grezzo.png'), base = path.join(dir, 'base.png'), media = path.join(ROOT, 'public/media'), sfondo = path.join(media, 'copertina-pubblicatore.jpg'), out = path.join(dir, 'copertina.jpg');
  await ffmpeg('-ss', String(c.t), '-i', video, '-frames:v', '1', '-vf', filtroTecnico(info.colore), grezzo);
  const { width: w, height: h } = await sharp(grezzo).metadata(), v = c.m.viso;
  const taglio = cropCopertina916({ w, h }, v && { x: v[0] + v[2] / 2, y: v[1] + v[3] / 2, s: v[3] });
  await ffmpeg('-i', grezzo, '-vf', h > w ? `scale=${COPERTINA.w}:${COPERTINA.h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${COPERTINA.w}:${COPERTINA.h}` : filtroCopertina916(taglio), base);
  // sottotitoli già nel video: si sfumano sotto il titolo, solo se stanno più giù del viso
  const da = h > w ? sfumaDa(c.m) : null;
  let img = sharp(base);
  if (da !== null) {
    const y = Math.round(da * COPERTINA.h);
    const maschera = Buffer.from(`<svg width="${COPERTINA.w}" height="${COPERTINA.h}"><defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="${Math.max(0, y - 90) / COPERTINA.h}" stop-color="#fff" stop-opacity="0"/><stop offset="${y / COPERTINA.h}" stop-color="#fff" stop-opacity="1"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
    const mosso = await sharp(await sharp(base).blur(38).ensureAlpha().toBuffer()).composite([{ input: maschera, blend: 'dest-in' }]).png().toBuffer();
    img = sharp(base).composite([{ input: mosso }]);
  }
  fs.mkdirSync(media, { recursive: true });
  await img.jpeg({ quality: 95 }).toFile(sfondo);
  const props = path.join(dir, 'copertina.json');
  fs.writeFileSync(props, JSON.stringify({ sfondo: 'media/copertina-pubblicatore.jpg', testo: testi.titolo, evidenzia: [testi.oro], grafica: { coloreApertura: '#F5B041', sottotitoli: 'blocchi', coloreSottotitoli: '#F4F1EA' } }));
  try {
    await esegui('npx', ['remotion', 'still', 'src/index.ts', 'Copertina', out, `--props=${props}`, '--image-format=jpeg', '--jpeg-quality=92', ...(process.env.REMOTION_BROWSER ? [`--browser-executable=${process.env.REMOTION_BROWSER}`] : [])], { cwd: ROOT, timeout: 8 * 60_000, maxBuffer: 64 * MB });
  } finally { fs.rmSync(sfondo, { force: true }); }
  return out;
}

const drive = {
  async scrivi(p, testo) { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pv-')), 'x'); fs.writeFileSync(f, testo); await rclone('copyto', f, `${REMOTE}:${p}`); fs.rmSync(path.dirname(f), { recursive: true }); },
  leggi: (p) => rclone('cat', `${REMOTE}:${p}`).then((t) => t || null, () => null),
  togli: (p) => rclone('deletefile', `${REMOTE}:${p}`).catch(() => {}),
};

export async function prepara(dati) {
  const v = JSON.parse(dati.video), { nome, file, casa } = scheda(v), dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'pubblica-'));
  try {
    const video = path.join(dir, `video${path.extname(file).toLowerCase()}`);
    await rclone('backend', 'copyid', `${REMOTE}:`, v.id, video);
    const info = probe(video);
    if (!info.video || !(info.durata > 0)) throw new Error('questo file non è un video che si legge');
    log(`video: ${Math.round(info.durata)} s, ${info.w}×${info.h}`);
    const tempi = istanti(info.durata), foto = tempi.map((_, i) => path.join(dir, `f${String(i).padStart(2, '0')}.jpg`));
    const guarda = async () => {
      for (const [i, t] of tempi.entries()) await ffmpeg('-ss', String(t), '-i', video, '-frames:v', '1', '-vf', `${filtroTecnico(info.colore)},scale=w='min(540,iw)':h=-2`, '-q:v', '2', foto[i]).catch(() => {});
      return JSON.parse((await esegui(PYTHON, [path.join(QUI, 'copertina-candidati.py'), ...foto], { timeout: 15 * 60_000, maxBuffer: 32 * MB })).stdout.trim().split('\n').at(-1));
    };
    let sorda = false;
    const misure = await guarda(), detto = await ascolta(video, info, casa, dir).catch((e) => { sorda = true; log(`voce non trascritta: ${motivoVoce(e)}`); return ''; });
    const scelti = candidati(misure, tempi, { saltati: v.saltati || [] });
    if (!scelti.length) throw new Error('non riesco a leggere i fotogrammi di questo video');
    log(`fotogrammi: ${misure.filter(Boolean).length} guardati, ${misure.filter((m) => m?.viso).length} col volto, ${scelti.length} candidati`);
    const scritte = [...new Set(misure.flatMap((m) => m?.testi || []))];
    const jpeg = await foglio(scelti.map((x) => foto[x.i])), prompt = promptPer({ nome, detto, scritte: detto.length > 200 ? [] : scritte, durata: info.durata, quanti: scelti.length });

    let testi = null, motore = '';
    for (const m of motori({ pcAcceso: dati.pc === 'si', scelta: process.env.PUBBLICATORE_MOTORI })) {
      if (!MOTORI[m]) throw new Error(`motore sconosciuto in PUBBLICATORE_MOTORI (${Object.keys(MOTORI).join(', ')})`);
      let chiesto = prompt;
      for (let giro = 0; giro < 2; giro++) {
        const r = await MOTORI[m].chiedi(chiesto, jpeg, { drive, codice: `${dati.codice}${giro}`, log }), letta = r && leggiRisposta(r, scelti.length);
        if (!r) break;
        if (letta && (!testi || letta.errori.length < testi.errori.length)) { testi = letta; motore = m; }
        if (letta && !letta.errori.length) break;
        chiesto = `${prompt}\n\nLa tua risposta di prima non andava: ${letta ? letta.errori.join('; ') : 'non era un JSON valido'}. Riscrivila tutta corretta.${letta ? `\nPrima: ${letta.testo}` : ''}`;
      }
      if (testi && !testi.errori.length) break;
    }
    log(testi ? `testo: ${MOTORI[motore].nome}, ${testi.errori.length} regole non rispettate` : 'testo: nessuna AI ha risposto');
    // senza AI la copertina si fa lo stesso, col nome del video: il testo lo scrive Denis o si riprova
    const usati = testi || { fotogramma: 0, titolo: nome.slice(0, 34), oro: '', testo: '', youtube: nome.slice(0, 70), errori: [] }, c = scelti[usati.fotogramma] || scelti[0];
    const jpg = await disegna(video, info, c, usati, dir);

    await rclone('copyto', jpg, `${REMOTE}:${casa}/copertina-pubblicatore.jpg`);
    if (usati.testo) await drive.scrivi(`${casa}/testo-pubblicatore.txt`, `${usati.testo}\n`);
    const copertinaId = JSON.parse(await rclone('lsjson', `${REMOTE}:${casa}/copertina-pubblicatore.jpg`))[0]?.ID || '';
    const avvisi = [
      ...(testi ? [] : ['Nessuna AI ha risposto: il testo manca.']), ...usati.errori.map((e) => `Testo da guardare: ${e}`),
      ...(detto ? [] : [sorda ? 'Non sono riuscito a trascrivere la voce: il testo viene solo dalle immagini, controllalo.' : 'Non ho sentito parlato: il testo viene solo dalle immagini.']),
      ...(info.w > info.h ? ['Il video è orizzontale: su Reel e Shorts esce con le bande.'] : []),
      ...(info.byte > 300 * 1e6 ? [`Pesa ${Math.round(info.byte / 1e6)} MB: Instagram accetta fino a 300 MB.`] : []),
      ...(info.durata > 180 ? ['Dura più di 3 minuti: su YouTube non vale come Short.'] : []),
    ];
    await alBot({ tipo: 'pronto', codice: dati.codice, nome, file, casa, copertinaId, testo: usati.testo, youtube: usati.youtube, istante: c.t, motore: testi ? MOTORI[motore].nome : '', avvisi }, jpg);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function main() {
  const ing = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).inputs || {};
  try {
    if (ing.modo !== 'prepara') return await elenco();
    const { alBot: chiedi } = await import('./richiesta.mjs');
    const dati = (await chiedi({}, `?id=${ing.richiesta}`))[ing.richiesta];
    if (!dati?.video) throw new Error('la richiesta è scaduta: riscegli il video dal bot');
    await prepara({ ...dati, codice: ing.richiesta });
  } catch (e) {
    log(`fermato: ${perLog(e)}${e.path || e.cmd ? ` · ${path.basename(String(e.path || e.cmd).split(' ')[0])}` : ''}`); // solo il nome dello strumento, mai il comando
    process.exitCode = 1;
    const testo = /^Command failed/.test(e.message) ? 'uno strumento non è riuscito a leggere il video o Drive' : e.message.slice(0, 300);
    await alBot({ tipo: 'errore', modo: ing.modo, codice: ing.richiesta || '', testo }).catch(() => {});
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
