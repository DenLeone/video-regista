// 🎬 Regista di notte (30/12, scelto da Denis): trova da solo le storie nel girato mai montato e la mattina fa trovare nel bot al massimo 3 Reel.
//   giro   raccoglie le storie trovate dal PC, ne sceglie al massimo QUANTI (3), prepara le cartelle in 01 e lancia il Regista; poi rifà la coda del PC
//   coda   solo raccolta e coda: quando si accende e col tasto Aggiorna · spegni svuota la coda, così il PC si ferma
// Chi fa cosa: il cloud ha l'elenco di Drive e decide; il PC (pc/storie.mjs, Whisper e Ollama) ascolta e trova; il bot (telegram/src/notte.ts) tiene ✅ e ❌.
// A PC spento si montano le storie già pronte (fino a RISERVA da parte). Se non c'è niente di buono non si monta niente e si dice.
// Non pubblica mai. Costo zero: il Regista parte con chi = «Notte», e regista.yml gli dà solo la chiave Gemini gratuita e niente ElevenLabs.
// «Mai due volte lo stesso materiale»: fuori i file montati (registri di 05), quelli collegati in 01, 02 e 03, e quelli già presi da una notte.
// Il girato resta dov'è: in 01 ci sono collegamenti, come in ogni lancio da 05. Stato in 00 · Preparazione/_notte. Repo PUBBLICO: nei log solo numeri.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BROLL, giaMontati, idVero, MAPPA, nomeLibero, PARLATO, pulisci, REGISTRO } from './archivio.mjs';
import { DIR_EDITARE } from './cartelle.mjs';
import { leggiJsonDrive } from './drive-stato.mjs';
import { perLog } from './log-pubblico.mjs';
import { A_NOTTE, gusti, RISERVA, scegli } from './notte-regole.mjs';
import { ritentaConBackoff } from './resilienza.mjs';
import { ARCHIVIO, ATTESA_CARICAMENTO_MS, fileInUso, leggiJson, rclone, remoto, scriviJson, VIDEO } from './riordino.mjs';

const DIR = `${process.env.DIR_PREPARAZIONE || '00 · Preparazione'}/_notte`, FATTI = process.env.DIR_FATTI || '02 · Fatti', PUBBLICARE = process.env.DIR_PUBBLICARE || '03 · Da pubblicare';
export const STATO_NOTTE = `${DIR}/stato.json`, CODA_NOTTE = `${DIR}/coda.json`, STORIE_NOTTE = `${DIR}/storie`, TESTI_NOTTE = `${DIR}/testi`;
export const LIMITI = { clip: 8, gruppi: 12, byteFile: 8e9, byteGruppo: 15e9, mute: 6, byteMute: 2e9 }; // un gruppo = le clip che il PC ascolta insieme
const log = (...a) => console.log('[notte]', ...a);
// un video finito rimasto in 05 non è girato: lo dice il nome (e, sul PC, i fotogrammi)
const FINITO = /FINALE|export|capcut|montato|definitiv|sottotitol|itsblackden| - (?:GANCIO|SFIDA|PROVA|COPERTINA|DAVINCI)\b/i;

/** righe di `lsjson -R --hash` di 05 → i video mai montati che si possono ascoltare. usati = ID di Drive già in un video, presi = MD5 già scelti da una notte */
export function daAscoltare(elenco, { montati = new Set(), protetti = new Set(), usati = new Set(), presi = {}, ora = Date.now() } = {}) {
  const inUso = (p) => [...protetti].some((x) => p === x || p.startsWith(`${x.replace(/\/$/, '')}/`)), ultimo = {}, md5Usati = new Set(), visti = new Set(), out = [];
  for (const f of elenco) {
    const dir = f.Path.slice(0, f.Path.lastIndexOf('/')); if (f.ModTime > (ultimo[dir] || '')) ultimo[dir] = f.ModTime;
    // la copia di un file montato è lo stesso materiale
    if (montati.has(f.Path) || usati.has(idVero(f.ID)) || f.Path.split('/').includes(PARLATO)) md5Usati.add(f.Hashes?.md5?.toLowerCase());
  }
  for (const f of [...elenco].sort((a, b) => (a.Path < b.Path ? -1 : 1))) {
    const pezzi = f.Path.split('/'), dir = pezzi.slice(0, -1), md5 = f.Hashes?.md5?.toLowerCase(), id = String(f.ID || '');
    if (!dir.length || dir.some((x) => /^[_.]/.test(x) || x === BROLL || x === PARLATO) || !VIDEO.test(f.Path) || FINITO.test(pezzi.at(-1))) continue;
    if (!md5 || !id || id.includes('\t') || md5Usati.has(md5) || presi[md5] || visti.has(md5) || inUso(f.Path) || !(f.Size > 0 && f.Size <= LIMITI.byteFile)) continue;
    if (ora - Date.parse(ultimo[dir.join('/')]) < ATTESA_CARICAMENTO_MS) continue; // forse sta ancora arrivando
    visti.add(md5); out.push({ id, md5, path: f.Path, dir: dir.join('/'), prodotto: pezzi[0], byte: f.Size, mod: String(f.ModTime || '') });
  }
  return out;
}

/** I gruppi da ascoltare: le clip vicine nel tempo della stessa cartella, una cartella a turno, prima le più recenti. */
export function gruppi(file) {
  const per = new Map(); for (const f of [...file].sort((a, b) => (a.mod < b.mod ? 1 : a.mod > b.mod ? -1 : a.path < b.path ? -1 : 1))) per.set(f.dir, [...(per.get(f.dir) || []), f]);
  const code = [...per.values()].map((lista) => {
    const g = [[]]; let peso = 0;
    for (const f of lista) { if (g.at(-1).length >= LIMITI.clip || (g.at(-1).length && peso + f.byte > LIMITI.byteGruppo)) { g.push([]); peso = 0; } g.at(-1).push(f); peso += f.byte; }
    return g;
  }), out = [];
  for (let i = 0; code.some((g) => g[i]); i++) for (const g of code) if (g[i]) out.push({ chiave: crypto.createHash('sha1').update(g[i].map((f) => f.md5).sort().join()).digest('hex').slice(0, 20), prodotto: g[i][0].prodotto, file: g[i].map(({ md5, path: p, mod }) => ({ md5, path: p, mod })) });
  return out;
}

const mese = (iso) => new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', month: 'long', year: 'numeric' }).format(new Date(iso));
/** Il brief del Regista: cosa raccontare con parole già dette. Niente punti dentro le frasi citate: nel brief il punto chiude un campo. */
export function briefNotte(s) {
  const cita = (t, n) => String(t).replace(/[«»"\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n).replace(/[.!]+/g, ',').replace(/,\s*$/, '');
  return ['Stile: blackden-v1', 'Durata: 30-45 s', 'Motion graphic: no',
    `Note: aggancio con la frase «${cita(s.gancio, 160)}». Racconta solo questo, con le sue parole: «${cita(s.testo, 380)}». Non aggiungere fatti, prezzi o novità che nel girato non sono detti${s.girato ? `; il girato è di ${mese(s.girato)}, quindi niente «nuovo» o «appena uscito»` : ''}`].join('. ');
}

// ───────────── Drive e bot ─────────────
const bot = (opz = {}) => ritentaConBackoff(async () => {
  const r = await fetch(process.env.NOTIFY_URL.replace(/\/notify$/, '/notte'), { ...opz, headers: { 'content-type': 'application/json', 'x-regista-token': process.env.NOTIFY_TOKEN || '' }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`il bot risponde HTTP ${r.status}`);
  return r;
}, { tentativi: 4, baseMs: Number(process.env.RICHIESTA_ATTESA_MS || 2000) });
const nomiIn = (dir, cosa) => leggiJsonDrive(() => rclone('lsjson', remoto(dir), cosa), []);
/** ID dei file di 05 già finiti in una cartella di lavoro: lì ci sono collegamenti, «<ID del file>\t<ID del collegamento>» */
const collegati = () => new Set([DIR_EDITARE, FATTI, PUBBLICARE].flatMap((d) => leggiJsonDrive(() => rclone('lsjson', '-R', '--files-only', '--fast-list', remoto(d)), [])).map((f) => idVero(f.ID)).filter(Boolean));

/** Le risposte del PC. Una scritta a metà si prende la volta dopo. */
function raccogli() {
  const nomi = nomiIn(STORIE_NOTTE, '--files-only').map((f) => f.Name).filter((n) => /^[0-9a-f]{20}\.json$/.test(n)), out = new Map(); if (!nomi.length) return out;
  const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'notte-')), lista = path.join(dir, 'lista.txt'), qui = path.join(dir, 'r');
  try {
    fs.writeFileSync(lista, `${nomi.join('\n')}\n`); fs.mkdirSync(qui);
    rclone('copy', remoto(STORIE_NOTTE), qui, '--files-from-raw', lista, '--transfers', '16');
    for (const n of nomi) try { const r = JSON.parse(fs.readFileSync(path.join(qui, n), 'utf8')); if (Array.isArray(r.storie)) out.set(n.slice(0, 20), r); } catch { /* la volta dopo */ }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  return out;
}

/** La cartella in 01 coi collegamenti e la mappa, come un lancio da 05 (archivio.mjs): a fine montaggio il Regista segna i file nel registro del prodotto */
function prepara(s, file, occupati) {
  const nome = nomeLibero(pulisci(`${s.prodotto} · ${s.titolo}`).slice(0, 80).trim(), occupati), mappa = [], usati = new Set(); occupati.push(nome);
  for (const f of file) {
    const base = pulisci(f.path.split('/').pop()); let chi = base; for (let k = 2; usati.has(chi.toLowerCase()); k++) chi = `${k} - ${base}`;
    usati.add(chi.toLowerCase());
    rclone('backend', 'shortcut', remoto(''), `${ARCHIVIO}/${f.path}`, `${DIR_EDITARE}/${nome}/${chi}`);
    mappa.push({ chi, file: `${ARCHIVIO}/${f.path}`, size: f.byte, id: f.id });
  }
  scriviJson(`${DIR_EDITARE}/${nome}/${MAPPA}`, { sorgente: s.prodotto, prodotto: s.prodotto, file: mappa });
  return nome;
}

export async function giro(modo, { quante = A_NOTTE, lancia, adesso = Date.now() } = {}) {
  const stato = { presi: {}, ...leggiJson(STATO_NOTTE, {}) };
  if (modo === 'spegni') { scriviJson(CODA_NOTTE, { gruppi: [] }); await bot({ method: 'POST', body: JSON.stringify({ tipo: 'spento' }) }); log('spento'); return; }
  const { voti = [] } = await (await bot()).json(), g = gusti(voti); // senza i gusti non si sceglie: se il bot non risponde il giro si ferma
  const elenco = leggiJsonDrive(() => rclone('lsjson', '-R', '--files-only', '--hash', '--fast-list', remoto(ARCHIVIO)), []), registri = {};
  for (const r of elenco.filter((x) => x.Path.endsWith(`/${REGISTRO}`))) registri[r.Path] = leggiJson(`${ARCHIVIO}/${r.Path}`, {}, 'un registro di 05');
  const file = daAscoltare(elenco, { montati: giaMontati(registri), protetti: fileInUso(), usati: collegati(), presi: stato.presi, ora: adesso }).filter((f) => !g.bloccati.includes(f.prodotto));
  const perMd5 = new Map(file.map((f) => [f.md5, f])), risposte = raccogli();
  const buone = () => [...risposte.values()].flatMap((r) => r.storie.map((s) => ({ ...s, muti: r.muti || [] }))).filter((s) => s.file.length && s.file.every((f) => perMd5.has(f.md5) && !stato.presi[f.md5] && perMd5.get(f.md5).prodotto === s.prodotto));
  const montati = [];
  if (modo === 'giro') {
    if (!process.env.GEMINI_API_KEY_GRATIS) throw new Error('manca la chiave gratuita di Gemini'); // senza, regista.yml userebbe quella a pagamento
    const occupati = [DIR_EDITARE, FATTI].flatMap((d) => nomiIn(d, '--dirs-only').map((x) => x.Name));
    for (const s of scegli(buone(), { gusti: g, quante, ora: adesso })) {
      const parlate = s.file.map((f) => perMd5.get(f.md5)); let peso = 0;
      // le riprese mute dello stesso gruppo servono da B-roll
      const mute = s.muti.map((m) => perMd5.get(m)).filter((f) => f && !stato.presi[f.md5] && (peso += f.byte) <= LIMITI.byteMute).slice(0, LIMITI.mute);
      // prima si segna, poi si monta: se il giro cade qui il materiale non esce due volte
      for (const f of parlate) stato.presi[f.md5] = new Date(adesso).toISOString();
      scriviJson(STATO_NOTTE, stato);
      const m = { id: s.id, prodotto: s.prodotto, tipo: s.tipo, titolo: s.titolo, gancio: s.gancio.slice(0, 200), girato: s.girato, cartella: '', partito: false };
      try { m.cartella = prepara(s, [...parlate, ...mute], occupati); await lancia({ cartella: m.cartella, brief: briefNotte(s).slice(0, 900), origine: '97', macchine: '4', chi: 'Notte' }); m.partito = true; } catch (e) { log(`un Reel non è partito: ${perLog(e)}`); }
      montati.push(m);
    }
  }
  // la coda del PC: solo le clip che non ha già ascoltato; con abbastanza storie da parte si riposa
  const pronte = scegli(buone(), { gusti: g, quante: 99, ora: adesso }), visti = new Set([...risposte.values()].flatMap((r) => r.visti || [])), mancano = gruppi(file.filter((f) => !stato.presi[f.md5] && !visti.has(f.md5)));
  const titoli = (f) => voti.filter(f).slice(-5).map((v) => v.titolo);
  scriviJson(CODA_NOTTE, { quando: new Date(adesso).toISOString(), esempi: { si: titoli((v) => v.voto === 'si'), no: titoli((v) => v.motivo === 'storia') }, gruppi: pronte.length >= RISERVA ? [] : mancano.slice(0, LIMITI.gruppi) });
  const secondi = [...risposte.values()].map((r) => r.sec).filter((x) => x > 0);
  log(`${file.length} clip mai montate, gruppi da ascoltare ${mancano.length}, storie pronte ${pronte.length}, montaggi avviati ${montati.filter((m) => m.partito).length} su ${montati.length}`);
  await bot({ method: 'POST', body: JSON.stringify({ tipo: modo, montati, clip: file.length, mancano: mancano.length, pronte: pronte.length, ascoltati: risposte.size, ultimoPc: [...risposte.values()].map((r) => r.quando || '').sort().at(-1) || '',
    secondi: secondi.length ? Math.round(secondi.reduce((a, b) => a + b, 0) / secondi.length) : 0, storie: pronte.slice(0, 5).map((s) => ({ titolo: s.titolo, prodotto: s.prodotto, gancio: s.gancio.slice(0, 160) })) }) });
  if (montati.some((m) => !m.partito)) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const modo = process.env.MODO || 'giro', quante = Math.min(A_NOTTE, Math.max(1, Math.trunc(Number(process.env.QUANTI)) || A_NOTTE));
  try {
    if (!['giro', 'coda', 'spegni'].includes(modo)) throw new Error('modo sconosciuto');
    const { lancia } = await import('./richiesta.mjs');
    await giro(modo, { quante, lancia: (i) => lancia(i, { opaca: true }) });
  } catch (e) {
    log(`errore: ${perLog(e)}`); process.exitCode = 1;
    await bot({ method: 'POST', body: JSON.stringify({ tipo: 'errore', testo: perLog(e) }) }).catch(() => {});
  }
}
