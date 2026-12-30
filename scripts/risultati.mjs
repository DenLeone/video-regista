// 🏆 Risultati della settimana (30/12): ogni lunedì mette insieme i numeri di Instagram, TikTok e YouTube e quello che Drive sa di ogni montaggio
// (frase d'apertura, durata, reel di prova), li confronta (scripts/risultati-conti.mjs) e manda il riassunto al bot, che lo mostra (telegram/src/risultati.ts).
// Costo zero: le API delle piattaforme sono gratuite; l'AI (che gancio, che argomento, che copertina) è SOLO Gemini con la chiave gratuita, una volta
// a video. Senza AI o senza YouTube il riassunto esce lo stesso. Non pubblica e non cambia niente.
// Memoria su Drive: 00 · Preparazione/_risultati/archivio.json. Repo pubblico: nel log solo conteggi, mai titoli o numeri dei video.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { DIR_FATTI } from './cartelle.mjs';
import { leggiJsonDrive } from './drive-stato.mjs';
import { perLog } from './log-pubblico.mjs';
import { MOTORI } from './pubblica-ai.mjs';
import { foglio } from './prepara-pubblica.mjs';
import { aggiorna, chiave, collega, daClassificare, idDaLink, leggiClassi, opere, primaFrase, promptClassi, riassunto, ricorda, simili } from './risultati-conti.mjs';
import { numeriYouTube } from './statistiche-youtube.mjs';
import { visioneTikTok } from './tiktok-buffer.mjs';

const REMOTE = process.env.RCLONE_REMOTE || 'gdrive', ARCHIVIO = `${REMOTE}:00 · Preparazione/_risultati/archivio.json`, SERVIZIO = '00 · Preparazione/_pubblica';
const log = (...a) => console.log('[risultati]', ...a);
const rclone = (args, opz = {}) => String(execFileSync('rclone', args, { stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1 << 28, timeout: 10 * 60_000, ...opz }));
const PER_VOLTA = 8, GRUPPI = 4; // copertine in un foglio; richieste a giro: il resto la settimana dopo

async function bot(rotta, corpo) {
  let ultimo = 'rete';
  for (const pausa of [0, 3000, 10_000]) {
    if (pausa) await new Promise((ok) => setTimeout(ok, Number(process.env.RISULTATI_PAUSA_MS ?? pausa)));
    const r = await fetch(process.env.NOTIFY_URL.replace(/\/notify$/, rotta), { ...(corpo ? { method: 'POST', body: JSON.stringify(corpo) } : {}), headers: { 'content-type': 'application/json', 'x-regista-token': process.env.NOTIFY_TOKEN || '' }, signal: AbortSignal.timeout(120_000) }).catch(() => null);
    if (r?.ok) return corpo ? null : r.json();
    ultimo = r?.status || 'rete';
  }
  throw new Error(`il bot non risponde (${ultimo})`);
}

const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
/** I post usciti dal bot, dai registri accanto ai montaggi: quale video è, con che frase si apre, quanto dura. */
function montaggi(dir) {
  const out = [];
  for (const [base, dove] of [[`${REMOTE}:${DIR_FATTI}`, path.join(dir, 'fatti')], [`${REMOTE}:${SERVIZIO}`, path.join(dir, 'servizio')]]) {
    try { rclone(['copy', base, dove, '--drive-skip-shortcuts', '--fast-list', '--include', '/*/_squadra/{pubblicato,registro-pubblicazione}.json', '--include', '/*/_regista/piano.json', '--include', '/*/consegna.json']); }
    catch (e) { if (e.status !== 3) log(`Drive, una cartella non letta: ${perLog(e)}`); }
    for (const nome of fs.existsSync(dove) ? fs.readdirSync(dove) : []) {
      const f = (...x) => json(path.join(dove, nome, ...x)), registro = f('_squadra', 'registro-pubblicazione.json') || {}, uscito = f('_squadra', 'pubblicato.json') || {};
      const post = [...Object.entries(registro), ...Object.entries(uscito)].filter(([k, v]) => /^(instagram|youtube|tiktok)/.test(k) && v?.ok && (v.id || v.link)).map(([k, v]) => ({ id: v.id, link: v.link, prova: Boolean(v.prova), sfida: /^instagram-[ABC]$/.test(k) }));
      if (!post.length) continue;
      const piano = f('_regista', 'piano.json'), ultima = piano?.parole?.at(-1);
      out.push({ nome: uscito.nome || nome, frase: primaFrase(piano?.testo), durata: f('consegna.json')?.durata || (ultima ? ultima.at + ultima.dur : 0), post });
    }
  }
  return out;
}

/** I secondi di visione da Buffer sui TikTok già letti: per link, se no per testo e giorno. */
async function visioni(letti, errori) {
  const { buffer } = await bot('/tt-token').catch(() => ({}));
  if (!buffer) return;
  try {
    const post = await visioneTikTok(buffer);
    let n = 0;
    for (const v of letti.filter((x) => x.p === 'tt')) {
      const p = post.find((x) => idDaLink(x.link) === String(v.id)) || post.find((x) => Math.abs(x.quando - Date.parse(v.data)) < 86_400_000 && simili(x.testo, v.titolo) >= 0.6);
      if (p) { v.visioneMedia = Math.round(p.visione * 10) / 10; n++; }
    }
    log(`buffer: ${n} TikTok coi secondi di visione`);
  } catch (e) { log(`buffer non letto: ${perLog(e)}`); errori.push('TikTok: Buffer non mi dà i secondi di visione. Se succede ancora, rifai la chiave di Buffer con tutti i permessi'); }
}

async function classifica(archivio, letti) {
  const copertine = new Map(letti.filter((v) => v.cover).map((v) => [chiave(v), v.cover])), attesa = daClassificare(opere(archivio));
  const vuota = await sharp({ create: { width: 288, height: 512, channels: 3, background: '#808080' } }).jpeg().toBuffer();
  let fatti = 0;
  for (let g = 0; g < GRUPPI && attesa.length; g++) {
    const gruppo = attesa.splice(0, PER_VOLTA), vuote = [];
    const foto = await Promise.all(gruppo.map(async (o, i) => {
      for (const u of o.voci.map((v) => copertine.get(chiave(v))).filter(Boolean)) {
        const b = await fetch(u, { signal: AbortSignal.timeout(20_000) }).then(async (r) => (r.ok ? sharp(Buffer.from(await r.arrayBuffer())).jpeg().toBuffer() : null)).catch(() => null);
        if (b) return b;
      }
      vuote.push(i);
      return vuota;
    }));
    const testo = await MOTORI.gemini.chiedi(promptClassi(gruppo), await foglio(foto), { log });
    if (!testo) break;
    leggiClassi(testo, gruppo, vuote).forEach((c, i) => { if (c) { fatti++; for (const v of gruppo[i].voci) archivio.video[chiave(v)].classe = c; } });
  }
  log(`argomenti e copertine: ${fatti} video nuovi, ${attesa.length} in attesa`);
}

export async function risultati({ modo = 'tasto', ora = Date.now() } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'risultati-'));
  try {
    // un archivio illeggibile ferma il giro: riscriverlo da vuoto cancellerebbe lo storico
    let archivio = leggiJsonDrive(() => rclone(['cat', ARCHIVIO]), {});
    const dalBot = await bot('/statistiche?storia=1'), yt = await numeriYouTube().catch((e) => ({ video: [], errori: [`YouTube: ${String(e.message).slice(0, 160)}`] }));
    const letti = [...(dalBot.video || []), ...yt.video.map((v) => ({ ...v, cover: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` }))], errori = [...(dalBot.errori || []), ...yt.errori];
    log(`letti: ${['ig', 'tt', 'yt'].map((p) => `${p} ${letti.filter((v) => v.p === p).length}`).join(', ')} · errori ${errori.length}`);
    if (!letti.length) throw new Error(errori[0] || 'nessuna piattaforma mi ha dato numeri');
    await visioni(letti, errori);
    const m = montaggi(dir);
    archivio = collega(aggiorna(archivio, letti, { sette: dalBot.sette, ora }), m);
    log(`montaggi su Drive coi link dei post: ${m.length}, video riconosciuti: ${Object.values(archivio.video).filter((v) => v.nome).length} di ${Object.keys(archivio.video).length}`);
    await classifica(archivio, letti);
    const letture = [...(archivio.letture || []), ...(dalBot.prima?.video ? [{ quando: dalBot.prima.quando, views: Object.fromEntries(dalBot.prima.video.map((v) => [chiave(v), v.views])) }] : [])];
    const r = riassunto({ archivio, letti, letture, errori, ora });
    rclone(['rcat', ARCHIVIO], { input: JSON.stringify(ricorda(archivio, letti, r)) });
    await bot('/risultati', { tipo: 'pronto', modo, risultati: r });
    log(`mandato al bot: ${r.maturi} video nel confronto, ${r.confronti.filter((c) => c.stato === 'vince').length} differenze trovate`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let modo = 'tasto';
  try { modo = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).inputs?.modo || modo; } catch { /* in locale */ }
  try { await risultati({ modo }); } catch (e) {
    log(`fermato: ${perLog(e)}`);
    process.exitCode = 1;
    await bot('/risultati', { tipo: 'errore', modo, testo: /^Command failed/.test(e.message) ? 'Drive non risponde' : String(e.message).slice(0, 300) }).then(() => { if (process.env.RUNNER_TEMP) fs.writeFileSync(path.join(process.env.RUNNER_TEMP, 'avvisato'), ''); }, () => {});
  }
}
