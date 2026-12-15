// ✂️ 15/12: 6 montaggi con ripetizioni e pause di pensiero rimaste, Anker montato coi B-roll al posto del parlato.
// Soglie di pausa e respiri (scripts/taglio.mjs → audio.mjs frasi, regia.mjs), deduplica dei take, ritmo/note_regia, guardia sul parlato.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { frasi, HOP } from './audio.mjs';
import { riusoAnalisiIntera } from './cache-analisi.mjs';
import { ripetizioniDelParlato, risolviRegia, sequenzaDiscorso } from './regia.mjs';
import { pausaMassimaTraParole, ripresaInterna } from './controlli-video.mjs';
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

// ---------- 15/12: pause dentro la frase e ripetizioni nella stessa frase («Insta360 X5 3») ----------
test('pausa > 280 ms dentro la frase, con un silenzio vero in mezzo: si taglia nel silenzio; senza silenzio (suono continuo) non si taglia niente', () => {
  // voce [0,5–1,2], silenzio 1,2–1,95 (0,75 s), voce [1,95–2,8]; Whisper: due parole
  const dbA = Array.from({ length: Math.round(3.2 / HOP) }, (_, i) => ((i * HOP >= 0.5 && i * HOP < 1.2) || (i * HOP >= 1.95 && i * HOP < 2.8) ? -20 : -60));
  const par = [{ w: 'completamente', s: 0.55, e: 1.15 }, { w: 'tutto', s: 2.0, e: 2.75 }];
  // pausaMax grande: i gruppi si unirebbero in una frase sola (pausa 0,75 < 0,8) e il silenzio resterebbe tutto
  const prima = frasi(par, dbA, 3.2, {});
  assert.equal(prima.length, 1);
  assert.ok(prima[0].fine - prima[0].inizio > 2.3, 'prima: dentro c\'è tutto il silenzio');
  // tagliaPause con la soglia del profilo: due pezzi, il silenzio sparisce tranne il respiro
  const s = PROFILI.serrato;
  const g = frasi(par, dbA, 3.2, { pausaMax: s.pausaMax, attacco: s.attacco, coda: s.coda, tagliaPause: true });
  assert.deepEqual(g.map((x) => x.testo), ['completamente', 'tutto']);
  assert.ok(g[1].inizio - g[0].fine >= 0.5, `tolti ${(g[1].inizio - g[0].fine).toFixed(2)} s su 0,75`);
  assert.ok(g[0].fine >= 1.2 && g[1].inizio <= 1.95, 'i tagli stanno nel silenzio: nessuna parola mozzata');
});

test('coda morta all\'inizio del pezzo: suono non trascritto di 0,7 s con un silenzio prima della parola → il pezzo parte dal silenzio, non dal suono', () => {
  // rumore (sopra soglia) 0,2–0,78, silenzio breve 0,78–0,85 (70 ms: sotto i 100 ms il gruppo non si ferma), voce 0,85–1,6: Whisper mette la parola a 0,85
  const dbB = Array.from({ length: Math.round(2 / HOP) }, (_, i) => { const t = i * HOP; return (t >= 0.2 && t < 0.78) || (t >= 0.85 && t < 1.6) ? -20 : -60; });
  const par = [{ w: 'tutto', s: 0.85, e: 1.55 }];
  const s = PROFILI.serrato;
  const senza = frasi(par, dbB, 2, { pausaMax: s.pausaMax, attacco: s.attacco, coda: s.coda });
  const con = frasi(par, dbB, 2, { pausaMax: s.pausaMax, attacco: s.attacco, coda: s.coda, tagliaPause: true });
  assert.ok(senza[0].inizio < 0.2, `senza: ${senza[0].inizio}`);
  assert.ok(con[0].inizio >= 0.78 && con[0].inizio < 0.85, `con: ${con[0].inizio}`);
  const dbC = Array.from({ length: Math.round(2 / HOP) }, (_, i) => ((i * HOP >= 0.2 && i * HOP < 1.6) ? -20 : -60));
  // suono continuo fino alla parola, nessun silenzio in mezzo: non si taglia dentro il suono (al massimo si parte dall'attacco della voce)
  const continuo = frasi(par, dbC, 2, { pausaMax: s.pausaMax, attacco: s.attacco, coda: s.coda, tagliaPause: true });
  assert.ok(continuo[0].inizio <= 0.2 + 1e-9, `parte a ${continuo[0].inizio}: dentro il suono continuo che comincia a 0,2`);
});

test('ripetizione di 3–6 parole nella stessa frase: il primo tentativo esce, resta la ripresa', () => {
  assert.deepEqual(ripresaInterna(['lho', 'portata', 'piu', 'di', 'una', 'volta', 'su', 'questo', 'mio', 'canale', 'se', 'lho', 'portata', 'piu', 'di', 'una', 'volta', 'perche']), { da: 0, n: 11 });
  assert.deepEqual(ripresaInterna(['a', 'b', 'lho', 'portata', 'piu', 'su', 'canale', 'lho', 'portata', 'piu', 'di']), { da: 2, n: 5 });
  assert.equal(ripresaInterna(['ho', 'fatto', 'una', 'scelta', 'e', 'poi', 'ho', 'fatto', 'un', 'altro']), null, 'due parole uguali non bastano');
  assert.equal(ripresaInterna(['si', 'si', 'si', 'si', 'si', 'si']), null, 'la stessa parola ripetuta non è un tentativo');
  // oltre 8 secondi non conta
  const tempi = ['uno', 'due', 'tre', 'x', 'y', 'uno', 'due', 'tre'].map((_, i) => ({ s: i * 2 }));
  assert.equal(ripresaInterna(['uno', 'due', 'tre', 'x', 'y', 'uno', 'due', 'tre'], { tempi }), null);
  assert.deepEqual(ripresaInterna(['uno', 'due', 'tre', 'x', 'y', 'uno', 'due', 'tre'], { tempi: tempi.map((t) => ({ s: t.s / 4 })) }), { da: 0, n: 5 });
});

const fraseDi = (id, inizio, testo, passo = 0.35) => {
  const w = testo.split(' ').map((x, i) => ({ w: x, s: +(inizio + 0.05 + i * passo).toFixed(2), e: +(inizio + 0.05 + i * passo + 0.3).toFixed(2) }));
  return { f: { id, principale: 'A', inizio, fine: +(w.at(-1).e + 0.05).toFixed(2), testo }, w };
};
const regiaDi = (tutte, ids, durata = 20) => risolviRegia({ titolo: 'P', sequenza: ids.map((frase) => ({ frase, camera: 'A' })) }, { fps: 30, cartella: 'P', taglio: PROFILI.serrato, frasi: tutte.map((x) => ({ ...x.f })),
  sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w) }] });

test('regia: ripresa nella STESSA frase (l\'ho portata più di una volta … se l\'ho portata più di una volta): resta solo la ripresa', () => {
  const tutte = [fraseDi('F001', 0, 'Il prezzo è ottimo.'), fraseDi('F002', 3, "Ma l'ho portata più di una volta su questo mio canale se l'ho portata più di una volta perché anche in ferie."), fraseDi('F003', 12, 'Lo consiglio.')];
  const r = regiaDi(tutte, ['F001', 'F002', 'F003']);
  assert.ok(r.avvisi.some((a) => /F002: tolta la parte detta due volte «l'ho portata più di una volta su questo mio canale se»/.test(a)), r.avvisi.join(' | '));
  const testo = r.piano.parole.map((w) => w.w).join(' ');
  assert.equal((testo.match(/portata/g) || []).length, 1, testo);
  assert.ok(/ferie/.test(testo), 'le parole dopo restano (la testa «Ma», troppo corta da sola, esce con il tentativo)');
});

test('regia: il primo tentativo in fondo alla frase prima, ripreso all\'inizio della frase dopo (anche con altre parole in mezzo): esce dalla frase prima', () => {
  const tutte = [fraseDi('F001', 0, 'Il prezzo è ottimo.'), fraseDi('F002', 3, "Poi tutto il campo che lo circonda l'ho portata più di una volta su questo mio canale se"), fraseDi('F003', 10, "l'ho portata più di una volta perché anche in ferie."), fraseDi('F004', 16, 'Lo consiglio.')];
  const r = regiaDi(tutte, ['F001', 'F002', 'F003', 'F004']);
  assert.ok(r.avvisi.some((a) => /F002: tolto "l'ho portata più di una volta su questo mio canale se" ripetuto all'inizio di F003/.test(a)), r.avvisi.join(' | '));
  const testo = r.piano.parole.map((w) => w.w).join(' ');
  assert.equal((testo.match(/portata/g) || []).length, 1, testo);
  assert.ok(/circonda/.test(testo), 'quello che c\'era prima del tentativo resta');
});

// ---------- 15/12, sera: i casi veri di «Insta360 X5 3» ----------
import { limitaParoleAlSuono, silenziSorgente } from './audio.mjs';
import { accorciaFrase, valleVicina } from './regia.mjs';
import { parolaBuco } from './controlli-video.mjs';

test('buco di 2,5 s dopo «anche» (00:17–00:20): Groq allunga la parola sul silenzio, la parola finisce dove finisce il suono', () => {
  // voce [0,5–0,9] «anche», silenzio da 0,9 a 3,4; Groq: «anche» 0,5 → 3,0 (2,5 s)
  const dbS = Array.from({ length: Math.round(4 / HOP) }, (_, i) => (i * HOP >= 0.5 && i * HOP < 0.9 ? -20 : -60));
  const [w] = limitaParoleAlSuono([{ w: 'anche', s: 0.5, e: 3.0 }], dbS);
  assert.ok(w.e <= 0.95 && w.e >= 0.85, `fine ${w.e}`);
  // parlato continuo (voce per tutta la parola, anche non trascritta): resta com'è
  const dbV = Array.from({ length: Math.round(4 / HOP) }, (_, i) => (i * HOP >= 0.5 && i * HOP < 3 ? -20 : -60));
  assert.equal(limitaParoleAlSuono([{ w: 'e', s: 0.5, e: 2.0 }], dbV)[0].e, 2.0);
  assert.deepEqual(silenziSorgente(dbS), [[0, 0.5], [0.9, 4]]);
});

test('con la parola ristretta il pezzo non si allarga più sul silenzio (margini minimi di regia)', () => {
  const frase = (id, inizio, testo, e0) => { const w = testo.split(' ').map((x, i) => ({ w: x, s: +(inizio + 0.05 + i * 0.35).toFixed(2), e: +(inizio + 0.05 + i * 0.35 + 0.3).toFixed(2) })); if (e0) w.at(-1).e = e0; return { f: { id, principale: 'A', inizio, fine: +(inizio + 0.05 + (w.length - 1) * 0.35 + 0.35).toFixed(2), testo }, w }; };
  const prova = (stirata) => {
    const tutte = [frase('F001', 0, 'Il prezzo è ottimo.'), frase('F002', 3, 'Si ricarica perché anche', stirata ? 6.5 : 0), frase('F003', 12, 'Lo consiglio.')];
    return risolviRegia({ titolo: 'P', sequenza: ['F001', 'F002', 'F003'].map((f) => ({ frase: f, camera: 'A' })) }, { fps: 30, cartella: 'P', taglio: PROFILI.serrato, frasi: tutte.map((x) => ({ ...x.f })),
      sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 20, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w) }] }).piano.clips[1];
  };
  const stirata = prova(true), giusta = prova(false);
  assert.ok(stirata.end - stirata.start > giusta.end - giusta.start + 1, `con la fine stirata a 6,5 s il pezzo dura ${(stirata.end - stirata.start).toFixed(2)} s (giusto ${(giusta.end - giusta.start).toFixed(2)}): è il buco di 2,5 s`);
});

test('«5.7k», «x5», «360»: numeri e sigle lunghi non sono «ripetizioni nascoste da Whisper» e non si tolgono', () => {
  assert.equal(parolaBuco([{ w: '5.7k', s: 0, e: 1.4 }, { w: 'a', s: 1.5, e: 1.6 }]), -1);
  assert.equal(parolaBuco([{ w: 'x5', s: 0, e: 1.3 }]), -1);
  assert.equal(parolaBuco([{ w: 'E', s: 0, e: 1.5 }]), 0, 'la «E» di Gita (parola corta senza cifre, lunga) resta riconosciuta');
});

test('i tagli dentro la frase cadono solo in un silenzio vero: mai dove c\'è voce («Insta tresse-s…», «…o in [silenzio] K a 60»)', () => {
  // Whisper dice che «insta360» finisce a 1,0 ma la voce continua fino a 1,3 (poi silenzio 1,3–1,5); il punto di mezzo (1,05) è dentro la parola
  const silenzi = [[0.0, 0.2], [1.3, 1.5], [2.4, 2.6]];
  assert.ok(valleVicina(silenzi, 1.05) >= 1.3 && valleVicina(silenzi, 1.05) <= 1.5, 'il taglio va nel silenzio più vicino');
  assert.equal(valleVicina(silenzi, 1.9), null, 'a più di 0,35 s da ogni silenzio: niente taglio');
  assert.equal(valleVicina([], 1.9), 1.9, 'senza silenzi misurati (analisi vecchia) resta come prima');
  // accorciaFrase: da_parola con tempi di Whisper sbagliati
  const f = { id: 'F001', principale: 'A', inizio: 0.2, fine: 3, testo: 'questa è la insta360 x5 una videocamera' };
  const parole = [['questa', 0.3, 0.6], ['è', 0.6, 0.75], ['la', 0.75, 0.9], ['insta360', 0.9, 1.0], ['x5', 1.55, 1.9], ['una', 1.95, 2.2], ['videocamera', 2.25, 2.9]].map(([w, s, e]) => ({ w, s, e }));
  const voce = { id: 'A', parole, silenzi };
  const it = { frase: 'F001', da_parola: 'x5 una videocamera' };
  const r = accorciaFrase(f, it, voce);
  assert.ok(r.f.inizio >= 1.3 && r.f.inizio <= 1.5, `parte da ${r.f.inizio}: nel silenzio, non dentro «insta360»`);
  // senza silenzio vicino: il taglio non si fa
  const lontano = accorciaFrase(f, it, { ...voce, silenzi: [[0, 0.2], [2.4, 2.6]] });
  assert.equal(lontano.f, f);
  assert.match(lontano.avviso, /nessun silenzio vero vicino/);
});

test('moncone: «una» da sola, senza punto, prima di «una cosa che non ho mai detto» → esce', () => {
  const fr = [F('F001', 0, 2, 'Ho sempre usato la camera per registrare ma'), F('F002', 2.4, 2.9, 'una'), F('F003', 3.2, 6, 'una cosa che non ho mai detto.'), F('F004', 8, 10, 'Lo consiglio.')];
  const t = ripetizioniDelParlato(fr, { forte: true });
  assert.equal(t.get('F002')?.ripresa, 'F003');
  assert.ok(!t.has('F004') && !t.has('F003'));
});

test('immagine sulla frase sbagliata: «ripresa d\'azione in moto» mentre si parla di sci e snowboard → tolta; sulla frase che la nomina resta', () => {
  const frase = (id, inizio, testo) => fraseDi(id, inizio, testo);
  const tutte = [frase('F001', 0, 'Il prezzo è ottimo.'), frase('F002', 3, 'Quando state sciando o andando con lo snowboard riuscite a prendere tutto.'), frase('F003', 9, 'La moto la riprendete benissimo.'), frase('F004', 15, 'Lo consiglio.')];
  const immagini = ['BR_Insta360 X5 - ripresa d\'azione in moto', 'BR_Insta360 X5 - kit immersione e case subacqueo', 'BR_Insta360 X5 - vista frontale'].map((id) => ({ id, file: `${id}.jpg` }));
  const an = { fps: 30, cartella: 'P', taglio: PROFILI.serrato, frasi: tutte.map((x) => ({ ...x.f })), immagini,
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 20, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w) }] };
  const r = risolviRegia({ titolo: 'P', sequenza: [{ frase: 'F001' }, { frase: 'F002', inserto: immagini[0].id }, { frase: 'F003', inserto: immagini[0].id }, { frase: 'F004' }].map((x) => ({ ...x, camera: 'A' })) }, an);
  assert.ok(r.avvisi.some((a) => /F002: immagine «BR_Insta360 X5 - ripresa d'azione in moto» tolta/.test(a)), r.avvisi.join(' | '));
  assert.ok(!r.avvisi.some((a) => /F003: immagine/.test(a)), 'sulla frase che parla di moto resta');
});

// ---------- stessi pezzi del video vero: F005 «…l'ho» | F006 «portata più di una volta su questo sul mio canale» | F007 «se l'ho portata più di una volta perché anche» ----------
import { silenzioPiuLungoNeiPezzi } from './controlli-video.mjs';

const conSilenzi = (tutte, durata) => {
  const w = tutte.flatMap((x) => x.w).sort((a, b) => a.s - b.s);
  const sil = [];
  for (let i = 1; i < w.length; i++) if (w[i].s - w[i - 1].e >= 0.1) sil.push([+w[i - 1].e.toFixed(2), +w[i].s.toFixed(2)]);
  return { silenzi: sil, durata };
};
const pezzo = (id, inizio, testo) => { const x = fraseDi(id, inizio, testo, 0.45); return { f: { ...x.f, fine: +(x.w.at(-1).e + 0.1).toFixed(2) }, w: x.w }; };

test('ripresa tra tre pezzi di fila (il caso vero): tolti «l\'ho», tutto F006 e «se»; resta «l\'ho portata più di una volta perché…»', () => {
  const tutte = [pezzo('F004', 0, 'vedete dalla forma riesce a prendere tutto'), pezzo('F005', 4, "il campo che lo circonda l'ho"), pezzo('F006', 8, 'portata più di una volta su questo mio canale'), pezzo('F007', 12.5, "se l'ho portata più di una volta perché anche in ferie"), pezzo('F008', 19, 'Lo consiglio.')];
  const { silenzi } = conSilenzi(tutte);
  const an = { fps: 30, cartella: 'P', taglio: PROFILI.serrato, frasi: tutte.map((x) => ({ ...x.f })),
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 24, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w), silenzi }] };
  const r = risolviRegia({ titolo: 'P', sequenza: ['F004', 'F005', 'F006', 'F007', 'F008'].map((frase) => ({ frase, camera: 'A' })) }, an);
  assert.ok(r.avvisi.some((a) => /F005\+F006\+F007: tolto «l'ho portata più di una volta su questo mio canale se»/.test(a)), r.avvisi.join(' | '));
  const testo = r.piano.parole.map((w) => w.w).join(' ');
  assert.equal((testo.match(/portata/g) || []).length, 1, testo);
  assert.ok(/circonda/.test(testo) && /ferie/.test(testo) && /l'ho portata più di una volta perché/.test(testo), testo);
});

test('senza un silenzio vero vicino al punto di taglio la ripresa NON si taglia (mai dentro la voce): resta tutto e lo dice', () => {
  const tutte = [pezzo('F005', 4, "il campo che lo circonda l'ho"), pezzo('F006', 8, 'portata più di una volta su questo mio canale'), pezzo('F007', 12.5, "se l'ho portata più di una volta perché anche in ferie"), pezzo('F008', 19, 'Lo consiglio.')];
  const an = { fps: 30, cartella: 'P', taglio: PROFILI.serrato, frasi: tutte.map((x) => ({ ...x.f })),
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 24, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w), silenzi: [[0, 0.1], [22, 24]] }] };
  const r = risolviRegia({ titolo: 'P', sequenza: ['F005', 'F006', 'F007', 'F008'].map((frase) => ({ frase, camera: 'A' })) }, an);
  assert.ok(r.avvisi.some((a) => /ripresa in F007 non tolta \(nessun silenzio vero vicino/.test(a)), r.avvisi.join(' | '));
});

test('silenzio dentro i pezzi misurato sulla traccia: il buco di 2,4 s dopo «anche» si vede anche se i tempi di Whisper non lo mostrano', () => {
  const piano = { clips: [{ start: 18.41, end: 22.5, audio: { file: 'v.wav', start: 18.41 } }, { start: 22.48, end: 25.74, audio: { file: 'v.wav', start: 22.48 } }] };
  const sil = { 'v.wav': [[19.9, 22.4], [25.8, 26.4]] };
  const r = silenzioPiuLungoNeiPezzi(piano, sil, { oltre: 0.53 });
  assert.equal(r.n, 1);
  assert.ok(r.max > 2.4 && r.max <= 2.5, String(r.max));
  assert.equal(silenzioPiuLungoNeiPezzi(piano, {}), null, 'senza silenzi misurati non dice niente');
});

test('«ma» lungo 1,4 s che nasconde «cosa» (parlato dopo il silenzio) non si accorcia: parolaBuco lo vede ancora', () => {
  // «ma» 0,5–1,9 per Groq; la voce vera: «ma» 0,5–0,7, silenzio 0,7–1,0, «cosa» 1,0–1,5
  const dbM = Array.from({ length: Math.round(3 / HOP) }, (_, i) => { const t = i * HOP; return (t >= 0.5 && t < 0.7) || (t >= 1.0 && t < 1.5) ? -20 : -60; });
  const [w] = limitaParoleAlSuono([{ w: 'ma', s: 0.5, e: 1.9 }], dbM);
  assert.equal(w.e, 1.9);
  assert.equal(parolaBuco([w]), 0);
  // la stessa parola lunga ma con il silenzio DOPO e nient'altro: si accorcia
  assert.ok(limitaParoleAlSuono([{ w: 'ma', s: 0.5, e: 1.9 }], Array.from({ length: Math.round(3 / HOP) }, (_, i) => (i * HOP >= 0.5 && i * HOP < 0.7 ? -20 : -60)))[0].e < 0.8);
});

test('valleVicina: tra un dip di 50 ms e un silenzio di 200 ms alla stessa distanza sceglie il lungo', () => {
  assert.ok(valleVicina([[1.0, 1.05], [1.2, 1.4]], 1.1) >= 1.2);
});

test('un silenzio lungo non entra tutto nel pezzo: il taglio sta vicino alla parola che resta (buchi da 1,2 s rimasti nel run 49514111005)', () => {
  const silenzi = [[1.0, 2.2]];
  assert.ok(valleVicina(silenzi, 1.6, { lato: 'inizio' }) >= 2.1, 'il pezzo parte appena prima della parola');
  assert.ok(valleVicina(silenzi, 1.6, { lato: 'fine' }) <= 1.1, 'il pezzo finisce appena dopo la parola');
  assert.equal(valleVicina(silenzi, 1.6), 1.6, 'senza lato: dove era');
  const f = { id: 'F001', principale: 'A', inizio: 0.2, fine: 4, testo: 'uno due tre quattro' };
  const parole = [['uno', 0.3, 0.6], ['due', 0.7, 1.0], ['tre', 2.2, 2.5], ['quattro', 2.6, 3.0]].map(([w, s, e]) => ({ w, s, e }));
  const r = accorciaFrase(f, { frase: 'F001', da_parola: 'tre quattro' }, { id: 'A', parole, silenzi });
  assert.ok(r.f.inizio >= 2.1 && r.f.inizio < 2.2, `parte a ${r.f.inizio}: non da metà del silenzio (1,6)`);
});

// ---------- 15/12, ultimi ritocchi: immagini pertinenti, titoli Kal fuori dal viso, sottotitoli sotto la card ----------
import { immaginePertinente } from './regia.mjs';
import { topVisoKal } from './guardia-zone.mjs';
import { formaRiquadro, topSottotitoli } from '../src/kalLayout.ts';

test('immagini: viste neutre del prodotto ovunque, accostamenti coerenti, attività/veicoli solo se nominati', () => {
  const sciare = 'Quando state sciando o andando con lo snowboard riuscite a prendere tutto ciò che vi circonda';
  assert.equal(immaginePertinente("BR_Insta360 X5 - vista frontale", sciare), true, 'vista neutra');
  assert.equal(immaginePertinente('BR_Insta360 X5 - primo piano frontale', 'è un prodotto molto piccolo'), true);
  assert.equal(immaginePertinente("BR_Insta360 X5 - ripresa d'azione in moto", sciare), false, 'moto non nominata: fuori contesto');
  assert.equal(immaginePertinente("BR_Insta360 X5 - ripresa d'azione in moto", 'in moto la prendete benissimo'), true, 'moto nominata');
  assert.equal(immaginePertinente("BR_Insta360 X5 - ripresa d'azione in moto", sciare, { brief: 'video sulla moto' }), true, 'nel brief');
  assert.equal(immaginePertinente('BR_Insta360 X5 - kit immersione e case subacqueo', 'è completamente waterproof'), true, 'impermeabilità → kit immersione');
  assert.equal(immaginePertinente('BR_Insta360 X5 - kit immersione e case subacqueo', 'per la neve è ultra resistente'), true);
  assert.equal(immaginePertinente('BR_Insta360 X5 - kit immersione e case subacqueo', 'il prezzo è ottimo'), false);
  assert.equal(immaginePertinente('BR_Insta360 X5 - bundle essenziale e accessori', 'potete usare il bastone invisibile'), true, 'accostamento accessori');
  assert.equal(immaginePertinente('BR_Insta360 X5 - bundle essenziale e accessori', 'il prezzo è ottimo'), false);
});

test('titoli Kal: con un viso misurato sotto i 250 px il titolo sale sopra la testa o scende sotto il mento; senza viso resta a 250', () => {
  // viso al centro, y 0,12–0,32 del fotogramma: capelli ≈ y 0,12 − 0,75·s … box su 1920: sotto i 250 px
  const piano = () => ({ clips: [{ file: 'a.mp4', start: 10, end: 14 }], keywords: [{ at: 1, dur: 2, word: 'INSTA360 X5' }] });
  const sorgenti = [{ file: 'a.mp4', viso: [[10, 0.5, 0.2, 0.08], [11, 0.5, 0.2, 0.08], [12, 0.5, 0.2, 0.08], [13, 0.5, 0.2, 0.08], [14, 0.5, 0.2, 0.08]] }];
  const p = piano();
  const r = topVisoKal(p, sorgenti);
  assert.equal(r.spostati, 1);
  assert.ok(p.keywords[0].topViso !== undefined && p.keywords[0].topViso !== 250, `topViso ${p.keywords[0].topViso}`);
  const q = piano();
  assert.equal(topVisoKal(q, []).spostati, 0);
  assert.equal(q.keywords[0].topViso, undefined, 'senza viso resta a 250');
  // viso lontano dai 250 px: niente da spostare
  const lontano = piano();
  topVisoKal(lontano, [{ file: 'a.mp4', viso: [[10, 0.5, 0.6, 0.06], [12, 0.5, 0.6, 0.06], [14, 0.5, 0.6, 0.06]] }]);
  assert.equal(lontano.keywords[0].topViso, undefined);
});

test('Kal: i sottotitoli non stanno sopra la card — sotto la card se ci sta, sennò in fondo alla zona sicura', () => {
  const Z = { w: 1080, sicura: { x0: 60, y1: 1530 }, tasti: { x0: 920 } };
  const quadrata = formaRiquadro(Z, 1);
  const sotto = topSottotitoli(Z, quadrata, 140, 1180 - 35);
  assert.ok(sotto >= quadrata.top + quadrata.height, `sotto la card: ${sotto}`);
  assert.ok(sotto + 140 <= 1530, 'dentro la zona sicura');
  const alta = formaRiquadro(Z, null); // un video riempie tutto il riquadro: non c'è spazio sotto
  assert.equal(topSottotitoli(Z, alta, 140, 1145), 1530 - 140);
  assert.equal(topSottotitoli(Z, null, 140, 1145), 1145, 'senza card: il posto di sempre');
});

// ---------- 15/12, sera: buco in coda a «ma», viso da campioni, card mantenute nel log ----------
import { stringiSuiSilenzi } from './regia.mjs';
import { tempiCampione, tracciaVisoCampioni } from './viso-zone.mjs';

test('silenzio in coda al pezzo (1,18 s dopo «registrare ma», run 49517702227): il pezzo finisce subito dopo la voce', () => {
  // pezzo 22,51–26,83; la voce finisce a 25,65, silenzio 25,65–26,85
  const r = stringiSuiSilenzi({ id: 'F008', inizio: 22.51, fine: 26.83 }, null, [[22.0, 22.5], [25.65, 26.85]], PROFILI.serrato);
  assert.ok(r.f.fine <= 25.65 + PROFILI.serrato.coda + 1e-9 && r.f.fine >= 25.65, `fine ${r.f.fine}`);
  assert.ok(r.f.inizio >= 22.44 - 1e-9 && r.f.inizio <= 22.51, `inizio ${r.f.inizio}: al massimo si allarga di 0,07 s fino al silenzio`);
  // silenzio in testa
  const t = stringiSuiSilenzi({ id: 'F009', inizio: 10, fine: 14 }, null, [[9.8, 11.0]], PROFILI.serrato);
  assert.ok(t.f.inizio >= 11.0 - PROFILI.serrato.attacco - 1e-9 && t.f.inizio < 11.0, `inizio ${t.f.inizio}`);
  // apertura e chiusura del video tengono i loro margini
  assert.equal(stringiSuiSilenzi({ inizio: 10, fine: 14 }, null, [[9.8, 11.0]], PROFILI.serrato, { apertura: true }).f.inizio, 10);
  assert.equal(stringiSuiSilenzi({ inizio: 10, fine: 14 }, null, [[13.0, 14.5]], PROFILI.serrato, { chiusura: true }).f.fine, 14);
  // con il taglio sulla ripresa (taglio.t) vale la sua fine
  const c = stringiSuiSilenzi({ inizio: 10, fine: 14 }, { t: 13, parole: 2 }, [[12.0, 13.2]], PROFILI.serrato);
  assert.ok(c.taglio.t <= 12.0 + PROFILI.serrato.coda + 1e-9);
  // mai sotto 0,2 s
  assert.equal(stringiSuiSilenzi({ inizio: 10, fine: 10.45 }, null, [[10.0, 10.4]], PROFILI.serrato).f.inizio, 10);
});

test('viso da fotogrammi campione: tempi dentro il video, e il motivo esatto quando non riesce (file inesistente, nessun viso)', () => {
  assert.deepEqual(tempiCampione(60, 6), [5, 15, 25, 35, 45, 55]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'viso-campioni-'));
  const r = tracciaVisoCampioni(path.join(dir, 'non-esiste.mp4'), 60, dir);
  assert.equal(r.punti, null);
  assert.match(r.motivo, /ffmpeg non estrae il fotogramma a 5 s/);
  assert.ok(r.ms < 5000, `${r.ms} ms`);
  assert.equal(tracciaVisoCampioni('x.mp4', 0, dir).motivo, 'durata non valida (0)');
});

test('viso da fotogrammi campione su un video vero senza facce: risponde in pochi secondi e dice «nessun viso»', { skip: spawnSync('ffmpeg', ['-version']).status !== 0 || spawnSync('python3', ['-c', 'import cv2, numpy']).status !== 0 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'viso-campioni-'));
  const video = path.join(dir, 'prova.mp4');
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=1080x1920:rate=25:duration=12', '-pix_fmt', 'yuv420p', video]).status, 0);
  const r = tracciaVisoCampioni(video, 12, dir);
  assert.equal(r.punti, null);
  assert.match(r.motivo, /nessun viso nei 6 fotogrammi/);
  assert.ok(r.ms < 8000, `${r.ms} ms`);
});

test('card nel log: le mantenute oltre alle scartate', () => {
  const tutte = [fraseDi('F001', 0, 'Il prezzo è ottimo.'), fraseDi('F002', 3, 'Quando state sciando o andando con lo snowboard riuscite a prendere tutto.'), fraseDi('F003', 9, 'È completamente waterproof.'), fraseDi('F004', 15, 'Lo consiglio.')];
  const immagini = ["BR_Insta360 X5 - ripresa d'azione in moto", 'BR_Insta360 X5 - kit immersione e case subacqueo', 'BR_Insta360 X5 - vista frontale'].map((id) => ({ id, file: `${id}.jpg` }));
  const an = { fps: 30, cartella: 'P', taglio: PROFILI.serrato, frasi: tutte.map((x) => ({ ...x.f })), immagini,
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 20, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w) }] };
  const r = risolviRegia({ titolo: 'P', sequenza: [{ frase: 'F001', inserto: immagini[2].id }, { frase: 'F002', inserto: immagini[0].id }, { frase: 'F003', inserto: immagini[1].id }, { frase: 'F004' }].map((x) => ({ ...x, camera: 'A' })) }, an);
  assert.deepEqual(r.card.mantenute, ['F001 BR_Insta360 X5 - vista frontale', 'F003 BR_Insta360 X5 - kit immersione e case subacqueo']);
  assert.deepEqual(r.card.tolte, ["F002 BR_Insta360 X5 - ripresa d'azione in moto"]);
});

test('Luna Ultra, hook: «uso» di 0,36 s con 2 s di silenzio intorno non resta un pezzo da 2,28 s', () => {
  const r = stringiSuiSilenzi({ id: 'F004', inizio: 7.09, fine: 9.37 }, null, [[7.0, 7.37], [7.58, 9.39]], PROFILI.serrato);
  assert.ok(r.f.inizio >= 7.3 - 1e-9 && r.f.fine <= 7.58 + PROFILI.serrato.coda + 1e-9, `${r.f.inizio}–${r.f.fine}`);
});

test('Luna Ultra, parole mozzate: un taglio che cade in voce si allarga fino al silenzio vicino, mai oltre i vicini', () => {
  // «anche»: la voce va da 32,55; il pezzo partiva a 32,877 (dentro la parola); silenzio fino a 32,49
  const a = stringiSuiSilenzi({ id: 'F020', inizio: 32.877, fine: 36 }, null, [[32.1, 32.49], [35.9, 36.5]], PROFILI.serrato);
  assert.ok(a.f.inizio <= 32.49 + 1e-9 && a.f.inizio >= 32.4, `inizio ${a.f.inizio}`);
  // ma non oltre la fine del pezzo precedente (32.45)
  const b = stringiSuiSilenzi({ id: 'F020', inizio: 32.877, fine: 36 }, null, [[32.1, 32.49], [35.9, 36.5]], PROFILI.serrato, { min: 32.45 });
  assert.ok(b.f.inizio >= 32.45 - 1e-9, `inizio ${b.f.inizio}`);
  // fine in voce: si allunga fino al silenzio successivo
  const c = stringiSuiSilenzi({ id: 'F021', inizio: 10, fine: 12.3 }, null, [[9.5, 9.95], [12.45, 13]], PROFILI.serrato);
  assert.ok(c.f.fine >= 12.45 && c.f.fine <= 12.45 + PROFILI.serrato.coda + 1e-9, `fine ${c.f.fine}`);
  // silenzio troppo lontano (> 0,5 s): non si tocca
  const d = stringiSuiSilenzi({ id: 'F022', inizio: 10, fine: 12 }, null, [[8.5, 9.0], [13, 14]], PROFILI.serrato);
  assert.equal(d.f.inizio, 10);
});

test('Luna Ultra: il titolo «#1 SCATTO RAPIDO #1» non duplica il #1 (tag e nota uguali)', () => {
  const frase = (id, inizio, testo) => {
    const w = testo.split(' ').map((x, i) => ({ w: x, s: +(inizio + 0.05 + i * 0.35).toFixed(2), e: +(inizio + 0.05 + i * 0.35 + 0.3).toFixed(2) }));
    return { f: { id, principale: 'A', inizio, fine: +(w.at(-1).e + 0.05).toFixed(2), testo }, w };
  };
  const tutte = [frase('F001', 0, 'Per scatto rapido è la numero uno davvero.'), frase('F002', 4, 'Lo consiglio a tutti.')];
  const an = { fps: 30, cartella: 'P', frasi: tutte.map((x) => x.f), taglio: PROFILI.serrato,
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 8, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w) }] };
  const r = risolviRegia({ titolo: 'P', sequenza: ['F001', 'F002'].map((frase) => ({ frase, camera: 'A' })),
    keywords: [{ word: 'SCATTO RAPIDO', tag: '#1', note: '#1', frase: 'F001' }] }, an);
  const k = r.piano.keywords.find((x) => /SCATTO/.test(x.word));
  assert.ok(k, 'la scritta c\'è');
  assert.equal(k.tag, '#1');
  assert.equal(k.note, undefined, 'la nota uguale al tag esce');
});

import { paroleSimili } from './controlli-video.mjs';
test('Luna Ultra: ripresa con parola troncata («color col-») o cambiata («dovendo → volendo»): esce il primo tentativo', () => {
  const t = (txt) => txt.split(' ');
  const tempi = (tk) => tk.map((_, i) => ({ s: i * 0.35 }));
  const a = t('la possibilità poi di fare color col la possibilità poi di fare color correction io');
  const r1 = ripresaInterna(a, { tempi: tempi(a) });
  assert.ok(r1 && r1.da <= 1 && r1.n === 7, JSON.stringify(r1)); // resta «la possibilità poi di fare color correction io»
  const b = t('e non dovendo e non volendo lasciare in auto');
  assert.deepEqual(ripresaInterna(b, { tempi: tempi(b) }), { da: 0, n: 3 });
  // lontano più di 5 s: resta (potrebbe essere un crescendo voluto)
  const lento = t('e non dovendo e non volendo lasciare');
  assert.equal(ripresaInterna(lento, { tempi: lento.map((_, i) => ({ s: i * 2 })) }), null);
  // frasi diverse con la stessa apertura non sono una ripresa
  const x = t('e non solo il prezzo e non dobbiamo ancora scegliere');
  assert.equal(ripresaInterna(x, { tempi: tempi(x) }), null);
  assert.ok(paroleSimili('col', 'correction') && paroleSimili('dovendo', 'volendo') && !paroleSimili('prezzo', 'batteria') && !paroleSimili('5.7k', '5.7m'));
});

test('Luna Ultra: con 6 campioni del viso lontani 22 s, ogni titolo evita comunque il viso (una riga più bassa) e piano.viso serve a icone e loghi', () => {
  // capelli a y ≈ 481, mento ≈ 922 (misure vere del run 49546915729)
  const viso = [5, 27, 49, 71, 93, 115].map((t) => [t, 0.5, 0.378, 0.17]);
  const piano = { clips: [{ file: 'a.mp4', start: 0, end: 120 }], keywords: [{ at: 28.3, dur: 2, word: 'ND FILTERS ARANCIONI' }, { at: 101, dur: 2, word: 'MIGLIORI OPZIONI' }] };
  const r = topVisoKal(piano, [{ file: 'a.mp4', viso }]);
  assert.equal(r.controllati, 2);
  for (const k of piano.keywords) {
    assert.equal(k.topViso, 240, 'sopra la testa, bordo alto della zona sicura');
    assert.ok(k.altoMax > 100 && k.altoMax < 240, `altoMax ${k.altoMax}`);
    assert.ok(k.topViso + k.altoMax <= 481 - 30 + 1, 'finisce prima dei capelli');
  }
  assert.ok(piano.viso.length > 200 && piano.viso.every((p) => p[2] === 0.378), 'viso su tutta la timeline');
  // testa molto in alto: il titolo scende sotto il mento
  const alta = { clips: [{ file: 'a.mp4', start: 0, end: 10 }], keywords: [{ at: 2, dur: 2, word: 'PROVA' }] };
  topVisoKal(alta, [{ file: 'a.mp4', viso: [[1, 0.5, 0.2, 0.1]] }]);
  assert.ok(alta.keywords[0].topViso > 240 && alta.keywords[0].topViso + 240 <= 1530, `topViso ${alta.keywords[0].topViso}`);
});

import { brollPertinente } from './regia.mjs';
test('Luna Ultra: un B-roll di libreria senza una parola della frase che lo giustifica non entra (resta il parlato)', () => {
  assert.equal(brollPertinente('uomo in barca a pescare', 'ho scattato in acqua e in barca'), true);
  assert.equal(brollPertinente('piazza cittadina', 'quando sono in giro uso la camera'), false);
  assert.equal(brollPertinente(undefined, 'qualsiasi frase'), false);
  const frase = (id, inizio, testo) => {
    const w = testo.split(' ').map((x, i) => ({ w: x, s: +(inizio + 0.05 + i * 0.35).toFixed(2), e: +(inizio + 0.05 + i * 0.35 + 0.3).toFixed(2) }));
    return { f: { id, principale: 'A', inizio, fine: +(w.at(-1).e + 0.05).toFixed(2), testo }, w };
  };
  const tutte = [frase('F001', 0, 'Quando sono in giro uso la camera tutti i giorni.'), frase('F002', 5, 'Lo consiglio a tutti davvero.')];
  const an = { fps: 30, cartella: 'P', frasi: tutte.map((x) => x.f), taglio: PROFILI.serrato,
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 9, orient: 'v', voce: 'a.wav', parole: tutte.flatMap((x) => x.w) },
      { id: 'BR_piazza', file: 'BR_piazza.mp4', tipo: 'video', durata: 6, orient: 'v', soloImmagini: 'girato il 05/10' }] };
  const r = risolviRegia({ titolo: 'P', sequenza: [{ frase: 'F001', camera: 'A', broll: 'BR_piazza', da: 1, broll_perche: 'piazza cittadina' }, { frase: 'F002', camera: 'A' }] }, an);
  assert.ok(!r.piano.clips.some((c) => c.broll), 'nessun B-roll nel piano');
  assert.ok(r.avvisi.some((a) => /BR_piazza.*scartato/.test(a)), r.avvisi.join(' | '));
});

import { nomiDelProgetto, nomiPerTrascrizione, proteggiNomi, applicaParole } from './regista.mjs';
test('Luna Ultra: il nome del progetto va nel prompt di Whisper (senza il numero del giro) e l\'AI non lo «corregge» in altro', () => {
  assert.deepEqual(nomiDelProgetto('Luna Ultra 5'), ['Luna', 'Ultra']);
  assert.deepEqual(nomiPerTrascrizione('Prodotto: Insta360 X5', 'Luna Ultra 5'), ['Insta360', 'Luna', 'Ultra']);
  proteggiNomi(nomiDelProgetto('Luna Ultra 5'));
  const piano = { parole: [{ at: 1, dur: 0.3, w: 'Luna' }, { at: 2, dur: 0.3, w: 'muto' }] };
  applicaParole(piano, {}, [{ sbagliata: 'Luna', giusta: 'Go 3' }, { sbagliata: 'muto', giusta: 'mute' }]);
  assert.equal(piano.parole[0].w, 'Luna', 'nome del progetto protetto');
  assert.equal(piano.parole[1].w, 'mute', 'le altre correzioni valgono');
  proteggiNomi([]);
});
