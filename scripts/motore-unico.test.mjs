// 🧩 Motore unico (11/12, feat/motore-unico-motion-v1): routing di blackden-v1 su ParametricReel, molle, SFX col pre-lap,
// giunti audio, voce pulita di base, moduli 2.5D (schema Zod, anti-spam, fuori dal viso), «dietro di me», formato 16:9.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import Z from '../zone.json' with { type: 'json' };
import { motoreRegia, STILE_PREDEFINITO, stileParametricoDi } from './regista.mjs';
import { risolviRegia } from './regia.mjs';
import { rifiutaVocePulita, vocePulitaAttiva } from './voce-pulita.mjs';
import { adattaRegiaAParametricReel, altezzaCard, caricaStileProduzione, posizionaCard, posizionaModuli } from './stili/adatta-regia.mjs';
import { visoNelTempo } from './viso-zone.mjs';
import { elencaStili } from '../stili/loader.ts';
import { layerEffettivo, LIMITI_MODULI, limitaModuli, maxFullscreen, MISURE_MODULI, ModuloSchema, PROMPT_MODULI } from '../stili/moduli.ts';
import { adattaFormato, boxCard, dimensioni, formatoDalBrief } from '../stili/formato.ts';
import { crisp, pop, SPRING_CRISP, SPRING_POP } from '../src/motion/curves.ts';
import { computeEntryAnimation } from '../src/motion/entrata.ts';
import { eventiSfx, GAP_SOFFIO_SEC, inizioSuono, PRELAP_FRAMES, SFX_EVENTO } from '../src/motion/sfx.ts';
import { CROSSFADE_GIUNTO, finestraAudio } from '../src/motion/audio.ts';
import { FUOCO_DI_BASE, origineZoom, zoomDelClip } from '../src/motion/zoom.ts';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const blackden = () => caricaStileProduzione('blackden-v1').style;

// ---------- 1. routing ----------
test('routing: blackden-v1 (anche vuoto o scritto a mano) va su ParametricReel prima degli alias legacy', () => {
  assert.equal(STILE_PREDEFINITO, 'blackden-v1');
  for (const r of ['', 'blackden-v1', 'Blackden V1', '  BLACKDEN-V1 ']) assert.deepEqual(stileParametricoDi(r), { slug: 'blackden-v1' });
  // ogni stile salvato in stili/ (non fixture) è parametrico; i legacy senza style.json no
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stili-'));
  fs.mkdirSync(path.join(tmp, 'mio-stile'));
  fs.writeFileSync(path.join(tmp, 'mio-stile', 'style.json'), JSON.stringify({ meta: { id: 'mio-stile' } }));
  assert.deepEqual(stileParametricoDi('Mio Stile', tmp), { slug: 'mio-stile' });
  for (const r of ['Cinematico', 'Kal Orizzontale', 'stile-che-non-esiste']) assert.equal(stileParametricoDi(r).slug, null);
  // la regia degli stili parametrici è quella di Cinematico (il .md esiste: prima il giro si fermava su ParametricReel.md)
  assert.equal(motoreRegia('ParametricReel'), 'Cinematico');
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'stili', `${motoreRegia('ParametricReel')}.md`)));
  assert.equal(motoreRegia('KalOrizzontale'), 'KalOrizzontale');
});

test('routing: le fixture test-alt e test-kinetic non si scelgono mai in produzione (niente errore: blackden-v1 con avviso)', () => {
  for (const f of ['test-alt', 'test-kinetic']) {
    const r = stileParametricoDi(f);
    assert.equal(r.slug, 'blackden-v1');
    assert.match(r.avviso, /prova dei test/);
  }
  const elenco = elencaStili().map((s) => s.meta.id);
  assert.ok(!elenco.includes('test-alt') && !elenco.includes('test-kinetic'));
  assert.equal(elenco[0], 'blackden-v1');
});

// ---------- 2. molle ----------
test('molle: CRISP senza rimbalzo visibile (< 0,5%), POP col colpo (~10%), numeri della richiesta', () => {
  assert.deepEqual(SPRING_CRISP, { damping: 24, stiffness: 240, mass: 0.8 });
  assert.deepEqual(SPRING_POP, { damping: 15, stiffness: 240, mass: 0.7 });
  let maxC = 0, maxP = 0;
  for (let f = 0; f < 90; f++) { maxC = Math.max(maxC, crisp(f, 30)); maxP = Math.max(maxP, pop(f, 30)); }
  assert.ok(maxC < 1.005, `crisp ${maxC}`);
  assert.ok(maxP > 1.05 && maxP < 1.15, `pop ${maxP}`);
  assert.equal(crisp(0, 30), 0);
  assert.ok(crisp(10, 30) > 0.99); // si posa in ~10 fotogrammi
});

test('gancio di blackden-v1: leggibile e opaco dal fotogramma 0 (Style Guide 2.2), poi si posa in SPRING_CRISP', () => {
  const anim = blackden().hookTitle.entryAnimation;
  assert.equal(anim.type, 'settle');
  const f0 = computeEntryAnimation(anim, 0, 30);
  assert.equal(f0.opacity, 1);
  assert.ok(f0.translateY <= 14);
  const fine = computeEntryAnimation(anim, 15, 30);
  assert.ok(Math.abs(fine.translateY) < 0.2 && Math.abs(fine.scale - 1) < 0.001);
  // sottotitoli: salita di 10–14 px (Style Guide 3.2), mai oltre 1 (niente rimbalzo)
  const sub = blackden().subtitles.entryAnimation;
  for (let f = 0; f < 20; f++) assert.ok(computeEntryAnimation(sub, f, 30).translateY <= 14.01);
});

// ---------- 3. audio ----------
test('voce pulita: accesa di base, spenta solo dal brief o dallo stile', () => {
  assert.equal(vocePulitaAttiva(''), true);
  assert.equal(vocePulitaAttiva('Stile: blackden-v1\nSerie: GOD MODE'), true);
  for (const b of ['Voce: originale', 'voce: no', 'voce non pulita', 'senza pulizia della voce', 'Voce: grezza']) assert.equal(rifiutaVocePulita(b), true, b);
  assert.equal(vocePulitaAttiva('Voce: originale'), false);
  assert.equal(vocePulitaAttiva('', 'originale'), false);
  assert.equal(rifiutaVocePulita('Voce: pulita'), false);
});

test('giunti audio: micro-crossfade di 1 fotogramma (33 ms a 30 fps) a somma costante, J/L come prima', () => {
  assert.equal(CROSSFADE_GIUNTO, 1);
  const ms = (CROSSFADE_GIUNTO / 30) * 1000;
  assert.ok(ms >= 20 && ms <= 40);
  const a = finestraAudio(60, 30), b = finestraAudio(45, 30);
  assert.equal(a.da, 0);
  assert.equal(a.durata, 61);
  // al fotogramma del taglio: coda di A (ultimo della finestra) + entrata di B (primo) = 1, niente buco né click
  assert.equal(a.volume(60) + b.volume(0), 1);
  assert.equal(a.volume(59), 1);
  assert.equal(b.volume(1), 1);
  // J-cut: l'audio entra prima, sale in 4 fotogrammi
  const j = finestraAudio(60, 30, { inizio: 0.4, fine: 0 });
  assert.equal(j.da, -14);
  assert.ok(j.volume(0) < 0.3);
});

test('amix: ogni mix di ffmpeg negli script ha normalize=0 (niente volumi dimezzati)', () => {
  const dir = path.join(ROOT, 'scripts');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.mjs') && !x.endsWith('.test.mjs'))) {
    for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/amix=[^'"`\]]*/g)) assert.match(m[0], /normalize=0/, `${f}: ${m[0]}`);
  }
});

test('SFX: un ruolo del pacchetto per evento, pre-lap di 3 fotogrammi, livelli della Style Guide 5.5', () => {
  assert.equal(PRELAP_FRAMES, 3);
  assert.equal(inizioSuono(10, 30), 297); // 100 ms prima dell'impatto
  assert.equal(inizioSuono(0, 30), 0); // il gancio al fotogramma 0 non va sotto zero
  for (const e of ['hook', 'punch-in', 'word-pop', 'callout', 'card', 'fullscreen-in']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'public', 'sfx', `${SFX_EVENTO[e].ruolo}.wav`)), e);
  }
  const profilo = blackden().sfxProfile;
  const colpi = eventiSfx({
    profilo, fps: 30, hook: { startSec: 0 },
    punchIns: [{ startSec: 5 }, { startSec: 10 }],
    moduli: [{ tipo: 'callout', startSec: 6 }, { tipo: 'capitolo', startSec: 12 }, { tipo: 'confronto', startSec: 14 }, { tipo: 'card-prodotto', startSec: 20 }],
  });
  // blackden-v1: niente suono sui punch-in (Style Guide 5.5: niente suono a ogni taglio)
  assert.deepEqual(colpi.map((c) => c.evento), ['hook', 'callout', 'fullscreen-in', 'card']); // il soffio a 14 s è a meno di 4 s dal 12
  assert.equal(GAP_SOFFIO_SEC, 4);
  const db = (v) => Math.round(20 * Math.log10(v));
  // 11/12 (Denis dopo il Gate: «SFX troppo timidi»): blackden-v1 gainDb −15, +3 dB sulla Style Guide 5.5 (−18 / −22)
  assert.equal(db(colpi[0].volume), -15);
  assert.equal(db(colpi[1].volume), -19);
  for (const c of colpi) assert.equal(c.impattoFrame - c.frame, c.impattoFrame === 0 ? 0 : PRELAP_FRAMES);
});

// ---------- 4. moduli ----------
const callout = (at, extra = {}) => ({ tipo: 'callout', startSec: at, endSec: at + 2, valore: '40 €', etichetta: 'prezzo', ...extra });
const capitolo = (at) => ({ tipo: 'capitolo', startSec: at, endSec: at + 1.5, titolo: 'LA BATTERIA', numero: 2 });
const confronto = (at) => ({ tipo: 'confronto', startSec: at, endSec: at + 3, variante: 'pro-contro', sinistra: { etichetta: 'PRO', voci: [{ testo: 'ANC vero' }] }, destra: { etichetta: 'CONTRO', voci: [{ testo: 'app lenta' }] } });

test('moduli: schema Zod dei 4 tipi, campi sconosciuti e testi vuoti rifiutati, layer di base davanti', () => {
  const card = { tipo: 'card-prodotto', startSec: 4, endSec: 7, titolo: 'Anker P30i', prezzo: '35 €' };
  const barre = { tipo: 'confronto', startSec: 4, endSec: 7, variante: 'barre', unita: 'h', sinistra: { etichetta: 'Batteria', voci: [{ testo: 'P30i', valore: 45 }, { testo: 'Altre', valore: 30 }] } };
  for (const m of [callout(4), card, capitolo(4), confronto(4), barre]) assert.equal(ModuloSchema.parse(m).layer, 'front', m.tipo);
  assert.equal(ModuloSchema.safeParse({ ...callout(4), colore: 'rosso' }).success, false);
  assert.equal(ModuloSchema.safeParse({ ...callout(4), valore: '' }).success, false);
  assert.equal(ModuloSchema.safeParse({ tipo: 'sticker', startSec: 4, endSec: 6 }).success, false);
  assert.match(PROMPT_MODULI, /al massimo un callout o una card ogni 6–8 s/);
  assert.match(PROMPT_MODULI, /1–2 scene a tutto schermo/);
});

test('moduli anti-spam: un micro-overlay ogni 6 s, 1–2 scene a tutto schermo su 30–60 s, mai gancio né punchline', () => {
  assert.equal(maxFullscreen(30), 1);
  assert.equal(maxFullscreen(45), 1);
  assert.equal(maxFullscreen(60), 2);
  const { moduli, scartati } = limitaModuli([
    callout(1), // nel gancio
    callout(4), callout(7), // 7 - 4 < 6
    callout(10.5),
    capitolo(13), confronto(16), confronto(21), // su 30 s: una scena sola
    callout(28), // sulla punchline (ultimi 3 s)
    { tipo: 'callout', startSec: 5, endSec: 6 }, // senza valore
  ], 30);
  assert.deepEqual(moduli.map((m) => `${m.tipo}@${m.startSec}`), ['callout@4', 'callout@10.5', 'capitolo@13']);
  assert.equal(scartati.length, 6);
  // 11/12 (Denis dopo il Gate): poco sotto i 6 s (fino a 1 s) il micro entra più tardi, accorciato se tocca il modulo dopo;
  // il caso vero del 9:16: card a 11,6 s (5,52 s dopo il callout) prima usciva
  const card = (at, dur) => ({ tipo: 'card-prodotto', startSec: at, endSec: at + dur, titolo: 'Libro' });
  const sp = limitaModuli([callout(6.08), card(11.6, 3), capitolo(14.96)], 20);
  assert.deepEqual(sp.moduli.map((m) => `${m.tipo}@${m.startSec}-${m.endSec}`), ['callout@6.08-8.08', 'card-prodotto@12.08-14.76', 'capitolo@14.96-16.46']);
  assert.equal(sp.scartati.length, 0);
  // oltre 1 s sotto il minimo esce ancora; e non si accorcia sotto la durata minima del tipo
  assert.equal(limitaModuli([callout(4), callout(8.9)], 30).moduli.length, 1);
  assert.equal(limitaModuli([callout(4), card(9.5, 3), capitolo(11.8)], 30).moduli.map((m) => m.tipo).join(), 'callout,capitolo');
  // durate portate nei limiti del tipo
  const { moduli: d } = limitaModuli([{ ...capitolo(5), endSec: 12 }, { ...confronto(10), endSec: 10.5 }], 60);
  assert.deepEqual(d.map((m) => +(m.endSec - m.startSec).toFixed(2)), [LIMITI_MODULI.durata.capitolo[1], LIMITI_MODULI.durata.confronto[0]]);
});

test('moduli fuori dal viso: in 9:16 solo nella fascia alta sopra la testa (60 px d\'aria), in 16:9 accanto; se non ci stanno escono', () => {
  const viso = [[5, 0.5, 0.42, 0.16], [6, 0.52, 0.42, 0.16], [7, 0.5, 0.42, 0.16]];
  const box = visoNelTempo(viso.map(([t, x, y, s]) => ({ t, x, y, s })), 5, 2, Z.w, Z.h);
  const { moduli } = posizionaModuli([callout(5, { endSec: 7 }), { tipo: 'card-prodotto', startSec: 5, endSec: 7, titolo: 'X' }], viso, '9:16');
  for (const m of moduli) {
    const { w, h } = MISURE_MODULI[m.tipo];
    assert.ok(m.x >= Z.sicura.x0 && m.x + w <= Z.sicura.x1 && m.y >= Z.sicura.y0, JSON.stringify(m));
    assert.ok(m.y + h <= Z.fasciaAlta.y1 && m.y + h <= box.alto - 60, `${m.tipo} sopra la testa`);
  }
  assert.equal(moduli[0].puntaY, undefined, 'il motore non inventa la punta della linea (indicava la testa)');
  // testa alta: sopra non ci sta, il modulo esce (mai sul viso, di lato o sul busto)
  const alta = posizionaModuli([callout(5, { endSec: 7 })], [[5, 0.5, 0.22, 0.16], [6, 0.5, 0.22, 0.16]], '9:16');
  assert.equal(alta.moduli.length, 0);
  assert.equal(alta.scartati.length, 1);
  // 16:9: accanto alla testa, dentro la zona orizzontale, lontano dal viso
  const O = Z.orizzontale;
  const o = posizionaModuli([callout(5, { endSec: 7 })], [[5, 0.4, 0.4, 0.3], [6, 0.4, 0.4, 0.3]], '16:9').moduli[0];
  const bo = visoNelTempo([{ t: 5, x: 0.4, y: 0.4, s: 0.3 }, { t: 6, x: 0.4, y: 0.4, s: 0.3 }], 5, 2, O.w, O.h);
  assert.ok(o.x >= bo.dx + 60 && o.x + MISURE_MODULI.callout.w <= O.sicura.x1);
  // le scene a tutto schermo passano così come sono
  assert.deepEqual(posizionaModuli([capitolo(5)], viso).moduli, [capitolo(5)]);
});

test('regia → piano → props: moduli agganciati alla frase, filtrati, posizionati; le card che li toccano escono', () => {
  const parole = 'Costano quaranta euro e la batteria dura una settimana intera davvero'.split(' ').map((w, i) => ({ w, s: 1 + i * 0.5, e: 1 + i * 0.5 + 0.4 }));
  const analisi = { fps: 30, sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 40, orient: 'v', parole }],
    frasi: [{ id: 'F001', principale: 'A', inizio: 0, fine: 30, testo: parole.map((p) => p.w).join(' ') }] };
  const { piano } = risolviRegia({ sequenza: [{ frase: 'F001', camera: 'A' }], keywords: [], moduli: [
    { tipo: 'callout', frase: 'F001', dette: 'quaranta euro', valore: '40 €', etichetta: 'prezzo', dur: 2 },
    { tipo: 'capitolo', frase: 'F001', ritardo: 0.5, titolo: 'LA BATTERIA', dur: 1.5 },
    { tipo: 'callout', frase: 'F099', valore: '1', dur: 2 },
  ] }, analisi);
  assert.equal(piano.moduli.length, 2); // F099 non è nel montaggio
  const callP = piano.moduli.find((m) => m.tipo === 'callout');
  assert.ok(Math.abs(callP.at - (1.5 - 0.12)) < 0.05, `entra sulla parola detta: ${callP.at}`);
  assert.equal(callP.frase, undefined);
  // il capitolo a 0,5 s cade nel gancio: lo scarta l'anti-spam; il callout a ~1,4 s pure
  const props = adattaRegiaAParametricReel({ piano: { ...piano, keywords: [{ word: '40 €', at: 8, dur: 2 }], moduli: [...piano.moduli, { tipo: 'callout', at: 8.2, dur: 2, valore: '7 giorni' }] }, style: blackden() });
  assert.deepEqual(props.props.moduli.map((m) => m.valore), ['7 giorni']);
  assert.equal(props.props.cards.length, 0, 'la card dello stile a 8 s esce: una cosa alla volta');
  assert.equal(props.moduliScartati.length, 2);
  assert.equal(props.props.formato, '9:16');
});

// ---------- 5. «dietro di me» ----------
test('behind-subject: dietro la persona solo con il ritaglio, se no davanti senza costi', () => {
  assert.equal(layerEffettivo({ layer: 'behind-subject', foregroundMatteSrc: 'matte.webm' }), 'behind-subject');
  assert.equal(layerEffettivo({ layer: 'behind-subject' }), 'front');
  assert.equal(layerEffettivo({}), 'front');
  const m = ModuloSchema.parse({ ...capitolo(5), layer: 'behind-subject', foregroundMatteSrc: 'matte.webm' });
  assert.equal(m.layer, 'behind-subject');
  assert.equal(ModuloSchema.safeParse({ ...capitolo(5), layer: 'sopra' }).success, false);
  // l'ordine dei livelli in ParametricReel: girato → moduli dietro → (card/titolo) → moduli davanti → sottotitoli
  const src = fs.readFileSync(path.join(ROOT, 'src', 'stili', 'ParametricReelComposition.tsx'), 'utf8');
  const i = (s) => { const k = src.indexOf(s); assert.ok(k > 0, s); return k; };
  assert.ok(i('{moduliDietro.map(renderModulo)}') > i('<ClipLayer') && i('{moduliDavanti.map(renderModulo)}') > i('{moduliDietro.map(renderModulo)}'));
  assert.ok(i('{moduliDavanti.map(renderModulo)}') < i('7. Sottotitoli parola per parola'));
});

// ---------- 6. formato ----------
test('formato: 9:16 è lo stile così com\'è, 16:9 dentro la zona orizzontale di zone.json', () => {
  const s = blackden();
  assert.equal(adattaFormato(s, '9:16', Z.orizzontale), s);
  assert.deepEqual(dimensioni('16:9'), { width: 1920, height: 1080 });
  assert.equal(formatoDalBrief('Stile: blackden-v1\nFormato: 16:9'), '16:9');
  assert.equal(formatoDalBrief('Formato: orizzontale'), '16:9');
  assert.equal(formatoDalBrief('Formato: verticale'), '9:16');
  const o = adattaFormato(s, '16:9', Z.orizzontale);
  const z = Z.orizzontale.sicura;
  assert.equal(o.canvas.width, 1920);
  assert.ok(o.hookTitle.x >= z.x0 && o.hookTitle.x + o.hookTitle.maxWidth <= z.x1 && o.hookTitle.y >= z.y0);
  const altoSub = 2 * o.subtitles.fontSize * (o.subtitles.lineHeight ?? 1.12);
  assert.ok(o.subtitles.y >= z.y0 && o.subtitles.y + altoSub <= z.y1);
  const c = boxCard(o, '16:9');
  assert.ok(c.left >= z.x0 && c.left + c.width <= z.x1);
  // in 9:16 la card dello stile resta dove stava (nessuna regressione)
  assert.deepEqual(boxCard(s, '9:16'), { left: 80, top: 460, width: 820 });
});

// ---------- 7. camera (11/12, Denis dopo il Gate) ----------
test('camera: push-in continuo 1,00 → 1,07 sulle clip parlate, punch-in solo sull\'enfasi, zoom ancorato agli occhi', () => {
  const stile = blackden();
  assert.equal(stile.motion.pushInZoom, 1.07);
  // 4 clip parlate della stessa ripresa (prima: zoom alternato a ogni taglio), «250» detto a 5 s, una parola chiave a 7 s
  // (diventa una card: lì niente punch-in, una cosa alla volta) e la punchline
  const clips = [[0, 4], [4, 5], [9, 3], [12, 4]].map(([a, d], i) => ({ file: `seg_${i}.mp4`, start: 0, end: d, punch: i % 2 === 1, orient: 'v' }));
  const viso = [[1, 0.5, 0.45, 0.2], [2, 0.52, 0.45, 0.2], [3, 0.5, 0.44, 0.2]];
  const { props } = adattaRegiaAParametricReel({ piano: { fps: 30, clips, parole: [{ w: 'duecento', at: 1 }, { w: '250', at: 5 }], keywords: [{ word: 'quaranta', at: 7, dur: 1 }, { word: 'gancio', at: 0.2, gancio: true }], viso }, style: stile });
  // niente punch alternato dalla regia, niente cadenza: la cifra (5 → max 2 s, fino alla card) e la punchline a 1,14
  assert.equal(props.cards.length, 1);
  assert.deepEqual(props.punchIns, [{ startSec: 5, endSec: 7, zoom: 1.18 }, { startSec: 13, endSec: 16, zoom: 1.14 }]);
  const z = (i, t) => zoomDelClip(props.clips[i], i, t, props.style, props.punchIns); // il punch alternato della regia non conta
  assert.equal(z(0, 0), 1);
  assert.ok(Math.abs(z(0, 2) - 1.035) < 1e-9, 'a metà della clip da 4 s');
  assert.ok(Math.abs(z(0, 3.99) - 1.07) < 0.001);
  assert.equal(z(1, 4), 1, 'si riparte da 1,00 al taglio');
  assert.equal(z(1, 5.5), 1.18, 'parola forte: punch-in');
  assert.ok(z(1, 7.5) < 1.07, 'sotto la card niente punch-in');
  assert.equal(z(2, 10), 1 + 0.07 / 3, 'clip corta: l\'avanzamento va lento come su 3 s');
  assert.equal(z(3, 15), 1.14, 'punchline');
  assert.equal(zoomDelClip({ ...props.clips[0], broll: true }, 0, 2, props.style, props.punchIns), 1, 'B-roll fermo');
  // occhi = centro del viso − 0,1 dell'altezza, mediana dei punti della clip; senza misura 50% 35%
  assert.deepEqual(props.clips[0].fuoco, [0.5, 0.43]);
  assert.equal(origineZoom(props.clips[0]), '50.0% 43.0%');
  assert.equal(props.clips[1].fuoco, undefined);
  assert.equal(origineZoom(props.clips[1]), FUOCO_DI_BASE);
  assert.equal(FUOCO_DI_BASE, '50% 35%');
  // «camera fissa» nel brief: niente avanzamento
  const fissa = adattaRegiaAParametricReel({ piano: { fps: 30, clips, parole: [], microPush: false }, style: stile }).props;
  assert.equal(zoomDelClip(fissa.clips[0], 0, 3.9, fissa.style, fissa.punchIns), 1);
});

// ---------- 8. card dello stile fuori dal viso (11/12, Denis: «una grafica sopra il viso è un blocco assoluto») ----------
test('card dello stile: mai sul viso, dentro zone.json e sopra i sottotitoli, in 9:16 (sopra la testa o Piano B sul petto) e 16:9 (guardia)', () => {
  const stile = blackden();
  const Z916 = Z, ZONA_O = Z.orizzontale;
  const card = (at, extra = {}) => ({ startSec: at, endSec: at + 2.5, kicker: 'Prova visiva', metric: '250', title: 'rimedi nel libro', body: '', ...extra });
  const lunga = card(0, { metric: '', title: 'Un libro di pozioni con tutte le ricette', body: 'Le robe che trovate in erboristeria per farvi i rimedi in casa, una per ogni malanno.' });
  let tenute = 0, sulPetto = 0;
  for (const formato of ['9:16', '16:9']) {
    const ZZ = formato === '16:9' ? ZONA_O : Z916;
    const st = adattaFormato(stile, formato, ZONA_O);
    const { width } = boxCard(st, formato);
    // visi in tante posizioni: centrato, alto (testa quasi nella fascia alta), basso, di lato, grande
    for (const [x, y, sz] of [[0.5, 0.42, 0.12], [0.5, 0.3, 0.16], [0.5, 0.55, 0.12], [0.3, 0.45, 0.14], [0.7, 0.4, 0.2], [0.5, 0.354, 0.167]]) {
      const viso = Array.from({ length: 12 }, (_, i) => [i / 2, x, y, sz]);
      const { cards } = posizionaCard([card(1), { ...lunga, startSec: 3.5, endSec: 5.5 }], viso, formato, stile);
      const b = visoNelTempo(viso.map(([t, vx, vy, vs]) => ({ t, x: vx, y: vy, s: vs })), 0, 6, ZZ.w, ZZ.h);
      for (const c of cards) {
        tenute++;
        const h = altezzaCard(c, width, st);
        const box = { x0: c.left, x1: c.left + width, y0: c.top, y1: c.top + h };
        const tocca = box.x0 < b.dx && box.x1 > b.sx && box.y0 < b.basso && box.y1 > b.alto;
        assert.ok(!tocca, `${formato} viso ${x},${y},${sz}: card ${JSON.stringify(box)} sul viso ${JSON.stringify(b)}`);
        assert.ok(box.x0 >= ZZ.sicura.x0 && box.x1 <= ZZ.sicura.x1 && box.y0 >= ZZ.sicura.y0, `${formato}: fuori dalla zona sicura`);
        assert.ok(box.y1 <= st.subtitles.y - 40, `${formato}: sui sottotitoli`);
        if (formato === '9:16') {
          const sopra = box.y1 <= Z916.fasciaAlta.y1 && box.y1 <= b.alto - 60;
          const petto = box.y0 >= b.basso + 40;
          assert.ok(sopra || petto, `9:16 viso ${x},${y},${sz}: né nella fascia alta sopra la testa né sul petto sotto il mento`);
          if (petto && !sopra) sulPetto++;
          assert.ok(box.x1 <= Z916.tasti.x0 || box.y1 <= Z916.tasti.y0, '9:16: sui tasti di Instagram/TikTok');
          assert.ok(box.y1 <= Z916.sicura.y1, '9:16: sotto la zona sicura');
        }
      }
    }
  }
  assert.ok(tenute >= 6, `card tenute ${tenute}: la guardia deve provare anche dei casi veri`);
  assert.ok(sulPetto >= 2, `card sul petto ${sulPetto}: la guardia deve provare anche il Piano B`);
  // il caso visto in locale: testa alta (viso a y 0,354): prima la card a y 460 copriva la faccia, ora va sul petto
  const alta = posizionaCard([card(1)], Array.from({ length: 6 }, (_, i) => [i, 0.5, 0.354, 0.167]), '9:16', stile);
  assert.equal(alta.cards.length, 1);
  assert.ok(alta.cards[0].top >= (0.354 + 0.6 * 0.167) * 1920 + 40, 'sotto il mento');
  // l'inquadratura a testa alta del giro di verifica 9:16 (11/12): viso misurato con YuNet sui fotogrammi a 3 e 5 s.
  // La card «250» lì usciva (sopra la testa non c'è posto); ora entra sul petto, senza occhiello, appoggiata ai sottotitoli
  const vera = posizionaCard([{ startSec: 3.48, endSec: 6.68, kicker: 'POTENTI', metric: '250 RIMEDI', title: 'a portata di mano', body: '' }],
    [[3, 0.5538, 0.3711, 0.2165], [5, 0.3458, 0.3679, 0.2088]], '9:16', stile);
  assert.equal(vera.scartate.length, 0);
  assert.deepEqual([vera.cards[0].left, vera.cards[0].top, vera.cards[0].kicker, vera.cards[0].metric], [80, 1005, '', '250 RIMEDI']);
  assert.ok(vera.cards[0].top >= (0.3711 + 0.6 * 0.2165) * 1920 + 40, 'Piano B: 40 px sotto il mento');
  // né sopra né sul petto (viso enorme fino ai sottotitoli): esce
  assert.equal(posizionaCard([card(1)], [[0, 0.5, 0.45, 0.45], [3, 0.5, 0.45, 0.45]], '9:16', stile).cards.length, 0);
  // testo lungo che non ci sta: resta il titolo, il testo sotto si toglie
  const senza = posizionaCard([lunga], Array.from({ length: 6 }, (_, i) => [i, 0.5, 0.5, 0.12]), '9:16', stile).cards;
  assert.equal(senza.length, 1);
  assert.equal(senza[0].body, '');
});
