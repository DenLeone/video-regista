// Prova (22/12, chiesta da Denis): Whisper (Groq) contro Scribe v2 (ElevenLabs) su parlati veri già montati, senza montare niente.
// Si lancia dal laboratorio con { "scribe": { "quanti": 3 } }. Repo PUBBLICO: nel log solo numeri e codici d'errore; parole, nomi
// dei file e confronto vanno solo nell'uscita della ricetta (Drive).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DIR_ARCHIVIO, REGISTRO, giaMontati } from './archivio.mjs';
import { HOP, frasi, inviluppo, limitaParoleAlSuono, silenziSorgente, sogliaVoce } from './audio.mjs';
import { nomiDelProgetto } from './regista.mjs';
import { ripetizioniDelParlato } from './regia.mjs';
import { trascriviElevenLabs } from './sfx-cloud.mjs';
import { VIDEO_EXT } from './sorgenti.mjs';
import { profiloTaglio } from './taglio.mjs';

const REMOTE = process.env.REGISTA_REMOTE || 'gdrive';
const URL_GROQ = process.env.GROQ_URL || 'https://api.groq.com/openai/v1/audio/transcriptions';
const URL_GEMINI = process.env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta/models';
const num = (...a) => console.log('[prova] fatto', ...a); // passa dal filtro di muto.sh: SOLO numeri
const rclone = (...a) => execFileSync('rclone', a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 20 * 60 * 1000, stdio: ['ignore', 'pipe', 'pipe'] });
const ffmpeg = (...a) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...a], { timeout: 10 * 60 * 1000, stdio: ['ignore', 'pipe', 'pipe'] });

export const norm = (w) => String(w).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
const RIEMPITIVI = /^(e+h+m*|e*h+m+|u+h*m+|m{2,}|m+h+|a+h+|e{2,})$/;
export const riempitivo = (w) => RIEMPITIVI.test(norm(w));

/** Parole o coppie dette due volte di fila («il il», «ho fatto ho fatto»): false partenze che il taglio può togliere */
export function balbettii(parole) {
  const n = parole.map((p) => norm(p.w)).filter(Boolean);
  let q = 0;
  for (let i = 1; i < n.length; i++) {
    if (n[i] === n[i - 1]) q++;
    else if (i >= 3 && n[i] === n[i - 2] && n[i - 1] === n[i - 3]) { q++; i++; }
  }
  return q;
}

/** Tratti con voce (sopra soglia, ≥ minimo) che nessuna parola copre: lì il taglio è cieco */
export function voceScoperta(parole, db, { minimo = 0.25, margine = 0.12 } = {}) {
  const { fondo, voce } = sogliaVoce(db);
  const soglia = fondo + (voce - fondo) * 0.35;
  const coperto = new Uint8Array(db.length);
  for (const p of parole) coperto.fill(1, Math.max(0, Math.round((p.s - margine) / HOP)), Math.max(0, Math.round((p.e + margine) / HOP)));
  const tratti = [];
  let da = -1, ultimo = -1;
  const chiudi = () => { if (da >= 0 && (ultimo - da + 1) * HOP >= minimo) tratti.push([+(da * HOP).toFixed(2), +((ultimo + 1) * HOP).toFixed(2)]); da = -1; };
  for (let i = 0; i < db.length; i++) {
    if (coperto[i]) { chiudi(); continue; }
    if (db[i] > soglia) { if (da < 0) da = i; ultimo = i; } else if (da >= 0 && (i - ultimo) * HOP > 0.1) chiudi();
  }
  chiudi();
  return tratti;
}

export const quantile = (v, p) => { const a = [...v].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null; };
/** Errore dei tempi: dopo ogni silenzio vero (≥ 0,25 s) la voce riparte a un istante misurato; quanto dista la parola più vicina? */
export function erroreAttacchi(parole, silenzi) {
  const e = silenzi.filter(([a, b]) => a > 0.05 && b - a >= 0.25).map(([, b]) => Math.min(...parole.map((p) => Math.abs(p.s - b)))).filter((x) => x < 0.6);
  return { n: e.length, mediana: quantile(e, 0.5), p90: quantile(e, 0.9) };
}

/** Cosa resta nel taglio: «ehm» sentiti da uno dei due ancora dentro, parole sicure (sentite da tutti e due) finite fuori */
export function nelTaglio(tenute, tutte, { ehm, sicure }) {
  const dentro = (p) => { const m = (p.s + p.e) / 2; return tenute.some((f) => m >= f.inizio && m <= f.fine); };
  const inFrase = (p) => { const m = (p.s + p.e) / 2; return tutte.some((f) => m >= f.inizio && m <= f.fine); }; // una ripetizione tolta apposta non è una parola persa
  return { ehmRimasti: ehm.filter(dentro).length, parolePerse: sicure.filter((p) => !inFrase(p)) };
}

/** Dove le due trascrizioni non coincidono: [{ da, a, w: [parole Whisper], s: [parole Scribe] }] */
export function differenze(W, S) {
  const a = W.filter((p) => norm(p.w)), b = S.filter((p) => norm(p.w));
  const x = a.map((p) => norm(p.w)), y = b.map((p) => norm(p.w)), L = y.length + 1;
  const t = new Uint16Array((x.length + 1) * L);
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i * L + j] = x[i] === y[j] ? t[(i + 1) * L + j + 1] + 1 : Math.max(t[(i + 1) * L + j], t[i * L + j + 1]);
  const out = [];
  let i = 0, j = 0, cur = null;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { cur = null; i++; j++; continue; }
    if (!cur) out.push(cur = { w: [], s: [], i, j });
    if (j >= y.length || (i < x.length && t[(i + 1) * L + j] >= t[i * L + j + 1])) cur.w.push(a[i++]); else cur.s.push(b[j++]);
  }
  return out.filter((d) => d.w.map((p) => norm(p.w)).join('') !== d.s.map((p) => norm(p.w)).join('')).map((d) => {
    const tutte = [...d.w, ...d.s];
    return { da: Math.min(...tutte.map((p) => p.s)), a: Math.max(...tutte.map((p) => p.e)), w: d.w.map((p) => p.w), s: d.s.map((p) => p.w), sOggetti: d.s, wOggetti: d.w,
      prima: a.slice(Math.max(0, d.i - 3), d.i).map((p) => p.w).join(' '), dopo: b.slice(d.j + d.s.length, d.j + d.s.length + 3).map((p) => p.w).join(' ') };
  });
}

async function whisper(mp3, nomi) {
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(mp3)]), 'voce.mp3');
  form.append('model', 'whisper-large-v3'); form.append('language', 'it');
  if (nomi.length) form.append('prompt', nomi.join(', '));
  form.append('response_format', 'verbose_json'); form.append('timestamp_granularities[]', 'word');
  const r = await fetch(URL_GROQ, { method: 'POST', headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` }, body: form, signal: AbortSignal.timeout(180_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return ((await r.json()).words || []).map((w) => ({ w: w.word, s: +w.start.toFixed(2), e: +w.end.toFixed(2) }));
}

// giudice alla cieca: Gemini ascolta il pezzetto di ogni differenza e dice quale delle due versioni è quella detta (A e B mescolate)
async function giudice(voce, diff, dir) {
  const chiavi = [[process.env.GEMINI_API_KEY_GRATIS, ['gemini-flash-latest', 'gemini-flash-lite-latest']], [process.env.GEMINI_API_KEY, ['gemini-flash-lite-latest']]].filter(([k]) => k);
  const passo = Math.max(1, diff.length / 24);
  const scelte = Array.from({ length: Math.min(24, diff.length) }, (_, k) => diff[Math.floor(k * passo)]);
  if (!scelte.length || !chiavi.length) return null;
  const parts = [{ text: 'Sei un trascrittore italiano. Per ogni clip audio ci sono due trascrizioni, A e B, della parte centrale («…» = contesto). Scegli quella che riporta ESATTAMENTE i suoni detti, compresi «ehm», parole ripetute, mozzate e false partenze. Se cambia solo la grafia (maiuscole, cifre o lettere, unito o staccato) rispondi "pari"; se sono sbagliate tutte e due rispondi "nessuna". Rispondi SOLO con un array JSON: [{"n":1,"scelta":"A"|"B"|"pari"|"nessuna","sentito":"…"}].' }];
  scelte.forEach((d, k) => {
    d.wPrima = (k * 7 + Math.round(d.da * 10)) % 2 === 0;
    const f = path.join(dir, `clip${k}.mp3`), da = Math.max(0, d.da - 1.2);
    ffmpeg('-ss', String(da), '-i', voce, '-t', String(Math.min(12, d.a + 1.2 - da)), '-ac', '1', '-ar', '16000', '-b:a', '48k', f);
    const riga = (v) => `${d.prima} [${v.join(' ') || '(niente)'}] ${d.dopo}`;
    parts.push({ text: `Clip ${k + 1}\nA: …${riga(d.wPrima ? d.w : d.s)}…\nB: …${riga(d.wPrima ? d.s : d.w)}…` }, { inline_data: { mime_type: 'audio/mp3', data: fs.readFileSync(f).toString('base64') } });
  });
  for (const [chiave, modelli] of chiavi) for (const m of modelli) {
    try {
      const r = await fetch(`${URL_GEMINI}/${m}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chiave }, signal: AbortSignal.timeout(240_000),
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0, responseMimeType: 'application/json' } }) });
      if (!r.ok) { num(`giudice HTTP ${r.status}, provo il prossimo`); continue; }
      const voti = JSON.parse(((await r.json()).candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join(''));
      for (const v of voti) { const d = scelte[v.n - 1]; if (d) { d.voto = v.scelta === 'A' ? (d.wPrima ? 'whisper' : 'scribe') : v.scelta === 'B' ? (d.wPrima ? 'scribe' : 'whisper') : v.scelta; d.sentito = v.sentito; } }
      return { modello: m, conta: (x) => scelte.filter((d) => d.voto === x).length, n: scelte.length };
    } catch (e) { num(`giudice non valido (${e.name}), provo il prossimo`); }
  }
  return null;
}

// i parlati veri: file già montati (registro _archivio.json), uno per prodotto, dal più recente; niente B-roll e niente clip di altri
function scegli(quanti) {
  const base = `${REMOTE}:${DIR_ARCHIVIO}`;
  const elenco = JSON.parse(rclone('lsjson', '-R', '--files-only', '--no-mimetype', base));
  const registri = {};
  for (const f of elenco.filter((x) => x.Name === REGISTRO)) { try { registri[f.Path] = JSON.parse(rclone('cat', `${base}/${f.Path}`)); } catch { /* registro illeggibile: si salta */ } }
  const montati = giaMontati(registri);
  const video = elenco.filter((f) => VIDEO_EXT.includes(path.extname(f.Name).toLowerCase()) && montati.has(f.Path) && !/(^|\/)B-roll\//i.test(f.Path)
    && !/^(clip|audio|guarda)\b/i.test(f.Name) && f.Size > 20e6 && f.Size < 8e9).sort((a, b) => String(b.ModTime).localeCompare(String(a.ModTime)));
  num(`elenco: ${montati.size} montati nei registri, ${video.length} adatti`);
  const perProdotto = new Map();
  for (const f of video) { const p = f.Path.split('/')[0]; perProdotto.set(p, [...(perProdotto.get(p) || []), f]); }
  return [...perProdotto.entries()].flatMap(([prodotto, l]) => l.slice(0, 2).map((f, k) => ({ ...f, prodotto, k }))).sort((a, b) => a.k - b.k).slice(0, quanti * 4);
}

export default async function provaScribe({ quanti = 3, minimo = 40, massimo = 900 }, { OUT, SCARICO }) {
  for (const k of ['GROQ_API_KEY', 'ELEVENLABS_API_KEY']) if (!process.env[k]) throw new Error(`manca ${k}`);
  let candidati;
  try { candidati = scegli(quanti); } catch (e) { num(`elenco di Drive non riuscito (${e.code || e.name})`); process.exitCode = 1; return; }
  const dir = path.join(SCARICO, 'scribe'); fs.mkdirSync(dir, { recursive: true });
  const { pausaMax, attacco, coda } = profiloTaglio({});
  const tot = { whisper: {}, scribe: {} };
  let n = 0;
  for (const c of candidati) {
    if (n >= quanti) break;
    const src = path.join(dir, `sorgente${path.extname(c.Name).toLowerCase()}`), wav = path.join(dir, 'voce.wav'), mp3 = path.join(dir, 'voce.mp3');
    let passo = 'scarico';
    try {
      rclone('copyto', `${REMOTE}:${DIR_ARCHIVIO}/${c.Path}`, src, '--multi-thread-streams', '4');
      passo = 'audio';
      ffmpeg('-i', src, '-map', '0:a:0', '-ac', '1', '-ar', '16000', wav);
      const durata = fs.statSync(wav).size / 32000;
      const db = inviluppo(wav);
      if (durata < minimo || durata > massimo || !db || !sogliaVoce(db).haVoce) { num(`candidato saltato (${Math.round(durata)} s)`); continue; }
      ffmpeg('-i', src, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', mp3); // lo stesso mp3 del Regista per tutti e due
      const nomi = nomiDelProgetto(c.prodotto);
      const T = {};
      passo = 'whisper'; let t0 = Date.now(); T.whisper = { parole: await whisper(mp3, nomi) }; T.whisper.sec = (Date.now() - t0) / 1000;
      passo = 'scribe'; t0 = Date.now(); T.scribe = { parole: await trascriviElevenLabs(mp3, { lingua: 'it', ...(process.env.ELEVEN_URL ? { url: process.env.ELEVEN_URL } : {}) }) }; T.scribe.sec = (Date.now() - t0) / 1000;
      passo = 'misure';
      if (T.whisper.parole.length < 60 && T.scribe.parole.length < 60) { num(`candidato saltato (poche parole)`); continue; }
      n++;
      const silenzi = silenziSorgente(db);
      num(`${n}/${quanti}: ${Math.round(durata)} s di parlato`);
      for (const chi of ['whisper', 'scribe']) {
        const x = T[chi], p = limitaParoleAlSuono(x.parole, db);
        x.scoperti = voceScoperta(p, db);
        x.err = erroreAttacchi(x.parole, silenzi);
        x.frasi = frasi(p, db, durata, { maxDur: 3, minDur: 0.6, pausaMax, attacco, coda, tagliaPause: true }).map((f, i) => ({ ...f, id: `F${i + 1}`, principale: 'V' }));
        x.tolte = ripetizioniDelParlato(x.frasi);
        const v = { parole: x.parole.length, riempitivi: x.parole.filter((w) => riempitivo(w.w)).length, balbettii: balbettii(x.parole), scoperti: x.scoperti.length, secScoperti: x.scoperti.reduce((s, [a, b]) => s + b - a, 0), frasiTolte: x.tolte.size };
        x.numeri = v;
        for (const [k, q] of Object.entries(v)) tot[chi][k] = (tot[chi][k] || 0) + q;
        num(`${n} ${chi}: parole ${v.parole}, ehm ${v.riempitivi}, doppie ${v.balbettii}, voce senza parole ${v.scoperti} tratti ${v.secScoperti.toFixed(1)} s, frasi tolte ${v.frasiTolte}`);
        num(`${n} ${chi}: errore attacchi mediana ${Math.round((x.err.mediana ?? 0) * 1000)} ms, p90 ${Math.round((x.err.p90 ?? 0) * 1000)} ms su ${x.err.n}, ${x.sec.toFixed(1)} s di attesa`);
      }
      const diff = differenze(T.whisper.parole, T.scribe.parole);
      const incerte = new Set(diff.flatMap((d) => d.sOggetti));
      const ehm = T.scribe.parole.filter((w) => riempitivo(w.w)).concat(T.whisper.parole.filter((w) => riempitivo(w.w) && !T.scribe.parole.some((q) => riempitivo(q.w) && Math.abs(q.s - w.s) < 0.6)));
      for (const chi of ['whisper', 'scribe']) {
        const x = T[chi], tenute = x.frasi.filter((f) => !x.tolte.has(f.id));
        x.taglio = nelTaglio(tenute, x.frasi, { ehm, sicure: T.scribe.parole.filter((w) => !incerte.has(w) && !riempitivo(w.w)) });
        const v = { montato: tenute.reduce((q, f) => q + f.fine - f.inizio, 0), ehmRimasti: x.taglio.ehmRimasti, parolePerse: x.taglio.parolePerse.length };
        Object.assign(x.numeri, v);
        for (const [k, q] of Object.entries(v)) tot[chi][k] = (tot[chi][k] || 0) + q;
        num(`${n} ${chi} nel taglio: ${v.montato.toFixed(1)} s montati, ehm rimasti ${v.ehmRimasti} su ${ehm.length}, parole sicure fuori ${v.parolePerse}`);
      }
      const solo = (k, o) => diff.filter((d) => d[k].length && !d[o].length).length;
      num(`${n} differenze ${diff.length}: solo Whisper ${solo('w', 's')}, solo Scribe ${solo('s', 'w')}, diverse ${diff.filter((d) => d.w.length && d.s.length).length}`);
      passo = 'giudice';
      const g = await giudice(wav, diff, dir);
      if (g) {
        for (const x of ['whisper', 'scribe', 'pari', 'nessuna']) tot.voti = { ...tot.voti, [x]: (tot.voti?.[x] || 0) + g.conta(x) };
        num(`${n} giudice su ${g.n}: Whisper ${g.conta('whisper')}, Scribe ${g.conta('scribe')}, pari ${g.conta('pari')}, nessuna ${g.conta('nessuna')}`);
      } else num(`${n} giudice non disponibile`);
      const tratti = (x) => x.scoperti.map(([a, b]) => `${a}–${b}`).join(', ') || 'nessuno';
      const testo = (x) => x.frasi.map((f) => `${x.tolte.has(f.id) ? '✂️ ' : '   '}[${f.inizio.toFixed(1)}] ${f.testo}`).join('\n');
      fs.writeFileSync(path.join(OUT, `confronto-${n}.txt`), [`${c.Path} · ${Math.round(durata)} s`, '', '== DIFFERENZE (secondo · Whisper | Scribe · chi ha ragione secondo il giudice)',
        ...diff.map((d) => `${d.da.toFixed(1)} · …${d.prima} [${d.w.join(' ') || '—'} | ${d.s.join(' ') || '—'}] ${d.dopo}… · ${d.voto || ''}${d.sentito ? ` · sentito: ${d.sentito}` : ''}`), '',
        `== VOCE SENZA PAROLE\nWhisper: ${tratti(T.whisper)}\nScribe: ${tratti(T.scribe)}`, '', '== FRASI CON WHISPER (✂️ = tolta)', testo(T.whisper), '', '== FRASI CON SCRIBE (✂️ = tolta)', testo(T.scribe)].join('\n'));
      fs.writeFileSync(path.join(OUT, `parole-${n}.json`), JSON.stringify({ file: c.Path, durata, whisper: T.whisper.parole, scribe: T.scribe.parole, numeri: { whisper: T.whisper.numeri, scribe: T.scribe.numeri } }));
    } catch (e) { num(`candidato saltato, passo ${passo} non riuscito (${/HTTP \d{3}/.exec(e.message)?.[0] || e.code || e.name})`); } // mai e.message: ci sono i nomi
    finally { fs.rmSync(src, { force: true }); }
  }
  for (const chi of ['whisper', 'scribe']) num(`TOTALE ${chi}: ${Object.entries(tot[chi]).map(([k, v]) => `${k} ${+v.toFixed(1)}`).join(', ')}`);
  if (tot.voti) num(`TOTALE giudice: ${Object.entries(tot.voti).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  num(`${n} parlati su ${quanti}`);
  if (n < quanti) process.exitCode = 1;
}
