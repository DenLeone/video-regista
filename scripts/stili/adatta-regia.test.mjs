// Test unitari 100% offline per Fase 4B (adatta-regia.mjs + qa-visivo.mjs):
// - conversione Piano reale -> props ParametricReel con adattamento automatico a zone.json;
// - routing stile (11/12 motore unico): blackden-v1 e ogni stili/<slug>/style.json su ParametricReel, legacy solo senza style.json,
//   fixture e stili inesistenti rifiutati con errore parlante;
// - QA Visivo pre-render su 4 still con mock NVIDIA Vision + degradazione graziosa senza chiavi.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { StylePackSchema } from '../../stili/schema.ts';
import { caricaStile } from '../../stili/loader.ts';
import { risolviRegole } from '../../stili/regole.ts';
import { adattaFormato } from '../../stili/formato.ts';
import { cueDisplayMode, cueIsStacked, groupSubtitleCues, stackBox, stackLineHeight } from '../../src/stili/parametricHelpers.ts';
import { ZONA } from '../zone.mjs';
import { sanitizzaStylePack } from '../clona-stile/clona.mjs';
import { MAX_JPEG_BYTES } from '../clona-stile/griglia.mjs';
import {
  adattaRegiaAParametricReel,
  caricaStileProduzione,
  elencaStiliProduzione,
  ERR_STYLE_FIXTURE,
  ERR_STYLE_NOT_FOUND,
  risolviRoutingStile,
} from './adatta-regia.mjs';
import { calcolaFrameQa, eseguiQaVisivoPreRender } from './qa-visivo.mjs';
import { costruisciPianoTest8s, parseRenderTestArgs } from './render-test.mjs';

test('risolviRoutingStile: blackden-v1 (e vuoto) su ParametricReel prima degli alias legacy, stili/<slug> su ParametricReel', () => {
  // 11/12 motore unico: vuoto / blackden-v1 / «blackdenv1» -> ParametricReel con lo StylePack di blackden-v1
  for (const r of [risolviRoutingStile(''), risolviRoutingStile('blackden-v1'), risolviRoutingStile('BlackDen V1'), risolviRoutingStile('blackdenv1')]) {
    assert.equal(r.mode, 'parametric');
    assert.equal(r.composition, 'ParametricReel');
    assert.equal(r.styleId, 'blackden-v1');
    assert.equal(r.style.meta.mode, 'produzione');
  }
  // gli stili legacy senza style.json restano sulle loro composizioni
  assert.equal(risolviRoutingStile('Kal Orizzontale').composition, 'KalOrizzontale');

  // Fixture (test-alt) rifiutata in produzione di default, accettata solo con consentiFixture: true
  assert.throws(
    () => risolviRoutingStile('test-alt'),
    (err) => err?.code === ERR_STYLE_FIXTURE,
  );
  const rFix = risolviRoutingStile('test-alt', { consentiFixture: true });
  assert.equal(rFix.mode, 'parametric');
  assert.equal(rFix.composition, 'ParametricReel');
  assert.equal(rFix.style.meta.mode, 'produzione');

  // Stile inesistente -> caricaStileProduzione lancia ERR_STYLE_NOT_FOUND, risolviRoutingStile -> not_found
  assert.throws(
    () => caricaStileProduzione('stile-che-non-esiste'),
    (err) => err?.code === ERR_STYLE_NOT_FOUND,
  );
  assert.equal(risolviRoutingStile('stile-che-non-esiste').mode, 'not_found');

  // Stile salvato in stili/<slug>/style.json (anche se in mode: clone) -> ParametricReel adattato a produzione
  const tmpStili = fs.mkdtempSync(path.join(os.tmpdir(), 'stili-route-'));
  try {
    const customDir = path.join(tmpStili, 'hormozi-clean');
    fs.mkdirSync(customDir, { recursive: true });
    const cloneStyle = StylePackSchema.parse(
      sanitizzaStylePack(
        {
          hookTitle: { enabled: true, fontId: 'montserrat', fontWeight: 900, y: 150, x: 540, maxWidth: 960, align: 'center' },
          subtitles: { fontId: 'montserrat', fontWeight: 800, displayMode: 'active-pill', y: 1680, maxWidth: 980 },
        },
        { styleId: 'hormozi-clean', mode: 'clone' },
      ),
    );
    fs.writeFileSync(path.join(customDir, 'style.json'), JSON.stringify(cloneStyle, null, 2), 'utf8');

    const routed = risolviRoutingStile('hormozi-clean', { stiliDir: tmpStili });
    assert.equal(routed.mode, 'parametric');
    assert.equal(routed.composition, 'ParametricReel');
    assert.equal(routed.styleId, 'hormozi-clean');
    assert.equal(routed.style.meta.mode, 'produzione');
    assert.ok(routed.style.hookTitle.y >= 240);
    assert.ok(routed.style.subtitles.y <= 1530);
    assert.ok(routed.safeZoneModifiche.length >= 2);
  } finally {
    fs.rmSync(tmpStili, { recursive: true, force: true });
  }
});

test('elencaStiliProduzione mette sempre blackden-v1 per primo ed esclude le fixture', () => {
  const lista = elencaStiliProduzione();
  assert.ok(lista.length >= 1);
  assert.equal(lista[0].meta.id, 'blackden-v1');
  assert.equal(lista.some((s) => s.meta.fixture === true), false);
});

test('adattaRegiaAParametricReel converte un Piano reale in props ParametricReel valide dentro zone.json', () => {
  const piano = costruisciPianoTest8s('clip_01.mp4');
  piano.musica = { file: 'media/musica.m4a', da: 12, volume: 0.175, parlato: [[0, 8]], sidechain: true };
  piano.ambiente = { file: 'ambiente.wav' };

  const cloneStyle = StylePackSchema.parse(
    sanitizzaStylePack(
      {
        hookTitle: { enabled: true, y: 120, fontId: 'anton', fontWeight: 400 },
        cards: { enabled: true },
        subtitles: { y: 1700, maxWidth: 960, displayMode: 'progressive-build' },
        motion: { jumpCutZooms: [1.0, 1.07], punchInZoom: 1.18, punchInEverySec: 4, filmGrainOpacity: 0.05 },
        sfxProfile: { whooshOnCard: true, popOnHook: true, popOnActiveWord: true, gainDb: -14 },
      },
      { styleId: 'creator-prod', mode: 'clone' },
    ),
  );

  const { props, safeZoneModifiche } = adattaRegiaAParametricReel({ piano, style: cloneStyle });
  assert.equal(props.style.meta.mode, 'produzione');
  StylePackSchema.parse(props.style);
  assert.ok(props.style.hookTitle.y >= 240);
  assert.ok(props.style.subtitles.y <= 1530);
  assert.ok(safeZoneModifiche.length >= 2);

  assert.equal(props.fps, 30);
  assert.equal(props.durationSec, 8);
  assert.equal(props.clips.length, 3);
  assert.equal(props.clips[1].fromSec, 2.8);
  assert.equal(props.clips[1].punch, true);
  assert.equal(props.hook.text, 'QUESTO STILE CAMBIA TUTTO');
  assert.deepEqual(props.hook.accentWords, ['CAMBIA']);
  assert.equal(props.words.length, 16);
  assert.equal(props.cards.length, 1);
  assert.equal(props.cards[0].metric, '8 SECONDI');
  assert.equal(props.punchIns.length, 1);
  assert.equal(props.musica.sidechain, true);
  assert.equal(props.ambiente.file, 'ambiente.wav');
  assert.equal(props.sfxEnabled, true);
});

test('eseguiQaVisivoPreRender genera 4 still, contact sheet <800KB e chiama NVIDIA Vision (o salta senza chiavi)', async () => {
  const frames = calcolaFrameQa(20, 30);
  assert.equal(frames.length, 4);
  assert.ok(frames[0].frame < frames[1].frame && frames[1].frame < frames[2].frame && frames[2].frame < frames[3].frame);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stili-qa-test-'));
  try {
    const fakeRenderStill = async ({ outPng }) => {
      await sharp({ create: { width: 540, height: 960, channels: 3, background: '#141416' } })
        .png()
        .toFile(outPng);
      return outPng;
    };

    // 1. Con mock Vision
    const qaRes = await eseguiQaVisivoPreRender({
      propsPath: 'dummy.json',
      durationSec: 8,
      fps: 30,
      outDir: path.join(tmpDir, 'with-ai'),
      deps: {
        renderStill: fakeRenderStill,
        chiamaNvidiaNim: async ({ images }) => {
          assert.equal(images.length, 1);
          assert.ok(images[0].startsWith('data:image/jpeg;base64,'));
          return {
            provider: 'nvidia',
            model: 'mock-vision',
            json: { ok: true, score: 9.1, summary: 'Ottima leggibilità e safe zone rispettate', issues: [] },
          };
        },
      },
    });
    assert.equal(qaRes.skipped, false);
    assert.equal(qaRes.ok, true);
    assert.equal(qaRes.score, 9.1);
    assert.ok(fs.existsSync(qaRes.contactSheetPath));
    assert.ok(fs.statSync(qaRes.contactSheetPath).size <= MAX_JPEG_BYTES);

    // 2. Senza chiavi API -> degradazione graziosa (skipped: true, ok: true)
    const qaSkip = await eseguiQaVisivoPreRender({
      propsPath: 'dummy.json',
      durationSec: 8,
      fps: 30,
      env: {},
      deps: { renderStill: fakeRenderStill },
    });
    assert.equal(qaSkip.skipped, true);
    assert.equal(qaSkip.ok, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('parseRenderTestArgs valida --style, --mode e --allow-fixture', () => {
  const a = parseRenderTestArgs(['--style=test-alt', '--allow-fixture', '--mode=stills', '--out=/tmp/rt']);
  assert.equal(a.style, 'test-alt');
  assert.equal(a.allowFixture, true);
  assert.equal(a.mode, 'stills');
  assert.throws(() => parseRenderTestArgs([]), /--style/);
});

test('regole di regia: blackden-v1 tiene hook e card, uno stile kinetic senza hook né card li toglie', async () => {
  const { caricaStile } = await import('../../stili/loader.ts');
  const piano = costruisciPianoTest8s('clip_01.mp4');

  const blackden = adattaRegiaAParametricReel({ piano, style: caricaStile('blackden-v1') });
  assert.equal(blackden.regole.openingMechanic, 'hook-title');
  assert.equal(blackden.props.hook.text, 'QUESTO STILE CAMBIA TUTTO');
  assert.equal(blackden.props.cards.length, 1);
  assert.ok(blackden.props.words.every((w) => !w.mode && !w.accent));

  const kinetic = adattaRegiaAParametricReel({ piano, style: caricaStile('test-kinetic') });
  assert.equal(kinetic.regole.usesHookTitle, false);
  assert.equal(kinetic.regole.usesCards, false);
  assert.equal(kinetic.props.hook, null);
  assert.deepEqual(kinetic.props.cards, []);
  const apertura = kinetic.props.words.filter((w) => w.startSec < 2.5);
  assert.ok(apertura.length > 0 && apertura.every((w) => w.mode === 'kinetic-stack'));
  // La card della regia (4,2–6,2 s) diventa un word-pop sulla parola chiave di quel tratto.
  const pop = kinetic.props.words.filter((w) => w.mode === 'word-pop');
  assert.equal(pop.length, 1);
  assert.ok(pop[0].startSec >= 4.2 && pop[0].startSec < 6.2);
});

test('applicaRegoleRegia: senza card l\'enfasi diventa color-accent o word-pop', async () => {
  const { applicaRegoleRegia } = await import('./adatta-regia.mjs');
  const words = [
    { text: 'costa', startSec: 3, endSec: 3.3 },
    { text: '30', startSec: 3.3, endSec: 3.6 },
    { text: 'euro', startSec: 3.6, endSec: 4 },
  ];
  const cards = [{ startSec: 3, endSec: 4.5, title: 'x' }];
  const hook = { text: 'Titolo', startSec: 0, endSec: 2 };
  const base = { usesHookTitle: false, usesCards: false, openingMechanic: 'subtitles-only' };

  const accent = applicaRegoleRegia({ ...base, emphasisMechanic: 'color-accent' }, { hook, words, cards });
  assert.equal(accent.hook, null);
  assert.deepEqual(accent.cards, []);
  assert.ok(accent.words.every((w) => w.accent === true));
  assert.equal(words[0].accent, undefined, 'non tocca le parole in ingresso');

  const pop = applicaRegoleRegia({ ...base, emphasisMechanic: 'word-pop' }, { hook, words, cards });
  assert.deepEqual(pop.words.map((w) => w.mode ?? null), [null, 'word-pop', null]);

  const nessuna = applicaRegoleRegia({ ...base, emphasisMechanic: 'none' }, { hook, words, cards });
  assert.ok(nessuna.words.every((w) => !w.mode && !w.accent));

  const conTutto = applicaRegoleRegia(
    { usesHookTitle: true, usesCards: true, openingMechanic: 'hook-title', emphasisMechanic: 'card' },
    { hook, words, cards },
  );
  assert.equal(conTutto.hook, hook);
  assert.equal(conTutto.cards.length, 1);
});

// ── alternanza dell'apertura (allowModeSwitch, 11/12): blackden-ritmo-v1 ──
const RITMO = {
  usesHookTitle: false, usesCards: false, openingMechanic: 'kinetic-stack', emphasisMechanic: 'word-pop',
  captionFlow: { mode: 'progressive-build', maxWordsPerCue: 3, stackVertical: true, allowModeSwitch: true },
};
// una parola ogni 0,4 s per 12 s; cifre a 2,0 s («48») e a 8,0 s («1.500»), una parola accentata a 4,0 s, una card a 3,2–5 s
const parolePiano = () => Array.from({ length: 30 }, (_, i) => ({
  text: i === 5 ? '48' : i === 20 ? '1.500' : `p${i}`, startSec: i * 0.4, endSec: i * 0.4 + 0.35, ...(i === 10 ? { accent: true } : {}),
}));
const schede = [{ startSec: 3.2, endSec: 5.0, title: 'x' }];
const regoleStile = (id) => risolviRegole(caricaStile(id));

test('alternanza: allowModeSwitch false o assente = comportamento di prima (2,5 s, nessuna alternanza)', async () => {
  const { applicaRegoleRegia } = await import('./adatta-regia.mjs');
  const confronto = (regole) => applicaRegoleRegia(regole, { hook: null, words: parolePiano(), cards: schede }).words;
  for (const captionFlow of [{ ...RITMO.captionFlow, allowModeSwitch: false }, { ...RITMO.captionFlow, allowModeSwitch: undefined }, undefined]) {
    const w = confronto({ ...RITMO, captionFlow });
    assert.ok(w.filter((x) => x.startSec < 2.5).every((x) => x.mode === 'kinetic-stack'), 'fino a 2,5 s pila');
    assert.ok(w.filter((x) => x.startSec >= 2.5 && x.mode === 'kinetic-stack').length === 0, 'oltre 2,5 s niente pila');
    assert.equal(w.filter((x) => x.mode === 'word-pop').length, 1, 'un solo pop: la parola chiave sotto la card');
    assert.ok(w.filter((x) => x.mode === 'word-pop')[0].startSec >= 3.2);
  }
  // blackden-v1: nessuna modifica (titolo + card, allowModeSwitch false)
  const v1 = applicaRegoleRegia(regoleStile('blackden-v1'), { hook: { startSec: 0, endSec: 2 }, words: parolePiano(), cards: schede });
  assert.ok(v1.words.every((w) => !w.mode));
  assert.equal(v1.cards.length, 1);
});

test('alternanza: con allowModeSwitch la finestra è 0–6 s con pile e word-pop alternati, poi progressive-build', async () => {
  const { applicaRegoleRegia, commutaModi, FINESTRA_APERTURA_ESTESA_SEC } = await import('./adatta-regia.mjs');
  assert.equal(FINESTRA_APERTURA_ESTESA_SEC, 6);
  assert.ok(commutaModi(RITMO) && !commutaModi({ ...RITMO, usesHookTitle: true }) && !commutaModi({ ...RITMO, openingMechanic: 'word-pop' }));
  const out = applicaRegoleRegia(RITMO, { hook: { startSec: 0, endSec: 2 }, words: parolePiano(), cards: schede });
  assert.equal(out.hook, null);
  assert.deepEqual(out.cards, []);
  const nella = out.words.filter((w) => w.startSec < 6);
  assert.ok(nella.every((w) => w.mode === 'kinetic-stack' || w.mode === 'word-pop'), 'ogni parola dell\'apertura ha un modo');
  assert.ok(nella.some((w) => w.mode === 'kinetic-stack') && nella.some((w) => w.mode === 'word-pop'), 'alternanza vera');
  // i pop: la cifra «48» (2,0 s), la parola chiave della card (3,2–5 s) e l'accento (4,0 s); mai due pop a meno di 1,2 s
  const pop = nella.filter((w) => w.mode === 'word-pop');
  assert.ok(pop.some((w) => w.text === '48'));
  assert.ok(pop.some((w) => w.startSec >= 3.2 && w.startSec < 5));
  for (let i = 1; i < pop.length; i++) assert.ok(pop[i].startSec - pop[i - 1].startSec >= 1.2 - 1e-9, 'pop distanziati');
  // dopo i 6 s niente pile: restano le battute dello stile; il pop solo sui punti d'enfasi (cifra «1.500» a 8,0 s)
  const dopo = out.words.filter((w) => w.startSec >= 6);
  assert.ok(dopo.every((w) => w.mode !== 'kinetic-stack'));
  assert.deepEqual(dopo.filter((w) => w.mode === 'word-pop').map((w) => w.text), ['1.500']);
  assert.ok(out.words.filter((w) => w.text !== '1.500' && w.startSec >= 6).every((w) => !w.mode));
  assert.equal(parolePiano()[20].mode, undefined, 'non tocca le parole in ingresso');
});

test('alternanza: battute senza sovrapposizioni (word-pop da solo, pile in orizzontale solo dopo i 6 s, max 3 parole)', async () => {
  const { applicaRegoleRegia } = await import('./adatta-regia.mjs');
  const stile = caricaStile('blackden-ritmo-v1');
  const { words } = applicaRegoleRegia(risolviRegole(stile), { hook: null, words: parolePiano(), cards: schede });
  const battute = groupSubtitleCues(words, stile);
  for (const b of battute) {
    const modi = new Set(b.map((w) => w.mode ?? 'normale'));
    assert.equal(modi.size, 1, 'una battuta, un solo modo');
    if (b[0].mode === 'word-pop') assert.equal(b.length, 1);
    assert.ok(b.length <= 3, 'al massimo 3 parole');
    assert.equal(cueIsStacked(b, stile), b[0].mode === 'word-pop' || b[0].mode === 'kinetic-stack');
  }
  assert.ok(battute.filter((b) => b[0].startSec < 6).some((b) => b[0].mode === 'kinetic-stack'));
  assert.ok(battute.filter((b) => b[0].startSec >= 6 && !b[0].mode).every((b) => !cueIsStacked(b, stile)), 'progressive-build in orizzontale');
  // le battute si susseguono senza accavallarsi nel tempo
  for (let i = 1; i < battute.length; i++) assert.ok(battute[i][0].startSec >= battute[i - 1].at(-1).startSec);
});

test('alternanza: popOnActiveWord suona solo sui word-pop, mai sulle battute normali', async () => {
  const { applicaRegoleRegia } = await import('./adatta-regia.mjs');
  const { eventiSfx } = await import('../../src/motion/sfx.ts');
  const stile = caricaStile('blackden-ritmo-v1');
  const { words } = applicaRegoleRegia(risolviRegole(stile), { hook: null, words: parolePiano(), cards: schede });
  const battute = groupSubtitleCues(words, stile);
  const parolePop = battute.filter((b) => cueDisplayMode(b, 'progressive-build') === 'word-pop').map((b) => b[0]);
  assert.ok(parolePop.length >= 3);
  const colpi = eventiSfx({ profilo: stile.sfxProfile, fps: 30, hook: null, parolePop, cards: [], moduli: [] });
  const pops = colpi.filter((c) => c.evento === 'word-pop');
  assert.ok(pops.length >= 1);
  const tempiPop = parolePop.map((w) => Math.round(w.startSec * 30));
  for (const c of pops) assert.ok(tempiPop.includes(c.impattoFrame), 'ogni suono cade su un word-pop');
  const tempiNormali = battute.filter((b) => !b[0].mode || b[0].mode === 'kinetic-stack').flatMap((b) => b.map((w) => Math.round(w.startSec * 30)));
  assert.ok(pops.every((c) => !tempiNormali.includes(c.impattoFrame)), 'nessun suono sulle pile o sul progressive-build');
});

test('alternanza: pile e word-pop dentro le zone di zone.json, in 9:16 e in 16:9', () => {
  const stile = caricaStile('blackden-ritmo-v1');
  for (const formato of ['9:16', '16:9']) {
    const st = adattaFormato(stile, formato, ZONA.orizzontale);
    const sz = st.canvas.safeZone;
    const zona = formato === '9:16' ? ZONA.sicura : ZONA.orizzontale.sicura;
    assert.ok(sz.xMin >= zona.x0 && sz.xMax <= zona.x1 && sz.yMin >= zona.y0 && sz.yMax <= zona.y1, `zona ${formato} ≤ zone.json`);
    const popSize = Math.round(st.subtitles.fontSize * Math.max(1.2, st.subtitles.activeWordScale));
    for (const [righe, size] of [[1, popSize], [1, st.subtitles.fontSize], [2, st.subtitles.fontSize], [3, st.subtitles.fontSize]]) {
      const b = stackBox(st, righe, size);
      const alto = righe * size * stackLineHeight(st);
      assert.ok(b.left >= sz.xMin && b.left + b.width <= sz.xMax, `${formato}: ${righe} righe a ${size}px dentro in larghezza`);
      assert.ok(b.top >= sz.yMin - 1 && b.top + alto <= sz.yMax + 1, `${formato}: ${righe} righe a ${size}px dentro in altezza`);
      if (b.top + alto > sz.uiRightCutY) assert.ok(b.left + b.width <= sz.uiRightCutX, `${formato}: oltre i tasti`);
    }
  }
});

// 16/12 sottotitoli a 3 livelli: blackden-gerarchia-v1 porta i blocchi già impaginati, gli altri stili non hanno la chiave
test('gerarchia-3: blocchi nei props, arancione da brand.js, maschera solo con ritaglio e viso, niente chiave negli altri stili', async () => {
  const { arancioneBrand, contestoGerarchia } = await import('./adatta-regia.mjs');
  const brand = fs.readFileSync(new URL('../../motion/bdm/brand.js', import.meta.url), 'utf8');
  assert.equal(arancioneBrand(), brand.match(/accent:\s*'(#[0-9A-Fa-f]{6})'/)[1]);
  const testo = 'oggi vi mostro questo microfono da 49 euro che suona incredibile davvero';
  const parole = testo.split(' ').map((w, i) => ({ w, at: 0.3 + i * 0.4, dur: 0.3 }));
  const piano = {
    clips: [
      { file: 'a.mp4', start: 0, end: 3.2, ritaglio: { file: 'rit_000.webm', da: 0, dur: 3.2 } },
      { file: 'b.mp4', start: 0, end: 2.4, broll: true, luce: { righe: 2, colonne: 1, valori: [240, 30] } },
    ],
    parole,
    viso: [0, 0.5, 1, 1.5, 2, 2.5, 3].map((t) => [t, 0.5, 0.33, 0.14]),
  };
  const { style } = caricaStileProduzione('blackden-gerarchia-v1');
  const out = adattaRegiaAParametricReel({ piano, style }).props;
  assert.ok(out.gerarchia?.blocchi?.length >= 1);
  assert.deepEqual(out.gerarchia.ritagli, [{ file: 'rit_000.webm', fromSec: 0, toSec: 3.2 }]);
  for (const b of out.gerarchia.blocchi) {
    assert.ok(['#FFFFFF', '#E0E0DC', '#2B2B2D'].includes(b.l1.colore), b.l1.colore); // mai arancione sulla parola gigante
    assert.ok(b.l1.fusione && b.rigaInk);
    assert.ok(b.parole.filter((p) => p.colore !== '#FFFFFF').length <= 1);
  }
  const primo = out.gerarchia.blocchi[0];
  assert.equal(primo.broll, false);
  assert.equal(primo.maschera, true, 'parola gigante sopra la testa e ritaglio presente: va dietro');
  // senza ritaglio: niente maschera, la parola si sposta (fallback)
  const senza = adattaRegiaAParametricReel({ piano: { ...piano, clips: piano.clips.map(({ ritaglio, ...c }) => c) }, style }).props;
  assert.ok(senza.gerarchia.blocchi.every((b) => !b.maschera));
  // tagli: l'inizio della seconda clip; B-roll riconosciuto
  const { ctx } = contestoGerarchia(piano);
  assert.deepEqual(ctx.tagli, [3.2]);
  assert.equal(ctx.eBroll(4), true);
  assert.deepEqual(ctx.luceA(4).valori, [240, 30]);
  // blackden-v1 resta com'era
  const v1 = adattaRegiaAParametricReel({ piano, style: caricaStileProduzione('blackden-v1').style }).props;
  assert.equal('gerarchia' in v1, false);
});

test('cimaDallaSagoma: percentile alto sulle misure della maschera nel tratto, ignora uno spurio e null se mancano', async () => {
  const { cimaDallaSagoma } = await import('./adatta-regia.mjs');
  const mento = [[0.2, 600, 900], [0.5, 610, 905], [0.8, 590, 900], [1.1, 605, 900], [1.4, 595, 900], [1.7, 100, 900], [2.0, 600, 900], [3.5, 650, 900]];
  // un valore spurio a 100 (mano alzata per un attimo) nel tratto 0–2: la singola più alta non basta, vale la seconda
  assert.equal(cimaDallaSagoma(mento, 0, 2.1), 590);
  // con più misure il percentile alto resta vicino alla testa
  const lunga = Array.from({ length: 21 }, (_, i) => [i * 0.3, i === 4 ? 50 : 600 + (i % 3) * 5, 900]);
  const cima = cimaDallaSagoma(lunga, 0, 6.3);
  assert.ok(cima >= 595 && cima <= 610, String(cima)); // il singolo spurio a 50 resta fuori
  assert.equal(cimaDallaSagoma(mento, 10, 12), null);
  assert.equal(cimaDallaSagoma(undefined, 0, 2), null);
  assert.equal(cimaDallaSagoma(mento, 3, 4), 650);
});

test('gerarchia-3: la cima della sagoma (piano.mento) alza le parole centrate nei props', async () => {
  const { contestoGerarchia } = await import('./adatta-regia.mjs');
  const piano = { clips: [{ file: 'a.mp4', start: 0, end: 3 }], parole: [{ w: 'oggi', at: 0.3, dur: 0.3 }], mento: [[0.5, 480, 900], [1.0, 470, 900], [1.5, 485, 900]], viso: [[0, 0.5, 0.33, 0.14]] };
  const { ctx } = contestoGerarchia(piano);
  assert.equal(ctx.cimaTesta(0, 2), 480); // con 3 misure la seconda più alta
  const senza = contestoGerarchia({ ...piano, mento: undefined }).ctx;
  assert.equal(senza.cimaTesta(0, 2), null);
});
