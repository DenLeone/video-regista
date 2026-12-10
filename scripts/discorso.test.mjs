import assert from 'node:assert/strict';
import { test } from 'node:test';
import { _discorsoPerTest, daAccorciare, durataChiesta, minimoDiscorso, riapplicaParole, unisciParole } from './regista.mjs';

// ⏱️ 16/11, due recensioni (tastiera e microfono): il brief della squadra chiedeva 28–45 s (regole dell'Analista), l'AI
// aveva accorciato il discorso a ~40 s e il Regista, vedendo tolto più del 30%, aveva rimesso TUTTO il parlato.
const ANALISTA = `Stile: Cinematico

Dai numeri dei social (📊 Analista), tienine conto:
- Montato finale tra 28 e 45 secondi: oltre il minuto il pubblico cala.
- Primi 2 secondi: il prodotto già in funzione.
- Tagli ogni 2-3 secondi, niente pause.`;

test('la durata chiesta nel brief si legge, i «primi 2 secondi» no', () => {
  assert.deepEqual(durataChiesta(ANALISTA), [28, 45]);
  assert.deepEqual(durataChiesta('Collab FIFINE, deve vendere: 35–50 s, prezzo in apertura'), [35, 50]);
  assert.deepEqual(durataChiesta('video da 30-60s'), [30, 60]);
  assert.deepEqual(durataChiesta('un video di 1-2 minuti'), [60, 120]);
  assert.equal(durataChiesta('Primi 2 secondi forti. Tagli ogni 2-3 secondi.'), null);
  assert.equal(durataChiesta('Stile: Kal'), null);
  assert.equal(durataChiesta(''), null);
});

// ⏱️ 17/11: «Mantieni i video sotto i 40 secondi» (Analista) non era una durata: video da 3–4 minuti
test('il solo tetto («sotto i 40 secondi», «massimo 45 s») diventa una durata', () => {
  assert.deepEqual(durataChiesta('- Mantieni i video sotto i 40 secondi per evitare cali drastici di attenzione.'), [28, 40]);
  assert.deepEqual(durataChiesta('massimo 45 s'), [31, 45]);
  assert.deepEqual(durataChiesta('non più di 60 secondi'), [42, 60]);
  assert.equal(durataChiesta('mostra il gadget nei primi 2 secondi'), null);
  assert.equal(durataChiesta('Taglia i respiri sotto i 2 secondi'), null);
  // il taglio dell'AI a 42 s di un discorso da 233 s ora vale (prima: minimo 163 s, tornava tutto)
  assert.ok(minimoDiscorso(233, [28, 40]) <= 42);
});

test('il minimo da tenere: 70% del discorso, o 3/4 della durata chiesta se il brief vuole un video più corto', () => {
  assert.equal(minimoDiscorso(156, [28, 45]), 21);
  assert.ok(Math.abs(minimoDiscorso(156, null) - 109.2) < 1e-9);
  // discorso già corto quanto il brief: vale il 70%
  assert.equal(daAccorciare(50, [35, 50]), false);
  assert.equal(minimoDiscorso(50, [35, 50]), 35);
});

// una recensione di una tastiera: 14 frasi da 5,7 s (≈ 80 s), pause di 0,3 s
const testi = [
  'Ecco la Ajax K1, la prima tastiera completamente bianca che prendo.',
  'Il gioco di luce preimpostato è azzurrino,',
  'sembra ghiaccio che si scontra.',
  'La pecca più grande è che',
  'non ha il tre mode, solo USB Type-C.',
  'Come feeling di battitura è clicky.',
  'Non è il mio tipo di tastiera ma mi piace da morire.',
  'Il costo è ottimo, non costa tanto.',
  "C'è il knob in alluminio per il volume.",
  'Potete personalizzare tutto dal software.',
  'Potete scegliere quali tasti illuminare.',
  'Ad esempio solo quelli che vi servono perché',
  'giocate solo con quelli.',
  'Come tastiera è assolutamente consigliata.',
];
function analisiDi(righe) {
  const frasi = righe.map((testo, i) => ({ id: `F${String(i + 1).padStart(3, '0')}`, principale: 'A', inizio: i * 6, fine: i * 6 + 5.7, testo }));
  const parole = frasi.flatMap((f) => {
    const w = f.testo.split(' '), passo = (f.fine - f.inizio) / w.length;
    return w.map((x, j) => ({ w: x, s: +(f.inizio + j * passo).toFixed(3), e: +(f.inizio + (j + 0.9) * passo).toFixed(3) }));
  });
  return { fps: 30, sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: righe.length * 6, orient: 'v', parole }], frasi };
}
const regiaCon = (ids, extra = {}) => ({ titolo: 'Tastiera', sequenza: ids.map((frase) => ({ frase, camera: 'A' })), keywords: [], ...extra });
const ids = (seq) => seq.filter((x) => x.frase).map((x) => x.frase);

test('brief da 28–45 s: il taglio dell\'AI a ~40 s resta (prima tornava tutto il parlato)', () => {
  const tenute = ['F001', 'F002', 'F003', 'F004', 'F005', 'F008', 'F014'];
  const r = _discorsoPerTest(analisiDi(testi), regiaCon(tenute), { brief: ANALISTA });
  assert.deepEqual(ids(r.sequenza), tenute);
  assert.equal(r.discorso.troppo, null);
  assert.equal(r.discorso.tenute, 7);
  assert.ok(r.piano.clips.length < 14);
});

test('senza durata nel brief, un taglio oltre il 30% non vale ancora: resta il discorso intero, ma si dice perché', () => {
  const r = _discorsoPerTest(analisiDi(testi), regiaCon(['F001', 'F002', 'F003', 'F004', 'F005', 'F008', 'F014']));
  assert.equal(ids(r.sequenza).length, 14);
  assert.match(r.discorso.troppo, /teneva 40 s su 80.*sotto il minimo di 56 s/);
});

test('anche col brief corto, un taglio sotto i 3/4 della durata minima non vale', () => {
  const r = _discorsoPerTest(analisiDi(testi), regiaCon(['F001', 'F008', 'F014']), { brief: ANALISTA });
  assert.equal(ids(r.sequenza).length, 14);
  assert.match(r.discorso.troppo, /sotto il minimo di 21 s/);
});

test('con il modello di riserva (lite) il discorso resta intero, come prima', () => {
  const r = _discorsoPerTest(analisiDi(testi), regiaCon(['F001', 'F002', 'F003', 'F008', 'F014']), { brief: ANALISTA, modello: 'gemini-3.5-flash-lite' });
  assert.equal(ids(r.sequenza).length, 14);
  assert.equal(r.discorso.riserva, true);
});

test('discorso accorciato: un pezzo che resta appeso («…perché») senza la sua continuazione esce', () => {
  const r = _discorsoPerTest(analisiDi(testi), regiaCon(['F001', 'F002', 'F003', 'F008', 'F009', 'F012', 'F014']), { brief: ANALISTA });
  assert.deepEqual(ids(r.sequenza), ['F001', 'F002', 'F003', 'F008', 'F009', 'F014']);
});

test('un pezzo appeso resta se dopo c\'è la sua continuazione, anche oltre un «ehm» tolto o una pausa lunga', () => {
  const righe = ['Ecco il microfono nuovo, tutto bianco.', 'La cosa che mi piace è che', 'ehm', 'si sente benissimo anche in cuffia.', 'Il prezzo è di cinquanta euro.', 'Per me è promosso.'];
  const r = _discorsoPerTest(analisiDi(righe), regiaCon(['F001', 'F002', 'F004', 'F005', 'F006']));
  assert.deepEqual(ids(r.sequenza), ['F001', 'F002', 'F004', 'F005', 'F006']);
  // correzione (niente sequenza di partenza): «…che» [1,5 s di pausa] «si sente…» è sempre il filo giusto
  const a = analisiDi(['Ecco il microfono nuovo, tutto bianco.', 'La cosa che mi piace è che', 'si sente benissimo anche in cuffia.', 'Il prezzo è di cinquanta euro.', 'Per me è promosso.']);
  a.frasi[2].inizio += 1.5;
  const c = _discorsoPerTest(a, regiaCon(['F001', 'F002', 'F003', 'F004', 'F005']), { nuova: true, correzione: true });
  assert.deepEqual(ids(c.sequenza), ['F001', 'F002', 'F003', 'F004', 'F005']);
});

test('l\'ultimo pezzo appeso non esce: la chiusura la sistema risolviRegia', () => {
  const righe = ['Ecco il microfono nuovo, tutto bianco.', 'Si sente benissimo anche in cuffia.', 'Il prezzo è di cinquanta euro.', 'Per me è promosso e', 'lo consiglio a tutti.'];
  const r = _discorsoPerTest(analisiDi(righe), regiaCon(['F001', 'F002', 'F003', 'F004']));
  assert.ok(ids(r.sequenza).includes('F004'));
});

test('"Solo render" e macchine dei pezzi montano la regia salvata così com\'è', () => {
  const salvata = _discorsoPerTest(analisiDi(testi), regiaCon(['F001', 'F002', 'F003', 'F008', 'F009', 'F012', 'F014']), { brief: ANALISTA });
  const dopo = _discorsoPerTest(analisiDi(testi), { ...regiaCon([]), sequenza: salvata.sequenza, discorso: true }, { nuova: false });
  assert.deepEqual(ids(dopo.sequenza), ids(salvata.sequenza));
  assert.equal(dopo.piano.testo, salvata.piano.testo);
});

test('le parole corrette dalla prova di lettura tornano anche su un piano rifatto dalla regia (Ajax → Ajazz)', () => {
  const salvate = unisciParole([{ sbagliata: 'Ajax', giusta: 'Ajaz' }], [{ sbagliata: 'Ajax', giusta: 'Ajazz' }, { sbagliata: 'Pro', giusta: 'AirPods Pro' }, { sbagliata: 'due parole', giusta: 'x' }]);
  assert.deepEqual(salvate, [{ sbagliata: 'Ajax', giusta: 'Ajazz' }]);
  const regia = { ...regiaCon(['F001', 'F002', 'F003', 'F008', 'F014']), parole_corrette: salvate };
  const { piano } = _discorsoPerTest(analisiDi(testi), regia, { nuova: false });
  assert.match(piano.testo, /Ajax/);
  riapplicaParole(piano, regia);
  riapplicaParole(piano, regia); // due volte: stesso risultato
  assert.match(piano.testo, /Ecco la Ajazz K1/);
  assert.ok(piano.parole.some((p) => /^Ajazz/.test(p.w)) && !piano.parole.some((p) => /^Ajax/.test(p.w)));
});

// ⏱️ 17/11 (Denis): «video prodotti su quelle tempistiche, video approfondimento anche molto di più»
test('la durata per tipo di video: brief > stile > formula dello stile > numeri generali', async () => {
  const { sceltaDurata, briefPerAI } = await import('./regista.mjs');
  const brief = 'Stile: Ultra\n\nDai numeri dei social di Denis (📊 Analista), tienine conto:\n- Mantieni i video sotto i 40 secondi.\n- Taglia i respiri.';
  // recensione senza formula: vale la regola generale
  assert.deepEqual(sceltaDurata(brief).durata, [28, 40]);
  // la formula dello stile vince sulla regola generale
  assert.deepEqual(sceltaDurata(brief, { formula: '- Struttura: 30-35 secondi massimi' }).durata, [30, 35]);
  // approfondimento (Impact): «Durata: libera» ignora la regola generale e la formula non serve
  const libera = sceltaDurata(brief, { stile: 'Durata: libera\nRitmo dei tagli: jump cut' });
  assert.equal(libera.durata, null);
  assert.match(libera.da, /libera/);
  // una durata scritta nello stile vale
  assert.deepEqual(sceltaDurata(brief, { stile: 'Durata: 60–90 secondi' }).durata, [60, 90]);
  // quella scritta da Denis nel brief vince su tutto
  assert.deepEqual(sceltaDurata(`Stile: Impact, 45-60 secondi\n${brief.slice(13)}`, { stile: 'Durata: libera' }).durata, [45, 60]);
  // all'AI le regole dei numeri non arrivano nel brief (3/12: stanno nella loro sezione del prompt, sotto brief e stile,
  // vedi analista-regia.test.mjs) e la durata arriva solo come numero
  assert.doesNotMatch(briefPerAI(brief), /40 secondi|Taglia i respiri|Analista/);
  assert.match(briefPerAI(brief), /^Stile: Ultra$/);
});

test('«solo silenzi» (Denis, 30/11): conta come «senza tagli» e tiene tutte le frasi', async () => {
  const { senzaTagli, soloSilenzi, modoDiscorso } = await import('./regista.mjs');
  assert.equal(soloSilenzi('Stile: Elaborato. Solo silenzi.'), true);
  assert.equal(senzaTagli('Stile: Elaborato. Solo silenzi.'), true);
  assert.equal(modoDiscorso(3, 'Solo silenzi'), true);
  assert.equal(soloSilenzi('Stile: Elaborato. Senza tagli.'), false);
});

test('«già montato da me» (Denis, 8/12, AIDEN): solo scritte sopra, il resto del suo montaggio non si tocca', async () => {
  const { giaMontato, senzaTagli, rifiutaMotion } = await import('./regista.mjs');
  const { richiestaMusica } = await import('./musica.mjs');
  const { leggiFilm } = await import('./film-finish.mjs');
  const brief = 'Stile: KalOrizzontale. Senza tagli. Già montato da me.\nMusica: no\nMotion graphic: no\nFilm look: no';
  assert.equal(giaMontato(brief), true);
  assert.equal(senzaTagli(brief), true);
  assert.equal(rifiutaMotion(brief), true);
  assert.equal(richiestaMusica(brief), null);
  assert.equal(leggiFilm(brief)?.acceso, false);
  assert.equal(giaMontato('Stile: KalOrizzontale. Audio pronto.'), false);
});

// ⏸️ Pausa prima del dato (Style Guide 4, 3/12): prima di un numero o di un prezzo resta un respiro fino a 300 ms,
// preso solo dal silenzio vero del girato. Le altre pause non cambiano, e nel gancio (primi 3 s) niente.
test('pausa prima del dato: la frase col numero parte un po\' prima, solo nel silenzio, mai nel gancio', async () => {
  const { apreConDato, PAUSA_DATO, risolviRegia } = await import('./regia.mjs');
  assert.ok(apreConDato('Novanta euro, non di più.'));
  assert.ok(apreConDato('Costa 90 €.'));
  assert.ok(apreConDato('40% in meno.'));
  assert.ok(!apreConDato('Uno dei migliori.'));
  assert.ok(!apreConDato('Il cinturino è comodo.'));
  const frase = (id, inizio, testo) => {
    const w = testo.split(' ').map((x, i) => ({ w: x, s: +(inizio + 0.05 + i * 0.35).toFixed(2), e: +(inizio + 0.05 + i * 0.35 + 0.3).toFixed(2) }));
    return { f: { id, principale: 'A', inizio, fine: +(w.at(-1).e + 0.1).toFixed(2), testo }, w };
  };
  const tutte = [frase('F001', 0, 'Ecco il nuovo orologio.'), frase('F002', 3, 'La batteria dura tanto.'), frase('F003', 6, 'Lo schermo si vede.'),
    frase('F004', 9, 'Costa novanta euro.'), frase('F005', 12, 'Novanta euro davvero.')];
  const an = { fps: 30, cartella: 'P', frasi: tutte.map((x) => x.f),
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 20, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w) }] };
  const seq = (ids) => ({ titolo: 'P', sequenza: ids.map((frase) => ({ frase, camera: 'A' })) });
  const inizi = (r) => r.piano.clips.map((c) => c.start);
  // F004 dopo F003: tra le parole c'erano 0,15 s → parte prima, fino a 0,30 s di respiro
  const r = risolviRegia(seq(['F001', 'F002', 'F003', 'F004']), an);
  // 4/12: ogni pezzo parte almeno 0,15 s prima della prima parola (le parole qui partono 0,05 s dopo l'inizio della frase)
  assert.deepEqual(inizi(r).slice(0, 3), [0, 2.9, 5.9], 'le frasi senza dato: solo il margine prima della prima parola');
  const c4 = r.piano.clips[3];
  assert.ok(c4.start < 9 && c4.start >= 9 - PAUSA_DATO, `F004 parte a ${c4.start}`);
  const respiro = (r.piano.clips[2].end - tutte[2].w.at(-1).e) + (tutte[3].w[0].s - c4.start);
  assert.ok(respiro <= PAUSA_DATO + 1 / 30 + 1e-9 && respiro >= 0.25, `respiro ${respiro}`);
  // nel gancio no: F005 subito dopo F001 cade a ~1,8 s
  assert.deepEqual(inizi(risolviRegia(seq(['F001', 'F005']), an)), [0, 11.9]); // solo il margine di 0,15 s, niente pausa del dato
  // mai sopra la frase prima nel file: F002 finisce a 4,4, F004 non può partire prima
  const stretta = { ...an, frasi: an.frasi.map((f) => (f.id === 'F003' ? { ...f, fine: 8.97 } : f)) };
  const s4 = risolviRegia(seq(['F001', 'F002', 'F003', 'F004']), stretta).piano.clips[3].start;
  assert.ok(s4 >= 8.96 && s4 <= 9, `nessun silenzio libero: mai prima della fine di F003 (8,97), parte a ${s4}`);
});

// ✂️🔁 Denis 4/12 (render vero di Viral): «qua[no]» mozzato in chiusura, «il parallelo con l'ultima, il parallelo con
// l'ultima cena» rimasto, «invitati ad Israele, completamente, | vitto e alloggio» con un pezzo tolto in mezzo alla frase
test('margini: +0,15 s prima e dopo, +0,45 s in chiusura, mai oltre il file né dentro le parole vicine', async () => {
  const { margini, CODA_CHIUSURA, TESTA_APERTURA } = await import('./controlli-video.mjs');
  const prima = { s: 1.05, e: 1.3 }, ultima = { s: 1.6, e: 1.95 };
  assert.deepEqual(margini({ inizio: 1, fine: 2, prima, ultima, dDopo: 3, durata: 10 }), { inizio: 0.9, fine: 2.1 });
  assert.deepEqual(margini({ inizio: 1, fine: 1.95, prima, ultima, dDopo: 3, durata: 10, coda: CODA_CHIUSURA }), { inizio: 0.9, fine: 2.4 });
  // fine del file: la coda si ferma lì
  assert.equal(margini({ inizio: 1, fine: 1.95, prima, ultima, durata: 2.1, coda: CODA_CHIUSURA }).fine, 2.1);
  // parola dopo a 2,15: la coda si ferma a metà della pausa (2,05), mai dentro la parola
  assert.equal(margini({ inizio: 1, fine: 1.95, prima, ultima, dDopo: 2.15, durata: 10, coda: CODA_CHIUSURA }).fine, 2.05);
  // parola prima che finisce a 0,95: la testa si ferma a 1,0; apertura del video 0,1 s
  assert.equal(margini({ inizio: 1.05, fine: 2, prima, ultima, dPrima: 0.95, durata: 10 }).inizio, 1);
  assert.equal(margini({ inizio: 1.05, fine: 2, prima, ultima, durata: 10, testa: TESTA_APERTURA }).inizio, 0.95);
  // solo allargare: bordi già larghi restano
  assert.deepEqual(margini({ inizio: 0.5, fine: 2.8, prima, ultima, durata: 10 }), { inizio: 0.5, fine: 2.8 });
});

test('false partenze: 2–5 parole ridette subito, o un pezzo che è solo l\'inizio del successivo', async () => {
  const { falsaPartenza, prefissoTroncato } = await import('./controlli-video.mjs');
  const t = (x) => x.split(' ');
  assert.deepEqual(falsaPartenza(t('il parallelo con lultima il parallelo con lultima cena ci sta')), { da: 0, n: 4 });
  assert.deepEqual(falsaPartenza(t('secondo me il prezzo il prezzo è giusto')), { da: 2, n: 2 });
  assert.equal(falsaPartenza(t('no no è giusto così')), null, 'una parola sola ripetuta resta');
  assert.equal(falsaPartenza(t('il prezzo è giusto e il prezzo conta')), null, 'ripetute ma non di seguito');
  assert.ok(prefissoTroncato(t('il parallelo con lultima'), t('il parallelo con lultima cena ci sta')));
  assert.ok(!prefissoTroncato(t('il parallelo'), t('il parallelo')), 'il secondo deve continuare');
  assert.ok(!prefissoTroncato(t('il'), t('il parallelo con')), 'almeno 2 parole');
  assert.ok(!prefissoTroncato(t('uno due tre quattro cinque sei'), t('uno due tre quattro cinque sei sette')), 'al massimo 5 parole');
});

test('regia: false partenze tolte, pezzo dopo la virgola rimesso, ultima parola con 0,45 s di coda', async () => {
  const { risolviRegia } = await import('./regia.mjs');
  const frase = (id, inizio, testo) => {
    const w = testo.split(' ').map((x, i) => ({ w: x, s: +(inizio + 0.05 + i * 0.35).toFixed(2), e: +(inizio + 0.05 + i * 0.35 + 0.3).toFixed(2) }));
    return { f: { id, principale: 'A', inizio, fine: +(w.at(-1).e + 0.05).toFixed(2), testo }, w };
  };
  const tutte = [frase('F001', 0, 'Il prezzo è ottimo.'), frase('F002', 3, 'Il parallelo con l\'ultima, il parallelo con l\'ultima cena ci sta.'),
    frase('F003', 8, 'Siamo stati invitati, completamente,'), frase('F004', 9.9, 'vitto e alloggio pagati.'), frase('F005', 13, 'Ci torno qua.'),
    frase('F006', 16, 'Il bello è'), frase('F007', 17.6, 'Il bello è che costa poco.')];
  const an = { fps: 30, cartella: 'P', frasi: tutte.map((x) => x.f),
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 19.95, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w) }] };
  const seq = (ids) => ({ titolo: 'P', sequenza: ids.map((frase) => ({ frase, camera: 'A' })) });

  // dentro F002: «Il parallelo con l'ultima,» esce, si riparte dal secondo «il»
  let r = risolviRegia(seq(['F001', 'F002', 'F005']), an);
  assert.ok(r.avvisi.some((a) => /F002: tolta la falsa partenza «Il parallelo con l'ultima,»/.test(a)), r.avvisi.join(' | '));
  const c2 = r.piano.clips[1], secondoIl = tutte[1].w[4];
  // si parte nella pausa tra il primo «l'ultima,» e il secondo «il» (qui solo 0,05 s: il taglio cade a metà)
  assert.ok(c2.start >= tutte[1].w[3].e && c2.start < secondoIl.s, `F002 parte a ${c2.start}`);
  // chiusura: l'ultima parola («qua.») ha almeno 0,45 s dopo la fine di Whisper
  const ultimaClip = r.piano.clips.at(-1), qua = tutte[4].w.at(-1);
  assert.ok(ultimaClip.end >= qua.e + 0.45 - 1 / 30, `chiusura a ${ultimaClip.end}, «qua» finisce a ${qua.e}`);

  // F003 finisce con la virgola: l'AI salta F004 → il seguito torna, il parlato non si riassume con le forbici
  r = risolviRegia(seq(['F001', 'F003', 'F005']), an);
  assert.deepEqual(r.piano.clips.map((c) => c.start).length, 4);
  assert.ok(r.avvisi.some((a) => /F003 continuata con F004/.test(a)), r.avvisi.join(' | '));

  // F006 («Il bello è») è solo l'inizio di F007: esce
  r = risolviRegia(seq(['F001', 'F006', 'F007']), an);
  assert.equal(r.piano.clips.length, 2);
  assert.ok(r.avvisi.some((a) => /F006: falsa partenza ridetta in F007/.test(a)), r.avvisi.join(' | '));
  // l'ultima clip non va oltre la fine del file
  assert.ok(r.piano.clips.at(-1).end <= 19.95 + 1e-9);
});

test('ripetizione nascosta da Whisper: parola corta lunga più di 0,8 s (Gita, 4/12), mai le pause tra le parole', async () => {
  const { parolaBuco } = await import('./controlli-video.mjs');
  const w = (x, s, e) => ({ w: x, s, e });
  // la «E» di Gita: 1,54 s, dentro c'era «il parallelo con l'ultima,» ridetto
  assert.equal(parolaBuco([w('E', 51.86, 53.4), w('il', 53.4, 53.5), w('parallelo', 53.5, 53.96)]), 0);
  assert.equal(parolaBuco([w('Completamente.', 19.37, 20.41)]), -1, 'parola lunga di suo: resta');
  assert.equal(parolaBuco([w('ci', 1, 1.2), w('sta.', 3.5, 3.7)]), -1, 'una pausa tra due parole non conta');
  assert.equal(parolaBuco([w('30', 1, 2)]), -1, 'le cifre non sono parole corte');

  const { risolviRegia } = await import('./regia.mjs');
  // parole vere di Gita (F014 + F015)
  const p14 = [w('E', 51.86, 53.4), w('il', 53.4, 53.5), w('parallelo', 53.5, 53.96), w('con', 53.96, 54.08), w("l'ultima", 54.08, 54.44),
    w('cena', 54.44, 54.7), w('ci', 54.7, 55.12), w('sta.', 55.12, 55.44)];
  const p15 = [w("L'unico", 56.8, 57.1), w('problema', 57.1, 57.46), w('è', 57.46, 57.54), w('che', 57.54, 57.64), w('lì', 57.64, 57.74),
    w('almeno', 57.74, 58.02), w('i', 58.02, 58.14), w('30', 58.14, 58.46), w('denari', 58.46, 58.82), w('erano', 58.82, 58.98),
    w('dichiarati', 58.98, 59.52), w('qua.', 59.52, 59.98)];
  const an = { fps: 30, cartella: 'G', frasi: [
    { id: 'F014', principale: 'A', inizio: 51.765, fine: 55.73, testo: "E il parallelo con l'ultima cena ci sta." },
    { id: 'F015', principale: 'A', inizio: 56.66, fine: 59.92, testo: "L'unico problema è che lì almeno i 30 denari erano dichiarati qua." }],
  sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 61.73, orient: 'v', voce: 'a.wav', parole: [...p14, ...p15, w('Grazie.', 61.82, 62.16)] }] };
  const r = risolviRegia({ titolo: 'G', sequenza: [{ frase: 'F014', camera: 'A' }, { frase: 'F015', camera: 'A' }] }, an);
  assert.ok(r.avvisi.some((a) => /F014: tolta «E» lunga 1\.5 s/.test(a)), r.avvisi.join(' | '));
  const c = r.piano.clips[0];
  assert.ok(c.start >= 53.4 - 0.05 && c.start < 53.5, `F014 parte a ${c.start}: dopo la «E» lunga, entro il primo «il»`);
  assert.ok(r.piano.clips.at(-1).end >= 59.98 + 0.45 - 1 / 30, 'la chiusura tiene la sua coda');
});

test('chiusura a volto scoperto: sull\'ultima frase niente card né schermate (Gita, 4/12: «30 DENARI» sul nero)', async () => {
  const { chiusuraScoperta } = await import('./regia.mjs');
  const v = (start, dur, extra = {}) => ({ file: 'a.mp4', start: 0, end: dur, orient: 'v', audio: { file: 'a.wav', start }, ...extra });
  // come Gita: …, F014 (con la card dell'Ultima Cena), F015 tagliata in due clip di seguito (56,65 + 1,75 = 58,40)
  const piano = { clips: [v(0, 31.134), v(51.71, 4.033, { inserto: { file: 'img.jpg' } }), v(56.65, 1.75), v(58.4, 2.017)],
    schermate: [{ at: 0, dur: 3, tipo: 'titolo', gancio: true }, { at: 19.43, dur: 2.8, tipo: 'lista' },
      { at: 33, dur: 3, tipo: 'titolo' }, { at: 36.367, dur: 3, tipo: 'parola', testo: '30 DENARI *DICHIARATI*' }] };
  const n = chiusuraScoperta(piano);
  const da = 31.134 + 4.033; // l'ultima frase parte qui
  assert.equal(n, 2);
  assert.ok(!piano.schermate.some((s) => s.tipo === 'parola'), '«30 DENARI» sull\'ultima frase esce');
  const t = piano.schermate.find((s) => s.at === 33);
  assert.ok(Math.abs(t.at + t.dur - da) < 1e-6, 'quella che ci entra si accorcia fino all\'ultima frase');
  assert.ok(piano.clips[1].inserto, 'la card della frase prima resta');
  assert.equal(piano.schermate.filter((s) => s.gancio || s.tipo === 'lista').length, 2);
  // card sull'ultima frase: esce; un B-roll in coda non conta come ultima frase
  const p2 = { clips: [v(0, 3), v(3, 2, { inserto: { file: 'x.jpg' } }), { ...v(9, 2), broll: true, audio: undefined }], schermate: [] };
  assert.equal(chiusuraScoperta(p2), 1);
  assert.ok(!p2.clips[1].inserto);
  // «senza tagli»: tutto il sonoro di seguito in una clip da 40 s → solo gli ultimi 6 s restano scoperti
  const p3 = { clips: [v(0, 40)], schermate: [{ at: 10, dur: 3, tipo: 'lista' }, { at: 35, dur: 3, tipo: 'titolo' }] };
  chiusuraScoperta(p3);
  assert.deepEqual(p3.schermate.map((s) => [s.at, s.dur]), [[10, 3]]);
});

test('testo montato ↔ pezzi: la frase scritta nel testo ma mancante tra i pezzi rientra al suo posto, senza doppioni (Gita, 4/12)', async () => {
  const { ricuciTesto, risolviRegia } = await import('./regia.mjs');
  // frasi, pezzi e testo veri del giro di Gita che aveva perso F008
  const frasi = [['F001', 1.445, 'E il dipinto più bello del 2026 raffigura 13 persone a cena.'], ['F002', 5.995, "Non è l'ultima cena, in questo caso,"],
    ['F003', 8.64, 'ma sono 13 influencer della stessa area politica che'], ['F004', 12.15, 'vengono invitati ad Israele e ci'],
    ['F005', 15.31, 'tengono a sottolineare che non è pagato'], ['F006', 17.93, 'il viaggio, ma è completo...'], ['F007', 20.93, 'che'],
    ['F008', 22.515, 'non sono pagati loro, ma è pagato il viaggio.'], ['F009', 26.21, 'Completamente. Ditto alloggio. Più trasferimento.'],
    ['F010', 30, "Di persone che già erano d'accordo con le opinioni espresse."],
    ['F011', 35.075, "Piccolo conflitto di interessi, però non c'è scritto invited by, non è obbligatorio, vero?"],
    ['F012', 42.085, 'Comunque sì è abbastanza divertente.'], ['F013', 49.87, "E il parallelo con l'ultima cena ci sta."],
    ['F014', 51.765, "E il parallelo con l'ultima cena ci sta."], ['F015', 56.66, "L'unico problema è che lì almeno i 30 denari erano dichiarati qua."]]
    .map(([id, inizio, testo]) => ({ id, inizio, fine: inizio + 2, testo, principale: 'A' }));
  const testo = "E il dipinto più bello del 2026 raffigura 13 persone a cena. Non è l'ultima cena, in questo caso, ma sono 13 influencer della stessa area politica che vengono invitati ad Israele. Non sono pagati loro, ma è pagato il viaggio. Completamente. Vitto alloggio. Più trasferimento. Di persone che già erano d'accordo con le opinioni espresse. Piccolo conflitto di interessi, però non c'è scritto invited by, non è obbligatorio, vero? E il parallelo con l'ultima cena ci sta. L'unico problema è che lì almeno i 30 denari erano dichiarati qua.";
  const seq = (ids) => ids.map((frase) => ({ frase }));
  const s = seq(['F001', 'F002', 'F003', 'F004', 'F009', 'F010', 'F011', 'F014', 'F015']);
  assert.deepEqual(ricuciTesto(s, frasi, testo), ['F008'], 'F013 (uguale a F014, detta una volta nel testo) non rientra');
  assert.deepEqual(s.map((x) => x.frase), ['F001', 'F002', 'F003', 'F004', 'F008', 'F009', 'F010', 'F011', 'F014', 'F015']);
  // già presente, anche divisa in due pezzi: niente doppione
  const divisa = [...seq(['F001', 'F002', 'F003', 'F004']), { frase: 'F008', aIdx: 2 }, { frase: 'F008', daIdx: 4 }, ...seq(['F009', 'F010', 'F011', 'F014', 'F015'])];
  assert.deepEqual(ricuciTesto(divisa, frasi, testo), []);
  // parafrasata nel testo («pagano il viaggio»): non combacia, resta fuori
  const s2 = seq(['F004', 'F009']);
  assert.deepEqual(ricuciTesto(s2, frasi, 'vengono invitati ad Israele. Non pagano loro, pagano il viaggio. Completamente.'), []);
  // senza testo montato o «senza tagli»: niente
  assert.deepEqual(ricuciTesto(seq(['F004']), frasi, undefined), []);
  // dentro risolviRegia: la frase torna e c'è l'avviso
  const parole = frasi.flatMap((f) => f.testo.split(' ').map((x, i) => ({ w: x, s: +(f.inizio + 0.05 + i * 0.12).toFixed(2), e: +(f.inizio + 0.05 + i * 0.12 + 0.1).toFixed(2) })));
  const an = { fps: 30, cartella: 'G', frasi: frasi.map((f) => ({ ...f, fine: +(f.inizio + 0.05 + f.testo.split(' ').length * 0.12).toFixed(2) })),
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 62, orient: 'v', voce: 'a.wav', parole }] };
  const r = risolviRegia({ titolo: 'G', testo_montato: testo, sequenza: seq(['F001', 'F004', 'F009', 'F015']) }, an);
  assert.ok(r.avvisi.some((a) => /F008: era nel testo montato/.test(a)), r.avvisi.join(' | '));
  assert.ok(r.piano.clips.some((c) => Math.abs(c.audio.start - 22.515) < 0.3), 'il pezzo di F008 c\'è');
});

test('attacco appeso: «…ad Israele e ci» col seguito tolto dalla regia si chiude su «Israele», non si rimette il seguito (Gita, 4/12)', async () => {
  const { chiudiAttacco, risolviRegia } = await import('./regia.mjs');
  assert.deepEqual(chiudiAttacco('vengono invitati ad Israele e ci'), { fino_a: 'ad Israele', tolto: 'e ci' });
  assert.deepEqual(chiudiAttacco('lo uso tutti i giorni perché'), { fino_a: 'i giorni', tolto: 'perché' });
  assert.equal(chiudiAttacco('tengono a sottolineare che non è pagato'), null, '«è» è un verbo, non un attacco');
  assert.equal(chiudiAttacco('Siamo stati invitati, completamente,'), null, 'con la virgola il seguito torna (Denis 4/12)');
  assert.equal(chiudiAttacco('e ci'), null, 'resterebbe troppo poco');

  // parole vere di Gita: F004 «vengono invitati ad Israele e ci», F005 tolta dalla regia, F008 la ridice bene
  const w = (x, s, e) => ({ w: x, s, e });
  const parole = [w('vengono', 12.32, 12.7), w('invitati', 12.7, 13.68), w('ad', 13.68, 13.94), w('Israele', 13.94, 14.52), w('e', 14.52, 14.86),
    w('ci', 14.86, 15.48), w('tengono', 15.48, 15.76), w('a', 15.76, 15.86), w('sottolineare', 15.86, 16.42), w('che', 16.42, 16.58), w('non', 16.58, 16.92),
    w('è', 16.92, 17.1), w('pagato', 17.1, 17.32), w('non', 22.64, 22.82), w('sono', 22.82, 23.02), w('pagati', 23.02, 23.38), w('loro,', 23.38, 24.02),
    w('ma', 24.02, 24.08), w('è', 24.08, 24.22), w('pagato', 24.22, 24.56), w('il', 24.56, 24.68), w('viaggio.', 24.68, 25.02)];
  const an = { fps: 30, cartella: 'G', frasi: [
    { id: 'F004', principale: 'A', inizio: 12.15, fine: 15.045, testo: 'vengono invitati ad Israele e ci' },
    { id: 'F005', principale: 'A', inizio: 15.31, fine: 17.32, testo: 'tengono a sottolineare che non è pagato' },
    { id: 'F008', principale: 'A', inizio: 22.515, fine: 25.235, testo: 'non sono pagati loro, ma è pagato il viaggio.' }],
  sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 30, orient: 'v', voce: 'a.wav', parole }] };
  const r = risolviRegia({ titolo: 'G', sequenza: [{ frase: 'F004', camera: 'A' }, { frase: 'F008', camera: 'A' }] }, an);
  assert.ok(r.avvisi.some((a) => /F004: tolto l'attacco appeso «e ci»/.test(a)), r.avvisi.join(' | '));
  assert.ok(!r.avvisi.some((a) => /continuata con F005/.test(a)));
  assert.equal(r.piano.clips.length, 2, 'F005 non torna');
  const c = r.piano.clips[0];
  assert.ok(c.end - c.start + c.audio.start <= 14.86, `F004 finisce a ${c.audio.start + c.end - c.start}: prima di «ci»`);
  assert.ok(c.audio.start + c.end - c.start >= 14.52 - 1 / 30, 'e dopo «Israele» (a un fotogramma: «e» comincia subito)');
});

// 🩵 Aiden (8/12): lo screen recording «accensione aiden broll» con la voce di AIDEN era diventato una seconda voce
test('nome da B-roll: mai voce principale (BR_, «broll», «b-roll»)', async () => {
  const { nomeDaBroll, discorsoConBroll } = await import('./regista.mjs');
  assert.equal(nomeDaBroll('BR_TikTok broll usando aiden HQ grade.mp4'), true);
  assert.equal(nomeDaBroll('/mnt/regista/in/TikTok accensione aiden broll- HQ grade.mp4'), true);
  assert.equal(nomeDaBroll('Prova B-roll 2.mov'), true);
  assert.equal(nomeDaBroll('TikTok Parlato AIDEN HQ grade.mp4'), false);
  assert.equal(nomeDaBroll('VID_20261207_trollface.mp4'), false);
  // con l'accensione fuori dalle voci, Aiden 2 è di nuovo «un parlato + B-roll»
  const sorgenti = [
    { id: 'BR', tipo: 'video', parlato: false },
    { id: 'P', tipo: 'video', parlato: true, principale: true },
    { id: 'A', file: 'TikTok accensione aiden broll- HQ grade.mp4', tipo: 'video', parlato: true },
  ];
  assert.equal(discorsoConBroll(sorgenti, 'Stile: KalOrizzontale. senza tagli'), true);
  sorgenti[2].file = 'Seconda camera.mp4'; // una seconda voce vera resta una seconda voce
  assert.equal(discorsoConBroll(sorgenti, 'Stile: KalOrizzontale. senza tagli'), false);
});

// 🩵 Aiden 2 (8/12): «senza tagli» = discorso dall'inizio, e i fogli dei B-roll non si facevano → l'AI non li usava
test('discorso: i fogli si fanno solo per i B-roll, non per la voce', async () => {
  const { clipDaFogli } = await import('./regista.mjs');
  const sorgenti = [
    { id: 'P', tipo: 'video', principale: true },
    { id: 'S', tipo: 'video', sync: { con: 'P' } },
    { id: 'BR', tipo: 'video' },
    { id: 'M', tipo: 'audio' },
  ];
  assert.deepEqual(clipDaFogli(sorgenti, true).map((s) => s.id), ['BR']);
  assert.deepEqual(clipDaFogli(sorgenti, false).map((s) => s.id), ['P', 'S', 'BR']);
});
