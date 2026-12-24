// ✅ Il controllo prima dell'export: ogni errore concordato, messo apposta, ferma il giro (o si corregge da solo) e resta scritto in qa.json
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { renderizza } from './render.mjs';
import { renderizzaShop, slideShop } from './shop-pagine.mjs';
import { normalizzaScheda } from './shop.mjs';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const buona = { w: 1600, h: 2000, volti: [], testo: { righe: 0, area: 0, bordi: 0 }, righe: [], barraStato: false, nitidezza: 100, fuoco: [0.5, 0.5], bordo: null };
const finte = { analizza: async (f) => f.map(() => buona), simili: async () => [] };
async function prova(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-'));
  try {
    let errore = '';
    try { await fn(dir); } catch (e) { errore = e.message; }
    const qa = JSON.parse(fs.readFileSync(path.join(dir, 'qa.json'), 'utf8'));
    return { errore, qa, esito: Object.fromEntries(qa.controlli.map((c) => [c.controllo, c.esito])), png: fs.readdirSync(dir).filter((x) => x.endsWith('.png')).length };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const news = (x = {}, opz = {}) => prova((d) => renderizza({ tema: 'Walkman', slide: [
  { layout: 'copertina', titolo: 'Il Walkman porta la musica fuori casa' }, { layout: 'dato', numero: '150 $', titolo: 'Il prezzo del primo modello', testo: 'Mezzo stipendio di uno studente.', ...x }, { layout: 'chiusura', titolo: 'Ascoltare è un gesto privato', testo: 'Resta la musica in tasca.' }] }, d, { ...finte, ...opz }));

test('News: deck pulito passa, ogni difetto si ferma prima dell\'export', async () => {
  const ok = await news();
  assert.equal(ok.errore, ''); assert.equal(ok.qa.esito, 'ok'); assert.equal(ok.png, 3); assert.equal(ok.esito.interfaccia, 'solo Shop');
  const en = await news({ testo: 'The best way to listen to your music.' });
  assert.match(en.errore, /pagina 2, testo da non esportare: inglese non tradotto/); assert.equal(en.png, 0); assert.equal(en.esito.lingua, 'bloccato');
  assert.doesNotMatch(en.errore, /best way/, 'nel log pubblico mai i testi');
  assert.match((await news({ testo: 'Arriva domani in tutti i negozi.' })).errore, /data che scade/);
  const largo = await news({ layout: 'testo', numero: undefined, titolo: 'Precipitevolissimevolmenteprecipitevolissimevolmente' });
  assert.match(largo.errore, /pagina 02 da non esportare/); assert.equal(largo.esito.impaginazione, 'bloccato');
  assert.match((await news({ kicker: 'Un occhiello che non sta mai su una riga sola perché continua ancora per un bel pezzo' })).errore, /\.kicker va a capo/);
});

test('News: foto doppia o bocciata si toglie da sola e resta scritto', async () => {
  const con = (opz) => prova((d) => renderizza({ slide: [{ layout: 'copertina', titolo: 'Il Walkman esce di casa', immagine: PNG }, { layout: 'scena', titolo: 'La cassetta', testo: 'Girava per novanta minuti.', immagine: PNG }, { layout: 'chiusura', titolo: 'Fine', testo: 'Resta la musica in tasca.' }] }, d, { ...finte, ...opz }));
  const doppia = await con({ simili: async (f) => (f.length > 1 ? [[0, 1]] : []) });
  assert.equal(doppia.esito.doppioni, 'corretto'); assert.equal(doppia.png, 3);
  assert.equal((await con({ analizza: async (f) => f.map(() => ({ ...buona, testo: { righe: 30, area: 0.2, bordi: 0 } })) })).esito.foto, 'corretto');
});

const SCHEDA = normalizzaScheda({ prodotto: 'Lampada Prova', nome_pulito: 'Lampada Prova · 5 W', gancio: 'Una lampada che sta in tasca', descrizione: 'Si aggancia allo zaino e fa luce sul sentiero.',
  dati: [{ etichetta: 'Peso', valore: '80 g' }, { etichetta: 'Potenza', valore: '5 W' }, { etichetta: 'Batteria', valore: 'Ricaricabile' }], verdetto: 'Conviene a chi cammina di notte. Non illumina una tenda intera.', titoli: { prodotto: 'Luce sullo zaino', scheda: 'Quanto pesa e quanto dura', chiusura: 'Buona sul sentiero' } }, 1);
const foto = (x = {}) => ({ immagine: PNG, pulita: true, video: true, box: { x: 0, y: 0, w: 1080, h: 920 }, taglio: { x: 0, y: 0, w: 1, h: 1 }, riquadri: [], ...x });
const shop = (posti, x = {}, opz = {}) => prova((d) => renderizzaShop(slideShop(SCHEDA, posti), { ...SCHEDA, verificata: true, ...x }, d, { ...finte, ...opz }));

test('Shop: foto non filtrata, schermata, doppione e testi sbagliati fermano tutto', async () => {
  const due = { copertina: foto(), prodotto: foto() };
  const ok = await shop(due); assert.equal(ok.errore, ''); assert.equal(ok.esito.interfaccia, 'ok'); assert.ok(ok.png >= 3);
  const sporca = await shop({ copertina: foto({ pulita: false }) });
  assert.match(sporca.errore, /pagina 1 da non esportare: foto non passata dal filtro commissioni/); assert.equal(sporca.esito.interfaccia, 'bloccato'); assert.equal(sporca.png, 0);
  const nonLetta = await shop(due, { verificata: false }); assert.match(nonLetta.errore, /non confrontati con le foto e la scheda/); assert.equal(nonLetta.esito.fatti, 'bloccato');
  assert.match((await shop({ ...due, copertina: foto({ video: false }) })).errore, /copertina non viene dai video/);
  assert.match((await shop(due, {}, { analizza: async (f) => f.map(() => ({ ...buona, barraStato: true })) })).errore, /barra di stato/);
  assert.equal((await shop(due, {}, { simili: async () => [[0, 1]] })).esito.doppioni, 'bloccato');
  assert.match((await shop(due, { verdetto: 'Easy to use and ready for your trip.' })).errore, /verdetto da non esportare: inglese non tradotto/);
  // porte non nominate e ripetizioni rimaste: si esporta, ma l'esito lo dice in cima e nel controllo «fatti»
  const resto = { giro: 2, dove: 'dati', errore: 'si vede «1 porta USB-A» e nessun dato lo nomina: aggiungi una riga', rimedio: 'nessuno: chiesto una volta, resta così in pagina', aperto: true };
  const riserva = await shop(due, { corretti: [{ giro: 1, dove: 'pro 1', errore: 'smentito' }, resto] });
  assert.equal(riserva.errore, ''); assert.equal(riserva.png, ok.png);
  assert.equal(riserva.qa.esito, 'ok con riserva'); assert.equal(riserva.esito.fatti, 'da guardare');
  assert.deepEqual(riserva.qa.da_guardare, [`dati: ${resto.errore}`]);
  assert.deepEqual(riserva.qa.controlli.find((c) => c.controllo === 'fatti').dettagli.map((d) => d.rimedio), ['testo riscritto e ricontrollato', resto.rimedio]);
  const risolto = await shop(due, { corretti: [{ giro: 1, dove: 'pro 1', errore: 'smentito' }] });
  assert.equal(risolto.qa.esito, 'ok'); assert.equal(risolto.esito.fatti, 'corretto'); assert.ok(!('da_guardare' in risolto.qa));
  const volto = await shop({ copertina: foto({ riquadri: [{ x: -40, y: 300, w: 300, h: 300 }] }) });
  assert.match(volto.errore, /volto o prodotto tagliato/); assert.equal(volto.esito.volti, 'bloccato');
});

test('OpenCV assente: errore chiaro, mai foto scartate in silenzio', async () => {
  const prima = process.env.EDITORIALE_PYTHON;
  process.env.EDITORIALE_PYTHON = '/non/esiste/python';
  try { assert.match((await prova(async (d) => { fs.writeFileSync(path.join(d, 'qa.json'), '{"controlli":[]}'); await renderizza({ slide: [{ layout: 'copertina', titolo: 'Prova', immagine: PNG }] }, d); })).errore, /OpenCV non disponibile/); } finally { if (prima === undefined) delete process.env.EDITORIALE_PYTHON; else process.env.EDITORIALE_PYTHON = prima; }
});

test('Gemini: una chiave piena si salta nelle domande dopo; se sono tutte piene si riprovano', async () => {
  const { gemini } = await import('./genera.mjs');
  const usate = [];
  const env = { GEMINI_API_KEY_GRATIS: 'g', GEMINI_API_KEY: 'p' };
  const fetch = async (_u, o) => { const k = o.headers['x-goog-api-key']; usate.push(k); return k === 'g' ? new Response('', { status: 429 }) : Response.json({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }); };
  await gemini('a', { fetch, env, attese: [0] });
  await gemini('b', { fetch, env, attese: [0] });
  assert.deepEqual(usate, ['g', 'g', 'p', 'p']);
  let n = 0;
  const piene = async () => { n++; return new Response('', { status: 503 }); };
  for (let i = 1; i <= 2; i++) { await assert.rejects(gemini('c', { fetch: piene, env, attese: [] }), /non risponde/); assert.equal(n, 6 * i); }
});

test('accento Tiffany: si legge sul fondo e dietro lo scrim anche con una foto bianca o azzurra; tema.ts resta com\'era', async () => {
  const { COLORI, SCRIM } = await import('./design.ts'), { TEMA } = await import('./tema.ts');
  assert.equal(COLORI.accento, '#81D8D0'); assert.equal(TEMA.colori.oro, '#F5B041'); assert.ok(SCRIM.testo >= 0.82);
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const luce = (c) => c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrasto = (a, b) => { const [x, y] = [luce(a), luce(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const fondo = rgb(COLORI.fondo), dietro = (foto) => fondo.map((v, i) => v * 0.82 + foto[i] * 0.18);
  assert.ok(contrasto(rgb(COLORI.accento), fondo) > 10);
  for (const foto of ['#FFFFFF', '#81D8D0', '#4FA3E0', '#BFE3FF', '#0A5FB0']) assert.ok(contrasto(rgb(COLORI.accento), dietro(rgb(foto))) >= 4.5, foto);
});

test('logo: qa.json dice se il font del marchio manca', async () => {
  const { fontLogo } = await import('./qa.mjs');
  const { FONT } = await import('./design.ts');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'logo-'));
  assert.match(fontLogo(d), /^Inter: manca/);
  assert.match(fontLogo(''), /^Inter: manca/);
  for (const f of FONT.drive) fs.writeFileSync(path.join(d, f.file), '');
  assert.equal(fontLogo(d), 'Tactic Sans Wide');
});

test('un altro modello al posto di Gemini (PC): dopo 3 scalette sbagliate si ferma e dice perché', async () => {
  const { chiediScaletta } = await import('./genera.mjs');
  let giri = 0;
  await assert.rejects(chiediScaletta('Tema', '', { env: {}, gemini: async () => { giri++; return { slide: [] }; } }), (e) => /non valida dopo 3 tentativi/.test(e.message) && e.errori.length > 0);
  assert.equal(giri, 3);
});

test('soloScelte: senza controllo visivo va in pagina solo la foto scelta per nome', async () => {
  const { aggiungiImmagini } = await import('./genera.mjs');
  const c = (n) => ({ titolo: `Foto ${n}.jpg`, url: `https://x/${n}.jpg`, credito: 'A', fonte: 'Commons', descrizione: 'piazza Duomo', w: 1600, h: 2000 });
  const giro = async (scelta, soloScelte) => {
    const s = { tema: 'Milano', slide: [{ layout: 'copertina', titolo: 'Milano', cerca: 'piazza Duomo' }] };
    await aggiungiImmagini(s, { cerca: async () => [c(1), c(2)], stock: async () => [], tmdb: null, scarica: async () => PNG, scegli: async (v) => v.map(() => scelta), analizza: async (l) => l.map(() => buona), simili: async () => [], stima: () => ({}), valuta: async (l) => l.map(() => ({ ok: true, senzaControllo: true })), ritaglia: null, soloScelte });
    return s.slide[0].fotoFile || '';
  };
  assert.equal(await giro([1], true), 'Foto 2.jpg');
  assert.equal(await giro([], true), '', 'nessuna scelta = pagina tipografica');
  assert.equal(await giro([1], false), '', 'nei workflow senza controllo visivo niente foto');
});
