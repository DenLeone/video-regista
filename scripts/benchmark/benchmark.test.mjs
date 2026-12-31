// 🧪 Il benchmark misura davvero: su un taglio giusto non trova niente, su uno rotto apposta trova il difetto.
import assert from 'node:assert/strict';
import test from 'node:test';
import { giuntiDi, misuraTaglio, salti } from './misure.mjs';
import { COPIONE, sintetizza, SR } from './voce-finta.mjs';

const clip = (da, a) => ({ start: da, end: a, audio: { file: 'v.wav', start: da } });

test('voce finta: ripetibile e con i difetti piantati nel copione', () => {
  const a = sintetizza(COPIONE), b = sintetizza(COPIONE);
  assert.deepEqual(a.pcm.slice(20000, 20050), b.pcm.slice(20000, 20050));
  assert.equal(a.parole.filter((p) => p.scarto).length, 8);
  for (const pausa of [0.15, 0.35, 0.8, 1.8]) assert.ok(COPIONE.some((p) => p.dopo === pausa), `pausa di ${pausa} s`);
});

test('misure: taglio buono pulito, parola mozzata, pausa lunga e scarto rimasto si vedono', () => {
  const parole = [{ s: 0.2, e: 0.5 }, { s: 0.6, e: 0.9, scarto: 'ripetizione' }, { s: 1.8, e: 2.1 }];
  const buono = misuraTaglio([clip(0.1, 0.55), clip(1.75, 2.2)], parole);
  assert.deepEqual([buono.mozzate, buono.sparite, buono.scartiRimasti, buono.pauseOltre036], [0, 0, 0, 0]);
  const rotto = misuraTaglio([clip(0.25, 2.2)], parole);
  assert.deepEqual([rotto.mozzate, rotto.sparite, rotto.scartiRimasti, rotto.pauseOltre036], [1, 0, 1, 1]);
  assert.equal(rotto.mozzateMs, 50);
});

test('misure: un salto secco su un giunto è un clic, un giunto continuo no', () => {
  const seno = Float32Array.from({ length: SR }, (_, i) => 0.05 * Math.sin(2 * Math.PI * 50 * i / SR)), rotto = seno.map((v, i) => (i < SR / 2 ? v : -0.05));
  const g = giuntiDi([clip(0, 0.5), clip(0, 0.5)]);
  assert.equal(salti(seno, g).n, 0);
  assert.equal(salti(rotto, g).n, 1);
});
