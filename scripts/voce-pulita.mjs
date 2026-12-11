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

/** Pulizia studio async: prima ElevenLabs Audio Isolation (se ELEVENLABS_API_KEY c'è), poi ripiego automatico su DeepFilterNet → ffmpeg. */
export async function pulisciVoceAsync(file, { run, log, dir = os.tmpdir(), broadcast = false, chiave = process.env.ELEVENLABS_API_KEY, fetch: chiama = globalThis.fetch, url = URL_AUDIO_ISOLATION }) {
  const segno = `${file}.pulita`;
  if (!fs.existsSync(file) || fs.existsSync(segno)) return null;
  if (chiave) {
    const tmp = file.replace(/\.wav$/i, '') + '.pulita-tmp.wav';
    const fuori = fs.mkdtempSync(path.join(dir, 'voce-11labs-'));
    try {
      const mp3In = path.join(fuori, 'in.mp3');
      const mp3Out = path.join(fuori, 'out.mp3');
      const durata = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).trim());
      if (!(durata > 0)) throw new Error('durata non leggibile');
      run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-ac', '1', '-ar', '48000', '-c:a', 'libmp3lame', '-b:a', '192k', mp3In]);
      const form = new FormData();
      form.append('audio', new Blob([fs.readFileSync(mp3In)], { type: 'audio/mpeg' }), 'voce.mp3');
      const r = await chiama(url, {
        method: 'POST',
        headers: { 'xi-api-key': chiave },
        body: form,
        signal: AbortSignal.timeout(120_000),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 512) throw new Error('audio vuoto');
      fs.writeFileSync(mp3Out, buf);
      const radio = broadcast ? `,${CATENA_BROADCAST}` : '';
      livella(run, mp3Out, tmp, `apad=whole_dur=${durata}${radio}`, durata, broadcast);
      fs.renameSync(tmp, file);
      fs.writeFileSync(segno, 'elevenlabs');
      log(`voce pulita (elevenlabs): ${path.basename(file)}`);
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
