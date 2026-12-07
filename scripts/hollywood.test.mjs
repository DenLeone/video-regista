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

// 4/12: Style Guide 1.3 (niente finto camera shake, niente bagliori sul testo): scossa e luce solo con «Hollywood: sì»
test('senza «Hollywood: sì» scossa di camera e luce anamorfica restano spente, in ogni stile', () => {
  for (const b of ['', 'Stile: Cinematico', 'Hollywood: no', 'Hollywood: off', 'stile da film di Hollywood', 'Hollywood: sinistra']) assert.equal(vuoleHollywood(b), false, b);
  assert.equal(vuoleHollywood('', leggiStile('Nome: X\nHollywood: no', 'X').grafica), false);
  assert.equal(vuoleHollywood('', leggiStile('Nome: X', 'X').grafica), false);
  // la scossa: senza cambi d'atto (piano.hollywood spento → nessun cambio) la camera non si muove mai
  for (let fr = 0; fr < 60; fr++) assert.deepEqual(impatto(fr, []), { scala: 1, gradi: 0 });
  const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  assert.match(src('Hollywood.tsx'), /const cambi = piano\.hollywood \? .* : \[\];/, 'Obiettivo: i cambi d\'atto solo con piano.hollywood');
  assert.match(src('Hollywood.tsx'), /piano\.hollywood && sfx > 0/, 'colpo sotto solo con piano.hollywood');
  // ogni luce anamorfica nei componenti è accesa solo da piano.hollywood (direttamente o passata come `luce`)
  const usi = [];
  for (const f of fs.readdirSync(new URL('../src/', import.meta.url)).filter((x) => /\.tsx$/.test(x) && x !== 'LuceAnamorfica.tsx')) {
    src(f).split('\n').forEach((riga, i) => { if (riga.includes('<LuceAnamorfica')) usi.push([`${f}:${i + 1}`, riga]); });
  }
  assert.ok(usi.length >= 4, `trovate ${usi.length}`);
  for (const [dove, riga] of usi) assert.ok(/piano\.hollywood &&|attiva=\{piano\.hollywood\}|attiva=\{luce\}/.test(riga), `${dove}: luce non legata a «Hollywood: sì»`);
  assert.match(src('comune.tsx'), /luce=\{piano\.hollywood\}/, 'le schede ricevono la luce solo da piano.hollywood');
  // e piano.hollywood lo accende solo vuoleHollywood
  const regista = fs.readFileSync(new URL('./regista.mjs', import.meta.url), 'utf8');
  assert.deepEqual(regista.match(/piano\.hollywood\s*=[^=].*/g), ['piano.hollywood = true;']);
  assert.match(regista, /if \(vuoleHollywood\(BRIEF_PIENO, stileSuMisura\?\.grafica\)\) piano\.hollywood = true;/);
});

test('chiusura (Denis 7/12): spinta 100% → 106% sull\'ultima frase anche senza vuoto', async () => {
  const { fraseFinale } = await import('../src/hollywood.ts');
  assert.equal(SPINTA_FINALE, 1.06);
  const parole = [{ at: 0, w: 'Ciao' }, { at: 0.5, w: 'a' }, { at: 1, w: 'tutti.' }, { at: 14.2, w: 'Fine' }, { at: 15, w: 'davvero.' }];
  assert.deepEqual(fraseFinale(parole, 16), { at: 14.2, dur: 1.8 });
  assert.deepEqual(fraseFinale([{ at: 0, w: 'senza' }, { at: 1, w: 'punti' }], 16), { at: 13.5, dur: 2.5 }, 'senza punto: ultimi 2,5 s');
  assert.equal(fraseFinale(parole.slice(0, 3).concat([{ at: 1.5, w: 'poi' }]), 16).at, 11, 'mai più di 5 s');
  assert.equal(fraseFinale(parole, 3), null, 'video troppo corto');
  const f = fraseFinale(parole, 16);
  assert.equal(spintaFinale(16, f), SPINTA_FINALE);
  assert.ok(spintaFinale(15, f) > 1 && spintaFinale(15, f) < SPINTA_FINALE, 'lenta, non a scatto');
});
