// 📷 Le regole sulle foto: misure, taglio attorno a volti e prodotto, doppioni, schermate Shop. Le prove con OpenCV si saltano dove non c'è.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { analizzaFoto, boxProdotto, calcolaTaglio, controllaOpenCV, coppieSimili, esitiPulita, fotoPulite, motivoMisure, quasiUguali, riquadriInPagina, scritteFuori, testaIntera } from './immagini.mjs';
import { fotoShop } from './shop.mjs';
import { taglioStimato, verificaFoto } from './render.mjs';
import { layoutNews } from './design.ts';

const a = (extra = {}) => ({ w: 2400, h: 1600, volti: [], fuoco: [0.5, 0.5], barraStato: false, testo: { righe: 0, area: 0, piccole: 0, bordi: 0 }, bordo: { colore: [0, 0, 0], uniforme: 0 }, ...extra });
const PYTHON = process.env.EDITORIALE_PYTHON || 'python3';
const conCv = spawnSync(PYTHON, ['-c', 'import cv2']).status === 0 ? {} : { skip: 'niente OpenCV qui' };

test('taglio: la testa resta intera e fuori dai testi, oppure niente foto', () => {
  const volto = [0.7, 0.3, 0.1, 0.18];
  const t = calcolaTaglio(a({ volti: [volto] }), { larghezza: 1080, altezza: 1350, ostacoli: [{ x: 0, y: 800, w: 1080, h: 550 }] });
  assert.ok(t);
  const [r] = riquadriInPagina(a({ volti: [volto] }), t, { x: 0, y: 0, w: 1080, h: 1350 });
  assert.ok(r.x >= 0 && r.x + r.w <= 1080 && r.y >= 0 && r.y + r.h <= 800, JSON.stringify(r));
  // un volto a tutta altezza non entra in una fascia orizzontale: non si taglia, si rinuncia
  assert.equal(calcolaTaglio(a({ w: 1200, h: 1800, volti: [[0.2, 0.15, 0.6, 0.6]] }), { larghezza: 1080, altezza: 610 }), null);
  // due volti importanti ai lati opposti di un'orizzontale: in verticale uno verrebbe tagliato
  assert.equal(calcolaTaglio(a({ volti: [[0.02, 0.3, 0.12, 0.2], [0.86, 0.3, 0.12, 0.2]] }), { larghezza: 1080, altezza: 1350 }), null);
  // foto troppo piccola per la pagina
  assert.equal(calcolaTaglio(a({ w: 500, h: 500 }), { larghezza: 1080, altezza: 1350 }), null);
  assert.ok(testaIntera(volto).y < volto[1] && testaIntera(volto).h > volto[3]);
});

test('taglio: anche il prodotto resta intero', () => {
  assert.equal(calcolaTaglio(a(), { larghezza: 1080, altezza: 1350, tieni: [[0.05, 0.2, 0.9, 0.5]] }), null);
  assert.ok(calcolaTaglio(a(), { larghezza: 1080, altezza: 1350, tieni: [[0.4, 0.3, 0.2, 0.3]] }));
});

test('taglio stimato: la «scena» rifiuta un volto che la fascia taglierebbe', () => {
  const grande = a({ w: 1200, h: 1800, volti: [[0.2, 0.15, 0.6, 0.6]] });
  assert.equal(taglioStimato({ layout: 'scena', titolo: 'T', testo: 'x' }, grande), null);
  assert.ok(taglioStimato({ layout: 'scena', titolo: 'T', testo: 'x' }, a({ volti: [[0.45, 0.3, 0.08, 0.14]] })));
  assert.equal(taglioStimato({ layout: 'testo', titolo: 'T', testo: 'x' }, a()), null, 'layout senza foto');
});

test('misure: cosa si scarta e perché', () => {
  assert.equal(motivoMisure(a()), '');
  assert.match(motivoMisure(null), /non misurabile/);
  assert.match(motivoMisure(a({ w: 500 })), /troppo piccola/);
  assert.match(motivoMisure(a({ barraStato: true })), /barra di stato/);
  assert.match(motivoMisure(a({ testo: { righe: 8, area: 0.015, piccole: 8, bordi: 0 } })), /mappa, documento/);
  const bordi = a({ testo: { righe: 2, area: 0.004, piccole: 0, bordi: 2 } });
  assert.equal(motivoMisure(bordi), '');
  assert.match(scritteFuori(bordi, null), /bordo/);
});

test('Shop: le scritte sulla confezione passano, quelle attorno no', () => {
  const righe = (n, x, y) => Array.from({ length: n }, (_, i) => [x, y + i * 0.03, 0.2, 0.02]);
  const foto = (r) => a({ righe: r, testo: { righe: r.length, area: r.length * 0.004, piccole: 0, bordi: 0 } });
  const box = [0.25, 0.2, 0.5, 0.6], etichetta = foto(righe(14, 0.35, 0.3));
  assert.equal(motivoMisure(etichetta, { shop: true }), '', 'in Shop le scritte non bocciano da sole');
  assert.match(motivoMisure(etichetta), /mappa, documento/, 'in News sì');
  assert.equal(scritteFuori(etichetta, box, true), '');
  assert.match(scritteFuori(etichetta, box, false), /non risulta/, 'serve la conferma che siano stampate');
  assert.match(scritteFuori(etichetta, null, true), /non risulta/, 'serve il riquadro del prodotto');
  assert.match(scritteFuori(foto([...righe(6, 0.35, 0.3), ...righe(8, 0.02, 0.3)]), box, true), /attorno al prodotto/);
  assert.match(scritteFuori(foto(righe(2, 0.35, 0.01)), box, false), /bordo/);
});

test('senza OpenCV ci si ferma con un errore chiaro, mai foto scartate in silenzio', async () => {
  const prima = process.env.EDITORIALE_PYTHON;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nocv-'));
  try {
    process.env.EDITORIALE_PYTHON = path.join(dir, 'python-che-non-c-e');
    await assert.rejects(controllaOpenCV(), /^Error: OpenCV non disponibile: Python non trovato/);
    // Python c'è ma cv2 no: un modulo finto che non si importa, davanti a quello vero
    fs.writeFileSync(path.join(dir, 'cv2.py'), 'raise ImportError("no")\n');
    fs.writeFileSync(path.join(dir, 'py.sh'), `#!/bin/sh\nPYTHONPATH=${dir} exec python3 "$@"\n`, { mode: 0o755 });
    process.env.EDITORIALE_PYTHON = path.join(dir, 'py.sh');
    const foto = 'data:image/jpeg;base64,AAAA';
    for (const f of [() => controllaOpenCV(), () => analizzaFoto([foto]), () => coppieSimili([foto, foto]), () => verificaFoto([{ layout: 'copertina', titolo: 'A', immagine: foto }]), () => fotoPulite([{ immagine: foto }], { gemini: async () => ({}) })])
      await assert.rejects(f(), /OpenCV non disponibile: installa/);
  } finally {
    if (prima === undefined) delete process.env.EDITORIALE_PYTHON; else process.env.EDITORIALE_PYTHON = prima;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('doppioni: impronta quasi identica o tanti punti in comune', () => {
  assert.equal(quasiUguali({ distanza: 3 }), true);
  assert.equal(quasiUguali({ distanza: 30, comuni: 120, quota: 0.25 }), true);
  assert.equal(quasiUguali({ distanza: 30, comuni: 5, quota: 0.02 }), false);
});

test('controllo finale News: foto bocciata o doppia via, e la pagina diventa tipografica', async () => {
  const s = () => ['A', 'B', 'C'].map((k, i) => ({ layout: i ? 'scena' : 'copertina', titolo: k, testo: 'x', immagine: `data:image/jpeg;base64,${k}${k}${k}=`, credito: 'c' }));
  const scarti = [], uno = s();
  await verificaFoto(uno, { analizza: async () => [a(), a({ barraStato: true }), a()], simili: async () => [[0, 1]], scarti });
  assert.deepEqual(uno.map((x) => layoutNews(x)), ['copertina', 'testo', 'testo']);
  assert.deepEqual(scarti.map((x) => x.pagina), [2, 3]);
  assert.ok(uno[0].immagine && !uno[1].credito);
  // Python non parte: nessuna foto passa alla cieca
  const due = s();
  await verificaFoto(due, { analizza: async (f) => f.map(() => null), simili: async () => null });
  assert.ok(due.every((x) => !x.immagine));
});

test('Shop: il riquadro del prodotto non può essere la schermata né le barre', () => {
  assert.deepEqual(boxProdotto([100, 200, 600, 800]), { box: [100, 200, 600, 800] });
  for (const b of [null, [0, 0, 1000, 1000], [600, 0, 100, 10], [500, 500, 520, 520], [0, 0, 300, 1000]]) assert.ok(boxProdotto(b).motivo, JSON.stringify(b));
});

test('Shop: senza un ritaglio valido non torna mai la schermata', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rit-'));
  try {
    const file = path.join(dir, 'schermata.png');
    fs.writeFileSync(file, 'x');
    assert.equal(fotoShop({ fotoProdotto: null }, [file], dir), '');
    assert.equal(fotoShop({ fotoProdotto: { schermata: 0, box: [0, 0, 1000, 1000] } }, [file], dir), '');
    assert.equal(fotoShop({ fotoProdotto: { schermata: 0, box: [100, 200, 600, 800] } }, [file], dir, { exec: () => { throw new Error('ffmpeg'); } }), '', 'ffmpeg fallito');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Shop: secondo sguardo chiuso per difetto', async () => {
  const buona = { interfaccia: false, commissioni: false, sovrascritte: false, prodotto_intero: true, box_prodotto: [100, 100, 900, 900] };
  const voce = (n, x = {}) => ({ n, ...buona, ...x });
  const e = esitiPulita({ immagini: [voce(1), voce(2, { commissioni: true }), voce(3, { interfaccia: true }), voce(4, { sovrascritte: true }), voce(5, { prodotto_intero: false }), voce(6, { commissioni: undefined })] }, 7);
  assert.deepEqual(e.map((x) => x.ok), [true, false, false, false, false, false, false]);
  assert.match(e[1].motivo, /commissioni/);
  const cand = ['a', 'b', 'c'].map((x) => ({ immagine: x }));
  const base = { analizza: async (f) => f.map(() => a()), simili: async () => [], leggi: (x) => x };
  assert.deepEqual(await fotoPulite(cand, { ...base, gemini: async () => { throw new Error('giù'); } }), [], 'Gemini giù = nessuna foto');
  const scarti = [];
  const r = await fotoPulite(cand, { ...base, scarti, simili: async () => [[0, 1]], gemini: async () => ({ immagini: [voce(1), voce(2, { interfaccia: true }), voce(3)] }) });
  assert.deepEqual(r.map((x) => x.immagine), ['a']);
  assert.deepEqual(scarti.map((x) => x.n), [2, 3]);
  // per la copertina i simili restano, segnati; un fotogramma col volto resta anche senza prodotto intero, un ritaglio no
  const conVolto = async (f) => f.map(() => a({ volti: [[0.4, 0.4, 0.1, 0.1]] }));
  const t = await fotoPulite([{ immagine: 'a', video: true }, { immagine: 'b', video: true }, { immagine: 'c' }], { ...base, analizza: conVolto, tieniSimili: true, simili: async () => [[0, 1]], gemini: async () => ({ immagini: [voce(1), voce(2, { prodotto_intero: false }), voce(3, { prodotto_intero: false })] }) });
  assert.deepEqual(t.map((x) => [x.immagine, x.simili, Boolean(x.prodotto)]), [['a', ['b'], true], ['b', ['a'], false]]);
});

// ── con OpenCV vero, su immagini disegnate qui ──
const DISEGNA = `
import cv2, numpy as np, sys
d = sys.argv[1]
r = np.random.default_rng(7)
def scena(seme, w=1200, h=1500):
    r = np.random.default_rng(seme); im = np.full((h, w, 3), 90, np.uint8)
    for _ in range(140):
        x, y = int(r.integers(0, w)), int(r.integers(0, h)); c = tuple(int(v) for v in r.integers(30, 230, 3))
        if r.random() < .5: cv2.circle(im, (x, y), int(r.integers(20, 120)), c, -1)
        else: cv2.rectangle(im, (x, y), (x + int(r.integers(30, 220)), y + int(r.integers(30, 220))), c, -1)
    return im
A = scena(1); cv2.imwrite(d + '/a.jpg', A); cv2.imwrite(d + '/b.jpg', scena(2))
cv2.imwrite(d + '/a-taglio.jpg', cv2.resize(A[150:1250, 100:1050], (900, 1042)))
g = cv2.cvtColor(A, cv2.COLOR_BGR2GRAY); cv2.imwrite(d + '/a-grigia.jpg', cv2.resize(g, (800, 1000)))
m = np.full((1200, 1200, 3), 235, np.uint8)
for i in range(16): cv2.putText(m, 'Via Roma 12 settore nord', (60 + (i % 2) * 560, 80 + i * 70), cv2.FONT_HERSHEY_SIMPLEX, .9, (30, 30, 30), 2)
cv2.imwrite(d + '/mappa.png', m)
cv2.rectangle(m, (20, 20), (1180, 1180), (30, 30, 30), 6); cv2.imwrite(d + '/mappa-cornice.png', m)
s = np.full((1200, 1200, 3), 250, np.uint8); cv2.rectangle(s, (180, 140), (1020, 1060), (60, 70, 150), -1)
for i in range(16): cv2.putText(s, 'Proteine 900 g cacao', (230, 200 + i * 50), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (245, 245, 245), 2)
cv2.imwrite(d + '/scatola.png', s)
`;
test('OpenCV: doppioni ritagliati o in grigio riconosciuti, foto diverse no; la mappa fitta scartata', conCv, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-'));
  try {
    execFileSync(PYTHON, ['-c', DISEGNA, dir]);
    const f = (n) => path.join(dir, n);
    assert.deepEqual((await coppieSimili([f('a.jpg'), f('b.jpg'), f('a-taglio.jpg'), f('a-grigia.jpg')])).filter(([i]) => i === 0), [[0, 2], [0, 3]]);
    const [foto, mappa, rotta, cornice, scatola] = await analizzaFoto([f('a.jpg'), f('mappa.png'), f('manca.jpg'), f('mappa-cornice.png'), f('scatola.png')]);
    assert.match(motivoMisure(cornice), /mappa, documento/, 'la cornice non nasconde le scritte');
    assert.ok(scatola.testo.righe >= 10, 'le scritte sulla scatola si vedono');
    assert.equal(scritteFuori(scatola, [0.15, 0.117, 0.7, 0.766], true), '', 'ma stanno sul prodotto');
    assert.match(scritteFuori(scatola, [0.4, 0.4, 0.2, 0.2], true), /attorno/);
    assert.equal(motivoMisure(foto), '');
    assert.match(motivoMisure(mappa), /mappa, documento/);
    assert.equal(rotta, null, 'file illeggibile = non misurabile');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('24/12 · «scena»: i capelli già tagliati nella foto originale non bocciano, la fronte sì', () => {
  const box = { larghezza: 1080, altezza: 610 }, foto = (y) => a({ w: 1920, h: 1080, volti: [[0.2, y, 0.17, 0.42], [0.62, y, 0.17, 0.42]] });
  assert.equal(calcolaTaglio(foto(0.15), box), null);
  const t = calcolaTaglio(foto(0.15), { ...box, giaTagliata: true });
  assert.ok(t);
  assert.ok(riquadriInPagina(foto(0.15), t, { x: 0, y: 150, w: 1080, h: 610 }, [], true).every((r) => r.y >= 149 && r.y + r.h <= 761));
  assert.equal(calcolaTaglio(foto(-0.03), { ...box, giaTagliata: true }), null, 'fronte fuori dalla foto');
  assert.equal(calcolaTaglio(foto(0.6), { ...box, giaTagliata: true }), null, 'mento fuori');
});
