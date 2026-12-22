// 📐 Formato 4:3 da girato 16:9 (11/12): ritaglio centrato sul viso, un cropX stabile per clip, canvas 1440×1080, zona `quattroTerzi`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import Z from '../zone.json' with { type: 'json' };
import { adattaRegiaAParametricReel, altezzaCard, caricaStileProduzione, posizionaCard, posizionaModuli } from './stili/adatta-regia.mjs';
import { visoNelTempo } from './viso-zone.mjs';
import { adattaFormato, boxCard, cropX43, dimensioni, eOrizzontale, formatoDalBrief, formatoValido, xNelCrop, zonaDelFormato } from '../stili/formato.ts';
import { origineZoom } from '../src/motion/zoom.ts';
import { composizioneCopertina } from './copertina.mjs';
import { variabili } from './richiesta.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const blackden = () => caricaStileProduzione('blackden-v1').style;
const clip = (i, d, extra = {}) => ({ file: `seg_${i}.mp4`, start: 0, end: d, punch: false, orient: 'h', ...extra });
const punti = (x, a, b, y = 0.42, s = 0.16) => Array.from({ length: Math.round((b - a) * 2) }, (_, i) => [a + i / 2, x, y, s]);

test('formato: «Formato: 4:3» dal brief, 9:16 e 16:9 invariati; dimensioni 1440×1080 (stessa altezza del 16:9)', () => {
  for (const b of ['Formato: 4:3', 'formato:4x3', 'Stile: blackden-v1. Formato: 4/3']) assert.equal(formatoDalBrief(b), '4:3', b);
  assert.equal(formatoDalBrief('Formato: 16:9'), '16:9');
  assert.equal(formatoDalBrief('Formato: orizzontale'), '16:9');
  assert.equal(formatoDalBrief('Stile: blackden-v1'), '9:16');
  assert.equal(formatoValido('4:3'), '4:3');
  assert.equal(formatoValido('boh'), '9:16');
  assert.deepEqual(dimensioni('4:3'), { width: 1440, height: 1080 });
  assert.deepEqual(dimensioni('16:9'), { width: 1920, height: 1080 });
  assert.deepEqual(dimensioni('9:16'), { width: 1080, height: 1920 });
  assert.equal(dimensioni('4:3').height, dimensioni('16:9').height);
  assert.deepEqual([eOrizzontale('9:16'), eOrizzontale('16:9'), eOrizzontale('4:3')], [false, true, true]);
});

test('cropX43: viso al centro del 4:3, ritaglio sempre dentro il fotogramma (mai bande nere)', () => {
  const c = cropX43(0.5);
  assert.deepEqual(c, { vis: 0.75, x0: 0.125, pos: 0.5 });
  // viso a destra: il ritaglio si ferma al bordo (x0 + 0,75 = 1), il viso non è più al centro ma resta dentro
  assert.deepEqual(cropX43(0.9), { vis: 0.75, x0: 0.25, pos: 1 });
  assert.deepEqual(cropX43(0.05), { vis: 0.75, x0: 0, pos: 0 });
  for (let cx = -0.5; cx <= 1.5; cx += 0.07) {
    const k = cropX43(cx);
    assert.ok(k.x0 >= 0 && k.x0 + k.vis <= 1 + 1e-9, `cx ${cx}`);
    assert.ok(k.pos >= 0 && k.pos <= 1);
  }
  // un viso a 0,6: centrato dopo il ritaglio
  assert.ok(Math.abs(xNelCrop(0.6, cropX43(0.6)) - 0.5) < 1e-3);
  // x non finita → centro; sorgente già 4:3 o più stretta → niente da ritagliare
  assert.equal(cropX43(Number.NaN).pos, 0.5);
  assert.deepEqual(cropX43(0.2, 4 / 3), { vis: 1, x0: 0, pos: 0.5 });
  // `object-position` = x0 / (1 − vis): la stessa x0 in pixel per un 1920 → 1440
  const k = cropX43(0.8);
  assert.equal(Math.round(k.pos * (1920 - 1440)), Math.round(k.x0 * 1920));
});

test('zone.json: profilo quattroTerzi 1440×1080, dentro il fotogramma e non più largo del 16:9', () => {
  const q = Z.quattroTerzi;
  assert.deepEqual([q.w, q.h], [1440, 1080]);
  assert.ok(q.sicura.x0 > 0 && q.sicura.x1 < q.w && q.sicura.y0 > 0 && q.sicura.y1 < q.h);
  assert.equal(q.sicura.y0, Z.orizzontale.sicura.y0, 'stesse barre in alto e in basso del 16:9');
  assert.equal(q.sicura.y1, Z.orizzontale.sicura.y1);
  assert.equal(zonaDelFormato(Z, '4:3'), Z.quattroTerzi);
  assert.equal(zonaDelFormato(Z, '16:9'), Z.orizzontale);
  // i numeri stanno solo in zone.json: il codice non li copia
  for (const f of ['stili/formato.ts', 'scripts/stili/adatta-regia.mjs', 'src/stili/ParametricReelComposition.tsx']) {
    assert.ok(!/\b1368\b|\b1440\b/.test(fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{ width: 1440, height: 1080 \}/, '')), `${f}: zona copiata`);
  }
});

test('4:3: titolo, sottotitoli e card dello stile dentro la zona quattroTerzi; 9:16 uguale a prima', () => {
  const s = blackden();
  assert.equal(adattaFormato(s, '9:16', Z.quattroTerzi), s);
  const o = adattaFormato(s, '4:3', Z.quattroTerzi);
  const z = Z.quattroTerzi.sicura;
  assert.equal(o.canvas.width, 1440);
  assert.equal(o.canvas.height, 1080);
  assert.ok(o.hookTitle.x >= z.x0 && o.hookTitle.x + o.hookTitle.maxWidth <= z.x1 && o.hookTitle.y >= z.y0);
  const altoSub = 2 * o.subtitles.fontSize * (o.subtitles.lineHeight ?? 1.12);
  assert.ok(o.subtitles.x == null || o.subtitles.x >= z.x0);
  assert.ok(o.subtitles.maxWidth <= z.x1 - z.x0);
  assert.ok(o.subtitles.y >= z.y0 && o.subtitles.y + altoSub <= z.y1);
  const c = boxCard(o, '4:3');
  assert.ok(c.left >= z.x0 && c.left + c.width <= z.x1);
  assert.deepEqual(boxCard(s, '9:16'), { left: 80, top: 460, width: 820 });
  assert.equal(boxCard(adattaFormato(s, '16:9', Z.orizzontale), '16:9').width, 760, '16:9 invariato');
});

test('4:3: un cropX per clip (mediana, niente tremolii), clamp ai bordi, fuoco nel canvas ritagliato', () => {
  const stile = blackden();
  // 3 clip: viso a destra (con un valore sporco), viso a sinistra, viso al centro
  const clips = [clip(0, 4), clip(1, 5), clip(2, 3)];
  const viso = [...punti(0.8, 0.5, 3.5), [2, 0.2, 0.42, 0.16], ...punti(0.2, 4.5, 8.5), ...punti(0.5, 9.5, 11.5)];
  const r = adattaRegiaAParametricReel({ piano: { fps: 30, clips, parole: [], viso }, style: stile, formato: '4:3' });
  const c = r.props.clips;
  assert.equal(r.props.formato, '4:3');
  assert.deepEqual(c.map((k) => k.cropX), [1, 0, 0.5], 'a destra → al bordo destro, a sinistra → al bordo sinistro, centro → centro');
  assert.ok(c.every((k) => k.crop43 === undefined), 'niente campi d\'appoggio nei props');
  assert.deepEqual(r.cropAvvisi, [], 'tutte le clip hanno un viso');
  // fuoco = occhi nel 4:3 ritagliato (frazioni del canvas), non della clip: 0,8 → (0,8 − 0,25)/0,75
  assert.ok(Math.abs(c[0].fuoco[0] - 0.733) < 0.002);
  assert.ok(Math.abs(c[1].fuoco[0] - 0.267) < 0.002);
  assert.equal(c[2].fuoco[0], 0.5);
  assert.match(origineZoom(c[0]), /^73\.3%/);
});

test('4:3: clip senza viso rilevato → ritaglio al 50% e avviso esplicito (mai in silenzio); B-roll e verticali non si ritagliano', () => {
  const stile = blackden();
  const clips = [clip(0, 4), clip(1, 3, { broll: true }), clip(2, 3, { orient: 'v' }), clip(3, 3)];
  const viso = punti(0.55, 0.5, 3.5); // solo la prima
  const r = adattaRegiaAParametricReel({ piano: { fps: 30, clips, parole: [], viso }, style: stile, formato: '4:3' });
  assert.deepEqual(r.props.clips.map((k) => k.cropX), [0.7, undefined, undefined, 0.5]);
  assert.deepEqual(r.cropAvvisi, ['clip 4: nessun viso rilevato, ritaglio 4:3 al centro (50%)']);
  assert.equal(r.props.clips[3].fuoco, undefined, 'senza viso lo zoom resta sul punto di base');
  // nessuna misura per nessuna clip: tutte al centro, tutte dichiarate
  const nessuno = adattaRegiaAParametricReel({ piano: { fps: 30, clips: [clip(0, 3), clip(1, 3)], parole: [] }, style: stile, formato: '4:3' });
  assert.deepEqual(nessuno.props.clips.map((k) => k.cropX), [0.5, 0.5]);
  assert.equal(nessuno.cropAvvisi.length, 2);
});

test('9:16 e 16:9: nessun ritaglio, nessun cropX, nessun avviso (zero regressioni)', () => {
  const stile = blackden();
  const viso = punti(0.7, 0.5, 3.5);
  for (const formato of ['9:16', '16:9']) {
    const orient = formato === '16:9' ? 'h' : 'v';
    const r = adattaRegiaAParametricReel({ piano: { fps: 30, clips: [clip(0, 4, { orient })], parole: [], viso }, style: stile, formato });
    assert.equal(r.props.clips[0].cropX, undefined, formato);
    assert.deepEqual(r.cropAvvisi, [], formato);
    assert.equal(r.props.formato, formato);
    assert.deepEqual(r.props.clips[0].fuoco, [0.7, 0.404], `${formato}: fuoco = occhi della clip così com'è`);
  }
});

test('4:3: card e moduli non finiscono sul viso (visto nel canvas ritagliato), dentro la zona e sopra i sottotitoli', () => {
  const stile = blackden();
  const st = adattaFormato(stile, '4:3', Z.quattroTerzi);
  const { width } = boxCard(st, '4:3');
  const zz = Z.quattroTerzi;
  let tenute = 0;
  const card = (at) => ({ startSec: at, endSec: at + 2.5, kicker: 'Prova', metric: '250', title: 'rimedi nel libro', body: '' });
  for (const cx of [0.2, 0.5, 0.8]) {
    const viso = punti(cx, 0, 6, 0.42, 0.16);
    // il viso che vedono card e moduli è quello del canvas ritagliato
    const r = adattaRegiaAParametricReel({ piano: { fps: 30, clips: [clip(0, 6)], parole: [], viso }, style: stile, formato: '4:3' });
    const k = cropX43(cx);
    const vc = viso.map(([t, x, y, s]) => [t, xNelCrop(x, k), y, s]);
    const { cards } = posizionaCard([card(1)], vc, '4:3', stile);
    const b = visoNelTempo(vc.map(([t, x, y, s]) => ({ t, x, y, s })), 0, 6, zz.w, zz.h);
    for (const c of cards) {
      tenute++;
      const h = altezzaCard(c, width, st);
      const box = { x0: c.left, x1: c.left + width, y0: c.top, y1: c.top + h };
      assert.ok(!(box.x0 < b.dx && box.x1 > b.sx && box.y0 < b.basso && box.y1 > b.alto), `cx ${cx}: card sul viso`);
      assert.ok(box.x0 >= zz.sicura.x0 && box.x1 <= zz.sicura.x1 && box.y0 >= zz.sicura.y0 && box.y1 <= st.subtitles.y - 40);
    }
    assert.ok(r.props.cards.every((c) => c.left + width <= zz.sicura.x1));
  }
  assert.ok(tenute >= 2, 'la guardia deve provare dei casi veri');
  // un modulo piccolo (callout) accanto alla testa: dentro la zona 4:3
  const m = { tipo: 'callout', startSec: 1, endSec: 3, testo: 'x' };
  const out = posizionaModuli([m], punti(0.5, 0, 6).map(([t, x, y, s]) => [t, x, y, s]), '4:3');
  for (const o of out.moduli) assert.ok(o.x >= zz.sicura.x0 && o.x <= zz.sicura.x1 && o.y >= zz.sicura.y0 && o.y <= zz.sicura.y1);
});

test('workflow: regista.yml accetta formato_uscita (vuoto di base) e lo porta nel brief di tutte le macchine', () => {
  const y = fs.readFileSync(path.join(ROOT, '.github/workflows/regista.yml'), 'utf8');
  assert.match(y, /formato_uscita:\n\s+description:[^\n]*\n\s+required: false\n\s+default: ''/);
  // 22/12: il brief non passa più da env (log pubblico): lo prepara scripts/richiesta.mjs, su tutte e tre le macchine
  assert.equal((y.match(/run: node scripts\/richiesta\.mjs leggi/g) || []).length, 3, 'monta, render e pezzi');
  assert.equal((y.match(/\. "\$RUNNER_TEMP\/richiesta\.env"\n(?:.*\n){1,4}? +bash scripts\/muto\.sh node scripts\/regista\.mjs/g) || []).length, 3, 'caricato prima di regista.mjs');
  assert.equal(variabili({ brief: 'Stile: Kal', formato_uscita: '4:3' }).BRIEF_EXTRA, 'Stile: Kal. Formato: 4:3');
  assert.equal(variabili({ brief: 'Stile: Kal', formato_uscita: '' }).BRIEF_EXTRA, 'Stile: Kal');
  // i valori GitHub hanno un massimo di 25 input per workflow_dispatch
  const inputs = y.slice(y.indexOf('inputs:'), y.indexOf('\nenv:') > 0 ? y.indexOf('\nenv:') : undefined).match(/^ {6}[a-z_]+:$/gm) || [];
  assert.ok(inputs.length <= 25, `${inputs.length} input`);
});

test('4:3 e 16:9: la copertina automatica esce comunque 9:16; 16:9 solo per Kal Orizzontale (YouTube)', () => {
  for (const f of ['9:16', '16:9', '4:3']) assert.equal(composizioneCopertina('ParametricReel'), 'Copertina', f);
  assert.equal(composizioneCopertina('KalOrizzontale'), 'CopertinaOrizzontale');
});
