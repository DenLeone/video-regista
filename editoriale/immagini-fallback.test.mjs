// 🖼 Pipeline immagini (12/12, dal giro reale MCU): candidato successivo e ricerca mirata prima del nero, quota minima, pertinenza della copertina,
// punteggiatura dopo l'evidenziato. Tutto con sorgenti e controllo visivo finti: nessuna rete, nessun Gemini.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SOGLIE_FOTO, esitoControlloFoto, promptControlloFoto } from './filtro-foto.mjs';
import { MAX_CONTROLLI_TOT, QUOTA_INTERNE, interneConFoto, ordineDiProva, pagineInterne, queryMirate, quotaNecessaria } from './ricerca-foto.mjs';
import { PROMPT_FOTO, aggiungiImmagini } from './genera.mjs';
import { htmlSlide, titoloHtml } from './render.mjs';
import { markdownHtml } from './tema.ts';

const TEMA = 'Avengers: Doomsday';
const scaletta = () => ({
  tema: TEMA,
  slide: [
    { layout: 'copertina', kicker: 'Prima del debutto', titolo: 'I film essenziali prima di Doomsday', cerca: 'Avengers Doomsday cast' },
    { layout: 'dato', numero: '7 anni', data: 'Dicembre 2026', titolo: 'dal salto temporale', testo: 'Sono passati **7 anni** da **Endgame**.', cerca: 'Avengers Endgame' },
    { layout: 'ritaglio', kicker: 'I titoli', titolo: 'La guida in quattro voci', elenco: ['Endgame · uno', 'VisionQuest · due', 'Il film · tre'], cerca: 'VisionQuest' },
    { layout: 'dato', numero: '3 mesi', titolo: 'per recuperare', testo: 'Tre mesi con **VisionQuest** e **Thunderbolts**.', cerca: 'Thunderbolts' },
    { layout: 'ritaglio', kicker: 'La regola', titolo: 'Un titolo per ruolo', testo: 'Uno che chiude, uno che prepara: **Russo** e **Marvel**.', cerca: '' },
    { layout: 'verdetto', titolo: 'Una scelta, non una maratona', domanda: 'Maratona o guida minima?' },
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

test('quota: le pagine interne escludono la copertina e le slide con «elenco»', () => {
  const s = scaletta();
  assert.deepEqual(pagineInterne(s).map((x) => x.i), [1, 3, 4, 5]);
  assert.equal(quotaNecessaria(s), QUOTA_INTERNE);
  assert.equal(QUOTA_INTERNE, 3);
  const poche = { slide: s.slide.slice(0, 3) };
  assert.equal(quotaNecessaria(poche), 1, 'mai più delle pagine che possono averla');
  s.slide[1].immagine = 'x';
  assert.equal(interneConFoto(s), 1);
});

test('soglie: la copertina è più severa; fuori tema e non riconoscibile hanno il loro motivo', () => {
  assert.ok(SOGLIE_FOTO.copertina.pertinenza >= 7 && SOGLIE_FOTO.copertina.riconoscibile >= 7);
  const pascal = { pertinenza: 6, riconoscibile: 5, scena: true };
  assert.equal(esitoControlloFoto(pascal, { soglia: SOGLIE_FOTO.copertina }).ok, false);
  assert.equal(esitoControlloFoto(pascal, { soglia: SOGLIE_FOTO.interna }).ok, true);
  assert.match(esitoControlloFoto({ pertinenza: 3, riconoscibile: 9 }, { soglia: SOGLIE_FOTO.interna }).motivo, /fuori tema \(pertinenza 3\/10, serve almeno 5\)/);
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
  await aggiungiImmagini(t, { articolo: [foto('pascal-tuta-spaziale.jpg')], cerca: async () => [], stock: async () => [], scarica, scegli: async (v) => v.map(() => [0]), controlla: punteggi({ 'pascal-tuta-spaziale.jpg': { pertinenza: 6, riconoscibile: 5 } }) });
  assert.ok(!t.slide[0].immagine, 'cover: bocciato');
  assert.ok(t.slide.slice(1).some((x) => x.fotoFile === 'pascal-tuta-spaziale.jpg'), 'interna: accettato');
});

test('foto bocciata → candidato successivo (scelta del modello, alternative, poi gli altri) prima di arrendersi', async () => {
  const s = { tema: TEMA, slide: [{ layout: 'copertina', titolo: 'T', cerca: 'x' }, { layout: 'verdetto', titolo: 'V' }] };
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
  assert.ok(interneConFoto(s) >= quotaNecessaria(s));
});

test('quota minima: oltre alla copertina almeno 3 pagine interne (non «elenco») con la foto, quando i candidati ci sono', async () => {
  const s = scaletta();
  const rapporto = [];
  // l'articolo ha una sola foto buona; il resto arriva solo dalle ricerche (ogni query dà una foto diversa)
  let k = 0;
  await aggiungiImmagini(s, {
    articolo: [foto('sola-buona.jpg')], rapporto,
    cerca: async (q) => [foto(`c${++k}-${q.replace(/\s+/g, '-')}.jpg`, { fonte: 'Commons' })], stock: async () => [], scarica, scegli: async (voci) => voci.map(() => [0]),
    controlla: punteggi({}, { pertinenza: 4, riconoscibile: 3 }), // appena sopra la soglia della quota, sotto quella delle pagine normali
  });
  assert.ok(interneConFoto(s) >= 3, `pagine interne con foto: ${interneConFoto(s)}`);
  assert.ok(rapporto.some((r) => r.fase === 'quota' && r.scelta), 'la quota ha messo almeno una foto');
  assert.ok(!s.slide[2].immagine, 'la slide con elenco non conta e non è forzata');
  const usate = s.slide.filter((x) => x.fotoFile).map((x) => x.fotoFile);
  assert.equal(new Set(usate).size, usate.length, 'mai la stessa foto due volte');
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

test('costo controllato: i controlli visivi hanno un tetto per slide e in totale', async () => {
  const s = scaletta();
  let controlli = 0;
  let k = 0;
  await aggiungiImmagini(s, {
    articolo: Array.from({ length: 12 }, (_, i) => foto(`art${i}.jpg`)),
    cerca: async () => Array.from({ length: 6 }, () => foto(`n${++k}.jpg`, { fonte: 'Commons' })), stock: async () => [], scarica, scegli: async (v) => v.map(() => []),
    controlla: async () => { controlli++; return { ok: false, motivo: 'fuori tema (prova)', punteggio: { pertinenza: 1, riconoscibile: 1 } }; },
  });
  assert.ok(controlli <= MAX_CONTROLLI_TOT, `${controlli} controlli`);
  assert.ok(controlli >= 5, 'ma si prova davvero');
});

// ───────── punteggiatura dopo l'evidenziato ─────────
test('punteggiatura: niente spazio prima della virgola dopo un evidenziato (classe pt)', () => {
  assert.equal(markdownHtml('Diretto da **Anthony e Joe Russo**, già autori di Endgame.'), 'Diretto da <strong class="pt">Anthony e Joe Russo</strong>, già autori di Endgame.');
  assert.equal(markdownHtml('Il **Colosseo.** Poi'), 'Il <strong class="pt">Colosseo</strong>. Poi');
  assert.equal(markdownHtml('un **dato** e basta'), 'un <strong>dato</strong> e basta', 'con uno spazio dopo il padding resta');
  assert.equal(titoloHtml('Una scelta, non una maratona', ['scelta']), 'Una <span class="oro pt">scelta</span>, non una maratona');
  assert.equal(titoloHtml('Una scelta non una maratona', ['scelta']), 'Una <span class="oro">scelta</span> non una maratona');
});

test('punteggiatura (browser): la virgola sta attaccata all\'evidenziato, non a un padding di distanza', async (t) => {
  const { apriBrowser } = await import('./render.mjs');
  let browser;
  try { browser = await apriBrowser(); } catch { t.skip('niente browser qui'); return; }
  try {
    const pagina = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
    await pagina.setContent(htmlSlide({ layout: 'ritaglio', kicker: 'Registi', titolo: 'Chi dirige', testo: 'Diretto da **Anthony e Joe Russo**, già autori di Endgame.' }, 2, 6), { waitUntil: 'load' });
    await pagina.waitForFunction(() => window.__pronto === true, null, { timeout: 30000 });
    const spazio = await pagina.evaluate(() => {
      const st = document.querySelector('.testo strong');
      const dopo = st.nextSibling; // «, già autori…»
      const r = document.createRange(); r.setStart(dopo, 0); r.setEnd(dopo, 1);
      return { classe: st.className, vuoto: r.getBoundingClientRect().left - st.getBoundingClientRect().right, padding: getComputedStyle(st).paddingRight };
    });
    assert.equal(spazio.classe, 'pt');
    assert.equal(spazio.padding, '0px');
    assert.ok(spazio.vuoto <= 1.5, `la virgola dista ${spazio.vuoto.toFixed(1)} px dall'evidenziato`);
  } finally { await browser.close(); }
});
