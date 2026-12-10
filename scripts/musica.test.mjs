// 🎵 musica SEMPRE (7/12): richiesta, scelta per stile (prefisso, catalogo, riserva), catalogo coi rinominati, entrata, loop e fade
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { aggiornaCatalogo, argomentiMusica, richiestaMusica, SCAVO_VOCE, scegliMusica } from './musica.mjs';
import { curvaMusica } from './mix-finale.mjs';
import * as volumi from '../src/volumi.ts';

const STILI = [...JSON.parse(fs.readFileSync(new URL('./stili-base.json', import.meta.url), 'utf8')).map((s) => s.nome), 'Ultra', 'Ultron', 'Viral', 'Elaborato'];
const CATALOGO = {
  'cinematico_notte.mp3': { durata: 120, bpm: 82, energia: -16, brillantezza: 0.28, entrata: 1.2 },
  'kal_spinta.mp3': { durata: 95, bpm: 128, energia: -9, brillantezza: 0.62, entrata: 0 },
  'unboxing_carta.wav': { durata: 60, bpm: 118, energia: -11, brillantezza: 0.5, entrata: 0.4 },
  'neutro_base.m4a': { durata: 150, bpm: 100, energia: -13, brillantezza: 0.4, entrata: 0 },
  'Torque Mode.mp3': { durata: 140, bpm: 140, energia: -8, brillantezza: 0.7, entrata: 2 },
};
// una cartella vecchia, senza prefissi: decidono le misure
const SENZA_PREFISSI = {
  'traccia lenta.mp3': { durata: 100, bpm: 78, energia: -17, brillantezza: 0.25 },
  'traccia veloce.mp3': { durata: 100, bpm: 132, energia: -9, brillantezza: 0.65 },
  'traccia media.mp3': { durata: 100, bpm: 112, energia: -20, brillantezza: 0.5 },
};

test('musica SEMPRE: richiesta di base per ogni brief; «Musica: no» (o «senza musica») la spegne', () => {
  for (const b of ['', 'Stile: Kal', 'video sul microfono, ritmo serrato', 'Musica: sì']) assert.deepEqual(richiestaMusica(b), {}, b);
  for (const b of ['Musica: no', 'musica: NO', 'Stile: Kal\nMusica: no', 'senza musica', 'niente musica']) assert.equal(richiestaMusica(b), null, b);
  // 9/12: «Motion graphic: no» a capo «Musica: ElevenLabs» non spegne la musica
  assert.deepEqual(richiestaMusica('Motion graphic: no\nMusica: ElevenLabs'), { nome: 'ElevenLabs' });
  assert.deepEqual(richiestaMusica('Musica: Torque Mode'), { nome: 'Torque Mode' });
  assert.deepEqual(richiestaMusica('Mood: cinematico'), { nome: 'cinematico' });
});

test('musica SEMPRE: ogni stile (base, Ultra, Ultron, su misura) trova un brano, anche senza prefissi né neutro_', () => {
  for (const stile of STILI) {
    for (const cat of [CATALOGO, SENZA_PREFISSI, { 'qualcosa.mp3': { durata: 30, bpm: 90, energia: -30, brillantezza: 0.1 } }]) {
      const s = scegliMusica(cat, { stile });
      assert.ok(s && cat[s.nome], `${stile}: nessun brano`);
    }
  }
  assert.equal(scegliMusica({}, { stile: 'Kal' }), null, 'cartella vuota: null (la nota lo dice)');
});

test('scelta: a) brief per nome o mood, b) prefisso dello stile, con la scelta dell\'AI dentro il gruppo giusto', () => {
  assert.deepEqual(scegliMusica(CATALOGO, { richiesto: 'torque mode', stile: 'Cinematico' }), { nome: 'Torque Mode.mp3', come: 'brief' });
  assert.deepEqual(scegliMusica(CATALOGO, { richiesto: 'cinematico', stile: 'Kal' }), { nome: 'cinematico_notte.mp3', come: 'nome' });
  assert.deepEqual(scegliMusica(CATALOGO, { stile: 'Cinematico' }), { nome: 'cinematico_notte.mp3', come: 'nome' });
  assert.equal(scegliMusica(CATALOGO, { stile: 'Kal' }).nome, 'kal_spinta.mp3');
  assert.equal(scegliMusica(CATALOGO, { stile: 'KalOrizzontale' }).come, 'nome');
  // l'AI (tono del parlato) sceglie tra i brani col prefisso giusto
  assert.deepEqual(scegliMusica(CATALOGO, { stile: 'Kal', dellAI: 'unboxing_carta' }), { nome: 'unboxing_carta.wav', come: 'nome' });
  // ...ma non porta fuori dal mood dello stile
  assert.equal(scegliMusica(CATALOGO, { stile: 'Cinematico', dellAI: 'kal_spinta.mp3' }).nome, 'cinematico_notte.mp3');
  // stile su misura: il suo nome come prefisso
  assert.deepEqual(scegliMusica({ ...CATALOGO, 'viral_uno.mp3': { durata: 60, bpm: 120, energia: -10 } }, { stile: 'Viral' }), { nome: 'viral_uno.mp3', come: 'nome' });
});

test('scelta: c) senza prefissi decidono le misure del catalogo; d) riserva neutro_*, se no il brano più medio', () => {
  assert.deepEqual(scegliMusica(SENZA_PREFISSI, { stile: 'Cinematico' }), { nome: 'traccia lenta.mp3', come: 'catalogo' });
  assert.deepEqual(scegliMusica(SENZA_PREFISSI, { stile: 'Kal' }), { nome: 'traccia veloce.mp3', come: 'catalogo' });
  assert.deepEqual(scegliMusica(CATALOGO, { stile: 'Elaborato' }), { nome: 'neutro_base.m4a', come: 'riserva' });
  assert.equal(scegliMusica(SENZA_PREFISSI, { stile: 'Elaborato' }).come, 'riserva');
  assert.deepEqual(scegliMusica(SENZA_PREFISSI, { stile: 'Elaborato', dellAI: 'traccia media' }), { nome: 'traccia media.mp3', come: 'ai' });
});

test('catalogo: un brano rinominato su Drive tiene le sue misure (per ID o dimensione), i tolti escono, i nuovi si analizzano', () => {
  const prima = {
    'vecchio nome.mp3': { bpm: 90, dimensione: 100, id: 'A' },
    'senza id.mp3': { bpm: 120, dimensione: 555 },
    'tolto.mp3': { bpm: 70, dimensione: 9, id: 'Z' },
    'uguale.mp3': { bpm: 100, dimensione: 7, id: 'U' },
  };
  const r = aggiornaCatalogo(prima, [
    { Name: 'cinematico_vecchio nome.mp3', Size: 100, ID: 'A' },
    { Name: 'kal_senza id.mp3', Size: 555, ID: 'B' },
    { Name: 'uguale.mp3', Size: 7, ID: 'U' },
    { Name: 'nuovo.mp3', Size: 42, ID: 'N' },
  ]);
  assert.equal(r.rinominati, 2);
  assert.equal(r.tolti, 1);
  assert.deepEqual(r.daAnalizzare.map((b) => b.Name), ['nuovo.mp3']);
  assert.deepEqual(Object.keys(r.catalogo).sort(), ['cinematico_vecchio nome.mp3', 'kal_senza id.mp3', 'uguale.mp3']);
  assert.deepEqual([r.catalogo['cinematico_vecchio nome.mp3'].bpm, r.catalogo['kal_senza id.mp3'].bpm, r.catalogo['kal_senza id.mp3'].id], [90, 120, 'B']);
  // il nuovo nome trova subito il suo mood
  assert.equal(scegliMusica({ ...r.catalogo, 'altro.mp3': { bpm: 130, energia: -9 } }, { stile: 'Cinematico' }).nome, 'cinematico_vecchio nome.mp3');
});

test('brano pronto: parte da «entrata», si taglia alla durata esatta o si ripete con dissolvenza incrociata', () => {
  const lungo = argomentiMusica({ sorgente: 'a.mp3', uscita: 'm.m4a', entrata: 1.2, durata: 120, serve: 40 });
  assert.equal(lungo.copie, 1);
  assert.match(lungo.args.join(' '), /-ss 1\.2 -i a\.mp3 -filter_complex \[0:a\]aformat=[^;]*\[c0\];\[c0\]atrim=duration=40,loudnorm=I=-18/);
  assert.doesNotMatch(lungo.args.join(' '), /acrossfade/);
  const corto = argomentiMusica({ sorgente: 'a.mp3', uscita: 'm.m4a', entrata: 0, durata: 20, serve: 50 });
  // 20 + 18 + 18 ≥ 50: tre copie, due dissolvenze da 2 s
  assert.equal(corto.copie, 3);
  assert.equal((corto.args.join(' ').match(/acrossfade=d=2:/g) || []).length, 2);
});

const conFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
test('brano pronto con ffmpeg vero: niente silenzio iniziale, loop senza buchi, durata esatta', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'musica-'));
  const sorgente = path.join(dir, 'brano.wav');
  // 1,5 s di silenzio, poi 6 s di tono: entrata 1,5
  spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `aevalsrc='0.3*sin(2*PI*220*t)*gte(t,1.5)':s=48000:d=7.5`, sorgente]);
  const uscita = path.join(dir, 'musica.m4a');
  const { args, copie } = argomentiMusica({ sorgente, uscita, entrata: 1.5, durata: 7.5, serve: 20 });
  assert.ok(copie >= 4);
  assert.equal(spawnSync('ffmpeg', args).status, 0);
  const durata = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', uscita], { encoding: 'utf8' }).stdout);
  assert.ok(Math.abs(durata - 20) < 0.1, `durata ${durata}`);
  // volume a finestre di 0,25 s: nessuna finestra in silenzio (né all'inizio né nelle giunture)
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', uscita, '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'], { maxBuffer: 1 << 26 });
  const x = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 4);
  const fin = 2000;
  let minimo = Infinity;
  for (let i = 0; i + fin <= x.length - 4000; i += fin) { let s = 0; for (let k = i; k < i + fin; k++) s += x[k] * x[k]; minimo = Math.min(minimo, Math.sqrt(s / fin)); }
  assert.ok(minimo > 0.03, `una finestra quasi muta (rms ${minimo.toFixed(3)})`);
});

test('fade: ingresso in 0,5 s; col parlato taglio secco prima della fine (Style Guide 5.3); senza voce sfuma negli ultimi 2 s', () => {
  const conVoce = { volume: 0.35, parlato: [[0.5, 8]], sidechain: true };
  assert.ok(Math.abs(volumi.volumeMusica(0.25, conVoce, 10) - 0.35 * 0.5) < 1e-9);
  assert.equal(volumi.volumeMusica(0.5, conVoce, 10), 0.35);
  assert.equal(volumi.volumeMusica(6.8, conVoce, 10), 0, 'taglio secco 1,2 s prima della fine della voce');
  assert.ok(volumi.volumeMusica(6.7, conVoce, 10) > 0);
  const senzaVoce = { volume: 1, parlato: [] };
  assert.equal(volumi.volumeMusica(5, senzaVoce, 10), 1);
  assert.ok(Math.abs(volumi.volumeMusica(9, senzaVoce, 10) - 0.5) < 1e-9, 'a metà della sfumatura');
  assert.equal(volumi.volumeMusica(10, senzaVoce, 10), 0);
  assert.match(curvaMusica(senzaVoce, 10), /min\(1,t\/0\.5\)\*max\(0,min\(1,\(10-t\)\/2\)\)/);
  assert.match(curvaMusica(conVoce, 10), /^lt\(t,6\.8\)\*.*min\(1,t\/0\.5\)$/);
});

test('scavo per la voce (7/12): −5 dB a 2200 Hz con Q 1, solo se c\'è il parlato; i bassi restano', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  assert.deepEqual(SCAVO_VOCE, { f: 2200, q: 1, g: -5 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scavo-'));
  const sorgente = path.join(dir, 'brano.wav');
  spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `aevalsrc='0.2*sin(2*PI*200*t)+0.2*sin(2*PI*2200*t)':s=48000:d=6`, sorgente]);
  const rapporto = (voce) => {
    const uscita = path.join(dir, `m-${voce}.m4a`);
    const { args } = argomentiMusica({ sorgente, uscita, durata: 6, serve: 6, voce });
    assert.equal(args.join(' ').includes('equalizer=f=2200:t=q:w=1:g=-5'), voce);
    assert.equal(spawnSync('ffmpeg', args).status, 0);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', '1', '-t', '4', '-i', uscita, '-ac', '1', '-f', 'f32le', '-'], { maxBuffer: 1 << 26 });
    const x = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 4);
    const goertzel = (hz) => { let re = 0, im = 0; for (let i = 0; i < x.length; i++) { const a = 2 * Math.PI * hz * i / 48000; re += x[i] * Math.cos(a); im += x[i] * Math.sin(a); } return Math.hypot(re, im); };
    return 20 * Math.log10(goertzel(2200) / goertzel(200));
  };
  const scavato = rapporto(true) - rapporto(false);
  assert.ok(scavato < -4 && scavato > -6, `2200 Hz rispetto ai 200 Hz: ${scavato.toFixed(1)} dB`);
});
