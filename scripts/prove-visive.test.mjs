import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { DUR_MIN_PROVA, PROMPT_PROVE, proveDaSequenza, quandoDette, stileConProve } from './prove-visive.mjs';
import { geometriaMappa, mx, my, preparaMappe, S } from './mappe-verticali.mjs';

// src/prove.ts importa src/viso.ts e zone.json senza estensioni (come vuole Remotion): lo si impacchetta con esbuild
const src = await (async () => {
  const r = await build({ entryPoints: [new URL('../src/prove.ts', import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent' });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`);
})();

const parole = [
  { at: 2.0, dur: 0.3, w: 'Costa' }, { at: 2.3, dur: 0.3, w: '40' }, { at: 2.6, dur: 0.4, w: 'euro,' },
  { at: 6.0, dur: 0.3, w: 'da' }, { at: 6.3, dur: 0.5, w: 'Shenzhen' },
];
const immagini = [{ id: 'giornale', file: 'giornale.jpg', ar: 0.75 }, { id: 'logo', file: 'logo.png', icona: true }];

test('quandoDette trova le parole dette (maiuscole, punteggiatura e accenti non contano)', () => {
  assert.deepEqual(quandoDette('costa 40 euro', parole, 1, 4), { at: 2, dur: 1 });
  assert.equal(quandoDette('costa 40 euro', parole, 5, 8), null, 'fuori dalla frase: no');
  assert.equal(quandoDette('', parole, 0, 9), null);
});

test('proveDaSequenza: documento, mappa e grafico con i tempi del montaggio', () => {
  const sequenza = [
    { frase: 'F1', camera: 'C', inserto: 'giornale', evidenzia: [{ parole: 'costa 40 euro', box: [100, 50, 160, 900] }] },
    { frase: 'F2', camera: 'C', mappa: { da: 'Shenzhen', a: 'Milano' } },
    { frase: 'F3', camera: 'C', grafico: { forma: 'linea', titolo: 'Prezzo', unita: '€', valori: [{ etichetta: '2020', valore: '30' }, { etichetta: '2024', valore: '40,5' }] } },
  ];
  const r = proveDaSequenza({ sequenza, inizi: [1, 5, 9], totale: 13, parole, immagini });
  assert.deepEqual(r.documenti, [{ at: 1, dur: 4, file: 'giornale.jpg', ar: 0.75, evidenzia: [{ testo: 'costa 40 euro', at: 2, dur: 1, box: [0.1, 0.05, 0.16, 0.9] }] }]);
  assert.deepEqual(r.mappe, [{ at: 5, dur: 4, luoghi: ['Shenzhen', 'Milano'], rotta: true }]);
  assert.deepEqual(r.grafici, [{ at: 9, dur: 4, forma: 'linea', valori: [{ etichetta: '2020', valore: 30 }, { etichetta: '2024', valore: 40.5 }], titolo: 'Prezzo', unita: '€' }]);
  assert.deepEqual(r.avvisi, []);
});

test('proveDaSequenza: senza immagine, senza luogo o con un valore solo la prova esce con un avviso', () => {
  const sequenza = [
    { frase: 'F1', camera: 'C', inserto: 'logo', evidenzia: ['costa'] },
    { frase: 'F2', camera: 'C', mappa: {} },
    { frase: 'F3', camera: 'C', grafico: { valori: [{ etichetta: 'a', valore: 1 }] } },
  ];
  const r = proveDaSequenza({ sequenza, inizi: [0, 3, 6], totale: 9, parole, immagini });
  assert.equal(r.documenti.length + r.mappe.length + r.grafici.length, 0);
  assert.equal(r.avvisi.length, 3);
});

test('proveDaSequenza: mai insieme a un titolo (si accorcia o esce) e la scheda sotto esce', () => {
  const sequenza = [{ frase: 'F1', camera: 'C', mappa: { luogo: 'Kiev' } }, { frase: 'F2', camera: 'C', mappa: { luogo: 'Roma' } }];
  const clips = [{ start: 0, end: 4, inserto: { file: 'x.jpg' } }, { start: 0, end: 4, inserto: { file: 'y.jpg' } }, { start: 0, end: 4, inserto: { file: 'z.jpg' } }];
  // titolo a 3 s: la prima (0–4) si accorcia a 0–3; la seconda (4–8) col titolo a 4,5 resterebbe 0,5 s prima, quindi parte dopo (6–8)
  const keywords = [{ at: 3, dur: 1, word: 'A' }, { at: 4.5, dur: 1.5, word: 'B' }];
  const r = proveDaSequenza({ sequenza, inizi: [0, 4], totale: 8, parole, immagini, keywords, clips });
  assert.deepEqual(r.mappe.map((m) => [m.at, m.dur]), [[0, 3], [6, 2]]);
  assert.equal(clips[0].inserto, undefined, 'clip 0–4 sotto la prima mappa');
  assert.equal(clips[1].inserto, undefined, 'clip 4–8 sotto la seconda');
  assert.ok(clips[2].inserto, 'clip 8–12: nessuna prova sopra');
  // il gancio occupa anche gli 0,7 s prima: una prova di 1,5 s che finisce sotto il gancio esce
  const g = proveDaSequenza({ sequenza: [sequenza[0]], inizi: [0], totale: 1.5, parole, immagini, keywords: [{ at: 0.5, dur: 2, word: 'G', gancio: true }] });
  assert.equal(g.mappe.length, 0);
  assert.ok(DUR_MIN_PROVA > 1);
});

test('il prompt delle prove va solo agli stili che le disegnano', () => {
  assert.ok(PROMPT_PROVE.includes('"evidenzia"') && PROMPT_PROVE.includes('"mappa"') && PROMPT_PROVE.includes('"grafico"'));
  assert.equal(stileConProve('Cinematico', null), true);
  assert.equal(stileConProve('Kal', null), false);
  assert.equal(stileConProve('Su misura', { grafica: { cornice: 'scheda' } }), true);
  assert.equal(stileConProve('Su misura', { grafica: { cornice: 'reazione' } }), false);
});

// un quadrato di 10° intorno a Roma e uno lontano (Australia), che deve restare fuori
const paesi = [
  { poligoni: [[[[7, 37], [17, 37], [17, 47], [7, 47], [7, 37]]]] },
  { poligoni: [[[[130, -30], [140, -30], [140, -20], [130, -20], [130, -30]]]] },
];
const roma = { nome: 'Roma', lat: 41.9, lon: 12.5 }, kiev = { nome: 'Kiev', lat: 50.45, lon: 30.52 };

test('geometriaMappa: forme ritagliate intorno ai luoghi, paese di casa segnato, viste che stringono', () => {
  const g = geometriaMappa(paesi, [roma]);
  assert.equal(g.forme.length, 1, 'l\'Australia è fuori dalla vista');
  assert.equal(g.forme[0].casa, true);
  assert.match(g.forme[0].d, /^M\d+ \d+(L\d+ \d+)+Z$/);
  assert.deepEqual(g.punti, [{ nome: 'Roma', x: Math.round(mx(12.5)), y: Math.round(my(41.9)) }]);
  assert.ok(g.da.w > g.a.w && g.a.w > 0 && g.da.w <= S, 'parte larga e stringe');
  // la rotta: entrambi i luoghi dentro la vista finale
  const r = geometriaMappa(paesi, [roma, kiev]);
  for (const p of r.punti) {
    assert.ok(Math.abs(p.x - r.a.cx) < r.a.w / 2 && Math.abs(p.y - r.a.cy) < r.a.w / (16 / 9) / 2);
  }
});

test('preparaMappe: senza coordinate la mappa esce, nel log solo conteggi', async () => {
  const log = [];
  const piano = { mappe: [{ at: 1, dur: 3, luoghi: ['Roma'], rotta: false }, { at: 6, dur: 3, luoghi: ['Atlantide'], rotta: false }] };
  const n = await preparaMappe(piano, { dir: '/nessuna', log: (x) => log.push(x), trova: async (l) => (l === 'Roma' ? roma : null), confini: async () => paesi });
  assert.equal(n, 1);
  assert.equal(piano.mappe.length, 1);
  assert.ok(piano.mappe[0].forme.length && piano.mappe[0].a && !piano.mappe[0].luoghi);
  assert.deepEqual(log, ['mappe: 1 pronte su 2']);
  const vuoto = { mappe: [{ at: 1, dur: 3, luoghi: ['Atlantide'] }] };
  await preparaMappe(vuoto, { trova: async () => null, confini: async () => paesi });
  assert.equal(vuoto.mappe, undefined);
});

const dentroZone = (r) => r.left >= 60 && r.top >= 240 && r.left + r.w <= 1020 && r.top + r.h <= 1530 && !(r.top + r.h > 970 && r.left + r.w > 920);

test('src/prove.ts: la prova sta nelle zone e mai sulla faccia', () => {
  // senza viso: fascia alta 960×540
  assert.deepEqual(src.postoProva(undefined, 0, 2, 16 / 9), { left: 60, top: 240, w: 960, h: 540 });
  const doc = src.postoProva(undefined, 0, 2, 0.75);
  assert.ok(dentroZone(doc) && doc.h <= 1000);
  // viso in basso al centro: la prova va sopra la testa
  const viso = [[0, 0.5, 0.7, 0.18], [2, 0.5, 0.7, 0.18]];
  const p = src.postoProva(viso, 0, 2, 16 / 9);
  const testa = 0.7 * 1920 - 0.75 * 0.18 * 1920;
  assert.ok(p && dentroZone(p) && p.top + p.h <= testa, JSON.stringify(p));
  // viso che riempie lo schermo: nessun posto, la prova non si vede
  assert.equal(src.postoProva([[0, 0.5, 0.5, 0.9]], 0, 2, 16 / 9), null);
});

test('src/prove.ts: evidenziatore, pendenza ≤ 3°, zoom della mappa e grafico', () => {
  const e = { at: 2, dur: 1 };
  assert.deepEqual([1.5, 2, 2.5, 3, 9].map((t) => src.passataEvidenziatore(t, e)), [0, 0, 0.5, 1, 1]);
  assert.deepEqual(src.pendenzaDocumento(0), { gradi: 3, zoom: 1 });
  assert.deepEqual(src.pendenzaDocumento(1), { gradi: 1.5, zoom: 1.05 });
  const da = { cx: 0, cy: 0, w: 4000 }, a = { cx: 100, cy: 50, w: 1000 };
  const tondo = (v) => ({ cx: Math.round(v.cx), cy: Math.round(v.cy), w: Math.round(v.w) });
  assert.deepEqual(tondo(src.vistaMappa(da, a, 0)), da);
  assert.deepEqual(tondo(src.vistaMappa(da, a, 1)), a);
  assert.equal(Math.round(src.vistaMappa(da, a, 0.5).w), 2000, 'zoom logaritmico: a metà strada metà della larghezza in scala');
  assert.deepEqual(src.inPixel(a, 100, 50, 960), { x: 480, y: 270 }, 'il centro della vista al centro del riquadro');
  assert.deepEqual(src.scalaGrafico([{ valore: 10 }, { valore: 20 }, { valore: 40 }]), [0.25, 0.5, 1]);
  assert.deepEqual(src.tempiProve({ mappe: [{ at: 5, dur: 2 }], grafici: [{ at: 1, dur: 2 }] }), [{ at: 1, dur: 2 }, { at: 5, dur: 2 }]);
});
