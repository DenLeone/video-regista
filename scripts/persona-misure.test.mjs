import assert from 'node:assert/strict';
import { test } from 'node:test';
import { costruisciMento } from './persona-misure.mjs';

test('le misure dei pezzi diventano una serie sulla timeline, in pixel, con la mediana', () => {
  const clips = [
    { start: 0, end: 2, ritaglio: { da: 0, misure: [[0, 0.3, 0.55], [0.33, 0.3, 0.55], [0.66, 0.3, 0.9] /* un'ombra */, [1, 0.3, 0.55], [1.33, 0.3, 0.55]] } },
    { start: 5, end: 8, ritaglio: { da: 0.5, misure: [[0, 0.32, 0.57]] } },
    { start: 9, end: 10 },
  ];
  const s = costruisciMento(clips);
  assert.equal(s.length, 6);
  assert.deepEqual(s[0], [0, 576, 1056]);
  assert.equal(s[2][2], 1056, 'la misura sbagliata (0,9) è scartata dalla mediana');
  assert.equal(s[5][0], 2.5, 'il secondo pezzo parte a 2 s + 0,5 s dell\'inizio del ritaglio');
  assert.deepEqual(costruisciMento([]), []);
  assert.deepEqual(costruisciMento([{ start: 0, end: 1 }]), []);
});
