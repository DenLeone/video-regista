// 🎨 Lo stile del 24/12: loghi in filigrana, fondi SVG, contrasto, nomi solo dalla fonte, titoli onesti (News e Shop)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nomiUniti, titoloGenerico, titoloOro } from './design.ts';
import { ELENCO_MARCHI, marchioDi, tracciato } from './loghi.mjs';
import { OPACITA, curve, misuraContrasto, sfondoDi, sfondoHtml } from './sfondi.mjs';
import { apriBrowser, htmlSlide } from './render.mjs';
import { difettiVideo } from './anima.mjs';
import { htmlShop } from './shop-pagine.mjs';
import { carica } from './pagina.mjs';
import { erroriRevisore, erroriScrittura, erroriScritturaShop, espressioneRipetuta, nomiFuoriFonte, tipoRilievo } from './scrittura.mjs';

const t = (titolo, x = {}) => ({ layout: 'testo', titolo, testo: 'Una frase qualsiasi.', ...x });

test('loghi: elenco chiuso, ogni marchio ha il suo tracciato', () => {
  for (const id of ELENCO_MARCHI) assert.ok(tracciato(id)?.d.length > 50 && tracciato(id).b.length === 4, id);
});

test('loghi: uno solo, quello di cui parla la pagina; nel dubbio nessuno', () => {
  assert.equal(marchioDi(t('Claude Opus 5.6 non aiuta')), 'anthropic');
  assert.equal(marchioDi(t('Claude Monet dipinge le ninfee')), null);
  assert.equal(marchioDi(t('La mela del giardino', { testo: 'Una Apple da record.' })), null, 'nome ambiguo senza contesto');
  assert.equal(marchioDi(t('Apple presenta il nuovo iPhone')), 'apple');
  assert.equal(marchioDi(t('La meta del viaggio')), null);
  assert.equal(marchioDi(t('Meta chiude Threads')), 'meta');
  assert.equal(marchioDi(t('Anthropic e OpenAI litigano')), null, 'due alla pari');
  assert.equal(marchioDi(t('Disney rilancia la saga', { marchio: 'Disney' })), null, 'non in elenco');
  const deck = [t('Claude Opus 5.6 non aiuta'), t('McCandlish blocca le richieste', { marchio: 'Anthropic' }), t('McCandlish blocca le richieste', { marchio: 'Google' })];
  assert.equal(marchioDi(deck[1], deck), 'anthropic');
  assert.equal(marchioDi(deck[2], deck), null, 'indicato ma mai nominato');
});

test('fondi: mai con la foto, mai nello Shop, tetti di opacità, logo non deformato, sempre uguali', () => {
  assert.equal(sfondoDi(t('Netflix alza i prezzi'), 0, undefined, true), null);
  assert.ok(OPACITA.logo <= 0.12 && OPACITA.segno <= 0.15);
  const h = sfondoHtml(sfondoDi(t('Netflix alza i prezzi')));
  assert.match(h, /data-logo="netflix" data-segno=""/);
  assert.match(h, /scale\([\d.]+\)/, 'una scala sola per i due assi');
  assert.equal(h.match(/class="filigrana"/g).length, 1);
  assert.match(sfondoHtml(sfondoDi(t('Il Colosseo apre'))), /data-logo="" data-segno="curve"/);
  assert.equal(sfondoDi({ layout: 'dato', numero: '100', titolo: 'giorni' }).segno, 'griglia');
  assert.equal(curve(0.3, 1), curve(0.3, 1));
  const s = { nomePulito: 'Samsung T7', gancio: 'Samsung in tasca', titoli: { chiusura: 'Per chi viaggia' }, verdetto: 'Conviene solo a chi viaggia.', dati: [], pro: [], contro: [], fonteGiudizi: [] };
  assert.doesNotMatch(htmlShop({ tipo: 'inBreve' }, s, 1, 3), /class="sfondo"|filigrana/);
});

test('contrasto: sopra il logo il testo resta oltre 7 e le scritte piccole oltre 4,5; un logo troppo forte si vede', { timeout: 60_000 }, async (x) => {
  let b; try { b = await apriBrowser(); } catch { x.skip('niente browser'); return; }
  try {
    const p = await b.newPage({ viewport: { width: 1080, height: 1350 } });
    const h = htmlSlide({ layout: 'chiusura', titolo: 'Microsoft cambia le regole per tutti quelli che la usano', testo: 'Una frase abbastanza lunga da finire sopra il logo in basso a destra, su più righe di testo vere.', fonte: 'Reuters, 21 dicembre 2026, con un nome lungo che arriva fin sotto al logo' }, 3, 4);
    await carica(p, h);
    const c = await misuraContrasto(p);
    assert.ok(c.length >= 5 && c.every((v) => v.contrasto >= v.minimo), JSON.stringify(c));
    await carica(p, h.replaceAll(`fill-opacity="${OPACITA.logo}"`, 'fill-opacity="0.6"'));
    assert.ok((await misuraContrasto(p)).some((v) => v.contrasto < v.minimo));
  } finally { await b.close(); }
});

test('video: incompleto, nero o con uno scatto di luce non si esporta', () => {
  const m = (f) => ({ media: Array(180).fill(30), massima: Array(180).fill(230), ...f });
  assert.equal(difettiVideo(m(), 180), '');
  assert.match(difettiVideo(m({ media: [30] }), 180), /incompleto/);
  assert.match(difettiVideo(m({ massima: [230, 16, ...Array(178).fill(230)] }), 180), /nero \(n\. 1\)/);
  assert.match(difettiVideo(m({ media: [30, 30, 36, ...Array(177).fill(30)] }), 180), /sfarfallio al fotogramma 2/);
});

test('nome e versione restano sulla stessa riga; l\'accento li trova lo stesso', () => {
  assert.equal(nomiUniti('Claude Opus 5.6 non aiuta'), 'Claude\u00a0Opus\u00a05.6 non aiuta');
  assert.equal(nomiUniti('Il 5 maggio'), 'Il 5 maggio');
  assert.match(titoloOro('Claude Opus 5.6 non aiuta', ['Opus 5.6']), /<span class="oro">Opus\u00a05\.6<\/span>/);
});

test('nomi a memoria: con un articolo valgono solo quelli dell\'articolo', () => {
  const s = { slide: [t('Musk protesta', { testo: 'Guida la concorrente xAI e SpaceX.' })] };
  const e = nomiFuoriFonte(s, 'SpaceX CEO Elon Musk, whose AI company competes with Anthropic');
  assert.equal(e.length, 1); assert.match(e[0], /«xAI» non è nella fonte/);
  assert.deepEqual(nomiFuoriFonte(s, ''), []);
});

test('titoli: niente espressione riusata nel titolo dopo; il revisore segnala quelli oscuri una volta sola', () => {
  assert.equal(espressioneRipetuta('Claude Opus 5.6 non aiuta nel primo addestramento', 'Il primo addestramento resta fuori'), 'primo addestramento');
  assert.equal(espressioneRipetuta('Claude Opus 5.6 non aiuta', 'Claude Opus divide i tecnici'), '', 'i nomi propri si possono ripetere');
  assert.ok(erroriScrittura({ slide: [t('Il nuovo telefono costa meno'), t('Chi compra il nuovo telefono')] }).some((e) => /slide 2: il titolo riusa «nuovo telefono»/.test(e)));
  assert.deepEqual(erroriRevisore({ promessa_mantenuta: true, titolo_oscuro: [{ slide: 2, testo: 'x', motivo: 'y' }] }, 4).map(tipoRilievo), ['slide 2 titolo oscuro']);
});

test('Shop: titolo diverso dal nome, promette solo ciò che mostra, il limite USB-C resta, prezzo con la cifra', () => {
  for (const x of ['Valutazione su dati e funzioni', 'Costo con sconto attivo', 'Specifiche di carica']) assert.ok(titoloGenerico(x), x);
  for (const x of ['Prezzo di 75,99 € con 548 recensioni', 'Pesa meno di un portatile']) assert.ok(!titoloGenerico(x), x);
  const s = (x = {}) => ({ prodotto: 'Marca Power Bank', nomePulito: 'Marca Power Bank 25.000 mAh', gancio: '', descrizione: '', perChi: '', caption: '', verdetto: '', provaDenis: '', assenze: [], stelle: null, recensioni: null, fonteGiudizi: ['dati'], pro: [], contro: [], dati: [{ etichetta: 'Uscita singola USB-C', valore: 'fino a 100W' }, { etichetta: 'Capacità', valore: '25.000 mAh' }], ...x, titoli: { prodotto: '', scheda: '', prezzo: '', proContro: '', perChi: '', chiusura: '', ...x.titoli } });
  const e = (x) => erroriScritturaShop(s(x)).join('\n');
  assert.equal(e(), '');
  assert.match(e({ titoli: { prodotto: 'Power Bank Marca' } }), /ripete il nome/);
  assert.match(e({ titoli: { scheda: 'Quanta carica e quante porte' } }), /promette «porte»/);
  assert.equal(e({ titoli: { scheda: 'La capacità che ti porti dietro' } }), '');
  assert.match(e({ pro: ['Carica un portatile a 100W su singola porta'] }), /«100» nella scheda vale solo per USB-C/);
  assert.equal(e({ pro: ['Carica un portatile a 100W da una porta USB-C'] }), '');
  assert.match(e({ contro: ['Prezzo impegnativo per chi carica solo il telefono'] }), /prezzo senza la cifra/);
});
