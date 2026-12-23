// Prova (23/12, «Sistema inizi di frase»): perché alcuni inizi di frase restano fuori di ~1 s dopo l'allineatore, e quale regola li corregge.
// Dal laboratorio: { "inizi": { "da": "<cartella dei parole-N.json>", "altri": 8, "url": …, "dizionario": … } }.
// «altri» = clip parlate mai usate per scegliere la regola, con le parole di Groq già in cache (niente crediti). Repo PUBBLICO: nel log solo numeri.
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { azzeraAllinea, preparaAllinea } from './allinea.mjs';
import { DIR_ARCHIVIO } from './archivio.mjs';
import { conVoceNascosta, frasi, HOP, inviluppo, limitaParoleAlSuono, silenziSorgente, sogliaVoce } from './audio.mjs';
import { chiaveClip, scaricaCacheClip } from './cache-clip.mjs';
import { coppie, erroriBordi } from './prova-allineatore.mjs';
import { parolaBuco } from './controlli-video.mjs';
import { norm, quantile, riempitivo } from './prova-scribe.mjs';
import { ripetizioniDelParlato } from './regia.mjs';
import { profiloTaglio } from './taglio.mjs';

const REMOTE = process.env.REGISTA_REMOTE || 'gdrive', QUI = path.dirname(fileURLToPath(import.meta.url));
const num = (...a) => console.log('[prova] fatto', ...a); // passa dal filtro di muto.sh: SOLO numeri
const rclone = (...a) => execFileSync('rclone', a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 20 * 60 * 1000, stdio: ['ignore', 'pipe', 'pipe'] });
const riga = (v) => `n ${v.length}, mediana ${Math.round(1000 * (quantile(v, 0.5) ?? 0))} ms, p90 ${Math.round(1000 * (quantile(v, 0.9) ?? 0))} ms, oltre 150 ms ${v.filter((x) => x > 0.15).length}, oltre 500 ms ${v.filter((x) => x > 0.5).length}`;

/** come la fine di allinea() in allinea.py, con la regola «mi fido?» da fuori */
export function applica(parole, grezzi, fido) {
  const p = parole.map((x, i) => { const g = grezzi[i]; return g && fido(i, g, x) ? { w: x.w, s: g.s, e: Math.max(g.e, g.s + 0.04) } : { ...x }; });
  p.forEach((x, i) => {
    if (i) x.s = Math.max(x.s, p[i - 1].e);
    if (i < p.length - 1) x.e = Math.min(x.e, Math.max(x.s + 0.04, p[i + 1].s));
    x.e = Math.max(x.e, x.s + 0.02);
  });
  return p;
}
const dentro = (sil, t) => sil.some(([a, b]) => t > a + 0.05 && t < b - 0.05);

export function regole(parole, grezzi, sil) {
  const d = (i) => Math.abs(grezzi[i].s - parole[i].s);
  // una parola lontana è credibile se la precedente e la seguente ritrovate stanno in ordine attorno e almeno una è vicina a Groq
  const vicina = (i, passo) => { for (let k = i + passo, n = 0; k >= 0 && k < parole.length && n < 3; k += passo, n++) if (grezzi[k] && d(k) <= 1) return true; return false; };
  const oltre = (max, extra) => (i, g) => d(i) <= 1 || (d(i) <= max && extra(i, g));
  return {
    oggi: (i) => d(i) <= 1,
    'entro 2 s': (i) => d(i) <= 2, 'entro 3 s': (i) => d(i) <= 3, 'entro 5 s': (i) => d(i) <= 5,
    'punteggio -0.5 entro 5': oltre(5, (i, g) => g.p > -0.5),
    'punteggio -1 entro 5': oltre(5, (i, g) => g.p > -1),
    'vicine entro 5': oltre(5, (i) => vicina(i, 1) || vicina(i, -1)),
    'seguente entro 5': oltre(5, (i) => vicina(i, 1)),
    'groq nel silenzio entro 5': oltre(5, (i) => dentro(sil, parole[i].s)),
  };
}

export default async function provaInizi({ da, altri = 8, url, dizionario }, { OUT, SCARICO }) {
  const dir = path.join(SCARICO, 'inizi'); fs.mkdirSync(dir, { recursive: true });
  azzeraAllinea();
  const m = preparaAllinea({ env: { ...process.env, ALLINEA_MODELLO: '', ALLINEA_MODELLO_URL: url, ALLINEA_DIZIONARIO_URL: dizionario, ALLINEA_DIR: path.join(dir, 'modello') } });
  if (!m) { num('modello non riuscito'); process.exitCode = 1; return; }
  const lista = [], usati = new Set();
  try {
    for (const f of JSON.parse(rclone('lsjson', '--files-only', `${REMOTE}:${da}`)).filter((x) => /^parole-\d+\.json$/.test(x.Name)).map((x) => x.Name).sort()) {
      const d = JSON.parse(rclone('cat', `${REMOTE}:${da}/${f}`)); usati.add(d.file); lista.push({ gruppo: 'scelta', file: d.file, whisper: d.whisper, scribe: d.scribe });
    }
    const video = JSON.parse(rclone('lsjson', '-R', '--files-only', '--hash', `${REMOTE}:${DIR_ARCHIVIO}`)).filter((f) => /\.(mp4|mov|insv|m4a|wav)$/i.test(f.Name) && !usati.has(f.Path));
    const voci = scaricaCacheClip({ rclone, R: REMOTE, chiavi: video.map(chiaveClip), dir: path.join(dir, 'cache') });
    const buone = video.map((f) => ({ f, r: voci.get(chiaveClip(f))?.regista })).filter((x) => x.r?.parole?.length >= 60 && !x.r.allineate && x.r.durata >= 30 && x.r.durata <= 240)
      .sort((a, b) => String(b.f.ModTime).localeCompare(String(a.f.ModTime)));
    num(`clip con le parole di Groq in cache: ${buone.length}`);
    const prodotti = new Set();
    for (const x of buone) { const pr = x.f.Path.split('/')[0]; if (prodotti.has(pr) || prodotti.size >= altri) continue; prodotti.add(pr); lista.push({ gruppo: 'controprova', file: x.f.Path, whisper: x.r.parole }); }
  } catch (e) { num(`elenco non riuscito (${e.code || e.name})`); process.exitCode = 1; if (!lista.length) return; }
  const tot = {}; let n = 0;
  for (const d of lista) {
    let passo = 'scarico', src = null;
    try {
      src = path.join(dir, `sorgente${path.extname(d.file).toLowerCase()}`); const wav = path.join(dir, 'voce.wav');
      rclone('copyto', `${REMOTE}:${DIR_ARCHIVIO}/${d.file}`, src, '--multi-thread-streams', '4');
      passo = 'audio'; execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', src, '-map', '0:a:0', '-ac', '1', '-ar', '16000', wav], { stdio: ['ignore', 'pipe', 'pipe'] });
      const sil = silenziSorgente(inviluppo(wav));
      passo = 'modello'; const e = path.join(dir, 'p.json'), u = path.join(dir, 'g.json'); fs.writeFileSync(e, JSON.stringify(d.whisper));
      const r = spawnSync(m.py, [path.join(QUI, 'prova-grezzi.py'), wav, e, u, m.modello, m.dizionario], { encoding: 'utf8', timeout: 600000 });
      if (r.status !== 0) { num(`modello non riuscito (uscita ${r.status})`); continue; }
      const grezzi = JSON.parse(fs.readFileSync(u, 'utf8')); n++;
      passo = 'misure';
      const W = d.whisper, posto = new Map(W.map((p, i) => [p, i]));
      const cs = d.scribe ? coppie(W, d.scribe) : [], conS = new Map(cs.map(([a, s]) => [posto.get(a), s]));
      const dopo = (t) => sil.some(([a, b]) => b - a >= 0.25 && Math.abs(b - t) < 0.15);
      // i casi: numeri soli. g−S e a−S = distanza da Scribe di Groq e del grezzo; p = punteggio; l = lettere; Gsil = Groq parte in un silenzio
      W.forEach((p, i) => {
        const g = grezzi[i], s = conS.get(i); if (!g) return;
        if (Math.abs(g.s - p.s) <= 1 && !(s && Math.abs(g.s - s.s) > 0.3)) return;
        const near = [-2, -1, 1, 2].map((k) => (grezzi[i + k] ? (grezzi[i + k].s - W[i + k].s).toFixed(1) : '-')).join('/');
        num(`caso ${n}.${i} a-g ${(g.s - p.s).toFixed(2)}${s ? ` g-S ${(p.s - s.s).toFixed(2)} a-S ${(g.s - s.s).toFixed(2)}${dopo(s.s) ? ' INIZIO' : ''}` : ''} p ${g.p} l ${g.n} durG ${(p.e - p.s).toFixed(2)} durA ${(g.e - g.s).toFixed(2)} Gsil ${dentro(sil, p.s) ? 1 : 0} Asil ${dentro(sil, g.s) ? 1 : 0} dopoSil ${dopo(g.s) ? 1 : 0} vicine ${near}`);
      });
      const R = regole(W, grezzi, sil);
      for (const [k, fido] of [['groq', () => false], ...Object.entries(R)]) {
        const q = applica(W, grezzi, fido), t = ((tot[d.gruppo] ||= {})[k] ||= { attacchi: [], code: [], tutte: [], inizi: [], spostate: 0 });
        const b = erroriBordi(q, sil); t.attacchi.push(...b.attacchi); t.code.push(...b.code);
        for (const [i, s] of conS) { const x = Math.abs(q[i].s - s.s); t.tutte.push(x); if (dopo(s.s)) t.inizi.push(x); }
        t.spostate += W.filter((p, i) => grezzi[i] && fido(i, grezzi[i]) && Math.abs(grezzi[i].s - p.s) > 1).length;
      }
      fs.writeFileSync(path.join(OUT, `grezzi-${n}.json`), JSON.stringify({ gruppo: d.gruppo, file: d.file, whisper: W, scribe: d.scribe, grezzi, silenzi: sil }));
    } catch (e) { num(`una clip saltata, passo ${passo} non riuscito (${e.code || e.name})`); }
    finally { if (src) fs.rmSync(src, { force: true }); }
  }
  for (const [g, T] of Object.entries(tot)) for (const [k, t] of Object.entries(T)) {
    num(`${g} · ${k} · attacchi ${riga(t.attacchi)}, spostate oltre 1 s ${t.spostate}`);
    if (t.tutte.length) { num(`${g} · ${k} · da Scribe ${riga(t.tutte)}`); num(`${g} · ${k} · inizi frase ${riga(t.inizi)}`); }
  }
  num(`${n} clip su ${lista.length}`);
  if (!n) process.exitCode = 1;
}

/** ✂️ cosa resta fuori dal taglio con ogni regola. Riusa i grezzi-N.json della diagnosi (stesse clip, niente modello): serve solo l'audio.
 *  { "taglio": { "da": "<cartella dei grezzi-N.json>" } } */
export async function provaTaglio({ da }, { OUT, SCARICO }) {
  const dir = path.join(SCARICO, 'taglio'); fs.mkdirSync(dir, { recursive: true });
  const { pausaMax, attacco, coda } = profiloTaglio({});
  const nomi = JSON.parse(rclone('lsjson', '--files-only', `${REMOTE}:${da}`)).filter((x) => /^grezzi-\d+\.json$/.test(x.Name)).map((x) => x.Name).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0]);
  const tot = {}; let fatti = 0, prossimo = 0;
  const una = async (nome) => {
    const n = nome.match(/\d+/)[0], d = JSON.parse(rclone('cat', `${REMOTE}:${da}/${nome}`)), src = path.join(dir, `s${n}${path.extname(d.file).toLowerCase()}`), wav = path.join(dir, `v${n}.wav`);
    try {
      await new Promise((ok, no) => execFile('rclone', ['copyto', `${REMOTE}:${DIR_ARCHIVIO}/${d.file}`, src, '--multi-thread-streams', '4'], { timeout: 20 * 60 * 1000 }, (e) => (e ? no(e) : ok())));
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', src, '-map', '0:a:0', '-ac', '1', '-ar', '16000', wav], { stdio: ['ignore', 'pipe', 'pipe'] });
      const db = inviluppo(wav), durata = db.length * HOP, { fondo, voce } = sogliaVoce(db), soglia = fondo + (voce - fondo) * 0.35;
      fs.writeFileSync(path.join(OUT, `db-${n}.json`), JSON.stringify(Array.from(db, (x) => +x.toFixed(1)))); // così la prossima misura non riscarica niente
      // parole di Scribe che Groq non ha scritto: le vere «parole nascoste»
      const scritte = d.scribe ? new Set(coppie(d.whisper, d.scribe).map(([, s]) => s)) : null, vere = (d.scribe || []).filter((p) => norm(p.w) && !riempitivo(p.w));
      const R = regole(d.whisper, d.grezzi, d.silenzi), modi = { groq: null, oggi: R.oggi, nuova: R['punteggio -1 entro 5'] };
      for (const [k, fido] of Object.entries(modi)) {
        const q = fido ? applica(d.whisper, d.grezzi, fido) : d.whisper;
        const fr = frasi(limitaParoleAlSuono(q, db), db, durata, { maxDur: 3, minDur: 0.6, pausaMax, attacco, coda, tagliaPause: true, allineate: Boolean(fido) }).map((f, i) => ({ ...f, id: `F${i + 1}`, principale: 'V' }));
        const in_ = (t) => fr.some((f) => t >= f.inizio && t <= f.fine), fuori = vere.filter((p) => !in_((p.s + p.e) / 2));
        let v = 0, tenuta = 0; for (let i = 0; i < db.length; i++) if (db[i] > soglia) { v++; if (in_(i * HOP)) tenuta++; }
        const mont = fr.reduce((a, f) => a + f.fine - f.inizio, 0), rip = ripetizioniDelParlato(fr).size;
        const t = ((tot[d.gruppo] ||= {})[k] ||= { scritte: 0, nascoste: 0, tutteN: 0, voceFuori: 0, mont: 0, rip: 0, frasi: 0 });
        const fs_ = fuori.filter((p) => scritte.has(p)).length, fn = fuori.length - fs_, nasc = scritte ? vere.filter((p) => !scritte.has(p)).length : 0;
        t.scritte += fs_; t.nascoste += fn; t.tutteN += nasc; t.voceFuori += (v - tenuta) * HOP; t.mont += mont; t.rip += rip; t.frasi += fr.length;
        num(`${n} ${k}: montato ${mont.toFixed(1)} s, voce fuori ${((v - tenuta) * HOP).toFixed(1)} s, frasi ${fr.length}, ripetizioni ${rip}${d.scribe ? `, parole fuori: scritte ${fs_}, nascoste ${fn} su ${nasc}` : ''}`);
      }
      fatti++;
    } catch (e) { num(`${n} saltata, non riuscita (${e.code || e.name})`); }
    finally { fs.rmSync(src, { force: true }); }
  };
  await Promise.all([1, 2, 3].map(async () => { while (prossimo < nomi.length) await una(nomi[prossimo++]); }));
  for (const [g, T] of Object.entries(tot)) for (const [k, t] of Object.entries(T)) num(`TOTALE ${g} ${k}: montato ${t.mont.toFixed(1)} s, voce fuori ${t.voceFuori.toFixed(1)} s, frasi ${t.frasi}, ripetizioni ${t.rip}, parole fuori: scritte ${t.scritte}, nascoste ${t.nascoste} su ${t.tutteN}`);
  num(`${fatti} clip su ${nomi.length}`);
  if (fatti < nomi.length) process.exitCode = 1;
}

/** 🕳️ come provaTaglio, dai db-N.json salvati (niente scarico): la regola nuova che ricorda dove Groq copriva la voce, e che parole sono quelle perse.
 *  { "nascoste": { "da": "<cartella>" } } */
export async function provaNascoste({ da }, { SCARICO }) {
  const dir = path.join(SCARICO, 'nascoste'); fs.mkdirSync(dir, { recursive: true });
  const { pausaMax, attacco, coda } = profiloTaglio({});
  rclone('copy', `${REMOTE}:${da}`, dir, '--include', 'grezzi-*.json', '--include', 'db-*.json');
  const tot = {}; let n = 0;
  for (const nome of fs.readdirSync(dir).filter((x) => /^grezzi-/.test(x))) {
    const k0 = nome.match(/\d+/)[0], d = JSON.parse(fs.readFileSync(path.join(dir, nome), 'utf8')), db = Float32Array.from(JSON.parse(fs.readFileSync(path.join(dir, `db-${k0}.json`), 'utf8')));
    const durata = db.length * HOP, { fondo, voce } = sogliaVoce(db), soglia = fondo + (voce - fondo) * 0.35; n++;
    const scritte = d.scribe ? new Set(coppie(d.whisper, d.scribe).map(([, s]) => s)) : null, S = d.scribe || [];
    const R = regole(d.whisper, d.grezzi, d.silenzi), nuova = applica(d.whisper, d.grezzi, R['punteggio -1 entro 5']), prima = limitaParoleAlSuono(d.whisper, db);
    const oggi = applica(d.whisper, d.grezzi, R.oggi);
    const modi = { groq: [prima, false], oggi: [limitaParoleAlSuono(oggi, db), true], nuova: [limitaParoleAlSuono(nuova, db), true], finale: [limitaParoleAlSuono(conVoceNascosta(nuova, prima, db), db), true] }; // come regista.mjs
    for (const [k, [q, allineate]] of Object.entries(modi)) {
      const fr = frasi(q, db, durata, { maxDur: 3, minDur: 0.6, pausaMax, attacco, coda, tagliaPause: true, allineate }).map((f, i) => ({ ...f, id: `F${i + 1}`, principale: 'V' }));
      const in_ = (t) => fr.some((f) => t >= f.inizio && t <= f.fine);
      let v = 0; for (let i = 0; i < db.length; i++) if (db[i] > soglia && !in_(i * HOP)) v++;
      const t = ((tot[d.gruppo] ||= {})[k] ||= { mont: 0, voce: 0, scritte: 0, nascoste: 0, ridette: 0, ehm: 0, frasi: 0, muti: 0, buchi: 0 });
      t.buchi += fr.filter((f) => parolaBuco(q.filter((w) => w.s >= f.inizio - 0.3 && w.s < f.fine)) >= 0).length;
      t.mont += fr.reduce((a, f) => a + f.fine - f.inizio, 0); t.voce += v * HOP; t.frasi += fr.length; t.muti += fr.filter((f) => !f.testo.trim()).length;
      S.forEach((p, i) => {
        if (!norm(p.w) || in_((p.s + p.e) / 2)) return;
        if (riempitivo(p.w)) { t.ehm++; return; }
        if (scritte.has(p)) { t.scritte++; return; }
        t.nascoste++; if (S.slice(Math.max(0, i - 8), i + 9).some((x) => x !== p && norm(x.w) === norm(p.w))) t.ridette++; // detta di nuovo lì vicino: falsa partenza
      });
    }
  }
  for (const [g, T] of Object.entries(tot)) for (const [k, t] of Object.entries(T)) num(`TOTALE ${g} ${k}: montato ${t.mont.toFixed(1)} s, voce fuori ${t.voce.toFixed(1)} s, frasi ${t.frasi} (senza testo ${t.muti}), fuori: scritte ${t.scritte}, nascoste ${t.nascoste} (ridette vicino ${t.ridette}), ripetizioni nascoste viste ${t.buchi}`);
  num(`${n} clip`);
}
