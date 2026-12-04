import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { chiaveClip, datiClip, DIR_CACHE_CLIP, salvaCacheClip, scaricaCacheClip } from './cache-clip.mjs';

// 🧠 cache unica per clip (3/12). Le chiavi qui sotto sono le stesse attese in den (ispettore-riordino.test.mjs): se ne
// cambia una, Regista e Archivista non si ritrovano più.
test('chiave: MD5 di Drive (uguale anche se il file si sposta o si rinomina), se no peso|data', () => {
  assert.equal(chiaveClip({ Path: 'A/x.mp4', Hashes: { md5: 'ABC' } }), 'md5-abc');
  assert.equal(chiaveClip({ Path: 'B/Parlato/y.mp4', Hashes: { md5: 'abc' } }), 'md5-abc');
  assert.equal(chiaveClip({ Size: 10, ModTime: '2025-01-01T00:00:00Z' }), 'pd-120328ad1370bd96c598b531');
  assert.equal(chiaveClip({ Name: 'x' }), null);
});

test('datiClip: solo quello che vale per il file (parole solo della voce principale)', () => {
  assert.equal(datiClip({ tipo: 'immagine' }), null);
  assert.deepEqual(datiClip({ id: 'A', tipo: 'video', durata: 9, parlato: true, livello: -20, principale: true, parole: [{ w: 'ciao', s: 0, e: 0.3 }], sync: { con: 'B' } }),
    { tipo: 'video', durata: 9, parlato: true, livello: -20, parole: [{ w: 'ciao', s: 0, e: 0.3 }] });
  assert.equal(datiClip({ tipo: 'video', durata: 9, parole: [{ w: 'x' }] }).parole, undefined, 'camera agganciata: le parole non sono sue');
  // 4/12: parole allineate (scripts/allinea.mjs) segnate, così la clip non si riallinea; hero frame dei B-roll (scripts/hero-frame.mjs)
  assert.equal(datiClip({ tipo: 'video', durata: 9, principale: true, allineate: true, parole: [{ w: 'a', s: 0, e: 1 }] }).allineate, true);
  assert.equal(datiClip({ tipo: 'video', durata: 9, principale: true, parole: [{ w: 'a', s: 0, e: 1 }] }).allineate, undefined);
  assert.deepEqual(datiClip({ tipo: 'video', durata: 9, hero: { migliori: [[1, 4]], evita: [], fino: 9 } }).hero, { migliori: [[1, 4]], evita: [], fino: 9 });
});

test('scarica e salva: un agente scrive solo il suo campo, quelli degli altri restano', () => {
  const drive = new Map([[`${DIR_CACHE_CLIP}/md5-a.json`, JSON.stringify({ archivista: { descrizione: 'mani sul prodotto' } })]]);
  const rclone = (cmd, da, a, ...r) => {
    const lista = fs.readFileSync(r[r.indexOf('--files-from-raw') + 1] || r[1], 'utf8').split('\n').filter(Boolean);
    if (cmd !== 'copy') throw new Error(cmd);
    if (da.startsWith('gdrive:')) { for (const n of lista) if (drive.has(`${DIR_CACHE_CLIP}/${n}`)) fs.writeFileSync(path.join(a, n), drive.get(`${DIR_CACHE_CLIP}/${n}`)); }
    else for (const n of lista) drive.set(`${DIR_CACHE_CLIP}/${n}`, fs.readFileSync(path.join(da, n), 'utf8'));
    return '';
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cache-clip-'));
  const voci = scaricaCacheClip({ rclone, R: 'gdrive', chiavi: ['md5-a', 'md5-b', null, 'md5-a'], dir });
  assert.deepEqual([...voci.keys()], ['md5-a']);
  const n = salvaCacheClip({ rclone, R: 'gdrive', dir, chi: 'regista', voci, nuove: [['md5-a', { parlato: true }], ['md5-b', { parlato: false }], [undefined, { x: 1 }]] });
  assert.equal(n, 2);
  const a = JSON.parse(drive.get(`${DIR_CACHE_CLIP}/md5-a.json`));
  assert.equal(a.archivista.descrizione, 'mani sul prodotto');
  assert.equal(a.regista.parlato, true);
  assert.equal(JSON.parse(drive.get(`${DIR_CACHE_CLIP}/md5-b.json`)).regista.parlato, false);
  fs.rmSync(dir, { recursive: true, force: true });
});
