// 👁 Il carosello finto passa dalla galleria e dal render veri: margini, contrasto e soggetti interi (28/12).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { provaVisiva, visibile } from './prova-visiva.mjs';
import { controllaOpenCV } from './immagini.mjs';
import { apriBrowser } from './render.mjs';

test('prova visiva: 5 pagine, controlli a posto, soggetti mai tagliati, niente foto di un altro marchio', async (t) => {
  try { await controllaOpenCV(); await (await apriBrowser()).close(); } catch { return t.skip('niente OpenCV o browser qui'); }
  assert.equal(visibile([0, 0, 0.5, 1], { x: 0.25, y: 0, w: 0.75, h: 1 }), 0.5);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prova-visiva-')), r = await provaVisiva(dir);
  assert.equal(r.qa, 'ok');
  assert.deepEqual(r.pagine.map((p) => [p.layout, p.foto]), [['copertina', 'faro-scogliera-tramonto.jpg'], ['scena', 'IMG_0412.jpg'], ['dato', 'lanterna-vetro-faro.jpg'], ['elenco', null], ['chiusura', 'porto-notte-luci.jpg']]);
  for (const p of r.pagine.filter((x) => x.foto)) assert.equal(p.soggetto, 1, `pagina ${p.pagina}: soggetto tagliato`); // anche il panorama dell'ultima pagina (Denis, 28/12)
  for (const p of r.pagine.filter((x) => x.foto)) assert.ok(p.scala <= 1.1, 'mai sgranata');
  assert.ok(fs.statSync(path.join(dir, 'foglio.jpg')).size > 20_000);
  fs.rmSync(dir, { recursive: true, force: true });
});
