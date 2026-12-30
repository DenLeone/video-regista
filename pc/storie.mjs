// 🎬 Regista di notte, la parte sul PC (30/12): ascolta il parlato mai montato e ci cerca una storia. Lo chiama pc/sorter-fondo.mjs, con le stesse regole
// (PC fermo, scheda video libera). Tutto in locale: Whisper per le parole, gemma4 (Ollama) per la storia. Niente esce dal PC, costo zero.
// Una storia è un elenco di frasi DETTE davvero, prese per numero dalla trascrizione: l'AI sceglie, non scrive. Il codice ricontrolla tutto (`controlla`), poi
// una seconda domanda, coi fotogrammi, scarta quelle che non reggono da sole e i video già montati. Se non resta niente, si risponde «niente».
// Coda e risposte: 00 · Preparazione/_notte (scripts/regista-notte.mjs).
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { foglioVideo } from '../scripts/indicizza-media.mjs';
import { TIPI, VOTO_MINIMO } from '../scripts/notte-regole.mjs';
import { percorsoPc } from '../scripts/percorsi-drive.mjs';
import { ARCHIVIO } from '../scripts/riordino.mjs';

const esegui = promisify(execFile), QUI = path.dirname(fileURLToPath(import.meta.url));
const OLLAMA = () => process.env.OLLAMA_HOST || 'http://127.0.0.1:11434', PYTHON = () => process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const BLOCCO = 14_000; // caratteri di trascrizione per domanda: con num_ctx 16384 resta posto per la risposta
export const LIMITI = { secondi: [15, 150], parole: 45, frasi: 4 };

/** parole [{ w, s, e }] di un file → frasi: si chiude col punto o con una pausa di 0,9 s, mai oltre 45 parole */
export function inFrasi(parole) {
  const out = []; let f = null;
  for (const [i, p] of parole.entries()) {
    f ||= { da: p.s, t: '' }; f.t += p.w; f.a = p.e; f.n = (f.n || 0) + 1;
    const dopo = parole[i + 1];
    if (!dopo || /[.?!…]["»]?\s*$/.test(p.w) || dopo.s - p.e > 0.9 || f.n >= 45) { out.push({ da: f.da, a: f.a, t: f.t.replace(/\s+/g, ' ').trim() }); f = null; }
  }
  return out.filter((x) => x.t);
}

const numeri = (t) => String(t).match(/\d+(?:[.,]\d+)?/g) || [];
/** La proposta dell'AI → una storia pulita, o null. frasi = { id → { t, da, a, file } }, nell'ordine in cui sono dette */
export function controlla(x, frasi) {
  const ordine = [...frasi.keys()], ids = [...new Set((Array.isArray(x?.frasi) ? x.frasi : []).map(String))];
  if (ids.some((i) => !frasi.has(i))) return null; // una frase inventata: si butta tutto
  const scelte = ids.sort((a, b) => ordine.indexOf(a) - ordine.indexOf(b)), dette = scelte.map((i) => frasi.get(i)), testo = dette.map((f) => f.t).join(' ');
  const secondi = dette.reduce((s, f) => s + f.a - f.da, 0), voto = Number(x?.voto);
  if (scelte.length < LIMITI.frasi || testo.split(/\s+/).length < LIMITI.parole || secondi < LIMITI.secondi[0] || secondi > LIMITI.secondi[1]) return null;
  if (!scelte.includes(String(x.gancio)) || !Object.hasOwn(TIPI, String(x.tipo)) || !(voto >= VOTO_MINIMO && voto <= 10)) return null;
  const gancio = frasi.get(String(x.gancio)).t;
  // il titolo è l'unica cosa scritta dall'AI: una cifra che nessuno ha detto e si usano le parole del gancio
  let titolo = String(x.titolo || '').replace(/\s+/g, ' ').trim().slice(0, 50);
  if (!titolo || numeri(titolo).some((n) => !numeri(testo).includes(n))) titolo = gancio.split(' ').slice(0, 6).join(' ').replace(/[.,;:?!…]+$/, '');
  return { titolo, tipo: String(x.tipo), gancio, testo: testo.slice(0, 1500), secondi: Math.round(secondi), voto, file: [...new Set(dette.map((f) => f.file))] };
}

export const promptStorie = (righe, esempi = {}) => `Sei l'autore dei Reel di Denis, creator italiano (tecnologia, prodotti, attualità). Queste sono le frasi che ha detto davvero in alcune clip mai montate, numerate:
${righe}

Trova al massimo 2 STORIE da 25–50 secondi. Una storia ha un gancio che incuriosisce, uno svolgimento e una chiusura (conclusione, consiglio o verdetto), e si capisce da sola.
- Usa solo le frasi qui sopra, indicate col loro numero. Non aggiungere niente che non è detto.
- Prove del microfono, frasi ripetute per errore, chiacchiere e discorsi a metà non sono storie.
- Se non c'è una storia buona rispondi {"storie": []}. È la risposta giusta molto spesso: meglio nessuna che una debole.
- "voto" da 1 a 10: 7 = la pubblicherei, 9 = rara. Sii severo.
${esempi.si?.length ? `Storie che a Denis sono piaciute: ${esempi.si.join(' · ')}\n` : ''}${esempi.no?.length ? `Storie che ha trovato deboli: ${esempi.no.join(' · ')}\n` : ''}Rispondi SOLO con JSON: {"storie": [{"titolo": "2–6 parole", "tipo": "${Object.keys(TIPI).join(' | ')}", "gancio": "numero della frase che apre", "frasi": ["1.1", "1.2"], "voto": 7}]}`;
const FORMATO = { type: 'object', required: ['storie'], properties: { storie: { type: 'array', items: { type: 'object', required: ['titolo', 'tipo', 'gancio', 'frasi', 'voto'],
  properties: { titolo: { type: 'string' }, tipo: { type: 'string', enum: Object.keys(TIPI) }, gancio: { type: 'string' }, frasi: { type: 'array', items: { type: 'string' } }, voto: { type: 'number' } } } } } };
export const promptGiudice = (s) => `Un Reel comincia così: «${s.gancio}»
Tutto quello che si sente, in ordine: «${s.testo}»
Le immagini sono fotogrammi delle clip usate.
Rispondi SOLO con JSON:
 "si_capisce": true solo se chi non sa niente capisce di cosa si parla,
 "si_chiude": true solo se alla fine c'è una conclusione, non un discorso interrotto,
 "gia_montato": true se nei fotogrammi ci sono sottotitoli, titoli o grafiche aggiunti al montaggio (le scritte su oggetti e schermi non contano).`;
const FORMATO_GIUDICE = { type: 'object', required: ['si_capisce', 'si_chiude', 'gia_montato'], properties: { si_capisce: { type: 'boolean' }, si_chiude: { type: 'boolean' }, gia_montato: { type: 'boolean' } } };

async function chiedi(modello, content, format, images) {
  const r = await fetch(`${OLLAMA()}/api/chat`, { method: 'POST', signal: AbortSignal.timeout(5 * 60_000),
    body: JSON.stringify({ model: modello, stream: false, format, options: { temperature: 0.2, num_ctx: 16384 }, messages: [{ role: 'user', content, ...(images ? { images } : {}) }] }) });
  if (!r.ok) throw new Error('l\'AI non risponde');
  try { return JSON.parse((await r.json()).message?.content || ''); } catch { return {}; } // una risposta rotta vale «nessuna storia»
}

/** Le trascrizioni di un gruppo, una volta sola per file (cache su Drive, per MD5). Un file che non si legge si salta. */
async function trascrivi(file, dirTesti, dir, modello) {
  fs.mkdirSync(dirTesti, { recursive: true });
  const dove = (f) => path.join(dirTesti, `${f.md5}.json`), mancano = file.filter((f) => !fs.existsSync(dove(f)));
  if (mancano.length) {
    const lavori = mancano.map((f) => ({ file: percorsoPc(`${ARCHIVIO}/${f.path}`), uscita: path.join(dir, `${f.md5}.json`) })), lista = path.join(dir, 'lavori.json');
    fs.writeFileSync(lista, JSON.stringify(lavori));
    await fetch(`${OLLAMA()}/api/generate`, { method: 'POST', body: JSON.stringify({ model: modello, keep_alive: 0 }), signal: AbortSignal.timeout(10_000) }).catch(() => {}); // Whisper e gemma4 insieme non stanno nella memoria video
    await esegui(PYTHON(), [path.join(QUI, 'trascrivi.py'), '--lista', lista], { timeout: 3600_000, maxBuffer: 1 << 26, windowsHide: true });
    for (const [i, f] of mancano.entries()) {
      if (fs.existsSync(lavori[i].uscita)) { fs.copyFileSync(lavori[i].uscita, dove(f)); continue; }
      // senza traccia audio non è un errore: è una ripresa muta
      const audio = await esegui('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', lavori[i].file], { timeout: 60_000, windowsHide: true }).then((r) => r.stdout.trim(), () => '?');
      if (!audio) fs.writeFileSync(dove(f), '[]');
    }
  }
  return file.map((f) => { try { return { f, parole: JSON.parse(fs.readFileSync(dove(f), 'utf8')) }; } catch { return { f, parole: null }; } });
}

/** gruppo = { chiave, prodotto, file: [{ md5, path, mod }] } → { visti, storie, parlati, muti, nonLetti } */
export async function cerca(gruppo, { modello, dir, dirTesti, esempi }) {
  const mia = fs.mkdtempSync(path.join(dir, 'n-'));
  try {
    const testi = await trascrivi(gruppo.file, dirTesti, mia, modello), letti = testi.filter((x) => x.parole);
    if (!letti.length) throw new Error('nessun file trascritto');
    // meno di 12 parole in tutto il file: B-roll, o una prova del microfono
    const parlati = letti.filter((x) => x.parole.length >= 12), blocchi = [[]]; let lungo = 0;
    for (const [n, { f, parole }] of parlati.entries()) for (const [i, x] of inFrasi(parole).entries()) {
      const id = `${n + 1}.${i + 1}`, riga = `${id} ${x.t}`;
      if (lungo + riga.length > BLOCCO) { blocchi.push([]); lungo = 0; }
      blocchi.at(-1).push([id, { ...x, file: f.md5 }]); lungo += riga.length;
    }
    const storie = [];
    for (const b of blocchi) {
      if (b.length < LIMITI.frasi) continue;
      const frasi = new Map(b), r = await chiedi(modello, promptStorie(b.map(([id, x]) => `${id} ${x.t}`).join('\n'), esempi), FORMATO);
      for (const s of (Array.isArray(r.storie) ? r.storie : []).slice(0, 2).map((x) => controlla(x, frasi)).filter(Boolean)) {
        const immagini = [];
        for (const md5 of s.file.slice(0, 3)) immagini.push((await foglioVideo(percorsoPc(`${ARCHIVIO}/${gruppo.file.find((f) => f.md5 === md5).path}`), mia, { timeout: 120_000, lato: 1024 })).jpeg.toString('base64'));
        const g = await chiedi(modello, promptGiudice(s), FORMATO_GIUDICE, immagini);
        if (g.si_capisce !== true || g.si_chiude !== true || g.gia_montato !== false) continue;
        const girato = s.file.map((m) => gruppo.file.find((f) => f.md5 === m).mod).sort()[0];
        storie.push({ id: crypto.createHash('sha1').update(`${s.file.join()}|${s.gancio}`).digest('hex').slice(0, 10), prodotto: gruppo.prodotto, ...s, file: s.file.map((md5) => ({ md5 })), girato });
      }
    }
    return { prodotto: gruppo.prodotto, visti: gruppo.file.map((f) => f.md5), storie, parlati: parlati.map((x) => x.f.md5), muti: letti.filter((x) => x.parole.length < 12).map((x) => x.f.md5), nonLetti: testi.length - letti.length };
  } finally { fs.rmSync(mia, { recursive: true, force: true }); }
}
