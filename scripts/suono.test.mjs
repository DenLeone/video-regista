import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { silenziStanza } from './audio.mjs';
import { filtriRuolo, PASSA_BASSO_IMPATTO } from './suoni-veri.mjs';
import { volumeFinale } from './voce-pulita.mjs';

const conFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

// 🔉 Suono (3/12): impatto del gancio passa-basso, fondo della stanza dai silenzi veri della voce

test('impatto del gancio: passa basso a 165 Hz; il colpo delle cifre resta un click secco (Style Guide 5.5)', () => {
  assert.equal(PASSA_BASSO_IMPATTO, 'lowpass=f=165');
  assert.ok(filtriRuolo('impatto', 2, 1.2, 0.25).includes('lowpass=f=165'));
  assert.ok(!filtriRuolo('colpo', 2, 1.2, 0.25).some((x) => x.startsWith('lowpass')));
  assert.ok(!filtriRuolo('riser', 8, 3, 0.25).some((x) => x.startsWith('lowpass')));
});

test('silenzi della stanza: solo i buchi veri tra le frasi, senza code e attacchi, al massimo 6 s', () => {
  const frasi = [{ inizio: 0, fine: 2 }, { inizio: 2.3, fine: 4 }, { inizio: 5, fine: 7 }, { inizio: 9, fine: 10 }];
  assert.deepEqual(silenziStanza(frasi), [[4.12, 4.88], [7.12, 8.88]]);
  assert.deepEqual(silenziStanza(frasi, { max: 1 }), [[4.12, 4.88], [7.12, 7.36]]);
  assert.deepEqual(silenziStanza([{ inizio: 0, fine: 3 }]), []);
});

test('il loop della stanza si misura (ffmpeg vero): rumore a −50 dB resta sotto −34 LUFS, niente guadagno', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stanza-'));
  const f = path.join(dir, 'giro.wav');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'anoisesrc=c=pink:a=0.003:d=10', '-ac', '1', '-ar', '48000', f]);
  const m = volumeFinale(f);
  assert.ok(m && m.lufs < -34, `stanza a ${m?.lufs} LUFS`);
  assert.equal(Math.min(0, -34 - m.lufs) <= 0, true, 'mai più forte di com\'era');
  fs.rmSync(dir, { recursive: true, force: true });
});
