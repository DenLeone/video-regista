// 🥊 Sfida dei ganci: scelta delle aperture, props delle teste, giunte vere con ffmpeg. Frasi e numeri inventati.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { argomentiSfida, argomentiSuoni, clipDellaSfida, musicaSpostata, nonSiPuo, propsCorpo, propsTesta, scegliAperture, trovaDetto, vuoleSfida } from './sfida-ganci.mjs';

// una parola ogni 0,4 s, 0,6 s tra una frase e l'altra
function piano() {
  const parole = []; let t = 0;
  for (const f of ['Questa lampada segue il sole da sola.', 'Io la uso ogni sera sul tavolo.', 'E poi la giro verso il muro.', 'Consuma soltanto 7 watt a serata intera.', 'Il difetto vero è il cavo corto.', 'Questo però lo capisci dopo una settimana.', 'La base pesa quasi quanto il tavolo.', 'Tu la metteresti sulla tua scrivania?']) {
    for (const w of f.split(' ')) { parole.push({ w, at: +t.toFixed(2), dur: 0.35 }); t += 0.4; }
    t += 0.6;
  }
  const clips = [{ file: 'v.mp4', start: 10, end: 18 }, { file: 'b1.mp4', start: 0, end: 2, broll: true }, { file: 'v.mp4', start: 20, end: 24 }, { file: 'b2.mp4', start: 1, end: 3, broll: true }, { file: 'v.mp4', start: 24, end: 24 + t - 16 }];
  return { fps: 30, parole, clips };
}
const buone = [{ detto: 'Consuma soltanto 7 watt', titolo: 'Solo 7 watt', oro: '7' }, { detto: 'Il difetto vero è il cavo corto', titolo: 'Il suo difetto', oro: 'difetto' }];
const scelta = (x) => scegliAperture(piano(), { sfida_ganci: x });

test('si accende solo quando il brief lo dice', () => {
  for (const b of ['Stile: x. Sfida ganci: sì', 'sfida dei ganci: si.']) assert.ok(vuoleSfida(b), b);
  for (const b of ['', undefined, 'Sfida ganci: no', 'Sfida ganci: silenzio', '3 ganci: sì']) assert.ok(!vuoleSfida(b), String(b));
});

test('due aperture vere: frasi intere dette nel video, la C con immagini del girato', () => {
  const { aperture: [b, c], avvisi } = scelta(buone);
  assert.deepEqual([b.lettera, b.tipo, b.titolo, b.oro, c.lettera, c.tipo], ['B', 'frase', 'Solo 7 watt', '7', 'C', 'immagini']);
  assert.deepEqual(c.immagini, [1, 3]); assert.deepEqual(avvisi, []);
  const p = piano().parole, k = trovaDetto(p, 'soltanto 7 watt'); // un pezzo di frase si allarga alla frase intera
  assert.deepEqual([p[k.a].w, p[k.b - 1].w], ['Consuma', 'intera.']);
});

test('una promessa che il video non mantiene non passa, e gli avvisi non contengono le frasi', () => {
  for (const [x, perche] of [
    [{ detto: 'Costa quanto un caffè', titolo: 'Come un caffè' }, /non è nel montato/], [{ ...buone[0], titolo: 'Solo 5 watt' }, /cifra/],
    [{ detto: 'Questa lampada segue il sole', titolo: 'Segue il sole' }, /inizio/], [{ detto: 'Tu la metteresti sulla tua scrivania', titolo: 'Tu la vuoi' }, /chiusura/],
    [{ detto: 'Questo però lo capisci dopo una settimana', titolo: 'Dopo una settimana' }, /rimanda/], [{ ...buone[0], titolo: '' }, /titolo/], [{ ...buone[0], titolo: 'uno due tre quattro cinque sei sette' }, /titolo/],
  ]) {
    const r = scelta([x]);
    assert.equal(r.aperture.length, 0, x.titolo); assert.match(r.avvisi[0], perche); assert.ok(!r.avvisi.join().includes(x.detto));
  }
  assert.equal(scelta([buone[0], buone[0], buone[1]]).aperture.length, 2, 'la stessa frase due volte conta una');
  assert.deepEqual(scegliAperture(piano(), {}).aperture, []);
});

const props = (p) => { let t = 0; return { fps: 30, clips: p.clips.map((c, index) => { const durSec = c.end - c.start, x = { index, src: c.file, start: c.start, end: c.end, fromSec: t, durSec }; t += durSec; return x; }), words: p.parole.map((w) => ({ text: w.w, startSec: w.at, endSec: w.at + w.dur })), hook: { text: 'Gancio A', accentWords: ['A'], startSec: 0, endSec: 2.4 }, cards: [1], moduli: [1], punchIns: [1], musica: 'm' }; };

test('testa: la voce è quella della frase, le immagini la coprono tutta, il corpo perde solo il titolo', () => {
  const p = piano(), pp = props(p), { aperture } = scelta(buone);
  for (const ap of aperture) {
    const t = propsTesta(pp, ap), voce = t.clips.filter((c) => !c.muto), foto = t.clips.filter((c) => c.muto);
    assert.equal(t.hook.text, ap.titolo); assert.equal(t.musica, null); assert.equal(t.cards.length, 0);
    assert.ok(Math.abs(voce.reduce((s, c) => s + c.durSec, 0) - t.durationSec) < 0.01);
    const c0 = pp.clips.find((c) => c.index === voce[0].index); // stesso istante del girato
    assert.ok(Math.abs(voce[0].start - (c0.start + ap.da - c0.fromSec)) < 0.002);
    assert.ok(t.words[0].startSec >= 0 && t.words.at(-1).endSec <= t.durationSec);
    if (ap.immagini.length) { assert.equal(foto[0].fromSec, 0); assert.ok(Math.abs(foto.at(-1).fromSec + foto.at(-1).durSec - t.durationSec) < 0.002); }
  }
  const c = propsCorpo(pp);
  assert.equal(c.frame, 72); assert.ok(c.props.hook.startSec > 1000); assert.deepEqual(c.props.clips, pp.clips);
  assert.ok(clipDellaSfida(p, aperture).has(1));
  assert.equal(nonSiPuo(pp), ''); assert.ok(nonSiPuo({ ...pp, tahrima: {} })); assert.ok(nonSiPuo({ ...pp, hook: null }));
  assert.deepEqual(musicaSpostata({ file: 'x', parlato: [[0, 5]] }, 3).parlato, [[0, 2.95], [3, 8]]);
});

test('giunte vere: durata giusta, colori nell\'ordine giusto, voce del corpo al suo posto', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfida-')), f = (n) => path.join(dir, n), ff = (...a) => execFileSync('ffmpeg', a, { stdio: 'pipe' });
  try {
    // il principale tace fino a 2 s, poi un tono: nella versione nuova deve partire a 2 s + la testa
    const finto = (n, colore, s, audio) => ff('-y', '-v', 'error', '-f', 'lavfi', '-i', `color=${colore}:s=108x192:r=30:d=${s}`, '-f', 'lavfi', '-i', audio, '-t', String(s), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f(n));
    const tono = 'aevalsrc=if(gte(t\\,2)\\,0.5*sin(2*PI*440*t)\\,0):s=48000';
    finto('testa.mp4', 'red', 1.5, 'anullsrc=r=48000:cl=stereo'); finto('corpo.mp4', 'green', 1, tono); finto('principale.mp4', 'blue', 4, tono);
    ff(...argomentiSfida({ testa: f('testa.mp4'), frameTesta: 45, corpo: f('corpo.mp4'), frame: 30, principale: f('principale.mp4'), out: f('out.mp4'), bitrate: '1M' }));
    const n = execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', f('out.mp4')]).toString();
    assert.equal(parseInt(n, 10), 45 + 120);
    const rgb = execFileSync('ffmpeg', ['-v', 'error', '-i', f('out.mp4'), '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    const colore = (i) => ['r', 'g', 'b'][[0, 1, 2].reduce((m, k) => (rgb[i * 3 + k] > rgb[i * 3 + m] ? k : m), 0)];
    assert.deepEqual([0, 44, 45, 74, 75, 164].map(colore), ['r', 'r', 'g', 'g', 'b', 'b']);
    const sil = spawnSync('ffmpeg', ['-i', f('out.mp4'), '-af', 'silencedetect=n=-30dB:d=0.5', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
    assert.ok(Math.abs(Number(/silence_end: ([\d.]+)/.exec(sil)[1]) - 3.5) < 0.03, 'audio fuori sincrono');
    ff('-y', '-v', 'error', '-i', f('principale.mp4'), '-vn', f('s.wav')); ff(...argomentiSuoni(f('s.wav'), 1.5, f('s2.wav')));
    assert.ok(Math.abs(Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f('s2.wav')])) - 5.5) < 0.05);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
