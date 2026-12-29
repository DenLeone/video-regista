import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { limitaBroll, nomeDaZero, aggiungiAlParlato, archiviaOriginali, candidatiProdotto, fontiRegia, idPerNome, recuperaMancanti, segnaIdDrive, cartellaSimile, collegaDaArchivio, daMontare, giaMontati, leggiRegistri, idVero, MAPPA, nomeDelGiro, nomeLibero, ordinaArchivio, PREFISSO_BROLL, REGISTRO, scaricaBrollProdotto, tipiFile } from './archivio.mjs';

// Drive finto: percorso → { size, link } (link = collegamento). Solo i comandi che usa archivio.mjs.
function driveFinto(file = {}) {
  const d = new Map(Object.entries(file));
  const via = (p) => p.replace(/^gdrive:/, '').replace(/\/$/, '');
  const figli = (dir) => [...d.keys()].filter((k) => k.startsWith(`${dir}/`)).map((k) => k.slice(dir.length + 1));
  const rclone = (cmd, ...a) => {
    if (cmd === 'lsjson') {
      const dir = via(a[0]);
      const sotto = figli(dir);
      if (!sotto.length) throw new Error('directory not found');
      if (a.includes('-R')) return JSON.stringify(sotto.map((Path) => ({ Path, Name: Path.split('/').pop(), Size: d.get(`${dir}/${Path}`).size, ...(d.get(`${dir}/${Path}`).id ? { ID: d.get(`${dir}/${Path}`).id } : {}) })));
      if (a.includes('--dirs-only')) return JSON.stringify([...new Set(sotto.filter((s) => s.includes('/')).map((s) => s.split('/')[0]))].map((Name) => ({ Name })));
      return JSON.stringify(sotto.filter((s) => !s.includes('/')).filter((s) => !(a.includes('--drive-skip-shortcuts') && d.get(`${dir}/${s}`).link)).map((Name) => ({ Name, Size: d.get(`${dir}/${Name}`).size, ...(d.get(`${dir}/${Name}`).id ? { ID: d.get(`${dir}/${Name}`).id } : {}) })));
    }
    if (cmd === 'cat') { const x = d.get(via(a[0])); if (!x) throw new Error('not found'); return x.testo; }
    if (cmd === 'copyto' && a[0].startsWith('gdrive:')) { const x = d.get(via(a[0])); if (!x) throw new Error('not found'); fs.writeFileSync(a[1], 'x'.repeat(x.size)); return ''; }
    if (cmd === 'backend' && a[0] === 'copyid') { const x = [...d.values()].find((v) => v.id === a[2]); if (!x) throw new Error('not found'); fs.writeFileSync(a[3], 'x'.repeat(x.size)); return ''; }
    if (cmd === 'copyto' && !a[0].startsWith('gdrive:')) { const testo = fs.readFileSync(a[0], 'utf8'); d.set(via(a[1]), { size: testo.length, testo }); return ''; }
    if (cmd === 'moveto') { const [da, a2] = a.map(via); if (!d.has(da)) throw new Error('not found'); d.set(a2, d.get(da)); d.delete(da); return ''; }
    if (cmd === 'backend' && a[0] === 'shortcut') { d.set(a[3], { size: d.get(a[2]).size, link: a[2] }); return ''; }
    if (cmd === 'copy') {
      const dir = via(a[0]);
      const lista = fs.readFileSync(a[a.indexOf('--files-from-raw') + 1], 'utf8').split('\n').filter(Boolean);
      for (const n of lista) { fs.mkdirSync(path.dirname(path.join(a[1], n)), { recursive: true }); fs.writeFileSync(path.join(a[1], n), n); }
      return '';
    }
    throw new Error(`comando non previsto: ${cmd}`);
  };
  return { d, rclone };
}
const isMedia = (f) => /\.(mp4|mov|jpg|wav)$/i.test(f.Name);

test('nome del prodotto dalla cartella del video', () => {
  assert.deepEqual(candidatiProdotto('CreateMate'), ['CreateMate']);
  assert.deepEqual(candidatiProdotto('CreateMate · Video 03'), ['CreateMate · Video 03', 'CreateMate']);
  assert.deepEqual(candidatiProdotto('CreateMate 2'), ['CreateMate 2', 'CreateMate']);
});

test('B-roll solo se il Regista l\'ha visto senza voce; mai visto = null', () => {
  const tipo = tipiFile({ sorgenti: [
    { originale: '/s/VOCE.mp4', tipo: 'video', parlato: true },
    { originale: '/s/MIC.wav', tipo: 'audio' },
    { originale: '/s/B1.mp4', tipo: 'video', parlato: false },
  ], immagini: [{ originale: 'FOTO.jpg' }, { originale: 'Assets/Loghi/x.png', libreria: true }] });
  assert.equal(tipo('VOCE.mp4'), 'Parlato');
  assert.equal(tipo('MIC.wav'), 'Parlato');
  assert.equal(tipo('B1.mp4'), 'B-roll');
  assert.equal(tipo('FOTO.jpg'), 'B-roll');
  assert.equal(tipo('SCONOSCIUTO.mp4'), null);
});

const analisi = { sorgenti: [{ originale: '/s/VOCE.mp4', tipo: 'video', parlato: true }, { originale: '/s/B1.mp4', tipo: 'video' }, { originale: '/s/B2.mp4', tipo: 'video' }] };

test('fine montaggio: originali in 05 divisi, collegamenti al loro posto, il resto non si tocca', () => {
  const { d, rclone } = driveFinto({
    '01 · Da editare/CreateMate/VOCE.mp4': { size: 10 },
    '01 · Da editare/CreateMate/B1.mp4': { size: 5 },
    '01 · Da editare/CreateMate/brief.txt': { size: 1 },
    '01 · Da editare/CreateMate/CreateMate FINALE.mp4': { size: 9 },
    '05 · Archivio/Altro/B-roll/Z.mp4': { size: 1 },
  });
  const e = archiviaOriginali({ rclone, R: 'gdrive', dir: '01 · Da editare', nome: 'CreateMate', analisi, isMedia: (f) => isMedia(f) && !/FINALE/.test(f.Name) });
  assert.deepEqual([e.broll, e.parlato, e.falliti], [1, 1, 0]);
  assert.equal(d.get('05 · Archivio/CreateMate/VOCE.mp4').size, 10, 'parlato al primo livello del prodotto');
  assert.equal(d.get('05 · Archivio/CreateMate/B-roll/B1.mp4').size, 5);
  assert.equal(d.get('01 · Da editare/CreateMate/VOCE.mp4').link, '05 · Archivio/CreateMate/VOCE.mp4');
  assert.deepEqual(JSON.parse(d.get(`05 · Archivio/CreateMate/${REGISTRO}`).testo), { 'VOCE.mp4': { video: 'CreateMate' } });
  assert.equal(d.get('01 · Da editare/CreateMate/B1.mp4').link, '05 · Archivio/CreateMate/B-roll/B1.mp4');
  assert.ok(d.has('01 · Da editare/CreateMate/brief.txt'));
  assert.ok(!d.get('01 · Da editare/CreateMate/CreateMate FINALE.mp4').link);
});

test('secondo video dello stesso prodotto: va nella stessa cartella, i nomi uguali non si sovrascrivono', () => {
  const { d, rclone } = driveFinto({
    '05 · Archivio/CreateMate/B-roll/B1.mp4': { size: 5 },
    '05 · Archivio/CreateMate/B-roll/B2.mp4': { size: 7 },
    '01 · Da editare/CreateMate 2/VOCE.mp4': { size: 11 },
    '01 · Da editare/CreateMate 2/B1.mp4': { size: 5 },  // stesso file già archiviato
    '01 · Da editare/CreateMate 2/B2.mp4': { size: 8 },  // stesso nome, file diverso
  });
  const e = archiviaOriginali({ rclone, R: 'gdrive', dir: '01 · Da editare', nome: 'CreateMate 2', analisi, isMedia });
  assert.deepEqual([e.broll, e.parlato, e.doppioni], [1, 1, 1]);
  assert.ok(d.has('05 · Archivio/CreateMate/VOCE.mp4'));
  assert.ok(d.has('05 · Archivio/CreateMate/B-roll/_doppioni/CreateMate 2 - B1.mp4'));
  assert.equal(d.get('05 · Archivio/CreateMate/B-roll/B2.mp4').size, 7);
  assert.equal(d.get('05 · Archivio/CreateMate/B-roll/2 - B2.mp4').size, 8);
});

test('cartella della Squadra (solo collegamenti): niente da spostare', () => {
  const { d, rclone } = driveFinto({
    '05 · Archivio/Ajazz/C0001.mp4': { size: 3 },
    '01 · Da editare/Ajazz/C0001.mp4': { size: 3, link: '05 · Archivio/Ajazz/C0001.mp4' },
  });
  const e = archiviaOriginali({ rclone, R: 'gdrive', dir: '01 · Da editare', nome: 'Ajazz', analisi, isMedia });
  assert.deepEqual([e.broll, e.parlato], [0, 0]);
  assert.equal(d.size, 2);
});

test('prima del montaggio: arrivano tutti i B-roll del prodotto, tranne quelli già nella cartella', () => {
  const { rclone } = driveFinto({
    '05 · Archivio/CreateMate/B-roll/B1.mp4': { size: 5 },
    '05 · Archivio/CreateMate/B-roll/VECCHIO.mp4': { size: 5 },
    '05 · Archivio/CreateMate/B-roll/_doppioni/X.mp4': { size: 5 },
  });
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'archivio-'));
  const dest = path.join(base, 'scarico');
  fs.mkdirSync(dest);
  fs.writeFileSync(path.join(dest, 'B1.mp4'), 'x');
  const n = scaricaBrollProdotto({ rclone, R: 'gdrive', nome: 'CreateMate 2', dest, isMedia });
  assert.equal(n, 1);
  assert.deepEqual(fs.readdirSync(dest).sort(), ['B1.mp4', `${PREFISSO_BROLL}VECCHIO.mp4`]);
  assert.equal(scaricaBrollProdotto({ rclone, R: 'gdrive', nome: 'Nuovo', dest, isMedia }), 0);
  fs.rmSync(base, { recursive: true, force: true });
});

test('B-roll nelle sottocartelle del sorter: arrivano tutti, piatti, coi due omonimi distinti e l\'ID giusto', () => {
  const { rclone } = driveFinto({
    '05 · Archivio/Zeta K10/B-roll/a.mp4': { size: 5, id: 'i1' },
    '05 · Archivio/Zeta K10/B-roll/Dettagli/a.mp4': { size: 5, id: 'i2' },
    '05 · Archivio/Zeta K10/B-roll/In uso/b.mp4': { size: 5, id: 'i3' },
    '05 · Archivio/Zeta K10/B-roll/_doppioni/c.mp4': { size: 5, id: 'i4' },
  });
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'archivio-')), ids = new Map();
  assert.equal(scaricaBrollProdotto({ rclone, R: 'gdrive', nome: 'Zeta K10', dest, isMedia, ids }), 3);
  const P = PREFISSO_BROLL;
  assert.deepEqual(Object.fromEntries(fs.readdirSync(dest).map((n) => [n, fs.readFileSync(path.join(dest, n), 'utf8')])), { [`${P}a.mp4`]: 'a.mp4', [`${P}2 - a.mp4`]: 'Dettagli/a.mp4', [`${P}b.mp4`]: 'In uso/b.mp4' });
  assert.deepEqual(Object.fromEntries(ids), { [`${P}a.mp4`]: 'i1', [`${P}2 - a.mp4`]: 'i2', [`${P}b.mp4`]: 'i3' });
  fs.rmSync(dest, { recursive: true, force: true });
});

test('lancio da 05: collegamenti in 01, B-roll e Parlato saltati, poi a fine montaggio si ordina in 05', () => {
  const { d, rclone } = driveFinto({
    '05 · Archivio/CreateMate/VOCE.mp4': { size: 10 },
    '05 · Archivio/CreateMate/Giorno 2/B1.mp4': { size: 5 },
    '05 · Archivio/CreateMate/B-roll/VECCHIO.mp4': { size: 3 },
    '05 · Archivio/CreateMate/Parlato/Altro video/V.mp4': { size: 3 },
    '05 · Archivio/CreateMate/_servizio/x.mp4': { size: 1 },
  });
  const scrivi = (dove, testo) => d.set(dove, { size: testo.length, testo });
  const n = collegaDaArchivio({ rclone, R: 'gdrive', sorgente: 'CreateMate', dir: '01 · Da editare', nome: 'CreateMate', isMedia, scrivi });
  assert.equal(n, 2);
  assert.equal(d.get('01 · Da editare/CreateMate/VOCE.mp4').link, '05 · Archivio/CreateMate/VOCE.mp4');
  assert.equal(d.get('01 · Da editare/CreateMate/Giorno 2 - B1.mp4').link, '05 · Archivio/CreateMate/Giorno 2/B1.mp4');
  assert.ok(d.has(`01 · Da editare/CreateMate/${MAPPA}`));

  // il Regista ha visto i collegamenti con questi nomi
  const vista = { sorgenti: [{ originale: '/s/VOCE.mp4', tipo: 'video', parlato: true }, { originale: '/s/Giorno 2 - B1.mp4', tipo: 'video' }] };
  // a fine montaggio non c'è niente di vero in 01: archiviaOriginali non tocca niente
  assert.equal(archiviaOriginali({ rclone, R: 'gdrive', dir: '01 · Da editare', nome: 'CreateMate', analisi: vista, isMedia }).broll, 0);
  const e = ordinaArchivio({ rclone, R: 'gdrive', dir: '01 · Da editare', nome: 'CreateMate', analisi: vista });
  assert.deepEqual([e.broll, e.giaAPosto, e.falliti], [1, 1, 0]);
  assert.ok(d.has('05 · Archivio/CreateMate/B-roll/B1.mp4'));
  assert.ok(d.has('05 · Archivio/CreateMate/B-roll/VECCHIO.mp4'));
  assert.ok(d.has('05 · Archivio/CreateMate/VOCE.mp4'), 'era già al primo livello: resta, e va nel registro');
  assert.deepEqual(Object.keys(JSON.parse(d.get(`05 · Archivio/CreateMate/${REGISTRO}`).testo)), ['VOCE.mp4']);
});

test('lancio da 05 senza girato: errore chiaro', () => {
  const { rclone } = driveFinto({ '05 · Archivio/Vuoto/B-roll/X.mp4': { size: 1 } });
  assert.throws(() => collegaDaArchivio({ rclone, R: 'gdrive', sorgente: 'Vuoto', dir: '01', nome: 'Vuoto', isMedia, scrivi: () => {} }), /non c'è girato/);
});

test('lancio da 05 con due parlati: quello non usato dal Regista resta dov\'è', () => {
  const { d, rclone } = driveFinto({
    '05 · Archivio/P/NUOVO.mp4': { size: 10 },
    '05 · Archivio/P/VECCHIO.mp4': { size: 9 },
    '05 · Archivio/P/B1.mp4': { size: 5 },
  });
  const scrivi = (dove, testo) => d.set(dove, { size: testo.length, testo });
  collegaDaArchivio({ rclone, R: 'gdrive', sorgente: 'P', dir: '01', nome: 'P', isMedia, scrivi });
  const vista = { sorgenti: [{ originale: '/s/NUOVO.mp4', tipo: 'video', parlato: true }, { originale: '/s/B1.mp4', tipo: 'video' }] };
  const e = ordinaArchivio({ rclone, R: 'gdrive', dir: '01', nome: 'P', analisi: vista });
  assert.deepEqual([e.broll, e.giaAPosto, e.lasciati], [1, 1, 1]);
  assert.ok(d.has('05 · Archivio/P/VECCHIO.mp4'));
  assert.ok(d.has('05 · Archivio/P/NUOVO.mp4'));
  assert.deepEqual(Object.keys(JSON.parse(d.get(`05 · Archivio/P/${REGISTRO}`).testo)), ['NUOVO.mp4'], 'VECCHIO non usato: resta da montare');
});

test('cartella di 05 scritta al volo: nome simile, solo se è una', () => {
  const in05 = ['PGYTECH CreateMate 2611', 'Ajazz AK820', 'Insta 360'];
  assert.equal(cartellaSimile('pgythech createmate 2611', in05).trovata, 'PGYTECH CreateMate 2611');
  assert.equal(cartellaSimile('PGYTECH-CreateMate 2611', in05).trovata, 'PGYTECH CreateMate 2611');
  assert.equal(cartellaSimile('ajazz ak820', in05).trovata, 'Ajazz AK820');
  assert.equal(cartellaSimile('createmate', in05).trovata, null);
  assert.deepEqual(cartellaSimile('ajazz ak82x', ['Ajazz AK820', 'Ajazz AK821']), { trovata: null, quante: 2 });
  assert.equal(cartellaSimile('createmate 2611', ['Novembre/CreateMate 2611']).trovata, 'Novembre/CreateMate 2611');
  assert.equal(cartellaSimile('pgythech createmate 2611', ['PGYTECH/CreateMate 2611', 'Ajazz/AK820']).trovata, 'PGYTECH/CreateMate 2611');
});

test('lancio da una cartella dentro un\'altra: il prodotto è la cartella intera, B-roll compresi', () => {
  const { d, rclone } = driveFinto({
    '05 · Archivio/Novembre/CM/VOCE.mp4': { size: 10 },
    '05 · Archivio/Novembre/CM/B-roll/VECCHIO.mp4': { size: 3 },
  });
  const scrivi = (dove, testo) => d.set(dove, { size: testo.length, testo });
  collegaDaArchivio({ rclone, R: 'gdrive', sorgente: 'Novembre/CM', dir: '01', nome: 'CM', isMedia, scrivi });
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'archivio-'));
  const dest = path.join(base, 'scarico'); fs.mkdirSync(dest);
  assert.equal(scaricaBrollProdotto({ rclone, R: 'gdrive', nome: 'CM', dest, isMedia, dir: '01' }), 1);
  fs.rmSync(base, { recursive: true, force: true });
  const e = ordinaArchivio({ rclone, R: 'gdrive', dir: '01', nome: 'CM', analisi: { sorgenti: [{ originale: '/s/VOCE.mp4', tipo: 'video', parlato: true }] } });
  assert.equal(e.giaAPosto, 1);
  assert.ok(d.has('05 · Archivio/Novembre/CM/VOCE.mp4'));
  assert.ok(d.has(`05 · Archivio/Novembre/CM/${REGISTRO}`));
});

test('elenco del bot: solo le cartelle di 05 con girato nuovo, dalla più recente', () => {
  const elenco = [
    { Path: 'A/VOCE.mp4', Name: 'VOCE.mp4', ModTime: '2026-11-20T10:00:00Z' },
    { Path: 'B/B-roll/X.mp4', Name: 'X.mp4', ModTime: '2026-11-23T10:00:00Z' },
    { Path: 'B/Parlato/V1/Y.mp4', Name: 'Y.mp4', ModTime: '2026-11-23T10:00:00Z' },
    { Path: 'C/Giorno 2/Z.mov', Name: 'Z.mov', ModTime: '2026-11-22T10:00:00Z' },
    { Path: 'D/_brief.txt', Name: '_brief.txt', ModTime: '2026-11-23T10:00:00Z' },
    { Path: 'sciolto.mp4', Name: 'sciolto.mp4', ModTime: '2026-11-23T10:00:00Z' },
  ];
  assert.deepEqual(daMontare(elenco, isMedia), ['C', 'A']);
});

test('nomeLibero: aggiunge 2, 3… solo se il nome c\'è già', () => {
  assert.equal(nomeLibero('Fifine AM8', ['Altro']), 'Fifine AM8');
  assert.equal(nomeLibero('Fifine AM8', ['fifine am8']), 'Fifine AM8 2');
  assert.equal(nomeLibero('Fifine AM8', ['Fifine AM8', 'Fifine AM8 2']), 'Fifine AM8 3');
});

// 📦 Archivio piatto (3/12). Stampa, 2/12: il parlato era finito in Parlato/<video> e il rilancio da 05 diceva
// «non c'è girato da montare». Ora il parlato sta al primo livello e un registro dice di quale video è.
test('idVero: dal collegamento di Drive («file\\tcollegamento») resta l\'ID del file', () => {
  assert.equal(idVero('1AbC\tSc9'), '1AbC');
  assert.equal(idVero('1AbC'), '1AbC');
  assert.equal(idVero(undefined), null);
});

test('archivio piatto: l\'ID di Drive del parlato finisce nel registro', () => {
  const { d, rclone } = driveFinto({ '01 · Da editare/Stampa/VOCE.mp4': { size: 10, id: 'ID-VOCE' } });
  archiviaOriginali({ rclone, R: 'gdrive', dir: '01 · Da editare', nome: 'Stampa', analisi, isMedia });
  assert.deepEqual(JSON.parse(d.get(`05 · Archivio/Stampa/${REGISTRO}`).testo), { 'VOCE.mp4': { video: 'Stampa', id: 'ID-VOCE' } });
});

test('rilancio da 05 dello stesso video (anche «Stampa 2»): rientra il suo parlato, anche dalla vecchia Parlato/<video>', () => {
  const { d, rclone } = driveFinto({
    '05 · Archivio/Stampa/Parlato/Stampa/VECCHIA.mp4': { size: 9 },       // archivio di prima del 3/12
    '05 · Archivio/Stampa/VOCE.mp4': { size: 10 },                        // archivio piatto, registrato
    '05 · Archivio/Stampa/ALTRO.mp4': { size: 8 },                        // parlato di un altro video
    [`05 · Archivio/Stampa/${REGISTRO}`]: { size: 1, testo: JSON.stringify({ 'VOCE.mp4': { video: 'Stampa' }, 'ALTRO.mp4': { video: 'Giornali' } }) },
  });
  const scrivi = (dove, testo) => d.set(dove, { size: testo.length, testo });
  const n = collegaDaArchivio({ rclone, R: 'gdrive', sorgente: 'Stampa', dir: '01', nome: 'Stampa 2', isMedia, scrivi });
  assert.equal(n, 2);
  assert.ok(d.has('01/Stampa 2/VOCE.mp4'));
  assert.ok(d.has('01/Stampa 2/Parlato - Stampa - VECCHIA.mp4'));
  assert.ok(!d.has('01/Stampa 2/ALTRO.mp4'), 'il parlato di un altro video non si mescola (13/11)');
});

test('lancio da 05 di un video nuovo: il parlato registrato di altri video resta fuori; se c\'è solo quello, errore chiaro', () => {
  const { d, rclone } = driveFinto({
    '05 · Archivio/P/VECCHIO.mp4': { size: 9 },
    '05 · Archivio/P/NUOVO.mp4': { size: 10 },
    [`05 · Archivio/P/${REGISTRO}`]: { size: 1, testo: JSON.stringify({ 'VECCHIO.mp4': { video: 'P video 1' } }) },
  });
  const scrivi = (dove, testo) => d.set(dove, { size: testo.length, testo });
  assert.equal(collegaDaArchivio({ rclone, R: 'gdrive', sorgente: 'P', dir: '01', nome: 'P video 2', isMedia, scrivi }), 1);
  assert.ok(d.has('01/P video 2/NUOVO.mp4') && !d.has('01/P video 2/VECCHIO.mp4'));
  const solo = driveFinto({ '05 · Archivio/Q/V.mp4': { size: 1 }, [`05 · Archivio/Q/${REGISTRO}`]: { size: 1, testo: JSON.stringify({ 'V.mp4': { video: 'Altro' } }) } });
  assert.throws(() => collegaDaArchivio({ rclone: solo.rclone, R: 'gdrive', sorgente: 'Q', dir: '01', nome: 'Nuovo', isMedia, scrivi: () => {} }), /parlato di altri video/);
});

test('elenco del bot: il parlato già montato (registro) non conta come girato da montare', () => {
  const elenco = [
    { Path: 'A/VOCE.mp4', Name: 'VOCE.mp4', ModTime: '2026-11-20T10:00:00Z' },
    { Path: 'B/VOCE.mp4', Name: 'VOCE.mp4', ModTime: '2026-11-23T10:00:00Z' },
    { Path: `B/${REGISTRO}`, Name: REGISTRO, ModTime: '2026-11-23T10:00:00Z' },
  ];
  const montati = giaMontati({ [`B/${REGISTRO}`]: { 'VOCE.mp4': { video: 'B' } } });
  assert.deepEqual([...montati], ['B/VOCE.mp4']);
  assert.deepEqual(daMontare(elenco, isMedia, montati), ['A']);
  assert.deepEqual(daMontare(elenco, isMedia), ['B', 'A']);
});

test('ID di Drive: dall\'elenco al materiale, alla regia (fonti); i collegamenti danno l\'ID vero', () => {
  const ids = idPerNome([{ Name: 'VOCE.mp4', ID: 'vero\tcollegamento' }, { Name: 'B1.mp4', ID: 'b1' }, { Name: 'senza.mp4' }]);
  assert.deepEqual([...ids], [['VOCE.mp4', 'vero'], ['B1.mp4', 'b1']]);
  const m = { sorgenti: [{ id: 'A', originale: '/lav/VOCE.mp4' }, { id: 'B', originale: '/lav/B1.mp4' }, { id: 'C', originale: '/lav/VECCHIO.mp4', driveId: 'vecchio' }],
    immagini: [{ id: 'logo', originale: 'logo.png' }] };
  segnaIdDrive(m, ids);
  assert.deepEqual(m.sorgenti.map((s) => s.driveId), ['vero', 'b1', 'vecchio'], 'l\'ID del giro di prima resta');
  assert.equal(m.immagini[0].driveId, undefined);
  assert.deepEqual(fontiRegia(m), { A: { file: 'VOCE.mp4', driveId: 'vero' }, B: { file: 'B1.mp4', driveId: 'b1' }, C: { file: 'VECCHIO.mp4', driveId: 'vecchio' } });
});

test('rifai (98): i file mancanti tornano per ID di Drive, se no da 05 (anche vecchia Parlato/), gli altri non si toccano', () => {
  const { rclone } = driveFinto({
    '05 · Archivio/P/Spostato altrove.mp4': { size: 7, id: 'idA' },
    '05 · Archivio/P/Parlato/P video/VOCE2.mp4': { size: 4 },
    '05 · Archivio/P/B-roll/B9.mp4': { size: 3 },
  });
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'recupero-'));
  fs.writeFileSync(path.join(dest, 'GIA.mp4'), 'x');
  const materiale = { sorgenti: [
    { originale: '/s/VOCE.mp4', driveId: 'idA', byte: 7 }, // rinominato su Drive: per ID
    { originale: '/s/VOCE2.mp4', driveId: 'cancellato', byte: 4 }, // ID morto: per nome nella vecchia Parlato/
    { originale: `/s/${PREFISSO_BROLL}B9.mp4`, byte: 3 }, // senza ID, col prefisso dei B-roll del prodotto: per nome
    { originale: '/s/GIA.mp4', driveId: 'idX' }, // c'è già
    { originale: '/s/PERSO.mp4', byte: 1 }, // da nessuna parte
  ], immagini: [{ originale: 'Assets/Loghi/x.png', libreria: true }] };
  const righe = [];
  const e = recuperaMancanti({ rclone, R: 'gdrive', materiale, dest, prodotto: 'P', log: (x) => righe.push(x) });
  assert.deepEqual(e, { mancanti: 4, perId: 1, perNome: 2 });
  assert.equal(fs.statSync(path.join(dest, `${PREFISSO_BROLL}B9.mp4`)).size, 3);
  assert.equal(fs.statSync(path.join(dest, 'VOCE.mp4')).size, 7);
  assert.equal(fs.statSync(path.join(dest, 'VOCE2.mp4')).size, 4);
  assert.ok(!fs.existsSync(path.join(dest, 'PERSO.mp4')));
  assert.ok(righe.every((r) => !/VOCE|P video/.test(r)), 'nel log solo numeri (repo pubblico)');
  fs.rmSync(dest, { recursive: true, force: true });
});

test('manda il resto a video fatto: file nel prodotto piatto, mai sopra un omonimo, registrati al video', () => {
  const { d, rclone } = driveFinto({
    '05 · Archivio/P/VOCE.mp4': { size: 5, id: 'vecchio' },
    [`05 · Archivio/P/${REGISTRO}`]: { size: 2, testo: JSON.stringify({ 'VOCE.mp4': { video: 'Altro' } }) },
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resto-'));
  for (const f of ['VOCE.mp4', 'NUOVO.mp4']) fs.writeFileSync(path.join(dir, f), 'abc');
  const { usati, registro } = aggiungiAlParlato({ rclone, R: 'gdrive', prodotto: 'P', video: 'P video', dir, file: ['VOCE.mp4', 'NUOVO.mp4'] });
  assert.deepEqual(usati, ['VOCE 2.mp4', 'NUOVO.mp4']);
  assert.equal(registro, true);
  assert.equal(d.get('05 · Archivio/P/VOCE.mp4').size, 5, 'l\'omonimo non si sovrascrive');
  const reg = JSON.parse(d.get(`05 · Archivio/P/${REGISTRO}`).testo);
  assert.equal(reg['VOCE.mp4'].video, 'Altro');
  assert.equal(reg['VOCE 2.mp4'].video, 'P video');
  assert.equal(reg['NUOVO.mp4'].video, 'P video');
  fs.rmSync(dir, { recursive: true, force: true });
});

// 10/12, prova Rick: rifatto da 01 un video già in 02, il controllo di 01 cercava «nome 2» e il giro si fermava
test('nomeDelGiro: con il video già in 02 la cartella di 01 si rinomina in «nome 2»', () => {
  assert.deepEqual(nomeDelGiro({ nome: 'Rick', in01: ['Rick'], in02: ['rick'] }), { nome: 'Rick 2', rinomina: true });
  assert.deepEqual(nomeDelGiro({ nome: 'Rick', in01: ['Rick', 'Rick 2'], in02: ['Rick'] }), { nome: 'Rick 2', rinomina: false });
  assert.deepEqual(nomeDelGiro({ nome: 'Rick', in01: [], in02: ['Rick'] }), { nome: 'Rick 2', rinomina: false });
  assert.deepEqual(nomeDelGiro({ nome: 'Rick', in01: ['Rick'], in02: [] }), { nome: 'Rick', rinomina: false });
});

// leggiRegistri: pool a concorrenza limitata (11/12)
const senzaAttesa = { dormi: async () => {} };
test('leggiRegistri: mai più di N letture insieme e ordine identico a quello dei percorsi', async () => {
  const percorsi = Array.from({ length: 20 }, (_, i) => `P${i}/_archivio.json`);
  let insieme = 0, massimo = 0;
  const leggi = async (p) => {
    insieme += 1; massimo = Math.max(massimo, insieme);
    await new Promise((r) => setTimeout(r, p === 'P0/_archivio.json' ? 30 : 1)); // la prima finisce per ultima
    insieme -= 1;
    return JSON.stringify({ [p]: { video: 'v' } });
  };
  const r = await leggiRegistri(percorsi, leggi, { concorrenza: 4, ...senzaAttesa });
  assert.equal(massimo, 4);
  assert.deepEqual(Object.keys(r.registri), percorsi);
  assert.deepEqual([r.illeggibili, r.errori, r.riprovati], [0, 0, 0]);
});

test('leggiRegistri: stesso risultato di una lettura in sequenza, e daMontare resta identico', async () => {
  const dati = { 'A/_archivio.json': { 'x.mp4': { video: 'v' } }, 'B/_archivio.json': {}, 'C/_archivio.json': { 'y.mp4': { video: 'w' } } };
  const percorsi = Object.keys(dati);
  const leggi = async (p) => JSON.stringify(dati[p]);
  const par = await leggiRegistri(percorsi, leggi, { concorrenza: 8, ...senzaAttesa });
  const seq = await leggiRegistri(percorsi, leggi, { concorrenza: 1, ...senzaAttesa });
  assert.equal(JSON.stringify(par.registri), JSON.stringify(seq.registri));
  assert.deepEqual([...giaMontati(par.registri)].sort(), ['A/x.mp4', 'C/y.mp4']);
});

test('leggiRegistri: con 0 percorsi non si blocca', async () => {
  assert.deepEqual(await leggiRegistri([], async () => '{}', senzaAttesa), { registri: {}, illeggibili: 0, errori: 0, riprovati: 0 });
});

test('leggiRegistri: JSON rotto o file sparito = illeggibile, gli altri restano', async () => {
  const leggi = async (p) => {
    if (p === 'B') return 'non json';
    if (p === 'C') throw Object.assign(new Error('Command failed'), { stderr: 'directory not found' });
    return '{"a":{"video":"v"}}';
  };
  const r = await leggiRegistri(['A', 'B', 'C', 'D'], leggi, senzaAttesa);
  assert.deepEqual(Object.keys(r.registri), ['A', 'D']);
  assert.deepEqual([r.illeggibili, r.errori, r.riprovati], [2, 0, 0]);
});

test('leggiRegistri: rate-limit → riprova con attesa crescente e poi legge', async () => {
  let chiamate = 0;
  const attese = [];
  const leggi = async () => { chiamate += 1; if (chiamate < 3) throw Object.assign(new Error('x'), { stderr: 'googleapi: Error 403: User rate limit exceeded' }); return '{}'; };
  const r = await leggiRegistri(['A'], leggi, { dormi: async (ms) => { attese.push(ms); } });
  assert.deepEqual(Object.keys(r.registri), ['A']);
  assert.deepEqual(attese, [1000, 2000]);
  assert.equal(r.riprovati, 2);
  assert.equal(r.errori, 0);
});

test('leggiRegistri: errore che resta dopo le prove = errori (non silenzioso) e non esce nulla di sensibile', async () => {
  let chiamate = 0;
  const leggi = async (p) => { chiamate += 1; if (p === 'B') throw Object.assign(new Error('timeout su Segreto/B'), { stderr: 'HTTP 429 Segreto' }); return '{}'; };
  const r = await leggiRegistri(['A', 'B'], leggi, senzaAttesa);
  assert.equal(r.errori, 1);
  assert.equal(r.riprovati, 2);
  assert.equal(chiamate, 4); // A una volta, B tre prove
  assert.deepEqual(Object.keys(r.registri), ['A']);
  assert.ok(!JSON.stringify(Object.keys(r)).includes('Segreto'));
});

// 🔄 da_zero (15/12): ogni progetto di 05 si rilancia da zero, anche già montato e anche con Parlato/ fatto a mano
const daZero = (files, nome = 'Nuovo') => {
  const { d, rclone } = driveFinto(files);
  const scrivi = (dove, testo) => d.set(dove, { size: testo.length, testo });
  const n = collegaDaArchivio({ rclone, R: 'gdrive', sorgente: 'P', dir: '01', nome, isMedia, scrivi, daZero: true });
  return { d, n, mappa: JSON.parse(d.get(`01/${nome}/${MAPPA}`).testo) };
};

test('da_zero: cartella già registrata in _archivio.json → rientra comunque tutto il parlato (senza da_zero era «girato da montare»)', () => {
  const files = { '05 · Archivio/P/V1.mp4': { size: 9 }, '05 · Archivio/P/V2.mp4': { size: 8 },
    [`05 · Archivio/P/${REGISTRO}`]: { size: 1, testo: JSON.stringify({ 'V1.mp4': { video: 'P video 1' }, 'V2.mp4': { video: 'P video 1' } }) } };
  const senza = driveFinto(files);
  assert.throws(() => collegaDaArchivio({ rclone: senza.rclone, R: 'gdrive', sorgente: 'P', dir: '01', nome: 'Nuovo', isMedia, scrivi: () => {} }), /girato da montare/);
  const { n, d } = daZero(files);
  assert.equal(n, 2);
  assert.ok(d.has('01/Nuovo/V1.mp4') && d.has('01/Nuovo/V2.mp4'));
});

test('da_zero: video alla radice + B-roll/ → la radice è il parlato, il B-roll non si collega come parlato', () => {
  const { n, d, mappa } = daZero({ '05 · Archivio/P/VOCE.mp4': { size: 9 }, '05 · Archivio/P/B-roll/BR_1.mp4': { size: 5 }, '05 · Archivio/P/_regista/x.mp4': { size: 1 } });
  assert.equal(n, 1);
  assert.ok(d.has('01/Nuovo/VOCE.mp4') && !d.has('01/Nuovo/B-roll - BR_1.mp4'));
  assert.equal(mappa.layout, 'radice');
});

test('da_zero: Parlato/ fatto a mano (file diretti e Parlato/<progetto>/) quando la radice non ha video', () => {
  const files = { '05 · Archivio/P/Parlato/DIRETTO.mp4': { size: 9 }, '05 · Archivio/P/Parlato/Altro/SUB.mp4': { size: 8 }, '05 · Archivio/P/B-roll/BR_1.mp4': { size: 5 } };
  const r = daZero(files);
  assert.equal(r.n, 2);
  assert.ok(r.d.has('01/Nuovo/Parlato - DIRETTO.mp4') && r.d.has('01/Nuovo/Parlato - Altro - SUB.mp4'));
  assert.deepEqual([r.mappa.layout, r.mappa.daZero], ['Parlato', true]);
  // una sottocartella col nome di questo video vince sulle altre
  const v = daZero({ ...files, '05 · Archivio/P/Parlato/Nuovo/MIO.mp4': { size: 7 } });
  assert.equal(v.n, 1);
  assert.ok(v.d.has('01/Nuovo/Parlato - Nuovo - MIO.mp4'));
});

test('da_zero: solo B-roll (o cartella vuota) → errore chiaro, mai B-roll come parlato', () => {
  assert.throws(() => daZero({ '05 · Archivio/P/B-roll/BR_1.mp4': { size: 5 } }), /né alla radice né in Parlato\//);
  assert.throws(() => daZero({ '05 · Archivio/P/Parlato/_doppioni/D.mp4': { size: 5 } }), /né alla radice né in Parlato\//);
});

test('da_zero con Parlato/ a mano: a fine montaggio i file non vengono spostati dall\'ordine di 05', () => {
  const { d, rclone } = driveFinto({ '05 · Archivio/P/Parlato/DIRETTO.mp4': { size: 9 }, '05 · Archivio/P/VOCE.mp4': { size: 3 } });
  d.set('01/Nuovo/_regista/archivio.json', { size: 1, testo: JSON.stringify({ prodotto: 'P', daZero: true, layout: 'Parlato', file: [{ chi: 'Parlato - DIRETTO.mp4', file: '05 · Archivio/P/Parlato/DIRETTO.mp4', size: 9 }] }) });
  const e = ordinaArchivio({ rclone, R: 'gdrive', dir: '01', nome: 'Nuovo', analisi: { sorgenti: [] }, log: () => {} });
  assert.ok(d.has('05 · Archivio/P/Parlato/DIRETTO.mp4'), 'il file resta dov\'è');
  assert.equal(e.parlato, 0);
});

test('ordinaArchivio: un file che l\'Archivista ha tipizzato «parlato» resta parlato anche se il Regista l\'ha usato come B-roll (Anker, Fangxiang)', () => {
  const { d, rclone } = driveFinto({ '05 · Archivio/P/C1437.MP4': { size: 9 }, '05 · Archivio/P/C1438.MP4': { size: 8 }, '01/Nuovo/C1437.MP4': { size: 9, link: 'x' } });
  d.set('01/Nuovo/_regista/archivio.json', { size: 1, testo: JSON.stringify({ prodotto: 'P', file: [
    { chi: 'C1437.MP4', file: '05 · Archivio/P/C1437.MP4', size: 9, tipo: 'parlato' }, { chi: 'C1438.MP4', file: '05 · Archivio/P/C1438.MP4', size: 8, tipo: 'broll' }] }) });
  // il Regista ha visto tutti e due come B-roll (nessuna voce agganciata)
  const analisi = { sorgenti: [{ tipo: 'video', originale: '/x/C1437.MP4' }, { tipo: 'video', originale: '/x/C1438.MP4' }] };
  const e = ordinaArchivio({ rclone, R: 'gdrive', dir: '01', nome: 'Nuovo', analisi, log: () => {} });
  assert.ok(d.has('05 · Archivio/P/C1437.MP4'), 'parlato: resta al primo livello');
  assert.ok(d.has('05 · Archivio/P/B-roll/C1438.MP4'), 'senza hint: B-roll come prima');
  assert.equal(e.broll, 1);
});

test('nomeDaZero: una cartella di 01 che c\'è già non si riusa (tiene i collegamenti vecchi): nome libero sia in 01 che in 02', () => {
  assert.equal(nomeDaZero({ nome: 'Luna Ultra', in01: ['Luna Ultra 2'], in02: ['Luna Ultra'] }), 'Luna Ultra 3');
  assert.equal(nomeDaZero({ nome: 'Luna Ultra', in01: ['luna ultra'], in02: [] }), 'Luna Ultra 2');
  assert.equal(nomeDaZero({ nome: 'Nuovo', in01: ['Altro'], in02: ['Vecchio'] }), 'Nuovo');
});

test('limitaBroll: al massimo 30 file e 4 GB, i più recenti, stesso ordine su ogni macchina (Luna Ultra: 209 B-roll)', () => {
  const file = Array.from({ length: 209 }, (_, i) => ({ Name: `b${String(i).padStart(3, '0')}.mp4`, Size: 100e6, ModTime: new Date(Date.UTC(2026, 9, 1) + i * 3600_000).toISOString() }));
  const l = limitaBroll(file);
  assert.equal(l.length, 30);
  assert.equal(l[0].Name, 'b208.mp4', 'il più recente per primo');
  assert.deepEqual(limitaBroll([...file].reverse()).map((f) => f.Name), l.map((f) => f.Name), 'non dipende dall\'ordine dell\'elenco');
  // il tetto in byte: file da 1 GB → 4
  assert.equal(limitaBroll(file.map((f) => ({ ...f, Size: 1e9 }))).length, 4);
  assert.equal(limitaBroll(file.slice(0, 5)).length, 5, 'pochi file: tutti');
});

// ---------- registro che non si legge (28/12): prima valeva «vuoto» e a fine montaggio si riscriveva col solo file nuovo ----------
const REG = '05 · Archivio/P/_archivio.json';
const conRegistro = (lettura) => {
  const f = driveFinto({ '01 · Da editare/P/VOCE.mp4': { size: 5 }, '01 · Da editare/P/B1.mp4': { size: 6 }, '05 · Archivio/P/VECCHIO.mp4': { size: 9 }, [REG]: { size: 60, testo: JSON.stringify({ 'VECCHIO.mp4': { video: 'P vecchio' } }) } });
  const scritture = [];
  const rclone = (cmd, ...a) => {
    if (cmd === 'copyto' && a[1].endsWith('_archivio.json')) scritture.push(a[1]);
    if (cmd === 'cat' && a[0].endsWith('_archivio.json') && lettura !== undefined) { if (lettura instanceof Error) throw lettura; return lettura; }
    return f.rclone(cmd, ...a);
  };
  return { d: f.d, rclone, scritture };
};
const TIMEOUT = Object.assign(new Error('rclone terminato con codice 1: dial tcp: i/o timeout'), { exitCode: 1 });
const ASSENTE = Object.assign(new Error('rclone terminato con codice 3'), { exitCode: 3 });

test('fine montaggio: registro non letto (rete, JSON rotto, 0 byte) = i file si spostano ma il registro non si riscrive', () => {
  for (const guasto of [TIMEOUT, '{"VECCH', '']) {
    const { d, rclone, scritture } = conRegistro(guasto);
    const righe = [];
    const e = archiviaOriginali({ rclone, R: 'gdrive', dir: '01 · Da editare', nome: 'P', analisi, isMedia, log: (t) => righe.push(t) });
    assert.equal(e.registroNonSalvato, true);
    assert.deepEqual([e.parlato, e.broll], [1, 1]);
    assert.deepEqual(scritture, []);
    assert.equal(JSON.parse(d.get(REG).testo)['VECCHIO.mp4'].video, 'P vecchio');
    assert.match(righe[0], /registro NON aggiornato/);
  }
});

test('fine montaggio: registro assente = nuovo; letto = si aggiunge', () => {
  const a = conRegistro(ASSENTE);
  assert.equal(archiviaOriginali({ rclone: a.rclone, R: 'gdrive', dir: '01 · Da editare', nome: 'P', analisi, isMedia }).registroNonSalvato, undefined);
  assert.deepEqual(Object.keys(JSON.parse(a.d.get(REG).testo)), ['VOCE.mp4']);
  const b = conRegistro();
  archiviaOriginali({ rclone: b.rclone, R: 'gdrive', dir: '01 · Da editare', nome: 'P', analisi, isMedia });
  assert.deepEqual(Object.keys(JSON.parse(b.d.get(REG).testo)), ['VECCHIO.mp4', 'VOCE.mp4']);
});

test('«Manda il resto»: registro non letto = file su Drive, registro: false e niente riscrittura', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resto-'));
  fs.writeFileSync(path.join(dir, 'ALTRO.mp4'), 'x');
  const { d, rclone, scritture } = conRegistro(TIMEOUT);
  assert.deepEqual(aggiungiAlParlato({ rclone, R: 'gdrive', prodotto: 'P', video: 'P', dir, file: ['ALTRO.mp4'] }), { usati: ['ALTRO.mp4'], registro: false });
  assert.ok(d.has('05 · Archivio/P/ALTRO.mp4'));
  assert.deepEqual(scritture, []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('lancio da 05: registro non letto = si ferma con un motivo chiaro, senza collegamenti; da zero va lo stesso', () => {
  const opz = { R: 'gdrive', sorgente: 'P', dir: '01 · Da editare', nome: 'P nuovo', isMedia, scrivi: () => {}, opzRegistro: { attesaMs: 0 } };
  for (const [guasto, motivo] of [[TIMEOUT, /Drive non risponde/], ['{"VECCH', /rovinato/]]) {
    const { d, rclone } = conRegistro(guasto);
    assert.throws(() => collegaDaArchivio({ rclone, ...opz }), (e) => /^non riesco a leggere il registro/.test(e.message) && motivo.test(e.message) && !/VECCH/.test(e.message));
    assert.ok(![...d.keys()].some((k) => k.startsWith('01 · Da editare/P nuovo')));
    assert.equal(collegaDaArchivio({ rclone, ...opz, daZero: true }), 1);
  }
  assert.equal(collegaDaArchivio({ rclone: conRegistro(ASSENTE).rclone, ...opz }), 1);
});
