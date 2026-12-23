// 🖼️ 23/12: le immagini nei discorsi. Prima la regia ne chiedeva poche («ignora le regole su … B-roll») e il motore unico non disegnava né i
// loghi né documenti, mappe e grafici: la prova era chiesta, la scheda sotto veniva tolta e nel video non restava niente.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import Z from '../zone.json' with { type: 'json' };
import { daDescrivere, leggiDescrizioni, rigaCatalogo } from './catalogo-broll.mjs';
import { promptLibreria, sceltaPerAI } from './libreria-broll.mjs';
import { finestraStock, risolviRegia } from './regia.mjs';
import { clipNelDiscorso, coppieClip, mettiInFila } from './immagini-ai.mjs';
import { _discorsoPerTest, _formatoPerTest, proveNelloStile, soloFaccia } from './regista.mjs';
import { adattaRegiaAParametricReel, caricaStileProduzione, conProve } from './stili/adatta-regia.mjs';
import { elencaStili } from '../stili/loader.ts';
import { build } from 'esbuild';

// src/prove.ts importa senza estensioni (come vuole Remotion): si impacchetta con esbuild, come in prove-visive.test.mjs
const { postoSchermo } = await build({ entryPoints: [new URL('../src/prove.ts', import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent' })
  .then((r) => import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`));

const FRASI = ['questo telefono costa trecento euro e quello vecchio cinquecento', 'poi sono andato al mare con il mio cane', 'la batteria dura due giorni interi davvero', 'secondo me vale la pena comprarlo adesso'];
const analisi = () => {
  const parole = []; const frasi = [];
  FRASI.forEach((testo, i) => { const w = testo.split(' '); const da = i * 6; w.forEach((x, k) => parole.push({ w: x, s: +(da + 0.2 + k * 0.5).toFixed(2), e: +(da + 0.6 + k * 0.5).toFixed(2) })); frasi.push({ id: `F00${i + 1}`, inizio: da + 0.1, fine: da + 0.2 + w.length * 0.5, testo, principale: 'A' }); });
  return { fps: 30, frasi, immagini: [{ id: 'articolo', file: 'articolo.png', orient: 'o', ar: 1.5 }],
    sorgenti: [{ id: 'A', file: 'A.mp4', voce: 'A.wav', tipo: 'video', principale: true, parlato: true, durata: 40, orient: 'v', parole },
      { id: 'stock1', file: 'stock1.mp4', tipo: 'video', stock: true, soloImmagini: 'repertorio', durata: 5, orient: 'v' }], stock: { 'stacco mare': 'stock1' } };
};
const seq = (piu = {}) => FRASI.map((_, i) => ({ frase: `F00${i + 1}`, ...(piu[i] || {}) }));
const GRAFICO = { forma: 'barre', titolo: 'Prezzo', unita: '€', valori: [{ etichetta: 'Vecchio', valore: 500 }, { etichetta: 'Nuovo', valore: 300 }] };
const nelReel = (piano, slug = 'blackden-v1', formato = '9:16') => adattaRegiaAParametricReel({ piano, style: caricaStileProduzione(slug).style, formato }).props;

test('dalla regia di un discorso al video: grafico e documento chiesti dall\'AI arrivano nel motore unico', () => {
  const { piano } = _discorsoPerTest(analisi(), { sequenza: seq({ 0: { grafico: GRAFICO }, 2: { inserto: 'articolo', evidenzia: [{ parole: 'due giorni', box: [100, 100, 200, 900] }] } }), keywords: [] }, { parametrico: 'blackden-v1' });
  assert.equal(piano.grafici?.length, 1); assert.equal(piano.documenti?.length, 1);
  const { prove } = nelReel(piano);
  assert.equal(prove.grafici.length, 1); assert.equal(prove.documenti.length, 1);
  for (const p of [...prove.grafici, ...prove.documenti]) assert.ok(p.dur >= 1.2 && p.dur <= 4.5, `durata ${p.dur}`);
  assert.ok(prove.documenti[0].evidenzia[0].at >= prove.documenti[0].at, 'il documento è già a schermo quando dice la frase');
});
test('stile che non disegna le prove: l\'immagine citata resta come inserto invece di sparire', () => {
  const a = analisi(); a.immagini[0] = { ...a.immagini[0], id: 'batteria', file: 'batteria.png' };
  const { piano } = _discorsoPerTest(a, { sequenza: seq({ 2: { inserto: 'batteria', evidenzia: ['due giorni'] } }), keywords: [] }, { parametrico: 'blackden-gerarchia-v1' });
  assert.equal(piano.documenti?.length || 0, 0);
  assert.equal(piano.clips.filter((c) => c.inserto?.file === 'batteria.png').length, 1);
});

const base = () => ({ fps: 30, clips: [{ file: 'A.mp4', start: 0, end: 30, orient: 'v' }], keywords: [], parole: [{ at: 0.2, dur: 0.3, w: 'ciao' }], viso: [[1, 0.5, 0.36, 0.2], [20, 0.5, 0.36, 0.2]] });
test('prove e loghi: una cosa alla volta, mai sulla punchline, mai dove le parole giganti occupano lo schermo', () => {
  const piano = { ...base(), grafici: [{ at: 8, dur: 9, ...GRAFICO }, { at: 29.2, dur: 0.8, ...GRAFICO }], icone: [{ file: 'a.png', at: 9, dur: 1.8 }, { file: 'b.png', at: 15, dur: 1.8 }],
    moduli: [{ tipo: 'callout', at: 9, dur: 2.5, testo: '300 €' }], schede: [] };
  const p = nelReel(piano);
  assert.deepEqual(p.prove.grafici.map((g) => [g.at, g.dur]), [[8, 4.5]]);
  assert.deepEqual(p.prove.icone.map((i) => i.file), ['b.png']);
  assert.equal(p.moduli?.length || 0, 0);
  assert.equal(nelReel(base()).prove, undefined, 'senza prove la chiave non c\'è');
  assert.equal(nelReel(piano, 'blackden-v1', '16:9').prove, undefined);
  for (const s of ['blackden-gerarchia-v1', 'blackden-tahrima-v1']) assert.equal(nelReel(piano, s).prove, undefined, s);
});
test('chi chiede le prove (regista) e chi le disegna (motore) hanno la stessa regola per ogni stile', () => {
  for (const s of elencaStili()) { const id = s.id || s.meta?.id || s; for (const f of ['9:16', '16:9', '4:3']) assert.equal(proveNelloStile(id, f), conProve(caricaStileProduzione(id).style, f), `${id} ${f}`); }
});
test('prova a tutto schermo: dentro le zone del verticale, sotto la riga dei tasti mai oltre x 920', () => {
  for (const ar of [0.5, 0.75, 1, 1.32, 1.5, 16 / 9, 3]) for (const scala of [0.92, 1]) {
    const p = postoSchermo(ar, scala);
    assert.ok(p.left >= Z.sicura.x0 && p.top >= Z.sicura.y0 && p.top + p.h <= 1180 && p.left + p.w <= Z.sicura.x1, `${ar}`);
    if (p.top + p.h > Z.tasti.y0) assert.ok(p.left + p.w <= Z.tasti.x0, `tasti ${ar}`);
    assert.ok(p.w >= 430, `${ar}: ${p.w}`);
  }
});

test('B-roll della libreria: entra sulla parola che lo nomina, 2–4 s, poi si torna al viso; la voce non si sposta', () => {
  const r = risolviRegia({ discorso: true, sequenza: seq({ 1: { stock: 'stacco mare', stock_perche: 'il mare' } }) }, analisi()).piano;
  const senza = risolviRegia({ discorso: true, sequenza: seq() }, analisi()).piano;
  const st = r.clips.filter((c) => c.stock);
  assert.equal(st.length, 1);
  assert.ok(st[0].end - st[0].start >= 1.2 && st[0].end - st[0].start <= 4.31);
  const durata = (p) => p.clips.reduce((t, c) => t + c.end - c.start, 0);
  assert.ok(Math.abs(durata(r) - durata(senza)) < 0.05); assert.deepEqual(r.parole.map((w) => w.w), senza.parole.map((w) => w.w));
  const i = r.clips.indexOf(st[0]); // l'audio continua da una clip all'altra
  if (r.clips[i + 1]?.audio) assert.ok(Math.abs(st[0].audio.start + (st[0].end - st[0].start) - r.clips[i + 1].audio.start) < 0.05 || r.clips[i + 1].audio.start > st[0].audio.start);
  // quello che si vede non è nella frase: resta il viso
  const no = risolviRegia({ discorso: true, sequenza: seq({ 2: { stock: 'stacco mare', stock_perche: 'il mare' } }) }, analisi());
  assert.equal(no.piano.clips.filter((c) => c.stock).length, 0); assert.ok(no.avvisi.some((a) => /non è nella frase/.test(a)));
});
test('finestraStock: frase corta intera, frase lunga solo sulla parola, niente rimasugli', () => {
  const w = [{ at: 0, w: 'poi' }, { at: 3, w: 'mare' }, { at: 6.5, w: 'cane' }];
  assert.deepEqual(finestraStock('mare', w, 3.2, 6), { da: 0, a: 3.2 });
  assert.deepEqual(finestraStock('mare', w, 8, 10), { da: 2.833, a: 6.333 });
  assert.equal(finestraStock('mare', w, 3.2, 1), null);
  for (let d = 1.3; d < 12; d += 0.37) for (const c of [2, 3, 5, 9]) for (const p of ['poi', 'mare', 'cane']) {
    const f = finestraStock(p, w.filter((x) => x.at < d), d, c); if (!f) continue;
    assert.ok(f.a - f.da >= 1.19 && f.a - f.da <= 4.31 && f.a - f.da <= c, `${d} ${c} ${p}`);
    assert.ok((f.da === 0 || f.da >= 0.79) && (Math.abs(f.a - d) < 0.01 || d - f.a >= 0.79), `rimasuglio ${d} ${c} ${p} ${JSON.stringify(f)}`);
  }
});

test('catalogo: solo i file nuovi, i rinominati tengono la descrizione, le risposte rotte si riprovano', () => {
  const v = { id: '1', byte: 5, durata: 6, mostra: 'onde sulla spiaggia', voto: 8 };
  const { tenuti, nuovi } = daDescrivere([{ Path: '9-16/nuovo-nome.mp4', ID: '1', Size: 5 }, { Path: 'b.mp4', ID: '2', Size: 5 }], { '9-16/vecchio.mp4': v });
  assert.deepEqual(tenuti, { '9-16/nuovo-nome.mp4': v }); assert.deepEqual(nuovi.map((f) => f.ID), ['2']);
  assert.deepEqual(leggiDescrizioni('non è json', 2), [null, null]);
  assert.equal(leggiDescrizioni('```json\n[{"n":2,"mostra":"mani su un telefono","voto":20}]\n```', 2)[1].voto, 10);
  assert.equal(rigaCatalogo('16-9/a.mp4', { mostra: 'x', voto: 3 }), null);
  assert.match(rigaCatalogo('16-9/a.mp4', { mostra: 'x', voto: 3 }, { verticale: false }), /`a`: x/);
});
test('promptLibreria: con le descrizioni l\'AI legge cosa si vede; senza catalogo resta com\'era', () => {
  const lib = ['9-16/stacco_onde.mp4', '9-16/tech_chip.mp4'], s = sceltaPerAI(lib, {});
  const con = promptLibreria(s, { catalogo: { '9-16/stacco_onde.mp4': { mostra: 'onde sulla spiaggia', durata: 6.4, voto: 8 } }, registro: { '9-16/stacco_onde.mp4': { n: 2 } } });
  assert.match(con, /`stacco_onde`: onde sulla spiaggia \(6 s\) \[già usata 2 volte\]/); assert.match(con, /stock_perche/); assert.match(con, /`tech_chip`/);
  assert.equal(promptLibreria(s, { catalogo: {} }), promptLibreria(s));
});
test('Kal Orizzontale prende dalla libreria le clip 16:9 anche senza «Formato:» nel brief', () => {
  assert.equal(_formatoPerTest('KalOrizzontale'), '16:9'); assert.equal(_formatoPerTest('ParametricReel'), '9:16');
});
test('«solo faccia» e «senza B-roll» nel brief: niente immagini', () => {
  for (const b of ['solo faccia', 'Solo la faccia, grazie', 'senza B-roll', 'niente broll']) assert.ok(soloFaccia(b), b);
  for (const b of ['', 'non solo B-roll, metti la faccia', 'ritmo serrato']) assert.ok(!soloFaccia(b), b);
});

// clip della libreria nei discorsi (scripts/immagini-ai.mjs): il codice cerca, l'AI giudica
const PEZZI = FRASI.map((testo, i) => ({ frase: `F00${i + 1}`, testo, dur: 5 }));
const MARE = '9-16/stacco_mare.mp4', LIB = { [MARE]: { mostra: 'onde sulla spiaggia', temi: ['mare', 'spiaggia'], durata: 6, voto: 9 }, '9-16/tech_batteria.mp4': { mostra: 'mano che carica un telefono', temi: ['batteria'], durata: 6, voto: 3 } };
test('clip nel discorso: solo coppie frase-clip che si nominano, mai prima o ultima frase, mai una clip che si vede male', () => {
  assert.deepEqual(coppieClip(PEZZI, LIB, Object.keys(LIB)).map((c) => [c.frase, c.nome, c.si_vede]), [['F002', 'stacco_mare', 'mare']]);
  assert.equal(coppieClip([PEZZI[1], PEZZI[0], PEZZI[1]], LIB, Object.keys(LIB)).length, 0, 'il mare è solo nella prima e nell\'ultima');
  const due = { a: { mostra: 'x', temi: ['mare'], voto: 9 }, b: { mostra: 'y', temi: ['mare'], voto: 6 } };
  assert.deepEqual(coppieClip(PEZZI, due, ['a', 'b'], { registro: { a: { n: 3 } } }).map((c) => c.nome), ['b', 'a'], 'prima la meno usata');
});
test('clip nel discorso: una cosa alla volta, dopo il gancio, 3 s tra una e l\'altra, ogni clip una volta', () => {
  const g = (frase, nome) => ({ frase, nome }), pezzi = Array.from({ length: 10 }, (_, i) => ({ frase: `F${String(i + 1).padStart(3, '0')}`, dur: 2 }));
  const fila = (v, occupate) => mettiInFila(v.map((x) => g(...x)), pezzi, occupate).map((x) => x.frase);
  assert.deepEqual(fila([['F002', 'a'], ['F003', 'b'], ['F004', 'c'], ['F006', 'b'], ['F009', 'd']]), ['F003', 'F009'], 'F002 è nel gancio, F004 troppo vicina, F006 ripete la clip');
  assert.deepEqual(fila([['F005', 'a'], ['F009', 'b']], ['F005', 'F999']), ['F009'], 'dove c\'è una scheda niente clip');
});
test('clip nel discorso: senza un «giusta» chiaro resta il viso; se entra, arriva nel video col velo sotto i sottotitoli', async () => {
  const regia = { sequenza: [...seq(), { frase: 'F002', da_parola: 'con il' }], keywords: [] };
  const con = (risposta, r = regia) => clipNelDiscorso({ regia: r, pezzi: PEZZI, catalogo: LIB, percorsi: Object.keys(LIB), chiedi: async () => risposta });
  for (const t of ['', 'boh', '["no"]', '["giusta","giusta"]', '{"1":"giusta"}']) assert.equal(await con(t), regia, t);
  const nuova = await con('["giusta"]');
  assert.deepEqual(nuova.sequenza.map((x) => x.stock), [undefined, 'stacco_mare', undefined, undefined, undefined], 'la frase divisa in due non ripete la clip'); assert.equal(regia.sequenza[1].stock, undefined);
  for (const piena of [{ keywords: [{ frase: 'F002', word: 'MARE' }] }, { moduli: [{ tipo: 'callout', frase: 'F002' }] }]) assert.equal((await con('["giusta"]', { ...regia, ...piena })).sequenza[1].stock, undefined);
  const { piano } = _discorsoPerTest({ ...analisi(), stock: { 'stacco mare': 'stock1' } }, { ...nuova, sequenza: nuova.sequenza.slice(0, 4) }, { parametrico: 'blackden-v1' });
  assert.equal(nelReel(piano).clips.filter((c) => c.stock).length, 1);
});
