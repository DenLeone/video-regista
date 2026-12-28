// 🎙️ Voce pulita (27/11): rumore e rimbombo tolti dalla traccia della voce di ogni pezzo (media/*.voce.wav), poi −14 LUFS.
// 11/12 (motore unico): ACCESA di base in ogni montaggio; la spegne solo il brief («Voce: originale», «Voce: no», «senza
// pulizia») o lo stile (voce «originale»). «Audio pronto» / «già montato da me» la lasciano stare come sempre (regista.mjs).
// Prima scelta DeepFilterNet (Rikorose/DeepFilterNet, MIT/Apache, versione ufficiale v0.5.6 con il modello DFN3 dentro:
// gira sulla CPU più veloce del tempo reale). Se il programma non si scarica o non va, il filtro di ffmpeg (afftdn), più
// leggero: il rumore scende di qualche dB e la voce resta com'è. Mai un errore: nel peggio la voce resta quella di prima.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registra } from './telemetria.mjs';

export const DEEPFILTER_URL = 'https://github.com/Rikorose/DeepFilterNet/releases/download/v0.5.6/deep-filter-0.5.6-x86_64-unknown-linux-musl';
// riduzione al massimo di 30 dB (non 100): resta un filo di ambiente, la voce non suona «sott'acqua»
export const ARGOMENTI_DEEPFILTER = ['--compensate-delay', '--atten-lim-db', '30'];
export const FILTRO_FFMPEG = 'highpass=f=70,afftdn=nr=12:nf=-50:tn=1';
// la voce pulita esce anche allo stesso volume da una clip all'altra («voce livellata», dalla lista DA FARE di Denis).
// −14 LUFS sulla voce mono = −14 LUFS nel video, lo standard dei social: nel render il mono → stereo segue la pan law (−3 dB per
// canale), il volume non sale (4/12, prova vera su P2: con −17 il video usciva a −16,8);
// LRA 20: quasi sempre guadagno puro, la dinamica della voce resta com'è
export const LIVELLO_VOCE = 'loudnorm=I=-14:TP=-1.5:LRA=20';
export const URL_AUDIO_ISOLATION = 'https://api.elevenlabs.io/v1/audio-isolation';
export const chiedeVocePulita = (testo = '') => /\bvoce\s*:?\s*(pulit|studio)/i.test(String(testo));
// spenta solo se lo dice il brief: «Voce: originale/grezza/naturale/no», «voce non pulita», «senza pulizia (della voce)»
export const rifiutaVocePulita = (testo = '') => /\bvoce\s*:\s*(originale|grezza|naturale|no(?!\p{L}))|\bvoce\s+non\s+pulita|\bsenza\s+pulizia/iu.test(String(testo));
/** voce pulita in questo montaggio? Di base sì (11/12); no se il brief la rifiuta o lo stile dice voce «originale». */
export const vocePulitaAttiva = (testo = '', voceStile = '') => voceStile !== 'originale' && !rifiutaVocePulita(testo);
// 📻 «Voce: broadcast» (3/12, nel brief o nello stile; spenta di default): dopo la pulizia la voce da radio. Taglio sotto 80 Hz,
// corpo +2 dB a 130 Hz, rimbombo −2,5 dB a 300 Hz, presenza +2,5 dB a 4,5 kHz, de-esser morbido, compressione 3:1, poi −14 LUFS
// sulla voce mono (= −14 LUFS nel video, come la voce pulita: Style Guide 5.4, allineata il 4/12; prima −16 e 75 Hz) e picco −1,5 dB. Nessun filtro qui ritarda o allunga: la durata resta quella di prima al millisecondo (-t sulla durata vera)
export const CATENA_BROADCAST = 'highpass=f=80,equalizer=f=130:t=q:w=1:g=2,equalizer=f=300:t=q:w=1.2:g=-2.5,equalizer=f=4500:t=q:w=1:g=2.5,'
  + 'deesser=i=0.3:m=0.5:f=0.5:s=o,acompressor=threshold=-20dB:ratio=3:attack=8:release=120';
export const LIVELLO_BROADCAST = 'loudnorm=I=-14:TP=-1.5:LRA=11';
export const chiedeVoceBroadcast = (testo = '') => /\bvoce\s*:?\s*broadcast/i.test(String(testo));

let programma; // undefined = non ancora cercato, null = non disponibile
/** Il programma DeepFilterNet, scaricato una volta per giro. deps: run(cmd, args, opts), log, dir */
export function deepFilter({ run, log, dir = os.tmpdir() }) {
  if (programma !== undefined) return programma;
  programma = null;
  try {
    const file = process.env.DEEPFILTER_BIN || path.join(dir, 'deep-filter');
    if (!process.env.DEEPFILTER_BIN && !fs.existsSync(file)) {
      run('curl', ['-fsSL', '--retry', '2', '--max-time', '120', '-o', file, DEEPFILTER_URL]);
      fs.chmodSync(file, 0o755);
      log(`voce pulita: DeepFilterNet scaricato (sha256 ${crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16)}…)`);
    }
    run(file, ['--version'], { stdio: 'ignore', timeout: 30_000 });
    programma = file;
  } catch (e) { log(`voce pulita: DeepFilterNet non disponibile (${String(e.message).split('\n')[0]}), uso il filtro di ffmpeg`); }
  return programma;
}
export const azzeraDeepFilter = () => { programma = undefined; };

/** Pulisce un file della voce sul posto (una volta sola: segno «.pulita» accanto). Ritorna 'deepfilter', 'ffmpeg' o null */
export function pulisciVoce(file, { run, log, dir = os.tmpdir(), broadcast = false }) {
  const segno = `${file}.pulita`;
  if (!fs.existsSync(file) || fs.existsSync(segno)) return null;
  const tmp = file.replace(/\.wav$/i, '') + '.pulita-tmp.wav';
  const finisci = (come) => { fs.renameSync(tmp, file); fs.writeFileSync(segno, come); log(`voce pulita (${come}): ${path.basename(file)}`); return come; };
  const df = deepFilter({ run, log, dir });
  const radio = broadcast ? `,${CATENA_BROADCAST}` : '';
  if (df) {
    const fuori = fs.mkdtempSync(path.join(dir, 'voce-pulita-'));
    try {
      run(df, [...ARGOMENTI_DEEPFILTER, '-o', fuori, file], { timeout: 10 * 60_000 });
      const pulito = path.join(fuori, path.basename(file));
      // la durata resta quella di prima (il ritardo compensato toglie qualche ms): la voce resta a tempo con le labbra
      const durata = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).trim());
      if (!(durata > 0) || !fs.existsSync(pulito)) throw new Error('nessun file pulito');
      // prima si riallunga (dopo loudnorm apad non allunga più), poi si livella
      livella(run, pulito, tmp, `apad=whole_dur=${durata}${radio}`, durata, broadcast);
      return finisci('deepfilter');
    } catch (e) { fs.rmSync(tmp, { force: true }); log(`voce pulita: DeepFilterNet non riuscito su ${path.basename(file)} (${String(e.message).split('\n')[0]}), uso ffmpeg`); }
    finally { fs.rmSync(fuori, { recursive: true, force: true }); }
  }
  try {
    const durata = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).trim());
    livella(run, file, tmp, `${FILTRO_FFMPEG}${radio}`, durata > 0 ? durata : 0, broadcast);
    return finisci('ffmpeg');
  } catch (e) { fs.rmSync(tmp, { force: true }); log(`voce pulita non riuscita su ${path.basename(file)}: ${String(e.message).split('\n')[0]}`); return null; }
}

// ✂️ A ElevenLabs vanno solo i tratti montati (22/12): prima partiva la traccia intera di ogni sorgente, in MP3. Adesso i pezzi che si
// sentono nel video, con MARGINE_TRATTO secondi d'aria per parte, uno dietro l'altro in un solo FLAC (senza perdite); quello che torna si
// rimette al campione da cui era partito. Il file resta lungo come prima e i tempi delle clip (`audio.start`) non cambiano. Fuori dai tratti
// resta la voce di prima: nel video non si sente mai.
export const SR_VOCE = 48000;
export const MARGINE_TRATTO = 0.5; // s: dà il contesto alla pulizia e tiene giunte e dissolvenze lontane da quello che si sente
const GIUNTA = 0.02; // s di dissolvenza ai bordi di ogni tratto, tutta dentro il margine
const RITARDO_MAX = 0.12; // s: quanto può spostarsi l'audio in un giro di codifica (la testa dell'MP3 è 25–50 ms)
export const LIMITI_ISOLATION = { secondi: 3600, byte: 500 * 1024 * 1024 }; // documentazione ElevenLabs, «Voice isolator»: 1 ora e 500 MB (FLAC e WAV accettati)

/** I tratti (in campioni) del file della voce che si sentono nel montaggio: [[da, a], …] in ordine, uniti se si toccano. */
export function trattiVoce(clips, file, campioni, margine = MARGINE_TRATTO) {
  const usati = (clips || []).filter((c) => c.audio?.file === file && c.end > c.start)
    .map((c) => [Math.max(0, Math.floor((c.audio.start - margine) * SR_VOCE)), Math.min(campioni, Math.ceil((c.audio.start + c.end - c.start + margine) * SR_VOCE))])
    .filter(([da, a]) => a > da).sort((x, y) => x[0] - y[0]);
  const uniti = [];
  for (const [da, a] of usati) {
    const u = uniti.at(-1);
    if (u && da <= u[1]) u[1] = Math.max(u[1], a); else uniti.push([da, a]);
  }
  return uniti;
}
export const lunghi = (tratti) => tratti.reduce((t, [da, a]) => t + a - da, 0);

/** I tratti uno dietro l'altro; ai bordi interni una dissolvenza breve, così la giunta non fa clic */
export function compatta(pcm, tratti) {
  const out = new Int16Array(lunghi(tratti)), g = Math.round(GIUNTA * SR_VOCE);
  let k = 0;
  tratti.forEach(([da, a], i) => {
    const n = a - da;
    for (let j = 0; j < n; j++) {
      const f = Math.min(1, i ? (j + 1) / g : 1, i < tratti.length - 1 ? (n - j) / g : 1);
      out[k + j] = Math.round(pcm[da + j] * f);
    }
    k += n;
  });
  return out;
}

/** Rimette i tratti puliti nella traccia di partenza, ognuno al suo campione, con la dissolvenza ai bordi. Stessa lunghezza */
export function rimetti(pcm, puliti, tratti) {
  const out = Int16Array.from(pcm), g = Math.round(GIUNTA * SR_VOCE);
  let k = 0;
  for (const [da, a] of tratti) {
    const n = a - da;
    for (let j = 0; j < n; j++) {
      // i primi `g` campioni restano com'erano (lì `compatta` ha già sfumato la giunta), poi si passa alla voce pulita in altri `g`
      const f = Math.max(0, Math.min(1, da > 0 ? (j - g) / g : 1, a < pcm.length ? (n - 1 - j - g) / g : 1));
      out[da + j] = Math.round(pcm[da + j] * (1 - f) + (puliti[k + j] ?? 0) * f);
    }
    k += n;
  }
  return out;
}

/** Di quanti campioni `b` è in ritardo su `a` (stessa voce, passata da un codec): il massimo della correlazione, 0 se non si somigliano */
export function ritardo(a, b, max = Math.round(RITARDO_MAX * SR_VOCE)) {
  const PASSO = 6;
  const giu = (x) => { const o = new Float32Array(Math.floor(x.length / PASSO)); for (let i = 0; i < o.length; i++) { let s = 0; for (let j = 0; j < PASSO; j++) s += x[i * PASSO + j]; o[i] = s; } return o; };
  // la finestra di 3 s dove la voce è più forte, prima a 8 kHz su tutti gli spostamenti, poi al campione attorno al migliore
  const cerca = (x, y, da, n, dal, al) => {
    let meglio = { c: -Infinity, r: 0 };
    let xx = 0;
    for (let i = da; i < da + n; i++) xx += x[i] * x[i];
    for (let r = dal; r <= al; r++) {
      let xy = 0, yy = 0;
      for (let i = da; i < da + n; i++) { const v = y[i + r] || 0; xy += x[i] * v; yy += v * v; }
      const c = xx && yy ? xy / Math.sqrt(xx * yy) - Math.abs(r) * 1e-7 : -Infinity;
      if (c > meglio.c) meglio = { c, r };
    }
    return meglio;
  };
  const A = giu(a), B = giu(b), n = Math.min(A.length, (3 * SR_VOCE) / PASSO);
  if (n < 800) return 0;
  let da = 0, forte = -1;
  for (let i = 0; i + n <= A.length; i += Math.max(1, n >> 2)) { let e = 0; for (let j = i; j < i + n; j++) e += A[j] * A[j]; if (e > forte) { forte = e; da = i; } }
  const lim = Math.ceil(max / PASSO), grosso = cerca(A, B, da, n, -lim, lim);
  if (!(grosso.c >= 0.5)) return 0;
  return cerca(a, b, da * PASSO, n * PASSO, grosso.r * PASSO - PASSO, grosso.r * PASSO + PASSO).r;
}

/** La traccia come campioni mono a 48 kHz (qualunque formato in ingresso) e viceversa: `run` è quello del Regista (solo testo) */
export function leggiPcm(run, file) {
  const tmp = `${file}.s16-${process.pid}`;
  try {
    run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', String(SR_VOCE), '-f', 's16le', tmp]);
    const b = fs.readFileSync(tmp);
    return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~1)));
  } finally { fs.rmSync(tmp, { force: true }); }
}
export function scriviPcm(run, pcm, file, codec = 'pcm_s16le') {
  const tmp = `${file}.s16-${process.pid}`;
  try {
    fs.writeFileSync(tmp, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
    run('ffmpeg', ['-y', '-v', 'error', '-f', 's16le', '-ar', String(SR_VOCE), '-ac', '1', '-i', tmp, '-c:a', codec, file]);
  } finally { fs.rmSync(tmp, { force: true }); }
}

/** Pulizia studio async: prima ElevenLabs Audio Isolation (se ELEVENLABS_API_KEY c'è), poi ripiego automatico su DeepFilterNet → ffmpeg.
 *  `clips` = le clip del piano INTERO (anche quelle di altre macchine: stesso volume dappertutto); senza, la traccia tutta. */
export async function pulisciVoceAsync(file, { run, log, dir = os.tmpdir(), broadcast = false, clips = null, chiave = process.env.ELEVENLABS_API_KEY, fetch: chiama = globalThis.fetch, url = URL_AUDIO_ISOLATION }) {
  const segno = `${file}.pulita`;
  if (!fs.existsSync(file) || fs.existsSync(segno)) return null;
  if (chiave) {
    const tmp = file.replace(/\.wav$/i, '') + '.pulita-tmp.wav';
    const fuori = fs.mkdtempSync(path.join(dir, 'voce-11labs-'));
    try {
      const pcm = leggiPcm(run, file);
      if (!pcm.length) throw new Error('durata non leggibile');
      const usati = clips ? trattiVoce(clips, path.basename(file), pcm.length) : [];
      const tratti = usati.length ? usati : [[0, pcm.length]];
      const grezzo = compatta(pcm, tratti), durata = grezzo.length / SR_VOCE;
      const flac = path.join(fuori, 'voce.flac'), risposta = path.join(fuori, 'risposta'), livellata = path.join(fuori, 'livellata.wav');
      scriviPcm(run, grezzo, flac, 'flac');
      if (durata > LIMITI_ISOLATION.secondi || fs.statSync(flac).size > LIMITI_ISOLATION.byte) throw new Error('oltre i limiti di Audio Isolation');
      const form = new FormData();
      form.append('audio', new Blob([fs.readFileSync(flac)], { type: 'audio/flac' }), 'voce.flac');
      const t = Date.now();
      const r = await chiama(url, {
        method: 'POST',
        headers: { 'xi-api-key': chiave },
        body: form,
        signal: AbortSignal.timeout(120_000),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      registra({ fase: 'voce pulita', servizio: 'elevenlabs', modello: 'audio-isolation', ms: Date.now() - t, secondi: durata });
      if (buf.length < 512) throw new Error('audio vuoto');
      fs.writeFileSync(risposta, buf);
      // la risposta è un MP3: la testa del codec può spostare la voce di qualche decina di ms. Si misura e si rimette a posto
      const pulito = leggiPcm(run, risposta), rit = ritardo(grezzo, pulito);
      const allineato = Int16Array.from({ length: grezzo.length }, (_, i) => pulito[i + rit] ?? 0);
      const wav = path.join(fuori, 'pulita.wav');
      scriviPcm(run, allineato, wav);
      livella(run, wav, livellata, `apad=whole_dur=${durata}${broadcast ? `,${CATENA_BROADCAST}` : ''}`, durata, broadcast);
      scriviPcm(run, rimetti(pcm, leggiPcm(run, livellata), tratti), tmp);
      fs.renameSync(tmp, file);
      fs.writeFileSync(segno, 'elevenlabs');
      log(`voce pulita (elevenlabs): ${path.basename(file)}, inviati ${durata.toFixed(1)} s su ${(pcm.length / SR_VOCE).toFixed(1)} (${tratti.length} tratti${rit ? `, riallineata di ${(rit / SR_VOCE * 1000).toFixed(1)} ms` : ''})`);
      return 'elevenlabs';
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      log(`voce pulita: ElevenLabs non riuscito su ${path.basename(file)} (${String(e.message || e).split('\n')[0]}), ripiego locale`);
    } finally {
      fs.rmSync(fuori, { recursive: true, force: true });
    }
  }
  return pulisciVoce(file, { run, log, dir, broadcast });
}

// 🎙️ Una pulizia sola per giro (22/12, come il brano ElevenLabs dal 10/12): con il render su più macchine ognuna mandava la stessa voce
// (9 volte in 34 giri su 39). La prima macchina la pulisce prima del «via» e lascia i tratti puliti nella cache del giro su Drive; pezzi e
// chi riunisce li rimettono nella loro copia. Se il pacco manca, è di un altro giro o non copre il piano, ognuno fa da sé come prima.
export const PACCO_VOCE = 'voce-giro.json';
export const flacVoce = (i) => `voce-giro-${i}.flac`;

/** Prima macchina, dopo la pulizia: scrive in `dir` il pacco (json + un FLAC per voce). Ridà i nomi dei file da caricare */
export function impaccaVoci({ file, media, dir, giro, clips, broadcast = false, run }) {
  const voci = {}, nomi = [];
  file.forEach((f, i) => {
    const p = path.join(media, f);
    if (!fs.existsSync(`${p}.pulita`)) return;
    const pcm = leggiPcm(run, p), tratti = trattiVoce(clips, f, pcm.length);
    if (!tratti.length) return;
    scriviPcm(run, compatta(pcm, tratti), path.join(dir, flacVoce(i)), 'flac');
    voci[f] = { flac: flacVoce(i), come: fs.readFileSync(`${p}.pulita`, 'utf8'), campioni: pcm.length, tratti };
    nomi.push(flacVoce(i));
  });
  if (!nomi.length) return [];
  fs.writeFileSync(path.join(dir, PACCO_VOCE), JSON.stringify({ giro, broadcast, voci }));
  return [...nomi, PACCO_VOCE]; // il json per ultimo: se c'è, ci sono anche i FLAC
}

/** Le altre macchine: la voce già pulita del giro al posto della propria. Ridà come è stata pulita, o null (allora si pulisce qui) */
export function voceDelGiro(file, { cartella, giro, clips, broadcast = false, run, log }) {
  try {
    if (!fs.existsSync(file) || fs.existsSync(`${file}.pulita`)) return null;
    const nome = path.basename(file), pacco = JSON.parse(fs.readFileSync(path.join(cartella, PACCO_VOCE), 'utf8')), v = pacco.voci?.[nome];
    if (pacco.giro !== giro || Boolean(pacco.broadcast) !== Boolean(broadcast) || !v) return null;
    const pcm = leggiPcm(run, file);
    // il piano può essere cambiato di un soffio dopo il «via» (gancio, chiusura): quello che si sente deve stare dentro i tratti puliti
    const aria = 2 * GIUNTA;
    const coperto = trattiVoce(clips, nome, pcm.length, aria).every(([da, a]) => v.tratti.some(([x, y]) => da >= x && a <= y));
    const puliti = pcm.length === v.campioni && coperto ? leggiPcm(run, path.join(cartella, v.flac)) : null;
    if (!puliti || puliti.length !== lunghi(v.tratti)) { log(`voce del giro non adatta (${pcm.length === v.campioni ? 'tratti' : 'traccia'} diversi): la pulisco qui`); return null; }
    const tmp = file.replace(/\.wav$/i, '') + '.pulita-tmp.wav';
    scriviPcm(run, rimetti(pcm, puliti, v.tratti), tmp);
    fs.renameSync(tmp, file);
    fs.writeFileSync(`${file}.pulita`, v.come);
    log(`voce pulita (${v.come}) dal giro: ${nome}`);
    return v.come;
  } catch (e) {
    if (e.code !== 'ENOENT') log(`voce del giro non letta: ${String(e.message).split('\n')[0]}`);
    return null;
  }
}

// livello in due passaggi (misura, poi guadagno lineare): preciso anche sulle clip corte e senza «pompare» la voce.
// Se la misura non riesce (o è silenzio) resta solo la catena «prima»
function livella(run, da, a, prima, durata = 0, broadcast = false) {
  const LIVELLO = broadcast ? LIVELLO_BROADCAST : LIVELLO_VOCE;
  // in mono PRIMA di misurare: misurato in stereo e poi passato a mono, il volume scenderebbe di 3 dB
  prima = `${prima},aformat=channel_layouts=mono`;
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', da, '-af', `${prima},${LIVELLO}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8', timeout: 10 * 60_000 });
  let m = null;
  try { m = JSON.parse(/\{[^{}]*"input_i"[^{}]*\}/s.exec(r.stderr || '')?.[0] || ''); } catch { /* misura non riuscita */ }
  const ok = m && Number(m.input_i) > -70 && [m.input_tp, m.input_lra, m.input_thresh, m.target_offset].every((x) => Number.isFinite(Number(x)));
  const livello = ok ? `,${LIVELLO}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true` : '';
  run('ffmpeg', ['-y', '-v', 'error', '-i', da, '-af', `${prima}${livello}`, ...(durata ? ['-t', String(durata)] : []), '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', a]);
}

// 🔊 il volume del video finito (LUFS integrati e picco): solo misurato, mai cambiato. Va in NOTE.txt e nel log (solo numeri)
export function volumeFinale(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { encoding: 'utf8', timeout: 120_000 });
  try {
    const j = JSON.parse(/\{[^{}]*"input_i"[^{}]*\}/s.exec(r.stderr || '')?.[0] || '');
    const lufs = Number(j.input_i), picco = Number(j.input_tp);
    return Number.isFinite(lufs) && lufs > -70 ? { lufs: Math.round(lufs * 10) / 10, picco: Math.round(picco * 10) / 10 } : null;
  } catch { return null; }
}
