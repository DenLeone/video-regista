// Prova della sola regia dei discorsi (23/12): quante immagini mette e quante c'entrano, senza montare niente (lab/regia-immagini*.json).
// Repo PUBBLICO: nel log solo conteggi.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const REMOTE = process.env.REGISTA_REMOTE || 'gdrive', FATTI = '02 · Fatti';
const num = (...a) => console.log('[prova] fatto', ...a); // SOLO numeri
const rclone = (...a) => new Promise((ok, no) => execFile('rclone', a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 5 * 60 * 1000 }, (e, o) => (e ? no(e) : ok(o))));
const med = (v) => { const a = v.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : NaN; };

/** le cose da vedere di una regia di discorso, sui tempi del montaggio: { t, tratti: [{ da, a, tipo }], pezzi: [{ frase, stock }] } */
export function cosaSiVede({ sequenza, piano }, frasi) {
  const F = new Map(frasi.map((f) => [f.id, f])); let t = 0; const tratti = [], pezzi = [];
  for (const it of sequenza || []) {
    const f = F.get(it.frase); if (!f) continue; const d = f.fine - f.inizio;
    const tipo = ['stock', 'broll', 'grafico', 'mappa', 'evidenzia', 'inserto'].find((k) => it[k]);
    if (tipo) { tratti.push({ da: t, a: t + d, tipo }); if (it.stock) pezzi.push({ testo: f.testo, stock: String(it.stock), dur: d }); }
    t += d;
  }
  for (const m of piano?.moduli || []) tratti.push({ da: m.at, a: m.at + (m.dur || 2), tipo: 'modulo' });
  for (const k of piano?.keywords || []) if (!k.gancio && k.at >= 2.5) tratti.push({ da: k.at, a: k.at + (k.dur || 2), tipo: 'scheda' });
  for (const k of piano?.icone || []) tratti.push({ da: k.at, a: k.at + k.dur, tipo: 'logo' });
  return { t, tratti: tratti.sort((a, b) => a.da - b.da), pezzi };
}

/** { "regia": { "quanti": 8 } }: descrive la libreria (se manca) e rifà la SOLA regia sugli ultimi discorsi; niente montaggi, niente scritture nelle cartelle dei video */
export async function provaRegia({ quanti = 8, stile = 'blackden-v1', da = '' } = {}, { OUT }) {
  const radice = new URL('..', import.meta.url).pathname; // stili e moduli del motore unico vogliono zod
  if (!fs.existsSync(path.join(radice, 'node_modules', 'zod'))) await new Promise((ok, no) => execFile('npm', ['ci', '--no-audit', '--no-fund', '--ignore-scripts'], { cwd: radice, maxBuffer: 1 << 26 }, (e) => (e ? no(e) : ok())));
  const { aggiornaCatalogoBroll, chiediVeloce } = await import('./catalogo-broll.mjs');
  const { catalogo } = await aggiornaCatalogoBroll({ chiedi: chiediVeloce, log: (m) => num(m) });
  const voti = Object.values(catalogo).map((x) => x.voto); num(`voto delle clip nel verticale: mediana ${med(voti)}, sotto 5: ${voti.filter((v) => v < 5).length}, con scritte ${Object.values(catalogo).filter((x) => x.scritte).length}`);
  const leggi = (p) => rclone('cat', `${REMOTE}:${p}`).then(JSON.parse).catch(() => null);
  // `da`: regie già fatte in una prova prima (cartella Drive): si rifà solo il passaggio delle immagini, su un materiale identico
  const fatte = [];
  if (da) { await rclone('copy', `${REMOTE}:${da}`, OUT, '--include', '{mat,regia}-*.json'); for (let i = 0; i < 40; i++) { const f = path.join(OUT, `regia-${i}.json`); if (fs.existsSync(f)) { fs.renameSync(f, path.join(OUT, `prima-${i}.json`)); fatte.push(i); } } }
  const cart = da ? [] : JSON.parse(await rclone('lsjson', '--dirs-only', `${REMOTE}:${FATTI}`)).sort((a, b) => String(b.ModTime).localeCompare(String(a.ModTime))).slice(0, 30);
  const mats = da ? fatte.map((i) => JSON.parse(fs.readFileSync(path.join(OUT, `mat-${i}.json`), 'utf8'))) : (await Promise.all(cart.map((c) => leggi(`${FATTI}/${c.Name}/_regista/materiale.json`)))).filter((m) => m?.modoDiscorso && m.frasi?.length > 8 && (m.sorgenti || []).filter((s) => s.tipo === 'video' && !s.stock).length === 1).slice(0, quanti);
  num(`discorsi da provare: ${mats.length}`);
  const nomeDi = new Map(Object.entries(catalogo).map(([p, v]) => [p.split('/').pop().replace(/\.[a-z0-9]{2,4}$/i, '').toLowerCase(), v]));
  const tot = { sec: 0, visti: 0, stock: 0, giusti: 0, legati: 0, riempitivi: 0, inventati: 0 }; let k = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { while (k < mats.length) {
    const i = k++, f = path.join(OUT, `mat-${i}.json`), o = path.join(OUT, `regia-${i}.json`); fs.writeFileSync(f, JSON.stringify(mats[i])); const T = Date.now();
    try {
      await new Promise((ok, no) => execFile(process.execPath, [new URL(import.meta.url).pathname, 'regia', f, o, stile, ...(da ? [path.join(OUT, `prima-${fatte[i]}.json`)] : [])], { env: { ...process.env, CARTELLA: `prova-${i}` }, maxBuffer: 1 << 28, timeout: 8 * 60 * 1000 }, (e, so, se) => { fs.writeFileSync(`${o}.log`, `${so}\n${se}`); e ? no(e) : ok(); }));
      const riga = /clip nel discorso: (\d+ coppie.*)/.exec(fs.readFileSync(`${o}.log`, 'utf8'))?.[1]; if (riga) num(`${i + 1}: ${riga}`); // solo numeri e nomi degli strumenti
      const r = JSON.parse(fs.readFileSync(o, 'utf8')), v = cosaSiVede(r, mats[i].frasi), q = {};
      for (const x of v.tratti) q[x.tipo] = (q[x.tipo] || 0) + 1;
      const misura = (z) => { let buco = 0, fine = 0, visti = 0; for (const x of [...z.tratti, { da: z.t, a: z.t }]) { buco = Math.max(buco, x.da - fine); visti += Math.max(0, x.a - Math.max(fine, x.da)); fine = Math.max(fine, x.a); } return { buco, visti }; };
      const { buco, visti } = misura(v);
      // com'era: la regia di prima con lo stesso metro (schede comprese)
      if (da) { const p = misura(cosaSiVede(JSON.parse(fs.readFileSync(path.join(OUT, `prima-${fatte[i]}.json`), 'utf8')), mats[i].frasi)); tot.prima = (tot.prima || 0) + p.visti; tot.buchiPrima = [...(tot.buchiPrima || []), p.buco]; }
      tot.buchi = [...(tot.buchi || []), buco];
      const con = v.pezzi.map((p) => ({ ...p, mostra: nomeDi.get(p.stock.replace(/\.[a-z0-9]{2,4}$/i, '').toLowerCase())?.mostra })), veri = con.filter((p) => p.mostra);
      let voti = []; if (veri.length) { try { voti = JSON.parse(await chiediVeloce([{ text: `Un montatore severo ha messo queste clip sopra la voce. Per ogni riga di': "giusta" (la clip mostra la cosa concreta nominata nella frase), "legata" (stesso argomento, ma non è la cosa nominata), "riempitivo" (generica o fuori tema). Rispondi SOLO con un array JSON di stringhe, nell'ordine.\n${veri.map((p, n) => `${n + 1}. FRASE: «${p.testo}» — CLIP: ${p.mostra}`).join('\n')}` }])); } catch { voti = []; } }
      const c = (x) => voti.filter((y) => String(y).startsWith(x)).length;
      tot.sec += v.t; tot.visti += visti; tot.stock += con.length; tot.giusti += c('giusta'); tot.legati += c('legata'); tot.riempitivi += c('riemp'); tot.inventati += con.length - veri.length;
      num(`${i + 1}: ${Math.round(v.t)} s, da vedere ${Math.round(visti)} s (${Math.round(100 * visti / v.t)}%), sola faccia al massimo ${Math.round(buco)} s, ${Object.entries(q).map(([a, b]) => `${a} ${b}`).join(', ') || 'niente'}; stock giusti ${c('giusta')}, legati ${c('legata')}, riempitivi ${c('riemp')}, nomi inventati ${con.length - veri.length}, in ${Math.round((Date.now() - T) / 1000)} s`);
    } catch (e) { num(`${i + 1}: regia non riuscita (${e.code || e.name})`); }
  } }));
  if (da) num(`PRIMA, stesso metro: da vedere ${Math.round(100 * tot.prima / Math.max(1, tot.sec))}% del tempo, sola faccia al massimo ${Math.round(med(tot.buchiPrima))} s (mediana); ora ${Math.round(med(tot.buchi))} s`);
  num(`TOTALE: da vedere ${Math.round(100 * tot.visti / Math.max(1, tot.sec))}% del tempo, stock ${tot.stock}: giusti ${tot.giusti}, legati ${tot.legati}, riempitivi ${tot.riempitivi}, inventati ${tot.inventati}`);
}
if (process.argv[2] === 'regia' && process.argv[1]?.endsWith('prova-numeri.mjs')) {
  const { _regiaPerProva } = await import('./regista.mjs');
  fs.writeFileSync(process.argv[4], JSON.stringify(await _regiaPerProva(JSON.parse(fs.readFileSync(process.argv[3], 'utf8')), process.argv[5], process.argv[6] ? JSON.parse(fs.readFileSync(process.argv[6], 'utf8')).regia : null)));
  process.exit(0);
}
