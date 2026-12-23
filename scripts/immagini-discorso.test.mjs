// 🖼️ 23/12: le immagini nei discorsi. Prima la regia ne chiedeva poche («ignora le regole su … B-roll») e il motore unico non disegnava né i
// loghi né documenti, mappe e grafici: la prova era chiesta, la scheda sotto veniva tolta e nel video non restava niente.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import Z from '../zone.json' with { type: 'json' };
import { daDescrivere, leggiDescrizioni, rigaCatalogo } from './catalogo-broll.mjs';
import { promptLibreria, sceltaPerAI } from './libreria-broll.mjs';
import { finestraStock, risolviRegia } from './regia.mjs';
import { applicaImmagini, filtraScelte, immaginiDelDiscorso, leggiRisposta, numeriDetti, numeroInLettere, promptImmagini } from './immagini-ai.mjs';
import { _discorsoPerTest, proveNelloStile, soloFaccia } from './regista.mjs';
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
test('«solo faccia» e «senza B-roll» nel brief: niente immagini', () => {
  for (const b of ['solo faccia', 'Solo la faccia, grazie', 'senza B-roll', 'niente broll']) assert.ok(soloFaccia(b), b);
  for (const b of ['', 'non solo B-roll, metti la faccia', 'ritmo serrato']) assert.ok(!soloFaccia(b), b);
});

// il passaggio dedicato (scripts/immagini-ai.mjs)
const PEZZI = FRASI.map((testo, i) => ({ frase: `F00${i + 1}`, testo, dur: 5 }));
const CON = { nomi: new Set(['stacco_mare']), immagini: ['articolo'] };
const tieni = (voci, pezzi = PEZZI, o = CON) => filtraScelte(voci.map(([frase, mostra]) => ({ frase, mostra })), pezzi, o);
test('numeri detti: in lettere e in cifre', () => {
  for (const [w, n] of [['tre', 3], ['ventitré', 23], ['ventuno', 21], ['trecentocinquanta', 350], ['duemila', 2000], ['millecinquecento', 1500], ['ottantanove', 89], ['casa', null], ['percento', null], ['accento', null]]) assert.equal(numeroInLettere(w), n, w);
  assert.deepEqual([...numeriDetti('costa 1.250 euro, o 3,5 ore e trecento euro')], [1250, 3.5, 300]);
});
test('le regole di Denis le fa rispettare il codice: niente cifre, luoghi o immagini inventate', () => {
  const pezzi = [{ frase: 'F000', testo: 'ciao a tutti ragazzi', dur: 5 }, ...PEZZI];
  const si = (m, f = 'F001') => tieni([[f, m]], pezzi).scelte.length, callout = (valore, etichetta = 'prezzo') => ({ tipo: 'callout', valore, etichetta });
  assert.equal(si(callout('300 €')), 1); assert.equal(si(callout('350 €')), 0, 'cifra mai detta'); assert.equal(si(callout('tanto')), 0, 'senza cifra');
  assert.equal(si(callout('300 €', 'dal 2019')), 0, 'cifra inventata nell\'etichetta');
  assert.equal(si({ tipo: 'grafico', ...GRAFICO }), 1); assert.equal(si({ tipo: 'grafico', ...GRAFICO, valori: [{ etichetta: 'a', valore: 500 }, { etichetta: 'b', valore: 250 }] }), 0);
  assert.equal(si({ tipo: 'mappa', luogo: 'Roma' }), 0, 'luogo mai nominato');
  assert.equal(si(callout('300')), 0, 'cifra senza unità'); assert.equal(si(callout('300 € in tutto per averlo subito')), 0, 'troppo lunga');
  const posti = [pezzi[0], { frase: 'F001', testo: 'in Europa e a Milano costa trecento euro', dur: 5 }, ...pezzi.slice(2)], posto = (luogo) => tieni([['F001', { tipo: 'mappa', luogo }]], posti).scelte.length;
  assert.equal(posto('Milano'), 1); assert.equal(posto('Europa'), 0, 'un continente è un rettangolo vuoto');
  assert.equal(tieni([['F001', callout('300 €')]], pezzi, { ...CON, occupate: ['F001'] }).scelte.length, 0, 'lì c\'è già una scheda della regia');
  const clip = { tipo: 'clip', nome: 'stacco_mare', si_vede: 'mare', voto: 9 };
  assert.equal(si(clip, 'F002'), 1); assert.equal(si({ ...clip, voto: 6 }, 'F002'), 0, 'stesso argomento non basta'); assert.equal(si(clip, 'F003'), 0, 'il mare non è in questa frase');
  assert.equal(si({ ...clip, nome: 'inventata' }, 'F002'), 0); assert.equal(si({ tipo: 'immagine', file: 'altro' }, 'F003'), 0);
});
test('mai sul gancio né sull\'ultima frase, una cosa alla volta, mai più di metà video', () => {
  const c = { tipo: 'callout', valore: '300 €', etichetta: 'x' };
  assert.equal(tieni([['F001', c]]).scelte.length, 0); assert.equal(tieni([['F004', { tipo: 'mappa', luogo: 'comprarlo' }]]).scelte.length, 0);
  const tanti = Array.from({ length: 20 }, (_, i) => ({ frase: `F${String(i + 1).padStart(3, '0')}`, testo: `il mare numero ${i + 20} con trecento onde`, dur: 3 }));
  const r = tieni(tanti.map((p) => [p.frase, c]), tanti).scelte.map((x) => Number(x.frase.slice(1)));
  assert.ok(r.length >= 3); for (let i = 1; i < r.length; i++) assert.ok((r[i] - r[i - 1]) * 3 >= 5.2, `${r}`);
  assert.ok(r.length * 2.2 <= 60 * 0.45);
});
test('le scelte entrano nella regia coi campi che il montaggio già conosce, e arrivano nel video', async () => {
  const regia = { sequenza: [...seq(), { frase: 'F002', da_parola: 'con il' }], keywords: [] };
  const con = applicaImmagini(regia, [{ frase: 'F002', mostra: { tipo: 'clip', nome: 'stacco mare', si_vede: 'il mare' } }, { frase: 'F003', mostra: { tipo: 'callout', valore: '2 giorni', etichetta: 'batteria', dette: 'due giorni' } }]);
  assert.equal(con.sequenza.filter((x) => x.stock).length, 1, 'la frase divisa in due non ripete la clip'); assert.equal(regia.sequenza[1].stock, undefined);
  const { piano } = _discorsoPerTest(analisi(), { ...con, sequenza: con.sequenza.slice(0, 4) }, { parametrico: 'blackden-v1' });
  assert.equal(piano.clips.filter((c) => c.stock).length, 1); assert.deepEqual(piano.keywords.map((k) => k.word), ['2 GIORNI']);
  assert.deepEqual(nelReel(piano).cards.map((c) => c.metric), ['2 GIORNI'], 'la cifra è la scheda oro dello stile');
  assert.equal(nelReel(piano).clips.filter((c) => c.stock).length, 1, 'il velo sotto i sottotitoli sa quali clip sono della libreria');
  // gerarchia e tahrima: le keywords sono le parole giganti, lì resta il badge
  assert.deepEqual(applicaImmagini(regia, [{ frase: 'F003', mostra: { tipo: 'callout', valore: '2 giorni', etichetta: 'batteria' } }], { schede: false }).moduli.map((m) => m.valore), ['2 giorni']);
  // una frase che ha già un'immagine scelta dalla regia non si tocca
  assert.equal(applicaImmagini({ sequenza: [{ frase: 'F002', inserto: 'articolo' }] }, [{ frase: 'F002', mostra: { tipo: 'clip', nome: 'a', si_vede: 'b' } }]).sequenza[0].stock, undefined);
  // l'AI non risponde o risponde male: la stessa regia di prima
  for (const t of ['', 'non so', '{"a":1}']) assert.equal(await immaginiDelDiscorso({ regia, pezzi: PEZZI, chiedi: async () => t }), regia);
  let visto = ''; const lib = '9-16/stacco_mare.mp4';
  const nuova = await immaginiDelDiscorso({ regia, pezzi: PEZZI, percorsi: [lib], catalogo: { [lib]: { mostra: 'onde sulla spiaggia', durata: 6, voto: 9 } }, chiedi: async ([{ text }]) => { visto ||= text; return '```json\n[{"frase":"F001","mostra":null},{"frase":"F002","cosa":"mare","mostra":{"tipo":"clip","nome":"stacco_mare","si_vede":"mare","voto":10}}]\n```'; } });
  assert.equal(nuova.sequenza[1].stock, undefined, 'il secondo giudice non ha detto «giusta»: resta il viso');
  const conGiudice = await immaginiDelDiscorso({ regia, pezzi: PEZZI, percorsi: [lib], catalogo: { [lib]: { mostra: 'onde sulla spiaggia', durata: 6, voto: 9 } }, chiedi: async ([{ text }]) => (/montatore severo/.test(text) ? (assert.match(text, /mare.*onde sulla spiaggia/), '["giusta"]') : '[{"frase":"F002","cosa":"mare","mostra":{"tipo":"clip","nome":"stacco_mare","si_vede":"mare","voto":10}}]') });
  assert.equal(conGiudice.sequenza[1].stock, 'stacco_mare'); assert.match(visto, /`stacco_mare`: onde sulla spiaggia/);
});
test('il prompt propone solo gli strumenti che lo stile sa disegnare', () => {
  const tutto = promptImmagini({ pezzi: PEZZI, libreria: ['x'], immagini: ['articolo'] }), poco = promptImmagini({ pezzi: PEZZI, prove: false, moduli: false });
  for (const x of ['callout', 'confronto', 'grafico', 'mappa', 'immagine', 'clip']) { assert.ok(tutto.includes(`"tipo":"${x}"`), x); assert.ok(!poco.includes(`"tipo":"${x}"`), x); }
  assert.equal(leggiRisposta('[{"frase":"F1","mostra":null}]').length, 0);
});
