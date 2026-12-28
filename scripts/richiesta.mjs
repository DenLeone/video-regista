// 🔒 Richiesta di un giro del Regista (22/12). Riga di comando di regista.yml:
//   node scripts/richiesta.mjs leggi [NOMI…]       i dati della richiesta (tutti, o solo quelli detti) → $RUNNER_TEMP/richiesta.env,
//                                                  che ogni step legge da sé: mai in `env:`, in $GITHUB_ENV o negli output
//   … | node scripts/richiesta.mjs annota NOME     cambia un dato per gli step dopo (es. la cartella col nome vero)
//   … | node scripts/richiesta.mjs lancia [--opaca]   avvia un altro giro con gli inputs (JSON) letti da stdin
// Con l'input `richiesta` i dati si chiedono al bot (NOTIFY_URL e NOTIFY_TOKEN, già usati per gli avvisi); coi vecchi
// input (Den, finché non passa al codice) si leggono dall'evento. Nel log non esce niente: solo «c'è / non c'è».
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ritentaConBackoff } from './resilienza.mjs';

const CODICE = /^[a-z0-9]{16,64}$/;
const evento = () => { try { return JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).inputs || {}; } catch { return {}; } };
const fileDati = () => path.join(process.env.RUNNER_TEMP || '/tmp', 'richiesta.env');

// da inputs del workflow a variabili del Regista
export function variabili(i = {}) {
  const v = (k) => String(i[k] ?? '');
  return {
    CARTELLA: v('cartella'), RICHIESTO: v('cartella'), ARCHIVIO: v('archivio'), CORREZIONE: v('correzione'),
    BRIEF_EXTRA: v('formato_uscita') ? `${v('brief')}. Formato: ${v('formato_uscita')}` : v('brief'),
    STILI_SCELTA: v('stili'), STYLE_ID: v('style_id'), TELEGRAM_FILE: v('telegram'), R2_ID: v('r2'),
  };
}
const riga = (k, v) => `export ${k}='${String(v).replaceAll("'", "'\\''")}'\n`;

// rete di sicurezza: se un comando scrive uno di questi testi, GitHub mette ***. Una riga alla volta; niente parole
// cortissime né soli numeri («97», «2026»): oscurerebbero mezzo log e gli output dei job
export const daOscurare = (testi) => [...new Set(testi.flatMap((t) => String(t || '').split(/\r?\n/)).map((t) => t.trim()))]
  .filter((t) => t.length >= 4 && !/^[\d\s.,:;/-]+$/.test(t));
const maschera = (...testi) => { for (const t of daOscurare(testi)) console.log(`::add-mask::${t.replaceAll('%', '%25')}`); };

export function annota(k, v) {
  maschera(v);
  fs.appendFileSync(fileDati(), riga(k, v), { mode: 0o600 });
}

// 28/12: attesa che raddoppia (2, 4, 8, 16, 20 s: ~50 s in tutto; prima 4 tentativi in 12 s, meno di un riavvio del bot). Si riprova solo
// quello che può passare da solo (rete, 429, 5xx); per il resto il motivo dice cosa controllare
const RIMEDI = { 401: 'NOTIFY_TOKEN non è quello del bot', 403: 'NOTIFY_TOKEN non è quello del bot', 404: 'NOTIFY_URL sbagliato o bot da aggiornare' };
async function alBot(opzioni, coda = '') {
  const url = process.env.NOTIFY_URL;
  if (!url) throw new Error('manca NOTIFY_URL');
  try {
    return await ritentaConBackoff(async () => {
      const r = await fetch(url.replace(/\/notify$/, `/richiesta${coda}`), {
        ...opzioni, headers: { 'content-type': 'application/json', 'x-regista-token': process.env.NOTIFY_TOKEN || '' }, signal: AbortSignal.timeout(15_000),
      });
      if (r.ok) return await r.json();
      throw Object.assign(new Error(`HTTP ${r.status}${RIMEDI[r.status] ? `: ${RIMEDI[r.status]}` : ''}`), { definitivo: r.status < 500 && r.status !== 429 });
    }, {
      tentativi: 6, baseMs: Number(process.env.RICHIESTA_ATTESA_MS || 2000), ritentaSe: (e) => !e.definitivo,
      onRetry: (e, i, ms) => console.log(`il bot non risponde (${motivo(e)}), riprovo ${i}/5 tra ${Math.round(ms / 1000)} s`),
    });
  } catch (e) { throw new Error(`il bot non risponde (${motivo(e)})`); }
}
// mai il messaggio di un errore di rete (può contenere l'indirizzo del bot): solo il tipo o il codice
const motivo = (e) => (/^HTTP /.test(e.message) ? e.message : e.cause?.code || e.name);

export async function leggi(solo = []) {
  const inputs = evento();
  let dati = {};
  if (inputs.richiesta) {
    if (!CODICE.test(inputs.richiesta)) throw new Error('codice della richiesta non valido');
    dati = (await alBot({}, `?id=${inputs.richiesta}`))[inputs.richiesta];
    if (!dati) throw new Error('richiesta scaduta o sconosciuta');
  }
  const v = variabili({ ...inputs, ...dati });
  maschera(...Object.entries(v).filter(([k]) => k !== 'STYLE_ID').map(([, x]) => x));
  fs.writeFileSync(fileDati(), Object.entries(v).filter(([k]) => !solo.length || solo.includes(k)).map(([k, x]) => riga(k, x)).join(''), { mode: 0o600 });
  // per gli `if:` degli step: solo «si» o niente
  const ce = { cartella: v.CARTELLA.trim(), correzione: v.CORREZIONE, stili: v.STILI_SCELTA, r2: v.R2_ID, telegram: v.TELEGRAM_FILE.replace(/^\[\]$/, '') };
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(ce).map(([k, x]) => `${k}=${x ? 'si' : ''}\n`).join(''));
  console.log(`richiesta letta (${inputs.richiesta ? 'dal bot, col codice' : 'dagli input'})`);
}

// un giro partito col codice ne lancia altri col codice; uno coi vecchi input li tiene (Den lo segue dal titolo).
// opaca: col codice comunque (le altre cartelle con VAI: nessuno le ha chieste per nome)
export async function lancia(inputs, { opaca = false } = {}) {
  let mandati = inputs;
  if ((opaca || evento().richiesta) && process.env.NOTIFY_URL) ({ inputs: mandati } = await alBot({ method: 'POST', body: JSON.stringify({ inputs }) }));
  const r = await fetch(`${process.env.GITHUB_API_URL || 'https://api.github.com'}/repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/regista.yml/dispatches`, {
    method: 'POST', headers: { authorization: `Bearer ${process.env.GH_TOKEN || process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
    body: JSON.stringify({ ref: process.env.GITHUB_REF_NAME || 'main', inputs: mandati }), signal: AbortSignal.timeout(30_000),
  });
  if (r.status !== 204) throw new Error(`GitHub ${r.status}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , cosa, nome, ...altri] = process.argv;
  try {
    if (cosa === 'leggi') await leggi([nome, ...altri].filter(Boolean));
    else if (cosa === 'annota') annota(nome, fs.readFileSync(0, 'utf8'));
    else if (cosa === 'lancia') await lancia(JSON.parse(fs.readFileSync(0, 'utf8')), { opaca: nome === '--opaca' });
    else throw new Error('uso: leggi | annota NOME | lancia [--opaca]');
  } catch (e) {
    console.log(`::error::richiesta del giro: ${e.message}`);
    process.exitCode = 1;
  }
}
