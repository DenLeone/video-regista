// consegna.json (28/12): solo dati inventati.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ConsegnaSchema, consegna, costiDaTelemetria, formatoDi } from './consegna.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'consegna-'));
const telemetria = (x) => { const f = path.join(dir, `t${Math.random()}.json`); fs.writeFileSync(f, typeof x === 'string' ? x : JSON.stringify(x)); return f; };
const piano = {
  fps: 30,
  clips: [
    { sorgente: 'cam1', start: 0, end: 2, audio: { file: 'mic1.voce.wav', start: 0 } },
    { sorgente: 'cam1', start: 0.1, end: 3.1, audio: { file: 'mic1.voce.wav', start: 2 }, inserto: { tipo: 'immagine', file: 'img_foto.jpg' } },
    { sorgente: 'stock1', start: 0, end: 2 },
    { sorgente: 'cam1', start: 0, end: 2, inserto: { tipo: 'immagine', file: 'img_stock2.jpg' } },
    { sorgente: 'stock3', start: 0, end: 1.04 },
  ],
  icone: [{ file: 'img_logo.png', at: 1, dur: 1 }, { file: 'img_logo.png', at: 6, dur: 1 }],
  documenti: [{ file: 'img_doc.jpg', at: 7.5, dur: 2 }],
  musica: { nome: 'neutro_finto.mp3', libreria: true, driveId: 'id-musica' },
};
const analisi = {
  sorgenti: [
    { id: 'cam1', originale: '/mnt/x/voce.mp4', driveId: 'id-cam' }, { id: 'mic1', originale: '/mnt/x/mic.wav', tipo: 'audio' },
    { id: 'stock1', originale: '/tmp/stock1.mp4', stock: true, idStock: 'lib-9-16/tech_x.mp4', crediti: null },
    { id: 'stock2', originale: '/tmp/stock2.mp4', stock: true, idStock: 'lib-foto/f.jpg', foto: { file: 'img_stock2.jpg' } },
    { id: 'stock3', originale: '/tmp/stock3.mp4', stock: true, idStock: 'pixabay-1', crediti: 'Autore Finto (https://example.com)' },
  ],
  immagini: [{ id: 'foto', file: 'img_foto.jpg', originale: 'foto.jpg' }, { id: 'doc', file: 'img_doc.jpg', originale: 'doc.jpg' }, { id: 'logo', file: 'img_logo.png', originale: 'Assets/Loghi/Finto.png', libreria: true }],
};
const fai = (altro = {}) => consegna({ produzione_id: `prd_${'a'.repeat(32)}`, video_id: `vid_${'b'.repeat(32)}`, giro: '123', video: 'Prova', cartella: '02 · Fatti/Prova', finale: { nome: 'Prova - FINALE.mp4', byte: 10, fileId: 'id-finale' }, stile: 'blackden-v1',
  info: { durata: 10.04, w: 1080, h: 1920 }, telemetria: path.join(dir, 'manca.json'), piano, analisi, prodotto: 'Prova', archivio: [{ Path: 'voce.mp4', ID: 'id-cam' }], ...altro });

test('asset usati: ruolo, percorso vero e secondi; un file una volta sola', () => {
  const c = fai(), per = (r) => c.asset.filter((a) => a.ruolo === r);
  assert.deepEqual(per('girato'), [{ ruolo: 'girato', percorso: '05 · Archivio/Prova/voce.mp4', fileId: 'id-cam', momenti: [[0, 5], [7, 9]] }]);
  assert.deepEqual(per('voce')[0].momenti, [[0, 5]]);
  assert.deepEqual(per('libreria').map((a) => [a.percorso.split('/').slice(-2).join('/'), a.momenti]), [['9-16/tech_x.mp4', [[5, 7]]], ['foto/f.jpg', [[7, 9]]]]);
  assert.deepEqual(per('repertorio')[0], { ruolo: 'repertorio', percorso: null, crediti: 'Autore Finto (https://example.com)', momenti: [[9, 10.04]] });
  assert.deepEqual(per('logo')[0], { ruolo: 'logo', percorso: '12 · Risorse/Assets/Loghi/Finto.png', momenti: [[1, 2], [6, 7]] });
  assert.equal(per('musica')[0].percorso, '12 · Risorse/Assets/Suoni/Musica/neutro_finto.mp3');
  assert.deepEqual([c.formato, c.durata, c.finale.link], ['9:16', 10.04, 'https://drive.google.com/file/d/id-finale/view']);
  assert.ok(!/\/tmp\/|\/mnt\/|undefined/.test(JSON.stringify(c)));
});

test('quello che la QA ha tolto non è tra gli asset; quello corretto resta', () => {
  const q = (tipo, at, azione) => ({ tipo, at, motivo: 'prova', azione });
  const c = fai({ correzioni: [q('logo', 6, 'tolto'), q('foto', 2, 'tolta'), q('documento', 7.5, 'a tutto schermo')] });
  assert.deepEqual(c.asset.find((a) => a.ruolo === 'logo').momenti, [[1, 2]]);
  assert.equal(c.asset.some((a) => a.ruolo === 'foto'), false);
  assert.equal(c.asset.some((a) => a.ruolo === 'documento'), true);
  assert.equal(c.correzioni.length, 3);
});

test('costi dalla telemetria; se manca, è rotta o è di un\'altra versione la consegna resta valida', () => {
  const costo = { totaleUsd: 0.0123, stimato: true, valuta: 'USD', perFase: { regia: 0.01, didascalie: 0.0023 } };
  assert.deepEqual(fai({ telemetria: telemetria({ schemaVersion: 1, costo }) }).costi, { totaleUsd: 0.0123, stimato: true, perFase: costo.perFase });
  const vuoti = { totaleUsd: null, stimato: true, perFase: {} };
  for (const t of [path.join(dir, 'manca.json'), telemetria('{rotto'), telemetria({ schemaVersion: 2, costo }), telemetria({ schemaVersion: 1 })]) assert.deepEqual(costiDaTelemetria(t), vuoti);
  assert.deepEqual(fai().costi, vuoti);
});

test('formati e schema chiuso: un campo in più o un percorso di Windows non passano', () => {
  assert.deepEqual([[1080, 1920], [1920, 1080], [1440, 1080]].map(([w, h]) => formatoDi(w, h)), ['9:16', '16:9', '4:3']);
  const c = fai({ finale: { nome: 'x.mp4', byte: 1 }, piano: { clips: piano.clips.slice(0, 1) } });
  assert.equal(c.finale.link, null);
  assert.equal(ConsegnaSchema.safeParse({ ...c, altro: 1 }).success, false);
  for (const x of [undefined, 'Lampada Finta', 'vid_1']) assert.equal(ConsegnaSchema.safeParse({ ...c, video_id: x }).success, false, 'senza un ID vero non è una consegna');
  assert.equal(ConsegnaSchema.safeParse({ ...c, finale: { ...c.finale, percorso: 'G:/Il mio Drive/x.mp4' } }).success, false);
});

test('esiti della QA: null finché il controllo non c\'è stato, altri valori non passano', () => {
  assert.deepEqual(fai().qa, { audio: null, video: null });
  assert.deepEqual(fai({ qa: { audio: 'FAIL', video: 'PASS' } }).qa, { audio: 'FAIL', video: 'PASS' });
  assert.throws(() => fai({ qa: { audio: 'BOH', video: null } }));
});
