// 👂 23/12: secondo orecchio per i sottotitoli (scripts/orecchio.mjs)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { applicaOrecchio, secondoOrecchio, sospetti } from './orecchio.mjs';

const P = (t) => t.split(' ').map((w, i) => ({ w, s: +(i * 0.4).toFixed(2), e: +(i * 0.4 + 0.35).toFixed(2) }));
test('sospetti: solo parole capite in modo diverso', () => {
  const W = P('Questo mutuo costa trecento euro ed è il il migliore'), S = P('questo muto costa 300 euro ehm ed è il migliore');
  assert.deepEqual(sospetti(W, S).map((d) => [d.i, d.n, d.w, d.s]), [[1, 1, ['mutuo'], ['muto']]]);
});
test('applicaOrecchio: maiuscola, punteggiatura e tempi restano; due parole al posto di una si dividono la finestra', () => {
  const W = P('Mutuo costa pocco, davvero');
  const r = applicaOrecchio(W, [{ i: 0, n: 1, s: ['muto'] }, { i: 2, n: 1, s: ['un', 'pacco'] }]);
  assert.deepEqual(r.map((p) => p.w), ['Muto', 'costa', 'un', 'pacco,', 'davvero']);
  assert.deepEqual([r[2].s, r[3].e], [W[2].s, W[2].e]); assert.ok(r[2].e <= r[3].s + 1e-9); assert.equal(W[0].w, 'Mutuo');
});
const haFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
test('si corregge solo se il giudice sente due volte la versione di Scribe; senza risposta resta Whisper', { skip: !haFfmpeg }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orecchio-')), voce = path.join(dir, 'v.wav');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '6', voce]);
  const W = P('questo mutuo costa pocco davvero'), S = P('questo muto costa poco davvero');
  const giudice = (giusta) => async (parts) => JSON.stringify(parts.filter((p) => /^Clip/.test(p.text || '')).map((p, k) => ({ n: k + 1, scelta: giusta(p.text.split('\n')[1]) })));
  const base = { parole: W, voce, mp3: voce, dir, trascrivi: async () => S };
  const si = await secondoOrecchio({ ...base, chiedi: giudice((a) => (/\[(muto|poco)\]/.test(a) ? 'A' : 'B')) });
  assert.equal(si.parole.map((p) => p.w).join(' '), 'questo muto costa poco davvero');
  const sempreA = await secondoOrecchio({ ...base, chiedi: giudice(() => 'A') }); // un giudice che risponde a caso non cambia niente
  assert.deepEqual(sempreA.parole, W); assert.equal(sempreA.corrette.length, 0);
  assert.deepEqual((await secondoOrecchio({ ...base, chiedi: async () => { throw new Error('giù'); } })).parole, W);
  assert.deepEqual((await secondoOrecchio({ ...base, trascrivi: async () => { throw new Error('HTTP 500'); }, chiedi: giudice(() => 'A') })).parole, W);
  fs.rmSync(dir, { recursive: true, force: true });
});
test('spento di base (Denis 23/12): lo accende solo REGISTA_ORECCHIO=1', async () => {
  process.env.CARTELLA ||= 'prova';
  const { orecchioAcceso } = await import('./regista.mjs');
  for (const v of [undefined, '', '0', 'true', 'sì']) assert.equal(orecchioAcceso({ REGISTA_ORECCHIO: v }), false);
  assert.equal(orecchioAcceso({ REGISTA_ORECCHIO: '1' }), true);
});
