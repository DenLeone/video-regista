// Sottotitoli a 3 livelli: la luce di un B-roll (griglia 6×10) per mettere la parola gigante nella zona più scura.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { luceDelFotogramma } from './regista.mjs';

const conFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

test('luce del B-roll: sopra chiaro e sotto scuro si leggono; un 16:9 si ritaglia a 9:16 dal centro', { skip: !conFfmpeg && 'senza ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luce-'));
  const verticale = path.join(dir, 'v.mp4'), orizzontale = path.join(dir, 'h.mp4');
  // 1080×1920: metà alta bianca, metà bassa nera
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=white:s=1080x1920:d=1', '-f', 'lavfi', '-i', 'color=black:s=1080x960:d=1',
    '-filter_complex', '[0][1]overlay=0:960', '-t', '1', '-pix_fmt', 'yuv420p', verticale]);
  const v = luceDelFotogramma(verticale, 0.5);
  assert.deepEqual([v.righe, v.colonne, v.valori.length], [10, 6, 60]);
  const media = (r0, r1) => { const x = v.valori.slice(r0 * 6, r1 * 6); return x.reduce((a, b) => a + b, 0) / x.length; };
  assert.ok(media(0, 4) > 200 && media(6, 10) < 40, 'sopra chiaro, sotto scuro');
  // 1920×1080: fasce laterali bianche, centro nero → dopo il ritaglio 9:16 resta solo il nero
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=white:s=1920x1080:d=1', '-f', 'lavfi', '-i', 'color=black:s=608x1080:d=1',
    '-filter_complex', '[0][1]overlay=656:0', '-t', '1', '-pix_fmt', 'yuv420p', orizzontale]);
  const h = luceDelFotogramma(orizzontale, 0.5);
  assert.ok(Math.max(...h.valori) < 60, 'il centro nero del 16:9');
  fs.rmSync(dir, { recursive: true, force: true });
});
