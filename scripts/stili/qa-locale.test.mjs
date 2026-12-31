// 🔒 I fotogrammi del montaggio (col viso) non escono mai dalla macchina (1.1 del piano di potenziamento): zero chiamate di rete di base,
// anche con le chiavi NVIDIA e Gemini nell'ambiente; il giudizio di un modello solo su un server privato, acceso apposta.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { eseguiQaVisivoPreRender, indirizzoPrivato, RifiutoPrivacy } from './qa-visivo.mjs';

const CHIAVI = { NVIDIA_API_KEY: 'nvapi-finta', GEMINI_API_KEY: 'finta', GEMINI_API_KEY_GRATIS: 'finta' };
const still = (colore, rumore = true) => async ({ outPng, frame }) => sharp({ create: { width: 108, height: 192, channels: 3, background: colore, ...(rumore ? { noise: { type: 'gaussian', mean: 90 + (frame % 40), sigma: 25 } } : {}) } }).png().toFile(outPng);
async function prova({ env = {}, colore = '#665544', rumore = true, risposta = null, props = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-locale-')), chiamate = [];
  const vera = globalThis.fetch;
  globalThis.fetch = async (url) => { chiamate.push(String(url)); throw new Error('rete chiusa'); };
  try {
    const propsPath = path.join(dir, 'props.json');
    if (props) fs.writeFileSync(propsPath, JSON.stringify(props));
    const r = await eseguiQaVisivoPreRender({ propsPath, durationSec: 8, outDir: path.join(dir, 'o'), env,
      deps: { renderStill: still(colore, rumore), log: () => {}, ...(risposta ? { fetch: async (url, o) => { chiamate.push(String(url)); return risposta(url, o); } } : {}) } });
    return { r, chiamate };
  } finally { globalThis.fetch = vera; fs.rmSync(dir, { recursive: true, force: true }); }
}

test('di base zero chiamate di rete, anche con tutte le chiavi: il giudizio è dei controlli locali', async () => {
  const { r, chiamate } = await prova({ env: CHIAVI });
  assert.deepEqual(chiamate, []);
  assert.deepEqual([r.skipped, r.ok, r.model], [false, true, 'controlli locali']);
  assert.equal(r.score, 10);
});

test('un fotogramma nero si vede senza nessun modello', async () => {
  const { r } = await prova({ colore: '#000000', rumore: false });
  assert.equal(r.ok, false);
  assert.match(r.issues[0], /nero/);
});

test('scheda col testo dello stesso colore del fondo: contrasto insufficiente', async () => {
  const props = { style: { cards: { bgColor: '#222222', textColor: '#333333' } }, cards: [{ startSec: 3, endSec: 5, title: 'x' }] };
  const { r } = await prova({ props });
  assert.ok(r.issues.some((x) => /contrasto/.test(x)), r.issues.join(' | '));
});

test('giudizio di un modello: solo su indirizzi privati, ogni servizio pubblico è rifiutato prima di chiamare', async () => {
  for (const no of ['https://integrate.api.nvidia.com/v1', 'https://generativelanguage.googleapis.com', 'https://openrouter.ai/api', 'http://8.8.8.8:11434', 'http://localhost.esempio.com', 'http://192.168.1.4.esempio.com', 'http://utente:chiave@127.0.0.1:11434', 'ftp://127.0.0.1', 'non un indirizzo', '']) {
    assert.equal(indirizzoPrivato(no), false, no);
  }
  for (const si of ['http://127.0.0.1:11434', 'http://localhost:11434', 'http://192.168.1.4:11434', 'http://10.0.0.2', 'http://172.20.0.3:80', 'http://[::1]:11434', 'http://pc-studio.local:11434']) assert.equal(indirizzoPrivato(si), true, si);
  const dir = await prova({ env: { ...CHIAVI, QA_VISIVO_LOCALE: 'https://integrate.api.nvidia.com/v1' } });
  assert.deepEqual(dir.chiamate, []);
  assert.ok(dir.r.issues.length === 0 && /rifiutato/.test(dir.r.summary), dir.r.summary);
  assert.ok(new RifiutoPrivacy() instanceof Error);
});

test('col PC acceso apposta il giudizio arriva da lì, senza chiavi nella richiesta', async () => {
  let corpo = null, opzioni = null;
  const { r, chiamate } = await prova({ env: { ...CHIAVI, QA_VISIVO_LOCALE: 'http://127.0.0.1:11434' },
    risposta: async (_u, o) => { opzioni = o; corpo = JSON.parse(o.body); return Response.json({ message: { content: '{"ok":false,"score":4,"summary":"titolo coperto","issues":["titolo sopra il viso"]}' } }); } });
  assert.deepEqual(chiamate, ['http://127.0.0.1:11434/api/chat']);
  assert.equal(corpo.messages.at(-1).images.length, 1);
  assert.equal(opzioni.redirect, 'error', 'un rimando non può portare i fotogrammi fuori');
  assert.ok(!JSON.stringify(opzioni).includes('finta'));
  assert.deepEqual([r.ok, r.score, r.issues], [false, 4, ['titolo sopra il viso']]);
});

test('i workflow del montaggio non danno la chiave NVIDIA a chi ha i fotogrammi, e il modulo non conosce il client NVIDIA', () => {
  const radice = new URL('../../', import.meta.url);
  assert.doesNotMatch(fs.readFileSync(new URL('.github/workflows/regista.yml', radice), 'utf8'), /NVIDIA_API_KEY/);
  assert.doesNotMatch(fs.readFileSync(new URL('./qa-visivo.mjs', import.meta.url), 'utf8'), /from '[^']*nvidia-nim/);
});
