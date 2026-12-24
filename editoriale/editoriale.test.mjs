import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { captionFinale, cercaPexels, cercaPixabay, cercaStock, cartellaFoto, chiediScaletta, direttivaNota, fotoLibere, normalizzaScaletta, PROMPT_FOTO, oggiRoma, scegliTema, slugga, fontiWikipedia, inviaAnteprima, soggettoTema, validaScaletta, vocePerTema, orarioLibero, ORARI, GIORNI_TRA_CAROSELLI, ultimiGiorni, caroselliRecenti } from './genera.mjs';
import { aggiungiImmagini } from './finte.fixture.mjs';
import { decidi, scegliCartella, cartelleDelGiorno, pubblicaCarosello } from './pubblica-ig.mjs';
import { scegliProdotto, prodottiInCoda, leggiNotaShop, cartellaArchivio, cartellaArchivioGemini, stessaMarca, fattiOggi } from './shop.mjs';
import { capoversi, corpoAmpio, datoForte, esc, grafica, htmlSlide, senzaNumero, testoHtml, titoloHtml } from './render.mjs';
import { animabile, daAnimare, htmlAnimata, numeroDaContare } from './anima.mjs';

const buona = () => ({
  slug: 'Walkman 1979',
  perche_fermarsi: 'Prima del 1979 la musica stava ferma in salotto: un oggetto da 150 dollari l\'ha portata in strada.',
  promessa: 'Capire perché il primo Walkman ha portato la musica fuori casa.',
  slide: [
    { layout: 'copertina', kicker: 'Tokyo, estate 1979', titolo: 'La musica esce di casa', evidenzia: ['musica'], cerca: 'Sony Walkman TPS-L2' },
    { layout: 'dato', passo: 'quanto costava uscire con la musica', data: '1 luglio 1979', numero: '150 $', titolo: 'Il prezzo del primo Walkman', evidenzia: ['prezzo'], testo: 'Costava circa **150 dollari**.' },
    { layout: 'scena', passo: 'com\'era fatto', kicker: 'Il TPS-L2', titolo: 'Blu e argento, due cuffie', testo: 'Due prese per ascoltare **in due**: i tecnici pensavano che da soli fosse maleducazione, e aggiunsero un tasto per parlarsi.', cerca: 'Walkman TPS-L2 1979' },
    { layout: 'dato', passo: 'quanti lo hanno voluto', numero: '400 mln', titolo: 'Walkman venduti nel mondo', evidenzia: ['venduti'], testo: 'Fino al **2010**, cassette comprese.' },
    { layout: 'scena', passo: 'il gesto che prima non esisteva', kicker: 'Pubblicità', titolo: 'Ascoltare camminando', testo: 'Lo slogan di **Sony** nel 1980.', cerca: 'Walkman advertisement' },
    { layout: 'chiusura', kicker: 'Il verdetto', titolo: 'Ha inventato la colonna sonora personale', evidenzia: ['colonna'], testo: 'Se vuoi sentire un Walkman davvero, cerca un **TPS-L2** usato e non spendere più di 150 dollari.', domanda: 'Qual è stata la tua prima cassetta?' },
  ],
  tesi: 'Il Walkman ha portato la musica fuori casa.',
  numero_chiave: '400 milioni di pezzi venduti.',
  fonte: 'Sony, 1979',
  hashtag: ['#walkman', '#sony', '#anni80', '#musica', '#tecnologia'],
});

test('tema: diretto, poi la data di oggi, poi il primo libero; i temi usati si saltano', () => {
  const piano = { temi: [{ tema: 'Senza data A' }, { data: '2026-12-07', tema: 'Di oggi', note: 'n' }, { tema: 'Senza data B' }] };
  assert.deepEqual(scegliTema({ diretto: ' Walkman ', piano, oggi: '2026-12-07' }), { tema: 'Walkman', note: '', daPiano: false });
  assert.equal(scegliTema({ piano, oggi: '2026-12-07' }).tema, 'Di oggi');
  assert.equal(scegliTema({ piano, oggi: '2026-12-08' }).tema, 'Di oggi', 'una data passata non si perde');
  assert.equal(scegliTema({ piano, oggi: '2026-12-08', usati: ['di oggi'] }).tema, 'Senza data A');
  assert.equal(scegliTema({ piano, oggi: '2026-12-08', usati: ['di oggi', 'senza data a'] }).tema, 'Senza data B');
  assert.equal(scegliTema({ piano: ['Solo testo'], oggi: '2026-12-08' }).tema, 'Solo testo');
  assert.equal(scegliTema({ piano: null, oggi: '2026-12-08' }), null);
  assert.equal(scegliTema({ piano: [{ data: '2026-12-01', tema: 'Passato' }], oggi: '2026-12-08' }).tema, 'Passato', 'senza giro giornaliero il passato resta in coda');
  assert.equal(scegliTema({ piano: [{ data: '2026-12-30', tema: 'Futuro' }], oggi: '2026-12-08' }), null);
});

test('data in Italia e slug per Drive', () => {
  assert.equal(oggiRoma(new Date('2026-12-07T23:30:00Z')), '2026-12-08');
  assert.equal(slugga('Walkman: 1979/80?'), 'Walkman 1979 80');
  assert.equal(slugga(''), 'Senza titolo');
  assert.ok(slugga('x'.repeat(90)).length <= 40);
});

test('scaletta buona: nessun errore; le parole in oro devono stare nel titolo', () => {
  const s = normalizzaScaletta({ ...buona(), slide: buona().slide.map((x, i) => (i ? x : { ...x, evidenzia: ['musica', 'casa', 'inventata'] })) }, 'Walkman');
  assert.deepEqual(s.slide[0].evidenzia, ['musica', 'casa'], 'via le parole che non stanno nel titolo');
  assert.match(validaScaletta(s).join(), /massimo UNA parola del titolo, sono 2/);
  assert.deepEqual(validaScaletta(normalizzaScaletta(buona(), 'Walkman')), []);
});

test('scaletta: tutti gli errori che tornano a Gemini', () => {
  const s = normalizzaScaletta(buona(), 'Walkman');
  s.slide[0].layout = 'dato';
  s.slide[1].titolo = 'x'.repeat(71);
  s.slide[2].testo = Array(41).fill('parola').join(' ');
  s.slide[3] = { layout: 'dato', titolo: 'Senza cifra' };
  s.slide[4].layout = 'poster';
  s.slide[5].layout = 'ritaglio';
  s.caption = '';
  const e = validaScaletta(s).join('\n');
  for (const atteso of ['prima slide', 'ultima slide', '71 caratteri', '41 parole', 'numero', 'poster', 'caption']) assert.match(e, new RegExp(atteso));
  assert.match(validaScaletta({ slide: buona().slide.slice(0, 3), caption: 'x' }).join(), /ultima slide deve essere/);
  assert.match(validaScaletta({ slide: buona().slide.slice(0, 2), caption: 'x' }).join(), /da 4 a 7 slide per un carosello «news», sono 2/);
});

test('Gemini: 503 riprova lo stesso modello, poi cambia; gli errori tornano nel prompt con le fonti', async () => {
  const prompt = [];
  const risposte = [{ status: 503 }, { status: 400 }, { j: { ...buona(), slide: buona().slide.slice(0, 2) } }, { j: buona() }, { j: { promessa_mantenuta: true, fuori_filo: [], non_italiano: [] } }];
  const fetch = async (url, o) => {
    prompt.push({ url, testo: JSON.parse(o.body).contents[0].parts[0].text, chiave: o.headers['x-goog-api-key'] });
    const r = risposte.shift();
    if (r.status) return new Response('no', { status: r.status });
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(r.j) }] } }] });
  };
  const s = await chiediScaletta('Walkman', '', { fetch, env: { GEMINI_API_KEY_GRATIS: 'g', GEMINI_API_KEY: 'p' }, attese: [0], fonti: 'Il TPS-L2 uscì nel 1979.' });
  assert.equal(s.slide.length, 6);
  assert.deepEqual(prompt.map((x) => [x.url.match(/models\/([^:]+)/)[1], x.chiave]),
    [['gemini-flash-latest', 'g'], ['gemini-flash-latest', 'g'], ['gemini-flash-latest', 'p'], ['gemini-flash-latest', 'g'], ['gemini-flash-latest', 'g']]);
  assert.match(prompt[2].testo, /FONTI[\s\S]*TPS-L2 uscì nel 1979/);
  assert.doesNotMatch(prompt[2].testo, /ERRORI/);
  assert.match(prompt[3].testo, /ERRORI[\s\S]*sono 2/);
  assert.match(prompt[4].testo, /revisore[\s\S]*PROMESSA: Capire perché/, 'a regole passate legge il revisore');
  await assert.rejects(chiediScaletta('x', '', { fetch, env: {} }), /GEMINI_API_KEY/);
});

test('immagini: candidati da ricerca e voce, sceglie il modello (anche nessuna), mai la stessa foto due volte', async () => {
  const s = normalizzaScaletta(buona(), 'Walkman');
  const foto = (t) => ({ url: `u:${t}`, titolo: t, descrizione: '', credito: `Autore ${t} · CC BY` });
  const cercate = [];
  const cerca = async (q) => { cercate.push(q); return q.includes('TPS-L2') ? [foto('TPS-L2.jpg')] : []; };
  let voci;
  const scegli = async (v) => { voci = v; return [0, null, 0, null, null, null]; }; // la terza rivuole la stessa foto
  const n = await aggiungiImmagini(s, { cerca, scegli, pool: [foto('Akio Morita.jpg')], scarica: async (u) => `data:image/jpeg;base64,${u}`, controlla: async () => ({ ok: true, motivo: '', punteggio: null }) });
  // 12/12: «nessuna foto» del modello non ferma più nulla: le foto avanzate si provano comunque (ognuna una volta sola)
  assert.equal(n, 2);
  assert.deepEqual(cercate.slice(0, 2), ['Sony Walkman TPS-L2', 'Sony Walkman']);
  assert.deepEqual(voci.map((v) => v.n), [1, 2, 3, 4, 5, 6]); // anche dato e verdetto (7/12), non la chiusura
  assert.deepEqual(voci[0].candidati.map((c) => c.titolo), ['TPS-L2.jpg', 'Akio Morita.jpg']);
  assert.equal(s.slide[0].fotoFile, 'TPS-L2.jpg');
  assert.equal(s.slide.filter((x) => x.fotoFile === 'TPS-L2.jpg').length, 1, 'mai la stessa foto due volte');
  assert.equal(s.slide.filter((x) => x.fotoFile === 'Akio Morita.jpg').length, 1);
  assert.match(PROMPT_FOTO(voci), /SLIDE 1 \(copertina\)[\s\S]*F2 \[Commons\]: Akio Morita\.jpg/);
  assert.doesNotMatch(captionFinale(s), /Foto:/, 'i crediti stanno sulle pagine, non in didascalia');
  const lunga = captionFinale({ ...s, tesi: 'x'.repeat(900) });
  assert.ok(lunga.length <= 600);
  assert.match(lunga, /…\n\n400 milioni di pezzi venduti\.\n\nFonte: Sony, 1979\n\n#walkman #sony #anni80$/, 'si accorcia la tesi, mai fonte e hashtag; la domanda sta solo nella slide');
});

test('immagini: la ricerca non riempie tutti i posti, le foto della voce arrivano sempre', async () => {
  const s = normalizzaScaletta(buona(), 'Walkman');
  const foto = (t) => ({ url: `u:${t}`, titolo: t, descrizione: '', credito: 'CC BY' });
  const cerca = async (q) => Array.from({ length: 14 }, (_, i) => foto(`${q}-${i}.jpg`));
  let voci;
  const righe = [];
  await aggiungiImmagini(s, { cerca, scegli: async (v) => { voci = v; return v.map(() => null); }, pool: ['a', 'b', 'c'].map(foto), log: (r) => righe.push(r), scarica: async (u) => u, controlla: async () => ({ ok: false, motivo: 'prova', punteggio: null }) });
  for (const v of voci) assert.ok(['a', 'b', 'c'].every((t) => v.candidati.some((c) => c.titolo === t)));
  assert.match(righe[0], /^foto pagina 1: 7 ricerca \+ 0 stock \+ 3 voce, nessuna passa i controlli$/);
});

test('Pixabay: senza chiave nessuna chiamata; chiave nell\'indirizzo; foto e crediti; cercaStock la preferisce a Pexels', async () => {
  const chiamate = [];
  const fetchFn = async (u) => { chiamate.push(String(u)); return { ok: true, json: async () => (String(u).includes('pixabay') ? { hits: [{ id: 9, tags: 'server, data center', user: 'Luca', largeImageURL: 'https://pixabay.com/get/9.jpg' }, { id: 10 }] } : { photos: [] }) }; };
  assert.deepEqual(await cercaPixabay('data center', fetchFn, ''), []);
  assert.equal(chiamate.length, 0);
  const trovate = await cercaPixabay('data center', fetchFn, 'chiave-finta');
  assert.match(chiamate[0], /^https:\/\/pixabay\.com\/api\/\?key=chiave-finta&q=data\+center&image_type=photo&orientation=horizontal&safesearch=true&per_page=6$/);
  assert.deepEqual(trovate, [{ url: 'https://pixabay.com/get/9.jpg', titolo: 'Pixabay 9', descrizione: 'server, data center', anno: '', credito: 'Luca · Pixabay', fonte: 'Pixabay' }]);
  const prima = process.env.PIXABAY_API_KEY;
  try {
    process.env.PIXABAY_API_KEY = 'k';
    assert.equal((await cercaStock('x', fetchFn))[0].fonte, 'Pixabay');
    delete process.env.PIXABAY_API_KEY;
    chiamate.length = 0;
    await cercaStock('x', fetchFn);
    assert.ok(chiamate.every((u) => !u.includes('pixabay')));
  } finally { if (prima === undefined) delete process.env.PIXABAY_API_KEY; else process.env.PIXABAY_API_KEY = prima; }
  const s = { caption: 'Ciao', slide: [{ credito: 'Luca · Pixabay', fotoFonte: 'Pixabay' }, { credito: 'Mia · Pexels', fotoFonte: 'Pexels' }] };
  assert.doesNotMatch(captionFinale(s), /Foto:/);
  assert.match(PROMPT_FOTO([{ n: 1, slide: { layout: 'dato', titolo: 'T' }, candidati: trovate }]), /F1 \[Pixabay\]: Pixabay 9 — server, data center/);
});
test('Pexels: senza chiave nessuna chiamata; chiave senza «Bearer»; foto segnate, scelte e accreditate', async () => {
  const chiamate = [];
  const fetchFn = async (u, o) => { chiamate.push({ u: String(u), auth: o.headers.authorization }); return { ok: true, json: async () => ({ photos: [{ id: 7, alt: 'Padlock on a keyboard', photographer: 'Mia Rossi', src: { large2x: 'https://images.pexels.com/7.jpg' } }, { id: 8, src: {} }] }) }; };
  assert.deepEqual(await cercaPexels('padlock keyboard', fetchFn, ''), []);
  assert.equal(chiamate.length, 0);
  const trovate = await cercaPexels('padlock keyboard', fetchFn, 'chiave-finta');
  assert.equal(chiamate[0].auth, 'chiave-finta');
  assert.match(chiamate[0].u, /^https:\/\/api\.pexels\.com\/v1\/search\?query=padlock\+keyboard&per_page=6&orientation=landscape$/);
  assert.deepEqual(trovate, [{ url: 'https://images.pexels.com/7.jpg', titolo: 'Pexels 7', descrizione: 'Padlock on a keyboard', anno: '', credito: 'Mia Rossi · Pexels', fonte: 'Pexels' }]);

  const s = normalizzaScaletta(buona(), 'Walkman');
  s.slide[2].cerca = 'cassette headphones'; // generica: gli archivi stock non si interrogano coi nomi propri
  const commons = (t) => ({ url: `u:${t}`, titolo: t, descrizione: '', credito: `Autore ${t} · CC BY` });
  let voci;
  const scegli = async (v) => { voci = v; return v.map((x) => (x.n === 1 ? 0 : x.n === 3 ? 0 : null)); };
  const righe = [];
  const n = await aggiungiImmagini(s, { cerca: async (q) => (q.includes('TPS-L2') ? [commons('TPS-L2.jpg')] : []), stock: async () => trovate, scegli, log: (r) => righe.push(r), scarica: async (u) => `data:image/jpeg;base64,${u}`, controlla: async () => ({ ok: true, motivo: '', punteggio: { pertinenza: 9, riconoscibile: 9 } }) }); // senza il controllo visivo una foto stock non entra (14/12)
  assert.equal(n, 2);
  assert.match(PROMPT_FOTO(voci), /F1 \[Commons\]: TPS-L2\.jpg[\s\S]*F1 \[Pexels\]: Pexels 7 — Padlock on a keyboard/);
  assert.deepEqual(voci.map((v) => v.n), [1, 3]); // la 5 cerca «Walkman»: niente stock. Dato e verdetto senza «cerca» né foto della voce: niente candidati
  assert.deepEqual(s.slide.map((x) => x.fotoFonte), ['Commons', undefined, 'Pexels', undefined, undefined, undefined]);
  assert.match(righe[0], /^foto pagina 1: 1 ricerca \+ 0 stock \+ 0 voce, foto messa$/);
  assert.doesNotMatch(captionFinale(s), /Foto:/);
});

test('foto di Denis: prima della ricerca online, prima dove la foto è il soggetto, senza credito; cartella dal tema', async () => {
  const galleria = (...nomi) => ({ storico: {}, oggi: '2026-12-24', foto: nomi.map((n) => ({ url: `galleria:${n}`, chiave: n, percorso: n, titolo: n, fonte: 'Foto tua' })), prendi: (f) => `data:${f.chiave}` }), buono = async () => ({ ok: true, motivo: '', punteggio: { pertinenza: 9, riconoscibile: 9 } });
  const s = normalizzaScaletta(buona(), 'Walkman');
  let voci = [];
  const scegli = async (v) => { voci = v; return v.map(() => 0); };
  const proprie = new Set(s.slide.map((x) => x.cerca).filter(Boolean)); // solo le ricerche delle slide: la ricerca mirata (12/12) non trova nulla
  const cerca = async (q) => (proprie.has(q) ? [{ url: `u:${q}`, titolo: q, descrizione: '', credito: 'X · CC BY' }] : []);
  const n = await aggiungiImmagini(s, { cerca, scegli, galleria: galleria('01.jpg'), scarica: async (u) => `data:${u}`, controlla: buono });
  assert.equal(n, 3);
  assert.equal(s.slide[0].immagine, 'data:01.jpg');
  assert.equal(s.slide[0].credito, undefined);
  assert.deepEqual(voci.map((v) => v.n), [3, 5]);
  const t = normalizzaScaletta(buona(), 'Walkman');
  await aggiungiImmagini(t, { cerca, scegli, galleria: galleria('01.jpg', '02.jpg', '03.jpg', '04.jpg'), scarica: async (u) => `data:${u}`, controlla: buono });
  assert.deepEqual(t.slide.map((x) => x.fotoFile || null).slice(0, 6), ['01.jpg', '04.jpg', '02.jpg', null, '03.jpg', null], 'prima copertina e ritagli, poi dato/verdetto');
  assert.equal(cartellaFoto('storia di Resident Evil', ['Zelda', 'Resident Evil', 'Evil']), 'Resident Evil');
  assert.equal(cartellaFoto('Storia del Walkman', ['walkman']), 'walkman');
  assert.equal(cartellaFoto('storia di Zelda', ['Resident Evil']), null);
});

test('foto libere: niente file locali (non liberi), licenze chiuse, disegni o foto piccole', () => {
  const p = (title, o = {}) => ({ title, imagerepository: o.repo || 'shared', imageinfo: [{ thumburl: 't', mime: o.mime || 'image/jpeg', width: o.w || 2000,
    extmetadata: { LicenseShortName: { value: o.lic || 'CC BY-SA 4.0' }, Artist: { value: '<a>Mario</a>' }, ImageDescription: { value: '<i>Shinji Mikami</i> nel 2008' } } }] });
  const out = fotoLibere([p('File:Mikami.jpg'), p('File:Cover.jpg', { repo: 'local' }), p('File:Fair.jpg', { lic: 'Fair use' }), p('File:Logo.svg', { mime: 'image/svg+xml' }), p('File:Mini.jpg', { w: 300 })]);
  assert.equal(fotoLibere([p('File:Colosseo.jpg', { repo: 'local' })], { suCommons: true }).length, 1, 'su Commons i file «local» vanno bene');
  assert.deepEqual(out.map((x) => x.titolo), ['Mikami.jpg']);
  assert.equal(out[0].descrizione, 'Shinji Mikami nel 2008');
  assert.equal(out[0].credito, 'Mario · CC BY-SA 4.0');
});

test('render: HTML della pagina (oro, contatore, crediti, layout, niente HTML dai testi)', () => {
  assert.equal(titoloHtml('Il giorno della musica', ['musica']), 'Il giorno della <span class="oro">musica</span>');
  assert.equal(esc('<b>&'), '&lt;b&gt;&amp;');
  const s = { layout: 'scena', kicker: 'K', titolo: 'Titolo <script>', testo: 'T', immagine: 'data:image/jpeg;base64,AA', credito: 'Mario · CC BY' };
  const h = htmlSlide(s, 2, 6);
  assert.match(h, /class="contatore"><b>03<\/b>\/06</);
  assert.match(h, /Foto: Mario · CC BY/);
  assert.match(h, /class="slide s-scena/);
  assert.doesNotMatch(h, /Titolo <script>/);
  assert.match(htmlSlide({ layout: 'copertina', titolo: 'X' }, 0, 6), /class="slide s-copertina"/);
});

test('dato: il titolo non ripete la cifra gigante', () => {
  assert.equal(senzaNumero('65.000 spettatori per il tiranno', '65.000'), 'spettatori per il tiranno');
  assert.equal(senzaNumero('Spettatori: 65.000', '65.000'), 'Spettatori:');
  assert.equal(senzaNumero('4 milioni di copie', '4 mln'), 'milioni di copie');
  assert.equal(senzaNumero('Walkman venduti', '400 mln'), 'Walkman venduti');
  assert.equal(senzaNumero('65.000', '65.000'), '65.000'); // mai un titolo vuoto
  const s = normalizzaScaletta({ slide: [{ layout: 'dato', numero: '65.000', titolo: '65.000 spettatori', evidenzia: ['spettatori'] }] }, 'x');
  assert.equal(s.slide[0].titolo, 'spettatori');
  assert.deepEqual(s.slide[0].evidenzia, ['spettatori']);
  const h = htmlSlide({ layout: 'dato', numero: '65.000', titolo: '65.000 spettatori' }, 1, 6);
  assert.match(h, /<h1 class="titolo"[^>]*>spettatori<\/h1>/);
});

test('ritaglio senza foto: pagina piena, grassetti, due capoversi, mai un buco in alto', () => {
  assert.equal(testoHtml('Il **Colosseo** <b> e ** spaiati'), 'Il <strong>Colosseo</strong> &lt;b&gt; e  spaiati');
  assert.deepEqual(capoversi('Una frase breve. Poi un\'altra frase un po\' più lunga. E la terza.'), ['Una frase breve.', 'Poi un\'altra frase un po\' più lunga. E la terza.']);
  assert.deepEqual(capoversi('Una sola frase'), ['Una sola frase']);
  const r = { layout: 'scena', kicker: 'Anfiteatro Flavio', titolo: 'Cento giorni di giochi', testo: 'Tito lo inaugura nell\'80 d.C. con cento giorni di giochi. Muoiono **9.000 animali**.' };
  const a = htmlSlide(r, 2, 6), b = htmlSlide(r, 4, 6);
  assert.match(a, /class="slide s-testo"/, 'una «scena» senza foto è una pagina di testo');
  assert.match(a, /class="contenuto pieno ottica ampia"/);
  assert.match(b, /class="contenuto pieno ottica ampia"/, 'anche la seconda pagina di testo');
  assert.match(htmlSlide({ ...r, testo: 'Una frase breve.' }, 4, 6), /class="contenuto pieno ottica ampia"/, 'frase breve: mai tutta in basso');
  assert.equal((a.match(/<p class="testo">/g) || []).length, 2);
  assert.match(a, /<strong>9\.000 animali<\/strong>/);
  assert.equal((a.match(/>itsblackden</gi) || []).length, 1); // il marchio solo in alto a sinistra
});

test('render: 6 pagine PNG 1080×1350 e i JPG per Instagram', { timeout: 120_000 }, async (t) => {
  const { apriBrowser, renderizza } = await import('./render.mjs');
  try { const b = await apriBrowser(); await b.close(); } catch { t.skip('niente browser qui'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-'));
  const pagine = await renderizza(normalizzaScaletta(buona(), 'Walkman'), dir);
  assert.deepEqual(pagine, ['01.png', '02.png', '03.png', '04.png', '05.png', '06.png']);
  const png = fs.readFileSync(path.join(dir, '01.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1350]);
  assert.equal(fs.readdirSync(path.join(dir, 'jpg')).length, 6);
  fs.rmSync(dir, { recursive: true, force: true });
});

// Graph API finta: registra le chiamate, i figli sono «IN_PROGRESS» una volta e poi «FINISHED»
function graphFinta({ rifiuta } = {}) {
  const chiamate = [];
  const visti = new Set();
  let n = 0;
  const fetch = async (url, o = {}) => {
    const u = new URL(url);
    const corpo = o.body ? Object.fromEntries(new URLSearchParams(o.body)) : null;
    chiamate.push({ metodo: o.method || 'GET', path: u.pathname, corpo });
    if (u.pathname === '/v1/io/media') return Response.json({ id: corpo.media_type === 'CAROUSEL' ? 'car' : `f${++n}` });
    if (u.pathname === '/v1/io/media_publish') return Response.json({ id: 'post1' });
    if (u.pathname === '/v1/post1') return Response.json({ permalink: 'https://instagram.com/p/x' });
    const id = u.pathname.split('/').pop();
    if (id === rifiuta) return Response.json({ status_code: 'ERROR', status: 'immagine non valida' });
    const prima = !visti.has(id); visti.add(id);
    return Response.json({ status_code: prima ? 'IN_PROGRESS' : 'FINISHED' });
  };
  return { fetch, chiamate };
}

test('carosello: figli is_carousel_item, contenitore CAROUSEL coi figli in ordine, poi media_publish', async () => {
  const g = graphFinta();
  const attese = [];
  const r = await pubblicaCarosello({ base: 'https://g.test/v1', io: 'io', token: 'tok', urls: ['https://a/1.jpg', 'https://a/2.jpg', 'https://a/3.jpg'], caption: 'Ciao', fetch: g.fetch, attesa: async (ms) => attese.push(ms) });
  assert.deepEqual(r, { id: 'post1', link: 'https://instagram.com/p/x', video: 0 });
  const post = g.chiamate.filter((c) => c.metodo === 'POST');
  assert.deepEqual(post.slice(0, 3).map((c) => [c.corpo.image_url, c.corpo.is_carousel_item]), [['https://a/1.jpg', 'true'], ['https://a/2.jpg', 'true'], ['https://a/3.jpg', 'true']]);
  assert.deepEqual(post[3].corpo, { media_type: 'CAROUSEL', children: 'f1,f2,f3', caption: 'Ciao', access_token: 'tok' });
  assert.deepEqual(post[4], { metodo: 'POST', path: '/v1/io/media_publish', corpo: { creation_id: 'car', access_token: 'tok' } });
  assert.equal(attese.length, 4); // un'attesa per ogni contenitore ancora in elaborazione
});

test('carosello: una pagina rifiutata ferma tutto prima della pubblicazione; meno di 2 immagini no', async () => {
  const g = graphFinta({ rifiuta: 'f2' });
  await assert.rejects(pubblicaCarosello({ base: 'https://g.test/v1', io: 'io', token: 't', urls: ['1', '2'], caption: '', fetch: g.fetch, attesa: async () => {} }), /pagina 2: immagine non valida/);
  assert.ok(!g.chiamate.some((c) => c.path.endsWith('media_publish')));
  await assert.rejects(pubblicaCarosello({ base: 'b', io: 'io', token: 't', urls: ['1'], caption: '', fetch: g.fetch }), /da 2 a 10/);
});

test('carosello misto: pagine video come VIDEO; un video rifiutato torna foto nello stesso posto', async () => {
  const g = graphFinta({ rifiuta: 'f3' });
  const detti = [];
  const r = await pubblicaCarosello({ base: 'https://g.test/v1', io: 'io', token: 't', caption: 'c', fetch: g.fetch, attesa: async () => {}, log: (x) => detti.push(x),
    urls: ['https://a/1.jpg', { foto: 'https://a/2.jpg', video: 'https://a/2.mp4' }, { foto: 'https://a/3.jpg', video: 'https://a/3.mp4' }] });
  assert.equal(r.video, 1);
  const figli = g.chiamate.filter((c) => c.metodo === 'POST' && c.path === '/v1/io/media' && c.corpo.media_type !== 'CAROUSEL').map((c) => c.corpo);
  assert.deepEqual(figli.map((c) => [c.media_type, c.video_url || c.image_url, c.is_carousel_item]), [
    [undefined, 'https://a/1.jpg', 'true'], ['VIDEO', 'https://a/2.mp4', 'true'], ['VIDEO', 'https://a/3.mp4', 'true'], [undefined, 'https://a/3.jpg', 'true']]);
  assert.equal(g.chiamate.find((c) => c.corpo?.media_type === 'CAROUSEL').corpo.children, 'f1,f2,f4');
  assert.match(detti[0], /pagina 3: video non accettato/);
});

test('voce di Wikipedia: quella contenuta nel tema, non il primo risultato', () => {
  assert.equal(vocePerTema('storia di Resident Evil', ['Resident Evil Requiem', 'Resident Evil (serie)', 'Resident Evil 4']), 'Resident Evil (serie)');
  assert.equal(vocePerTema('storia di Resident Evil', ['Resident Evil Requiem', 'Resident Evil']), 'Resident Evil');
  assert.equal(vocePerTema('il Walkman', ['Sony', 'Walkman']), 'Walkman');
  assert.equal(vocePerTema('Zelda', ['The Legend of Zelda']), 'The Legend of Zelda');
  assert.equal(vocePerTema('x', []), null);
  assert.equal(soggettoTema("Crunchyroll: cos'è e come funziona"), 'Crunchyroll');
  assert.equal(soggettoTema('Perché il Colosseo? La storia'), 'Perché il Colosseo');
  assert.equal(soggettoTema('il Walkman'), 'il Walkman');
});

test('fonti Wikipedia: tema a frase, se nessun titolo ci sta dentro cerca il soggetto', async () => {
  const fetchFn = async (u) => {
    const p = u.searchParams; const corpo = p.get('list') === 'search'
      ? { query: { search: (p.get('srsearch') === 'Crunchyroll' ? ['Crunchyroll', 'Sony'] : ['Kamikatsu', 'Manga']).map((title) => ({ title })) } }
      : p.get('prop') === 'extracts' ? { query: { pages: [{ extract: `testo di ${p.get('titles')}` }] } } : { query: { pages: [] } };
    return { ok: true, json: async () => corpo };
  };
  const { testo } = await fontiWikipedia("Crunchyroll: cos'è e come funziona", fetchFn);
  assert.match(testo, /testo di Crunchyroll/);
  assert.doesNotMatch(testo, /Kamikatsu/);
});

test('anima: solo copertina e dato si muovono, senza three.js', () => {
  const s = buona().slide;
  assert.deepEqual(s.map(animabile), [true, true, false, true, false, false]);
  assert.deepEqual(daAnimare(s), [0, 1, 3], 'nessuna quota di pagine in movimento');
  assert.deepEqual(numeroDaContare('275.000'), { prima: '', valore: 275000, decimali: 0, punti: true, dopo: '', testo: '275.000' });
  assert.equal(numeroDaContare('1,2 miliardi').valore, 1.2);
  assert.equal(numeroDaContare('1,2 miliardi').dopo, ' miliardi');
  assert.equal(numeroDaContare('mai'), null);
  const h = htmlAnimata({ ...s[0], immagine: 'data:image/jpeg;base64,AAAA' }, 0, 6);
  assert.doesNotMatch(h, /<canvas id="anima"|three\.module\.min\.js/);
  assert.match(h, /window\.SCENA=\{/);
  assert.match(h, /window\.__seek/);
});

test('dato: la barra solo per una percentuale che dice di che cosa; numero forte e spiegato', () => {
  assert.deepEqual(grafica({ layout: 'dato', numero: '38%', etichetta: 'delle famiglie' }), { tipo: 'percento', p: 0.38 });
  assert.equal(grafica({ layout: 'dato', numero: '38%' }).tipo, 'niente');
  const d = { layout: 'dato', numero: '150 $', titolo: 'Il prezzo del primo Walkman', testo: 'Nel 1979.' };
  assert.equal(datoForte(d), true);
  for (const x of [{ numero: '1979' }, { numero: 'N64' }, { numero: '' }, { testo: '' }, { titolo: '150 $' }]) assert.equal(datoForte({ ...d, ...x }), false, JSON.stringify(x));
});

const QA_OK = { esito: 'ok', verifica: { esito: 'verificato', fonte: { letta: 'ANSA, 24 dicembre 2026' }, motivi: [] } };
test('decidi: alle 13:30 solo «pronto» con anteprima arrivata; il tasto non chiede l\'anteprima', () => {
  assert.equal(decidi({ stato: 'pronto', anteprima_inviata: true }, { manuale: false, qa: QA_OK }).fai, true);
  assert.match(decidi({ stato: 'pronto', anteprima_inviata: false }, { manuale: false, qa: QA_OK }).perche, /anteprima/);
  assert.equal(decidi({ stato: 'pronto', anteprima_inviata: false }, { manuale: true, qa: QA_OK }).fai, true);
  assert.match(decidi({ stato: 'saltato' }, { manuale: true, qa: QA_OK }).perche, /saltato/);
  assert.match(decidi({ stato: 'pubblicato' }, { manuale: true, qa: QA_OK }).perche, /già/);
  assert.equal(decidi(null, { manuale: false, qa: QA_OK }).fai, false);
});

test('decidi: la prova si pubblica solo col tasto; «programmato» ferma il giro delle 13:30 ma non il bot', () => {
  assert.equal(decidi({ stato: 'prova' }, { manuale: true, qa: QA_OK }).fai, true);
  assert.equal(decidi({ stato: 'prova' }, { manuale: false, qa: QA_OK }).fai, false);
  assert.match(decidi({ stato: 'pronto', anteprima_inviata: true, programmato: '18:30' }, { manuale: false, qa: QA_OK }).perche, /18:30/);
  assert.equal(decidi({ stato: 'pronto', anteprima_inviata: true, programmato: '18:30' }, { manuale: true, qa: QA_OK }).fai, true);
});

test('scegliCartella: nome esatto (anche una prova) o la prima della data', () => {
  const c = ['Prova editoriale - 2026-12-08 - lego', 'Editoriale - 2026-12-08 - lego', 'Editoriale - 2026-12-07 - ieri'];
  assert.equal(scegliCartella(c, { data: '2026-12-08', cartella: 'Prova editoriale - 2026-12-08 - lego' }), 'Prova editoriale - 2026-12-08 - lego');
  assert.equal(scegliCartella(c, { data: '2026-12-08', cartella: 'non c\'è' }), null);
  assert.equal(scegliCartella(c, { data: '2026-12-08' }), 'Editoriale - 2026-12-08 - lego');
  assert.equal(scegliCartella(c, { data: '2026-12-09' }), null);
});

test('anteprima: la prova manda il campo «prova» (il bot toglie i tasti), il giro vero no', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-ant-'));
  fs.mkdirSync(path.join(dir, 'jpg'));
  fs.writeFileSync(path.join(dir, 'jpg', '01.jpg'), 'x');
  const vecchio = process.env.NOTIFY_URL;
  process.env.NOTIFY_URL = 'https://bot.example/notify';
  try {
    const visti = [];
    const fetchFn = async (u, o) => { visti.push({ u, prova: o.body.get('prova') }); return { ok: true }; };
    assert.equal(await inviaAnteprima({ dir, data: '2026-12-07', cartella: 'c', caption: 'x', verificato: true, prova: true, fetchFn }), true);
    await inviaAnteprima({ dir, data: '2026-12-07', cartella: 'c', caption: 'x', verificato: true, fetchFn });
    assert.deepEqual(visti, [{ u: 'https://bot.example/editoriale', prova: 'true' }, { u: 'https://bot.example/editoriale', prova: null }]);
  } finally {
    if (vecchio === undefined) delete process.env.NOTIFY_URL; else process.env.NOTIFY_URL = vecchio;
  }
});

test('anteprima: i tasti (la cartella) alle prove solo da main; il giro vero li ha sempre', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-tasti-'));
  fs.mkdirSync(path.join(dir, 'jpg')); fs.writeFileSync(path.join(dir, 'jpg', '01.jpg'), 'x');
  const cartella = async (ref, prova) => {
    let vista;
    const env = { NOTIFY_URL: 'https://bot.example/notify', ...(ref ? { GITHUB_REF_NAME: ref } : {}) };
    assert.equal(await inviaAnteprima({ dir, data: '2026-12-24', cartella: 'c', caption: 'x', verificato: true, prova, env, fetchFn: async (u, o) => { vista = [o.body.get('cartella'), o.body.get('prova')]; return { ok: true }; } }), true);
    return vista;
  };
  assert.deepEqual(await cartella('main', true), ['c', 'true']);
  assert.deepEqual(await cartella('feat/x', true), [null, 'true']);
  assert.deepEqual(await cartella('', true), [null, 'true'], 'fuori da GitHub: mai i tasti');
  assert.deepEqual(await cartella('feat/x', false), ['c', null]);
});

test('blackden-v1: niente pagina di chiusura fissa, il verdetto chiude con la domanda a bivio', () => {
  const a = htmlSlide({ layout: 'chiusura', titolo: 'Vale i soldi', testo: 'Per chi gira **ogni giorno**.', domanda: 'Lo compreresti o è una *truffa*?' }, 5, 6);
  assert.doesNotMatch(a, /Grazie per aver letto|Seguimi per supportarmi/);
  assert.match(a, /Lo compreresti o è una truffa\?</);
})

test('prompt: c\'è sempre la data di oggi e la regola contro i modelli superati', async () => {
  const { PROMPT } = await import('./genera.mjs');
  const p = PROMPT('Claude', '', [], 'Claude è un modello.', 9, { oggi: '2026-12-07' });
  assert.match(p, /Data odierna: 2026-12-07/);
  assert.match(p, /Mai presentare come attuali versioni, prezzi o cariche superati/);
  assert.match(PROMPT('x', ''), new RegExp(`Data odierna: ${oggiRoma()}`));
  const a = PROMPT('Titolo', '', [], '[Articolo: Il Post, 2026-12-01]', 9, { oggi: '2026-12-07', articolo: true });
  assert.match(a, /FONTE PRIMARIA E VINCOLANTE[\s\S]*Il Post/);
  assert.doesNotMatch(a, /Wikipedia/);
});

test('Gemini senza link: chiede la ricerca Google; se il modello la rifiuta (400) riprova senza', async () => {
  const corpi = [];
  const risposte = [{ status: 400 }, { testo: '```json\n' + JSON.stringify(buona()) + '\n```' }, { testo: '{"promessa_mantenuta":true}' }];
  const fetch = async (url, o) => {
    corpi.push(JSON.parse(o.body));
    const r = risposte.shift();
    if (r.status) return new Response('no', { status: r.status });
    return Response.json({ candidates: [{ content: { parts: [{ text: r.testo }] } }] });
  };
  const info = {};
  const s = await chiediScaletta('Claude', '', { fetch, env: { GEMINI_API_KEY: 'p' }, attese: [0], ricerca: true, info, oggi: '2026-12-07' });
  assert.equal(s.slide.length, 6);
  assert.deepEqual(corpi[0].tools, [{ googleSearch: {} }]);
  assert.equal(corpi[0].generationConfig.responseMimeType, undefined, 'con gli strumenti niente JSON forzato');
  assert.match(corpi[0].contents[0].parts[0].text, /Data odierna: 2026-12-07[\s\S]*ricerca Google/);
  assert.equal(corpi[1].tools, undefined);
  assert.equal(corpi[1].generationConfig.responseMimeType, 'application/json');
  assert.equal(info.ricerca, undefined, 'la risposta non ha usato la ricerca');

  // con la ricerca usata davvero: info.ricerca = true
  const fetch2 = async () => Response.json({ candidates: [{ content: { parts: [{ text: 'Ecco: ' + JSON.stringify(buona()) }] }, groundingMetadata: { webSearchQueries: ['claude ultimo modello'] } }] });
  const info2 = {};
  await chiediScaletta('Claude', '', { fetch: fetch2, env: { GEMINI_API_KEY: 'p' }, attese: [0], ricerca: true, info: info2 });
  assert.equal(info2.ricerca, true);
});

test('articolo: le sue foto vengono prima e la caption chiude con «Fonte: testata, data»', async () => {
  const s = normalizzaScaletta(buona(), 'Walkman');
  s.caption = 'Testo. #walkman';
  const art = { url: 'https://x.it/a', titolo: 'Pezzo', testata: 'Il Post', data: '2026-12-01', testo: 't', immagini: [{ url: 'u:art', titolo: 'Il Post · foto 1', descrizione: 'il walkman', credito: 'Il Post', fonte: 'Articolo' }] };
  let voci;
  const scegli = async (v) => { voci = v; return [v[0].candidati.findIndex((c) => c.fonte === 'Articolo')]; }; // la foto dell'articolo è DOPO quelle della slide (12/12)
  await aggiungiImmagini(s, { cerca: async () => [{ url: 'u:c', titolo: 'C.jpg', credito: 'Autore · CC BY' }], stock: async () => [], scegli, articolo: art.immagini, scarica: async (u) => `data:image/jpeg;base64,${u}`, controlla: async () => ({ ok: true, motivo: '', punteggio: null }) });
  assert.equal(voci[0].candidati[0].url, 'u:c', 'prima i candidati della slide');
  assert.equal(voci[0].candidati.at(-1).fonte, 'Articolo', 'poi quelli dell\'articolo');
  assert.equal(s.slide[0].fotoFonte, 'Articolo');
  assert.match(PROMPT_FOTO(voci), /F1 \[Articolo\]: Il Post · foto 1/);
  const c = captionFinale(s, art);
  assert.equal(c, 'Il Walkman ha portato la musica fuori casa.\n\n400 milioni di pezzi venduti.\n\nFonte: Il Post, 1 dicembre 2026\n\n#walkman #sony #anni80');
  const lunga = captionFinale({ ...s, tesi: 'x'.repeat(3000) }, art);
  assert.ok(lunga.length <= 600);
  assert.match(lunga, /Fonte: Il Post, 1 dicembre 2026/, 'la fonte non si taglia mai');
  assert.match(captionFinale(s), /Fonte: Sony, 1979/, 'senza articolo la fonte della scaletta');
});

test('dettagli 7/12: niente firma nel verdetto; in mezzo solo prove', () => {
  const h = htmlSlide({ layout: 'chiusura', titolo: 'Tesi', testo: 'x' }, 7, 9);
  assert.doesNotMatch(h, /class="firma"/);
  const s = buona();
  const dato = { layout: 'dato', numero: '18 MESI', titolo: 'di lavoro' };
  s.slide.splice(1, 0, dato, dato);
  assert.match(validaScaletta(s).join(), /da 4 a 7 slide per un carosello «news», sono 8/);
  const v = buona();
  v.slide[2] = { ...v.slide[2], layout: 'chiusura' };
  assert.match(validaScaletta(v).join(), /stanno solo all'inizio e alla fine/);
});

test('nota di Denis: direttiva editoriale prioritaria nel prompt (copertina, sviluppo, verdetto)', async () => {
  const { PROMPT } = await import('./genera.mjs');
  const nota = 'la BBC non lo dice, ma i dazi stanno uccidendo le piccole fabbriche';
  const p = PROMPT('Titolo neutro della BBC', nota, [], '[Articolo: BBC]', 9, { oggi: '2026-12-07', articolo: true });
  assert.match(p, /DIRETTIVA EDITORIALE PRIORITARIA DI DENIS/);
  assert.ok(p.includes(`«${nota}»`));
  assert.match(p, /COPERTINA \(slide 1–2\): il titolo esprime QUESTO angolo/);
  assert.match(p, /ancorati ai fatti verificati/);
  assert.match(p, /slide finale "chiusura" ne è la conclusione/);
  assert.match(p, /oggettivo e documentato/);
  // prima delle fonti e delle regole: si legge per prima
  assert.ok(p.indexOf('DIRETTIVA EDITORIALE') < p.indexOf('FONTE PRIMARIA') && p.indexOf('FONTE PRIMARIA') < p.indexOf('PRIMA IL FILO'));
  // senza nota niente direttiva
  assert.equal(direttivaNota('  '), '');
  assert.doesNotMatch(PROMPT('Titolo', '', [], '', 9, { oggi: '2026-12-07' }), /DIRETTIVA/);
  // la nota dal piano: campo «nota» (nuovo) o «note» (voci vecchie)
  assert.equal(scegliTema({ piano: { temi: [{ data: '2026-12-07', tema: 'https://x.it/a', nota: 'tesi' }] }, oggi: '2026-12-07' }).note, 'tesi');
  assert.equal(scegliTema({ piano: { temi: [{ data: '2026-12-07', tema: 'https://x.it/a', note: 'vecchia' }] }, oggi: '2026-12-07' }).note, 'vecchia');
});

test('decidi: la prova del PC (prova: true, senza campo stato) si pubblica solo a mano', () => {
  const pc = { data: '2026-12-08', prova: true, motore: 'pc-rtx-ollama' };
  assert.equal(decidi(pc, { manuale: true, qa: QA_OK }).fai, true);
  assert.equal(decidi(pc, { manuale: false, qa: QA_OK }).fai, false);
  assert.equal(decidi({ ...pc, stato: 'pubblicato' }, { manuale: true, qa: QA_OK }).fai, false, 'mai due volte');
});

test('blackden-v1: niente più file dei link della Fabbrica, il piano basta', () => {
  assert.equal(scegliTema({ oggi: '2026-12-08', fileLink: 'https://a.it/uno' }), null);
  assert.equal(scegliTema({ oggi: '2026-12-08', piano: [{ tema: 'Oggi', data: '2026-12-08' }] }).tema, 'Oggi');
});

test('blackden-v1: orari di Roma 13:30 / 17:30 / 20:30, il primo libero ad almeno 45 minuti', () => {
  assert.deepEqual(ORARI, ['13:30', '17:30', '20:30']);
  assert.equal(orarioLibero(0, 9 * 60), '13:30');
  assert.equal(orarioLibero(0, 13 * 60), '17:30');
  assert.equal(orarioLibero(0, 17 * 60), '20:30');
  assert.equal(orarioLibero(0, 20 * 60), '');
});

test('blackden-v1: al massimo 1 carosello ogni 7 giorni (giorni di Roma)', () => {
  assert.equal(GIORNI_TRA_CAROSELLI, 7);
  // 10/12 alle 23:30 UTC a Roma è già l'11/12
  const d = new Date('2026-12-10T23:30:00Z');
  assert.equal(ultimiGiorni(1, d)[0], '2026-12-11');
  assert.deepEqual(ultimiGiorni(7, d).slice(-1), ['2026-12-05']);
  const cartelle = ['Editoriale - 2026-12-05 - Walkman', 'Editoriale - 2026-12-04 - Vecchio', 'Editoriale Shop - 2026-12-10 - Lampada', 'Prova editoriale - 2026-12-10 - X'];
  assert.deepEqual(caroselliRecenti(cartelle, d), ['Editoriale - 2026-12-05 - Walkman']);
  assert.deepEqual(caroselliRecenti(cartelle.slice(1), d), []);
});

test('pubblica: tutte le cartelle del giorno, in ordine', () => {
  const c = ['Editoriale - 2026-12-08 - b', 'Editoriale - 2026-12-08 - a', 'Editoriale - 2026-12-07 - x'];
  assert.deepEqual(cartelleDelGiorno(c, { data: '2026-12-08' }), ['Editoriale - 2026-12-08 - a', 'Editoriale - 2026-12-08 - b']);
  assert.deepEqual(cartelleDelGiorno(c, { data: '2026-12-08', cartella: 'nessuna' }), []);
  assert.equal(scegliCartella(c, { data: '2026-12-08' }), 'Editoriale - 2026-12-08 - a');
});

test('Shop Fabbrica: il prodotto più vecchio non fatto, fermo da 30 minuti', () => {
  const ora = Date.parse('2026-12-08T10:00:00Z');
  const v = [
    { ID: 'c', Name: 'C', IsDir: true, ModTime: '2026-12-08T09:50:00Z' }, // troppo fresco
    { ID: 'b', Name: 'B', IsDir: true, ModTime: '2026-12-05T09:00:00Z' },
    { ID: 'a', Name: 'A', IsDir: true, ModTime: '2026-12-01T09:00:00Z' },
    { ID: 'd', Name: 'D', IsDir: true, ModTime: '2026-11-01T09:00:00Z' },
  ];
  assert.equal(scegliProdotto(v, {}, ora).ID, 'd');
  assert.equal(scegliProdotto(v, { d: { data: '2026-12-07' } }, ora).ID, 'a');
  assert.equal(scegliProdotto(v, { d: { tentativi: 2 }, a: { tentativi: 1 } }, ora).ID, 'a');
  assert.equal(scegliProdotto(v, { d: { data: 'x' }, a: { data: 'x' }, b: { data: 'x' } }, ora), null);
  const dc = [{ ID: 'z', Name: 'Da controllare', IsDir: true, ModTime: '2026-10-01T09:00:00Z' }, ...v];
  assert.equal(scegliProdotto(dc, {}, ora).ID, 'd'); // la cartella dello smistatore non è un prodotto
  assert.equal(fattiOggi({ a: { data: '2026-12-08' }, b: { data: '2026-12-07' }, c: { tentativi: 1 } }, '2026-12-08'), 1);
});

test('Shop Fabbrica: nel .txt il link di Drive è la cartella del video, il resto la nota', () => {
  assert.deepEqual(leggiNotaShop('https://drive.google.com/drive/folders/abc123\nBatteria ottima,\nscalda un po\''), { cartella: 'https://drive.google.com/drive/folders/abc123', nota: 'Batteria ottima, scalda un po\'' });
  assert.deepEqual(leggiNotaShop('solo nota'), { cartella: '', nota: 'solo nota' });
  assert.deepEqual(leggiNotaShop(''), { cartella: '', nota: '' });
});

test('Shop Fabbrica: senza .txt la cartella del video è quella di 05 · Archivio col nome più simile', () => {
  const archivio = [{ Name: 'Anker', ID: 'a' }, { Name: 'Anker Laptop Power Bank', ID: 'b' }, { Name: 'Anker Power Bank Laptop 2', ID: 'c' }, { Name: 'FIFINE', ID: 'f' }];
  assert.equal(cartellaArchivio('Anker Powerbank ', archivio)?.ID, 'b');
  assert.equal(cartellaArchivio('fifine', archivio)?.ID, 'f');
  assert.equal(cartellaArchivio('Sony ZV-E10', archivio), null);
  assert.equal(cartellaArchivio('', archivio), null);
});

test('Shop Fabbrica: senza video in 05 il prodotto si salta per un giorno, poi si riprova', () => {
  const ora = Date.parse('2026-12-09T16:00:00Z');
  const v = [{ ID: 'p', Name: 'Paxa', IsDir: true, ModTime: '2026-12-09T10:00:00Z' }, { ID: 'q', Name: 'Aula', IsDir: true, ModTime: '2026-12-09T11:00:00Z' }];
  assert.deepEqual(prodottiInCoda(v, {}, ora).map((x) => x.ID), ['p', 'q']);
  assert.deepEqual(prodottiInCoda(v, { p: { senzaVideo: '2026-12-09T15:00:00Z' } }, ora).map((x) => x.ID), ['q']);
  assert.deepEqual(prodottiInCoda(v, { p: { senzaVideo: '2026-12-08T15:00:00Z' } }, ora).map((x) => x.ID), ['p', 'q']);
});

test('Shop Fabbrica: Gemini sceglie la cartella video solo se esiste e ha la stessa marca', async () => {
  const archivio = ['Panettone Sicily', 'Natale', 'Fantikk E1 Max', 'Fanttik', 'Smartwatch', 'Honor Watch X5i', 'Moero', 'Moero air', '_Vari']
    .map((Name, i) => ({ Name, ID: `i${i}` }));
  const risponde = (cartella) => async () => ({ cartella });
  assert.equal((await cartellaArchivioGemini('Sicilyaddict panettone', archivio, { gemini: risponde('Panettone Sicily') }))?.Name, 'Panettone Sicily');
  assert.equal((await cartellaArchivioGemini('Fanttik NEX E1 Max', archivio, { gemini: risponde('Fantikk E1 Max') }))?.Name, 'Fantikk E1 Max');
  assert.equal(await cartellaArchivioGemini('Sicilyaddict panettone', archivio, { gemini: risponde('Natale') }), null); // marca diversa
  assert.equal(await cartellaArchivioGemini('Honor Smartwatch', archivio, { gemini: risponde('Smartwatch') }), null); // cartella generica
  assert.equal(await cartellaArchivioGemini('Paxa Rasoio Elettrico', archivio, { gemini: risponde(null) }), null);
  assert.equal(await cartellaArchivioGemini('Moero PRO PLUS Zip', archivio, { gemini: risponde('Moero pro') }), null); // non è nella lista
  assert.equal(await cartellaArchivioGemini('Paxa', archivio, { gemini: async () => { throw new Error('giù'); } }), null);
  assert.ok(stessaMarca('AULA Tastiera Meccanica', 'Aula'));
  assert.ok(!stessaMarca('TitanX Sacchetti Sottovuoto', 'Sacchetti'));
  assert.ok(stessaMarca('Insta360 Luna Ultra', 'Luna Ultra'));
  assert.ok(stessaMarca('Anker soundcore Space One', 'Soundcore space one'));
  assert.ok(!stessaMarca('Insta360 Luna Ultra', 'Luna Ultra - accessori'));
});

test('scaletta: niente più regole che forzano (dato, grassetti, domanda a bivio)', () => {
  const s = normalizzaScaletta({ ...buona(), slide: [
    { layout: 'copertina', titolo: 'La musica esce di casa' },
    { layout: 'testo', passo: 'come si faceva prima', titolo: 'Prima si ascoltava seduti', testo: 'Lo stereo stava in salotto e nessuno lo spostava.' },
    { layout: 'elenco', passo: 'tre abitudini nuove', titolo: 'Che cosa cambia', elenco: ['Le cuffie · due prese', 'La tasca · entra davvero', 'La strada · musica fuori'] },
    { layout: 'chiusura', titolo: 'La musica ora cammina', testo: 'Le cuffie sono rimaste, la cassetta no.' }] }, 'Walkman');
  assert.deepEqual(validaScaletta(s), []);
  s.slide.splice(2, 0, { ...s.slide[1], titolo: 'Le radio portatili gracchiavano', testo: 'Pile pesanti, volume basso e una sola stazione.' }, { ...s.slide[1], titolo: 'I tecnici smontarono un registratore', testo: 'Tolsero microfono e altoparlante, rimase la lettura.' });
  assert.match(validaScaletta(s).join(), /tre slide "testo" di fila/);
});

test('pagine senza foto: il corpo cala con la lunghezza del testo (50 → 38 px)', () => {
  const p = (n) => corpoAmpio('x'.repeat(n));
  assert.deepEqual([p(30), p(70)], [50, 50]);
  assert.ok(p(100) >= 47 && p(100) <= 48);
  assert.ok(p(170) <= 42 && p(170) >= 38);
  assert.equal(p(260), 38);
  assert.match(htmlSlide({ layout: 'testo', titolo: 'T', testo: 'x'.repeat(260) }, 1, 4), /--ampio:38px/);
});
