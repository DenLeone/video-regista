import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DriveIlleggibile, fileAssente, leggiJsonDrive, leggiTestoDrive } from './drive-stato.mjs';

const errore = (campi, msg = 'Command failed: rclone cat gdrive:Zaffiro/_archivio.json') => Object.assign(new Error(msg), campi);
// ogni chiamata prende la risposta dopo; l'ultima si ripete
function finto(...risposte) {
  const f = () => { const r = risposte[Math.min(f.n++, risposte.length - 1)]; if (r instanceof Error) throw r; return r; };
  f.n = 0;
  return f;
}
const pause = [];
const opz = { attesaMs: 10, pausa: (ms) => pause.push(ms) };
const RETE = errore({ status: 1, stderr: 'dial tcp: i/o timeout' });

test('file assente: codice 3 o 4 di rclone (execFileSync o resilienza.mjs) o «not found» → vuoto, senza riprovare', () => {
  for (const e of [errore({ status: 3 }), errore({ status: 4 }), errore({ exitCode: 3 }), errore({ status: 1, stderr: 'ERROR : object not found' }), new Error('not found')]) {
    const f = finto(e);
    assert.deepEqual(leggiJsonDrive(f, { nuovo: 1 }, opz), { nuovo: 1 });
    assert.equal(f.n, 1);
  }
  assert.equal(leggiTestoDrive(finto(errore({ status: 3 })), opz), null);
  assert.equal(fileAssente(RETE), false);
});

test('rete: riprova, poi legge; se non passa è un errore senza nomi', () => {
  pause.length = 0;
  assert.deepEqual(leggiJsonDrive(finto(RETE, RETE, '{"a":1}'), {}, opz), { a: 1 });
  assert.deepEqual(pause, [10, 20]);
  const f = finto(RETE);
  assert.throws(() => leggiJsonDrive(f, {}, opz), (e) => e instanceof DriveIlleggibile && e.motivo === 'rete' && !/Zaffiro|gdrive/.test(e.message));
  assert.equal(f.n, 3);
  const una = finto(RETE); // chi passa un rclone che riprova già da solo
  assert.throws(() => leggiJsonDrive(una, {}, { ...opz, prove: 1 }), DriveIlleggibile);
  assert.equal(una.n, 1);
});

test('JSON rotto, 0 byte e soli spazi sono errori, senza riprovare; «{}» è un registro vuoto valido', () => {
  for (const t of ['{"Zaffiro', '', ' \n ']) {
    const f = finto(t);
    assert.throws(() => leggiJsonDrive(f, {}, opz), (e) => e instanceof DriveIlleggibile && e.motivo === 'rotto' && !/Zaffiro/.test(e.message));
    assert.equal(f.n, 1);
  }
  assert.deepEqual(leggiJsonDrive(finto('{}'), { nuovo: 1 }, opz), {});
  assert.equal(leggiTestoDrive(finto(''), opz), ''); // il testo vuoto lo giudica chi legge
});
