import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cameraDellaLut, compatibile, controllaLut, giudica, pelle, pelleNaturale, SOGLIE, statistiche, trovaVolti } from './lut-check.mjs';

test('Color Gate: una LUT di una camera va solo su quella camera e mai su clip HDR', () => {
  assert.equal(cameraDellaLut('Sony_ZV_E10_II_Cinema_Warm.cube'), 'sony');
  assert.equal(cameraDellaLut('SCinetone_soft.cube'), 'sony');
  assert.equal(cameraDellaLut('S-Log3 to 709.cube'), 'sony');
  assert.equal(cameraDellaLut('Insta360 I-Log warm.cube'), 'insta');
  assert.equal(cameraDellaLut('iPhone Apple Log.cube'), 'iphone');
  assert.equal(cameraDellaLut('lut-cinematico.cube'), null);
  assert.equal(cameraDellaLut('Kodak_2383.cube'), null);
  const sony = { dispositivo: 'sony', nomeDispositivo: 'Sony', colore: { trc: 'bt709', primaries: 'bt709' } };
  const iphoneHlg = { dispositivo: 'iphone', nomeDispositivo: 'iPhone', colore: { trc: 'arib-std-b67', primaries: 'bt2020' } };
  const sonyHlg = { ...sony, colore: { trc: 'arib-std-b67', primaries: 'bt2020' } };
  const insta = { dispositivo: 'insta', nomeDispositivo: 'Insta360', colore: { trc: 'bt709' } };
  assert.deepEqual(compatibile('Sony_ZV_E10_II_Cinema_Warm.cube', sony), { ok: true });
  assert.deepEqual(compatibile('Sony_ZV_E10_II_Cinema_Warm.cube', insta), { ok: false, motivo: 'LUT Sony su clip Insta360' });
  assert.deepEqual(compatibile('Sony_ZV_E10_II_Cinema_Warm.cube', iphoneHlg), { ok: false, motivo: 'LUT Sony su clip HDR (arib-std-b67)' });
  assert.equal(compatibile('SCinetone.cube', sonyHlg).ok, false);
  assert.equal(compatibile('SCinetone.cube', { dispositivo: 'stock', nomeDispositivo: 'libreria' }).ok, false);
  // le LUT generiche vanno su tutto (l'HDR è già convertito in SDR prima del film look)
  assert.deepEqual(compatibile('lut-cinematico.cube', iphoneHlg), { ok: true });
});

const st = (o = {}) => ({ bruciati: 2, schiacciati: 3, sat: 20, u: 120, v: 136, ...o });
const c = (dopo, prima = {}, pel = null) => ({ prima: st(prima), dopo: st(dopo), pelle: pel });
const sana = { tinta: 128, croma: 0.21 };

test('Color Gate: soglie su alte luci, neri, saturazione, dominante e incarnato', () => {
  assert.deepEqual(giudica([c({}), c({ bruciati: 10 }), c({ sat: 26 })]), []);
  assert.deepEqual(giudica([c({}), c({ schiacciati: 21 })]), ['neri schiacciati +18%']);
  assert.deepEqual(giudica([c({ bruciati: 16 })]), ['alte luci bruciate +14%']);
  // oltre il 20% del fotogramma conta solo se è cresciuto: una scena già buia non boccia la LUT
  assert.deepEqual(giudica([c({ schiacciati: 24 }, { schiacciati: 15 })]), ['neri schiacciati al 24% del fotogramma']);
  assert.deepEqual(giudica([c({ schiacciati: 25 }, { schiacciati: 24 })]), []);
  assert.deepEqual(giudica([c({ sat: 40 })]), ['saturazione +100%']);
  assert.deepEqual(giudica([c({ sat: 29 })]), []);                                    // +45%: dentro
  assert.deepEqual(giudica([c({ sat: 12 }, { sat: 6 })]), []);                         // ×2 ma solo +6 livelli
  assert.deepEqual(giudica([c({ u: 112, v: 128 })]), ['dominante verde (Cb -8, Cr -8)']);
  assert.deepEqual(giudica([c({ u: 131, v: 141 })]), ['dominante magenta (Cb +11, Cr +5)']);
  assert.deepEqual(giudica([c({ u: 131, v: 128 })]), ['dominante ciano (Cb +11, Cr -8)']);
  assert.deepEqual(giudica([c({ u: 109, v: 140 })]), ['dominante arancio (Cb -11, Cr +4)']);
  assert.deepEqual(giudica([c({ u: 114, v: 130 })]), []);                              // 8,5 livelli: dentro
  assert.deepEqual(giudica([c({}, {}, { prima: sana, dopo: { tinta: 131, croma: 0.58 } })]), ['incarnato fuori range (arancio bruciato)']);
  assert.deepEqual(giudica([c({}, {}, { prima: sana, dopo: { tinta: 138, croma: 0.03 } })]), ['incarnato fuori range (grigiastro)']);
  assert.deepEqual(giudica([c({}, {}, { prima: sana, dopo: { tinta: 175, croma: 0.14 } })]), ['incarnato fuori range (verdastro)']);
  assert.deepEqual(giudica([c({}, {}, { prima: sana, dopo: { tinta: 70, croma: 0.24 } })]), ['incarnato fuori range (magenta)']);
  // la pelle già strana prima della LUT (luce verde, gel colorati) non boccia la LUT
  assert.deepEqual(giudica([c({}, {}, { prima: { tinta: 175, croma: 0.14 }, dopo: { tinta: 178, croma: 0.15 } })]), []);
  assert.ok(pelleNaturale(sana) && !pelleNaturale({ tinta: 128, croma: 0.5 }));
  // soglie configurabili
  assert.deepEqual(giudica([c({ schiacciati: 11 })], { ...SOGLIE, schiacciati: { ...SOGLIE.schiacciati, crescita: 5 } }), ['neri schiacciati +8%']);
});

test('Color Gate: misure in Y\'CbCr a gamma piena, pelle letta nel volto', () => {
  const tinta = (rgb, n) => Buffer.from(Array.from({ length: n }, () => rgb).flat());
  const s = statistiche(Buffer.concat([tinta([255, 255, 255], 10), tinta([0, 0, 0], 30), tinta([128, 128, 128], 60)]));
  assert.equal(s.bruciati, 10); assert.equal(s.schiacciati, 30); assert.equal(Math.round(s.sat), 0);
  assert.equal(Math.round(s.u), 128); assert.equal(Math.round(s.v), 128);
  // 20×20: metà sinistra pelle, metà destra muro grigio; il volto copre la pelle
  const w = 20, h = 20, prima = Buffer.alloc(w * h * 3), dopo = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3;
    prima.set(x < 10 ? [200, 150, 120] : [128, 128, 128], i);
    dopo.set(x < 10 ? [235, 120, 40] : [128, 128, 128], i);
  }
  const p = pelle(prima, dopo, w, h, [0, 0, 0.5, 1]);
  assert.ok(pelleNaturale(p.prima), JSON.stringify(p.prima));
  assert.ok(!pelleNaturale(p.dopo) && p.dopo.croma > 0.5, JSON.stringify(p.dopo));
  assert.equal(pelle(prima, dopo, w, h, null), null);
  assert.equal(pelle(prima, dopo, w, h, [0.5, 0, 0.5, 1]), null); // nel riquadro solo muro: niente pelle
});

test('Color Gate: bocciata → una riprova a metà (max 25%) → passa ridotta o si scarta, mai un errore', () => {
  // leggi finto: la «LUT» fa danni sopra il 30% d'intensità
  const leggi = ({ intensita }) => ({ w: 1, h: 1, prima: Buffer.from([128, 128, 128]), dopo: Buffer.from(intensita > 0.3 ? [0, 0, 0] : [120, 120, 120]) });
  const chiamate = [];
  const spia = (o) => { chiamate.push(o.intensita); return leggi(o); };
  assert.deepEqual(controllaLut({ file: 'x', durata: 10, lut: 'l.cube', intensita: 0.25, leggi: spia, volti: [null, null, null] }), { ok: true, intensita: 0.25 });
  assert.deepEqual(chiamate, [0.25, 0.25, 0.25]);
  chiamate.length = 0;
  const r = controllaLut({ file: 'x', durata: 10, lut: 'l.cube', intensita: 0.5, leggi: spia, volti: [null, null, null] });
  assert.deepEqual(r, { ok: true, intensita: 0.25, ridotta: true, motivi: ['neri schiacciati +100%'] });
  assert.deepEqual(chiamate, [0.5, 0.5, 0.5, 0.25, 0.25, 0.25]);
  // al 100% → riprova al 25% (non al 50%): ancora rotta → scartata col motivo
  const rotta = ({ intensita }) => ({ w: 1, h: 1, prima: Buffer.from([128, 128, 128]), dopo: Buffer.from(intensita > 0.2 ? [0, 0, 0] : [128, 128, 128]) });
  assert.deepEqual(controllaLut({ file: 'x', durata: 10, lut: 'l.cube', intensita: 1, leggi: rotta, volti: [null, null, null] }),
    { ok: false, motivi: ['neri schiacciati +100%'], motiviPieni: ['neri schiacciati +100%'] });
  // fotogrammi illeggibili: niente LUT, nessun errore
  const r2 = controllaLut({ file: 'x', durata: 10, lut: 'l.cube', intensita: 0.5, leggi: () => { throw new Error('fotogramma a 2.0 s non letto'); } });
  assert.deepEqual(r2, { ok: false, motivi: ['fotogramma a 2.0 s non letto'] });
});

/* ---------- con ffmpeg vero ---------- */
const conFfmpeg = { skip: spawnSync('ffmpeg', ['-version']).status !== 0 && 'senza ffmpeg' };
const scriviLut = (dir, nome, f, n = 17) => {
  const r = [`LUT_3D_SIZE ${n}`];
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let x = 0; x < n; x++) r.push(f(x / (n - 1), g / (n - 1), b / (n - 1)).map((v) => Math.min(1, Math.max(0, v)).toFixed(5)).join(' '));
  fs.writeFileSync(path.join(dir, `${nome}.cube`), r.join('\n'));
  return path.join(dir, `${nome}.cube`);
};

test('Color Gate con ffmpeg vero: incarnato e alte luci; LUT bilanciata passa, LUT estrema bocciata e segnalata', { ...conFfmpeg, timeout: 120_000 }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'));
  try {
    // scena verticale: sfondo scuro, volto color pelle con gli occhi, camicia bianca, cielo bianco in alto, pavimento nero
    const clip = path.join(d, 'scena.mp4');
    const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x2c3440:s=540x960:d=2,format=rgb24', '-vf',
      'drawbox=x=0:y=750:w=540:h=210:c=0x0c0c10:t=fill,drawbox=x=170:y=200:w=200:h=260:c=0xc89678:t=fill,drawbox=x=210:y=280:w=30:h=15:c=0x3a2a20:t=fill,drawbox=x=300:y=280:w=30:h=15:c=0x3a2a20:t=fill,drawbox=x=120:y=500:w=300:h=250:c=0xeeeeee:t=fill,drawbox=x=0:y=0:w=540:h=100:c=0xf6f6f8:t=fill,format=yuv420p',
      '-c:v', 'libx264', '-crf', '12', clip]);
    assert.equal(r.status, 0, String(r.stderr));
    const volto = [170 / 540, 200 / 960, 200 / 540, 260 / 960], volti = [volto, volto, volto];
    const prova = (lut, intensita = 0.5) => controllaLut({ file: clip, durata: 2, lut, intensita, volti });
    // bilanciata: calda e leggera → passa al 50%
    assert.deepEqual(prova(scriviLut(d, 'calda', (r, g, b) => [r * 1.04, g, b * 0.94])), { ok: true, intensita: 0.5 });
    // troppo arancio al 50% → passa solo ridotta al 25%
    const arancio = prova(scriviLut(d, 'arancio', (r, g, b) => [r * 1.25, g * 0.95, b * 0.55]));
    assert.equal(arancio.ok, true); assert.equal(arancio.intensita, 0.25);
    assert.match(arancio.motivi.join(), /dominante arancio/);
    // estrema (verde acido): bocciata anche al 25% → scartata, coi motivi precisi
    const verde = prova(scriviLut(d, 'verde', (r, g, b) => [r * 0.3, g * 1.6 + 0.15, b * 0.3]));
    assert.equal(verde.ok, false);
    assert.ok(verde.motivi.includes('incarnato fuori range (verdastro)'), verde.motivi.join());
    assert.match(verde.motivi.join(), /dominante verde/);
    // neri schiacciati al 100%: bocciata col numero, poi passa solo ridotta al 25%
    const schiaccia = prova(scriviLut(d, 'schiaccia', (r, g, b) => [r, g, b].map((v) => (v - 0.35) * 2)), 1);
    assert.equal(schiaccia.intensita, 0.25);
    assert.match(schiaccia.motivi.join(), /neri schiacciati \+\d+%/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('Color Gate: YuNet non vede volti dove non ce ne sono (e senza OpenCV risponde null)', { skip: spawnSync('python3', ['-c', 'import cv2']).status !== 0 && 'senza OpenCV' }, () => {
  const w = 64, h = 64;
  assert.deepEqual(trovaVolti([{ w, h, prima: Buffer.alloc(w * h * 3, 128) }, { w, h, prima: Buffer.alloc(w * h * 3, 30) }]), [null, null]);
});
