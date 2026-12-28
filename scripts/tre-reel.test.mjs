import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pulisciMomenti } from './tre-reel.mjs';

// 12 frasi da 10 s: [0–9,5] [10–19,5] … [110–119,5]
const FRASI = Array.from({ length: 12 }, (_, i) => ({ a: i * 10, b: i * 10 + 9.5, t: `frase ${i}` }));
const tempi = (lista, quanti = 3, frasi = FRASI) => pulisciMomenti(lista, frasi, 120, quanti).map((m) => [m.da, m.a]);

test('pulisciMomenti: lista assente o vuota, zero frasi = nessun momento', () => {
  for (const l of [undefined, null, []]) assert.deepEqual(tempi(l), []);
  assert.deepEqual(tempi([{ da: 0, a: 30 }], 3, []), []);
});

test('pulisciMomenti: i tempi si agganciano alle frasi vere, col margine, in ordine e mai oltre `quanti`', () => {
  assert.deepEqual(tempi([{ da: 51, a: 78 }, { da: 1.2, a: 28 }]), [[0, 29.9], [49.75, 79.9]]);
  assert.deepEqual(tempi([{ da: 10, a: 39 }, { da: 50, a: 79 }, { da: 90, a: 119 }], 2).length, 2);
  assert.deepEqual(tempi([{ da: 91, a: 400 }]), [[89.75, 119.9]]); // oltre la fine: l'ultima frase
  assert.deepEqual(tempi([{ da: '10', a: '39' }]), [[9.75, 39.9]]); // numeri scritti come testo
});

test('pulisciMomenti: tempi non numerici fuori, gli altri restano', () => {
  const buono = { da: 50, a: 79 };
  for (const m of [{ da: 'inizio', a: 28 }, { da: null, a: 28 }, { da: '', a: 28 }, { a: 28 }, { da: 0, a: 'fine' }, {}, null]) assert.deepEqual(tempi([m, buono]), [[49.75, 79.9]], JSON.stringify(m));
});

test('pulisciMomenti: sovrapposti = vince il primo; durata solo tra 20 e 45 secondi', () => {
  assert.deepEqual(tempi([{ da: 20, a: 49 }, { da: 40, a: 69 }, { da: 70, a: 99 }]), [[19.75, 49.9], [69.75, 99.9]]);
  assert.deepEqual(tempi([{ da: 0, a: 9.5 }]), []); // 9,9 s
  assert.deepEqual(tempi([{ da: 0, a: 19.5 }]), []); // 19,9 s
  assert.deepEqual(tempi([{ da: 10, a: 29.5 }]), [[9.75, 29.9]]); // 20,15 s
  assert.deepEqual(tempi([{ da: 0, a: 49.5 }]), []); // 49,9 s
});
