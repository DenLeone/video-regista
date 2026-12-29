// 🗂 Indicizzatore del catalogo media (28/12, Passo 3): descrive con l'AI le immagini e i video di «Sfondi e B-roll» che il catalogo non conosce ancora.
//   node scripts/indicizza-media.mjs     → prova (DRY_RUN acceso di base): conta e stima la spesa, nessuna chiamata AI, niente scritto
//   DRY_RUN=false MAX_FILE=40 …          → descrive al massimo 40 file e salva 00 · Preparazione/catalogo-media.json (workflow indicizza-media.yml)
// - Incrementale per MD5: un file già descritto non si rifà, nemmeno rinominato o spostato. `manuale` (le correzioni di Denis) non si riscrive mai.
// - Immagini ridotte a 1.024 px, video in un foglio di 4–6 fotogrammi letti da Drive senza scaricarli; se Drive resta appeso si scarica quel file.
// - Salva ogni SALVA_OGNI richieste, rileggendo prima il catalogo da Drive: un giro interrotto riparte da lì, una correzione fatta intanto resta.
// - Richiesta neutra (testo + JPEG + forma JSON): `gemini` nel cloud, `ollama` (gemma4) sul PC. Cambia solo chi risponde.
// Repo PUBBLICO: nei log solo numeri, mai nomi, descrizioni o ID.
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { DIR_ASSETS } from './cartelle.mjs';
import { CATALOGO_MEDIA, CatalogoSchema, errori, normalizzaPercorso, SCHEMA_VERSION, SchedaSchema } from './catalogo-media.mjs';

export const LIBRERIA = 'Sfondi e B-roll'; // dentro Assets
export const PROMPT_ID = 'media-1'; // cambia il prompt = cambia qui: con COMPLETA=true si rifanno le schede scritte con un altro
export const LATO = 1024, PER_RICHIESTA = 8, SALVA_OGNI = 5, CAMPIONE = 30;
export const TETTO_FILE = 500; // MAX_FILE non va oltre, qualunque cosa si scriva
const CAMPIONE_FILE = path.posix.join(path.posix.dirname(CATALOGO_MEDIA), '_catalogo-campione.html');
const COPIA = path.posix.join(path.posix.dirname(CATALOGO_MEDIA), '_catalogo-media-prima.json');
const R = process.env.REGISTA_REMOTE || 'gdrive';
const FOTO = /\.(jpe?g|png|webp)$/i, VIDEO = /\.(mp4|mov|m4v|webm)$/i;
// $ per milione di token di gemini-3.5-flash-lite (28/12/2026) e token stimati a file: servono al tetto di spesa e alla prova, non sono la fattura
const PREZZO = { input: 0.3, output: 2.5 }, STIMA = { input: 1250, output: 260 };
export const costo = ({ input = 0, output = 0 }) => (input * PREZZO.input + output * PREZZO.output) / 1e6;

// ── che cosa c'è da fare ─────────────────────────────────────────────────────
const caso = (t) => crypto.createHash('md5').update(t).digest('hex');
const chiaviDi = (s) => [s.fileId, s.percorso];

/** L'elenco di Drive (rclone lsjson --hash) → Map md5 → { fileId, percorso, byte, tipo }. Due copie dello stesso file: vince quella già in catalogo, se no la prima per nome. */
export function suDrive(elenco, media = {}) {
  const file = new Map(), conti = { senzaMd5: 0, copie: 0 };
  for (const f of [...elenco].sort((a, b) => (a.Path < b.Path ? -1 : 1))) {
    const tipo = FOTO.test(f.Path) ? 'immagine' : VIDEO.test(f.Path) ? 'video' : null;
    if (!tipo || /(^|\/)(gradient|_)/i.test(f.Path)) continue; // come libreriaStock in regista.mjs
    const md5 = f.Hashes?.md5?.toLowerCase();
    if (!md5 || !(f.Size > 0)) { conti.senzaMd5++; continue; }
    const v = { fileId: f.ID.split('\t')[0], percorso: normalizzaPercorso(`${LIBRERIA}/${f.Path}`), byte: f.Size, tipo };
    if (file.has(md5)) { conti.copie++; if (media[md5]?.percorso !== v.percorso) continue; }
    file.set(md5, v);
  }
  return { file, conti };
}

/** Toglie le schede di file spariti che occupano lo stesso posto (nome o ID) e ridà la correzione di Denis che avevano: un file riesportato la tiene. */
function libera(media, md5, scheda, file) {
  let manuale;
  for (const [altro, s] of Object.entries(media)) {
    if (altro === md5 || file.has(altro) || !chiaviDi(s).some((x) => chiaviDi(scheda).includes(x))) continue;
    manuale ||= s.manuale;
    delete media[altro];
  }
  return manuale;
}

/** Il catalogo riportato sui file di oggi: percorsi e ID aggiornati, descrizioni e correzioni intatte. Le schede di file spariti restano (il file può tornare). */
export function allinea(catalogo, file) {
  const media = structuredClone(catalogo?.media || {}); let spostate = 0;
  const vive = Object.keys(media).filter((md5) => file.has(md5));
  for (const md5 of vive) {
    const { fileId, percorso } = file.get(md5);
    if (media[md5].fileId !== fileId || media[md5].percorso !== percorso) { spostate++; Object.assign(media[md5], { fileId, percorso }); }
  }
  for (const md5 of vive) { const m = libera(media, md5, media[md5], file); if (m && !media[md5].manuale) media[md5].manuale = m; }
  return { media, spostate, sparite: Object.keys(media).length - vive.length };
}

/** I file da descrivere, in un ordine che cambia col seme (il giorno): un file che non si legge non blocca sempre lo stesso posto. */
export function daDescrivere(file, media, { completa = false, seme = '' } = {}) {
  return [...file].filter(([md5]) => !media[md5]?.mostra || (completa && media[md5].analisi?.prompt !== PROMPT_ID))
    .map(([md5, f]) => ({ md5, ...f, ordine: caso(seme + md5) })).sort((a, b) => (a.ordine < b.ordine ? -1 : 1)).map(({ ordine, ...f }) => f);
}

// ── la richiesta, uguale per ogni motore ─────────────────────────────────────
const NOMI = { type: 'array', items: { type: 'string' } };
export const FORMATO = { type: 'array', items: { type: 'object', required: ['n', 'mostra', 'oggetti', 'concetti', 'metafore', 'volti', 'testo', 'voto', 'voto_verticale'], properties: {
  n: { type: 'integer' }, mostra: { type: 'string' }, oggetti: NOMI, concetti: NOMI, metafore: NOMI, evita: NOMI, volti: { type: 'integer' }, testo: { type: 'boolean' }, mood: { type: 'string' }, luce: { type: 'string' },
  soggetto: { type: 'array', items: { type: 'number' } }, voto: { type: 'integer' }, voto_verticale: { type: 'integer' }, movimento: { type: 'string' } } } };

export const PROMPT = `Prepari il catalogo di foto e video di un creator italiano. Un montatore leggerà le schede senza vedere le immagini, per decidere se una mostra quello che dice la voce.
Ogni elemento è una foto, oppure un foglio con più fotogrammi in ordine di UN solo video: in quel caso descrivi il video, non il foglio.
Rispondi SOLO con un array JSON, un oggetto per elemento, in italiano, parole minuscole nelle liste:
{"n": <numero dell'elemento>,
 "mostra": "<soggetto concreto + azione + luogo, massimo 18 parole, niente aggettivi vaghi e niente simboli>",
 "oggetti": ["<3–8 cose concrete che SI VEDONO, al singolare>"],
 "concetti": ["<0–5 argomenti di cui parla direttamente: «consegna», «ricarica», «viaggio»>"],
 "metafore": ["<0–4 idee astratte che può solo suggerire: «ostacolo», «attesa»; mai una parola già in oggetti>"],
 "evita": ["<0–4 argomenti con cui sarebbe fuori posto>"],
 "volti": <quanti volti riconoscibili>, "testo": <true se si leggono scritte, loghi o interfacce>,
 "mood": "<una o due parole>", "luce": "<una o due parole>",
 "soggetto": [<x>, <y>] centro del soggetto principale da 0 a 1 (solo per le foto),
 "voto": <1–10: nitidezza e qualità>, "voto_verticale": <1–10: quanto il soggetto resta intero e riconoscibile ritagliando in verticale 9:16>,
 "movimento": "<solo per i video: cosa cambia tra i fotogrammi, massimo 8 parole>"}
Il nome del file può dirti che luogo, persona o prodotto è; se contraddice l'immagine, vale l'immagine. Non inventare marche, luoghi o persone che non si riconoscono.`;

export const intestazione = (e, i) => `Elemento ${i + 1} (${e.tipo === 'video' ? `video, ${e.fotogrammi} fotogrammi` : 'foto'}), nome del file: ${path.posix.basename(e.percorso)}`;

/** Chi risponde. Ogni motore riceve gli elementi ({ jpeg, tipo, percorso, fotogrammi }) e ridà { testo, input, output }. */
export const MOTORI = {
  gemini: {
    modello: 'gemini-3.5-flash-lite', perRichiesta: PER_RICHIESTA,
    corpo: (elementi, { prompt = PROMPT } = {}) => ({ contents: [{ role: 'user', parts: [{ text: prompt }, ...elementi.flatMap((e, i) => [{ text: intestazione(e, i) }, { inline_data: { mime_type: 'image/jpeg', data: e.jpeg.toString('base64') } }])] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
    async chiedi(modello, elementi, opz) {
      const { chiamaGemini } = await import('./regista.mjs');
      const r = await chiamaGemini(modello, JSON.stringify(this.corpo(elementi, opz)), { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY }, { timeoutMs: 90_000 });
      if (!r.risposta) throw Object.assign(new Error('l\'AI non risponde'), { fermo: Boolean(r.credito) });
      const j = await r.risposta.json(), u = j.usageMetadata || {};
      return { testo: (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join(''), input: u.promptTokenCount || 0, output: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) };
    },
  },
  // Ultra (gemma4 in locale): MOTORE=ollama. Un file per volta, i modelli piccoli confondono le immagini tra loro
  ollama: {
    modello: 'gemma4:12b', perRichiesta: 1,
    corpo: (elementi, modello, { prompt = PROMPT, formato = FORMATO } = {}) => ({ model: modello, stream: false, format: formato, options: { temperature: 0.2 },
      messages: [{ role: 'user', content: `${prompt}\n${elementi.map(intestazione).join('\n')}`, images: elementi.map((e) => e.jpeg.toString('base64')) }] }),
    async chiedi(modello, elementi, opz) {
      const r = await fetch(`${process.env.OLLAMA_HOST || 'http://127.0.0.1:11434'}/api/chat`, { method: 'POST', body: JSON.stringify(this.corpo(elementi, modello, opz)), signal: AbortSignal.timeout(5 * 60_000) });
      if (!r.ok) throw new Error('l\'AI non risponde');
      const j = await r.json();
      return { testo: j.message?.content || '', input: j.prompt_eval_count || 0, output: j.eval_count || 0 };
    },
  },
};

const frase = (v, max) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t && t.length > max ? t.slice(0, max).replace(/\s+\S*$/, '') : t; };
const lista = (v, max) => [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string').map((x) => frase(x, 40).toLowerCase()).filter(Boolean))].slice(0, max);
const voto = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(1, Math.min(10, Math.round(Number(v)))) : undefined);

/** La risposta → una voce pulita per elemento, nell'ordine chiesto. Senza `mostra` è null: quel file si riprova, non si salva una scheda vuota. */
export function leggiRisposta(testo, quanti) {
  let j; try { j = JSON.parse(String(testo).replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')); } catch { return Array(quanti).fill(null); }
  const voci = Array.isArray(j) ? j : Array.isArray(j?.elementi) ? j.elementi : [j];
  return Array.from({ length: quanti }, (_, i) => {
    const x = voci.find((v) => Number(v?.n) === i + 1), mostra = typeof x?.mostra === 'string' ? frase(x.mostra, 200) : '';
    if (!mostra) return null;
    const oggetti = lista(x.oggetti, 8), punto = Array.isArray(x.soggetto) && x.soggetto.length === 2 && x.soggetto.every((v) => typeof v === 'number' && v >= 0 && v <= 1);
    return {
      mostra, oggetti, concetti: lista(x.concetti, 5), metafore: lista(x.metafore, 4).filter((m) => !oggetti.includes(m)), evita: lista(x.evita, 4),
      volti: Number.isInteger(x.volti) && x.volti >= 0 ? x.volti : undefined, testo: typeof x.testo === 'boolean' ? x.testo : undefined,
      mood: frase(x.mood, 40) || undefined, luce: frase(x.luce, 40) || undefined, voto: voto(x.voto), votoVerticale: voto(x.voto_verticale),
      ...(punto ? { soggetto: x.soggetto.map((v) => +v.toFixed(3)) } : {}), movimento: frase(x.movimento, 60) || undefined,
    };
  });
}

/** La scheda da salvare: identità del file + misure vere + descrizione. `manuale` arriva da quella di prima, lettera per lettera. */
export function componiScheda(f, voce, { motore, modello, adesso, manuale }) {
  const { votoVerticale, soggetto, movimento, ...descrizione } = voce, { w, h, durata, fps, muto } = f.misure || {}, foto = f.tipo === 'immagine';
  // letterale o simbolo, mai tutti e due: contano anche le parole messe a mano da Denis
  if (manuale?.oggetti) descrizione.metafore = descrizione.metafore.filter((x) => !manuale.oggetti.includes(x));
  if (manuale?.metafore) descrizione.oggetti = descrizione.oggetti.filter((x) => !manuale.metafore.includes(x));
  const crop = { ...(foto && soggetto ? { fuoco: soggetto } : {}), ...(votoVerticale ? { voto: votoVerticale } : {}) };
  return JSON.parse(JSON.stringify({ // via i campi undefined: «non lo so» = campo assente
    tipo: f.tipo, fileId: f.fileId, percorso: f.percorso, byte: f.byte,
    ...(w && h ? { w, h, orientamento: w === h ? 'quadrato' : w > h ? 'orizzontale' : 'verticale' } : {}),
    ...descrizione, ...(Object.keys(crop).length ? { crop916: crop } : {}),
    ...(foto ? {} : { video: { durata, fps, movimento, ...(muto ? { audio: 'muta' } : {}) } }), // se ha l'audio non si sa se è parlata: resta vuoto
    analisi: { motore, modello, prompt: PROMPT_ID, data: adesso }, manuale,
  }));
}

/** Mette le schede nuove nel catalogo appena riletto da Drive. Una scheda che non passa i controlli resta fuori e si conta. */
export function aggiungi(catalogo, nuove, file, adesso) {
  const { media } = allinea(catalogo, file); let scartate = 0;
  for (const [md5, { f, voce, motore, modello }] of nuove) {
    const prova = componiScheda(f, voce, { motore, modello, adesso, manuale: media[md5]?.manuale });
    if (errori(SchedaSchema, prova).length) { scartate++; continue; }
    const ereditata = libera(media, md5, prova, file);
    media[md5] = ereditata && !prova.manuale ? componiScheda(f, voce, { motore, modello, adesso, manuale: ereditata }) : prova;
  }
  return { catalogo: { schemaVersion: SCHEMA_VERSION, aggiornato: adesso, media }, scartate };
}

// ── le immagini da mandare ───────────────────────────────────────────────────
const comando = (c, a, { timeout = 60_000, ...opz } = {}) => new Promise((ok, no) => {
  const p = execFile(c, a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout, killSignal: 'SIGKILL' }, (e, out) => (e ? no(e) : ok(out)));
  if (opz.input != null) { p.stdin.on('error', () => {}); p.stdin.end(opz.input); }
});
const rclone = (a, opz) => comando('rclone', a, { timeout: 5 * 60_000, ...opz });

export async function riduciFoto(file) {
  const m = await sharp(file).metadata(), girata = (m.orientation || 1) >= 5;
  const jpeg = await sharp(file).rotate().resize(LATO, LATO, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#808080' }).jpeg({ quality: 82 }).toBuffer();
  return { jpeg, misure: { w: girata ? m.height : m.width, h: girata ? m.width : m.height } };
}

/** `fonte` = un file o un indirizzo http: si salta ai punti giusti, il resto non si scarica. */
export async function foglioVideo(fonte, dir, { timeout = 90_000, lato = LATO } = {}) {
  const entro = Date.now() + timeout, resta = () => Math.max(1, entro - Date.now());
  const p = JSON.parse(await comando('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,avg_frame_rate:stream_side_data=rotation:format=duration', '-of', 'json', fonte], { timeout: resta() }));
  const v = p.streams?.find((s) => s.codec_type === 'video'), durata = Number(p.format?.duration) || 0;
  if (!v || !durata) throw new Error('video non leggibile');
  const girato = Math.abs(Number(v.side_data_list?.find((x) => x.rotation != null)?.rotation || 0)) % 180 === 90;
  const [w, h] = girato ? [v.height, v.width] : [v.width, v.height], [a, b] = String(v.avg_frame_rate).split('/').map(Number), fps = b ? +(a / b).toFixed(3) : 0;
  const quanti = durata < 8 ? 4 : 6, colonne = quanti === 4 ? 2 : w > h ? 2 : 3, righe = quanti / colonne;
  const cella = Math.min(lato / colonne / w, lato / righe / h), cw = Math.round(w * cella), ch = Math.round(h * cella);
  const nomi = Array.from({ length: quanti }, (_, i) => path.join(dir, `f${i}.jpg`));
  await comando('ffmpeg', ['-y', '-v', 'error', ...nomi.flatMap((_, i) => ['-ss', ((durata * (i + 0.5)) / quanti).toFixed(2), '-i', fonte]),
    ...nomi.flatMap((n, i) => ['-map', `${i}:v:0`, '-frames:v', '1', '-vf', `scale=${cw}:${ch},setsar=1`, '-pix_fmt', 'yuvj420p', '-q:v', '3', n])], { timeout: resta() });
  const jpeg = await sharp({ create: { width: cw * colonne, height: ch * righe, channels: 3, background: '#000' } })
    .composite(nomi.map((input, i) => ({ input, left: (i % colonne) * cw, top: Math.floor(i / colonne) * ch }))).jpeg({ quality: 82 }).toBuffer();
  return { jpeg, fotogrammi: quanti, misure: { w, h, durata: +durata.toFixed(2), ...(fps ? { fps } : {}), muto: !p.streams.some((s) => s.codec_type === 'audio') } };
}

/** Drive come sito locale (rclone serve http): ffmpeg legge solo i pezzi che gli servono. null = non è partito, si scarica. */
export async function apriDrive(cartella) {
  const porta = await new Promise((ok, no) => { const s = net.createServer().on('error', no).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
  const p = spawn('rclone', ['serve', 'http', cartella, '--addr', `127.0.0.1:${porta}`, '--read-only'], { stdio: 'ignore' }); let morto = false;
  p.on('error', () => { morto = true; }).on('exit', () => { morto = true; });
  for (let i = 0; i < 40 && !morto; i++) {
    if (await new Promise((ok) => { const s = net.connect(porta, '127.0.0.1', () => { s.destroy(); ok(true); }).on('error', () => ok(false)); })) {
      return { url: (f) => `http://127.0.0.1:${porta}/${f.split('/').map(encodeURIComponent).join('/')}`, chiudi: () => p.kill('SIGKILL') };
    }
    await new Promise((ok) => setTimeout(ok, 250));
  }
  p.kill('SIGKILL');
  return null;
}

/** Prepara un file. `lettura` tiene il conto degli appesi: dopo 3 di fila si smette di provare lo streaming e si scarica sempre. */
export async function prepara(f, { dir, cartella, lettura, scarica = (da, a) => rclone(['copyto', da, a]), timeoutStream = 40_000 }) {
  const mia = fs.mkdtempSync(path.join(dir, 'f-')), nome = f.percorso.slice(LIBRERIA.length + 1), locale = path.join(mia, `file${path.extname(nome).toLowerCase()}`);
  try {
    if (f.tipo === 'video' && lettura.drive && lettura.appesi < 3) {
      try { const r = await foglioVideo(lettura.drive.url(nome), mia, { timeout: timeoutStream }); lettura.appesi = 0; lettura.stream++; return { ...f, ...r }; } catch { lettura.appesi++; }
    }
    await scarica(`${cartella}/${nome}`, locale);
    if (f.tipo === 'video') lettura.scaricati++;
    return { ...f, ...(f.tipo === 'video' ? await foglioVideo(locale, mia) : await riduciFoto(locale)) };
  } finally { fs.rmSync(mia, { recursive: true, force: true }); }
}

// ── il campione da guardare ──────────────────────────────────────────────────
/** 30 schede: le 6 col voto più basso (dove si sbaglia di più) e le altre a caso, sempre le stesse per lo stesso giro */
export function scegliCampione(fatte, quante = CAMPIONE) {
  const perVoto = [...fatte].sort((a, b) => (a.scheda.voto ?? 10) - (b.scheda.voto ?? 10) || (a.md5 < b.md5 ? -1 : 1)), basse = perVoto.slice(0, Math.min(6, Math.floor(quante / 5)));
  return [...basse, ...perVoto.slice(basse.length).sort((a, b) => (caso(a.md5) < caso(b.md5) ? -1 : 1))].slice(0, quante);
}
const html = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function paginaCampione(fatte, { adesso, modello }) {
  const riga = (nome, v) => (v == null || v === '' || (Array.isArray(v) && !v.length) ? '' : `<dt>${nome}</dt><dd>${html(Array.isArray(v) ? v.join(', ') : v)}</dd>`);
  return `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Campione del catalogo media</title>
<style>body{font:16px/1.45 system-ui,sans-serif;background:#141416;color:#f4f1ea;margin:0;padding:24px}main{max-width:1200px;margin:auto}h1{font-size:26px;margin:0 0 4px}p{margin:0 0 20px;color:#b9b5ab}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:20px}article{background:#1f1f22;border-radius:12px;overflow:hidden}img{display:block;width:100%;height:260px;object-fit:contain;background:#0b0b0c}
div.t{padding:14px 16px 16px}h2{font-size:17px;line-height:1.35;margin:0 0 10px}dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:0;font-size:14px}dt{color:#b9b5ab}dd{margin:0;overflow-wrap:anywhere}</style>
<main><h1>Campione del catalogo media: ${fatte.length} schede</h1><p>${html(adesso.slice(0, 10))} · ${html(modello)}. Le prime sono quelle col voto più basso. Una scheda sbagliata si corregge in «manuale» nel catalogo: vince sempre lei.</p><div class="g">
${fatte.map(({ md5, jpeg, scheda: s }) => `<article><img alt="" src="data:image/jpeg;base64,${jpeg.toString('base64')}"><div class="t"><h2>${html(s.mostra)}</h2><dl>${riga('Si vede', s.oggetti)}${riga('Argomenti', s.concetti)}${riga('Simboli', s.metafore)}${riga('Evita con', s.evita)}${riga('Voto', `${s.voto ?? '—'}, in verticale ${s.crop916?.voto ?? '—'}`)}${riga('Volti', s.volti)}${riga('Scritte', s.testo == null ? null : s.testo ? 'sì' : 'no')}${riga('Tono', [s.mood, s.luce].filter(Boolean))}${riga('Movimento', s.video?.movimento)}${riga('File', s.percorso.split('/').pop())}${riga('Scheda', md5.slice(0, 8))}</dl></div></article>`).join('\n')}
</div></main></html>\n`;
}

// ── il giro ──────────────────────────────────────────────────────────────────
export function opzioni(env = process.env) {
  const n = (v, base) => (v == null || v === '' ? base : Number(v));
  const o = { prova: env.DRY_RUN !== 'false', massimo: n(env.MAX_FILE, 40), spesa: n(env.MAX_SPESA_USD, 1), minuti: n(env.MAX_MINUTI, 45), completa: env.COMPLETA === 'true', motore: env.MOTORE || 'gemini', modello: env.MODELLO || '' };
  if (!Number.isInteger(o.massimo) || o.massimo < 1 || !(o.spesa > 0) || !(o.minuti > 0)) throw new Error('MAX_FILE, MAX_SPESA_USD e MAX_MINUTI devono essere numeri sopra lo zero');
  if (!Object.hasOwn(MOTORI, o.motore)) throw new Error('MOTORE può essere gemini o ollama');
  o.massimo = Math.min(o.massimo, TETTO_FILE);
  return o;
}

export async function giro({ log = console.log, env = process.env, chiedi, adesso = () => new Date().toISOString() } = {}) {
  const o = opzioni(env), motore = MOTORI[o.motore], modello = o.modello || motore.modello, inizio = Date.now(), cartella = `${R}:${DIR_ASSETS}/${LIBRERIA}`;
  if (!o.prova && !chiedi && o.motore === 'gemini' && !env.GEMINI_API_KEY) throw new Error('manca GEMINI_API_KEY');
  const domanda = chiedi || ((elementi) => motore.chiedi(modello, elementi));
  // come in importa-broll.mjs: che il catalogo ci sia lo dice l'elenco, un errore di lettura non passa mai per «catalogo vuoto»
  const leggi = async () => {
    const n = JSON.parse(await rclone(['lsjson', `${R}:${path.posix.dirname(CATALOGO_MEDIA)}`, '--files-only'])).filter((f) => f.Name === path.posix.basename(CATALOGO_MEDIA)).length;
    if (n > 1) throw new Error('su Drive ci sono due catalogo-media.json: tenerne uno');
    const c = n ? JSON.parse(await rclone(['cat', `${R}:${CATALOGO_MEDIA}`])) : null, rotti = c ? errori(CatalogoSchema, c) : [];
    if (rotti.length) throw new Error(`il catalogo su Drive non è valido, non lo tocco (${rotti.length} errori, il primo: ${rotti[0]})`);
    return c;
  };
  const prima = await leggi(), elenco = JSON.parse(await rclone(['lsjson', '-R', '--files-only', '--hash', cartella]));
  const { file, conti } = suDrive(elenco, prima?.media), { media, spostate, sparite } = allinea(prima, file);
  const tutti = daDescrivere(file, media, { completa: o.completa, seme: adesso().slice(0, 10) }), lavoro = tutti.slice(0, o.massimo);
  const stima = (n) => costo({ input: STIMA.input * n, output: STIMA.output * n }).toFixed(2);
  log(`[indice] file ${file.size} (${conti.copie} copie, ${conti.senzaMd5} senza MD5), già descritti ${file.size - tutti.length}, da descrivere ${tutti.length}, in questo giro ${lavoro.length}; rinominati ${spostate}, schede senza più il file ${sparite}`);
  if (o.motore === 'gemini') log(`[indice] spesa stimata: questo giro ${stima(lavoro.length)} $, tutti quelli che mancano ${stima(tutti.length)} $`);
  const conto = { fatti: 0, saltati: 0, scartate: 0, richieste: 0, input: 0, output: 0 };
  if (o.prova) { log('[indice] prova: nessuna chiamata AI, niente salvato'); return { ...conto, fermato: null }; }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'indice-')), fatte = new Map(), lettura = { drive: null, appesi: 0, stream: 0, scaricati: 0 };
  let daSalvare = new Map(), salvato = false, fermato = null, difila = 0, coda = Promise.resolve(), salvataggi = 0;
  const salva = () => { coda = coda.then(async () => {
    const nuove = daSalvare; daSalvare = new Map();
    if (!nuove.size && (salvato || !spostate)) return;
    const base = await leggi(), { catalogo, scartate } = aggiungi(base, nuove, file, adesso()), rotti = errori(CatalogoSchema, catalogo);
    if (rotti.length) throw new Error(`catalogo nuovo non valido, non salvo niente (${rotti.length} errori, il primo: ${rotti[0]})`);
    if (base && !salvato) await rclone(['copyto', `${R}:${CATALOGO_MEDIA}`, `${R}:${COPIA}`]); // com'era prima di questo giro
    await rclone(['rcat', `${R}:${CATALOGO_MEDIA}`], { input: `${JSON.stringify(catalogo, null, 1)}\n` });
    salvato = true; salvataggi++; conto.scartate += scartate;
    for (const [md5, { jpeg }] of nuove) if (catalogo.media[md5]?.analisi?.prompt === PROMPT_ID) { conto.fatti++; fatte.set(md5, { md5, jpeg, scheda: catalogo.media[md5] }); }
  }); return coda; };
  const basta = () => { fermato ||= Date.now() - inizio > o.minuti * 60_000 ? 'tempo' : costo(conto) >= o.spesa ? 'spesa' : null; return Boolean(fermato); };
  const richiesta = async (elementi) => {
    conto.richieste++;
    const r = await domanda(elementi); conto.input += r.input || 0; conto.output += r.output || 0;
    return leggiRisposta(r.testo, elementi.length);
  };
  const gruppi = []; for (let i = 0; i < lavoro.length; i += motore.perRichiesta) gruppi.push(lavoro.slice(i, i + motore.perRichiesta));
  let finiti = 0;
  try {
    if (lavoro.some((f) => f.tipo === 'video')) lettura.drive = await apriDrive(cartella).catch(() => null);
    await Promise.all([0, 1].map(async () => {
      while (gruppi.length && !basta()) {
        const g = gruppi.shift(), pronti = (await Promise.all(g.map((f) => prepara(f, { dir, cartella, lettura }).catch(() => null)))).filter(Boolean);
        conto.saltati += g.length - pronti.length;
        if (!pronti.length) continue;
        try {
          let voci = await richiesta(pronti); const mancano = pronti.filter((_, i) => !voci[i]);
          if (mancano.length && !basta()) { const altre = await richiesta(mancano); voci = voci.map((v, i) => v || altre[mancano.indexOf(pronti[i])]); } // una sola riprova, coi soli mancanti
          pronti.forEach(({ jpeg, ...f }, i) => { if (voci[i]) daSalvare.set(f.md5, { f, jpeg, voce: voci[i], motore: o.motore, modello }); else conto.saltati++; });
          difila = 0;
        } catch (e) { conto.saltati += pronti.length; if (e.fermo || ++difila >= 3) fermato ||= 'AI'; }
        if (++finiti % SALVA_OGNI === 0) await salva();
      }
    }));
  } finally {
    lettura.drive?.chiudi(); fs.rmSync(dir, { recursive: true, force: true });
    await salva(); // anche se qualcosa è andato storto: quello che è già descritto (e pagato) si tiene
  }
  if (salvato && errori(CatalogoSchema, await leggi()).length) throw new Error('il catalogo riletto da Drive non è valido');
  if (fatte.size) await rclone(['rcat', `${R}:${CAMPIONE_FILE}`], { input: paginaCampione(scegliCampione([...fatte.values()]), { adesso: adesso(), modello }) });
  log(`[indice] fatto: descritti ${conto.fatti}, saltati ${conto.saltati}, scartati ${conto.scartate}, restano ${tutti.length - conto.fatti}; video letti da Drive ${lettura.stream}, scaricati ${lettura.scaricati}; salvataggi ${salvataggi}${fatte.size ? `, campione di ${Math.min(CAMPIONE, fatte.size)} schede` : ''}`);
  log(`[indice] ${conto.richieste} richieste, token ${conto.input} + ${conto.output}${o.motore === 'gemini' ? `, circa ${costo(conto).toFixed(3)} $` : ''}, ${Math.round((Date.now() - inizio) / 1000)} s${fermato ? `; fermato prima: ${fermato}` : ''}`);
  return { ...conto, fermato };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // regista.mjs tiene aperti i suoi timer: si esce da soli. Un errore di rclone porta dentro il comando, che non serve nel log pubblico
  const uscita = await giro().then((r) => (r.fermato === 'AI' ? (console.log('::error::catalogo media: l\'AI non risponde (credito o servizio), salvato quello che c\'era'), 1) : 0),
    (e) => (console.log(`::error::catalogo media: ${e.cmd || e.code ? 'Drive non risponde' : e instanceof SyntaxError ? 'un file su Drive non è un JSON leggibile' : e.message}`), 1));
  process.exit(uscita);
}
