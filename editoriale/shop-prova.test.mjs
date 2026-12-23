// 🧪 Editoriale Shop in prova: su Drive non cambia niente di quello che c'è. Script vero, rclone finto (Drive = cartella temporanea)
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { prefissoShop } from './shop.mjs';

const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-prova-'));
const bin = path.join(radice, 'bin'), registro = path.join(radice, 'rclone.log');
fs.mkdirSync(bin);
// due prodotti senza video: ogni chiamata a rclone finisce nel registro
fs.writeFileSync(path.join(bin, 'rclone'), `#!/usr/bin/env python3
import sys, json, os
a = sys.argv[1:]
open(os.environ['REGISTRO'], 'a').write(json.dumps(a) + '\\n')
V = '2020-01-01T00:00:00Z'
if a[0] == 'lsjson' and a[1].endswith('Shop da fare'): print(json.dumps([{'Name': 'Uno', 'ID': 'prodotto-uno-1', 'IsDir': True, 'ModTime': V}, {'Name': 'Due', 'ID': 'prodotto-due-2', 'IsDir': True, 'ModTime': V}]))
elif a[0] == 'lsjson' and '--files-only' in a and 'Shop da fare/' in a[1]: print(json.dumps([{'Name': 'a.png', 'ID': 'x'}]))
elif a[0] == 'lsjson': print('[]')
elif a[0] == 'cat': print('{}')
elif a[0] == 'copyto' and not a[2].startswith('gdrive:'): open(a[2], 'w').write('x')
`, { mode: 0o755 });
fs.writeFileSync(path.join(bin, 'python-finto'), '#!/bin/sh\necho "{}"\n', { mode: 0o755 });
let n = 0;
const lancia = async (inputs) => {
  fs.writeFileSync(registro, '');
  const evento = path.join(radice, `evento-${++n}.json`);
  fs.writeFileSync(evento, JSON.stringify({ inputs }));
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, EDITORIALE_PYTHON: path.join(bin, 'python-finto'), REGISTRO: registro, GITHUB_EVENT_PATH: evento, NOTIFY_URL: '', RISPOSTA: '', GEMINI_API_KEY: '', GEMINI_API_KEY_GRATIS: '' };
  const r = await new Promise((ok) => execFile('node', ['--experimental-strip-types', path.resolve('editoriale/shop.mjs')], { env, timeout: 60_000 }, (e, out, err) => ok({ codice: e?.code ?? 0, testo: out + err })));
  const chiamate = fs.readFileSync(registro, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x));
  return { ...r, chiamate, scritte: chiamate.filter((c) => /^(move|copy|sync|delete|purge|mkdir|rmdir)/.test(c[0]) && c.slice(1).filter((x) => !x.startsWith('-')).at(-1).startsWith('gdrive:')) };
};

test('prova: senza video si ferma, niente scritture su Drive e niente prodotto dopo', async () => {
  const r = await lancia({ auto: 'rifai:prodotto-due-2', prova: 'true' });
  assert.equal(r.codice, 1);
  assert.match(r.testo, /niente copertina dai video/);
  assert.deepEqual(r.scritte, []);
  assert.ok(!r.chiamate.some((c) => c.join(' ').includes('_shop-fatti') || c.join(' ').includes('Shop da fare/Uno')), 'né registro né altri prodotti');
});

test('prova: senza un prodotto preciso, o se non c\'è, si ferma', async () => {
  assert.match((await lancia({ auto: '1', prova: 'true' })).testo, /la prova vuole auto = rifai/);
  const r = await lancia({ auto: 'rifai:non-esiste-99', prova: 'true' });
  assert.match(r.testo, /il prodotto non è in/);
  assert.deepEqual(r.scritte, []);
});

test('giro normale: resta com\'era, segna il registro e passa al prodotto dopo', async () => {
  const r = await lancia({ auto: 'rifai:prodotto-due-2', prova: 'false' });
  assert.equal(r.codice, 0, r.testo);
  assert.equal(r.scritte.filter((c) => c.at(-1).includes('_shop-fatti.json')).length, 2, r.testo);
  const ordine = r.chiamate.filter((c) => c.includes('--files-only') && c[1].includes('Shop da fare/')).map((c) => c[1].split('/').at(-1));
  assert.deepEqual(ordine, ['Due', 'Uno']);
});

test('prova: la cartella non si confonde con un carosello vero', () => {
  assert.equal(prefissoShop('2026-12-23', true), 'Prova editoriale Shop - 2026-12-23 - ');
  assert.equal(prefissoShop('2026-12-23'), 'Editoriale Shop - 2026-12-23 - ');
});
