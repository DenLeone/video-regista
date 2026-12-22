// 🎙️ Voce pulita (27/11): solo se chiesta, DeepFilterNet se c'è, altrimenti il filtro di ffmpeg; la durata non cambia
// (labbra a tempo), una volta sola per file, mai un errore. ffmpeg vero (senza ffmpeg la prova si salta), DeepFilterNet finto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { azzeraDeepFilter, CATENA_BROADCAST, chiedeVoceBroadcast, chiedeVocePulita, compatta, impaccaVoci, leggiPcm, LIVELLO_BROADCAST, LIVELLO_VOCE, lunghi, MARGINE_TRATTO, PACCO_VOCE, pulisciVoce, pulisciVoceAsync, rimetti, ritardo, scriviPcm, SR_VOCE, trattiVoce, URL_AUDIO_ISOLATION, voceDelGiro, volumeFinale } from './voce-pulita.mjs';
import { leggiStile } from './stile-su-misura.mjs';

const conFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const run = (cmd, args, opts = {}) => String(execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts }) ?? '');
const durata = (f) => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim());
// RMS in dB di un tratto (astats scrive su stderr; l'ultima riga è il totale dei canali)
const rms = (f, da, a) => Number([...spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', `atrim=${da}:${a},astats`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr.matchAll(/RMS level dB: (-?[\d.]+)/g)].at(-1)?.[1]);
// voce finta (un tono da 1 a 3 s) sopra un rumore rosa costante, 6 s a 44,1 kHz stereo (come una camera)
function sporco(dir) {
  const f = path.join(dir, 'a.voce.wav');
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=220:d=2,volume=0.25', '-f', 'lavfi', '-i', 'anoisesrc=d=6:c=pink:a=0.02',
    '-filter_complex', '[0:a]adelay=1000|1000,apad=whole_dur=6[v];[v][1:a]amix=inputs=2:duration=longest:normalize=0', '-ar', '44100', '-ac', '2', f]);
  return f;
}

test('si accende solo se chiesta: «Voce: pulita» nel brief o nello stile', () => {
  assert.equal(chiedeVocePulita('Stile: Kal. Voce: pulita'), true);
  assert.equal(chiedeVocePulita('voce pulita, musica bassa'), true);
  assert.equal(chiedeVocePulita('Stile: Kal. Musica: sì'), false);
  assert.equal(chiedeVocePulita('la voce è già pronta'), false);
  assert.equal(leggiStile('Nome: X\nVoce: pulita', 'X').grafica.voce, 'pulita');
  assert.equal(leggiStile('Nome: X\nVoce: podcast', 'X').grafica.voce, 'podcast'); // il podcast resta com'era
  assert.equal(leggiStile('Nome: X', 'X').grafica.voce, undefined);
});

test('senza DeepFilterNet: il filtro di ffmpeg toglie rumore e livella la voce a −14 LUFS (mono), la durata resta', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voce-pulita-'));
  const vecchio = process.env.DEEPFILTER_BIN;
  try {
    process.env.DEEPFILTER_BIN = path.join(dir, 'non-esiste');
    azzeraDeepFilter();
    const f = sporco(dir);
    const snr = () => rms(f, 1.2, 2.8) - rms(f, 3.5, 5.5); // voce sopra il rumore, in dB
    const prima = { snr: snr(), durata: durata(f) };
    const log = [];
    assert.equal(pulisciVoce(f, { run, log: (t) => log.push(t), dir }), 'ffmpeg');
    assert.ok(snr() - prima.snr >= 3, `la voce deve stare sopra il rumore di almeno 3 dB in più (da ${prima.snr.toFixed(1)} a ${snr().toFixed(1)})`);
    const v = volumeFinale(f);
    assert.ok(v && Math.abs(v.lufs + 14) <= 1, `volume ${v?.lufs} LUFS invece di circa −14`);
    assert.ok(Math.abs(durata(f) - prima.durata) < 0.01, 'la durata non cambia');
    assert.equal(pulisciVoce(f, { run, log: () => {}, dir }), null); // una volta sola
    assert.ok(log.some((t) => /non disponibile/.test(t)));
  } finally {
    if (vecchio === undefined) delete process.env.DEEPFILTER_BIN; else process.env.DEEPFILTER_BIN = vecchio;
    azzeraDeepFilter();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('con DeepFilterNet: lo chiama con il ritardo compensato e rimette la durata di prima', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voce-pulita-'));
  const vecchio = process.env.DEEPFILTER_BIN;
  try {
    // DeepFilterNet finto: come quello vero scrive <out-dir>/<stesso nome>, qui 40 ms più corto (il ritardo compensato)
    const finto = path.join(dir, 'deep-filter');
    fs.writeFileSync(finto, `#!/bin/sh\n[ "$1" = "--version" ] && exit 0\necho "$@" > "${dir}/argomenti"\nfor a; do f="$a"; done\nwhile [ "$1" != "-o" ]; do shift; done\nffmpeg -v error -y -i "$f" -ss 0.04 "$2/$(basename "$f")"\n`, { mode: 0o755 });
    process.env.DEEPFILTER_BIN = finto;
    azzeraDeepFilter();
    const f = sporco(dir);
    const prima = durata(f);
    assert.equal(pulisciVoce(f, { run, log: () => {}, dir }), 'deepfilter');
    assert.match(fs.readFileSync(path.join(dir, 'argomenti'), 'utf8'), /--compensate-delay --atten-lim-db 30 -o /);
    assert.ok(Math.abs(durata(f) - prima) < 0.01, `durata ${durata(f)} invece di ${prima}`);
    assert.equal(fs.readFileSync(`${f}.pulita`, 'utf8'), 'deepfilter');
  } finally {
    if (vecchio === undefined) delete process.env.DEEPFILTER_BIN; else process.env.DEEPFILTER_BIN = vecchio;
    azzeraDeepFilter();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('volumeFinale: misura LUFS e picco del video finito, senza cambiarlo', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'volume-'));
  try {
    const f = sporco(dir);
    const prima = fs.readFileSync(f);
    const v = volumeFinale(f);
    assert.ok(v && v.lufs < -20 && v.lufs > -45 && Number.isFinite(v.picco), JSON.stringify(v));
    assert.ok(prima.equals(fs.readFileSync(f)), 'il file non si tocca');
    assert.equal(volumeFinale(path.join(dir, 'non-esiste.mp4')), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('«Voce: broadcast»: catena da radio a −14 LUFS mono (= −14 nel video: pan law, Style Guide 5.4), passa-alto 80 Hz, durata identica al millisecondo', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  assert.equal(chiedeVoceBroadcast('Stile: Ultron. Voce: broadcast'), true);
  assert.equal(chiedeVoceBroadcast('Voce: pulita'), false);
  assert.equal(leggiStile('Nome: X\nVoce: broadcast', 'X').grafica.voce, 'broadcast');
  for (const pezzo of ['highpass=f=80', 'equalizer=f=130:t=q:w=1:g=2', 'equalizer=f=300:t=q:w=1.2:g=-2.5', 'equalizer=f=4500:t=q:w=1:g=2.5', 'deesser=', 'ratio=3']) {
    assert.ok(CATENA_BROADCAST.includes(pezzo), pezzo);
  }
  assert.match(LIVELLO_BROADCAST, /I=-14:TP=-1\.5/);
  assert.equal(LIVELLO_BROADCAST.match(/I=-?\d+/)[0], LIVELLO_VOCE.match(/I=-?\d+/)[0], 'broadcast e voce pulita allo stesso livello');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voce-broadcast-'));
  const vecchio = process.env.DEEPFILTER_BIN;
  try {
    process.env.DEEPFILTER_BIN = path.join(dir, 'non-esiste');
    azzeraDeepFilter();
    const f = sporco(dir);
    const prima = durata(f);
    assert.equal(pulisciVoce(f, { run, log: () => {}, dir, broadcast: true }), 'ffmpeg');
    assert.ok(Math.abs(durata(f) - prima) < 0.001, `durata ${durata(f)} invece di ${prima}`);
    const v = volumeFinale(f);
    assert.ok(v && Math.abs(v.lufs + 14) <= 1 && v.picco <= -1, `volume ${v?.lufs} LUFS, picco ${v?.picco}`);
  } finally {
    if (vecchio === undefined) delete process.env.DEEPFILTER_BIN; else process.env.DEEPFILTER_BIN = vecchio;
    azzeraDeepFilter();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ElevenLabs Audio Isolation (pulisciVoceAsync): usa xi-api-key, mantiene durata e −14 LUFS; ripiega su ffmpeg se l’API fallisce', { skip: !conFfmpeg && 'senza ffmpeg' }, async () => {
  assert.equal(chiedeVocePulita('Voce: studio'), true);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voce-11labs-'));
  const vecchio = process.env.DEEPFILTER_BIN;
  try {
    process.env.DEEPFILTER_BIN = path.join(dir, 'non-esiste');
    azzeraDeepFilter();
    const f = sporco(dir);
    const prima = durata(f);
    const pulitoMp3 = path.join(dir, 'fake-clean.mp3');
    run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=220:d=5.95,volume=0.2', '-ar', '48000', '-ac', '1', '-b:a', '128k', pulitoMp3]);
    const cleanBytes = fs.readFileSync(pulitoMp3);
    let vistoUrl = '', vistoKey = '';
    const fetchOk = async (u, init) => {
      vistoUrl = String(u);
      vistoKey = init?.headers?.['xi-api-key'] || '';
      return { ok: true, status: 200, arrayBuffer: async () => cleanBytes.buffer.slice(cleanBytes.byteOffset, cleanBytes.byteOffset + cleanBytes.byteLength) };
    };
    const esito = await pulisciVoceAsync(f, { run, log: () => {}, dir, chiave: 'sk-test-11', fetch: fetchOk });
    assert.equal(esito, 'elevenlabs');
    assert.equal(vistoUrl, URL_AUDIO_ISOLATION);
    assert.equal(vistoKey, 'sk-test-11');
    assert.equal(fs.readFileSync(`${f}.pulita`, 'utf8'), 'elevenlabs');
    assert.ok(Math.abs(durata(f) - prima) < 0.01, `durata ${durata(f)} invece di ${prima}`);
    const v = volumeFinale(f);
    assert.ok(v && Math.abs(v.lufs + 14) <= 1.2, `volume ${v?.lufs} LUFS invece di ~−14`);

    // Ripiego automatico su ffmpeg se ElevenLabs restituisce 500
    const f2 = sporco(fs.mkdtempSync(path.join(dir, 'rip-')));
    const log = [];
    const esitoRip = await pulisciVoceAsync(f2, {
      run, log: (m) => log.push(m), dir, chiave: 'sk-test-11',
      fetch: async () => ({ ok: false, status: 500, arrayBuffer: async () => new ArrayBuffer(0) }),
    });
    assert.equal(esitoRip, 'ffmpeg');
    assert.ok(log.every((m) => !m.includes('sk-test-11')), 'mai la chiave nei log');
  } finally {
    if (vecchio === undefined) delete process.env.DEEPFILTER_BIN; else process.env.DEEPFILTER_BIN = vecchio;
    azzeraDeepFilter();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------- 22/12: a ElevenLabs solo i tratti montati ----------
const clip = (start, durata, file = 'a.voce.wav') => ({ start: 0, end: durata, audio: { file, start } });

test('trattiVoce: solo quello che si sente, con 0,5 s per parte, unito se si tocca e mai fuori dal file', () => {
  const n = 60 * SR_VOCE;
  const t = trattiVoce([clip(30, 4), clip(10, 2), clip(12.6, 2), clip(0.2, 1), clip(58, 2), clip(20, 3, 'altra.voce.wav'), { start: 0, end: 5 }], 'a.voce.wav', n);
  assert.deepEqual(t.map(([a, b]) => [Math.round(a / 480) / 100, Math.round(b / 480) / 100]), [[0, 1.7], [9.5, 15.1], [29.5, 34.5], [57.5, 60]]);
  assert.equal(MARGINE_TRATTO, 0.5);
  assert.ok(lunghi(t) < n / 3, 'meno di un terzo della traccia');
  assert.deepEqual(trattiVoce([clip(0, 60)], 'a.voce.wav', n), [[0, n]], 'tutto montato: la traccia intera, mai di più');
  assert.deepEqual(trattiVoce([], 'a.voce.wav', n), []);
});

test('compatta e rimetti: ogni tratto torna al suo campione, fuori dai tratti la traccia è identica', () => {
  const pcm = Int16Array.from({ length: 10 * SR_VOCE }, (_, i) => ((i * 7919) % 20011) - 10005);
  const tratti = [[SR_VOCE, 3 * SR_VOCE], [6 * SR_VOCE + 17, 8 * SR_VOCE + 5]], bordo = Math.round(0.04 * SR_VOCE);
  const pezzo = compatta(pcm, tratti);
  assert.equal(pezzo.length, lunghi(tratti));
  const doppio = rimetti(pcm, pezzo.map((x) => -x), tratti); // «pulita» = segno opposto: si vede campione per campione da dove viene
  assert.equal(doppio.length, pcm.length);
  let fuori = 0, dentro = 0;
  for (let i = 0; i < pcm.length; i++) {
    const t = tratti.find(([a, b]) => i >= a && i < b);
    if (!t) { if (doppio[i] !== pcm[i]) fuori++; } else if (i >= t[0] + bordo && i < t[1] - bordo && doppio[i] !== -pcm[i] && pcm[i]) dentro++;
  }
  assert.deepEqual({ fuori, dentro }, { fuori: 0, dentro: 0 });
});

// voce finta che non si ripete mai (rumore modellato in «sillabe»): la correlazione ha un solo massimo, come nel parlato
function vocePcm(secondi, seme = 1) {
  let x = seme, y1 = 0, y2 = 0;
  return Int16Array.from({ length: secondi * SR_VOCE }, (_, i) => {
    x = (x + 0x6d2b79f5) | 0;
    let r = Math.imul(x ^ (x >>> 15), 1 | x); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    const b = ((r ^ (r >>> 14)) >>> 0) / 2147483648 - 1, y = b * 0.05 + 1.9 * y1 - 0.92 * y2; y2 = y1; y1 = y;
    return Math.max(-32000, Math.min(32000, Math.round(y * 5000 * (0.3 + 0.7 * Math.abs(Math.sin(i / SR_VOCE * 5))))));
  });
}

test('ritardo: trova lo spostamento al campione, in avanti e indietro; zero se le due voci non c’entrano', () => {
  const a = vocePcm(6), sposta = (n) => Int16Array.from({ length: a.length }, (_, i) => Math.round((a[i - n] || 0) * 0.6));
  for (const n of [0, 1, 1105, 2257, -640]) assert.equal(ritardo(a, sposta(n)), n);
  assert.equal(ritardo(a, vocePcm(6, 99)), 0);
  assert.equal(ritardo(a, new Int16Array(a.length)), 0);
});

// ElevenLabs finto: rilegge quello che riceve, toglie un po' di volume, lo ritarda di `ms` e risponde in MP3 come quello vero
const isolaFinto = (dir, visti, { ms = 0, status = 200 } = {}) => async (_url, { body }) => {
  const parte = body.get('audio'), n = visti.length, dentro = path.join(dir, `visto-${n}`), mp3 = path.join(dir, `risposta-${n}.mp3`);
  fs.writeFileSync(dentro, Buffer.from(await parte.arrayBuffer()));
  const formato = run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,sample_rate,channels', '-of', 'csv=p=0', dentro]).trim();
  visti.push({ nome: parte.name, tipo: parte.type, formato, pcm: leggiPcm(run, dentro) });
  if (status !== 200) return { ok: false, status };
  run('ffmpeg', ['-v', 'error', '-y', '-i', dentro, '-af', `volume=0.5${ms ? `,adelay=${ms}` : ''}`, '-c:a', 'libmp3lame', '-b:a', '192k', mp3]);
  const b = fs.readFileSync(mp3);
  return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
};
const senzaDeepFilter = async (dir, fn) => {
  const vecchio = process.env.DEEPFILTER_BIN;
  process.env.DEEPFILTER_BIN = path.join(dir, 'non-esiste');
  azzeraDeepFilter();
  try { await fn(); } finally {
    if (vecchio === undefined) delete process.env.DEEPFILTER_BIN; else process.env.DEEPFILTER_BIN = vecchio;
    azzeraDeepFilter();
  }
};
const cartellaProva = async (fn) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voce-tratti-')); try { await senzaDeepFilter(dir, () => fn(dir)); } finally { fs.rmSync(dir, { recursive: true, force: true }); } };

test('ElevenLabs riceve solo i tratti montati, in FLAC senza perdite, e la voce torna al suo posto al campione', { skip: !conFfmpeg && 'senza ffmpeg' }, () => cartellaProva(async (dir) => {
  const f = path.join(dir, 'a.voce.wav'), pcm = vocePcm(40), visti = [], log = [];
  scriviPcm(run, pcm, f);
  const clips = [clip(5, 3), clip(20.4, 4.2), clip(24.7, 2)];
  assert.equal(await pulisciVoceAsync(f, { run, log: (t) => log.push(t), dir, clips, chiave: 'k', fetch: isolaFinto(dir, visti, { ms: 37 }) }), 'elevenlabs');
  const [v] = visti;
  assert.deepEqual([visti.length, v.nome, v.tipo, v.formato], [1, 'voce.flac', 'audio/flac', 'flac,48000,1']);
  // 9,3 s montati (20,4 → 26,7 è un tratto solo) + 0,5 s ai quattro bordi = 11,3 s invece di 40
  assert.ok(Math.abs(v.pcm.length / SR_VOCE - 11.3) < 0.001, `inviati ${v.pcm.length / SR_VOCE} s`);
  assert.match(log.join('\n'), /inviati 11\.3 s su 40\.0 \(2 tratti, riallineata di 37\.0 ms\)/);
  assert.deepEqual([...v.pcm.subarray(SR_VOCE, SR_VOCE + 50)], [...pcm.subarray(5.5 * SR_VOCE, 5.5 * SR_VOCE + 50)], 'senza perdite: gli stessi campioni della camera');
  const dopo = leggiPcm(run, f);
  assert.equal(dopo.length, pcm.length, 'stessa durata al campione');
  // ogni clip, presa dai tempi del piano, suona la stessa voce di prima: spostamento 0 campioni e somiglianza piena
  for (const c of clips) {
    const da = Math.round(c.audio.start * SR_VOCE), a = da + Math.round(c.end * SR_VOCE);
    assert.equal(ritardo(pcm.subarray(da, a), dopo.subarray(da, a)), 0, `clip a ${c.audio.start} s`);
    let xy = 0, xx = 0, yy = 0;
    for (let i = da; i < a; i++) { xy += pcm[i] * dopo[i]; xx += pcm[i] ** 2; yy += dopo[i] ** 2; }
    assert.ok(xy / Math.sqrt(xx * yy) > 0.98, `clip a ${c.audio.start} s: somiglianza ${(xy / Math.sqrt(xx * yy)).toFixed(3)}`);
  }
  assert.ok(pcm.subarray(30 * SR_VOCE).every((x, i) => x === dopo[30 * SR_VOCE + i]), 'fuori dai tratti la traccia non cambia');
}));

test('render su più macchine: ElevenLabs si chiama una volta, le altre rimettono la stessa voce al campione', { skip: !conFfmpeg && 'senza ffmpeg' }, () => cartellaProva(async (dir) => {
  const prima = path.join(dir, 'prima'), pezzo = path.join(dir, 'pezzo'), cache = path.join(dir, 'cache'), visti = [], log = [];
  for (const d of [prima, pezzo, cache]) fs.mkdirSync(d);
  const pcm = vocePcm(30), clips = [clip(3, 2), clip(12, 5)], opz = { run, log: (t) => log.push(t) };
  for (const d of [prima, pezzo]) scriviPcm(run, pcm, path.join(d, 'a.voce.wav'));
  await pulisciVoceAsync(path.join(prima, 'a.voce.wav'), { ...opz, dir, clips, chiave: 'k', fetch: isolaFinto(dir, visti) });
  const nomi = impaccaVoci({ file: ['a.voce.wav'], media: prima, dir: cache, giro: '7-1', clips, run });
  assert.deepEqual(nomi, ['voce-giro-0.flac', PACCO_VOCE]);
  const f = path.join(pezzo, 'a.voce.wav');
  // il pacco di un altro giro, di un'altra catena o che non copre il piano non si usa: quella macchina pulisce da sé
  assert.equal(voceDelGiro(f, { ...opz, cartella: cache, giro: '8-1', clips }), null);
  assert.equal(voceDelGiro(f, { ...opz, cartella: cache, giro: '7-1', clips, broadcast: true }), null);
  assert.equal(voceDelGiro(f, { ...opz, cartella: cache, giro: '7-1', clips: [clip(20, 2)] }), null);
  assert.equal(voceDelGiro(f, { ...opz, cartella: path.join(dir, 'vuota'), giro: '7-1', clips }), null);
  // micro-salti del critico del gancio dopo il «via»: la stessa clip spezzata in due è ancora coperta
  const spezzate = [clip(3, 1.2), clip(4.2, 0.8), clip(12, 5)];
  assert.equal(voceDelGiro(f, { ...opz, cartella: cache, giro: '7-1', clips: spezzate }), 'elevenlabs');
  assert.equal(visti.length, 1, 'una chiamata sola in tutto il giro');
  const a = leggiPcm(run, path.join(prima, 'a.voce.wav')), b = leggiPcm(run, f);
  for (const c of clips) {
    const da = c.audio.start * SR_VOCE, z = da + c.end * SR_VOCE;
    assert.ok(a.subarray(da, z).every((x, i) => x === b[da + i]), `clip a ${c.audio.start} s: identica sulle due macchine`);
  }
  assert.equal(fs.readFileSync(`${f}.pulita`, 'utf8'), 'elevenlabs');
}));

test('i ripieghi restano: ElevenLabs giù o senza chiave → la traccia intera passa da ffmpeg, coi tempi di prima', { skip: !conFfmpeg && 'senza ffmpeg' }, () => cartellaProva(async (dir) => {
  const clips = [clip(1, 1.5)], visti = [];
  for (const [nome, opz] of [['giu', { chiave: 'k', fetch: isolaFinto(dir, visti, { status: 500 }) }], ['senza', { chiave: '' }]]) {
    fs.mkdirSync(path.join(dir, nome));
    const f = sporco(path.join(dir, nome)), prima = durata(f), log = [];
    assert.equal(await pulisciVoceAsync(f, { run, log: (t) => log.push(t), dir, clips, ...opz }), 'ffmpeg');
    assert.ok(Math.abs(durata(f) - prima) < 0.001);
    assert.ok(Math.abs(volumeFinale(f).lufs + 14) <= 1);
    assert.equal(log.some((t) => /HTTP 500.*ripiego locale/.test(t)), nome === 'giu');
    // anche la voce di ripiego si pulisce una volta sola per giro
    assert.equal(impaccaVoci({ file: ['a.voce.wav'], media: path.dirname(f), dir: path.join(dir, nome), giro: '1-1', clips, run }).length, 2);
  }
  assert.equal(visti.length, 1);
}));

test('«da zero» su più macchine: anche «unisci» legge la cache di questo giro (regia e voce già pulita)', () => {
  const s = fs.readFileSync(new URL('./regista.mjs', import.meta.url), 'utf8');
  assert.match(s, /if \(!DA_ZERO \|\| PEZZO \|\| UNISCI\) rclone\('copy', remote\(SRC_DIR, nome, CACHE\)/);
});
