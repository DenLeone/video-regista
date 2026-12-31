// QA visivo con tetto (11/12, Step 2): nel giro 48802238897 il QA (solo un avviso) è costato 2:06 per un Gemini fermo 90 s.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { QA_BUDGET_MS, QA_TIMEOUT_MS, conBudget, eseguiQaVisivoPreRender } from './qa-visivo.mjs';

const fermo = (_url, opt) => new Promise((_ok, ko) => opt.signal.addEventListener('abort', () => ko(opt.signal.reason)));

test('budget finito: le chiamate falliscono subito, mai un\'attesa oltre il budget', async () => {
  let t = 1000;
  const b = conBudget(500, async () => new Response('{}'), () => t);
  assert.ok(await b.fetchImpl('u'));
  t = 1600;
  await assert.rejects(b.fetchImpl('u'), /budget QA visivo/);
});

test('modello locale fermo: il QA si chiude da solo coi controlli locali, senza errore', async () => {
  assert.deepEqual([QA_TIMEOUT_MS, QA_BUDGET_MS], [40_000, 75_000]);
  const { fetchImpl } = conBudget(100, fermo), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-budget-'));
  try {
    const t0 = Date.now(), r = await eseguiQaVisivoPreRender({ propsPath: 'dummy.json', durationSec: 8, outDir: dir, env: { QA_VISIVO_LOCALE: 'http://127.0.0.1:1' },
      deps: { fetch: fetchImpl, log: () => {}, renderStill: async ({ outPng }) => sharp({ create: { width: 54, height: 96, channels: 3, background: '#141416', noise: { type: 'gaussian', mean: 90, sigma: 20 } } }).png().toFile(outPng) } });
    assert.deepEqual([r.skipped, r.ok], [false, true]);
    assert.match(r.summary, /non riuscito/);
    assert.ok(Date.now() - t0 < 5000);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
