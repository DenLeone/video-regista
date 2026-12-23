// Cosa distingue i video che tengono da quelli che no (23/12): numeri di Instagram e YouTube già salvati dall'Analista + piano e
// revisione di ogni video in 02 · Fatti. Dal laboratorio: { "numeri": {} }. Repo PUBBLICO: nel log solo conteggi e correlazioni.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const REMOTE = process.env.REGISTA_REMOTE || 'gdrive', FATTI = '02 · Fatti';
const num = (...a) => console.log('[prova] fatto', ...a); // SOLO numeri
const rclone = (...a) => new Promise((ok, no) => execFile('rclone', a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 5 * 60 * 1000 }, (e, o) => (e ? no(e) : ok(o))));
const med = (v) => { const a = v.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : NaN; };
const norm = (s) => String(s || '').toLowerCase().replace(/#\S+/g, '').replace(/[^a-z0-9àèéìòù]+/g, ' ').trim().slice(0, 60);

/** correlazione di Spearman (ranghi medi sui pari) */
export function spearman(x, y) {
  const c = x.map((a, i) => [a, y[i]]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b)), n = c.length;
  if (n < 5) return { r: NaN, n };
  const ranghi = (v) => { const o = v.map((a, i) => [a, i]).sort((p, q) => p[0] - q[0]), r = []; for (let i = 0; i < n;) { let j = i; while (j + 1 < n && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2; i = j + 1; } return r; };
  const a = ranghi(c.map((p) => p[0])), b = ranghi(c.map((p) => p[1])), m = (n - 1) / 2;
  let s = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { s += (a[i] - m) * (b[i] - m); sa += (a[i] - m) ** 2; sb += (b[i] - m) ** 2; }
  return { r: sa && sb ? s / Math.sqrt(sa * sb) : NaN, n };
}

/** cosa c'è nel montaggio, in numeri */
export function misureDelPiano(P) {
  const clips = P?.clips || []; if (!clips.length) return null;
  let t = 0, broll = 0, ins = 0, cambi3 = 0, piuLunga = 0, primaBroll = NaN;
  for (const c of clips) {
    const d = Math.max(0, c.end - c.start); if (t > 0 && t < 3) cambi3++;
    if (c.inserto) { ins += d; if (t < 3) cambi3++; } if (c.broll) broll += d;
    if ((c.broll || c.inserto) && Number.isNaN(primaBroll)) primaBroll = t;
    if (!c.broll && !c.inserto) piuLunga = Math.max(piuLunga, d); t += d;
  }
  const kw = P.keywords || [], sch = P.schermate || [], parole = P.parole || [];
  for (const k of [...kw, ...sch]) if (k.at > 0.2 && k.at < 3) cambi3++;
  return { durata: t, clipAlMinuto: 60 * clips.length / t, broll: broll / t, inserti: ins / t, copertura: (broll + ins) / t, cambi3, piuLunga, primaImmagine: Number.isNaN(primaBroll) ? t : primaBroll,
    titoloA0: kw.some((k) => k.at < 0.3) ? 1 : 0, scritteAlMinuto: 60 * (kw.length + sch.length) / t, paroleAlSecondo: parole.length / t, parole3: parole.filter((p) => p.at < 3).length, primaParola: parole[0]?.at ?? NaN };
}

const TEMI = { 'scritta sopra viso o prodotto': /(sopra|copr\w+|davanti)[^.]{0,40}(vis|facci|volt|prodott|testa|mani)/i, 'sottotitolo sbagliato': /(sottotitol|trascri|scritt[oa] )[^.]{0,60}(sbagli|error|invece|dice|manca)|errore di battitura/i,
  'parola o frase tagliata': /tronc|tagliat[ao] |mozz|interrott|si interrompe/i, 'pausa o vuoto': /pausa|silenzi|vuot|mort[oa]/i, 'ripetizione': /ripet|due volte|ridett|balbett/i, 'immagine non pertinente': /non c.entra|pertinent|non si vede|non mostr|generic/i,
  'musica o volume': /music|volume|audio|rumor/i, 'sfocato o buio': /sfoc|bui[oa]|mosso|fuori fuoco/i, 'testo troppo veloce o tagliato': /veloc|legger|fuori dallo schermo|tagliato ai bordi/i, 'finale': /final|chiud|bruscam/i, 'fotogramma fermo o nero': /bloccat|nero|ferm[oa]|freez/i };

export default async function provaNumeri(_, { OUT }) {
  const leggi = (p) => rclone('cat', `${REMOTE}:${p}`).then(JSON.parse).catch(() => null);
  const st = await leggi('00 · Preparazione/_analista/statistiche.json');
  const el = (await rclone('lsf', `${REMOTE}:${FATTI}`, '-R', '--max-depth', '3', '--files-only', '--include', '*/_regista/piano.json')).split('\n').filter(Boolean).map((p) => p.split('/')[0]);
  const video = []; let k = 0;
  await Promise.all(Array.from({ length: 12 }, async () => { while (k < el.length) { const c = el[k++], d = `${FATTI}/${c}`;
    const [piano, rev, pub, testi] = await Promise.all(['_regista/piano.json', '_squadra/revisione.json', '_squadra/pubblicato.json', '_squadra/testi.json'].map((f) => leggi(`${d}/${f}`)));
    if (piano) video.push({ piano, rev, pub, testi, m: misureDelPiano(piano) }); } }));
  num(`cartelle con piano ${video.length}, con revisione ${video.filter((v) => v.rev).length}; post nei numeri: ig ${st?.video?.filter((v) => v.p === 'ig').length ?? 0}, tt ${st?.video?.filter((v) => v.p === 'tt').length ?? 0}, yt ${st?.video?.filter((v) => v.p === 'yt').length ?? 0}`);
  // 1. cosa trova il Revisore
  const rev = video.filter((v) => v.rev), pr = rev.flatMap((v) => v.rev.problemi || []), per = {};
  for (const p of pr) { const q = per[p.tipo] ||= { alta: 0, media: 0, bassa: 0 }; q[p.gravita]++; }
  num(`revisioni ${rev.length}, voto mediano ${med(rev.map((v) => v.rev.voto))}, non pronti ${rev.filter((v) => !v.rev.pronto).length}, problemi ${pr.length}`);
  for (const t of ['testo', 'taglio', 'audio', 'immagine', 'ritmo']) if (per[t]) num(`  tipo ${t}: alta ${per[t].alta}, media ${per[t].media}, bassa ${per[t].bassa}`);
  for (const [t, re] of Object.entries(TEMI)) { const x = rev.filter((v) => (v.rev.problemi || []).some((p) => re.test(p.cosa))); num(`  tema ${t}: ${x.length} video su ${rev.length}, gravi ${pr.filter((p) => p.gravita === 'alta' && re.test(p.cosa)).length}`); }
  // 2. Instagram e YouTube: numeri contro montaggio
  const trova = (v) => video.find((x) => v.link && x.pub?.instagram?.link?.split('?')[0] === v.link.split('?')[0]) || video.find((x) => { const a = norm(v.p === 'yt' ? x.testi?.youtube?.titolo : v.p === 'ig' ? x.testi?.instagram?.testo : x.testi?.tiktok?.testo), t = norm(v.titolo); return a && t && (a.startsWith(t.slice(0, 30)) || t.startsWith(a.slice(0, 30))); });
  const post = (st?.video || []).map((v) => ({ ...v, nostro: trova(v) }));
  const ig = post.filter((v) => v.p === 'ig'), igs = ig.filter((v) => v.salto != null);
  const q = (v, p) => { const a = [...v].filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) * p)] : NaN; };
  num(`ig: salto nei primi 3 s su ${igs.length} post: quartili ${[0.1, 0.25, 0.5, 0.75, 0.9].map((p) => q(igs.map((v) => v.salto), p)).join(' / ')}%, visione media mediana ${med(ig.map((v) => v.visioneMedia))} s, abbinati ${ig.filter((v) => v.nostro).length}`);
  const c1 = (nome, x, y) => { const { r, n } = spearman(x, y); num(`  ${nome}: ${Number.isFinite(r) ? r.toFixed(2) : '—'} (n ${n})`); };
  c1('views con salto', igs.map((v) => v.views), igs.map((v) => v.salto)); c1('views con visione media', ig.map((v) => v.views), ig.map((v) => v.visioneMedia)); c1('views con condivisioni per view', ig.map((v) => v.views), ig.map((v) => v.condivisioni / Math.max(1, v.views)));
  const ab = ig.filter((v) => v.nostro?.m);
  num(`montaggio contro numeri (${ab.length} reel abbinati): correlazione col salto · con la visione media · con le views`);
  if (ab.length) for (const c of Object.keys(ab[0].nostro.m)) { const x = ab.map((v) => v.nostro.m[c]); const f = (y) => { const { r } = spearman(x, y); return Number.isFinite(r) ? r.toFixed(2) : '—'; };
    num(`  ${c} (mediana ${med(x).toFixed(2)}): ${f(ab.map((v) => v.salto ?? NaN))} · ${f(ab.map((v) => v.visioneMedia ?? NaN))} · ${f(ab.map((v) => v.views))}`); }
  // 3. la curva di YouTube: quanti restano, e dove se ne vanno
  const cu = post.filter((v) => v.p === 'yt' && Array.isArray(v.curva) && v.curva.length > 5);
  if (cu.length) { const a = (v, x) => { const i = v.curva.findIndex((p) => p[0] >= x); return v.curva[i < 0 ? v.curva.length - 1 : i][1] / (v.curva[0][1] || 1); };
    num(`yt: curve ${cu.length}, restano (mediana) ${[0.05, 0.1, 0.25, 0.5, 0.75, 0.95].map((x) => `${Math.round(100 * x)}%→${Math.round(100 * med(cu.map((v) => a(v, x))))}`).join(', ')}`); }
  // 4. gli ultimi 12 montaggi: come sono fatti
  for (const c of ['durata', 'clipAlMinuto', 'copertura', 'cambi3', 'piuLunga', 'primaImmagine', 'scritteAlMinuto', 'paroleAlSecondo', 'primaParola']) num(`tutti i montaggi, ${c}: ${[0.1, 0.5, 0.9].map((p) => q(video.map((v) => v.m?.[c] ?? NaN), p).toFixed(2)).join(' / ')}`);
  fs.writeFileSync(path.join(OUT, 'numeri.json'), JSON.stringify({ rev: rev.map((v) => v.rev), post: post.map(({ nostro, ...v }) => ({ ...v, m: nostro?.m })) }));
}

/** { "immagini": { "quanti": 20 } }: negli ultimi montaggi, cosa c'era da mostrare e cosa ha chiesto la regia (solo conteggi) */
export async function provaImmagini({ quanti = 20 } = {}) {
  const leggi = (p) => rclone('cat', `${REMOTE}:${p}`).then(JSON.parse).catch(() => null);
  const lib = (await rclone('lsf', '-R', '--files-only', `${REMOTE}:${process.env.DIR_ASSETS || '12 · Risorse/Assets'}/Sfondi e B-roll`).catch(() => '')).split('\n').filter(Boolean);
  const pre = (p) => (/^(hook|stacco|tech|shop)_/i.exec(p.split('/').pop()) || [])[1]?.toLowerCase() || 'altri', q = {};
  for (const p of lib) { const g = `${/^(9-16|16-9)\//.test(p) ? p.split('/')[0] : 'fuori'} ${pre(p)}`; q[g] = (q[g] || 0) + 1; }
  const reg = await leggi('00 · Preparazione/_stock-usati.json');
  num(`libreria B-roll: ${lib.length} file (${Object.entries(q).map(([k, n]) => `${k} ${n}`).join(', ')}), usati almeno una volta ${Object.keys(reg || {}).length}, volte ${Object.values(reg || {}).reduce((s, x) => s + (x.n || 0), 0)}`);
  const cart = JSON.parse(await rclone('lsjson', '--dirs-only', `${REMOTE}:${FATTI}`)).sort((a, b) => String(b.ModTime).localeCompare(String(a.ModTime))).slice(0, quanti);
  const tot = { n: 0, discorso: 0, soloVoce: 0, stock: 0 };
  const righe = await Promise.all(cart.map(async (c) => {
    const d = `${FATTI}/${c.Name}/_regista`; const [p, m, r] = await Promise.all(['piano.json', 'materiale.json', 'regia.json'].map((f) => leggi(`${d}/${f}`)));
    if (!p || !m) return null;
    const S = (m.sorgenti || []), vid = S.filter((s) => s.tipo === 'video' && !s.stock), extra = vid.filter((s) => !s.principale && !s.sync), t = (p.clips || []).reduce((s, x) => s + x.end - x.start, 0);
    tot.n++; if (m.modoDiscorso) tot.discorso++; if (!extra.length && !(m.immagini || []).length) tot.soloVoce++; const st = (r?.sequenza || []).filter((x) => x.stock).length; if (st) tot.stock++;
    const n = (k) => (Array.isArray(p[k]) ? p[k].length : 0), cose = ['schermate', 'moduli', 'documenti', 'mappe', 'grafici', 'icone', 'iconeConcetto', 'etichette'].filter((k) => n(k)).map((k) => `${k} ${n(k)}`).join(', ');
    const visti = [...(p.clips || []).filter((x) => x.broll || x.inserto).map((x) => x.end - x.start), ...['schermate', 'moduli', 'documenti', 'mappe', 'grafici'].flatMap((k) => (p[k] || []).map((x) => x.dur || 0))].reduce((a, b) => a + b, 0);
    const NOTI = /^(blackden-[a-z0-9-]+|Cinematico|Kal|KalOrizzontale|Kal Orizzontale|Ultra|Ultron|Pulito|Viral|ParametricReel)$/i, stile = [p.stileParametrico, p.style_id, r?.stile, p.stile, p.grafica?.nome, p.stileSlug].find((x) => typeof x === 'string' && NOTI.test(x)) || (p.stile || p.grafica ? 'altro' : '?');
    const giorno = String(c.ModTime).slice(5, 10);
    return `${giorno} ${stile} · ${Math.round(t)} s, video di Denis ${vid.length} (oltre alla voce ${extra.length}), immagini ${(m.immagini || []).length}, discorso ${m.modoDiscorso ? 1 : 0}, stock chiesti ${st}, inserti chiesti ${(r?.sequenza || []).filter((x) => x.inserto || x.broll).length}, moduli chiesti ${(r?.moduli || []).length}, nel piano: ${cose || 0}, secondi con qualcosa da vedere ${Math.round(visti)}`;
  }));
  righe.filter(Boolean).forEach((x, i) => num(`${i + 1}: ${x}`));
  num(`TOTALE ${tot.n}: discorso ${tot.discorso}, solo la voce in cartella ${tot.soloVoce}, con stock ${tot.stock}`);
}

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
      const riga = /immagini del discorso: (\d+ proposte.*)/.exec(fs.readFileSync(`${o}.log`, 'utf8'))?.[1]; if (riga) num(`${i + 1}: ${riga}`); // solo numeri e nomi degli strumenti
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
