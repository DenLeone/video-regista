// 🖼️ inserti 3D (Denis 7/12, Gita): foto e screenshot a tutto schermo in three.js, mai su nero piatto, zero rotazioni,
// screenshot fitti allargati e tagliati in alto, riserva 2D se la scena non riesce
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { argomentiImmagini, CHIARA, corseImmagini, inserti3D, luminanza, misureScheda, scenaInserto, STRISCIA, VIVO } from './inserto-3d.mjs';
import Z from '../zone.json' with { type: 'json' };

test('scheda: screenshot verticale a tutta larghezza (960) e tagliato in alto; foto orizzontale intera nella striscia', () => {
  const v = misureScheda(900 / 1300);
  assert.equal(v.w, 960);
  assert.equal(v.h, STRISCIA.a - STRISCIA.da);
  assert.ok(v.ritaglio > 0 && v.ritaglio < 1300 / 900, 'si tiene solo la parte alta');
  const o = misureScheda(1.84);
  assert.equal(o.w, 960);
  assert.equal(o.ritaglio, null);
  for (const ar of [0.4, 0.74, 1, 1.32, 1.84, 3]) {
    const m = misureScheda(ar);
    const left = (1080 - m.w) / 2, top = (STRISCIA.da + STRISCIA.a - m.h) / 2;
    assert.ok(left >= Z.sicura.x0 && left + m.w <= Z.sicura.x1, `ar ${ar}: margini laterali`);
    assert.ok(top >= Z.sicura.y0 && top + m.h <= STRISCIA.a, `ar ${ar}: sopra la riga dei sottotitoli`);
  }
});

test('scena: M3.pushIn, ombra morbida, colori veri, zero rotazioni, fondo mai nero pieno', () => {
  const c = scenaInserto(misureScheda(0.74));
  assert.match(c, /M3\.pushIn\(scheda, 0/);
  assert.match(c, /NoToneMapping/);
  assert.match(c, /ombra/);
  assert.match(c, /url\(assets\/fondo\.jpg\)/);
  assert.doesNotMatch(c, /\br[xyz]\s*:|rotation|M3\.oscilla/, 'niente rotazioni né oscillazioni');
  assert.doesNotMatch(c, /\d\.\d\.0/, 'numeri GLSL validi');
});

const conFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
test('fondo: la stessa immagine sfocata e scurita, con vignettatura (ffmpeg vero)', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ins3d-'));
  const src = path.join(dir, 'foto.png');
  spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=900x1300', '-frames:v', '1', src]);
  const scheda = path.join(dir, 'scheda.jpg'), fondo = path.join(dir, 'fondo.jpg');
  const m = misureScheda(900 / 1300);
  for (const a of argomentiImmagini(src, scheda, fondo, m.ritaglio)) assert.equal(spawnSync('ffmpeg', a).status, 0);
  const luma = (file, vf = '') => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `${vf}format=gray,scale=108:192`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 });
    return [...r.stdout];
  };
  const y = luma(fondo);
  const media = y.reduce((s, v) => s + v, 0) / y.length;
  assert.ok(media > 6 && media < 90, `scuro ma non nero: ${media.toFixed(1)}`);
  assert.ok(Math.max(...y) - Math.min(...y) > 10, 'non è un colore pieno');
  const centro = y[96 * 108 + 54], angolo = y[2 * 108 + 2];
  assert.ok(centro > angolo, 'vignettatura: gli angoli più scuri');
  const dims = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', scheda], { encoding: 'utf8' }).stdout.trim().split(',').map(Number);
  assert.ok(Math.abs(dims[1] / dims[0] - m.h / m.w) < 0.02, `scheda tagliata come la scheda: ${dims}`);
});

test('corse: clip di fila con la stessa immagine = una scena; solo immagini, niente B-roll', () => {
  const clips = [
    { start: 0, end: 2, inserto: { file: 'a.jpg', tipo: 'immagine', ar: 0.7 } },
    { start: 5, end: 6, inserto: { file: 'a.jpg', tipo: 'immagine', ar: 0.7 } },
    { start: 0, end: 1, inserto: { file: 'v.mp4', tipo: 'video' } },
    { start: 0, end: 1, broll: true, inserto: { file: 'b.jpg', tipo: 'immagine' } },
    { start: 0, end: 3, inserto: { file: 'b.jpg', tipo: 'immagine', ar: 1.5 } },
  ];
  assert.deepEqual(corseImmagini(clips).map((c) => [c.file, c.da, c.dur, c.clip]), [['a.jpg', 0, 3, [0, 1]], ['b.jpg', 5, 3, [4]]]);
  assert.deepEqual(corseImmagini(clips, new Set([4])).map((c) => c.file), ['b.jpg'], 'solo le clip di questa macchina');
});

test('scena non riuscita: resta la riserva 2D (niente scena3d), mai un errore', { skip: !conFfmpeg && 'senza ffmpeg' }, async () => {
  const media = fs.mkdtempSync(path.join(os.tmpdir(), 'ins3d-m-'));
  spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=400x600', '-frames:v', '1', path.join(media, 'a.jpg')]);
  const piano = { clips: [{ start: 0, end: 2, inserto: { file: 'a.jpg', tipo: 'immagine', ar: 0.67 } }] };
  const log = [];
  const run = (c, a) => { const r = spawnSync(c, a); if (r.status) throw new Error('ffmpeg'); };
  const fatte = await inserti3D(piano, { media, renderScena: async () => { throw new Error('Chrome non trovato'); }, run, log: (x) => log.push(x) });
  assert.equal(fatte, 0);
  assert.equal(piano.clips[0].inserto.scena3d, undefined);
  assert.ok(log.some((x) => /scheda 2D/.test(x)));
  assert.ok(!fs.readdirSync(media).some((f) => f.startsWith('ins3d_')), 'nessun file a metà');
});

test('riserva 2D in src/comune.tsx: a tutto schermo mai nero piatto, nessuna rotazione, stacco netto', () => {
  const src = fs.readFileSync(new URL('../src/comune.tsx', import.meta.url), 'utf8');
  const scheda = src.slice(src.indexOf('const SchedaView'), src.indexOf('// 🃏 Rifinitura delle schede'));
  const pieno = scheda.slice(scheda.indexOf('if (!posto &&'));
  assert.doesNotMatch(pieno, /#0A0A0A|backgroundColor: '#000'/, 'niente fondo nero pieno');
  assert.match(pieno, /scena3d/);
  assert.match(pieno, /<FondoInserto/);
  assert.doesNotMatch(pieno.slice(0, pieno.indexOf('// fondo degli inserti')), /rotate\(/, 'zero rotazioni fuori da Ultra (laterale)');
  assert.match(src, /blur\(40px\) brightness\(0\.38\)/, 'fondo: la stessa immagine sfocata e scurita');
});

test('foto orizzontali (Denis 7/12): scheda grande (≥ 88% della larghezza), mai piccola nel vuoto', () => {
  for (const ar of [1.32, 1.5, 1.84, 2.4]) {
    const m = misureScheda(ar);
    assert.ok(m.w / 1080 >= 0.88, `ar ${ar}: ${(m.w / 1080 * 100).toFixed(1)}%`);
    assert.ok((1080 - m.w) / 2 >= Z.sicura.x0, 'dentro i margini di 60 px');
  }
});

test('movimento continuo per tutta la durata (Ken Burns morbido) e card chiare spente un po\'', () => {
  const c = scenaInserto({ ...misureScheda(1.84), dur: 5 });
  assert.match(c, new RegExp(`M3\\.anim\\(scheda, \\[\\{ t: 0\\.45, s: 1 \\}, \\{ t: 5, s: ${VIVO.scheda}, ease: 'linear' \\}\\]\\)`));
  assert.match(c, /fondo\.style\.transform = 'scale\('/, 'anche il fondo si muove');
  assert.ok(VIVO.scheda > 1.03 && VIVO.scheda <= 1.06);
  assert.match(c, /emissiveIntensity: 1 /);
  assert.match(scenaInserto({ ...misureScheda(0.74), dur: 5, chiara: true }), new RegExp(`emissiveIntensity: ${CHIARA.luce} `));
});

test('luminanza: una schermata bianca è «chiara», una foto scura no (ffmpeg vero)', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ins3d-l-'));
  const bianca = path.join(dir, 'b.png'), scura = path.join(dir, 's.png');
  spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0xf4f4f4:s=400x600', '-frames:v', '1', bianca]);
  spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x303030:s=400x600', '-frames:v', '1', scura]);
  assert.ok(luminanza(bianca) >= CHIARA.soglia);
  assert.ok(luminanza(scura) < CHIARA.soglia);
});
