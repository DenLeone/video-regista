// Progetto DaVinci e percorsi di Drive visti dal PC (28/12). Solo nomi e ID inventati.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { verificaCatalogo } from '../pc/verifica-catalogo.mjs';
import { progettoDaVinci } from './davinci.mjs';
import { percorsoAssets, percorsoPc, postoSuDrive, urlFile } from './percorsi-drive.mjs';

const BASE = 'G:\\Il mio Drive\\';
const archivio = [
  { Path: 'voce.mp4', ID: 'id-voce' }, { Path: 'B-roll/dettaglio #1.mp4', ID: 'id-dett' },
  { Path: 'B-roll/doppio.mp4', ID: 'id-a' }, { Path: 'doppio.mp4', ID: 'id-b' },
];
const dove = { cartella: '02 · Fatti/Prova 2', prodotto: 'Prova', archivio };

test('il file vero, mai il collegamento di 02: per ID, poi per nome se è uno solo', () => {
  const p = (v) => postoSuDrive(v, dove);
  assert.deepEqual(p({ originale: '/mnt/x/altro nome.mp4', driveId: 'id-voce' }), { percorso: '05 · Archivio/Prova/voce.mp4', sicuro: true });
  assert.equal(p({ originale: '/mnt/x/BR_dettaglio #1.mp4' }).percorso, '05 · Archivio/Prova/B-roll/dettaglio #1.mp4');
  assert.equal(p({ originale: 'BR_doppio.mp4' }).percorso, '05 · Archivio/Prova/B-roll/doppio.mp4');
  assert.deepEqual(p({ originale: 'doppio.mp4' }), { percorso: '02 · Fatti/Prova 2/doppio.mp4', sicuro: false }, 'due omonimi: non si indovina');
  assert.equal(p({ stock: true, idStock: 'lib-16-9/tech_x.mp4', originale: '/tmp/stock1.mp4' }).percorso, '12 · Risorse/Assets/Sfondi e B-roll/16-9/tech_x.mp4');
  assert.equal(p({ libreria: true, originale: 'Assets/Loghi/x.png' }).percorso, '12 · Risorse/Assets/Loghi/x.png');
  assert.equal(p({ stock: true, idStock: 'pexels-1' }), null);
});

test('percorsi del PC: «/» o «\\», caratteri vietati su Windows, indirizzi file:/// validi', () => {
  assert.equal(percorsoPc(percorsoAssets('Sfondi e B-roll\\9-16\\x.mp4'), BASE), 'G:/Il mio Drive/12 · Risorse/Assets/Sfondi e B-roll/9-16/x.mp4');
  assert.equal(percorsoPc('a/che cosa? 1:2.mp4', 'G:/'), 'G:/a/che cosa_ 1_2.mp4');
  const u = urlFile('05 · Archivio/Prova/100% #1 & più.mp4', BASE);
  assert.match(u, /^file:\/\/\/G:\/Il%20mio%20Drive\//);
  assert.equal(decodeURIComponent(new URL(u).pathname), '/G:/Il mio Drive/05 · Archivio/Prova/100% #1 & più.mp4');
});

const sorgenti = [
  { id: 'cam1', originale: '/mnt/x/voce.mp4', driveId: 'id-voce', durata: 60, tipo: 'video', haAudio: true },
  { id: 'br1', originale: '/mnt/x/BR_dettaglio #1.mp4', driveId: 'id-dett', durata: 10, tipo: 'video', haAudio: true },
  { id: 'stock1', originale: '/tmp/stock1.mp4', stock: true, idStock: 'lib-9-16/tech_x.mp4', durata: 8, tipo: 'video', haAudio: false },
  { id: 'stock2', originale: '/tmp/stock2.mp4', stock: true, idStock: 'lib-foto/f.jpg', foto: { file: 'img_stock2.jpg' }, durata: 6, tipo: 'video', haAudio: false },
  { id: 'stock3', originale: '/tmp/stock3.mp4', stock: true, idStock: 'pixabay-1', durata: 6, tipo: 'video', haAudio: false },
];
const clip = (sorgente, dur, altro = {}) => ({ file: 'seg.mp4', sorgente, daSorgente: 2, start: 0, end: dur, ...altro });
const fai = (clips, altro = {}) => progettoDaVinci({ piano: { fps: 30, clips }, sorgenti, nome: 'Prova & 2', finale: 'Prova FINALE.mp4', base: BASE, ...dove, ...altro });

test('libreria nella timeline (video, foto, inserto), repertorio come vuoto, XML ben formato', () => {
  const { xml, avvisi } = fai([clip('cam1', 2, { inserto: { tipo: 'immagine', file: 'img_stock2.jpg' } }), clip('stock1', 1, { muto: true }), clip('stock2', 1), clip('stock3', 1), clip('br1', 2, { rallentata: 2, muto: true })]);
  for (const p of ['Archivio/Prova/voce.mp4', 'B-roll/9-16/tech_x.mp4', 'B-roll/foto/f.jpg', 'Prova/B-roll/dettaglio%20%231.mp4']) assert.ok(xml.replace(/%20(?=B-roll|e%20)/g, ' ').includes(p), p);
  assert.equal((xml.match(/<gap /g) || []).length, 1);
  assert.equal((xml.match(/foto\/f\.jpg/g) || []).length, 1, 'inserto e clip: lo stesso file una volta sola');
  assert.match(xml, /<video ref="a\d+" lane="1"/);
  assert.match(xml, /start="120\/30s" duration="60\/30s"[^>]*name="br1">\s*<timeMap>.*time="600\/30s" value="300\/30s"/);
  assert.ok(!/undefined|NaN|\/tmp\/|\/mnt\//.test(xml));
  assert.equal(avvisi.length, 1);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dv-')), 'x.fcpxml');
  fs.writeFileSync(f, xml);
  execFileSync('python3', ['-c', 'import sys,xml.dom.minidom as m; m.parse(sys.argv[1])', f]);
});

test('i fotogrammi non slittano dopo tanti tagli e il formato è quello del video', () => {
  const { xml } = fai(Array.from({ length: 40 }, () => clip('cam1', 1.516)), { dimensioni: { width: 1920, height: 1080 } });
  assert.match(xml, /width="1920" height="1080"/);
  assert.match(xml, new RegExp(`<sequence format="r1" duration="${Math.round(40 * 1.516 * 30)}/30s"`));
  const pezzi = [...xml.matchAll(/<asset-clip ref="a1" offset="(\d+)\/30s"[^>]*duration="(\d+)\/30s"/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.equal(pezzi.length, 40);
  pezzi.slice(1).forEach(([o], i) => assert.equal(o, pezzi[i][0] + pezzi[i][1], 'senza buchi'));
});

test('verifica-catalogo: file presenti, mancanti, collegamenti, pesi diversi, nomi uguali per Windows', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-'));
  const scrivi = (p, testo) => { const f = percorsoPc(p, base); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, testo); };
  const media = {}; let n = 0;
  const scheda = (percorso, byte) => { n++; media[String(n).padStart(32, '0')] = { tipo: 'video', fileId: `finto-${n}`, percorso, byte }; };
  scheda('Sfondi e B-roll/9-16/a?.mp4', 3); scrivi(percorsoAssets('Sfondi e B-roll/9-16/a?.mp4'), 'abc');
  scheda('Sfondi e B-roll/9-16/manca.mp4', 3);
  scheda('Sfondi e B-roll/9-16/link.mp4', 3); scrivi(`${percorsoAssets('Sfondi e B-roll/9-16/link.mp4')}.lnk`, 'x');
  scheda('Sfondi e B-roll/9-16/peso.mp4', 9); scrivi(percorsoAssets('Sfondi e B-roll/9-16/peso.mp4'), 'abc');
  scheda('Sfondi e B-roll/9-16/PESO.mp4', 9);
  const catalogo = { schemaVersion: 1, aggiornato: '2026-12-28T10:00:00Z', media };
  const e = verificaCatalogo(catalogo, { base });
  assert.deepEqual([e.schede, e.trovati, e.schema.length], [5, 1, 0]);
  assert.deepEqual(e.problemi.map((x) => x.motivo.split(' ')[0]), ['non', 'è', 'peso', 'su']);
  assert.ok(verificaCatalogo({ ...catalogo, schemaVersion: 2 }, { base }).schema.length);
});
