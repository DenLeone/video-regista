import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { inputEvento } from './accoda.mjs';

const evento = (inputs) => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ev-')), 'e.json'); fs.writeFileSync(f, JSON.stringify({ inputs })); return f; };

test('inputEvento: legge dal file dell\'evento', () => {
  assert.equal(inputEvento('url', { GITHUB_EVENT_PATH: evento({ url: 'https://x.it/a' }) }), 'https://x.it/a');
  assert.equal(inputEvento('url', {}), '');
});

test('un link mandato al vecchio giro: risponde che serve il testo, senza Drive e senza link nel log', async () => {
  const avvisi = [], bot = http.createServer((q, r) => { let b = ''; q.on('data', (x) => (b += x)); q.on('end', () => { avvisi.push(JSON.parse(b).testo); r.end('ok'); }); });
  await new Promise((ok) => bot.listen(0, ok));
  const env = { ...process.env, PATH: path.dirname(process.execPath), GITHUB_EVENT_PATH: evento({ url: 'https://segreto.it/z' }), RISPOSTA: '', NOTIFY_URL: `http://127.0.0.1:${bot.address().port}`, NOTIFY_TOKEN: 't' };
  const r = await new Promise((ok) => execFile(process.execPath, [path.resolve('editoriale/accoda.mjs')], { env }, (e, out, err) => ok({ e, testo: out + err })));
  bot.close();
  assert.ifError(r.e); assert.match(avvisi[0], /mandami il testo/); assert.doesNotMatch(r.testo, /segreto/);
});
