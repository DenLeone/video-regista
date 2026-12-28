// 🔊 SFX da ElevenLabs (Sound Effects, 7/12): un micro-effetto per l'ingresso di una grafica 3D, da una descrizione in
// inglese scritta da Gemini (`sfx_prompt` dei momenti di Ultron). Durata 1,5–2,5 s. Cache su disco (.cache/sfx/<hash>.mp3):
// lo stesso prompt con la stessa durata non si rigenera e non consuma crediti. Senza ELEVENLABS_API_KEY, o se l'API non
// risponde, ritorna null: il montaggio non si ferma mai (chi chiama tiene il suono della scena o niente).
// Repo pubblico: nei log solo codici, mai i prompt.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registra } from './telemetria.mjs';

export const CACHE_SFX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'sfx');
export const URL_SFX = 'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128';
export const URL_STT = 'https://api.elevenlabs.io/v1/speech-to-text';

const LINGUA_ISO3 = { it: 'ita', en: 'eng', es: 'spa', fr: 'fra', de: 'deu' };

/** Trascrizione di riserva con ElevenLabs Scribe v2 (tempi parola { w, s, e }). Null se manca la chiave. */
export async function trascriviElevenLabs(mp3Path, { lingua = 'it', chiave = process.env.ELEVENLABS_API_KEY, fetch: chiama = globalThis.fetch, url = URL_STT } = {}) {
  if (!chiave || !mp3Path || !fs.existsSync(mp3Path)) return null;
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(mp3Path)], { type: 'audio/mpeg' }), path.basename(mp3Path));
  form.append('model_id', 'scribe_v2');
  form.append('timestamps_granularity', 'word');
  form.append('diarize', 'false');
  if (lingua) form.append('language_code', LINGUA_ISO3[String(lingua).toLowerCase()] || String(lingua));
  const t = Date.now();
  const r = await chiama(url, {
    method: 'POST',
    headers: { 'xi-api-key': chiave },
    body: form,
    signal: AbortSignal.timeout(120_000),
  });
  if (!r.ok) throw new Error(`ElevenLabs STT HTTP ${r.status}`);
  const j = await r.json();
  registra({ fase: 'trascrizione', servizio: 'elevenlabs', modello: 'scribe_v2', ms: Date.now() - t, secondi: Number(j.audio_duration_secs || (j.words || []).at(-1)?.end) || 0 });
  return (j.words || [])
    .filter((w) => (!w.type || w.type === 'word') && String(w.text || '').trim())
    .map((w) => ({
      w: String(w.text).trim(),
      s: +Number(w.start || 0).toFixed(2),
      e: +Number(w.end || 0).toFixed(2),
    }));
}

export const durataSfx = (d) => +Math.min(2.5, Math.max(1.5, Number(d) || 2)).toFixed(2);
export const chiaveSfx = (prompt, durata) => crypto.createHash('sha256').update(`${String(prompt).trim().toLowerCase()}|${durataSfx(durata)}`).digest('hex').slice(0, 32);

/** { file, da: 'cache' | 'api' } oppure null (niente chiave, API giù, risposta vuota) */
export async function generaSfx({ prompt, durata = 2, cartella = CACHE_SFX, chiave = process.env.ELEVENLABS_API_KEY, fetch: chiama = globalThis.fetch, log = () => {} }) {
  const testo = String(prompt || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!testo) return null;
  const d = durataSfx(durata);
  const file = path.join(cartella, `${chiaveSfx(testo, d)}.mp3`);
  try { if (fs.statSync(file).size > 0) return { file, da: 'cache' }; } catch { /* non in cache */ }
  if (!chiave) return null;
  try {
    const r = await chiama(URL_SFX, {
      method: 'POST',
      headers: { 'xi-api-key': chiave, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text: testo, duration_seconds: d, prompt_influence: 0.4 }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) { log(`SFX ElevenLabs: risposta ${r.status}, niente effetto`); return null; }
    const audio = Buffer.from(await r.arrayBuffer());
    registra({ fase: 'sfx', servizio: 'elevenlabs', modello: 'sound-generation', secondi: d });
    if (audio.length < 512) { log('SFX ElevenLabs: audio vuoto, niente effetto'); return null; }
    fs.mkdirSync(cartella, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, audio);
    fs.renameSync(`${file}.tmp`, file);
    return { file, da: 'api' };
  } catch (e) {
    log(`SFX ElevenLabs non raggiunto (${e.name || 'errore'}), niente effetto`);
    return null;
  }
}

// 🎵 Musica da ElevenLabs (Music, 9/12): un brano strumentale su misura del video, da una descrizione in inglese scritta da
// Gemini (`musica_prompt` della regia). Si usa solo con «Musica: ElevenLabs» nel brief. Cache su disco come gli SFX.
export const URL_MUSICA = 'https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128';
export const CACHE_MUSICA = path.join(path.dirname(CACHE_SFX), 'musica');
export const durataMusica = (d) => Math.round(Math.min(300, Math.max(10, Number(d) || 60)));
export const chiaveMusica = (prompt, durata) => crypto.createHash('sha256').update(`musica|${String(prompt).trim().toLowerCase()}|${durataMusica(durata)}`).digest('hex').slice(0, 32);

// 🎵 un brano solo per giro (10/12, prova Rick): con il render su 8 macchine ognuna chiamava ElevenLabs
// (3 su 8 «HTTP 429», crediti pagati 9 volte). La prima macchina lo genera e lo mette nella cache del giro su
// Drive con questo nome; pezzi e chi riunisce lo trovano lì. Il nome dipende solo dalla descrizione: la durata
// del piano cambia di poco dopo la regia (gancio, chiusura) e un brano 1–2 s più lungo va bene uguale.
export const fileMusicaGiro = (prompt) => `musica-elevenlabs-${crypto.createHash('sha256').update(String(prompt).replace(/\s+/g, ' ').trim().toLowerCase()).digest('hex').slice(0, 16)}.mp3`;
/** brano del giro se c'è; se no lo genera, tranne su una macchina dei pezzi (mai l'API da lì) */
export async function musicaDelGiro({ prompt, cacheGiro, pezzo = false, ...opzioni }) {
  const condivisa = cacheGiro ? path.join(cacheGiro, fileMusicaGiro(prompt)) : null;
  try { if (condivisa && fs.statSync(condivisa).size >= 4096) return { file: condivisa, da: 'giro' }; } catch { /* non c'è */ }
  if (pezzo) return { file: null, errore: 'brano del giro non trovato' };
  return generaMusica({ prompt, ...opzioni });
}

/** { file, da: 'cache' | 'api' } oppure { file: null, errore } (niente chiave, API giù, risposta vuota) */
export async function generaMusica({ prompt, durata = 60, cartella = CACHE_MUSICA, chiave = process.env.ELEVENLABS_API_KEY, fetch: chiama = globalThis.fetch }) {
  const testo = String(prompt || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
  if (!testo) return { file: null, errore: 'manca la descrizione' };
  const d = durataMusica(durata);
  const file = path.join(cartella, `${chiaveMusica(testo, d)}.mp3`);
  try { if (fs.statSync(file).size > 0) return { file, da: 'cache' }; } catch { /* non in cache */ }
  if (!chiave) return { file: null, errore: 'manca ELEVENLABS_API_KEY' };
  try {
    const r = await chiama(URL_MUSICA, {
      method: 'POST',
      headers: { 'xi-api-key': chiave, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ prompt: testo, music_length_ms: d * 1000, force_instrumental: true }),
      signal: AbortSignal.timeout(300_000),
    });
    if (!r.ok) return { file: null, errore: `HTTP ${r.status}` };
    const audio = Buffer.from(await r.arrayBuffer());
    registra({ fase: 'musica', servizio: 'elevenlabs', modello: 'music', secondi: d });
    if (audio.length < 4096) return { file: null, errore: 'audio vuoto' };
    fs.mkdirSync(cartella, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, audio);
    fs.renameSync(`${file}.tmp`, file);
    return { file, da: 'api' };
  } catch (e) {
    return { file: null, errore: `non raggiunto (${e.name || 'errore'})` };
  }
}
