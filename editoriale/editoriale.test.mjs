import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { aggiungiImmagini, captionFinale, chiediScaletta, normalizzaScaletta, oggiRoma, scegliTema, slugga, validaScaletta } from './genera.mjs';
import { decidi, pubblicaCarosello } from './pubblica-ig.mjs';
import { esc, htmlSlide, titoloHtml } from './render.mjs';

const buona = () => ({
  slug: 'Walkman 1979',
  slide: [
    { layout: 'copertina', kicker: 'Tokyo, estate 1979', titolo: 'Il giorno in cui la musica uscì di casa', evidenzia: ['musica'], cerca: 'Sony Walkman TPS-L2' },
    { layout: 'dato', data: '1 luglio 1979', numero: '150 $', titolo: 'Il prezzo del primo Walkman', evidenzia: ['prezzo'], testo: 'Costava circa 150 dollari.' },
    { layout: 'ritaglio', kicker: 'Il TPS-L2', titolo: 'Blu e argento, due cuffie', testo: 'Due prese per ascoltare in due.', cerca: 'Walkman TPS-L2 1979' },
    { layout: 'dato', numero: '400 mln', titolo: 'Walkman venduti nel mondo', evidenzia: ['venduti'] },
    { layout: 'ritaglio', kicker: 'Pubblicità', titolo: 'Ascoltare camminando', cerca: 'Walkman advertisement' },
    { layout: 'verdetto', kicker: 'Il verdetto', titolo: 'Ha inventato la colonna sonora personale', evidenzia: ['colonna sonora'] },
  ],
  caption: 'Nel 1979 Sony cambiò il modo di ascoltare. #walkman #sony',
});

test('tema: diretto, poi la data di oggi, poi il primo libero; i temi usati si saltano', () => {
  const piano = { temi: [{ tema: 'Senza data A' }, { data: '2026-12-07', tema: 'Di oggi', note: 'n' }, { tema: 'Senza data B' }] };
  assert.deepEqual(scegliTema({ diretto: ' Walkman ', piano, oggi: '2026-12-07' }), { tema: 'Walkman', note: '', daPiano: false });
  assert.equal(scegliTema({ piano, oggi: '2026-12-07' }).tema, 'Di oggi');
  assert.equal(scegliTema({ piano, oggi: '2026-12-08' }).tema, 'Senza data A');
  assert.equal(scegliTema({ piano, oggi: '2026-12-08', usati: ['senza data a'] }).tema, 'Senza data B');
  assert.equal(scegliTema({ piano: ['Solo testo'], oggi: '2026-12-08' }).tema, 'Solo testo');
  assert.equal(scegliTema({ piano: null, oggi: '2026-12-08' }), null);
  assert.equal(scegliTema({ piano: [{ data: '2026-12-01', tema: 'Passato' }], oggi: '2026-12-08' }), null);
});

test('data in Italia e slug per Drive', () => {
  assert.equal(oggiRoma(new Date('2026-12-07T23:30:00Z')), '2026-12-08');
  assert.equal(slugga('Walkman: 1979/80?'), 'Walkman 1979 80');
  assert.equal(slugga(''), 'Senza titolo');
  assert.ok(slugga('x'.repeat(90)).length <= 40);
});

test('scaletta buona: nessun errore; le parole in oro devono stare nel titolo', () => {
  const s = normalizzaScaletta({ ...buona(), slide: buona().slide.map((x, i) => (i ? x : { ...x, evidenzia: ['musica', 'inventata'] })) }, 'Walkman');
  assert.deepEqual(s.slide[0].evidenzia, ['musica']);
  assert.deepEqual(validaScaletta(s), []);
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
  assert.match(validaScaletta({ slide: buona().slide.slice(0, 3), caption: 'x' }).join(), /da 6 a 8 slide, sono 3/);
});

test('Gemini: riprova con gli errori nel prompt, poi cambia modello se uno fallisce', async () => {
  const prompt = [];
  const risposte = [{ status: 500 }, { j: { ...buona(), slide: buona().slide.slice(0, 2) } }, { j: buona() }];
  const fetch = async (url, o) => {
    prompt.push({ url, testo: JSON.parse(o.body).contents[0].parts[0].text, chiave: o.headers['x-goog-api-key'] });
    const r = risposte.shift();
    if (r.status) return new Response('no', { status: r.status });
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(r.j) }] } }] });
  };
  const s = await chiediScaletta('Walkman', '', { fetch, env: { GEMINI_API_KEY_GRATIS: 'g', GEMINI_API_KEY: 'p' } });
  assert.equal(s.slide.length, 6);
  assert.match(prompt[0].url, /gemini-flash-latest/);
  assert.match(prompt[1].url, /gemini-flash-lite-latest/);
  assert.doesNotMatch(prompt[1].testo, /ERRORI/);
  assert.match(prompt[2].testo, /ERRORI[\s\S]*sono 2/);
  await assert.rejects(chiediScaletta('x', '', { fetch, env: {} }), /GEMINI_API_KEY/);
});

test('immagini: ricerca più corta se la prima non trova, mai la stessa foto due volte; crediti in caption', async () => {
  const s = normalizzaScaletta(buona(), 'Walkman');
  const cercate = [];
  const cerca = async (q) => { cercate.push(q); return q === 'Sony Walkman' || q.startsWith('Walkman') ? { url: `u:${q.split(' ')[0]}`, credito: `Autore ${q.length} · CC BY` } : null; };
  const n = await aggiungiImmagini(s, { cerca, scarica: async (u) => `data:image/jpeg;base64,${u}` });
  assert.equal(n, 2); // la terza (Walkman advertisement) darebbe la stessa foto della seconda
  assert.deepEqual(cercate.slice(0, 3), ['Sony Walkman TPS-L2', 'Sony Walkman', 'Walkman TPS-L2 1979']);
  assert.equal(s.slide[4].immagine, undefined);
  const c = captionFinale(s);
  assert.match(c, /Foto: Autore 12 · CC BY; Autore 19 · CC BY \(Wikimedia Commons\)$/);
  assert.ok(captionFinale({ ...s, caption: 'x'.repeat(3000) }).length <= 2200);
});

test('render: HTML della pagina (oro, contatore, crediti, layout, niente HTML dai testi)', () => {
  assert.equal(titoloHtml('Il giorno della musica', ['musica']), 'Il giorno della <span class="oro">musica</span>');
  assert.equal(esc('<b>&'), '&lt;b&gt;&amp;');
  const s = { layout: 'ritaglio', kicker: 'K', titolo: 'Titolo <script>', testo: 'T', credito: 'Mario · CC BY' };
  const h = htmlSlide(s, 2, 6);
  assert.match(h, /<b>03<\/b>\/06/);
  assert.match(h, /FOTO · Mario · CC BY/);
  assert.match(h, /class="slide ritaglio/);
  assert.doesNotMatch(h, /Titolo <script>/);
  assert.match(htmlSlide({ layout: 'copertina', titolo: 'X' }, 0, 6), /senza-foto/);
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
  assert.deepEqual(r, { id: 'post1', link: 'https://instagram.com/p/x' });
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

test('decidi: alle 13:30 solo «pronto» con anteprima arrivata; il tasto non chiede l\'anteprima', () => {
  assert.equal(decidi({ stato: 'pronto', anteprima_inviata: true }, { manuale: false }).fai, true);
  assert.match(decidi({ stato: 'pronto', anteprima_inviata: false }, { manuale: false }).perche, /anteprima/);
  assert.equal(decidi({ stato: 'pronto', anteprima_inviata: false }, { manuale: true }).fai, true);
  assert.match(decidi({ stato: 'saltato' }, { manuale: true }).perche, /saltato/);
  assert.match(decidi({ stato: 'pubblicato' }, { manuale: true }).perche, /già/);
  assert.equal(decidi(null, { manuale: false }).fai, false);
});
