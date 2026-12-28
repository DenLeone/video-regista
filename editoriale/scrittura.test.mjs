// ✍️ Le regole di scrittura: inglese, tempi che scadono, frasi fatte, filo, ritmo, ripetizioni (News e Shop)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROMPT, chiediScaletta, durataGiro, normalizzaScaletta, validaScaletta } from './genera.mjs';
import { PROMPT_REVISORE, affermazioni, senzaProva, didascaliaRipetuta, ritocchi, verboRipetuto, assenzeDette, chiaveSlide, spiegato, titoloRipetuto, avvisiScrittura, erroriRevisore, erroriScrittura, erroriScritturaShop, frasiFatte, inglese, numeriInLettere, sovrapposizione, tempiCheScadono, tipoRilievo } from './scrittura.mjs';
import { PROMPT_SCHEDA, normalizzaScheda, validaScheda } from './shop.mjs';

const tutto = (t) => [...inglese(t), ...tempiCheScadono(t), ...frasiFatte(t).map((x) => x.frase)];

test('lingua: le frasi buone passano (titoli di opere, comandi, date vere)', () => {
  for (const t of ['Guarda The Last of Us su Max, poi The Boys batte The Witcher', 'Il Signore degli Anelli, in inglese The Lord of the Rings', 'Lord of the Rings torna in sala', 'Call of Duty: Black Ops 7 costa 79,99 €',
    'Il plugin open source gira in locale', 'Installa con npm i -g foo and run it now', 'La cover di Back to Black di Amy Winehouse', 'Una app per il lavoro in team, tutto on demand', 'Avengers: Doomsday chiude la saga',
    'Il venerdì è il giorno delle uscite', 'Esce giovedì 14 gennaio 2027', 'Ogni domenica 3 milioni di spettatori', 'Un anno fa costava il doppio', "Al giorno d'oggi si usa il cavo", 'Ancora oggi è il più venduto', 'Lo standard è ancora oggi quello del 1998', 'Oggi come allora si firma a mano', 'Salva i file in locale prima di aggiornare', 'Netflix segna un punto con la pubblicità'])
    assert.deepEqual(tutto(t), [], t);
});

test('lingua: inglese, scadenze e frasi fatte si fermano', () => {
  for (const t of ['Apple says the new iPhone is coming soon', 'Disponibile coming soon', 'Il sistema è now available in Italia', 'the king is back', 'Lo slogan: your life, your rules', 'Un vero state of the art del settore']) assert.ok(inglese(t).length, t);
  for (const t of ['Non prima di giovedì', 'Esce venerdì', 'Da oggi in Italia', 'Oggi esce il trailer', 'Domani la sentenza', 'Ancora oggi in offerta', 'Oggi arriva, domani si vende', 'Uscito 3 ore fa', 'Tra due giorni la risposta', 'Arriva la prossima settimana', 'Il modello appena uscito', 'Ieri il reel']) assert.ok(tempiCheScadono(t).length, t);
  for (const t of ['Una proposta interessante per tutti', 'Una soluzione potente e completa', 'Ideale per chi viaggia', "Cresce l'attesa per il lancio", 'Non è solo uno smartphone, è un compagno', 'Salva il post', 'Seguimi per altri consigli', 'Dimmi la tua nei commenti']) assert.ok(frasiFatte(t).length, t);
  // ciò che è già nel tema è un nome, non una svista
  assert.deepEqual(inglese('Si chiama the king is back', 'The King Is Back, il film'), []);
  assert.deepEqual(tempiCheScadono('Mercoledì torna su Netflix', 'Mercoledì, la serie'), []);
});

const deck = (x = {}) => normalizzaScaletta({
  slug: 'Walkman', perche_fermarsi: 'La musica stava chiusa in salotto e un registratore senza microfono l\'ha portata in strada.', promessa: 'Perché il Walkman ha cambiato il modo di ascoltare musica.', tesi: 'Nel 1979 Sony mise due prese cuffie su un registratore senza microfono.', numero_chiave: '', fonte: 'Sony, 1979', hashtag: ['#walkman', '#sony', '#anni80', '#musica', '#cassette'],
  slide: [
    { layout: 'copertina', titolo: 'Il Walkman porta la musica fuori casa' },
    { layout: 'testo', passo: 'come si ascoltava prima', titolo: 'Lo stereo stava in salotto', testo: 'Per sentire un disco dovevi sederti lì. Le radio portatili avevano un solo altoparlante e la stazione la sceglieva qualcun altro.' },
    { layout: 'dato', passo: 'quanto costava provarci', numero: '150 $', titolo: 'Il prezzo del primo modello', testo: 'Mezzo stipendio di uno studente.' },
    { layout: 'chiusura', titolo: 'Ascoltare è diventato un gesto privato', testo: 'Ogni paio di cuffie in metropolitana viene da quella musica in tasca.' },
  ], ...x }, 'Walkman');
const con = (f) => { const s = deck(); f(s); return erroriScrittura(s).join('\n'); };

test('News: il deck buono passa; filo, promessa, ritmo e chiusura si controllano', () => {
  assert.deepEqual(validaScaletta(deck()), []);
  assert.match(con((s) => { s.promessa = ''; }), /manca "promessa"/);
  assert.match(con((s) => { delete s.slide[1].passo; }), /slide 2: manca "passo"/);
  assert.match(con((s) => { s.slide[1].passo = 'come si ascoltava la musica'; s.slide[2].passo = 'come la musica si ascoltava prima'; }), /stesso "passo"/);
  assert.match(con((s) => { s.slide[3] = { layout: 'chiusura', titolo: 'Sony vende televisori', testo: 'I nuovi pannelli costano meno.' }; }), /non risponde alla copertina/);
  assert.match(con((s) => { s.slide[3].testo = s.slide[1].testo; }), /chiusura ripete la slide 2/);
  // il ritmo è un avviso per il log, mai un errore che torna al modello
  const piatto = deck(); piatto.slide[1].testo = 'Per sentire un disco dovevi sederti.'; piatto.slide[3].testo = 'La musica resta in tasca.';
  assert.deepEqual(erroriScrittura(piatto), []);
  assert.match(avvisiScrittura(piatto).join(), /ritmo: testi tutti lunghi uguali/);
  assert.deepEqual(avvisiScrittura(deck()), []);
  assert.match(con((s) => { s.slide[1].testo += ' Con 150 dollari compravi altro.'; }), /il numero 150 \$ è già nella slide 2/);
  assert.match(con((s) => { s.slide[3].domanda = 'Walkman o smartphone?'; }), /«X o Y\?» forzata/);
  assert.match(con((s) => { s.slide[3].domanda = 'Lo useresti?'; }), /troppo generica/);
  assert.match(con((s) => { s.tesi = 'Il Walkman porta la musica fuori di casa'; }), /è il titolo della copertina/);
  assert.match(con((s) => { s.slide[1].testo = 'Lo stereo stava nel salotto di tutti e nessuno lo portava mai fuori da lì.'; }), /slide 2: il testo ripete il titolo/);
});

test('numeri in cifre, chiusura asciutta, titolo inglese che non fa da lasciapassare', () => {
  for (const [t, n] of [['cinquemila pasti distribuiti', 1], ['Cinquemila pasti', 1], ['costa duecento dollari', 1], ['trentadue giorni', 1], ['quindici lingue', 1], ['5.000 pasti', 0], ['Tre progetti e nove città', 0], ['Il Novecento e gli anni ottanta', 0], ['al cento per cento', 0], ['un ventilatore accanto', 0]]) assert.equal(numeriInLettere(t).length, n, t);
  const con = (cambia) => { const s = deck(); cambia(s); return erroriScrittura(s).join('\n'); };
  assert.match(con((s) => { s.slide[1].testo = 'Sony ne vendette cinquemila al mese.'; }), /«cinquemila» va in cifre/);
  assert.match(con((s) => { s.slide.at(-1).testo = 'L\'abete rimane il centro delle feste.'; }), /tono da comunicato/);
  assert.match(con((s) => { s.slide.at(-1).testo = 'parola '.repeat(30); }), /30 parole sono troppe/);
  const titolo = 'Anthropic says the new Claude is better than its rivals';
  assert.ok(inglese('Claude is better than its rivals', titolo).length, 'pezzo del titolo inglese copiato');
  for (const t of ['Claude Opus 5.6 e Claude Sonnet 5.6 costano meno', 'Anthropic ha presentato Claude Opus 5.6', 'Con Claude Code si lavora dal terminale']) assert.deepEqual(inglese(t, titolo), [], t);
});

test('revisore: con un articolo vede la fonte e segnala i fatti che non ci sono', () => {
  assert.match(PROMPT_REVISORE(deck(), 'Testo fonte.'), /Testo fonte\.[\s\S]*senza_fonte/);
  assert.doesNotMatch(PROMPT_REVISORE(deck()), /senza_fonte/);
  const e = erroriRevisore({ promessa_mantenuta: true, numeri_vaghi: [{ slide: 2, testo: '65' }], senza_fonte: [{ slide: 3, testo: 'costa 9 $' }] }, 4);
  assert.deepEqual(e.map(tipoRilievo), ['slide 2 numero vago', 'slide 3 senza fonte']);
});

test('News: la domanda non si ripete in didascalia', () => {
  const s = deck(); const slide = s.slide.map((x) => ({ ...x })); slide.at(-1).domanda = 'Qual è stata la tua prima cassetta?';
  const n = normalizzaScaletta({ ...s, slide }, 'Walkman');
  assert.equal(n.slide.at(-1).domanda, 'Qual è stata la tua prima cassetta?');
  assert.doesNotMatch(n.caption, /cassetta\?/);
});

test('revisore: i suoi no tornano al modello, una risposta illeggibile non blocca', async () => {
  assert.equal(erroriRevisore({}, 4), null);
  assert.deepEqual(erroriRevisore({ promessa_mantenuta: true }, 4), []);
  const e = erroriRevisore({ promessa_mantenuta: false, perche: 'manca il perché', fuori_filo: [{ slide: 3, motivo: 'altra notizia' }, { slide: 9, motivo: 'non esiste' }], non_italiano: [{ slide: 2, testo: 'bla' }] }, 4);
  assert.equal(e.length, 3);
  assert.deepEqual(e.map(tipoRilievo), ['promessa non mantenuta', 'slide 3 fuori filo', 'slide 2 italiano']);
  const prompt = [], grezza = { ...deck() };
  const risposte = [grezza, { promessa_mantenuta: true, fuori_filo: [{ slide: 3, motivo: 'altra notizia' }] }, grezza, { promessa_mantenuta: true }];
  const fetch = async (_u, o) => { prompt.push(JSON.parse(o.body).contents[0].parts[0].text); return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(risposte.shift()) }] } }] }); };
  const s = await chiediScaletta('Walkman', '', { fetch, env: { GEMINI_API_KEY: 'p' }, attese: [] });
  assert.equal(s.slide.length, 4);
  assert.equal(prompt.length, 4);
  assert.match(prompt[2], /slide 3: fuori filo: altra notizia/);
  assert.doesNotMatch(prompt[0], /LA TUA BOZZA/);
  assert.match(prompt[2], /LA TUA BOZZA:\n\{"archetipo"[\s\S]*cambia SOLO ciò che gli errori contestano/);
  assert.equal(s.revisore, 'ok');
  assert.deepEqual(s.tentativi.map((x) => [x.tentativo, x.revisore, x.rilievi.length]), [[1, 'rilievi', 1], [2, 'ok', 0]]);
  await assert.rejects(chiediScaletta('Walkman', '', { env: {}, tentativi: 5, gemini: async () => ({ slide: [] }) }), (e) => /dopo 5 tentativi/.test(e.message) && e.tentativi.length === 5);
  // bocciata 3 volte: l'errore porta i 3 tentativi coi rilievi; i testi restano fuori dal log, sempre (28/12): lì solo slide e tipo
  const no = { promessa_mantenuta: true, fuori_filo: [{ slide: 2, motivo: 'segreto' }] }, righe = [], vero = console.log;
  console.log = (...x) => righe.push(x.join(' '));
  try {
    for (const testo of [false, true]) {
      const giri = [grezza, no, grezza, no, grezza, no];
      await assert.rejects(chiediScaletta('Walkman', '', { env: {}, testo, gemini: async () => giri.shift() }), (e) => e.tentativi.length === 3 && e.tentativi.every((x) => /segreto/.test(x.rilievi[0]) && x.slide.length === 4));
      const uscite = righe.splice(0);
      assert.equal(uscite.filter((x) => x.includes('segreto')).length, 0);
      assert.equal(uscite.filter((x) => /rilievo: slide 2 fuori filo$/.test(x)).length, 3);
    }
  } finally { console.log = vero; }
  assert.deepEqual(durataGiro(1_000_000 + 90_000, { GIRO_INIZIO: '1000', GIRO_LIMITE_MIN: '25' }), { minuti: 1.5, limite: 25 });
  // il revisore non risponde: il carosello si fa, ma il salto resta scritto (va in stato.json)
  const muto = [grezza, {}];
  const f2 = async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(muto.shift()) }] } }] });
  assert.equal((await chiediScaletta('Walkman', '', { fetch: f2, env: { GEMINI_API_KEY: 'p' }, attese: [] })).revisore, 'saltato');
});

test('prompt News: filo, ritmo, lingua e niente social', () => {
  const p = PROMPT('Walkman', '', [], '', 7, { oggi: '2026-12-23', reel: 'Il primo Walkman' });
  for (const r of [/PRIMA IL FILO, POI LE SLIDE/, /mai una raccolta di notizie/, /TUTTO IN ITALIANO/, /NIENTE CHE SCADE/, /RITMO/, /non nominarlo mai/, /Mai «X o Y\?»/]) assert.match(p, r);
  assert.doesNotMatch(p, /dossier prove|Parte 1/);
});

// ── Shop ──
const SCHEDA = {
  prodotto: 'Proteine Prova 900 g', nome_pulito: 'Proteine Prova · 900 g', categoria: 'Integratore', tipo: 'cibo', prezzo: '24,90 €', stelle: 4.4, recensioni: 310,
  gancio: '30 porzioni, e il cacao si sente', descrizione: 'Polvere da sciogliere in acqua o latte quando la colazione è povera di proteine.',
  dati: [{ etichetta: 'Peso', valore: '900 g' }, { etichetta: 'Gusto', valore: 'Cacao' }, { etichetta: 'Allergeni', valore: 'Latte, soia' }],
  pro: ['Chi lo compra scrive che non fa grumi'], contro: ['Con il latte diventa molto dolce, secondo tre recensioni'], fonte_giudizi: ['recensioni'],
  per_chi: 'Per chi salta la colazione. Chi evita il lattosio deve cercare altro.', prova_denis: '', verdetto: 'Conviene a chi ne prende una al giorno. Se la usi ogni tanto scade prima di finire.',
  caption: 'Un barattolo dura un mese con una dose al giorno. #proteine #integratori #colazione',
  titoli: { prodotto: 'Una dose nel bicchiere', scheda: 'Che cosa c\'è nel barattolo', prezzo: 'Meno di un euro a dose', pro_contro: 'Che cosa scrive chi le beve', per_chi: 'Buona se salti la colazione', chiusura: 'Un mese di colazioni' },
};
const shop = (x = {}, nota = '') => erroriScritturaShop(normalizzaScheda({ ...SCHEDA, ...x }, 1, nota)).join('\n');

test('Shop: la scheda buona passa; brochure, foto descritte e prove inventate no', () => {
  assert.deepEqual(validaScheda(normalizzaScheda(SCHEDA, 1)), []);
  assert.match(shop({ verdetto: 'Una proposta interessante, se ti piace il cacao.' }), /verdetto: frase da brochure/);
  assert.match(shop({ pro: ['Nella foto si vede il misurino'] }), /pro 1: descrive la foto/);
  assert.match(shop({ verdetto: 'Dopo due settimane di uso non lo cambierei.' }), /racconta una prova che non c'è/);
  assert.equal(shop({ verdetto: 'Dopo due settimane di uso non lo cambierei.', prova_denis: 'non fa grumi' }, 'preso io, non fa grumi'), '', 'con la nota di Denis sì');
  assert.match(shop({ verdetto: 'Conviene a chi ne prende una al giorno.' }), /manca il limite/);
  // il limite può essere un dato oggettivo: nessun difetto inventato
  for (const verdetto of ['Conviene a chi beve una dose al giorno. Non è adatto a chi evita il latte.', 'Conviene a chi salta la colazione. Troppo grande, 900 g, per provarlo una volta.', 'Conviene a chi salta la colazione. Nessuna versione vegana.']) assert.equal(shop({ verdetto }), '', verdetto);
  assert.match(shop({ caption: 'Solo per oggi in offerta, link in bio. #proteine' }), /«oggi»[\s\S]*manuale social/);
  assert.match(shop({ descrizione: 'Easy to mix and ready for your day.' }), /inglese non tradotto/);
});

test('Shop: niente ridondanza fra paragrafo ed elenco, niente giudizi senza fonte', () => {
  assert.match(shop({ descrizione: 'Barattolo da 900 g da sciogliere nel latte.' }), /ripete i numeri della scheda \(900\)/);
  assert.match(shop({ descrizione: 'Gusto cacao, contiene allergeni latte e soia.' }), /elenco dei dati scritto a parole/);
  assert.match(shop({ pro: ['Allergeni: latte, soia'] }), /dato ricopiato/);
  assert.match(shop({ pro: ['Cremosa e comoda da portare'], fonte_giudizi: ['dati'] }), /giudizio senza fonte/);
  assert.match(shop({ stelle: null, recensioni: null }), /non si leggono voti/);
  assert.match(shop({ per_chi: SCHEDA.verdetto }), /per_chi e verdetto dicono la stessa cosa/);
  assert.match(validaScheda(normalizzaScheda({ ...SCHEDA, titoli: { ...SCHEDA.titoli, scheda: 'Le specifiche del barattolo' } }, 1)).join(), /come di un apparecchio/);
});

test('prompt Shop: si adatta al prodotto e non finge una prova', () => {
  const senza = PROMPT_SCHEDA(2), conNota = PROMPT_SCHEDA(2, 'lo uso da un mese');
  for (const r of [/ADATTATI AL PRODOTTO/, /cibo: dati = gusto, peso/, /OGNI CAMPO DICE UNA COSA SUA/, /Nessuno l'ha provato/]) assert.match(senza, r);
  assert.doesNotMatch(conNota, /Nessuno l'ha provato/);
  assert.ok(sovrapposizione('batteria carica veloce', 'batterie da caricare velocemente') >= 0.9);
});

test('revisore: più largo della fonte, termini non spiegati, chiusura che ripete', () => {
  const p = PROMPT_REVISORE({ tema: 'x', slide: [{ layout: 'copertina', titolo: 'a' }] }, 'fonte');
  for (const k of ['piu_largo', 'termini', 'chiusura_ripete']) assert.match(p, new RegExp(`"${k}"`));
  assert.doesNotMatch(PROMPT_REVISORE({ tema: 'x', slide: [] }), /piu_largo/, 'senza fonte non si confronta');
  const e = erroriRevisore({ promessa_mantenuta: true, piu_largo: [{ slide: 1, testo: 'creare AI', motivo: 'solo il primo addestramento' }], termini: [{ slide: 2, testo: 'pretraining' }], chiusura_ripete: { slide: 2, motivo: 'stessa tesi' } }, 4);
  assert.deepEqual(e.map(tipoRilievo), ['slide 1 più largo della fonte', 'slide 2 termine non spiegato', 'chiusura che ripete']);
  const termini = erroriRevisore({ promessa_mantenuta: true, termini: [{ slide: 1, testo: 'pretraining' }, { slide: 2, testo: 'pretraining' }] }, 4);
  assert.match(termini[0], /nel titolo SOSTITUISCILO/, 'in copertina si sostituisce');
  assert.match(termini[1], /spiegalo in poche parole nel testo/);
  assert.deepEqual(erroriRevisore({ promessa_mantenuta: true, chiusura_ripete: null }, 4), []);
  assert.deepEqual(erroriRevisore({ promessa_mantenuta: true, chiusura_ripete: { slide: 1 } }, 4), [], 'rispondere alla copertina non è ripetere');
});

// i casi veri della prova del 23/12 (CNBC, 5 tentativi)
test('revisore: il termine in copertina passa se la slide 2 lo spiega, altrimenti dice con che cosa sostituirlo', () => {
  assert.ok(spiegato('pretraining', 'Opus non aiuterà nel pretraining, cioè il primo addestramento dei modelli.'));
  assert.ok(spiegato('pretraining', 'Riguarda il primo addestramento (pretraining) dei modelli.'));
  assert.ok(!spiegato('pretraining', 'Anthropic blocca il pretraining, per impedire abusi.'));
  const j = { promessa_mantenuta: true, termini: [{ slide: 1, testo: 'pretraining', semplice: 'primo addestramento' }] };
  const slide = (testo) => [{ layout: 'copertina', titolo: "Perché Opus blocca l'aiuto al pretraining" }, { layout: 'testo', titolo: 'Il blocco', testo }, { layout: 'testo', titolo: 'c' }, { layout: 'chiusura', titolo: 'd' }];
  assert.deepEqual(erroriRevisore(j, 4, { slide: slide('Non aiuterà nel pretraining, cioè il primo addestramento.') }), []);
  assert.match(erroriRevisore(j, 4, { slide: slide('Non aiuterà nel pretraining.') })[0], /SOSTITUISCILO con «primo addestramento»/);
});

test('revisore: su una slide già letta e identica non cambia idea sul filo, ma i fatti li controlla sempre', async () => {
  const d = deck(), filo = (n) => ({ promessa_mantenuta: true, fuori_filo: [{ slide: n, motivo: 'non serve' }] });
  // 1: rilievo sulla 2; 2: la 2 è identica e il rilievo resta, sulla 3 (già letta senza rilievi) il giudizio nuovo cade; 3: resta solo quello sulla 3 → passa
  const giri = [d, filo(2), d, { promessa_mantenuta: true, fuori_filo: [{ slide: 2, motivo: 'non serve' }, { slide: 3, motivo: 'ripensamento' }] }, d, filo(3)], prompt = [];
  const s = await chiediScaletta('Walkman', '', { env: {}, gemini: async (p) => { prompt.push(p); return giri.shift(); } });
  assert.deepEqual(s.tentativi.map((x) => [x.rilievi.length, (x.ignorati || []).length]), [[1, 0], [1, 1], [0, 1]]);
  assert.doesNotMatch(prompt[1], /HAI GIÀ LETTO/);
  assert.match(prompt[3], /HAI GIÀ LETTO, IDENTICHE, le slide 1, 3, 4:/);
  // stessa slide: il giudizio nuovo cade, un fatto fuori fonte no; se la slide cambia vale tutto
  const lette = new Map(d.slide.map((x) => [chiaveSlide(x), new Set()]));
  const j = { ...filo(3), senza_fonte: [{ slide: 3, testo: 'costa 9 $' }] };
  assert.deepEqual(erroriRevisore(j, 4, { slide: d.slide, lette }).map(tipoRilievo), ['slide 3 senza fonte']);
  const nuova = d.slide.map((x, i) => (i === 2 ? { ...x, testo: 'Tutto diverso.' } : x));
  assert.equal(erroriRevisore(j, 4, { slide: nuova, lette }).length, 2);
});

test('Shop: dire che manca qualcosa vuole la frase della scheda', () => {
  for (const t of ['Dispone unicamente di uscite USB-C, senza porte USB-A', 'Non ha lo schermo', 'Solo porte USB-C']) assert.ok(assenzeDette(t).length, t);
  for (const t of ['Carica il computer senza portare cavi', 'Non è adatto a chi viaggia leggero', 'Pesa 600 g']) assert.deepEqual(assenzeDette(t), [], t);
  assert.match(shop({ contro: ['Pesa 600 g e non ha lo schermo'], assenze: [] }), /contro 1: dice che manca qualcosa/);
  assert.doesNotMatch(shop({ contro: ['Pesa 600 g e non ha lo schermo'], assenze: [{ cosa: 'schermo', scritta: 'Senza display' }] }), /dice che manca/);
});

test('24/12 · titolo 02 diverso dalla copertina; limite, possibilità e interessi solo con la frase della fonte', () => {
  assert.ok(titoloRipetuto("Anthropic blocca l'aiuto per addestrare altre AI", "Anthropic blocca l'aiuto al primo addestramento"));
  assert.ok(!titoloRipetuto("Claude Opus 5.6 non aiuta ad addestrare altre AI", 'Sam McCandlish spiega il divieto'));
  const fonte = 'The protections against advanced AI research and development apply only to Opus 5.6. Some harmless queries could trigger the safeguards. Musk, whose AI company competes with Anthropic, wrote in a post.';
  const slide = [{ layout: 'copertina', titolo: "Anthropic blocca l'aiuto" }, { layout: 'testo', titolo: 'b', testo: 'Porterà a bloccare richieste innocue.' }, { layout: 'testo', titolo: 'c', testo: 'Elon Musk critica.' }, { layout: 'chiusura', titolo: 'd' }];
  const j = { promessa_mantenuta: true, limite_copertina: { limite: 'Claude Opus 5.6', fonte: 'apply only to Opus 5.6' }, certezza: [{ slide: 2, testo: 'porterà', fonte: 'Some harmless queries could trigger the safeguards' }],
    conflitto: [{ slide: 3, chi: 'Elon Musk', interesse: 'ha un\'azienda AI concorrente', fonte: 'whose AI company competes with Anthropic' }] };
  assert.deepEqual(erroriRevisore(j, 4, { slide, fonte }).map(tipoRilievo), ['slide 1 più largo della fonte', 'slide 2 possibilità data per certa', 'slide 3 interesse taciuto']);
  // il limite già scritto in copertina, una frase che nella fonte non c'è o che non parla di possibilità: niente rilievo
  assert.deepEqual(erroriRevisore({ ...j, certezza: [{ slide: 2, testo: 'x', fonte: 'apply only to Opus 5.6' }], conflitto: [{ slide: 3, chi: 'Musk', fonte: 'Musk invested in a rival startup' }] }, 4, { slide: [{ titolo: 'Claude Opus 5.6 non aiuta' }, ...slide.slice(1)], fonte }), []);
  // slide già letta e identica: nessun ripensamento
  assert.equal(erroriRevisore({ ...j, limite_copertina: null }, 4, { slide, fonte, lette: new Map(slide.map((x) => [chiaveSlide(x), new Set()])) }).length, 0);
});

test('ritocco dei titoli: chiesto una volta sola; se va storto esce la versione già approvata dal revisore', async () => {
  const pari = deck(); pari.slide[1].titolo = 'Prima lo stereo stava in salotto'; pari.slide[2].titolo = 'Il prezzo del primo modello Sony';
  const ok = { promessa_mantenuta: true }, no = { promessa_mantenuta: true, fuori_filo: [{ slide: 2, motivo: 'non serve' }] }, prompt = [];
  const gira = (risposte) => chiediScaletta('Walkman', '', { env: {}, gemini: async (p) => { prompt.push(p); return structuredClone(risposte.shift()); } });
  const meglio = structuredClone(pari); meglio.slide[1].titolo = 'Lo stereo restava chiuso in salotto con i genitori';
  assert.equal((await gira([pari, ok, meglio, ok])).slide[1].titolo, meglio.slide[1].titolo);
  assert.match(prompt[2], /titoli tutti lunghi uguali \(7, 6, 6, 6 parole\)/);
  const s = await gira([pari, ok, meglio, no, meglio, no]);
  assert.equal(s.slide[1].titolo, pari.slide[1].titolo); assert.equal(s.revisore, 'ok'); assert.equal(s.tentativi.length, 3);
});

test('copertina che non ferma su una slide già letta: si chiede di correggerla, e se non riesce esce segnata «con riserva»', async () => {
  const d = deck(), filo = { promessa_mantenuta: true, ferma: true, fuori_filo: [{ slide: 2, motivo: 'non serve' }] }, fiacca = { promessa_mantenuta: true, ferma: false, ferma_perche: 'annuncia e basta' };
  const risposte = [d, filo, d, fiacca, d, fiacca];
  const s = await chiediScaletta('Walkman', '', { env: {}, gemini: async () => structuredClone(risposte.shift()) });
  assert.equal(s.revisore, 'ok con riserva');
  assert.deepEqual(s.tentativi.map((x) => x.rilievi.length), [1, 1, 1]);
});

test('revisore: ogni frase porta quella della fonte; passa la sintesi, non ciò che dice di più', () => {
  const fonte = 'Il furgone è arrivato da solo a destinazione. Il primo acquirente potrebbe trovarsi con un furgone che fa poche strade, per ora. The van has no steering wheel and no pedals. Fabbricare un furgone è una cosa, gestire una flotta è un\'altra. Le norme variano stato per stato.';
  const s = { slide: [{ titolo: 'Rischia di restare fermo' }, { titolo: 'Non ha volante né pedali', testo: 'Costa 30.000 euro. Per ora potrebbe fare **poche strade**.' }, { titolo: 'Gestire una flotta è un altro mestiere', testo: 'Ha due posti.', domanda: 'Compreresti un furgone senza volante?' }], tesi: 'È arrivato a casa.', fatti: 'Le regole cambiano da stato a stato.' };
  const frasi = affermazioni(s);
  assert.deepEqual(frasi.map((f) => f.id), ['1a', '2a', '2b', '2c', '3a', '3b', '3c', '0a', '0b']); assert.equal(frasi[3].testo, 'Per ora potrebbe fare poche strade.'); assert.equal(frasi[6].domanda, true);
  // sinonimi, sintesi, traduzioni e due frasi insieme reggono; una citazione appena accorciata si riconosce lo stesso
  const buone = [
    { id: '2a', fonte: 'The van has no steering wheel and no pedals.', regge: true }, { id: '2c.', fonte: 'Il primo acquirente potrebbe trovarsi con un furgone che fa poche strade', regge: true },
    { id: '3A', fonte: 'Fabbricare un furgone è una cosa, gestire una flotta… un\'altra | Le norme variano stato per stato.', regge: true }, { id: '0b', fonte: 'Le norme variano stato per stato.', regge: true }];
  const j = (prove, x = {}) => ({ promessa_mantenuta: true, prove, ...x });
  assert.deepEqual(erroriRevisore(j(buone), 3, { fonte, frasi }), []);
  const prove = {}, e = erroriRevisore(j([...buone,
    { id: '1a', fonte: 'potrebbe trovarsi con un furgone che fa poche strade, per ora', regge: false, scarto: 'fermo non è poche strade' },
    { id: '0a', fonte: 'Il furgone è arrivato da solo a destinazione.', regge: false, scarto: 'a casa' },
    { id: '2b', fonte: null, regge: false }, { id: '3b', fonte: 'Il furgone porta due persone e un cane', regge: false }],
  { piu_largo: [{ slide: 1, testo: 'rischia di restare fermo', motivo: 'solo poche strade' }], certezza: [{ slide: 1, testo: 'rischia di restare fermo', fonte: 'potrebbe trovarsi con un furgone che fa poche strade' }], senza_fonte: [{ slide: 2, testo: 'costa 30.000 euro' }], didascalia: [{ testo: 'è arrivato a casa', motivo: 'a destinazione' }] }), 3, { fonte, frasi, prove });
  assert.equal(e.length, 3, 'la stessa frase non si contesta due volte');
  assert.match(e[0], /^slide 1: dice più della fonte: «Rischia di restare fermo»: la fonte dice «potrebbe .* per ora»: di troppo: fermo non è poche strade: cambia solo questa frase/);
  assert.match(e[1], /^slide 2: non è nella fonte: «Costa 30.000 euro\.»/);
  assert.match(e[2], /^didascalia: dice più della fonte.*correggi "tesi" o "fatti"$/);
  assert.deepEqual(e.map(tipoRilievo), ['slide 1 dice più della fonte', 'slide 2 senza fonte', 'didascalia dice più della fonte']);
  assert.match(prove.dubbie[0], /^slide 3: .*nella fonte non si trova/); assert.equal(prove.elenco.length, 8);
  assert.deepEqual(senzaProva(j(buone), frasi).map((f) => f.id), ['1a', '2b', '3b', '3c', '0a']);
  assert.match(PROMPT_REVISORE({ tema: 'T', ...s }, fonte), /NON servono le stesse parole/);
  assert.match(PROMPT_REVISORE({ tema: 'T', ...s }, fonte), /FRASI DA PROVARE[\s\S]*\n2b\. Costa 30\.000 euro\.\n[\s\S]*3c\. \[domanda\] Compreresti/);
  assert.doesNotMatch(PROMPT_REVISORE(deck()), /"prove"|FRASI DA PROVARE/, 'senza fonte non c\'è niente da provare');
});

test('revisore senza frasi di supporto: si richiede una volta, poi resta scritto che mancano', async () => {
  const fonti = 'Il Walkman di Sony esce nel 1979 a 150 dollari e pesa 390 grammi, senza altoparlante.', opz = { env: {}, articolo: true, fonti }, d = deck();
  const vuota = { promessa_mantenuta: true }, piena = { promessa_mantenuta: true, prove: [0, 1, 2, 3, 4].flatMap((n) => [...'abcdef'].map((c) => ({ id: n + c, fonte: 'esce nel 1979 a 150 dollari', regge: true }))) };
  const gira = async (risposte) => { const temp = []; const s = await chiediScaletta('Walkman', '', { ...opz, gemini: async (_p, o) => { temp.push(o.temperatura); return structuredClone(risposte.shift()); } }); return { s, temp }; };
  const a = await gira([d, vuota, piena]);
  assert.equal(a.s.revisore, 'ok'); assert.ok(a.s.tentativi[0].prove.affermazioni.length >= 7); assert.deepEqual(a.temp.slice(1), [0, 0], 'il revisore a temperatura 0');
  const b = await gira([d, vuota, vuota]);
  assert.equal(b.s.revisore, 'ok, prove incomplete'); assert.match(b.s.tentativi[0].prove.mancano[0], /^1a\. /);
});

test('ritocchi: stesso verbo in due titoli e stessa espressione in didascalia', () => {
  const t = (...titoli) => ({ slide: titoli.map((titolo) => ({ titolo })) });
  assert.match(verboRipetuto(t('Il furgone rischia di fare poche strade', 'Arriva da solo', 'Le regole rischiano di bloccarlo')), /«rischia» \(slide 1\) e «rischiano» \(slide 3\)/);
  assert.equal(verboRipetuto(t('Il furgone rischia poco', 'Le regole cambiano', 'Costa troppo', 'La costa è lontana')), '');
  assert.match(didascaliaRipetuta({ tesi: 'Il furgone a due posti è arrivato da solo.', fatti: 'La vettura a due posti non ha pedali.' }), /«a due posti» c'è due volte/);
  assert.equal(didascaliaRipetuta({ tesi: 'Il furgone di Matt Holm è arrivato.', fatti: 'La consegna di Matt Holm vale come segnale.' }), '');
  assert.deepEqual(ritocchi(t('Uno', 'Due furgoni bianchi arrivano', 'Tre')), []);
});

test('Shop, 4 ritocchi: porte e cavi, cifra del prezzo, ultima pagina, tempi in didascalia', () => {
  const base = { prodotto: 'Batteria Prova 20.000 mAh', nome_pulito: 'Batteria Prova · 20.000 mAh', tipo: 'elettronica', prezzo: '59,99 €', prezzo_barrato: '69,99 €', sconto: '-14%', gancio: 'Un computer acceso anche in treno', descrizione: 'Tiene acceso il portatile quando la presa è lontana.',
    dati: [{ etichetta: 'Capacità', valore: '20.000 mAh' }, { etichetta: 'Porte USB-C', valore: '1' }, { etichetta: 'Porte USB-A', valore: '1' }, { etichetta: 'Cavi integrati', valore: '2 USB-C' }],
    pro: ['Con i cavi integrati ricarichi in USB-C senza portare altri cavi'], contro: ['A 59,99 € costa troppo per il solo telefono'], fonte_giudizi: ['dati'], per_chi: '', verdetto: 'Conviene a chi lavora in viaggio col portatile. Non serve a chi resta vicino a una presa.',
    caption: 'Il cavo è già attaccato alla scocca. #batteria #viaggio #computer', titoli: { prodotto: 'Il portatile resta acceso', scheda: 'Le porte e i cavi che trovi', prezzo: 'Una presa che entra nello zaino', pro_contro: 'I cavi aiutano, il prezzo pesa', chiusura: 'Per chi lavora in treno' } };
  const e = (x) => validaScheda(normalizzaScheda({ ...base, ...x }, 1)).join('\n');
  assert.equal(e({}), '');
  const dati = (...righe) => ({ dati: [base.dati[0], ...righe.map(([etichetta, valore]) => ({ etichetta, valore }))] });
  assert.match(e(dati(['Porte totali', '3 USB-C, due sono cavi integrati'], ['Cavi integrati', '2 USB-C'])), /conta insieme porte e cavi integrati/);
  assert.match(e(dati(['Porte', '1 USB-C e 1 USB-A'], ['Cavi integrati', '2 USB-C'])), /due tipi di porta in una riga/);
  assert.equal(e(dati(['Porta USB-C', '1'], ['Porta USB-A', '1'], ['Cavi integrati', '2 USB-C'])), '', '«le porte» nel titolo, «Porta» nei dati');
  assert.match(e({ pro: ['I due cavi integrati eliminano l\'esigenza di portare cavetti separati'] }), /pro 1: «cavetti separati» vale solo per chi usa il tipo di cavo integrato/);
  assert.match(e({ descrizione: 'Ricarichi in USB-C senza portare cavi.', ...dati(['Peso', '600 g'], ['Potenza', '65W']), titoli: { ...base.titoli, scheda: 'Pesa come un libro' }, pro: ['Pesa meno di un portatile da 1 kg'] }), /descrizione: «senza portare cavi»/, 'cavi integrati non dichiarati');
  for (const prezzo of ['59,99 € per lavorare in treno', 'Il 14% in meno di prima']) assert.match(e({ titoli: { ...base.titoli, prezzo } }), /titoli\.prezzo: ripete una cifra/, prezzo);
  assert.match(e({ verdetto: 'Costa troppo per il solo telefono, 59,99 €. Non serve a chi ha il solo telefono.' }), /verdetto: ripete contro 1/);
  const veloce = 'Porta il portatile al 50% in 33 minuti. Il cavo regge 20.000 piegature.';
  assert.match(e({ caption: veloce }), /caption: «50%» non è nei dati[\s\S]*«33 minuti»/);
  assert.equal(e({ caption: veloce, citazioni: ['Charge to 50% in just 33 min', 'Tested for 20,000 bends'] }), '', 'con la frase della scheda sì');
});
