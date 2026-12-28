// Catalogo media (28/12): schema, file d'uso e import delle vecchie descrizioni B-roll. Solo dati inventati, Drive finto.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CATALOGO_MEDIA, CatalogoSchema, errori, normalizzaPercorso, percorsoUso, SchedaSchema, UsoSchema } from './catalogo-media.mjs';
import { importaBroll } from './importa-broll.mjs';

const md5 = (c) => c.repeat(32), ORA = '2026-12-28T12:00:00.000Z', PRIMA = '2026-12-23T18:00:00.000Z';
const analisi = { motore: 'gemini', prompt: 'broll-1', data: PRIMA };
const scheda = (piu = {}) => ({ tipo: 'immagine', fileId: 'id-a', percorso: 'Foto stock/faro.jpg', byte: 1000, mostra: 'un faro sulla scogliera', oggetti: ['faro'], analisi, ...piu });
const completa = scheda({
  tipo: 'video', percorso: 'Sfondi e B-roll/9-16/faro.mp4', w: 1080, h: 1920, orientamento: 'verticale', volti: 0, testo: false, concetti: ['guida'], metafore: ['speranza'], mood: 'calmo',
  luce: 'tramonto', evita: ['prezzi'], crop916: { fuoco: [0.5, 0.4], voto: 8, modo: 'pieno' }, voto: 7,
  video: { durata: 8.2, fps: 30, movimento: 'panoramica lenta', audio: 'muta', segmenti: [{ da: 0, a: 4, mostra: 'il faro da lontano', voto: 7 }] },
  analisi: { ...analisi, modello: 'un-modello' }, manuale: { mostra: 'il faro del porto', metafore: ['meta'] },
});
const catalogo = (media) => ({ schemaVersion: 1, aggiornato: ORA, media });

test('scheda: completa e minima passano; un campo sconosciuto o fuori misura no', () => {
  assert.deepEqual(errori(SchedaSchema, completa), []);
  assert.deepEqual(errori(SchedaSchema, { tipo: 'video', fileId: 'x', percorso: 'a.mp4', byte: 1 }), [], 'solo l\'identità: il resto non si sa ancora');
  for (const [piu, dove] of [[{ colore: 'blu' }, 'file'], [{ voto: 11 }, 'voto'], [{ byte: 0 }, 'byte'], [{ oggetti: ['Faro'] }, 'oggetti.0'], [{ oggetti: ['faro', 'faro'] }, 'oggetti'],
    [{ crop916: { fuoco: [1.2, 0] } }, 'crop916.fuoco.0'], [{ crop916: { modo: 'fascia' } }, 'crop916.modo'], [{ manuale: { percorso: 'x.jpg' } }, 'manuale']]) {
    const e = errori(SchedaSchema, scheda(piu));
    assert.equal(e.length, 1, JSON.stringify(piu)); assert.ok(e[0].startsWith(`${dove}: `), e[0]);
  }
});
test('scheda: le cose che si contraddicono non passano', () => {
  const uno = (piu, dove) => assert.deepEqual(errori(SchedaSchema, scheda(piu)).map((x) => x.split(':')[0]), [dove], JSON.stringify(piu));
  uno({ video: { durata: 3 } }, 'video'); // un'immagine non dura
  uno({ w: 1080 }, 'w');
  uno({ w: 1080, h: 1920, orientamento: 'orizzontale' }, 'orientamento');
  uno({ analisi: undefined }, 'analisi');
  uno({ metafore: ['faro'] }, 'metafore'); // letterale o simbolo, mai tutti e due
  uno({ manuale: { metafore: ['faro'] } }, 'metafore'); // anche se la parola la aggiunge Denis
  assert.deepEqual(errori(SchedaSchema, scheda({ metafore: ['faro'], manuale: { oggetti: ['torre'] } })), [], 'conta la versione corretta da Denis');
  for (const g of [{ da: 3, a: 3 }, { da: 2, a: 9 }]) assert.deepEqual(errori(SchedaSchema, scheda({ tipo: 'video', video: { durata: 5, segmenti: [{ ...g, mostra: 'x' }] } })), ['video.segmenti.0: tempi impossibili']);
});
test('percorsi: sempre relativi ad Assets e con «/», il nome resta com\'è su Drive', () => {
  assert.equal(normalizzaPercorso('Sfondi e B-roll\\9-16\\hook_a.mp4'), 'Sfondi e B-roll/9-16/hook_a.mp4');
  assert.equal(normalizzaPercorso('./Foto stock//Perche\u0301.JPG'), 'Foto stock/Perche\u0301.JPG', 'accenti e maiuscole non si toccano: se no il file non si trova più');
  for (const p of ['', 'a\\b.jpg', '/a.jpg', 'a//b.jpg', './a.jpg', 'a/../b.jpg', 'C:/Assets/a.jpg']) assert.equal(errori(SchedaSchema, scheda({ percorso: p })).length, 1, p);
});
test('catalogo: versione, chiave MD5, un file = una scheda; nei messaggi mai nomi o valori', () => {
  assert.deepEqual(errori(CatalogoSchema, catalogo({ [md5('a')]: completa, [md5('b')]: scheda({ fileId: 'id-b' }) })), []);
  assert.match(errori(CatalogoSchema, { ...catalogo({}), schemaVersion: 2 })[0], /^schemaVersion: /);
  assert.match(errori(CatalogoSchema, { ...catalogo({}), aggiornato: 'ieri' })[0], /^aggiornato: /);
  assert.deepEqual(errori(CatalogoSchema, catalogo({ [md5('a')]: scheda(), [md5('b')]: scheda() })).map((x) => x.split(':')[0]), ['media.bbbbbbbb.percorso', 'media.bbbbbbbb.fileId']);
  const e = [...errori(CatalogoSchema, catalogo({ 'Foto/segreta.jpg': scheda() })), ...errori(CatalogoSchema, catalogo({ [md5('a')]: scheda({ percorso: '/Foto/segreta.jpg', tipo: 'segreta' }) }))];
  assert.ok(e.length >= 3); assert.doesNotMatch(e.join('\n'), /segreta/);
});
test('uso: un file per montaggio, col giorno e il giro nel nome', () => {
  const uso = (giro, piu = {}) => ({ schemaVersion: 1, giro, data: ORA, video: 'Un video', media: [{ md5: md5('a'), da: 3, a: 5.5 }], ...piu });
  assert.deepEqual(errori(UsoSchema, uso('123-1')), []);
  assert.equal(percorsoUso(uso('123-1')), '00 · Preparazione/_media-usi/2026-12-28-123-1.json');
  assert.notEqual(percorsoUso(uso('123-1')), percorsoUso(uso('124-1')), 'due montaggi insieme: due file');
  assert.equal(errori(UsoSchema, uso('../x')).length, 1); assert.equal(errori(UsoSchema, uso('1', { media: [] })).length, 1);
});

// le vecchie descrizioni e l'elenco di Drive (rclone lsjson --hash), inventati
const vecchia = (id, piu = {}) => ({ id, byte: 1000, durata: 6.4, mostra: 'una barca nel porto', temi: ['Barca', 'porto ', 'barca'], voto: 7, scritte: false, ...piu });
const suDrive = (ID, Path, c, piu = {}) => ({ ID, Path, Name: Path.split('/').pop(), Size: 1000, Hashes: c ? { md5: md5(c) } : {}, ...piu });
const VECCHIO = {
  '9-16/barca.mp4': vecchia('1'), 'Foto/molo.jpg': vecchia('2', { durata: 0, scritte: true }), 'Foto/z-copia.jpg': vecchia('3', { durata: 0 }), '9-16/sparita.mp4': vecchia('4'),
  '9-16/rifatta.mp4': vecchia('5'), '9-16/strana.mp4': vecchia('6'), '9-16/vuota.mp4': vecchia('7', { mostra: ' ' }),
};
const FILE = [suDrive('1\tcollegamento', '16-9/barca nuova.mp4', 'a'), suDrive('2', 'Foto/molo.jpg', 'b'), suDrive('3', 'Foto/z-copia.jpg', 'b'), suDrive('5', '9-16/rifatta.mp4', 'c', { Size: 2222 }),
  suDrive('6', '9-16/strana.mp4', null), suDrive('7', '9-16/vuota.mp4', 'd'), suDrive('8', '9-16/mai-descritta.mp4', 'e')];
VECCHIO['9-16/barca.mp4'].id = '1\tcollegamento';
const importa = (catalogo) => importaBroll({ vecchio: VECCHIO, file: FILE, catalogo, descrittoIl: PRIMA, adesso: ORA });

test('import: ogni descrizione va sul file giusto; quelle che non tornano restano fuori e si contano', () => {
  const { catalogo: c, conti } = importa();
  assert.deepEqual(errori(CatalogoSchema, c), []);
  assert.deepEqual(conti, { descrizioni: 7, nuove: 2, giaPresenti: 0, copie: 1, spariti: 1, cambiati: 1, senzaMd5: 1, vuote: 1 });
  assert.deepEqual(c.media[md5('a')], { // rinominata e spostata: percorso di oggi, descrizione di allora
    tipo: 'video', fileId: '1', percorso: 'Sfondi e B-roll/16-9/barca nuova.mp4', byte: 1000, mostra: 'una barca nel porto', oggetti: ['barca', 'porto'], testo: false,
    crop916: { voto: 7 }, video: { durata: 6.4 }, analisi });
  const foto = c.media[md5('b')];
  assert.deepEqual([foto.tipo, foto.percorso, foto.testo, foto.video, foto.metafore, foto.voto], ['immagine', 'Sfondi e B-roll/Foto/molo.jpg', true, undefined, undefined, undefined]);
});
test('import rilanciato: le schede che ci sono (anche corrette da Denis) non si toccano', () => {
  const prima = importa().catalogo;
  Object.assign(prima.media[md5('a')], { concetti: ['viaggio'], manuale: { mostra: 'la mia barca' } });
  const { catalogo: c, conti } = importa(prima);
  assert.deepEqual(c.media, prima.media); assert.equal(conti.nuove, 0); assert.equal(conti.giaPresenti, 3);
});

// lo script vero, con un rclone finto nel PATH: una cartella fa da Drive
const QUI = path.dirname(fileURLToPath(import.meta.url));
function driveFinto(preparazione) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalogo-')), drive = path.join(dir, 'drive'), P = path.join(drive, path.dirname(CATALOGO_MEDIA));
  fs.mkdirSync(P, { recursive: true });
  for (const [n, t] of Object.entries(preparazione)) fs.writeFileSync(path.join(P, n), typeof t === 'string' ? t : JSON.stringify(t));
  fs.writeFileSync(path.join(dir, 'rclone'), `#!${process.execPath}
const fs = require('fs'), path = require('path'), a = process.argv.slice(2), dove = a.find((x) => x.startsWith('gdrive:'));
const p = path.join(${JSON.stringify(drive)}, dove.slice(7));
fs.appendFileSync(${JSON.stringify(path.join(dir, 'comandi'))}, a[0] + '\\n');
if (process.env.DRIVE_GIU === a[0]) { console.error('Barca segreta: errore 500'); process.exit(1); }
if (a[0] === 'cat') process.stdout.write(fs.readFileSync(p));
else if (a[0] === 'rcat') fs.writeFileSync(p, fs.readFileSync(0));
else if (a.includes('--hash')) process.stdout.write(${JSON.stringify(JSON.stringify(FILE))});
else process.stdout.write(JSON.stringify(fs.readdirSync(p).map((Name) => ({ Name, ModTime: '${PRIMA}' }))));
`, { mode: 0o755 });
  return {
    file: path.join(P, 'catalogo-media.json'), comandi: () => fs.readFileSync(path.join(dir, 'comandi'), 'utf8').trim().split('\n'),
    lancia: (args = [], env = {}) => {
      try { return { uscita: 0, log: execFileSync(process.execPath, [path.join(QUI, 'importa-broll.mjs'), ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env, PATH: `${dir}${path.delimiter}${process.env.PATH}` } }) }; }
      catch (e) { return { uscita: e.status, log: `${e.stdout}${e.stderr}` }; }
    },
  };
}
const riservati = /barca|molo|porto|9-16|\.mp4|\.jpg/i;

test('giro: la prova non scrive niente; con --scrivi salva e rilegge; la seconda volta non riscrive. Nel log solo numeri', () => {
  const d = driveFinto({ '_broll-catalogo.json': VECCHIO });
  const prova = d.lancia();
  assert.equal(prova.uscita, 0, prova.log); assert.match(prova.log, /descrizioni 7, nuove 2,.*prova, non salvato/); assert.equal(fs.existsSync(d.file), false);
  assert.ok(!d.comandi().includes('rcat'));
  const vero = d.lancia(['--scrivi']);
  assert.equal(vero.uscita, 0, vero.log); assert.match(vero.log, /salvato e riletto/);
  const salvato = fs.readFileSync(d.file, 'utf8');
  assert.deepEqual(errori(CatalogoSchema, JSON.parse(salvato)), []);
  assert.match(d.lancia(['--scrivi']).log, /nuove 0, giaPresenti 3.*niente di nuovo da salvare/); assert.equal(fs.readFileSync(d.file, 'utf8'), salvato);
  assert.doesNotMatch(prova.log + vero.log, riservati);
});
test('giro: catalogo illeggibile, non valido o Drive giù → si ferma e non sovrascrive', () => {
  for (const [rotto, env, motivo] of [['{ "barca', {}, /non è un JSON/], [{ ...catalogo({}), schemaVersion: 2 }, {}, /non è valido, non lo tocco/], [catalogo({}), { DRIVE_GIU: 'cat' }, /Drive non risponde/]]) {
    const d = driveFinto({ '_broll-catalogo.json': VECCHIO, 'catalogo-media.json': rotto }), prima = fs.readFileSync(d.file, 'utf8');
    const r = d.lancia(['--scrivi'], env);
    assert.equal(r.uscita, 1); assert.match(r.log, motivo); assert.doesNotMatch(r.log, riservati); assert.equal(fs.readFileSync(d.file, 'utf8'), prima);
  }
  assert.match(driveFinto({}).lancia().log, /non ci sono su Drive/);
});
