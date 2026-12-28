// 🖼 Foto della libreria in due stadi e registro d'uso (Passo 5 del catalogo media). Catalogo, frasi e risposte inventati; nessuna AI, nessun Drive.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DIR_USI, errori, UsoSchema } from './catalogo-media.mjs';
import { fotoGiuste, fotoNelDiscorso, fraseDiProdotto, galleriaAccesa, indiceFoto, mettiFoto, promptFoto, REGOLE_FOTO, shortlist } from './galleria-discorso.mjs';
import { risolviRegia } from './regia.mjs';
import { _mediaPerTest } from './regista.mjs';
import { adattaRegiaAParametricReel, caricaStileProduzione } from './stili/adatta-regia.mjs';
import { giorniRiposo, idGiro, leggiUsi, riassumiUsi, scriviUso, usoDalPiano } from './usi-media.mjs';

const ORA = '2026-12-28T12:00:00.000Z', md5 = (n) => n.toString(16).padStart(32, '0');
const s = (n, oggetti, piu = {}) => ({ tipo: 'immagine', fileId: `id${n}`, percorso: `Sfondi e B-roll/Foto stock/foto-${n}.jpg`, byte: 1, mostra: `${oggetti.join(' e ')} in primo piano`, oggetti, concetti: [], voto: 8, crop916: { voto: 8 }, orientamento: 'verticale', ...piu });
const cat = (...schede) => ({ media: Object.fromEntries(schede.map((x, i) => [md5(i + 1), x])) });
const indice = (c, tolti = []) => indiceFoto(c, Object.values(c.media).map((x) => x.percorso.slice(16)).filter((p) => !tolti.includes(p)));
const PEZZI = ['allora partiamo da qui', 'ho preso il treno per andare in montagna', 'e non ci credevo nemmeno io', 'la spedizione è arrivata in ritardo', 'quindi per me va bene così'].map((testo, i) => ({ frase: `F00${i + 1}`, testo, dur: 5 }));

test('primo stadio: 4–6 candidate per frase, le più attinenti prima; mai prima e ultima frase', () => {
  const c = cat(...Array.from({ length: 9 }, (_, i) => s(i, ['treno'], { voto: 5 + (i % 5) })), s(20, ['treno', 'montagna']), s(21, ['camion'], { concetti: ['spedizione'] }), s(22, ['gatto']), s(23, ['treno'], { voto: 3 }));
  const { blocchi } = shortlist(PEZZI, indice(c));
  assert.deepEqual(blocchi.map((b) => b.frase), ['F002', 'F004']); assert.ok(blocchi[0].candidate.length >= 4 && blocchi[0].candidate.length <= 6);
  assert.equal(blocchi[0].candidate[0].f.percorso, 'Foto stock/foto-20.jpg', 'due cose della frase battono una'); assert.ok(blocchi[0].candidate.every((x) => x.f.voto >= REGOLE_FOTO.voto));
  assert.equal(blocchi[1].candidate[0].si_vede, 'spedizione', 'anche l\'argomento, non solo gli oggetti');
  assert.equal(shortlist(PEZZI, indice(c), { piene: ['F002', 'f4'] }).blocchi.length, 0, 'dove la regia ha già messo qualcosa non si cerca');
  assert.equal(shortlist([{ frase: 'F009', testo: 'il treno', dur: 3 }, { frase: 'F010', testo: 'il treno', dur: 3 }], indice(c)).blocchi.length, 0);
});
test('pesano taglio verticale, formato, «evita» e uso; le correzioni di Denis contano; un file sparito non si propone', () => {
  const prima = (c, opz, tolti) => shortlist(PEZZI, indice(c, tolti), opz).blocchi[0]?.candidate.map((x) => Number(/foto-(\d+)/.exec(x.f.percorso)[1])) || [];
  assert.deepEqual(prima(cat(s(1, ['treno'], { crop916: { voto: 2 } }), s(2, ['treno']))), [2, 1]); assert.deepEqual(prima(cat(s(1, ['treno'], { orientamento: 'orizzontale' }), s(2, ['treno']))), [2, 1]);
  assert.deepEqual(prima(cat(s(1, ['treno'], { evita: ['montagna'] }), s(2, ['treno']))), [2]); assert.deepEqual(prima(cat(s(1, ['gatto'], { manuale: { oggetti: ['treno'] } }))), [1]);
  const due = cat(s(1, ['treno']), s(2, ['treno']));
  assert.deepEqual(prima(due, { usi: { [md5(1)]: { n: 1, giorni: 12 } } }), [2], 'a riposo'); assert.deepEqual(prima(due, { usi: { [md5(1)]: { n: 1, giorni: 45 } } }), [2, 1], 'dopo il riposo torna, ma dietro');
  assert.deepEqual(prima(due, { usi: { [md5(1)]: { n: 1, giorni: 12 } }, riposo: 10 }), [2, 1]); assert.deepEqual(prima(due, {}, ['Foto stock/foto-1.jpg']), [2]);
});
test('confine: sulle frasi di prodotto mai una foto di galleria', () => {
  const opz = { nomi: ['Mouse', 'Finto', 'ZX90'], immagini: [{ id: 'cavo_intrecciato' }, { id: 'marca', icona: true }] };
  for (const t of ['questo mouse è leggero', 'lo zx90 pesa poco', 'il cavo intrecciato è comodo', 'costa 40 euro', 'a 39€ non esiste altro', 'guardate la rotella', 'eccolo sul treno', 'questo qui è il treno']) assert.ok(fraseDiProdotto(t, opz), t);
  for (const t of ['ho preso il treno', 'la marca non conta', 'due anni fa ero in montagna']) assert.ok(!fraseDiProdotto(t, opz), t);
  const c = indice(cat(s(1, ['treno', 'mouse']))), pezzi = [PEZZI[0], { frase: 'F002', testo: 'uso questo mouse in treno', dur: 5 }, PEZZI[4]];
  assert.equal(shortlist(pezzi, c).blocchi.length, 1); assert.equal(shortlist(pezzi, c, opz).blocchi.length, 0);
});
test('2.000 foto e 80 frasi: la richiesta resta sotto 5.000 token, in poco tempo', () => {
  const nomi = Array.from({ length: 300 }, (_, i) => `${['bar', 'cor', 'mel', 'tan', 'vip', 'sod'][i % 6]}${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}olo`);
  const c = cat(...Array.from({ length: 2000 }, (_, i) => s(i, [nomi[i % 300], nomi[(i * 7) % 300], 'persona'], { mostra: `${nomi[i % 300]} accanto a ${nomi[(i * 7) % 300]} su un tavolo di legno chiaro vicino a una finestra grande` })));
  const pezzi = Array.from({ length: 80 }, (_, i) => ({ frase: `F${100 + i}`, testo: `ieri una persona mi parlava di ${nomi[(i * 11) % 300]} e di come funziona davvero ogni giorno`, dur: 4 })), idx = indice(c), t = Date.now(), r = shortlist(pezzi, idx), ms = Date.now() - t;
  const mandati = Math.ceil(promptFoto(r.blocchi).length / 3.5), intero = Math.ceil(Object.values(c.media).map((x) => x.mostra).join('\n').length / 3.5);
  console.log(`# 2000 foto: ${r.blocchi.length} frasi, ${mandati} token mandati contro ${intero} del catalogo intero, ${ms} ms`);
  assert.ok(mandati <= 5000 && r.token <= 5000 && mandati > 2000); assert.ok(r.blocchi.length >= 10 && r.esclusi > 0); assert.ok(r.blocchi.every((b) => b.candidate.length <= 6)); assert.ok(ms < 3000, `${ms} ms`);
  assert.ok(r.blocchi.every((b) => b.candidate[0].si_vede !== 'persona'), 'una parola che sta ovunque non decide');
});
test('secondo stadio: solo una lettera valida; il resto è «nessuna»', async () => {
  const { blocchi } = shortlist(PEZZI, indice(cat(s(1, ['treno']), s(2, ['montagna']), s(3, ['spedizione'])))), con = (v) => fotoGiuste(blocchi, async () => v);
  assert.deepEqual((await con('["b","nessuna"]')).map((x) => [x.frase, x.md5]), [['F002', blocchi[0].candidate[1].f.md5]]); assert.equal((await con('["a)"," A "]')).length, 2);
  for (const v of ['', 'boh', '["a"]', '["f","z"]', '["nessuna","nessuna"]', '{"1":"a"}', '["treno","a b"]', '[null,3]']) assert.deepEqual(await con(v), [], v);
  await assert.rejects(fotoGiuste(blocchi, async () => { throw new Error('giù'); })); assert.deepEqual(await fotoGiuste([], () => assert.fail('nessuna chiamata')), []);
});
test('posti: dopo il gancio, 3 s da tutto il resto, ogni foto una volta', () => {
  const pezzi = Array.from({ length: 12 }, (_, i) => ({ frase: `F${String(i + 1).padStart(3, '0')}`, dur: 2 })), g = (v, piene) => mettiFoto(v.map(([frase, m]) => ({ frase, md5: m })), pezzi, piene).map((x) => x.frase);
  assert.deepEqual(g([['F002', 'a'], ['F003', 'b'], ['F005', 'c'], ['F006', 'b'], ['F008', 'd'], ['F012', 'e']]), ['F003', 'F008', 'F012']);
  assert.deepEqual(g([['F003', 'a'], ['F008', 'b']], ['F004']), ['F008']);
});

// ── nel montaggio vero (regia.mjs + adatta-regia), sulla parola giusta
const FRASI = ['oggi vi racconto una cosa che mi è successa', 'ieri mattina con tutta la calma del mondo ho preso il treno per la montagna', 'e poi niente sono tornato a casa mia', 'secondo me ne valeva la pena davvero'];
const analisi = () => { const parole = [], frasi = []; FRASI.forEach((testo, i) => { const w = testo.split(' '), da = i * 9; w.forEach((x, k) => parole.push({ w: x, s: +(da + 0.2 + k * 0.5).toFixed(2), e: +(da + 0.6 + k * 0.5).toFixed(2) })); frasi.push({ id: `F00${i + 1}`, inizio: da + 0.1, fine: +(da + 0.2 + w.length * 0.5).toFixed(2), testo, principale: 'A' }); });
  return { fps: 30, frasi, immagini: [], fotoInserto: true, stock: { 'foto 1': 'stock1' }, sorgenti: [{ id: 'A', file: 'A.mp4', voce: 'A.wav', tipo: 'video', principale: true, parlato: true, durata: 60, orient: 'v', parole },
    { id: 'stock1', file: 'stock1.mp4', tipo: 'video', stock: true, idStock: 'lib-Foto stock/foto-1.jpg', soloImmagini: 'repertorio', durata: 6, orient: 'v', foto: { file: 'img_stock1.jpg', orient: 'v', ar: 0.66 } }] }; };
const regia = () => ({ sequenza: FRASI.map((_, i) => ({ frase: `F00${i + 1}` })), keywords: [] });
const accesa = async (f) => { process.env.REGISTA_GALLERIA = '1'; try { return await f(); } finally { delete process.env.REGISTA_GALLERIA; } };
const CAT = cat(s(1, ['treno'])), LIB = ['Foto stock/foto-1.jpg'];

test('accesa: la foto entra sulla parola e poi torna il viso; voce e durata uguali; finisce nel video come foto', () => accesa(async () => {
  const a = analisi(), senza = risolviRegia({ ...regia(), discorso: true }, a).piano, { regia: r, risultato: { piano } } = await _mediaPerTest(a, regia(), { catalogo: CAT, libreria: LIB, chiedi: async () => '["a"]' });
  assert.deepEqual(r.sequenza.map((x) => x.stock), [undefined, 'foto-1', undefined, undefined]);
  const i = piano.clips.findIndex((c) => c.inserto), c = piano.clips[i], treno = piano.parole.find((w) => w.w === 'treno').at, da = piano.clips.slice(0, i).reduce((t, x) => t + x.end - x.start, 0);
  assert.ok(treno - da >= 0.13 && treno - da <= 0.21, `anticipo ${treno - da}`); assert.ok(c.end - c.start >= 1.2 && c.end - c.start <= 4.31); assert.equal(c.file, 'A.mp4'); assert.ok(!piano.clips[i + 1].inserto);
  const dur = (p) => p.clips.reduce((t, x) => t + x.end - x.start, 0); assert.ok(Math.abs(dur(piano) - dur(senza)) < 0.05); assert.deepEqual(piano.parole, senza.parole);
  const ins = adattaRegiaAParametricReel({ piano, style: caricaStileProduzione('blackden-v1').style }).props.inserti; assert.equal(ins.length, 1); assert.ok(Math.abs(ins[0].fromSec - da) < 0.05);
  const uso = usoDalPiano({ piano, sorgenti: a.sorgenti, catalogo: CAT, giro: '1-1-abc', video: 'Video finto', adesso: ORA });
  assert.deepEqual(errori(UsoSchema, uso), []); assert.equal(uso.media.length, 1); assert.equal(uso.media[0].md5, md5(1)); assert.ok(Math.abs(uso.media[0].da - da) < 0.02);
  assert.equal(usoDalPiano({ piano: senza, sorgenti: a.sorgenti, catalogo: CAT, giro: '1', video: 'x', adesso: ORA }), null);
}));
test('spenta (di base), a riposo, «solo faccia», nome doppio, frase di prodotto: nessuna chiamata, regia identica', async () => {
  const mai = { catalogo: CAT, libreria: LIB, chiedi: () => assert.fail('nessuna chiamata') }, prova = async (piu = {}) => { const r = regia(); assert.equal((await _mediaPerTest(analisi(), r, { ...mai, ...piu })).regia, r); };
  assert.equal(galleriaAccesa({}), false); await prova();
  await accesa(async () => { await prova({ usi: { [md5(1)]: { n: 1, giorni: 3 } } }); await prova({ brief: 'solo faccia' }); await prova({ libreria: [...LIB, 'altra/foto-1.jpg'] }); await prova({ brief: 'Prodotto: treno Finto' }); await prova({ catalogo: {} }); });
});

// ── registro d'uso
const uso = (giro, giorno, video, ...m) => ({ schemaVersion: 1, giro, data: `${giorno}T10:00:00.000Z`, video, media: m.map((n) => ({ md5: md5(n), da: 3, a: 5 })) });
test('usi: contano i giorni dall\'ultimo; rimontare lo stesso video non conta; il riposo si regola', () => {
  const r = riassumiUsi([uso('1', '2026-12-20', 'A', 1, 1, 2), uso('2', '2026-11-08', 'B', 1), uso('3', '2026-12-27', 'C', 3)], { adesso: '2026-12-28T10:00:00.000Z', video: 'C' });
  assert.deepEqual(r, { [md5(1)]: { n: 2, giorni: 8 }, [md5(2)]: { n: 1, giorni: 8 } });
  assert.deepEqual([giorniRiposo({}), giorniRiposo({ MEDIA_RIPOSO_GIORNI: '' }), giorniRiposo({ MEDIA_RIPOSO_GIORNI: '7' }), giorniRiposo({ MEDIA_RIPOSO_GIORNI: '0' }), giorniRiposo({ MEDIA_RIPOSO_GIORNI: 'boh' })], [30, 30, 7, 0, 30]);
});
test('due montaggi insieme: due file, nessuno perde i dati; un file rotto o vecchio si salta', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usi-test-')), remote = (...p) => path.join(dir, 'drive', ...p), work = ['w1', 'w2'].map((w) => { const d = path.join(dir, w); fs.mkdirSync(d); return d; }), letti = [];
  const rclone = (c, da, a, _, lista) => { if (c === 'lsjson') return JSON.stringify(fs.readdirSync(da, { withFileTypes: true }).filter((x) => x.isDirectory() === (a === '--dirs-only')).map((x) => ({ Name: x.name })));
    if (c === 'copyto') { fs.mkdirSync(path.dirname(a), { recursive: true }); fs.copyFileSync(da, a); } else if (c === 'copy') { fs.mkdirSync(a); for (const n of fs.readFileSync(lista, 'utf8').split('\n')) { letti.push(n); fs.copyFileSync(path.join(da, n), path.join(a, n)); } } return ''; };
  try {
    fs.mkdirSync(remote(path.dirname(DIR_USI)), { recursive: true }); assert.deepEqual(leggiUsi(rclone, remote, { adesso: ORA }), { usi: {}, letti: 0, rotti: 0 }, 'la prima volta la cartella non c\'è');
    const env = { GITHUB_RUN_ID: '77', GITHUB_RUN_ATTEMPT: '1' }, ids = ['Video finto A', 'Video finto B'].map((v) => idGiro(v, env)); assert.notEqual(ids[0], ids[1]); assert.ok(!/finto/i.test(ids.join()));
    // tutti e due hanno letto «niente usi», poi scrivono: con un file unico vincerebbe l'ultimo
    scriviUso(rclone, remote, uso(ids[0], '2026-12-28', 'Video finto A', 1), work[0]); scriviUso(rclone, remote, uso(ids[1], '2026-12-28', 'Video finto B', 2), work[1]);
    fs.writeFileSync(remote(DIR_USI, '2026-12-01-rotto.json'), '{'); fs.writeFileSync(remote(DIR_USI, '2026-01-01-vecchio.json'), JSON.stringify(uso('v', '2026-01-01', 'V', 3))); fs.writeFileSync(remote(DIR_USI, 'note.txt'), 'x');
    const r = leggiUsi(rclone, remote, { adesso: ORA }); assert.deepEqual([Object.keys(r.usi).sort(), r.letti, r.rotti], [[md5(1), md5(2)], 2, 1]); assert.ok(!letti.includes('2026-01-01-vecchio.json'));
    assert.throws(() => scriviUso(rclone, remote, { ...uso('x', '2026-12-28', 'A', 1), giro: '../x' }, work[0]), /non valido/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('fotoNelDiscorso: nel log solo numeri', async () => {
  const righe = []; await fotoNelDiscorso({ regia: { sequenza: [] }, pezzi: PEZZI, indice: indice(cat(s(1, ['treno']))), chiedi: async () => '["a"]', log: (r) => righe.push(r) });
  assert.equal(righe.length, 2); assert.doesNotMatch(righe.join(), /treno|foto-1|F00/);
});
