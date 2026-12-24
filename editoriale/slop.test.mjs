// Contro l'«AI slop» dei caroselli (14/12, rivisti su Drive): foto mai ripetute e solo se pertinenti, titoli concreti, dati pratici della fonte
// tenuti esatti, verdetto da salvare, date solo quando servono, didascalia da creator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITI, captionCarosello } from './tema.ts';
import { PROMPT, normalizzaScaletta, validaScaletta } from './genera.mjs';
import { chiaveFoto, datiPratici, datiPraticiPersi, senzaFotoUtile, titoliAstratti, togliDateRiempitive, togliFotoRipetute } from './qualita.mjs';
import { aggiungiImmagini } from './finte.fixture.mjs';
import { apriBrowser, htmlSlide } from './render.mjs';

const scarica = async (u) => `data:image/jpeg;base64,${Buffer.from(String(u)).toString('base64')}`;
const ok = (p = 9, r = 9) => async () => ({ ok: true, motivo: '', punteggio: { pertinenza: p, riconoscibile: r } });
const scaletta = () => ({
  tema: 'Walkman', slide: [
    { layout: 'copertina', titolo: 'Il Walkman esce di casa', cerca: 'sony walkman' },
    { layout: 'dato', numero: '150 $', titolo: 'Il prezzo del primo Walkman', testo: 'Costava **150 dollari**.', cerca: 'walkman price' },
    { layout: 'scena', kicker: 'Il TPS-L2', titolo: 'Blu e argento, due cuffie', testo: 'Due prese per ascoltare **in due**.', cerca: 'walkman headphones' },
    { layout: 'dato', numero: '400 mln', titolo: 'Walkman venduti nel mondo', testo: 'Fino al **2010**.', cerca: 'walkman sales' },
    { layout: 'scena', kicker: 'Pubblicità', titolo: 'Ascoltare camminando', testo: 'Lo slogan di **Sony**.', cerca: 'walkman advert' },
    { layout: 'chiusura', titolo: 'Cerca un TPS-L2 usato', testo: 'Prendi il TPS-L2 usato, non oltre 150 dollari.', domanda: 'Walkman o smartphone?' },
  ],
});

// ───────── 1. foto ─────────
test('foto: lo stesso file non finisce su due slide, anche se l\'indirizzo cambia a ogni ricerca (Pixabay 1568556 su 2 e 5)', async () => {
  const s = scaletta();
  ['cassette tape', 'price tag', 'blue headphones', 'cassette pile', 'people walking'].forEach((q, i) => { s.slide[i].cerca = q; }); // archivi stock: solo soggetti generici
  let k = 0;
  // Pixabay: stesso id, URL diverso a ogni chiamata (l'hash cambia); le altre foto sono tutte diverse
  const stock = async (q) => [
    { url: `https://pixabay.com/get/g${++k}_1280.jpg`, titolo: 'Pixabay 1568556', fonte: 'Pixabay', credito: 'Autore · Pixabay', descrizione: q },
    { url: `https://pixabay.com/get/h${++k}_1280.jpg`, titolo: `Pixabay ${100 + k}`, fonte: 'Pixabay', credito: 'Altro · Pixabay', descrizione: q },
  ];
  await aggiungiImmagini(s, { cerca: async () => [], stock, scarica, scegli: async (voci) => voci.map(() => [0]), controlla: ok() });
  const file = s.slide.filter((x) => x.fotoFile).map((x) => x.fotoFile);
  assert.ok(file.length >= 4, `le altre pagine trovano comunque una foto: ${file.length}`);
  assert.equal(new Set(file).size, file.length, `file ripetuti: ${file}`);
  assert.equal(file.filter((f) => f === 'Pixabay 1568556').length, 1);
});

test('foto: la rete di sicurezza toglie il doppione (la prima pagina, la copertina, lo tiene) e la pagina resta pulita', () => {
  const s = scaletta();
  const dopp = { immagine: 'data:x', fotoFile: 'Pixabay 1568556', fotoFonte: 'Pixabay', credito: 'A · Pixabay' };
  Object.assign(s.slide[1], dopp); Object.assign(s.slide[4], dopp);
  Object.assign(s.slide[2], { immagine: 'data:y', fotoFile: 'Pixabay 7', fotoFonte: 'Pixabay' }, {});
  assert.deepEqual(togliFotoRipetute(s), [5]);
  assert.ok(s.slide[1].immagine && !s.slide[4].immagine && !s.slide[4].fotoFile && !s.slide[4].credito);
  assert.ok(s.slide[2].immagine, 'una foto diversa non si tocca');
  assert.notEqual(chiaveFoto({ fonte: 'Pixabay', titolo: 'Pixabay 1' }), chiaveFoto({ fonte: 'Pexels', titolo: 'Pixabay 1' }));
});

test('foto: senza controllo visivo nessuna foto entra: meglio la pagina tipografica', async () => {
  const s = scaletta();
  const stock = async () => [{ url: 'https://s/1.jpg', titolo: 'Pexels 1', fonte: 'Pexels', credito: 'A · Pexels' }];
  const senza = async () => ({ ok: true, motivo: '', punteggio: null, senzaControllo: true });
  await aggiungiImmagini(s, { cerca: async () => [], stock, scarica, scegli: async (v) => v.map(() => [0]), controlla: senza });
  assert.equal(s.slide.filter((x) => x.immagine).length, 0, 'nessuna foto stock alla cieca');
  const t = scaletta();
  await aggiungiImmagini(t, { cerca: async () => [{ url: 'https://c/1.jpg', titolo: 'Walkman.jpg', credito: 'A · CC BY' }], stock: async () => [], scarica, scegli: async (v) => v.map(() => [0]), controlla: senza });
  assert.ok(!t.slide.some((x) => x.immagine), 'nemmeno da Commons: nessuno ha verificato soggetto e contesto');
});

test('foto: repo, comandi e `haFoto: false` → pagina senza foto, niente ricerca', async () => {
  const s = scaletta();
  s.slide[1] = { layout: 'dato', numero: '3', titolo: 'Tre plugin da installare', testo: 'Parti da `obra/superpowers`.', cerca: 'keyboard code' };
  s.slide[3] = { layout: 'elenco', titolo: 'Come si installa', elenco: ['/plugin install superpowers@obra', 'npm i -g foo-bar', 'git clone obra/superpowers'], cerca: 'terminal' };
  s.slide[4] = { layout: 'scena', titolo: 'Un modello che ragiona', testo: 'Nessuna foto vera esiste.', haFoto: false, cerca: 'ai brain' };
  assert.deepEqual(s.slide.map((x) => senzaFotoUtile(x)), [false, true, false, true, true, false]);
  const interrogate = [];
  const voci = [];
  await aggiungiImmagini(s, { cerca: async (q) => { interrogate.push(q); return [{ url: `https://c/${q}.jpg`, titolo: `${q}.jpg`, credito: 'A · CC BY' }]; }, stock: async (q) => { interrogate.push(q); return []; }, scarica, scegli: async (v) => { voci.push(...v.map((x) => x.n)); return v.map(() => [0]); }, controlla: ok() });
  assert.deepEqual([...voci].sort(), [1, 3]); // copertina e ritaglio: il verdetto non ha «cerca», le altre non hanno foto utile
  assert.ok(!voci.includes(2) && !voci.includes(4) && !voci.includes(5), `pagine senza foto utile nei candidati: ${voci}`);
  assert.ok(!interrogate.some((q) => /keyboard|terminal|brain/.test(q)), 'nessuna ricerca per le pagine senza foto');
  assert.ok([1, 3, 4].every((i) => !s.slide[i].immagine));
});

test('foto: la copertina cerca sempre la foto, anche se parla di software', () => {
  assert.equal(senzaFotoUtile({ layout: 'copertina', titolo: 'Claude Code', testo: '`npm i claude`' }), false);
  assert.equal(senzaFotoUtile({ layout: 'dato', titolo: 'Il Walkman', testo: 'Costava 150 dollari il 24/7, e/o no.' }), false, 'date e «24/7» non sono repo');
});

// ───────── pagine senza foto: pulite, senza buchi ─────────
let browser = null;
try { browser = await apriBrowser(); } catch {}
test.after(async () => { await browser?.close(); });
test('render: dato, ritaglio, verdetto e copertina senza foto sono pulite: niente immagine, niente fascia vuota, niente sforamenti', { skip: browser ? false : 'niente browser qui' }, async () => {
  const pagina = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
  const casi = [
    { layout: 'copertina', kicker: 'Claude Code', titolo: 'Tre plugin gratis da installare oggi', evidenzia: ['gratis'] },
    { layout: 'dato', data: '13 novembre 2026', numero: '3', titolo: 'plugin da provare', testo: 'Parti da **obra/superpowers**.' },
    { layout: 'elenco', kicker: 'Come si installa', titolo: 'Tre comandi, nessun account', elenco: ['/plugin install superpowers@obra', 'npm i -g foo-bar', 'git clone obra/superpowers'] },
    { layout: 'scena', kicker: 'Il repo', titolo: 'Dove sta il codice', testo: 'Il progetto è su **obra/superpowers**.' },
    { layout: 'chiusura', titolo: 'Parti da superpowers', testo: 'Installa **obra/superpowers** e salta il resto.', domanda: 'Superpowers o niente?' },
  ];
  try {
    for (const [i, s] of casi.entries()) {
      assert.doesNotMatch(htmlSlide(s, i, 6), /<img/, `${s.layout}: nessuna immagine nel codice`);
      await pagina.setContent(htmlSlide(s, i, 6), { waitUntil: 'load' });
      await pagina.waitForFunction(() => window.__pronto === true, null, { timeout: 30000 });
      const r = await pagina.evaluate(() => ({ problemi: window.__problemi, immagini: document.querySelectorAll('img').length, fasce: document.querySelectorAll('.foto').length }));
      assert.deepEqual(r.problemi, [], `${s.layout}: ${r.problemi}`);
      assert.deepEqual([r.immagini, r.fasce], [0, 0], `${s.layout}: buco vuoto al posto della foto`);
    }
  } finally { await pagina.close(); }
});

// ───────── 2. scaletta: titoli, dati pratici, verdetto, caption ─────────
const buona = () => ({
  ...scaletta(), slug: 'walkman', tesi: 'Il Walkman ha portato la musica fuori casa.', numero_chiave: '400 milioni di pezzi.', fonte: 'Sony, 1979', hashtag: ['#walkman', '#sony', '#anni80', '#musica', '#cassette'],
  caption: 'Il Walkman ha portato la musica fuori casa.\n#walkman #sony #anni80 #musica #cassette',
});
test('titoli: massimo 12 parole e mai un concetto astratto in apertura', () => {
  const t = buona();
  t.slide[1].titolo = 'La continuità narrativa premia la sintesi';
  t.slide[2].titolo = "L'autodisciplina non salverà nessuno";
  t.slide[3].titolo = 'Il paradosso di Netflix';
  t.slide[4].titolo = 'Una frase lunghissima che continua ancora per parecchie parole e non finisce mai davvero qui';
  const e = titoliAstratti(t);
  assert.equal(e.length, 4);
  assert.match(e.join('\n'), /slide 2: titolo astratto/);
  assert.match(e.join('\n'), /slide 5: titolo di \d+ parole \(massimo 12\)/);
  assert.ok(validaScaletta(t).some((x) => /titolo astratto/.test(x)), 'validaScaletta lo respinge');
  assert.deepEqual(titoliAstratti(buona()), []);
  for (const bene of ['Claude Code ha 3 plugin gratis da installare', 'Netflix alza i prezzi del 15%', "L'ultimo Walkman costava 150 dollari"]) assert.deepEqual(titoliAstratti({ slide: [{ titolo: bene }] }), [], bene);
  assert.equal(LIMITI.paroleTitolo, 12);
});

test('dati pratici: repo, comandi e codice della fonte restano esatti nelle slide', () => {
  const fonte = 'Superpowers è un plugin. Installalo con `/plugin install superpowers@obra`. Repo: obra/superpowers e anthropics/claude-code. Dal 12/10/2024 costa 24/7 meno, and/or no. Vedi https://github.com/obra/superpowers';
  assert.deepEqual(datiPratici(fonte), ['/plugin install superpowers@obra', 'obra/superpowers', 'anthropics/claude-code']);
  assert.deepEqual(datiPratici('Un articolo senza comandi, 12/10/2024 e 24/7.'), []);
  assert.deepEqual(datiPratici('Claude Opus 5.6 is a better collaborator than its predecessor.\nClaude Sonnet 5.6 is the new default model. Companies go to market faster and are apt to change.'), [], 'frasi inglesi, non comandi');
  assert.deepEqual(datiPratici('Lancia claude mcp add foo\nPoi go install bar'), ['claude mcp add foo', 'go install bar']);
  const generica = buona();
  generica.slide[1].testo = 'Un **comando** semplice per installare un tool **open source**.';
  const e = datiPraticiPersi(fonte, generica);
  assert.equal(e.length, 1);
  assert.match(e[0], /almeno 3 scritti identici/);
  assert.match(e[0], /superpowers@obra/);
  const esatta = buona();
  esatta.slide[1].testo = 'Installa con **/plugin install superpowers@obra**.';
  esatta.slide[2].elenco = ['obra/superpowers · il plugin', 'anthropics/claude-code · il client'];
  assert.deepEqual(datiPraticiPersi(fonte, esatta), []);
  assert.deepEqual(datiPraticiPersi('niente di pratico qui', generica), []);
  // il prompt li passa al modello, copiati identici
  const p = PROMPT('Superpowers', '', [], fonte, 6, { articolo: true });
  assert.match(p, /DATI PRATICI DELLA FONTE[\s\S]*- \/plugin install superpowers@obra[\s\S]*- obra\/superpowers/);
});

test('verdetto: serve il testo pratico (cosa fare o scegliere), non solo la domanda', () => {
  const t = buona();
  assert.deepEqual(validaScaletta(t).filter((x) => /manca il testo/.test(x)), []);
  delete t.slide[5].testo;
  assert.ok(validaScaletta(t).some((x) => /slide 6: manca il testo/.test(x)));
});

test('prompt: titoli parlati, valore pratico, verdetto salvabile, data solo se precisa, haFoto, didascalia da creator', () => {
  const p = PROMPT('Superpowers', '', [], '', 6, { oggi: '2026-12-14' });
  for (const re of [/La continuità narrativa premia la sintesi/, /Il paradosso di/, /12 parole al massimo/, /SCRITTI ESATTI/, /di regola NON c'è/, /MAI l'anno corrente da solo \(«2026»\)/, /haFoto: false/, /Ieri il reel, oggi le prove/, /"hashtag": esattamente 5 hashtag SPECIFICI/])
    assert.match(p, re);
  assert.match(p, /mai attacchi fatti \(«Ieri il reel, oggi le prove»/);
});

test('caption: parte dalla tesi detta da creator, senza attacco fisso', () => {
  const c = captionCarosello({ tesi: 'Superpowers ti dà 3 plugin gratis, installa il primo oggi.', numero: '3 plugin', domanda: 'Superpowers o niente?', fonte: 'GitHub', hashtag: ['#superpowers', '#claudecode', '#obra', '#plugin', '#coding'] });
  assert.equal(c.split('\n')[0], 'Superpowers ti dà 3 plugin gratis, installa il primo oggi.');
  assert.doesNotMatch(c, /Ieri il reel/);
});

// ───────── 3. date ─────────
test('date: «2026» da solo e la stessa data su più slide sono riempitivi, le date precise restano', () => {
  const t = { slide: [{ layout: 'copertina' }, { layout: 'dato', data: '2026', numero: '1' }, { layout: 'scena', data: '2026' }, { layout: 'dato', data: '13 novembre 2026', numero: '2' }, { layout: 'scena', data: 'Estate 2026' }, { layout: 'dato', data: '13 novembre 2026', numero: '3' }, { layout: 'dato', data: '1989', numero: '4' }, { layout: 'scena', data: '1989' }] };
  assert.equal(togliDateRiempitive(t, 2026), 4);
  assert.deepEqual(t.slide.map((s) => s.data ?? null), [null, null, null, '13 novembre 2026', 'Estate 2026', null, '1989', null]);
});

test('date: normalizzaScaletta le toglie già dalla risposta del modello', () => {
  const j = { slug: 'x', slide: ['2026', '2026', '2026', 'Estate 2026', '2026', '13 novembre 2026'].map((data, i) => ({ layout: i === 0 ? 'copertina' : i === 5 ? 'verdetto' : 'dato', titolo: `T${i}`, data, numero: String(i) })) };
  const out = normalizzaScaletta(j, 'x');
  const anno = Number(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' }).slice(0, 4));
  assert.equal(out.slide.filter((s) => s.data === String(anno)).length, 0);
  assert.deepEqual(out.slide.map((s) => s.data ?? null).filter(Boolean).filter((d) => d !== '2026'), ['Estate 2026', '13 novembre 2026']);
});

test('normalizzaScaletta tiene haFoto: false e scarta il resto', () => {
  const out = normalizzaScaletta({ slug: 'x', slide: [{ layout: 'dato', titolo: 'A', numero: '1', haFoto: false }, { layout: 'dato', titolo: 'B', numero: '2', haFoto: true }, { layout: 'dato', titolo: 'C', numero: '3', haFoto: 'false' }] }, 'x');
  assert.deepEqual(out.slide.map((s) => s.haFoto), [false, undefined, false]);
});
