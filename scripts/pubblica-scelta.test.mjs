// 📤 Pubblicatore: scelta del video, copertina, testo e motori, tutto finto. Nomi inventati.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { motivoVoce } from './prepara-pubblica.mjs';
import { candidati, CARTELLE, elencoVideo, istanti, leggiRisposta, motori, promptPer, scheda, sfumaDa } from './pubblica-scelta.mjs';

const BUONA = { fotogramma: 2, titolo: 'Il microfono che costa poco', oro: 'poco', descrizione: 'Questo microfono costa poco e si sente bene. L\'ho provato sulla scrivania per una settimana, senza toccare niente e senza filtri.\nTu lo useresti per i tuoi video, sì o no?',
  hashtag: ['#microfono', '#audio', '#creator', '#setup', '#recensione'], youtube_titolo: 'Microfono economico: la prova' };
const ID = 'IDFINTO0000001';

test('le quattro cartelle di Denis; elenco dal più recente, solo file con un ID', () => {
  assert.deepEqual(Object.entries(CARTELLE).sort(), [['02', '02 · Fatti'], ['03', '03 · Da pubblicare'], ['05', '05 · Archivio'], ['29', '29 - Ultra montaggio']]);
  assert.deepEqual(elencoVideo([{ ID: 'a', Path: 'x/1.mp4', ModTime: '2026-01-01T00:00:00Z', Size: 5e6 }, { ID: 'b\tc', Path: '2.mov', ModTime: '2026-02-01T00:00:00Z', Size: 9e6 }, { Path: 'senza.mp4' }]).map((v) => [v[0], v[1], v[3]]), [['b', '2.mov', 9], ['a', 'x/1.mp4', 5]]);
});

test('scheda: in 02 la cartella del montaggio, altrove una cartella di servizio; mai fuori dalle quattro', () => {
  assert.deepEqual(scheda({ id: ID, percorso: '02 · Fatti/Lampada/Lampada - FINALE.mp4' }), { nome: 'Lampada', file: 'Lampada - FINALE.mp4', casa: '02 · Fatti/Lampada' });
  assert.deepEqual(scheda({ id: ID, percorso: '29 - Ultra montaggio/Zaino - Ultra montaggio v2.mp4' }), { nome: 'Zaino', file: 'Zaino - Ultra montaggio v2.mp4', casa: `00 · Preparazione/_pubblica/${ID}` });
  assert.equal(scheda({ id: ID, percorso: '05 · Archivio/Zaino/B-roll/C01.MP4' }).casa, `00 · Preparazione/_pubblica/${ID}`);
  for (const percorso of ['12 · Risorse/x.mp4', '05 · Archivio/../x.mp4', '']) assert.throws(() => scheda({ id: ID, percorso }));
  assert.throws(() => scheda({ id: '../x', percorso: '03 · Da pubblicare/x.mp4' }));
});

test('copertina: vince il volto nitido e senza scritte; via buio e mosso; «Rifai» ne prende un\'altra', () => {
  const viso = [0.3, 0.15, 0.4, 0.25], m = (x) => ({ nitida: 100, luce: 0.5, viso: null, scritte: [], ...x }), t = [1, 3, 5, 7, 9];
  const misure = [m({}), m({ viso, scritte: [[0.1, 0.6, 0.9, 0.7]] }), m({ viso }), m({ viso, luce: 0.02 }), m({ viso, nitida: 5 })];
  assert.deepEqual(candidati(misure, t).map((x) => x.t), [5, 1, 3].sort((a, b) => candidati(misure, t).findIndex((x) => x.t === a) - candidati(misure, t).findIndex((x) => x.t === b)));
  assert.equal(candidati(misure, t)[0].t, 5);
  assert.notEqual(candidati(misure, t, { saltati: [5] })[0].t, 5);
  assert.equal(candidati([m({ luce: 0.01 })], [1]).length, 1, 'anche se è tutto buio una copertina esce');
  assert.equal(candidati([null], [1]).length, 0);
  assert.equal(sfumaDa(misure[1]), 0.57); assert.equal(sfumaDa(misure[2]), null);
  assert.equal(sfumaDa(m({ viso, scritte: [[0.1, 0.1, 0.9, 0.2]] })), null, 'mai sfumare il viso');
  const lungo = istanti(3600); assert.ok(lungo.length === 48 && lungo[0] === 0.5 && lungo.at(-1) < 3600); assert.deepEqual(istanti(1), [0.5]);
});

test('risposta dell\'AI: un blocco unico, cinque hashtag, una parola in oro; gli errori si dicono', () => {
  const r = leggiRisposta(`\`\`\`json\n${JSON.stringify(BUONA)}\n\`\`\``, 8);
  assert.deepEqual([r.errori, r.fotogramma, r.oro], [[], 1, 'poco']);
  assert.match(r.testo, /sì o no\?\n\n#microfono #audio #creator #setup #recensione$/);
  assert.ok(leggiRisposta(JSON.stringify({ ...BUONA, hashtag: ['#fyp'] }), 8).errori.length);
  const x = leggiRisposta(JSON.stringify({ ...BUONA, fotogramma: 99, oro: 'altro', hashtag: ['#adv', ...BUONA.hashtag] }), 8);
  assert.equal(x.fotogramma, 0); assert.equal(x.oro, 'microfono'); assert.match(x.testo, /^#adv Questo/); assert.deepEqual(x.errori, []);
  assert.equal(leggiRisposta('non lo so', 8), null); assert.equal(leggiRisposta('{}', 8), null);
  assert.match(promptPer({ nome: 'X', detto: '', scritte: ['CIAO'], durata: 10, quanti: 8 }), /non parla[\s\S]*CIAO/);
});

test('motori: Ollama solo a PC acceso, poi Gemini gratuito; la chiave a pagamento non c\'è', () => {
  assert.deepEqual(motori({ pcAcceso: true }), ['ollama', 'gemini']); assert.deepEqual(motori({ pcAcceso: false }), ['gemini']);
  for (const f of ['.github/workflows/prepara-pubblica.yml', 'scripts/pubblica-ai.mjs', 'scripts/prepara-pubblica.mjs']) assert.doesNotMatch(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /secrets\.GEMINI_API_KEY\s|env\.GEMINI_API_KEY\b(?!_GRATIS)/, f);
});

test('PC: la domanda passa da Drive e risponde Ollama; PC muto o Ollama chiuso → null, e Drive resta pulito', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-test-')), chiesto = [];
  let modelli = [{ name: 'gemma4:12b' }];
  const srv = http.createServer(async (q, s) => {
    if (q.url === '/api/tags') return s.end(JSON.stringify({ models: modelli }));
    let c = ''; for await (const x of q) c += x;
    chiesto.push(JSON.parse(c)); return s.end(JSON.stringify({ message: { content: JSON.stringify(BUONA) } }));
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  Object.assign(process.env, { OLLAMA_HOST: `http://127.0.0.1:${srv.address().port}`, PC_PRESA_MS: '400', PC_OGNI_MS: '20' });
  const { MOTORI, POSTA } = await import('./pubblica-ai.mjs'), { giro } = await import('../pc/pubblicatore.mjs');
  const f = (p) => path.join(dir, p.slice(POSTA.length + 1)), righe = [];
  const drive = { scrivi: async (p, t) => fs.writeFileSync(f(p), t), leggi: async (p) => (fs.existsSync(f(p)) ? fs.readFileSync(f(p), 'utf8') : null), togli: async (p) => fs.rmSync(f(p), { force: true }) };
  const chiedi = () => MOTORI.ollama.chiedi('domanda', Buffer.from('jpg'), { drive, codice: 'abc123', log: (x) => righe.push(x) });
  try {
    const attesa = chiedi();
    await new Promise((ok) => setTimeout(ok, 50));
    assert.equal(await giro(dir, { log: () => {} }), 1); assert.equal(await giro(dir, { log: () => {} }), 0, 'una risposta sola');
    assert.equal(leggiRisposta(await attesa, 8).titolo, BUONA.titolo);
    assert.deepEqual([chiesto[0].messages[0].content, chiesto[0].messages[0].images[0]], ['domanda', Buffer.from('jpg').toString('base64')]);
    assert.deepEqual(fs.readdirSync(dir), []);
    modelli = []; // Ollama senza il modello: il PC non prende la domanda
    const muta = chiedi(); await new Promise((ok) => setTimeout(ok, 50));
    assert.equal(await giro(dir, { log: () => {} }), 0); assert.equal(await muta, null);
    assert.match(righe.at(-1), /non risponde/); assert.deepEqual(fs.readdirSync(dir), []);
  } finally { srv.closeAllConnections(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('voce non trascritta: nel log pubblico solo il tipo di errore, mai percorsi o nomi', () => {
  const e = Object.assign(new Error('Command failed: python3 pc/trascrivi.py /tmp/Nome Segreto/voce.wav'), { stderr: 'Traceback (most recent call last):\n  File "x.py", line 3\nhttpx2.ConnectError: Nome Segreto non risponde\n' });
  assert.equal(motivoVoce(e), 'httpx2.ConnectError');
  assert.doesNotMatch(motivoVoce(Object.assign(new Error(e.message), { stderr: 'Nome Segreto' })), /Segreto/);
});
