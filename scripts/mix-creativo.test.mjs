// 🎛 Mix creativo (Passo 6 del catalogo media): gerarchia, distanze, viso protetto, simboli. Tutto inventato, nessuna AI.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diFatti, indiceFoto, promptFoto, shortlist } from './galleria-discorso.mjs';
import { componi, elencoEsplicito, frasiProtette, metaforeAttive, mixAcceso, REGOLE_MIX, unaPerFrase } from './mix-creativo.mjs';
import { _mediaPerTest } from './regista.mjs';

const id = (n) => `F${String(n).padStart(3, '0')}`;
const pezziDi = (testi, dur = 4) => testi.map((testo, i) => ({ frase: id(i + 1), testo, dur }));
const NEUTRI = pezziDi(Array(20).fill('una frase qualunque del discorso'));
/** un piano finto: ogni frase 4 s; le proposte occupano i primi 2 s della loro frase */
const pianoDi = (pezzi, proposte, piu = {}, propri = {}) => ({ ...piu, clips: pezzi.flatMap((p) => { const x = proposte.find((y) => y.frase === p.frase), mio = propri[p.frase];
  return x ? [{ start: 0, end: 2, libreria: p.frase, ...(x.tipo === 'foto' ? { inserto: { tipo: 'immagine' } } : { broll: true }) }, { start: 2, end: 4 }] : [{ start: 0, end: 4, ...(mio || {}) }]; }) });
const clip = (n, nome = `c${n}`) => ({ frase: id(n), nome, tipo: 'clip' }), foto = (n, piu = {}) => ({ frase: id(n), nome: `f${n}`, tipo: 'foto', ...piu });
const mix = (proposte, { pezzi = NEUTRI, piu, propri } = {}) => { const una = unaPerFrase(proposte), r = componi(una, { pezzi, piano: pianoDi(pezzi, una, piu, propri) }); return { ...r, nomi: r.scelte.map((x) => x.nome) }; };

test('gerarchia: sulla stessa frase vince la clip; tra vicini la clip toglie il posto alla foto, prove e loghi a tutti e due', () => {
  assert.deepEqual(mix([foto(5), clip(5)]).nomi, ['c5']); assert.deepEqual(mix([foto(4), clip(5)]).nomi, ['c5'], 'la foto è a 2 s dalla clip');
  assert.deepEqual(mix([clip(5), foto(9)], { piu: { grafici: [{ at: 17, dur: 3 }] } }).nomi, ['f9']); assert.deepEqual(mix([clip(5), foto(9)], { piu: { icone: [{ at: 33, dur: 1.8 }] } }).nomi, ['c5']);
  assert.deepEqual(mix([foto(6), clip(8)], { propri: { [id(5)]: { inserto: { tipo: 'immagine' } } } }).nomi, ['c8'], 'la foto della cartella resta, quella di galleria attaccata esce');
});
test('viso protetto: gancio, battuta finale e verdetto', () => {
  const pezzi = structuredClone(NEUTRI); pezzi[9].testo = 'e quindi non vale la pena, lasciatelo lì'; pezzi[13].testo = 'secondo me è promosso';
  const r = mix([clip(1), clip(6), clip(10), foto(14), clip(20)], { pezzi }); assert.deepEqual(r.nomi, ['c6']); assert.equal(r.fuori.protette, 4);
  assert.deepEqual([...frasiProtette(pezzi)], [id(1), id(10), id(14), id(20)]);
  for (const t of ['il verdetto è chiaro', 'lo consiglio a tutti', 'non lo ricomprerei']) assert.equal(frasiProtette(pezziDi(['a', t, 'b'])).has(id(2)), true, t);
  for (const t of ['alla fine del viaggio', 'per me quel giorno pioveva', 'ho visto la partita']) assert.equal(frasiProtette(pezziDi(['a', t, 'b'])).has(id(2)), false, t);
});
test('mai due foto di seguito, salvo un elenco; una clip in mezzo le separa', () => {
  const lista = structuredClone(NEUTRI); lista[4].testo = 'servono il pane, il latte'; lista[6].testo = 'e poi le uova, la farina e lo zucchero';
  assert.deepEqual(mix([foto(5), foto(7)]).nomi, ['f5']); assert.deepEqual(mix([foto(5), foto(7)], { pezzi: lista }).nomi, ['f5', 'f7']); assert.deepEqual(mix([foto(5), clip(7), foto(9)]).nomi, ['f5', 'c7', 'f9']);
  assert.deepEqual(mix([foto(9)], { propri: { [id(5)]: { inserto: { tipo: 'immagine' } } } }).nomi, [], 'vale anche dopo una foto della cartella');
  for (const t of ['il pane, il latte e le uova', 'primo il prezzo, secondo il peso', 'Roma, Milano, Napoli']) assert.ok(elencoEsplicito(t), t); for (const t of ['ho preso il treno', 'secondo me va bene']) assert.ok(!elencoEsplicito(t), t);
});
test('su 300 discorsi a caso le regole valgono sempre, e lo stesso ingresso dà la stessa uscita', () => {
  let seme = 7; const caso = (n) => { seme = (seme * 48271) % 2147483647; return seme % n; }; let montate = 0;
  for (let k = 0; k < 300; k++) {
    const pezzi = pezziDi(Array.from({ length: 12 + caso(20) }, () => ['frase normale qui', 'il pane, il latte e le uova', 'secondo me è bello', 'andavo al mare'][caso(4)])), proposte = pezzi.flatMap((p) => (caso(3) ? [{ frase: p.frase, nome: `n${caso(15)}`, tipo: caso(2) ? 'clip' : 'foto', ...(caso(5) ? {} : { metafora: true }) }] : [])).map((p) => (p.tipo === 'clip' ? { ...p, metafora: undefined } : p));
    const piu = { icone: [{ at: 4 * caso(20), dur: 1.8 }], moduli: [{ at: 4 * caso(20), dur: 2.5 }] }, r = mix(proposte, { pezzi, piu }), t = r.scelte.map((x) => { const i = pezzi.findIndex((p) => p.frase === x.frase); return { x, da: i * 4, a: i * 4 + 2 }; }), protette = frasiProtette(pezzi);
    assert.deepEqual(mix([...proposte].reverse().sort((a, b) => (a.frase < b.frase ? -1 : 1)), { pezzi, piu }).nomi, r.nomi);
    assert.equal(new Set(r.nomi).size, r.nomi.length); assert.ok(r.scelte.filter((x) => x.metafora).length <= 1);
    for (const v of t) { assert.ok(!protette.has(v.x.frase) && v.da >= REGOLE_MIX.gancio); for (const g of [...piu.icone, ...piu.moduli]) assert.ok(v.da >= g.at + g.dur + 2.98 || v.a <= g.at - 2.98); }
    t.slice(1).forEach((v, i) => assert.ok(v.da - t[i].a >= 2.98)); montate += t.length;
  }
  assert.ok(montate > 300, `${montate}`);
});

const md5 = (n) => n.toString(16).padStart(32, '0');
const s = (n, piu) => ({ tipo: 'immagine', fileId: `i${n}`, percorso: `Sfondi e B-roll/Foto stock/foto-${n}.jpg`, byte: 1, mostra: 'un muro alto in campagna', oggetti: ['muro'], concetti: [], metafore: ['ostacolo'], voto: 8, crop916: { voto: 8 }, ...piu });
test('simboli: spenti di base; accesi solo dove nessuna foto è letterale, mai su prezzi, fatti, nomi e prodotti', () => {
  assert.deepEqual([metaforeAttive({}), metaforeAttive({ METAFORE_ATTIVE: 'true' }), metaforeAttive({ METAFORE_ATTIVE: 'false', REGISTA_MIX: '1' }), metaforeAttive({ METAFORE_ATTIVE: 'true', REGISTA_MIX: '1' }), mixAcceso({})], [false, false, false, true, false]);
  const idx = indiceFoto({ media: { [md5(1)]: s(1) } }, ['Foto stock/foto-1.jpg']), con = (testo, opz) => shortlist(pezziDi(['inizio', testo, 'fine']), idx, { metafore: true, ...opz }).blocchi;
  const [b] = con('era un ostacolo enorme per tutti'); assert.equal(b.simbolo, true); assert.match(promptFoto([b]), /1\. SIMBOLO PRIMA/); assert.equal(con('era un ostacolo enorme', { metafore: false }).length, 0);
  assert.equal(con('davanti al muro c\'era un ostacolo')[0].simbolo, undefined, 'se si vede davvero non è un simbolo');
  for (const t of ['un ostacolo da 40 euro', 'un ostacolo per il 30 per cento', 'un ostacolo per la Finta Spa', 'questo mouse è un ostacolo']) assert.equal(con(t, { nomi: ['mouse'] }).length, 0, t);
  assert.ok(diFatti('due milioni di persone')); assert.ok(!diFatti('Era un ostacolo'));
  assert.ok(!/SIMBOLO/.test(promptFoto(shortlist(pezziDi(['a', 'il muro', 'b']), idx).blocchi)), 'spenti: il prompt non ne parla');
});

// ── dentro il montaggio, coi tempi di regia.mjs
const FRASI = ['oggi vi racconto una cosa', 'ieri ho preso il treno con calma', 'e pioveva davvero forte sulla strada', 'non ci volevo credere per niente', 'poi ho visto il mare da lontano', 'e lì ho capito una cosa importante', 'davanti al faro mi sono fermato', 'secondo me il treno resta il migliore', 'e questo è tutto per oggi'];
const analisi = () => { const parole = [], frasi = []; FRASI.forEach((testo, i) => { const w = testo.split(' '), da = i * 6; w.forEach((x, k) => parole.push({ w: x, s: +(da + 0.2 + k * 0.5).toFixed(2), e: +(da + 0.6 + k * 0.5).toFixed(2) })); frasi.push({ id: id(i + 1), inizio: da + 0.1, fine: +(da + 0.2 + w.length * 0.5).toFixed(2), testo, principale: 'A' }); });
  return { fps: 30, frasi, immagini: [], sorgenti: [{ id: 'A', file: 'A.mp4', voce: 'A.wav', tipo: 'video', principale: true, parlato: true, durata: 60, orient: 'v', parole }] }; };
const v = (n, oggetto) => ({ tipo: 'video', percorso: `Sfondi e B-roll/9-16/clip-${n}.mp4`, mostra: oggetto, oggetti: [oggetto], voto: 8, crop916: { voto: 8 }, video: { durata: 6 } });
const CAT = { media: { [md5(1)]: v(1, 'treno'), [md5(2)]: v(2, 'mare'), [md5(3)]: s(3, { mostra: 'strada bagnata', oggetti: ['strada'] }), [md5(4)]: s(4, { mostra: 'un faro', oggetti: ['faro'] }) } }, LIB = ['9-16/clip-1.mp4', '9-16/clip-2.mp4', 'Foto stock/foto-3.jpg', 'Foto stock/foto-4.jpg'];
const si = async ([{ text }]) => JSON.stringify(text.includes('CLIP:') ? text.split('\n').filter((r) => /CLIP: /.test(r) && /^\d/.test(r)).map(() => 'giusta') : text.split('\n').filter((r) => /^\d+\. /.test(r)).map(() => 'a'));
const con = async (env, f) => { Object.assign(process.env, env); try { return await f(); } finally { for (const k of Object.keys(env)) delete process.env[k]; } };
const TUTTE = { REGISTA_CLIP_DISCORSO: '1', REGISTA_GALLERIA: '1', REGISTA_MIX: '1' };

test('nel giro vero: clip e foto si alternano, il verdetto resta col viso; una scheda della regia toglie il posto', () => con(TUTTE, async () => {
  const regia = { sequenza: FRASI.map((_, i) => ({ frase: id(i + 1) })), keywords: [] }, messe = async (r) => (await _mediaPerTest(analisi(), r, { catalogo: CAT, libreria: LIB, chiedi: si })).regia.sequenza.filter((x) => x.stock).map((x) => `${x.frase} ${x.stock}`);
  const r = await messe(regia); assert.ok(r.includes('F002 clip-1') && r.includes('F005 clip-2') && r.includes('F007 foto-4'), r.join()); assert.ok(!r.some((x) => x.startsWith('F008')), 'il treno del verdetto no');
  const scheda = await messe({ ...regia, keywords: [{ frase: 'F005', word: 'MARE' }] }); assert.ok(!scheda.some((x) => /F005/.test(x)), scheda.join());
}));
test('mix spento, o AI che non risponde: nessun effetto', async () => {
  const regia = { sequenza: FRASI.map((_, i) => ({ frase: id(i + 1) })), keywords: [] };
  assert.equal((await _mediaPerTest(analisi(), regia, { catalogo: CAT, libreria: LIB, chiedi: () => assert.fail('nessuna chiamata') })).regia, regia);
  await con({ REGISTA_MIX: '1' }, async () => assert.equal((await _mediaPerTest(analisi(), regia, { catalogo: CAT, libreria: LIB, chiedi: () => assert.fail('nessuna chiamata') })).regia, regia, 'il mix da solo non ha niente da mettere'));
  await con(TUTTE, async () => assert.equal((await _mediaPerTest(analisi(), regia, { catalogo: CAT, libreria: LIB, chiedi: async () => { throw new Error('giù'); } })).regia, regia));
});
