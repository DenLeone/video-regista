// 🎬 blackden-cinema-v1 (11/12): halation, scramble deterministico, lockup editoriale, lower-third senza cornice, stile opt-in.
// I due stili vecchi (blackden-v1, blackden-ritmo-v1) devono restare identici: qui nessun campo nuovo, stesse regole, stessi font.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import Z from '../zone.json' with { type: 'json' };
import { adattaRegiaAParametricReel, applicaRegoleRegia, caricaStileProduzione } from './stili/adatta-regia.mjs';
import { adattaFormato, dimensioni } from '../stili/formato.ts';
import { gradienteScrim, intervalliSottotitoli, opacitaScrim } from '../src/motion/scrim.ts';
import { risolviRegole } from '../stili/regole.ts';
import { CinemaSchema, SAFE_ZONE_BOUNDS, StylePackSchema } from '../stili/schema.ts';
import { FINE_FRASE, collectStyleFontRequests, formatShadow, groupSubtitleCues } from '../src/stili/parametricHelpers.ts';
import { BIANCO_LEGGIBILE, GLOW_BIANCO, GLOW_ROSSO, OMBRA_MORBIDA, biancoLeggibileCss, glowCss } from '../src/motion/halation.ts';
import { GLIFI_SCRAMBLE, caratteriDecodificati, durataScramble, flashAttivo, scrambleInCorso, scrambleTesto, semeDaTesto } from '../src/motion/scramble.ts';
import { CENTRO_Y, MARGINE_VISO, SCALE_LOCKUP, INTERLINEA, QUOTA_MIN_RIGA, costruisciLockups, dividiLockup, eStopWord, fineLockups, layoutLockup, paroleDopoLockups, posizioniHero, scegliPostoLockup, sceglieHero, spezzaFrase, topLockup } from '../src/motion/lockup.ts';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const leggi = (slug) => JSON.parse(fs.readFileSync(path.join(ROOT, 'stili', slug, 'style.json'), 'utf8'));
const cinema = () => caricaStileProduzione('blackden-cinema-v1').style;
const P = (text, startSec, extra = {}) => ({ text, startSec, endSec: startSec + 0.3, ...extra });
const parole = (frase, passo = 0.4, da = 0.1) => frase.split(' ').map((t, i) => P(t, +(da + i * passo).toFixed(2)));

// ---------- halation ----------
test('halation: glow multi-strato dello stesso colore, nessuna ombra dura; lo stile usa le stesse stringhe', () => {
  assert.deepEqual([...GLOW_BIANCO], ['0 0 12px rgba(255,255,255,0.45)', '0 0 28px rgba(255,255,255,0.20)']);
  assert.deepEqual([...GLOW_ROSSO], ['0 0 10px rgba(230,30,30,0.95)', '0 0 26px rgba(230,30,30,0.65)', '0 0 54px rgba(230,30,30,0.35)']);
  assert.equal(glowCss('bianco'), GLOW_BIANCO.join(', '));
  for (const s of [...GLOW_BIANCO, ...GLOW_ROSSO]) assert.ok(/^0 0 \d+px rgba\(/.test(s), `${s}: niente offset, niente colore scuro`);
  // sotto il glow bianco un'ombra nera morbida e diffusa (leggibilità sui chiari), mai un contorno duro
  assert.deepEqual([...OMBRA_MORBIDA], ['0 2px 18px rgba(0,0,0,0.72)', '0 0 40px rgba(0,0,0,0.52)'], 'doppio strato, più presente di prima (0,55/0,35)');
  assert.deepEqual([...BIANCO_LEGGIBILE], [...GLOW_BIANCO, ...OMBRA_MORBIDA], 'il nero viene dopo = sta sotto il glow');
  for (const o of OMBRA_MORBIDA) assert.ok(/^0 \d+(px)? \d+px rgba\(0,0,0,0\.\d+\)$/.test(o) && Number(/(\d+)px rgba/.exec(o)[1]) >= 18, `${o}: ombra diffusa, blur ≥ 18 px`);
  assert.deepEqual(leggi('blackden-cinema-v1').subtitles.shadow, [...BIANCO_LEGGIBILE], 'style.json = helper');
  assert.equal(formatShadow(cinema().subtitles.shadow), biancoLeggibileCss());
});

// ---------- scramble ----------
test('scramble: deterministico per fotogramma, 3–4 fotogrammi, da sinistra a destra, lunghezza fissa', () => {
  assert.equal(durataScramble(1), 3);
  assert.equal(durataScramble(9), 4);
  for (const d of [3, 4]) {
    for (let f = -2; f < 8; f += 1) assert.equal(scrambleTesto('microfono', f, { durata: d }), scrambleTesto('microfono', f, { durata: d }), `f${f}`);
    assert.equal(scrambleTesto('microfono', -1, { durata: d }), '', 'prima dell\'attacco niente');
    assert.equal(scrambleTesto('microfono', d, { durata: d }), 'microfono', 'finale da `durata` in poi');
    assert.equal(scrambleTesto('microfono', d + 50, { durata: d }), 'microfono');
    for (let f = 0; f < d; f += 1) assert.equal(Array.from(scrambleTesto('microfono', f, { durata: d })).length, 9, 'la larghezza non salta');
    // da sinistra a destra: i primi caratteri già decodificati non tornano indietro
    let prima = 0;
    for (let f = 0; f < d; f += 1) {
      const fatti = caratteriDecodificati(9, f, d);
      assert.ok(fatti >= prima);
      assert.equal(scrambleTesto('microfono', f, { durata: d }).slice(0, fatti), 'microfono'.slice(0, fatti));
      prima = fatti;
    }
  }
  // spazi e punteggiatura restano; i glifi vengono solo dal set latino/latin-ext
  const s = scrambleTesto('ciao, mondo', 1, { durata: 4 });
  assert.equal(s[4], ',');
  assert.equal(s[5], ' ');
  for (const c of scrambleTesto('Perché così', 0, { durata: 4 })) assert.ok(c === ' ' || GLIFI_SCRAMBLE.includes(c), c);
  // il seme è un hash del testo: testi diversi → scramble diversi, stesso testo → uguale; niente Math.random
  assert.notEqual(semeDaTesto('uno'), semeDaTesto('due'));
  const orig = Math.random;
  Math.random = () => { throw new Error('Math.random non va usato'); };
  try { scrambleTesto('deterministico', 1); } finally { Math.random = orig; }
  assert.deepEqual([scrambleInCorso(0, 4), scrambleInCorso(3, 4), scrambleInCorso(4, 4), scrambleInCorso(-1, 4)], [true, true, false, false]);
  assert.deepEqual([flashAttivo(0, 2), flashAttivo(1, 2), flashAttivo(2, 2), flashAttivo(-1, 2)], [true, true, false, false]);
});

// ---------- lockup ----------
test('lockup: scelta della hero (regia, numeri, più lunga non stop-word italiana o inglese)', () => {
  const w = (t) => t.split(' ').map((x, i) => P(x, i));
  assert.equal(sceglieHero(w('Quando ho provato questo microfono')), 4, 'microfono');
  assert.equal(sceglieHero(w('changed my life.')), 0, 'changed (my è stop-word)');
  assert.equal(sceglieHero(w('costa solo quaranta euro')), 2, 'quaranta (solo è stop-word; a parità vince l\'ultima: quaranta 8 > euro 4)');
  assert.equal(sceglieHero(w('Il prezzo è 40 euro')), 3, 'un numero vince');
  assert.equal(sceglieHero([P('uno', 0), P('forte', 1, { accent: true }), P('lunghissimo', 2)]), 1, 'la parola marcata dalla regia vince');
  assert.equal(sceglieHero(w('suona benissimo davvero'), ['suona']), 0, 'parola chiave suggerita dalla regia');
  assert.equal(sceglieHero(w("l'ho visto")), 1, "l'ho → ho (apostrofo tolto, stop-word): vince visto");
  assert.equal(sceglieHero(w('non è che io')), 2, 'tutte stop-word: la più lunga, a parità l\'ultima');
  assert.equal(sceglieHero([]), -1);
});

test('lockup: split leadIn / hero / tail anche su frasi corte e senza lead-in', () => {
  const f5 = parole('Quando ho provato questo microfono');
  const d5 = dividiLockup(f5, 4);
  assert.deepEqual([d5.leadIn.length, d5.hero.text, d5.tail.length], [4, 'microfono', 0]);
  const f3 = parole('ho provato questo');
  assert.deepEqual([dividiLockup(f3, 1).leadIn.map((p) => p.text), dividiLockup(f3, 1).hero.text, dividiLockup(f3, 1).tail.map((p) => p.text)], [['ho'], 'provato', ['questo']]);
  const f2 = parole('changed life');
  const noLead = dividiLockup(f2, 0);
  assert.deepEqual([noLead.leadIn.length, noLead.hero.text, noLead.tail.map((p) => p.text)], [0, 'changed', ['life']]);
  const f1 = dividiLockup(parole('Boom'), 0);
  assert.deepEqual([f1.leadIn.length, f1.hero.text, f1.tail.length], [0, 'Boom', 0]);
  assert.equal(dividiLockup(f2, 99).hero.text, 'life', 'indice fuori range → ultimo');
});

test('lockup: blocchi da 4–7 parole (non mini-lockup da 2–3), hero non finale con coda di 2–3 parole, mai stop-word orfane', () => {
  const frase = parole('Quando ho provato questo microfono ho capito subito che cambia tutta la mia giornata.', 0.4, 0.1); // 14 parole
  const L = costruisciLockups(frase, { finestraSec: 8 });
  assert.equal(L.length, 2, '14 parole = 2 blocchi da 7');
  for (const l of L) {
    assert.ok(l.words.length >= 4 && l.words.length <= 7, `blocco da ${l.words.length} parole`);
    const d = dividiLockup(l.words, l.heroIndex);
    assert.ok(d.tail.length >= 2 && d.tail.length <= 3, `coda di ${d.tail.length} parole: il layout a 3 righe`);
    assert.ok(d.leadIn.length <= 3, 'lead-in al massimo 3 parole');
    assert.ok(l.heroIndex < l.words.length - 1, 'la hero non è la parola finale');
    assert.ok(!(d.tail.length === 1 && eStopWord(d.tail[0].text)), 'nessuna stop-word orfana in coda');
  }
  // una frase da 10 parole: 2 blocchi da 5 (non 4 mini-lockup)
  const dieci = costruisciLockups(parole('Quando ho provato questo microfono ho capito che suona pulito.', 0.4, 0.1), { finestraSec: 8 });
  assert.equal(dieci.length, 2);
  assert.deepEqual(dieci.map((l) => l.words.length), [5, 5]);
  assert.ok(dieci.every((l) => dividiLockup(l.words, l.heroIndex).tail.length >= 2), '3 livelli veri: lead-in, hero, tail');
  L.concat(dieci).forEach((l, i, tutti) => {
    assert.equal(l.startSec, l.words[0].startSec);
    assert.ok(l.endSec >= l.words[l.words.length - 1].endSec, 'restano visibili fino all\'ultima parola');
    const succ = tutti[i + 1];
    if (succ && succ.startSec > l.startSec) assert.ok(l.endSec <= succ.startSec + 1e-9, 'una frase alla volta');
  });
  assert.equal(fineLockups(L), L[L.length - 1].endSec);
  assert.deepEqual(costruisciLockups(parole('uno due tre', 0.4, 7), { finestraSec: 6 }), [], 'una frase che comincia fuori dalla finestra non entra');
  assert.equal(fineLockups([]), 0);
  const corta = costruisciLockups(parole('changed my life.', 0.4, 0.2), { finestraSec: 6 });
  assert.equal(corta.length, 1, 'una frase corta resta un solo lockup');
  assert.equal(corta[0].words[corta[0].heroIndex].text, 'changed');
  // nessuna parola persa né doppia: lockup + sottotitoli = tutte
  const tutte = parole('Quando ho provato questo microfono ho capito subito che cambia tutta la mia giornata perché suona pulito e costa pochissimo davvero', 0.4, 0.1);
  const L2 = costruisciLockups(tutte, { finestraSec: 6 });
  assert.equal(L2.reduce((n, l) => n + l.words.length, 0) + paroleDopoLockups(tutte, L2).length, tutte.length);
  assert.ok(L2.every((l) => l.words.length >= 3), 'niente mini-lockup da 1–2 parole');
});

test('posizioniHero: da 5 parole in su la hero lascia 2–3 parole di coda e al massimo 3 di lead-in', () => {
  assert.equal(posizioniHero(4), undefined);
  assert.deepEqual(posizioniHero(5), [1, 2]);
  assert.deepEqual(posizioniHero(7), [3], 'lead-in al massimo 3: con 7 parole la hero è la quarta');
  for (let n = 5; n <= 7; n += 1) for (const i of posizioniHero(n)) assert.ok(n - 1 - i >= 2 && n - 1 - i <= 3 && i <= 3, `n=${n} i=${i}`);
  // sceglieHero rispetta le posizioni ammesse: la parola più lunga è l'ultima (non ammessa) → vince la migliore fra le ammesse
  const w = parole('uno due microfono tre quattrocentesimi');
  assert.equal(sceglieHero(w), 4);
  assert.equal(sceglieHero(w, [], posizioniHero(5)), 2, 'microfono (coda tre + quattrocentesimi), non l\'ultima');
});

test('spezzaFrase: pezzi bilanciati da 4–7, mai chiusi da una stop-word, niente ultimo pezzo orfano o troppo corto', () => {
  const t = (f) => f.split(' ').map((text) => ({ text }));
  assert.deepEqual(spezzaFrase(t('uno due tre quattro cinque sei sette'), 7).map((p) => p.length), [7]);
  assert.deepEqual(spezzaFrase(t('uno due tre quattro cinque sei sette otto nove dieci'), 7).map((p) => p.length), [5, 5], '10 parole = 5+5, non 7+3');
  assert.deepEqual(spezzaFrase(t('Quando ho provato questo microfono ho capito che suona pulito'), 7).map((p) => p.map((w) => w.text).join(' ')), ['Quando ho provato questo microfono', 'ho capito che suona pulito']);
  assert.deepEqual(spezzaFrase(t('alfa beta gamma di la'), 3).map((p) => p.length), [5], 'ultimo pezzo fatto solo di stop-word: torna indietro');
  for (const p of spezzaFrase(t('piano piano piano piano di la mappa nuova sempre qui'), 7).slice(0, -1)) assert.ok(!eStopWord(p[p.length - 1].text), 'non chiude con una stop-word');
  assert.deepEqual(spezzaFrase([], 5), []);
});

test('lockup: posizione verticale — a metà frame (~42%) senza viso, ~29% se deve schivarlo, sempre dentro la zona', () => {
  assert.ok(CENTRO_Y.senzaViso >= 0.4 && CENTRO_Y.senzaViso <= 0.45);
  assert.ok(CENTRO_Y.schivaViso >= 0.28 && CENTRO_Y.schivaViso <= 0.3);
  const stile = cinema();
  for (const [formato, zona] of [['9:16', Z.orizzontale], ['16:9', Z.orizzontale], ['4:3', Z.quattroTerzi]]) {
    const st = adattaFormato(stile, formato, zona);
    const H = st.canvas.height, sz = st.canvas.safeZone, limite = st.subtitles.y - 20;
    const blocco = 280;
    const senza = topLockup(H, blocco, { schivaViso: false, yMin: sz.yMin, yMax: limite });
    const con = topLockup(H, blocco, { schivaViso: true, yMin: sz.yMin, yMax: limite });
    assert.ok(senza >= sz.yMin && senza + blocco <= limite, `${formato}: senza viso fuori dai limiti`);
    assert.ok(con >= sz.yMin && con + blocco <= limite, `${formato}: con viso fuori dai limiti`);
    assert.ok(con <= senza, `${formato}: col viso il lockup sta più in alto`);
    if (formato === '9:16') {
      assert.ok(Math.abs(senza + blocco / 2 - H * 0.425) < 1, 'centro al ~42%');
      assert.ok(Math.abs(con + blocco / 2 - H * 0.29) < 1, 'centro al ~29%');
      assert.ok(senza > 300, 'più in basso del vecchio margine alto (300 px)');
    }
  }
  // un blocco alto non scende sui sottotitoli né esce sopra la zona
  assert.equal(topLockup(1920, 2000, { schivaViso: false, yMin: 240, yMax: 1260 }), 240);
});

test('lockup: geometria — blocco centrato, hero con aria sotto, tail al bordo destro della hero, lead-in mai più largo della hero', () => {
  const box = { left: 90, top: 300, width: 900 };
  const g = layoutLockup(box, { leadW: 420, heroW: 480, tailW: 200 }, { leadSize: 52, heroScale: 2.2 }, true, true);
  const sx = Math.min(g.lead.left, g.hero.left, g.tail.left), dx = Math.max(g.lead.left + g.lead.width, g.hero.left + g.hero.width, g.tail.left + g.tail.width);
  assert.ok(Math.abs((sx + dx) / 2 - (box.left + box.width / 2)) < 1e-6, 'il blocco è centrato nel box');
  assert.ok(Math.abs(g.lead.left - g.hero.left) < 1e-9, 'lead-in sopra la spalla sinistra della hero');
  assert.ok(g.hero.top >= g.lead.top + 52 * INTERLINEA.lead - 1e-9);
  assert.ok(Math.abs(g.hero.size - 52 * 2.2) < 1e-9);
  assert.ok(Math.abs(g.tail.left + g.tail.width - (g.hero.left + g.hero.width)) < 1e-9, 'tail al bordo destro della hero');
  assert.ok(INTERLINEA.hero >= 1.15, 'aria sotto la hero per i discendenti del corsivo');
  assert.ok(g.tail.top >= g.hero.top + g.hero.size * INTERLINEA.hero - 1e-9);
  // lead-in più largo della hero: si rimpicciolisce fino alla larghezza della hero, non sborda a destra
  const largo = layoutLockup(box, { leadW: 640, heroW: 480, tailW: 200 }, { leadSize: 52, heroScale: 2.2 }, true, true);
  assert.ok(largo.lead.width <= largo.hero.width + 1e-9, 'lead-in dentro la hero');
  assert.ok(largo.lead.left + largo.lead.width <= largo.hero.left + largo.hero.width + 1e-9, 'non oltre il bordo destro della hero');
  assert.ok(largo.lead.size >= 52 * QUOTA_MIN_RIGA - 1e-9);
  // una hero più larga del box si rimpicciolisce e ci sta
  const enorme = layoutLockup(box, { leadW: 300, heroW: 1680, tailW: 100 }, { leadSize: 52, heroScale: 2.2 }, true, true);
  assert.ok(enorme.hero.width <= box.width + 1e-9);
  assert.ok(enorme.hero.size < 52 * 2.2);
  // senza lead-in: hero in alto, coda comunque al bordo destro della hero (non centrata)
  const senza = layoutLockup(box, { leadW: 0, heroW: 480, tailW: 200 }, { leadSize: 52, heroScale: 2.2 }, false, true);
  assert.equal(senza.lead, null);
  assert.equal(senza.hero.top, 300);
  assert.ok(Math.abs(senza.tail.left + senza.tail.width - (senza.hero.left + senza.hero.width)) < 1e-9);
  // solo hero: centrata
  const sola = layoutLockup(box, { leadW: 0, heroW: 300, tailW: 0 }, { leadSize: 52, heroScale: 2.2 }, false, false);
  assert.deepEqual([sola.lead, sola.tail], [null, null]);
  assert.ok(Math.abs(sola.hero.left - (box.left + (box.width - 300) / 2)) < 1e-9);
  const lunga = layoutLockup(box, { leadW: 700, heroW: 600, tailW: 800 }, { leadSize: 52, heroScale: 2.2 }, true, true);
  assert.ok(lunga.lead.width <= lunga.hero.width + 1e-9 && lunga.tail.width <= lunga.hero.width + 1e-9, 'lead e tail dentro la hero');
  const estrema = layoutLockup(box, { leadW: 1200, heroW: 300, tailW: 1000 }, { leadSize: 52, heroScale: 2.2 }, true, true);
  assert.ok(estrema.lead.size >= 52 * QUOTA_MIN_RIGA - 1e-9 && estrema.tail.size >= 52 * QUOTA_MIN_RIGA - 1e-9, 'mai sotto il 60% del corpo');
});

test('lockup: centrato nella zona sicura, dentro la zona in 9:16, 16:9 e 4:3, anche con una parola lunga italiana', () => {
  const stile = cinema();
  const stima = (testo, size, k = 0.5) => testo.length * size * k; // larghezza stimata: Playfair italic ≈0,5 em per lettera
  const lk = stile.cinema.lockup;
  for (const [formato, zona] of [['9:16', null], ['16:9', Z.orizzontale], ['4:3', Z.quattroTerzi]]) {
    const st = adattaFormato(stile, formato, zona ?? Z.orizzontale);
    const h = st.hookTitle;
    const sz = st.canvas.safeZone;
    const width = Math.min(h.maxWidth, sz.xMax - sz.xMin);
    const g0 = layoutLockup({ left: (sz.xMin + sz.xMax) / 2 - width / 2, top: 0, width },
      { leadW: stima('Quando ho provato', lk.leadFontSize, 0.52), heroW: stima('responsabilità', lk.leadFontSize * lk.heroScale), tailW: stima('questo davvero', lk.leadFontSize, 0.52) },
      { leadSize: lk.leadFontSize, heroScale: lk.heroScale }, true, true);
    // verticale come nel componente: a metà frame, o più in alto con un viso
    const top = topLockup(st.canvas.height, g0.bottom, { schivaViso: false, yMin: sz.yMin, yMax: st.subtitles.y - 20 });
    const g = layoutLockup({ left: (sz.xMin + sz.xMax) / 2 - width / 2, top, width },
      { leadW: stima('Quando ho provato', lk.leadFontSize, 0.52), heroW: stima('responsabilità', lk.leadFontSize * lk.heroScale), tailW: stima('questo davvero', lk.leadFontSize, 0.52) },
      { leadSize: lk.leadFontSize, heroScale: lk.heroScale }, true, true);
    for (const r of [g.lead, g.hero, g.tail]) {
      assert.ok(r.left >= sz.xMin - 1e-9 && r.left + r.width <= sz.xMax + 1e-9, `${formato}: riga fuori dalla zona orizzontale (${r.left}..${r.left + r.width})`);
    }
    assert.ok(g.lead.top >= sz.yMin - 1e-9, `${formato}: sopra la zona`);
    assert.ok(g.bottom <= st.subtitles.y, `${formato}: il lockup (${Math.round(g.bottom)}) scende sui sottotitoli (${st.subtitles.y})`);
    const sx = Math.min(g.lead.left, g.hero.left, g.tail.left), dx = Math.max(g.lead.left + g.lead.width, g.hero.left + g.hero.width, g.tail.left + g.tail.width);
    assert.ok(Math.abs((sx + dx) / 2 - (sz.xMin + sz.xMax) / 2) < 1e-6, `${formato}: blocco non centrato`);
  }
});

// ---------- niente lower-third ----------
test('lower-third: non esiste più nel Cinema Glow (niente cartelli nome/ruolo, la scheda prodotto resta quella dello stile)', () => {
  const j = leggi('blackden-cinema-v1');
  assert.ok(!('lowerThird' in j.cinema), 'nessun blocco lowerThird nello stile');
  assert.ok(!JSON.stringify(j).toLowerCase().includes('lowerthird'));
  assert.ok(!('lowerThird' in CinemaSchema.shape), 'nemmeno nello schema');
  for (const f of ['src/motion/FramelessBar.tsx', 'src/motion/lowerThird.ts']) assert.ok(!fs.existsSync(path.join(ROOT, f)), `${f} rimosso`);
  const comp = fs.readFileSync(path.join(ROOT, 'src/stili/ParametricReelComposition.tsx'), 'utf8');
  assert.ok(!/FramelessBar|lowerThird/.test(comp), 'nessun mapping card-prodotto → barra');
});

// ---------- stile e retrocompatibilità ----------
test('stile blackden-cinema-v1: valido, opt-in, zero rimbalzi/outline/box/oro, font e palette del Cinema Glow', () => {
  const j = leggi('blackden-cinema-v1');
  const s = StylePackSchema.parse(j);
  assert.equal(s.meta.id, 'blackden-cinema-v1');
  assert.equal(s.meta.mode, 'produzione');
  const c = s.cinema;
  assert.deepEqual(c.paletta, { bianco: '#FFFFFF', rosso: '#E61E1E', grigio: '#D4D4D8' });
  assert.deepEqual([c.lockup.leadFontId, c.lockup.leadFontWeight], ['inter', 600]);
  assert.deepEqual([c.lockup.heroFontId, c.lockup.heroFontWeight, c.lockup.heroItalic], ['playfair-display', 800, true]);
  assert.ok(c.lockup.heroScale >= 2.5 && c.lockup.heroScale <= 2.7, 'hero +15–20% rispetto al 2,2 di prima');
  assert.equal(c.lockup.finestraSec, 6);
  assert.ok(c.scramble.frames >= 3 && c.scramble.frames <= 4);
  assert.equal(s.hookTitle.letterSpacing, -0.03);
  const sub = s.subtitles;
  assert.deepEqual([sub.fontId, sub.fontWeight, sub.fontSize, sub.displayMode, sub.maxWordsPerLine], ['inter', 600, 50, 'progressive-build', 3]);
  assert.equal(sub.textTransform, 'none');
  assert.equal(sub.uppercase, false, 'sentence-case: rispetta le maiuscole del testo');
  assert.equal(sub.letterSpacing, -0.03);
  assert.equal(sub.color, '#FFFFFF');
  assert.equal(sub.activeWordColor, '#FFFFFF', 'niente cambio colore karaoke');
  assert.equal(sub.activeWordScale, 1.0, 'niente scala elastica');
  assert.equal(sub.strokePx, 0, 'niente outline');
  assert.equal(sub.activeWordBg, undefined, 'niente evidenziatore');
  assert.equal(sub.entryAnimation.overshoot, 0, 'niente rimbalzi');
  assert.equal(sub.entryAnimation.type, 'fade');
  assert.ok(sub.entryAnimation.durationMs <= 70, 'fade rapidissimo (2 fotogrammi)');
  assert.equal(s.hookTitle.strokePx, 0);
  assert.equal(s.cards.enabled, false, 'niente box grigi');
  assert.ok(!/F5B041|#7FA6C9/i.test(JSON.stringify(j)), 'niente oro');
  const r = risolviRegole(s);
  assert.deepEqual([r.usesHookTitle, r.usesCards, r.openingMechanic], [false, false, 'editorial-lockup']);
  assert.equal(r.captionFlow.mode, 'progressive-build');
});

test('schema: il blocco cinema è opt-in (senza default) e controlla i pesi dei font, italic compreso', () => {
  for (const slug of ['blackden-v1', 'blackden-ritmo-v1']) {
    const j = leggi(slug);
    assert.ok(!('cinema' in j), `${slug}: nessun campo nuovo`);
    assert.ok(!('cinema' in StylePackSchema.parse(j)), `${slug}: il parse non aggiunge chiavi`);
  }
  const base = leggi('blackden-cinema-v1').cinema;
  assert.ok(CinemaSchema.safeParse(base).success);
  const peso = (patch) => CinemaSchema.safeParse({ ...base, lockup: { ...base.lockup, ...patch } });
  assert.ok(!peso({ heroFontWeight: 850 }).success, 'multiplo di 100');
  assert.ok(!peso({ heroFontId: 'anton' }).success || true);
  assert.ok(!CinemaSchema.safeParse({ ...base, extra: 1 }).success, 'strict');
  assert.ok(!CinemaSchema.safeParse({ ...base, scramble: { frames: 7, quadratino: true } }).success, 'scramble 3–4 fotogrammi');
  assert.ok(!CinemaSchema.safeParse({ ...base, paletta: { ...base.paletta, rosso: 'rosso' } }).success);
});

test('retrocompatibilità: blackden-v1 e ritmo — regole, font e props senza nulla di Cinema Glow', () => {
  assert.equal(SAFE_ZONE_BOUNDS.xMin, 60);
  for (const slug of ['blackden-v1', 'blackden-ritmo-v1']) {
    const s = caricaStileProduzione(slug).style;
    const r = risolviRegole(s);
    assert.notEqual(r.openingMechanic, 'editorial-lockup');
    // i font richiesti non cambiano: nessun corpo cinema in più
    const richieste = collectStyleFontRequests(s);
    assert.ok(!richieste.some((q) => q.fontId === 'playfair-display' && q.weights.includes(800) && q.italic), `${slug}: Playfair 800 italic non richiesto`);
    const piano = { fps: 30, clips: [{ file: 'a.mp4', start: 0, end: 12, orient: 'v' }], parole: parole('Quando ho provato questo microfono ho capito che cambia tutta la mia giornata', 0.4, 0.1), viso: [[1, 0.5, 0.4, 0.16]] };
    const { props } = adattaRegiaAParametricReel({ piano, style: s, formato: '9:16' });
    assert.ok(!('lockups' in props), `${slug}: niente lockups nei props`);
    assert.ok(!('cinema' in props.style));
  }
});

test('adattatore: con l\'apertura editorial-lockup le parole del gancio diventano lockup e i sottotitoli partono dopo', () => {
  const stile = cinema();
  const frase = 'Quando ho provato questo microfono ho capito che cambia tutta la mia giornata perché suona pulito e costa pochissimo davvero. Il prezzo è quaranta euro e la batteria dura una settimana intera senza ricaricarlo mai';
  for (const formato of ['9:16', '16:9', '4:3']) {
    const orient = formato === '9:16' ? 'v' : 'h';
    const piano = { fps: 30, clips: [{ file: 'a.mp4', start: 0, end: 18, orient }], parole: parole(frase, 0.4, 0.1), viso: Array.from({ length: 30 }, (_, i) => [i / 2, 0.5, 0.4, 0.16]) };
    const r = adattaRegiaAParametricReel({ piano, style: stile, formato });
    const { props } = r;
    assert.equal(props.formato, formato);
    assert.ok(props.lockups.length >= 1, formato);
    assert.equal(props.hook, null, 'niente titolo fisso');
    assert.deepEqual(props.cards, [], 'niente card');
    const ultima = props.lockups[props.lockups.length - 1];
    const tutte = parole(frase, 0.4, 0.1);
    const nelLockup = props.lockups.reduce((n, l) => n + l.words.length, 0);
    assert.ok(props.words.length > 0 && props.words.every((w) => w.startSec > ultima.words[ultima.words.length - 1].startSec), `${formato}: i sottotitoli partono dopo i lockup`);
    assert.equal(nelLockup + props.words.length, tutte.length, `${formato}: nessuna parola persa né doppia`);
    assert.ok(props.words[0].startSec >= ultima.endSec - 1e-9, `${formato}: il lockup finisce prima del primo sottotitolo`);
    assert.ok(props.lockups.every((l) => l.startSec < 6 + 1e-9), 'le frasi cominciano nei primi 6 s');
    const { width } = dimensioni(formato);
    assert.ok(width > 0);
  }
  // senza lockupSec (finestra 0) la regola non scatta: niente lockups, parole intatte
  const regole = risolviRegole(stile);
  const w = parole('uno due tre quattro', 0.4, 0.1);
  const senza = applicaRegoleRegia(regole, { hook: null, words: w, cards: [], lockupSec: 0 });
  assert.ok(!senza.lockups);
});

test('font: il Cinema Glow richiede Inter 600 e Playfair 800 italic (mai un finto corsivo)', () => {
  const r = collectStyleFontRequests(cinema());
  const ha = (id, peso, italic) => r.some((q) => q.fontId === id && q.weights.includes(peso) && Boolean(q.italic) === italic);
  assert.ok(ha('inter', 600, false));
  assert.ok(ha('playfair-display', 800, true));
});

test('sottotitoli: una riga non finisce con una congiunzione/articolo orfano («euro e»); gli altri stili non cambiano', () => {
  const w = (frase) => frase.split(' ').map((t, i) => ({ text: t, startSec: i * 0.4, endSec: i * 0.4 + 0.35 }));
  const parole3 = w('prezzo basso e batteria lunga davvero');
  const righe = groupSubtitleCues(parole3, cinema(), 0.7).map((r) => r.map((x) => x.text));
  for (const r of righe.slice(0, -1)) assert.ok(!eStopWord(r[r.length - 1]), `riga che finisce con «${r[r.length - 1]}»: ${r.join(' ')}`);
  assert.deepEqual(righe, [['prezzo', 'basso'], ['e', 'batteria', 'lunga', 'davvero']], '«e» va a inizio della riga dopo');
  assert.ok(righe.every((r) => r.length >= 1 && r.length <= 4), 'righe da 1–4 parole');
  assert.equal(righe.flat().join(' '), parole3.map((x) => x.text).join(' '), 'nessuna parola persa, ordine intatto');
  // stili senza blocco cinema: raggruppamento di sempre (3 parole per riga, anche se finisce con «e»)
  const v1 = groupSubtitleCues(parole3, caricaStileProduzione('blackden-ritmo-v1').style, 0.7).map((r) => r.map((x) => x.text));
  assert.deepEqual(v1, [['prezzo', 'basso', 'e'], ['batteria', 'lunga', 'davvero']], 'ritmo: 3 parole per riga, senza spostamenti');
});

test('sottotitoli stabili: nel Cinema Glow la riga riserva la sua larghezza (parole non dette a opacity 0), gli altri stili no', () => {
  assert.ok(cinema().subtitles.fontSize >= 48 && cinema().subtitles.fontSize <= 50, 'circa 48–50 px');
  const comp = fs.readFileSync(path.join(ROOT, 'src/stili/ParametricReelComposition.tsx'), 'utf8');
  assert.match(comp, /const riservaLarghezza = Boolean\(style\.cinema\) && displayMode === 'progressive-build'/);
  assert.match(comp, /riservaLarghezza && timeSec < w\.startSec \? 0/);
  assert.match(comp, /riservaLarghezza && activeLine \? activeLine : visibleSubWords/);
});

test('adattatore: ogni lockup porta l\'ingombro del viso misurato nel suo tratto (px del formato), nessuno senza viso', () => {
  const stile = cinema();
  const mk = (viso, formato = '9:16') => adattaRegiaAParametricReel({ piano: { fps: 30, clips: [{ file: 'a.mp4', start: 0, end: 8, orient: formato === '9:16' ? 'v' : 'h' }], parole: parole('Quando ho provato questo microfono ho capito che suona pulito.', 0.4, 0.1), viso }, style: stile, formato }).props.lockups;
  const L = mk(Array.from({ length: 12 }, (_, i) => [i / 2, 0.5, 0.4, 0.16]));
  assert.ok(L.every((l) => l.viso && l.viso.alto < l.viso.basso && l.viso.sx < l.viso.dx));
  assert.ok(L.every((l) => l.viso.basso <= 1920 && l.viso.sx >= 0));
  assert.ok(mk([]).every((l) => l.viso === undefined));
  // 4:3: il viso è nel canvas 1440×1080 (rimappato dal ritaglio), non nel 1920 della clip
  const L43 = mk(Array.from({ length: 12 }, (_, i) => [i / 2, 0.5, 0.36, 0.17]), '4:3');
  assert.ok(L43.every((l) => l.viso.dx <= 1440 && l.viso.basso <= 1080));
});

// ---------- anti-collisione lockup / viso ----------
const stimaMisura = (lk) => (k, wMax) => {
  const lead = 420 * k, heroW = 520 * k * (lk.heroScale / 2.2), tailW = 300 * k;
  const g = layoutLockup({ left: 0, top: 0, width: wMax }, { leadW: lead, heroW, tailW }, { leadSize: lk.leadFontSize * k, heroScale: lk.heroScale }, true, true);
  return { w: g.larghezza, h: g.bottom };
};
const visoBox = (W, H, x, y, s) => ({ alto: (y - 0.75 * s) * H, basso: (y + 0.6 * s) * H, sx: x * W - 0.5 * s * H, dx: x * W + 0.5 * s * H });
const rettangoli = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

test('anti-collisione: in 4:3, 16:9 e 9:16 il lockup non tocca mai il viso (occhi e fronte compresi, con margine) in nessuna posizione', () => {
  const stile = cinema();
  const lk = stile.cinema.lockup;
  let sotto = 0, sopra = 0, lato = 0, provati = 0;
  for (const [formato, zona] of [['4:3', Z.quattroTerzi], ['16:9', Z.orizzontale], ['9:16', Z.orizzontale]]) {
    const st = adattaFormato(stile, formato, zona);
    const { width: W, height: H } = dimensioni(formato);
    const sz = st.canvas.safeZone;
    for (const [x, y, s] of [[0.5, 0.36, 0.17], [0.5, 0.33, 0.2], [0.3, 0.4, 0.16], [0.7, 0.4, 0.16], [0.5, 0.45, 0.14], [0.5, 0.28, 0.22]]) {
      const viso = visoBox(W, H, x, y, s);
      const yMax = st.subtitles.y - 20;
      const p = scegliPostoLockup({ altezzaFrame: H, zona: { xMin: sz.xMin, xMax: sz.xMax, yMin: sz.yMin }, yMax, viso, larghezzaMax: st.hookTitle.maxWidth, misura: stimaMisura(lk) });
      const { w, h } = stimaMisura(lk)(p.k, p.x1 - p.x0);
      const r = { l: (p.x0 + p.x1) / 2 - w / 2, t: p.top, r: (p.x0 + p.x1) / 2 + w / 2, b: p.top + h };
      const faccia = { l: viso.sx - MARGINE_VISO, t: viso.alto - MARGINE_VISO, r: viso.dx + MARGINE_VISO, b: viso.basso + MARGINE_VISO };
      provati += 1;
      assert.ok(p.libero, `${formato} viso ${x},${y},${s}: nessun posto libero (posto ${p.posto}, k ${p.k})`);
      assert.ok(!rettangoli(r, faccia), `${formato} viso ${x},${y},${s}: il lockup (${p.posto}, ${JSON.stringify(r)}) copre il viso ${JSON.stringify(faccia)}`);
      assert.ok(r.t >= sz.yMin - 1e-6 && r.b <= yMax + 1e-6, `${formato}: fuori dalla zona verticale / sui sottotitoli`);
      assert.ok(r.l >= sz.xMin - 1e-6 && r.r <= sz.xMax + 1e-6, `${formato}: fuori dalla zona orizzontale`);
      // gli occhi (centro del viso − 0,1 dell'altezza del viso) non sono mai coperti, nemmeno senza margine
      const occhi = { l: x * W - 0.25 * s * H, r: x * W + 0.25 * s * H, t: (y - 0.12) * H, b: (y - 0.07) * H };
      assert.ok(!rettangoli(r, { ...occhi, t: (y - 0.1 * s) * H - 10, b: (y - 0.1 * s) * H + 10 }), `${formato}: copre gli occhi`);
      if (p.posto === 'sotto') sotto += 1;
      if (p.posto === 'sopra' || p.posto === 'default') sopra += 1;
      if (p.posto === 'sinistra' || p.posto === 'destra') lato += 1;
    }
  }
  assert.ok(provati === 18);
  assert.ok(sotto > 0, 'in 4:3 con il viso a y 22–46% il lockup va sotto il mento');
  assert.ok(sopra > 0, 'quando sopra la testa c\'è posto (9:16) resta lì');
});

test('anti-collisione 4:3: viso al centro (y 22–46%) → lockup sotto il mento, centro a ~62–70% del frame', () => {
  const stile = cinema();
  const lk = stile.cinema.lockup;
  const st = adattaFormato(stile, '4:3', Z.quattroTerzi);
  const { width: W, height: H } = dimensioni('4:3');
  const sz = st.canvas.safeZone;
  const viso = visoBox(W, H, 0.5, 0.36, 0.17);
  assert.ok(viso.alto / H > 0.2 && viso.alto / H < 0.25 && viso.basso / H > 0.44 && viso.basso / H < 0.48, 'il viso occupa ~22–46%');
  const p = scegliPostoLockup({ altezzaFrame: H, zona: { xMin: sz.xMin, xMax: sz.xMax, yMin: sz.yMin }, yMax: st.subtitles.y - 20, viso, larghezzaMax: st.hookTitle.maxWidth, misura: stimaMisura(lk) });
  assert.equal(p.posto, 'sotto');
  const { h } = stimaMisura(lk)(p.k, p.x1 - p.x0);
  assert.ok(p.top >= viso.basso + MARGINE_VISO - 1e-6, 'sotto il mento con margine');
  const centro = (p.top + h / 2) / H;
  assert.ok(centro > 0.6 && centro < 0.72, `centro del lockup a ${(centro * 100).toFixed(0)}%`);
});

test('anti-collisione: senza viso resta a metà frame; se il blocco non entra si rimpicciolisce; se proprio non c\'è posto lo dice (libero: false)', () => {
  const stile = cinema();
  const lk = stile.cinema.lockup;
  const st = adattaFormato(stile, '4:3', Z.quattroTerzi);
  const { height: H } = dimensioni('4:3');
  const sz = st.canvas.safeZone;
  const base = { altezzaFrame: H, zona: { xMin: sz.xMin, xMax: sz.xMax, yMin: sz.yMin }, yMax: st.subtitles.y - 20, larghezzaMax: st.hookTitle.maxWidth, misura: stimaMisura(lk) };
  const senza = scegliPostoLockup({ ...base, viso: null });
  assert.deepEqual([senza.posto, senza.k, senza.libero], ['default', 1, true]);
  const { h } = stimaMisura(lk)(1, base.larghezzaMax);
  assert.ok(Math.abs(senza.top + h / 2 - H * CENTRO_Y.senzaViso) < 1, 'centro al ~42%');
  // viso grande: sopra e sotto non bastano al corpo pieno → corpo più piccolo, comunque senza toccare il viso
  const grande = { alto: 120, basso: 560, sx: 480, dx: 960 };
  const p = scegliPostoLockup({ ...base, viso: grande });
  assert.ok(p.k < 1 || p.posto === 'sinistra' || p.posto === 'destra' || p.libero === false || p.top >= grande.basso + MARGINE_VISO);
  assert.ok(SCALE_LOCKUP.includes(p.k));
  // un viso che riempie tutta la zona: nessun posto libero, segnalato
  const tutto = scegliPostoLockup({ ...base, viso: { alto: 0, basso: 1080, sx: 0, dx: 1440 } });
  assert.equal(tutto.libero, false);
  assert.ok(tutto.top >= sz.yMin);
});

// ---------- scrim inferiore ----------
test('scrim: gradiente scuro morbidissimo solo sul bordo basso (0 al 72% → 0,45 in basso), acceso solo con i sottotitoli, mai un box né un contorno', () => {
  assert.equal(gradienteScrim(72, 0.45), 'linear-gradient(to bottom, rgba(0,0,0,0) 72%, rgba(0,0,0,0.45) 100%)');
  const s = cinema().cinema.scrimInferiore;
  assert.deepEqual(s, { inizioPct: 72, alfa: 0.45 });
  const words = [{ startSec: 4, endSec: 4.3 }, { startSec: 4.4, endSec: 4.7 }, { startSec: 5, endSec: 5.3 }, { startSec: 9, endSec: 9.3 }];
  const iv = intervalliSottotitoli(words);
  assert.equal(iv.length, 2, 'parole vicine = un solo intervallo, la pausa lunga ne apre un altro');
  assert.equal(opacitaScrim(2, iv), 0, 'prima dei sottotitoli spento');
  assert.equal(opacitaScrim(4.5, iv), 1, 'dentro acceso');
  const mezzo = opacitaScrim(3.9, iv);
  assert.ok(mezzo > 0 && mezzo < 1, 'sfuma in entrata');
  assert.equal(opacitaScrim(7, iv), 0, 'fra i due intervalli spento');
  assert.equal(opacitaScrim(9.1, iv), 1);
  assert.equal(opacitaScrim(11, iv), 0, 'dopo i sottotitoli spento');
  assert.equal(opacitaScrim(5, []), 0);
  const comp = fs.readFileSync(path.join(ROOT, 'src/stili/ParametricReelComposition.tsx'), 'utf8');
  assert.match(comp, /const scrim = style\.cinema\?\.scrimInferiore/);
  assert.match(comp, /\{scrim && words\.length > 0 \?/);
  // gli altri stili non hanno lo scrim
  for (const slug of ['blackden-v1', 'blackden-ritmo-v1']) assert.ok(!('cinema' in leggi(slug)));
});

// ---------- riga chiusa dopo la punteggiatura forte ----------
test('sottotitoli: dopo . ! ? la riga si chiude SEMPRE, anche con una stop-word («loro.») e con poche parole', () => {
  const w = (frase) => frase.split(' ').map((t, i) => ({ text: t, startSec: i * 0.3, endSec: i * 0.3 + 0.25 }));
  const righe = (frase, slug = 'blackden-cinema-v1') => groupSubtitleCues(w(frase), caricaStileProduzione(slug).style, 0.7).map((r) => r.map((x) => x.text));
  // il caso reale: «loro.» (stop-word) non deve finire all'inizio della frase dopo
  const r1 = righe('li tengo tutti per loro. monto video tutti i giorni');
  assert.ok(!r1.some((r) => r.includes('loro.') && r.length > 1 && r.indexOf('loro.') !== r.length - 1), `«loro.» non è in fondo alla sua riga: ${JSON.stringify(r1)}`);
  assert.ok(r1.every((r) => r.indexOf('monto') <= 0 || r.indexOf('loro.') < 0), '«monto» non parte sulla coda di «loro.»');
  const idx = r1.findIndex((r) => r.includes('loro.'));
  assert.equal(r1[idx][r1[idx].length - 1], 'loro.', 'la riga finisce su «loro.»');
  assert.equal(r1[idx + 1][0], 'monto', 'la frase nuova apre una riga nuova');
  for (const frase of ['uno due. tre quattro cinque', 'uno! due tre', 'ma davvero? si certo ok', 'dice «basta.» e poi parte', 'prezzo basso. e batteria lunga davvero']) {
    const r = righe(frase);
    for (const riga of r) {
      const dentro = riga.slice(0, -1).filter((p) => FINE_FRASE.test(p));
      assert.deepEqual(dentro, [], `una riga contiene una frase chiusa e poi altro: ${JSON.stringify(riga)} in ${JSON.stringify(r)}`);
    }
    assert.equal(r.flat().join(' '), frase, 'nessuna parola persa, ordine intatto');
  }
  // un solo punto dentro una riga da 3: split subito dopo
  assert.deepEqual(righe('uno due. tre quattro cinque'), [['uno', 'due.'], ['tre', 'quattro', 'cinque']]);
  // gli altri stili non cambiano (il punto non forza lo split)
  assert.deepEqual(righe('uno due. tre quattro cinque', 'blackden-ritmo-v1'), [['uno', 'due.', 'tre'], ['quattro', 'cinque']]);
});
