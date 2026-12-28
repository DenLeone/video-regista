// 🎞 Clip della libreria nei discorsi (Passo 4 del catalogo media): il codice cerca, l'AI giudica. Discorsi, clip e risposte inventati.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clipDelCatalogo, clipDiscorsoAccese, clipGiuste, clipNelDiscorso, coppieClip, mettiInFila, REGOLE, soloFaccia } from './clip-discorso.mjs';
import { finestraStock, risolviRegia } from './regia.mjs';
import { _discorsoPerTest, _formatoPerTest, _mediaPerTest } from './regista.mjs';
import { adattaRegiaAParametricReel, caricaStileProduzione } from './stili/adatta-regia.mjs';

const FRASI = ['questo telefono costa trecento euro e quello vecchio cinquecento', 'poi sono andato al mare con il mio cane', 'la batteria dura due giorni interi davvero', 'secondo me vale la pena comprarlo adesso'];
/** un discorso finto: ogni frase una parola ogni 0,5 s, 6 s (o più) l'una */
const analisi = (frasi = FRASI, stock = { 'stacco mare': 'stock1' }) => {
  const parole = [], out = []; let da = 0;
  frasi.forEach((testo, i) => {
    const w = testo.split(' '); w.forEach((x, k) => parole.push({ w: x, s: +(da + 0.2 + k * 0.5).toFixed(2), e: +(da + 0.6 + k * 0.5).toFixed(2) }));
    out.push({ id: `F${String(i + 1).padStart(3, '0')}`, inizio: +(da + 0.1).toFixed(2), fine: +(da + 0.2 + w.length * 0.5).toFixed(2), testo, principale: 'A' }); da += Math.max(6, w.length * 0.5 + 1);
  });
  return { fps: 30, frasi: out, immagini: [], sorgenti: [{ id: 'A', file: 'A.mp4', voce: 'A.wav', tipo: 'video', principale: true, parlato: true, durata: da + 5, orient: 'v', parole },
    ...Object.values(stock).map((id) => ({ id, file: `${id}.mp4`, tipo: 'video', stock: true, soloImmagini: 'repertorio', durata: 5, orient: 'v' }))], stock };
};
const seq = (a, piu = {}) => a.frasi.map((f, i) => ({ frase: f.id, ...(piu[i] || {}) }));
const durata = (p) => p.clips.reduce((t, c) => t + c.end - c.start, 0);

test('entra sulla parola che la nomina, poi si torna al viso; la voce e i sottotitoli non si spostano', () => {
  const a = analisi(), r = risolviRegia({ discorso: true, sequenza: seq(a, { 1: { stock: 'stacco mare', stock_perche: 'il mare' } }) }, a).piano, senza = risolviRegia({ discorso: true, sequenza: seq(a) }, a).piano;
  const st = r.clips.filter((c) => c.stock); assert.equal(st.length, 1); assert.ok(st[0].aParola);
  assert.ok(st[0].end - st[0].start >= 1.2 && st[0].end - st[0].start <= 4.31);
  assert.ok(Math.abs(durata(r) - durata(senza)) < 0.05); assert.deepEqual(r.parole, senza.parole);
  // la voce continua da una clip all'altra dentro la frase
  const F = a.frasi[1], dentro = r.clips.filter((c) => c.audio.start >= F.inizio - 0.3 && c.audio.start < F.fine);
  assert.equal(dentro.length, 2, 'prima il viso, poi la clip fino alla fine della frase'); assert.ok(Math.abs(dentro[0].audio.start + dentro[0].end - dentro[0].start - dentro[1].audio.start) < 0.05);
  const no = risolviRegia({ discorso: true, sequenza: seq(a, { 2: { stock: 'stacco mare', stock_perche: 'il mare' } }) }, a);
  assert.equal(no.piano.clips.filter((c) => c.stock).length, 0); assert.ok(no.avvisi.some((x) => /non è nella frase/.test(x)));
});
test('uno `stock` scelto dalla regia come prima (senza stock_perche) si monta come prima: tutta la frase, senza velo', () => {
  const a = analisi(), p = _discorsoPerTest(a, { sequenza: seq(a, { 1: { stock: 'stacco mare' } }), keywords: [] }, { parametrico: 'blackden-v1' }).piano, c = p.clips.find((x) => x.stock);
  assert.equal(c.aParola, undefined);
  assert.ok(adattaRegiaAParametricReel({ piano: p, style: caricaStileProduzione('blackden-v1').style }).props.clips.every((x) => !('stock' in x)));
});
test('finestraStock: anticipo di 5 fotogrammi, frase corta intera, niente rimasugli di viso', () => {
  const w = [{ at: 0, w: 'poi' }, { at: 3, w: 'mare' }, { at: 6.5, w: 'cane' }];
  assert.deepEqual(finestraStock('mare', w, 3.2, 6), { da: 0, a: 3.2 });
  assert.deepEqual(finestraStock('mare', w, 8, 10), { da: 2.833, a: 6.333 });
  assert.equal(finestraStock('mare', w, 3.2, 1), null);
  for (let d = 1.3; d < 12; d += 0.37) for (const c of [2, 3, 5, 9]) for (const p of ['poi', 'mare', 'cane']) {
    const f = finestraStock(p, w.filter((x) => x.at < d), d, c); if (!f) continue;
    assert.ok(f.a - f.da >= 1.19 && f.a - f.da <= 4.31 && f.a - f.da <= c, `${d} ${c} ${p}`);
    assert.ok((f.da === 0 || f.da >= 0.79) && (Math.abs(f.a - d) < 0.01 || d - f.a >= 0.79), `rimasuglio ${d} ${c} ${p}`);
  }
});

const PEZZI = FRASI.map((testo, i) => ({ frase: `F00${i + 1}`, testo, dur: 5 }));
const MARE = '9-16/stacco_mare.mp4', LIB = { [MARE]: { mostra: 'onde sulla spiaggia', temi: ['mare', 'spiaggia'], voto: 9 }, '9-16/tech_batteria.mp4': { mostra: 'mano che carica un telefono', temi: ['batteria'], voto: 3 } };
test('coppie: solo frasi e clip che si nominano, mai prima o ultima frase, mai una clip che si vede male; con tante clip c\'è un tetto', () => {
  assert.deepEqual(coppieClip(PEZZI, LIB, Object.keys(LIB)).map((c) => [c.frase, c.nome, c.si_vede]), [['F002', 'stacco_mare', 'mare']]);
  assert.equal(coppieClip([PEZZI[1], PEZZI[0], PEZZI[1]], LIB, Object.keys(LIB)).length, 0);
  const due = { a: { mostra: 'x', temi: ['mare'], voto: 9 }, b: { mostra: 'y', temi: ['mare'], voto: 6 } };
  assert.deepEqual(coppieClip(PEZZI, due, ['a', 'b'], { registro: { a: { n: 3 } } }).map((c) => c.nome), ['b', 'a'], 'prima la meno usata');
  const tante = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`c${i}`, { mostra: 'onde', temi: ['mare'], voto: 7 }])), lunghi = Array.from({ length: 82 }, (_, i) => ({ frase: `F${100 + i}`, testo: 'guarda il mare', dur: 3 }));
  const c = coppieClip(lunghi, tante, Object.keys(tante)); assert.equal(c.length, REGOLE.coppie); assert.equal(new Set(c.map((x) => x.frase)).size, 80, 'ogni frase ha la sua prima scelta');
});
test('in fila: una cosa alla volta, dopo il gancio, 3 s tra una e l\'altra, ogni clip una volta', () => {
  const pezzi = Array.from({ length: 10 }, (_, i) => ({ frase: `F${String(i + 1).padStart(3, '0')}`, dur: 2 })), fila = (v, occupate) => mettiInFila(v.map(([frase, nome]) => ({ frase, nome })), pezzi, occupate).map((x) => x.frase);
  assert.deepEqual(fila([['F002', 'a'], ['F003', 'b'], ['F004', 'c'], ['F006', 'b'], ['F009', 'd']]), ['F003', 'F009']);
  assert.deepEqual(fila([['F005', 'a'], ['F009', 'b']], ['F005', 'F999']), ['F009'], 'dove c\'è una scheda niente clip');
});
test('senza un «giusta» chiaro resta il viso', async () => {
  const a = analisi(), regia = { sequenza: [...seq(a), { frase: 'F002', da_parola: 'con il' }], keywords: [] };
  const con = (risposta, r = regia) => clipNelDiscorso({ regia: r, pezzi: PEZZI, catalogo: LIB, percorsi: Object.keys(LIB), chiedi: async () => risposta });
  for (const t of ['', 'boh', '["no"]', '["giusta","giusta"]', '{"1":"giusta"}']) assert.equal(await con(t), regia, t);
  assert.deepEqual((await con('["giusta"]')).sequenza.map((x) => x.stock), [undefined, 'stacco_mare', undefined, undefined, undefined], 'la frase divisa in due non ripete la clip');
  for (const piena of [{ keywords: [{ frase: 'F002', word: 'MARE' }] }, { moduli: [{ tipo: 'callout', frase: 'F002' }] }]) assert.equal((await con('["giusta"]', { ...regia, ...piena })).sequenza[1].stock, undefined);
  assert.deepEqual(await clipGiuste([], () => assert.fail('nessuna coppia, nessuna chiamata')), []);
});
test('dal catalogo media: solo i video descritti, coi voti del formato e le correzioni di Denis', () => {
  const s = (nome, piu) => ({ tipo: 'video', percorso: `Sfondi e B-roll/${nome}`, mostra: 'onde', oggetti: ['mare'], crop916: { voto: 4 }, voto: 9, ...piu });
  const c = { media: { a: s('9-16/a.mp4'), b: s('16-9/b.mp4', { manuale: { oggetti: ['lago'], crop916: { voto: 8 } } }), c: s('c.jpg', { tipo: 'immagine' }), d: s('d.mp4', { mostra: undefined }) } };
  assert.deepEqual(clipDelCatalogo(c), { '9-16/a.mp4': { mostra: 'onde', temi: ['mare'], voto: 4 }, '16-9/b.mp4': { mostra: 'onde', temi: ['lago'], voto: 8 } });
  assert.equal(clipDelCatalogo(c, { verticale: false })['9-16/a.mp4'].voto, 9); assert.deepEqual(clipDelCatalogo({}), {});
});
test('«solo faccia» e «senza B-roll» nel brief: niente clip', () => {
  for (const b of ['solo faccia', 'Solo la faccia, grazie', 'senza B-roll', 'niente broll']) assert.ok(soloFaccia(b), b);
  for (const b of ['', 'non solo B-roll, metti la faccia', 'ritmo serrato']) assert.ok(!soloFaccia(b), b);
});

// ── banco: 8 discorsi finti con la forma di quelli delle prove del 23/12 (opinioni, poche cose nominate, modi di dire) nel passaggio vero di regista.mjs
const COSE = [['mare', 'onde sulla spiaggia'], ['caffè', 'una tazza fumante'], ['treno', 'un treno che arriva'], ['chiave', 'una mano gira una chiave'], ['strada', 'auto su una strada'], ['pioggia', 'gocce su un vetro']];
const VUOTE = ['e qui secondo me hanno sbagliato tutto quanto davvero', 'perché alla fine conta quello che ti serve ogni giorno', 'io la penso così da parecchio tempo ormai', 'non mi aspettavo una differenza tanto grande'];
const discorso = (n) => Array.from({ length: 14 + n }, (_, i) => (i > 0 && (i + n) % 4 === 0 ? `ieri mattina ho visto ${i % 8 === 4 ? 'un mare di gente, cioè il' : 'proprio il'} ${COSE[(i + n) % COSE.length][0]} dalla finestra` : VUOTE[(i * 3 + n) % VUOTE.length]));
const CATALOGO = { media: Object.fromEntries(COSE.map(([cosa, mostra], i) => [`m${i}`, { tipo: 'video', percorso: `Sfondi e B-roll/9-16/clip_${i}.mp4`, mostra, oggetti: [cosa], crop916: { voto: 8 } }])) };
const LIBRERIA = COSE.map((_, i) => `9-16/clip_${i}.mp4`), STOCK = Object.fromEntries(COSE.map((_, i) => [`clip ${i}`, `stock${i}`]));
// il giudice finto dice «no» ai modi di dire, come deve fare quello vero
const giudice = async ([{ text }]) => JSON.stringify(text.split('\n').filter((r) => /^\d+\. PRIMA/.test(r)).map((r) => (/un mare di gente/.test(r) && /onde/.test(r) ? 'no' : 'giusta')));
const accesa = async (f) => { process.env.REGISTA_CLIP_DISCORSO = '1'; try { return await f(); } finally { delete process.env.REGISTA_CLIP_DISCORSO; } };

test('banco di 8 discorsi: 1–6 clip giuste a video, distanze rispettate, voce intatta, gancio e finale col viso', () => accesa(async () => {
  let clip = 0, visti = 0, tempo = 0;
  for (let n = 0; n < 8; n++) {
    const a = analisi(discorso(n), STOCK), regia = { sequenza: seq(a), keywords: [] };
    const prima = _discorsoPerTest(a, regia, { parametrico: 'blackden-v1' }).piano, { regia: r, risultato } = await _mediaPerTest(a, regia, { catalogo: CATALOGO, libreria: LIBRERIA, chiedi: giudice }), p = risultato.piano;
    let t = 0; const viste = p.clips.map((c) => { const v = { da: t, a: t + c.end - c.start, c }; t = v.a; return v; }).filter((v) => v.c.stock);
    assert.ok(viste.length >= 1 && viste.length <= 6, `discorso ${n + 1}: ${viste.length}`);
    viste.forEach((v, i) => { assert.ok(v.da >= REGOLE.gancio && v.a < t - 1); if (i) assert.ok(v.da - viste[i - 1].a >= REGOLE.pausa - 0.35, `${v.da - viste[i - 1].a}`); assert.ok(v.a - v.da <= 4.31); });
    assert.equal(new Set(viste.map((v) => v.c.file)).size, viste.length, 'mai due volte la stessa clip');
    assert.ok(Math.abs(durata(p) - durata(prima)) < 0.05); assert.deepEqual(p.parole.map((w) => w.w), prima.parole.map((w) => w.w));
    assert.deepEqual(r.sequenza.map((x) => x.frase), regia.sequenza.map((x) => x.frase));
    const nelReel = adattaRegiaAParametricReel({ piano: p, style: caricaStileProduzione('blackden-v1').style }).props.clips; assert.equal(nelReel.filter((c) => c.stock).length, viste.length, 'arrivano nel video, col velo');
    clip += viste.length; visti += viste.reduce((s, v) => s + v.a - v.da, 0); tempo += t;
  }
  console.log(`# banco finto: ${clip} clip in 8 discorsi, ${Math.round((100 * visti) / tempo)}% del tempo`);
}));
test('spenta (di base), senza catalogo, o con «solo faccia»: la regia resta quella, nessuna chiamata AI', async () => {
  const a = analisi(discorso(1), STOCK), regia = { sequenza: seq(a), keywords: [] }, mai = () => assert.fail('nessuna chiamata'), opz = { catalogo: CATALOGO, libreria: LIBRERIA, chiedi: mai };
  assert.equal(clipDiscorsoAccese({}), false); assert.equal((await _mediaPerTest(a, regia, opz)).regia, regia);
  assert.equal(_formatoPerTest('KalOrizzontale'), '9:16', 'spenta: come prima');
  await accesa(async () => {
    assert.equal((await _mediaPerTest(a, regia, { ...opz, catalogo: {} })).regia, regia); assert.equal((await _mediaPerTest(a, regia, { ...opz, brief: 'solo faccia' })).regia, regia);
    assert.equal(_formatoPerTest('KalOrizzontale'), '16:9'); assert.equal(_formatoPerTest('ParametricReel'), '9:16');
    const e = await _mediaPerTest(a, regia, { ...opz, chiedi: async () => { throw new Error('giù'); } }); assert.equal(e.regia, regia, 'AI giù: il montaggio va avanti');
  });
});
