// ⏱ Modelli bloccati, tempi e costi dell'Editoriale (28/12): nessuna chiamata vera.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { costo, modelli, registro, righe } from './telemetria.mjs';
import { gemini, valutaFoto } from './genera.mjs';

test('modelli: l\'elenco fisso vince, senza variabile restano gli alias; i workflow lo passano', () => {
  assert.deepEqual(modelli({ EDITORIALE_MODELLI: ' a, b ,' }), ['a', 'b']); assert.equal(modelli({})[0], 'gemini-flash-latest');
  for (const w of ['genera', 'shop']) {
    const elenco = /EDITORIALE_MODELLI: \$\{\{ vars\.EDITORIALE_MODELLI \|\| '([^']+)' \}\}/.exec(fs.readFileSync(new URL(`../.github/workflows/editoriale-${w}.yml`, import.meta.url), 'utf8'))?.[1];
    assert.ok(elenco, w); assert.ok(!/latest/.test(elenco), 'nessun alias che si sposta da solo');
    for (const m of elenco.split(',')) assert.ok(costo(m, 1, 1) !== null, `${m}: manca il prezzo`);
  }
});

test('gemini usa i modelli bloccati, in ordine: prima tutti quelli gratuiti, poi la chiave a pagamento', async () => {
  const visti = [], fetch = async (url, o) => { visti.push(`${/models\/([^:]+)/.exec(url)[1]} ${o.headers['x-goog-api-key']}`); return visti.length < 4 ? new Response('no', { status: 400 }) : Response.json({ candidates: [{ content: { parts: [{ text: '{"ok":1}' }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2 } }); };
  assert.deepEqual(await gemini('x', { fetch, env: { GEMINI_API_KEY_GRATIS: 'g', GEMINI_API_KEY: 'p', EDITORIALE_MODELLI: 'uno,due' }, attese: [] }), { ok: 1 });
  assert.deepEqual(visti, ['uno g', 'due g', 'uno p', 'due p']);
});

test('ordine per lavoro: testi mai su Lite gratis prima del Flash a pagamento, foto da Lite gratis, ricerca dalla chiave a pagamento', async () => {
  const env = { GEMINI_API_KEY_GRATIS: 'g', GEMINI_API_KEY: 'p', EDITORIALE_MODELLI: 'f8,f6,lite' };
  const ordine = async (opz) => { const v = []; await assert.rejects(gemini('x', { env, attese: [], ...opz, fetch: async (u, o) => { v.push(`${/models\/([^:]+)/.exec(u)[1]} ${o.headers['x-goog-api-key']}`); return new Response('no', { status: 500 }); } })); return v; };
  assert.deepEqual(await ordine({}), ['f8 g', 'f6 g', 'f8 p', 'f6 p', 'lite g', 'lite p']);
  assert.deepEqual(await ordine({ leggero: true }), ['lite g', 'f8 g', 'f6 g', 'lite p', 'f8 p', 'f6 p']);
  assert.deepEqual(await ordine({ ricerca: true }), ['f8 p', 'f6 p', 'lite p', 'f8 g', 'f6 g', 'lite g']);
  const viste = []; await valutaFoto(['data:image/png;base64,AAAA'], { gemini: async (_t, o) => { viste.push(o.leggero); return {}; } });
  assert.ok(viste.length && viste.every(Boolean), 'il controllo delle foto chiede il modello leggero');
});

test('costi: prezzo del giorno, raddoppio dal 1° gennaio, mai un prezzo inventato', () => {
  assert.equal(costo('gemini-3.8-flash', 1e6, 1e6, new Date('2026-12-31T12:00:00Z')), 4.5);
  assert.equal(costo('gemini-3.8-flash', 1e6, 1e6, new Date('2027-01-01T12:00:00Z')), 9);
  assert.equal(costo('gemini-mai-visto', 1e6, 1e6), null);
});

test('riassunto: secondi per fase, attese AI, token; la chiave gratuita non costa', () => {
  let ora = Date.parse('2026-12-28T10:00:00Z'); const log = [], t = registro({ adesso: () => ora, log: (x) => log.push(x) });
  t.fase('testi'); ora += 60_000; t.segna({ modello: 'gemini-3.8-flash', esito: 'timeout', ms: 30_000 }); t.segna({ modello: 'gemini-3.8-flash', esito: 'ok', ms: 6_000, uso: { promptTokenCount: 1000, candidatesTokenCount: 100, thoughtsTokenCount: 900 } });
  t.fase('foto'); ora += 120_000; t.segna({ modello: 'gemini-3.8-flash', esito: 'ok', ms: 5_000, gratuita: true, uso: { promptTokenCount: 5000, candidatesTokenCount: 10 } }); t.segna({ modello: 'altro', esito: 'ok', ms: 1, uso: { promptTokenCount: 1 } });
  const r = t.riassunto();
  assert.deepEqual(r.fasi, [{ fase: 'testi', secondi: 60, ai: 36 }, { fase: 'foto', secondi: 120, ai: 5 }]);
  assert.deepEqual([r.chiamate, r.token, r.senzaPrezzo], [4, { input: 6001, output: 1010 }, 1]); assert.equal(r.dollari, 0.0045);
  assert.deepEqual(r.perModello['gemini-3.8-flash'], { timeout: 1, ok: 2 });
  assert.match(righe(r)[0], /^tempi: testi 1,0 min \(AI 0,6\), foto 2,0 min/); assert.match(log[0], /^\[ai\] \{"fase":"testi","modello":"gemini-3\.8-flash","esito":"timeout","attesa_s":30/);
});
