// QA visivo con tetto (11/12, Step 2): nel giro 48802238897 il QA (solo un avviso) è costato 2:06 per un Gemini fermo 90 s.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { chiamaNvidiaNim } from '../lib/nvidia-nim.mjs';
import { QA_BUDGET_MS, QA_RETRY_503, QA_TIMEOUT_MS, conBudget, eseguiQaVisivoPreRender } from './qa-visivo.mjs';

const fermo = (_url, opt) => new Promise((_ok, ko) => opt.signal.addEventListener('abort', () => ko(opt.signal.reason)));

test('il QA passa a NVIDIA/Gemini 40 s a chiamata, un retry sui 503 e il budget di 75 s', async () => {
  assert.equal(QA_TIMEOUT_MS, 40_000);
  assert.equal(QA_RETRY_503, 1);
  assert.equal(QA_BUDGET_MS, 75_000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-budget-'));
  try {
    let visto = null;
    await eseguiQaVisivoPreRender({
      propsPath: 'dummy.json', durationSec: 8, outDir: dir, env: { GEMINI_API_KEY: 'x' },
      deps: {
        renderStill: async ({ outPng }) => sharp({ create: { width: 54, height: 96, channels: 3, background: '#141416' } }).png().toFile(outPng),
        chiamaNvidiaNim: async (opts) => { visto = opts; return { provider: 'mock', model: 'm', json: { ok: true, score: 9 } }; },
      },
    });
    assert.equal(visto.timeoutMs, QA_TIMEOUT_MS);
    assert.equal(visto.maxRetries, QA_RETRY_503);
    assert.equal(typeof visto.fetchImpl, 'function');
    assert.equal(typeof visto.sleep, 'function');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('budget finito: le chiamate falliscono subito, mai un\'attesa oltre il budget', async () => {
  let t = 1000;
  const b = conBudget(500, async () => new Response('{}'), () => t);
  assert.ok(await b.fetchImpl('u'));
  t = 1600;
  await assert.rejects(b.fetchImpl('u'), /budget QA visivo/);
});

test('catena vera NVIDIA → Gemini con modelli fermi: si ferma al budget, non a 90 s per modello', async () => {
  const { fetchImpl, sleep } = conBudget(300, fermo);
  const t0 = Date.now();
  await assert.rejects(chiamaNvidiaNim({
    role: 'vision', userPrompt: 'x', images: [], env: { NVIDIA_API_KEY: 'n', GEMINI_API_KEY: 'g' },
    fetchImpl, sleep, timeoutMs: QA_TIMEOUT_MS, maxRetries: QA_RETRY_503,
  }));
  assert.ok(Date.now() - t0 < 2000, `ci ha messo ${Date.now() - t0} ms`);
});
