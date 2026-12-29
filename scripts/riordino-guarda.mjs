// 👀 Sorter del girato (29/12): guarda un file e chiede all'AI cosa c'è dentro. Lo usano il giro nel cloud (riordino-lotti.mjs) e il PC (pc/sorter.mjs).
// Di un video si leggono solo 4–6 fotogrammi e tre pezzi di audio da 8 s, saltando ai punti giusti: il file intero non si scarica.
// L'audio non va mai a un'AI: quanta voce c'è lo misura Silero qui sulla macchina (scripts/voce-clip.py).
// Il motore si cambia con RIORDINO_MOTORE:
//   nvidia         chiave gratuita, SOLO prove: al massimo 30 file, niente nomi di file, e mai un'immagine con un volto
//   ollama         gemma4 sul PC di Denis: gratis, niente esce di casa (il cloud prepara la coda, pc/sorter.mjs la svolge)
//   gemini-gratis  chiave gratuita di Gemini: limiti al giorno, condivisi con Editoriale e Reel
//   gemini         A PAGAMENTO: parte solo con RIORDINO_A_PAGAMENTO=si, e si ferma a MAX_SPESA_USD
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { costo, FORMATO, foglioVideo, leggiRisposta, MOTORI as BASE, PROMPT, riduciFoto } from './indicizza-media.mjs';
import { leggiVerdetto, SCENE, SOGGETTI } from './riordino-struttura.mjs';

const esegui = promisify(execFile), QUI = path.dirname(fileURLToPath(import.meta.url));
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const YUNET = process.env.VISO_MODELLO || path.join(QUI, '..', 'pc/rotolo/modelli/face_detection_yunet_2023mar.onnx');
export const PROMPT_ID = 'sorter-1'; // cambia il prompt = cambia qui: i file già guardati si riguardano solo se il lotto li richiede
export const LATO = 1536;

// la stessa scheda del catalogo media, più quello che serve a scegliere la cartella
export const PROMPT_SORTER = `${PROMPT.trim()}

Aggiungi a ogni oggetto anche questi campi, che servono a mettere il file nella cartella giusta:
 "marca": "<marca del prodotto protagonista, solo se la riconosci davvero; se no \"\">",
 "modello": "<modello preciso del prodotto protagonista, scritto come lo scrive il produttore; se vedi solo che tipo di oggetto è, \"\">",
 "letto": <true solo se marca o modello si LEGGONO nell'immagine (scritta sul prodotto, scatola, schermo)>,
 "scena": "<una tra: ${Object.keys(SCENE).join(', ')}> — dettaglio = primo piano del prodotto fermo o girato in mano; uso = qualcuno lo usa; unboxing = scatola, apertura, accessori; schermata = schermo di app o computer a tutto campo",
 "ambiente": "<se non c'è un prodotto protagonista, una tra: ${Object.keys(SOGGETTI).join(', ')}; citta = strade, monumenti, viaggi; casa = interni, scrivania, studio>",
 "persona_parla": <true se una persona guarda in camera e sembra che stia parlando>,
 "sicurezza": <da 0 a 1: quanto scommetteresti che marca e modello (o, senza prodotto, l'ambiente) siano giusti>,
 "motivo": "<cosa hai visto che ti fa decidere, massimo 12 parole>"
Un prodotto protagonista occupa la scena o è quello di cui si parla: una tastiera qualunque sullo sfondo non lo è. Se due prodotti sono protagonisti insieme, marca e modello vuoti. Non tirare a indovinare il modello: meglio "" con sicurezza alta che un modello sbagliato.`;
const formato = structuredClone(FORMATO);
Object.assign(formato.items.properties, { marca: { type: 'string' }, modello: { type: 'string' }, letto: { type: 'boolean' }, scena: { type: 'string', enum: Object.keys(SCENE) }, ambiente: { type: 'string', enum: Object.keys(SOGGETTI) },
  persona_parla: { type: 'boolean' }, sicurezza: { type: 'number' }, motivo: { type: 'string' } });
formato.items.required = [...formato.items.required, 'marca', 'modello', 'letto', 'scena', 'ambiente', 'persona_parla', 'sicurezza', 'motivo'];

const fermo = (motivo) => Object.assign(new Error(motivo), { fermo: true });
async function gemini(chiave, modello, elementi) {
  const r = await fetch(`${process.env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta'}/models/${modello}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chiave },
    body: JSON.stringify(BASE.gemini.corpo(elementi, { prompt: PROMPT_SORTER })), signal: AbortSignal.timeout(90_000) });
  if ([402, 429].includes(r.status)) throw fermo('ha finito le richieste o il credito');
  if (!r.ok) throw new Error(`l'AI non risponde (HTTP ${r.status})`);
  const j = await r.json(), u = j.usageMetadata || {};
  return { testo: (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join(''), input: u.promptTokenCount || 0, output: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) };
}
/** Ogni motore: `chiedi(modello, elementi)` → { testo, input, output }. Uno nuovo = una voce qui. */
export const MOTORI = {
  nvidia: {
    chiave: 'NVIDIA_API_KEY', modello: () => 'nvidia-nim', massimo: 30, soloCartella: true, senzaVolti: true,
    async chiedi(_, elementi) {
      const { chiamaNvidiaNim } = await import('./lib/nvidia-nim.mjs');
      // allowGeminiFallback: false = se NVIDIA non risponde ci si ferma, senza passare a Gemini (a pagamento)
      const r = await chiamaNvidiaNim({ role: 'vision', userPrompt: PROMPT_SORTER, images: elementi.map((e) => `data:image/jpeg;base64,${e.jpeg.toString('base64')}`), parseJson: true, responseFormatJson: false, allowGeminiFallback: false });
      const voci = Array.isArray(r.json) ? r.json : Array.isArray(r.json?.elementi) ? r.json.elementi : [r.json];
      return { testo: JSON.stringify(voci.map((x) => ({ ...x, n: 1 }))), modello: r.model };
    },
  },
  ollama: { suPc: true, modello: () => process.env.MODELLO || BASE.ollama.modello, chiedi: (modello, elementi) => BASE.ollama.chiedi(modello, elementi, { prompt: PROMPT_SORTER, formato }) },
  'gemini-gratis': { chiave: 'GEMINI_API_KEY_GRATIS', modello: () => process.env.MODELLO || BASE.gemini.modello, chiedi: (modello, elementi) => gemini(process.env.GEMINI_API_KEY_GRATIS, modello, elementi) },
  gemini: { chiave: 'GEMINI_API_KEY', aPagamento: true, modello: () => BASE.gemini.modello /* fisso: il tetto di spesa è calcolato sul suo prezzo */, chiedi: (modello, elementi) => gemini(process.env.GEMINI_API_KEY, modello, elementi) },
};

/** Il motore scelto, coi permessi controllati prima di ogni richiesta. */
export function scegliMotore(env = process.env) {
  const nome = env.RIORDINO_MOTORE || 'nvidia', m = Object.hasOwn(MOTORI, nome) ? MOTORI[nome] : null;
  if (!m) throw new Error(`RIORDINO_MOTORE può essere ${Object.keys(MOTORI).join(', ')}`);
  if (m.aPagamento && env.RIORDINO_A_PAGAMENTO !== 'si') throw new Error('questo motore è a pagamento e non hai dato l\'ok (RIORDINO_A_PAGAMENTO)');
  const spesa = m.aPagamento ? Number(env.MAX_SPESA_USD || 1) : Infinity;
  if (!(spesa > 0)) throw new Error('MAX_SPESA_USD deve essere un numero sopra lo zero');
  if (m.chiave && !env[m.chiave]) throw new Error(`manca la chiave ${m.chiave}`);
  return { nome, ...m, modello: m.modello(), spesa };
}

/** Quanto si parla in un video: tre pezzi da 8 s. undefined = non si riesce a misurare (il file diventa un caso incerto). */
export async function misuraVoce(fonte, durata, dir) {
  const punti = durata <= 10 ? [0] : [0.15, 0.5, 0.8].map((q) => Math.min(durata * q, durata - 8)), wav = [];
  try {
    for (const [i, t] of punti.entries()) {
      const f = path.join(dir, `v${i}.wav`);
      await esegui('ffmpeg', ['-y', '-v', 'error', '-ss', t.toFixed(2), '-i', fonte, '-t', '8', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', f], { timeout: 60_000 });
      wav.push(f);
    }
    const q = JSON.parse((await esegui(PYTHON, [path.join(QUI, 'voce-clip.py'), ...wav], { timeout: 120_000 })).stdout);
    return typeof q === 'number' ? q : undefined;
  } catch { return undefined; }
}

/** C'è un volto? Senza il modello o con un errore si dà per buono il sì: nel dubbio l'immagine non parte. */
export async function haVolti(jpeg, dir) {
  if (!fs.existsSync(YUNET)) return true;
  const f = path.join(dir, 'volto.jpg'); fs.writeFileSync(f, jpeg);
  try { const r = JSON.parse((await esegui(PYTHON, [path.join(QUI, 'viso-foto.py'), f], { timeout: 60_000 })).stdout); return !Array.isArray(r) || r[0] !== null; } catch { return true; }
}

/** f = { tipo, path, fonte } (fonte = file o indirizzo http) → { v, voce, scheda, misure, mini, motore, modello, input, output } oppure { perche } */
export async function guarda(f, { motore, dir }) {
  const mia = fs.mkdtempSync(path.join(dir, 'g-'));
  try {
    let e;
    if (f.tipo === 'immagine') {
      let file = f.fonte;
      if (/^http/.test(file)) { const r = await fetch(file, { signal: AbortSignal.timeout(120_000) }); if (!r.ok) throw new Error('foto non letta'); file = path.join(mia, 'foto'); fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); }
      e = await riduciFoto(file);
    } else e = await foglioVideo(f.fonte, mia, { timeout: 120_000, lato: LATO });
    const mini = (await sharp(e.jpeg).resize(260, 260, { fit: 'inside' }).jpeg({ quality: 60 }).toBuffer()).toString('base64');
    if (motore.senzaVolti && await haVolti(e.jpeg, mia)) return { perche: 'c\'è una persona riconoscibile: con questa chiave di prova non si può guardare', persona: true, mini };
    const voce = f.tipo === 'immagine' || e.misure.muto ? null : await misuraVoce(f.fonte, e.misure.durata, mia);
    // il nome del file aiuta, ma alla chiave di prova non si manda (nvidia manda solo l'immagine)
    const r = await motore.chiedi(motore.modello, [{ jpeg: e.jpeg, tipo: f.tipo, fotogrammi: e.fotogrammi, percorso: f.path }]);
    const scheda = leggiRisposta(r.testo, 1)[0];
    if (!scheda) return { perche: 'l\'AI ha dato una risposta che non si legge', mini, input: r.input, output: r.output };
    const grezzo = JSON.parse(String(r.testo).replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')), v = leggiVerdetto(Array.isArray(grezzo) ? grezzo[0] : grezzo.elementi?.[0] || grezzo);
    return JSON.parse(JSON.stringify({ v, voce: voce === undefined ? 'ignota' : voce, scheda, misure: e.misure, mini, motore: motore.nome, modello: r.modello || motore.modello, prompt: PROMPT_ID, input: r.input || 0, output: r.output || 0 }));
  } finally { fs.rmSync(mia, { recursive: true, force: true }); }
}
export { costo };
