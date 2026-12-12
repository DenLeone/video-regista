// 🖼 Copertina automatica 9:16 (12/12): sempre 1080×1920, anche per i montaggi 4:3 e 16:9; ritaglio a pieno schermo sul viso; fascia y 15%–82%.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import Z from '../zone.json' with { type: 'json' };
import { ASPETTO_9_16, COPERTINA, ZOOM_MAX, composizioneCopertina, cropCopertina916, filtroCopertina916, visoAlTempo } from './copertina.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const F = { w: 1920, h: 1080 };
// il box del viso nella copertina (frazioni dell'altezza): capelli = y − 0,75 s, mento = y + 0,6 s
const fasciaViso = (c, viso) => ({ alto: ((viso.y - 0.75 * viso.s) * F.h - c.y) / c.h, basso: ((viso.y + 0.6 * viso.s) * F.h - c.y) / c.h });

test('formato copertina: 9:16 (1080×1920) per ogni stile e formato, 16:9 solo per Kal Orizzontale', () => {
  for (const stile of ['ParametricReel', 'Cinematico', 'Kal', 'Ultra', 'Ultron', 'Pulito', undefined]) assert.equal(composizioneCopertina(stile), 'Copertina', String(stile));
  assert.equal(composizioneCopertina('KalOrizzontale'), 'CopertinaOrizzontale');
  const root = fs.readFileSync(path.join(ROOT, 'src/Root.tsx'), 'utf8');
  assert.match(root, /id="Copertina"[^>]*width=\{W\} height=\{H\}/s, 'la composizione verticale usa le misure 9:16');
  assert.match(root, /id="CopertinaOrizzontale"[^>]*width=\{1920\} height=\{1080\}/s);
  assert.deepEqual([COPERTINA.w, COPERTINA.h], [1080, 1920]);
  // regista.mjs sceglie la composizione solo da composizioneCopertina: niente più «formato ≠ 9:16 → orizzontale» (4:3 e 16:9 escono 9:16)
  const src = fs.readFileSync(path.join(ROOT, 'scripts/regista.mjs'), 'utf8');
  assert.match(src, /const comp = composizioneCopertina\(stileCorrente\)/);
  assert.ok(!/formatoDalBrief\(BRIEF_PIENO\) !== '9:16'\) \? 'CopertinaOrizzontale'/.test(src));
});

test('zone.json: la copertina ha la fascia centrale y 15%–82%', () => {
  assert.deepEqual(Z.copertina.fascia, { y0: 0.15, y1: 0.82 });
  assert.deepEqual([Z.copertina.w, Z.copertina.h], [1080, 1920]);
  const comp = fs.readFileSync(path.join(ROOT, 'src/Copertina.tsx'), 'utf8');
  assert.match(comp, /ZONA\.copertina\.fascia\.y0/, 'il titolo non sale sopra la fascia');
  assert.match(comp, /bottom: height \* 0\.25/, 'il titolo finisce al 75% (< 82%)');
});

test('visoAlTempo: mediana delle misure vicine al fotogramma; nessuna misura → null', () => {
  const v = [[1, 0.4, 0.35, 0.16], [1.5, 0.42, 0.36, 0.16], [2, 0.9, 0.35, 0.16], [9, 0.1, 0.3, 0.2], [3, 0.5, null, 0.16]];
  assert.deepEqual(visoAlTempo(v, 1.4), { x: 0.42, y: 0.35, s: 0.16 });
  assert.equal(visoAlTempo(v, 5), null);
  assert.equal(visoAlTempo([], 1), null);
  assert.equal(visoAlTempo(undefined, 1), null);
});

test('crop 9:16 da un 1920×1080: viso al centro, sempre dentro il fotogramma, 9:16 vero', () => {
  for (const x of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const viso = { x, y: 0.4, s: 0.16 };
    const c = cropCopertina916(F, viso);
    assert.ok(c.x >= 0 && c.x + c.w <= F.w && c.y >= 0 && c.y + c.h <= F.h, `x ${x}: fuori dal fotogramma ${JSON.stringify(c)}`);
    assert.ok(Math.abs(c.w / c.h - ASPETTO_9_16) < 0.01, `x ${x}: non è 9:16 (${c.w}×${c.h})`);
    assert.equal(c.zoom, 1, 'viso nella fascia: nessuno zoom');
    // il viso è al centro del ritaglio, salvo ai bordi (dove il ritaglio si ferma)
    const centro = (x * F.w - c.x) / c.w;
    if (x >= 0.3 && x <= 0.7) assert.ok(Math.abs(centro - 0.5) < 0.01, `x ${x}: viso a ${centro.toFixed(2)}`);
    assert.ok(centro >= 0 && centro <= 1, `x ${x}: viso fuori dal ritaglio`);
  }
  const c = cropCopertina916(F, { x: 0.5, y: 0.4, s: 0.16 });
  assert.deepEqual([c.w, c.h, c.x], [608, 1080, 656]);
  assert.equal(filtroCopertina916(c), 'crop=608:1080:656:0,scale=1080:1920:flags=lanczos');
});

test('crop 9:16: fallback al centro 50% senza viso (e lo segnala); un fotogramma già verticale non si ritaglia', () => {
  const c = cropCopertina916(F, null);
  assert.equal(c.viso, false);
  assert.equal(c.zoom, 1);
  assert.equal(c.y, 0);
  assert.ok(Math.abs((c.x + c.w / 2) / F.w - 0.5) < 0.01, 'centrato al 50%');
  assert.deepEqual(cropCopertina916({ w: 1080, h: 1920 }, { x: 0.3, y: 0.4, s: 0.2 }), { x: 0, y: 0, w: 1080, h: 1920, zoom: 1, viso: true, fascia: true });
});

test('crop 9:16: capelli e mento dentro la fascia y 15%–82% (se serve si ingrandisce e si sposta), mai fuori dal fotogramma', () => {
  const { y0, y1 } = COPERTINA.fascia;
  let ingranditi = 0, provati = 0;
  for (const x of [0.2, 0.5, 0.8]) for (const [y, s] of [[0.36, 0.17], [0.5, 0.2], [0.25, 0.16], [0.3, 0.3], [0.6, 0.25], [0.15, 0.2], [0.75, 0.15]]) {
    const viso = { x, y, s };
    const c = cropCopertina916(F, viso);
    provati += 1;
    assert.ok(c.x >= 0 && c.x + c.w <= F.w && c.y >= 0 && c.y + c.h <= F.h, `viso ${x},${y},${s}: fuori dal fotogramma`);
    assert.ok(c.zoom >= 1 && c.zoom <= ZOOM_MAX + 1e-9);
    const f = fasciaViso(c, viso);
    if (c.fascia) {
      assert.ok(f.alto >= y0 - 0.01 && f.basso <= y1 + 0.01, `viso ${x},${y},${s}: capelli ${f.alto.toFixed(2)} mento ${f.basso.toFixed(2)} fuori da ${y0}–${y1}`);
    }
    if (c.zoom > 1) ingranditi += 1;
  }
  assert.equal(provati, 21);
  assert.ok(ingranditi > 0, 'almeno un caso richiede di ingrandire (viso troppo in alto o in basso)');
  // un viso grande e basso: il mento sfora la fascia (88%) → si ingrandisce e si sposta, e rientra
  const basso = { x: 0.5, y: 0.7, s: 0.3 };
  const senza = fasciaViso({ x: 0, y: 0, w: 608, h: 1080 }, basso);
  assert.ok(senza.basso > y1, 'senza zoom il mento è sotto la fascia');
  const ok = cropCopertina916(F, basso);
  assert.ok(ok.zoom > 1 && ok.fascia, 'con zoom e spostamento rientra');
  assert.ok(fasciaViso(ok, basso).basso <= y1 + 0.01);
  // un viso troppo vicino al bordo alto del fotogramma non può rientrare nemmeno con lo zoom (mancherebbe immagine sopra): meglio possibile, dichiarato
  const troppoAlto = cropCopertina916(F, { x: 0.5, y: 0.2, s: 0.2 });
  assert.equal(troppoAlto.fascia, false);
  assert.ok(troppoAlto.y >= 0 && troppoAlto.y + troppoAlto.h <= F.h && troppoAlto.x >= 0 && troppoAlto.x + troppoAlto.w <= F.w);
});
