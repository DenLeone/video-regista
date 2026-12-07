import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { estraiCodice, giudica, pagina, usa3D, GUIDA, preparaCartella, apriScena, FASCIA } from './bdm.mjs';

const BUONO = "M.el('div', { id: 'a', cls: 'abs row h2', text: 'CIAO', style: { top: '200px' } });\nadd(P.enter('#a', { t: 0.2 }));";

test('bdm: dal testo di Claude prende solo il codice, e rifiuta quello che rompe il render', () => {
  assert.equal(estraiCodice(`Ecco:\n\`\`\`js\n${BUONO}\n\`\`\`\nfine`), BUONO);
  assert.throws(() => estraiCodice('niente'), /nessun codice/);
  assert.throws(() => estraiCodice(`\`\`\`js\n${BUONO}\nconst x = Math.random();\n\`\`\``), /Math\.random/);
  assert.throws(() => estraiCodice(`\`\`\`js\n${BUONO}\nadd(P.flash(1));\n\`\`\``), /P\.flash/);
  assert.throws(() => estraiCodice(`\`\`\`js\n<script>${BUONO}</script>\n\`\`\``), /HTML/);
});

test('bdm: pagina trasparente, 3D solo se la scena usa M3 (con importmap e M3.boot)', () => {
  const p2 = pagina(BUONO, { w: 1080, h: 700, dur: 3, tre: usa3D(BUONO) });
  assert.match(p2, /M\.META = \{ width: 1080, height: 700, fps: 30, duration: 3 \}/);
  assert.match(p2, /M\.boot\(\)/);
  assert.doesNotMatch(p2, /importmap/);
  const c3 = "const c = M3.card({ ui: 'grafico', w: 500, h: 300 });\nM3.anim(c, [{ t: 0, z: -500 }, { t: 1, z: 0 }]);";
  assert.equal(usa3D(c3), true);
  const p3 = pagina(c3, { w: 1080, h: 700, dur: 3, tre: true });
  assert.match(p3, /importmap/); assert.match(p3, /M3\.init\(\{[^}]*bg: null/); assert.match(p3, /M3\.boot\(\)/);
  assert.match(GUIDA({ w: 1080, h: 700, dur: 3, media: ['logo.png'] }), /assets\/logo\.png/);
  assert.match(GUIDA({ w: 1080, h: 700, dur: 3 }), /3D IS MANDATORY/);
});

test('bdm: le prove bocciano errori, fascia vuota o piena, scena ferma, testi fuori o sovrapposti', () => {
  const base = { errori: [], coperture: [0.1, 0.2, 0.2, 0.2, 0.2, 0.1], uguali: false, rettangoli: [[{ x: 100, y: 100, w: 600, h: 90, n: 5 }]], w: 1080, h: 700 };
  assert.equal(giudica(base), null);
  assert.match(giudica({ ...base, tre: false }), /no 3D/); // 6/12: ogni motion graphic ha almeno un oggetto 3D
  assert.match(giudica({ ...base, errori: ['ReferenceError: x'] }), /errore JavaScript/);
  assert.match(giudica({ ...base, coperture: [0, 0, 0, 0, 0, 0] }), /vuota/);
  assert.match(giudica({ ...base, coperture: [0.2, 0.95, 0.2, 0.2, 0.2, 0.2] }), /colore pieno/);
  assert.match(giudica({ ...base, uguali: true }), /non si muove/);
  const ok = [{ x: 100, y: 100, w: 600, h: 90, n: 5 }];
  const fuori = (r) => ({ ...base, rettangoli: [ok, r, ok] });
  assert.match(giudica(fuori([{ x: 100, y: 640, w: 600, h: 90, n: 5 }])), /esce dalla fascia sotto di 30 px \(fotogramma 2 di 3\)/);
  assert.match(giudica(fuori([{ x: -60, y: 100, w: 1200, h: 90, n: 5 }])), /a sinistra di 60 px, a destra di 60 px/);
  assert.equal(giudica(fuori([{ x: 100, y: -20, w: 600, h: 90, n: 5 }])), null); // sta uscendo: va bene
  // entrata (primo fotogramma) e uscita (ultimo): uno sbordo per un attimo è normale
  assert.equal(giudica({ ...base, rettangoli: [[{ x: -200, y: 100, w: 1500, h: 90, n: 5 }], ok, [{ x: -200, y: 100, w: 1500, h: 90, n: 5 }]] }), null);
  assert.match(giudica({ ...base, rettangoli: [[{ x: 100, y: 100, w: 600, h: 90, n: 5 }, { x: 150, y: 120, w: 500, h: 90, n: 4 }]] }), /sovrappongono/);
});

// 🎞️ otturatore a 180° (7/12): sotto-fotogrammi nella prima metà dell'intervallo, media premoltiplicata in ffmpeg
test('motion blur: tempi dell\'otturatore a 180°, spento con 1 sotto-fotogramma', async () => {
  const { tempiOtturatore, filtroMotionBlur, OTTURATORE } = await import('./bdm.mjs');
  assert.equal(OTTURATORE, 180);
  assert.deepEqual(tempiOtturatore(3, 30, 1), [0.1]);
  const t = tempiOtturatore(3, 30, 4);
  assert.equal(t.length, 4);
  assert.equal(t[0], 0.1);
  assert.ok(t[3] < 0.1 + 0.5 / 30 && t[3] > 0.1, 'tutti dentro la metà del fotogramma (180°)');
  assert.equal(filtroMotionBlur(1, 30), null);
});

test('motion blur con ffmpeg vero: un fotogramma ogni k, scia con trasparenza graduale, niente aloni scuri', { skip: spawnSync('ffmpeg', ['-version']).status !== 0 && 'senza ffmpeg' }, async () => {
  const { filtroMotionBlur } = await import('./bdm.mjs');
  const W = 32, H = 4, k = 4, n = 3;
  // un quadrato bianco di 4 px che avanza di 2 px a ogni sotto-fotogramma, su fondo trasparente
  const frames = Array.from({ length: n * k }, (_, i) => {
    const b = Buffer.alloc(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = i * 2; x < i * 2 + 4 && x < W; x++) b.set([255, 255, 255, 255], (y * W + x) * 4);
    return b;
  });
  const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-framerate', String(30 * k), '-i', '-',
    '-vf', filtroMotionBlur(k, 30), '-r', '30', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { input: Buffer.concat(frames), maxBuffer: 1 << 24 });
  assert.equal(r.status, 0, r.stderr?.toString());
  assert.equal(r.stdout.length / (W * H * 4), n, 'un fotogramma ogni k sotto-fotogrammi');
  const px = (x) => [r.stdout[x * 4], r.stdout[x * 4 + 3]];
  assert.deepEqual([px(0), px(3), px(9), px(12)], [[255, 64], [255, 128], [255, 64], [0, 0]]);
});

test('ottica 3D: ingresso con push-in e riflesso, niente rotazioni gratuite, micro-bloom nelle fasce', () => {
  const g = GUIDA({ w: 1080, h: 700, dur: 3 });
  assert.match(g, /M3\.pushIn\(obj, t/);
  assert.match(g, /NO gratuitous 3D rotations \(Style Guide 4\.4\)/);
  assert.doesNotMatch(g, /gira verso di noi/i);
  const p = pagina("const c = M3.card({ ui: 'grafico', w: 500, h: 300 });\nM3.pushIn(c, 0.2);", { w: 1080, h: 700, dur: 3, tre: true });
  assert.match(p, /bagliore: \{ forza: 0\.2, raggio: 0\.4, soglia: 0\.85 \}/);
});

// con Chrome vero (CHROME=…): il bloom non deve velare lo sfondo trasparente della fascia (prima era nero all'alfa 153)
const chrome = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium'].find((c) => c && fs.existsSync(c));
test('ottica 3D con Chrome vero: sfondo trasparente pulito col bloom, la scheda entra col push-in', { skip: (!chrome || spawnSync('ffmpeg', ['-version']).status !== 0) && 'senza Chrome o ffmpeg', timeout: 120_000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ottica-'));
  try {
    const png = path.join(tmp, 'bianco.png');
    spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0xf2f2f2:s=600x400', '-frames:v', '1', png]);
    const opz = { ...FASCIA.verticale, dur: 2 };
    const codice = "M3.init({ fov: 35, bg: null, nebbia: false, fuoco: false, bagliore: { forza: 0.2, raggio: 0.4, soglia: 0.85 }, esposizione: 1.25, ambiente: 0.6 });\nconst c = M3.card({ src: 'assets/bianco.png', w: 600, h: 400 });\nM3.pushIn(c, 0.2);\nM3.boot();";
    const dir = preparaCartella(codice, opz, [{ nome: 'bianco.png', file: png }]);
    const s = await apriScena(dir, opz);
    const conta = async (t) => {
      const f = path.join(tmp, `${t}.png`);
      fs.writeFileSync(f, await s.foto(t));
      const raw = spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 28 }).stdout;
      let pieni = 0, semi = 0;
      for (let i = 3; i < raw.length; i += 4) { if (raw[i] >= 250) pieni++; else if (raw[i] > 0) semi++; }
      return { pieni: pieni / (raw.length / 4), semi: semi / (raw.length / 4) };
    };
    const prima = await conta(0.1), dentro = await conta(0.5), fermo = await conta(1.5);
    await s.chiudi();
    fs.rmSync(dir, { recursive: true, force: true });
    assert.deepEqual(s.errori, []);
    assert.equal(prima.pieni, 0, 'prima del push-in la scheda non si vede');
    assert.ok(dentro.pieni > 0.1 && fermo.pieni >= dentro.pieni * 0.9, 'la scheda arriva e resta');
    assert.ok(fermo.semi < 0.01, `sfondo velato dal bloom: ${(fermo.semi * 100).toFixed(1)}% semitrasparente`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
