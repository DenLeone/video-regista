// blackden-tahrima-v1 in 16:9 nativo (1920×1080): colonna laterale libera, mai sul volto, zona sicura orizzontale, split verticale, luce del collage ×0,7.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  boxSagoma, boxVolto, costruisciTahrima, geoDi, impagina, intersecaRect, riassuntoTahrima, TAHRIMA, TAHRIMA_169,
} from './tahrima.ts';

const G = TAHRIMA_169;
const TESTO = "muse è uscito e lo sto usando sempre di più sia per gestirmi drive che per gestirmi tutto quanto ma c'è anche una funzione che è muse video 2 che è un po' inquietante in realtà perché gli ho detto prendi frame dal mio drive e fammi un video di prova per far vedere al pubblico cosa puoi fare e mi ha fatto questo dove oggettivamente sono io ha sbagliato la voce";
const parole = (testo = TESTO, passo = 0.3) => testo.split(' ').map((t, i) => ({ text: t, startSec: i * passo, endSec: i * passo + 0.24 }));
const VISO_C = { alto: 260, basso: 560, sx: 840, dx: 1080 }; // soggetto al centro
const VISO_S = { alto: 260, basso: 560, sx: 380, dx: 620 }; // soggetto a sinistra
const VISO_D = { alto: 260, basso: 560, sx: 1300, dx: 1540 }; // soggetto a destra
const base = (extra = {}) => ({
  formato: '16:9', tagli: [], visoNelBlocco: () => VISO_C, eBroll: () => false, mascheraTra: () => true, durataSec: 24,
  broll: [{ file: 'a.mp4', start: 0, end: 3 }, { file: 'b.mp4', start: 1, end: 4 }], ...extra,
});
const rettangoli = (b) => [b.chiave.rect, b.supporto?.rect, b.connettori?.rect].filter(Boolean);
const griglia = (fn, righe = 12, colonne = 20) => ({ righe, colonne, valori: Array.from({ length: righe * colonne }, (_, k) => fn(Math.floor(k / colonne), k % colonne)) });

test('geometria 16:9: 1920×1080, zona sicura di zone.json orizzontale (x 96–1824, y 60–1000), watermark dentro; il 9:16 resta 1080×1920', () => {
  const zone = JSON.parse(readFileSync(new URL('../zone.json', import.meta.url), 'utf8')).orizzontale.sicura;
  assert.deepEqual([G.W, G.H], [1920, 1080]);
  assert.deepEqual([G.xMin, G.xMax, G.yMin, G.yMax], [zone.x0, zone.x1, zone.y0, zone.y1]);
  assert.ok(G.testoYMax < G.watermark.y && G.watermark.y + G.watermark.fontSize <= zone.y1, 'watermark sotto il testo e dentro la zona sicura');
  assert.deepEqual([G.chiaveMin, G.chiaveMax, G.connettoreMin, G.connettoreMax], [130, 200, 28, 36]);
  assert.equal(geoDi('16:9'), G);
  assert.equal(geoDi('9:16'), TAHRIMA);
  assert.equal(geoDi(undefined), TAHRIMA);
  assert.deepEqual([TAHRIMA.W, TAHRIMA.H, TAHRIMA.chiaveMax, TAHRIMA.watermark.y], [1080, 1920, 240, 1496], 'il 9:16 non è cambiato');
});

test('16:9: tutto dentro la zona sicura, mai sul volto, per soggetto a sinistra, al centro, a destra e senza volto misurato', () => {
  for (const viso of [VISO_C, VISO_S, VISO_D, null]) {
    const { blocchi } = costruisciTahrima(parole(), base({ visoNelBlocco: () => viso }));
    assert.ok(blocchi.length >= 8);
    for (const b of blocchi) {
      assert.equal(b.formato, '16:9');
      const F = boxVolto(b.viso, G);
      const faccia = { x: F.sx, y: F.alto, w: F.dx - F.sx, h: F.basso - F.alto };
      for (const r of rettangoli(b)) {
        assert.ok(r.x >= G.xMin && r.x + r.w <= G.xMax && r.y >= G.yMin && r.y + r.h <= G.testoYMax, `fuori zona ${JSON.stringify(r)} (${b.beat})`);
        assert.ok(!intersecaRect(r, faccia), `sul volto ${JSON.stringify(r)} (${b.beat}, volto ${JSON.stringify(faccia)})`);
      }
      // colonna laterale: chiave, supporto e connettori dallo stesso lato
      assert.ok(['sinistra', 'destra'].includes(b.fasce.K) && b.fasce.K === b.fasce.S && b.fasce.K === b.fasce.C, JSON.stringify(b.fasce));
    }
  }
});

test('16:9: composizione asimmetrica, il testo va dal lato opposto al soggetto (soggetto a sinistra → colonna a destra e viceversa)', () => {
  const lato = (viso) => costruisciTahrima(parole(), base({ visoNelBlocco: () => viso })).blocchi.filter((b) => b.beat !== 'beat_negativo_rombo').map((b) => b.fasce.K);
  assert.ok(lato(VISO_S).every((f) => f === 'destra'));
  assert.ok(lato(VISO_D).every((f) => f === 'sinistra'));
  const c = lato(VISO_C);
  assert.ok(c.includes('destra') && c.includes('sinistra'), 'soggetto al centro: alterna i lati blocco per blocco');
});

test('16:9: chiave 130–200 px (parole che ci stanno), connettori 28–36 px, supporto proporzionato, tre trattamenti', () => {
  const { blocchi } = costruisciTahrima(parole(), base({ visoNelBlocco: () => VISO_S }));
  for (const b of blocchi.filter((x) => x.beat !== 'beat_negativo_rombo')) {
    assert.ok(b.chiave.fontSize <= 200, `chiave ${b.chiave.fontSize}`);
    if (b.chiave.testo.length <= 8) assert.ok(b.chiave.fontSize >= 130, `«${b.chiave.testo}» a ${b.chiave.fontSize}`);
    assert.ok(b.chiave.fontSize >= 72, 'mai sotto 72');
    if (b.connettori) assert.ok(b.connettori.fontSize >= 28 && b.connettori.fontSize <= 36, `connettori ${b.connettori.fontSize}`);
    if (b.supporto) assert.ok(b.supporto.fontSize <= 64 && b.supporto.fontSize >= 48 && b.supporto.fontSize < b.chiave.fontSize);
  }
  assert.deepEqual(new Set(blocchi.map((b) => b.chiave.trattamento)), new Set(['piatto', 'evidenziatore', 'barra']));
  // una parola lunga sta in colonna scendendo di corpo ma senza coprire il volto
  const d = impagina('oggettivamente', [], [], 0, VISO_C, true, false, false, G);
  const F = boxVolto(VISO_C, G);
  assert.ok(d.chiave.fontSize >= 72 && d.chiave.fontSize < 130);
  assert.ok(!intersecaRect(d.chiave.rect, { x: F.sx, y: F.alto, w: F.dx - F.sx, h: F.basso - F.alto }));
});

test('16:9: la pila è centrata in verticale sul volto; la colonna a destra si aggancia al bordo esterno (dx), quella a sinistra no', () => {
  const dx = impagina('muse', [{ testo: 'video', startSec: 0.1 }], [{ testo: 'che', startSec: 0.2 }], 0, VISO_S, false, false, false, G);
  assert.equal(dx.fasce.K, 'destra');
  assert.equal(dx.chiave.dx, G.xMax - G.margineX);
  const sx = impagina('muse', [{ testo: 'video', startSec: 0.1 }], [{ testo: 'che', startSec: 0.2 }], 0, VISO_D, false, false, false, G);
  assert.equal(sx.fasce.K, 'sinistra');
  assert.equal(sx.chiave.dx, undefined);
  assert.equal(sx.chiave.x, G.xMin + G.margineX);
  const yc = (boxVolto(VISO_S, G).alto + boxVolto(VISO_S, G).basso) / 2;
  const alto = Math.min(dx.chiave.y), basso = Math.max(...rettangoli({ chiave: dx.chiave, supporto: dx.supporto, connettori: dx.connettori }).map((r) => r.y + r.h));
  assert.ok(alto >= G.yMin && basso <= G.testoYMax && Math.abs((alto + basso) / 2 - yc) < 200);
});

test('16:9: split_scene con divisione verticale (B-roll a sinistra e a destra), wipe verticali, soggetto scontornato al centro e etichette nere sui B-roll', () => {
  const { blocchi } = costruisciTahrima(parole(), base({ visoNelBlocco: () => VISO_C }));
  const split = blocchi.filter((b) => b.beat === 'split_scene');
  assert.ok(split.length >= 2);
  for (const b of split) {
    assert.ok(b.split && b.split.a.file !== b.split.b.file && b.maschera);
    assert.equal(b.chiave.trattamento, 'barra');
    assert.ok((b.supporto?.linee ?? []).every((l) => l.etichetta === 'nera'));
    assert.deepEqual(b.sfx, [{ tipo: 'wipe', sec: b.startSec }]);
    assert.ok(b.sagoma && b.sagoma.x >= 0 && b.sagoma.x + b.sagoma.w <= G.W, 'sagoma in 1920×1080');
  }
  const sagoma = boxSagoma(VISO_C, G);
  assert.equal(sagoma.basso, G.H);
  // il disegno: pannelli uno a sinistra e uno a destra con clipPath dall'alto e dal basso nel 16:9, uno sopra l'altro con clipPath orizzontale nel 9:16
  const tsx = readFileSync(new URL('../src/stili/Tahrima.tsx', import.meta.url), 'utf8');
  assert.match(tsx, /const verticale = T\.formato === '16:9'/);
  assert.match(tsx, /width: W \/ 2, top: 0, height: H/);
  assert.match(tsx, /inset\(0 0 \$\{100 - p\}% 0\)/);
  assert.match(tsx, /inset\(\$\{100 - p\}% 0 0 0\)/);
  assert.match(tsx, /inset\(0 \$\{100 - p\}% 0 0\)/, 'wipe orizzontale del 9:16 invariato');
});

test('16:9: beat negativo (fondo rosso opaco, parola gigante, flash una volta), watermark BLACK DEN al centro in basso dentro la zona sicura', () => {
  const { blocchi } = costruisciTahrima(parole('questo va molto bene e funziona davvero per tutti ma poi ho fatto un errore enorme e un problema grosso nel resto del lavoro'), base());
  const neg = blocchi.filter((b) => b.beat === 'beat_negativo_rombo');
  assert.ok(neg.length >= 1);
  for (const b of neg) {
    assert.equal(b.sfondo, 'rosso');
    assert.ok(b.fantasma && b.fantasma.x >= G.xMin && b.fantasma.x + b.fantasma.w <= G.xMax + 1 && b.fantasma.y >= G.yMin);
  }
  assert.equal(blocchi.filter((b) => b.flash).length, 1);
  const tsx = readFileSync(new URL('../src/stili/Tahrima.tsx', import.meta.url), 'utf8');
  assert.match(tsx, /formato\?: string/);
  assert.match(tsx, /left: 0, width: G\.W, top: G\.watermark\.y, textAlign: 'center'/);
  assert.equal(G.watermark.opacita, 0.4);
});

test('16:9: la luce del collage si scala ×0,7 (velo scuro) prima della soglia: la felpa chiara-media resta bianca, il cielo davvero chiaro passa a inchiostro; il talking_head non si scala', () => {
  assert.equal(TAHRIMA.luceVelo, 0.7);
  const colDi = (luce, formato = '16:9') => costruisciTahrima(parole(), base({ formato, luceA: () => luce, visoNelBlocco: () => (formato === '16:9' ? VISO_C : { alto: 560, basso: 830, sx: 400, dx: 680 }) })).blocchi;
  const felpa = griglia(() => 150); // 150 × 0,7 = 105 < 115 → bianco; senza scala (talking_head) sarebbe inchiostro
  for (const b of colDi(felpa).filter((x) => x.beat === 'collage')) {
    assert.ok(b.leggibilita.length >= 1 && b.leggibilita.every((x) => x.scelta === 'bianco'), JSON.stringify(b.leggibilita));
    assert.ok(b.leggibilita.every((x) => x.luce <= 105));
  }
  for (const b of colDi(felpa).filter((x) => x.beat === 'talking_head')) assert.ok(b.leggibilita.some((x) => x.scelta !== 'bianco'), 'il talking_head usa la luce non scalata');
  const cielo = griglia(() => 215); // 215 × 0,7 = 150 ≥ 115 → inchiostro / barra oro
  for (const b of colDi(cielo).filter((x) => x.beat === 'collage')) assert.ok(b.leggibilita.some((x) => x.scelta !== 'bianco') && b.leggibilita.some((x) => x.motivo));
  // stessa regola nel 9:16
  const nove = colDi(felpa, '9:16').filter((x) => x.beat === 'collage');
  assert.ok(nove.length && nove.every((b) => b.leggibilita.every((x) => x.scelta === 'bianco')));
});

test('16:9: il riassunto riporta il formato e le misure sono nello spazio 1920×1080; il 9:16 senza formato nel contesto non cambia', () => {
  const { blocchi, report } = costruisciTahrima(parole(), base());
  const j = riassuntoTahrima(blocchi, report, { stile: 'blackden-tahrima-v1' });
  assert.ok(j.blocchi.every((b) => b.formato === '16:9'));
  const nove = costruisciTahrima(parole(), { ...base(), formato: undefined, visoNelBlocco: () => ({ alto: 560, basso: 820, sx: 400, dx: 680 }) });
  assert.ok(nove.blocchi.every((b) => b.formato === '9:16' && b.fasce.K !== 'destra' && b.fasce.K !== 'sinistra'));
});

test('workflow e motore: formato_uscita 16:9 porta il formato nel brief; tahrima attivo in 9:16 e 16:9 (non 4:3); luce 20×12 sul 16:9; prova in render non riscrive la cartella; style_id esplicito vince in prova', () => {
  const yml = readFileSync(new URL('../.github/workflows/regista.yml', import.meta.url), 'utf8');
  assert.match(yml, /formato_uscita:/);
  const r = readFileSync(new URL('../scripts/regista.mjs', import.meta.url), 'utf8');
  assert.match(r, /!\['9:16', '16:9'\]\.includes\(formatoGiro\(\)\)/);
  assert.match(r, /\{ formato: formatoGiro\(\), \.\.\.opz \}/);
  assert.match(r, /const righe = orizzontale \? 12 : 20, colonne = orizzontale \? 20 : 12/);
  assert.match(r, /luceFine\(path\.join\(MEDIA, c\.file\), c\.start, c\.end, \{ orizzontale \}\)/);
  assert.match(r, /VARIANTE \|\| cacheNonRiscritta\(\) \? \[\]/);
  assert.match(r, /\(stileDelGiroVince\(\) \? esplicito : dalBrief\) \|\| esplicito/);
  const a = readFileSync(new URL('../scripts/stili/adatta-regia.mjs', import.meta.url), 'utf8');
  assert.match(a, /\(formato === '9:16' \|\| formato === '16:9'\) && words\.length/);
  assert.match(a, /contestoTahrima\(piano, validatedStyle, \{ visoCanvas, formato \}\)/);
});

test('regista.mjs: nel 16:9 di Tahrima anche le clip orizzontali si ritagliano (solo nei blocchi split_scene); fuori dal 16:9 le orizzontali restano escluse', () => {
  const r = readFileSync(new URL('../scripts/regista.mjs', import.meta.url), 'utf8');
  assert.match(r, /const orizzTahrima = \(await tahrimaAttiva\(\)\) && formatoGiro\(\) === '16:9';/);
  assert.match(r, /\(c\.orient !== 'h' \|\| kalO \|\| orizzTahrima\)/);
  // le finestre del ritaglio sono quelle dei soli split_scene (i collage non lanciano ritaglio.py)
  const t = readFileSync(new URL('./tahrima.ts', import.meta.url), 'utf8');
  assert.match(t, /maschera: usato === 'split_scene'/);
});

import { rettCard } from './tahrima.ts';
import { coperturaTahrima } from '../scripts/stili/adatta-regia.mjs';

const piano = (clips) => ({ clips });
const cl = (file, d, extra = {}) => ({ file, start: 0, end: d, orient: 'h', ...extra });

test('card 9:16: rettangolo al centro, rapporto 9:16 esatto, ~78% dell\'altezza, dentro la zona sicura', () => {
  const r = rettCard(G);
  assert.equal(Math.abs(r.w / r.h - 9 / 16) < 0.002, true, `rapporto ${r.w}/${r.h}`);
  assert.ok(r.h / G.H >= 0.76 && r.h / G.H <= 0.82);
  assert.equal(r.x + r.w / 2, G.W / 2);
  assert.ok(r.y >= G.yMin && r.y + r.h <= G.yMax, 'dentro la zona sicura verticale');
  assert.ok(G.card.raggio >= 24 && G.card.raggio <= 32);
});

test('coperturaTahrima: video verticale inserito in 16:9 → card; clip verticale in 16:9 → card; immagine o video orizzontale → inserto; 9:16 → sempre niente', () => {
  const p = piano([
    cl('a', 4),
    cl('b', 3, { inserto: { file: 'ins_1.mp4', tipo: 'video', orient: 'v', start: 0, end: 3 } }),
    cl('c', 2, { inserto: { file: 'img.png', tipo: 'immagine', orient: 'h' } }),
    cl('d', 2, { orient: 'v', broll: true }),
    cl('e', 2, { inserto: { file: 'ins_2.mp4', tipo: 'video', orient: 'h', start: 0, end: 2 } }),
    cl('f', 3),
  ]);
  const c = coperturaTahrima(p, '16:9');
  assert.equal(c(0, 3.9), null);
  assert.equal(c(4.2, 6.8), 'card');
  assert.equal(c(7.1, 8.9), 'inserto');
  assert.equal(c(9.1, 10.9), 'card');
  assert.equal(c(11.1, 12.9), 'inserto');
  assert.equal(c(13.1, 15.9), null);
  assert.equal(coperturaTahrima(p, '9:16')(4.2, 6.8), null);
});

const conCard = (extra = {}) => costruisciTahrima(parole(), base({ visoNelBlocco: () => VISO_C, copertura: () => 'card', ...extra }));

test('con la card 9:16 al centro il testo sta solo ai lati (sinistra o destra), mai sopra la card, e il blocco non è uno split', () => {
  const r = rettCard(G);
  const { blocchi, report } = conCard();
  assert.ok(blocchi.length >= 6);
  for (const b of blocchi) {
    assert.equal(b.copertura, 'card');
    assert.ok(b.beat !== 'split_scene' && b.beat !== 'beat_negativo_rombo', `beat ${b.beat} non ammesso con la card`);
    for (const x of rettangoli(b)) {
      assert.ok(!intersecaRect(x, r), `testo sopra la card ${JSON.stringify(x)} (${b.beat})`);
      assert.ok(x.x >= G.xMin && x.x + x.w <= G.xMax && x.y >= G.yMin && x.y + x.h <= G.testoYMax);
    }
    assert.ok(['sinistra', 'destra'].includes(b.fasce.K));
    if (b.beat === 'collage') assert.equal(b.sfondo, 'trasparente', 'il velo lo mette la card: niente vignetta doppia');
  }
  assert.ok(report.ripieghi.every((x) => x.voluto === 'split_scene' && /card 9:16/.test(x.motivo)));
  // senza la card tutto come prima: split e negativo tornano
  const senza = costruisciTahrima(parole(), base({ visoNelBlocco: () => VISO_C })).blocchi;
  assert.ok(senza.some((b) => b.beat === 'split_scene') && senza.every((b) => b.copertura === null));
});

test('luce sotto un inserto: con card o inserto sopra la camera il testo resta bianco (mai inchiostro), la scelta e il motivo sono in tahrima.json', () => {
  const chiara = griglia(() => 235); // camera chiara sotto
  for (const cop of ['card', 'inserto']) {
    const { blocchi, report } = costruisciTahrima(parole(), base({ visoNelBlocco: () => VISO_C, copertura: () => cop, luceA: () => chiara }));
    const conLeg = blocchi.filter((b) => b.beat === 'talking_head' || b.beat === 'collage');
    assert.ok(conLeg.length >= 3);
    for (const b of conLeg) {
      assert.ok(b.leggibilita.length >= 1 && b.leggibilita.every((x) => x.scelta === 'bianco' && /non decide/.test(x.motivo)), JSON.stringify(b.leggibilita));
      assert.notEqual(b.chiave.barra, 'oro', 'niente barra oro promossa dalla luce della camera');
      for (const z of [b.supporto, b.connettori]) for (const l of z?.linee ?? []) assert.equal(l.colore, undefined);
    }
    const j = riassuntoTahrima(blocchi, report, { stile: 'x' });
    assert.ok(j.blocchi.every((r) => r.copertura === cop) && j.blocchi.some((r) => r.leggibilita?.some((x) => x.motivo)));
  }
  // senza copertura la camera chiara fa scegliere l'inchiostro/barra come prima
  const senza = costruisciTahrima(parole(), base({ visoNelBlocco: () => VISO_C, luceA: () => chiara })).blocchi.filter((b) => b.beat === 'talking_head');
  assert.ok(senza.every((b) => b.leggibilita.some((x) => x.scelta !== 'bianco')));
  // in 9:16 la copertura non esiste: il controllo di luce resta quello di sempre
  const nove = costruisciTahrima(parole(), { ...base({ formato: undefined, visoNelBlocco: () => ({ alto: 560, basso: 820, sx: 400, dx: 680 }), copertura: () => 'card', luceA: () => griglia(() => 235, 20, 12) }) }).blocchi.filter((b) => b.beat === 'talking_head');
  assert.ok(nove.every((b) => b.copertura === null && b.leggibilita.some((x) => x.scelta !== 'bianco')));
});

test('renderer: card fluttuante 9:16 (angoli arrotondati, ombra, filetto, entrata ease-out e micro-fluttuazione), solo con tahrima in 16:9; gli altri stili e il 9:16 usano il disegno di prima', () => {
  const tsx = readFileSync(new URL('../src/stili/Tahrima.tsx', import.meta.url), 'utf8');
  assert.match(tsx, /export const CardVerticale/);
  assert.match(tsx, /borderRadius: G\.card\.raggio/);
  assert.match(tsx, /boxShadow: '0 34px 90px/);
  assert.match(tsx, /0 0 0 1px rgba\(255,255,255,0\.14\)/);
  assert.match(tsx, /objectFit: 'cover'/);
  assert.match(tsx, /Math\.sin\(\(t \* 2 \* Math\.PI\) \/ 6\.5\) \* 5/, 'fluttuazione lenta di pochi pixel');
  assert.match(tsx, /export const VeloCard/);
  const c = readFileSync(new URL('../src/stili/ParametricReelComposition.tsx', import.meta.url), 'utf8');
  assert.match(c, /const tahrimaCard = tahrimaAttiva && width > height/);
  assert.match(c, /cardTahrima && orizzontale && clip\.inserto\.tipo === 'video' && clip\.inserto\.orient === 'v' && !clip\.inserto\.scena3d/);
  assert.match(c, /cardTahrima && orizzontale && clip\.orient !== 'h'/);
  assert.match(c, /<InsertoOverlay inserto=\{clip\.inserto\} stylePack=\{stylePack\} fps=\{fps\} \/>/, 'gli altri inserti: disegno di prima');
  // la catena: il pezzo dell'inserto resta 1080×1920 (nessuna banda in FFmpeg) e arriva con orient
  const r = readFileSync(new URL('../scripts/regista.mjs', import.meta.url), 'utf8');
  assert.match(r, /orient: c\.inserto\.orient \|\| \(si\.orient === 'h' \? 'h' : 'v'\)/);
  assert.match(r, /scale='if\(gt\(iw,ih\),1920,1080\)':-2:flags=lanczos/);
  assert.ok(!/boxblur|gblur|overlay=/.test(r.slice(r.indexOf('export function comandiTaglio'), r.indexOf('function eseguiUno'))), 'nessuna sfocatura pre-cotta nel taglio');
});


import { dueFinestreDaUnaSorgente, scegliPoolBroll } from '../scripts/tahrima-broll.mjs';
import { COLORI } from './tahrima.ts';

test('accento e contorno: arancione brand .blackden #FF6A13 (non più oro), configurabile da style.json e da piano.tahrimaAccento', () => {
  assert.equal(COLORI.oro, '#FF6A13');
  const brand = readFileSync(new URL('../motion/bdm/brand.js', import.meta.url), 'utf8');
  assert.match(brand, /accent:\s*'#FF6A13'/, 'è l\'arancione già usato dal repo');
  const st = JSON.parse(readFileSync(new URL('./blackden-tahrima-v1/style.json', import.meta.url), 'utf8'));
  assert.equal(st.subtitles.tahrima.accento, '#FF6A13');
  const { blocchi } = costruisciTahrima(parole(), base({ accento: '#112233' }));
  assert.ok(blocchi.every((b) => b.accento === '#112233'));
  assert.ok(costruisciTahrima(parole(), base()).blocchi.every((b) => b.accento === '#FF6A13'));
  // il contorno della sagoma usa lo stesso accento (regista.mjs lo passa a ritaglio.py come «#RRGGBB:5»)
  const r = readFileSync(new URL('../scripts/regista.mjs', import.meta.url), 'utf8');
  assert.match(r, /contorno: `\$\{ctx\.accento\}:\$\{CONTORNO_PX\}`/);
});

test('pool con UNA sola sorgente B-roll: due finestre diverse della stessa sorgente (una per lato dello split); 0 sorgenti → nessuna finestra', () => {
  const sorgenti = [{ id: 'akatsuki', tipo: 'video', durata: 15, originale: '/x/a.mp4' }, { id: 'Parlato', tipo: 'video', durata: 80, originale: '/x/p.mp4', principale: true }];
  const scelti = scegliPoolBroll(sorgenti, { max: 3 });
  assert.equal(scelti.length, 1);
  const due = dueFinestreDaUnaSorgente(sorgenti[0], scelti[0]);
  assert.equal(due.length, 2);
  assert.ok(due.every((f) => f.id === 'akatsuki' && f.da >= 0 && f.da + f.dur <= 15 - 0.1));
  assert.ok(Math.abs(due[0].da - due[1].da) >= Math.min(due[0].dur, due[1].dur), 'finestre diverse, non sovrapposte');
  // sorgente troppo corta: niente doppia finestra (si ricade sul collage)
  assert.equal(dueFinestreDaUnaSorgente({ id: 'c', durata: 2 }, { id: 'c', da: 0, dur: 1.7 }), null);
  assert.deepEqual(scegliPoolBroll([sorgenti[1]], { max: 3 }), [], '0 B-roll utili: nessun pool');
  // con i due tagli (tah_br_0 e tah_br_1 dalla stessa sorgente) lo split scatta in 16:9
  const { blocchi } = costruisciTahrima(parole(), base({ visoNelBlocco: () => VISO_C, broll: [{ file: 'tah_br_0.mp4', start: 0, end: 3.2 }, { file: 'tah_br_1.mp4', start: 0, end: 3.2 }] }));
  assert.ok(blocchi.some((b) => b.beat === 'split_scene'));
  const r = readFileSync(new URL('../scripts/regista.mjs', import.meta.url), 'utf8');
  assert.match(r, /if \(scelti\.length === 1\) \{/);
  assert.match(r, /dueFinestreDaUnaSorgente\(analisi\.sorgenti\.find/);
});

test('precedenza di style_id nel render: la prova lo usa sempre, il video intero solo se non è lo stile di base; in quel caso la cartella non si riscrive', () => {
  const r = readFileSync(new URL('../scripts/regista.mjs', import.meta.url), 'utf8');
  assert.match(r, /const stileDelGiroVince = \(\) => RIRENDER && Boolean\(stileEsplicito\(\)\) && \(PROVA_SECONDI > 0 \|\| stileEsplicito\(\) !== 'blackden-v1'\);/);
  assert.match(r, /const cacheNonRiscritta = \(\) => RIRENDER && \(PROVA_SECONDI > 0 \|\| \(Boolean\(stileEsplicito\(\)\) && stileEsplicito\(\) !== 'blackden-v1'\)\);/);
  // simulazione delle due regole
  const vince = (o) => o.render && Boolean(o.stile) && (o.prova > 0 || o.stile !== 'blackden-v1');
  const nonRiscrive = (o) => o.render && (o.prova > 0 || (Boolean(o.stile) && o.stile !== 'blackden-v1'));
  assert.equal(vince({ render: true, stile: 'blackden-tahrima-v1', prova: 0 }), true);
  assert.equal(nonRiscrive({ render: true, stile: 'blackden-tahrima-v1', prova: 0 }), true);
  assert.equal(vince({ render: true, stile: 'blackden-v1', prova: 0 }), false, 'giro di sempre: vale il brief');
  assert.equal(nonRiscrive({ render: true, stile: '', prova: 0 }), false, 'giro di sempre: la cartella si salva');
  assert.equal(vince({ render: false, stile: 'blackden-tahrima-v1', prova: 0 }), false, 'un montaggio nuovo non cambia');
  assert.equal(nonRiscrive({ render: true, stile: '', prova: 20 }), true, 'la prova non riscrive mai');
});
