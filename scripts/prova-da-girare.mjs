// Quali B-roll mancano davvero (23/12)? Nei discorsi le immagini sono poche perché la libreria non mostra le cose che Denis nomina. Dai video finiti
// si ricava una lista di clip da girare UNA volta, e si misura quanto salirebbero le immagini su discorsi che la lista non ha visto.
// { "dagirare": { "prove": "<cartella con mat-N/prima-N>", "quante": 15 } }. Repo PUBBLICO: nel log solo numeri; la lista va su Drive.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CATALOGO_BROLL, chiediVeloce, rigaCatalogo } from './catalogo-broll.mjs';
import { clipGiuste, coppieClip, filtraScelte, immaginiDelDiscorso } from './immagini-ai.mjs';
import { normFrase } from './regia.mjs';

const REMOTE = process.env.REGISTA_REMOTE || 'gdrive', FATTI = '02 · Fatti', num = (...a) => console.log('[prova] fatto', ...a);
const es = (c, a) => new Promise((ok, no) => execFile(c, a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3 * 60 * 1000 }, (e, o) => (e ? no(e) : ok(o))));
const leggi = (p) => es('rclone', ['cat', `${REMOTE}:${p}`]).then(JSON.parse).catch(() => null);
const testoDi = (m) => (m.frasi || []).map((f) => f.testo).join(' ').replace(/\s+/g, ' ').trim();
const radici = (t) => new Set((String(t).toLowerCase().match(/\p{L}{4,}/gu) || []).map((w) => w.slice(0, 5)));

export default async function provaDaGirare({ prove, quante = 15 }, { OUT }) {
  const tmp = path.join(OUT, 'tmp'); fs.mkdirSync(tmp, { recursive: true });
  await es('rclone', ['copy', `${REMOTE}:${prove}`, tmp, '--include', '{mat,prima}-*.json']);
  const casi = fs.readdirSync(tmp).filter((f) => /^prima-\d+/.test(f)).map((f) => { const i = f.match(/\d+/)[0]; return { i, r: JSON.parse(fs.readFileSync(path.join(tmp, f), 'utf8')), mat: JSON.parse(fs.readFileSync(path.join(tmp, `mat-${i}.json`), 'utf8')) }; });
  const cart = JSON.parse(await es('rclone', ['lsjson', '--dirs-only', `${REMOTE}:${FATTI}`])).sort((a, b) => String(b.ModTime).localeCompare(String(a.ModTime)));
  const provati = casi.map((c) => radici(testoDi(c.mat))), simile = (a, b) => [...a].filter((x) => b.has(x)).length / Math.max(1, Math.min(a.size, b.size));
  const testi = []; // un testo per video, senza i doppioni né gli 8 della prova (anche se rimontati in un'altra cartella)
  for (const t of (await Promise.all(cart.map((c) => leggi(`${FATTI}/${c.Name}/_regista/materiale.json`)))).filter((m) => m?.frasi?.length > 4).map(testoDi)) { const r = radici(t); if (![...provati, ...testi.map((x) => x.r)].some((x) => simile(r, x) > 0.7)) testi.push({ t, r }); }
  const catalogo = await leggi(CATALOGO_BROLL) || {}, percorsi = Object.keys(catalogo);
  const ha = percorsi.map((p) => rigaCatalogo(p, catalogo[p], { verticale: false })).filter(Boolean);
  const usati = testi.slice(0, 60);
  const grezza = await chiediVeloce([{ text: `Sei il direttore della fotografia di un creator italiano (tech, prodotti, attualità, lavoro) che parla in camera. Leggi cosa dice nei suoi video e scrivi le ${quante * 2} clip di B-roll che gli conviene girare UNA volta e riusare in tanti video.
REGOLE
- Ogni clip mostra una cosa CONCRETA che nomina spesso (oggetto, gesto, luogo, schermata), riconoscibile in un secondo a schermo piccolo. Niente concetti, niente simboli, niente riempitivi (gente che cammina, panorami a caso).
- Deve poterla girare da solo, a casa, in ufficio o per strada, in 5 minuti, con una camera tascabile (20 mm e tele 60 mm, a fuoco da 9–15 cm).
- Niente che c'è già nella libreria. Niente che valga per un solo video.
- "parole": 2–6 parole ESATTE (singolare o plurale) che lui usa quando ne parla: la clip andrà lì sopra. Solo parole che indicano proprio quella cosa.
LIBRERIA CHE HA GIÀ
${ha.join('\n')}

I SUOI VIDEO
${usati.map((x, i) => `[${i + 1}] ${x.t.slice(0, 1500)}`).join('\n')}

Rispondi SOLO con un array JSON: [{"nome":"<nome_file_breve>","mostra":"<soggetto + azione + luogo, massimo 14 parole>","come":"<inquadratura e movimento, massimo 16 parole>","parole":["…"]}]` }], { primaIlModello: true, timeoutMs: 120_000 });
  fs.writeFileSync(path.join(OUT, 'risposta.txt'), grezza);
  const m = /\[[\s\S]*\]/.exec(grezza), risposta = m ? JSON.parse(m[0]).flat() : [];
  num(`risposta: ${grezza.length} caratteri, ${risposta.length} voci, ${risposta.filter((c) => c?.mostra).length} con «mostra», ${risposta.filter((c) => c?.parole?.length).length} con «parole», campi ${Object.keys(risposta[0] || {}).length}`);
  if (!risposta.length) return;
  // quante volte serve lo conta il codice, non l'AI
  const lista = risposta.map((c) => { const k = [...radici((c.parole || []).join(' '))]; return { ...c, video: testi.filter((x) => k.some((r) => x.r.has(r))).length }; }).filter((c) => c.mostra && c.video >= 2).sort((a, b) => b.video - a.video).slice(0, quante);
  fs.writeFileSync(path.join(OUT, 'da-girare.json'), JSON.stringify(lista, null, 1));
  num(`lista: ${lista.length} clip da ${testi.length} video, nominate in ${lista.map((c) => c.video).join(', ')} video`);
  // la prova: gli stessi discorsi con la libreria di oggi e con la lista girata
  const finte = Object.fromEntries(lista.map((c) => [`9-16/${String(c.nome).replace(/[^\p{L}\p{N}_-]/gu, '_')}.mp4`, { mostra: c.mostra, durata: 6, voto: 9, temi: c.parole }]));
  const cerca = { oggi: [0, 0, 0, 0], girata: [0, 0, 0, 0] }, scelte = [];
  const esito = { oggi: [0, 0], girata: [0, 0] }; let sec = 0;
  await Promise.all(casi.map(async ({ r, mat }) => {
    const pezzi = r.sequenza.filter((it) => it.frase).map((it) => mat.frasi.find((f) => f.id === normFrase(it.frase))).filter(Boolean).map((f) => ({ frase: f.id, testo: f.testo, dur: f.fine - f.inizio }));
    sec += pezzi.reduce((t, p) => t + p.dur, 0);
    const base = { sequenza: r.sequenza.map(({ stock, stock_perche, ...x }) => x), keywords: r.regia.keywords || [] };
    for (const [k, cat] of [['oggi', catalogo], ['girata', { ...catalogo, ...finte }]]) {
      const n = await immaginiDelDiscorso({ regia: base, pezzi, catalogo: cat, percorsi: Object.keys(cat), prove: true, moduli: true, chiedi: (p) => chiediVeloce(p, { primaIlModello: true, timeoutMs: 60_000 }) }).catch(() => base);
      // secondo metodo: il codice cerca, l'AI giudica
      const co = coppieClip(pezzi, cat, Object.keys(cat)), ok = await clipGiuste(co, (p) => chiediVeloce(p, { primaIlModello: true, timeoutMs: 60_000 }));
      const f = filtraScelte(ok.map((x) => ({ frase: x.frase, mostra: { tipo: 'clip', nome: x.nome, si_vede: x.si_vede, voto: 10 } })), pezzi, { nomi: new Set(co.map((x) => x.nome)), occupate: base.keywords.filter((q) => !q.gancio && q.frase).map((q) => q.frase) });
      cerca[k][0] += co.length; cerca[k][1] += ok.length; cerca[k][2] += f.scelte.length;
      for (const s of f.scelte) { const p = pezzi.find((x) => x.frase === s.frase); cerca[k][3] += Math.min(3.5, p.dur); scelte.push({ libreria: k, frase: p.testo, clip: cat[Object.keys(cat).find((q) => q.includes(`/${s.mostra.nome}.`))]?.mostra, parola: s.mostra.si_vede }); }
      for (const it of n.sequenza.filter((x) => x.stock)) { esito[k][0]++; esito[k][1] += Math.min(3.5, pezzi.find((p) => p.frase === normFrase(it.frase))?.dur || 0); }
    }
  }));
  for (const [k, [n, s]] of Object.entries(esito)) num(`libreria ${k}: ${n} clip giuste in ${casi.length} discorsi, ${s.toFixed(0)} s (${(100 * s / sec).toFixed(1)}% del tempo)`);
  for (const [k, [c, g, n, s]] of Object.entries(cerca)) num(`cerca e giudica, libreria ${k}: ${c} coppie, ${g} giuste, ${n} montate, ${s.toFixed(0)} s (${(100 * s / sec).toFixed(1)}% del tempo)`);
  fs.writeFileSync(path.join(OUT, 'scelte.json'), JSON.stringify(scelte, null, 1));
  // la lista da leggere: una pagina per clip in un video, così si guarda in privato con l'agente «guarda»
  lista.forEach((c, i) => fs.writeFileSync(path.join(tmp, `t${String(i).padStart(2, '0')}.txt`), [`${i + 1}. ${c.mostra}`, `COME: ${c.come}`, `PAROLE: ${(c.parole || []).join(', ')}`, `NOME: ${c.nome}   VIDEO: ${c.video}`].map((r) => r.replace(/(.{1,46})(\s|$)/g, '$1\n').trim()).join('\n\n')));
  for (let i = 0; i < lista.length; i++) await es('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x141416:s=1080x720', '-vf', `drawtext=textfile=${path.join(tmp, `t${String(i).padStart(2, '0')}.txt`)}:fontcolor=white:fontsize=36:line_spacing=10:x=40:y=40:expansion=none`, '-frames:v', '1', path.join(tmp, `p${String(i).padStart(2, '0')}.png`)]);
  await es('ffmpeg', ['-y', '-v', 'error', '-framerate', '1', '-i', path.join(tmp, 'p%02d.png'), '-r', '25', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', path.join(OUT, 'da-girare.mp4')]);
}
