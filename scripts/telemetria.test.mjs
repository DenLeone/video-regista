// 💶 telemetria del giro: prezzi, fasi, ripieghi, riepilogo pubblico (dati inventati, nessuna chiamata vera)
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { costoSecondi, costoToken, daiFase, dollari, raccogli, registra, riassunto, riepilogoMarkdown, tokenGemini, voceClaude, VOCI } from './telemetria.mjs';
import { chiamaGemini, segnaAttesaAI } from './regista.mjs';
import { generaSfx } from './sfx-cloud.mjs';

const DIC = Date.parse('2026-12-28T12:00:00Z'), GEN = Date.parse('2027-01-01T12:00:00Z');
afterEach(() => { VOCI.length = 0; });

test('prezzi: il 1° gennaio 2027 i Flash raddoppiano da soli, Flash-Lite no', () => {
  const uso = { input: 1e6, output: 1e6 };
  assert.equal(costoToken('gemini-3.8-flash', uso, DIC), 4.5);
  assert.equal(costoToken('gemini-3.8-flash', uso, GEN), 9);
  assert.equal(costoToken('gemini-3.5-flash-lite', uso, DIC), costoToken('gemini-3.5-flash-lite', uso, GEN));
  assert.equal(costoToken('gemini-3.1-pro-preview', { input: 100_000, output: 0 }, DIC), 0.2);
  assert.equal(costoToken('gemini-3.1-pro-preview', { input: 300_000, output: 0 }, DIC), 1.2);
  assert.equal(costoToken('modello-nuovo', uso, DIC), null, 'mai un prezzo inventato');
});

test('prezzi al secondo: Groq conta almeno 10 s', () => {
  assert.equal(costoSecondi('whisper-large-v3', 3), costoSecondi('whisper-large-v3', 10));
  assert.ok(Math.abs(costoSecondi('whisper-large-v3', 3600) - 0.111) < 1e-9);
  assert.ok(Math.abs(costoSecondi('audio-isolation', 60) - 0.12) < 1e-9);
});

test('token: il ragionamento si paga come output', () => {
  assert.deepEqual(tokenGemini({ promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 7 }), { input: 10, output: 12 });
  assert.deepEqual(tokenGemini(undefined), { input: 0, output: 0 });
});

test('riassunto: totale, gratis e abbonamento a zero, modello sconosciuto a parte, annullate fuori dal totale', () => {
  const r = riassunto([
    { fase: 'regia', modello: 'gemini-3.8-flash', esito: 'superata', ms: 60_000, inputMandato: 100_000, poi: 'gemini-3.7-flash', quando: DIC },
    { fase: 'regia', modello: 'gemini-3.8-flash', chiesto: 'gemini-3.7-flash', esito: 'ok', ms: 25_000, input: 100_000, output: 8_000, quando: DIC },
    { fase: 'didascalie', modello: 'gemini-3.8-flash', esito: 'ok', input: 2_000, output: 500, gratis: true, quando: DIC },
    { fase: 'ultron', esito: 'ok', ...voceClaude({ total_cost_usd: 0.4, usage: { input_tokens: 5, output_tokens: 6 } }, 'sonnet') },
    { fase: 'ultron', modello: 'modello-nuovo', esito: 'ok', input: 10, output: 10, quando: DIC },
    { fase: 'voce pulita', modello: 'audio-isolation', esito: 'ok', secondi: 60 },
  ]);
  assert.equal(r.schemaVersion, 1);
  assert.equal(r.costo.totaleUsd, 0.225); // 0,075 + 0,03 + 0,12
  assert.equal(r.costo.perFase.didascalie, 0);
  assert.equal(r.costo.claudeAbbonamentoUsd, 0.4);
  assert.deepEqual(r.costo.senzaPrezzo, ['modello-nuovo']);
  assert.equal(r.costo.forseInPiuUsd, 0.075);
  assert.deepEqual(r.fallback.map((f) => [f.da, f.a, f.esito, f.s]), [['gemini-3.8-flash', 'gemini-3.7-flash', 'superata', 60]]);
  const md = riepilogoMarkdown({ ...r, durate: { totale: 754, tappe: { regia: 85 } } });
  assert.match(md, /Costo stimato \$0,23 · ⏱️ 12:34 · 🔁 1 ripiego/);
  assert.match(md, /regia \| gemini-3\.8-flash \(1 su 2 chiamate\) \| 100k \/ 8k/);
});

test('dollari: al centesimo, con la virgola', () => {
  assert.equal(dollari(0.0561), '$0,06');
  assert.equal(dollari(0.002), 'meno di 1 cent');
  assert.equal(dollari(0), '$0,00');
});

test('un giro senza chiamate non rompe il riepilogo', () => {
  const r = riassunto([]);
  assert.equal(r.costo.totaleUsd, 0);
  assert.match(riepilogoMarkdown(r), /0 ripieghi/);
});

test('chiamaGemini + segnaAttesaAI: token veri, modello che ha risposto e fase giusta', async () => {
  let n = 0;
  const srv = http.createServer((_, res) => {
    if (n++ === 0) { res.writeHead(400).end('no'); return; }
    res.end(JSON.stringify({ modelVersion: 'gemini-3.8-flash', candidates: [], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 50, thoughtsTokenCount: 50 } }));
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const prima = process.env.GEMINI_URL;
  process.env.GEMINI_URL = `http://127.0.0.1:${srv.address().port}`;
  try {
    const h = { 'x-goog-api-key': 'finta' };
    const e1 = await chiamaGemini('gemini-3.8-flash', '{}', h);
    segnaAttesaAI({ fase: 'didascalie', modello: 'gemini-3.8-flash', esito: 'errore', ms: 10, motivo: e1.motivo });
    const e2 = await chiamaGemini('gemini-3.7-flash', '{}', h);
    assert.ok(e2.risposta);
    segnaAttesaAI({ fase: 'didascalie', modello: 'gemini-3.7-flash', esito: 'ok', ms: 10 });
    segnaAttesaAI({ fase: 'rilettura', modello: 'gemini-3.7-flash', esito: 'spenta' });
  } finally { srv.close(); if (prima == null) delete process.env.GEMINI_URL; else process.env.GEMINI_URL = prima; }
  assert.deepEqual(VOCI.map((v) => [v.fase, v.modello, v.chiesto, v.esito, v.input, v.output]), [
    ['didascalie', 'gemini-3.8-flash', undefined, 'errore', undefined, undefined],
    ['didascalie', 'gemini-3.8-flash', 'gemini-3.7-flash', 'ok', 1000, 100],
  ]);
});

test('una risposta arrivata ma non usabile si paga lo stesso e risulta tra i ripieghi', () => {
  registra({ modello: 'gemini-3.8-flash', chiesto: 'gemini-3.8-flash', input: 100_000, output: 0, quando: DIC });
  assert.equal(daiFase('regia', 'gemini-3.8-flash', 'JSON a metà'), true);
  const r = riassunto(VOCI);
  assert.equal(r.costo.totaleUsd, 0.075);
  assert.equal(r.fallback.length, 1);
});

test('SFX: si paga solo la chiamata vera, non la cache', async () => {
  const cartella = fs.mkdtempSync(path.join(os.tmpdir(), 'tele-'));
  const finta = async () => new Response(Buffer.alloc(2048));
  for (let i = 0; i < 2; i++) await generaSfx({ prompt: 'soft tick', durata: 2, cartella, chiave: 'finta', fetch: finta });
  assert.deepEqual(VOCI.map((v) => [v.fase, v.secondi]), [['sfx', 2]]);
});

test('processo a parte: le voci passano da un file, una volta sola, e una riga rotta si salta', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tele-')), 'v.jsonl');
  process.env.REGISTA_TELEMETRIA_FILE = f;
  try { registra({ fase: 'ultron', modello: 'gemini-3.8-flash' }); } finally { delete process.env.REGISTA_TELEMETRIA_FILE; }
  fs.appendFileSync(f, '{"fase":"ult');
  VOCI.length = 0;
  assert.equal(raccogli(f), 1);
  assert.equal(raccogli(f), 0);
  assert.equal(VOCI.length, 1);
  assert.equal(raccogli('/non/esiste'), 0);
});

test('🔒 riepilogo di GitHub (pubblico): notifica scrive solo l\'esito, mai nome e testo', () => {
  const src = fs.readFileSync(new URL('./regista.mjs', import.meta.url), 'utf8');
  const righe = src.split('\n').filter((r) => r.includes('appendFileSync(process.env.GITHUB_STEP_SUMMARY'));
  assert.equal(righe.length, 2);
  for (const r of righe) assert.doesNotMatch(r, /\$\{(nome|testo|note)/);
});
