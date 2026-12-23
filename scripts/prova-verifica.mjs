// Ramo usa e getta (23/12): controllo del video FINITO delle cartelle «… · Prova motore». Solo lettura sulle cartelle dei video; nel log solo numeri.
import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const R = 'gdrive', FATTI = '02 · Fatti';
const num = (...a) => console.log('[prova] fatto', ...a);
const es = (c, a, t = 240_000) => new Promise((ok, no) => execFile(c, a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: t }, (e, o, er) => (e ? no(e) : ok(o + er))));
const leggi = (p) => es('rclone', ['cat', `${R}:${p}`]).then((x) => JSON.parse(x.slice(x.indexOf('{')))).catch(() => null);
const norm = (w) => String(w).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
const q = (v, p) => { const a = [...v].sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) * p)] : NaN; };
async function uno(nome, i, OUT, dir) {
  const d = `${FATTI}/${nome}`, D = path.join(dir, String(i)); fs.mkdirSync(D, { recursive: true });
  const [piano, tempi, file] = await Promise.all([leggi(`${d}/_regista/piano.json`), leggi(`${d}/_regista/tempi.json`), es('rclone', ['lsjson', '--files-only', `${R}:${d}`]).then((x) => JSON.parse(x.slice(x.indexOf('['), x.lastIndexOf(']') + 1)))]);
  const f = file.filter((x) => /\.mp4$/i.test(x.Name) && !String(x.ID).includes('\t')).sort((a, b) => String(b.ModTime).localeCompare(String(a.ModTime)))[0];
  if (!f || !piano) return num(`${i}: niente video finito`);
  const V = path.join(D, 'v.mp4'); await es('rclone', ['copyto', `${R}:${d}/${f.Name}`, V, '--multi-thread-streams', '8']);
  const p = JSON.parse((await es('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', V]))), v = p.streams.find((s) => s.codec_type === 'video'), a = p.streams.find((s) => s.codec_type === 'audio');
  num(`${i}: ${v.width}x${v.height} ${v.r_frame_rate} ${v.codec_name} ${(p.format.bit_rate / 1e6).toFixed(1)} Mbps, video ${(+v.duration).toFixed(2)} s, audio ${(+a.duration).toFixed(2)} s, MB ${Math.round(f.Size / 1e6)}`);
  const fps = v.r_frame_rate.split('/').reduce((x, y) => x / y), tagli = []; let t = 0; const clip = (piano.clips || []).map((c) => { const da = t; t += (c.end - c.start) / (c.velocita || c.rate || 1); if (da) tagli.push(da); return { ...c, da, a: t }; });
  const prove = ['schermate', 'moduli', 'documenti', 'mappe', 'grafici', 'icone', 'keywords'].map((k) => [k, (piano[k] || []).length]);
  num(`${i}: piano ${t.toFixed(2)} s, clip ${clip.length}, dalla libreria ${clip.filter((c) => c.stock || /stock/.test(c.file || '')).length}, broll ${clip.filter((c) => c.broll).length}, ${prove.map((x) => x.join(' ')).join(', ')}, musica ${piano.musica ? 1 : 0}`);
  // immagine: neri, bloccati, stacchi; audio: volume, picco
  const [vis, aud] = await Promise.all([es('ffmpeg', ['-hide_banner', '-nostats', '-i', V, '-an', '-vf', 'scale=480:-2,blackdetect=d=0.03:pix_th=0.06,freezedetect=n=0.0006:d=0.6,scdet=t=9', '-f', 'null', '-']), es('ffmpeg', ['-hide_banner', '-nostats', '-i', V, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'])]);
  const sc = [...vis.matchAll(/lavfi\.scd\.score: ([\d.]+), lavfi\.scd\.time: ([\d.]+)/g)].map((m) => +m[2]), vicino = (x, L, s) => L.some((y) => Math.abs(x - y) <= s);
  const eventi = [...tagli, ...['schermate', 'moduli', 'documenti', 'mappe', 'grafici', 'icone', 'keywords'].flatMap((k) => (piano[k] || []).flatMap((x) => [x.at, x.at + (x.dur || 0)]))];
  const strani = sc.filter((x) => !vicino(x, eventi, 0.12)), lampi = sc.filter((x, k) => k && x - sc[k - 1] < 0.2);
  num(`${i}: neri ${(vis.match(/black_start/g) || []).length}, bloccati ${[...vis.matchAll(/freeze_duration: ([\d.]+)/g)].map((m) => (+m[1]).toFixed(1)).join(' ') || 0}, stacchi visti ${sc.length} su ${tagli.length} tagli, fuori piano ${strani.length} (${strani.map((x) => x.toFixed(2)).join(' ')}), a meno di 0,2 s ${lampi.length} (${lampi.map((x) => x.toFixed(2)).join(' ')})`);
  const fin = aud.slice(aud.lastIndexOf('Summary')), g = (re) => (re.exec(fin) || [])[1];
  num(`${i}: volume ${g(/I:\s+(-?[\d.]+) LUFS/)} LUFS, picco ${g(/Peak:\s+(-?[\d.]+) dBFS/)} dBTP, LRA ${g(/LRA:\s+([\d.]+) LU/)}`);
  // clic ai tagli: salto più grande tra due campioni a ±12 ms dal taglio contro il 99,95° percentile del mezzo secondo intorno
  const b = spawnSync('ffmpeg', ['-v', 'error', '-i', V, '-ac', '1', '-ar', '48000', '-af', 'highpass=f=3000', '-f', 'f32le', '-'], { maxBuffer: 1 << 29 }).stdout, x = new Float32Array(b.buffer, b.byteOffset, b.length >> 2);
  const salti = tagli.map((s) => { const c = Math.round(s * 48000); let m = 0; const vic = []; for (let k = Math.max(1, c - 24000); k < Math.min(x.length, c + 24000); k++) { const y = Math.abs(x[k] - x[k - 1]); if (Math.abs(k - c) < 576) m = Math.max(m, y); else vic.push(y); } return m / (Math.max(q(vic, 0.9995), 1e-4)); });
  num(`${i}: clic ai tagli (sopra 2 = sospetto): ${salti.filter((s) => s > 2).length} su ${salti.length}, massimo ${Math.max(0, ...salti).toFixed(2)}`);
  // la voce del video finito, ritrascritta, contro le parole dei sottotitoli
  const mp3 = path.join(D, 'a.mp3'); await es('ffmpeg', ['-y', '-v', 'error', '-i', V, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '64k', mp3]);
  const form = new FormData(); form.append('file', new Blob([fs.readFileSync(mp3)]), 'a.mp3'); for (const [k, y] of [['model', 'whisper-large-v3'], ['language', 'it'], ['response_format', 'verbose_json'], ['timestamp_granularities[]', 'word'], ['temperature', '0']]) form.append(k, y);
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}` }, body: form, signal: AbortSignal.timeout(90_000) });
  const S = ((await r.json()).words || []).map((w) => ({ w: norm(w.word), s: w.start, e: w.end })).filter((w) => w.w), P = (piano.parole || []).map((w) => ({ w: norm(w.w), s: w.at, e: w.at + w.dur })).filter((w) => w.w);
  const L = S.length + 1, T = new Uint16Array((P.length + 1) * L); for (let m = P.length - 1; m >= 0; m--) for (let n = S.length - 1; n >= 0; n--) T[m * L + n] = P[m].w === S[n].w ? T[(m + 1) * L + n + 1] + 1 : Math.max(T[(m + 1) * L + n], T[m * L + n + 1]);
  const off = [], diff = [], coppie = []; let m = 0, n = 0; while (m < P.length && n < S.length) { if (P[m].w === S[n].w) { off.push(P[m].s - S[n].s); coppie.push([P[m], S[n]]); m++; n++; } else if (T[(m + 1) * L + n] >= T[m * L + n + 1]) diff.push(['solo nei sottotitoli', P[m].s, P[m++].w]); else diff.push(['solo nella voce', S[n].s, S[n++].w]); }
  const rms = (da, a) => { let e = 0; const i0 = Math.max(0, Math.round(da * 16000)), i1 = Math.min(voce.length, Math.round(a * 16000)); for (let k = i0; k < i1; k++) e += voce[k] ** 2; return 10 * Math.log10(e / Math.max(1, i1 - i0) + 1e-9); };
  const vb = spawnSync('ffmpeg', ['-v', 'error', '-i', V, '-ac', '1', '-ar', '16000', '-af', 'highpass=f=180,lowpass=f=4000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }).stdout, voce = new Float32Array(vb.buffer, vb.byteOffset, vb.length >> 2), liv = q(P.map((w) => rms(w.s, w.e)), 0.5);
  const tardi = coppie.filter(([p1, s1]) => p1.s - s1.s > 0.25), conVoce = tardi.filter(([p1, s1]) => rms(s1.s + 0.05, p1.s - 0.03) > liv - 9);
  num(`${i}: scritte oltre 250 ms dopo Whisper ${tardi.length}, di cui con voce nel mezzo ${conVoce.length} (${conVoce.map(([p1]) => p1.s.toFixed(1)).join(' ')})`);
  const buchi = S.slice(1).map((w, k) => [w.s - S[k].e, S[k].e]).filter((y) => y[0] > 0.45);
  num(`${i}: parole nei sottotitoli ${P.length}, sentite nel video ${S.length}, uguali ${off.length}`); num(`${i}: ritardo scritte-voce mediana ${(1000 * q(off, 0.5)).toFixed(0)} ms, 5° ${(1000 * q(off, 0.05)).toFixed(0)}, 95° ${(1000 * q(off, 0.95)).toFixed(0)}`); num(`${i}: prima parola a ${P[0]?.s.toFixed(2)} s, pause sopra 0,45 s: ${buchi.length} (${buchi.map((y) => `${y[0].toFixed(2)}@${y[1].toFixed(1)}`).join(' ')}), dalla fine voce alla fine ${(+v.duration - S.at(-1).e).toFixed(2)} s`);
  if (tempi) num(`${i}: tempi: totale ${tempi.totale} s; ${Object.entries(tempi.tappe || {}).map((y) => y.join(' ')).join(', ')}`); if (tempi) num(`${i}: dentro ${Object.entries(tempi.dentro || {}).map((y) => y.join(' ')).join(', ')}; ai ${(tempi.ai || []).map((y) => `${y.fase} ${y.esito} ${y.attesa_s}`).join(', ')}`);
  fs.writeFileSync(path.join(OUT, `verifica-${i}.json`), JSON.stringify({ nome, diff, buchi, strani, lampi, clip: clip.map(({ da, a, file: ff, broll, stock }) => ({ da, a, file: ff, broll, stock })), salti, tempi }));
  // 24 fotogrammi grandi (4 al secondo per 6 s: «guarda» li mette in un foglio)
  const ist = [0, 0.4, 1, 2]; for (const k of ['documenti', 'mappe', 'grafici', 'moduli', 'schermate', 'icone', 'keywords']) for (const y of (piano[k] || []).slice(0, 4)) if (y.at > 2) ist.push(y.at + (y.dur || 1.5) * 0.6);
  for (const c of clip) if (c.stock || /stock/.test(c.file || '')) ist.push((c.da + c.a) / 2); for (const s of tagli.filter((_, k) => k % Math.max(1, Math.floor(tagli.length / 4)) === 0).slice(0, 4)) ist.push(s - 1.2 / fps, s + 0.5 / fps);
  for (const y of diff.filter((z) => z[0] === 'solo nei sottotitoli').slice(0, 4)) ist.push(y[1] + 0.1); for (let s = 5; ist.length < 24 && s < t; s += t / 10) ist.push(s); ist.push(+v.duration - 0.1);
  const I = [...new Set(ist.map((s) => +s.toFixed(2)))].filter((s) => s >= 0 && s < +v.duration).slice(0, 24).sort((c, e) => c - e);
  await Promise.all(I.map((s, k) => es('ffmpeg', ['-y', '-v', 'error', '-ss', String(s), '-i', V, '-frames:v', '1', path.join(D, `f${String(k).padStart(2, '0')}.png`)])));
  await es('ffmpeg', ['-y', '-v', 'error', '-framerate', '4', '-i', path.join(D, 'f%02d.png'), '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', path.join(OUT, `fogli-${i}.mp4`)]);
  num(`${i}: fotogrammi a ${I.join(' ')}`);
}
export default async function verifica({ solo }, { OUT, SCARICO }) {
  const c = JSON.parse(await es('rclone', ['lsjson', '--dirs-only', `${R}:${FATTI}`]).then((x) => x.slice(x.indexOf('['), x.lastIndexOf(']') + 1))).filter((x) => /Prova motore/.test(x.Name)).sort((a, b) => a.Name.localeCompare(b.Name));
  num(`cartelle di prova ${c.length}`);
  await Promise.all(c.map((x, i) => (solo == null || solo.includes(i) ? uno(x.Name, i, OUT, SCARICO).catch((e) => { num(`${i}: controllo non riuscito (${e.code || e.name})`); fs.writeFileSync(path.join(OUT, `errore-${i}.txt`), String(e.stack)); }) : null)));
}
