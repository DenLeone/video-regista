// blackden-tahrima-v1: pool di B-roll per lo split e foglio contatti dei beat (funzioni pure + render finto).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { DUR_SPLIT, eBrollDelPool, scegliPoolBroll } from './tahrima-broll.mjs';
import { alleggeriscoTaglio, comandiTaglio } from './regista.mjs';
import { fogliBeatTahrima, frameBeat, LATO_1X1, QUOTA_BLOCCO, ritaglio1x1 } from './stili/tahrima-fogli.mjs';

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

test('ritaglio 1:1: quadrato nativo di 800 px attorno a testa e spalle, sempre dentro il fotogramma 1080×1920', () => {
  const r = ritaglio1x1({ alto: 600, basso: 900, sx: 400, dx: 680 });
  assert.deepEqual(r, { x: 140, y: 480, w: LATO_1X1, h: LATO_1X1 });
  assert.deepEqual(ritaglio1x1({ alto: 20, basso: 300, sx: 0, dx: 200 }), { x: 0, y: 0, w: 800, h: 800 });
  assert.deepEqual(ritaglio1x1({ alto: 1700, basso: 1900, sx: 900, dx: 1080 }), { x: 280, y: 1120, w: 800, h: 800 });
  const nullo = ritaglio1x1(null);
  assert.ok(nullo.x >= 0 && nullo.y >= 0 && nullo.x + nullo.w <= 1080 && nullo.y + nullo.h <= 1920);
});

test('foglio dei beat: con uno split_scene scrive anche tahrima-contorno-1x1.jpg dal fotogramma nativo (800×800, nessuna riduzione)', { skip: !conFfmpeg && 'senza ffmpeg' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahrima-1x1-'));
  try {
    const blocchi = [
      { startSec: 0, resetSec: 2, beat: 'talking_head', chiave: { testo: 'a' }, viso: null },
      { startSec: 2, resetSec: 4, beat: 'split_scene', chiave: { testo: 'b' }, viso: { alto: 600, basso: 900, sx: 400, dx: 680 } },
    ];
    const out = path.join(dir, 'tahrima-beat.jpg');
    const r = await fogliBeatTahrima({
      blocchi, fps: 30, durataSec: 4, entryPoint: 'x', propsPath: 'y', out,
      renderStills: async ({ targets }) => { for (const t of targets) await sharp({ create: { width: 1080, height: 1920, channels: 3, background: '#335' } }).png().toFile(t.outPng); },
    });
    assert.equal(r.contorno1x1, path.join(dir, 'tahrima-contorno-1x1.jpg'));
    const m = await sharp(r.contorno1x1).metadata();
    assert.deepEqual([m.format, m.width, m.height], ['jpeg', 800, 800]);
    // senza split non si crea
    const out2 = path.join(dir, 'b', 'foglio.jpg');
    const r2 = await fogliBeatTahrima({ blocchi: [blocchi[0]], fps: 30, durataSec: 4, entryPoint: 'x', propsPath: 'y', out: out2,
      renderStills: async ({ targets }) => { for (const t of targets) await sharp({ create: { width: 1080, height: 1920, channels: 3, background: '#335' } }).png().toFile(t.outPng); } });
    assert.equal(r2.contorno1x1, null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('B-roll dello split: stesso filtro e risoluzione del taglio normale, ma codifica leggera (crf 23, veryfast, GOP di 1 s) e nessun audio', () => {
  const sorgente = { originale: '/x/c.mp4', tipo: 'video', orient: 'v', colore: {} , durata: 40 };
  const normale = comandiTaglio(sorgente, 3, 3.2, '/m/tah_br_0.mp4', false, false, 1, 1, 25);
  const leggero = alleggeriscoTaglio(normale);
  assert.equal(normale[normale.indexOf('-crf') + 1], '12', 'il master di sempre non cambia');
  assert.equal(leggero[leggero.indexOf('-crf') + 1], '23');
  assert.equal(leggero[leggero.indexOf('-preset') + 1], 'veryfast');
  assert.equal(leggero[leggero.indexOf('-g') + 1], '25');
  assert.equal(leggero[leggero.indexOf('-vf') + 1], normale[normale.indexOf('-vf') + 1], 'stessi filtri e stessi colori');
  assert.ok(leggero.includes('-an'));
  assert.equal(leggero[leggero.indexOf('-pix_fmt') + 1], 'yuv420p');
  assert.equal(leggero.at(-1), '/m/tah_br_0.mp4');
  assert.deepEqual(normale, comandiTaglio(sorgente, 3, 3.2, '/m/tah_br_0.mp4', false, false, 1, 1, 25), 'alleggeriscoTaglio non modifica l\'originale');
});
