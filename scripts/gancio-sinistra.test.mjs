// gancio in alto a sinistra con una parola arancione (10/12, dati Instagram, Style Guide 3.4 ter)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leggiStile } from './stile-su-misura.mjs';
import { parolaAccesa } from '../src/gancio.ts';

test('«Titolo apertura: alto a sinistra» accende il gancio a sinistra', () => {
  assert.equal(leggiStile('Titolo apertura: alto a sinistra\nColore accento: #FF6A13', 'Pulito').grafica.gancioSinistra, true);
  assert.equal(leggiStile('Titoli: no', 'Altro').grafica.gancioSinistra, undefined);
});

test('la parola accesa: quella tra asterischi, se no la più lunga (a pari, l\'ultima)', () => {
  assert.equal(parolaAccesa('LA GOD MODE DI CLAUDE'.split(' ')), 4);
  assert.equal(parolaAccesa('BORSA GIMBAL'.split(' ')), 1);
  assert.equal(parolaAccesa('LA *GOD* MODE DI CLAUDE'.split(' ')), 1);
  assert.equal(parolaAccesa('IL 4K'.split(' ')), 1);
});

// 10/12, Rick: «HAI *40 ANNI*» usciva con solo «ANNI» arancione e, con la faccia a y 430, il gancio spariva del tutto
import { paroleAccese, posaGancio } from '../src/gancio.ts';
const misura = (r, max) => Math.min(max, Math.floor(760 / Math.max(1, r.length * 0.55)));

test('tutte le parole tra asterischi sono accese, anche su più parole', () => {
  assert.deepEqual([...paroleAccese('HAI *40 ANNI*'.split(' '))], [1, 2]);
  assert.deepEqual([...paroleAccese('LA *GOD* MODE'.split(' '))], [1]);
  assert.deepEqual([...paroleAccese('BORSA GIMBAL'.split(' '))], [1]);
});

test('il gancio sta in alto anche con poco spazio sopra la faccia: una riga, più piccola', () => {
  const p = posaGancio('HAI *40 ANNI*', { alto: 430, basso: 1115 }, misura);
  assert.equal(p.top, 250);
  assert.equal(p.righe.length, 1);
  assert.ok(p.top + p.alto <= 400, `alto ${p.alto}`);
  assert.ok(p.fs >= 90);
});

test('senza faccia: in alto, grande, su più righe', () => {
  const p = posaGancio('LA GOD MODE DI CLAUDE', null, misura);
  assert.equal(p.top, 250);
  assert.ok(p.fs >= 120 && p.righe.length >= 2);
});

test('faccia altissima: sotto il mento; nessun posto: niente gancio', () => {
  const sotto = posaGancio('HAI *40 ANNI*', { alto: 300, basso: 900 }, misura);
  assert.equal(sotto.top, 930);
  assert.equal(posaGancio('HAI *40 ANNI*', { alto: 300, basso: 1400 }, misura), null);
});

test('se sopra la testa manca poco, rimpicciolisce e resta in alto (Rick: mancava 1 px)', () => {
  const p = posaGancio('HAI *40 ANNI*', { alto: 420, basso: 1115 }, misura);
  assert.equal(p.top, 250);
  assert.ok(p.top + p.alto <= 390 && p.fs >= 90, JSON.stringify(p));
});
