import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  FONT_CATALOG,
  FONT_CATEGORIES,
  FONT_IDS,
  isFontId,
  loadRemotionFonts,
  supportsWeight,
} from './fonts.ts';
import { StylePackSchema } from './schema.ts';
import { caricaStile, elencaStili } from './loader.ts';
import { TEMA } from '../editoriale/tema.ts';
import { parseArgs, STILL_FRAMES } from '../scripts/stili-preview.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ZONE = JSON.parse(fs.readFileSync(path.join(ROOT, 'zone.json'), 'utf8'));

function cloneBlackden() {
  return structuredClone(caricaStile('blackden-v1'));
}

test('catalogo font: 30 Google Fonts reali, 5 categorie e tutti i font blackden-v1', () => {
  assert.equal(FONT_IDS.length, 30);
  const categoriesUsed = new Set(FONT_IDS.map((id) => FONT_CATALOG[id].category));
  for (const cat of FONT_CATEGORIES) {
    assert.ok(categoriesUsed.has(cat), `categoria mancante: ${cat}`);
  }
  for (const required of ['sofia-sans-extra-condensed', 'playfair-display', 'inter', 'jetbrains-mono', 'montserrat', 'anton', 'bebas-neue']) {
    assert.ok(isFontId(required), `font obbligatorio mancante: ${required}`);
    assert.ok(FONT_CATALOG[required].weights.length > 0);
  }
  assert.equal(supportsWeight('anton', 400), true);
  assert.equal(supportsWeight('anton', 900), false);
});

test('loadRemotionFonts: usa delayRender/continueRender e cancelRender su errore', async () => {
  const events = [];
  const res = await loadRemotionFonts(
    [{ fontId: 'montserrat', weights: [900] }],
    {
      delayRender: (label) => {
        events.push(`delay:${label}`);
        return 42;
      },
      continueRender: (handle) => events.push(`continue:${handle}`),
      cancelRender: (err) => events.push(`cancel:${String(err)}`),
      loader: async () => ({
        loadFont: () => ({
          fontFamily: 'Montserrat',
          waitUntilDone: async () => {
            events.push('done:montserrat');
          },
        }),
      }),
    },
  );
  assert.equal(res.montserrat, 'Montserrat');
  assert.deepEqual(events, [
    'delay:Caricamento font stili: montserrat',
    'done:montserrat',
    'continue:42',
  ]);

  const failEvents = [];
  await assert.rejects(
    () =>
      loadRemotionFonts(
        [{ fontId: 'inter', weights: [600] }],
        {
          delayRender: () => 7,
          continueRender: () => failEvents.push('continue'),
          cancelRender: () => failEvents.push('cancel'),
          loader: async () => {
            throw new Error('network down');
          },
        },
      ),
    /network down/,
  );
  assert.deepEqual(failEvents, ['cancel']);
});

test('StylePackSchema: accetta blackden-v1 e test-alt', () => {
  const bd = caricaStile('blackden-v1');
  const alt = caricaStile('test-alt');
  assert.equal(StylePackSchema.safeParse(bd).success, true);
  assert.equal(StylePackSchema.safeParse(alt).success, true);
  assert.equal(bd.meta.fixture, false);
  assert.equal(alt.meta.fixture, true);
});

test('StylePackSchema: rifiuta fontId inesistente e peso non supportato', () => {
  const badFont = cloneBlackden();
  badFont.hookTitle.fontId = 'comic-sans-inesistente';
  assert.equal(StylePackSchema.safeParse(badFont).success, false);

  const badWeight = cloneBlackden();
  badWeight.hookTitle.fontId = 'anton';
  badWeight.hookTitle.fontWeight = 900;
  assert.equal(StylePackSchema.safeParse(badWeight).success, false);
});

test('StylePackSchema: valida hex #RRGGBB e #RRGGBBAA e rifiuta colori malformati', () => {
  const okAlpha = cloneBlackden();
  okAlpha.hookTitle.backgroundBox = { color: '#141416CC', paddingX: 20, paddingY: 12, radius: 12 };
  assert.equal(StylePackSchema.safeParse(okAlpha).success, true);

  for (const invalid of ['red', '#FFF', '#12345', '#GGGGGG', '141416', 'rgb(0,0,0)']) {
    const p = cloneBlackden();
    p.hookTitle.color = invalid;
    assert.equal(StylePackSchema.safeParse(p).success, false, `doveva rifiutare "${invalid}"`);
  }
});

test('StylePackSchema: rifiuta zoom, grana e safeZone fuori range', () => {
  const badJump = cloneBlackden();
  badJump.motion.jumpCutZooms = [0.85, 1.08];
  assert.equal(StylePackSchema.safeParse(badJump).success, false);

  const badPunch = cloneBlackden();
  badPunch.motion.punchInZoom = 2.2;
  assert.equal(StylePackSchema.safeParse(badPunch).success, false);

  const badGrain = cloneBlackden();
  badGrain.motion.filmGrainOpacity = 0.4;
  assert.equal(StylePackSchema.safeParse(badGrain).success, false);

  const badScale = cloneBlackden();
  badScale.subtitles.activeWordScale = 1.5;
  assert.equal(StylePackSchema.safeParse(badScale).success, false);

  const badSafeX = cloneBlackden();
  badSafeX.canvas.safeZone.xMin = 20;
  assert.equal(StylePackSchema.safeParse(badSafeX).success, false);

  const badSafeY = cloneBlackden();
  badSafeY.canvas.safeZone.yMax = 1750;
  assert.equal(StylePackSchema.safeParse(badSafeY).success, false);

  const badUiCut = cloneBlackden();
  badUiCut.canvas.safeZone.uiRightCutX = 980;
  assert.equal(StylePackSchema.safeParse(badUiCut).success, false);

  const badSubWidth = cloneBlackden();
  badSubWidth.subtitles.y = 1280;
  badSubWidth.subtitles.maxWidth = 900; // supera 920 - 60 = 860 sotto y=970
  assert.equal(StylePackSchema.safeParse(badSubWidth).success, false);
});

test('loader: caricaStile ed elencaStili (esclude fixture, blocca path traversal e mismatch id)', () => {
  const list = elencaStili();
  assert.deepEqual(list.map((s) => s.meta.id), ['blackden-v1']);

  const listAll = elencaStili({ includiFixture: true });
  assert.deepEqual(listAll.map((s) => s.meta.id), ['blackden-v1', 'test-alt']);

  assert.throws(() => caricaStile('../secret'), /ID stile non valido/);
  assert.throws(() => caricaStile('InvalidoMaiusc'), /ID stile non valido/);
  assert.throws(() => caricaStile('non-esiste'), /non trovato/);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stili-loader-test-'));
  try {
    const mismatchDir = path.join(tmp, 'altro-nome');
    fs.mkdirSync(mismatchDir, { recursive: true });
    fs.writeFileSync(path.join(mismatchDir, 'style.json'), JSON.stringify(cloneBlackden()));
    assert.throws(() => caricaStile('altro-nome', { dir: tmp }), /Mismatch ID stile/);

    const brokenDir = path.join(tmp, 'rotto');
    fs.mkdirSync(brokenDir, { recursive: true });
    fs.writeFileSync(path.join(brokenDir, 'style.json'), '{not-json');
    assert.deepEqual(elencaStili({ dir: tmp }), []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('coerenza blackden-v1: allineato ai token di editoriale/tema.ts e zone.json', () => {
  const bd = caricaStile('blackden-v1');

  assert.equal(bd.canvas.backgroundColor, TEMA.colori.fondo);
  assert.equal(bd.cards.bgColor, TEMA.colori.fondo);
  assert.equal(bd.hookTitle.color, TEMA.colori.testo);
  assert.equal(bd.subtitles.color, TEMA.colori.testo);
  assert.equal(bd.cards.textColor, TEMA.colori.testo);
  assert.equal(bd.cards.borderColor, TEMA.colori.testo);
  assert.equal(bd.cards.borderPx, 1);

  assert.equal(bd.hookTitle.accentColor, TEMA.colori.oro);
  assert.equal(bd.hookTitle.accentMaxWords, 1);
  assert.equal(bd.subtitles.activeWordColor, TEMA.colori.oro);
  assert.equal(bd.cards.accentColor, TEMA.colori.oro);
  assert.equal(bd.cards.secondaryAccentColor, TEMA.colori.ardesia);

  assert.equal(bd.motion.filmGrainOpacity, TEMA.grana);
  assert.equal(bd.cards.rotationDeg, TEMA.rotazioneRitaglio);
  assert.deepEqual(bd.motion.jumpCutZooms, [1.0, 1.08]);
  assert.equal(bd.motion.punchInZoom, 1.18);

  assert.ok(TEMA.font.titolo.includes(FONT_CATALOG[bd.hookTitle.fontId].family));
  assert.ok(TEMA.font.kicker.includes(FONT_CATALOG[bd.cards.kickerFontId].family));
  assert.ok(TEMA.font.corpo.includes(FONT_CATALOG[bd.subtitles.fontId].family));
  assert.ok(TEMA.font.corpo.includes(FONT_CATALOG[bd.cards.bodyFontId].family));
  assert.ok(TEMA.font.mono.includes(FONT_CATALOG[bd.cards.monoFontId].family));

  assert.deepEqual(bd.canvas.safeZone, {
    xMin: ZONE.sicura.x0,
    xMax: ZONE.sicura.x1,
    yMin: ZONE.sicura.y0,
    yMax: ZONE.sicura.y1,
    uiRightCutX: ZONE.tasti.x0,
    uiRightCutY: ZONE.tasti.y0,
  });
});

test('CLI stili-preview: 5 frame chiave e parsing argomenti', () => {
  assert.deepEqual(
    STILL_FRAMES.map((f) => f.frame),
    [15, 45, 75, 115, 155],
  );
  const parsed = parseArgs(['--style=blackden-v1', '--mode=stills', '--out=/tmp/preview']);
  assert.equal(parsed.style, 'blackden-v1');
  assert.equal(parsed.mode, 'stills');
  assert.equal(parsed.out, '/tmp/preview');
  assert.equal(parsed.safeZone, false);

  const custom = parseArgs(['--style', 'test-alt', '--mode', 'video', '--out', '/tmp/v', '--safe-zone']);
  assert.equal(custom.style, 'test-alt');
  assert.equal(custom.mode, 'video');
  assert.equal(custom.safeZone, true);

  assert.throws(() => parseArgs(['--mode=stills']), /Manca --style/);
  assert.throws(() => parseArgs(['--style=blackden-v1', '--mode=gif']), /--mode deve essere/);
});
