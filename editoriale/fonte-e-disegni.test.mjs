// 🔎 Le tre correzioni del 24/12 sera: la quota vale per tutto il carosello, col solo tema si cerca un articolo, un disegno anche dentro se mancano le foto.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { erroriScrittura, quotaAltrove, quoteDi } from './scrittura.mjs';
import { disegnoInterno } from './sfondi.mjs';
import { oggettoNel } from './oggetti.mjs';
import { cercaArticolo, copertura, paroleDaCercare, TETTO_RICERCA_MS } from './cerca-articolo.mjs';
import { apriBrowser, renderizza } from './render.mjs';
import { PROMPT, vociPari } from './genera.mjs';
import { daHtml } from './estrai-articolo.mjs';

const QUARTO = 'L\'indagine registra che il **26%** rinuncia ai doni, ma smentisce un crollo: chi risparmia sale al 60% e chi è in difficoltà scende al 41%.';
const conTitolo = (titolo, testo = QUARTO, altro = {}) => ({ slide: [{ layout: 'copertina', titolo: 'Più risparmi, meno regali' }, { titolo: 'I conti reggono', testo }, { layout: 'chiusura', titolo, testo: 'Una frase vera.' }], ...altro });

test('quota: il titolo che parla di tutti si confronta con tutto il carosello', () => {
  assert.deepEqual(quotaAltrove(conTitolo('Le famiglie rinunciano ai doni per proteggere i risparmi'), 2), { quota: 26, gente: true, comuni: 2, dove: 'slide 2' });
  assert.match(erroriScrittura(conTitolo('Le famiglie rinunciano ai doni per proteggere i risparmi')).join(), /slide 3: il titolo parla di tutti, ma il dato è 26% \(slide 2\)/);
  assert.equal(quotaAltrove(conTitolo('Gli italiani tagliano i regali', 'Una frase.', { tesi: 'Il 26% degli italiani non comprerà regali.' }), 2).dove, 'didascalia');
  assert.equal(quotaAltrove(conTitolo('Gli italiani tagliano i regali', 'Un italiano su quattro non farà regali.'), 2).quota, 25);
});

test('quota: un titolo con due verbi si guarda un pezzo alla volta', () => {
  const s = conTitolo('Le famiglie preferiscono viaggiare e tagliano i doni', 'Nonostante il **26%** dichiari di non fare regali, chi considera favorevole il momento sale al 29%. I viaggi salgono al 50,6% delle preferenze.');
  assert.deepEqual([quotaAltrove(s, 2)?.quota, quotaAltrove(s, 2)?.dove], [26, 'slide 2']);
  assert.equal(quotaAltrove(conTitolo('Le famiglie preferiscono viaggiare e risparmiare', 'I viaggi salgono al 50,6%. Le famiglie che riescono a risparmiare sono il 60%.'), 2), null, 'tutte e due sopra la metà');
});

test('voci: maiuscola pari, nomi e comandi intatti', () => {
  assert.deepEqual(vociPari(['Auto usata · 10,2%', 'Infissi · 10,4%', 'fotovoltaico/solare · 6,9%']), ['Auto usata · 10,2%', 'Infissi · 10,4%', 'Fotovoltaico/solare · 6,9%']);
  assert.deepEqual(vociPari(['Pixel 11 · 799 €', 'Galaxy S27 · 899 €', 'iPhone 18 · 979 €']), ['Pixel 11 · 799 €', 'Galaxy S27 · 899 €', 'iPhone 18 · 979 €']);
  assert.deepEqual(vociPari(['npm install', 'npm test', 'Fatto']), ['npm install', 'npm test', 'Fatto']);
});

test('quota: niente falsi blocchi', () => {
  for (const [titolo, testo] of [
    ['Un italiano su quattro rinuncia ai doni'], ['Sempre più famiglie rinunciano ai doni'], ['Findomestic misura la paura'], // la quota è detta, o il titolo non parla di tutti
    ['Le famiglie temono la recessione'], // un'altra cosa: nessun dato in pagina
    ['Le famiglie rinunciano ai doni', 'Il 62% delle famiglie rinuncia ai doni.'], // più della metà
    ['Le famiglie comprano regali', 'Il 26% rinuncia ai doni.'], // dice il contrario
    ['Le famiglie tagliano la spesa', 'La spesa delle famiglie taglia il 4,7% in un mese.'], // una variazione, non una quota di persone
  ]) assert.equal(quotaAltrove(conTitolo(titolo, testo), 2), null, titolo);
  assert.deepEqual(quoteDi('Il 43% degli intervistati, un italiano su quattro, +4,7% sul mese'), [43, 25]);
});

const pagine = (...dentro) => [{ layout: 'copertina', titolo: 'Più risparmi, meno regali', disegno: { oggetto: 'regalo', parte: 1, su: 4 } }, ...dentro, { layout: 'chiusura', titolo: 'Fine', testo: 'Una frase.' }];
const t = (titolo, testo = 'Una frase vera.', x = {}) => ({ layout: 'testo', titolo, testo, ...x });
test('disegno interno: uno solo, solo senza foto dentro, mai quello di copertina', () => {
  assert.deepEqual(disegnoInterno(pagine(t('I viaggi non si toccano'), t('La casa costa di più'))), { pagina: 1, disegno: { oggetto: 'valigia' } });
  assert.deepEqual(disegnoInterno(pagine(t('I viaggi non si toccano'), t('La paura cresce', 'Il 43% degli intervistati la teme.'))), { pagina: 2, disegno: { oggetto: 'persona', parte: 4, su: 10, vuoti: false } }, 'la quota vince');
  assert.equal(disegnoInterno(pagine(t('Meno regali per tutti', 'Il 26% rinuncia ai doni.'))), null, 'oggetto e quota sono già in copertina');
  assert.equal(disegnoInterno(pagine(t('Conti in ordine', 'Il 35% degli italiani è ottimista.'))), null, '35 non è né 3 né 4 su 10');
  assert.equal(disegnoInterno(pagine(t('I viaggi non si toccano'), t('B', 'C', { layout: 'scena', immagine: 'data:x' }))), null, 'c\'è già una foto');
  assert.equal(disegnoInterno(pagine(t('Anthropic compra casa'))), null, 'col marchio c\'è il logo');
  assert.equal(disegnoInterno(pagine(t('Un browser fa le operazioni lunghe', 'Ogni profilo riceve una macchina virtuale.'))), null, 'una parola di passaggio nel testo non basta');
  assert.deepEqual(disegnoInterno(pagine(t('I conti reggono', 'Una frase.', { disegno: { oggetto: 'salvadanaio' } }))).disegno, { oggetto: 'salvadanaio' });
  assert.equal(oggettoNel('una macchina virtuale'), ''); assert.equal(oggettoNel('una macchina nuova'), 'auto');
  assert.match(PROMPT('T', ''), /Anche le slide "scena" e "testo" possono avere "disegno"/);
});

test('disegno interno in pagina: titolo e testo restano interi, le altre pagine non cambiano; qa.json non dà per controllati i fatti', { timeout: 90_000 }, async (x) => {
  let b; try { b = await apriBrowser(); } catch { return x.skip('niente browser'); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-'));
  try {
    const s = { tema: 'Regali', slide: pagine(t('La paura della recessione frena la spesa', 'Il **43%** degli intervistati la mette al secondo posto fra le preoccupazioni.'), t('I conti tengono')) }, righe = [];
    assert.deepEqual(await renderizza(s, dir, { browser: b, analizza: async (l) => l.map(() => null), simili: async () => [], log: (m) => righe.push(m) }), ['01.png', '02.png', '03.png', '04.png']);
    assert.deepEqual([s.slide[1].illustra?.su, s.slide[2].illustra], [10, undefined]); assert.match(righe.join(), /pagina 02: nessuna foto nel carosello, messo un disegno \(quota\)/);
    const qa = JSON.parse(fs.readFileSync(path.join(dir, 'qa.json'), 'utf8'));
    assert.equal(qa.controlli.find((c) => c.controllo === 'fatti').esito, 'non eseguito', 'il disegno delle pagine non controlla i fatti'); assert.equal(qa.verifica, undefined);
    const lungo = { tema: 'Regali', slide: pagine(t('I viaggi non si toccano', `${'Una frase lunga che occupa parecchio spazio in pagina e poi continua ancora. '.repeat(9)}`)) };
    await renderizza(lungo, dir, { browser: b, analizza: async (l) => l.map(() => null), simili: async () => [] }).catch(() => {});
    assert.equal(lungo.slide[1].illustra, undefined, 'se il testo non ci sta la pagina resta com\'era');
  } finally { await b.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

const TEMA = 'Natale 2026: un italiano su quattro non farà regali, dice l\'Osservatorio Findomestic';
const pezzo = (testo, completa = true) => ({ url: 'https://x.it/a', titolo: 'Natale, uno su quattro senza regali', testata: 'X', data: '2026-12-23', testo, immagini: [], lettura: { completa, parole: 300 }, via: 'diretto' });
const indice = (articoli, chieste = []) => async (u) => { const q = new URL(u).searchParams.get('query'); chieste.push(q); const a = typeof articoli === 'function' ? articoli(q, chieste.length) : articoli; return typeof a === 'string' ? { ok: true, status: 200, text: async () => a } : { ok: true, status: 200, text: async () => JSON.stringify({ articles: a }) }; };
const pausa = async () => {};
test('col solo tema: si cerca un articolo che ne parla davvero e si legge per intero', async () => {
  assert.deepEqual(paroleDaCercare(TEMA).slice(0, 2), ['Osservatorio', 'Findomestic']);
  const buono = 'L\'Osservatorio Findomestic dice che uno su quattro non comprerà regali.', letti = [];
  const lista = [{ url: 'https://x.it/1', title: 'Regali: Findomestic misura la crisi' }, { url: 'https://x.it/2', title: 'Regali, Findomestic' }, { url: 'https://y.it/1', title: 'Osservatorio Findomestic sui regali' }, { url: 'https://z.it/1', title: 'Il meteo di domani' }];
  const r = await cercaArticolo(TEMA, { pausa, fetchFn: indice(lista), estrai: async (u) => { letti.push(u); return u.includes('y.it') ? pezzo(buono, false) : pezzo(buono); } });
  assert.equal(r.articolo.testo, buono); assert.deepEqual(letti, ['https://y.it/1', 'https://x.it/1'], 'il titolo più vicino per primo, uno per testata, scartato quello letto a metà');
  assert.equal(copertura(TEMA, 'Ricetta del panettone'), 0);
});

test('col solo tema: se niente regge lo dice, senza inventare e senza insistere', async () => {
  const chieste = [], fuori = await cercaArticolo(TEMA, { pausa, fetchFn: indice([], chieste), estrai: async () => { throw new Error('mai'); } });
  assert.deepEqual([fuori.articolo, fuori.esito.motivo], [null, 'nessun articolo sul tema']); assert.match(chieste[0], /sourcelang:italian$/); assert.doesNotMatch(chieste.at(-1), /sourcelang/); assert.ok(chieste.length <= 4);
  const altro = await cercaArticolo(TEMA, { pausa, fetchFn: indice([{ url: 'https://x.it/1', title: 'Findomestic assume' }]), estrai: async () => pezzo('Un pezzo su tutt\'altro argomento.') });
  assert.equal(altro.esito.motivo, 'nessun articolo leggibile sul tema'); assert.equal(altro.esito.letti, 1, 'lo stesso articolo si legge una volta sola');
  let n = 0; const pieno = await cercaArticolo(TEMA, { pausa, fetchFn: indice(() => (++n < 2 ? 'Please limit requests to one every 5 seconds' : [{ url: 'https://x.it/1', title: 'Osservatorio Findomestic: regali' }])), estrai: async () => pezzo('Osservatorio Findomestic: uno su quattro senza regali') });
  assert.ok(pieno.articolo, 'un errore si ritenta'); assert.deepEqual(pieno.esito.errori, ['risposta non valida']);
  // GDELT rifiuta gli indirizzi condivisi di GitHub (24 e 25/12): si insiste con pause più lunghe, ma solo finché c'è tempo
  const rifiuto = { ok: false, status: 429, text: async () => '' }; let ora = 0; const attese = [], orologio = { adesso: () => ora, pausa: async (ms) => { attese.push(ms); ora += ms; } };
  let k = 0; const testardo = await cercaArticolo(TEMA, { ...orologio, fetchFn: async (u) => (++k < 7 ? rifiuto : indice([{ url: 'https://x.it/1', title: 'Osservatorio Findomestic: regali' }])(u)), estrai: async () => pezzo('Osservatorio Findomestic: uno su quattro senza regali') });
  assert.ok(testardo.articolo, 'sei rifiuti di fila non fermano il carosello'); assert.deepEqual(attese, [12000, 18000, 24000, 30000, 30000, 30000]);
  ora = 0; const muto = await cercaArticolo(TEMA, { ...orologio, fetchFn: async () => rifiuto });
  assert.deepEqual([muto.articolo, muto.esito.motivo, muto.esito.errori[0]], [null, 'ricerca non riuscita', 'HTTP 429']); assert.ok(ora >= TETTO_RICERCA_MS && ora <= TETTO_RICERCA_MS + 30_000, 'finito il tempo si smette');
  assert.equal((await cercaArticolo('Natale', { fetchFn: async () => { throw new Error('mai'); } })).esito.motivo, 'tema troppo generico');
});

test('articolo: niente avanzi di tag, e le voci corte con una percentuale restano', () => {
  const p = 'Secondo l\'osservatorio le intenzioni di acquisto calano ancora, ma i viaggi tornano sopra la metà degli intervistati in questo mese.';
  const html = `<html><head><title>Consumi</title></head><body><article><h1>Consumi</h1><p x-show="n => n > 2" data-url="https://y.it/a" class="relative gap-1">Condividi</p>${`<p x-on="a > b">${p}</p>`}${[1, 2, 3, 4, 5].map((n) => `<p>${n}. ${p}</p>`).join('')}<ul><li>Voce breve</li><li>smartphone al 28% (+3)</li></ul></article></body></html>`;
  const { testo } = daHtml(html, 'https://y.it/a');
  assert.doesNotMatch(testo, /data-url|class=|=>/); assert.ok(testo.split('\n').includes(p)); assert.match(testo, /smartphone al 28% \(\+3\)/); assert.doesNotMatch(testo, /Voce breve/);
});
