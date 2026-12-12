// scaricaStock con un Drive finto (rclone finto nel PATH) e clip vere piccole: cosa entra e come, per 9:16, 16:9 e 4:3
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

// come gli altri test con ffmpeg: dove manca (job `controlli`) si salta, lo esegue banco.yml/locale
const ffmpegOk = !spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).error;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lib-broll-'));
const fix = path.join(tmp, 'fix'); fs.mkdirSync(fix);
const clip = (nome, w, h) => execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=${w}x${h}:rate=30:duration=3`, '-pix_fmt', 'yuv420p', path.join(fix, nome)]);
if (ffmpegOk) { clip('orizz.mp4', 320, 180); clip('vert.mp4', 180, 320); }
const FILE = { '16-9/stacco_orizz.mp4': 'orizz.mp4', '16-9/hook_sbagliato.mp4': 'vert.mp4', '9-16/hook_vert.mp4': 'vert.mp4' };
fs.writeFileSync(path.join(tmp, 'rclone'), `#!/usr/bin/env node
const fs = require('fs'); const a = process.argv.slice(2);
const MAPPA = ${JSON.stringify(FILE)};
if (a[0] === 'lsjson') { console.log(JSON.stringify(Object.keys(MAPPA).map((p) => ({ Path: p, Name: p.split('/').pop() })))); }
else if (a[0] === 'copyto') { const rel = a[1].split('Sfondi e B-roll/')[1]; fs.copyFileSync(${JSON.stringify(fix)} + '/' + MAPPA[rel], a[2]); }
else process.exit(1);
`, { mode: 0o755 });
process.env.PATH = `${tmp}:${process.env.PATH}`;
const { scaricaStock } = ffmpegOk ? await import('./regista.mjs') : {};

const prova = async (formato, nomi) => {
  const analisi = { sorgenti: [], immagini: [] };
  const n = await scaricaStock({ sequenza: nomi.map((stock) => ({ frase: 'F001', stock })) }, analisi, formato);
  return { n, stock: analisi.sorgenti.filter((s) => s.stock) };
};

test('9:16: la clip 16-9 si ritaglia al centro, la 9-16 resta com\'è', { skip: !ffmpegOk }, async () => {
  const { n, stock } = await prova('9:16', ['stacco_orizz', 'hook_vert']);
  assert.equal(n, 2);
  assert.deepEqual(stock.map((s) => [s.orient, s.ritaglia916]), [['v', true], ['v', false]]);
});

for (const f of ['16:9', '4:3']) {
  test(`${f}: solo 16-9/, orizzontale a schermo pieno; la 9-16 non entra; un verticale in 16-9/ viene saltato`, { skip: !ffmpegOk }, async () => {
    const { n, stock } = await prova(f, ['stacco_orizz', 'hook_vert', 'hook_sbagliato']);
    assert.equal(n, 1);
    assert.deepEqual(stock.map((s) => [s.orient, s.ritaglia916]), [['h', false]]);
  });
}

test('si somma ai file di Denis: con un B-roll suo nella cartella la libreria entra lo stesso', { skip: !ffmpegOk }, async () => {
  const analisi = { sorgenti: [{ id: 'C1', tipo: 'video', principale: false, durata: 5 }], immagini: [] };
  assert.equal(await scaricaStock({ sequenza: [{ frase: 'F001', stock: 'stacco_orizz' }] }, analisi, '16:9'), 1);
});

test.after(() => { fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(path.join(path.resolve(import.meta.dirname, '..'), 'work', 'stock'), { recursive: true, force: true }); });
