// Fail-fast di Gemini nella regia (11/12, Step 2). Nei giri del 11/12 la regia costava 4:27–7:40: un modello in
// timeout si riprovava (90 s + 5 + 90 s) e la rilettura pure, sempre scaduta. Ora un timeout passa subito al
// modello dopo, la rilettura ha un solo tentativo dentro il budget della fase, e ogni attesa finisce nel log
// strutturato ([ai] {...}) e nella riga dei tempi.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import {
  ATTESE_AI, GEMINI_TIMEOUT_MS, RILETTURA_MIN_MS, TETTO_REGIA_MS, WORK, azzeraQuoteGiorno, chiamaGemini, chiediRegia, esitoDaMotivo, rigaAttese,
  riletturaAccesa, SOGLIA_BASE_MS, aggiungiLatenze, attesaRiprova, chiamaAScaletta, sogliaRiserva,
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

// 28/12: modelli a scaletta. `ms` = quanto ci mette ogni modello; un modello annullato si ferma subito come fa fetch
const conTempi = (ms) => {
  const chieste = [], annullate = [];
  globalThis.fetch = (u, { signal }) => {
    const m = /models\/([^:]+):/.exec(String(u))[1];
    chieste.push(m);
    return new Promise((ok, ko) => {
      const v = ms[m];
      const t = setTimeout(() => (typeof v === 'number' ? ok(risposta({ da: m })) : ok(new Response('x', { status: v.stato }))), typeof v === 'number' ? v : 1);
      signal.addEventListener('abort', () => { clearTimeout(t); annullate.push(m); ko(signal.reason); });
    });
  };
  return { chieste, annullate };
};
const TRE = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'];

test('scaletta: il primo risponde entro la soglia → nessuna chiamata in più', conAmbiente(async () => {
  const f = conTempi({ [TRE[0]]: 10 });
  const r = await chiamaAScaletta(TRE, '{}', {}, { soglia: 80 });
  await new Promise((ok) => setTimeout(ok, 120));
  assert.equal(r.modello, TRE[0]); assert.deepEqual(f.chieste, [TRE[0]]); assert.deepEqual(r.persi, []); assert.equal(r.provati, 1);
}));

test('scaletta: il primo è fermo → dopo la soglia risponde il secondo e il primo si annulla', conAmbiente(async () => {
  const f = conTempi({ [TRE[0]]: 5000, [TRE[1]]: 20 });
  const detti = [];
  const r = await chiamaAScaletta(TRE, '{}', {}, { soglia: 60, alProssimo: (x) => detti.push(x) });
  assert.equal(r.modello, TRE[1]); assert.ok(r.esito.risposta);
  assert.deepEqual(f.chieste, TRE.slice(0, 2)); assert.deepEqual(f.annullate, [TRE[0]]);
  assert.deepEqual(r.persi.map((p) => [p.modello, p.esito, p.poi]), [[TRE[0], 'superata', TRE[1]]]);
  assert.equal(detti[0].insieme, true);
}));

test('scaletta: il primo è solo lento e arriva per primo → vince lui, la regia migliore non si butta', conAmbiente(async () => {
  conTempi({ [TRE[0]]: 90, [TRE[1]]: 5000 });
  const r = await chiamaAScaletta(TRE, '{}', {}, { soglia: 50 });
  assert.equal(r.modello, TRE[0]); assert.equal(r.persi[0].modello, TRE[1]);
}));

test('scaletta: errore definitivo → il prossimo parte subito, senza aspettare la soglia; tutti giù → un solo esito finale', conAmbiente(async () => {
  conTempi({ [TRE[0]]: { stato: 404 }, [TRE[1]]: 5 });
  const t = Date.now();
  const r = await chiamaAScaletta(TRE, '{}', {}, { soglia: 5000 });
  assert.equal(r.modello, TRE[1]); assert.ok(Date.now() - t < 1000);
  conTempi(Object.fromEntries(TRE.map((m) => [m, { stato: 404 }])));
  const giu = await chiamaAScaletta(TRE, '{}', {}, { soglia: 5000 });
  assert.equal(giu.esito.motivo, 'modello non disponibile'); assert.equal(giu.provati, 3);
  assert.deepEqual(giu.persi.map((p) => p.poi), [TRE[1], TRE[2], null]);
}));

test('soglia: 55 s finché non ci sono misure, poi segue i tempi veri tra 40 e 70 s', () => {
  assert.equal(sogliaRiserva([30, 40]), SOGLIA_BASE_MS);
  assert.equal(sogliaRiserva(Array(20).fill(20)), 40_000);
  assert.equal(sogliaRiserva(Array(20).fill(85)), 70_000);
  // le 43 regie riuscite dei log dal 10 al 28/12
  const vere = [16, 21, 21, 22, 24, 25, 25, 26, 27, 28, 28, 30, 31, 32, 33, 33, 34, 34, 35, 36, 36, 37, 37, 37, 40, 40, 40, 41, 42, 44, 46, 46, 47, 47, 47, 50, 51, 53, 54, 60, 65, 78, 81];
  assert.equal(sogliaRiserva(vere), 55_000);
  assert.deepEqual(aggiungiLatenze({ a: Array(30).fill(1) }, [{ modello: 'a', ms: 41_300 }, { modello: 'b', ms: 90_000 }]), { a: [...Array(29).fill(1), 41], b: [90] });
});

test('riprove: attesa che raddoppia, e con un solo tentativo nessuna attesa a vuoto', conAmbiente(async () => {
  assert.deepEqual([1, 2].map((n) => attesaRiprova(n, 0)), [2000, 4000]);
  let n = 0;
  globalThis.fetch = async () => { n++; return new Response('x', { status: 503 }); };
  const t = Date.now();
  const e = await chiamaGemini('gemini-3.8-flash', '{}', {}, { tentativi: 1 });
  assert.equal(n, 1); assert.equal(e.motivo, 'sovraccarico (503)'); assert.ok(Date.now() - t < 500);
}));
