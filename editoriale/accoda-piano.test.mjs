// 📰 accoda.mjs con un Drive finto: un errore di Drive non sostituisce il piano con un solo link (28/12). Node semplice, come nel workflow
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'accoda-piano-'));
after(() => fs.rmSync(radice, { recursive: true, force: true }));
const bin = path.join(radice, 'bin');
fs.mkdirSync(bin);
// Drive = una cartella; GUASTO = ogni lettura va in timeout
fs.writeFileSync(path.join(bin, 'rclone'), `#!/usr/bin/env python3
import sys, os, shutil
a = sys.argv[1:]
def loc(x): return os.path.join(os.environ['FAKE'], x.split(':', 1)[1].split('/')[-1]) if x.startswith('gdrive:') else x
if a[0] == 'cat':
  if os.environ.get('GUASTO'): sys.stderr.write('ERROR : ' + a[1] + ': dial tcp: i/o timeout\\n'); sys.exit(1)
  if not os.path.exists(loc(a[1])): sys.stderr.write('directory not found\\n'); sys.exit(3)
  sys.stdout.write(open(loc(a[1])).read())
elif a[0] == 'copyto':
  open(os.path.join(os.environ['FAKE'], 'scritture'), 'a').write(a[2] + '\\n'); shutil.copy(loc(a[1]), loc(a[2]))
`, { mode: 0o755 });

const VECCHIO = { temi: [{ data: '2020-01-02', tema: 'le maree' }, { data: '2020-01-03', tema: 'i fari' }] };
let n = 0;
async function lancia({ piano, guasto = '', inputs = {} }) {
  const fake = path.join(radice, `drive-${++n}`), evento = path.join(radice, `evento-${n}.json`);
  fs.mkdirSync(fake);
  if (piano !== undefined) fs.writeFileSync(path.join(fake, 'piano-editoriale.json'), piano);
  fs.writeFileSync(evento, JSON.stringify({ inputs: { url: 'https://esempio.it/lampara', ...inputs } }));
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE: fake, GUASTO: guasto, DRIVE_ATTESA_MS: '0', ACCODA_ATTESA_MS: '0', GITHUB_EVENT_PATH: evento, NOTIFY_URL: '', RISPOSTA: '' };
  const r = await new Promise((ok) => execFile('node', [path.resolve('editoriale/accoda.mjs')], { env, timeout: 60_000 }, (e, out, err) => ok({ codice: e?.code ?? 0, testo: out + err })));
  const leggi = (f) => (fs.existsSync(path.join(fake, f)) ? fs.readFileSync(path.join(fake, f), 'utf8') : null);
  return { ...r, piano: leggi('piano-editoriale.json'), copia: leggi('_piano-editoriale-prima.json'), scritture: leggi('scritture') };
}

test('Drive in timeout o JSON rotto: niente scritture, il piano resta com\'era (link nuovo e nota)', async () => {
  for (const inputs of [{}, { aggiorna: 'true', nota: 'breve' }]) {
    const r = await lancia({ piano: JSON.stringify(VECCHIO), guasto: '1', inputs });
    assert.equal(r.codice, 1, r.testo);
    assert.equal(r.scritture, null);
    assert.deepEqual(JSON.parse(r.piano), VECCHIO);
    assert.equal((await lancia({ piano: '{"temi":[', inputs })).scritture, null);
  }
});

test('file assente = piano nuovo, senza copia; 0 byte vale come vuoto', async () => {
  const a = await lancia({});
  assert.equal(a.codice, 0, a.testo);
  assert.deepEqual(JSON.parse(a.piano).temi.map((v) => v.tema), ['https://esempio.it/lampara']);
  assert.equal(a.copia, null);
  const b = await lancia({ piano: '' });
  assert.equal(b.codice, 0, b.testo);
  assert.equal(JSON.parse(b.piano).temi.length, 1);
});

test('file presente = link aggiunto e copia di sicurezza', async () => {
  const r = await lancia({ piano: JSON.stringify(VECCHIO) });
  assert.equal(r.codice, 0, r.testo);
  assert.deepEqual(JSON.parse(r.piano).temi.map((v) => v.tema), ['le maree', 'i fari', 'https://esempio.it/lampara']);
  assert.deepEqual(JSON.parse(r.copia), VECCHIO);
});
