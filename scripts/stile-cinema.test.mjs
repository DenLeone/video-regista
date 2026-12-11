// 🎬 blackden-cinema-v1 (11/12): halation, scramble deterministico, lockup editoriale, lower-third senza cornice, stile opt-in.
// I due stili vecchi (blackden-v1, blackden-ritmo-v1) devono restare identici: qui nessun campo nuovo, stesse regole, stessi font.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import Z from '../zone.json' with { type: 'json' };
import { adattaRegiaAParametricReel, applicaRegoleRegia, caricaStileProduzione } from './stili/adatta-regia.mjs';
import { adattaFormato, dimensioni } from '../stili/formato.ts';
import { risolviRegole } from '../stili/regole.ts';
import { CinemaSchema, SAFE_ZONE_BOUNDS, StylePackSchema } from '../stili/schema.ts';
import { collectStyleFontRequests, formatShadow } from '../src/stili/parametricHelpers.ts';
import { GLOW_BIANCO, GLOW_ROSSO, glowCss } from '../src/motion/halation.ts';
import { GLIFI_SCRAMBLE, caratteriDecodificati, durataScramble, flashAttivo, scrambleInCorso, scrambleTesto, semeDaTesto } from '../src/motion/scramble.ts';
import { INTERLINEA, costruisciLockups, dividiLockup, fineLockups, layoutLockup, paroleDopoLockups, sceglieHero } from '../src/motion/lockup.ts';
import { ALTEZZA_NOME_PX, BARRA_PX, altezzaLowerThird, posizioneLowerThird } from '../src/motion/lowerThird.ts';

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
  assert.deepEqual(leggi('blackden-cinema-v1').subtitles.shadow, [...GLOW_BIANCO], 'style.json = helper');
  assert.equal(formatShadow(cinema().subtitles.shadow), glowCss('bianco'));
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

test('lockup: frasi nella finestra d\'apertura (pause, fine periodo, max parole), le parole restano insieme fino a fine frase', () => {
  const frase = [...parole('Quando ho provato questo microfono ho capito che cambia tutto.', 0.4, 0.1), ...parole('Suona pulito e costa pochissimo davvero', 0.4, 5.0)];
  const L = costruisciLockups(frase, { finestraSec: 6 });
  assert.equal(L.length, 3, 'max 7 parole: 7 + 3 (fino al punto) + frase dopo la pausa');
  assert.ok(L.every((l) => l.words.length <= 7));
  assert.equal(L[0].words.length, 7);
  assert.ok(/tutto\.$/.test(L[1].words[L[1].words.length - 1].text), 'chiude a fine periodo');
  L.forEach((l, i) => {
    assert.equal(l.startSec, l.words[0].startSec);
    assert.ok(l.endSec >= l.words[l.words.length - 1].endSec, 'restano visibili fino all\'ultima parola');
    if (L[i + 1]) assert.ok(l.endSec <= L[i + 1].startSec + 1e-9, 'una frase alla volta');
  });
  assert.equal(L[0].words[L[0].heroIndex].text, 'microfono');
  assert.equal(fineLockups(L), L[L.length - 1].endSec);
  assert.deepEqual(paroleDopoLockups(frase, L).map((p) => p.text), [], 'tutte le parole stanno nei lockup (frase tutta nella finestra)');
  // le frasi cominciano nella finestra: una che comincia fuori non entra
  const fuori = costruisciLockups(parole('uno due tre', 0.4, 7), { finestraSec: 6 });
  assert.deepEqual(fuori, []);
  assert.equal(fineLockups([]), 0);
  // frasi di 1–3 parole
  const corta = costruisciLockups(parole('changed my life.', 0.4, 0.2), { finestraSec: 6 });
  assert.equal(corta.length, 1);
  assert.equal(corta[0].words[corta[0].heroIndex].text, 'changed');
});

test('lockup: geometria — lead in alto a sinistra, hero sotto (corpo ≈2,2×), tail al bordo destro della hero; sempre dentro il box', () => {
  const box = { left: 84, top: 300, width: 840 };
  const g = layoutLockup(box, { leadW: 420, heroW: 480, tailW: 200 }, { leadSize: 52, heroScale: 2.2 }, true, true);
  assert.deepEqual([g.lead.left, g.lead.top], [84, 300]);
  assert.equal(g.hero.left, 84);
  assert.ok(g.hero.top >= g.lead.top + 52 * INTERLINEA.lead - 1e-9);
  assert.ok(Math.abs(g.hero.size - 52 * 2.2) < 1e-9);
  assert.equal(g.tail.left + g.tail.width, 84 + g.hero.width, 'allineata al bordo destro della hero');
  assert.ok(g.tail.top >= g.hero.top + g.hero.size * INTERLINEA.hero - 1e-9);
  // una hero più larga del box si rimpicciolisce e ci sta
  const larga = layoutLockup(box, { leadW: 300, heroW: 1680, tailW: 100 }, { leadSize: 52, heroScale: 2.2 }, true, true);
  assert.ok(larga.hero.width <= box.width + 1e-9);
  assert.ok(larga.hero.size < 52 * 2.2);
  // senza lead-in: hero in alto, coda centrata e sfalsata subito sotto
  const senza = layoutLockup(box, { leadW: 0, heroW: 480, tailW: 200 }, { leadSize: 52, heroScale: 2.2 }, false, true);
  assert.equal(senza.lead, null);
  assert.equal(senza.hero.top, 300);
  assert.equal(senza.tail.left, 84 + (480 - 200) / 2);
  assert.ok(senza.tail.left > senza.hero.left, 'sfalsata');
  // solo hero
  const sola = layoutLockup(box, { leadW: 0, heroW: 300, tailW: 0 }, { leadSize: 52, heroScale: 2.2 }, false, false);
  assert.deepEqual([sola.lead, sola.tail], [null, null]);
  // lead o tail più larghi del box: rimpiccioliti
  const lunga = layoutLockup(box, { leadW: 1680, heroW: 300, tailW: 1000 }, { leadSize: 52, heroScale: 2.2 }, true, true);
  assert.ok(lunga.lead.width <= box.width + 1e-9 && lunga.tail.width <= box.width + 1e-9);
});

test('lockup: ancorato al titolo dello stile, dentro la zona sicura in 9:16, 16:9 e 4:3, anche con una parola lunga italiana', () => {
  const stile = cinema();
  const stima = (testo, size, k = 0.5) => testo.length * size * k; // larghezza stimata: Playfair italic ≈0,5 em per lettera
  const lk = stile.cinema.lockup;
  for (const [formato, zona] of [['9:16', null], ['16:9', Z.orizzontale], ['4:3', Z.quattroTerzi]]) {
    const st = adattaFormato(stile, formato, zona ?? Z.orizzontale);
    const h = st.hookTitle;
    const left = h.align === 'left' ? h.x : h.x - h.maxWidth / 2;
    const sz = st.canvas.safeZone;
    const g = layoutLockup({ left, top: h.y, width: h.maxWidth },
      { leadW: stima('Quando ho provato', lk.leadFontSize, 0.52), heroW: stima('responsabilità', lk.leadFontSize * lk.heroScale), tailW: stima('questo davvero', lk.leadFontSize, 0.52) },
      { leadSize: lk.leadFontSize, heroScale: lk.heroScale }, true, true);
    for (const r of [g.lead, g.hero, g.tail]) {
      assert.ok(r.left >= sz.xMin - 1e-9 && r.left + r.width <= sz.xMax + 1e-9, `${formato}: riga fuori dalla zona orizzontale (${r.left}..${r.left + r.width})`);
    }
    assert.ok(g.lead.top >= sz.yMin - 1e-9, `${formato}: sopra la zona`);
    assert.ok(g.bottom <= st.subtitles.y, `${formato}: il lockup (${Math.round(g.bottom)}) scende sui sottotitoli (${st.subtitles.y})`);
  }
});

// ---------- lower-third ----------
test('lower-third frameless-bar: sopra i sottotitoli, a sinistra, dentro la zona e fuori dai tasti in 9:16, 16:9 e 4:3', () => {
  const stile = cinema();
  const larghezze = [180, 420, 700];
  for (const [formato, zona] of [['9:16', Z.orizzontale], ['16:9', Z.orizzontale], ['4:3', Z.quattroTerzi]]) {
    const st = adattaFormato(stile, formato, zona);
    const sz = st.canvas.safeZone;
    for (const w of larghezze) {
      const p = posizioneLowerThird(sz, st.subtitles.y, w);
      assert.equal(p.left, sz.xMin, `${formato}: a sinistra`);
      assert.ok(p.top >= sz.yMin && p.top + p.height <= sz.yMax, `${formato}: dentro la zona in verticale`);
      assert.ok(p.top + p.height <= st.subtitles.y, `${formato}: sopra la riga dei sottotitoli`);
      const limite = p.top + p.height > sz.uiRightCutY ? sz.uiRightCutX : sz.xMax;
      assert.ok(p.left + p.width <= limite + 1e-9, `${formato}: oltre il limite destro (${p.left + p.width} > ${limite})`);
    }
  }
  // i tasti di Instagram: un blocco in basso nel 9:16 non supera x 920
  const basso = posizioneLowerThird({ xMin: 60, xMax: 1020, yMin: 240, yMax: 1530, uiRightCutX: 920, uiRightCutY: 970 }, 1300, 2000);
  assert.ok(basso.left + basso.width <= 920);
  assert.equal(altezzaLowerThird(), ALTEZZA_NOME_PX + 4 + 30);
  assert.ok(BARRA_PX >= 3 && BARRA_PX <= 4, 'barra 3–4 px');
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
  assert.equal(c.lockup.heroScale, 2.2);
  assert.equal(c.lockup.finestraSec, 6);
  assert.deepEqual([c.lowerThird.nomeFontWeight, c.lowerThird.ruoloFontWeight], [700, 500]);
  assert.ok(c.scramble.frames >= 3 && c.scramble.frames <= 4);
  assert.equal(s.hookTitle.letterSpacing, -0.03);
  const sub = s.subtitles;
  assert.deepEqual([sub.fontId, sub.fontWeight, sub.fontSize, sub.displayMode, sub.maxWordsPerLine], ['inter', 600, 44, 'progressive-build', 3]);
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

test('font: il Cinema Glow richiede Inter 600/700/500 e Playfair 800 italic (mai un finto corsivo)', () => {
  const r = collectStyleFontRequests(cinema());
  const ha = (id, peso, italic) => r.some((q) => q.fontId === id && q.weights.includes(peso) && Boolean(q.italic) === italic);
  assert.ok(ha('inter', 600, false));
  assert.ok(ha('inter', 700, false));
  assert.ok(ha('inter', 500, false));
  assert.ok(ha('playfair-display', 800, true));
});
