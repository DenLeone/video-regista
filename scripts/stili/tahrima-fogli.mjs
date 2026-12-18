// blackden-tahrima-v1: foglio contatti dei beat (work/tahrima-beat.jpg), un fotogramma a piena composizione per blocco, per guardare
// tutti i beat di un giro direttamente da Drive. Il fotogramma sta al 70% del blocco (a metà le parole non sono ancora tutte comparse).
// Con un blocco split_scene scrive anche tahrima-contorno-1x1.jpg: testa e spalle ritagliate dal fotogramma NATIVO (1 pixel = 1 pixel, niente
// riduzione), per giudicare a occhio la pulizia del contorno oro attorno a capelli e spalle.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const QUOTA_BLOCCO = 0.7;
export const LATO_1X1 = 800;

/** Il quadrato nativo (px del fotogramma 1080×1920) attorno alla testa e alle spalle: parte poco sopra i capelli, largo LATO_1X1, dentro il fotogramma. */
export function ritaglio1x1(viso, { W = 1080, H = 1920, lato = LATO_1X1 } = {}) {
  const cx = viso ? (viso.sx + viso.dx) / 2 : W / 2;
  const alto = viso ? viso.alto - 120 : H * 0.18;
  const x = Math.round(Math.min(W - lato, Math.max(0, cx - lato / 2)));
  const y = Math.round(Math.min(H - lato, Math.max(0, alto)));
  return { x, y, w: lato, h: lato };
}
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
export async function fogliBeatTahrima({ blocchi, fps, durataSec, entryPoint, propsPath, out, composition = 'ParametricReel', renderStills = null, larghezza = null }) {
  // 16:9 nativo: fotogrammi 1920×1080 → miniature più larghe (480 px), il 9:16 resta a 360
  const orizz = (blocchi || [])[0]?.formato === '16:9';
  larghezza = larghezza ?? (orizz ? 480 : 360);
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
    // ritaglio 1:1 del primo blocco con la persona ritagliata e il contorno (split_scene), dal PNG nativo già renderizzato
    let contorno1x1 = null;
    const i = (blocchi || []).findIndex((b) => b.beat === 'split_scene');
    if (i >= 0) {
      const r = ritaglio1x1(blocchi[i].viso, orizz ? { W: 1920, H: 1080 } : {});
      contorno1x1 = path.join(path.dirname(path.resolve(out)), 'tahrima-contorno-1x1.jpg');
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', path.join(dir, `${String(i).padStart(3, '0')}.png`), '-vf', `crop=${r.w}:${r.h}:${r.x}:${r.y}`, '-frames:v', '1', '-q:v', '2', contorno1x1], { stdio: 'pipe' });
    }
    return { out, quadri, contorno1x1 };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
