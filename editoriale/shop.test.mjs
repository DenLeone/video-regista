// 🛍 Editoriale Shop: prove delle parti pure (fotogrammi, scheda, testi, zone) e una prova di render (se c'è il browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { idCartella, videoDaScaricare, leggiMetadati, tieniFrame, valutaFrame, scegliFrame, sceltaValida, sparsi, frameShop, SOGLIE,
  tipoClip, quotaVoce, varianzaLaplaciano, nitidezzeGrezze, PROMPT_FRAME, LATO_GRIGIO } from './estrai-frame-shop.mjs';
import { ZONA_SHOP, dentroShop, marchio, mdHtml, senzaMarcatori, normalizzaScheda, validaScheda, leggiSchermate, pulisciNome, metrico, badgeChiave, cssShop, mimeDi, filtroRitaglio,
  slideShop, htmlShop, captionShop, nomeLibero, prefissoShop, inviaShop, OCCHIELLO, W, H } from './shop.mjs';

const SCHEDA = {
  prodotto: 'Microfono Prova X1', nome_pulito: 'Microfono Prova X1 USB-C', dati_chiave: ['USB-C', '48 kHz', '24 bit'], categoria: 'Microfono USB', prezzo: '59,99 €', prezzo_barrato: '79,99 €', sconto: '-25%', stelle: '4,6', recensioni: 12873,
  gancio: 'Il microfono che *suona* da studio', come_funziona: 'Si collega in **USB-C** al computer.', specifiche: ['Cardioide', 'USB-C e XLR', 'Uscita cuffie'],
  pro: ['Voce calda'], contro: ['Braccio non incluso'], contesto: 'Per chi parte da zero.', verdetto: 'Vale la pena se parti da zero.', caption: 'Prova onesta. #microfono',
  foto_prodotto: { schermata: 0, box_2d: [100, 200, 600, 800] },
};

// ── fotogrammi ──
test('idCartella: link di Drive, ?id= e ID nudo; il resto è vuoto', () => {
  assert.equal(idCartella('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp_qr-st?usp=sharing'), '1AbCdEfGhIjKlMnOp_qr-st');
  assert.equal(idCartella('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp'), '1AbCdEfGhIjKlMnOp');
  assert.equal(idCartella('1AbCdEfGhIjKlMnOpQrStUv'), '1AbCdEfGhIjKlMnOpQrStUv');
  assert.equal(idCartella('ciao'), '');
  assert.equal(idCartella(''), '');
});

test('videoDaScaricare: solo video; il più pesante fuori da B-roll/ (il parlato) prima, poi i più leggeri, entro numero e peso', () => {
  const voci = [{ Name: 'a.mp4', Size: 5 }, { Name: 'b.MOV', Size: 1 }, { Name: 'c.jpg', Size: 1 }, { Name: 'd', IsDir: true, Size: 0 }, { Name: 'e.mp4', Size: 9 }, { Name: 'f.mp4', Size: 0 },
    { Name: 'g.mp4', Path: 'B-roll/g.mp4', Size: 50 }];
  assert.deepEqual(videoDaScaricare(voci, { quanti: 2, byte: 100 }).map((v) => v.Name), ['e.mp4', 'b.MOV']);
  assert.deepEqual(videoDaScaricare(voci, { quanti: 9, byte: 7 }).map((v) => v.Name), ['a.mp4', 'b.MOV']);
  assert.deepEqual(videoDaScaricare(voci, { quanti: 9, byte: 1000 }).map((v) => v.Name), ['e.mp4', 'b.MOV', 'a.mp4', 'g.mp4']);
});

test('tipoClip: B-roll se in B-roll/, senza audio o corto; parlato se lungo e con voce', () => {
  assert.equal(tipoClip({ percorso: 'B-roll/x.mp4', durata: 60, voce: 0.9 }), 'broll');
  assert.equal(tipoClip({ percorso: 'x.mp4', durata: 60, voce: null }), 'broll', 'senza audio');
  assert.equal(tipoClip({ percorso: 'x.mp4', durata: 8, voce: 0.9 }), 'broll', 'corto');
  assert.equal(tipoClip({ percorso: 'x.mp4', durata: 60, voce: 0.1 }), 'broll', 'senza voce');
  assert.equal(tipoClip({ percorso: 'x.mp4', durata: 45, voce: 0.7 }), 'parlato');
});

test('quotaVoce: 1 − silenzio/durata da silencedetect; silenzio aperto fino alla fine; null senza audio', () => {
  assert.equal(quotaVoce('lavfi.silence_start=2\nlavfi.silence_end=4\nlavfi.silence_duration=2\n', 20), 0.9);
  assert.equal(quotaVoce('[silencedetect] silence_start: 0\n[silencedetect] silence_end: 5 | silence_duration: 5\n[silencedetect] silence_start: 15\n', 20), 0.5);
  assert.equal(quotaVoce('', 10), 1);
  assert.equal(quotaVoce('Stream specifier :a matches no streams', 10), null);
  assert.equal(quotaVoce('x', 0), null);
});

test('nitidezza: la varianza del Laplaciano cala con la sfocatura, una per fotogramma dal grezzo', () => {
  const lato = 32;
  const scacchi = Buffer.alloc(lato * lato);
  for (let y = 0; y < lato; y++) for (let x = 0; x < lato; x++) scacchi[y * lato + x] = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? 230 : 20;
  const sfoca = (b) => { // media 5×5
    const o = Buffer.alloc(b.length);
    for (let y = 0; y < lato; y++) for (let x = 0; x < lato; x++) {
      let t = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < lato && xx >= 0 && xx < lato) { t += b[yy * lato + xx]; n++; } }
      o[y * lato + x] = Math.round(t / n);
    }
    return o;
  };
  const netto = varianzaLaplaciano(scacchi, lato, lato), mosso = varianzaLaplaciano(sfoca(scacchi), lato, lato);
  assert.ok(netto > 4 * mosso, `${netto} contro ${mosso}`);
  assert.equal(varianzaLaplaciano(Buffer.alloc(lato * lato, 128), lato, lato), 0, 'piatto');
  const n = nitidezzeGrezze(Buffer.concat([scacchi, sfoca(scacchi), Buffer.alloc(10)]), lato);
  assert.equal(n.length, 2, 'un valore per fotogramma intero');
  assert.ok(n[0] > n[1]);
  assert.ok(LATO_GRIGIO >= 256);
});

test('leggiMetadati: numeri di ffmpeg per fotogramma', () => {
  const m = leggiMetadati('frame:0    pts:0\nlavfi.signalstats.YAVG=80.5\nlavfi.scene_score=0.1\nframe:1 pts:1\nlavfi.signalstats.YAVG=10\nrumore\n');
  assert.deepEqual(m, [{ n: 0, valori: { 'signalstats.YAVG': 80.5, scene_score: 0.1 } }, { n: 1, valori: { 'signalstats.YAVG': 10 } }]);
  assert.deepEqual(leggiMetadati(''), []);
});

test('tieniFrame: scarta neri, sfocati e transizioni (diverse da prima e da dopo)', () => {
  assert.equal(tieniFrame({ luma: 10, nitidezza: 300 }), 'nero');
  assert.equal(tieniFrame({ luma: 100, nitidezza: SOGLIE.nitidezza - 1 }), 'sfocato');
  assert.equal(tieniFrame({ luma: 100, nitidezza: 300, scena: 0.9, scenaDopo: 0.9 }), 'transizione');
  assert.equal(tieniFrame({ luma: 100, nitidezza: 300, scena: 0.9 }), '', 'un taglio netto non è una transizione');
  assert.equal(tieniFrame({ luma: 100, nitidezza: 300, scena: 0.1 }), '');
  assert.ok(SOGLIE.nero > 0);
});

test('valutaFrame: un fotogramma molto meno nitido degli altri dello stesso video è sfocato', () => {
  const v = (y, sc) => ({ valori: { 'signalstats.YAVG': y, ...(sc !== undefined ? { scene_score: sc } : {}) } });
  const prima = [v(80, 0), v(80, 0.05), v(80, 0.9), v(80, 0.9), v(5, 0.1)];
  // 320 netto, 100 mosso: sopra la soglia assoluta ma sotto 0,45 × la mediana del video
  const esiti = valutaFrame(prima, [330, 320, 310, 100, 320]).map((e) => e.scarto);
  assert.deepEqual(esiti, ['', '', 'transizione', 'sfocato', 'nero']);
  assert.deepEqual(valutaFrame([v(80), v(80)], [5, 6]).map((e) => e.scarto), ['sfocato', 'sfocato'], 'tutto mosso: sotto la soglia assoluta');
});

test('sparsi: al massimo N, distribuiti su tutta la lista', () => {
  const l = Array.from({ length: 100 }, (_, k) => k);
  const s = sparsi(l, 10);
  assert.equal(s.length, 10);
  assert.equal(s[0], 0);
  assert.ok(s.at(-1) >= 90);
  assert.deepEqual(sparsi([1, 2], 10), [1, 2]);
});

test('sceltaValida: mai un fotogramma con sottotitoli o scritte; copertina solo dal parlato; dettagli dal B-roll', () => {
  const tipi = ['parlato', 'parlato', 'parlato', 'broll', 'broll', 'broll'];
  // 1 e 4 hanno i sottotitoli: Gemini li sceglie lo stesso, si scartano
  assert.deepEqual(sceltaValida({ con_testo: [1, 4], frame_copertina: 1, frame_dettaglio: [4, 3] }, tipi), { copertina: null, dettagli: [3] });
  assert.deepEqual(sceltaValida({ con_testo: [], frame_copertina: 3, frame_dettaglio: [0, 5, 3, 4] }, tipi), { copertina: null, dettagli: [5, 3] }, 'copertina dal B-roll no, dettagli dal parlato no se c\'è B-roll');
  assert.deepEqual(sceltaValida({ frame_copertina: 2, frame_dettaglio: [2, 9, -1, 'x'] }, tipi), { copertina: 2, dettagli: [] });
  // senza B-roll i dettagli vengono dal parlato, mai la copertina
  assert.deepEqual(sceltaValida({ con_testo: [0], frame_copertina: 1, frame_dettaglio: [0, 1, 2] }, ['parlato', 'parlato', 'parlato']), { copertina: 1, dettagli: [2] });
  assert.deepEqual(sceltaValida(null, tipi), { copertina: null, dettagli: [] });
  const p = PROMPT_FRAME(tipi);
  assert.match(p, /sottotitoli/);
  assert.match(p, /parlato[^\n]*0, 1, 2/);
  assert.match(p, /60%/);
});

test('scegliFrame: usa la scelta di Gemini (finto) sui file; se Gemini non risponde niente fotogrammi (foto dello shop)', async () => {
  const c = ['p0', 'p1', 'b2', 'b3', 'b4'].map((file) => ({ file, tipo: file[0] === 'p' ? 'parlato' : 'broll' }));
  const leggiFile = () => Buffer.from('x');
  let visti = 0, prompt = '';
  const r = await scegliFrame(c, { leggiFile, gemini: async (pr, { immagini }) => { visti = immagini.length; prompt = pr; return { con_testo: [2], frame_copertina: 1, frame_dettaglio: [2, 4, 9, 3, 0] }; } });
  assert.equal(visti, 5);
  assert.match(prompt, /B-roll[^\n]*2, 3, 4/);
  assert.deepEqual(r, { copertina: 'p1', dettagli: ['b4', 'b3'] });
  assert.deepEqual(await scegliFrame(c, { leggiFile, gemini: async () => { throw new Error('quota'); } }), { copertina: null, dettagli: [] });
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

test('frameShop: scarica anche dalle sottocartelle (B-roll/) col percorso intero', async () => {
  const chiamate = [];
  const rclone = (...a) => { chiamate.push(a); if (a[0] === 'lsjson') return JSON.stringify([{ Name: 'p.mp4', Path: 'p.mp4', Size: 9 }, { Name: 'b.mp4', Path: 'B-roll/b.mp4', Size: 3 }]); throw new Error('finto'); };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-frame-'));
  assert.equal(await frameShop({ cartella: '1AbCdEfGhIjKlMnOpQrStUv', tmp, rclone, gemini: async () => ({}) }), null);
  assert.ok(chiamate[0].includes('-R'));
  const copie = chiamate.filter((a) => a[0] === 'copyto').map((a) => a[1]);
  assert.equal(copie.length, 2);
  assert.ok(copie.some((c) => c.endsWith(':B-roll/b.mp4')), copie.join(' '));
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
  assert.deepEqual(s.fotoProdotto, { schermata: 0, box: [100, 200, 600, 800] });
  assert.equal(normalizzaScheda({ ...SCHEDA, foto_prodotto: { schermata: 5, box_2d: [0, 0, 10, 10] } }, 2).fotoProdotto, null, 'schermata che non c\'è');
  assert.equal(normalizzaScheda({ ...SCHEDA, foto_prodotto: { schermata: 0, box_2d: [500, 0, 100, 10] } }, 2).fotoProdotto, null, 'box rovesciato');
  assert.equal(s.nomePulito, 'Microfono Prova X1 USB-C');
  assert.deepEqual(s.datiChiave, ['USB-C', '48 kHz', '24 bit']);
  const imp = normalizzaScheda({ ...SCHEDA, specifiche: ['Cavo 6 ft', 'Peso 12 oz', '3 in 1'], come_funziona: 'Largo 4 in, pesa 2 lbs.' }, 1);
  assert.deepEqual(imp.specifiche, ['Cavo 1,83 m', 'Peso 340 g', '3 in 1']);
  assert.equal(imp.comeFunziona, 'Largo 10 cm, pesa 907 g.');
  const v = normalizzaScheda({ stelle: 9, recensioni: null, specifiche: 'no' }, 1);
  assert.equal(v.stelle, null);
  assert.equal(v.recensioni, null);
  assert.deepEqual(v.specifiche, []);
  assert.equal(normalizzaScheda({ stelle: '' }).stelle, null);
});

test('pulisciNome: mai il titolo SEO; nome_pulito di Gemini se c\'è, max 48 caratteri a fine parola', () => {
  assert.equal(pulisciNome('Anker Laptop Power Bank 25.000 mAh · 165W', 'x'), 'Anker Laptop Power Bank 25.000 mAh · 165W');
  const seo = 'UFFICIALE Anker Laptop Power Bank 25000mAh 165W, Caricatore Portatile per iPhone 16, MacBook, Samsung...';
  assert.equal(pulisciNome('', seo), 'Anker Laptop Power Bank 25000mAh 165W');
  assert.equal(pulisciNome('', '【Nuovo 2025】 Mini Ventilatore Portatile - Silenzioso, USB'), 'Mini Ventilatore Portatile');
  assert.equal(pulisciNome('', 'LAMPADA DA SCRIVANIA LED 3 IN 1 PIEGHEVOLE'), 'Lampada da Scrivania LED 3 in 1 Pieghevole');
  const lungo = pulisciNome('', 'Supporto Monitor Doppio Braccio Regolabile Altezza Inclinazione Rotazione Universale Acciaio');
  assert.ok(lungo.length <= 48 && !/[\s,.…]$/.test(lungo), lungo);
  assert.ok('Supporto Monitor Doppio Braccio Regolabile Altezza Inclinazione'.startsWith(lungo));
  assert.equal(pulisciNome('Ventilatore 12 in', ''), 'Ventilatore 30 cm');
  // decimali all'italiana: la virgola fra due cifre non taglia il nome
  assert.equal(pulisciNome('', 'Cavo USB-C 6 ft, intrecciato'), 'Cavo USB-C 1,83 m');
  assert.equal(pulisciNome('Bilancia 0,1 g', ''), 'Bilancia 0,1 g');
  assert.equal(pulisciNome('New Balance 530, grigie', 'x'), 'New Balance 530, grigie', 'il nome di Gemini non si taglia');
});

test('metrico: ft, in, oz, fl oz, lbs → cm, m, g, ml, kg all\'italiana; "3 in 1" resta', () => {
  assert.equal(metrico('10 x 5 x 2 in'), '25 × 13 × 5,1 cm');
  assert.equal(metrico('cavo da 6 ft'), 'cavo da 1,83 m');
  assert.equal(metrico('1.5 lbs, 12 oz, 3 lb'), '680 g, 340 g, 1,36 kg');
  assert.equal(metrico('16 fl oz'), '473 ml');
  assert.equal(metrico('schermo da 5″'), 'schermo da 13 cm');
  assert.equal(metrico('il vero "3 in 1"'), 'il vero "3 in 1"', 'le virgolette non sono pollici');
  assert.equal(metrico('Il "numero 1" dei microfoni'), 'Il "numero 1" dei microfoni');
  assert.equal(metrico('3 in 1 e 2 in parallelo'), '3 in 1 e 2 in parallelo');
  assert.equal(metrico('pesa 320 g'), 'pesa 320 g');
});

test('badgeChiave: 3 dati con cifre (brevi) + le stelle', () => {
  const s = normalizzaScheda({ ...SCHEDA, dati_chiave: ['165W', '25.000 mAh', 'ricarica velocissima', '140W', 'questo è troppo lungo 1'] }, 1);
  assert.deepEqual(badgeChiave(s), [{ testo: '165W', stella: false }, { testo: '25.000 mAh', stella: false }, { testo: '4,6', stella: true }]);
  assert.deepEqual(badgeChiave({ ...s, stelle: null }).map((b) => b.testo), ['165W', '25.000 mAh', '140W']);
  assert.deepEqual(badgeChiave({ ...s, datiChiave: [], stelle: null }), []);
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
  const f = slideShop(s, { copertina: 'c.jpg', dettagli: ['d.jpg', 'foto.jpg'], foto: 'foto.jpg' });
  assert.deepEqual(f.map((x) => !!x.foto), [false, false, false, true, false], 'la foto dello shop si mostra intera');
});

test('cornici di Come funziona e Per chi è: verticali 4:5, cover al centro (mai un taglio orizzontale)', () => {
  const css = cssShop();
  const cornice = /\.cornice\{([^}]*)\}/.exec(css)[1];
  assert.match(cornice, /aspect-ratio:4\/5/);
  assert.match(cornice, /width:auto/);
  assert.match(/\.cornice img\{([^}]*)\}/.exec(css)[1], /object-fit:cover;object-position:center/);
  assert.match(css, /\.sfuma\{[^}]*linear-gradient\(180deg,rgba\(20,20,22,0\.85\) 0%,rgba\(20,20,22,0\.45\) 28%,rgba\(20,20,22,0\.86\) 56%,rgba\(20,20,22,0\.96\) 100%\)/);
  assert.match(css, /\.copertina \.occhiello,[^{]*\.copertina \.gancio[^{]*\{text-shadow:0 2px 8px/);
  const s = normalizzaScheda(SCHEDA, 1);
  for (const sl of slideShop(s, { dettagli: ['a.jpg', 'b.jpg'] }).filter((x) => x.tipo === 'come' || x.tipo === 'contesto')) {
    assert.match(htmlShop(sl, s, 1, 5), /<div class="cornice z">/);
  }
});

test('htmlShop: copertina con la foto del negozio in cornice, non a tutto schermo', () => {
  const s = normalizzaScheda(SCHEDA, 1);
  const [cop] = slideShop(s, { copertina: 'data:image/jpeg;base64,AA', foto: 'data:image/jpeg;base64,AA' });
  const h = htmlShop(cop, s, 0, 5);
  assert.match(h, /class="cornice z foto"/);
  assert.doesNotMatch(h, /class="pieno|class="sfuma"/);
  const [vid] = slideShop(s, { copertina: 'data:image/jpeg;base64,BB', foto: 'data:image/jpeg;base64,AA' });
  assert.match(htmlShop(vid, s, 0, 5), /class="pieno"[\s\S]*class="sfuma"/);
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
  assert.match(html[0], /class="nome z">Microfono Prova X1 USB-C</);
  // verdetto: i badge sopra l'occhiello, dentro l'area (le zone li misurano)
  const v = html.at(-1);
  assert.ok(v.indexOf('class="area verdetto"><div class="badge z">') > 0);
  assert.ok(v.indexOf('class="badge') < v.indexOf(OCCHIELLO));
  assert.match(v, /48 kHz<\/span>/);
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
  const s = normalizzaScheda({ ...SCHEDA, come_funziona: 'parola '.repeat(40), pro: ['uno lungo '.repeat(4), 'due', 'tre'], contro: ['a '.repeat(20), 'b', 'c'],
    nome_pulito: 'Anker Laptop Power Bank 25.000 mAh · 165W', dati_chiave: ['165W', '25.000 mAh'], stelle: 4.8 }, 1);
  // un fotogramma verticale vero (9:16) e una "foto dello shop" orizzontale
  const vert = path.join(dir, 'vert.jpg'), foto = path.join(dir, 'foto.jpg');
  const { execFileSync } = await import('node:child_process');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920', '-frames:v', '1', vert]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=800x500', '-frames:v', '1', foto]);
  const sl = slideShop(s, { copertina: vert, dettagli: [vert, foto], foto });
  const pagine = await renderizzaShop(sl, s, dir); // lancia se qualcosa esce dalle zone
  assert.deepEqual(pagine, ['01.png', '02.png', '03.png', '04.png', '05.png']);
  for (const p of pagine) {
    const b = fs.readFileSync(path.join(dir, p));
    assert.equal(b.readUInt32BE(16), 1080);
    assert.equal(b.readUInt32BE(20), 1920);
  }
  // le cornici misurate nel browser: verticali 4:5
  const browser = await apriBrowser();
  try {
    const pg = await browser.newPage({ viewport: { width: W, height: H } });
    for (const i of [1, 3]) {
      await pg.setContent(htmlShop(sl[i], s, i, sl.length), { waitUntil: 'load' });
      await pg.waitForFunction(() => window.__pronto === true);
      const r = await pg.evaluate(() => { const b = document.querySelector('.cornice').getBoundingClientRect(); return { w: b.width, h: b.height }; });
      assert.ok(Math.abs(r.w / r.h - 0.8) < 0.01, `pagina ${i + 1}: ${r.w}×${r.h}`);
      assert.ok(r.h > r.w);
    }
    await pg.setContent(htmlShop(sl.at(-1), s, 4, sl.length), { waitUntil: 'load' });
    await pg.waitForFunction(() => window.__pronto === true);
    assert.equal(await pg.evaluate(() => document.querySelectorAll('.badge .dato').length), 3);
  } finally { await browser.close(); }
});

test('blackden-v1 nello Shop: token, Markdown pulito, parole vietate', async () => {
  const { mdHtml, validaScheda, normalizzaScheda, cssShop, ZONA_SHOP, W, H } = await import('./shop.mjs');
  assert.equal(mdHtml('Un **gran** *test*'), 'Un <strong>gran</strong> <em>test</em>');
  assert.ok(!mdHtml('*solo* ** asterischi').includes('*'));
  const css = cssShop();
  for (const c of ['#141416', '#F4F1EA', '#F5B041', '#7FA6C9']) assert.ok(css.toUpperCase().includes(c), c);
  assert.ok(ZONA_SHOP.y0 >= 180 && ZONA_SHOP.y1 <= H - 450 && ZONA_SHOP.x1 <= W - 120);
  const s = normalizzaScheda({ prodotto: 'X', nome_pulito: 'X', gancio: 'Un prodotto incredibile', verdetto: 'Vale', pro: ['a'], contro: ['b'], specifiche: ['1', '2'] });
  assert.ok(validaScheda(s).some((e) => e.includes('incredibile')));
});
