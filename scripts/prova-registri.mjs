// Ramo usa e getta: registri e piani delle prove come pagine di testo in un mp4 su Drive (si leggono in privato con «guarda»). Nel log solo numeri.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const rc = (...a) => execFileSync('rclone', a, { encoding: 'utf8', maxBuffer: 1 << 28 }), leggi = (p) => { try { return JSON.parse(rc('cat', `gdrive:${p}`)); } catch { return null; } };
export default function registri({ giri, togli = '' }, { OUT, SCARICO }) {
  let righe = [];
  for (const g of giri) for (const f of rc('lsf', 'gdrive:12 · Risorse/_registri', '--files-only', '--include', `registro-regista-${g}-*-{monta,unisci}.txt`).split('\n').filter(Boolean).sort()) {
    const t = rc('cat', `gdrive:12 · Risorse/_registri/${f}`).split('\n').filter((r) => r.trim() && !(togli && new RegExp(togli, 'i').test(r))); righe.push(`##### ${f} (${t.length})`, ...t);
  }
  for (const n of rc('lsf', '--dirs-only', 'gdrive:02 · Fatti').split('\n').filter((x) => /Prova motore/.test(x)).sort()) {
    const d = `02 · Fatti/${n.replace(/\/$/, '')}/_regista`, p = leggi(`${d}/piano.json`), r = leggi(`${d}/regia.json`), t = leggi(`${d}/tempi.json`);
    for (const [k, v] of Object.entries(t?.dentro || {})) console.log('[prova] fatto', `${k} ${v} s`);
    righe.push(`##### PIANO ${n}`, JSON.stringify(t), 'KW ' + JSON.stringify(p?.keywords), 'ICONE ' + JSON.stringify(p?.icone), 'NOTE ' + (r?.note || ''), 'TESTO ' + (p?.testo || ''));
  }
  righe = righe.flatMap((r) => r.replace(/\t/g, ' ').match(/.{1,100}/gu) || []); console.log('[prova] fatto', `righe ${righe.length}`);
  const N = 78, D = path.join(SCARICO, 'reg'); fs.mkdirSync(D, { recursive: true }); const pag = Math.min(24, Math.ceil(righe.length / N));
  for (let i = 0; i < pag; i++) { const f = path.join(D, `${i}.txt`); fs.writeFileSync(f, righe.slice(i * N, (i + 1) * N).join('\n'));
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=white:s=640x1138', '-vf', `drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf:textfile=${f}:expansion=none:fontsize=10.5:fontcolor=black:x=4:y=4:line_spacing=2`, '-frames:v', '1', path.join(D, `p${String(i).padStart(2, '0')}.png`)]); }
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', '4', '-i', path.join(D, 'p%02d.png'), '-c:v', 'libx264', '-crf', '8', '-pix_fmt', 'yuv420p', path.join(OUT, 'registri.mp4')]);
}
