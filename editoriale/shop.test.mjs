// 🛍 Editoriale Shop: prove delle parti pure (fotogrammi, scheda, testi, zone) e una prova di render (se c'è il browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { idCartella, videoDaScaricare, leggiMetadati, tieniFrame, valutaFrame, lontani, scegliFrame, sceltaValida, sparsi, sparsiPerClip, frameShop, SOGLIE,
  tipoClip, quotaVoce, varianzaLaplaciano, nitidezzeGrezze, PROMPT_FRAME, LATO_GRIGIO } from './estrai-frame-shop.mjs';
import { SHOP } from './design.ts';
import { conData } from './shop-pagine.mjs';
import { MANCA_FOTO, assegnaFoto, renderizzaShop, ZONA_SHOP, dentroShop, marchio, senzaMarcatori, normalizzaScheda, validaScheda, leggiSchermate, schedaVera, verificaFatti, pulisciNome, metrico, cssShop, mimeDi, filtroRitaglio,
  slideShop, htmlShop, captionShop, nomeLibero, prefissoShop, inviaShop, provaVera, W, H } from './shop.mjs';

const SCHEDA = {
  prodotto: 'Microfono Prova X1', nome_pulito: 'Microfono Prova X1 USB-C', categoria: 'Microfono USB', prezzo: '59,99 €', prezzo_barrato: '79,99 €', sconto: '-25%', stelle: '4,6', recensioni: 12873,
  gancio: 'Il microfono che non copre la tastiera', descrizione: 'Si collega in **USB-C** al computer.', dati: [{ etichetta: 'Collegamento', valore: 'USB-C e XLR' }, { etichetta: 'Campionamento', valore: '48 kHz' }, { etichetta: 'Uscita', valore: 'Cuffie' }],
  assenze: [{ cosa: 'braccio', scritta: 'Braccio non incluso' }], pro: ['Voce calda'], contro: ['Braccio non incluso'], fonte_giudizi: ['recensioni'], per_chi: 'Per chi parte da zero.', prova_denis: '', verdetto: 'Conviene se parti da zero.', caption: 'Che cosa dice la scheda. #microfono',
  titoli: { prodotto: 'Un cavo solo e parla', scheda: 'I numeri del microfono', prezzo: 'Quanto costa la voce', pro_contro: 'Chi lo usa dice', per_chi: 'Se registri in camera', chiusura: 'Buono per iniziare' },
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

test('videoDaScaricare: tutto il B-roll entro il peso, poi il parlato (il più pesante), poi gli altri; mai i montaggi FINALE', () => {
  const voci = [{ Name: 'a.mp4', Size: 5 }, { Name: 'b.MOV', Size: 1 }, { Name: 'c.jpg', Size: 1 }, { Name: 'd', IsDir: true, Size: 0 }, { Name: 'e.mp4', Size: 9 }, { Name: 'f.mp4', Size: 0 },
    { Name: 'g.mp4', Path: 'B-roll/g.mp4', Size: 50 }];
  voci.push({ Name: 'h.mp4', Path: 'Broll/h.mp4', Size: 20 }, { Name: 'Prova - FINALE v2.mp4', Size: 2 }, { Name: 'finale.mp4', Path: 'B-roll/finale.mp4', Size: 2 }, { Name: 'finalmente.mp4', Size: 8 });
  const nomi = (r) => r.scelti.map((v) => v.Name);
  const tutto = videoDaScaricare(voci, { clip: 60, broll: 100, byte: 1000, altri: 2 });
  assert.deepEqual(nomi(tutto), ['h.mp4', 'g.mp4', 'e.mp4', 'b.MOV', 'a.mp4']);
  assert.equal(tutto.finali, 2);
  assert.deepEqual(tutto.saltati, []);
  assert.deepEqual(nomi(videoDaScaricare(voci, { clip: 60, broll: 100, byte: 78, altri: 2 })), ['h.mp4', 'g.mp4', 'finalmente.mp4'], 'il parlato è il più pesante che ci sta');
  const pesante = videoDaScaricare(voci, { clip: 40, broll: 100, byte: 1000, altri: 0 });
  assert.deepEqual(nomi(pesante), ['h.mp4', 'e.mp4']);
  assert.deepEqual(pesante.saltati.map((v) => v.Size), [50]);
  assert.deepEqual(videoDaScaricare(voci, { clip: 60, broll: 60, byte: 1000, altri: 0 }).saltati.map((v) => v.Size), [50]);
});

test('sparsiPerClip: una ripresa breve non sparisce dietro una lunga', () => {
  const l = [...Array.from({ length: 60 }, (_, i) => ({ clip: 0, i })), { clip: 1, i: 0 }, { clip: 1, i: 1 }, { clip: 2, i: 0 }];
  const r = sparsiPerClip(l, 10);
  assert.equal(r.length, 10);
  assert.deepEqual([0, 1, 2].map((c) => r.filter((f) => f.clip === c).length), [7, 2, 1]);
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

test('sceltaValida: mai un fotogramma con sottotitoli o scritte; fino a 8 candidati da copertina; dettagli dal B-roll', () => {
  const tipi = ['parlato', 'parlato', 'parlato', 'broll', 'broll', 'broll'];
  // 1 e 4 hanno i sottotitoli: Gemini li sceglie lo stesso, si scartano
  assert.deepEqual(sceltaValida({ con_testo: [1, 4], frame_copertina: 1, frame_dettaglio: [4, 3] }, tipi), { copertine: [], dettagli: [3], conTesto: 2 });
  assert.deepEqual(sceltaValida({ con_testo: [], frame_copertina: 3, frame_dettaglio: [0, 5, 3, 4] }, tipi), { copertine: [3], dettagli: [5, 4], conTesto: 0 }, 'copertina anche dal B-roll, dettagli dal parlato no se c\'è B-roll');
  assert.deepEqual(sceltaValida({ frame_copertina: 2, frame_dettaglio: [2, 9, -1, 'x'] }, tipi), { copertine: [2], dettagli: [], conTesto: 0 });
  const dieci = Array.from({ length: 10 }, (_, i) => i);
  assert.deepEqual(sceltaValida({ con_testo: [1], frame_copertina: [3, 1, 3, ...dieci] }, dieci.map(() => 'parlato')).copertine, [3, 0, 2, 4, 5, 6, 7, 8], 'al massimo 8, in ordine, senza doppi né scritte');
  // senza B-roll i dettagli vengono dal parlato, mai la copertina
  assert.deepEqual(sceltaValida({ con_testo: [0], frame_copertina: 1, frame_dettaglio: [0, 1, 2] }, ['parlato', 'parlato', 'parlato']), { copertine: [1], dettagli: [2], conTesto: 1 });
  assert.deepEqual(sceltaValida(null, tipi), { copertine: [], dettagli: [], conTesto: 0 });
  const p = PROMPT_FRAME(tipi);
  assert.match(p, /sottotitoli/);
  assert.match(p, /parlato[^\n]*0, 1, 2/);
  assert.match(p, /6 foto del prodotto dal B-roll/);
  assert.match(p, /fra y 300 e y 1000/);
  assert.match(p, /da 6 a 8 fotogrammi/);
  assert.match(p, /fra y 340 e y 920/);
});

test('scegliFrame: usa la scelta di Gemini (finto) sui file; se Gemini non risponde niente fotogrammi (foto dello shop)', async () => {
  const c = ['p0', 'p1', 'b2', 'b3', 'b4'].map((file) => ({ file, tipo: file[0] === 'p' ? 'parlato' : 'broll' }));
  const leggiFile = () => Buffer.from('x');
  let visti = 0, prompt = '';
  const r = await scegliFrame(c, { leggiFile, gemini: async (pr, { immagini }) => { visti = immagini.length; prompt = pr; return { con_testo: [2], frame_copertina: 1, frame_dettaglio: [2, 4, 9, 3, 0] }; } });
  assert.equal(visti, 5);
  assert.match(prompt, /B-roll[^\n]*2, 3, 4/);
  assert.deepEqual(r, { copertine: ['p1'], dettagli: ['b4', 'b3'], conTesto: 1 });
  assert.deepEqual(await scegliFrame(c, { leggiFile, gemini: async () => { throw new Error('quota'); } }), { copertine: [], dettagli: [], conTesto: 0 });
  assert.deepEqual(await scegliFrame([], { gemini: async () => ({}) }), { copertine: [], dettagli: [], conTesto: 0 });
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

test('senzaMarcatori: niente asterischi, marchio giusto', () => {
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
  assert.equal(s.dati.length, 3);
  assert.deepEqual(s.fonteGiudizi, ['recensioni']);
  const imp = normalizzaScheda({ ...SCHEDA, dati: [{ etichetta: 'Cavo', valore: '6 ft' }, { etichetta: 'Peso', valore: '12 oz' }, { etichetta: 'Uso', valore: '3 in 1' }], descrizione: 'Largo 4 in, pesa 2 lbs.' }, 1);
  assert.deepEqual(imp.dati.map((d) => d.valore), ['1,83 m', '340 g', '3 in 1']);
  assert.equal(imp.descrizione, 'Largo 10 cm, pesa 907 g.');
  const v = normalizzaScheda({ stelle: 9, recensioni: null, dati: 'no' }, 1);
  assert.equal(v.stelle, null);
  assert.equal(v.recensioni, null);
  assert.deepEqual(v.dati, []);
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

test('validaScheda: titoli del prodotto, giudizi solo con una fonte, prezzi solo se letti', () => {
  assert.deepEqual(validaScheda(normalizzaScheda(SCHEDA, 1)), []);
  const e = validaScheda(normalizzaScheda({ ...SCHEDA, fonte_giudizi: [], titoli: { ...SCHEDA.titoli, prodotto: 'Come funziona', prezzo: 'Prezzo e voti' }, prezzo: 'non visibile' }, 1));
  assert.ok(e.some((x) => /senza fonte_giudizi/.test(x)));
  assert.ok(e.some((x) => /titoli\.prodotto: manca o è generico/.test(x)));
  assert.ok(e.some((x) => /titoli\.prezzo: manca o è generico/.test(x)));
  // pro, contro e dati non sono obbligatori: senza, la pagina non c'è
  assert.deepEqual(validaScheda(normalizzaScheda({ ...SCHEDA, pro: [], contro: [], fonte_giudizi: [], dati: [] }, 1)), []);
  assert.ok(e.some((x) => /prezzo senza cifre/.test(x)));
  assert.ok(validaScheda(normalizzaScheda({ ...SCHEDA, prezzo: '' }, 1)).some((x) => /barrato senza prezzo/.test(x)));
  assert.ok(validaScheda(normalizzaScheda({ ...SCHEDA, prodotto: '', verdetto: '' }, 1)).length >= 2);
  // senza prezzo (non si legge nelle schermate) va bene
  assert.deepEqual(validaScheda(normalizzaScheda({ ...SCHEDA, prezzo: '', prezzo_barrato: '', sconto: '' }, 1)), []);
});

test('leggiSchermate: manda le immagini, rimanda gli errori a Gemini, al terzo errore lancia', async () => {
  const prompt = [];
  let n = 0;
  const gemini = async (p, { immagini }) => { prompt.push(p); assert.equal(immagini.length, 2); return ++n === 1 ? { ...SCHEDA, fonte_giudizi: [] } : SCHEDA; };
  const s = await leggiSchermate([Buffer.from([0x89, 0x50, 1]), Buffer.from([0xff, 0xd8])], 'nota di Denis', { gemini });
  assert.equal(s.prodotto, 'Microfono Prova X1');
  assert.equal(prompt.length, 2);
  assert.match(prompt[0], /nota di Denis/);
  assert.match(prompt[1], /ERRORI|fonte_giudizi: toglili/);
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

const NATURALE = { w: 2000, h: 2600, volti: [], fuoco: [0.5, 0.5], bordo: { colore: [0, 0, 0], uniforme: 0 }, luce: 100 };
const foto = (nome) => ({ immagine: nome, pulita: true, video: true, analisi: NATURALE, prodotto: [0.35, 0.35, 0.3, 0.3] });
const tipi = (s, n) => slideShop(s, assegnaFoto(Array.from({ length: n }, (_, i) => foto(`f${i}`)))).map((x) => x.tipo);

test('foto → pagine: 0 = errore, 1 = solo copertina, ogni foto una volta sola', () => {
  assert.throws(() => assegnaFoto([]), new RegExp(`^Error: ${MANCA_FOTO}$`));
  assert.throws(() => slideShop(normalizzaScheda(SCHEDA, 1), {}), new RegExp(MANCA_FOTO));
  assert.deepEqual(Object.keys(assegnaFoto([foto('a')])), ['copertina']);
  assert.deepEqual(Object.values(assegnaFoto([foto('a'), foto('b'), foto('c')])).map((p) => p.immagine), ['a', 'b', 'c']);
  assert.throws(() => assegnaFoto([{ immagine: 'x', video: true, analisi: NATURALE }]), /nessuno dei 1 fotogrammi/, 'non si sa dov\'è il prodotto: non si rischia il taglio');
});

// un fotogramma verticale o orizzontale del girato: volto e prodotto in frazioni, come li danno YuNet e Gemini
const girato = (nome, volto, prodotto, x = {}) => ({ immagine: nome, nome, pulita: true, video: true, prodotto, analisi: { ...NATURALE, w: 1080, h: 1920, volti: volto ? [volto] : [] }, ...x });
const VOLTO = [0.36, 0.25, 0.28, 0.19];

test('copertina: volto e prodotto, poi prodotto senza volto, poi solo volto col prodotto a pagina 2', () => {
  const insieme = girato('insieme', [0.42, 0.45, 0.13, 0.25], [0.58, 0.55, 0.12, 0.3], { analisi: { ...NATURALE, w: 1920, h: 1080, volti: [[0.42, 0.45, 0.13, 0.25]] } });
  const mano = girato('mano', null, [0.35, 0.4, 0.3, 0.2]);
  const petto = girato('petto', VOLTO, [0.35, 0.55, 0.3, 0.2]); // in verticale volto e prodotto insieme non ci stanno
  const faccia = girato('faccia', VOLTO, null);
  const scelta = (l) => { const p = assegnaFoto(l); return [p.copertina.immagine, p.copertina.scelta, p.prodotto?.immagine]; };
  assert.deepEqual(scelta([faccia, petto, mano, insieme]), ['insieme', 'volto e prodotto', 'mano']);
  assert.deepEqual(scelta([faccia, petto, mano]), ['mano', 'prodotto senza volto', 'petto']);
  // solo volto: il prodotto a pagina 2 è obbligatorio, e può venire dal ritaglio della schermata
  const ritaglio = { ...foto('ritaglio'), video: false };
  assert.deepEqual(scelta([petto, ritaglio]), ['petto', 'solo volto', 'ritaglio']);
  assert.throws(() => assegnaFoto([petto, faccia]), /^Error: manca foto prodotto: in copertina c'è solo il volto/);
  assert.throws(() => slideShop({ ...normalizzaScheda(SCHEDA, 1), descrizione: '' }, assegnaFoto([petto, ritaglio])), /manca foto prodotto/);
});

test('copertina: mai il ritaglio della schermata, mai due foto simili, e il diario dice il confine superato', () => {
  const ritaglio = { ...foto('ritaglio'), video: false, nome: 'ritaglio' }, diario = [];
  assert.throws(() => assegnaFoto([ritaglio], diario), /^Error: manca foto prodotto: nessun fotogramma pulito/);
  assert.match(diario[0], /ritaglio: mai in copertina/);
  const alto = girato('alto', [0.36, 0.03, 0.28, 0.12], null), basso = girato('basso', VOLTO, [0.35, 0.62, 0.3, 0.2]), righe = [];
  assert.throws(() => assegnaFoto([alto, basso], righe), /manca foto prodotto/);
  assert.match(righe.join('\n'), /alto: copertina «solo volto» no: volto sopra y 340 \(parte da y 58\)/);
  assert.match(righe.join('\n'), /basso: copertina «volto e prodotto» no: prodotto sotto y 920 \(arriva a y 1\d{3}\)/);
  const a = foto('a'), b = { ...foto('b'), simili: ['a'] }, r = [];
  assert.deepEqual(Object.keys(assegnaFoto([a, b], r)), ['copertina']);
  assert.match(r.join('\n'), /quasi uguale a una foto già usata/);
});

test('slideShop: ogni pagina solo con i suoi dati', () => {
  const s = normalizzaScheda(SCHEDA, 1);
  assert.deepEqual(tipi(s, 1), ['copertina', 'scheda', 'prezzo', 'proContro', 'inBreve']);
  assert.deepEqual(tipi(s, 2), ['copertina', 'prodotto', 'scheda', 'prezzo', 'proContro', 'inBreve']);
  assert.ok(tipi({ ...s, pro: [] }, 3).includes('perChi'), 'perChi da sola solo con una foto sua');
  // prezzo senza sconto né voti: riga della scheda, o in testa ai pro e contro
  const nudo = { ...s, sconto: '', prezzoBarrato: '', stelle: null, recensioni: null };
  const p = slideShop(nudo, assegnaFoto([foto('a')]));
  assert.ok(!p.some((x) => x.tipo === 'prezzo'));
  assert.equal(p.find((x) => x.tipo === 'scheda').dati.at(-1).etichetta, 'Prezzo');
  assert.equal(slideShop({ ...nudo, dati: [] }, assegnaFoto([foto('a')])).find((x) => x.tipo === 'proContro').prezzo, '59,99 €');
  // giudizi senza fonte: niente pagina
  assert.ok(!tipi({ ...s, fonteGiudizi: [] }, 2).includes('proContro'));
  assert.throws(() => tipi({ ...nudo, dati: [], prezzo: '', pro: [] }, 1), /dati insufficienti/);
});

test('verdetto solo con una prova vera nelle note di Denis; sennò «inBreve» e la pill', () => {
  const nota = 'Usato due settimane: la voce resta pulita, il cavo è corto.';
  assert.equal(provaVera('la voce resta pulita', nota), 'la voce resta pulita');
  assert.equal(provaVera('l\'ho provato e va benissimo', nota), '', 'frase che nelle note non c\'è');
  assert.equal(provaVera('la voce resta pulita', ''), '');
  const s = normalizzaScheda({ ...SCHEDA, prova_denis: 'la voce resta pulita' }, 1, nota);
  assert.equal(tipi(s, 1).at(-1), 'verdetto');
  const no = normalizzaScheda({ ...SCHEDA, prova_denis: 'la voce resta pulita' }, 1);
  const sl = slideShop(no, assegnaFoto([foto('a')]));
  assert.equal(sl.at(-1).tipo, 'inBreve');
  assert.match(htmlShop(sl[0], no, 0, 5), /class="pill">Scheda tecnica, non ancora provato</);
  assert.doesNotMatch(htmlShop({ ...sl[0] }, s, 0, 5), /class="pill"/);
});

test('htmlShop: niente asterischi, emoji o titoli fissi; carrello solo in fondo; header uguale ovunque', () => {
  const s = normalizzaScheda({ ...SCHEDA, gancio: 'Il *vero* test 🔥', verdetto: '**Sì** per chi parte .blackden' }, 1);
  const sl = slideShop(s, assegnaFoto([foto('a'), foto('b')]));
  const html = sl.map((x, i) => htmlShop(x, s, i, sl.length).replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g, ''));
  html.forEach((h, i) => {
    assert.ok(!h.includes('*') && !/\p{Extended_Pictographic}/u.test(h));
    assert.ok(!/Come funziona|Prezzo e voti|Il verdetto|Provato da me/i.test(h));
    assert.equal(h.includes('TikTok Shop'), i === html.length - 1);
    assert.match(h, /class="contatore"/);
  });
  assert.match(html[3], /59,99\s€[\s\S]*12\.873/);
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
test('render: PNG 1080×1920 con testi al massimo, tutto dentro le zone', { timeout: 120_000 }, async (t) => {
  const { apriBrowser } = await import('./render.mjs');
  try { const b = await apriBrowser(); await b.close(); } catch { t.skip('niente browser qui'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-render-'));
  const { execFileSync } = await import('node:child_process');
  const uri = ['testsrc2=s=1000x1300', 'smptebars=s=1000x1300'].map((f, i) => {
    const file = path.join(dir, `${i}.jpg`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', f, '-frames:v', '1', file]);
    return `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`;
  });
  const s = normalizzaScheda({ ...SCHEDA, descrizione: 'parola '.repeat(40), pro: ['uno lungo '.repeat(4), 'due', 'tre'], contro: ['a '.repeat(20), 'b', 'c'], stelle: 4.8 }, 1);
  const sl = slideShop(s, assegnaFoto(uri.map((u) => ({ ...foto(u), analisi: { ...NATURALE, w: 1000, h: 1300 } }))));
  const pagine = await renderizzaShop(sl, { ...s, verificata: true }, dir); // lancia se qualcosa esce dalle zone
  assert.equal(pagine.length, 6);
  for (const p of pagine) {
    const b = fs.readFileSync(path.join(dir, p));
    assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1080, 1920]);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Shop: colori del design, parole vietate', () => {
  const css = cssShop().toUpperCase();
  for (const c of ['#141416', '#1E1E21', '#DBD7CE', '#F4F1EA', '#81D8D0']) assert.ok(css.includes(c), c);
  assert.doesNotMatch(css, /PLAYFAIR|JETBRAINS|#7FA6C9/);
  assert.ok(SHOP.y0 >= ZONA_SHOP.y0 && SHOP.y1 <= ZONA_SHOP.y1 && SHOP.x1 <= ZONA_SHOP.x1 && SHOP.testa >= ZONA_SHOP.y0, 'la griglia sta nelle zone di TikTok');
  assert.ok(validaScheda(normalizzaScheda({ ...SCHEDA, gancio: 'Un prodotto incredibile' }, 1)).some((e) => e.includes('incredibile')));
});

test('24/12 · fatti: la foto smentisce il testo, si corregge e si ricontrolla; se resta sbagliato si ferma', async () => {
  const s = () => { const x = normalizzaScheda(SCHEDA, 1); Object.defineProperty(x, 'grezza', { value: SCHEDA }); return x; };
  const smentita = { smentite: [{ campo: 'contro 1', testo: 'senza porte USB-A', perche: 'nella foto si vede una USB-A' }] };
  const opz = (risposte, prompt = []) => ({ leggi: (f) => f, gemini: async (p, { immagini }) => { prompt.push([p, immagini.length]); return risposte.shift(); } });
  const prompt = [];
  const buona = await schedaVera(s(), [Buffer.from([0xff])], ['foto'], opz([smentita, SCHEDA, { smentite: [] }], prompt));
  assert.equal(buona.verificata, true);
  assert.equal(prompt[0][1], 2, 'schermate e foto insieme');
  assert.match(prompt[1][0], /contro 1: smentito dalle immagini: «senza porte USB-A»[\s\S]*LA RISPOSTA DA CORREGGERE/);
  await assert.rejects(schedaVera(s(), [Buffer.from([0xff])], ['foto'], opz([smentita, SCHEDA, smentita, SCHEDA, smentita])), /smentiti .* dopo 3 giri/);
  await assert.rejects(verificaFatti(s(), [Buffer.from([0xff])], ['foto'], opz([{}])), /senza risposta/);
});

test('24/12 · pagina 2: margine sotto il prodotto, la foto scende fino a 1100; in fondo mai due volte a chi conviene', () => {
  const verticale = { ...NATURALE, w: 1080, h: 1920 };
  const posto = (h) => assegnaFoto([{ ...foto('volto'), prodotto: [0.2, 0.25, 0.5, 0.2], analisi: verticale }, { ...foto('dettaglio'), prodotto: [0.1, 0.3, 0.7, h], analisi: verticale }]).prodotto;
  assert.equal(posto(0.3).box.h, 1000);
  const alto = posto(0.36); assert.ok(alto.box.h > 1000 && alto.box.h <= 1100, String(alto.box.h));
  assert.ok((0.3 + 0.36 + 0.03 - alto.taglio.y) / alto.taglio.h <= 1, 'il margine sta dentro la foto');
  assert.equal(posto(0.5).box.w, 700, 'oltre, nel pannello');
  const s = normalizzaScheda({ ...SCHEDA, per_chi: 'Serve a chi viaggia. Non serve a chi resta a casa.', verdetto: 'Conviene a chi lavora fuori. Non è adatto a chi pesa ogni grammo.' }, 1);
  assert.equal(slideShop(s, { copertina: {}, prodotto: {} }).at(-1).perChi, '');
});

test('24/12 · pagina 2: prodotto troppo alto → pannello centrato fra 340 e 1060, mai sotto i 540 px', () => {
  const verticale = { ...NATURALE, w: 1080, h: 1920 };
  const posti = (h, diario = []) => assegnaFoto([{ ...foto('volto'), prodotto: [0.2, 0.25, 0.5, 0.2], analisi: verticale }, { ...foto('alto'), prodotto: [0.2, 0.05, 0.6, h], analisi: verticale }], diario);
  const largo = posti(0.42).prodotto; assert.equal(largo.box.w, 816); assert.equal(largo.box.y + largo.box.h, 1060);
  const stretto = posti(0.66).prodotto; assert.equal(stretto.box.w, 540); assert.equal(stretto.box.x + 270, 492);
  const k = stretto.box.w / (stretto.taglio.w * 1080), kh = stretto.box.h / (stretto.taglio.h * 1920); assert.ok(Math.abs(k - kh) < 0.002, 'mai deformata');
  const diario = []; assert.equal(posti(0.8, diario).prodotto, undefined); assert.match(diario.join('\n'), /nemmeno a 540 px/);
  assert.match(htmlShop({ tipo: 'prodotto', foto: { ...stretto, immagine: 'data:image/png;base64,AA' } }, normalizzaScheda(SCHEDA, 1), 1, 5), /class="pannello"/);
});

test('24/12 · secondo lotto: mai visti, distribuiti fra le clip, sempre uguali', () => {
  const lista = [0, 1, 2].flatMap((clip) => Array.from({ length: [10, 60, 90][clip] }, (_, i) => ({ clip, file: `v${clip}_${i}` })));
  const visti = new Set(['v1_0', 'v1_30', 'v2_0', 'v2_45']), r = lontani(lista, visti, 54);
  assert.ok(r.length >= 48 && r.length <= 54, String(r.length));
  assert.ok(r.every((f) => !visti.has(f.file))); assert.equal(new Set(r.map((f) => f.file)).size, r.length);
  assert.ok([0, 1, 2].every((c) => r.filter((f) => f.clip === c).length >= 8));
  assert.deepEqual(lontani(lista, visti, 54), r);
});

test('24/12 · prezzo nei giudizi: porta il giorno delle schermate, mai altri numeri', () => {
  assert.equal(conData('Prezzo di 75,99 € alto per il solo telefono', '75,99 €', '2026-12-09'), 'Prezzo di 75,99 € al 9/12/2026 alto per il solo telefono');
  assert.equal(conData('A €1.299,00 è caro', '1.299,00 €', '2026-12-11'), "A €1.299,00 all'11/12/2026 è caro");
  for (const t of ['Pesa 75,99 g', 'Costa 175,99 € altrove', 'A 75,99 € al 9/12/2026 costa', 'Nessun prezzo']) assert.equal(conData(t, '75,99 €', '2026-12-09'), t, t);
  assert.equal(conData('A 75,99 € costa', '75,99 €', ''), 'A 75,99 € costa');
  const s = { ...normalizzaScheda({ ...SCHEDA, contro: ['A 59,99 € costa più di un microfono da tavolo'] }, 1), prezzoDel: '2026-12-09' };
  assert.match(htmlShop({ tipo: 'proContro', prezzo: '' }, s, 3, 5), /59,99\s€ al <nobr>9\/12\/2026<\/nobr> costa/);
});

test('24/12 · porte non nominate e ripetizioni: chieste una volta, non fermano il giro', async () => {
  const nuova = (x = {}) => { const j = { ...SCHEDA, ...x }, s = normalizzaScheda(j, 1); Object.defineProperty(s, 'grezza', { value: j }); return s; };
  const giro = async (risposte, prompt = []) => ({ s: await schedaVera(nuova(), [Buffer.from([0xff])], ['foto'], { leggi: (f) => f, gemini: async (p) => { prompt.push(p); const r = risposte.shift(); if (!r) throw new Error('fine'); return r; } }), prompt });
  const pulito = { smentite: [] }, ritocco = { smentite: [], mancanti: ['1 porta USB-A'], ripetizioni: [{ campo: 'verdetto', uguale_a: 'pro 1' }, { campo: 'gancio', uguale_a: 'pro 1' }] };
  const fatto = await giro([ritocco, { ...SCHEDA, dati: [...SCHEDA.dati, { etichetta: 'Porte USB-A', valore: '1' }] }, pulito]);
  assert.match(fatto.prompt[1], /dati: si vede «1 porta USB-A»[\s\S]*verdetto: ripete pro 1/);
  assert.equal(fatto.s.dati.length, 4);
  assert.deepEqual(fatto.s.corretti.map((c) => [c.dove, c.rimedio]), [['dati', undefined], ['verdetto', undefined]]);
  assert.ok(!fatto.s.corretti.some((c) => c.aperto));
  // ancora lì dopo la richiesta: esce e resta scritto
  const resta = await giro([ritocco, SCHEDA, ritocco]);
  assert.equal(resta.s.verificata, true); assert.equal(resta.prompt.length, 3);
  assert.ok(resta.s.corretti.every((c) => c.aperto && /resta così/.test(c.rimedio)));
  // la riscrittura introduce un errore o non arriva: torna la versione senza smentite
  const smentita = { smentite: [{ campo: 'contro 1', testo: 'x', perche: 'y' }] };
  const peggio = await giro([ritocco, { ...SCHEDA, gancio: 'Un microfono sbagliato' }, smentita, { ...SCHEDA, gancio: 'Un microfono sbagliato' }, smentita]);
  assert.equal(peggio.s.gancio, SCHEDA.gancio); assert.equal(peggio.s.corretti.length, 2);
  assert.equal((await giro([ritocco])).s.gancio, SCHEDA.gancio);
});
