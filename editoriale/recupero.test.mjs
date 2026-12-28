// 🛟 I quattro motivi per cui 8 giri su 21 si sono fermati tra il 26 e il 28/12, con dati finti: pagina oltre 40 parole, un solo rilievo, ricerca rifiutata, link illeggibile.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chiediScaletta, leggiLink, perTema, slideSola } from './genera.mjs';
import { cercaArticolo, interrogaBing } from './cerca-articolo.mjs';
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
const voce = (titolo, url, data) => `<item><title>${titolo}</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;url=${encodeURIComponent(url)}&amp;c=1&amp;mkt=it-it</link><pubDate>${data.toUTCString()}</pubDate></item>`;
const RSS = (...v) => `<?xml version="1.0" encoding="utf-8" ?><rss version="2.0"><channel><title>x</title>${v.join('')}</channel></rss>`;
const ieri = new Date(Date.now() - 86_400_000), vecchia = new Date(Date.now() - 200 * 86_400_000);
const risposta = (status, testo = '') => ({ ok: status < 400, status, text: async () => testo });
const articolo = () => ({ url: 'https://gazzettafinta.it/a', titolo: 'Borgofinto, il mercato cambia piazza', testo: 'Il Comune di Borgofinto sposta il mercato in piazza Inventata.', lettura: { completa: true, parole: 300 }, via: 'diretto' });

test('GDELT rifiuta: attese che crescono, poi Bing Notizie con l\'indirizzo vero dell\'articolo', async () => {
  const attese = [], siti = [], letti = [];
  const r = await cercaArticolo(TEMA, { pausa: async (ms) => attese.push(ms), estrai: async (u) => { letti.push(u); return articolo(); },
    fetchFn: async (u) => { siti.push(u.hostname); return u.hostname.includes('gdelt') ? risposta(429) : risposta(200, RSS(voce('Vecchio Borgofinto', 'https://z.it/1', vecchia), voce('Borgofinto, il mercato &#232; in piazza', 'https://gazzettafinta.it/a?x=1&y=2', ieri))); } });
  assert.ok(r.articolo); assert.deepEqual(letti, ['https://gazzettafinta.it/a?x=1&y=2']);
  assert.deepEqual(siti, ['api.gdeltproject.org', 'api.gdeltproject.org', 'api.gdeltproject.org', 'www.bing.com']); assert.deepEqual(attese, [12_000, 24_000]);
  assert.deepEqual((await interrogaBing('x', async () => risposta(200, RSS(voce('&#200; vero', 'https://a.it/1', ieri))))).map((a) => a.titolo), ['È vero']);
});

test('GDELT risponde: Bing non si chiama. Bloccati tutti e due: errore chiaro, niente slide', async () => {
  const siti = [];
  await cercaArticolo(TEMA, { pausa: async () => {}, fetchFn: async (u) => { siti.push(u.hostname); return risposta(200, '{"articles":[]}'); } });
  assert.ok(!siti.includes('www.bing.com'));
  const vero = console.log; console.log = () => {};
  try {
    await assert.rejects(perTema(TEMA, (t) => cercaArticolo(t, { pausa: async () => {}, fetchFn: async (u) => (u.hostname.includes('bing') ? risposta(200, '<html>verifica di essere umano</html>') : risposta(429)) })),
      (e) => /senza fonte.*ricerca non riuscita \(HTTP 429, Bing: risposta non valida\).*Rilancia col link/.test(e.message) && e.fermo.stato === 'senza fonte');
  } finally { console.log = vero; }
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
