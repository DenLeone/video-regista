// 🧾 Contratto video-regista ↔ Den: stessi file, stessi casi, stesse risposte nei due repo. Un file cambiato da una parte sola fa cadere il test.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';
import { eProduzione, erroriUscita, eVideo, nuovaProduzione, produzioneDelGiro, usciteDi, videoDaFile, videoId, visibilitaDi } from './produzione.mjs';

const leggi = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8').replaceAll('\r\n', '\n'), caso = JSON.parse(leggi('../contratti/produzione-v1.json'));
// le stesse due righe nel test dell'altro repo: chi cambia il contratto lo cambia di qua e di là
export const IMPRONTE = { 'produzione.mjs': '5c85cdebac731082', 'produzione-v1.json': '9a86e09260649854' };

test('contratto: modulo e casi sono le copie approvate nei due repo', () => {
  const di = (t) => crypto.createHash('sha256').update(t).digest('hex').slice(0, 16);
  assert.deepEqual({ 'produzione.mjs': di(leggi('./produzione.mjs')), 'produzione-v1.json': di(leggi('../contratti/produzione-v1.json')) }, IMPRONTE);
});
test('contratto: gli stessi casi danno gli stessi ID', async () => {
  for (const [variante, id] of Object.entries(caso.video)) assert.equal(await videoId(caso.ordine.produzione_id, variante), id);
  assert.equal(await produzioneDelGiro({ RICHIESTA_CODICE: caso.derivati.richiesta.codice }), caso.derivati.richiesta.produzione_id);
  assert.equal(await videoDaFile(caso.derivati.file.fileId), caso.derivati.file.video_id);
  assert.deepEqual(usciteDi(caso.registro), caso.uscite);
  assert.equal(caso.uscite.length, 4);
});
test('ID: unici, uguali su ogni macchina dello stesso giro, mai un nome dentro', async () => {
  const tanti = new Set(Array.from({ length: 500 }, () => nuovaProduzione()));
  assert.equal(tanti.size, 500);
  assert.ok([...tanti].every(eProduzione));
  const env = { GITHUB_REPOSITORY: 'finto/repo', GITHUB_RUN_ID: '42' };
  assert.equal(await produzioneDelGiro(env), await produzioneDelGiro({ ...env, PEZZO: '3/8' }));
  assert.notEqual(await produzioneDelGiro(env), await produzioneDelGiro({ ...env, GITHUB_RUN_ID: '43' }));
  assert.equal(await produzioneDelGiro({ ...env, PRODUZIONE_ID: caso.ordine.produzione_id }), caso.ordine.produzione_id);
  assert.notEqual(await produzioneDelGiro({ PRODUZIONE_ID: 'Lampada Finta' }), 'Lampada Finta', 'un nome non passa per ID');
  await assert.rejects(videoId('Lampada Finta'), /non valido/);
  assert.equal(eVideo('vid_LampadaFinta'), false);
});
test('visibilità: prova, tutti, bozza; niente se non è uscito', () => {
  assert.equal(visibilitaDi('instagram', { ok: true, prova: true }), 'trial');
  assert.equal(visibilitaDi('instagram-B', { ok: true, prova: true }), 'trial');
  assert.equal(visibilitaDi('instagram', { ok: true, prova: false }), 'followers');
  assert.equal(visibilitaDi('youtube', { ok: true, privato: true }), 'bozza');
  assert.equal(visibilitaDi('tiktok', { ok: true, bozza: true }), 'bozza');
  assert.equal(visibilitaDi('tiktok', { ok: true, diretto: true }), 'followers');
  assert.equal(visibilitaDi('instagram', { ok: false }), null);
});
test('uscita: un campo in più, un ID rotto o una visibilità inventata si rifiutano', () => {
  const u = caso.uscite[0];
  assert.deepEqual(erroriUscita(u), []);
  assert.deepEqual(erroriUscita({ ...u, nome: 'Lampada Finta' }), ['campo in più: nome']);
  assert.deepEqual(erroriUscita({ ...u, video_id: 'x', visibilita: 'tutti' }), ['video_id', 'visibilita']);
});
