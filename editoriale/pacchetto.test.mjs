// 🎬 Il pacchetto del 24/12: copertina Three.js, copertina coi dati, archetipi, regole di viralità, didascalia rovesciata
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { ARCHETIPI, COLORI, LAYOUT_NEWS, NEWS, archetipoDi } from './design.ts';
import { angoloLibero, animaPagine, difettiMoto, difettiVideo, htmlAnimata, misuraMoto, misuraVideo, scena3d, zoomSicuro } from './anima.mjs';
import { apriBrowser, boxFoto, graficoPulito, htmlSlide, taglioFoto, taglioStimato, togliFoto } from './render.mjs';
import { carica, parolaUnita } from './pagina.mjs';
import { misuraContrasto } from './sfondi.mjs';
import { ELENCO_MARCHI, marchioDi, marchioInQuery } from './loghi.mjs';
import { voltoMaggiore } from './immagini.mjs';
import { conNomeIntero, nomiCompleti, queryMirate } from './ricerca-foto.mjs';
import { decidiTrattamento, statistiche } from './foto.mjs';
import { esitiDaBatch, esitoControlloFoto, promptControlloFoto, voltoEstraneo } from './filtro-foto.mjs';
import { PROMPT, aggiungiImmagini, captionRovesciata, cartellaProva, chiediScaletta, normalizzaScaletta, validaScaletta, valutaFoto } from './genera.mjs';
import { PROMPT_REVISORE, avvisiScrittura, chiaveSlide, titoliUguali, datiFuoriFonte, erroriRevisore, erroriScrittura, tipoRilievo } from './scrittura.mjs';

const GRAFICO = { unita: '%', nota: 'Giovani di 15–29 anni che non studiano e non lavorano, 2025', voci: [{ etichetta: 'Romania', valore: 19.4 }, { etichetta: 'Italia', valore: 13.3, forte: true }, { etichetta: 'Svezia', valore: 6.3 }] };
const dati = (x = {}) => normalizzaScaletta({
  slug: 'Neet', archetipo: 'dati', perche_fermarsi: 'Un giovane italiano su otto resta fermo, il doppio della Svezia.', promessa: 'Quanti giovani italiani non studiano e non lavorano rispetto agli altri Paesi.',
  slide: [{ layout: 'copertinaDati', titolo: 'In Italia i giovani fermi sono il doppio della Svezia', kicker: 'Via', testo: 'Via', evidenzia: ['Italia'], grafico: GRAFICO },
    { layout: 'testo', passo: 'chi sono', titolo: 'Restano fermi soprattutto al Sud', testo: 'Nelle regioni del Mezzogiorno la quota sale, al Nord scende.' },
    { layout: 'testo', passo: 'come cambia nel tempo', titolo: 'La distanza però si riduce', testo: 'Dieci anni fa il divario con la media europea era più largo.' },
    { layout: 'chiusura', titolo: 'La Romania sta peggio', testo: 'I giovani italiani restano sopra la media dei Paesi del nord.' }],
  tesi: 'Un giovane su otto non studia e non lavora.', fatti: 'La Svezia si ferma al 6,3%.', metodo: 'Eurostat, giovani di 15–29 anni, 2025.', fonte: 'Eurostat, 2026', hashtag: ['#neet', '#lavoro', '#eurostat', '#giovani'], ...x }, 'Giovani che non studiano e non lavorano');
const conBrowser = async (t, opz) => { try { return await apriBrowser(opz); } catch { t.skip('niente browser'); return null; } };

test('archetipi: tre tipi, da 4 a 14 pagine, ognuno col suo intervallo e la sua copertina', () => {
  assert.deepEqual(Object.entries(ARCHETIPI).map(([k, a]) => [k, a.min, a.max, a.copertina]), [['news', 4, 7, 'copertina'], ['dati', 4, 5, 'copertinaDati'], ['lista', 4, 14, 'copertina']]);
  assert.equal(archetipoDi('boh'), 'news');
  assert.ok(LAYOUT_NEWS.includes('copertinaDati'));
  assert.deepEqual(validaScaletta(dati()), []);
  assert.deepEqual(dati().slide.map((x) => x.fonte), [undefined, undefined, undefined, 'Eurostat, 2026'], 'la fonte sta solo sull\'ultima pagina');
  assert.equal(dati({ archetipo: 'news' }).archetipo, 'dati', 'un grafico in copertina è sempre «dati»');
  const lista = normalizzaScaletta({ archetipo: 'lista', slide: [{ layout: 'copertina', titolo: '12 diritti che il tuo capo non ti dice' }, ...Array.from({ length: 12 }, (_, i) => ({ layout: 'testo', passo: `diritto numero ${i}`, titolo: `Diritto ${i}`, testo: 'Tre parole vere.' })), { layout: 'chiusura', titolo: 'Fine', testo: 'Tre parole vere.' }] }, 'Diritti');
  const e = validaScaletta(lista).join('\n');
  assert.doesNotMatch(e, /a 14 slide|di fila|stesso "passo"/, '14 pagine uguali vanno bene solo in una lista');
  assert.match(validaScaletta({ ...lista, archetipo: 'news' }).join('\n'), /da 4 a 7 slide per un carosello «news», sono 14[\s\S]*di fila/);
});

test('copertinaDati: grafico obbligatorio e coi numeri della fonte; in copertina solo titolo e grafico', () => {
  const s = dati();
  assert.deepEqual([s.slide[0].kicker, s.slide[0].testo], [undefined, undefined]);
  assert.match(validaScaletta(dati({ slide: [{ layout: 'copertinaDati', titolo: 'Un titolo di sette parole proprio qui' }, s.slide.at(-1)] })).join(), /"grafico" mancante[\s\S]*usa l'archetipo "news"/);
  assert.equal(graficoPulito({ unita: '%', voci: [{ etichetta: 'A', valore: '1.234,5' }, { etichetta: 'B', valore: 'boh' }] }), null);
  assert.deepEqual(graficoPulito({ unita: '€', voci: [{ etichetta: 'A', valore: '1.234,5' }, { etichetta: 'B', valore: 900 }] }).voci.map((v) => [v.testo, v.forte]), [['1.234,5\u00a0€', true], ['900\u00a0€', false]]);
  assert.deepEqual(datiFuoriFonte(s, 'In 2025, young people aged 15-29: Romania 19.4%, Italy 13.3%, Sweden 6.3%'), []);
  assert.match(datiFuoriFonte(s, 'Romania 19.4%, Italy 13.3%').join(), /«Svezia» vale 6.3, ma nella fonte/);
  assert.match(validaScaletta(dati({ slide: [{ ...s.slide[0], titolo: 'parola '.repeat(20) }, s.slide.at(-1)] })).join(), /titolo di copertina di 20 parole \(massimo 19\)/);
});

test('copertinaDati: barre vere (stesso zero, in proporzione), una sola in Tiffany, titolo entro 88–110 px', { timeout: 60_000 }, async (t) => {
  const b = await conBrowser(t); if (!b) return;
  try {
    const p = await b.newPage({ viewport: { width: 1080, height: 1350 } });
    for (const titolo of [dati().slide[0].titolo, 'In Italia un giovane su otto tra i quindici e i ventinove anni non studia, non lavora e non si forma']) {
      const { problemi } = await carica(p, htmlSlide({ ...dati().slide[0], titolo }, 0, 2));
      assert.deepEqual(problemi, []);
      const m = await p.evaluate(() => ({ px: parseFloat(getComputedStyle(document.querySelector('.titolo')).fontSize), barre: [...document.querySelectorAll('.sbarra')].map((x) => ({ w: x.getBBox().width, x: x.getBoundingClientRect().left, c: x.getAttribute('fill') })) }));
      assert.ok(m.px >= 88 && m.px <= 110, `${m.px}`);
      assert.deepEqual(m.barre.map((x) => Math.round((x.w / m.barre[0].w) * 100)), [100, 69, 32]);
      assert.equal(new Set(m.barre.map((x) => x.x)).size, 1);
      assert.deepEqual(m.barre.filter((x) => x.c === COLORI.accento).length, 1);
      assert.ok((await misuraContrasto(p)).every((c) => c.contrasto >= c.minimo));
    }
  } finally { await b.close(); }
});

test('copertina: titolo di 4–9 parole che dice una tensione, mai un titolo di rubrica', () => {
  const s = (titolo, x = {}) => ({ slide: [{ layout: 'copertina', titolo }, { layout: 'testo', titolo: 'Altro', testo: 'Un fatto preciso.' }, { layout: 'chiusura', titolo: 'Fine', testo: 'Una frase vera.' }], ...x });
  for (const x of ['Novità su Claude Opus 5.6', 'Guida ai plugin', 'Tutto quello che c\'è da sapere', 'Come funziona il pretraining', 'Le novità di iOS 27']) assert.match(erroriScrittura(s(x)).join(), /titolo da rubrica/, x);
  for (const x of ['Claude Opus 5.6 non aiuta le AI rivali', 'La guida autonoma perde il primo processo']) assert.doesNotMatch(erroriScrittura(s(x)).join(), /rubrica/, x);
  assert.match(validaScaletta(s('Una due tre quattro cinque sei sette otto nove dieci')).join(), /titolo di copertina di 10 parole \(massimo 9\)/);
  assert.match(avvisiScrittura(s('Troppo corto')).join(), /consigliate almeno 4/, 'sotto le 4 parole è solo un avviso');
  assert.match(erroriScrittura(s('T', { perche_fermarsi: 'Perché è una notizia molto interessante per tutti' })).join(), /non ferma nessuno/);
  assert.doesNotMatch(erroriScrittura(s('T', { perche_fermarsi: 'Chi paga già l\'abbonamento perde una funzione che usava' })).join(), /perche_fermarsi/);
});

test('slide 2: niente contesto generico, niente coppia di parole della copertina', () => {
  const s = (testo, titolo = 'Chi decide davvero') => erroriScrittura({ slide: [{ titolo: 'Opus 5.6 non aiuta nel primo addestramento' }, { titolo, testo }, { titolo: 'Fine', testo: 'Una frase.' }] }).join('\n');
  assert.match(s('Negli ultimi anni le AI sono cresciute.'), /slide 2: contesto generico/);
  assert.match(s('Anthropic è un\'azienda che sviluppa modelli.'), /slide 2: contesto generico/);
  assert.doesNotMatch(s('Il blocco vale solo per chi parte da zero.'), /contesto/);
  assert.match(s('Vale solo per chi parte da zero.', 'Il primo addestramento parte da zero'), /slide 2: il titolo riusa «primo addestramento»/);
});

test('revisore: copertina che non ferma, slide 2 piatta e virgolettati; sui fatti non molla, sui giudizi non cambia idea', () => {
  const slide = [{ titolo: 'A' }, { titolo: 'B' }, { titolo: 'C' }];
  const j = { promessa_mantenuta: true, ferma: false, ferma_perche: 'annuncia e basta', slide2_piatta: 'ridice la copertina', virgolettati: [{ slide: 3, testo: 'mai detto' }] };
  assert.deepEqual(erroriRevisore(j, 3, { slide }).map(tipoRilievo).sort(), ['copertina che non ferma', 'slide 2 piatta', 'slide 3 virgolettato']);
  const lette = new Map(slide.map((x) => [chiaveSlide(x), new Set()])), ignorati = [];
  // già lette: la prima volta che escono valgono lo stesso (24/12: il rilievo sulla copertina era caduto in silenzio), poi no
  const visti = new Set(), riaperti = [];
  assert.equal(erroriRevisore(j, 3, { slide, lette, ignorati, visti, riaperti }).length, 3);
  assert.deepEqual([riaperti.length, ignorati.length], [2, 0]);
  assert.deepEqual(erroriRevisore(j, 3, { slide, lette, ignorati, visti }).map(tipoRilievo), ['slide 3 virgolettato']);
  assert.equal(ignorati.length, 2);
  const q = { slide: [{ titolo: 'T', testo: 'Musk dice: «Questa scelta è una follia totale».' }] };
  assert.match(datiFuoriFonte(q, 'Musk criticized the choice.').join(), /virgolettato inventato/);
  assert.deepEqual(datiFuoriFonte(q, 'Musk said: “This choice is total madness.”'), []);
});

test('didascalia rovesciata: tensione, fatti, metodo e fonte, al massimo 3 hashtag', () => {
  assert.equal(captionRovesciata(dati()), 'Un giovane su otto non studia e non lavora.\n\nLa Svezia si ferma al 6,3%.\n\nEurostat, giovani di 15–29 anni, 2025.\nFonte: Eurostat, 2026\n\n#neet #lavoro #eurostat');
  const p = PROMPT('Tema', '', [], '', 14, { oggi: '2026-12-24' });
  for (const re of [/PERCHÉ UNO SCONOSCIUTO/, /RIBALTAMENTO O SPECCHIO/, /"lista" \(da 4 a 14 slide\)/, /PRIMA RIGA/, /Mai un titolo di rubrica/]) assert.match(p, re);
  const d = PROMPT('Tema', '', [], '', 14, { archetipo: 'dati' });
  assert.match(d, /"archetipo": "dati", deciso da Denis/); assert.doesNotMatch(d, /"lista" \(da/);
  assert.notEqual(cartellaProva('2026-12-24', '0918', 'Claude'), cartellaProva('2026-12-24', '1102', 'Claude'), 'ogni prova ha la sua cartella');
});

test('foto di copertina: mai un volto che il titolo non nomina, mai AI; il motivo di ogni scarto resta scritto', async () => {
  const buona = { soggetto: true, contesto: true, pertinenza: 9, riconoscibile: 9 };
  assert.match(esitoControlloFoto({ ...buona, nonCitato: true }, { copertina: true }).motivo, /il titolo non nomina/);
  assert.equal(esitoControlloFoto({ ...buona, nonCitato: true }).ok, true, 'dentro vale la regola degli sconosciuti');
  assert.match(esitoControlloFoto({ ...buona, generataAI: true }).motivo, /generata con l'AI/);
  assert.match(promptControlloFoto({ copertina: true }), /"nonCitato"/); assert.doesNotMatch(promptControlloFoto({}), /"nonCitato"/);
  const rapporto = [];
  await aggiungiImmagini({ tema: 'T', slide: [{ layout: 'copertina', titolo: 'T', cerca: 'a b' }, { layout: 'chiusura', titolo: 'V' }] }, { rapporto, cerca: async () => [{ url: 'u:1', titolo: 'Acme logo.png', descrizione: 'il logo' }], stock: async () => [], scarica: async () => null, scegli: async (v) => v.map(() => []) });
  const r = rapporto.filter((x) => x.fase === 'metadati' && x.slide === 1);
  assert.equal(r.length, 1); assert.match(r[0].motivo, /logo, banner/); assert.equal(r[0].descrizione, 'il logo');
});

test('foto News: tono freddo e un po\' spento; colori che stonano → tutte in bianco e nero', () => {
  const tinta = (r, g, b) => { const d = new Uint8ClampedArray(4 * 400); for (let i = 0; i < d.length; i += 4) d.set([r, g, b, 255], i); return statistiche(d); };
  const fucsia = tinta(220, 20, 140), normale = tinta(120, 100, 80);
  assert.ok(fucsia.accesi > 0.9 && normale.accesi === 0);
  assert.ok(decidiTrattamento([normale], { tono: true })[0].freddo);
  assert.deepEqual(decidiTrattamento([normale, fucsia], { tono: true }).map((x) => [x.grigio, x.freddo]), [[true, undefined], [true, undefined]]);
  assert.equal(decidiTrattamento([fucsia], {})[0].grigio, false, 'nello Shop i colori del prodotto sono veri');
});

test('Shop: «USB-C» non si spezza sul trattino', () => {
  assert.equal(parolaUnita('<b class="a-b">3 USB-C, 1 USB-A</b>'), '<b class="a-b">3 <nobr>USB-C</nobr>, 1 <nobr>USB-A</nobr></b>');
  assert.equal(parolaUnita('<i>Una parola</i>'), '<i>Una parola</i>');
});

// ── Three.js ──
test('scena 3D: solo in copertina, loghi solo dall\'elenco, mai sopra un volto o l\'header', () => {
  const cop = { layout: 'copertina', titolo: 'Claude Opus 5.6 non aiuta le AI rivali' };
  assert.equal(scena3d({ layout: 'testo', titolo: 'x' }, 1), null);
  const s = scena3d(cop, 0);
  assert.equal(s.tipo, 'scena'); assert.ok(ELENCO_MARCHI.includes('anthropic') && s.logo.d.length > 50);
  assert.equal(scena3d({ ...cop, titolo: 'Il Colosseo apre di notte' }, 0).logo, null, 'marchio non in elenco: niente logo');
  assert.equal(JSON.stringify(scena3d(cop, 0)), JSON.stringify(s), 'sempre la stessa scena');
  const box = { x: 0, y: 0, w: 1080, h: 770 }, volto = { x: 420, y: 130, w: 240, h: 300 };
  const z = zoomSicuro([volto], { x: 540, y: 280 }, box); assert.ok(z > 1.02 && z <= 1.08);
  assert.equal(zoomSicuro([{ x: 0, y: 130, w: 300, h: 400 }], { x: 800, y: 600 }, box), 1, 'un volto al bordo ferma l\'avvicinamento');
  const destra = angoloLibero([], box, [0, 0, 100, 100]), sinistra = angoloLibero([{ x: 760, y: 420, w: 300, h: 340 }], box, [0, 0, 100, 100]);
  assert.ok(destra.x > 540 && sinistra.x < 540);
  assert.equal(angoloLibero([{ x: 0, y: 420, w: 1080, h: 340 }], box, [0, 0, 100, 100]), null, 'nessun angolo libero: niente logo');
  assert.match(htmlAnimata(cop, 0, 4, [cop], { tre: true }), /importmap[\s\S]*canvas class="tre"/);
  assert.doesNotMatch(htmlAnimata(cop, 0, 4), /class="tre"/);
});

test('video: fermo o senza Tiffany al fotogramma 0 non passa', () => {
  const m = { inizioMeta: 0.05, metaFine: 0.04, inizioFine: 0.06, accento: 0.01 };
  assert.equal(difettiMoto(m), '');
  assert.match(difettiMoto({ ...m, accento: 0 }), /Tiffany/);
  assert.match(difettiMoto({ ...m, metaFine: 0.001 }), /quasi fermo fra metà e fine/);
  assert.match(difettiMoto(null), /non leggibili/);
});

// sulle macchine di GitHub ognuna dura 90–105 s, dipende dal carico: 110 s le fermava a caso (26/12)
const intera = (nome, cosa) => test(nome, { timeout: 240_000 }, async (t) => {
  if (spawnSync('ffmpeg', ['-version']).status !== 0) { t.skip('niente ffmpeg'); return; }
  const b = await conBrowser(t); if (!b) return; await b.close();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-3d-'));
  fs.mkdirSync(path.join(dir, 'jpg'));
  try { await cosa(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
const COP = { slide: [{ layout: 'copertina', titolo: 'Claude Opus 5.6 non aiuta le AI rivali', evidenzia: ['Opus 5.6'] }] };
intera('Three.js vero: nessun fotogramma nero, Tiffany al fotogramma 0, movimento fra inizio, metà e fine', async (dir) => {
  const resoconto = [], log = [];
  assert.deepEqual(await animaPagine(COP, dir, { log: (m) => log.push(m), resoconto }), ['01.mp4'], log.join(' | '));
  const [r] = resoconto, f = path.join(dir, 'video', '01.mp4');
  assert.equal(r.esito, 'ok', JSON.stringify(r)); assert.equal(r.motore, 'Three.js'); assert.ok(r.renderer && r.secondi > 0);
  assert.equal(difettiVideo(misuraVideo(f), 180), '');
  assert.equal(difettiMoto(misuraMoto(f)), '');
});
intera('Three.js fuori tempo: video SVG, segnato degradato nel log e nel resoconto', async (dir) => {
  const resoconto = [], log = [];
  assert.deepEqual(await animaPagine(COP, dir, { log: (m) => log.push(m), resoconto, tempo3d: 1 }), ['01.mp4'], log.join(' | '));
  assert.equal(resoconto[0].esito, 'degradato'); assert.match(resoconto[0].errore, /Three\.js non riuscito/);
  assert.match(log.join(), /ATTENZIONE 01\.mp4 DEGRADATO/);
});

test('ritratto verticale: la foto si stringe a destra e il volto resta intero, invece di sparire', () => {
  const verticale = { w: 760, h: 1100, volti: [[0.3015, 0.1734, 0.377, 0.3291, 0.95]], testo: { righe: 0, area: 0 }, fuoco: [0.5, 0.4] };
  const larga = { w: 1920, h: 1080, volti: [[0.42, 0.2, 0.13, 0.3, 0.95]], testo: { righe: 0, area: 0 }, fuoco: [0.5, 0.4] };
  for (const layout of ['scena', 'copertina']) {
    const t = taglioFoto(layout, verticale, [], { giaTagliata: true });
    assert.ok(t.fotoLarga < NEWS.w, layout);
    const b = boxFoto(layout, t.fotoLarga); assert.equal(b.x + b.w, NEWS.w); // a filo del bordo destro
    assert.ok(taglioStimato({ layout, titolo: 'Prova' }, verticale), `${layout}: la scelta delle foto non la scarta più`);
    assert.equal(taglioFoto(layout, larga, [], { giaTagliata: true }).fotoLarga, NEWS.w, 'se regge, resta a tutta larghezza');
  }
  assert.equal(taglioFoto('scena', { ...verticale, volti: [[0.02, 0.02, 0.96, 0.96, 0.95]] }, [], { giaTagliata: true }), null, 'un volto che non ci sta nemmeno così resta fuori');
  const s = { layout: 'scena', kicker: 'Accanto', titolo: 'Prova', testo: 'Testo.', immagine: 'data:image/png;base64,iVBORw0KGgo=', fotoLarga: 620 };
  assert.match(htmlSlide(s, 1, 3), /class="fianco"[^>]*>Accanto/);
  assert.doesNotMatch(htmlSlide({ ...s, fotoLarga: NEWS.w }, 1, 3), /class="fianco"/);
  assert.equal(togliFoto({ ...s }).fotoLarga, undefined);
});

test('logo: se la pagina nomina due marchi non se ne mette nessuno', () => {
  assert.equal(marchioDi({ titolo: 'Elon Musk contesta le tutele', testo: 'Il capo di SpaceX critica Anthropic.', marchio: 'spacex' }), null);
});

test('revisore: legge anche la didascalia, solo sui fatti', () => {
  const s = { tema: 'x', slide: [{ layout: 'copertina', titolo: 'A' }], tesi: 'Danneggia tutto il settore.', fatti: 'Lo dice la fonte.' };
  assert.match(PROMPT_REVISORE(s, 'could have a negative effect'), /DIDASCALIA: Danneggia tutto il settore/);
  assert.doesNotMatch(PROMPT_REVISORE(s), /DIDASCALIA:/);
  const [e] = erroriRevisore({ promessa_mantenuta: true, didascalia: [{ testo: 'Danneggia tutto', motivo: 'la fonte dice «could»' }] }, 1);
  assert.match(e, /^didascalia: non torna con la fonte/); assert.equal(tipoRilievo(e), 'didascalia senza fonte');
});

test('ricerca foto: mai il solo cognome, il nome intero arriva dalle slide o dalla fonte', () => {
  const s = { slide: [{ titolo: 'Il primo Cybercab', testo: '**Matt Holm** lo riceve. Secondo Musk manca poco.' }, { titolo: 'La scommessa', testo: 'Per Brownlee non basta.', cerca: 'Holm Cybercab delivery' }] };
  const c = nomiCompleti(s, 'Elon Musk ha detto. Marques Brownlee, noto come MKBHD.');
  assert.deepEqual([c.get('musk'), c.get('brownlee'), c.get('holm')], ['Elon Musk', 'Marques Brownlee', 'Matt Holm'], '«Secondo Musk» non è un nome');
  assert.equal(conNomeIntero('Holm Cybercab', c), 'Matt Holm Cybercab');
  assert.equal(conNomeIntero('Elon Musk portrait', c), 'Elon Musk portrait');
  assert.deepEqual(queryMirate(s.slide[1], 'Tema', { completi: c }).slice(0, 2), ['Matt Holm Cybercab delivery', 'Marques Brownlee']);
});

test('controllo visivo: una foto rimasta senza giudizio si richiede una volta, solo quella', async () => {
  const buono = (n) => ({ n, soggetto: true, contesto: true, pertinenza: 9, riconoscibile: 9 }), foto = (t) => `data:image/png;base64,${Buffer.from(t).toString('base64')}`, viste = [];
  const risposte = [{ immagini: [buono(1)] }, [buono(1)]];
  const e = await valutaFoto([foto('a'), foto('b')], { gemini: async (p, o) => { viste.push(o.immagini.length); return risposte.shift(); } }, { soglia: { pertinenza: 6, riconoscibile: 5 } });
  assert.deepEqual(viste, [2, 1]);
  assert.ok(e.every((x) => x.ok && !x.senzaControllo));
  assert.ok(esitiDaBatch([buono(1), buono(2)], 2).every((x) => !x.senzaControllo), 'elenco senza involucro');
});

test('titoli tutti uguali: un consiglio solo, e la versione già approvata non si perde', async () => {
  const t = (n) => ({ titolo: Array.from({ length: n }, () => 'parola').join(' ') });
  assert.match(titoliUguali({ slide: [7, 6, 6, 7, 6].map(t) }), /7, 6, 6, 7, 6/);
  assert.equal(titoliUguali({ slide: [8, 4, 6, 7, 6].map(t) }), '');
  assert.equal(titoliUguali({ slide: [7, 5, 5, 6].map(t) }), '');
});

test('logo: il Cybercab è di Tesla', () => assert.equal(marchioDi({ titolo: 'Il primo Cybercab è arrivato da solo' }), 'tesla'));

test('stock: mai un marchio dell\'elenco, ovunque stia nella query; mai il titolo dell\'articolo tagliato', async () => {
  for (const q of ['Tesla consegna il primo', 'interno della tesla', 'claude ai chat', 'robotaxi WAYMO uber']) assert.ok(marchioInQuery(q), q);
  assert.equal(marchioInQuery('empty city street at night'), '');
  const tema = 'Tesla consegna il primo Cybercab a un privato, e arriva da solo';
  assert.deepEqual(queryMirate({ layout: 'chiusura', titolo: 'Fabbricare non basta', testo: 'La consegna rimane un segnale.' }, tema), []);
  assert.deepEqual(queryMirate({ titolo: 'Il Cybercab', cerca: 'Tesla Cybercab' }, tema, { copertina: true }), ['Tesla Cybercab']);
  const viste = [], ricerche = [];
  const s = { tema, slide: [{ layout: 'copertina', titolo: 'Il Cybercab fa poche strade', cerca: 'Tesla Cybercab' }, { layout: 'scena', titolo: 'Arriva da solo', testo: 'Il primo cliente lo riceve.', cerca: 'Tesla factory robot' }, { layout: 'chiusura', titolo: 'Non basta', testo: 'È un segnale.' }] };
  // le foto dell'articolo rifiutate dal sito: un solo tentativo ciascuna, una sola riga nel rapporto
  const scaricate = [], rapporto = [], articolo = [1, 2, 3].map((n) => ({ url: `https://y.com/${n}.jpg`, titolo: `foto ${n}`, fonte: 'Articolo' }));
  const { aggiungiImmagini: finta } = await import('./finte.fixture.mjs');
  await finta(s, { cerca: async () => [], stock: async (q) => { viste.push(q); return []; }, tmdb: null, scegli: async (v) => v.map(() => []), scarica: async (u) => { scaricate.push(u); return null; }, valuta: async () => [], articolo, ricerche, rapporto });
  assert.deepEqual(viste, []);
  assert.equal(ricerche.find((r) => r.fonte === 'Stock').saltata, 'marchio: tesla');
  assert.ok(!ricerche.some((r) => r.query === 'Tesla consegna il primo'));
  assert.equal(scaricate.length, 3); assert.equal(rapporto.filter((r) => /non scaricata/.test(r.motivo)).length, 3);
});

test('sconosciuti: contano solo i volti in primo piano, non i passanti sullo sfondo', () => {
  const buona = { soggetto: true, contesto: true, pertinenza: 9, riconoscibile: 9, sconosciuti: true, nonCitato: true };
  assert.equal(esitoControlloFoto(buona, { copertina: true, volto: 52 }).ok, true);
  assert.equal(esitoControlloFoto(buona, { volto: 73 }).ok, false); assert.equal(esitoControlloFoto(buona).ok, false, 'senza misura vale Gemini');
  assert.deepEqual(esitiDaBatch({ immagini: [{ ...buona, n: 1 }, { ...buona, n: 2 }] }, 2, { volti: [30, 200] }).map((x) => x.ok), [true, false]);
  assert.match(promptControlloFoto({}), /IN PRIMO PIANO[\s\S]*Passanti piccoli sullo sfondo/);
  // un ritratto di Commons senza il nome di chi la pagina cita
  assert.match(voltoEstraneo({ titolo: 'Man at car show.jpg' }, 210, ['Matt Holm']), /non nomina/);
  assert.equal(voltoEstraneo({ titolo: 'Matt Holm 2024.jpg' }, 210, ['Matt Holm']), ''); assert.equal(voltoEstraneo({ titolo: 'Man at car show.jpg' }, 73, ['Matt Holm']), '');
  assert.equal(voltoEstraneo({ titolo: 'foto 1', fonte: 'Articolo' }, 210, ['Matt Holm']), ''); assert.equal(voltoEstraneo({ titolo: 'Man.jpg' }, 210, []), '');
  // si misurano solo i volti che restano nel taglio
  assert.equal(voltoMaggiore({ h: 1000, volti: [[0.1, 0.1, 0.05, 0.1], [0.8, 0.8, 0.1, 0.3]] }, { x: 0, y: 0, w: 0.5, h: 0.5, scala: 0.5 }), 50);
});

test('ultima pagina: la foto orizzontale resta intera in alto; se un volto finirebbe sotto il testo si torna a tutta pagina', () => {
  const foto = { w: 2000, h: 1125, volti: [], fuoco: [0.5, 0.5], testo: { righe: 0, area: 0 } }, testo = [{ x: 0, y: 840, w: NEWS.w, h: 400 }];
  const t = taglioFoto('chiusura', foto, testo, { cima: 840, testa: 110 });
  assert.deepEqual([t.fotoAlta, t.taglio.x, t.taglio.w], [607, 0, 1]);
  assert.equal(taglioFoto('dato', foto, testo, { cima: 840, testa: 110 }).fotoAlta, undefined, 'solo l\'ultima pagina');
  assert.equal(taglioFoto('chiusura', { ...foto, w: 1000, h: 1500 }, testo, { cima: 840, testa: 110 }).fotoAlta, undefined, 'una verticale resta a tutta pagina');
  const volto = { ...foto, w: 1400, h: 1300, volti: [[0.45, 0.72, 0.08, 0.1, 0.95]] };
  assert.equal(taglioFoto('chiusura', volto, testo, { cima: 840, testa: 110 })?.fotoAlta, undefined);
  assert.equal(togliFoto({ layout: 'chiusura', immagine: 'x', fotoAlta: 608 }).fotoAlta, undefined);
});
