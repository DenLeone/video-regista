import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FILM, filtroFilm, leggiFilm, sceltaFilm, trovaLutFilm } from './film-finish.mjs';

const cartellaCon = (...nomi) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lut-film-'));
  for (const n of nomi) fs.writeFileSync(path.join(d, n), 'LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n');
  return d;
};
const vuota = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lut-vuota-'));

test('film look: «Film look: …» nel brief', () => {
  assert.equal(leggiFilm('Stile: Kal'), null);
  assert.deepEqual(leggiFilm('Film look: no'), { acceso: false });
  assert.deepEqual(leggiFilm('film look:spento'), { acceso: false });
  assert.deepEqual(leggiFilm('Film look: sì'), { acceso: true });
  assert.deepEqual(leggiFilm('Film look: sì, 30%'), { acceso: true, intensita: 0.3 });
  assert.deepEqual(leggiFilm('Film look: kodak 2383 40%\nMusica: no'), { acceso: true, intensita: 0.4, lut: 'kodak 2383' });
});

test('film look: acceso su Cinematico e Ultra, il brief lo accende o spegne ovunque', () => {
  const d = vuota();
  assert.ok(sceltaFilm({ stile: 'Cinematico', cartella: d }));
  assert.ok(sceltaFilm({ stile: 'Ultra', cartella: d }));
  assert.equal(sceltaFilm({ stile: 'Kal', cartella: d }), null);
  assert.equal(sceltaFilm({ stile: 'Ultron', cartella: d }), null);
  assert.equal(sceltaFilm({ stile: 'Cinematico', brief: 'Film look: no', cartella: d }), null);
  assert.deepEqual(sceltaFilm({ stile: 'Kal', brief: 'Film look: sì', cartella: d }), { lut: null, intensita: FILM.intensita });
  // lo stile su misura può accenderlo nel suo testo; il brief vince
  assert.ok(sceltaFilm({ stile: 'Viral', testoStile: 'Film look: sì', cartella: d }));
  assert.equal(sceltaFilm({ stile: 'Viral', testoStile: 'Film look: sì', brief: 'Film look: no', cartella: d }), null);
});

test('film look: la LUT di stampa si sceglie per nome, se no la prima; senza .cube niente LUT', () => {
  const d = cartellaCon('contrasto-morbido.cube', 'Kodak_2383.cube');
  fs.writeFileSync(path.join(d, 'leggimi.txt'), '');
  assert.equal(trovaLutFilm(d), path.join(d, 'Kodak_2383.cube'));
  assert.equal(trovaLutFilm(d, 'contrasto morbido'), path.join(d, 'contrasto-morbido.cube'));
  assert.equal(trovaLutFilm(d, 'kodak 2383'), path.join(d, 'Kodak_2383.cube'));
  assert.equal(trovaLutFilm(vuota()), null);
  assert.equal(trovaLutFilm(path.join(os.tmpdir(), 'non-esiste-lut-film')), null);
  assert.deepEqual(sceltaFilm({ stile: 'Cinematico', brief: 'Film look: contrasto morbido 70%', cartella: d }), { lut: path.join(d, 'contrasto-morbido.cube'), intensita: 0.7 });
});

test('film look: filtergraph con e senza .cube', () => {
  const senza = filtroFilm();
  assert.doesNotMatch(senza, /lut3d/);
  assert.match(senza, /^format=gbrp,split=2\[ho\]\[hl0\];\[hl0\]curves=all='0\/0 0\.8\/0 1\/1',colorchannelmixer=[^;]*gblur=sigma=\d+\[hl\];\[ho\]\[hl\]blend=all_mode=screen:all_opacity=0\.\d+/);
  // grana solo sulla luminanza (c0), che cambia a ogni fotogramma; esce in yuv420p 8 bit (x264 e h264_nvenc)
  assert.match(senza, /,format=yuv420p,noise=c0s=\d+:c0f=t$/);
  assert.doesNotMatch(senza, /alls|c1s|c2s/);
  const con = filtroFilm({ lut: 'C:\\lut\\film\\Kodak 2383.cube', intensita: 0.4 });
  assert.match(con, /^format=gbrp,split=2\[fo\]\[fl0\];\[fl0\]lut3d=file='C\\:\/lut\/film\/Kodak 2383\.cube':interp=tetrahedral\[fl\];\[fl\]\[fo\]blend=all_mode=normal:all_opacity=0\.4,split=2\[ho\]/);
  assert.equal(filtroFilm({ lut: '/x.cube', intensita: 0 }), senza);
  assert.doesNotMatch(filtroFilm({ grana: 0 }), /noise/);
});

const conFfmpeg = { skip: spawnSync('ffmpeg', ['-version']).status !== 0 && 'senza ffmpeg' };
// incarnato a sinistra, bianco su nero a destra; un fotogramma in yuv420p 1080×960
const SORGENTE = 'color=c=0xc89678:s=540x960:d=1[a];color=c=0x202020:s=540x960:d=1,drawbox=x=170:y=380:w=200:h=200:c=0xfafafa:t=fill[b];[a][b]hstack,format=yuv420p';
function passa(vf) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', SORGENTE, '-vf', vf, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-'], { maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, r.stderr?.toString());
  const W = 1080, H = 960, b = r.stdout;
  const media = (piano, x0, y0, w, h) => {
    let s = 0, s2 = 0, n = 0;
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const v = piano === 0 ? b[y * W + x] : b[W * H * (piano === 1 ? 1 : 1.25) + (y >> 1) * (W / 2) + (x >> 1)];
      s += v; s2 += v * v; n++;
    }
    return { m: s / n, sd: Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)) };
  };
  return { pelle: [0, 1, 2].map((p) => media(p, 100, 100, 300, 300)), alone: media(2, 915, 430, 15, 100).m };
}

test('film look con ffmpeg vero: senza LUT l\'incarnato non cambia colore, grana fine, alone caldo vicino alle alte luci', conFfmpeg, () => {
  const prima = passa('null'), dopo = passa(filtroFilm());
  for (const p of [1, 2]) { // crominanza: stessa media, nessun puntino colorato
    assert.ok(Math.abs(dopo.pelle[p].m - prima.pelle[p].m) < 0.6, `crominanza ${p} spostata`);
    assert.ok(dopo.pelle[p].sd < 0.5, `grana colorata sulla pelle (${dopo.pelle[p].sd})`);
  }
  assert.ok(Math.abs(dopo.pelle[0].m - prima.pelle[0].m) < 0.6, 'luminanza della pelle spostata');
  assert.ok(dopo.pelle[0].sd > 0.8 && dopo.pelle[0].sd < 4, `grana fuori misura (${dopo.pelle[0].sd})`);
  assert.ok(dopo.alone > prima.alone + 0.5, 'niente halation (rosso) accanto al bianco');
});

test('film look con ffmpeg vero: la LUT .cube si applica con la sua intensità', conFfmpeg, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lut-calda-'));
  const n = 5, righe = [`LUT_3D_SIZE ${n}`];
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) righe.push(`${Math.min(1, r / (n - 1) * 1.1).toFixed(4)} ${(g / (n - 1)).toFixed(4)} ${(b / (n - 1) * 0.8).toFixed(4)}`);
  const lut = path.join(d, 'calda.cube');
  fs.writeFileSync(lut, righe.join('\n'));
  const prima = passa('null'), meta = passa(filtroFilm({ lut, intensita: 0.5, grana: 0 })), tutta = passa(filtroFilm({ lut, intensita: 1, grana: 0 }));
  const spostaV = (x) => x.pelle[2].m - prima.pelle[2].m; // più rosso → V sale
  assert.ok(spostaV(tutta) > 2, 'la LUT non si vede');
  assert.ok(Math.abs(spostaV(meta) - spostaV(tutta) / 2) < 1, 'intensità al 50% non è metà effetto');
  fs.rmSync(d, { recursive: true, force: true });
});
