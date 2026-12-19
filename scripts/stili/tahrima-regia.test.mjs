// blackden-tahrima-v1 in adatta-regia: i blocchi con i beat arrivano nei props solo con displayMode «tahrima»; la #84 e gli altri stili non cambiano.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { adattaRegiaAParametricReel, caricaStileProduzione, contestoTahrima, eStileGerarchia, eStileTahrima } from './adatta-regia.mjs';

const testo = 'faccio sempre lo stesso errore con il biadesivo sul muro così che poi si stacca tutto quando lo tolgo davvero';
const parole = testo.split(' ').map((w, i) => ({ w, at: 0.3 + i * 0.4, dur: 0.3 }));
const piano = () => ({
  clips: [
    { file: 'a.mp4', start: 0, end: 6, ritaglio: { file: 'rit_000.webm', da: 0, dur: 6 } },
    { file: 'br1.mp4', start: 2, end: 5, broll: true },
    { file: 'b.mp4', start: 0, end: 4, ritaglio: { file: 'rit_002.webm', da: 0, dur: 4 } },
    { file: 'br2.mp4', start: 1, end: 3, broll: true },
  ],
  parole,
  viso: [0, 1, 2, 3, 4, 5, 6, 8, 10].map((t) => [t, 0.5, 0.33, 0.14]),
});

test('tahrima: props con blocchi, ritagli e B-roll per lo split; la gerarchia e gli altri stili non hanno la chiave', () => {
  const { style } = caricaStileProduzione('blackden-tahrima-v1');
  assert.equal(eStileTahrima(style), true);
  assert.equal(eStileGerarchia(style), false);
  const out = adattaRegiaAParametricReel({ piano: piano(), style }).props;
  assert.ok(out.tahrima?.blocchi?.length >= 3);
  assert.equal('gerarchia' in out, false);
  assert.deepEqual(out.tahrima.ritagli.map((r) => r.file), ['rit_000.webm', 'rit_002.webm']);
  assert.equal(out.tahrima.blocchi[0].beat, 'talking_head');
  assert.ok(out.tahrima.blocchi.every((b) => b.accento === '#FF6A13'));
  const g = adattaRegiaAParametricReel({ piano: piano(), style: caricaStileProduzione('blackden-gerarchia-v1').style }).props;
  assert.equal('tahrima' in g, false);
  assert.ok(g.gerarchia?.blocchi?.length >= 1, 'la #84 produce i suoi blocchi come prima');
  const v1 = adattaRegiaAParametricReel({ piano: piano(), style: caricaStileProduzione('blackden-v1').style }).props;
  assert.equal('tahrima' in v1, false);
  assert.equal('gerarchia' in v1, false);
});

test('contestoTahrima: B-roll distinti in ordine, override a mano del piano, accento da piano o stile', () => {
  const { style } = caricaStileProduzione('blackden-tahrima-v1');
  const p = { ...piano(), tahrimaBeat: { 2: 'split_scene+flash' }, tahrimaAccento: '#FF6A13' };
  p.clips.push({ file: 'br1.mp4', start: 0, end: 1, broll: true });
  const { ctx } = contestoTahrima(p, style);
  assert.deepEqual(ctx.broll.map((b) => b.file), ['br1.mp4', 'br2.mp4']);
  assert.deepEqual(ctx.forzati, { 2: 'split_scene+flash' });
  assert.equal(ctx.accento, '#FF6A13');
  assert.equal(contestoTahrima(piano(), style).ctx.accento, '#FF6A13');
  assert.equal(contestoTahrima({ ...piano(), tahrimaAccento: 'rosso' }, style).ctx.accento, '#FF6A13', 'un colore non valido si ignora');
});

test('regista.mjs: tahrima usa le stesse fasi della gerarchia (viso, AI, ritagli solo nei blocchi che li usano) e scrive tahrima.json', () => {
  const src = fs.readFileSync(new URL('../regista.mjs', import.meta.url), 'utf8');
  assert.match(src, /async function preparaGerarchia\(piano, solo = null, analisi = null\) \{\n  if \(await tahrimaAttiva\(\)\) return preparaTahrima\(piano, solo, analisi\);/);
  assert.match(src, /async function gerarchiaJsonDopoRitagli\(piano\) \{\n  if \(await tahrimaAttiva\(\)\) return tahrimaJsonDopoRitagli\(piano\);/);
  assert.match(src, /else if \(await tahrimaAttiva\(\)\) \{ const f = await finestreDellaTahrima\(piano\); finestreGerarchia = f\.tutte; finestreSplit = f\.split; contornoArg = f\.contorno; \}/);
  assert.match(src, /!\(await tahrimaAttiva\(\)\) && process\.env\.AZIONE !== 'kit'/, 'mai a pezzi: viso e maschera valgono per blocchi interi');
  assert.match(src, /'tahrima\.json'/);
  assert.match(src, /riassuntoTahrima\(blocchi, report,/);
  // il ramo della gerarchia (#84) resta com'era: stessa guardia di formato e di stile
  assert.match(src, /async function gerarchiaAttiva\(\) \{\n  if \(stileCorrente !== 'ParametricReel' \|\| !stileParametrico \|\| formatoGiro\(\) !== '9:16'\) return false;/);
});

test('tahrima: il ritaglio con il contorno arriva ai props come fileContorno solo se esiste; senza, i ritagli sono quelli di sempre', () => {
  const { style } = caricaStileProduzione('blackden-tahrima-v1');
  const senza = adattaRegiaAParametricReel({ piano: piano(), style }).props;
  assert.ok(senza.tahrima.ritagli.every((r) => !('fileContorno' in r)));
  const p = piano();
  p.clips[0].ritaglio.contorno = 'rit_000.c.webm';
  const con = adattaRegiaAParametricReel({ piano: p, style }).props;
  assert.equal(con.tahrima.ritagli[0].file, 'rit_000.webm');
  assert.equal(con.tahrima.ritagli[0].fileContorno, 'rit_000.c.webm');
  assert.ok(!('fileContorno' in con.tahrima.ritagli[1]));
  // la #84 non cambia: i suoi ritagli sono {file, fromSec, toSec} come prima
  const g = adattaRegiaAParametricReel({ piano: piano(), style: caricaStileProduzione('blackden-gerarchia-v1').style }).props;
  assert.ok(g.gerarchia.ritagli.every((r) => Object.keys(r).sort().join() === 'file,fromSec,toSec'));
  // la composizione usa il file col contorno solo per lo split_scene
  const comp = fs.readFileSync(new URL('../../src/stili/ParametricReelComposition.tsx', import.meta.url), 'utf8');
  assert.match(comp, /src=\{b\.beat === 'split_scene' && p\.r\.fileContorno \? p\.r\.fileContorno : p\.r\.file\}/);
});
