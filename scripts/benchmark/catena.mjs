// 🧪 La catena del parlato come la fa il montaggio: trascrizione finta → frasi() → risolviRegia() → audio come lo suona ParametricReel → mix finale.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { frasi, inviluppo, limitaParoleAlSuono, silenziSorgente } from '../audio.mjs';
import { risolviRegia, sequenzaDiscorso } from '../regia.mjs';
import { profiloTaglio } from '../taglio.mjs';
import { finestraAudio } from '../../src/motion/audio.ts';
import { COPIONE, comeTrascritte, scriviWav, sintetizza, SR } from './voce-finta.mjs';

export const FPS = 30;
export function preparaMateriale(dir, copione = COPIONE, opz = {}) {
  const v = sintetizza(copione, opz), wav = path.join(dir, 'voce.wav');
  scriviWav(wav, v.pcm);
  const db = inviluppo(wav), taglio = profiloTaglio({ ritmo: 'serrato' });
  const parole = limitaParoleAlSuono(comeTrascritte(v.parole, opz), db);
  const fr = frasi(parole, db, v.durata, { maxDur: 3, minDur: 0.6, pausaMax: taglio.pausaMax, attacco: taglio.attacco, coda: taglio.coda, tagliaPause: true, allineate: true }).map((x) => ({ ...x, principale: 'A' }));
  const analisi = { fps: FPS, cartella: 'prova', frasi: fr, taglio, modoDiscorso: true,
    sorgenti: [{ id: 'A', file: 'a.mp4', voce: 'voce.wav', principale: true, tipo: 'video', durata: v.durata, orient: 'v', parole, silenzi: silenziSorgente(db) }] };
  return { verita: v, wav, db, analisi };
}
export function montaDiscorso(analisi) {
  const d = sequenzaDiscorso(analisi, { forte: true });
  return risolviRegia({ discorso: true, titolo: 'Prova', sequenza: d.sequenza }, structuredClone(analisi)).piano;
}
/** L'audio dei giunti come lo suona il motore (ClipAudio + finestraAudio): inizio arrotondato al fotogramma, volume a gradini di un fotogramma */
export function suonaComeRemotion(clips, pcm, fps = FPS) {
  const passo = SR / fps, tot = clips.reduce((t, c) => t + c.end - c.start, 0), out = new Float32Array(Math.round(tot * SR));
  let t = 0;
  for (const c of clips) {
    const len = Math.max(1, Math.round((c.end - c.start) * fps)), w = finestraAudio(len, fps, null), da = Math.round(c.audio.start * fps), su = Math.round(t * fps);
    for (let fr = 0; fr < w.durata; fr++) { const g = w.volume(fr); for (let j = 0; j < passo; j++) { const i = (su + fr) * passo + j, k = (da + fr) * passo + j; if (i < out.length && k < pcm.length) out[i] += pcm[k] * g; } }
    t += c.end - c.start;
  }
  return out;
}
/** un mp4 di soli fotogrammi neri con questa voce, per provare mix e controlli */
export function comeVideo(wav, fuori, durata) {
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=black:s=108x192:r=${FPS}:d=${durata}`, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'pcm_s16le', '-f', 'mov', fuori]);
}
export function leggiPcm(file) {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}
export const pulisci = (dir) => fs.rmSync(dir, { recursive: true, force: true });
