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
