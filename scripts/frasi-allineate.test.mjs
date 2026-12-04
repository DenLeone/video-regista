// 🎯 tagli più stretti con le parole allineate (4/12, scripts/audio.mjs frasi `allineate`): respiro 0,04 s prima e 0,08 s
// dopo invece di 0,1 e 0,2, mai dentro una parola e mai più largo di prima. Senza allineamento tutto come prima.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ATTACCO_ALLINEATO, CODA_ALLINEATA, frasi, HOP } from './audio.mjs';

// inviluppo finto (5 ms): voce a −20 dB in [0,5–1,5] e [2,5–3,5], silenzio a −60; 4 s
const db = Array.from({ length: Math.round(4 / HOP) }, (_, i) => ((i * HOP >= 0.5 && i * HOP < 1.5) || (i * HOP >= 2.5 && i * HOP < 3.5) ? -20 : -60));
const parole = [{ w: 'ciao', s: 0.48, e: 1.0 }, { w: 'a', s: 1.0, e: 1.52 }, { w: 'tutti.', s: 2.5, e: 3.5 }];
const bordi = (fr) => fr.map((f) => [f.inizio, f.fine]);

test('senza allineamento: i bordi di sempre (0,1 s prima, 0,2 s dopo la voce sopra soglia)', () => {
  assert.deepEqual(bordi(frasi(parole, db, 4)), [[0.4, 1.7], [2.4, 3.7]]);
});

test('con le parole allineate: 0,04 s prima e 0,08 s dopo, dal bordo più largo tra voce e parola', () => {
  assert.deepEqual([ATTACCO_ALLINEATO, CODA_ALLINEATA], [0.04, 0.08]);
  const fr = frasi(parole, db, 4, { allineate: true });
  assert.deepEqual(bordi(fr), [[0.44, 1.6], [2.46, 3.58]]);
  // mai dentro una parola: la frase contiene sempre tutta la prima e tutta l'ultima parola
  for (const f of fr) {
    const dentro = parole.filter((p) => p.s < f.fine && p.e > f.inizio);
    assert.ok(dentro.every((p) => p.s >= f.inizio && p.e <= f.fine), JSON.stringify(f));
  }
  assert.deepEqual(fr.map((f) => f.testo), ['ciao a', 'tutti.']);
});

test('parola allineata che parte prima della voce sopra soglia (attacco morbido): il taglio non si allarga oltre il solito', () => {
  const fr = frasi([{ w: 'ciao', s: 0.4, e: 1.0 }, ...parole.slice(1)], db, 4, { allineate: true });
  assert.equal(fr[0].inizio, 0.4);
});
