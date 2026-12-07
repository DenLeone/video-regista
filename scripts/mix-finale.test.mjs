// 🎚️ mix finale (scripts/mix-finale.mjs) con ffmpeg vero su audio finto: «voce» = tono a 1 kHz a tratti, «musica» = tono a
// 200 Hz; il livello della musica nel mix si misura da solo (Goertzel sui 200 Hz). Sidechain, alzate, vuoto, limiter.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import * as volumi from '../src/volumi.ts';
import { ALZATA, INGRESSO, USCITA, argomentiMix, curvaMusica, DISTACCO_MUSICA, fineMusica, guadagnoVoce, LIVELLO_MUSICA, LUFS, mixFinale, USCITA_VOCE, VOCE_LUFS, volumeMusicaMisurata, RAMPA, SIDECHAIN, SOTTO_VOCE, TOLLERANZA_LU, TRUE_PEAK, VUOTO } from './mix-finale.mjs';

const conFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mix-finale-'));
const ff = (args) => { const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...args], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); };
const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); return r.stdout; };

const TOT = 10;
const PARLATO = [[0.5, 3], [5, 7.5], [8.6, 9.5]]; // pausa 3–5 (alzata), 7,5–8,6; frase finale da 8,6 (vuoto)
const VUOTO_AT = 8.6;
// senza misure: i test del sidechain guardano la curva e il compressore coi volumi dati (la Voice-First ha il suo test)
const NIENTE = () => null;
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
function integrata(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
  return Number(/I:\s*(-?[\d.]+) LUFS/.exec(r.stderr.split('Summary:').pop())?.[1]);
}
const MUS = { file: MUSICA, da: 0, volume: 0.8, parlato: PARLATO };

test('gli stessi numeri di src/volumi.ts (qui node gira senza .ts)', () => {
  assert.equal(RAMPA, volumi.RAMPA);
  assert.deepEqual(ALZATA, volumi.ALZATA);
  assert.equal(VUOTO, volumi.VUOTO);
  assert.deepEqual([INGRESSO, USCITA], [volumi.INGRESSO, volumi.USCITA]);
  assert.equal(SOTTO_VOCE, volumi.SOTTO_VOCE);
  assert.equal(LIVELLO_MUSICA, volumi.LIVELLO_MUSICA);
  assert.deepEqual([VOCE_LUFS, DISTACCO_MUSICA, USCITA_VOCE], [volumi.VOCE_LUFS, volumi.DISTACCO_MUSICA, volumi.USCITA_VOCE]);
  for (const tot of [9, 10, 12]) assert.equal(fineMusica(PARLATO, tot), volumi.fineMusica(PARLATO, tot));
  // 7/12: sidechain più reattivo (attacco veloce, rilascio naturale)
  assert.ok(SIDECHAIN.attacco <= 10 && SIDECHAIN.rilascio >= 150 && SIDECHAIN.rilascio <= 300);
  assert.equal(TRUE_PEAK, -1);
});

test('curva della musica in ffmpeg = volumeMusica di src/volumi.ts con sidechain (livello, alzata, vuoto)', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  // la curva applicata a un segnale costante 1 (tono «piatto» a 0 Hz) e letta a 100 punti
  const espr = curvaMusica(MUS, TOT);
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
    assert.equal(mixFinale(video, { musica: MUS, totale: TOT, run, log: () => {}, misura: NIENTE }), 'sidechain');
    // 7/12: dopo il mix, loudnorm porta tutto a −14 LUFS con un guadagno unico (g): la voce cambia solo di g, la musica si misura al netto di g
    const g = dB(livello(video, 1000, 1.5, 2.5) / a);
    assert.ok(Math.abs(g) < 3.5, `guadagno di loudnorm ${g.toFixed(1)} dB`);
    assert.ok(Math.abs(integrata(video) - LUFS) <= TOLLERANZA_LU + 0.2, `mix a ${integrata(video)} LUFS`);
    const piena = 0.3 * 0.8;
    const parla = dB(livello(video, 200, 1.5, 2.5) / piena) - g;
    assert.ok(parla <= -4 && parla >= -14, `sotto la voce ${parla.toFixed(1)} dB (prima −8 a gradini)`);
    if (a === 0.216) assert.ok(parla <= -6 && parla >= -8.5, `ducking a −14 LUFS di voce: ${parla.toFixed(1)} dB (richiesta 6–8 dB)`);
    const alzata = dB(livello(video, 200, 3.8, 4.3) / 0.3) - g; // alzata: ×2, ma mai oltre 1 → 0,3
    assert.ok(Math.abs(alzata) < 1.5, `alzata nella pausa ${alzata.toFixed(1)} dB da 0,3`);
    // 7/12 (Denis): niente vuoto prima della frase finale; la musica sfuma negli ultimi 0,4 s e finisce con l'ultima parola (9,5)
    assert.ok(livello(video, 200, VUOTO_AT, 8.9) > 0.01, 'la musica c\'è ancora sulla frase finale');
    assert.ok(livello(video, 200, 9.55, 9.95) < 0.003, 'finita con l\'ultima parola');
    assert.ok(truePeak(video) <= TRUE_PEAK + 0.1, `true peak ${truePeak(video)}`);
  });
}

test('limiter: voce troppo forte → true peak ≤ −1 dBTP; senza musica solo il limiter, voce intatta sotto la soglia', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const forte = videoFinto('forte.mp4', 0.99);
  assert.ok(truePeak(forte) > -0.5);
  assert.equal(mixFinale(forte, { musica: null, totale: TOT, run, log: () => {}, misura: NIENTE }), 'limiter');
  assert.ok(truePeak(forte) <= TRUE_PEAK + 0.1, `true peak ${truePeak(forte)}`);
  const piano = videoFinto('piano.mp4', 0.2);
  mixFinale(piano, { musica: null, totale: TOT, run, log: () => {}, misura: NIENTE });
  assert.ok(Math.abs(dB(livello(piano, 1000, 1.5, 2.5) / 0.2)) < 0.3, 'sotto la soglia il limiter non tocca');
  const durata = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', piano]));
  assert.ok(Math.abs(durata - TOT) < 0.1, `durata ${durata}`);
});

test('ripiego: se il sidechain non va, musica fissa a −8 dB (mai un video senza la musica chiesta)', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  ff(['-f', 'lavfi', '-i', `aevalsrc='0.3*sin(2*PI*200*t)|0.3*sin(2*PI*200*t)':s=48000:d=${TOT + 5}`, MUSICA]);
  const video = videoFinto('ripiego.mp4', 0.216);
  let prima = true;
  const rotto = (cmd, args) => { if (prima && args.join(' ').includes('sidechaincompress')) { prima = false; throw new Error('filtro mancante'); } return run(cmd, args); };
  assert.equal(mixFinale(video, { musica: MUS, totale: TOT, run: rotto, log: () => {}, misura: NIENTE }), 'ripiego');
  assert.ok(Math.abs(dB(livello(video, 200, 1.5, 2.5) / (0.3 * 0.8 * SOTTO_VOCE))) < 1);
  assert.ok(!argomentiMix('a', 'b', { musica: MUS, totale: TOT, ripiego: true }).join(' ').includes('sidechaincompress'));
});

// 7/12: SFX delle grafiche 3D (traccia a parte di Ultron) sotto lo stesso compressore della musica, poi loudnorm a −14 LUFS
test('SFX: scendono di 6–8 dB mentre parla e tornano pieni nelle pause; anche senza musica', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const sfx = path.join(dir, 'sfx.wav');
  ff(['-f', 'lavfi', '-i', `aevalsrc='0.1*sin(2*PI*3000*t)|0.1*sin(2*PI*3000*t)':s=48000:d=${TOT}`, sfx]);
  const video = videoFinto('sfx.mp4', 0.216);
  assert.equal(mixFinale(video, { sfx, totale: TOT, run, log: () => {}, misura: NIENTE }), 'sidechain');
  const giu = dB(livello(video, 3000, 1.5, 2.5) / livello(video, 3000, 3.8, 4.3));
  assert.ok(giu <= -6 && giu >= -8.5, `SFX sotto la voce ${giu.toFixed(1)} dB`);
  assert.ok(argomentiMix('a', 'b', { sfx, totale: TOT }).join(' ').includes('[1:a]aformat'), 'SFX come secondo ingresso senza musica');
  const conMusica = argomentiMix('a', 'b', { musica: MUS, sfx, totale: TOT }).join(' ');
  assert.match(conMusica, /\[m0\]\[f0\]amix=inputs=2.*\[mus\]\[chiave\]sidechaincompress/);
  assert.match(conMusica, /-stream_loop -1 -i .*musica\.wav -i .*sfx\.wav/);
  // traccia SFX mancante (ElevenLabs e scena senza suono): il mix va come prima
  const solo = videoFinto('senza-sfx.mp4', 0.2);
  assert.equal(mixFinale(solo, { sfx: path.join(dir, 'non-esiste.wav'), totale: TOT, run, log: () => {} }), 'limiter');
});

test('loudnorm: un mix troppo basso arriva a −14 LUFS (±1 LU) con true peak ≤ −1 dBTP; dentro la tolleranza non si tocca', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const basso = videoFinto('basso.mp4', 0.06);
  assert.ok(integrata(basso) < -20);
  const righe = [];
  mixFinale(basso, { totale: TOT, run, log: (r) => righe.push(r) });
  assert.ok(Math.abs(integrata(basso) - LUFS) <= 0.5, `dopo loudnorm ${integrata(basso)} LUFS`);
  assert.ok(truePeak(basso) <= TRUE_PEAK + 0.1, `true peak ${truePeak(basso)}`);
  assert.ok(righe.some((r) => /loudnorm da -2\d\.\d a -14 LUFS/.test(r)), righe.join(' | '));
  const giusto = videoFinto('giusto.mp4', 0.216);
  const dette = [];
  mixFinale(giusto, { totale: TOT, run, log: (r) => dette.push(r) });
  assert.ok(!dette.some((r) => /loudnorm/.test(r)), 'già a −14: niente seconda passata');
});

// «Voice-First» (Denis 7/12): voce misurata e portata a −14 LUFS, musica misurata e messa 21 dB sotto, qualunque microfono o brano
test('Voice-First: guadagni dalle loudness misurate (−21 dB tra voce e musica)', () => {
  assert.equal(guadagnoVoce(-24.7), 10.7);
  assert.equal(guadagnoVoce(-14), 0);
  assert.equal(guadagnoVoce(-60), 20, 'mai più di +20 dB');
  for (const lufs of [-9, -14, -18, -23]) {
    const v = volumeMusicaMisurata(lufs);
    const musica = lufs + 20 * Math.log10(v);
    assert.ok(Math.abs(VOCE_LUFS - musica - 21) < 0.01, `brano a ${lufs} LUFS → musica a ${musica.toFixed(2)}`);
  }
  assert.ok(Math.abs(-18 + 20 * Math.log10(LIVELLO_MUSICA) + 35) < 0.1, 'partenza (brano a −18): ≈ −35 LUFS');
  assert.equal(volumeMusicaMisurata(-60), 0.5, 'un brano quasi muto non si alza oltre 0,5');
});

test('Voice-First con ffmpeg vero: voce bassa o forte e brano forte o piano → musica sempre ~21 dB sotto la voce', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  // musica continua (anche sotto la voce: il sidechain la abbassa ancora) → si misura nella pausa lunga 3–5 (nessun ducking,
  // ma c'è l'alzata ×2 = +6 dB), confrontata con la voce nei tratti parlati
  for (const [a, m] of [[0.06, 0.6], [0.3, 0.05]]) {
    const musica = path.join(dir, `vf-${m}.wav`);
    ff(['-f', 'lavfi', '-i', `aevalsrc='${m}*sin(2*PI*200*t)|${m}*sin(2*PI*200*t)':s=48000:d=${TOT + 5}`, musica]);
    const video = videoFinto(`vf-${a}.mp4`, a);
    const log = [];
    assert.equal(mixFinale(video, { musica: { file: musica, da: 0, volume: LIVELLO_MUSICA, parlato: PARLATO }, totale: TOT, run, log: (x) => log.push(x) }), 'sidechain');
    assert.ok(log.some((x) => /voce [+-]?[\d.]+ dB verso -14 LUFS, musica a/.test(x)), log.join(' | '));
    const voce = livello(video, 1000, 1.5, 2.5), mus = livello(video, 200, 3.8, 4.3) / 2; // al netto dell'alzata
    const scarto = dB(voce / mus);
    // toni puri: la loudness di un tono a 1 kHz e uno a 200 Hz differisce (pesatura K) di ~0,7 dB, la compressione ~1–2 dB
    assert.ok(scarto > 18 && scarto < 25, `voce ${a}, brano ${m}: musica ${scarto.toFixed(1)} dB sotto la voce`);
    assert.ok(Math.abs(integrata(video) - LUFS) <= TOLLERANZA_LU + 0.3, `mix a ${integrata(video)} LUFS`);
  }
});
