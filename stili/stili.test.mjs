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
import { adattaAZoneProduzione, sottotitoliSottoTaglio, StylePackSchema } from './schema.ts';
import { caricaStile, elencaStili } from './loader.ts';
import { TEMA } from '../editoriale/tema.ts';
import { caricaOverride, parseArgs, STILL_FRAMES } from '../scripts/stili-preview.mjs';
import { risolviRegole } from './regole.ts';
import {
  cardsEnabled,
  collectStyleFontRequests,
  hookEnabled,
  formatShadow,
  resolveSubtitleTextTransform,
  resolveSubtitleWordColor,
  resolveVisibleSubtitleWords,
} from '../src/stili/parametricHelpers.ts';
import { DEMO_TIMELINE } from '../src/stili/demoTimeline.ts';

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
  assert.equal(bd.meta.mode, 'produzione');
  assert.equal(alt.meta.fixture, true);
});

test('StylePackSchema: modalità clone permette coordinate su tutto il canvas 1080x1920, produzione le blocca', () => {
  const creatorClone = cloneBlackden();
  creatorClone.meta.mode = 'clone';
  creatorClone.canvas.safeZone = {
    xMin: 20,
    xMax: 1060,
    yMin: 120,
    yMax: 1780,
    uiRightCutX: 1040,
    uiRightCutY: 1200,
  };
  creatorClone.hookTitle.y = 180;
  creatorClone.hookTitle.x = 30;
  creatorClone.subtitles.y = 1650;
  creatorClone.subtitles.maxWidth = 980;

  assert.equal(StylePackSchema.safeParse(creatorClone).success, true);

  // In modalità produzione le stesse coordinate devono essere respinte
  const asProd = structuredClone(creatorClone);
  asProd.meta.mode = 'produzione';
  assert.equal(StylePackSchema.safeParse(asProd).success, false);

  // adattaAZoneProduzione converte in sicurezza e documenta le modifiche
  const parsedClone = StylePackSchema.parse(creatorClone);
  const { style: adapted, modifiche } = adattaAZoneProduzione(parsedClone);
  assert.equal(adapted.meta.mode, 'produzione');
  assert.equal(StylePackSchema.safeParse(adapted).success, true);
  assert.ok(adapted.canvas.safeZone.xMin >= 60);
  assert.ok(adapted.canvas.safeZone.xMax <= 1020);
  assert.ok(adapted.canvas.safeZone.yMin >= 240);
  assert.ok(adapted.canvas.safeZone.yMax <= 1530);
  assert.ok(adapted.canvas.safeZone.uiRightCutX <= 920);
  assert.ok(adapted.canvas.safeZone.uiRightCutY <= 970);
  assert.ok(adapted.hookTitle.y >= 240);
  assert.ok(adapted.subtitles.y <= 1530);
  assert.ok(adapted.subtitles.maxWidth <= 920 - adapted.canvas.safeZone.xMin);
  assert.ok(modifiche.length >= 4, `attese modifiche leggibili, trovate: ${modifiche.join('; ')}`);
});

test('StylePackSchema e renderer: font misti, tutte e 4 le displayMode e ombre multilivello', () => {
  const mixed = cloneBlackden();
  mixed.hookTitle.accentFontId = 'playfair-display';
  mixed.hookTitle.accentFontWeight = 700;
  mixed.hookTitle.accentItalic = true;
  mixed.hookTitle.shadow = ['0 2px 8px rgba(0,0,0,0.7)', '0 0 22px rgba(245,176,65,0.45)'];
  mixed.subtitles.accentFontId = 'instrument-serif';
  mixed.subtitles.accentFontWeight = 400;
  mixed.subtitles.accentItalic = true;

  for (const mode of ['single-word', 'highlight-line', 'progressive-build', 'active-pill']) {
    mixed.subtitles.displayMode = mode;
    const res = StylePackSchema.safeParse(mixed);
    assert.equal(res.success, true, `displayMode "${mode}" doveva passare`);
  }

  // Peso accento non supportato dal font accento -> rifiutato
  const badAccentWeight = structuredClone(mixed);
  badAccentWeight.hookTitle.accentFontId = 'anton';
  badAccentWeight.hookTitle.accentFontWeight = 900;
  assert.equal(StylePackSchema.safeParse(badAccentWeight).success, false);

  // collectStyleFontRequests include anche i font accento misti
  const parsed = StylePackSchema.parse(mixed);
  const reqIds = collectStyleFontRequests(parsed).map((r) => r.fontId);
  assert.ok(reqIds.includes('playfair-display'));
  assert.ok(reqIds.includes('instrument-serif'));
  assert.equal(formatShadow(parsed.hookTitle.shadow), '0 2px 8px rgba(0,0,0,0.7), 0 0 22px rgba(245,176,65,0.45)');
  assert.equal(formatShadow('none'), undefined);

  // Comportamento delle 4 displayMode sulla riga [0..3] a t=1.0s (parola 2 attiva: "solo")
  const line = DEMO_TIMELINE.words.slice(0, 4);
  assert.deepEqual(
    resolveVisibleSubtitleWords(line, 'single-word', 1.0).map((w) => w.text),
    ['solo'],
  );
  assert.deepEqual(
    resolveVisibleSubtitleWords(line, 'progressive-build', 1.0).map((w) => w.text),
    ['Cambiando', 'solo'],
  );
  assert.deepEqual(
    resolveVisibleSubtitleWords(line, 'highlight-line', 1.0).map((w) => w.text),
    ['Cambiando', 'solo', 'questo', 'file'],
  );
  assert.deepEqual(
    resolveVisibleSubtitleWords(line, 'active-pill', 1.0).map((w) => w.text),
    ['Cambiando', 'solo', 'questo', 'file'],
  );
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

test('StylePackSchema: rifiuta zoom, grana e safeZone fuori range in produzione', () => {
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
  badSubWidth.subtitles.maxWidth = 900;
  assert.equal(StylePackSchema.safeParse(badSubWidth).success, false);
});

test('loader: caricaStile ed elencaStili (esclude fixture, blocca path traversal e mismatch id)', () => {
  // Gli stili salvati da ultron in libreria (stili/<slug>/) cambiano nel tempo: qui conta solo che
  // blackden-v1 ci sia e che le fixture restino fuori, se non richieste.
  const ids = elencaStili().map((s) => s.meta.id);
  assert.ok(ids.includes('blackden-v1'));
  assert.ok(!ids.some((id) => id.startsWith('test-')));

  const idsAll = elencaStili({ includiFixture: true }).map((s) => s.meta.id);
  assert.deepEqual(idsAll.filter((id) => !ids.includes(id)), ['test-alt', 'test-kinetic']);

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

test('CLI stili-preview: 5 frame chiave, parsing argomenti e --override testo/sfondo', () => {
  assert.deepEqual(
    STILL_FRAMES.map((f) => f.frame),
    [15, 45, 75, 115, 155],
  );
  const parsed = parseArgs(['--style=blackden-v1', '--mode=stills', '--out=/tmp/preview', '--override=/tmp/o.json']);
  assert.equal(parsed.style, 'blackden-v1');
  assert.equal(parsed.mode, 'stills');
  assert.equal(parsed.out, '/tmp/preview');
  assert.equal(parsed.override, '/tmp/o.json');

  assert.throws(() => parseArgs(['--mode=stills']), /Manca --style/);
  assert.throws(() => parseArgs(['--style=blackden-v1', '--mode=gif']), /--mode deve essere/);

  // Test caricamento override con immagine locale -> data URI + testi personalizzati
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'override-test-'));
  try {
    const fakePng = path.join(tmp, 'bg.png');
    fs.writeFileSync(fakePng, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const overrideFile = path.join(tmp, 'override.json');
    fs.writeFileSync(
      overrideFile,
      JSON.stringify({
        hook: { text: 'TITOLO CLONE REALE', accentWords: ['REALE'] },
        backgroundImagePath: 'bg.png',
        backgroundBlurPx: 12,
      }),
    );
    const loaded = caricaOverride(overrideFile);
    assert.equal(loaded.timeline.hook.text, 'TITOLO CLONE REALE');
    assert.deepEqual(loaded.timeline.hook.accentWords, ['REALE']);
    assert.equal(loaded.timeline.words.length, DEMO_TIMELINE.words.length);
    assert.match(loaded.backgroundImageDataUrl, /^data:image\/png;base64,/);
    assert.equal(loaded.backgroundBlurPx, 12);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('kinetic-stack e word-pop: schema, parole visibili, accento e card spenta', () => {
  const style = cloneBlackden();
  assert.equal(cardsEnabled(StylePackSchema.parse(style)), true, 'blackden-v1 resta con la card');
  style.subtitles.displayMode = 'kinetic-stack';
  style.subtitles.lineHeight = 0.72;
  style.subtitles.textTransform = 'uppercase';
  style.subtitles.accentColor = '#7FC8FF';
  style.cards.enabled = false;
  const parsed = StylePackSchema.parse(style);
  assert.equal(cardsEnabled(parsed), false);
  assert.equal(resolveSubtitleTextTransform(parsed.subtitles), 'uppercase');
  assert.equal(resolveSubtitleWordColor(parsed.subtitles, { accent: true }, false), '#7FC8FF');
  assert.equal(resolveSubtitleWordColor(parsed.subtitles, {}, false), parsed.subtitles.color);

  style.subtitles.lineHeight = 0.5;
  assert.equal(StylePackSchema.safeParse(style).success, false, 'lineHeight sotto 0.6 rifiutato');

  const line = DEMO_TIMELINE.words.slice(0, 4);
  assert.deepEqual(
    resolveVisibleSubtitleWords(line, 'kinetic-stack', 1.0).map((w) => w.text),
    ['Cambiando', 'solo'],
  );
  assert.deepEqual(
    resolveVisibleSubtitleWords(line, 'word-pop', 1.0).map((w) => w.text),
    ['Cambiando', 'solo'],
  );
  assert.equal(resolveVisibleSubtitleWords(line, 'word-pop', 10).length, 2);
});

test('sottotitoli che scendono sotto y 970: taglio a destra a 920 anche se y è sopra', () => {
  const sz = { uiRightCutY: 970 };
  assert.equal(sottotitoliSottoTaglio({ y: 1280, fontSize: 58, displayMode: 'highlight-line' }, sz), true);
  assert.equal(sottotitoliSottoTaglio({ y: 600, fontSize: 58, displayMode: 'highlight-line' }, sz), false);
  assert.equal(sottotitoliSottoTaglio({ y: 900, fontSize: 200, lineHeight: 0.78, displayMode: 'word-pop' }, sz), true);
  assert.equal(sottotitoliSottoTaglio({ y: 600, fontSize: 58, displayMode: 'kinetic-stack' }, sz), true, 'la pila cresce verso il basso');

  const style = cloneBlackden();
  style.meta.mode = 'clone';
  Object.assign(style.subtitles, { displayMode: 'word-pop', fontSize: 200, lineHeight: 0.78, y: 900, maxWidth: 900 });
  const { style: adattato, modifiche } = adattaAZoneProduzione(StylePackSchema.parse(style));
  const sz2 = adattato.canvas.safeZone;
  assert.ok(adattato.subtitles.maxWidth <= sz2.uiRightCutX - sz2.xMin, `maxWidth ${adattato.subtitles.maxWidth}`);
  assert.ok(modifiche.some((m) => m.startsWith('subtitles.maxWidth')));

  // blackden-v1 non cambia
  assert.deepEqual(adattaAZoneProduzione(StylePackSchema.parse(cloneBlackden())).modifiche, []);
});

// ── blackden-ritmo-v1 (11/12): stile ad alta ritenzione ──
test('blackden-ritmo-v1: valido, nel catalogo, senza titolo né card, zone di produzione rispettate', () => {
  const r = caricaStile('blackden-ritmo-v1');
  assert.ok(elencaStili().some((x) => x.meta.id === 'blackden-ritmo-v1'));
  assert.equal(r.meta.mode, 'produzione');
  assert.equal(hookEnabled(r), false);
  assert.equal(cardsEnabled(r), false);
  assert.equal(r.motion.filmGrainOpacity, 0);
  assert.ok(r.subtitles.maxWidth <= 920 - r.canvas.safeZone.xMin, 'sottotitoli entro i tasti');
  assert.deepEqual(risolviRegole(r).captionFlow, { mode: 'progressive-build', maxWordsPerCue: 3, stackVertical: true, allowModeSwitch: true });
  // blackden-v1 non cambia
  assert.equal(hookEnabled(caricaStile('blackden-v1')), true);
});

test('blackden-ritmo-v1: font montserrat con peso 900 davvero caricabile (catalogo, loader, pacchetto installato)', async (t) => {
  assert.equal(supportsWeight('montserrat', 900, 'normal'), true);
  const ritmo = caricaStile('blackden-ritmo-v1');
  const richieste = collectStyleFontRequests(ritmo);
  const mont = richieste.filter((r) => r.fontId === 'montserrat');
  assert.ok(mont.length && mont.some((r) => r.weights?.includes(900)), 'lo stile chiede montserrat 900');
  // il loader dà al pacchetto @remotion/google-fonts i subset del catalogo: il 900 deve esserci in ognuno (senza rete: solo i metadati)
  const { createRequire } = await import('node:module');
  let info;
  try { info = createRequire(import.meta.url)('@remotion/google-fonts/Montserrat').getInfo(); } catch { t.skip('pacchetto @remotion/google-fonts non installato'); return; }
  assert.ok(info.fonts.normal['900'], 'peso 900 nel pacchetto');
  for (const sub of FONT_CATALOG.montserrat.subsets) assert.ok(info.fonts.normal['900'][sub], `900 nel subset ${sub}`);
  // il caricamento passa davvero da loadFont('normal', { weights: [..'900'..] }) del modulo giusto (loader finto, niente rete)
  const chiamate = [];
  const fam = await loadRemotionFonts([{ fontId: 'montserrat', weights: [900] }], {
    delayRender: () => 1, continueRender: () => {}, cancelRender: (e) => { throw e; },
    loader: async (id) => { chiamate.push(id); return { loadFont: (stile, o) => { chiamate.push([stile, o.weights.join(',')]); return { fontFamily: 'Montserrat', waitUntilDone: async () => {} }; } }; },
  });
  assert.equal(fam.montserrat, 'Montserrat');
  assert.deepEqual(chiamate, ['montserrat', ['normal', '900']]);
});
