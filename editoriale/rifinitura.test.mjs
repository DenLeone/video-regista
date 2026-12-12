// Rifinitura dei caroselli (11/12): parole intere, conto solo su metriche vere, palette e UI coerenti, oro pulito,
// scrim e foto scure, guardrail pre-export. Le prove con il browser si saltano dove non c'è.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { markdownHtml, AREA_SICURA } from './tema.ts';
import { contestoDeck, htmlSlide, titoloHtml } from './render.mjs';
import { numeroDaContare, èData, PARTENZA_CONTO, CONTO, controllaPrimoFotogramma } from './anima.mjs';
import { decidiTrattamento, statistiche, GAIN_MAX, CONTRASTO_MAX } from './foto.mjs';

const QUI = path.dirname(new URL(import.meta.url).pathname);
const CSS = fs.readFileSync(path.join(QUI, 'stile.css'), 'utf8');
const pix = (n, [r, g, b]) => Uint8ClampedArray.from({ length: n * 4 }, (_, k) => [r, g, b, 255][k % 4]);

async function conBrowser(t) {
  const { apriBrowser } = await import('./render.mjs');
  try { return await apriBrowser(); } catch { t.skip('niente browser qui'); return null; }
}

test('1 · titoli: mai parole spezzate nel CSS, il fit è a passi sulla parola più larga', () => {
  assert.doesNotMatch(CSS, /word-break:\s*break-word|overflow-wrap:\s*(anywhere|break-word)/, 'niente rotture di parola');
  assert.match(CSS, /\.titolo \{[^}]*overflow-wrap: normal; word-break: keep-all; hyphens: none/);
});

test('1 · render: «L\'INTRATTENIMENTO» entra intero su una riga (rimpicciolito, non spezzato)', { timeout: 120_000 }, async (t) => {
  const b = await conBrowser(t); if (!b) return;
  try {
    const p = await b.newPage({ viewport: { width: 1080, height: 1350 } });
    // più larga della colonna al corpo pieno (158px): va ridotta, non spezzata
    const s = { layout: 'copertina', kicker: 'Il Colosseo', titolo: "L'INTRATTENIMENTOOO", evidenzia: ['INTRATTENIMENTOOO'], numero: '80 d.C.' };
    await p.setContent(htmlSlide(s, 0, 6), { waitUntil: 'load' });
    await p.waitForFunction(() => window.__pronto === true);
    assert.deepEqual(await p.evaluate(() => window.__problemi), []);
    const righe = await p.evaluate(() => { const el = document.querySelector('.titolo'); const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; });
    assert.equal(righe, 1);
    const fs = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.titolo')).fontSize));
    assert.ok(fs < 158, `corpo ridotto (${fs}px)`);
  } finally { await b.close(); }
});

test('6 · guardrail: una parola che non entra nemmeno al corpo minimo ferma l\'export', { timeout: 120_000 }, async (t) => {
  const { renderizza } = await import('./render.mjs');
  const b = await conBrowser(t); if (!b) return; await b.close();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-g-'));
  try {
    const sc = { slide: [{ layout: 'verdetto', titolo: 'W'.repeat(60) }, { layout: 'verdetto', titolo: 'ok' }] };
    await assert.rejects(renderizza(sc, dir), /pagina 01 da non esportare: .*(overflow|fuori area)/);
    assert.equal(fs.existsSync(path.join(dir, '01.png')), false, 'niente PNG di una pagina rotta');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('6 · guardrail: la pagina normale non ha problemi; l\'area sicura è dentro la pagina', () => {
  assert.ok(AREA_SICURA.x0 >= 60 && AREA_SICURA.x1 <= 1020 && AREA_SICURA.y0 >= 100 && AREA_SICURA.y1 <= 1350);
});

test('2 · conto: le date non contano mai, le metriche vere sì', () => {
  for (const d of ['16 dicembre', 'dicembre 2024', '3 dic', 'lunedì 3', '12/10/2024', '1979', 'nel 2010', '80 d.C.', '44 a.C.']) {
    assert.ok(èData(d), `${d} è una data`);
    assert.equal(numeroDaContare(d), null, `${d} non si conta`);
  }
  for (const [m, v] of [['196 concorrenti', 196], ['1.500 anni', 1500], ['5 mln $', 5], ['275.000', 275000], ['1,2 miliardi', 1.2]]) {
    assert.equal(numeroDaContare(m)?.valore, v, `${m} si conta`);
    assert.equal(numeroDaContare(m).testo, m);
  }
});

test('2 · frame 0.0s: il conto parte da un valore leggibile, mai da 0', () => {
  assert.ok(PARTENZA_CONTO >= 0.5 && PARTENZA_CONTO < 1);
  assert.ok(CONTO.inizio + CONTO.durata <= 0.6 + 1e-9, 'il conto arriva al valore finale entro 0,6 s');
});

test('2 · frame 0.0s: titolo vuoto, cifra a zero o pagina nera fermano il video', async () => {
  const pagina = (r) => ({ evaluate: async () => r });
  const grande = Buffer.alloc(60_000);
  await controllaPrimoFotogramma(pagina(''), grande); // ok
  await assert.rejects(controllaPrimoFotogramma(pagina('titolo vuoto'), grande), /non leggibile: titolo vuoto/);
  await assert.rejects(controllaPrimoFotogramma(pagina('cifra vuota o a zero («0 anni»)'), grande), /a zero/);
  await assert.rejects(controllaPrimoFotogramma(pagina(''), Buffer.alloc(5_000)), /quasi nero/);
});

test('2 · anima: video vero, frame 0 leggibile e cifra finale uguale alla slide (tre.js + ffmpeg)', { timeout: 240_000 }, async (t) => {
  const { animaPagine } = await import('./anima.mjs');
  const { spawnSync } = await import('node:child_process');
  if (spawnSync('ffmpeg', ['-version']).status !== 0) { t.skip('niente ffmpeg'); return; }
  const b = await conBrowser(t); if (!b) return; await b.close();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-a-'));
  fs.mkdirSync(path.join(dir, 'jpg'));
  try {
    const sc = { slide: [{ layout: 'dato', data: '80 d.C.', numero: '1.500 anni', titolo: 'di spettacoli', testo: 'Si parte.' }, { layout: 'dato', data: '16 dicembre', numero: '16 dicembre', titolo: 'il giorno' }] };
    const log = []; const fatti = await animaPagine(sc, dir, { log: (m) => log.push(m) });
    assert.deepEqual(fatti, ['01.mp4', '02.mp4'], log.join(' | '));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('3 · timeline solo con ≥2 date vere; mai un pallino isolato; il kicker non fa più da data', () => {
  const dato = { layout: 'dato', data: '16 dicembre', numero: '196', titolo: 'concorrenti' };
  assert.equal(contestoDeck([dato, { layout: 'dato', titolo: 'x' }]).date, 1);
  assert.equal(contestoDeck([dato, { ...dato, data: '1998' }]).date, 2);
  assert.doesNotMatch(htmlSlide(dato, 1, 6, 0, { date: 1 }), /class="barra"/);
  assert.match(htmlSlide(dato, 1, 6, 0, { date: 2 }), /class="barra"/);
  const pieno = { layout: 'ritaglio', kicker: 'Anfiteatro Flavio', titolo: 'Cento giorni', testo: 'Una frase. Un\'altra frase.' };
  assert.doesNotMatch(htmlSlide(pieno, 2, 6, 0, { date: 5 }), /class="barra"/, 'una pagina senza data non ha barra, nemmeno con il kicker');
  assert.match(htmlSlide(pieno, 2, 6, 0, { date: 5 }), /class="kicker">Anfiteatro Flavio/);
});

test('3 · indicatore di scorrimento: su tutte le slide tranne l\'ultima, mai su una sola', () => {
  const layout = ['copertina', 'dato', 'ritaglio', 'ritaglio', 'dato', 'verdetto'];
  const con = layout.map((l, i) => /class="rimando"/.test(htmlSlide({ layout: l, titolo: 'x', testo: 'a. b.' }, i, 6)));
  assert.deepEqual(con, [true, true, true, true, true, false]);
});

test('3 · palette: niente azzurro acciaio nel foglio di stile (numeri, barra, bordi, sfondi)', () => {
  assert.doesNotMatch(CSS, /127,\s*166,\s*201|var\(--ardesia\)/);
  assert.match(CSS, /\.numero \{[^}]*color: var\(--testo\)/);
});

test('3 · foto: deck misto colore + seppia/grigio → tutte in bianco e nero; deck omogeneo resta com\'è', () => {
  const colore = statistiche(pix(100, [200, 60, 40])).tipo, seppia = statistiche(pix(100, [150, 120, 85])).tipo, grigio = statistiche(pix(100, [120, 120, 120])).tipo;
  assert.deepEqual([colore, seppia, grigio], ['colore', 'virata', 'grigia']);
  const st = (tipo, lum = 0.5) => ({ tipo, lum, sat: 0.3 });
  assert.ok(decidiTrattamento([st('colore'), st('virata')]).every((x) => x.grigio));
  assert.ok(decidiTrattamento([st('colore'), st('grigia')]).every((x) => x.grigio));
  assert.ok(decidiTrattamento([st('colore'), st('colore')]).every((x) => !x.grigio));
  assert.ok(decidiTrattamento([st('virata'), st('virata')]).every((x) => !x.grigio));
});

test('5 · foto scure: recupero leggero con tetto; foto normali intatte', () => {
  const [buia, giusta, nera] = decidiTrattamento([{ tipo: 'colore', lum: 0.18 }, { tipo: 'colore', lum: 0.45 }, { tipo: 'colore', lum: 0.01 }]);
  assert.ok(buia.recuperata && buia.gain > 1 && buia.gain <= GAIN_MAX && buia.contrasto <= CONTRASTO_MAX);
  assert.deepEqual([giusta.gain, giusta.contrasto, giusta.recuperata], [1, 1, false]);
  assert.equal(nera.gain, GAIN_MAX, 'mai oltre il tetto');
});

test('5 · scrim della copertina: gradiente scuro forte dietro il testo e ombra sul testo', () => {
  const m = CSS.match(/\.copertina \.sfumatura \{[^}]*background: linear-gradient\(([^;]*)\); \}/);
  assert.ok(m, 'gradiente della copertina');
  const alfa = [...m[1].matchAll(/rgba\(20,20,22,(\.\d+)\)/g)].map((x) => Number(x[1]));
  assert.ok(Math.max(...alfa) >= 0.9, 'dietro il titolo la copertura supera il 90%');
  assert.match(CSS, /\.copertina \.titolo[^{]*\{ text-shadow/);
});

test('4 · oro pulito: la punteggiatura finale resta fuori dall\'evidenziazione', () => {
  assert.equal(markdownHtml('Il **Colosseo.** Poi'), 'Il <strong class="pt">Colosseo</strong>. Poi');
  assert.equal(markdownHtml('**«9.000 animali»;** e'), '«<strong class="pt">9.000 animali</strong>»; e');
  assert.equal(markdownHtml('**ciao!?** sì'), '<strong class="pt">ciao</strong>!? sì');
  assert.equal(markdownHtml('**"ok"**'), '&quot;<strong class="pt">ok</strong>&quot;');
  assert.equal(markdownHtml('**R&D**'), '<strong>R&amp;D</strong>');
  assert.equal(markdownHtml('**9.000**'), '<strong>9.000</strong>');
  assert.equal(titoloHtml('Era davvero intrattenimento?', ['intrattenimento?']), 'Era davvero <span class="oro pt">intrattenimento</span>?');
  assert.equal(titoloHtml('Dei «giochi».', ['«giochi».']), 'Dei «<span class="oro pt">giochi</span>».');
});
