// 📰 Editoriale (7/12): un link mandato da Denis sul bot finisce nel piano su Drive
// (00 · Preparazione/piano-editoriale.json) col primo giorno libero. Dal 10/12 non c'è più il giro delle 09:00: il prossimo
// /carosello senza tema prende la voce più vecchia (scegliTema in genera.mjs).
//   - oggi solo se il giro di oggi non è ancora partito (prima delle 08:00 UTC) e oggi non ha già un tema
//   - sennò il primo giorno da domani senza un tema con la data
//   - lo stesso link già in coda: niente doppione, si risponde col giorno che ha già
//   - la nota di Denis (il «taglio» del carosello) va nel campo «nota»; aggiorna=true cambia solo la nota (Reply su Telegram)
// Si scrive solo dopo una copia (_piano-editoriale-prima.json); un piano che non si legge non si sovrascrive mai.
// Repo pubblico: link e nota arrivano dagli input del workflow letti dal file dell'evento (non finiscono nel log),
// e nel log solo conteggi.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { leggiTestoDrive } from '../scripts/drive-stato.mjs';
import { trovaLink } from './estrai-articolo.mjs';
import { avvisa } from './squadra.mjs';
import { perLog } from '../scripts/log-pubblico.mjs';

// come in genera.mjs (che non si importa: si porta dietro il render e il resto, qui non servono)
const REMOTE = process.env.RCLONE_REMOTE || 'gdrive';
const DIR_PREPARAZIONE = process.env.DIR_PREPARAZIONE || '00 · Preparazione';
const PIANO = 'piano-editoriale.json';
const oggiRoma = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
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
  if (gia) return { piano, data: gia.data || '', nuovo: false, voce: gia };
  const prese = new Set(lista.map(voce).map((v) => v.data).filter(Boolean));
  let data = oraUTC < ORA_GIRO_UTC && !prese.has(oggi) ? oggi : piu(oggi, 1);
  while (prese.has(data)) data = piu(data, 1);
  const nuova = { data, tema: url, ...(nota ? { nota } : {}), da: 'telegram' };
  const fuori = piano == null ? { temi: [nuova] } : Array.isArray(piano) ? [...piano, nuova] : { ...piano, temi: [...lista, nuova] };
  return { piano: fuori, data, nuovo: true };
}

// funzione pura: cambia la «nota» della voce con quel link (la vecchia «note» se ne va); trovata=false se il link non c'è
export function aggiornaNota(piano, url, nota) {
  const lista = piano == null ? [] : Array.isArray(piano) ? piano : Array.isArray(piano.temi) ? piano.temi : null;
  if (!lista) throw new Error('piano senza lista «temi»');
  const i = lista.findIndex((v) => stesso(trovaLink(typeof v === 'string' ? v : v?.tema)?.url, url));
  if (i < 0) return { piano, data: '', trovata: false };
  const { note, nota: _, ...resto } = typeof lista[i] === 'string' ? { tema: lista[i] } : lista[i];
  const voce = { ...resto, ...(nota ? { nota } : {}) };
  const nuova = lista.map((v, j) => (j === i ? voce : v));
  return { piano: Array.isArray(piano) ? nuova : { ...piano, temi: nuova }, data: voce.data || '', trovata: true };
}

const escHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const rigaTaglio = (nota) => (nota ? `\nTaglio: <i>${escHtml(nota.slice(0, 300))}</i>` : '');

// gli input del workflow dal file dell'evento: dall'env finirebbero nell'intestazione del passo, nel log pubblico
export function inputEvento(nome, env = process.env) {
  try { return String(JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).inputs?.[nome] ?? ''); } catch { return ''; }
}

const rclone = (...args) => String(execFileSync('rclone', args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 24 }));
const percorso = (nome) => `${REMOTE}:${DIR_PREPARAZIONE}/${nome}`;
// undefined = il file non c'è; lancia se c'è ma non si legge, anche per un errore di Drive (non va sovrascritto)
function leggiPiano() {
  const testo = leggiTestoDrive(() => rclone('cat', percorso(PIANO)));
  if (testo === null) return undefined;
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
  // la Squadra riconosce il messaggio di conferma dal link (per il Reply che cambia la nota): il link va solo a Telegram
  const avviso = (testo) => avvisa(testo, { extra: { url: trovato.url } });
  if (inputEvento('aggiorna') === 'true') {
    let piano;
    try { piano = leggiPiano(); } catch { await avvisa(`📰 Il piano su Drive (<b>${DIR_PREPARAZIONE}/${PIANO}</b>) non si legge (JSON rotto): non l'ho toccato, la nota è quella di prima.`); process.exit(1); }
    const esito = aggiornaNota(piano ?? null, trovato.url, nota);
    log(esito.trovata ? 'nota aggiornata' : 'link non nel piano');
    if (!esito.trovata) { await avviso('📰 Questo link non è più nel piano: nota non cambiata. Rimandalo da 📰 Editoriale.'); return; }
    rclone('copyto', percorso(PIANO), percorso('_piano-editoriale-prima.json'));
    const f = path.join(tmp, PIANO);
    fs.writeFileSync(f, JSON.stringify(esito.piano, null, 2) + '\n');
    rclone('copyto', f, percorso(PIANO));
    await avviso(`📝 Nota aggiornata nel piano${esito.data ? ` (in coda dal ${giorno(esito.data)})` : ''}.${nota ? rigaTaglio(nota) : '\nNota tolta: il carosello segue solo l\'articolo.'}`);
    return;
  }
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

  const taglio = rigaTaglio(esito.nuovo ? nota : (esito.voce?.nota || esito.voce?.note || ''));
  await avviso(`${esito.nuovo ? '📰 Link in coda: lo uso nel prossimo carosello (/carosello senza tema).' : '📰 Questo link era già in coda per un prossimo carosello.'}${taglio}\n<i>Rispondi a questo messaggio per cambiare la nota.</i>`);
}

export { main };
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(async (e) => {
    console.error('[editoriale-accoda] errore:', perLog(e));
    await avvisa(`📰 Link non messo in coda: ${String(e.message).replace(/[<>&]/g, '')}${process.env.RUN_URL ? `\n${process.env.RUN_URL}` : ''}`);
    process.exit(1);
  });
}
