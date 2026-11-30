import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { controlla } from './guardia.mjs';
import { giudicaClaude, giudicaGemini, provaConCalma, RIPROVA_MS } from './guardia-chiavi.mjs';

test('guardia: file importanti troncati o cancellati, il resto no', () => {
  const righe = { '.github/workflows/regista.yml': [730, 166], 'telegram/src/index.ts': [2620, 2], 'scripts/ultron.mjs': [200, 150], 'README.md': [400, 10], 'scripts/piccolo.mjs': [40, 5] };
  const cambi = [...Object.keys(righe).map((file) => ({ stato: 'M', file })), { stato: 'D', file: 'scripts/bdm.mjs' }, { stato: 'D', file: 'docs/vecchio.md' }];
  const p = controlla(cambi, { prima: (f) => righe[f][0], dopo: (f) => righe[f][1] });
  assert.deepEqual(p, ['✂️ .github/workflows/regista.yml: da 730 a 166 righe', '✂️ telegram/src/index.ts: da 2620 a 2 righe', '🗑 scripts/bdm.mjs: cancellato']);
});

test('guardia: avvisa solo quando Denis deve fare qualcosa', () => {
  assert.deepEqual(giudicaClaude({ status: 0, stdout: '{"result":"OK"}' }), { ok: true });
  assert.equal(giudicaClaude({ status: 1, stdout: '{"is_error":true,"result":"Claude AI usage limit reached"}' }).limite, true);
  assert.equal(giudicaClaude({ status: 1, stdout: '{"is_error":true,"result":"Invalid API key · Please run /login"}' }).scaduto, true);
  assert.equal(giudicaGemini(200).ok, true);
  assert.equal(giudicaGemini(429).limite, true);
  assert.equal(giudicaGemini(403).rifiutata, true);
  // 27/11: credito prepagato finito = da ricaricare (avviso), non un limite che si azzera da solo
  assert.equal(giudicaGemini(429, '{"error":{"code":429,"message":"Your prepayment credits are depleted.","status":"RESOURCE_EXHAUSTED"}}').credito, true);
  assert.equal(giudicaGemini(402, '').credito, true);
  assert.equal(giudicaGemini(429, '{"error":{"message":"You exceeded your current quota, please check your plan and billing details."}}').limite, true);
});

test('guardia: giro vero su un repo finto (troncato → esce 1, «guardia: ok» → passa)', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'guardia-'));
  const g = (...a) => execFileSync('git', a, { cwd: d, encoding: 'utf8' });
  g('init', '-q'); g('config', 'user.email', 'a@b'); g('config', 'user.name', 'prova');
  fs.mkdirSync(path.join(d, 'scripts'));
  fs.writeFileSync(path.join(d, 'scripts', 'x.mjs'), Array.from({ length: 100 }, (_, i) => `const a${i} = ${i};`).join('\n'));
  g('add', '.'); g('commit', '-qm', 'uno');
  fs.writeFileSync(path.join(d, 'scripts', 'x.mjs'), 'const a = 1;\n');
  g('commit', '-qam', 'due');
  const script = path.resolve('scripts/guardia.mjs');
  const r = (msg) => { try { execFileSync(process.execPath, [script, 'HEAD~1', 'HEAD'], { cwd: d, encoding: 'utf8', env: { ...process.env, NOTIFY_URL: '' } }); return 0; } catch (e) { return e.status; } };
  assert.equal(r(), 1);
  g('commit', '-q', '--amend', '-m', 'due\n\nguardia: ok');
  assert.equal(r(), 0);
});

// 30/11: un 429 che resta dopo un minuto è la soglia di spesa (o la quota) finita: avviso. Se al secondo tentativo passa,
// era il limite al minuto. Server occupato, credito finito e «ok» non aspettano
test('guardia: un 429 che resta dopo un minuto è una chiave ferma, non un limite che passa', async () => {
  assert.equal(RIPROVA_MS, 65_000);
  const risposte = (...elenco) => { let i = 0; return async () => elenco[Math.min(i++, elenco.length - 1)]; };
  const attese = [];
  const aspetta = async (ms) => { attese.push(ms); };
  const generico = { stato: 429, testo: '{"error":{"message":"You exceeded your current quota, please check your plan and billing details."}}' };
  assert.equal((await provaConCalma(risposte(generico, generico), 'k', aspetta)).g.ferma, true);
  assert.equal((await provaConCalma(risposte(generico, { stato: 200, testo: '' }), 'k', aspetta)).g.ok, true);
  assert.deepEqual(attese, [65_000, 65_000]);
  attese.length = 0;
  assert.equal((await provaConCalma(risposte({ stato: 503, testo: '' }), 'k', aspetta)).g.limite, true);
  assert.equal((await provaConCalma(risposte({ stato: 429, testo: 'Your prepayment credits are depleted.' }), 'k', aspetta)).g.credito, true);
  assert.equal((await provaConCalma(risposte({ stato: 200, testo: '' }), 'k', aspetta)).g.ok, true);
  assert.deepEqual(attese, []);
});
