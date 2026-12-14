// Guardia dell'area sicura (12/12, dal giro 49312248039: «testo fuori area sicura in .» con il nome vuoto):
// l'elenco si rimpicciolisce davvero, il messaggio dice cosa sfora e di quanto, e una pagina che sfora ha due tentativi prima di fermare tutto.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LIMITI } from './tema.ts';
import { compattaSlide, compattaValida } from './genera.mjs';
import { apriBrowser, htmlSlide, renderizza } from './render.mjs';

let browser = null;
try { browser = await apriBrowser(); } catch {}
const senzaBrowser = { skip: browser ? false : 'niente browser qui' };
test.after(async () => { await browser?.close(); });

async function problemiDi(slide, i = 4, n = 6) {
  const pagina = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
  try {
    await pagina.setContent(htmlSlide(slide, i, n), { waitUntil: 'load' });
    await pagina.waitForFunction(() => window.__pronto === true, null, { timeout: 30000 });
    return await pagina.evaluate(() => window.__problemi);
  } finally { await pagina.close(); }
}
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'area-'));
const dato = (elenco, extra = {}) => ({ layout: 'dato', data: '12 dicembre 2024', kicker: 'Da recuperare adesso', numero: '10', titolo: 'Dieci titoli da recuperare prima del nuovo anno', elenco, ...extra });
// una voce senza spazi non si può rimpicciolire abbastanza: sfora per forza
const impossibile = () => dato(['W'.repeat(160), 'Tre · due', 'Uno · due']);

test('elenco: voci lunghe quanto il massimo si rimpiccioliscono e restano nell\'area sicura', senzaBrowser, async () => {
  const voce = 'Titolo molto lungo del film · una nota che occupa tutta la riga'.slice(0, LIMITI.caratteriVoceElenco);
  assert.deepEqual(await problemiDi(dato([voce, voce, voce, voce])), []);
  assert.deepEqual(await problemiDi({ layout: 'ritaglio', kicker: 'Guida', titolo: 'Dieci titoli da recuperare', elenco: [voce, voce, voce] }), []);
  // anche la vecchia soglia (56) era un limite di prompt: se il modello la supera, la pagina si adatta lo stesso
  const lunga = (voce + ' e ancora un po\' di nota in più').slice(0, 56);
  assert.deepEqual(await problemiDi(dato([lunga, lunga, lunga, lunga])), []);
});

test('messaggio: dice quale elemento sfora, quale voce e di quanto (mai «in .»)', senzaBrowser, async () => {
  const p = await problemiDi(impossibile());
  assert.ok(p.length > 0);
  for (const m of p) assert.doesNotMatch(m, /in \.(?:\s|$|:|\()/, m);
  const fuori = p.find((m) => m.startsWith('testo fuori area sicura'));
  assert.match(fuori, /^testo fuori area sicura in \.elenco li n\.1 \(destra \+\d+px\)$/);
  // un elemento con la classe tiene il nome della classe, e un titolo troppo lungo dice «basso»
  const titolo = (await problemiDi({ layout: 'dato', numero: '1', titolo: 'Parola '.repeat(60), testo: 'x '.repeat(80) })).filter((m) => /titolo|contenuto/.test(m));
  for (const m of titolo) assert.match(m, /in \.(titolo|contenuto)/);
});

test('renderizza: pagina che sfora → il messaggio d\'errore nomina la pagina e l\'elemento', senzaBrowser, async () => {
  const d = dir();
  try {
    await assert.rejects(renderizza({ slide: [impossibile()] }, d), (e) => /^pagina 01 da non esportare: .*testo fuori area sicura in \.elenco li n\.1 \(destra \+\d+px\)/.test(e.message) && !/in \.(;|$)/.test(e.message));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('renderizza: il secondo tentativo accorcia SOLO la pagina che sfora e il carosello va avanti', senzaBrowser, async () => {
  const d = dir(), log = [], chiamate = [];
  const ok = { layout: 'dato', numero: '3', titolo: 'Tre fatti', testo: 'Un testo breve **chiaro**.' };
  const scaletta = { slide: [ok, impossibile(), { ...ok, titolo: 'Altro fatto' }] };
  const compatta = async (slide, problemi) => { chiamate.push(problemi); return { ...slide, elenco: ['Uno · due', 'Tre · due', 'Cinque · sei'] }; };
  try {
    const pagine = await renderizza(scaletta, d, { log: (m) => log.push(m), compatta });
    assert.deepEqual(pagine, ['01.png', '02.png', '03.png']);
    assert.equal(chiamate.length, 1); // una sola chiamata, solo per la pagina 2
    assert.match(chiamate[0].join(' '), /elenco li/);
    assert.equal(scaletta.slide[1].compatta, 1); // resta segnata: l'animazione la rimisura allo stesso modo
    assert.equal(scaletta.slide[0].compatta, undefined);
    assert.equal(scaletta.slide[2].compatta, undefined);
    assert.ok(log.some((m) => /^pagina 02: .*→ tentativo 1\/2 di compattazione/.test(m)));
    assert.ok(log.some((m) => /^pagina 02: .*→ tentativo 2\/2 di compattazione/.test(m)));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('renderizza: se anche dopo i due tentativi sfora (o compatta non risponde) il carosello si ferma', senzaBrowser, async () => {
  for (const compatta of [async (s) => s, async () => null, async () => { throw new Error('Gemini non risponde'); }, null]) {
    const d = dir(); let n = 0;
    try {
      await assert.rejects(renderizza({ slide: [impossibile()] }, d, { compatta: compatta && (async (...a) => { n++; return compatta(...a); }) }), (e) => /^pagina 01 da non esportare: .*testo fuori area sicura in \.elenco li/.test(e.message));
      assert.ok(n <= 1, `compatta chiamata ${n} volte: più di due tentativi in tutto`);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  }
});

test('compattaValida: più corto, stesse cifre, stessi grassetti, stessa parola in oro, stesse voci', () => {
  const o = { titolo: 'Il Game Boy del 1989 cambiò tutto', testo: 'Costava **109 dollari** e vendette 118.690.000 pezzi.', evidenzia: ['1989'], elenco: ['Tetris · il gioco', 'Color · a colori'] };
  const buona = { ...o, titolo: 'Il Game Boy del 1989', testo: 'Costava **109 dollari**: 118.690.000 pezzi.' };
  assert.equal(compattaValida(o, buona), true);
  assert.equal(compattaValida(o, { ...buona, testo: 'Costava **109 dollari**: 118 milioni di pezzi.' }), false, 'cifra persa');
  assert.equal(compattaValida(o, { ...buona, testo: 'Costava poco: 118.690.000 pezzi.' }), false, 'grassetto perso');
  assert.equal(compattaValida(o, { ...buona, titolo: 'Il Game Boy cambiò tutto' }), false, 'parola in oro persa');
  assert.equal(compattaValida(o, { ...buona, elenco: ['Tetris · il gioco'] }), false, 'voce persa');
  assert.equal(compattaValida(o, { ...o }), false, 'non più corto');
  assert.equal(compattaValida(o, null), false);
});

test('compattaSlide: chiede solo i campi di testo, rispetta i limiti e scarta le risposte che perdono dati', async () => {
  const slide = { layout: 'dato', numero: '3', data: '1989', immagine: 'data:xx', titolo: 'Il Game Boy del 1989 cambiò tutto per tutti', evidenzia: ['1989'], testo: 'Costava **109 dollari** e vendette tantissimo.', elenco: ['Tetris · il gioco che la rese famosa', 'Color · lo schermo a colori'] };
  let prompt = '';
  const ok = await compattaSlide(slide, ['testo fuori area sicura in .elenco li n.1 (destra +30px)'], { gemini: async (p) => { prompt = p; return { titolo: 'Il Game Boy del 1989', testo: 'Costava **109 dollari**.', elenco: ['Tetris · il gioco', 'Color · a colori'] }; } });
  assert.equal(ok.titolo, 'Il Game Boy del 1989');
  assert.equal(ok.immagine, 'data:xx'); // i campi non di testo non si toccano
  assert.equal(ok.data, '1989');
  assert.match(prompt, /destra \+30px/);
  assert.doesNotMatch(prompt, /data:xx/); // la foto non va al modello
  assert.equal(await compattaSlide(slide, [], { gemini: async () => ({ titolo: 'Il Game Boy', testo: 'Costava poco.', elenco: ['a', 'b'] }) }), null); // 109 e 1989 persi
});
