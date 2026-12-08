import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueRighe, postoCrisp, tempiParole } from '../src/crisp.ts';

test('crisp: «dietro» senza ritaglio della persona va davanti (mai sopra la faccia)', () => {
  assert.equal(postoCrisp('dietro', false), 'davanti');
  assert.equal(postoCrisp('dietro', true), 'dietro');
  assert.equal(postoCrisp('lato', false), 'lato');
  assert.equal(postoCrisp(undefined, true), 'davanti');
});

test('crisp: le parole entrano sull\'accento di Denis, se no una ogni 0,18 s', () => {
  const parole = [{ at: 10.0, w: 'Sono' }, { at: 10.3, w: 'dieci' }, { at: 10.9, w: 'founder,' }];
  assert.deepEqual(tempiParole('dieci founder', 10.2, 2, parole).map((x) => +x.toFixed(2)), [0, 0.7]);
  assert.deepEqual(tempiParole('S-TIER ADESSO', 5, 2, []).map((x) => +x.toFixed(2)), [0, 0.18]);
  // mai dopo metà scritta
  assert.ok(tempiParole('A B', 0, 0.2, [{ at: 0.19, w: 'b' }])[1] <= 0.1);
});

test('crisp: la frase dietro la testa si divide in due righe pari', () => {
  assert.deepEqual(dueRighe('AND THE LAST TWO'), ['AND THE', 'LAST TWO']);
  assert.deepEqual(dueRighe('FOUNDER'), ['FOUNDER']);
});

test('regia: posto e sfoca delle scritte crisp arrivano al piano (valori sconosciuti tolti)', async () => {
  const { risolviRegia } = await import('./regia.mjs');
  const parole = 'Sono dieci founder e gli ultimi due hanno portato tanto'.split(' ').map((w, i) => ({ w, s: i * 0.4, e: i * 0.4 + 0.3 }));
  const analisi = { fps: 30, sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 10, orient: 'h', parole }],
    frasi: [{ id: 'F001', principale: 'A', inizio: 0, fine: 4.2, testo: parole.map((p) => p.w).join(' ') }] };
  const { piano } = risolviRegia({ sequenza: [{ frase: 'F001', camera: 'A' }], keywords: [
    { frase: 'F001', word: 'dieci founder', posto: 'dietro', sfoca: true },
    { frase: 'F001', word: 'ultimi due', posto: 'sopra' },
  ] }, analisi);
  const [a, b] = piano.keywords;
  assert.equal(a.posto, 'dietro');
  assert.equal(a.sfoca, true);
  assert.equal(b.posto, undefined);
  assert.equal(b.sfoca, undefined);
});
