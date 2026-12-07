import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { accodaAlPiano, aggiornaNota, inputEvento, rigaTaglio } from './accoda.mjs';

const Q = { oggi: '2026-12-07', oraUTC: 10 };

test('accodaAlPiano: piano vuoto → domani (il giro di oggi è già partito)', () => {
  const r = accodaAlPiano(null, { url: 'https://x.it/a', nota: 'tono ironico' }, Q);
  assert.deepEqual(r, { piano: { temi: [{ data: '2026-12-08', tema: 'https://x.it/a', nota: 'tono ironico', da: 'telegram' }] }, data: '2026-12-08', nuovo: true });
});

test('accodaAlPiano: oggi se prima delle 08 UTC e libero; salta i giorni presi; tiene le altre chiavi', () => {
  assert.equal(accodaAlPiano({ temi: [] }, { url: 'https://x.it/a' }, { oggi: '2026-12-07', oraUTC: 6 }).data, '2026-12-07');
  const piano = { stile: 'x', temi: [{ data: '2026-12-07', tema: 'A' }, { data: '2026-12-08', tema: 'B' }, { tema: 'senza data' }, { data: '2026-12-10', tema: 'C' }] };
  const r = accodaAlPiano(piano, { url: 'https://x.it/a' }, { oggi: '2026-12-07', oraUTC: 6 });
  assert.equal(r.data, '2026-12-09');
  assert.equal(r.piano.stile, 'x');
  assert.equal(r.piano.temi.length, 5);
  assert.equal(piano.temi.length, 4, 'il piano di partenza non si tocca');
  // fine mese
  assert.equal(accodaAlPiano([{ data: '2026-12-31', tema: 'A' }], { url: 'https://x.it/a' }, { oggi: '2026-12-30', oraUTC: 9 }).data, '2027-01-01');
});

test('accodaAlPiano: lista semplice resta lista; link già in coda → niente doppione', () => {
  const r = accodaAlPiano(['tema a'], { url: 'https://x.it/a' }, Q);
  assert.ok(Array.isArray(r.piano));
  const g = accodaAlPiano({ temi: [{ data: '2026-12-12', tema: 'https://x.it/a/', note: 'n' }] }, { url: 'https://X.it/a' }, Q);
  assert.deepEqual([g.data, g.nuovo], ['2026-12-12', false]);
  assert.throws(() => accodaAlPiano({ altro: 1 }, { url: 'https://x.it/a' }, Q));
});

test('inputEvento: legge dal file dell\'evento', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ev-')), 'e.json');
  fs.writeFileSync(f, JSON.stringify({ inputs: { url: 'https://x.it/a', nota: 'n' } }));
  assert.equal(inputEvento('url', { GITHUB_EVENT_PATH: f }), 'https://x.it/a');
  assert.equal(inputEvento('url', {}), '');
});

// giro vero dello script con un rclone finto (Drive = cartella temporanea)
const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'accoda-giro-'));
const drive = path.join(radice, 'drive'); const bin = path.join(radice, 'bin');
fs.mkdirSync(path.join(drive, '00 · Preparazione'), { recursive: true }); fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, 'rclone'), `#!/usr/bin/env python3
import sys, os, shutil
a = sys.argv[1:]; d = os.environ['FAKE_DRIVE']
p = lambda s: os.path.join(d, s.split(':', 1)[1]) if s.startswith('gdrive:') else s
if a[0] == 'cat':
    f = p(a[1])
    if not os.path.exists(f): sys.stderr.write('not found'); sys.exit(3)
    sys.stdout.write(open(f).read())
elif a[0] == 'copyto':
    os.makedirs(os.path.dirname(p(a[2])), exist_ok=True); shutil.copyfile(p(a[1]), p(a[2]))
else: sys.exit(9)
`, { mode: 0o755 });
const avvisi = [];
const bot = http.createServer((q, r) => { let b = ''; q.on('data', (x) => (b += x)); q.on('end', () => { avvisi.push(JSON.parse(b).testo); r.end('ok'); }); });
await new Promise((ok) => bot.listen(0, ok));
after(() => bot.close());
let eventi = 0;
const lancia = (inputs, attesa = 0) => { const evento = path.join(radice, `evento-${++eventi}.json`); fs.writeFileSync(evento, JSON.stringify({ inputs }));
  return new Promise((ok) => execFile('node', ['--experimental-strip-types', path.resolve('editoriale/accoda.mjs')], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_DRIVE: drive, GITHUB_EVENT_PATH: evento, ACCODA_ATTESA_MS: String(attesa),
    NOTIFY_URL: `http://127.0.0.1:${bot.address().port}`, NOTIFY_TOKEN: 't' }, timeout: 30_000 }, (e, out, err) => ok({ codice: e?.code ?? 0, out, err }))); };
const PIANO = path.join(drive, '00 · Preparazione', 'piano-editoriale.json');

test('script: accoda nel piano su Drive, copia di prima, niente link nel log', async () => {
  fs.writeFileSync(PIANO, JSON.stringify({ temi: [{ tema: 'vecchio' }] }));
  const r = await lancia({ url: 'https://segreto.it/pezzo', nota: 'nota privata' });
  assert.equal(r.codice, 0, r.err);
  const p = JSON.parse(fs.readFileSync(PIANO, 'utf8'));
  assert.equal(p.temi.length, 2);
  assert.equal(p.temi[1].tema, 'https://segreto.it/pezzo');
  assert.equal(p.temi[1].nota, 'nota privata');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(drive, '00 · Preparazione', '_piano-editoriale-prima.json'), 'utf8')), { temi: [{ tema: 'vecchio' }] });
  assert.ok(!/segreto|privata/.test(r.out + r.err));
  assert.match(avvisi.at(-1), /Link in coda/);
  assert.match(avvisi.at(-1), /Taglio: <i>nota privata<\/i>/);
  // di nuovo lo stesso link: niente doppione
  const r2 = await lancia({ url: 'https://segreto.it/pezzo' });
  assert.equal(r2.codice, 0, r2.err);
  assert.equal(JSON.parse(fs.readFileSync(PIANO, 'utf8')).temi.length, 2);
  assert.match(avvisi.at(-1), /già in coda/);
});

test('aggiornaNota: cambia solo la nota della voce col link, la vecchia «note» sparisce', () => {
  const piano = { temi: [{ data: '2026-12-09', tema: 'https://x.it/a/', note: 'vecchia', da: 'telegram' }, { tema: 'Walkman' }] };
  const r = aggiornaNota(piano, 'https://X.it/a', 'la crisi è colpa dei dazi');
  assert.equal(r.trovata, true);
  assert.equal(r.data, '2026-12-09');
  assert.deepEqual(r.piano.temi[0], { data: '2026-12-09', tema: 'https://x.it/a/', da: 'telegram', nota: 'la crisi è colpa dei dazi' });
  assert.deepEqual(r.piano.temi[1], { tema: 'Walkman' });
  assert.equal(piano.temi[0].note, 'vecchia'); // l'originale non si tocca
  assert.equal(aggiornaNota(piano, 'https://altro.it/b', 'x').trovata, false);
  assert.deepEqual(aggiornaNota(['https://x.it/a'], 'https://x.it/a', 'n').piano, [{ tema: 'https://x.it/a', nota: 'n' }]);
  assert.equal(aggiornaNota(piano, 'https://x.it/a', '').piano.temi[0].nota, undefined); // nota vuota = tolta
  assert.equal(rigaTaglio('a <b>'), '\nTaglio: <i>a &lt;b&gt;</i>');
  assert.equal(rigaTaglio(''), '');
});

test('script: aggiorna=true cambia la nota (copia di prima), niente nota nel log', async () => {
  fs.writeFileSync(PIANO, JSON.stringify({ temi: [{ data: '2026-12-20', tema: 'https://segreto.it/z', nota: 'vecchia' }] }));
  const r = await lancia({ url: 'https://segreto.it/z', nota: 'tesi riservata', aggiorna: 'true' });
  assert.equal(r.codice, 0, r.err);
  assert.equal(JSON.parse(fs.readFileSync(PIANO, 'utf8')).temi[0].nota, 'tesi riservata');
  assert.equal(JSON.parse(fs.readFileSync(path.join(drive, '00 · Preparazione', '_piano-editoriale-prima.json'), 'utf8')).temi[0].nota, 'vecchia');
  assert.ok(!/segreto|riservata/.test(r.out + r.err));
  assert.match(avvisi.at(-1), /Nota aggiornata[\s\S]*Taglio: <i>tesi riservata/);
  // link non nel piano: niente scrittura
  const r2 = await lancia({ url: 'https://segreto.it/assente', nota: 'x', aggiorna: 'true' });
  assert.equal(r2.codice, 0, r2.err);
  assert.equal(JSON.parse(fs.readFileSync(PIANO, 'utf8')).temi.length, 1);
  assert.match(avvisi.at(-1), /non è più nel piano/);
});

test('script: piano rotto → non si tocca', async () => {
  fs.writeFileSync(PIANO, '{ rotto');
  const r = await lancia({ url: 'https://x.it/a' });
  assert.notEqual(r.codice, 0);
  assert.equal(fs.readFileSync(PIANO, 'utf8'), '{ rotto');
  assert.match(avvisi.at(-1), /non si legge/);
});

test('script: piano assente → lo crea', async () => {
  fs.rmSync(PIANO);
  const r = await lancia({ url: 'https://x.it/a', nota: '' });
  assert.equal(r.codice, 0, r.err);
  assert.equal(JSON.parse(fs.readFileSync(PIANO, 'utf8')).temi[0].tema, 'https://x.it/a');
});

test('script: due link mandati insieme entrano tutti e due (chi è stato sovrascritto riprova)', async () => {
  fs.writeFileSync(PIANO, JSON.stringify({ temi: [] }));
  const [a, b] = await Promise.all([lancia({ url: 'https://a.it/1' }, 1500), lancia({ url: 'https://b.it/2' }, 1500)]);
  assert.equal(a.codice, 0, a.err);
  assert.equal(b.codice, 0, b.err);
  const p = JSON.parse(fs.readFileSync(PIANO, 'utf8'));
  assert.deepEqual(p.temi.map((t) => t.tema).sort(), ['https://a.it/1', 'https://b.it/2']);
  assert.equal(new Set(p.temi.map((t) => t.data)).size, 2, 'giorni diversi');
});
