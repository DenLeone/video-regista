// 🎯 tagli con le parole allineate (scripts/audio.mjs frasi `allineate`): dall'11/12 cuscinetto naturale di 0,12 s prima e
// 0,15 s dopo (prima 0,04/0,08: tagli mozzati), mai dentro una parola e mai più largo del taglio senza allineamento (0,12/0,18).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ATTACCO_ALLINEATO, CODA_ALLINEATA, frasi, HOP } from './audio.mjs';

// inviluppo finto (5 ms): voce a −20 dB in [0,5–1,5] e [2,5–3,5], silenzio a −60; 4 s
const db = Array.from({ length: Math.round(4 / HOP) }, (_, i) => ((i * HOP >= 0.5 && i * HOP < 1.5) || (i * HOP >= 2.5 && i * HOP < 3.5) ? -20 : -60));
const parole = [{ w: 'ciao', s: 0.48, e: 1.0 }, { w: 'a', s: 1.0, e: 1.52 }, { w: 'tutti.', s: 2.5, e: 3.5 }];
const bordi = (fr) => fr.map((f) => [f.inizio, f.fine]);

test('senza allineamento: 0,12 s prima e 0,18 s dopo la voce sopra soglia', () => {
  assert.deepEqual(bordi(frasi(parole, db, 4)), [[0.38, 1.68], [2.38, 3.68]]);
});

test('con le parole allineate: cuscinetto di 120–180 ms (0,12 s prima e 0,15 s dopo), dal bordo più largo tra voce e parola', () => {
  assert.deepEqual([ATTACCO_ALLINEATO, CODA_ALLINEATA], [0.12, 0.15]);
  for (const x of [ATTACCO_ALLINEATO, CODA_ALLINEATA]) assert.ok(x >= 0.12 && x <= 0.18);
  const fr = frasi(parole, db, 4, { allineate: true });
  assert.deepEqual(bordi(fr), [[0.38, 1.67], [2.38, 3.65]]);
  // mai dentro una parola: la frase contiene sempre tutta la prima e tutta l'ultima parola
  for (const f of fr) {
    const dentro = parole.filter((p) => p.s < f.fine && p.e > f.inizio);
    assert.ok(dentro.every((p) => p.s >= f.inizio && p.e <= f.fine), JSON.stringify(f));
  }
  assert.deepEqual(fr.map((f) => f.testo), ['ciao a', 'tutti.']);
});

test('parola allineata che parte prima della voce sopra soglia (attacco morbido): il taglio non si allarga oltre il solito', () => {
  const fr = frasi([{ w: 'ciao', s: 0.4, e: 1.0 }, ...parole.slice(1)], db, 4, { allineate: true });
  assert.equal(fr[0].inizio, 0.38);
});
