// 🧪 Caso MCU (12/12): numero orfano in copertina, fatti ripetuti, date incoerenti, promessa del titolo, filtro foto, crediti, collisione linea/titolo.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scalettaMCUCorretta, scalettaMCUGrezza } from './caso-mcu.fixture.mjs';
import { dateDellaSlide, dateIncoerenti, entitaTesto, erroriElenco, fattiRipetuti, numeroCopertinaCoerente, promettiElenco, togliNumeroOrfano } from './qualita.mjs';
import { SOGLIE_FOTO, creditoFoto, esitoControlloFoto, motivoScarto, promptControlloFoto, PROPORZIONE_MAX } from './filtro-foto.mjs';
import { PROMPT, controllaFoto, fotoLibere, normalizzaScaletta, validaScaletta } from './genera.mjs';
import { elencoHtml, htmlSlide } from './render.mjs';
import { aggiungiImmagini } from './finte.fixture.mjs';
import { LIMITI } from './tema.ts';

// ───────── 1. numero orfano in copertina ─────────
test('copertina: il «7» orfano (dal «7 anni» della slide 2) non c\'è; resta solo eyebrow + titolo', () => {
  const s = scalettaMCUGrezza();
  assert.equal(s.slide[0].numero, '7');
  assert.equal(numeroCopertinaCoerente(s.slide[0]).ok, false);
  assert.equal(togliNumeroOrfano(s), '7');
  assert.ok(!('numero' in s.slide[0]) && !('etichetta' in s.slide[0]));
  assert.equal(s.slide[0].kicker, 'Prima del debutto');
  // il layout nuovo in copertina non ha proprio la cifra gigante
  const n = normalizzaScaletta(scalettaMCUGrezza(), 'Guida minima per Avengers: Doomsday');
  assert.ok(!('numero' in n.slide[0]));
  assert.ok(!/class="numero/.test(htmlSlide(n.slide[0], 0, 6)));
});

test('copertina: il numero resta solo se è un elenco numerato coerente o ha un\'etichetta legata al titolo', () => {
  const cop = (o) => ({ layout: 'copertina', kicker: 'Prima di dicembre', titolo: 'LA GUIDA MINIMA PER AVENGERS', ...o });
  assert.equal(numeroCopertinaCoerente(cop({ titolo: '7 TITOLI DA RECUPERARE PER DOOMSDAY', numero: '7' })).ok, true, 'elenco numerato: il 7 è nel titolo');
  assert.equal(numeroCopertinaCoerente(cop({ titolo: 'SETTE FILM PER DOOMSDAY', numero: '7' })).ok, true, 'numero scritto in parole');
  assert.equal(numeroCopertinaCoerente(cop({ numero: '7', etichetta: 'guida' })).ok, true, 'etichetta legata al titolo');
  assert.equal(numeroCopertinaCoerente(cop({ numero: '7', etichetta: 'anni' })).ok, false, 'etichetta che nel titolo non c\'è');
  assert.equal(numeroCopertinaCoerente(cop({ numero: '7' })).ok, false, 'né nel titolo né etichetta');
  assert.equal(numeroCopertinaCoerente(cop({})).ok, true, 'senza numero va bene');
  assert.equal(numeroCopertinaCoerente(cop({ numero: '40 mln', kicker: 'In 2 secondi' })).ok, false);
});

test('validazione: la copertina non vuole più per forza il numero', () => {
  const e = validaScaletta(normalizzaScaletta(scalettaMCUCorretta(), 'Guida minima per Avengers: Doomsday'));
  assert.ok(!e.some((x) => /numero.*gigante/.test(x)), e.join(' | '));
});

// ───────── 2. fatti ripetuti ─────────
test('entità: nomi propri, titoli e cifre; una maiuscola a inizio frase da sola non conta', () => {
  const e = entitaTesto('Con Endgame Encore il film torna in sala e VisionQuest prepara il terreno. Sono passati 7 anni.');
  assert.ok(e.includes('endgame encore'));
  assert.ok(e.includes('visionquest'));
  assert.ok(!e.includes('sono') && !e.includes('con'));
  assert.deepEqual(entitaTesto('Pochi titoli. Scelti bene.'), []);
  assert.ok(entitaTesto('Costa 40 mln di dollari').includes('40 mln'));
});

test('anti-doppioni: la 3 e la 5 con gli stessi fatti (Endgame Encore + VisionQuest) sono un errore; fatti diversi no', () => {
  const e = fattiRipetuti(scalettaMCUGrezza());
  assert.equal(e.length, 1);
  assert.match(e[0], /slide 3 e 5 ripetono gli stessi fatti/);
  assert.match(e[0], /endgame encore/);
  assert.match(e[0], /visionquest/);
  assert.deepEqual(fattiRipetuti(scalettaMCUCorretta()), []);
  // anche il solo testo quasi uguale con parole diverse per i nomi
  const s = scalettaMCUGrezza();
  s.slide[4].testo = s.slide[2].testo.replace('Con', 'Grazie a');
  assert.ok(fattiRipetuti(s).length >= 1);
  // l'argomento del tema (Doomsday, Avengers) è in tutte le slide: non è un doppione
  const t = scalettaMCUCorretta();
  t.slide[2].elenco = ['Doomsday · uno', 'Doomsday · due', 'Avengers · tre'];
  t.slide[4].testo = 'Avengers e Doomsday restano il filo, ma il punto è un altro: un titolo per **ruolo**.';
  assert.deepEqual(fattiRipetuti(t), []);
});

test('validazione: i doppioni tornano come errori da correggere', () => {
  const e = validaScaletta(normalizzaScaletta(scalettaMCUGrezza(), 'Guida minima per Avengers: Doomsday'));
  assert.ok(e.some((x) => /ripetono gli stessi fatti/.test(x)));
});

// ───────── 3. date ─────────
test('date: «novembre 2026» sulla 2 e «dicembre 2026» sulla 5 per lo stesso fatto si contraddicono', () => {
  assert.deepEqual(dateDellaSlide({ data: 'Novembre 2026' }).map((d) => [d.mese, d.anno]), [[10, 2026]]);
  assert.deepEqual(dateDellaSlide({ kicker: '18 dicembre 2026' }).map((d) => [d.giorno, d.mese, d.anno]), [[18, 11, 2026]]);
  assert.equal(dateDellaSlide({ kicker: '18 dicembre 2026' })[0].testo, '18 dicembre 2026', 'il giorno resta nel messaggio');
  const e = dateIncoerenti(scalettaMCUGrezza());
  assert.equal(e.length, 1);
  assert.match(e[0], /slide 2 e 5: date diverse \(novembre 2026 \/ dicembre 2026\)/);
  assert.deepEqual(dateIncoerenti(scalettaMCUCorretta()), []);
  // fatti diversi con mesi diversi non sono una contraddizione
  const s = scalettaMCUCorretta();
  s.slide[1].data = 'Novembre 2026';
  s.slide[4].data = 'Gennaio 2027';
  assert.deepEqual(dateIncoerenti(s), []);
  s.slide[4].data = 'Dicembre 2026';
  s.slide[4].testo = s.slide[1].testo; // stesso fatto, mese diverso
  assert.equal(dateIncoerenti(s).length, 1);
});

// ───────── 4. promessa del titolo ─────────
test('promessa: una «guida minima» senza elenco concreto è un errore; con 3–5 voci secche va bene', () => {
  const g = scalettaMCUGrezza();
  assert.equal(promettiElenco(g), true);
  assert.ok(erroriElenco(g).some((x) => /promette una guida o una selezione/.test(x)));
  const c = scalettaMCUCorretta();
  assert.deepEqual(erroriElenco(c), []);
  assert.equal(c.slide[2].elenco.length, 4);
  assert.ok(c.slide[2].elenco.every((v) => v.length <= LIMITI.caratteriVoceElenco));
  // niente promessa → niente obbligo
  const n = scalettaMCUGrezza();
  n.slide[0].titolo = 'IL FILM CHE CAMBIA TUTTO';
  n.slide[0].kicker = 'Dopo il debutto';
  n.tesi = 'Il film cambia il quadro.';
  assert.equal(promettiElenco(n), false);
  assert.deepEqual(erroriElenco(n), []);
  // promesse riconosciute
  for (const t of ['7 TITOLI DA RECUPERARE', 'COSA VEDERE PRIMA DI DOOMSDAY', 'LA SELEZIONE MINIMA', 'GUIDA RAPIDA', 'CINQUE FILM DA GUARDARE']) {
    assert.equal(promettiElenco({ slide: [{ titolo: t }], tesi: '' }), true, t);
  }
  // forma dell'elenco: 3–5 voci, una riga, niente asterischi, solo «elenco»
  const b = scalettaMCUCorretta();
  b.slide[2].elenco = ['uno', 'due'];
  assert.ok(erroriElenco(b).some((x) => /da 3 a 5 voci/.test(x)));
  b.slide[2].elenco = ['uno', 'due', 'tre', 'quattro', 'cinque', 'sei'];
  assert.ok(erroriElenco(b).some((x) => /da 3 a 5 voci/.test(x)));
  b.slide[2].elenco = ['**uno**', 'due', 'tre'];
  assert.ok(erroriElenco(b).some((x) => /UNA riga secca/.test(x)));
  b.slide[2].elenco = ['x'.repeat(LIMITI.caratteriVoceElenco + 1), 'due', 'tre'];
  assert.ok(erroriElenco(b).some((x) => /UNA riga secca/.test(x)));
  const v = scalettaMCUCorretta();
  v.slide[5].elenco = ['a', 'b', 'c'];
  assert.ok(erroriElenco(v).some((x) => /solo in una slide "elenco"/.test(x)));
});

test('prompt: le regole nuove ci sono (layout liberi, doppioni, date, promessa)', () => {
  const p = PROMPT('tema', '', [], '', 6, { oggi: '2026-12-12' });
  assert.match(p, /Nessuno è obbligatorio/);
  assert.match(p, /NIENTE DOPPIONI/);
  assert.match(p, /UNA data in tutto il carosello/);
  assert.match(p, /PROMESSA MANTENUTA/);
  assert.match(p, /"elenco"/);
  assert.ok(!/"numero" \(UN numero gigante: data, cifra o percentuale\)/.test(p), 'il numero in copertina non è più obbligatorio');
});

test('elenco: render a una riga per voce, numerato, «Titolo · nota» con il titolo in evidenza', () => {
  const h = elencoHtml(['Endgame · il punto di partenza', 'Solo titolo', '**Con asterischi** · nota']);
  assert.match(h, /<ul class="lista">/);
  assert.match(h, /<li class="voce"><b>Endgame<\/b><span>il punto di partenza<\/span><\/li>/);
  assert.match(h, /<li class="voce"><b>Solo titolo<\/b><\/li>/);
  assert.ok(!/\*/.test(h));
  const pagina = htmlSlide(scalettaMCUCorretta().slide[2], 2, 6);
  assert.match(pagina, /class="lista"/);
  assert.ok(!/class="testo"/.test(pagina), 'l\'elenco prende il posto del testo');
  assert.equal(elencoHtml([]), '');
});

// ───────── 5. foto ─────────
test('filtro foto: loghi, wordmark, banner di testata e immagini con testo si scartano dai metadati', () => {
  const scarti = [
    { titolo: 'Avengers Doomsday logo.png' },
    { titolo: 'AVEN wordmark.jpg' },
    { titolo: 'What to Watch header.jpg', descrizione: 'Rotten Tomatoes What to Watch banner' },
    { titolo: 'Rotten Tomatoes · foto 1', url: 'https://cdn.example.com/assets/masthead/wtw-header.jpg' },
    { titolo: 'Testata · foto 2', url: 'https://cdn.example.com/og-image.jpg' },
    { titolo: 'Doomsday teaser poster.jpg' },
    { titolo: 'Foto', licenza: 'PD-textlogo' },
    { titolo: 'Foto larga', w: 2400, h: 600 },
    { titolo: 'Foto stretta', w: 600, h: 2400 },
    { titolo: 'Titolo', descrizione: 'Title card of the series' },
  ];
  for (const c of scarti) assert.notEqual(motivoScarto(c), '', JSON.stringify(c));
  const buoni = [
    { titolo: 'Robert Downey Jr 2019.jpg', descrizione: 'Robert Downey Jr. at the premiere', w: 1600, h: 1067 },
    { titolo: 'Rotten Tomatoes · foto 3', descrizione: 'Scena dal film', url: 'https://cdn.example.com/2026/12/scena-finale.jpg' },
    { titolo: 'Pexels 123', descrizione: 'cinema audience', w: 1600, h: 2400 },
  ];
  for (const c of buoni) assert.equal(motivoScarto(c), '', JSON.stringify(c));
  assert.equal(PROPORZIONE_MAX, 2.4);
});

test('crediti: il materiale di uno studio non è «Public domain»; la fonte reale resta', () => {
  assert.equal(creditoFoto('Marvel Studios', 'Public domain'), 'Marvel Studios');
  assert.equal(creditoFoto('Walt Disney Pictures', 'PD-US'), 'Walt Disney Pictures');
  assert.equal(creditoFoto('Warner Bros. Entertainment', 'Public domain'), 'Warner Bros. Entertainment');
  assert.equal(creditoFoto('Mario Rossi', 'Public domain'), 'Mario Rossi · Public domain');
  assert.equal(creditoFoto('Marvel Studios', 'CC BY-SA 4.0'), 'Marvel Studios · CC BY-SA 4.0');
  assert.equal(creditoFoto('', ''), 'Wikimedia Commons');
  // da Wikimedia: un file di Marvel Studios marcato «Public domain» esce con il solo nome dello studio, e porta licenza e misure
  const pagina = { title: 'File:Scena.jpg', imagerepository: 'shared', imageinfo: [{ thumburl: 'https://x/a.jpg', mime: 'image/jpeg', width: 1600, height: 900, extmetadata: { LicenseShortName: { value: 'Public domain' }, Artist: { value: '<a>Marvel Studios</a>' } } }] };
  const [f] = fotoLibere([pagina], { suCommons: true });
  assert.equal(f.credito, 'Marvel Studios');
  assert.equal(f.licenza, 'Public domain');
  assert.deepEqual([f.w, f.h], [1600, 900]);
});

const FOTO = (n) => `data:image/jpeg;base64,${Buffer.from(`foto${n}`).toString('base64')}`;
test('selezione: i candidati logo/banner non arrivano al modello e un\'immagine scartata dal controllo visivo lascia la grafica', async () => {
  const sc = { slide: [{ layout: 'copertina', titolo: 'T', cerca: 'avengers doomsday' }, { layout: 'scena', titolo: 'U', cerca: 'robert downey' }] };
  const candidati = [
    { url: 'https://x/logo.png', titolo: 'Avengers logo.png', descrizione: '', credito: 'Marvel Studios', fonte: 'Commons' },
    { url: 'https://x/banner.jpg', titolo: 'Banner', descrizione: '', w: 3000, h: 600, credito: 'X', fonte: 'Commons' },
    { url: 'https://x/scena.jpg', titolo: 'Scena del film', descrizione: 'una scena', credito: 'Mario · CC BY', fonte: 'Commons' },
  ];
  const viste = [];
  const log = [];
  const n = await aggiungiImmagini(sc, {
    cerca: async () => candidati,
    stock: async () => [],
    scegli: async (voci) => { viste.push(voci.map((v) => v.candidati.map((c) => c.titolo))); return voci.map(() => 0); },
    scarica: async (u) => FOTO(u),
    controlla: async (img) => ({ ok: true, motivo: '' }),
    log: (m) => log.push(m),
  });
  assert.deepEqual(viste[0][0], ['Scena del film'], 'solo la foto pulita arriva al modello');
  assert.ok(n >= 1);
  assert.equal(sc.slide[0].credito, 'Mario · CC BY');
  assert.ok(log.some((m) => /2 fermate da nome o proporzioni/.test(m)));
  // controllo visivo: il wordmark tagliato che i metadati non dicevano → niente foto, resta la grafica
  const sc2 = { slide: [{ layout: 'copertina', titolo: 'T', cerca: 'a b' }, { layout: 'chiusura', titolo: 'V' }] };
  const rapporto2 = [];
  const n2 = await aggiungiImmagini(sc2, {
    cerca: async () => [{ url: 'https://x/ok.jpg', titolo: 'Foto qualunque', descrizione: 'una foto', credito: 'A', fonte: 'Commons' }],
    stock: async () => [], scegli: async (voci) => voci.map(() => 0), scarica: async () => FOTO(1),
    controlla: async () => ({ ok: false, motivo: 'logo o wordmark', punteggio: null }), rapporto: rapporto2,
  });
  assert.equal(n2, 0);
  assert.ok(!sc2.slide[0].immagine);
  assert.ok(rapporto2.length >= 1 && rapporto2.every((r) => r.scelta === false && r.motivo === 'logo o wordmark'), 'scartata dal controllo visivo, con il motivo');
});

test('controllo visivo: esito dalle risposte del modello; risposta illeggibile non scarta', async () => {
  assert.deepEqual(esitoControlloFoto({ testoDominante: false, logo: false, banner: false, scena: true }), { ok: true, motivo: '', punteggio: null, intrinseco: false, primoPiano: false });
  assert.deepEqual(esitoControlloFoto({ logo: true }), { ok: false, motivo: 'logo o wordmark', punteggio: null, intrinseco: true, primoPiano: false });
  assert.deepEqual(esitoControlloFoto({ banner: true }), { ok: false, motivo: 'banner o intestazione di testata', punteggio: null, intrinseco: true, primoPiano: false });
  assert.deepEqual(esitoControlloFoto({ testoDominante: true }), { ok: false, motivo: 'testo predominante', punteggio: null, intrinseco: true, primoPiano: false });
  assert.equal(esitoControlloFoto(null).ok, true);
  assert.ok(SOGLIE_FOTO.copertina.riconoscibile > SOGLIE_FOTO.interna.riconoscibile, 'la copertina è più severa');
  assert.match(promptControlloFoto({ tema: 'T', slide: { titolo: 'X' } }), /wordmark \(anche tagliato/);
  // senza chiavi Gemini (qui nessuna) o senza data URI valido: passa, i metadati hanno già filtrato
  assert.equal((await controllaFoto('non-un-data-uri', { env: {} })).ok, true);
  assert.equal((await controllaFoto(FOTO(1), { env: {} })).ok, true);
});
