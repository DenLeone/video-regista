// 📰 Editoriale (7/12): un link mandato da Denis sul bot finisce nel piano su Drive
// (00 · Preparazione/piano-editoriale.json) col primo giorno libero: il giro delle 09:00 di quel giorno lo usa.
//   - oggi solo se il giro di oggi non è ancora partito (prima delle 08:00 UTC) e oggi non ha già un tema
//   - sennò il primo giorno da domani senza un tema con la data
//   - lo stesso link già in coda: niente doppione, si risponde col giorno che ha già
// Si scrive solo dopo una copia (_piano-editoriale-prima.json); un piano che non si legge non si sovrascrive mai.
// Repo pubblico: link e nota arrivano dagli input del workflow letti dal file dell'evento (non finiscono nel log),
// e nel log solo conteggi.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { trovaLink } from './estrai-articolo.mjs';

// come in genera.mjs (che non si importa: si porta dietro three.js e il resto del render, qui non servono)
const REMOTE = process.env.RCLONE_REMOTE || 'gdrive';
const DIR_PREPARAZIONE = process.env.DIR_PREPARAZIONE || '00 · Preparazione';
const PIANO = 'piano-editoriale.json';
const oggiRoma = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
async function avvisa(testo) {
  if (!process.env.NOTIFY_URL) return;
  await fetch(process.env.NOTIFY_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-regista-token': process.env.NOTIFY_TOKEN || '' },
    body: JSON.stringify({ tipo: 'avviso', nome: 'Editoriale', testo }) }).catch(() => {});
}
const ORA_GIRO_UTC = 8; // editoriale-genera.yml: cron '0 8 * * *'
const log = (...a) => console.log('[editoriale-accoda]', ...a);

const piu = (data, giorni) => { const d = new Date(`${data}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + giorni); return d.toISOString().slice(0, 10); };
const stesso = (a, b) => String(a || '').trim().replace(/\/+$/, '').toLowerCase() === String(b || '').trim().replace(/\/+$/, '').toLowerCase();

// funzione pura: { piano (stessa forma di prima), data, nuovo }
export function accodaAlPiano(piano, { url, nota = '' }, { oggi, oraUTC }) {
  const lista = piano == null ? [] : Array.isArray(piano) ? piano : Array.isArray(piano.temi) ? piano.temi : null;
  if (!lista) throw new Error('piano senza lista «temi»');
  const voce = (v) => (typeof v === 'string' ? { tema: v } : v || {});
  const gia = lista.map(voce).find((v) => stesso(trovaLink(v.tema)?.url, url));
  if (gia) return { piano, data: gia.data || '', nuovo: false };
  const prese = new Set(lista.map(voce).map((v) => v.data).filter(Boolean));
  let data = oraUTC < ORA_GIRO_UTC && !prese.has(oggi) ? oggi : piu(oggi, 1);
  while (prese.has(data)) data = piu(data, 1);
  const nuova = { data, tema: url, ...(nota ? { note: nota } : {}), da: 'telegram' };
  const fuori = piano == null ? { temi: [nuova] } : Array.isArray(piano) ? [...piano, nuova] : { ...piano, temi: [...lista, nuova] };
  return { piano: fuori, data, nuovo: true };
}

// gli input del workflow dal file dell'evento: dall'env finirebbero nell'intestazione del passo, nel log pubblico
export function inputEvento(nome, env = process.env) {
  try { return String(JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).inputs?.[nome] ?? ''); } catch { return ''; }
}

const rclone = (...args) => String(execFileSync('rclone', args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 24 }));
const percorso = (nome) => `${REMOTE}:${DIR_PREPARAZIONE}/${nome}`;
// undefined = il file non c'è; lancia se c'è ma non si legge (non va sovrascritto)
function leggiPiano() {
  let testo;
  try { testo = rclone('cat', percorso(PIANO)); } catch { return undefined; }
  if (!testo.trim()) return null;
  return JSON.parse(testo);
}

const ATTESA = Number(process.env.ACCODA_ATTESA_MS ?? 20_000);

const giorno = (data) => new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${data}T12:00:00Z`));

async function main() {
  const trovato = trovaLink(inputEvento('url') || process.env.URL_ARTICOLO || '');
  if (!trovato) { log('nessun link valido'); process.exit(1); }
  const nota = (inputEvento('nota') || process.env.NOTA || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  const ora = new Date();
  const quando = { oggi: oggiRoma(ora), oraUTC: ora.getUTCHours() };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'accoda-'));
  let esito;
  // due giri dello stesso workflow possono leggere insieme il piano: dopo aver scritto si aspetta, si rilegge, e se
  // il link non c'è (l'ha sovrascritto l'altro giro) si riprova
  for (let prova = 1; prova <= 3; prova++) {
    let piano;
    try { piano = leggiPiano(); } catch { await avvisa(`📰 Il piano su Drive (<b>${DIR_PREPARAZIONE}/${PIANO}</b>) non si legge (JSON rotto): non l'ho toccato e il link non è in coda.`); process.exit(1); }
    esito = accodaAlPiano(piano ?? null, { url: trovato.url, nota }, quando);
    if (!esito.nuovo) break;
    if (piano !== undefined) rclone('copyto', percorso(PIANO), percorso('_piano-editoriale-prima.json'));
    const f = path.join(tmp, PIANO);
    fs.writeFileSync(f, JSON.stringify(esito.piano, null, 2) + '\n');
    rclone('copyto', f, percorso(PIANO));
    await new Promise((r) => setTimeout(r, ATTESA)); // lascia scrivere un giro partito insieme, poi controlla
    const dopo = accodaAlPiano(leggiPiano() ?? null, { url: trovato.url }, quando);
    if (!dopo.nuovo) { esito.data = dopo.data; break; }
    log(`il link non è nel piano dopo la scrittura: riprovo (${prova}/3)`);
  }
  const voci = Array.isArray(esito.piano) ? esito.piano.length : esito.piano.temi.length;
  log(`${esito.nuovo ? 'in coda' : 'già in coda'}; voci nel piano: ${voci}`);
  const quale = esito.data ? `${esito.data === quando.oggi ? 'oggi' : giorno(esito.data)} alle 09:00` : 'al primo giro libero';
  await avvisa(esito.nuovo ? `📰 Link in coda: il carosello esce ${quale}.` : `📰 Questo link era già in coda: carosello ${quale}.`);
}

export { main };
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(async (e) => {
    console.error('[editoriale-accoda] errore:', e.message);
    await avvisa(`📰 Link non messo in coda: ${String(e.message).replace(/[<>&]/g, '')}${process.env.RUN_URL ? `\n${process.env.RUN_URL}` : ''}`);
    process.exit(1);
  });
}
