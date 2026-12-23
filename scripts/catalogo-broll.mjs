// 🎞 Catalogo della libreria B-roll (23/12): cosa si VEDE in ogni clip, scritto una volta da Gemini guardando 4 fotogrammi.
// La regia sceglieva dal solo nome del file: con la descrizione può seguire la regola d'oro («ogni immagine mostra esattamente ciò
// che sto dicendo», Style Guide 4.1). Sta in 00 · Preparazione/_broll-catalogo.json: { "<percorso>": { id, byte, durata, mostra, temi, voto, scritte } }.
//   node scripts/catalogo-broll.mjs   → descrive solo i file nuovi o cambiati (workflow catalogo-broll.yml, una volta al giorno)
// Repo PUBBLICO: nei log solo numeri. I video restano su Drive, a Gemini vanno solo i fotogrammi.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const CATALOGO_BROLL = `${process.env.DIR_PREPARAZIONE || '00 · Preparazione'}/_broll-catalogo.json`;
const LIBRERIA = `${process.env.DIR_ASSETS || '12 · Risorse/Assets'}/Sfondi e B-roll`;
const REMOTE = process.env.REGISTA_REMOTE || 'gdrive';
const PER_RICHIESTA = 5;
const VOTO_MIN = 5; // sotto: sfocata, mossa o illeggibile nel ritaglio verticale

/** i file da descrivere: nuovi o cambiati (stesso ID con un altro nome = rinominato, tiene la sua descrizione) */
export function daDescrivere(elenco, catalogo = {}) {
  const perId = new Map(Object.values(catalogo).filter((x) => x.id).map((x) => [x.id, x]));
  const tenuti = {}, nuovi = [];
  for (const f of elenco) {
    const v = catalogo[f.Path]?.id === f.ID ? catalogo[f.Path] : perId.get(f.ID);
    if (v?.mostra && v.byte === f.Size) tenuti[f.Path] = v; else nuovi.push(f);
  }
  return { tenuti, nuovi };
}

/** la risposta di Gemini → voci pulite, nell'ordine dei fogli; una voce senza descrizione è null (si riprova al giro dopo) */
export function leggiDescrizioni(testo, quante) {
  let j = null;
  try { j = JSON.parse(String(testo).replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { return Array(quante).fill(null); }
  const v = Array.isArray(j) ? j : j?.clip || [];
  return Array.from({ length: quante }, (_, i) => {
    const x = v.find((y) => Number(y?.n) === i + 1);
    const mostra = String(x?.mostra || '').replace(/\s+/g, ' ').trim().slice(0, 110);
    if (!mostra) return null;
    return { mostra, temi: (Array.isArray(x.temi) ? x.temi : []).map((t) => String(t).trim().toLowerCase().slice(0, 24)).filter(Boolean).slice(0, 5),
      voto: Math.max(1, Math.min(10, Math.round(Number(x.voto) || 5))), scritte: x.scritte === true };
  });
}

/** una riga per la regia; null = non proporla (si vede male nel verticale) */
export function rigaCatalogo(percorso, voce, { usi = 0, verticale = true } = {}) {
  const nome = String(percorso).replace(/\\/g, '/').split('/').pop().replace(/\.[a-z0-9]{2,4}$/i, '');
  if (!voce?.mostra) return `- \`${nome}\``;
  if (verticale && voce.voto < VOTO_MIN) return null;
  return `- \`${nome}\`: ${voce.mostra}${voce.durata ? ` (${Math.floor(voce.durata)} s)` : ''}${voce.scritte ? ' [ha scritte]' : ''}${usi ? ` [già usata ${usi} volte]` : ''}`;
}

const PROMPT = `Ogni foglio ha 4 fotogrammi (dall'inizio alla fine) di UNA clip di B-roll, già ritagliata in verticale. Per ogni foglio scrivi cosa si vede, per un montatore che deve decidere se mostra quello che dice la voce.
Rispondi SOLO con un array JSON, un oggetto per foglio: {"n": <numero del foglio>, "mostra": "<soggetto concreto + azione + luogo, in italiano, massimo 14 parole, niente aggettivi vaghi e niente significati simbolici>", "temi": ["<3–5 cose concrete che si vedono, parole singole>"], "scritte": <true se si leggono scritte, loghi o interfacce>, "voto": <1–10: quanto il soggetto è a fuoco, intero e riconoscibile in questo ritaglio verticale>}`;

const rclone = (a) => new Promise((ok, no) => execFile('rclone', a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 5 * 60 * 1000 }, (e, o) => (e ? no(e) : ok(o))));
const ff = (c, a) => new Promise((ok, no) => execFile(c, a, { encoding: 'utf8', maxBuffer: 1 << 24, timeout: 90 * 1000 }, (e, o) => (e ? no(e) : ok(o))));

/** foglio 4×1 dal ritaglio verticale al centro (quello che fa il montaggio): { file, durata } */
export async function foglioClip(video, out) {
  const d = Number((await ff('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video])).trim()) || 0;
  const foto = !d || /\.(jpe?g|png|webp)$/i.test(video);
  // si salta ai 4 punti invece di decodificare tutta la clip: coi 4K lunghi 16 file su 83 finivano il tempo (23/12)
  const punti = foto ? [null] : [0.12, 0.37, 0.62, 0.87].map((q) => (d * q).toFixed(2));
  const taglio = "crop='min(iw,ih*9/16)':ih,scale=300:534:force_original_aspect_ratio=increase,crop=300:534,setsar=1";
  await ff('ffmpeg', ['-y', '-v', 'error', ...punti.flatMap((t) => [...(t == null ? [] : ['-ss', t]), '-i', video]), '-filter_complex',
    foto ? `[0:v]${taglio}` : `${punti.map((_, k) => `[${k}:v]trim=end_frame=1,${taglio}[f${k}]`).join(';')};${punti.map((_, k) => `[f${k}]`).join('')}hstack=inputs=4`,
    '-frames:v', '1', '-pix_fmt', 'yuvj420p', '-q:v', '4', out]);
  return { file: out, durata: foto ? 0 : +d.toFixed(1) };
}

export async function aggiornaCatalogoBroll({ log = console.log, massimo = 200, chiedi } = {}) {
  const elenco = JSON.parse(await rclone(['lsjson', '-R', '--files-only', `${REMOTE}:${LIBRERIA}`]))
    .filter((f) => /\.(mp4|mov|m4v|webm|jpe?g|png|webp)$/i.test(f.Path) && !/(^|\/)(gradient|_)/i.test(f.Path));
  const catalogo = await rclone(['cat', `${REMOTE}:${CATALOGO_BROLL}`]).then(JSON.parse).catch(() => ({}));
  const { tenuti, nuovi } = daDescrivere(elenco, catalogo);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'broll-'));
  const fogli = []; const coda = nuovi.slice(0, massimo).map((f, i) => ({ f, i })); let rotti = 0, lenti = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (coda.length) {
      const { f, i } = coda.shift();
      const v = path.join(dir, `${i}${path.extname(f.Path).toLowerCase()}`);
      try { await rclone(['copyto', `${REMOTE}:${LIBRERIA}/${f.Path}`, v]); fogli.push({ f, ...(await foglioClip(v, path.join(dir, `${i}.jpg`))) }); } catch (e) { rotti++; if (e.killed) lenti++; }
      fs.rmSync(v, { force: true });
    }
  }));
  const gruppi = []; for (let i = 0; i < fogli.length; i += PER_RICHIESTA) gruppi.push(fogli.slice(i, i + PER_RICHIESTA));
  let descritti = 0;
  await Promise.all([0, 1, 2].map(async () => {
    while (gruppi.length) {
      const g = gruppi.shift();
      const parts = [{ text: PROMPT }, ...g.flatMap((x, k) => [{ text: `Foglio ${k + 1}:` }, { inline_data: { mime_type: 'image/jpeg', data: fs.readFileSync(x.file).toString('base64') } }])];
      const voci = leggiDescrizioni(await chiedi(parts).catch(() => ''), g.length);
      g.forEach((x, k) => { if (voci[k]) { tenuti[x.f.Path] = { id: x.f.ID, byte: x.f.Size, durata: x.durata, ...voci[k] }; descritti++; } });
    }
  }));
  if (descritti || Object.keys(tenuti).length !== Object.keys(catalogo).length) {
    const f = path.join(dir, 'catalogo.json'); fs.writeFileSync(f, JSON.stringify(tenuti, null, 1));
    await rclone(['copyto', f, `${REMOTE}:${CATALOGO_BROLL}`]);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  log(`catalogo B-roll: ${elenco.length} file, ${nuovi.length} da descrivere, ${descritti} descritti ora, ${rotti} non leggibili (${lenti} per tempo)`);
  return { catalogo: tenuti, nuovi: nuovi.length, descritti };
}

/** Gemini veloce, prima la chiave gratuita: basta per dire cosa si vede */
export async function chiediVeloce(parts, { scadenza = 0, timeoutMs, primaIlModello = false } = {}) {
  const { chiamaGemini } = await import('./regista.mjs');
  const chiavi = [process.env.GEMINI_API_KEY_GRATIS, process.env.GEMINI_API_KEY].filter(Boolean), modelli = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
  // primaIlModello: per i lavori di testa meglio Flash con la chiave a pagamento che il Lite gratuito
  const prove = primaIlModello ? modelli.flatMap((m) => chiavi.map((c) => [c, m])) : chiavi.flatMap((c) => modelli.map((m) => [c, m]));
  for (const [chiave, modello] of prove) {
    {
      const r = await chiamaGemini(modello, JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
        { 'content-type': 'application/json', 'x-goog-api-key': chiave }, { scadenza, timeoutMs });
      if (!r.risposta) continue;
      const t = ((await r.risposta.json()).candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('');
      if (t) return t;
    }
  }
  return '';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await aggiornaCatalogoBroll({ chiedi: chiediVeloce, log: (m) => console.log('[catalogo] fatto', m) }).catch((e) => { console.log(`catalogo B-roll non aggiornato (${e.code || e.name})`); process.exitCode = 1; });
}
