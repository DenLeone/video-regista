// 🔊 SFX da ElevenLabs (scripts/sfx-cloud.mjs) con l'API finta: cache su disco, durata 1,5–2,5 s, mai un errore che fermi il montaggio
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { chiaveSfx, durataMusica, durataSfx, generaMusica, generaSfx, trascriviElevenLabs, URL_MUSICA, URL_SFX, URL_STT } from './sfx-cloud.mjs';
import { richiestaMusica, vuoleElevenLabs } from './musica.mjs';

const nuovaCartella = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sfx-'));
const MP3 = Buffer.alloc(2048, 7);
// fetch finto: registra le chiamate e risponde come gli si dice
function finto(risposta = { ok: true, status: 200, corpo: MP3 }) {
  const chiamate = [];
  const f = async (url, opz) => {
    chiamate.push({ url, opz, body: JSON.parse(opz.body) });
    if (risposta instanceof Error) throw risposta;
    return { ok: risposta.ok, status: risposta.status, arrayBuffer: async () => risposta.corpo.buffer.slice(risposta.corpo.byteOffset, risposta.corpo.byteOffset + risposta.corpo.length) };
  };
  return { f, chiamate };
}

test('ElevenLabs: chiamata giusta (endpoint, chiave nell\'header, testo, durata), poi la cache non richiama l\'API', async () => {
  const cartella = nuovaCartella();
  const { f, chiamate } = finto();
  const a = await generaSfx({ prompt: 'subtle low cinematic sub whoosh', durata: 2, cartella, chiave: 'k-finta', fetch: f });
  assert.equal(a.da, 'api');
  assert.equal(chiamate.length, 1);
  assert.equal(chiamate[0].url, URL_SFX);
  assert.equal(chiamate[0].opz.headers['xi-api-key'], 'k-finta');
  assert.deepEqual([chiamate[0].body.text, chiamate[0].body.duration_seconds], ['subtle low cinematic sub whoosh', 2]);
  assert.equal(path.dirname(a.file), cartella);
  assert.deepEqual(fs.readFileSync(a.file), MP3);
  // stesso prompt (maiuscole e spazi a parte) e stessa durata: dalla cache, niente crediti
  const b = await generaSfx({ prompt: '  Subtle low cinematic sub whoosh ', durata: 2, cartella, chiave: 'k-finta', fetch: f });
  assert.deepEqual([b.da, b.file, chiamate.length], ['cache', a.file, 1]);
  // la cache vale anche senza chiave
  assert.equal((await generaSfx({ prompt: 'subtle low cinematic sub whoosh', durata: 2, cartella, chiave: '', fetch: f })).da, 'cache');
  // durata diversa: file diverso
  await generaSfx({ prompt: 'subtle low cinematic sub whoosh', durata: 1.5, cartella, chiave: 'k-finta', fetch: f });
  assert.equal(chiamate.length, 2);
});

test('ElevenLabs: durata sempre tra 1,5 e 2,5 s; chiave della cache stabile', () => {
  assert.deepEqual([durataSfx(0.4), durataSfx(2.1), durataSfx(9), durataSfx(undefined)], [1.5, 2.1, 2.5, 2]);
  assert.equal(chiaveSfx('Tick', 2), chiaveSfx(' tick ', 2));
  assert.notEqual(chiaveSfx('tick', 2), chiaveSfx('tick', 2.5));
});

test('ElevenLabs: senza chiave, con l\'API giù o con audio vuoto → null, mai un errore; niente file a metà', async () => {
  const cartella = nuovaCartella();
  const nessuna = finto();
  assert.equal(await generaSfx({ prompt: 'tick', cartella, chiave: '', fetch: nessuna.f }), null);
  assert.equal(nessuna.chiamate.length, 0, 'senza chiave non si chiama');
  const righe = [];
  for (const r of [{ ok: false, status: 401, corpo: Buffer.alloc(0) }, { ok: false, status: 500, corpo: Buffer.alloc(0) }, { ok: true, status: 200, corpo: Buffer.alloc(10) }, new TypeError('fetch failed')]) {
    assert.equal(await generaSfx({ prompt: 'tick', cartella, chiave: 'k', fetch: finto(r).f, log: (x) => righe.push(x) }), null);
  }
  assert.equal(fs.readdirSync(cartella).length, 0);
  assert.ok(righe.every((x) => !x.includes('tick')), 'nei log mai il prompt (repo pubblico)');
  assert.equal(await generaSfx({ prompt: '   ', cartella, chiave: 'k', fetch: finto().f }), null);
});

test('ElevenLabs Scribe v2 (trascriviElevenLabs): endpoint, xi-api-key, lingua ita e tempi parola { w, s, e }', async () => {
  const dir = nuovaCartella();
  const mp3 = path.join(dir, 'voce.mp3');
  fs.writeFileSync(mp3, MP3);
  assert.equal(await trascriviElevenLabs(mp3, { chiave: '' }), null);
  let seenUrl = '', seenKey = '', seenLang = '', seenModel = '';
  const fakeFetch = async (u, init) => {
    seenUrl = String(u);
    seenKey = init?.headers?.['xi-api-key'] || '';
    seenLang = init?.body?.get('language_code') || '';
    seenModel = init?.body?.get('model_id') || '';
    return {
      ok: true,
      status: 200,
      json: async () => ({
        words: [
          { text: 'Ciao', start: 0.123, end: 0.456, type: 'word' },
          { text: ' ', start: 0.456, end: 0.5, type: 'spacing' },
          { text: 'Denis', start: 0.5, end: 0.912, type: 'word' },
        ],
      }),
    };
  };
  const parole = await trascriviElevenLabs(mp3, { lingua: 'it', chiave: 'sk-stt-1', fetch: fakeFetch });
  assert.equal(seenUrl, URL_STT);
  assert.equal(seenKey, 'sk-stt-1');
  assert.equal(seenLang, 'ita');
  assert.equal(seenModel, 'scribe_v2');
  assert.deepEqual(parole, [
    { w: 'Ciao', s: 0.12, e: 0.46 },
    { w: 'Denis', s: 0.5, e: 0.91 },
  ]);
});

test('Musica ElevenLabs: endpoint v1/music, strumentale, durata in ms, poi la cache non richiama l\'API', async () => {
  const cartella = nuovaCartella();
  const BRANO = Buffer.alloc(8192, 3);
  const { f, chiamate } = finto({ ok: true, status: 200, corpo: BRANO });
  const a = await generaMusica({ prompt: 'warm lo-fi, 85 BPM, no vocals', durata: 47.4, cartella, chiave: 'k-finta', fetch: f });
  assert.equal(a.da, 'api');
  assert.equal(fs.statSync(a.file).size, BRANO.length);
  assert.equal(chiamate[0].url, URL_MUSICA);
  assert.match(URL_MUSICA, /\/v1\/music\?/);
  assert.equal(chiamate[0].opz.headers['xi-api-key'], 'k-finta');
  assert.deepEqual(chiamate[0].body, { prompt: 'warm lo-fi, 85 BPM, no vocals', music_length_ms: 47000, force_instrumental: true });
  const b = await generaMusica({ prompt: 'warm lo-fi, 85 BPM, no vocals', durata: 47.4, cartella, chiave: 'k-finta', fetch: f });
  assert.equal(b.da, 'cache');
  assert.equal(chiamate.length, 1);
});

test('Musica ElevenLabs: durata tra 10 s e 5 min; senza chiave, con errore HTTP o audio vuoto niente file e il motivo', async () => {
  assert.equal(durataMusica(3), 10);
  assert.equal(durataMusica(900), 300);
  const cartella = nuovaCartella();
  assert.deepEqual(await generaMusica({ prompt: 'x', cartella, chiave: '', fetch: finto().f }), { file: null, errore: 'manca ELEVENLABS_API_KEY' });
  assert.deepEqual(await generaMusica({ prompt: 'x', cartella, chiave: 'k', fetch: finto({ ok: false, status: 402, corpo: Buffer.alloc(0) }).f }), { file: null, errore: 'HTTP 402' });
  assert.deepEqual(await generaMusica({ prompt: 'x', cartella, chiave: 'k', fetch: finto({ ok: true, status: 200, corpo: Buffer.alloc(100) }).f }), { file: null, errore: 'audio vuoto' });
  assert.equal((await generaMusica({ prompt: 'x', cartella, chiave: 'k', fetch: finto(new Error('rete')).f })).file, null);
  assert.equal(fs.readdirSync(cartella).length, 0);
});

test('Musica ElevenLabs: solo con «Musica: ElevenLabs» nel brief', () => {
  assert.equal(vuoleElevenLabs(richiestaMusica('Stile: Pulito.\nMusica: ElevenLabs')), true);
  assert.equal(vuoleElevenLabs(richiestaMusica('musica: eleven labs')), true);
  assert.equal(vuoleElevenLabs(richiestaMusica('Musica: cinematico')), false);
  assert.equal(vuoleElevenLabs(richiestaMusica('Stile: Kal')), true); // sempre (9/12)
  assert.equal(vuoleElevenLabs(richiestaMusica('Musica: libreria')), false);
  assert.equal(vuoleElevenLabs(richiestaMusica('Musica: no')), false);
});

// 10/12, prova Rick: con 8 macchine ognuna chiamava ElevenLabs (3 «HTTP 429»). Il brano del giro si usa e i pezzi non chiamano mai l'API
test('musicaDelGiro: brano del giro condiviso, i pezzi non chiamano l\'API', async () => {
  const { musicaDelGiro, fileMusicaGiro } = await import('./sfx-cloud.mjs');
  const giro = fs.mkdtempSync(path.join(os.tmpdir(), 'giro-'));
  const cartella = fs.mkdtempSync(path.join(os.tmpdir(), 'musica-'));
  let chiamate = 0;
  const f = async () => { chiamate++; return { ok: true, status: 200, arrayBuffer: async () => Buffer.alloc(8000) }; };
  const prompt = 'Warm lo-fi,  85 BPM';
  assert.deepEqual(await musicaDelGiro({ prompt, durata: 45, cacheGiro: giro, pezzo: true, cartella, chiave: 'k', fetch: f }), { file: null, errore: 'brano del giro non trovato' });
  assert.equal(chiamate, 0);
  fs.writeFileSync(path.join(giro, fileMusicaGiro('warm lo-fi, 85 bpm')), Buffer.alloc(8000));
  const p = await musicaDelGiro({ prompt, durata: 47, cacheGiro: giro, pezzo: true, cartella, chiave: 'k', fetch: f });
  assert.equal(p.da, 'giro');
  const u = await musicaDelGiro({ prompt, durata: 47, cacheGiro: giro, cartella, chiave: 'k', fetch: f });
  assert.equal(u.da, 'giro');
  assert.equal(chiamate, 0);
  const solo = await musicaDelGiro({ prompt: 'altro', durata: 47, cacheGiro: giro, cartella, chiave: 'k', fetch: f });
  assert.equal(solo.da, 'api');
  assert.equal(chiamate, 1);
});
