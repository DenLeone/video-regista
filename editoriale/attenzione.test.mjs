// 🎁 Le cinque correzioni del 24/12 sulla copertina che ferma: contrasto nel titolo, disegno legato al tema, almeno 4 pagine, quote vere, foto pulite.
// node --experimental-strip-types --test editoriale/attenzione.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETIPI, NEWS } from './design.ts';
import { ELENCO_OGGETTI, disegnoDi, disegnoPulito, erroriDisegno, oggettoNel, posti, postoCopertina, quoteNel, tracciatoOggetto } from './oggetti.mjs';
import { fantasma, scena3d } from './anima.mjs';
import { carica } from './pagina.mjs';
import { apriBrowser, htmlSlide, scritteSottoTesto } from './render.mjs';
import { inciso, misuraContrasto, sfondoDi, sfondoHtml } from './sfondi.mjs';
import { PROMPT_REVISORE, affermazioni, contrastoNascosto, erroriScrittura, quotaPerTutti, ritocchi } from './scrittura.mjs';
import { esitoControlloFoto, promptControlloFoto, voltoEstraneo } from './filtro-foto.mjs';
import { PROMPT, aggiungiImmagini, normalizzaScaletta, validaScaletta } from './genera.mjs';

const REGALI = { oggetto: 'regalo', parte: 1, su: 4, vuoti: true, frase: '1 italiano su 4 non ne farà nessuno' };
const cop = (x = {}) => ({ layout: 'copertina', titolo: 'Più risparmi, meno regali', ...x });

test('disegno: elenco chiuso, quota ripulita, oggetto e quota ricavati dal titolo se chi scrive non li dà', () => {
  assert.ok(ELENCO_OGGETTI.length >= 60 && ['regalo', 'casa', 'auto', 'monete'].every((o) => ELENCO_OGGETTI.includes(o)));
  assert.equal(disegnoPulito({ oggetto: 'drago' }), null);
  assert.deepEqual(disegnoPulito({ ...REGALI, frase: '**1 italiano su 4** non ne farà nessuno.' }), REGALI);
  assert.deepEqual(disegnoPulito({ oggetto: 'Casa', parte: 5, su: 4 }), { oggetto: 'casa' }, 'quota impossibile: resta l\'oggetto');
  assert.deepEqual(quoteNel('Un italiano su quattro, 3 treni su 10, il 5 su 5 e 2 su 30'), [{ parte: 1, su: 4 }, { parte: 3, su: 10 }]);
  assert.deepEqual(disegnoDi('Un italiano su quattro rinuncia ai regali', null, 'Natale'), { oggetto: 'regalo', parte: 1, su: 4, vuoti: true });
  assert.deepEqual(disegnoDi('Il Colosseo chiude prima', null, 'I treni in ritardo'), { oggetto: 'treno' });
  assert.equal(disegnoDi('Il Colosseo chiude prima', null, 'Roma'), null);
  assert.equal(oggettoNel('La Casa Bianca risponde'), '', 'la Casa Bianca non è una casa');
});

test('disegno: la quota è un fatto, quindi una pagina ne scrive il dato', () => {
  assert.deepEqual(erroriDisegno(REGALI, 'Il 26% non comprerà doni.'), []);
  assert.deepEqual(erroriDisegno(REGALI, 'Un italiano su quattro non comprerà doni.'), []);
  assert.match(erroriDisegno(REGALI, 'Il 60% riesce a risparmiare.').join(), /mostra 1 su 4, ma nessuna pagina scrive il dato/);
  assert.match(erroriDisegno({ ...REGALI, frase: 'Molti non ne faranno nessuno' }, 'il 26%').join(), /deve dire la quota che si vede/);
  assert.match(erroriDisegno({ ...REGALI, frase: `1 italiano su 4 ${'x'.repeat(40)}` }, 'il 26%').join(), /massimo 44/);
  assert.deepEqual(erroriDisegno({ oggetto: 'casa' }, ''), []);
  const s = normalizzaScaletta({ archetipo: 'news', slide: [{ ...cop(), disegno: REGALI }, { layout: 'testo', titolo: 'A', testo: 'Il 26% non farà doni.', disegno: REGALI }] }, 'Regali');
  assert.deepEqual([s.slide[0].disegno, s.slide[1].disegno], [REGALI, { oggetto: 'regalo' }], 'la quota disegnata sta solo in copertina');
  assert.ok(affermazioni(s).some((f) => f.testo === REGALI.frase), 'la frase si prova come le altre');
});

test('disegno: ogni oggetto e ogni quota stanno nella metà alta, dentro i margini e sotto l\'header', () => {
  for (const oggetto of ELENCO_OGGETTI) for (let su = 1; su <= 10; su++) {
    const { posti: p, sotto } = posti(su > 1 ? { oggetto, su, parte: 1, frase: 'x' } : { oggetto });
    assert.equal(p.length, su);
    for (const r of p) assert.ok(r.x >= NEWS.x0 - 0.5 && r.x + r.w <= NEWS.x1 + 0.5 && r.y >= 130 && r.y + r.h <= 700, `${oggetto} ${su}: ${JSON.stringify(r)}`);
    if (su > 1) assert.ok(sotto + 52 <= NEWS.copertina.fotoY1, `${oggetto} ${su}: frase a ${sotto}`);
    assert.equal(p.filter((r) => r.stato !== 'pieno').length, su > 1 ? 1 : 0);
  }
});

test('priorità in copertina: quota disegnata, poi foto, marchio, oggetto; il rilievo solo se non c\'è altro', async () => {
  const f = (x) => sfondoDi(cop(x), 0, [cop(x)], false);
  assert.equal(f({ titolo: 'Anthropic taglia i regali', disegno: REGALI }).disegno.su, 4); assert.equal(f({ titolo: 'Anthropic taglia i regali', disegno: REGALI }).logo, null);
  const conMarchio = f({ titolo: 'Anthropic compra casa', disegno: { oggetto: 'casa' } }); assert.deepEqual([conMarchio.logo, conMarchio.disegno], ['anthropic', undefined]);
  assert.equal(f({ disegno: { oggetto: 'casa' } }).disegno.oggetto, 'casa');
  assert.deepEqual([scena3d(cop({ disegno: REGALI }), 0).tipo, scena3d(cop({ disegno: REGALI }), 0).posti.length, scena3d(cop(), 0).tipo], ['oggetti', 4, 'scena']);
  const chieste = [], prova = (disegno, galleria = null) => { const s = { tema: 'T', slide: [cop({ cerca: 'gift boxes', disegno }), { layout: 'chiusura', titolo: 'V' }] }; return aggiungiImmagini(s, { galleria, analizza: async (f) => f.map(() => ({ w: 1600, h: 1000, volti: [], testo: { righe: 0, area: 0, bordi: 0 }, righe: [], barraStato: false, fuoco: [0.5, 0.5] })), simili: async () => [], controlla: async () => ({ ok: true, motivo: '', punteggio: { pertinenza: 9, riconoscibile: 9 } }), cerca: async (q) => { chieste.push(q); return []; }, stock: async () => [], scegli: async (v) => v.map(() => []) }).then(() => s); };
  await prova(REGALI); assert.ok(!chieste.includes('gift boxes'), 'con la quota niente foto cercate in copertina');
  await prova({ oggetto: 'regalo' }); assert.ok(chieste.includes('gift boxes'));
  assert.equal((await prova(REGALI, { storico: {}, oggi: '2026-12-24', prendi: () => 'data:x', foto: [{ url: 'galleria:a', chiave: 'a', percorso: 'a.jpg', titolo: 'a.jpg', fonte: 'Foto tua' }] })).slide[0].fotoFile, 'a.jpg', 'la foto della cartella del tema vince sulla quota disegnata');
  // l'oggetto che manca: assente al fotogramma 0 e alla fine, presente in mezzo
  assert.deepEqual([fantasma(0).vista, fantasma(1.2).vista, fantasma(6).vista], [0, 1, 0]);
});

test('disegno in pagina: niente fuori zona, contrasto a posto, frase su una riga', { timeout: 60_000 }, async (t) => {
  let b; try { b = await apriBrowser(); } catch { return t.skip('niente browser'); }
  try {
    const p = await b.newPage({ viewport: { width: 1080, height: 1350 } });
    for (const disegno of [REGALI, { oggetto: 'casa' }, { oggetto: 'treno', parte: 3, su: 10, vuoti: false, frase: '3 pendolari su 10 arrivano tardi al lavoro' }]) {
      const s = cop({ disegno }), { problemi } = await carica(p, htmlSlide(s, 0, 4, [s]));
      assert.deepEqual(problemi, [], disegno.oggetto);
      assert.ok((await misuraContrasto(p)).every((c) => c.contrasto >= c.minimo));
    }
  } finally { await b.close(); }
});

test('contrasto nel titolo: se ne resta fuori una metà si chiede una volta, senza bloccare', () => {
  const s = (titolo, perche_fermarsi) => ({ archetipo: 'news', perche_fermarsi, slide: [{ titolo }] });
  const perche = 'Un quarto degli italiani ha cancellato i doni di Natale, non per mancanza di soldi ma per paura del futuro.';
  assert.match(contrastoNascosto(s('Un italiano su quattro rinuncia ai regali di Natale', perche)), /solo metà della notizia: «per paura del futuro»/);
  assert.equal(contrastoNascosto(s('Più risparmi, meno regali', perche)), '');
  assert.equal(contrastoNascosto(s('Niente doni di Natale per paura del futuro', perche)), '');
  assert.equal(contrastoNascosto(s('Un titolo qualsiasi', 'Un fatto senza svolta che sorprende chi legge.')), '');
  assert.deepEqual(ritocchi(s('Un italiano su quattro rinuncia ai regali di Natale', perche)).map(([k]) => k), ['contrasto']);
  assert.match(PROMPT('T', ''), /IL CONTRASTO STA NEL TITOLO/);
  assert.match(PROMPT_REVISORE({ slide: [cop({ disegno: REGALI })], perche_fermarsi: perche }), /PERCHÉ FERMARSI[^\n]*paura del futuro[\s\S]*1 italiano su 4 non ne farà nessuno/);
});

test('una quota sotto la metà non diventa «tutti»', () => {
  const testo = 'Il **21%** degli italiani ha anticipato gli acquisti durante il Black Friday.';
  assert.equal(quotaPerTutti({ titolo: 'Chi compra aspetta solo le promozioni', testo }), '21');
  assert.equal(quotaPerTutti({ titolo: 'Gli italiani anticipano gli acquisti', testo }), '21');
  for (const titolo of ['Uno su cinque ha comprato prima', 'Sempre più famiglie aspettano gli sconti', 'Il Black Friday anticipa il Natale']) assert.equal(quotaPerTutti({ titolo, testo }), '', titolo);
  assert.equal(quotaPerTutti({ titolo: 'Le famiglie riescono a risparmiare', testo: 'Il 60% delle famiglie mette da parte qualcosa, il 40% delle famiglie no.' }), '');
  assert.equal(quotaPerTutti({ titolo: 'Le famiglie comprano meno', testo: 'Le intenzioni calano del 4,7% in un mese.' }), '', 'una variazione non è una quota');
  assert.match(erroriScrittura({ slide: [{ titolo: 'A' }, { titolo: 'Chi compra aspetta solo le promozioni', testo }, { titolo: 'C' }] }).join(), /slide 2: il titolo parla di tutti, ma il testo dice 21%/);
});

test('almeno 4 pagine: una slide bocciata si sostituisce, non si toglie', () => {
  assert.ok(Object.values(ARCHETIPI).every((a) => a.min >= 4));
  assert.match(validaScaletta({ archetipo: 'news', slide: [cop(), { layout: 'testo', titolo: 'B', testo: 'Un fatto vero.' }, { layout: 'chiusura', titolo: 'C', testo: 'Una frase vera.' }] }).join(), /servono da 4 a 7 slide[^,]*, sono 3/);
  const p = PROMPT('T', '', ['slide 3: fuori filo: x'], '', 14, { bozza: { slide: [] } });
  assert.match(p, /NON toglierla e basta, SOSTITUISCILA/); assert.doesNotMatch(p, /toglila/);
});

test('foto: via gli sconosciuti in primo piano e le scritte sotto il testo, anche sull\'ultima pagina', () => {
  assert.match(voltoEstraneo({ titolo: 'Couple shopping.jpg', fonte: 'Commons' }, 210, [], []), /uno sconosciuto/);
  assert.match(voltoEstraneo({ titolo: 'x', fonte: 'Pixabay' }, 210, [], ['Elon Musk']), /uno sconosciuto/);
  assert.equal(voltoEstraneo({ titolo: 'Elon Musk 2024.jpg' }, 210, [], ['Elon Musk']), '', 'è una persona della notizia');
  assert.equal(voltoEstraneo({ titolo: 'x' }, 73, [], []), ''); assert.equal(voltoEstraneo({ titolo: 'x' }, 210, [], null), '', 'cinema: il volto è quello del film');
  assert.equal(voltoEstraneo({ titolo: 'x', fonte: 'Articolo' }, 210, [], []), '');
  const fine = { layout: 'chiusura', titolo: 'Si taglia il pacco, non la partenza', testo: 'Una frase vera e breve.' }, taglio = { x: 0, y: 0, w: 1, h: 1 };
  assert.match(scritteSottoTesto(fine, { righe: [[0.3, 0.8, 0.3, 0.05]] }, taglio), /scritta della foto sotto il testo/);
  assert.equal(scritteSottoTesto(fine, { righe: [[0.3, 0.1, 0.3, 0.05], [0.3, 0.8, 0.05, 0.01]] }, taglio), '', 'in alto o minuscola va bene');
  assert.equal(scritteSottoTesto({ ...fine, layout: 'scena' }, { righe: [[0.3, 0.8, 0.3, 0.05]] }, taglio), '', 'qui il testo sta sotto la foto');
  assert.match(esitoControlloFoto({ soggetto: true, contesto: true, scritte: true }).motivo, /scritte grandi/);
  assert.match(promptControlloFoto({ slide: fine }), /"scritte":true\|false/); assert.doesNotMatch(promptControlloFoto({ slide: { layout: 'scena' } }), /"scritte"/);
});

test('copertina senza foto (29/12): un soggetto solo riempie la metà alta, sul rilievo, dentro i margini; le scritte larghe non si incidono', () => {
  for (const id of ELENCO_OGGETTI) {
    const { b } = tracciatoOggetto(id), p = postoCopertina(b);
    assert.ok(p.x >= NEWS.x0 && p.x + p.w <= NEWS.x1 + 0.5 && p.y >= 130 && p.y + p.h <= NEWS.copertina.fotoY1 - 60, `${id}: fuori posto`);
    assert.ok(p.h > 525 || p.w > 785, `${id}: troppo piccolo`);
    assert.ok(Math.abs(p.w / p.h - b[2] / b[3]) < 0.01, `${id}: deformato`);
  }
  const solo = { layout: 'copertina', titolo: 'Le bollette finte scendono', disegno: { oggetto: 'fulmine' } }, h = sfondoHtml(sfondoDi(solo));
  assert.match(h, /data-oggetto="fulmine" data-segno="curve"/);
  assert.match(h, /clip-path="url\(#sc\)"/);
  const s = scena3d(solo, 0);
  assert.deepEqual([s.tipo, s.posto.inciso, s.logo.d === tracciatoOggetto('fulmine').d], ['scena', true, true]);
  assert.equal(inciso({ b: [0, 0, 24, 4] }), false);
});
