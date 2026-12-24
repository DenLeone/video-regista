import { test } from 'node:test';
import assert from 'node:assert/strict';
import { letturaDi, trovaLink, daHtml, daJina, estraiArticolo, fontiArticolo, dominio } from './estrai-articolo.mjs';

const lungo = (n) => Array.from({ length: n }, (_, i) => `<p>Paragrafo numero ${i} con abbastanza parole per passare il filtro.</p>`).join('');
const HTML = `<html><head><title>Titolo pagina</title>
<meta property="og:title" content="Claude 5 &amp; i token">
<meta property="og:site_name" content="La Testata">
<meta property="article:published_time" content="2026-12-05T08:00:00Z">
<meta property="og:image" content="/img/copertina.jpg"></head>
<body><nav><p>menu menu menu menu menu menu menu menu</p></nav><article>${lungo(20)}
<img src="/logo.png"><img src="https://cdn.x.it/foto-grande.jpg" alt="Un datacenter" width="1200"><img src="https://cdn.x.it/mini.jpg" width="100"></article></body></html>`;

test('trovaLink: url + nota, punteggiatura in fondo tolta', () => {
  assert.deepEqual(trovaLink('guarda https://x.it/a?b=1). è forte'), { url: 'https://x.it/a?b=1', nota: 'guarda è forte' });
  assert.deepEqual(trovaLink('https://x.it/pezzo'), { url: 'https://x.it/pezzo', nota: '' });
  assert.equal(trovaLink('niente link qui'), null);
  assert.equal(dominio('https://www.x.it/a'), 'x.it');
});

test('daHtml: titolo, testata, data, testo, immagini (senza logo e piccole)', () => {
  const a = daHtml(HTML, 'https://www.x.it/art');
  assert.equal(a.titolo, 'Claude 5 & i token');
  assert.equal(a.testata, 'La Testata');
  assert.equal(a.data, '2026-12-05');
  assert.ok(a.testo.length > 600 && !a.testo.includes('menu'));
  assert.deepEqual(a.immagini.map((i) => i.url), ['https://www.x.it/img/copertina.jpg', 'https://cdn.x.it/foto-grande.jpg']);
});

test('estraiArticolo: pagina diretta buona → niente Jina', async () => {
  const chiamate = [];
  const fetchFn = async (u) => { chiamate.push(u); return new Response(HTML, { headers: { 'content-type': 'text/html' } }); };
  const a = await estraiArticolo('https://www.x.it/art', { fetchFn });
  assert.equal(a.via, 'diretto');
  assert.equal(chiamate.length, 1);
  assert.equal(a.immagini[0].fonte, 'Articolo');
  assert.equal(a.immagini[0].credito, 'La Testata');
  assert.match(fontiArticolo(a), /^\[Articolo: La Testata, 2026-12-05\]/);
});

const JINA = `Title: Pezzo bloccato\nURL Source: https://y.com/p\nPublished Time: 2026-11-30T10:00:00Z\nMarkdown Content:\n# Pezzo\n![Image 1: Il chip nuovo](https://y.com/chip.jpg)\n${Array.from({ length: 20 }, (_, i) => `Riga ${i} del testo con un [link](https://z.it) e **grassetto** in mezzo.`).join('\n')}`;

test('estraiArticolo: 403 diretto → fallback Jina', async () => {
  const fetchFn = async (u) => u.startsWith('https://r.jina.ai/')
    ? new Response(JINA)
    : new Response('no', { status: 403 });
  const a = await estraiArticolo('https://y.com/p', { fetchFn });
  assert.equal(a.via, 'jina');
  assert.equal(a.titolo, 'Pezzo bloccato');
  assert.equal(a.data, '2026-11-30');
  assert.equal(a.testata, 'y.com');
  assert.ok(a.testo.includes('con un link e grassetto'));
  assert.deepEqual(a.immagini.map((i) => [i.url, i.descrizione]), [['https://y.com/chip.jpg', 'Il chip nuovo']]);
});

test('estraiArticolo: pagina corta (JS) → Jina, ma testata e copertina dalla pagina', async () => {
  const corta = '<html><head><meta property="og:site_name" content="Y News"><meta property="og:image" content="https://y.com/og.jpg"></head><body><p>poco</p></body></html>';
  const fetchFn = async (u) => new Response(u.startsWith('https://r.jina.ai/') ? JINA : corta, { headers: { 'content-type': 'text/html' } });
  const a = await estraiArticolo('https://y.com/p', { fetchFn });
  assert.equal(a.via, 'jina');
  assert.equal(a.testata, 'Y News');
  assert.equal(a.immagini[0].url, 'https://y.com/og.jpg');
});

test('estraiArticolo: entrambi falliti → null', async () => {
  const a = await estraiArticolo('https://y.com/p', { fetchFn: async () => { throw new Error('rete'); } });
  assert.equal(a, null);
});

test('lettura: intera, tagliata da un paywall o pagina di blocco', async () => {
  const righe = (n) => Array.from({ length: n }, (_, i) => `<p>Paragrafo numero ${i} con abbastanza parole per contare davvero qualcosa.</p>`).join('');
  const pagina = (n, ld = {}, coda = '') => `<html><head><title>T</title><script type="application/ld+json">${JSON.stringify({ '@type': 'NewsArticle', headline: 'T', ...ld })}</script></head><body><article>${righe(n)}${coda}</article></body></html>`;
  const leggi = (html, jina = '') => estraiArticolo('https://y.com/p', { fetchFn: async (u) => (u.startsWith('https://r.jina.ai/') ? new Response(jina, { status: jina ? 200 : 500 }) : new Response(html, { headers: { 'content-type': 'text/html' } })) });
  const intera = await leggi(pagina(20, { wordCount: 200 }));
  assert.equal(intera.lettura.completa, true); assert.equal(intera.lettura.paragrafi, 20); assert.equal(intera.lettura.dichiarate, 200);
  assert.match((await leggi(pagina(20, { wordCount: 900 }))).lettura.motivo, /200 parole su 900/);
  assert.equal((await leggi(pagina(20, { isAccessibleForFree: false }))).lettura.completa, false);
  assert.match((await leggi(pagina(20, {}, '<p>Subscribe to continue reading this story and get more.</p>'))).lettura.motivo, /abbonarsi/);
  // blocco: né la pagina «sei umano?» né l'errore riportato da Jina sono un articolo
  const muro = `<html><body><article><p>Access Denied. ${'Verify you are human to go on with this page. '.repeat(20)}</p></article></body></html>`;
  assert.equal(await leggi(muro, `Title: x\nWarning: Target URL returned error 403: Forbidden\nMarkdown Content:\n${'riga di testo abbastanza lunga da contare\n'.repeat(30)}`), null);
  assert.equal(letturaDi({ testo: 'x '.repeat(9000) }).tagliata, true);
});

// la forma vera di una pagina letta con Jina: menu di link, titolo ripetuto, corpo, altri articoli, piè di pagina (24/12)
const CORPO = Array.from({ length: 8 }, (_, i) => `Il paragrafo ${i + 1} racconta la consegna del furgone elettrico con abbastanza parole da sembrare vero, e finisce qui.`);
const PAGINA = ({ dopo, titolo = 'Il furgone elettrico arriva da solo dal primo cliente' }) => `Title: ${titolo} | Notizie di prova\nURL Source: https://y.com/p\nPublished Time: 2026-12-24T10:00:00Z\nMarkdown Content:
[Economia](https://y.com/e)[Finanza](https://y.com/f)[Governance](https://y.com/g)[Infrastrutture](https://y.com/i)
### [${titolo}](https://y.com/p)
[Sport: il meglio di tutta la settimana](https://y.com/s)
![Image 1](https://y.com/sfondo-di-un-altro-pezzo.jpg)
altro
altro
altro
altro
altro
# ${titolo}
Il primo cliente ha ricevuto il furgone: ecco che cosa sappiamo della consegna avvenuta in autunno.
[Innovazione](https://y.com/n) - [Trasporti](https://y.com/t)Redazione 24 dic 2026
![Image 2: Il furgone](https://y.com/furgone.jpg)
${CORPO.slice(0, 4).join('\n\n')}
Leggi anche
[Un altro furgone, molto più vecchio di questo](https://y.com/v)
## Che cosa resta da capire sul furgone elettrico
${CORPO.slice(4).join('\n\n')}
${dopo}
[Privacy policy](https://y.com/pp)|[Cookie policy](https://y.com/cp)
Copyright 2026 Notizie di prova, tutti i diritti riservati`;
const ALTRI = `## [Una banca compra una startup di Vienna per 25 milioni](https://y.com/1)\nLa startup viennese chiude un accordo da 25 milioni e apre una sede nuova in centro. continua...\n![Image 3](https://y.com/banca.jpg)\n## [Il furgone elettrico arriva da solo dal primo cliente](https://y.com/p)\nIl furgone elettrico è arrivato dal primo…`;

test('Jina: restano sommario e corpo, senza menu, rinvii, altri articoli e piè di pagina', () => {
  for (const dopo of [`Articoli simili\n${ALTRI}`, `### Ultime news\n${ALTRI}`, `In Evidenza\n${ALTRI}`, ALTRI, `Una banca compra una startup di Vienna per 25 milioni\nLa startup viennese chiude un accordo da 25 milioni. continua...`.replace(/^/, '## ')]) {
    const a = daJina(PAGINA({ dopo }), 'https://y.com/p'), righe = a.testo.split('\n');
    assert.equal(righe[0], 'Il primo cliente ha ricevuto il furgone: ecco che cosa sappiamo della consegna avvenuta in autunno.');
    assert.equal(righe.at(-1), CORPO.at(-1), dopo.slice(0, 20));
    assert.deepEqual(righe.filter((r) => CORPO.includes(r)), CORPO, 'il corpo c\'è tutto, anche dopo «Leggi anche»');
    assert.ok(righe.includes('Che cosa resta da capire sul furgone elettrico'));
    assert.doesNotMatch(a.testo, /banca|Vienna|Finanza|Privacy|Copyright|più vecchio|settimana/);
    assert.deepEqual(a.immagini.map((x) => x.url), ['https://y.com/furgone.jpg'], 'niente foto degli altri pezzi');
    assert.ok(a.tolte > 0);
  }
});

test('Jina: «Commenti» sotto il titolo non taglia l\'articolo; l\'invito ad abbonarsi resta e ferma la lettura', () => {
  const a = daJina(PAGINA({ dopo: '' }).replace('Innovazione](https://y.com/n)', 'x](https://y.com/n)').replace('![Image 2', 'Commenti\n![Image 2'), 'https://y.com/p');
  assert.ok(a.testo.includes(CORPO.at(-1)));
  const p = daJina(PAGINA({ dopo: `Abbonati per continuare la lettura di questo articolo\nArticoli simili\n${ALTRI}` }), 'https://y.com/p');
  assert.match(letturaDi(p).motivo, /abbonarsi/);
});

test('HTML: anche nella pagina diretta l\'articolo finisce agli «articoli correlati»', () => {
  const html = `<html><head><meta property="og:title" content="Il furgone arriva da solo dal cliente"></head><body><article><h1>Il furgone arriva da solo dal cliente</h1>${CORPO.map((x) => `<p>${x}</p>`).join('')}<h3>Articoli correlati</h3><p>Una banca compra una startup di Vienna e apre una sede nuova.</p></article></body></html>`;
  assert.deepEqual(daHtml(html, 'https://y.com/p').testo.split('\n'), CORPO);
});

test('sommario: letto fra titolo e primo paragrafo, anche dentro un <header>; sennò dalla descrizione; mai due volte', async () => {
  const TITOLO = 'Il furgone elettrico arriva da solo dal primo cliente', SOMMARIO = 'La consegna del furgone è avvenuta a Trento, come promesso entro la fine dell\'anno.';
  const pagina = ({ testa = '', meta = '', corpo = CORPO } = {}) => `<html><head><meta property="og:title" content="${TITOLO}">${meta}</head><body><nav><p>Il furgone del mese: tutte le offerte per il primo cliente.</p></nav><article><header><h1>${TITOLO}</h1>${testa}<span>Redazione</span><time>24 dic 2026</time></header>${corpo.map((x) => `<p>${x}</p>`).join('')}</article><p>Il furgone di un altro cliente è fermo da mesi in deposito.</p></body></html>`;
  const leggi = (html) => estraiArticolo('https://y.com/p', { fetchFn: async (u) => (u.startsWith('https://r.jina.ai/') ? new Response('', { status: 500 }) : new Response(html, { headers: { 'content-type': 'text/html' } })) });
  for (const testa of [`<p class="x">${SOMMARIO}</p>`, `<div><div>${SOMMARIO}</div></div>`, `<h2>${SOMMARIO}</h2>`]) {
    const a = await leggi(pagina({ testa, meta: '<meta name="description" content="Il furgone elettrico è arrivato dal cliente, dice la descrizione.">' }));
    assert.deepEqual(a.testo.split('\n'), [SOMMARIO, ...CORPO], testa);
    assert.equal(a.lettura.sommario, true);
    assert.equal(a.lettura.paragrafi, CORPO.length, 'la lettura si misura sul corpo');
  }
  // solo nella descrizione: vale se parla dell'articolo, e se è tagliata restano le frasi intere
  const og = (t) => leggi(pagina({ meta: `<meta property="og:description" content="${t}">` }));
  assert.equal((await og(`${SOMMARIO} Il primo cliente del furgone elettrico è un…`)).testo.split('\n')[0], 'La consegna del furgone è avvenuta a Trento, come promesso entro la fine dell\'anno.');
  assert.deepEqual((await og('Il furgone elettrico è arrivato dal primo cliente senza che nessuno lo guidasse, e la…')).testo.split('\n'), CORPO);
  assert.deepEqual((await og('Notizie, analisi e approfondimenti su economia, finanza e tecnologia ogni giorno.')).testo.split('\n'), CORPO, 'descrizione del sito');
  assert.deepEqual((await og(CORPO[0])).testo.split('\n'), CORPO, 'già nel testo');
  assert.deepEqual((await leggi(pagina({ testa: `<a href="/v">Un altro furgone elettrico, molto più vecchio di questo, torna dal cliente.</a>` }))).testo.split('\n'), CORPO, 'un rimando non è il sommario');
  assert.equal((await leggi(pagina())).lettura.sommario, false);
});
