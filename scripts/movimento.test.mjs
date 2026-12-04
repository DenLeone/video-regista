import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accentoDelTitolo, finisceSuPausa, frazioneAccento, numeroDetto } from './regia.mjs';
import { ICONA, postoIcona, postoScheda, topLontanoDalViso, visoTra } from '../src/viso.ts';
import Z from '../zone.json' with { type: 'json' };

// 🎞️ movimento da montatore (30/11): titoli sull'accento, uscite sulle pause, schede lontane dal viso
const frase = 'questo è il prodotto che uso tutti i giorni costa quaranta euro la batteria dura due settimane'.split(' ')
  .map((w, i) => ({ at: +(0.2 + i * 0.36).toFixed(2), dur: 0.34, w }));

test('le cifre dette in lettere', () => {
  assert.deepEqual(['quaranta', 'trentacinque', 'ventuno', 'ventitre', '45', 'cento', 'cane'].map(numeroDetto), [40, 35, 21, 23, 45, 100, null]);
});

test('l\'accento cade sulla penultima sillaba, sull\'ultima se è accentata', () => {
  assert.ok(Math.abs(frazioneAccento('quaranta') - 3 / 8) < 0.01); // qua-RAN-ta
  assert.ok(frazioneAccento('città') > 0.5);
});

test('il titolo cade sulla parola che nomina, anche quando è una cifra detta in lettere', () => {
  const a = accentoDelTitolo('40 €', frase, 3.4);
  assert.ok(a > 3.8 && a < 4.0, `${a}`); // «quaranta» detto a 3,80
  assert.ok(Math.abs(accentoDelTitolo('PRODOTTO X', frase, 0.2) - 1.41) < 0.01);
  assert.equal(accentoDelTitolo('ANC', frase, 0), null); // non detto: resta dove l'aveva messo l'AI
});

test('il titolo esce su una pausa vicina, altrimenti resta com\'era', () => {
  const conPausa = [{ at: 1, dur: 0.4, w: 'a' }, { at: 1.5, dur: 0.4, w: 'b' }, { at: 2.6, dur: 0.3, w: 'c' }];
  assert.equal(finisceSuPausa(0, 2, conPausa), 1.98); // fine di «b» (1,9) + 0,08
  assert.equal(finisceSuPausa(0, 2, frase), 2); // nessuna pausa nel parlato fitto
});

test('la scheda va nel posto libero più grande intorno al viso, mai sopra la faccia', () => {
  const viso = visoTra([[6, 0.5, 0.3646, 0.1389], [9, 0.5, 0.3646, 0.1389]], 6.5, 8.5);
  const p = postoScheda(viso, 1, Z, 1020);
  assert.ok(p);
  const sopraLaFaccia = p.left < viso.dx && p.left + p.w > viso.sx && p.top < viso.basso && p.top + p.h > viso.alto;
  assert.equal(sopraLaFaccia, false);
  assert.ok(p.left >= Z.sicura.x0 && p.left + p.w <= Z.sicura.x1 && p.top >= Z.sicura.y0 && p.top + p.h <= 1020);
  assert.equal(visoTra([[1, 0.5, 0.4, 0.1]], 5, 6), null); // senza misure lì vicino: la scheda resta dov'era
});

test('il titolo che coprirebbe il viso va sopra la testa, o sotto il mento se sopra non ci sta', () => {
  const viso = { alto: 500, basso: 860, sx: 407, dx: 673 };
  assert.equal(topLontanoDalViso(viso, 380, 200, Z), 270); // sopra: finisce 30 px prima dei capelli
  assert.equal(topLontanoDalViso(viso, 380, 300, Z), 890); // troppo alto per stare sopra: sotto il mento
  assert.equal(topLontanoDalViso(viso, 1250, 200, Z), 1250); // non copre: resta
  assert.equal(topLontanoDalViso(null, 380, 200, Z), 380); // senza misure: resta
});

test('le scritte sono parole dette da Denis (o il prodotto); le etichette da scheda tecnica no', async () => {
  const { detto } = await import('./regia.mjs');
  assert.equal(detto('40 €', frase), true); // «quaranta euro»
  assert.equal(detto('due settimane', frase), true);
  assert.equal(detto('Prezzo', frase), false);
  assert.equal(detto('davvero', frase), false);
  assert.equal(detto('HONOR WATCH', frase, 'HONOR WATCH X5I'), true);
  assert.equal(detto('batterie', frase), true); // flessa
});

// 4/12: Cinematico (sottotitoli a y 1100, schede e icone sopra 1020) con le misure del viso
const copre = (q, v) => q.l < v.dx && q.r > v.sx && q.t < v.basso && q.b > v.alto;
const dentro = (q, fondo) => q.l >= Z.sicura.x0 && q.r <= Z.sicura.x1 && q.t >= Z.sicura.y0 && q.b <= fondo && (q.b <= Z.tasti.y0 || q.r <= Z.tasti.x0);
test('Cinematico: la scheda 16:9 esce dal viso (non più a quota fissa) e resta in zona sopra i sottotitoli', () => {
  for (const [x, y, s] of [[0.5, 0.3, 0.14], [0.5, 0.42, 0.16], [0.35, 0.35, 0.15], [0.62, 0.28, 0.12]]) {
    const viso = visoTra([[2, x, y, s]], 1.8, 3);
    const p = postoScheda(viso, 16 / 9, Z, 1020);
    assert.ok(p, `viso ${x},${y}`);
    const q = { l: p.left, r: p.left + p.w, t: p.top, b: p.top + p.h };
    assert.equal(copre(q, viso), false, `viso ${x},${y}: ${JSON.stringify(p)}`);
    assert.ok(dentro(q, 1020), `fuori zona ${JSON.stringify(p)}`);
  }
});

test('icone: fuori dal viso quando lo coprirebbero, dentro zone.json; senza viso o lontano dal viso restano al centro in alto', () => {
  assert.deepEqual(postoIcona(null, Z, 1020), ICONA);
  assert.deepEqual(postoIcona(visoTra([[2, 0.5, 0.62, 0.15]], 1.8, 3), Z, 1020), ICONA, 'viso basso: l\'icona non lo tocca');
  for (const [x, y, s] of [[0.5, 0.25, 0.14], [0.5, 0.3, 0.2], [0.4, 0.22, 0.12], [0.55, 0.35, 0.16]]) {
    const viso = visoTra([[2, x, y, s]], 1.8, 3);
    const i = postoIcona(viso, Z, 1020);
    const q = { l: i.cx - i.lato / 2, r: i.cx + i.lato / 2, t: i.cy - i.lato / 2, b: i.cy + i.lato / 2 };
    assert.equal(copre(q, viso), false, `viso ${x},${y}: ${JSON.stringify(i)}`);
    assert.ok(dentro(q, 1020) && i.lato >= 140 && i.lato <= ICONA.lato, `viso ${x},${y}: ${JSON.stringify(i)}`);
  }
});
