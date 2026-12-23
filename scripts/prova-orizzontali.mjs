// Quanti video finiti hanno il girato orizzontale piccolo tra due fasce sfocate (23/12)? { "orizzontali": true }. Repo PUBBLICO: solo conteggi.
import { execFile, spawn } from 'node:child_process';
import { formatoDalBrief } from '../stili/formato.ts';

const REMOTE = process.env.REGISTA_REMOTE || 'gdrive', FATTI = '02 · Fatti', num = (...a) => console.log('[prova] fatto', ...a);
const es = (c, a) => new Promise((ok, no) => execFile(c, a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3 * 60 * 1000 }, (e, o) => (e ? no(e) : ok(o))));
export default async function provaOrizzontali() {
  const leggi = (p) => es('rclone', ['cat', `${REMOTE}:${p}`]).then(JSON.parse).catch(() => null);
  const cart = JSON.parse(await es('rclone', ['lsjson', '--dirs-only', `${REMOTE}:${FATTI}`])).sort((a, b) => String(b.ModTime).localeCompare(String(a.ModTime))).slice(0, 60);
  // ffprobe salta dove serve (spesso la testata dell'mp4 è in fondo): Drive servito in locale, in sola lettura
  const serve = spawn('rclone', ['serve', 'http', `${REMOTE}:${FATTI}`, '--addr', '127.0.0.1:8099', '--read-only'], { stdio: 'ignore' }); await new Promise((ok) => setTimeout(ok, 3000));
  const conti = {}, piu = (k) => { conti[k] = (conti[k] || 0) + 1; };
  const righe = (await Promise.all(cart.map(async (c) => { const m = await leggi(`${FATTI}/${c.Name}/_regista/materiale.json`); if (!m?.sorgenti) return null;
    const p = await leggi(`${FATTI}/${c.Name}/_regista/piano.json`), f = JSON.parse(await es('rclone', ['lsjson', '--files-only', '--metadata', `${REMOTE}:${FATTI}/${c.Name}`]).catch(() => '[]')).filter((x) => /\.mp4$/i.test(x.Name)).sort((a, b) => b.Size - a.Size)[0];
    const s = m.sorgenti.find((x) => x.principale && x.tipo === 'video') || m.sorgenti.find((x) => x.tipo === 'video'); if (!s) return null;
    let est = '?'; if (f) { // solo la testata del file finito: le misure vere del video uscito
      try { const u = (await es('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', `http://127.0.0.1:8099/${encodeURIComponent(c.Name)}/${encodeURIComponent(f.Name)}`])).trim().split(',').map(Number); est = u[0] > u[1] ? '16:9' : '9:16'; } catch { est = '?'; } }
    const brief = formatoDalBrief(String(m.brief || '')); const st = /stile\s*:\s*([^\n.,]+)/i.exec(m.brief || '')?.[1].trim().toLowerCase() || 'nessuno', noto = ['nessuno', 'kal orizzontale', 'kal', 'ultra', 'ultron', 'cinematico', 'pulito', 'focus', 'blackden-v1', 'blackden-gerarchia-v1', 'blackden-tahrima-v1', 'blackden-cinema-v1'].find((x) => x === st) || 'altro'; return { stile: noto, orient: s.orient, taglio: Boolean(s.ritaglia916), brief, est, hClip: (p?.clips || []).filter((x) => x.orient === 'h').length, n: (p?.clips || []).length, discorso: Boolean(m.modoDiscorso), data: c.ModTime.slice(0, 7), verticaleNelBrief: /formato\s*:?\s*(verticale|9\s*[:/x]\s*16)/i.test(m.brief || '') }; }))).filter(Boolean);
  serve.kill();
  for (const r of righe) piu(`girato ${r.orient}${r.taglio ? ' ritagliato' : ''} → uscita ${r.est}${r.verticaleNelBrief ? ' (brief verticale)' : ''}`);
  num(`${righe.length} video: ${Object.entries(conti).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join('; ')}`);
  const g = {}; for (const r of righe) { const k = `${r.data} ${r.est} ${r.stile}${r.discorso ? ' D' : ''}`; g[k] = (g[k] || 0) + 1; }
  for (const mese of [...new Set(righe.map((r) => r.data))].sort()) num(Object.entries(g).filter(([k]) => k.startsWith(mese)).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, n]) => `${k} ${n}`).join('; ').slice(0, 190));
  const f = righe.filter((r) => r.est === '9:16' && r.orient === 'h' && !r.taglio); num(`con le fasce sfocate: ${f.length}, clip orizzontali ${f.reduce((t, r) => t + r.hClip, 0)} su ${f.reduce((t, r) => t + r.n, 0)}, discorsi ${f.filter((r) => r.discorso).length}, mesi ${JSON.stringify(f.reduce((o, r) => ({ ...o, [r.data]: (o[r.data] || 0) + 1 }), {}))}`);
}
