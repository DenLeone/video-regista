// 🎬 Hollywood layer (3/12): rack focus, vuoto finale, Camera Impact, 2.5D, luce anamorfica; atti e vuoto dalla regia
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { expoOut, fuoco, FUOCO, impatto, IMPATTO, luce, LUCE, parallasse, PARALLASSE, spintaFinale, SPINTA_FINALE } from '../src/hollywood.ts';
import { attiDaRegia, vuoleHollywood, vuotoFinale } from './hollywood.mjs';
import { leggiStile } from './stile-su-misura.mjs';

test('rack focus: 0 → 4,5 px con expoOut mentre c\'è la grafica, nitido all\'uscita e fuori', () => {
  const g = [{ at: 2, dur: 3 }];
  assert.equal(fuoco(1.9, g), 0);
  assert.equal(fuoco(2, g), 0);
  assert.ok(fuoco(2.1, g) > 2, 'expoOut: parte veloce');
  assert.equal(fuoco(3, g), FUOCO.px);
  assert.ok(fuoco(4.9, g) < FUOCO.px && fuoco(4.9, g) > 0, 'torna a fuoco');
  assert.equal(fuoco(5, g), 0, 'nitido all\'uscita');
  assert.equal(fuoco(6, g), 0);
  assert.equal(expoOut(1), 1);
  assert.ok(FUOCO.px === 4.5);
});

test('vuoto finale: il viso avanza fino a 104% durante l\'ultima frase, prima resta fermo', () => {
  const v = { at: 10, dur: 2 };
  assert.equal(spintaFinale(9.9, v), 1);
  assert.equal(spintaFinale(10, v), 1);
  assert.ok(spintaFinale(11, v) > 1 && spintaFinale(11, v) < SPINTA_FINALE);
  assert.equal(spintaFinale(12, v), SPINTA_FINALE);
  assert.equal(spintaFinale(5, undefined), 1);
});

test('Camera Impact: da 103% e −0,5° a fermo in 10 fotogrammi, solo ai cambi d\'atto', () => {
  assert.deepEqual(impatto(100, [100]), { scala: 1.03, gradi: -0.5 });
  assert.deepEqual(impatto(100 + IMPATTO.len, [100]), { scala: 1, gradi: 0 });
  const metà = impatto(105, [100]);
  assert.ok(metà.scala < 1.03 && metà.scala > 1 && metà.gradi > -0.5 && metà.gradi < 0);
  assert.deepEqual(impatto(50, [100]), { scala: 1, gradi: 0 });
});

test('2.5D e luce: parallasse dentro ±15 px (Style Guide 4.2), luce solo nei primi 0,6 s', () => {
  assert.equal(parallasse(0), PARALLASSE);
  assert.equal(parallasse(1), -PARALLASSE);
  assert.equal(parallasse(0.5), 0);
  assert.ok(PARALLASSE <= 15 && Math.abs(parallasse(-3)) <= 15 && Math.abs(parallasse(4)) <= 15);
  assert.equal(luce(-0.01, 0), null);
  assert.equal(luce(0, 0), 0);
  assert.equal(luce(0.3, 0), 0.5);
  assert.equal(luce(0.61, 0), null);
  assert.equal(LUCE.colore, '#F5B041');
  assert.equal(LUCE.opacita, 0.22);
});

test('i nuovi strati non escono dal riquadro della grafica: la luce sta dentro (overflow nascosto) e mai sul video intero', () => {
  const prove = fs.readFileSync(new URL('../src/ProveVisive.tsx', import.meta.url), 'utf8');
  assert.match(prove, /width: posto\.w, height: posto\.h, borderRadius: 14, overflow: 'hidden' \}\}><LuceAnamorfica/);
  for (const f of ['Cinematico.tsx', 'SuMisura.tsx']) {
    const s = fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    // la luce del titolo d'apertura: riquadro dentro x 60–1020, da y 240 in giù
    assert.match(s, /left: 60, width: 960, top: Math\.max\(240, \(k\.top \?\? 900\) - 20\), height: 300, overflow: 'hidden'/);
    assert.match(s, /<Obiettivo piano=\{piano\}><Clips /, `${f}: il fuoco va solo sulle clip`);
  }
});

test('Remotion deterministico: niente caso, animazioni CSS o transizioni nei componenti nuovi', () => {
  for (const f of ['Hollywood.tsx', 'LuceAnamorfica.tsx', 'hollywood.ts', 'volumi.ts', 'prove.ts', 'ProveVisive.tsx', 'DocumentoEvidenziato.tsx', 'MappaVerticale.tsx', 'GraficoCinetico.tsx']) {
    const s = fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /Math\.random|@keyframes|\btransition\s*:|\banimation\s*:|Date\.now/, f);
  }
});

test('atti e vuoto dalla regia; «Hollywood: sì» dal brief o dallo stile', () => {
  const seq = [{ frase: 'F001' }, { frase: 'F004' }, { broll: 'B' }, { frase: 'F009' }, { frase: 'F012' }];
  const inizi = [0, 4, 8, 10, 20];
  assert.deepEqual(attiDaRegia(['F004', 'F009'], seq, inizi, 23), [4, 10]);
  assert.deepEqual(attiDaRegia(['F009', 'F004'], seq, inizi, 23), [10], 'in ordine, se no il secondo esce');
  assert.deepEqual(attiDaRegia(['F001', 'F099'], seq, inizi, 23), [], 'a 0 s o inesistente: niente');
  assert.deepEqual(attiDaRegia(undefined, seq, inizi, 23), []);
  assert.deepEqual(vuotoFinale(seq, inizi, 23), { at: 20, dur: 3 });
  assert.equal(vuotoFinale(seq, inizi, 30), null, 'ultima frase di 10 s: niente vuoto');
  assert.equal(vuotoFinale([{ frase: 'F001' }], [0], 2), null, 'video troppo corto');
  assert.equal(vuoleHollywood('Stile: Ultron\nHollywood: sì'), true);
  assert.equal(vuoleHollywood('Stile: Ultron'), false);
  assert.equal(vuoleHollywood('', leggiStile('Nome: X\nHollywood: sì', 'X').grafica), true);
});
