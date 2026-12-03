import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALTO_SCRITTA, guardiaZone, topLibero } from './guardia-zone.mjs';
import { ZONA } from './zone.mjs';

// 🛡️ Guardia prima del render (3/12): zone.json e viso sul piano finito
const box = { alto: 600, basso: 1000, sx: 340, dx: 740 }; // faccia tra y 600 e 1000

test('topLibero: fuori dalla zona rientra, sulla faccia va nel posto libero più vicino', () => {
  assert.equal(topLibero(100, 200, null), ZONA.sicura.y0, 'sopra y 240 rientra');
  assert.equal(topLibero(1500, 200, null), ZONA.sicura.y1 - 200, 'nel «cimitero» risale');
  assert.equal(topLibero(300, 200, box), 300, 'sopra la testa va già bene');
  assert.equal(topLibero(650, 200, box), 370, 'sulla fronte: sale sopra la testa (più vicino)');
  assert.equal(topLibero(900, 200, box), 1030, 'sulla bocca: scende sotto il mento (più vicino)');
  const enorme = { alto: 250, basso: 1500, sx: 0, dx: 1080 };
  assert.equal(topLibero(800, 200, enorme), 800, 'nessun posto libero: decide lo stile');
});

test('guardiaZone: tocca solo le scritte con quota, conta senza testi, sulle macchine dei pezzi solo la zona', () => {
  // viso al centro tra 0 e 10 s: y 0,42 di 1920 ≈ 806, s 0,2 → faccia ≈ 518–1037
  const viso = Array.from({ length: 11 }, (_, t) => [t, 0.5, 0.42, 0.2]);
  const piano = () => ({ viso, keywords: [
    { at: 1, dur: 2, word: 'A', top: 700 }, // sulla faccia
    { at: 4, dur: 2, word: 'B', top: 1600 }, // nel cimitero
    { at: 6, dur: 2, word: 'C' }, // senza quota: lo stile
    { at: 8, dur: 1, word: 'D', top: 260 }, // a posto
  ] });
  const p = piano();
  const e = guardiaZone(p);
  assert.deepEqual(e, { controllate: 3, rientrate: 1, spostate: 1 }); // B rientra sotto il mento, già fuori dalla faccia
  const [a, b, c, d] = p.keywords;
  assert.ok(a.top + ALTO_SCRITTA <= 518 - 30 || a.top >= 1037 + 30, `A a ${a.top}`);
  assert.ok(b.top + ALTO_SCRITTA <= ZONA.sicura.y1 && (b.top + ALTO_SCRITTA <= 518 || b.top >= 1037), `B a ${b.top}`);
  assert.equal(c.top, undefined);
  assert.equal(d.top, 260);
  const q = piano();
  assert.deepEqual(guardiaZone(q, { conViso: false }), { controllate: 3, rientrate: 1, spostate: 0 });
  assert.equal(q.keywords[0].top, 700, 'senza viso la A resta (in Remotion la sposta lo stile)');
});
