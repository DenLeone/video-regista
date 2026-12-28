// Indicizzatore del catalogo media (28/12, Passo 3). Immagini e video generati qui, Drive e AI finti: nessuna chiamata vera, nessun dato di Denis.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { CATALOGO_MEDIA, CatalogoSchema, errori, SchedaSchema } from './catalogo-media.mjs';
import { aggiungi, allinea, componiScheda, daDescrivere, foglioVideo, giro, leggiRisposta, LIBRERIA, MOTORI, opzioni, paginaCampione, prepara, PROMPT_ID, riduciFoto, scegliCampione, suDrive } from './indicizza-media.mjs';

const md5 = (c) => c.repeat(32), ORA = '2026-12-28T12:00:00.000Z';
const vecchia = { motore: 'gemini', prompt: 'broll-1', data: '2026-12-23T18:00:00.000Z' };
const riga = (ID, Path, c, Size = 1000) => ({ ID, Path, Size, Hashes: c ? { md5: md5(c) } : {} });
const scheda = (piu = {}) => ({ tipo: 'immagine', fileId: 'id-a', percorso: `${LIBRERIA}/Foto stock/faro.jpg`, byte: 1000, mostra: 'un faro', oggetti: ['faro'], analisi: vecchia, ...piu });
const catalogo = (media) => ({ schemaVersion: 1, aggiornato: ORA, media });
const voce = (piu = {}) => ({ n: 1, mostra: 'un faro sulla scogliera', oggetti: ['Faro', 'mare', 'faro'], concetti: ['viaggio'], metafore: ['guida', 'faro'], evita: [], volti: 0, testo: false, mood: 'calmo', luce: 'tramonto', soggetto: [0.5, 0.4], voto: 8, voto_verticale: 7, ...piu });
const leggi = (piu) => leggiRisposta(JSON.stringify([voce(piu)]), 1)[0];
const chi = { motore: 'gemini', modello: 'un-modello', adesso: ORA };

test('elenco di Drive: solo foto e video, le copie una volta, i collegamenti col file vero', () => {
  const { file, conti } = suDrive([riga('1\tcoll', '9-16/b.mp4', 'a'), riga('2', 'Foto/a.JPG', 'b'), riga('3', 'Foto/z.jpg', 'b'), riga('4', 'x.png', null), riga('5', 'note.txt', 'c'), riga('6', '_vecchie/k.jpg', 'd'), riga('7', 'Gradienti/k.jpg', 'e')]);
  assert.deepEqual([...file], [[md5('a'), { fileId: '1', percorso: `${LIBRERIA}/9-16/b.mp4`, byte: 1000, tipo: 'video' }], [md5('b'), { fileId: '2', percorso: `${LIBRERIA}/Foto/a.JPG`, byte: 1000, tipo: 'immagine' }]]);
  assert.deepEqual(conti, { senzaMd5: 1, copie: 1 });
  assert.equal(suDrive([riga('2', 'Foto/a.JPG', 'b'), riga('3', 'Foto/z.jpg', 'b')], { [md5('b')]: { percorso: `${LIBRERIA}/Foto/z.jpg` } }).file.get(md5('b')).fileId, '3', 'tra due copie resta quella del catalogo');
});
test('incrementale: si lavora solo sugli MD5 nuovi; rinominare o spostare non costa niente', () => {
  const { file } = suDrive([riga('id-a', 'Foto stock/faro nuovo.jpg', 'a'), riga('id-b', 'Foto stock/b.jpg', 'b')]);
  const prima = catalogo({ [md5('a')]: scheda({ manuale: { mostra: 'il mio faro' } }), [md5('f')]: scheda({ fileId: 'id-f', percorso: `${LIBRERIA}/sparito.jpg` }) });
  const { media, spostate, sparite } = allinea(prima, file);
  assert.deepEqual([spostate, sparite], [1, 1]);
  assert.deepEqual(media[md5('a')], { ...prima.media[md5('a')], percorso: `${LIBRERIA}/Foto stock/faro nuovo.jpg` }); assert.ok(media[md5('f')], 'un file sparito può tornare');
  assert.deepEqual(daDescrivere(file, media).map((x) => x.md5), [md5('b')]);
  assert.equal(daDescrivere(file, media, { completa: true }).length, 2, 'completa: anche le schede del prompt vecchio');
  assert.equal(prima.media[md5('a')].percorso, `${LIBRERIA}/Foto stock/faro.jpg`, 'l\'originale non si tocca');
});
test('le correzioni di Denis restano identiche, anche se il file viene riesportato con lo stesso nome', () => {
  const manuale = { mostra: 'il faro del porto', oggetti: ['torre'], metafore: ['mare'] };
  const uguale = suDrive([riga('id-a', 'Foto stock/faro.jpg', 'a')]).file, rifatto = suDrive([riga('id-nuovo', 'Foto stock/faro.jpg', 'b')]).file, prima = catalogo({ [md5('a')]: scheda({ manuale }) });
  for (const [file, k] of [[uguale, md5('a')], [rifatto, md5('b')]]) {
    const { catalogo: c, scartate } = aggiungi(prima, new Map([[k, { f: file.get(k), voce: leggi(), motore: 'gemini', modello: 'm' }]]), file, ORA);
    assert.equal(scartate, 0); assert.deepEqual(errori(CatalogoSchema, c), []);
    assert.deepEqual(Object.keys(c.media), [k]); assert.deepEqual(c.media[k].manuale, manuale); assert.equal(c.media[k].analisi.prompt, PROMPT_ID);
    assert.ok(!c.media[k].oggetti.includes('mare'), 'una parola che Denis ha messo tra i simboli non torna tra gli oggetti');
  }
});
test('risposta dell\'AI: ripulita, nell\'ordine chiesto; quello che non torna è null, mai inventato', () => {
  const v = leggi();
  assert.deepEqual([v.oggetti, v.metafore, v.soggetto, v.votoVerticale], [['faro', 'mare'], ['guida'], [0.5, 0.4], 7]);
  assert.deepEqual(leggiRisposta('boh', 2), [null, null]);
  assert.deepEqual(leggiRisposta('```json\n[{"n":2,"mostra":"mani su un telefono"},{"n":1,"mostra":" "}]\n```', 2).map((x) => x?.mostra), [undefined, 'mani su un telefono']);
  const s = leggi({ voto: 99, volti: -1, testo: 'forse', soggetto: [500, 2], mostra: 'parola '.repeat(60), oggetti: 'faro' });
  assert.deepEqual([s.voto, s.volti, s.testo, s.soggetto, s.oggetti], [10, undefined, undefined, undefined, []]); assert.ok(s.mostra.length <= 200);
  assert.equal(leggiRisposta(JSON.stringify(voce()), 1)[0].mostra, 'un faro sulla scogliera', 'un modello locale può ridare l\'oggetto senza la lista');
});
test('scheda: passa lo schema per foto e video, con le misure vere', () => {
  const f = { tipo: 'immagine', fileId: 'x', percorso: `${LIBRERIA}/a.jpg`, byte: 5, misure: { w: 3000, h: 2000 } };
  const foto = componiScheda(f, leggi(), chi), video = componiScheda({ ...f, tipo: 'video', misure: { w: 1080, h: 1920, durata: 6.2, fps: 30, muto: true } }, leggi({ movimento: 'la luce gira' }), chi);
  assert.deepEqual([errori(SchedaSchema, foto), errori(SchedaSchema, video)], [[], []]);
  assert.deepEqual([foto.orientamento, foto.crop916, foto.video], ['orizzontale', { fuoco: [0.5, 0.4], voto: 7 }, undefined]);
  assert.deepEqual([video.orientamento, video.crop916, video.video], ['verticale', { voto: 7 }, { durata: 6.2, fps: 30, movimento: 'la luce gira', audio: 'muta' }]);
});
test('richiesta neutra: stesse immagini e stesso testo per Gemini e per gemma4 in locale', () => {
  const el = [{ jpeg: Buffer.from('uno'), tipo: 'immagine', percorso: 'a/faro.jpg' }, { jpeg: Buffer.from('due'), tipo: 'video', fotogrammi: 6, percorso: 'b/onde.mp4' }];
  const g = MOTORI.gemini.corpo(el).contents[0].parts, o = MOTORI.ollama.corpo(el, 'gemma4:12b');
  assert.deepEqual(g.filter((p) => p.inline_data).map((p) => p.inline_data.data), o.messages[0].images);
  for (const p of g.filter((x) => x.text)) assert.ok(o.messages[0].content.includes(p.text));
  assert.equal(o.format.items.required.includes('mostra'), true); assert.equal(o.stream, false);
});
test('opzioni: di base è una prova con un tetto; valori strani si fermano', () => {
  assert.deepEqual(opzioni({}), { prova: true, massimo: 40, spesa: 1, minuti: 45, completa: false, motore: 'gemini', modello: '' });
  assert.equal(opzioni({ DRY_RUN: 'sì' }).prova, true); assert.equal(opzioni({ DRY_RUN: 'false', MAX_FILE: '9999' }).massimo, 500);
  for (const e of [{ MAX_FILE: 'tutti' }, { MAX_FILE: '0' }, { MAX_SPESA_USD: '-1' }, { MOTORE: 'altro' }]) assert.throws(() => opzioni(e));
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'indice-test-'));
const colore = (w, h, background, piu = (x) => x) => piu(sharp({ create: { width: w, height: h, channels: 3, background } })).jpeg().toBuffer();
const clip = (nome, durata, misura) => { const f = path.join(dir, nome); execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=s=${misura}:r=10:d=${durata}`, '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', f]); return f; };
test('immagini a 1.024 px, foto girate dritte; video in un foglio di 4 o 6 fotogrammi', async () => {
  const f = path.join(dir, 'girata.jpg'); fs.writeFileSync(f, await colore(2400, 1600, '#336', (s) => s.withMetadata({ orientation: 6 })));
  const r = await riduciFoto(f), m = await sharp(r.jpeg).metadata();
  assert.deepEqual([r.misure, m.width, m.height], [{ w: 1600, h: 2400 }, 683, 1024]);
  for (const [nome, durata, misura, quanti] of [['corta.mp4', 2, '320x180', 4], ['lunga.mp4', 9, '180x320', 6]]) {
    const v = await foglioVideo(clip(nome, durata, misura), dir), q = await sharp(v.jpeg).metadata();
    assert.equal(v.fotogrammi, quanti); assert.ok(Math.max(q.width, q.height) <= 1026 && Math.max(q.width, q.height) > 1000, `${q.width}×${q.height}`);
    assert.deepEqual(v.misure, { w: Number(misura.split('x')[0]), h: Number(misura.split('x')[1]), durata, fps: 10, muto: true });
  }
});
test('Drive resta appeso: il video si scarica, e dopo 3 volte di fila non si riprova più', async () => {
  const locale = clip('appesa.mp4', 1, '160x90'), sito = http.createServer(() => {}); await new Promise((ok) => sito.listen(0, '127.0.0.1', ok));
  const lettura = { drive: { url: () => `http://127.0.0.1:${sito.address().port}/x.mp4` }, appesi: 0, stream: 0, scaricati: 0 }, f = { tipo: 'video', percorso: `${LIBRERIA}/x.mp4` };
  const opz = { dir, cartella: 'gdrive:x', lettura, timeoutStream: 250, scarica: async (_, a) => fs.copyFileSync(locale, a) };
  try {
    for (let i = 0; i < 4; i++) assert.equal((await prepara(f, opz)).fotogrammi, 4);
    assert.deepEqual([lettura.appesi, lettura.stream, lettura.scaricati], [3, 0, 4]);
  } finally { sito.closeAllConnections(); sito.close(); }
});

// il giro intero: una cartella fa da Drive, un finto rclone la serve anche via http, l'AI è una funzione
function driveFinto() {
  const base = fs.mkdtempSync(path.join(dir, 'drive-')), radice = path.join(base, 'd'), lib = path.join(radice, '12 · Risorse/Assets', LIBRERIA), prep = path.join(radice, path.dirname(CATALOGO_MEDIA));
  fs.mkdirSync(path.join(lib, '9-16'), { recursive: true }); fs.mkdirSync(prep, { recursive: true });
  fs.writeFileSync(path.join(base, 'rclone'), `#!${process.execPath}
const fs = require('fs'), path = require('path'), http = require('http'), a = process.argv.slice(2), P = (x) => path.join(${JSON.stringify(radice)}, x.slice(7)), [da, dest] = a.slice(1).filter((x) => /^gdrive:|^\\//.test(x)).map((x) => (x.startsWith('gdrive:') ? P(x) : x));
fs.appendFileSync(${JSON.stringify(path.join(base, 'comandi'))}, a[0] + '\\n');
if (a[0] === 'serve') http.createServer((q, r) => { const b = fs.readFileSync(path.join(da, decodeURIComponent(q.url))), m = /bytes=(\\d+)-(\\d*)/.exec(q.headers.range || ''); const i = m ? +m[1] : 0, f = m && m[2] ? +m[2] : b.length - 1;
  r.writeHead(m ? 206 : 200, { 'accept-ranges': 'bytes', 'content-length': f - i + 1, ...(m ? { 'content-range': 'bytes ' + i + '-' + f + '/' + b.length } : {}) }); r.end(b.subarray(i, f + 1)); }).listen(+a[a.indexOf('--addr') + 1].split(':')[1], '127.0.0.1');
else if (a[0] === 'cat') process.stdout.write(fs.readFileSync(da));
else if (a[0] === 'rcat') fs.writeFileSync(da, fs.readFileSync(0));
else if (a[0] === 'copyto') fs.copyFileSync(da, dest);
else { const giu = (d, r = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? (a.includes('-R') ? giu(path.join(d, x.name), r + x.name + '/') : []) : [r + x.name]));
  process.stdout.write(JSON.stringify(giu(da).map((p) => { const b = fs.readFileSync(path.join(da, p)), h = require('crypto').createHash('md5').update(b).digest('hex'); return { Path: p, Name: path.basename(p), Size: b.length, ID: 'id-' + h.slice(0, 9), Hashes: { md5: h } }; }))); }
`, { mode: 0o755 });
  const cat = path.join(prep, 'catalogo-media.json');
  return { lib, prep, cat, leggi: () => JSON.parse(fs.readFileSync(cat, 'utf8')), comandi: () => fs.readFileSync(path.join(base, 'comandi'), 'utf8').trim().split('\n'),
    async lancia(env, chiedi) {
      const righe = [], PATH = process.env.PATH; process.env.PATH = `${base}${path.delimiter}${PATH}`;
      try { return { ...(await giro({ env, chiedi, adesso: () => ORA, log: (r) => righe.push(r) })), log: righe.join('\n') }; } finally { process.env.PATH = PATH; }
    } };
}
const rispondi = (elementi) => ({ testo: JSON.stringify(elementi.map((e, i) => voce({ n: i + 1, mostra: `soggetto segreto ${path.basename(e.percorso)}` }))), input: 1000 * elementi.length, output: 200 * elementi.length });
const VERO = { DRY_RUN: 'false' };

test('giro intero: la prova non scrive; il tetto vale; riparte da dove era; correzioni salve; nel log solo numeri', async () => {
  const d = driveFinto(); let chiamate = 0;
  for (let i = 0; i < 19; i++) fs.writeFileSync(path.join(d.lib, `foto-segreta-${i}.jpg`), await colore(64, 48, { r: i * 12, g: 90, b: 40 }));
  fs.copyFileSync(clip('g.mp4', 1, '90x160'), path.join(d.lib, '9-16/clip segreta.mp4'));
  const chiedi = async (el) => { chiamate++; assert.ok(el.length <= 8); return rispondi(el); };
  const prova = await d.lancia({}, chiedi);
  assert.equal(chiamate, 0); assert.match(prova.log, /da descrivere 20, in questo giro 20/); assert.match(prova.log, /nessuna chiamata AI, niente salvato/); assert.ok(!d.comandi().some((c) => ['rcat', 'copyto', 'serve'].includes(c)));
  const uno = await d.lancia({ ...VERO, MAX_FILE: '10' }, chiedi);
  assert.deepEqual([uno.fatti, chiamate, Object.keys(d.leggi().media).length], [10, 2, 10]); assert.deepEqual(errori(CatalogoSchema, d.leggi()), []);
  // Denis corregge una scheda mentre il giro dopo è in corso: la correzione resta
  const k = Object.keys(d.leggi().media)[0], manuale = { mostra: 'corretta a mano' }; let corretta = false;
  const due = await d.lancia(VERO, async (el) => { if (!corretta) { corretta = true; const c = d.leggi(); c.media[k].manuale = manuale; fs.writeFileSync(d.cat, JSON.stringify(c)); } return rispondi(el); });
  assert.equal(due.fatti, 10); const c = d.leggi();
  assert.equal(Object.keys(c.media).length, 20); assert.deepEqual(c.media[k].manuale, manuale); assert.deepEqual(errori(CatalogoSchema, c), []);
  assert.match(uno.log + due.log, /video letti da Drive 1, scaricati 0/);
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(path.join(d.prep, '_catalogo-media-prima.json'), 'utf8')).media).length, 10, 'la copia di com\'era');
  const pagina = fs.readFileSync(path.join(d.prep, '_catalogo-campione.html'), 'utf8'); assert.equal(pagina.match(/<article>/g).length, 10);
  const niente = await d.lancia(VERO, chiedi); assert.equal(niente.richieste, 0); assert.match(niente.log, /da descrivere 0/);
  assert.doesNotMatch(prova.log + uno.log + due.log + niente.log, /segret|\.jpg|\.mp4|9-16|id-/i);
});
test('AI che sbaglia: si riprovano solo i mancanti, una volta; se non risponde ci si ferma tenendo il già fatto; il tetto di spesa ferma', async () => {
  const d = driveFinto(); for (let i = 0; i < 48; i++) fs.writeFileSync(path.join(d.lib, `${i}.jpg`), await colore(32, 32, { r: i * 5, g: 10, b: 200 }));
  const giri = [];
  const a = await d.lancia({ ...VERO, MAX_FILE: '8' }, async (el) => { giri.push(el.length); const r = rispondi(el); return giri.length === 1 ? { ...r, testo: JSON.stringify(JSON.parse(r.testo).slice(0, 5)) } : r; });
  assert.deepEqual([giri, a.fatti, a.saltati], [[8, 3], 8, 0]);
  let n = 0; const b = await d.lancia(VERO, async (el) => { if (n++) throw new Error('giù'); return rispondi(el); });
  assert.equal(b.fermato, 'AI'); assert.equal(b.fatti, 8); assert.equal(Object.keys(d.leggi().media).length, 16);
  const s = await d.lancia({ ...VERO, MAX_SPESA_USD: '0.001' }, async (el) => rispondi(el));
  assert.equal(s.fermato, 'spesa'); assert.ok(s.richieste <= 2, `${s.richieste}`);
});
test('catalogo su Drive non valido: si ferma prima di spendere e non lo tocca', async () => {
  const d = driveFinto(); fs.writeFileSync(d.cat, '{"schemaVersion":2}'); let chiamate = 0;
  await assert.rejects(d.lancia(VERO, async () => { chiamate++; }), /non è valido, non lo tocco/); assert.equal(chiamate, 0); assert.equal(fs.readFileSync(d.cat, 'utf8'), '{"schemaVersion":2}');
});
test('campione: 30 schede, dentro ci sono le peggiori; una descrizione non può rompere la pagina', () => {
  const fatte = Array.from({ length: 80 }, (_, i) => ({ md5: crypto.createHash('md5').update(String(i)).digest('hex'), jpeg: Buffer.from('x'), scheda: componiScheda({ tipo: 'immagine', fileId: `${i}`, percorso: `${LIBRERIA}/${i}.jpg`, byte: 1 }, leggi({ voto: i < 4 ? 2 : 8, mostra: '<script>alert(1)</script>' }), chi) }));
  const c = scegliCampione(fatte);
  assert.equal(c.length, 30); assert.equal(new Set(c.map((x) => x.md5)).size, 30); assert.equal(c.filter((x) => x.scheda.voto === 2).length, 4); assert.deepEqual(scegliCampione([...fatte].reverse()), c);
  const p = paginaCampione(c, { adesso: ORA, modello: 'm' }); assert.doesNotMatch(p, /<script>/); assert.equal(p.match(/<article>/g).length, 30);
});
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
