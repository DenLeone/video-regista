// 🎙️ La voce del montato in una traccia sola (31/12, stile eterno-v1). Remotion sfuma i giunti a gradini di un fotogramma: con un ronzio sotto si sente
// un clic. Qui i giunti si cuciono al campione, con una sfumatura di 15 ms a potenza costante, poi si toglie il rimbombo e si tiene ferma la dinamica.
// Il file dura quanto il video: ogni clip lo suona dal suo punto sulla linea del tempo, e tra due clip di fila non succede niente.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';

export const VOCE_MONTATA = 'voce_montata.wav', SR = 48000;
export const MASTER = { passaAlto: 75, lufs: -23, chiusura: 0.03, sfuma: 0.015 }; // −23 = il livello su cui è tarata la musica (VOCE_RIF di mix-finale.mjs)

const leggi = (file, da, dur) => { // solo il pezzo che serve: la voce intera può durare mezz'ora
  const b = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(Math.max(0, da)), '-t', String(dur), '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)));
};
const attaccate = (a, b, F) => a?.audio && b?.audio && a.audio.file === b.audio.file && Math.abs(a.audio.start + a.end - a.start - b.audio.start) < F / 4;

/** I giunti dove la voce salta da un punto all'altro (secondi sulla linea del tempo); quelli di una corsa sola non contano */
export function giuntiVoce(clips, fps = 30) {
  let t = 0; const out = [];
  clips.forEach((c, i) => { t += c.end - c.start; const d = clips[i + 1]; if (d && (c.audio || d.audio) && !attaccate(c, d, 1 / fps)) out.push(+t.toFixed(4)); });
  return out;
}
/**
 * Cuce la voce delle clip in un Float32Array a 48 kHz. `sfuma` in secondi (o { "<secondo del giunto>": secondi } per allungarne uno).
 * Una clip senza voce a parte (muta, o col suo audio) lascia silenzio: quella la suona ancora Remotion
 */
export function cuciVoce(clips, dove, { fps = 30, sfuma = MASTER.sfuma, sfume = {} } = {}) {
  const out = new Float32Array(Math.round(clips.reduce((t, c) => t + c.end - c.start, 0) * SR));
  const corse = []; let t = 0;
  clips.forEach((c, i) => {
    const d = c.end - c.start;
    if (c.audio && !c.muto) { if (corse.length && corse.at(-1).i === i - 1 && attaccate(clips[i - 1], c, 1 / fps)) Object.assign(corse.at(-1), { i, dur: corse.at(-1).dur + d }); else corse.push({ i, t, file: c.audio.file, da: c.audio.start, dur: d }); }
    t += d;
  });
  for (const r of corse) {
    const file = dove(r.file); if (!file) continue;
    const mezza = (x) => (sfume[+x.toFixed(4)] ?? sfuma) / 2, prima = Math.min(mezza(r.t), r.da), dopo = mezza(r.t + r.dur);
    const n1 = Math.round(prima * SR), n2 = Math.round(dopo * SR), corpo = Math.round(r.dur * SR), pcm = leggi(file, r.da - n1 / SR, (n1 + corpo + n2) / SR + 0.02), su = Math.round(r.t * SR) - n1;
    for (let j = 0; j < n1 + corpo + n2 && j < pcm.length; j++) {
      const k = su + j; if (k < 0 || k >= out.length) continue;
      const a = n1 ? Math.min(1, (j + 0.5) / (2 * n1)) : 1, z = n2 ? Math.min(1, (n1 + corpo + n2 - j - 0.5) / (2 * n2)) : 1;
      out[k] += pcm[j] * Math.sin(Math.min(a, z) * Math.PI / 2);
    }
  }
  return out;
}
export function scriviWav(file, pcm) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, b);
}
const lufs = (file) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }); return Number(/I:\s*(-?[\d.]+) LUFS/.exec((r.stderr || '').split('Summary:').pop())?.[1]); };
/** Passa-alto (rimbombo, urti sul tavolo), livello fisso, compressione leggera, ultimi 30 ms sfumati. La durata non cambia */
export function masterVoce(da, a, { compressa = true } = {}) {
  const dur = (fs.statSync(da).size - 44) / 2 / SR, l = lufs(da), g = Number.isFinite(l) && l > -65 ? Math.max(-24, Math.min(24, MASTER.lufs - l)) : 0;
  const f = [`highpass=f=${MASTER.passaAlto}:p=2`, `highpass=f=${MASTER.passaAlto}:p=2`, `volume=${g.toFixed(2)}dB`,
    ...(compressa ? ['acompressor=threshold=-24dB:ratio=2:attack=8:release=160:knee=4:makeup=1.12'] : []), `afade=t=out:st=${Math.max(0, dur - MASTER.chiusura).toFixed(4)}:d=${MASTER.chiusura}`];
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', da, '-af', f.join(','), '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', a], { stdio: ['ignore', 'pipe', 'pipe'] });
  return { lufsPrima: l, guadagnoDb: +g.toFixed(1) };
}
/** Le clip dei props suonano la traccia unica. Il piano non si tocca: DaVinci e la consegna vogliono ancora il girato vero */
export const suonaMontata = (clips, file = VOCE_MONTATA) => clips.map((c) => (c.audio && !c.muto ? { ...c, audio: { file, start: c.fromSec }, jl: undefined } : c));
