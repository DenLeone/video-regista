// QA che corregge prima del render (28/12): solo dati e disegni finti.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import sharp from 'sharp';
import { corpoGrafico, etichetteMappa, etichettaGrafico } from '../../src/prove.ts';
import { controllaMappa, geometriaMappa, mappaLeggibile } from '../mappe-verticali.mjs';
import { adattaRegiaAParametricReel, caricaStileProduzione } from './adatta-regia.mjs';
import { controllaFotogrammi, correggiProps, daGuardare, difettoImmagine, postoDellaProva, qaFixAcceso, visoASchermo } from './qa-correzioni.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-fix-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const quadro = (lon, lat, lato) => [[[lon, lat], [lon + lato, lat], [lon + lato, lat + lato], [lon, lat + lato], [lon, lat]]];
// un paese grande 50° con un vicino, e il mare intorno
const MONDO = [{ poligoni: [quadro(-130, 10, 50)] }, { poligoni: [quadro(-80, 10, 20)] }, { poligoni: [quadro(100, 10, 45)] }];
const CENTRO = { nome: 'Centro', lat: 39, lon: -105 };
const style = caricaStileProduzione('blackden-v1').style;
const viso = (y, s, fine = 10) => Array.from({ length: fine * 2 }, (_, i) => [i * 0.5, 0.5, y, s]);
const reel = (piu = {}) => adattaRegiaAParametricReel({ style: structuredClone(style), piano: { fps: 30, clips: [{ file: 'a.mp4', start: 0, end: 10, orient: 'v' }], keywords: [], parole: [{ at: 0.2, dur: 0.4, w: 'ciao' }, { at: 5, dur: 0.4, w: 'mondo' }], viso: viso(0.36, 0.2), ...piu } }).props;

test('mappa: il centro di un paese grande si allarga finché si capisce dove siamo', () => {
  const stretta = geometriaMappa(MONDO, [CENTRO]);
  const c = controllaMappa(stretta);
  assert.notEqual(c.motivo, null, 'a 6° è un rettangolo di un colore solo');
  const buona = mappaLeggibile(MONDO, [CENTRO]);
  assert.ok(buona.a.w > stretta.a.w);
  assert.equal(controllaMappa(buona).motivo, null);
});
test('mappa: una rotta da un capo all\'altro del mondo tiene i due luoghi nel riquadro', () => {
  const m = geometriaMappa(MONDO, [{ nome: 'A', lat: 34, lon: -118 }, { nome: 'B', lat: 35, lon: 139 }]);
  for (const p of m.punti) assert.ok(Math.abs(p.x - m.a.cx) < m.a.w * 0.46);
  const comEra = { ...m, a: { ...m.a, w: 60000 } }; // il vecchio tetto
  assert.equal(controllaMappa(comEra).motivo, 'vista allargata');
});
test('mappa: numeri mancanti, senza confini o solo mare = tolta', () => {
  const m = mappaLeggibile(MONDO, [CENTRO]);
  assert.equal(controllaMappa(m).mappa, m, 'quella buona non si tocca');
  for (const rotta of [{ ...m, punti: [{ nome: 'X', x: NaN, y: 1 }] }, { ...m, forme: [] }, { ...m, forme: [{ d: 'MNaN NaNL1 1Z' }] }, { ...m, a: {} }, { ...m, forme: [{ d: 'M1 1L2 1L2 2Z' }] }]) assert.equal(controllaMappa(rotta).mappa, null);
});
test('mappa: troppi punti = confini più semplici, nessun paese sparisce', () => {
  const tondo = { poligoni: [[Array.from({ length: 4000 }, (_, i) => [-105 + 20 * Math.cos(i / 636.6), 38 + 14 * Math.sin(i / 636.6)])]] };
  const tutti = geometriaMappa([...MONDO.slice(1), tondo], [CENTRO]), pochi = geometriaMappa([...MONDO.slice(1), tondo], [CENTRO], { maxPunti: 200 });
  assert.equal(pochi.forme.length, tutti.forme.length);
  assert.ok(pochi.forme.some((f) => f.casa));
});

test('scritte di mappe e grafici: intere dentro il riquadro, due luoghi vicini non si coprono', () => {
  for (const [w, h] of [[960, 540], [700, 394], [400, 225]]) {
    const v = etichetteMappa([{ x: w / 2, y: h / 2 }, { x: w / 2 + 12, y: h / 2 + 6 }], ['Un nome di ventiquattro c', 'Vicino'], w, h);
    for (const e of v) assert.ok(e.left >= 0 && e.left + e.w <= w && e.top >= 0 && e.top + e.h <= h, JSON.stringify(e));
    assert.ok(v[1].top >= v[0].top + v[0].h || v[1].top + v[1].h <= v[0].top, 'una sotto o sopra l\'altra');
  }
  assert.equal(corpoGrafico('40 €', 44, 300), 44);
  assert.ok(corpoGrafico('1.250.000 €', 60, 144) * 11 * 0.56 <= 144);
  assert.equal(etichettaGrafico('Primavera 2026', 1.35, 144).aCapo, true);
});

test('viso a schermo: il push-in e il punch-in alzano la testa rispetto alla misura', () => {
  const p = reel({ icone: [{ file: 'l.png', at: 3, dur: 1.8 }] });
  const largo = visoASchermo(p, 9, 9.9);
  p.punchIns = [{ startSec: 9, endSec: 10, zoom: 1.18 }];
  const punch = visoASchermo(p, 9, 9.9);
  assert.ok(punch.alto < largo.alto && punch.basso > largo.basso);
  p.clips[0].broll = true;
  assert.equal(visoASchermo(p, 9, 9.9), null);
});
test('logo: viso vicinissimo senza posto = tolto; testa che sale fin lì = spostato; libero = resta', async () => {
  const icone = [{ file: 'l.png', at: 6, dur: 1.8 }];
  const vicino = reel({ viso: viso(0.37, 0.36), icone });
  assert.deepEqual((await correggiProps(vicino)).map((c) => [c.tipo, c.azione]), [['logo', 'tolto']]);
  assert.equal(vicino.prove, undefined, 'niente da disegnare');
  const sale = reel({ viso: viso(0.42, 0.16), icone });
  assert.deepEqual((await correggiProps(sale)).map((c) => c.azione), ['spostato']);
  const o = sale.prove.icone[0].posto, b = visoASchermo(sale, 6, 7.8);
  assert.ok(o.cy + o.lato / 2 <= b.alto || o.cy - o.lato / 2 >= b.basso);
  const libero = reel({ viso: viso(0.5, 0.12), icone });
  assert.deepEqual(await correggiProps(libero), []);
  assert.equal(libero.prove.icone.length, 1);
});
test('prova accanto al viso che lo zoom porterebbe sulla faccia: a tutto schermo', async () => {
  const g = { at: 6, dur: 3, forma: 'barre', valori: [{ etichetta: 'a', valore: 1 }, { etichetta: 'b', valore: 2 }] };
  const p = reel({ viso: viso(0.52, 0.12), grafici: [g] });
  p.punchIns = [{ startSec: 6, endSec: 9, zoom: 1.6 }];
  assert.equal(postoDellaProva('grafici', p.prove.grafici[0], p.prove.viso).pieno, false, 'prima stava accanto');
  assert.deepEqual((await correggiProps(p)).map((c) => c.azione), ['a tutto schermo']);
  assert.equal(postoDellaProva('grafici', p.prove.grafici[0], p.prove.viso).pieno, true);
  const zero = reel({ grafici: [{ ...g, valori: g.valori.map((v) => ({ ...v, valore: 0 })) }] });
  assert.equal((await correggiProps(zero))[0].motivo, 'valori vuoti');
});

const colore = (nome, c, est = 'jpg') => sharp({ create: { width: 300, height: 200, channels: 4, background: c } })[est === 'jpg' ? 'jpeg' : 'png']().toFile(path.join(dir, `${nome}.${est}`));
test('immagini mancanti, rotte o vuote escono; un logo di un colore solo resta', async () => {
  await colore('piatta', '#fff'); await colore('trasparente', { r: 0, g: 0, b: 0, alpha: 0 }, 'png'); await colore('tinta', '#fff', 'png');
  fs.writeFileSync(path.join(dir, 'rotta.jpg'), 'non è una foto');
  await sharp({ create: { width: 300, height: 200, channels: 3, background: '#888', noise: { type: 'gaussian', mean: 120, sigma: 40 } } }).jpeg().toFile(path.join(dir, 'buona.jpg'));
  const d = (f, o) => difettoImmagine(path.join(dir, f), o);
  assert.equal(await d('manca.jpg'), 'file mancante');
  assert.equal(await d('rotta.jpg'), 'immagine illeggibile');
  assert.equal(await d('piatta.jpg'), 'immagine vuota');
  assert.equal(await d('buona.jpg'), null);
  assert.equal(await d('trasparente.png', { logo: true }), 'immagine trasparente');
  assert.equal(await d('tinta.png', { logo: true }), null);
  const clips = ['rotta.jpg', 'buona.jpg'].map((file) => ({ file: 'a.mp4', start: 0, end: 3, orient: 'v', inserto: { file, tipo: 'immagine', orient: 'h', ar: 1.5 } }));
  const p = reel({ clips });
  const c = await correggiProps(p, { media: dir, lum: async () => 0.1 });
  assert.deepEqual(c.map((x) => [x.tipo, x.motivo]), [['foto', 'immagine illeggibile']]);
  assert.deepEqual(p.inserti.map((x) => x.file), ['buona.jpg']);
  assert.ok(!JSON.stringify(c).includes('.jpg'), 'mai un nome di file nelle correzioni: i log sono pubblici');
  assert.equal((await correggiProps(reel({ clips }))).length, 0, 'senza cartella dei file non si giudicano le immagini');
});
test('fondo chiaro sotto i sottotitoli: ombra più forte solo su quella clip, il girato non si tocca', async () => {
  for (const f of ['a.mp4', 'b.mp4']) fs.writeFileSync(path.join(dir, f), 'x');
  const p = reel({ clips: [{ file: 'a.mp4', start: 0, end: 4, orient: 'v' }, { file: 'b.mp4', start: 0, end: 4, orient: 'v' }] });
  const c = await correggiProps(p, { media: dir, lum: async (f) => (f.endsWith('a.mp4') ? 0.85 : 0.12) });
  assert.deepEqual(p.clips.map((x) => Boolean(x.fondoChiaro)), [true, false]);
  assert.equal(c.length, 1);
});

const disegna = (dentro) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960"><rect width="540" height="960" fill="#141416"/>${dentro}</svg>`)).png();
test('fotogrammi: una mappa vuota nel render vero esce dai props, una piena resta', async () => {
  const m = mappaLeggibile(MONDO, [CENTRO]);
  const prepara = () => reel({ mappe: [{ at: 1, dur: 3, rotta: false, ...m }, { at: 5, dur: 3, rotta: false, ...m }] });
  const p = prepara();
  assert.equal(daGuardare(p).length, 2);
  assert.equal(daGuardare(p, [0, 5.5]).length, 1, 'a cavallo di due macchine non si giudica');
  let n = 0;
  const rendi = async ({ targets, scala }) => {
    assert.equal(scala, 0.5);
    for (const t of targets) {
      const r = t.box, q = (v) => v / 2, terra = n++ ? '<rect/>' : `<rect x="${q(r.left)}" y="${q(r.top)}" width="${q(r.w) / 2}" height="${q(r.h)}" fill="#2B313B"/><circle cx="${q(r.left + r.w / 2)}" cy="${q(r.top + r.h / 2)}" r="6" fill="#F5B041"/>`;
      await disegna(`<rect x="${q(r.left)}" y="${q(r.top)}" width="${q(r.w)}" height="${q(r.h)}" fill="#0C1118"/>${terra}`).toFile(t.outPng);
    }
  };
  const r = await controllaFotogrammi(p, { entryPoint: 'x', propsPath: 'x', dir: path.join(dir, 'f'), rendi });
  assert.equal(r.guardati, 2);
  assert.deepEqual(r.correzioni.map((c) => [c.at, c.motivo]), [[5, 'mappa vuota nel fotogramma']]);
  assert.deepEqual(p.prove.mappe.map((x) => x.at), [1]);
  // tempo finito: i fotogrammi non fatti non contano come vuoti
  const p2 = prepara();
  assert.deepEqual(await controllaFotogrammi(p2, { entryPoint: 'x', propsPath: 'x', dir: path.join(dir, 'g'), rendi: async () => {} }), { guardati: 0, correzioni: [] });
  assert.equal(p2.prove.mappe.length, 2);
});
test('REGISTA_QA_FIX=0 la spegne, senza variabile è accesa', () => {
  assert.equal(qaFixAcceso({}), true); assert.equal(qaFixAcceso({ REGISTA_QA_FIX: '0' }), false);
});
