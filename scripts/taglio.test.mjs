// ✂️ 15/12: 6 montaggi con ripetizioni e pause di pensiero rimaste, Anker montato coi B-roll al posto del parlato.
// Soglie di pausa e respiri (scripts/taglio.mjs → audio.mjs frasi, regia.mjs), deduplica dei take, ritmo/note_regia, guardia sul parlato.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frasi, HOP } from './audio.mjs';
import { riusoAnalisiIntera } from './cache-analisi.mjs';
import { ripetizioniDelParlato, risolviRegia, sequenzaDiscorso } from './regia.mjs';
import { pausaMassimaTraParole } from './controlli-video.mjs';
import { chiaveProfilo, chiedeTaglioSerrato, PROFILI, parlatoMancante, profiloTaglio, timelineSenzaParlato } from './taglio.mjs';

// ---------- soglie e ritmo ----------
test('ritmo: di base serrato; «normale» solo se il brief non chiede tagli stretti', () => {
  assert.equal(profiloTaglio({}).id, 'serrato');
  assert.equal(profiloTaglio({ ritmo: 'serrato' }).id, 'serrato');
  assert.equal(profiloTaglio({ ritmo: 'normale' }).id, 'normale');
  assert.equal(profiloTaglio({ ritmo: 'normale', brief: 'Stile: Kal. Taglio serrato, zero tempi morti' }).id, 'serrato');
  assert.equal(profiloTaglio({ ritmo: 'normale', brief: 'gancio più corto' }).id, 'normale');
});

test('note_regia: le richieste di taglio aggressivo si riconoscono, quelle normali no', () => {
  for (const t of ['taglio serrato', 'zero tempi morti', 'togli tutte le pause', 'senza pause di pensiero', 'montaggio aggressivo', 'niente esitazioni', 'ritmo veloce']) assert.ok(chiedeTaglioSerrato(t), t);
  for (const t of ['', 'gancio più corto', 'Stile: Kal', 'metti il prezzo in apertura', 'tagli ogni 2-3 secondi']) assert.ok(!chiedeTaglioSerrato(t), t);
});

test('soglie: pausa massima 350–400 ms (normale) e 250–300 ms (serrato), respiro 80–110 ms (normale) più stretto con serrato', () => {
  const { normale, serrato } = PROFILI;
  assert.ok(normale.pausaMax >= 0.35 && normale.pausaMax <= 0.4, String(normale.pausaMax));
  assert.ok(serrato.pausaMax >= 0.25 && serrato.pausaMax <= 0.3, String(serrato.pausaMax));
  for (const x of [normale.attacco, normale.coda]) assert.ok(x >= 0.08 && x <= 0.11, String(x));
  assert.ok(serrato.attacco < normale.attacco && serrato.coda < normale.coda);
  assert.notEqual(chiaveProfilo(normale), chiaveProfilo(serrato));
});

// voce a −20 dB: [0,5–1,5], [1,9–2,9], [3,2–4,2]; pausa di 0,40 s e poi di 0,30 s (la prima sopra 380 ms, la seconda sopra 280)
const T = (a, b) => (i) => i * HOP >= a && i * HOP < b;
const voce = [T(0.5, 1.5), T(1.9, 2.9), T(3.2, 4.2)];
const db = Array.from({ length: Math.round(4.7 / HOP) }, (_, i) => (voce.some((v) => v(i)) ? -20 : -60));
const parole = [{ w: 'uno', s: 0.55, e: 1.45 }, { w: 'due', s: 1.95, e: 2.85 }, { w: 'tre.', s: 3.25, e: 4.15 }];
const prova = (o) => frasi(parole, db, 4.7, o).map((f) => f.testo);

test('pause di pensiero: oltre 380 ms esce (normale), oltre 280 ms con serrato; prima restavano fino a 800 ms dentro la frase', () => {
  assert.deepEqual(prova({}), ['uno due tre.'], 'vecchio comportamento: pausaMax 0,8');
  assert.deepEqual(prova({ pausaMax: PROFILI.normale.pausaMax }), ['uno', 'due tre.'], '0,40 s tagliata, 0,30 s resta');
  assert.deepEqual(prova({ pausaMax: PROFILI.serrato.pausaMax }), ['uno', 'due', 'tre.'], 'serrato: tagliate tutte e due');
});

test('respiro: tra due pezzi resta solo coda + attacco (prima 0,30 s), con serrato ancora meno', () => {
  const n = PROFILI.normale, s = PROFILI.serrato;
  // silenzio rimasto dentro il video tra il primo e il secondo pezzo = pausa vera (0,40 s) − quanto ne esce dal taglio
  const resta = (o) => { const fr = frasi(parole, db, 4.7, { pausaMax: s.pausaMax, ...o }); return +(0.4 - (fr[1].inizio - fr[0].fine)).toFixed(2); };
  assert.ok(Math.abs(resta({}) - 0.3) < 0.011, `vecchio ${resta({})}`);
  assert.ok(Math.abs(resta({ attacco: n.attacco, coda: n.coda }) - (n.attacco + n.coda)) < 0.011, `normale ${resta({ attacco: n.attacco, coda: n.coda })}`);
  assert.ok(Math.abs(resta({ attacco: s.attacco, coda: s.coda }) - (s.attacco + s.coda)) < 0.011, `serrato ${resta({ attacco: s.attacco, coda: s.coda })}`);
  assert.ok(resta({ attacco: s.attacco, coda: s.coda }) < resta({ attacco: n.attacco, coda: n.coda }));
});

// ---------- deduplica dei take ----------
const F = (id, inizio, fine, testo) => ({ id, principale: 'A', inizio, fine, testo });

test('false partenze e take ripetuti: resta solo l\'ultima esecuzione, con il motivo', () => {
  const fr = [
    F('F001', 0, 2, 'Questo microfono costa'), // falsa partenza (incipit ripetuto)
    F('F002', 2.3, 4.5, 'Questo microfono costa solo cinquanta euro.'),
    F('F003', 6, 8, 'Il suono è davvero pulito.'),
    F('F004', 8.4, 10.2, 'Il suono è davvero molto pulito.'), // stesso concetto, versione più completa
    F('F005', 12, 14, 'Lo consiglio a chi registra in casa.'),
  ];
  const tolte = ripetizioniDelParlato(fr);
  assert.deepEqual([...tolte.keys()], ['F001', 'F003']);
  assert.match(tolte.get('F001').motivo, /ripetuta meglio in F002/);
  assert.equal(tolte.get('F003').ripresa, 'F004');
});

test('stessa frase riscritta con l\'inizio diverso: la prima versione esce (solo con la modalità forte)', () => {
  const fr = [
    F('F001', 0, 3, 'Allora la batteria dura circa dieci ore di fila'),
    F('F002', 3.3, 6.5, 'La batteria dura circa dieci ore di fila senza ricarica.'),
    F('F003', 8, 10, 'Il prezzo è ottimo.'),
  ];
  assert.deepEqual([...ripetizioniDelParlato(fr, { forte: true }).keys()], ['F001']);
  const riscritta = [
    F('F001', 0, 3, 'Si ricarica in meno di un\'ora con il cavo'),
    F('F002', 3.3, 6.5, 'In meno di un\'ora con il cavo si ricarica tutto.'),
  ];
  assert.deepEqual([...ripetizioniDelParlato(riscritta, { forte: true }).keys()], ['F001']);
  assert.equal(ripetizioniDelParlato(riscritta, { forte: false }).size, 0, 'senza forte il vecchio criterio non la vedeva');
});

test('frasi diverse o ripetute apposta (crescendo, stacco lontano) restano', () => {
  const crescendo = [F('F001', 0, 2, 'Ho fatto una scelta.'), F('F002', 2.5, 5, 'Ho fatto una scelta difficile e lunga da spiegare ancora.'), F('F003', 7, 9, 'Poi sono partito.')];
  assert.equal(ripetizioniDelParlato(crescendo).size, 0);
  const lontane = [F('F001', 0, 2, 'Vale i soldi?'), F('F002', 3, 6, 'Il prezzo è ottimo e la batteria dura molto.'), F('F003', 60, 62, 'Vale i soldi?')];
  assert.equal(ripetizioniDelParlato(lontane).size, 0);
});

test('modalità discorso: la sequenza non contiene le ripetizioni e dice quali ha tolto', () => {
  const analisi = { frasi: [F('F001', 0, 2, 'Questo microfono costa'), F('F002', 2.3, 4.5, 'Questo microfono costa solo cinquanta euro.'), F('F003', 6, 8, 'Lo consiglio.')] };
  const d = sequenzaDiscorso(analisi, { forte: true });
  assert.deepEqual(d.sequenza.map((x) => x.frase), ['F002', 'F003']);
  assert.deepEqual(d.tolte, [{ id: 'F001', motivo: 'ripetuta meglio in F002' }]);
  assert.deepEqual(sequenzaDiscorso(analisi, { tutte: true }).tolte, [], 'senza tagli: niente si toglie');
});

test('regia: una ripetizione che l\'AI ha tenuto esce dal montaggio (e resta il log negli avvisi)', () => {
  const frase = (id, inizio, testo) => {
    const w = testo.split(' ').map((x, i) => ({ w: x, s: +(inizio + 0.05 + i * 0.35).toFixed(2), e: +(inizio + 0.05 + i * 0.35 + 0.3).toFixed(2) }));
    return { f: { id, principale: 'A', inizio, fine: +(w.at(-1).e + 0.05).toFixed(2), testo }, w };
  };
  const tutte = [frase('F001', 0, 'Il prezzo è ottimo.'), frase('F002', 3, 'Il suono è molto'), frase('F003', 5, 'Il suono è molto pulito e naturale.'), frase('F004', 9, 'Lo consiglio a tutti.')];
  const an = { fps: 30, cartella: 'P', frasi: tutte.map((x) => x.f), taglio: PROFILI.serrato,
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 12, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w) }] };
  const r = risolviRegia({ titolo: 'P', sequenza: ['F001', 'F002', 'F003', 'F004'].map((frase) => ({ frase, camera: 'A' })) }, an);
  assert.equal(r.piano.clips.length, 3);
  assert.ok(r.avvisi.some((a) => /F002.*(falsa partenza ridetta in F003|tolta per ripetizione: ripetuta meglio in F003)/.test(a)), r.avvisi.join(' | '));
  // stessa frase riscritta con l'inizio diverso: non è un prefisso, la toglie la deduplica nuova
  const riscritta = [frase('F001', 0, 'Il prezzo è ottimo.'), frase('F002', 3, 'Si ricarica in meno di un\'ora con il cavo'), frase('F003', 6, 'In meno di un\'ora con il cavo si ricarica tutto.'), frase('F004', 10, 'Lo consiglio a tutti.')];
  const an2 = { ...an, frasi: riscritta.map((x) => ({ ...x.f })), sorgenti: [{ ...an.sorgenti[0], parole: riscritta.flatMap((x) => x.w) }] };
  const r2 = risolviRegia({ titolo: 'P', sequenza: ['F001', 'F002', 'F003', 'F004'].map((frase) => ({ frase, camera: 'A' })) }, an2);
  assert.equal(r2.piano.clips.length, 3);
  assert.ok(r2.avvisi.some((a) => /F002 «Si ricarica in meno di un'ora con il cavo» tolta per ripetizione: ripetuta meglio in F003/.test(a)), r2.avvisi.join(' | '));
  // «senza tagli»: tutto resta
  const intatto = risolviRegia({ titolo: 'P', senzaTagli: true, sequenza: ['F001', 'F002', 'F003', 'F004'].map((frase) => ({ frase, camera: 'A' })) }, an);
  assert.equal(intatto.piano.clips.length, 4);
});

test('regia: i margini minimi attorno alle parole seguono il profilo (prima sempre 0,15 s)', () => {
  const frase = (id, inizio, testo) => {
    const w = testo.split(' ').map((x, i) => ({ w: x, s: +(inizio + 0.05 + i * 0.35).toFixed(2), e: +(inizio + 0.05 + i * 0.35 + 0.3).toFixed(2) }));
    return { f: { id, principale: 'A', inizio, fine: +(w.at(-1).e + 0.05).toFixed(2), testo }, w };
  };
  const tutte = [frase('F001', 0, 'Il prezzo è ottimo.'), frase('F002', 3, 'Il suono è pulito e naturale.'), frase('F003', 6, 'Lo consiglio a tutti.')];
  const an = (taglio) => ({ fps: 30, cartella: 'P', frasi: tutte.map((x) => ({ ...x.f })), ...(taglio ? { taglio } : {}),
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 9, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w) }] });
  const regia = { titolo: 'P', sequenza: ['F001', 'F002', 'F003'].map((frase) => ({ frase, camera: 'A' })) };
  const inizio2 = (taglio) => risolviRegia(regia, an(taglio)).piano.clips[1].start;
  assert.ok(inizio2(null) <= 3.05 - 0.15 + 1 / 30, `senza profilo ${inizio2(null)}`);
  assert.ok(inizio2(PROFILI.serrato) > inizio2(null) + 0.05, `serrato ${inizio2(PROFILI.serrato)} contro ${inizio2(null)}`);
  assert.ok(inizio2(PROFILI.serrato) < 3.05 && inizio2(PROFILI.serrato) >= 3.05 - 0.15 + 0.05, `serrato ${inizio2(PROFILI.serrato)}`);
});

// ---------- cache e parlato ----------
test('cache: le frasi già tagliate valgono solo con le stesse soglie', () => {
  const cache = { frasi: [{ id: 'F001' }], impronta: 'A:1', modoDiscorso: false, chiaveTaglio: chiaveProfilo(PROFILI.serrato) };
  assert.equal(riusoAnalisiIntera(cache, 'A:1', false, chiaveProfilo(PROFILI.serrato)), true);
  assert.equal(riusoAnalisiIntera(cache, 'A:1', false, chiaveProfilo(PROFILI.normale)), false);
  assert.equal(riusoAnalisiIntera({ ...cache, chiaveTaglio: undefined }, 'A:1', false, chiaveProfilo(PROFILI.serrato)), false, 'cache vecchia: si ritaglia');
  assert.equal(riusoAnalisiIntera(cache, 'A:1', false), true, 'senza chiave resta il vecchio comportamento');
});

const voceA = { id: 'A', tipo: 'video', principale: true, file: 'a.mp4', parole: [{ w: 'ciao', s: 0, e: 1 }] };
const brollB = { id: 'B', tipo: 'video', file: 'BR_clip.mp4', parole: [] };

test('guardia: parlato assente o a 0 parole con file in B-roll/ → il giro si ferma', () => {
  assert.match(parlatoMancante({ sorgenti: [brollB], frasi: [] }), /nessuna clip di voce.*B-roll\/.*1 file/);
  assert.match(parlatoMancante({ sorgenti: [{ ...voceA, parole: [] }, brollB], frasi: [] }), /0 parole/);
  assert.match(parlatoMancante({ sorgenti: [{ id: 'C', tipo: 'video', file: 'x/B-roll/c.mp4', parole: [] }], frasi: [] }), /B-roll\//);
});

test('guardia: con il parlato, senza B-roll o con «senza voce» voluto si monta', () => {
  assert.equal(parlatoMancante({ sorgenti: [voceA, brollB], frasi: [{ id: 'F001', principale: 'A' }] }), null);
  assert.equal(parlatoMancante({ sorgenti: [{ ...voceA, parole: [] }], frasi: [] }), null, 'nessun B-roll: ci pensa il flusso normale');
  assert.equal(parlatoMancante({ sorgenti: [brollB], frasi: [] }, { brief: 'video muto, senza voce' }), null);
  assert.equal(parlatoMancante({ sorgenti: [brollB], frasi: [] }, { senzaVoceVoluto: true }), null, 'stile beat / copia inquadrature');
});

test('guardia sul render: timeline senza voce o senza parole → errore (solo se c\'erano B-roll); con la voce passa', () => {
  const an = { sorgenti: [voceA, brollB] };
  assert.match(timelineSenzaParlato({ clips: [{ file: 'b.mp4' }], parole: [] }, an), /solo B-roll/);
  assert.match(timelineSenzaParlato({ clips: [{ file: 'a.mp4', audio: { file: 'a.wav' } }], parole: [] }, an), /solo B-roll/);
  assert.equal(timelineSenzaParlato({ clips: [{ file: 'a.mp4', audio: { file: 'a.wav' } }], parole: [{ w: 'ciao' }] }, an), null);
  assert.equal(timelineSenzaParlato({ clips: [{ file: 'b.mp4' }], parole: [] }, an, { senzaVoceVoluto: true }), null);
  // montaggi senza voce voluti (voce registrata dopo, Key air): nessun file da B-roll nell'archivio → non si ferma
  assert.equal(timelineSenzaParlato({ clips: [{ file: 'k.mp4' }], parole: [] }, { sorgenti: [{ id: 'VID_0001', tipo: 'video', file: 'VID_0001.mp4' }] }), null);
});

test('eBroll: i file del caso Anker (BR_C1437, nessuna voce, 0 frasi) fermano il giro', () => {
  const anker = { sorgenti: Array.from({ length: 9 }, (_, i) => ({ id: `BR_C14${37 + i}`, tipo: 'video', principale: false, parole: [] })), frasi: [] };
  assert.match(parlatoMancante(anker), /9 file/);
});

test('regia: se l\'AI ha tenuto il primo tentativo e scartato la versione buona, la versione buona prende il suo posto (il concetto non sparisce)', () => {
  const frase = (id, inizio, testo) => {
    const w = testo.split(' ').map((x, i) => ({ w: x, s: +(inizio + 0.05 + i * 0.35).toFixed(2), e: +(inizio + 0.05 + i * 0.35 + 0.3).toFixed(2) }));
    return { f: { id, principale: 'A', inizio, fine: +(w.at(-1).e + 0.05).toFixed(2), testo }, w };
  };
  const tutte = [frase('F001', 0, 'Il prezzo è ottimo.'), frase('F002', 3, 'Si ricarica in meno di un\'ora con il cavo.'), frase('F003', 6, 'In meno di un\'ora con il cavo si ricarica tutto.'), frase('F004', 10, 'Lo consiglio a tutti.')];
  const an = { fps: 30, cartella: 'P', frasi: tutte.map((x) => ({ ...x.f })), taglio: PROFILI.serrato,
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 13, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w) }] };
  const r = risolviRegia({ titolo: 'P', sequenza: [{ frase: 'F001', camera: 'A' }, { frase: 'F002', camera: 'A' }, { frase: 'F004', camera: 'A' }] }, an);
  assert.equal(r.piano.clips.length, 3, 'tre pezzi: nessuno tolto');
  assert.ok(r.avvisi.some((a) => /F002 .* sostituita con F003/.test(a)), r.avvisi.join(' | '));
  assert.ok(Math.abs(r.piano.clips[1].start - 5.95) < 0.12, `parte da F003 (${r.piano.clips[1].start})`);
  assert.ok(r.piano.parole.some((w) => w.w === 'tutto.'), 'il concetto buono è nel video');
  assert.ok(!r.piano.parole.some((w) => w.w === 'cavo' && w.at < 3), 'il primo tentativo no');
});

test('controllo sul piano: la pausa più lunga tra due parole (anche attraverso i tagli)', () => {
  const piano = { parole: [{ w: 'a', at: 0, dur: 0.3 }, { w: 'b', at: 0.4, dur: 0.3 }, { w: 'c', at: 2.0, dur: 0.3 }, { w: 'd', at: 2.4, dur: 0.3 }] };
  const p = pausaMassimaTraParole(piano, { oltre: 0.4 });
  assert.equal(p.max, 1.3);
  assert.deepEqual(p.dove, { at: 0.7, da: 'b', a: 'c' });
  assert.equal(p.n, 1);
  assert.equal(pausaMassimaTraParole({ parole: [] }).max, 0);
});

test('piano vero: con il profilo serrato nessuna pausa tra le parole supera pausa massima + respiri', () => {
  const frase = (id, inizio, testo) => {
    const w = testo.split(' ').map((x, i) => ({ w: x, s: +(inizio + 0.05 + i * 0.35).toFixed(2), e: +(inizio + 0.05 + i * 0.35 + 0.3).toFixed(2) }));
    return { f: { id, principale: 'A', inizio: +(inizio - 0.06).toFixed(2), fine: +(w.at(-1).e + 0.09).toFixed(2), testo }, w };
  };
  const tutte = [frase('F001', 1, 'Il prezzo è ottimo.'), frase('F002', 4, 'Il suono è pulito e naturale.'), frase('F003', 8, 'Lo consiglio a tutti.')];
  const an = { fps: 30, cartella: 'P', frasi: tutte.map((x) => ({ ...x.f })), taglio: PROFILI.serrato,
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 11, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w) }] };
  const { piano } = risolviRegia({ titolo: 'P', sequenza: ['F001', 'F002', 'F003'].map((frase) => ({ frase, camera: 'A' })) }, an);
  const s = PROFILI.serrato, p = pausaMassimaTraParole(piano);
  assert.ok(p.max <= s.attacco + s.coda + 0.2 + 0.05, `pausa più lunga ${p.max} s`);
});
