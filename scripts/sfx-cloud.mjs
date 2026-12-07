// 🔊 SFX da ElevenLabs (Sound Effects, 7/12): un micro-effetto per l'ingresso di una grafica 3D, da una descrizione in
// inglese scritta da Gemini (`sfx_prompt` dei momenti di Ultron). Durata 1,5–2,5 s. Cache su disco (.cache/sfx/<hash>.mp3):
// lo stesso prompt con la stessa durata non si rigenera e non consuma crediti. Senza ELEVENLABS_API_KEY, o se l'API non
// risponde, ritorna null: il montaggio non si ferma mai (chi chiama tiene il suono della scena o niente).
// Repo pubblico: nei log solo codici, mai i prompt.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CACHE_SFX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'sfx');
export const URL_SFX = 'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128';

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
