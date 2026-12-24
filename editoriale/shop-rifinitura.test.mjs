// Shop allineato all'Editoriale (11/12): parole intere, guardia pre-export con motivo chiaro (senza testi: repo pubblico),
// foto vere dei prodotti (mai bianco e nero), recupero delle scure/piatte, UI coerente. Prove col browser: si saltano dove non c'è.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { assegnaFoto, cssShop, htmlShop, normalizzaScheda, renderizzaShop, slideShop } from './shop.mjs';
import { decidiTrattamento, statistiche, SD_MIN } from './foto.mjs';

const SCHEDA = { nome_pulito: 'Microfono Prova X1', gancio: 'Un gancio onesto', verdetto: 'Va bene così', descrizione: 'Funziona così, senza giri.', dati: [{ etichetta: 'Audio', valore: '48 kHz' }, { etichetta: 'Presa', valore: 'USB-C' }, { etichetta: 'Peso', valore: '300 g' }],
  pro: ['Suono pulito'], contro: ['Cavo corto'], fonte_giudizi: ['recensioni'], stelle: 4.5, recensioni: 120, prezzo: '59,99 €' };
const PUNTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
// le foto di prova sono punti da 1 px: le misure vere si provano in immagini.test.mjs e qa.test.mjs
const FINTE = { analizza: async (f) => f.map(() => ({ w: 1080, h: 1920, barraStato: false, testo: { righe: 0, area: 0 } })), simili: async () => [] };
const posti = (immagine = PUNTO) => assegnaFoto([{ immagine, pulita: true, video: true, analisi: { w: 1080, h: 1920, volti: [], fuoco: [0.5, 0.5], bordo: { colore: [0, 0, 0], uniforme: 0 }, luce: 60 }, prodotto: [0.4, 0.4, 0.2, 0.2] }]);
const pix = (n, [r, g, b]) => Uint8ClampedArray.from({ length: n * 4 }, (_, k) => [r, g, b, 255][k % 4]);
async function browser(t) {
  const { apriBrowser } = await import('./render.mjs');
  try { return await apriBrowser(); } catch { t.skip('niente browser qui'); return null; }
}

test('Shop: CSS con parole intere; indicatore di pagina uguale su tutte le slide', () => {
  const css = cssShop();
  assert.match(css, /overflow-wrap:\s*normal/);
  assert.doesNotMatch(css, /word-break:break-word|overflow-wrap:(anywhere|break-word)/);
  const s = normalizzaScheda(SCHEDA, 1);
  const sl = slideShop(s, posti());
  const con = sl.map((x, i) => /class="contatore"><b>\d\d<\/b>\/\d\d</.test(htmlShop(x, s, i, sl.length)));
  assert.ok(con.every(Boolean), 'il contatore «NN / NN» c\'è su tutte le slide');
  assert.ok(!sl.some((x, i) => /class="rimando"/.test(htmlShop(x, s, i, sl.length))), 'nessun indicatore di scorrimento su alcune sole slide');
  assert.doesNotMatch(css, /201,162,39/, 'niente oro fuori palette');
});

test('Shop: titolo con parola lunghissima rimpicciolito, mai spezzato; testo fuori zone bloccato con motivo senza testi', { timeout: 120_000 }, async (t) => {
  const b = await browser(t); if (!b) return; await b.close();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-r-'));
  try {
    const lungo = normalizzaScheda({ ...SCHEDA, gancio: "L'INTRATTENIMENTOOOOO totale" }, 1);
    const pagine = await renderizzaShop(slideShop(lungo, posti()), { ...lungo, verificata: true }, dir, FINTE);
    assert.equal(pagine.length, 5);
    // una parola che non entra nemmeno a metà corpo → pagina bloccata, motivo chiaro e nessun testo del prodotto
    const rotto = normalizzaScheda({ ...SCHEDA, gancio: 'W'.repeat(60) }, 1);
    await assert.rejects(renderizzaShop(slideShop(rotto, posti()), { ...rotto, verificata: true }, dir, FINTE), (e) => {
      assert.match(e.message, /^pagina 1 da non esportare: .*(spezzat|più largo|fuori|righe)/);
      assert.ok(!e.message.includes('WWW') && !e.message.includes('Microfono'), 'nessun testo nel messaggio');
      return true;
    });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Shop: foto del prodotto a colori veri (mai bianco e nero), scura o piatta recuperata a tetto', () => {
  const colore = statistiche(pix(100, [200, 60, 40])), grigia = statistiche(pix(100, [120, 120, 120])), seppia = statistiche(pix(100, [150, 120, 85]));
  // l'Editoriale con un deck misto va in bianco e nero; lo Shop mai
  assert.ok(decidiTrattamento([colore, seppia, grigia]).every((x) => x.grigio));
  assert.ok(decidiTrattamento([colore, seppia, grigia], { uniforma: false }).every((x) => !x.grigio));
  // scura: recupero a tetto; piatta: contrasto a tetto solo se richiesto; normale: intatta
  const scura = { tipo: 'colore', lum: 0.15, sd: 0.2 }, piatta = { tipo: 'colore', lum: 0.5, sd: 0.04 }, giusta = { tipo: 'colore', lum: 0.5, sd: 0.25 };
  const [a, b, c] = decidiTrattamento([scura, piatta, giusta], { uniforma: false, piatte: true });
  assert.ok(a.recuperata && a.gain > 1 && a.gain <= 1.6);
  // scura ma con luci già piene (viso illuminato, neon): non si schiarisce, brucerebbe
  const neon = decidiTrattamento([{ tipo: 'colore', lum: 0.17, sd: 0.24, alte: 0.97 }], { uniforma: false, piatte: true })[0];
  assert.ok(neon.gain <= 1.02 && !(neon.gain === 1 && neon.contrasto > 1));
  assert.ok(b.recuperata && b.gain === 1 && b.contrasto > 1 && b.contrasto <= 1.15);
  assert.deepEqual([c.gain, c.contrasto, c.recuperata], [1, 1, false]);
  assert.ok(!decidiTrattamento([piatta], { uniforma: false })[0].recuperata, 'senza «piatte» non si tocca');
  assert.ok(SD_MIN < 0.2);
});

test('Shop: render vero con foto prodotto scura e a colori; i colori restano colori', { timeout: 180_000 }, async (t) => {
  const b = await browser(t); if (!b) return; await b.close();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-f-'));
  try {
    const scura = path.join(dir, 'scura.jpg');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x3a1010:s=1080x1920', '-frames:v', '1', scura]); // rosso molto scuro
    const s = normalizzaScheda(SCHEDA, 1);
    const pagine = await renderizzaShop(slideShop(s, posti(`data:image/jpeg;base64,${fs.readFileSync(scura).toString('base64')}`)), { ...s, verificata: true }, dir);
    assert.equal(pagine.length, 5);
    const sharpOut = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(dir, '01.png'), '-vf', 'crop=200:200:100:600,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' });
    const [r, g, bl] = sharpOut;
    assert.ok(r > g + 8 && r > bl + 8, `resta rossastra (${r},${g},${bl}), non grigia`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
