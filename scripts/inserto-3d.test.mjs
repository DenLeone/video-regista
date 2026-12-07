// 🖼️ inserti 3D (Denis 7/12, Gita): foto e screenshot a tutto schermo in three.js, mai su nero piatto, zero rotazioni,
// screenshot fitti allargati e tagliati in alto, riserva 2D se la scena non riesce
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { argomentiImmagini, corseImmagini, eTesto, FONDO, FONDO_ORIZZ, inserti3D, MARGINE, misureScheda, scenaInserto, STRISCIA, ZOOM_TESTO, zoomTesto } from './inserto-3d.mjs';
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
  assert.doesNotMatch(c, /\br[xyz]\s*:|rotation|M3\.anim|M3\.oscilla/, 'niente rotazioni né oscillazioni');
  assert.doesNotMatch(c, /\d\.\d\.0/, 'numeri GLSL validi');
});

test('pagina di testo: immagine ingrandita (tetto 105–108%), parte dall\'alto e scende piano; senza zoom niente pan', () => {
  assert.ok(ZOOM_TESTO >= 1.05 && ZOOM_TESTO <= 1.08);
  const c = scenaInserto(misureScheda(1.32), { zoom: ZOOM_TESTO, dur: 4 });
  const rep = +c.match(/map\.repeat\.set\(([\d.]+)/)[1];
  assert.ok(Math.abs(rep - 1 / ZOOM_TESTO) < 1e-3, `repeat ${rep}`);
  const [, a, b] = c.match(/M3\.anim\(pan, \[\{ t: [\d.]+, y: ([\d.]+) \}, \{ t: [\d.]+, y: ([\d.]+)/).map(Number);
  assert.ok(Math.abs(a - (1 - 1 / ZOOM_TESTO)) < 1e-3, 'parte dall\'alto (texture: y in su)');
  assert.ok(b < a && b >= 0, 'scende senza uscire dall\'immagine');
  assert.doesNotMatch(c, /\br[xyz]\s*:|rotation\b|M3\.oscilla/, 'zero rotazioni');
  assert.doesNotMatch(scenaInserto(misureScheda(1.32)), /repeat|pan/);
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

test('fondo orizzontale: più chiaro (luce ~50%, un filo di saturazione), anche con una foto 16:9 scura mai quasi nero', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  assert.ok(FONDO_ORIZZ.luce >= 0.45 && FONDO_ORIZZ.luce <= 0.5 && FONDO_ORIZZ.saturazione > 1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ins3d-o-'));
  const src = path.join(dir, 'scura.png');
  // foto 16:9 scura (luma media ~100, come un dipinto): col fondo vecchio diventava quasi nero (misurato 7/12: 17)
  spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720', '-vf', 'eq=brightness=-0.18', '-frames:v', '1', src]);
  const media = (F) => {
    const fondo = path.join(dir, `f${F.luce}.jpg`);
    for (const a of argomentiImmagini(src, path.join(dir, 's.jpg'), fondo, null, F)) assert.equal(spawnSync('ffmpeg', a).status, 0);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-i', fondo, '-vf', 'format=gray,scale=108:192', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 });
    return [...r.stdout].reduce((s, v) => s + v, 0) / r.stdout.length;
  };
  const vecchio = media(FONDO), nuovo = media(FONDO_ORIZZ);
  assert.ok(nuovo > vecchio * 1.4, `più chiaro: ${nuovo.toFixed(1)} contro ${vecchio.toFixed(1)}`);
  assert.ok(nuovo > 25 && nuovo < 140, `leggibile, non nero né bianco: ${nuovo.toFixed(1)}`);
});

test('pagina di testo riconosciuta dai pixel: righe scure su fondo chiaro sì; foto a colori o prodotto su bianco no', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ins3d-t-'));
  const fai = (nome, args) => { const f = path.join(dir, nome); spawnSync('ffmpeg', ['-y', '-v', 'error', ...args, '-frames:v', '1', f]); return f; };
  // «testo»: righe di «parole» a tratti sottili (aste e traversi, come le lettere) su pagina quasi bianca
  const pagina = fai('pagina.png', ['-f', 'lavfi', '-i', "color=0xF8F8F8:s=1030x780,format=gray,geq=lum='if(between(mod(Y,72),24,60)*lt(mod(X,135),100)*between(X,40,990)*(lt(mod(X,10),3)+lt(mod(Y,12),3)),30,248)'"]);
  const foto = fai('foto.png', ['-f', 'lavfi', '-i', 'testsrc2=s=1280x720']);
  const prodotto = fai('prodotto.png', ['-f', 'lavfi', '-i', 'color=white:s=1000x750', '-vf', 'drawbox=x=300:y=200:w=400:h=350:color=gray:t=fill']);
  assert.equal(eTesto(pagina), true);
  assert.equal(eTesto(foto), false);
  assert.equal(eTesto(prodotto), false);
  assert.equal(eTesto(path.join(dir, 'non-c-e.png')), false, 'file illeggibile: no');
});

test('zoom della pagina di testo: righe sempre intere con un filo di margine, mai oltre il tetto; foto e testo fino al bordo senza zoom', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ins3d-z-'));
  const fai = (nome, args) => { const f = path.join(dir, nome); spawnSync('ffmpeg', ['-y', '-v', 'error', ...args, '-frames:v', '1', f]); return f; };
  const pagina = (nome, da, a) => fai(nome, ['-f', 'lavfi', '-i', `color=0xF8F8F8:s=1030x780,format=gray,geq=lum='if(between(mod(Y\\,72)\\,24\\,60)*lt(mod(X-${da}\\,135)\\,100)*between(X\\,${da}\\,${a})*(lt(mod(X\\,10)\\,3)+lt(mod(Y\\,12)\\,3))\\,30\\,248)'`]);
  for (const [da, a] of [[40, 990], [70, 960], [140, 890]]) {
    const f = pagina(`p${da}.jpg`, da, a);
    assert.equal(eTesto(f), true, `pagina ${da}–${a}`);
    const z = zoomTesto(f);
    const tagliato = (1 - 1 / z) / 2 * 1030;    // px tagliati per lato
    assert.ok(z > 1 && z <= ZOOM_TESTO, `zoom ${z}`);
    assert.ok(tagliato <= da - MARGINE * 1030 + 6 && tagliato <= 1030 - a - MARGINE * 1030 + 6, `pagina ${da}–${a}: taglia ${tagliato.toFixed(0)} px, testo da ${da}`);
  }
  assert.equal(zoomTesto(pagina('piena.jpg', 4, 1026)), 1, 'testo fino al bordo: niente zoom');
  assert.equal(zoomTesto(fai('foto.png', ['-f', 'lavfi', '-i', 'testsrc2=s=1280x720'])), 1);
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
