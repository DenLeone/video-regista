// 🎚️ mix finale (scripts/mix-finale.mjs) con ffmpeg vero su audio finto: «voce» = tono a 1 kHz a tratti, «musica» = tono a
// 200 Hz; il livello della musica nel mix si misura da solo (Goertzel sui 200 Hz). Sidechain, alzate, vuoto, limiter.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import * as volumi from '../src/volumi.ts';
import { ALZATA, argomentiMix, curvaMusica, mixFinale, RAMPA, SIDECHAIN, SOTTO_VOCE, TRUE_PEAK, VUOTO } from './mix-finale.mjs';

const conFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mix-finale-'));
const ff = (args) => { const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...args], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); };
const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); return r.stdout; };

const TOT = 10;
const PARLATO = [[0.5, 3], [5, 7.5], [8.6, 9.5]]; // pausa 3–5 (alzata), 7,5–8,6; frase finale da 8,6 (vuoto)
const VUOTO_AT = 8.6;
// un video finto: la «voce» (1 kHz, ampiezza `a` per canale, già stereo: «-ac 2» da mono la abbasserebbe di 3 dB) solo nei tratti parlati
function videoFinto(nome, a, tratti = PARLATO) {
  const dentro = tratti.map(([x, y]) => `between(t,${x},${y})`).join('+');
  const file = path.join(dir, nome);
  ff(['-f', 'lavfi', '-i', `color=c=black:s=64x64:r=30:d=${TOT}`, '-f', 'lavfi', '-i', `aevalsrc='${a}*sin(2*PI*1000*t)*(${dentro})|${a}*sin(2*PI*1000*t)*(${dentro})':s=48000:d=${TOT}`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', '-shortest', file.replace(/\.mp4$/, '.mov')]);
  return file.replace(/\.mp4$/, '.mov');
}
const MUSICA = path.join(dir, 'musica.wav');
// livello dei toni in un tratto [da, a] (Goertzel sul canale sinistro: «-ac 1» sommerebbe i due canali a +3 dB), come ampiezza
function livello(file, f, da, a) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-ss', String(da), '-t', String(a - da), '-af', 'pan=mono|c0=c0', '-f', 'f32le', '-ar', '48000', '-'], { maxBuffer: 1 << 26 });
  const x = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 4);
  const w = 2 * Math.PI * f / 48000;
  let re = 0, im = 0;
  for (let i = 0; i < x.length; i++) { re += x[i] * Math.cos(w * i); im += x[i] * Math.sin(w * i); }
  return 2 * Math.hypot(re, im) / x.length;
}
const dB = (x) => 20 * Math.log10(x);
function truePeak(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  return Number(/True peak:\s*Peak:\s*(-?[\d.]+|-inf)/s.exec(r.stderr)?.[1]);
}
const MUS = { file: MUSICA, da: 0, volume: 0.8, parlato: PARLATO };

test('gli stessi numeri di src/volumi.ts (qui node gira senza .ts)', () => {
  assert.equal(RAMPA, volumi.RAMPA);
  assert.deepEqual(ALZATA, volumi.ALZATA);
  assert.equal(VUOTO, volumi.VUOTO);
  assert.equal(SOTTO_VOCE, volumi.SOTTO_VOCE);
  assert.deepEqual([SIDECHAIN.attacco, SIDECHAIN.rilascio, TRUE_PEAK], [30, 350, -1]);
});

test('curva della musica in ffmpeg = volumeMusica di src/volumi.ts con sidechain (livello, alzata, vuoto)', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  // la curva applicata a un segnale costante 1 (tono «piatto» a 0 Hz) e letta a 100 punti
  const espr = curvaMusica(MUS, TOT, VUOTO_AT);
  const out = path.join(dir, 'curva.f32');
  ff(['-f', 'lavfi', '-i', `aevalsrc=1:s=48000:d=${TOT}`, '-af', `asetnsamples=n=480,volume='${espr}':eval=frame`, '-f', 'f32le', out]);
  const x = new Float32Array(fs.readFileSync(out).buffer);
  for (let t = 0.05; t < TOT; t += 0.1) {
    const atteso = volumi.volumeMusica(t, { ...MUS, sidechain: true }, TOT, VUOTO_AT);
    const i = Math.floor(t * 100) * 480; // inizio del blocco di 10 ms che contiene t
    const fuori = volumi.volumeMusica(i / 48000, { ...MUS, sidechain: true }, TOT, VUOTO_AT);
    assert.ok(Math.abs(x[i + 1] - fuori) < 0.002, `t ${t.toFixed(2)}: ffmpeg ${x[i + 1]} invece di ${fuori} (curva ${atteso})`);
  }
});

for (const [nome, a] of [['voce pulita o broadcast a −14 LUFS nel video', 0.216], ['voce non trattata, più bassa (−17 LUFS)', 0.153]]) {
  test(`sidechain: ${nome} → musica giù mentre parla, su nelle pause, zero nel vuoto`, { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
    ff(['-f', 'lavfi', '-i', `aevalsrc='0.3*sin(2*PI*200*t)|0.3*sin(2*PI*200*t)':s=48000:d=${TOT + 5}`, MUSICA]);
    const video = videoFinto(`voce-${a}.mp4`, a);
    assert.equal(mixFinale(video, { musica: MUS, totale: TOT, vuoto: VUOTO_AT, run, log: () => {} }), 'sidechain');
    const piena = 0.3 * 0.8;
    const parla = dB(livello(video, 200, 1.5, 2.5) / piena);
    assert.ok(parla <= -4 && parla >= -14, `sotto la voce ${parla.toFixed(1)} dB (prima −8 a gradini)`);
    const alzata = dB(livello(video, 200, 3.8, 4.3) / 0.3); // alzata: ×2, ma mai oltre 1 → 0,3
    assert.ok(Math.abs(alzata) < 1.5, `alzata nella pausa ${alzata.toFixed(1)} dB da 0,3`);
    assert.ok(livello(video, 200, VUOTO_AT - VUOTO + 0.03, VUOTO_AT) < 0.003, 'vuoto: musica a zero prima della frase finale');
    assert.ok(livello(video, 200, 8.8, 9.4) < 0.003, 'la musica non torna sulla frase finale');
    assert.ok(Math.abs(dB(livello(video, 1000, 1.5, 2.5) / a)) < 1, 'la voce resta com\'era');
    assert.ok(truePeak(video) <= TRUE_PEAK + 0.1, `true peak ${truePeak(video)}`);
  });
}

test('limiter: voce troppo forte → true peak ≤ −1 dBTP; senza musica solo il limiter, voce intatta sotto la soglia', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const forte = videoFinto('forte.mp4', 0.99);
  assert.ok(truePeak(forte) > -0.5);
  assert.equal(mixFinale(forte, { musica: null, totale: TOT, run, log: () => {} }), 'limiter');
  assert.ok(truePeak(forte) <= TRUE_PEAK + 0.1, `true peak ${truePeak(forte)}`);
  const piano = videoFinto('piano.mp4', 0.2);
  mixFinale(piano, { musica: null, totale: TOT, run, log: () => {} });
  assert.ok(Math.abs(dB(livello(piano, 1000, 1.5, 2.5) / 0.2)) < 0.3, 'sotto la soglia il limiter non tocca');
  const durata = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', piano]));
  assert.ok(Math.abs(durata - TOT) < 0.1, `durata ${durata}`);
});

test('ripiego: se il sidechain non va, musica fissa a −8 dB (mai un video senza la musica chiesta)', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  ff(['-f', 'lavfi', '-i', `aevalsrc='0.3*sin(2*PI*200*t)|0.3*sin(2*PI*200*t)':s=48000:d=${TOT + 5}`, MUSICA]);
  const video = videoFinto('ripiego.mp4', 0.216);
  let prima = true;
  const rotto = (cmd, args) => { if (prima && args.join(' ').includes('sidechaincompress')) { prima = false; throw new Error('filtro mancante'); } return run(cmd, args); };
  assert.equal(mixFinale(video, { musica: MUS, totale: TOT, vuoto: VUOTO_AT, run: rotto, log: () => {} }), 'ripiego');
  assert.ok(Math.abs(dB(livello(video, 200, 1.5, 2.5) / (0.3 * 0.8 * SOTTO_VOCE))) < 1);
  assert.ok(!argomentiMix('a', 'b', { musica: MUS, totale: TOT, ripiego: true }).join(' ').includes('sidechaincompress'));
});
