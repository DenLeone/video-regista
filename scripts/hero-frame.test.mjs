// 🦸 Hero Frame (scripts/hero-frame.py + .mjs): finestre nitide e ferme dei B-roll, tratti da evitare, freno a 45 s, riga nel
// materiale per l'AI. Con OpenCV e ffmpeg anche su un video sintetico: fermo, sfocato, tremolante, fermo, panoramica lenta.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { azzeraHero, CPU, finestreHero, HERO_THREADS, heroFrame, MAX_SECONDI, rigaHero, rigaMisure } from './hero-frame.mjs';
import { semaforo } from './regista.mjs';
import { materialePerAI } from './regia.mjs';

const py = process.env.REGISTA_PYTHON || 'python3';
const conCv = spawnSync(py, ['-c', 'import cv2, numpy'], { stdio: 'ignore' }).status === 0 && spawnSync('ffmpeg', ['-version']).status === 0;

// [t, nitidezza, moto, scossa]: 0–4 nitido e fermo, 4–8 sfocato, 8–12 trema, 12–16 nitido e fermo, 16–20 panoramica lenta
const misure = Array.from({ length: 20 }, (_, t) => (t < 4 || (t >= 12 && t < 16) ? [t, 390, 0, 0] : t < 8 ? [t, 8, 0, 0] : t < 12 ? [t, 345, 13, 1.7] : [t, 360, 0.9, 0.02]));

test('finestre: nitide e ferme (anche la panoramica lenta), da evitare sfocate e mosse; al massimo 3', () => {
  const h = finestreHero(misure);
  assert.deepEqual(h.migliori, [[0, 4], [12, 20]]);
  assert.deepEqual(h.evita, [[4, 8, 'sfocato'], [8, 12, 'mosso']]);
  assert.deepEqual(finestreHero([]), { migliori: [], evita: [] });
  const tante = Array.from({ length: 30 }, (_, t) => [t, t % 5 === 4 ? 5 : 300, 0, 0]); // 6 tratti da 4 s
  assert.equal(finestreHero(tante).migliori.length, 3);
  assert.deepEqual(finestreHero([[0, 300, 0, 0], [1, 5, 0, 0], [2, 300, 0, 0]]).migliori, [], 'tratti di 1 s: troppo corti');
});

test('riga nel materiale: tratti migliori, da evitare, e quanto è stato guardato', () => {
  const r = rigaHero({ ...finestreHero(misure), fino: 20 }, 20);
  assert.equal(r, 'TRATTI MIGLIORI (nitidi e fermi): 0–4 s, 12–20 s: prendi "da" lì dentro · evita 4–8 s (sfocato), 8–12 s (mosso)');
  assert.match(rigaHero({ migliori: [[0, 3]], evita: [], fino: 45 }, 120), /guardati solo i primi 45 s$/);
  assert.equal(rigaHero({ migliori: [], evita: [] }, 10), '');
  assert.equal(rigaHero(null, 10), '');
  const md = materialePerAI({ cartella: 'X', brief: '', frasi: [], immagini: [], sorgenti: [
    { id: 'B1', nomeDispositivo: 'Insta360', tipo: 'video', orient: 'v', durata: 20, fps: 30, hero: { migliori: [[2, 6]], evita: [], fino: 20 } },
    { id: 'B2', nomeDispositivo: 'Insta360', tipo: 'video', orient: 'v', durata: 20, fps: 30 }] });
  assert.match(md, /\*\*B1\*\*.*B-roll.*TRATTI MIGLIORI \(nitidi e fermi\): 2–6 s/);
  assert.doesNotMatch(md.split('\n').find((r) => r.includes('**B2**')), /TRATTI/);
});

test('OpenCV su un video sintetico: trova i tratti giusti; oltre 45 s guarda solo i primi 45', { skip: !conCv && 'senza OpenCV/ffmpeg' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hero-'));
  try {
    const still = path.join(dir, 'still.png'), video = path.join(dir, 'broll.mp4');
    spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720', '-frames:v', '1', still]);
    spawnSync('ffmpeg', ['-y', '-v', 'error', '-loop', '1', '-framerate', '30', '-i', still, '-t', '20', '-vf',
      "crop=1080:600:x='if(between(t,8,12),100+60*sin(2*PI*3*t),if(between(t,16,20),100+40*(t-16),100))':y=60,gblur=sigma=10:enable='between(t,4,8)',format=yuv420p",
      '-c:v', 'libx264', '-preset', 'ultrafast', video]);
    azzeraHero();
    const h = await heroFrame(video, { dir });
    assert.ok(h, 'misura non riuscita');
    assert.equal(h.fino, 20);
    // ai bordi dei tratti un secondo può cadere di qua o di là (ffmpeg a 4 fps): si guarda dove stanno, non il secondo esatto
    const copre = (lista, da, a) => lista.some((x) => x[0] <= da && x[1] >= a);
    assert.ok(copre(h.migliori, 0, 4) && copre(h.migliori, 13, 16), JSON.stringify(h));
    assert.ok(copre(h.evita, 5, 8) && copre(h.evita, 9, 12), JSON.stringify(h));
    assert.ok(!h.migliori.some(([da, a]) => da < 11 && a > 5), 'mai un tratto buono dentro lo sfocato o il mosso');
    assert.equal(MAX_SECONDI, 45);
    assert.equal((await heroFrame(video, { dir, max: 6, threads: 1 })).fino, 6, 'freno: si ferma ai primi secondi chiesti');
    assert.equal(await heroFrame(path.join(dir, 'non-esiste.mp4'), { dir }), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// Gita (4/12): nel rifacimento da 02 l'analisi si riprendeva dalla cache e `analizza` usciva prima del passo Hero Frame:
// il B-roll dell'archivio restava senza misure. Ora le misure salvate si ricopiano e si calcolano solo quelle che mancano.
test('rifacimenti: anche con l\'analisi dalla cache i B-roll senza Hero Frame si misurano', () => {
  const src = fs.readFileSync(new URL('./regista.mjs', import.meta.url), 'utf8');
  const corpo = src.slice(src.indexOf('export async function analizza('), src.indexOf('async function analizzaEsempi('));
  const ramoCache = corpo.slice(corpo.indexOf('const intera = riusoAnalisiIntera'), corpo.indexOf('modoDiscorso: DISCORSO'));
  assert.match(ramoCache, /\.\.\.\(c\.hero \? \{ hero: c\.hero \} : \{\}\)/, 'la misura salvata del giro prima si ricopia');
  assert.match(ramoCache, /await avviaHero\(\);/, 'le mancanti si misurano prima di uscire');
  assert.ok(ramoCache.indexOf('await avviaHero()') > ramoCache.indexOf('faiFogli('), 'hero dopo i fogli, prima di uscire');
  const passo = corpo.slice(corpo.indexOf('const heroBroll = async'), corpo.indexOf('const heroBroll = async') + 1100);
  assert.match(passo, /if \(s\.hero\) continue;/, 'chi ha già la misura non si rimisura');
  assert.match(passo, /heroFrame\(s\.originale/);
});

// Gita (4/12): il viso lo misurano le macchine dei pezzi (ognuna il suo tratto); chi riunisce lo rimette nel piano salvato
test('render a pezzi: il viso misurato dai pezzi torna nel piano di chi riunisce', () => {
  const src = fs.readFileSync(new URL('./regista.mjs', import.meta.url), 'utf8');
  assert.match(src, /JSON\.stringify\(\{ \.\.\.mio, fatto: true, \.\.\.\(visoMio\.length \? \{ viso: visoMio \} : \{\}\) \}\)/);
  assert.match(src, /pezzi = leggiPezzi\(qui, impronta\);\n\s+\{ const v = \(pezzi \|\| \[\]\)\.flatMap\(\(x\) => x\.viso \|\| \[\]\)/);
});

// 17/12 (prepara 6:24 → hero frame 4:44): hero frame parte in sottofondo, ma si aspetta SEMPRE prima della cache per clip
// (altrimenti `nuove` salverebbe le clip senza le misure) e prima che la regia legga il materiale.
// 19/12: parte DOPO i fogli provino e con tutti i core (2+2 in parallelo lasciava la clip grossa a 2 thread fino alla fine).
test('prepara: hero frame dopo i fogli a tutti i core, atteso prima di salvaCacheClip; clip senza misura non rompono niente', () => {
  const src = fs.readFileSync(new URL('./regista.mjs', import.meta.url), 'utf8');
  const corpo = src.slice(src.indexOf('export async function analizza('), src.indexOf('async function analizzaEsempi('));
  const i = (re) => corpo.search(re);
  assert.ok(i(/const heroP = avviaHero\(\);/) > 0, 'parte dopo sync e voce');
  assert.ok(i(/const heroP = avviaHero/) > i(/faiFogli\(sorgenti, tutteFrasi\)/), 'dopo i fogli, non insieme');
  assert.ok(i(/await heroP; \/\/ le misure/) < i(/const nuove = sorgenti\.filter/), 'prima di `nuove`');
  assert.ok(i(/const nuove = sorgenti\.filter/) < i(/salvaCacheClip\(\{/), 'e `nuove` prima del salvataggio');
  assert.doesNotMatch(corpo, /\n\s+heroBroll\(\);/, 'nessuna chiamata sincrona rimasta');
  assert.match(src, /const heroBroll = async \(\) => \{\n\s+const threads = CPU_HERO;/, 'tutti i core');
  assert.doesNotMatch(src, /HERO_THREADS|heroThreadInUso/, 'niente più 2+2');
  // un errore di hero frame non ferma la preparazione: il materiale resta senza i tratti migliori
  assert.match(corpo, /heroBroll\(\)\.catch\(/);
});

test('hero frame: clip mancante o OpenCV spento → null, senza eccezioni', async () => {
  azzeraHero();
  const r = await heroFrame('/non/esiste.mp4', { dir: os.tmpdir(), py: 'python3-che-non-esiste' });
  assert.equal(r, null);
  azzeraHero();
});

test('fogli provino: un thread per riquadro e tetto globale ai ffmpeg (il semaforo segue il tetto)', async () => {
  const src = fs.readFileSync(new URL('./regista.mjs', import.meta.url), 'utf8');
  assert.match(src, /'-skip_frame', 'nokey'\] : \[\]\), '-threads', '1', '-ss'/, '-threads 1 prima di -i');
  assert.match(src, /await slot\(\(\) => ffmpegSilenzioso\(argsRiquadro\(file, out, t, filtro, soloChiave\)\)\)/, 'ogni tentativo passa dal tetto (anche i ripiego soloChiave/etichette)');
  assert.match(src, /for \(let giro = 0; giro < 4 && pending\.length; giro\+\+\)/, 'i ripiego soloChiave/etichette sono rimasti');
  let dentro = 0, picco = 0, tetto = 2;
  const slot = semaforo(() => tetto);
  const lavoro = async () => { dentro++; picco = Math.max(picco, dentro); await new Promise((ok) => setTimeout(ok, 5)); dentro--; };
  await Promise.all(Array.from({ length: 12 }, () => slot(lavoro)));
  assert.equal(picco, 2, 'mai più di 2 insieme');
  tetto = 4; picco = 0;
  await Promise.all(Array.from({ length: 12 }, () => slot(lavoro)));
  assert.equal(picco, 4, 'con più core liberi salgono (hero frame finito)');
  // un lavoro che fallisce libera il posto
  await assert.rejects(slot(async () => { throw new Error('x'); }));
  await slot(async () => {});
});

test('telemetria per clip: una riga con codec, risoluzione, fps, B-frame, peso e secondi ffmpeg contro python (solo numeri)', () => {
  const r = rigaMisure({ codec: 'hevc', pix_fmt: 'yuv420p10le', w: 3840, h: 2160, fps: 29.97, b_frame: 2, byte: 1.3e9, s_ffmpeg: 88.4, s_python: 3.9, thread: 2 });
  assert.equal(r, '3840×2160 hevc yuv420p10le · 29,97 fps · B-frame 2 · 1.3 GB · ffmpeg 88.4 s (2 thread) + python 3.9 s');
  assert.equal(rigaMisure(null), '');
  assert.equal(rigaMisure({ codec: 'h264', profilo: 'High 4:2:2', pix_fmt: 'yuv422p10le', w: 3840, h: 2160, fps: 50, b_frame: 1, byte: 3.4e9, s_ffmpeg: 83.5, s_python: 2.1, thread: 2 }),
    '3840×2160 h264 High 4:2:2 yuv422p10le · 50 fps · B-frame 1 · 3.4 GB · ffmpeg 83.5 s (2 thread) + python 2.1 s', 'il profilo sta nella riga');
  assert.match(rigaMisure({ s_ffmpeg: 1, s_python: 1, thread: 1 }), /^ffmpeg 1 s \(1 thread\) \+ python 1 s$/, 'ffprobe muto: restano i secondi');
  assert.ok(HERO_THREADS >= 1 && HERO_THREADS <= CPU);
});
