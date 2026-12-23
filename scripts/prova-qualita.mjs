// Diagnosi (23/12) sugli ultimi video finiti: dove si perde qualità, prima di cambiare qualcosa. Solo misure, i montaggi non cambiano.
// Dal laboratorio: { "qualita": { "quanti": 8 } }. Repo PUBBLICO: nel log solo numeri; dettagli e ritagli solo su Drive.
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DIR_ARCHIVIO } from './archivio.mjs';
import { HOP, inviluppo, sogliaVoce } from './audio.mjs';
import { filtroTecnico, probe } from './colore.mjs';

const REMOTE = process.env.REGISTA_REMOTE || 'gdrive', FATTI = '02 · Fatti';
const num = (...a) => console.log('[prova] fatto', ...a); // passa dal filtro di muto.sh: SOLO numeri
const rclone = (...a) => execFileSync('rclone', a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 10 * 60 * 1000, stdio: ['ignore', 'pipe', 'pipe'] });
const scarica = (da, a, extra = []) => new Promise((ok, no) => execFile('rclone', ['copyto', da, a, '--multi-thread-streams', '4', ...extra], { timeout: 15 * 60 * 1000 }, (e) => (e ? no(e) : ok())));
const med = (v) => { const a = [...v].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };
const VIDEO = /\.(mp4|mov|m4v)$/i;

/** quanto dettaglio c'è in un fotogramma: energia media del Laplaciano sulla luminanza, dentro il riquadro centrale */
export function dettaglio(file, filtro, t) {
  const L = 540, H = 960; // finestra di pixel veri al centro (niente riduzione: si misura la nitidezza)
  const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', t.toFixed(2), '-i', file, '-frames:v', '1', '-vf', `${filtro},crop=${L}:${H},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 });
  const b = r.stdout; if (!b || b.length < L * H) return null;
  let s = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < L - 1; x++) { const i = y * L + x; s += Math.abs(4 * b[i] - b[i - 1] - b[i + 1] - b[i - L] - b[i + L]); }
  return s / ((L - 2) * (H - 2));
}
/** oggi: riduce a 1080 e poi il browser ingrandisce (bilineare). Proposta: ritaglia dall'originale e riduce una volta sola */
export const filtriZoom = (z, tecnico) => ({
  oggi: `scale=1080:-2:flags=lanczos,${tecnico},scale=trunc(iw*${z}/2)*2:-2:flags=bilinear,crop=1080:1920`,
  proposta: `scale=1296:-2:flags=lanczos,${tecnico},scale=trunc(1080*${z}/2)*2:-2:flags=bilinear,crop=1080:1920`,
  massimo: `scale=trunc(1080*${z}/2)*2:-2:flags=lanczos,${tecnico},crop=1080:1920`,
});

export default async function provaQualita({ quanti = 8 }, { OUT, SCARICO }) {
  const dir = path.join(SCARICO, 'qualita'); fs.mkdirSync(dir, { recursive: true });
  const cartelle = JSON.parse(rclone('lsjson', '--dirs-only', `${REMOTE}:${FATTI}`)).sort((a, b) => String(b.ModTime).localeCompare(String(a.ModTime))).slice(0, quanti * 2);
  const lista = [];
  for (const c of cartelle) {
    if (lista.length >= quanti) break;
    try {
      const f = JSON.parse(rclone('lsjson', '--files-only', '--max-depth', '2', '-R', `${REMOTE}:${FATTI}/${c.Name}`));
      if (!f.some((x) => x.Path === '_regista/piano.json') || !f.some((x) => x.Path === '_regista/materiale.json')) continue;
      const finito = f.filter((x) => !x.Path.includes('/') && VIDEO.test(x.Name) && x.Size > 5e6).sort((a, b) => String(b.ModTime).localeCompare(String(a.ModTime)))[0];
      const leggi = (n) => JSON.parse(rclone('cat', `${REMOTE}:${FATTI}/${c.Name}/_regista/${n}`));
      lista.push({ base: `${FATTI}/${c.Name}`, finito, piano: leggi('piano.json'), mat: leggi('materiale.json') });
    } catch (e) { num(`una cartella non letta (${e.code || e.name})`); }
  }
  num(`video con piano: ${lista.length}`);
  const tot = { tagli: 0, inVoce: 0, z: { oggi: [], proposta: [], massimo: [] }, misti: 0, clip: 0, durate: [], colpi: [] };
  let prossimo = 0; const righe = [];
  const uno = async (k) => {
    const v = lista[k], n = k + 1, P = v.piano, fps = P.fps || 30, S = new Map((v.mat.sorgenti || []).map((s) => [s.id, s]));
    try {
      const idDi = (c) => { const m = [...S.keys()].filter((id) => String(c.file).startsWith(id)).sort((a, b) => b.length - a.length)[0]; return S.get(c.sorgente) || S.get(m); };
      const clips = P.clips || []; let t = 0; const giunti = []; const quota = { voce: 0, broll: 0, ins: 0, fuoriFps: 0 };
      for (const c of clips) {
        const d = c.end - c.start, s = idDi(c); if (t > 0) giunti.push({ t, voce: !c.broll });
        t += d; quota[c.broll ? 'broll' : 'voce'] += d; if (c.inserto) quota.ins += d;
        const r = s?.fps ? s.fps / fps : 1; if (Math.abs(r - Math.round(r)) > 0.04 || r < 0.9) quota.fuoriFps += d;
      }
      const fpsS = [...new Set([...S.values()].filter((s) => s.tipo === 'video').map((s) => Math.round(s.fps || 0)))].sort((a, b) => a - b).join('/');
      const scritte = (P.keywords || []).length;
      num(`${n}: ${Math.round(t)} s a ${fps} fps, clip ${clips.length} (una ogni ${(t / Math.max(1, clips.length)).toFixed(1)} s), parlato ${Math.round(100 * quota.voce / t)}%, broll ${Math.round(100 * quota.broll / t)}%, inserti ${Math.round(100 * quota.ins / t)}%, scritte ${scritte}, fps girato ${fpsS}, a scatti ${Math.round(100 * quota.fuoriFps / t)}%`);
      tot.durate.push(t); tot.misti += quota.fuoriFps > 0.5 ? 1 : 0; tot.clip += clips.length;
      if (v.finito) {
        const f = path.join(dir, `f${n}.mp4`); await scarica(`${REMOTE}:${v.base}/${v.finito.Path}`, f);
        const i = probe(f), db = inviluppo(f);
        const scene = spawnSync('ffmpeg', ['-v', 'info', '-i', f, '-an', '-vf', 'scale=270:-2,mpdecimate=hi=200:lo=100:frac=0.05,showinfo', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
        const tenuti = (scene.stderr.match(/showinfo.*? n: *\d+/g) || []).length, tutti = Math.round(i.durata * i.fps);
        let sporchi = 0, provati = 0;
        if (db) { const { fondo, voce } = sogliaVoce(db), sg = fondo + (voce - fondo) * 0.5; for (const g of giunti) { const a = Math.round((g.t - 0.05) / HOP), b = Math.round((g.t + 0.05) / HOP); if (b >= db.length) continue; provati++; let m = 0; for (let j = a; j < b; j++) m = Math.max(m, -db[j]); if (-m > sg) sporchi++; } }
        num(`${n} finito: ${i.w}x${i.h} ${i.fps} fps, durata piano ${t.toFixed(1)} file ${i.durata.toFixed(1)}, fotogrammi fermi ${Math.round(100 * (1 - tenuti / tutti))}%, tagli ${provati} col suono pieno ${sporchi}`);
        if (Math.abs(i.durata - t) < 1.5) { tot.tagli += provati; tot.inVoce += sporchi; }
        fs.rmSync(f, { force: true });
      }
      // zoom: una sorgente parlata verticale di questo video, 3 fotogrammi
      const s = [...S.values()].find((x) => x.principale && x.tipo === 'video' && x.orient === 'v') || [...S.values()].find((x) => x.tipo === 'video' && x.orient === 'v' && !x.stock);
      if (s && k < 6) {
        const nome = path.basename(String(s.originale || s.file)), id = s.driveId; const f = path.join(dir, `s${n}${path.extname(nome) || '.mp4'}`);
        const trovato = id ? null : JSON.parse(rclone('lsjson', '-R', '--files-only', '--include', nome.replace(/[[\]{}*?\\]/g, '?'), `${REMOTE}:${DIR_ARCHIVIO}`))[0]?.Path;
        if (id) await new Promise((ok, no) => execFile('rclone', ['backend', 'copyid', `${REMOTE}:`, id, f], { timeout: 900000 }, (e) => (e ? no(e) : ok())));
        else if (trovato) await scarica(`${REMOTE}:${DIR_ARCHIVIO}/${trovato}`, f); else throw new Error('girato');
        const i = probe(f), tec = filtroTecnico(s.colore || i.colore), tempi = [0.25, 0.5, 0.75].map((q) => q * i.durata);
        for (const z of [1.04, 1.18]) {
          const F = filtriZoom(z, tec), r = {};
          for (const [q, filtro] of Object.entries(F)) r[q] = med(tempi.map((x) => dettaglio(f, filtro, x)).filter((x) => x != null));
          num(`${n} girato ${i.w}x${i.h} ${i.fps} fps ${Math.round((i.durata ? fs.statSync(f).size * 8 / i.durata : 0) / 1e6)} Mbps, zoom ${z}: dettaglio oggi ${r.oggi.toFixed(2)}, proposta ${r.proposta.toFixed(2)} (+${Math.round(100 * (r.proposta / r.oggi - 1))}%), massimo ${r.massimo.toFixed(2)} (+${Math.round(100 * (r.massimo / r.oggi - 1))}%)`);
          if (z === 1.18) for (const [q, filtro] of Object.entries(F)) spawnSync('ffmpeg', ['-y', '-v', 'error', '-ss', tempi[1].toFixed(2), '-i', f, '-frames:v', '1', '-vf', `${filtro},crop=540:540:270:500`, path.join(OUT, `zoom-${n}-${q}.png`)]);
        }
        fs.rmSync(f, { force: true });
      }
    } catch (e) { num(`${n} non riuscito (${e.code || e.name})`); }
    righe.push(n);
  };
  await Promise.all([1, 2, 3].map(async () => { while (prossimo < lista.length) await uno(prossimo++); }));
  num(`TOTALE: ${righe.length} video, durata mediana ${Math.round(med(tot.durate))} s, clip ${tot.clip}, video con girato a scatti ${tot.misti}, tagli ${tot.tagli} col suono pieno ${tot.inVoce}`);
  fs.writeFileSync(path.join(OUT, 'piani.json'), JSON.stringify(lista.map((x) => ({ base: x.base, piano: x.piano }))));
}
