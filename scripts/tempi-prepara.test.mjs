import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cronometro, notaScarico } from './tempi-prepara.mjs';

test('tempi di prepara: somma sincrone e async, conta i giri, nota e voce senza tempo', async () => {
  let t = 0;
  const c = cronometro(() => t);
  assert.equal(c.vuoto(), true);
  assert.equal(c.misura('ffprobe', () => { t += 2000; return 'info'; }), 'info');
  c.misura('ffprobe', () => { t += 1000; });
  const r = await c.misura('trascrizione', async () => { t += 75_000; return [1, 2]; });
  assert.deepEqual(r, [1, 2]);
  c.nota('cache-analisi', 'miss');
  c.nota('cache-clip', '2 hit, 1 miss');
  assert.equal(c.riga(), 'ffprobe 3 s ×2 · trascrizione 1:15 · cache-analisi: miss · cache-clip: 2 hit, 1 miss');
  assert.deepEqual(c.dati().ffprobe, { s: 3, n: 2 });
  assert.equal(c.dati()['cache-analisi'].nota, 'miss');
});

test('tempi di prepara: un errore passa com\'è ma il tempo si conta', async () => {
  let t = 0;
  const c = cronometro(() => t);
  assert.throws(() => c.misura('voce wav', () => { t += 4000; throw new Error('ffmpeg'); }), /ffmpeg/);
  await assert.rejects(c.misura('trascrizione', async () => { t += 1000; throw new Error('Groq 500'); }), /Groq/);
  assert.equal(c.riga(), 'voce wav 4 s · trascrizione 1 s');
});

test('nota dello scarico: peso e velocità', () => {
  assert.equal(notaScarico(4.2e9, 70_000), '4.2 GB, 60 MB/s');
  assert.equal(notaScarico(350e6, 500), '350 MB');
  assert.equal(notaScarico(0, 0), '0 MB');
});

// la riga va nel log pubblico: le fasi in regista.mjs hanno nomi fissi, mai nomi di file o testi
test('regista: le sotto-fasi di prepara hanno nomi fissi (log pubblico)', () => {
  const src = fs.readFileSync(new URL('./regista.mjs', import.meta.url), 'utf8');
  const nomi = [...src.matchAll(/(?:SOTTO\.misura|SOTTO\.nota|scaricoMisurato)\(([^,]+),/g)].map((m) => m[1].trim());
  assert.ok(nomi.length >= 15, `poche fasi misurate: ${nomi.length}`);
  for (const n of nomi) assert.match(n, /^'[^'`$]+'$|^nome$/u, `nome di fase non fisso: ${n}`);
  for (const f of ['scarico Drive', 'ffprobe', 'voce wav', 'livelli audio', 'trascrizione', 'allineamento', 'fogli provino', 'hero frame', 'cache-clip', 'cache-analisi']) {
    assert.ok(nomi.includes(`'${f}'`), `manca la fase ${f}`);
  }
});
