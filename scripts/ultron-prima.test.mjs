// ⏱️ Ultron mentre si aspettano i pezzi (22/12)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { avviaUltronPrima, clipSullaLinea, frasiDaParole } from './ultron-prima.mjs';
import { quadroDaClip, ultron } from './ultron.mjs';

test('frasi dalle parole del piano: si chiudono al punto, a una pausa lunga o dopo 8 s, coi tempi finali', () => {
  const p = (w, at, dur = 0.4) => ({ w, at, dur });
  assert.deepEqual(frasiDaParole([p('Dura', 0.1), p('quaranta', 0.5), p('ore.', 1), p('E', 1.5), p('basta', 2), p('Poi', 3.5)]),
    [{ a: 0.1, b: 1.4, t: 'Dura quaranta ore.' }, { a: 1.5, b: 2.4, t: 'E basta' }, { a: 3.5, b: 3.9, t: 'Poi' }]);
  const lunga = frasiDaParole(Array.from({ length: 30 }, (_, i) => p('parola', i * 0.5)));
  assert.ok(lunga.length > 1 && lunga.every((f) => f.b - f.a <= 8), JSON.stringify(lunga));
  assert.deepEqual(frasiDaParole(null), []);
});

test('sfondo della revisione: il secondo del montaggio diventa il secondo giusto della sorgente, alla misura del video', () => {
  const sorgenti = [{ file: 'a.mp4', originale: '/in/a.mov', colore: { hdr: true } }, { file: 'b.mp4', originale: '/in/b.mov' }];
  const clips = clipSullaLinea([{ file: 'a.mp4', start: 10, end: 13 }, { file: 'b.mp4', start: 5, end: 9, lento: 2 }], sorgenti, (c) => (c?.hdr ? 'tono' : 'piano'));
  assert.deepEqual(clips.map((c) => [c.da, c.a, c.file, c.lento, c.colore]), [[0, 3, '/in/a.mov', 1, 'tono'], [3, 7, '/in/b.mov', 2, 'piano']]);
  const q = quadroDaClip(clips, 1080, 1920);
  assert.deepEqual([q(1).file, q(1).t], ['/in/a.mov', 11]);
  assert.deepEqual([q(5).file, q(5).t], ['/in/b.mov', 6], 'al rallentatore 2 s di video sono 1 s di sorgente');
  assert.equal(q(99).t, 7, 'oltre la fine: l\'ultimo fotogramma');
  assert.match(q(1).vf, /^scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,tono,$/);
});

// un finto ultron.mjs: scrive la risposta, cade o non finisce mai
const finto = (corpo) => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'finto-')), 'u.mjs'); fs.writeFileSync(f, `import fs from 'node:fs'; const [, , come, da, a] = process.argv; ${corpo}`); return [process.execPath, f]; };
const richiesta = { brief: '', spazi: null, libero: 2, quandoServe: true, occupati: [[4, 6]] };
const avvia = (corpo, righe = []) => avviaUltronPrima({ richiesta, base: { durata: 20 }, log: (r) => righe.push(r), comando: finto(corpo) });

test('processo a parte: la richiesta arriva intera e le scene si riprendono con la stessa richiesta', async () => {
  const righe = [];
  const p = avvia("const r = JSON.parse(fs.readFileSync(da, 'utf8')); fs.writeFileSync(a, JSON.stringify({ formato: 'verticale', fatti: [{ come, libero: r.libero, durata: r.durata }], tempi: {} }));", righe);
  const r = await p.prendi(structuredClone(richiesta));
  assert.deepEqual([r.formato, r.fatti], ['verticale', [{ come: '--prepara', libero: 2, durata: 20 }]]);
  assert.match(righe[0], /1 animazioni in \d+ s, qui aspettate \d+ s/);
  p.pulisci();
});

test('processo caduto, risposta rotta o piano cambiato: null, e Ultron rifà come prima', async () => {
  for (const corpo of ['process.exit(1)', "fs.writeFileSync(a, 'non json')", '']) {
    const p = avvia(corpo);
    assert.equal(await p.prendi({ ...richiesta }), null, corpo || 'senza risposta');
    p.pulisci();
  }
  const t = Date.now(), p = avvia('setInterval(() => {}, 1000)');
  assert.equal(await p.prendi({ ...richiesta, occupati: [[4, 7]] }), null);
  assert.ok(Date.now() - t < 2000, 'non si aspetta un lavoro che non serve più');
  p.pulisci();
});

test('se il Regista si ferma prima, non resta ad aspettare Ultron e lo spegne', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fermo-')), pid = path.join(dir, 'pid');
  const [, u] = finto(`fs.writeFileSync(${JSON.stringify(pid)}, String(process.pid)); setInterval(() => {}, 1000);`);
  const corpo = `import fs from 'node:fs'; import { avviaUltronPrima } from ${JSON.stringify(new URL('./ultron-prima.mjs', import.meta.url).href)};
    avviaUltronPrima({ richiesta: {}, base: {}, comando: [process.execPath, ${JSON.stringify(u)}] });
    const aspetta = () => fs.existsSync(${JSON.stringify(pid)}) ? null : setTimeout(aspetta, 50); aspetta();`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', corpo], { timeout: 15_000, stdio: 'ignore' });
  assert.equal(r.signal, null, 'il Regista è uscito da solo');
  spawnSync('sleep', ['0.3']);
  // finito = sparito, oppure «Z»: morto ma non ancora raccolto da chi l'ha ereditato (nei container capita)
  const stato = spawnSync('ps', ['-o', 'stat=', '-p', fs.readFileSync(pid, 'utf8')], { encoding: 'utf8' }).stdout.trim();
  assert.match(stato, /^(Z.*)?$/, `il processo di Ultron è ancora vivo (${stato})`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('ultron con le scene già pronte non trascrive e non chiede niente all\'AI; se il formato non è quello, rifà', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pronte-')), video = path.join(dir, 'v.mp4'), clip = path.join(dir, 'c.mov');
  const ff = (...a) => assert.equal(spawnSync('ffmpeg', ['-y', '-v', 'error', ...a]).status, 0);
  ff('-f', 'lavfi', '-i', 'color=c=black:s=270x480:r=30:d=3', '-pix_fmt', 'yuv420p', video);
  ff('-f', 'lavfi', '-i', 'color=c=red:s=270x480:r=30:d=1', '-c:v', 'qtrle', '-pix_fmt', 'argb', clip);
  const prima = globalThis.fetch, chiamate = [];
  globalThis.fetch = async (u) => { chiamate.push(String(u)); throw new Error('niente rete'); };
  try {
    assert.equal(await ultron({ video, pronte: { formato: 'verticale', fatti: [] } }), null, 'nessun momento: video com\'era');
    const r = await ultron({ video, pronte: { formato: 'verticale', fatti: [{ tipo: 'numero', at: 1, dur: 1, clip }] } });
    assert.deepEqual(r, [{ tipo: 'numero', at: 1, dur: 1 }]);
    assert.equal(chiamate.length, 0);
    const luce = (t) => spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', video, '-frames:v', '1', '-vf', 'scale=1:1,format=rgb24', '-f', 'rawvideo', '-']).stdout[0];
    assert.ok(luce(1.5) > 150 && luce(0.5) < 20, 'la grafica è sul video, solo nel suo momento');
    await assert.rejects(ultron({ video, spazi: null, pronte: { formato: 'orizzontale', fatti: [] } }), 'formato diverso: strada di sempre');
  } finally { globalThis.fetch = prima; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('regista: Ultron parte prima dell\'attesa e si riprende sul video finito con la richiesta del piano finale', () => {
  const s = fs.readFileSync(new URL('./regista.mjs', import.meta.url), 'utf8');
  const posti = ['ultronPrima = avviaUltronPrima(', 'await aspettaPezzi(', 'await unisciPezzi(pezzi, outFile)', 'ultronPrima?.prendi(richiesta)', 'if (ultronPrima) { ultronPrima.pulisci()'].map((x) => s.indexOf(x));
  assert.ok(posti.every((x, i) => x > 0 && (!i || x > posti[i - 1])), JSON.stringify(posti));
  assert.match(s, /if \(!ultronPrima\) fs\.rmSync\(SCARICO/, 'le sorgenti servono agli sfondi');
  assert.match(s, /ripiegoPezzi = true;[^}]*ultronPrima\?\.pulisci\(\); ultronPrima = null;/, 'pezzi mancanti: render intero qui, Ultron si ferma');
});
