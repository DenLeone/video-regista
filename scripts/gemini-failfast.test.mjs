// Fail-fast di Gemini nella regia (11/12, Step 2). Nei giri del 11/12 la regia costava 4:27–7:40: un modello in
// timeout si riprovava (90 s + 5 + 90 s) e la rilettura pure, sempre scaduta. Ora un timeout passa subito al
// modello dopo, la rilettura ha un solo tentativo dentro il budget della fase, e ogni attesa finisce nel log
// strutturato ([ai] {...}) e nella riga dei tempi.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import {
  ATTESE_AI, GEMINI_TIMEOUT_MS, RILETTURA_MIN_MS, TETTO_REGIA_MS, WORK, azzeraQuoteGiorno, chiamaGemini, chiediRegia, esitoDaMotivo, rigaAttese,
  riletturaAccesa,
} from './regista.mjs';

const scaduto = () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); };
const risposta = (oggetto) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(oggetto) }] } }] });

function conAmbiente(fn) {
  return async () => {
    const env = process.env;
    const salva = { fetch: globalThis.fetch, env: { ...env } };
    const fileRegia = `${WORK}/regia.json`;
    const primaRegia = fs.existsSync(fileRegia) ? fs.readFileSync(fileRegia, 'utf8') : null;
    fs.mkdirSync(WORK, { recursive: true });
    azzeraQuoteGiorno();
    ATTESE_AI.length = 0;
    try {
      Object.assign(env, { GEMINI_API_KEY: 'prova', PATH: '/percorso-che-non-esiste' });
      for (const k of ['REGISTA_AI', 'NOTIFY_URL', 'GEMINI_API_KEY_GRATIS', 'CLAUDE_CODE_OAUTH_TOKEN', 'REGISTA_RILETTURA']) delete env[k];
      await fn();
    } finally {
      globalThis.fetch = salva.fetch;
      for (const k of Object.keys(env)) if (!(k in salva.env)) delete env[k];
      Object.assign(env, salva.env);
      if (primaRegia === null) fs.rmSync(fileRegia, { force: true }); else fs.writeFileSync(fileRegia, primaRegia);
      azzeraQuoteGiorno();
      ATTESE_AI.length = 0;
    }
  };
}

test('numeri del fail-fast: 90 s a chiamata, budget regia 5 minuti, rilettura solo con 60 s di margine', () => {
  assert.equal(GEMINI_TIMEOUT_MS, 90_000);
  assert.equal(TETTO_REGIA_MS, 5 * 60_000);
  assert.equal(RILETTURA_MIN_MS, 60_000);
  assert.equal(esitoDaMotivo('non risponde (timeout 90 s)'), 'timeout');
  assert.equal(esitoDaMotivo('tempo massimo del giro finito'), 'budget');
  assert.equal(esitoDaMotivo('sovraccarico (503)'), 'errore');
});

test('timeout: nessun secondo tentativo sullo stesso modello', conAmbiente(async () => {
  let chiamate = 0;
  globalThis.fetch = async () => { chiamate += 1; scaduto(); };
  const t = Date.now();
  const esito = await chiamaGemini('gemini-3.8-flash', '{}', {});
  assert.equal(chiamate, 1, 'prima: 2 chiamate e 5 s di attesa in mezzo');
  assert.equal(esito.timeout, true);
  assert.match(esito.motivo, /timeout 90 s/);
  assert.ok(Date.now() - t < 1000, 'niente attesa prima di passare al modello dopo');
}));

test('errore di rete veloce (non timeout): resta un secondo tentativo', conAmbiente(async () => {
  let chiamate = 0;
  globalThis.fetch = async () => { chiamate += 1; if (chiamate === 1) throw new TypeError('fetch failed'); return Response.json({}); };
  const esito = await chiamaGemini('gemini-3.8-flash', '{}', {});
  assert.equal(chiamate, 2);
  assert.ok(esito.risposta);
}));

// Denis 11/12: la rilettura è spenta di base (0 interventi utili su 6 giri, 60–185 s a video): nessuna chiamata AI,
// ma una riga [ai] che dice che è spenta e quanti difetti restano
test('rilettura spenta di base: nessuna chiamata AI, scritta nel log e nella riga tempi', conAmbiente(async () => {
  assert.equal(riletturaAccesa({}), false);
  assert.equal(riletturaAccesa({ REGISTA_RILETTURA: '1' }), true);
  process.env.GEMINI_MODELLI = 'gemini-3.8-flash';
  const chiamate = [];
  const regia = { titolo: 'Prova', sequenza: [{ frase: 'Ciao a tutti.' }] };
  globalThis.fetch = async (u, init) => {
    if (String(u).includes(':countTokens')) return Response.json({ totalTokens: 10 });
    chiamate.push(JSON.parse(init.body).contents.length > 1 ? 'rilettura' : 'regia');
    return risposta(regia);
  };
  const log = [];
  const primaLog = console.log;
  console.log = (...a) => { log.push(a.join(' ')); };
  try {
    const r = await chiediRegia('materiale finto', [], null, () => ({ avvisi: ['F004 lasciata a metà: continua in F005'] }));
    assert.deepEqual(r.regia, regia);
  } finally { console.log = primaLog; }
  assert.deepEqual(chiamate, ['regia'], 'una sola chiamata: la regia');
  assert.deepEqual(ATTESE_AI.map((e) => [e.fase, e.esito]), [['regia', 'ok'], ['rilettura', 'spenta']]);
  assert.match(ATTESE_AI[1].motivo, /spenta di base \(REGISTA_RILETTURA=1 la riaccende\), difetti tenuti: 1/);
  assert.ok(log.some((l) => /\[ai\] \{"fase":"rilettura".*"esito":"spenta"/.test(l)));
  assert.match(rigaAttese(), /rilettura 3\.8 Flash spenta 0 s/);
}));

test('regia: primario in timeout → subito il secondo; rilettura (riaccesa) scaduta → un tentativo, regia del primo giro, tutto nel log', conAmbiente(async () => {
  process.env.REGISTA_RILETTURA = '1';
  process.env.GEMINI_MODELLI = 'gemini-3.8-flash,gemini-3.7-flash';
  const chiamate = [];
  const regia = { titolo: 'Prova', sequenza: [{ frase: 'Ciao a tutti.' }] };
  globalThis.fetch = async (u, init) => {
    const url = String(u);
    if (url.includes(':countTokens')) return Response.json({ totalTokens: 10 });
    const modello = /models\/([^:]+):/.exec(url)[1];
    const rilettura = JSON.parse(init.body).contents.length > 1;
    chiamate.push(`${modello}${rilettura ? ' rilettura' : ''}`);
    if (modello === 'gemini-3.8-flash' || rilettura) scaduto();
    return risposta(regia);
  };
  const log = [];
  const primaLog = console.log;
  console.log = (...a) => { log.push(a.join(' ')); };
  let r;
  try {
    r = await chiediRegia('materiale finto', [], null, () => ({ avvisi: ['F004 lasciata a metà: continua in F005'] }));
  } finally { console.log = primaLog; }
  assert.deepEqual(r.regia, regia);
  assert.deepEqual(chiamate, ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.7-flash rilettura'], 'una chiamata per passo, nessun retry');
  assert.deepEqual(ATTESE_AI.map((e) => [e.fase, e.modello, e.esito, e.poi || null]), [
    ['regia', 'gemini-3.8-flash', 'timeout', 'gemini-3.7-flash'],
    ['regia', 'gemini-3.7-flash', 'ok', null],
    ['rilettura', 'gemini-3.7-flash', 'timeout', null],
  ]);
  const strutturate = log.filter((l) => l.includes('[ai] {'));
  assert.equal(strutturate.length, 3, 'ogni attesa ha la sua riga JSON');
  const prima = JSON.parse(strutturate[0].slice(strutturate[0].indexOf('{')));
  assert.equal(prima.modello, 'gemini-3.8-flash');
  assert.equal(typeof prima.attesa_s, 'number');
  assert.match(prima.motivo, /timeout/);
  assert.ok(log.some((l) => /rilettura non riuscita: .*tengo la regia del primo giro/.test(l)));
  assert.match(rigaAttese(), /^regia 3\.8 Flash timeout 0 s → 3\.7 Flash, regia 3\.7 Flash ok 0 s, rilettura 3\.7 Flash timeout 0 s$/);
}));

test('rilettura (riaccesa) senza margine nel budget: saltata e scritta, mai in silenzio', conAmbiente(async () => {
  process.env.REGISTA_RILETTURA = '1';
  process.env.GEMINI_MODELLI = 'gemini-3.8-flash';
  const regia = { titolo: 'Prova', sequenza: [{ frase: 'Ciao a tutti.' }] };
  const veroNow = Date.now;
  let base = veroNow();
  let chiamate = 0;
  globalThis.fetch = async (u) => {
    if (String(u).includes(':countTokens')) return Response.json({ totalTokens: 10 });
    chiamate += 1;
    base += TETTO_REGIA_MS - 30_000; // la prima regia «dura» 4:30: restano 30 s
    return risposta(regia);
  };
  Date.now = () => base;
  try {
    const r = await chiediRegia('materiale finto', [], null, () => ({ avvisi: ['F004 lasciata a metà: continua in F005'] }));
    assert.deepEqual(r.regia, regia);
  } finally { Date.now = veroNow; }
  assert.equal(chiamate, 1, 'la rilettura non parte');
  const ril = ATTESE_AI.find((e) => e.fase === 'rilettura');
  assert.equal(ril.esito, 'saltata');
  assert.match(ril.motivo, /budget regia: restano \d+ s/);
}));
