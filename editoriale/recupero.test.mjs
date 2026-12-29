// 🛟 I quattro motivi per cui 8 giri su 21 si sono fermati tra il 26 e il 28/12, con dati finti: pagina oltre 40 parole, un solo rilievo, ricerca rifiutata, link illeggibile.
import test from 'node:test';
import assert from 'node:assert/strict';
import { articoloIncollato, chiediScaletta, leggiLink, leggiOCerca, perTema, slideSola, temaDaLink } from './genera.mjs';
import { cercaArticolo } from './cerca-articolo.mjs';
import { estraiArticolo } from './estrai-articolo.mjs';

const DECK = (testo2 = 'Per sentire un disco dovevi sederti lì. Le radio portatili avevano un solo altoparlante e la stazione la sceglieva qualcun altro.') => ({
  slug: 'Walkman', perche_fermarsi: 'La musica stava chiusa in salotto e un registratore senza microfono l\'ha portata in strada.', promessa: 'Perché il Walkman ha cambiato il modo di ascoltare musica.', tesi: 'Nel 1979 Sony mise due prese cuffie su un registratore senza microfono.', fonte: 'Sony, 1979', hashtag: ['#walkman', '#sony', '#cassette'],
  slide: [
    { layout: 'copertina', titolo: 'Il Walkman porta la musica fuori casa' },
    { layout: 'testo', passo: 'come si ascoltava prima', titolo: 'Lo stereo stava in salotto', testo: testo2 },
    { layout: 'dato', passo: 'quanto costava provarci', numero: '150 $', titolo: 'Il prezzo del primo modello', testo: 'Mezzo stipendio di uno studente.' },
    { layout: 'chiusura', titolo: 'Ascoltare è diventato un gesto privato', testo: 'Ogni paio di cuffie in metropolitana viene da quella musica in tasca.' },
  ] });
const LUNGO = 'Per sentire un disco dovevi sederti lì accanto al mobile di famiglia. Le radio portatili avevano un solo altoparlante e la stazione la sceglieva quasi sempre qualcun altro, di solito il fratello maggiore, mentre tu aspettavi con pazienza la canzone che ti piaceva davvero.';
const CORTO = 'Per sentire un disco dovevi sederti lì. Le radio portatili avevano un solo altoparlante e la stazione la sceglieva qualcun altro.';
const SI = { promessa_mantenuta: true }, NO = { promessa_mantenuta: true, fuori_filo: [{ slide: 4, motivo: 'parla d\'altro' }] };
const gira = async (risposte, opz = {}) => {
  const prompt = [], vero = console.log; console.log = () => {};
  const gemini = async (p) => { prompt.push(p); const r = risposte.shift(); if (r instanceof Error) throw r; return structuredClone(r); };
  try { return { prompt, s: await chiediScaletta('Walkman', '', { env: {}, tentativi: 1, gemini, ...opz }) }; } catch (e) { return { prompt, e }; } finally { console.log = vero; }
};

test('oltre 40 parole: si accorcia solo quella pagina, si ricontrolla e il giro va avanti', async () => {
  const { s, prompt, e } = await gira([DECK(LUNGO), { testo: CORTO, titolo: 'Un titolo che non va preso' }, SI]);
  assert.ifError(e); assert.equal(prompt.length, 3);
  assert.match(prompt[1], /il testo è di 4\d parole, il massimo è 40/); assert.doesNotMatch(prompt[1], /Mezzo stipendio/, 'le altre pagine non ci sono nemmeno');
  assert.equal(s.slide[1].testo, CORTO); assert.equal(s.slide[1].titolo, 'Lo stereo stava in salotto');
  assert.deepEqual([s.slide.length, s.revisore], [4, 'ok'], 'il revisore la rilegge comunque');
});

test('oltre 40 parole: accorciata male o Gemini muto = vale ancora la regola, mai una pagina troppo lunga', async () => {
  for (const r of [{ testo: LUNGO }, new Error('muto')]) {
    const { e } = await gira([DECK(LUNGO), r, null]); // null = nemmeno la correzione mirata riesce
    assert.match(e.message, /non valida dopo 1 tentativi/); assert.match(e.errori[0], /testo di 4\d parole/);
  }
  const cifra = LUNGO.replace('di famiglia', 'del 1965'), { e } = await gira([DECK(cifra), { testo: CORTO }, null]);
  assert.match(e.errori[0], /testo di 4\d parole/, 'una cifra persa non è un accorciamento');
});

test('un solo rilievo del revisore: si riscrive quella slide, le altre restano identiche e il revisore rilegge', async () => {
  const nuovo = 'Dopo il 1979 la musica si ascolta da soli, camminando.';
  const { s, prompt, e } = await gira([DECK(), NO, { titolo: 'Ascoltare è diventato un gesto privato', testo: nuovo, layout: 'copertina' }, SI]);
  assert.ifError(e); assert.equal(prompt.length, 4);
  assert.match(prompt[2], /tranne la slide 4 di 4[\s\S]*fuori filo: parla d'altro/);
  assert.deepEqual([s.slide[3].testo, s.slide[3].layout, s.slide[1].testo, s.revisore], [nuovo, 'chiusura', CORTO, 'ok']);
  assert.deepEqual(s.tentativi.map((x) => x.tentativo), [1, 2]);
});

test('correzione mirata: una volta sola, mai senza rilettura e solo se la slide è una', async () => {
  const slide = { testo: 'Un\'altra frase vera sulla musica in tasca.' };
  const ancora = await gira([DECK(), NO, slide, NO, slide, SI]);
  assert.match(ancora.e.message, /dopo 1 tentativi e una correzione mirata/); assert.equal(ancora.prompt.length, 4);
  const muto = await gira([DECK(), NO, slide, {}]);
  assert.match(muto.e.errori[0], /non ha riletto/);
  const due = await gira([DECK(), { promessa_mantenuta: true, fuori_filo: [{ slide: 2, motivo: 'a' }, { slide: 4, motivo: 'b' }] }, slide, SI]);
  assert.equal(due.prompt.length, 2); assert.equal(due.e.errori.length, 2);
  assert.equal(slideSola(['la chiusura ripete la slide 2: x'], 5), 5);
  assert.equal(slideSola(['slide 3: x', 'slide 3: y'], 5), 3);
  assert.equal(slideSola(['slide 3: x', 'didascalia: y'], 5), 0);
  assert.equal(slideSola([], 5), 0);
});

const TEMA = 'Il Comune di Borgofinto sposta il mercato in piazza Inventata';
const risposta = (status, testo = '') => ({ ok: status < 400, status, text: async () => testo });
const articolo = () => ({ url: 'https://gazzettafinta.it/a', titolo: 'Borgofinto, il mercato cambia piazza', testo: 'Il Comune di Borgofinto sposta il mercato in piazza Inventata.', lettura: { completa: true, parole: 300 }, via: 'diretto' });

test('GDELT rifiuta: si riprova dopo 12 e 24 secondi, e se si sblocca il giro va avanti', async () => {
  const attese = []; let n = 0;
  const r = await cercaArticolo(TEMA, { pausa: async (ms) => attese.push(ms), estrai: async () => articolo(),
    fetchFn: async () => (++n < 3 ? risposta(429) : risposta(200, JSON.stringify({ articles: [{ url: 'https://gazzettafinta.it/a', title: 'Borgofinto, il mercato cambia piazza' }] }))) });
  assert.ok(r.articolo); assert.deepEqual(attese, [12_000, 24_000]); assert.deepEqual(r.esito.errori, ['HTTP 429', 'HTTP 429']);
});

test('GDELT resta bloccato: tre richieste, solo a GDELT, poi un errore chiaro e niente slide', async () => {
  const siti = [], vero = console.log; console.log = () => {};
  try {
    await assert.rejects(perTema(TEMA, (t) => cercaArticolo(t, { pausa: async () => {}, fetchFn: async (u) => { siti.push(u.hostname); return risposta(429); } })),
      (e) => /senza fonte.*ricerca non riuscita \(HTTP 429\).*Rilancia col link/.test(e.message) && e.fermo.stato === 'senza fonte');
  } finally { console.log = vero; }
  assert.deepEqual(siti, Array(3).fill('api.gdeltproject.org'));
});

test('link illeggibile: ci si ferma dicendo che cosa ha risposto il sito, senza indirizzo nel messaggio', async () => {
  const URL_ = 'https://gazzettafinta.it/segreto';
  const con = (diretta) => leggiLink(URL_, (u, o) => estraiArticolo(u, { ...o, fetchFn: async (x) => (x.startsWith('https://r.jina.ai/') ? new Response('', { status: 500 }) : diretta()) }));
  const html = (t, status = 200) => new Response(t, { status, headers: { 'content-type': 'text/html' } });
  for (const [diretta, motivo] of [
    [() => html('no', 403), /il sito blocca la lettura, HTTP 403/], [() => html('no', 404), /la pagina non esiste, HTTP 404/],
    [() => html('<html><body><p>Poche parole.</p></body></html>'), /troppo poco testo/], [() => new Response('%PDF', { headers: { 'content-type': 'application/pdf' } }), /non è una pagina web/],
    [() => { throw new Error('rete'); }, /non si raggiunge/],
  ]) await assert.rejects(con(diretta), (e) => motivo.test(e.message) && /senza fonte/.test(e.message) && !e.message.includes('gazzettafinta') && e.fermo.stato === 'senza fonte');
  assert.equal((await leggiLink(URL_, async () => articolo())).titolo, 'Borgofinto, il mercato cambia piazza');
});

test('link bloccato: si cerca la stessa notizia altrove, mai sullo stesso sito, e l\'articolo dice di essere un sostituto', async () => {
  const url = 'https://www.sitochiuso.it/cronaca/2026/12/comune-borgofinto-sposta-mercato-piazza-inventata-123456.html', vero = console.log, righe = [], aperti = [];
  assert.equal(temaDaLink(url), 'comune borgofinto sposta mercato piazza inventata');
  for (const x of ['https://a.it/p/123456', 'https://a.it/', 'https://a.it/news/mercato-nuovo', 'boh']) assert.equal(temaDaLink(x), '', x);
  const chiuso = async () => { throw Object.assign(new Error('x'), { fermo: { stato: 'senza fonte', perche: 'il sito blocca la lettura, HTTP 403' } }); };
  const cerca = (lista) => (t, o) => cercaArticolo(t, { ...o, pausa: async () => {}, fetchFn: async () => risposta(200, JSON.stringify({ articles: lista })), estrai: async (u) => { aperti.push(u); return { ...articolo(), url: u }; } });
  const suo = { url: 'https://sitochiuso.it/altra', title: 'Borgofinto, il mercato in piazza Inventata' }, altra = { url: 'https://gazzettafinta.it/a', title: 'Borgofinto, il mercato cambia piazza' };
  console.log = (...x) => righe.push(x.join(' '));
  try {
    const a = await leggiOCerca({ url, nota: '' }, { leggi: chiuso, cerca: cerca([suo, altra]) });
    assert.deepEqual([a.url, a.alPostoDi, aperti], [altra.url, url, [altra.url]]);
    const meta = async () => ({ ...articolo(), lettura: { completa: false, motivo: 'per abbonati' } });
    assert.equal((await leggiOCerca({ url, nota: '' }, { leggi: meta, cerca: cerca([altra]) })).alPostoDi, url);
    await assert.rejects(leggiOCerca({ url, nota: '' }, { leggi: chiuso, cerca: cerca([]) }), (e) => /HTTP 403; cercata la stessa notizia altrove, non trovata/.test(e.message) && e.fermo.stato === 'senza fonte');
    await assert.rejects(leggiOCerca({ url: 'https://a.it/p/1', nota: '' }, { leggi: chiuso, cerca: async () => assert.fail('niente da cercare') }), /HTTP 403/);
    const buono = await leggiOCerca({ url, nota: '' }, { leggi: async () => articolo(), cerca: async () => assert.fail('non serve') });
    assert.equal(buono.alPostoDi, undefined);
  } finally { console.log = vero; }
  assert.ok(!/borgofinto|sitochiuso|gazzettafinta/i.test(righe.join(' ')), 'nel log pubblico niente notizia né indirizzi');
});

test('testo e link insieme valgono come articolo; senza link, o con due righe, no', () => {
  const lungo = `Borgofinto, il mercato cambia piazza\n${'Il Comune sposta il mercato in piazza Inventata. '.repeat(40)}`;
  for (const x of [`${lungo}\nhttps://www.gazzettafinta.it/a`, `https://www.gazzettafinta.it/a\n${lungo}`]) {
    const a = articoloIncollato(x);
    assert.deepEqual([a.url, a.testata, a.titolo, a.lettura.completa], ['https://www.gazzettafinta.it/a', 'gazzettafinta.it', 'Borgofinto, il mercato cambia piazza', true]);
    assert.ok(!a.testo.includes('http'));
  }
  assert.equal(articoloIncollato(lungo), null); assert.equal(articoloIncollato('https://gazzettafinta.it/a parla del mercato'), null); assert.equal(articoloIncollato(''), null);
});
