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
import { adattaRegiaAParametricReel, caricaStileProduzione, posizionaModuli } from './stili/adatta-regia.mjs';
import { visoNelTempo } from './viso-zone.mjs';
import { elencaStili } from '../stili/loader.ts';
import { layerEffettivo, LIMITI_MODULI, limitaModuli, maxFullscreen, MISURE_MODULI, ModuloSchema, PROMPT_MODULI } from '../stili/moduli.ts';
import { adattaFormato, boxCard, dimensioni, formatoDalBrief } from '../stili/formato.ts';
import { crisp, pop, SPRING_CRISP, SPRING_POP } from '../src/motion/curves.ts';
import { computeEntryAnimation } from '../src/motion/entrata.ts';
import { eventiSfx, GAP_SOFFIO_SEC, inizioSuono, PRELAP_FRAMES, SFX_EVENTO } from '../src/motion/sfx.ts';
import { CROSSFADE_GIUNTO, finestraAudio } from '../src/motion/audio.ts';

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
  assert.equal(db(colpi[0].volume), -18);
  assert.equal(db(colpi[1].volume), -22);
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
