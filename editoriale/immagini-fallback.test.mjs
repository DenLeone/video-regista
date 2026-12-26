// 🖼 Pipeline immagini (12/12, dal giro reale MCU): candidato successivo e ricerca mirata prima del nero, quota minima, pertinenza della copertina,
// punteggiatura dopo l'evidenziato. Tutto con sorgenti e controllo visivo finti: nessuna rete, nessun Gemini.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_IMMAGINI_CHIAMATA, SOGLIE_FOTO, esitiDaBatch, esitoControlloFoto, promptControlloFoto, punteggioDiScelta } from './filtro-foto.mjs';
import { cercaTmdb, eTokenBearer, nomeCorto } from './tmdb.mjs';
import { FILTRO_4_5, ritagliaCentrale } from './ritaglio-copertina.mjs';
import { execFileSync } from 'node:child_process';
import { eBandaPanoramica, eVerticale, ordinaPanoramici, BUDGET_CHIAMATE, MAX_CHIAMATE_VOCE, eTemaCinema, queryOpere, ordineDiProva, queryMirate, nomiCompleti } from './ricerca-foto.mjs';
import { PROMPT_FOTO, PROMPT_SITUAZIONI, situazioniValide } from './genera.mjs';
import { aggiungiImmagini } from './finte.fixture.mjs';

const TEMA = 'Avengers: Doomsday';
const scaletta = () => ({
  tema: TEMA,
  slide: [
    { layout: 'copertina', kicker: 'Prima del debutto', titolo: 'I film essenziali prima di Doomsday', cerca: 'Avengers Doomsday cast' },
    { layout: 'dato', numero: '7 anni', data: 'Dicembre 2026', titolo: 'dal salto temporale', testo: 'Sono passati **7 anni** da **Endgame**.', cerca: 'Avengers Endgame' },
    { layout: 'elenco', kicker: 'I titoli', titolo: 'La guida in quattro voci', elenco: ['Endgame · uno', 'VisionQuest · due', 'Il film · tre'], cerca: 'VisionQuest' },
    { layout: 'dato', numero: '3 mesi', titolo: 'per recuperare', testo: 'Tre mesi con **VisionQuest** e **Thunderbolts**.', cerca: 'Thunderbolts' },
    { layout: 'scena', kicker: 'La regola', titolo: 'Un titolo per ruolo', testo: 'Uno che chiude, uno che prepara: **Russo** e **Marvel**.', cerca: '' },
    { layout: 'chiusura', titolo: 'Una scelta, non una maratona', domanda: 'Maratona o guida minima?' },
  ],
});
const foto = (nome, extra = {}) => ({ url: `u:${nome}`, titolo: nome, descrizione: '', credito: `Autore ${nome}`, fonte: 'Articolo', ...extra });
// il «controllo visivo» finto: i punteggi per nome del file, valutati con la soglia vera passata dalla pipeline
const punteggi = (mappa, predefinito = { pertinenza: 9, riconoscibile: 9 }) => async (img, _opz, ctx) => {
  const nome = Buffer.from(String(img).split(',')[1], 'base64').toString();
  const p = mappa[nome] ?? predefinito;
  return esitoControlloFoto({ ...p, motivo: `punteggio di ${nome}` }, { soglia: ctx?.soglia });
};
const scarica = async (u) => `data:image/jpeg;base64,${Buffer.from(String(u).replace(/^u:/, '')).toString('base64')}`;

test('ricerca mirata: query corte e visive; la copertina parte dal soggetto del tema', () => {
  const s = scaletta();
  const cop = queryMirate(s.slide[0], TEMA, { copertina: true });
  assert.equal(cop[0], 'Avengers Doomsday', 'prima il soggetto del tema');
  assert.ok(cop.includes('Avengers Doomsday cast'));
  const interna = queryMirate(s.slide[1], TEMA);
  assert.equal(interna[0], 'Avengers Endgame', 'prima il «cerca» del modello');
  const senzaCerca = queryMirate(s.slide[4], TEMA);
  assert.ok(senzaCerca.some((q) => /russo/i.test(q)), 'senza «cerca»: le entità della slide');
  assert.ok(senzaCerca.includes('Avengers Doomsday'), 'e in fondo il soggetto del tema');
  for (const q of [...cop, ...interna, ...senzaCerca]) assert.ok(q.split(/\s+/).length <= 5 && !/[:*]/.test(q), q);
  assert.ok(cop.length <= 3);
  assert.equal(new Set(cop.map((q) => q.toLowerCase())).size, cop.length, 'senza doppioni');
});

test('ordine di prova: prima le scelte del modello, poi tutti gli altri', () => {
  assert.deepEqual(ordineDiProva(4, [2, 0]), [2, 0, 1, 3]);
  assert.deepEqual(ordineDiProva(3, []), [0, 1, 2]);
  assert.deepEqual(ordineDiProva(3, null), [0, 1, 2]);
  assert.deepEqual(ordineDiProva(3, [7, -1, 1, 1]), [1, 0, 2]);
});

test('soglie: la copertina è più severa; fuori tema e non riconoscibile hanno il loro motivo', () => {
  assert.ok(SOGLIE_FOTO.copertina.pertinenza >= 7 && SOGLIE_FOTO.copertina.riconoscibile >= 7);
  const pascal = { pertinenza: 6, riconoscibile: 5, scena: true };
  assert.equal(esitoControlloFoto(pascal, { soglia: SOGLIE_FOTO.copertina }).ok, false);
  assert.equal(esitoControlloFoto({ ...pascal, pertinenza: 7 }, { soglia: SOGLIE_FOTO.interna }).ok, true);
  assert.equal(esitoControlloFoto(pascal, { soglia: SOGLIE_FOTO.interna }).ok, false, 'dal 23/12 nemmeno 6/10: era la piazza d\'estate per una notizia di Natale');
  // la piazza giusta senza l'albero, o nella stagione sbagliata: fuori anche col punteggio pieno
  assert.match(esitoControlloFoto({ soggetto: false, contesto: true, pertinenza: 9, riconoscibile: 9 }, { soglia: SOGLIE_FOTO.interna }).motivo, /non mostra il soggetto/);
  assert.match(esitoControlloFoto({ soggetto: true, contesto: false, pertinenza: 9, riconoscibile: 9 }, { soglia: SOGLIE_FOTO.copertina }).motivo, /stagione, epoca o luogo/);
  assert.match(promptControlloFoto({ tema: 'AI', slide: { titolo: 'X' } }), /robot, cervelli e volti digitali[\s\S]*"contesto"/);
  assert.equal(esitoControlloFoto({ pertinenza: 5, riconoscibile: 5, scena: true }, { soglia: SOGLIE_FOTO.interna }).ok, false, 'dal 14/12 una foto appena pertinente (5/10) non basta');
  assert.ok(SOGLIE_FOTO.stock.pertinenza >= 8 && SOGLIE_FOTO.stock.riconoscibile >= 6, 'lo stock è più severo');
  assert.equal(esitoControlloFoto({ mappaFitta: true, pertinenza: 10, riconoscibile: 10 }, { soglia: SOGLIE_FOTO.interna }).intrinseco, true, 'una mappa fitta è fuori ovunque');
  assert.equal(esitoControlloFoto({ generica: true, pertinenza: 10, riconoscibile: 10 }, { soglia: SOGLIE_FOTO.interna }).ok, false, 'foto da archivio');
  assert.match(esitoControlloFoto({ pertinenza: 3, riconoscibile: 9 }, { soglia: SOGLIE_FOTO.interna }).motivo, /fuori tema \(pertinenza 3\/10, serve almeno 7\)/);
  assert.match(esitoControlloFoto({ pertinenza: 9, riconoscibile: 2 }, { soglia: SOGLIE_FOTO.interna }).motivo, /non riconoscibile a colpo d'occhio \(2\/10/);
  assert.deepEqual(esitoControlloFoto({ pertinenza: '8', riconoscibile: 7 }, { soglia: SOGLIE_FOTO.copertina }).punteggio, { pertinenza: 8, riconoscibile: 7 });
  assert.equal(esitoControlloFoto({ scena: true }, { soglia: SOGLIE_FOTO.copertina }).ok, true, 'senza punteggi non scarta');
  assert.equal(esitoControlloFoto({ logo: true, pertinenza: 10, riconoscibile: 10 }, { soglia: SOGLIE_FOTO.interna }).ok, false, 'un logo resta un logo');
  const pc = promptControlloFoto({ tema: TEMA, slide: { layout: 'copertina', titolo: 'I film essenziali prima di Doomsday' }, copertina: true });
  assert.match(pc, /LA COPERTINA/);
  assert.match(pc, /deve evocare subito il soggetto del titolo/);
  assert.match(pc, /primo piano generico/);
  assert.match(pc, /Avengers: Doomsday/);
  assert.doesNotMatch(promptControlloFoto({ tema: TEMA, slide: { layout: 'dato', titolo: 'x' } }), /LA COPERTINA/);
  assert.match(PROMPT_FOTO([]), /LA COPERTINA \(slide 1\) deve evocare a colpo d'occhio/);
  assert.match(PROMPT_FOTO([]), /"alternative":\["F5","F1"\]/);
});

test('copertina: il primo piano generico dall\'articolo è bocciato per pertinenza e si passa al candidato successivo', async () => {
  const s = scaletta();
  const rapporto = [];
  const articolo = [foto('pascal-tuta-spaziale.jpg'), foto('cast-avengers-doomsday.jpg')];
  const n = await aggiungiImmagini(s, {
    articolo, cerca: async () => [], stock: async () => [], scarica, rapporto,
    scegli: async (voci) => voci.map(() => [0]), // il modello sceglie il primo piano
    controlla: punteggi({ 'pascal-tuta-spaziale.jpg': { pertinenza: 6, riconoscibile: 4 }, 'cast-avengers-doomsday.jpg': { pertinenza: 9, riconoscibile: 9 } }),
  });
  assert.ok(n >= 1);
  assert.equal(s.slide[0].fotoFile, 'cast-avengers-doomsday.jpg', 'la copertina evoca il soggetto');
  const scarto = rapporto.find((r) => r.slide === 1 && !r.scelta);
  assert.equal(scarto.file, 'pascal-tuta-spaziale.jpg');
  assert.match(scarto.motivo, /fuori tema|non riconoscibile/);
  assert.deepEqual(scarto.punteggio, { pertinenza: 6, riconoscibile: 4 });
  const scelta = rapporto.find((r) => r.slide === 1 && r.scelta);
  assert.deepEqual(scelta.punteggio, { pertinenza: 9, riconoscibile: 9 });
  // lo stesso primo piano su una pagina interna (soglia più bassa) invece va bene
  const t = scaletta();
  await aggiungiImmagini(t, { articolo: [foto('pascal-tuta-spaziale.jpg')], cerca: async () => [], stock: async () => [], scarica, scegli: async (v) => v.map(() => [0]), controlla: punteggi({ 'pascal-tuta-spaziale.jpg': { pertinenza: 7, riconoscibile: 5 } }) });
  assert.ok(!t.slide[0].immagine, 'cover: bocciato');
  assert.ok(t.slide.slice(1).some((x) => x.fotoFile === 'pascal-tuta-spaziale.jpg'), 'interna: accettato');
});

test('foto bocciata → candidato successivo (scelta del modello, alternative, poi gli altri) prima di arrendersi', async () => {
  const s = { tema: TEMA, slide: [{ layout: 'copertina', titolo: 'T', cerca: 'x' }, { layout: 'chiusura', titolo: 'V' }] };
  const ordine = [];
  const cands = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'].map((n) => foto(n));
  const n = await aggiungiImmagini(s, {
    articolo: cands, cerca: async () => [], stock: async () => [], scarica, scegli: async (voci) => voci.map(() => [2, 0]),
    controlla: async (img, _o, ctx) => { const nome = Buffer.from(img.split(',')[1], 'base64').toString(); ordine.push(`${ctx.copertina ? 'cop' : 'int'}:${nome}`); return nome === 'd.jpg' || (nome === 'b.jpg' && !ctx.copertina) ? { ok: true, motivo: '', punteggio: null } : { ok: false, motivo: 'fuori tema (prova)', punteggio: null }; },
  });
  assert.deepEqual(ordine.slice(0, 4), ['cop:c.jpg', 'cop:a.jpg', 'cop:b.jpg', 'cop:d.jpg'], 'prima la scelta del modello, poi l\'alternativa, poi gli altri in ordine');
  assert.equal(s.slide[0].fotoFile, 'd.jpg');
  assert.ok(n >= 1);
});

test('mai il nero senza provare: foto dell\'articolo tutte scartate → ricerca mirata per la slide', async () => {
  const s = scaletta();
  const query = [];
  const rapporto = [];
  const articolo = [foto('wordmark-testata.jpg'), foto('banner-rt.jpg')]; // passano i metadati, il controllo visivo le boccia
  await aggiungiImmagini(s, {
    articolo, rapporto,
    cerca: async (q) => { query.push(q); return [foto(`commons-${q.replace(/\s+/g, '-')}.jpg`, { fonte: 'Commons' })]; },
    stock: async () => [], scarica, scegli: async (voci) => voci.map(() => [0]),
    controlla: async (img, _o, ctx) => { const nome = Buffer.from(img.split(',')[1], 'base64').toString(); return /wordmark|banner/.test(nome) ? { ok: false, motivo: 'banner o intestazione di testata', punteggio: null } : esitoControlloFoto({ pertinenza: 8, riconoscibile: 8 }, { soglia: ctx.soglia }); },
  });
  assert.ok(s.slide[0].immagine, 'la copertina ha la sua foto');
  assert.ok(rapporto.some((r) => r.origine === 'mirata' && r.scelta), 'foto arrivate dalla ricerca mirata');
  assert.ok(query.includes('Avengers Doomsday'), 'la ricerca mirata della copertina parte dal soggetto del tema');
  assert.ok(!rapporto.some((r) => r.scelta && /wordmark|banner/.test(r.file)));
});

test('nessuna quota: una foto debole (4/3) non entra mai: meglio la pagina pulita', async () => {
  const s = scaletta();
  const rapporto = [];
  let k = 0;
  await aggiungiImmagini(s, {
    articolo: [foto('sola-buona.jpg')], rapporto,
    cerca: async (q) => [foto(`c${++k}-${q.replace(/\s+/g, '-')}.jpg`, { fonte: 'Commons' })], stock: async () => [], scarica, scegli: async (voci) => voci.map(() => [0]),
    controlla: punteggi({}, { pertinenza: 4, riconoscibile: 3 }), // la soglia della quota era 4/3: ora è quella delle pagine normali (6/5)
  });
  assert.equal(s.slide.slice(1).filter((x) => x.immagine).length, 0);
  assert.ok(!rapporto.some((r) => r.scelta && r.layout !== 'copertina'));
});

test('senza candidati validi non si forza nulla (e non si rompe): resta la grafica', async () => {
  const s = scaletta();
  const n = await aggiungiImmagini(s, { cerca: async () => [], stock: async () => [], scarica, scegli: async () => [], controlla: async () => ({ ok: true, motivo: '', punteggio: null }) });
  assert.equal(n, 0);
  assert.ok(s.slide.every((x) => !x.immagine));
  // sorgenti che falliscono: stesso esito, nessuna eccezione
  const t = scaletta();
  assert.equal(await aggiungiImmagini(t, { cerca: async () => { throw new Error('rete'); }, stock: async () => { throw new Error('rete'); }, scarica: async () => null, scegli: async () => { throw new Error('gemini'); } }), 0);
});

const nomeDa = (img) => Buffer.from(String(img).split(',')[1], 'base64').toString();
const contaChiamate = (esito = () => ({ pertinenza: 9, riconoscibile: 9 })) => {
  const chiamate = [];
  const valuta = async (imgs, _o, ctx) => { chiamate.push({ nomi: imgs.map(nomeDa), ctx }); return imgs.map((i) => esitoControlloFoto({ ...esito(nomeDa(i), ctx) }, { soglia: ctx.soglia, copertina: ctx.copertina })); };
  return { chiamate, valuta };
};

test('batch: una richiesta per gruppo di al massimo 6 immagini, con tetto di richieste per fase', async () => {
  const s = scaletta();
  const { chiamate, valuta } = contaChiamate(() => ({ pertinenza: 1, riconoscibile: 1 }));
  let k = 0;
  const riepilogo = {};
  await aggiungiImmagini(s, {
    articolo: Array.from({ length: 12 }, (_, i) => foto(`art${i}.jpg`)),
    cerca: async () => Array.from({ length: 6 }, () => foto(`n${++k}.jpg`, { fonte: 'Commons' })), stock: async () => [], scarica, scegli: async (v) => v.map(() => []), valuta, riepilogo, ritaglia: null,
  });
  assert.ok(chiamate.every((c) => c.nomi.length <= MAX_IMMAGINI_CHIAMATA && c.nomi.length >= 1), 'mai più di 6 immagini per richiesta');
  assert.ok(chiamate.some((c) => c.nomi.length === MAX_IMMAGINI_CHIAMATA), 'si raggruppa davvero');
  assert.ok(chiamate.length <= BUDGET_CHIAMATE.candidati + BUDGET_CHIAMATE.mirata, `${chiamate.length} richieste`);
  assert.equal(riepilogo.chiamate, chiamate.length);
  assert.equal(riepilogo.immagini, chiamate.reduce((t, c) => t + c.nomi.length, 0));
  // per slide e per fase al massimo MAX_CHIAMATE_VOCE richieste: la copertina nella fase candidati ne fa 2
  assert.ok(MAX_CHIAMATE_VOCE === 2);
  assert.ok(chiamate.length >= 5, 'ma si prova davvero');
});

test('batch: la risposta del modello → un esito per immagine; voce mancante o illeggibile non scarta', () => {
  const j = { immagini: [{ n: 1, logo: true }, { n: 3, pertinenza: 9, riconoscibile: 8, scena: true }] };
  const e = esitiDaBatch(j, 3, { soglia: SOGLIE_FOTO.interna });
  assert.equal(e.length, 3);
  assert.equal(e[0].ok, false); assert.equal(e[0].intrinseco, true);
  assert.equal(e[1].ok, true); assert.equal(e[1].senzaControllo, true, 'la 2 manca: passa, non si memorizza nulla');
  assert.deepEqual(e[2].punteggio, { pertinenza: 9, riconoscibile: 8 });
  assert.ok(esitiDaBatch(null, 2).every((x) => x.ok && x.senzaControllo));
  assert.ok(esitiDaBatch({ immagini: [{ logo: true }, { banner: true }] }, 2).every((x) => !x.ok), 'senza «n» ma con tante voci quante le immagini: per ordine');
  const pb = promptControlloFoto({ tema: TEMA, slide: { layout: 'dato', titolo: 'x' }, n: 4 });
  assert.match(pb, /le 4 immagini/);
  assert.match(pb, /UNA voce per immagine/);
});

test('cache verdetti: una foto scartata per logo/banner non si ricontrolla sulle slide successive', async () => {
  const s = scaletta();
  const { chiamate, valuta } = contaChiamate((nome) => (/^zz/.test(nome) ? { logo: true } : { pertinenza: 9, riconoscibile: 9 }));
  const riepilogo = {};
  await aggiungiImmagini(s, {
    articolo: [foto('zz-uno.jpg'), foto('zz-due.jpg'), foto('scena-1.jpg'), foto('scena-2.jpg'), foto('scena-3.jpg'), foto('scena-4.jpg'), foto('scena-5.jpg')],
    cerca: async () => [], stock: async () => [], scarica, scegli: async (v) => v.map(() => []), valuta, riepilogo, ritaglia: null,
  });
  const viste = chiamate.flatMap((c) => c.nomi);
  assert.equal(viste.filter((n) => n === 'zz-uno.jpg').length, 1, 'il logo è stato mandato a Gemini una volta sola');
  assert.equal(viste.filter((n) => n === 'zz-due.jpg').length, 1);
  assert.ok(riepilogo.dallaCache >= 1, 'le richieste evitate sono contate');
  assert.ok(s.slide.slice(1).some((x) => x.immagine));
});

test('ordine: prima i candidati della slide (e le foto di Denis), poi quelli dell\'articolo', async () => {
  const s = { tema: 'film da vedere', slide: [{ layout: 'copertina', titolo: 'Un film', cerca: 'cinema seats' }, { layout: 'chiusura', titolo: 'V' }] };
  const { chiamate, valuta } = contaChiamate(() => ({ pertinenza: 1, riconoscibile: 1 }));
  await aggiungiImmagini(s, {
    articolo: [foto('art-a.jpg'), foto('art-b.jpg')],
    cerca: async () => [foto('commons-x.jpg', { fonte: 'Commons' })], stock: async () => [foto('stock-y.jpg', { fonte: 'Pexels' })],
    tmdb: async () => [foto('tmdb-z.jpg', { fonte: 'TMDB' })], scarica, scegli: async (v) => v.map(() => []), valuta, ritaglia: null,
  });
  const primo = chiamate[0].nomi;
  assert.deepEqual(primo.slice(0, 3), ['tmdb-z.jpg', 'commons-x.jpg', 'stock-y.jpg'], 'TMDB, Commons, stock');
  assert.ok(primo.indexOf('art-a.jpg') > primo.indexOf('stock-y.jpg'), 'l\'articolo dopo');
  // una foto manuale in «Editoriale foto» viene prima, ma passa gli stessi controlli (Denis, 24/12)
  const t = { tema: 'T', slide: [{ layout: 'copertina', titolo: 'C' }, { layout: 'chiusura', titolo: 'V' }] };
  const c2 = contaChiamate();
  await aggiungiImmagini(t, { galleria: { storico: {}, oggi: '2026-12-24', prendi: () => 'data:image/jpeg;base64,AAA', foto: [{ url: 'galleria:m', chiave: 'm', percorso: 'mia.jpg', titolo: 'mia.jpg', fonte: 'Foto tua' }] }, cerca: async () => [], stock: async () => [], scarica, scegli: async () => [], valuta: c2.valuta, ritaglia: null });
  assert.equal(t.slide[0].fotoFile, 'mia.jpg');
  assert.equal(c2.chiamate.length ?? 1, 1, 'l\'ha guardata Gemini');
});

test('stato.json: le query di ricerca effettivamente usate, per slide e fase, con quanti risultati', async () => {
  const s = scaletta();
  const ricerche = [];
  await aggiungiImmagini(s, {
    articolo: [], cerca: async (q) => [foto(`c-${q}.jpg`, { fonte: 'Commons' })], stock: async () => [foto('s.jpg', { fonte: 'Pexels' })], tmdb: async () => [], scarica,
    scegli: async (v) => v.map(() => []), valuta: contaChiamate(() => ({ pertinenza: 1, riconoscibile: 1 })).valuta, ricerche, ritaglia: null,
  });
  assert.ok(ricerche.length > 0);
  assert.ok(ricerche.every((r) => Number.isInteger(r.slide) && ['candidati', 'mirata'].includes(r.fase) && r.fonte && typeof r.query === 'string' && Number.isInteger(r.risultati)));
  assert.ok(ricerche.some((r) => r.fase === 'candidati' && r.fonte === 'Commons' && r.slide === 1 && r.query === 'Avengers Doomsday cast'));
  assert.ok(ricerche.some((r) => r.fase === 'mirata' && r.fonte === 'Commons'), 'anche le query della ricerca mirata');
  assert.ok(ricerche.some((r) => r.fonte === 'TMDB'), 'e TMDB, quando è attivo');
});

// ───────── TMDB (mockato) ─────────
const risposteTmdb = (chiamate) => async (url, init = {}) => {
  const u = new URL(url);
  chiamate.push({ percorso: u.pathname, params: Object.fromEntries(u.searchParams), auth: init.headers?.authorization });
  const j = (o) => ({ ok: true, json: async () => o });
  if (u.pathname.endsWith('/search/multi')) return j({ results: [{ media_type: 'person', id: 9 }, { media_type: 'movie', id: 1, title: 'Avengers: Endgame', release_date: '2019-04-24' }, { media_type: 'tv', id: 2, name: 'Loki', first_air_date: '2021-06-09' }, { media_type: 'movie', id: 3, title: 'Terzo' }] });
  if (u.pathname.endsWith('/movie/1/images')) return j({ backdrops: [
    { file_path: '/a.jpg', iso_639_1: null, width: 3840, height: 2160, vote_average: 5.1 },
    { file_path: '/titolo-it.jpg', iso_639_1: 'it', width: 3840, height: 2160, vote_average: 9 },
    { file_path: '/piccola.jpg', iso_639_1: null, width: 800, height: 450, vote_average: 9 },
    { file_path: '/b.jpg', iso_639_1: null, width: 1920, height: 1080, vote_average: 7.2 },
  ] });
  if (u.pathname.endsWith('/tv/2/images')) return j({ backdrops: [{ file_path: '/l.jpg', iso_639_1: null, width: 1920, height: 1080, vote_average: 6 }] });
  return { ok: false, json: async () => null };
};

test('TMDB: solo backdrop senza testo e larghi, credito «opera · TMDB», le opere dei primi due risultati film/serie', async () => {
  const chiamate = [];
  const r = await cercaTmdb('Avengers Endgame', risposteTmdb(chiamate), 'chiave-v3');
  assert.deepEqual(r.map((x) => x.url), ['https://image.tmdb.org/t/p/w1280/b.jpg', 'https://image.tmdb.org/t/p/w1280/a.jpg', 'https://image.tmdb.org/t/p/w1280/l.jpg'], 'più votate prima, niente lingua, niente piccole, niente person né terzo risultato');
  assert.equal(r[0].credito, 'Avengers: Endgame · TMDB');
  assert.equal(r[0].fonte, 'TMDB');
  assert.equal(r[2].credito, 'Loki · TMDB');
  assert.ok(chiamate.every((c) => c.params.api_key === 'chiave-v3' && !c.auth), 'chiave v3 nell\'indirizzo');
  assert.ok(chiamate.some((c) => c.percorso.endsWith('/images') && c.params.include_image_language === 'null'));
  // token v4 (JWT): intestazione Bearer, mai nell'indirizzo
  const c2 = [];
  await cercaTmdb('Loki', risposteTmdb(c2), 'eyJhbGciOi.payload.firma');
  assert.ok(c2.length > 0 && c2.every((c) => c.auth === 'Bearer eyJhbGciOi.payload.firma' && !c.params.api_key));
  assert.equal(eTokenBearer('eyJx'), true);
  assert.equal(eTokenBearer('abc123'), false);
});

test('TMDB: senza chiave o con errori restituisce [] senza chiamare né lanciare', async () => {
  let n = 0;
  const f = async () => { n++; throw new Error('rete'); };
  assert.deepEqual(await cercaTmdb('Loki', f, ''), []);
  assert.deepEqual(await cercaTmdb('Loki', f, undefined), []);
  assert.equal(n, 0);
  assert.deepEqual(await cercaTmdb('Loki', f, 'k'), []);
  assert.deepEqual(await cercaTmdb('   ', f, 'k'), []);
});

test('TMDB nella pipeline: attivo solo per i temi di cinema/TV; per l\'iPhone non si chiama mai', async () => {
  const cinema = scaletta();
  assert.equal(eTemaCinema(cinema), true);
  assert.ok(['VisionQuest', 'Endgame'].every((q) => queryOpere(cinema.slide[2], TEMA).includes(q)), 'le opere delle voci dell\'elenco, una per query');
  const chiamate = [];
  const tmdb = async (q) => { chiamate.push(q); return [foto(`still-${q}.jpg`, { fonte: 'TMDB', credito: `${q} · TMDB` })]; };
  const riepilogo = {};
  await aggiungiImmagini(cinema, { articolo: [], cerca: async () => [], stock: async () => [], tmdb, scarica, scegli: async (v) => v.map(() => []), valuta: contaChiamate().valuta, riepilogo, ritaglia: null });
  assert.ok(chiamate.length > 0 && riepilogo.tmdb === true);
  assert.equal(new Set(chiamate).size, chiamate.length, 'la stessa opera si cerca una volta sola');
  assert.ok(cinema.slide.some((x) => x.fotoFonte === 'TMDB' && /· TMDB$/.test(x.credito)), 'foto di scena TMDB in pagina, con il suo credito');
  const iphone = { tema: 'iPhone 17 autonomia batteria', slide: [{ layout: 'copertina', titolo: 'Batteria', cerca: 'iphone batteria' }, { layout: 'dato', numero: '3', titolo: 'giorni', testo: 'Dura **3 giorni**.', cerca: 'iphone' }, { layout: 'chiusura', titolo: 'V' }] };
  assert.equal(eTemaCinema(iphone), false);
  const c2 = [];
  const r2 = {};
  await aggiungiImmagini(iphone, { articolo: [], cerca: async () => [], stock: async () => [], tmdb: async (q) => { c2.push(q); return []; }, scarica, scegli: async () => [], valuta: contaChiamate().valuta, riepilogo: r2, ritaglia: null });
  assert.deepEqual(c2, [], 'fuori dal cinema TMDB non si interroga');
  assert.equal(r2.tmdb, false);
});

// ───────── copertina: ciò che si vede davvero ─────────
test('copertina: Gemini riceve il ritaglio vero, non la foto intera; le pagine interne la foto intera', async () => {
  const s = scaletta();
  const viste = [];
  const ritaglia = (img) => `${img}#ritaglio`;
  const valuta = async (imgs, _o, ctx) => { viste.push({ cop: ctx.copertina, ritagliate: ctx.ritagliate, imgs }); return imgs.map(() => esitoControlloFoto({ pertinenza: 9, riconoscibile: 9 }, { soglia: ctx.soglia, copertina: ctx.copertina })); };
  await aggiungiImmagini(s, { articolo: [foto('scena.jpg'), foto('altra.jpg')], cerca: async () => [], stock: async () => [], scarica, scegli: async (v) => v.map(() => []), valuta, ritaglia });
  const cop = viste.find((v) => v.cop);
  assert.equal(cop.ritagliate, true);
  assert.ok(cop.imgs.every((i) => i.endsWith('#ritaglio')), 'la copertina è giudicata sul ritaglio');
  assert.ok(viste.filter((v) => !v.cop).every((v) => v.ritagliate === false && v.imgs.every((i) => !i.includes('#ritaglio'))));
  assert.match(promptControlloFoto({ tema: TEMA, slide: { layout: 'copertina', titolo: 'T' }, copertina: true, ritagliate: true, n: 2 }), /GIÀ il ritaglio orizzontale \(circa 7:5\)/);
  assert.match(promptControlloFoto({ tema: TEMA, slide: { layout: 'copertina', titolo: 'T' }, copertina: true, ritagliate: false }), /solo la fascia centrale/);
});

test('copertina: collage orizzontale scartato; tra due valide vince la scena d\'insieme, non il primo piano isolato', async () => {
  assert.equal(esitoControlloFoto({ collage: true, pertinenza: 9, riconoscibile: 9 }, { soglia: SOGLIE_FOTO.copertina, copertina: true }).ok, false);
  assert.match(esitoControlloFoto({ collage: true, pertinenza: 9, riconoscibile: 9 }, { soglia: SOGLIE_FOTO.copertina, copertina: true }).motivo, /collage/);
  assert.equal(esitoControlloFoto({ collage: true, pertinenza: 9, riconoscibile: 9 }, { soglia: SOGLIE_FOTO.interna }).ok, true, 'in una pagina interna un collage non si taglia ai lati');
  const primo = esitoControlloFoto({ primoPiano: true, pertinenza: 9, riconoscibile: 9 }, { soglia: SOGLIE_FOTO.copertina, copertina: true });
  const insieme = esitoControlloFoto({ scena: true, pertinenza: 8, riconoscibile: 8 }, { soglia: SOGLIE_FOTO.copertina, copertina: true });
  assert.ok(primo.ok && insieme.ok);
  assert.ok(punteggioDiScelta(insieme, { copertina: true }) > punteggioDiScelta(primo, { copertina: true }));
  assert.ok(punteggioDiScelta(primo, { copertina: false }) > punteggioDiScelta(insieme, { copertina: false }), 'solo in copertina il primo piano perde punti');
  // nella pipeline: il collage e il primo piano passano per due richieste e vince la scena d'insieme
  const s = scaletta();
  const rapporto = [];
  await aggiungiImmagini(s, {
    articolo: [foto('collage-3-personaggi.jpg'), foto('primo-piano.jpg'), foto('scena-corale.jpg')], rapporto, cerca: async () => [], stock: async () => [], scarica, scegli: async (v) => v.map(() => [0]), ritaglia: null,
    valuta: async (imgs, _o, ctx) => imgs.map((i) => { const n = nomeDa(i); return esitoControlloFoto(n.startsWith('collage') ? { collage: true, pertinenza: 9, riconoscibile: 9 } : n.startsWith('primo') ? { primoPiano: true, pertinenza: 9, riconoscibile: 9 } : { scena: true, pertinenza: 8, riconoscibile: 8 }, { soglia: ctx.soglia, copertina: ctx.copertina }); }),
  });
  assert.equal(s.slide[0].fotoFile, 'scena-corale.jpg');
  assert.match(rapporto.find((r) => r.slide === 1 && r.file === 'collage-3-personaggi.jpg').motivo, /collage/);
  assert.match(rapporto.find((r) => r.slide === 1 && r.file === 'primo-piano.jpg').motivo, /meno adatta/);
});

test('ritaglio 4:5 vero (ffmpeg): un collage orizzontale a 3 blocchi lascia solo quello centrale', (t) => {
  const fs = require_fs();
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { t.skip('niente ffmpeg qui'); return; }
  const dir = fs.mkdtempSync('/tmp/cop43-');
  try {
    // 3 blocchi di colore 640×720 affiancati: rosso | verde | blu (1920×720, orizzontale)
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=640x720', '-f', 'lavfi', '-i', 'color=c=green:s=640x720', '-f', 'lavfi', '-i', 'color=c=blue:s=640x720', '-filter_complex', '[0][1][2]hstack=inputs=3', '-frames:v', '1', `${dir}/in.png`]);
    const uri = `data:image/png;base64,${fs.readFileSync(`${dir}/in.png`).toString('base64')}`;
    const out = ritagliaCentrale(uri);
    assert.ok(out && out.startsWith('data:image/jpeg;base64,'));
    fs.writeFileSync(`${dir}/out.jpg`, Buffer.from(out.split(',')[1], 'base64'));
    const dim = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', `${dir}/out.jpg`]).toString().trim();
    assert.equal(dim, '576,720', '4:5 di 720 di altezza');
    const px = (x) => execFileSync('ffmpeg', ['-v', 'error', '-i', `${dir}/out.jpg`, '-vf', `crop=1:1:${x}:360,format=rgb24`, '-f', 'rawvideo', '-'], { encoding: 'buffer' });
    const centro = px(288), sinistra = px(2), destra = px(573);
    assert.ok(centro[1] > 100 && centro[0] < 60 && centro[2] < 60, 'al centro il verde');
    assert.ok(sinistra[1] > 100 && sinistra[0] < 60 && destra[1] > 100 && destra[2] < 60, 'i bordi sono ancora il blocco centrale: rosso e blu sono andati persi');
    assert.equal(ritaglioNullo(), true);
    assert.match(FILTRO_4_5, /crop=/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
function require_fs() { return globalThis.process.getBuiltinModule('node:fs'); }
function ritaglioNullo() { return ritagliaCentrale('non-un-data-uri') === null && ritagliaCentrale('data:image/png;base64,AAAA') === null; }

// ───────── eyebrow e credito lungo (03/06) ─────────
test('credito TMDB: il nome dell\'opera oltre 30 caratteri si accorcia prima di « · TMDB»', async () => {
  assert.equal(nomeCorto('Loki'), 'Loki');
  const lungo = nomeCorto('Doctor Strange in the Multiverse of Madness');
  assert.ok(lungo.length <= 31 && lungo.endsWith('…') && lungo.startsWith('Doctor Strange in the'), lungo);
  const r = await cercaTmdb('x', async (url) => {
    const u = new URL(url);
    const j = (o) => ({ ok: true, json: async () => o });
    if (u.pathname.endsWith('/search/multi')) return j({ results: [{ media_type: 'movie', id: 1, title: 'Doctor Strange in the Multiverse of Madness' }] });
    return j({ backdrops: [{ file_path: '/a.jpg', iso_639_1: null, width: 1920, height: 1080, vote_average: 5 }] });
  }, 'k');
  assert.match(r[0].credito, /^Doctor Strange in the.*… · TMDB$/);
});

// ───────── bande panoramiche (02/06, 05/06) ─────────
test('banda panoramica: solo scena; prima i più orizzontali, i verticali in fondo', () => {
  assert.equal(eBandaPanoramica({ layout: 'dato' }), false);
  assert.equal(eBandaPanoramica({ layout: 'chiusura' }), false);
  assert.equal(eBandaPanoramica({ layout: 'scena' }), true);
  assert.equal(eBandaPanoramica({ layout: 'copertina' }), false);
  assert.equal(eVerticale({ w: 800, h: 1200 }), true);
  assert.equal(eVerticale({ w: 1920, h: 1080 }), false);
  assert.equal(eVerticale({}), false, 'misure ignote: non si scarta');
  const lista = [{ url: 'a', w: 3000, h: 4000 }, { url: 'b', w: 1200, h: 1000 }, { url: 'c', w: 1920, h: 1080 }, { url: 'd' }, { url: 'e', w: 2400, h: 1200 }];
  assert.deepEqual(ordinaPanoramici(lista).map((c) => c.url), ['c', 'e', 'd', 'b', 'a'], 'la verticale si prova per ultima: se il volto ci sta lo dicono le misure');
});

test('banda panoramica: ritratto verticale di Commons in fondo, TMDB 16:9 provato per primo anche se il modello sceglie Commons', async () => {
  const s = { tema: TEMA, slide: [{ layout: 'copertina', titolo: 'Avengers', cerca: 'Avengers' }, { layout: 'scena', titolo: 'Fantastic Four', testo: 'Con **Pedro Pascal**.', cerca: 'Pedro Pascal' }, { layout: 'chiusura', titolo: 'V' }] };
  const { chiamate, valuta } = contaChiamate();
  await aggiungiImmagini(s, {
    articolo: [], tmdb: async (q) => [foto(`tmdb-${q}.jpg`, { fonte: 'TMDB', w: 1920, h: 1080, credito: `${q} · TMDB` })], stock: async () => [],
    cerca: async (q) => [foto(`ritratto-${q}.jpg`, { fonte: 'Commons', w: 2000, h: 3000 }), foto(`orizzontale-${q}.jpg`, { fonte: 'Commons', w: 3000, h: 1800 })],
    scarica, scegli: async (v) => v.map((x) => [x.candidati.findIndex((c) => /^ritratto/.test(c.titolo))]), valuta, ritaglia: null,
  });
  const perBanda = chiamate.filter((c) => !c.ctx.copertina);
  assert.ok(perBanda.length > 0);
  assert.ok(perBanda[0].nomi[0].startsWith('tmdb-'), 'prima i backdrop TMDB');
  assert.ok(s.slide[1].fotoFonte === 'TMDB' && /· TMDB$/.test(s.slide[1].credito));
  assert.ok(chiamate.some((c) => c.ctx.copertina && c.nomi.some((n) => /^ritratto/.test(n))), 'in copertina il ritratto verticale non è escluso per orientamento');
  assert.equal(chiamate.filter((c) => c.ctx.panoramica).every((c) => !c.ctx.copertina), true);
});

test('banda panoramica: il primo piano stretto perde punti contro una scena d\'insieme; il prompt lo chiede', async () => {
  const primo = esitoControlloFoto({ primoPiano: true, pertinenza: 9, riconoscibile: 9 }, { soglia: SOGLIE_FOTO.interna });
  const scena = esitoControlloFoto({ scena: true, pertinenza: 8, riconoscibile: 8 }, { soglia: SOGLIE_FOTO.interna });
  assert.ok(punteggioDiScelta(scena, { panoramica: true }) > punteggioDiScelta(primo, { panoramica: true }));
  assert.ok(punteggioDiScelta(primo) > punteggioDiScelta(scena), 'nelle altre pagine il primo piano non si penalizza');
  assert.match(promptControlloFoto({ tema: TEMA, slide: { layout: 'dato', titolo: 'x' }, panoramica: true }), /BANDA PANORAMICA/);
  assert.doesNotMatch(promptControlloFoto({ tema: TEMA, slide: { layout: 'dato', titolo: 'x' } }), /BANDA PANORAMICA/);
  const s = scaletta();
  s.slide[1].layout = 'scena';
  await aggiungiImmagini(s, {
    articolo: [foto('primo-piano-stretto.jpg', { w: 1600, h: 900 }), foto('scena-ampia.jpg', { w: 1600, h: 900 }), foto('scena-ampia-2.jpg', { w: 1600, h: 900 })], cerca: async () => [], stock: async () => [], scarica, scegli: async (v) => v.map(() => [0]), ritaglia: null,
    valuta: async (imgs, _o, ctx) => imgs.map((i) => esitoControlloFoto(nomeDa(i).startsWith('primo') ? { primoPiano: true, pertinenza: 9, riconoscibile: 9 } : { scena: true, pertinenza: 8, riconoscibile: 8 }, { soglia: ctx.soglia, copertina: ctx.copertina })),
  });
  assert.match(s.slide[1].fotoFile, /^scena-ampia/, 'nella fascia della «scena» vince la scena d\'insieme, non il primo piano');
});

test('24/12 · Commons: un errore non è «0 risultati»: riprova, poi resta scritto; mai nomi propri negli archivi stock', async () => {
  const { cercaCommons, ATTESE_WIKI } = await import('./genera.mjs');
  const { conNomeProprio, nomiPropri } = await import('./ricerca-foto.mjs');
  const senzaAttese = globalThis.setTimeout; globalThis.setTimeout = (f) => senzaAttese(f, 0);
  try {
    let n = 0;
    const r = await cercaCommons('x', async () => (++n < 2 ? new Response('', { status: 503 }) : Response.json({ query: { pages: [{ title: 'File:A.svg', imageinfo: [{ mime: 'image/svg+xml' }] }] } })));
    assert.deepEqual([r.length, r.trovati], [0, 1], 'trovato da Commons, scartato dai nostri filtri');
    n = 0;
    await assert.rejects(cercaCommons('Elon Musk', async () => { n++; return new Response('', { status: 429 }); }), /HTTP 429/);
    assert.equal(n, ATTESE_WIKI.length + 1);
    assert.ok(ATTESE_WIKI.reduce((a, b) => a + b, 0) > 90_000, 'il sovraccarico della ricerca dura più di 47 s');
    await assert.rejects(cercaCommons('x', async () => Response.json({ error: { code: 'ratelimited' } })), /errore API ratelimited/);
    n = 0;
    await assert.rejects(cercaCommons('y', async () => { n++; return new Response('', { status: 429, headers: { 'retry-after': '100' } }); }), /HTTP 429/);
    assert.ok(n <= 3, 'finiti i 5 minuti di attesa non si riprova più');
  } finally { globalThis.setTimeout = senzaAttese; }
  const s = { tema: 'https://x.it/a', slide: [{ layout: 'copertina', titolo: 'Una prova per tutti quanti', cerca: 'padlock keyboard' }, { layout: 'scena', titolo: 'Il parere', testo: 'Il cofondatore Sam McCandlish spiega.', cerca: 'Sam McCandlish' }] };
  const propri = nomiPropri(s);
  assert.ok(conNomeProprio('mccandlish', propri)); assert.ok(conNomeProprio('Elon Musk', propri)); assert.equal(conNomeProprio('padlock keyboard', propri), '');
  const stock = [], ricerche = [];
  await aggiungiImmagini(s, { cerca: async () => { throw new Error('HTTP 429'); }, stock: async (q) => { stock.push(q); return []; }, tmdb: null, scarica: async () => null, scegli: async (v) => v.map(() => []), ricerche });
  assert.ok(stock.length && stock.every((q) => !/candlish/i.test(q)), stock.join());
  assert.ok(ricerche.some((r) => r.fonte === 'Commons' && r.risultati === null && r.errore === 'HTTP 429'));
  assert.ok(ricerche.some((r) => r.fonte === 'Stock' && /nome proprio/.test(r.saltata)));
  assert.equal(s.slide[1].layout, 'testo', '«scena» senza foto = pagina di testo');
});

test('pagine di testo: si cercano online e con una foto valida diventano «scena»; repo, `haFoto: false` e quote disegnate no (26/12)', async () => {
  const s = { tema: 'Il test di DeepMind', slide: [
    { layout: 'copertina', titolo: 'Gli agenti sbagliano', cerca: 'smartphone apps' },
    { layout: 'testo', titolo: 'Il test è di DeepMind', testo: 'Ha provato 12 modelli.', cerca: 'Google DeepMind headquarters London' },
    { layout: 'testo', titolo: 'Come si installa', testo: 'Parti da `obra/superpowers`.', cerca: 'terminal code' },
    { layout: 'testo', titolo: 'Nessuna foto', testo: 'Un concetto.', haFoto: false, cerca: 'ai brain' },
    { layout: 'testo', titolo: 'La sede è vuota', testo: 'Una frase.', cerca: 'empty office' },
    { layout: 'chiusura', titolo: 'Fine' }] };
  const chieste = [], contesti = [];
  await aggiungiImmagini(s, {
    cerca: async (q) => { chieste.push(q); return /DeepMind|empty/.test(q) ? [foto(`${q}.jpg`)] : []; }, stock: async () => [], tmdb: null, scarica, scegli: async (v) => v.map(() => [0]),
    controlla: async (img, o, ctx) => { contesti.push([ctx.slide.titolo, ctx.slide.layout, ctx.soglia]); return punteggi({ 'empty office.jpg': { pertinenza: 4, riconoscibile: 4 } }, { pertinenza: 8, riconoscibile: 7 })(img, o, ctx); },
  });
  assert.equal(s.slide[1].layout, 'scena'); assert.ok(s.slide[1].immagine && s.slide[1].credito);
  assert.deepEqual([2, 3, 4].map((i) => [s.slide[i].layout, Boolean(s.slide[i].immagine)]), [['testo', false], ['testo', false], ['testo', false]], 'foto debole = resta pagina di testo');
  assert.ok(!chieste.some((q) => /terminal|brain/.test(q)));
  assert.deepEqual(contesti.find(([t]) => t === 'Il test è di DeepMind').slice(1), ['scena', SOGLIE_FOTO.interna], 'stesse soglie delle altre pagine');
});

test('ricerca mirata: una query di sole cifre non parte; la sede dell\'azienda vale solo nelle pagine interne', () => {
  assert.deepEqual(queryMirate({ layout: 'dato', titolo: '', testo: 'Dal 49,2% al 32,9%.', cerca: '32,9% 49,2%' }, ''), []);
  const slide = { layout: 'scena', titolo: 'Il test di DeepMind' };
  assert.match(promptControlloFoto({ tema: 'AI', slide }), /ECCEZIONE per le pagine interne[\s\S]*la sua sede vera/);
  assert.doesNotMatch(promptControlloFoto({ tema: 'AI', slide: { ...slide, layout: 'copertina' }, copertina: true }), /ECCEZIONE/);
});

test('foto perse per sbaglio (26/12): insegna su un edificio, possessivo inglese, errore di scaricamento senza motivo', async () => {
  assert.match(promptControlloFoto({ tema: 'AI', slide: { titolo: 'X' }, copertina: true }), /"logo"[^\n]*edificio[^\n]*NON è un logo/);
  const c = nomiCompleti({ slide: [{ titolo: 'Il test', testo: 'Matt Holm lo riceve.' }] }, "Anthropic's Claude and OpenAI’s Codex");
  assert.deepEqual([...c.keys()], ['holm']);
  const righe = [], s = { tema: 'X', slide: [{ layout: 'copertina', titolo: 'T', cerca: 'x' }, { layout: 'chiusura', titolo: 'V' }] };
  await aggiungiImmagini(s, { articolo: [foto('a.jpg'), foto('b.jpg')], cerca: async () => [], stock: async () => [], tmdb: null, scegli: async (v) => v.map(() => []), scarica: async (u) => { throw new Error(u.endsWith('a.jpg') ? 'HTTP 403' : 'fallita https://segreto.it/?key=abc'); }, log: (r) => righe.push(r) });
  assert.ok(righe.some((r) => /foto non scaricate: \d+ \(HTTP 403 1, rete 1\)/.test(r)), righe.join('\n'));
  assert.ok(!righe.join().includes('segreto'), 'mai indirizzi nel log');
});

test('foto d\'archivio: al massimo 2, mai in copertina, solo dove manca una foto vera, mai con un marchio nella ricerca (26/12)', async () => {
  const pagina = (n, x = {}) => ({ layout: 'testo', titolo: `Pagina ${n}`, testo: 'Una frase.', ...x });
  const s = { tema: 'X', slide: [{ layout: 'copertina', titolo: 'T' }, { ...pagina(2), layout: 'chiusura' }, pagina(3, { cerca: 'Colosseum' }), pagina(4), pagina(5, { haFoto: false }), pagina(6), pagina(7)] };
  const chieste = [], viste = [], chiesti = [];
  await aggiungiImmagini(s, {
    cerca: async (q) => (q === 'Colosseum' ? [foto('colosseo.jpg')] : []), tmdb: null, scarica, scegli: async (v) => v.map(() => []),
    situazioni: async (voci) => { chiesti.push(...voci.map((v) => v.n)); return new Map([[2, ['closing scene']], [4, ['google phone']], [6, ['weak scene', 'dinner table']], [7, ['paper calendar']]]); },
    stock: async (q) => { chieste.push(q); return /scene|table|calendar|phone/.test(q) ? [foto(`${q}.jpg`, { fonte: 'Pixabay' })] : []; },
    controlla: async (img, o, ctx) => { viste.push([ctx.slide.titolo, ctx.archivio, ctx.soglia]); return punteggi({ 'weak scene.jpg': { pertinenza: 5, riconoscibile: 5 } }, { pertinenza: 7, riconoscibile: 6 })(img, o, ctx); },
  });
  assert.deepEqual(chiesti, [4, 6, 7, 2], 'solo le pagine interne rimaste senza foto, gli sfondi per ultimi');
  assert.deepEqual(s.slide.map((x) => x.fotoFile || null), [null, null, 'colosseo.jpg', null, null, 'dinner table.jpg', 'paper calendar.jpg'], 'la prima ricerca debole passa alla seconda');
  assert.ok(!chieste.some((q) => /google|closing/.test(q)), chieste.join());
  assert.deepEqual(viste.filter(([, a]) => a).map(([, a, g]) => [a, g === SOGLIE_FOTO.archivio]), [['weak scene', true], ['dinner table', true], ['paper calendar', true]]);
  const pa = promptControlloFoto({ slide: {}, archivio: 'milk shelf' }), pn = promptControlloFoto({ slide: {} });
  assert.match(pa, /«milk shelf»[\s\S]*"generica": true SOLO[^\n]*robot[^\n]*codice/); assert.doesNotMatch(pa, /sono SEMPRE "generica"/, 'una regola sola: due in contrasto facevano scartare una foto da 8/7');
  assert.match(pn, /sono SEMPRE "generica"[\s\S]*ECCEZIONE per le pagine interne/); for (const p of [pa, pn]) for (const c of ['generica', 'soggetto', 'contesto', 'pertinenza']) assert.equal(p.split(`- "${c}":`).length, 2, c);
});

test('scena d\'archivio: la parola di partenza dev\'essere scritta nella pagina o nell\'articolo', () => {
  const voci = [{ n: 2, slide: { titolo: 'Manca un dato', testo: "L'orario di una **cena**." } }, { n: 3, slide: { titolo: 'Un terzo' } }, { n: 4, slide: { titolo: 'La media' } }, { n: 5, slide: { titolo: 'Fine' } }];
  const j = { pagine: [{ slide: 2, parola: 'cena', ricerche: ['restaurant table', 'restaurant table', 'dinner', 'food', 'x'] }, { slide: 3, parola: 'caffè', ricerche: ['coffee cup'] }, { slide: '4', parola: 'Calendar', ricerche: ['paper calendar', '32%'] }, { slide: 5, parola: '', ricerche: ['desk'] }] };
  assert.deepEqual([...situazioniValide(j, voci, 'It checks the calendar event.')], [[2, ['restaurant table', 'dinner', 'food']], [4, ['paper calendar']]]);
  assert.equal(situazioniValide(null, voci).size, 0);
  assert.match(PROMPT_SITUAZIONI(voci, { tema: 'T', fonte: 'Testo.' }), /PAGINA 2: Manca un dato\. L'orario di una cena\./);
});
