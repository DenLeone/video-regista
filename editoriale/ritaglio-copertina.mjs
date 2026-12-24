// ✂️ Il ritaglio che vede il lettore (12/12): in copertina la foto riempie la pagina 1080×1350 (4:5) e i lati di una foto orizzontale vanno persi. Gemini deve
// giudicare ciò che resta, non la foto intera: un collage orizzontale a 3 personaggi, visto intero, sembra perfetto; tagliato ai lati lascia un volto solo.
// Il ritaglio si fa con ffmpeg (già sul runner; sharp non è installato). Senza ffmpeg si restituisce l'immagine intera e il prompt lo dice.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const ASPETTO_COPERTINA = { w: 4, h: 5 };
/** Il filtro ffmpeg del ritaglio centrato 4:5 (se la foto è già più stretta si taglia in altezza). */
export const FILTRO_4_5 = "crop='if(gt(iw/ih,4/5),ih*4/5,iw)':'if(gt(iw/ih,4/5),ih,iw*5/4)'";

/** Il filtro ffmpeg di un taglio di immagini.mjs ({ x, y, w, h } in frazioni della foto). */
export const filtroTaglio = (t) => { const f = (v) => Math.max(0, Math.min(1, v)).toFixed(4); return `crop=iw*${f(t.w)}:ih*${f(t.h)}:iw*${f(t.x)}:ih*${f(t.y)}`; };

/** data URI → data URI del ritaglio che andrà in pagina (`taglio`), o di quello centrato 4:5; null se non si riesce (ffmpeg assente o immagine illeggibile). */
export function ritagliaCentrale(dataUri, { ffmpeg = 'ffmpeg', taglio = null } = {}) {
  const m = /^data:(image\/(jpeg|png|webp));base64,(.+)$/.exec(String(dataUri || ''));
  if (!m) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cop-'));
  try {
    const ingresso = path.join(dir, `in.${m[2] === 'jpeg' ? 'jpg' : m[2]}`);
    const uscita = path.join(dir, 'out.jpg');
    fs.writeFileSync(ingresso, Buffer.from(m[3], 'base64'));
    execFileSync(ffmpeg, ['-y', '-v', 'error', '-i', ingresso, '-vf', taglio ? filtroTaglio(taglio) : FILTRO_4_5, '-frames:v', '1', '-q:v', '3', uscita], { stdio: ['ignore', 'ignore', 'pipe'] });
    return `data:image/jpeg;base64,${fs.readFileSync(uscita).toString('base64')}`;
  } catch { return null; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
