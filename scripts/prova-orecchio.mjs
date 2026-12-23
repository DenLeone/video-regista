// Prova (23/12): il secondo orecchio (scripts/orecchio.mjs) sui video GIÀ finiti: quanti sottotitoli sbagliati trova e quante correzioni sono
// giuste. { "orecchio": { "quanti": 14 } } dal laboratorio. Repo PUBBLICO: nel log solo numeri; le parole vanno in orecchio.json (Drive).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chiediVeloce } from './catalogo-broll.mjs';
import { norm, secondoOrecchio } from './orecchio.mjs';

const REMOTE = process.env.REGISTA_REMOTE || 'gdrive', FATTI = '02 · Fatti';
const num = (...a) => console.log('[prova] fatto', ...a); // SOLO numeri
const es = (c, a) => new Promise((ok, no) => execFile(c, a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 4 * 60 * 1000 }, (e, o) => (e ? no(e) : ok(o))));

export default async function provaOrecchio({ quanti = 14, revisionati = false } = {}, { OUT }) {
  const leggi = (p) => es('rclone', ['cat', `${REMOTE}:${p}`]).then(JSON.parse).catch(() => null);
  const cart = JSON.parse(await es('rclone', ['lsjson', '--dirs-only', `${REMOTE}:${FATTI}`])).sort((a, b) => String(b.ModTime).localeCompare(String(a.ModTime))).slice(0, revisionati ? 400 : quanti * 3);
  if (revisionati) { // solo i video dove il Revisore aveva scritto un problema di testo: quanti di quelli prende?
    const con = new Set((await es('rclone', ['lsf', `${REMOTE}:${FATTI}`, '-R', '--max-depth', '3', '--files-only', '--include', '*/_squadra/revisione.json'])).split('\n').filter(Boolean).map((p) => p.split('/')[0]));
    cart.splice(0, cart.length, ...cart.filter((c) => con.has(c.Name)));
  }
  const adatti = (await Promise.all(cart.map(async (c) => {
    const [piano, rev, file] = await Promise.all([leggi(`${FATTI}/${c.Name}/_regista/piano.json`), leggi(`${FATTI}/${c.Name}/_squadra/revisione.json`),
      es('rclone', ['lsjson', '--files-only', `${REMOTE}:${FATTI}/${c.Name}`]).then(JSON.parse).catch(() => [])]);
    const v = file.filter((f) => /\.mp4$/i.test(f.Name) && f.Size > 3e6 && f.Size < 6e8).sort((a, b) => b.Size - a.Size)[0];
    return piano?.parole?.length > 40 && v && (!revisionati || (rev?.problemi || []).some((p) => p.tipo === 'testo')) ? { d: `${FATTI}/${c.Name}/${v.Name}`, piano, rev } : null;
  }))).filter(Boolean).slice(0, quanti);
  num(`video con parole e montato: ${adatti.length} su ${cart.length} cartelle`);
  const tot = { parole: 0, sospetti: 0, corrette: 0, doppi: 0, discordi: 0, conferma: 0, smentita: 0, altro: 0, rev: 0, presi: 0, conErrori: 0 }, dettagli = []; let k = 0;
  await Promise.all([0, 1, 2, 3, 4].map(async () => { while (k < adatti.length) {
    const i = k++, { d, piano, rev } = adatti[i], T = Date.now(), dir = path.join(OUT, `v${i}`); fs.mkdirSync(dir, { recursive: true });
    try {
      const mp4 = path.join(dir, 'v.mp4'), wav = path.join(dir, 'v.wav'), mp3 = path.join(dir, 'v.mp3');
      await es('rclone', ['copyto', `${REMOTE}:${d}`, mp4]); await es('ffmpeg', ['-y', '-v', 'error', '-i', mp4, '-vn', '-ac', '1', '-ar', '16000', wav, '-ac', '1', '-ar', '16000', '-b:a', '64k', mp3]); fs.rmSync(mp4);
      const W = piano.parole.map((p) => ({ w: p.w, s: p.at, e: p.at + p.dur }));
      const r = await secondoOrecchio({ parole: W, voce: wav, mp3, dir, chiedi: chiediVeloce, log: () => num(`${i + 1}: saltato`) });
      // controllo indipendente: un'altra lettura della stessa clip, senza dirle le due versioni
      let conf = 0, sment = 0;
      if (r.corrette.length) {
        const parts = [{ text: 'Trascrivi in italiano, parola per parola, ogni clip audio. Rispondi SOLO con un array JSON di stringhe, nell\'ordine.' }];
        for (const [n, c] of r.corrette.entries()) { const f = path.join(dir, `c${n}.mp3`); await es('ffmpeg', ['-y', '-v', 'error', '-ss', String(Math.max(0, c.da - 1.5)), '-i', wav, '-t', String(c.a - c.da + 2.7), '-b:a', '48k', f]); parts.push({ inline_data: { mime_type: 'audio/mp3', data: fs.readFileSync(f).toString('base64') } }); }
        let t = []; try { t = JSON.parse(await chiediVeloce(parts)); } catch { t = []; }
        r.corrette.forEach((c, n) => { const x = norm(String(t[n] || '')); if (!x) return; const nuova = x.includes(c.s.map(norm).join('')), vecchia = x.includes(c.w.map(norm).join('')); c.libera = t[n]; if (nuova && !vecchia) conf++; else if (vecchia && !nuova) sment++; else tot.altro++; });
      }
      const pr = (rev?.problemi || []).filter((p) => p.tipo === 'testo'), dette = norm(pr.map((p) => p.cosa).join(' ')), presi = r.corrette.filter((c) => c.w.map(norm).join('').length > 2 && dette.includes(c.w.map(norm).join(''))).length;
      tot.parole += W.length; tot.sospetti += r.sospetti.length; tot.corrette += r.corrette.length; tot.discordi += r.sospetti.filter((s) => s.voti?.length === 2 && s.voti.includes('scribe') && s.voti[0] !== s.voti[1]).length; tot.doppi += r.sospetti.filter((s) => s.voti?.length === 2).length;
      tot.conferma += conf; tot.smentita += sment; if (pr.length) tot.rev++; if (presi) tot.presi++; if (r.corrette.length) tot.conErrori++;
      dettagli.push({ i, corrette: r.corrette, sospetti: r.sospetti.filter((s) => !r.corrette.includes(s)), revisione: pr.map((p) => p.cosa) });
      num(`${i + 1}: parole ${W.length}, sospetti ${r.sospetti.length}, corrette ${r.corrette.length} (confermate ${conf}, smentite ${sment}), problemi di testo del Revisore ${pr.length}, presi ${presi}, in ${Math.round((Date.now() - T) / 1000)} s`);
    } catch (e) { num(`${i + 1}: non riuscito (${e.code || e.name})`); }
    fs.rmSync(dir, { recursive: true, force: true });
  } }));
  for (const d of dettagli) for (const x of [...d.corrette, ...d.sospetti]) { delete x.sOggetti; delete x.wOggetti; }
  fs.writeFileSync(path.join(OUT, 'orecchio.json'), JSON.stringify(dettagli, null, 1));
  // quanti errori citati dal Revisore sono parole ancora nei sottotitoli, e fra i sospetti anche se non corretti
  num(`citati dal Revisore e fra i sospetti: ${dettagli.filter((d) => [...d.corrette, ...d.sospetti].some((x) => { const w = x.w.map(norm).join(''); return w.length > 2 && norm(d.revisione.join(' ')).includes(w); })).length} video`);
  const cl = dettagli.flatMap((d) => d.corrette), corte = cl.filter((c) => c.w.join('').length <= 3 && c.s.join('').length <= 4).length;
  num(`TOTALE: parole ${tot.parole}, sospetti ${tot.sospetti} (giudicati due volte ${tot.doppi}, discordi ${tot.discordi}), corrette ${tot.corrette} in ${tot.conErrori} video, di cui paroline ${corte}`);
  num(`TOTALE controllo indipendente: confermate ${tot.conferma}, smentite ${tot.smentita}, altro ${tot.altro}; video con problemi di testo ${tot.rev}, presi ${tot.presi}`);
}
