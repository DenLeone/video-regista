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
