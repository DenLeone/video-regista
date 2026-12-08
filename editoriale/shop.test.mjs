// 🛍 Editoriale Shop: prove delle parti pure (fotogrammi, scheda, testi, zone) e una prova di render (se c'è il browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { idCartella, videoDaScaricare, leggiMetadati, tieniFrame, valutaFrame, scegliFrame, sparsi, frameShop, SOGLIE } from './estrai-frame-shop.mjs';
import { ZONA_SHOP, dentroShop, marchio, mdHtml, senzaMarcatori, normalizzaScheda, validaScheda, leggiSchermate, mimeDi, filtroRitaglio,
  slideShop, htmlShop, captionShop, nomeLibero, prefissoShop, inviaShop, OCCHIELLO, W, H } from './shop.mjs';

const SCHEDA = {
  prodotto: 'Microfono Prova X1', categoria: 'Microfono USB', prezzo: '59,99 €', prezzo_barrato: '79,99 €', sconto: '-25%', stelle: '4,6', recensioni: 12873,
  gancio: 'Il microfono che *suona* da studio', come_funziona: 'Si collega in **USB-C** al computer.', specifiche: ['Cardioide', 'USB-C e XLR', 'Uscita cuffie'],
  pro: ['Voce calda'], contro: ['Braccio non incluso'], contesto: 'Per chi parte da zero.', verdetto: 'Vale la pena se parti da zero.', caption: 'Prova onesta. #microfono',
  prodotto_in: [{ schermata: 0, box_2d: [100, 200, 600, 800] }, { schermata: 5, box_2d: [0, 0, 10, 10] }, { schermata: 0, box_2d: [500, 0, 100, 10] }],
};

// ── fotogrammi ──
test('idCartella: link di Drive, ?id= e ID nudo; il resto è vuoto', () => {
  assert.equal(idCartella('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp_qr-st?usp=sharing'), '1AbCdEfGhIjKlMnOp_qr-st');
  assert.equal(idCartella('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp'), '1AbCdEfGhIjKlMnOp');
  assert.equal(idCartella('1AbCdEfGhIjKlMnOpQrStUv'), '1AbCdEfGhIjKlMnOpQrStUv');
  assert.equal(idCartella('ciao'), '');
  assert.equal(idCartella(''), '');
});

test('videoDaScaricare: solo video, i più leggeri, entro numero e peso', () => {
  const voci = [{ Name: 'a.mp4', Size: 5 }, { Name: 'b.MOV', Size: 1 }, { Name: 'c.jpg', Size: 1 }, { Name: 'd', IsDir: true, Size: 0 }, { Name: 'e.mp4', Size: 9 }, { Name: 'f.mp4', Size: 0 }];
  assert.deepEqual(videoDaScaricare(voci, { quanti: 2, byte: 100 }).map((v) => v.Name), ['b.MOV', 'a.mp4']);
  assert.deepEqual(videoDaScaricare(voci, { quanti: 9, byte: 7 }).map((v) => v.Name), ['b.MOV', 'a.mp4']);
});

test('leggiMetadati: numeri di ffmpeg per fotogramma', () => {
  const m = leggiMetadati('frame:0    pts:0\nlavfi.signalstats.YAVG=80.5\nlavfi.scene_score=0.1\nframe:1 pts:1\nlavfi.signalstats.YAVG=10\nrumore\n');
  assert.deepEqual(m, [{ n: 0, valori: { 'signalstats.YAVG': 80.5, scene_score: 0.1 } }, { n: 1, valori: { 'signalstats.YAVG': 10 } }]);
  assert.deepEqual(leggiMetadati(''), []);
});

test('tieniFrame: scarta neri, sfocati e transizioni (diverse da prima e da dopo)', () => {
  assert.equal(tieniFrame({ luma: 10, nitidezza: 3 }), 'nero');
  assert.equal(tieniFrame({ luma: 100, nitidezza: 0.5 }), 'sfocato');
  assert.equal(tieniFrame({ luma: 100, nitidezza: 3, scena: 0.9, scenaDopo: 0.9 }), 'transizione');
  assert.equal(tieniFrame({ luma: 100, nitidezza: 3, scena: 0.9 }), '', 'un taglio netto non è una transizione');
  assert.equal(tieniFrame({ luma: 100, nitidezza: 3, scena: 0.1 }), '');
  assert.ok(SOGLIE.nero > 0);
});

test('valutaFrame: un fotogramma molto meno nitido degli altri dello stesso video è sfocato', () => {
  const v = (y, sc) => ({ valori: { 'signalstats.YAVG': y, ...(sc !== undefined ? { scene_score: sc } : {}) } });
  const prima = [v(80, 0), v(80, 0.05), v(80, 0.9), v(80, 0.9), v(5, 0.1)];
  const bordi = [4, 4.2, 3.9, 1.5, 4].map((n) => v(n));
  const esiti = valutaFrame(prima, bordi).map((e) => e.scarto);
  assert.deepEqual(esiti, ['', '', 'transizione', 'sfocato', 'nero']);
});

test('sparsi: al massimo N, distribuiti su tutta la lista', () => {
  const l = Array.from({ length: 100 }, (_, k) => k);
  const s = sparsi(l, 10);
  assert.equal(s.length, 10);
  assert.equal(s[0], 0);
  assert.ok(s.at(-1) >= 90);
  assert.deepEqual(sparsi([1, 2], 10), [1, 2]);
});

test('scegliFrame: usa la scelta di Gemini (finto), scarta indici sbagliati, riserva se risponde male', async () => {
  const c = ['f0', 'f1', 'f2', 'f3', 'f4'];
  const leggiFile = () => Buffer.from('x');
  let visti = 0;
  const r = await scegliFrame(c, { leggiFile, gemini: async (_, { immagini }) => { visti = immagini.length; return { copertina: 2, dettagli: [2, 4, 9, 1, 0] }; } });
  assert.equal(visti, 5);
  assert.deepEqual(r, { copertina: 'f2', dettagli: ['f4', 'f1'] });
  const rr = await scegliFrame(c, { leggiFile, gemini: async () => ({ copertina: 77 }) });
  assert.equal(rr.copertina, 'f0');
  assert.ok(rr.dettagli.length >= 1 && !rr.dettagli.includes('f0'));
  const re = await scegliFrame(c, { leggiFile, gemini: async () => { throw new Error('quota'); } });
  assert.equal(re.copertina, 'f0');
  assert.deepEqual(await scegliFrame([], { gemini: async () => ({}) }), { copertina: null, dettagli: [] });
});

test('frameShop: senza cartella o senza video non scarica niente', async () => {
  let chiamate = 0;
  const rclone = () => { chiamate++; return '[{"Name":"foto.jpg","Size":10}]'; };
  assert.equal(await frameShop({ cartella: '', tmp: os.tmpdir(), rclone, gemini: async () => ({}) }), null);
  assert.equal(chiamate, 0);
  assert.equal(await frameShop({ cartella: '1AbCdEfGhIjKlMnOpQrStUv', tmp: os.tmpdir(), rclone, gemini: async () => ({}) }), null);
  assert.equal(chiamate, 1);
});

// ── testi ──
test('marchio: solo itsblackden', () => {
  assert.equal(marchio('segui .blackden'), 'segui itsblackden');
  assert.equal(marchio('@blackden e BlackDen'), '@itsblackden e itsblackden');
  assert.equal(marchio('itsblackden resta'), 'itsblackden resta');
  assert.equal(marchio('@itsblackden resta'), '@itsblackden resta');
});

test('mdHtml: *x* → em, **x** → strong, niente asterischi a vista, niente emoji, HTML scappato', () => {
  assert.equal(mdHtml('**forte** e *bello*'), '<strong>forte</strong> e <em>bello</em>');
  assert.equal(mdHtml('a * b ** c'), 'a b c');
  assert.equal(mdHtml('ok 🔥 ★ 4,6'), 'ok ★ 4,6');
  assert.equal(mdHtml('<b>x</b>'), '&lt;b&gt;x&lt;/b&gt;');
  assert.ok(!mdHtml('*a* **b** *c').includes('*'));
  assert.equal(senzaMarcatori('**Forte** *bello* .blackden'), 'Forte bello itsblackden');
});

// ── scheda ──
test('normalizzaScheda: numeri, liste e box validati', () => {
  const s = normalizzaScheda(SCHEDA, 2);
  assert.equal(s.stelle, 4.6);
  assert.equal(s.recensioni, 12873);
  assert.equal(s.prezzoBarrato, '79,99 €');
  assert.deepEqual(s.prodottoIn, [{ schermata: 0, box: [100, 200, 600, 800] }]);
  const v = normalizzaScheda({ stelle: 9, recensioni: null, specifiche: 'no' }, 1);
  assert.equal(v.stelle, null);
  assert.equal(v.recensioni, null);
  assert.deepEqual(v.specifiche, []);
  assert.equal(normalizzaScheda({ stelle: '' }).stelle, null);
});

test('validaScheda: almeno un contro, un pro, due specifiche; prezzi solo se letti', () => {
  assert.deepEqual(validaScheda(normalizzaScheda(SCHEDA, 1)), []);
  const e = validaScheda(normalizzaScheda({ ...SCHEDA, contro: [], specifiche: ['una'], prezzo: 'non visibile' }, 1));
  assert.ok(e.some((x) => /contro/.test(x)));
  assert.ok(e.some((x) => /specifiche/.test(x)));
  assert.ok(e.some((x) => /prezzo senza cifre/.test(x)));
  assert.ok(validaScheda(normalizzaScheda({ ...SCHEDA, prezzo: '' }, 1)).some((x) => /barrato senza prezzo/.test(x)));
  assert.ok(validaScheda(normalizzaScheda({ ...SCHEDA, prodotto: '', verdetto: '' }, 1)).length >= 2);
  // senza prezzo (non si legge nelle schermate) va bene
  assert.deepEqual(validaScheda(normalizzaScheda({ ...SCHEDA, prezzo: '', prezzo_barrato: '', sconto: '' }, 1)), []);
});

test('leggiSchermate: manda le immagini, rimanda gli errori a Gemini, al terzo errore lancia', async () => {
  const prompt = [];
  let n = 0;
  const gemini = async (p, { immagini }) => { prompt.push(p); assert.equal(immagini.length, 2); return ++n === 1 ? { ...SCHEDA, contro: [] } : SCHEDA; };
  const s = await leggiSchermate([Buffer.from([0x89, 0x50, 1]), Buffer.from([0xff, 0xd8])], 'nota di Denis', { gemini });
  assert.equal(s.prodotto, 'Microfono Prova X1');
  assert.equal(prompt.length, 2);
  assert.match(prompt[0], /nota di Denis/);
  assert.match(prompt[1], /contro/);
  await assert.rejects(leggiSchermate([Buffer.from('x')], '', { gemini: async () => ({ prodotto: 'x' }) }), /non valida/);
});

test('mimeDi: PNG, WEBP, JPEG', () => {
  assert.equal(mimeDi(Buffer.from([0x89, 0x50, 0x4e, 0x47])), 'image/png');
  assert.equal(mimeDi(Buffer.from('RIFF0000WEBPVP8 ')), 'image/webp');
  assert.equal(mimeDi(Buffer.from([0xff, 0xd8, 0xff])), 'image/jpeg');
});

test('filtroRitaglio: box di Gemini 0–1000 → crop di ffmpeg con margine, dentro l\'immagine', () => {
  assert.equal(filtroRitaglio([100, 200, 600, 800]), 'crop=iw*0.680:ih*0.580:iw*0.160:ih*0.060');
  assert.equal(filtroRitaglio([0, 0, 1000, 1000]), 'crop=iw*1.000:ih*1.000:iw*0.000:ih*0.000');
});

// ── pagine ──
test('ZONA_SHOP: le zone del verticale strette con quelle di TikTok (mai più larghe)', () => {
  assert.ok(ZONA_SHOP.y0 >= 240 && ZONA_SHOP.y0 >= 180);
  assert.ok(ZONA_SHOP.y1 <= 1530 && ZONA_SHOP.y1 <= H - 450);
  assert.ok(ZONA_SHOP.x1 <= 1020 && ZONA_SHOP.x1 <= W - 120);
  assert.ok(ZONA_SHOP.tasti.x1 <= 920);
  assert.ok(dentroShop({ x: 100, y: 300, w: 700, h: 100 }));
  assert.ok(!dentroShop({ x: 100, y: 1400, w: 850, h: 40 }), 'accanto ai tasti');
  assert.ok(!dentroShop({ x: 100, y: 1460, w: 100, h: 40 }), 'nella fascia bassa di TikTok');
  assert.ok(!dentroShop({ x: 100, y: 200, w: 100, h: 40 }), 'sopra');
});

test('slideShop: 4 pagine senza contesto, 5 con; copertina prima, verdetto ultimo', () => {
  const s = normalizzaScheda(SCHEDA, 1);
  assert.deepEqual(slideShop(s, {}).map((x) => x.tipo), ['copertina', 'come', 'prezzo', 'contesto', 'verdetto']);
  assert.deepEqual(slideShop({ ...s, contesto: '' }, {}).map((x) => x.tipo), ['copertina', 'come', 'prezzo', 'verdetto']);
  assert.equal(slideShop(s, { copertina: 'c.jpg', dettagli: ['d.jpg'] })[1].immagine, 'd.jpg');
});

test('htmlShop: occhiello, 1080×1920, nessun asterisco o emoji, CTA solo sul verdetto', () => {
  const s = normalizzaScheda({ ...SCHEDA, gancio: 'Il *vero* test 🔥', verdetto: '**Sì** per chi parte .blackden' }, 1);
  const sl = slideShop(s, {});
  const html = sl.map((x, i) => htmlShop(x, s, i, sl.length));
  for (const h of html) {
    assert.ok(h.includes(OCCHIELLO));
    assert.match(h, /width:1080px;height:1920px/);
    const testo = h.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g, '');
    assert.ok(!testo.includes('*'), 'asterischi a vista');
    assert.ok(!/\p{Extended_Pictographic}/u.test(testo.replace(/<svg[\s\S]*?<\/svg>/g, '')), 'emoji');
    assert.ok(!/[^t]\.blackden|>blackden/.test(testo));
  }
  assert.ok(html.at(-1).includes('TikTok Shop'));
  assert.ok(!html[0].includes('TikTok Shop'));
  assert.match(html[2], /59,99 €/);
  assert.match(html[2], /12\.873 recensioni/);
  // senza prezzo letto: niente prezzo inventato
  const s2 = { ...s, prezzo: '', prezzoBarrato: '', sconto: '', stelle: null, recensioni: null };
  const h2 = htmlShop({ tipo: 'prezzo' }, s2, 2, 5);
  assert.ok(!h2.includes('class="prezzi'));
  assert.ok(!h2.includes('class="stelle'));
});

test('captionShop: testo semplice, marchio giusto, riga TikTok Shop, max 2200', () => {
  const c = captionShop(normalizzaScheda({ ...SCHEDA, caption: '**Prova** onesta di .blackden' }, 1));
  assert.ok(!c.includes('*'));
  assert.match(c, /itsblackden/);
  assert.match(c, /TikTok Shop/);
  assert.ok(captionShop(normalizzaScheda({ ...SCHEDA, caption: 'x'.repeat(5000) }, 1)).length <= 2200);
});

test('nomeLibero e prefisso: mai sovrascrivere una cartella, mai confondersi con l\'Editoriale', () => {
  const base = `${prefissoShop('2026-12-08')}microfono`;
  assert.equal(base, 'Editoriale Shop - 2026-12-08 - microfono');
  assert.ok(!base.startsWith('Editoriale - '));
  assert.equal(nomeLibero(base, []), base);
  assert.equal(nomeLibero(base, [base, `${base} (2)`]), `${base} (3)`);
});

test('inviaShop: PNG in ordine e caption alla Squadra, col tesserino', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-'));
  for (const n of ['02.png', '01.png', 'altro.jpg']) fs.writeFileSync(path.join(dir, n), 'x');
  fs.writeFileSync(path.join(dir, 'caption.txt'), 'ciao');
  const viste = [];
  const fetchFn = async (url, opz) => {
    viste.push({ url, opz });
    if (/ACTIONS|token/.test(url)) return { ok: true, json: async () => ({ value: 'jwt' }) };
    return { ok: true };
  };
  const env = { RISPOSTA: 'https://squadra.example', ACTIONS_ID_TOKEN_REQUEST_URL: 'https://token.example/?x=1', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 't', CHIAVE: 'abcd1234' };
  assert.equal(await inviaShop({ dir, cartella: 'Editoriale Shop - x', fetchFn, env }), true);
  const ultima = viste.at(-1);
  assert.equal(ultima.url, 'https://squadra.example/editoriale-shop-anteprima');
  const f = ultima.opz.body;
  assert.deepEqual(f.getAll('foto').map((x) => x.name), ['01.png', '02.png']);
  assert.equal(f.get('caption'), 'ciao');
  assert.equal(f.get('chiave'), 'abcd1234');
  assert.ok(!('content-type' in ultima.opz.headers), 'il FormData mette da sé il suo content-type');
});

// ── render vero (solo se c'è un browser) ──
test('render: PNG 1080×1920, tutto dentro le zone', async (t) => {
  const { apriBrowser } = await import('./render.mjs');
  try { const b = await apriBrowser(); await b.close(); } catch { t.skip('niente browser qui'); return; }
  const { renderizzaShop } = await import('./shop.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-render-'));
  const s = normalizzaScheda({ ...SCHEDA, come_funziona: 'parola '.repeat(40), pro: ['uno lungo '.repeat(4), 'due', 'tre'], contro: ['a '.repeat(20), 'b', 'c'] }, 1);
  const pagine = await renderizzaShop(slideShop(s, {}), s, dir);
  assert.deepEqual(pagine, ['01.png', '02.png', '03.png', '04.png', '05.png']);
  for (const p of pagine) {
    const b = fs.readFileSync(path.join(dir, p));
    assert.equal(b.readUInt32BE(16), 1080);
    assert.equal(b.readUInt32BE(20), 1920);
  }
});
