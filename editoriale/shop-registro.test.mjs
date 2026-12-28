// 🛍 Fabbrica dello Shop: se _shop-fatti.json non si legge ci si ferma, senza generare e senza riscriverlo (28/12). Script vero, rclone finto
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-registro-'));
after(() => fs.rmSync(radice, { recursive: true, force: true }));
const bin = path.join(radice, 'bin');
fs.mkdirSync(bin);
// un prodotto senza video; CASO decide come risponde il registro
fs.writeFileSync(path.join(bin, 'rclone'), `#!/usr/bin/env python3
import sys, json, os
a = sys.argv[1:]
open(os.environ['REGISTRO'], 'a').write(json.dumps(a) + '\\n')
caso = os.environ['CASO']
if a[0] == 'cat' and a[1].endswith('_shop-fatti.json'):
  if caso == 'assente': sys.stderr.write('ERROR : ' + a[1] + ': directory not found\\n'); sys.exit(3)
  if caso == 'timeout': sys.stderr.write('ERROR : ' + a[1] + ': dial tcp: i/o timeout\\n'); sys.exit(1)
  print({'rotto': '{"prodotto-uno-1": {"nome": "Zaf', 'vuoto': '', 'buono': json.dumps({'altro-prodotto-9': {'nome': 'Zaffiro', 'data': '2020-01-01'}})}[caso], end='')
elif a[0] == 'lsjson' and a[1].endswith('Shop da fare'): print(json.dumps([{'Name': 'Uno', 'ID': 'prodotto-uno-1', 'IsDir': True, 'ModTime': '2020-01-01T00:00:00Z'}]))
elif a[0] == 'lsjson' and '--files-only' in a and 'Shop da fare/' in a[1]: print(json.dumps([{'Name': 'a.png', 'ID': 'x'}]))
elif a[0] == 'lsjson': print('[]')
elif a[0] == 'copyto' and a[2].startswith('gdrive:') and a[2].endswith('_shop-fatti.json'): open(os.environ['SCRITTO'], 'w').write(open(a[1]).read())
elif a[0] == 'copyto' and not a[2].startswith('gdrive:'): open(a[2], 'w').write('x')
`, { mode: 0o755 });
fs.writeFileSync(path.join(bin, 'python-finto'), '#!/bin/sh\necho "{}"\n', { mode: 0o755 });

async function lancia(caso) {
  const registro = path.join(radice, `${caso}.log`), scritto = path.join(radice, `${caso}.json`), evento = path.join(radice, 'evento.json');
  fs.writeFileSync(evento, JSON.stringify({ inputs: { auto: '2' } }));
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, EDITORIALE_PYTHON: path.join(bin, 'python-finto'), REGISTRO: registro, SCRITTO: scritto, CASO: caso, DRIVE_ATTESA_MS: '0', GITHUB_EVENT_PATH: evento,
    NOTIFY_URL: '', RISPOSTA: '', GEMINI_API_KEY: '', GEMINI_API_KEY_GRATIS: '' };
  const r = await new Promise((ok) => execFile('node', ['--experimental-strip-types', path.resolve('editoriale/shop.mjs')], { env, timeout: 60_000 }, (e, out, err) => ok({ codice: e?.code ?? 0, testo: out + err })));
  const chiamate = fs.readFileSync(registro, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x));
  return { ...r, chiamate, scritte: chiamate.filter((c) => /^(move|copy|sync|delete|purge|mkdir|rmdir|rcat)/.test(c[0]) && c.at(-1).startsWith('gdrive:')), registro: fs.existsSync(scritto) ? JSON.parse(fs.readFileSync(scritto, 'utf8')) : null };
}

test('registro non letto (rete, JSON rotto, 0 byte): si ferma prima di generare e di scrivere', async () => {
  for (const [caso, letture] of [['timeout', 3], ['rotto', 1], ['vuoto', 1]]) {
    const r = await lancia(caso);
    assert.equal(r.codice, 1, r.testo);
    assert.match(r.testo, /registro dei prodotti già fatti non si legge/);
    assert.ok(!/Zaf|gdrive/.test(r.testo), r.testo);
    assert.deepEqual(r.scritte, []);
    assert.equal(r.chiamate.length, letture, 'solo le letture del registro: niente prodotti, niente smistamento');
  }
});

test('registro assente = primo giro; registro buono = le voci di prima restano', async () => {
  const a = await lancia('assente');
  assert.equal(a.codice, 0, a.testo);
  assert.deepEqual(Object.keys(a.registro), ['prodotto-uno-1']);
  const b = await lancia('buono');
  assert.deepEqual(Object.keys(b.registro), ['altro-prodotto-9', 'prodotto-uno-1']);
});
