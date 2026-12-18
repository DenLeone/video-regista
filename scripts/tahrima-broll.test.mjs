// blackden-tahrima-v1: pool di B-roll per lo split e foglio contatti dei beat (funzioni pure + render finto).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { DUR_SPLIT, eBrollDelPool, scegliPoolBroll } from './tahrima-broll.mjs';
import { fogliBeatTahrima, frameBeat, QUOTA_BLOCCO } from './stili/tahrima-fogli.mjs';

const src = (id, extra = {}) => ({ id, tipo: 'video', durata: 40, originale: `/x/${id}.mp4`, ...extra });

test('pool B-roll: solo sorgenti B-roll con il file presente, ordine stabile, una clip per sorgente, mai oltre max', () => {
  const sorgenti = [
    src('C1460'), src('C1458'), src('C1459'), src('C1461'),
    src('Parlato', { principale: true }), src('Cam', { sync: { con: 'Parlato' } }), src('Schermo', { schermo: true }), src('Reaz', { reazione: true }),
    src('Mancante', { originale: '/x/non-c-e.mp4' }), src('Corto', { durata: 1 }), { id: 'foto', tipo: 'immagine', originale: '/x/f.jpg', durata: 5 },
  ];
  const esiste = (f) => !/non-c-e/.test(f);
  assert.equal(eBrollDelPool(sorgenti[4], esiste), false);
  const tre = scegliPoolBroll(sorgenti, { max: 3, esiste });
  assert.deepEqual(tre.map((p) => p.id), ['C1458', 'C1459', 'C1460']);
  assert.equal(scegliPoolBroll(sorgenti, { max: 2, esiste }).length, 2);
  assert.equal(scegliPoolBroll(sorgenti, { max: 0, esiste }).length, 0);
  assert.deepEqual(scegliPoolBroll(sorgenti, { max: 3, esiste }), tre, 'stessa scelta a ogni giro');
  for (const p of tre) assert.equal(p.dur, DUR_SPLIT);
});

test('pool B-roll: parte dal primo tratto nitido e fermo (hero frame), se no da un quarto; mai fuori dalla sorgente', () => {
  const [a, b, c] = scegliPoolBroll([
    src('A', { hero: { migliori: [[12, 16]], evita: [] } }),
    src('B'),
    src('C', { durata: 4, hero: { migliori: [[3.9, 4]], evita: [] } }),
  ], { max: 3 });
  assert.equal(a.da, 12);
  assert.equal(b.da, 10);
  assert.ok(c.da >= 0 && c.da + c.dur <= 4 - 0.1, JSON.stringify(c));
  assert.ok(c.dur <= 3.7);
});

test('foglio dei beat: un fotogramma per blocco al 70% del blocco, dentro la durata', () => {
  const blocchi = [{ startSec: 0, resetSec: 2, beat: 'talking_head', chiave: { testo: 'a' } }, { startSec: 2, resetSec: 4.4, beat: 'split_scene', chiave: { testo: 'b' } }, { startSec: 19, resetSec: 30, beat: 'collage_bianco', chiave: { testo: 'c' } }];
  const q = frameBeat(blocchi, 30, 20);
  assert.deepEqual(q.map((x) => x.frame), [Math.round(1.4 * 30), Math.round((2 + 2.4 * QUOTA_BLOCCO) * 30), 599]);
  assert.deepEqual(q.map((x) => x.beat), ['talking_head', 'split_scene', 'collage_bianco']);
  assert.deepEqual(frameBeat([], 30, 20), []);
});

const conFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
test('foglio dei beat: crea tahrima-beat.jpg con tutti i fotogrammi (render finto)', { skip: !conFfmpeg && 'senza ffmpeg' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahrima-fogli-'));
  try {
    const blocchi = Array.from({ length: 7 }, (_, i) => ({ startSec: i * 2, resetSec: i * 2 + 2, beat: 'talking_head', chiave: { testo: `b${i}` } }));
    const chiamate = [];
    const out = path.join(dir, 'tahrima-beat.jpg');
    const r = await fogliBeatTahrima({
      blocchi, fps: 30, durataSec: 14, entryPoint: 'x', propsPath: 'y', out,
      renderStills: async ({ targets }) => { for (const t of targets) { chiamate.push(t.frame); await sharp({ create: { width: 270, height: 480, channels: 3, background: '#223' } }).png().toFile(t.outPng); } },
    });
    assert.equal(chiamate.length, 7);
    assert.equal(r.quadri.length, 7);
    const m = await sharp(out).metadata();
    assert.equal(m.format, 'jpeg');
    assert.ok(m.width >= 5 * 360 && m.height >= 2 * 600, `${m.width}×${m.height}`);
    void execFileSync;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
