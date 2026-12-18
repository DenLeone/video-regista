// blackden-tahrima-v1: foglio contatti dei beat (work/tahrima-beat.jpg), un fotogramma a piena composizione per blocco, per guardare
// tutti i beat di un giro direttamente da Drive. Il fotogramma sta al 70% del blocco (a metà le parole non sono ancora tutte comparse).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const QUOTA_BLOCCO = 0.7;
const FONT = ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'C:/Windows/Fonts/arialbd.ttf'].find((p) => fs.existsSync(p));

/** Un fotogramma per blocco: [{ i, frame, sec, beat, chiave }], dentro la durata. */
export function frameBeat(blocchi, fps, durataSec, q = QUOTA_BLOCCO) {
  const ultimo = Math.max(0, Math.round(durataSec * fps) - 1);
  return (blocchi || []).map((b, i) => {
    const sec = b.startSec + Math.max(0, b.resetSec - b.startSec) * q;
    return { i, frame: Math.min(ultimo, Math.max(0, Math.round(sec * fps))), sec: +sec.toFixed(2), beat: b.beat, chiave: b.chiave?.testo };
  });
}

/** Renderizza i fotogrammi con UN solo Chromium (renderStillsInsieme del QA visivo) e li mette in fila in un JPG (5 per riga, numero di blocco sopra). */
export async function fogliBeatTahrima({ blocchi, fps, durataSec, entryPoint, propsPath, out, composition = 'ParametricReel', renderStills = null, larghezza = 360 }) {
  const quadri = frameBeat(blocchi, fps, durataSec);
  if (!quadri.length) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahrima-beat-'));
  try {
    const targets = quadri.map((q) => ({ frame: q.frame, outPng: path.join(dir, `${String(q.i).padStart(3, '0')}.png`) }));
    const render = renderStills || (await import('./qa-visivo.mjs')).renderStillsInsieme;
    await render({ entryPoint, composition, propsPath, targets });
    const righe = Math.ceil(quadri.length / 5);
    const etichetta = FONT ? `,drawtext=fontfile='${FONT.replace(/:/g, '\\:')}':text='%{n}':x=8:y=8:fontsize=30:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=5` : '';
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', '1', '-i', path.join(dir, '%03d.png'), '-vf', `scale=${larghezza}:-2${etichetta},tile=5x${righe}:padding=4:color=black`,
      '-frames:v', '1', '-q:v', '3', path.resolve(out)], { stdio: 'pipe' });
    return { out, quadri };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
