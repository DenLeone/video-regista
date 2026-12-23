// Prima/dopo su fotogrammi veri (23/12): dalle regie rifatte in prova (lab/regia-immagini.json) rende gli stessi istanti com'erano e come sono ora.
// { "primadopo": { "da": "<cartella Drive della prova>", "video": 3 } }. Niente montaggi, niente scritture nelle cartelle dei video: solo nell'uscita
// della ricetta su Drive. Repo PUBBLICO: nel log solo numeri.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CATALOGO_BROLL } from './catalogo-broll.mjs';
import { cosaSiVede } from './prova-numeri.mjs';
import { preparaMappe } from './mappe-verticali.mjs';
import { chiaveStock } from './regia.mjs';


const REMOTE = process.env.REGISTA_REMOTE || 'gdrive', ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const num = (...a) => console.log('[prova] fatto', ...a); // SOLO numeri
const es = (c, a, o = {}) => new Promise((ok, no) => execFile(c, a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 8 * 60 * 1000, cwd: ROOT, ...o }, (e, so) => (e ? no(e) : ok(so))));
const nomeDi = (p) => p.split('/').pop().replace(/\.[a-z0-9]{2,4}$/i, '').toLowerCase();

export default async function provaPrimaDopo({ da, video = 3, perVideo = 5 }, { OUT }) {
  const { _discorsoPerTest } = await import('./regista.mjs');
  const T = Date.now(), M = path.join(ROOT, 'public', 'media'), tmp = path.join(ROOT, 'work', 'primadopo'); for (const d of [M, tmp]) fs.mkdirSync(d, { recursive: true });
  if (!fs.existsSync(path.join(ROOT, 'node_modules', 'remotion'))) await es('npm', ['ci', '--no-audit', '--no-fund']);
  // dopo l'installazione: adatta-regia carica zod
  const { adattaRegiaAParametricReel, caricaStileProduzione } = await import('./stili/adatta-regia.mjs'), { renderStillsInsieme } = await import('./stili/qa-visivo.mjs');
  await es('rclone', ['copy', `${REMOTE}:${da}`, tmp, '--include', '*.json']);
  const catalogo = await es('rclone', ['cat', `${REMOTE}:${CATALOGO_BROLL}`]).then(JSON.parse).catch(() => ({}));
  // prima i girati verticali: un 16:9 nel verticale esce tra due fasce sfocate, e i video veri così sono 2 su 60
  const verticale = (m) => m.sorgenti.find((s) => s.principale && s.tipo === 'video')?.orient === 'v';
  const casi = fs.readdirSync(tmp).filter((f) => /^regia-\d+\.json$/.test(f)).map((f) => { const i = f.match(/\d+/)[0], r = JSON.parse(fs.readFileSync(path.join(tmp, f), 'utf8')), mat = JSON.parse(fs.readFileSync(path.join(tmp, `mat-${i}.json`), 'utf8')); return { i, r, mat, v: cosaSiVede(r, mat.frasi) }; })
    .sort((a, b) => Number(verticale(b.mat)) - Number(verticale(a.mat)) || new Set(b.v.tratti.map((x) => x.tipo)).size - new Set(a.v.tratti.map((x) => x.tipo)).size || b.v.tratti.length - a.v.tratti.length).slice(0, video);
  const { style } = caricaStileProduzione('blackden-v1');
  const serve = path.join(tmp, 'bundle'); const coppie = [];
  for (const { i, r, mat, v } of casi) { try {
    const A = mat.sorgenti.find((s) => s.principale && s.tipo === 'video'), voce = `pd${i}.mp4`;
    // 1. i file: il girato (per ID di Drive), i B-roll scelti (ritagliati in verticale), le immagini
    if (!fs.existsSync(path.join(M, voce))) await es('rclone', ['backend', 'copyid', `${REMOTE}:`, A.driveId, path.join(M, voce)]);
    mat.sorgenti = mat.sorgenti.filter((s) => !s.stock); mat.stock = {};
    for (const nome of new Set(r.sequenza.map((x) => x.stock).filter(Boolean))) {
      const p = Object.keys(catalogo).find((x) => nomeDi(x) === nomeDi(String(nome))); if (!p) continue;
      const id = `stock${mat.sorgenti.length}`, g = path.join(tmp, `${id}${path.extname(p)}`), f = `pd${i}-${id}.mp4`;
      await es('rclone', ['copyto', `${REMOTE}:12 · Risorse/Assets/Sfondi e B-roll/${p}`, g]);
      await es('ffmpeg', ['-y', '-v', 'error', '-t', '8', '-i', g, '-vf', "crop='min(iw,ih*9/16)':ih,scale=1080:1920,setsar=1,format=yuv420p", '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', path.join(M, f)]);
      mat.sorgenti.push({ id, file: f, originale: f, tipo: 'video', stock: true, soloImmagini: 'repertorio', durata: Math.min(8, catalogo[p].durata || 4), orient: 'v' }); mat.stock[chiaveStock(nome)] = id;
    }
    for (const im of mat.immagini || []) if (im.driveId) await es('rclone', ['backend', 'copyid', `${REMOTE}:`, im.driveId, path.join(M, im.file)]).catch(() => {});
    // 2. i due piani: com'era (la regia di prima, senza prove né loghi: il motore non li disegnava) e com'è
    const era = fs.existsSync(path.join(tmp, `prima-${i}.json`)) ? JSON.parse(fs.readFileSync(path.join(tmp, `prima-${i}.json`), 'utf8')) : null;
    const piano = (seq, regia = r.regia) => { const p = _discorsoPerTest(structuredClone(mat), { ...regia, sequenza: seq }, { parametrico: 'blackden-v1' }).piano;
      for (const c of p.clips) if (c.file === A.file) c.file = voce;
      if (p.icone) p.icone = p.icone.filter((x) => fs.existsSync(path.join(M, x.file))); return p; };
    const dopo = piano(r.sequenza), prima = piano(r.sequenza.map(({ stock, stock_perche, grafico, mappa, evidenzia, ...x }) => x), era?.regia || { ...r.regia, moduli: [] }); delete prima.icone;
    await preparaMappe(dopo, { dir: tmp });
    const props = [prima, dopo].map((p) => adattaRegiaAParametricReel({ piano: p, style }).props), P = props[1];
    // 3. gli istanti: un B-roll, una prova, un modulo… a metà, prima di tipi diversi
    let t = 0; const ist = []; for (const c of dopo.clips) { const d = c.end - c.start; if (c.stock) ist.push(['stock', t + d / 2]); t += d; }
    for (const k of ['documenti', 'mappe', 'grafici', 'icone']) for (const x of P.prove?.[k] || []) ist.push([k, x.at + x.dur * 0.6]);
    for (const m of P.moduli || []) ist.push(['modulo', (m.startSec + m.endSec) / 2]);
    const visti = {}, scelti = ist.map(([k, s]) => ({ k, s, n: visti[k] = (visti[k] || 0) + 1 })).sort((a, b) => a.n - b.n).slice(0, perVideo).sort((a, b) => a.s - b.s);
    if (!scelti.length) { num(`video ${i}: niente da mostrare`); continue; }
    fs.rmSync(serve, { recursive: true, force: true }); await es('npx', ['--no-install', 'remotion', 'bundle', 'src/stili/index.ts', `--out-dir=${serve}`, '--log=error']);
    await Promise.all(['prima', 'dopo'].map(async (n, q) => { const pp = path.join(tmp, `${n}-${i}.json`); fs.writeFileSync(pp, JSON.stringify(props[q]));
      await renderStillsInsieme({ entryPoint: serve, composition: 'ParametricReel', propsPath: pp, targets: scelti.map((x, k) => ({ frame: Math.round(x.s * P.fps), outPng: path.join(tmp, `${n}-${i}-${k}.png`) })) }); }));
    for (const [k, x] of scelti.entries()) { const o = path.join(tmp, `coppia-${String(coppie.length).padStart(2, '0')}.png`);
      await es('ffmpeg', ['-y', '-v', 'error', '-i', path.join(tmp, `prima-${i}-${k}.png`), '-i', path.join(tmp, `dopo-${i}-${k}.png`), '-filter_complex', '[0]scale=720:1280[a];[1]scale=720:1280[b];[a][b]hstack=2,format=yuv420p', o]); coppie.push(o); num(`video ${i}: ${x.k} a ${x.s.toFixed(1)} s su ${v.t.toFixed(0)} s`); }
  } catch (e) { num(`video ${i}: non riuscito (${e.code || e.name})`); fs.appendFileSync(path.join(OUT, 'errori.txt'), `${i}: ${e.stack}\n`); } }
  if (coppie.length) await es('ffmpeg', ['-y', '-v', 'error', '-framerate', '1', '-i', path.join(tmp, 'coppia-%02d.png'), '-r', '25', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', path.join(OUT, 'prima-dopo.mp4')]);
  num(`coppie prima/dopo: ${coppie.length} da ${casi.length} video, in ${Math.round((Date.now() - T) / 1000)} s`);
}
