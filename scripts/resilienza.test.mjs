import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import {
  calcolaConcorrenzaFfmpeg,
  calcolaConcorrenzaRemotion,
  eErroreTransitorioDrive,
  eseguiConStderr,
  eseguiSyncConStderr,
  estraiRigheErroreFfmpeg,
  ispezionaMediaPreventivo,
  leggiCheckpoint,
  pulisciCheckpoint,
  pulisciTemporanei,
  ritentaConBackoff,
  ritentaSyncConBackoff,
  salvaCheckpoint,
} from './resilienza.mjs';

test('controllo preventivo: riconosce 4K VFR iPhone pesante (1.8 GB)', () => {
  const res = ispezionaMediaPreventivo(
    {
      video: true,
      durata: 95.4,
      w: 2160,
      h: 3840,
      fps: 29.82,
      avgFps: 29.82,
      rFps: 60,
      vfr: true,
      bitDepth: 8,
      codec: 'hevc',
      colore: { pix: 'yuv420p', trc: 'bt709' },
    },
    { file: 'IMG_4021.MOV', byte: 1.8 * 1024 ** 3 },
  );
  assert.equal(res.ok, true);
  assert.equal(res.vfr, true);
  assert.equal(res.quattroK, true);
  assert.equal(res.pesante, true);
  assert.equal(res.fpsSicuro, 30);
  assert.ok(res.avvisi.some((a) => /VFR/i.test(a)), 'atteso avviso VFR');
  assert.ok(res.avvisi.some((a) => /4K pesante/i.test(a)), 'atteso avviso 4K pesante');
});

test('controllo preventivo: riconosce Sony 10-bit 4K e blocca file corrotti', () => {
  const sony = ispezionaMediaPreventivo(
    {
      video: true,
      durata: 120,
      w: 3840,
      h: 2160,
      fps: 23.98,
      avgFps: 23.98,
      rFps: 23.98,
      bitDepth: 10,
      codec: 'h264',
      colore: { pix: 'yuv422p10le', trc: 'bt709' },
    },
    { file: 'C0042.MP4', byte: 2.3 * 1024 ** 3 },
  );
  assert.equal(sony.ok, true);
  assert.equal(sony.dieciBit, true);
  assert.equal(sony.vfr, false);
  assert.equal(sony.fpsSicuro, 24);
  assert.ok(sony.avvisi.some((a) => /10-bit/i.test(a)));

  const corrotto = ispezionaMediaPreventivo(
    { video: true, durata: 0, w: 0, h: 0 },
    { file: 'rotto.mp4', byte: 1024 },
  );
  assert.equal(corrotto.ok, false);
  assert.ok(corrotto.errori.length >= 2);
});

test('concorrenza adattiva ffmpeg e Remotion su file pesanti 1-3 GB e RAM limitata', () => {
  const leggeri = [{ tipo: 'video', byte: 120 * 1024 ** 2, preventivo: { quattroK: false, dieciBit: false } }];
  const pesante4k10 = [{ tipo: 'video', byte: 2.4 * 1024 ** 3, preventivo: { quattroK: true, dieciBit: true } }];
  const pesante1gb = [{ tipo: 'video', byte: 1.2 * 1024 ** 3, preventivo: { quattroK: true, dieciBit: false } }];

  assert.equal(calcolaConcorrenzaFfmpeg(leggeri, { defaultLavoratori: 4, memoriaLiberaByte: 8 * 1024 ** 3 }), 4);
  assert.equal(calcolaConcorrenzaFfmpeg(pesante1gb, { defaultLavoratori: 4, memoriaLiberaByte: 6 * 1024 ** 3 }), 2);
  assert.equal(calcolaConcorrenzaFfmpeg(pesante4k10, { defaultLavoratori: 4, memoriaLiberaByte: 6 * 1024 ** 3 }), 1);
  assert.equal(calcolaConcorrenzaFfmpeg(leggeri, { defaultLavoratori: 4, memoriaLiberaByte: 1 * 1024 ** 3 }), 1);

  assert.equal(calcolaConcorrenzaRemotion(leggeri, { cpuCount: 4, memoriaLiberaByte: 8 * 1024 ** 3 }), '100%');
  assert.equal(calcolaConcorrenzaRemotion(pesante1gb, { cpuCount: 4, memoriaLiberaByte: 4 * 1024 ** 3 }), '2');
  assert.equal(calcolaConcorrenzaRemotion(leggeri, { cpuCount: 4, memoriaLiberaByte: 1 * 1024 ** 3 }), '1');
});

// su GitHub (controlli.yml) ffmpeg non è installato: il test va solo dove c'è
const senzaFfmpeg = { skip: spawnSync('ffmpeg', ['-version']).error ? 'niente ffmpeg qui' : false };

test('log esplicito errore ffmpeg: cattura stderr reale sia async che sync', senzaFfmpeg, async () => {
  const loggati = [];
  await assert.rejects(
    () => eseguiConStderr('ffmpeg', ['-v', 'error', '-i', '/non-esiste-questo-file-xyz.mp4', '-f', 'null', '-'], {
      inoltraStderr: false,
      log: (...a) => loggati.push(a.join(' ')),
    }),
    (err) => {
      assert.match(err.message, /ffmpeg terminato con codice/i);
      assert.match(err.message, /No such file or directory/i);
      return true;
    },
  );
  assert.ok(loggati.some((r) => /No such file or directory/i.test(r)), 'atteso log esplicito stderr ffmpeg');

  assert.throws(
    () => eseguiSyncConStderr('ffprobe', ['-v', 'error', '/non-esiste-questo-file-xyz.mp4']),
    /No such file or directory/i,
  );
  assert.equal(estraiRigheErroreFfmpeg('frame=  10 fps=30\nInvalid data found\nConversion failed!\n', 2), 'Invalid data found | Conversion failed!');
});

test('retry con backoff su errori transitori Drive e stop immediato su errori definitivi', async () => {
  assert.equal(eErroreTransitorioDrive('HTTP 429 userRateLimitExceeded'), true);
  assert.equal(eErroreTransitorioDrive('read tcp: connection reset by peer'), true);
  assert.equal(eErroreTransitorioDrive('Failed to lsjson: directory not found'), false);
  assert.equal(eErroreTransitorioDrive('404 object not found'), false);

  const attese = [];
  let n = 0;
  const ok = await ritentaConBackoff(
    async () => {
      n += 1;
      if (n < 3) throw new Error('HTTP 429 rate limit exceeded');
      return 'fatto';
    },
    {
      tentativi: 4,
      baseMs: 100,
      maxMs: 1000,
      ritentaSe: eErroreTransitorioDrive,
      sleep: async (ms) => { attese.push(ms); },
    },
  );
  assert.equal(ok, 'fatto');
  assert.deepEqual(attese, [100, 200]);

  let chiamateDef = 0;
  assert.throws(() => ritentaSyncConBackoff(
    () => {
      chiamateDef += 1;
      throw new Error('directory not found');
    },
    { tentativi: 4, baseMs: 50, ritentaSe: eErroreTransitorioDrive, sleepSync: () => {} },
  ), /directory not found/);
  assert.equal(chiamateDef, 1, 'non deve ritentare su errori definitivi');
});

test('checkpoint atomici su disco: salvataggio, ripresa, validazione impronta e pulizia', () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ck-test-'));
  try {
    salvaCheckpoint('Video Test 4K', 'trascrizione', {
      impronta: 'abc123',
      sorgentiParole: [{ id: 'clip1', parole: [{ w: 'Ciao', s: 0.1, e: 0.4 }] }],
    }, { baseDir });
    salvaCheckpoint('Video Test 4K', 'piano', {
      impronta: 'abc123',
      stile: 'ParametricReel',
      piano: { clips: [{ file: 'clip1.mp4', start: 0, end: 10 }] },
    }, { baseDir });

    const tr = leggiCheckpoint('Video Test 4K', 'trascrizione', {
      baseDir,
      valida: (d) => d.impronta === 'abc123',
    });
    assert.equal(tr.sorgentiParole[0].parole[0].w, 'Ciao');

    const trSbagliata = leggiCheckpoint('Video Test 4K', 'trascrizione', {
      baseDir,
      valida: (d) => d.impronta === 'diversa',
    });
    assert.equal(trSbagliata, null);

    const pi = leggiCheckpoint('Video Test 4K', 'piano', { baseDir });
    assert.equal(pi.stile, 'ParametricReel');

    pulisciCheckpoint('Video Test 4K', { baseDir });
    assert.equal(leggiCheckpoint('Video Test 4K', 'piano', { baseDir }), null);
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true });
  }
});

test('pulisciTemporanei rimuove directory e file temporanei e conta i byte liberati', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-test-'));
  const dir = path.join(tmp, 'media');
  fs.mkdirSync(dir, { recursive: true });
  const f1 = path.join(dir, 'seg_000.mp4');
  const f2 = path.join(tmp, 'audio.mp3');
  fs.writeFileSync(f1, Buffer.alloc(4096));
  fs.writeFileSync(f2, Buffer.alloc(2048));

  const liberati = pulisciTemporanei({ dirs: [dir], files: [f2] });
  assert.equal(liberati, 6144);
  assert.equal(fs.existsSync(dir), false);
  assert.equal(fs.existsSync(f2), false);
  fs.rmSync(tmp, { recursive: true, force: true });
});
