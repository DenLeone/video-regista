// Prova (22/12, chiesta da Denis): le parole di Whisper riagganciate all'audio (scripts/allinea.py) contro Whisper com'è e Scribe v2, sugli
// STESSI parlati e con le STESSE trascrizioni di prova-scribe.mjs (parole-N.json su Drive): niente crediti nuovi.
// Dal laboratorio: { "allineatore": { "modello": "<repo di Hugging Face>", "da": "<cartella dei parole-N.json>" } }.
// Repo PUBBLICO: nel log solo numeri e codici d'errore, mai nomi, parole o messaggi con percorsi.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { allineaParole, azzeraAllinea } from './allinea.mjs';
import { DIR_ARCHIVIO } from './archivio.mjs';
import { conVoceNascosta, frasi, inviluppo, limitaParoleAlSuono, silenziSorgente } from './audio.mjs';
import { nelTaglio, norm, quantile, riempitivo } from './prova-scribe.mjs';
import { ripetizioniDelParlato } from './regia.mjs';
import { profiloTaglio } from './taglio.mjs';

const REMOTE = process.env.REGISTA_REMOTE || 'gdrive';
const num = (...a) => console.log('[prova] fatto', ...a); // passa dal filtro di muto.sh: SOLO numeri
const rclone = (...a) => execFileSync('rclone', a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 20 * 60 * 1000, stdio: ['ignore', 'pipe', 'pipe'] });
const ms = (x) => (x == null ? '–' : Math.round(x * 1000));

/** Distanza tra i silenzi veri (≥ 0,25 s) e le parole ai loro bordi. attacchi: dove la voce riparte; code: dove finisce */
export function erroriBordi(parole, silenzi) {
  const veri = silenzi.filter(([a, b]) => a > 0.05 && b - a >= 0.25);
  const vicina = (k, t) => Math.min(...parole.map((p) => Math.abs(p[k] - t)));
  return { attacchi: veri.map(([, b]) => vicina('s', b)), code: veri.map(([a]) => vicina('e', a)) };
}
const riga = (v) => `mediana ${ms(quantile(v, 0.5))} ms, p90 ${ms(quantile(v, 0.9))} ms, oltre 150 ms ${v.filter((x) => x > 0.15).length} su ${v.length}`;

/** Parole uguali in due elenchi, in ordine: [[a, b]] (per confrontare i tempi della stessa parola) */
export function coppie(A, B) {
  const a = A.filter((p) => norm(p.w)), b = B.filter((p) => norm(p.w)), L = b.length + 1, out = [];
  const pari = (i, j) => norm(a[i].w) === norm(b[j].w) && Math.abs(a[i].s - b[j].s) < 3; // «e» a 40 s non è la «e» a 10 s
  const t = new Uint16Array((a.length + 1) * L);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i * L + j] = Math.max(t[(i + 1) * L + j], t[i * L + j + 1], pari(i, j) ? t[(i + 1) * L + j + 1] + 1 : 0);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (pari(i, j) && t[i * L + j] === t[(i + 1) * L + j + 1] + 1) out.push([a[i++], b[j++]]);
    else if (t[(i + 1) * L + j] >= t[i * L + j + 1]) i++; else j++;
  }
  return out;
}

function esporta(modello, dir) {
  if (process.env.PROVA_MODELLI) return process.env.PROVA_MODELLI; // solo per la prova in locale
  const venv = path.join(dir, 'venv'), py = path.join(venv, 'bin', 'python');
  const passo = (nome, cmd, args) => {
    const t0 = Date.now(), r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 20 * 60 * 1000, maxBuffer: 1 << 26 });
    // qui dentro non c'è niente di Denis (modello pubblico): l'ultima riga d'errore si può dire
    if (r.status !== 0) { num(`${nome} non riuscito (uscita ${r.status}) ${String(r.stdout).trim().slice(-60)} ${String(r.stderr).trim().split('\n').pop().slice(0, 110)}`); throw new Error(nome); }
    num(`${nome}: ${Math.round((Date.now() - t0) / 1000)} s ${String(r.stdout).trim().split('\n').filter((x) => x.startsWith('{')).join(' ').slice(0, 130)}`);
  };
  passo('ambiente', 'python3', ['-m', 'venv', venv]);
  passo('torch', py, ['-m', 'pip', 'install', '-q', 'torch==2.6.0', '--index-url', 'https://download.pytorch.org/whl/cpu']);
  passo('librerie', py, ['-m', 'pip', 'install', '-q', 'transformers==4.49.0', 'onnx==1.17.0', 'onnxruntime==1.20.1', 'numpy<2.3']);
  passo('modello', py, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'esporta-allineatore.py'), modello, path.join(dir, 'modello')]);
  process.env.REGISTA_PYTHON = py;
  return path.join(dir, 'modello');
}

export default async function provaAllineatore({ modello, da, url, dizionario }, { OUT, SCARICO }) {
  const dir = path.join(SCARICO, 'allineatore'); fs.mkdirSync(dir, { recursive: true });
  let modelli, indice;
  try { indice = JSON.parse(rclone('lsjson', '--files-only', `${REMOTE}:${da}`)).filter((f) => /^parole-\d+\.json$/.test(f.Name)).map((f) => f.Name).sort(); } catch (e) { num(`trascrizioni di prima non lette (${e.code || e.name})`); process.exitCode = 1; return; }
  // con `url` si prova la strada vera di regista.mjs: stesso modello, stesso scarico, python dell'immagine (23/12)
  const vero = url ? { ALLINEA_MODELLO: '', ALLINEA_MODELLO_URL: url, ALLINEA_DIZIONARIO_URL: dizionario, ALLINEA_DIR: path.join(dir, 'scaricato') } : null;
  try { modelli = vero ? '' : esporta(modello, dir); } catch { process.exitCode = 1; return; }
  const { pausaMax, attacco, coda } = profiloTaglio({});
  const tot = {}; let n = 0;
  for (const nome of indice) {
    let passo = 'trascrizione', src = null;
    try {
      const d = JSON.parse(rclone('cat', `${REMOTE}:${da}/${nome}`));
      src = path.join(dir, `sorgente${path.extname(d.file).toLowerCase()}`); const wav = path.join(dir, 'voce.wav');
      passo = 'scarico'; rclone('copyto', `${REMOTE}:${DIR_ARCHIVIO}/${d.file}`, src, '--multi-thread-streams', '4');
      passo = 'audio'; execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', src, '-map', '0:a:0', '-ac', '1', '-ar', '16000', wav], { stdio: ['ignore', 'pipe', 'pipe'] });
      const db = inviluppo(wav), silenzi = silenziSorgente(db);
      const T = { whisper: { parole: d.whisper }, scribe: { parole: d.scribe } };
      passo = 'allineamento';
      for (const k of ['int8']) { // fp32 dava gli stessi numeri (giro 51108361917)
        azzeraAllinea();
        const t0 = Date.now(), righe = [];
        const a = allineaParole(wav, d.whisper, { dir, log: (...x) => righe.push(x.join(' ')), env: vero ? { ...process.env, ...vero } : { ...process.env, ALLINEA_MODELLO: path.join(modelli, `${k}.onnx`), ALLINEA_MODELLO_URL: '', ALLINEA_DIZIONARIO_URL: '', ALLINEA_DIZIONARIO: path.join(modelli, 'dizionario.json') } });
        if (!a.allineate) { num(`${n + 1} ${k} non riuscito: ${String(a.motivo).replace(/[^\p{L}\p{N} :,.()-]/gu, '').slice(0, 90)}`); continue; }
        T[k] = { parole: conVoceNascosta(a.parole, limitaParoleAlSuono(d.whisper, db), db), allineate: true }; // come regista.mjs
        num(`${n + 1} ${k}: ${a.motivo} ritrovate, ${((Date.now() - t0) / 1000).toFixed(1)} s per ${Math.round(d.durata)} s di voce`);
      }
      passo = 'misure'; n++;
      const uguali = coppie(d.whisper, d.scribe), sicure = uguali.map(([, b]) => b);
      const posto = new Map(d.whisper.map((p, i) => [p, i]));
      for (const [chi, x] of Object.entries(T)) {
        const b = erroriBordi(x.parole, silenzi);
        const fr = frasi(limitaParoleAlSuono(x.parole, db), db, d.durata, { maxDur: 3, minDur: 0.6, pausaMax, attacco, coda, tagliaPause: true, allineate: Boolean(x.allineate) }).map((f, i) => ({ ...f, id: `F${i + 1}`, principale: 'V' }));
        const tolte = ripetizioniDelParlato(fr), tenute = fr.filter((f) => !tolte.has(f.id));
        const perse = nelTaglio(tenute, fr, { ehm: [], sicure }).parolePerse.length, montato = tenute.reduce((q, f) => q + f.fine - f.inizio, 0);
        // stessa parola, dentro le frasi: quanto dista da Scribe (non è la verità, ma è indipendente da Whisper)
        const dopoPausa = (q) => silenzi.some(([a, b]) => b - a >= 0.25 && Math.abs(b - q.s) < 0.15);
        const dist = ([a, s]) => Math.abs(x.parole[posto.get(a)].s - s.s);
        const conScribe = chi === 'scribe' ? [] : uguali.map(dist), inizioFrase = chi === 'scribe' ? [] : uguali.filter(([, s]) => dopoPausa(s)).map(dist);
        const t = (tot[chi] ||= { attacchi: [], code: [], conScribe: [], inizioFrase: [], perse: 0, montato: 0, tolte: 0 });
        t.attacchi.push(...b.attacchi); t.code.push(...b.code); t.conScribe.push(...conScribe); t.inizioFrase.push(...inizioFrase); t.perse += perse; t.montato += montato; t.tolte += tolte.size;
        num(`${n} ${chi}: attacchi ${riga(b.attacchi)}`);
        const nascoste = d.scribe.filter((p) => norm(p.w) && !riempitivo(p.w) && !sicure.includes(p)); t.nascoste = (t.nascoste || 0) + nelTaglio(tenute, fr, { ehm: [], sicure: nascoste }).parolePerse.length;
        num(`${n} ${chi} nel taglio: ${montato.toFixed(1)} s montati, parole sicure fuori ${perse}, frasi tolte ${tolte.size}`);
      }
      fs.writeFileSync(path.join(OUT, `allineate-${n}.json`), JSON.stringify({ file: d.file, durata: d.durata, ...Object.fromEntries(Object.entries(T).map(([k, x]) => [k, x.parole])) }));
    } catch (e) { num(`${nome.replace(/\D/g, '')} saltato, passo ${passo} non riuscito (${e.code || e.name})`); }
    finally { if (src) fs.rmSync(src, { force: true }); }
  }
  for (const [chi, t] of Object.entries(tot)) {
    num(`TOTALE ${chi}: attacchi ${riga(t.attacchi)}`);
    num(`TOTALE ${chi}: code ${riga(t.code)}`);
    if (t.conScribe.length) { num(`TOTALE ${chi}: distanza da Scribe ${riga(t.conScribe)}`); num(`TOTALE ${chi}: distanza da Scribe a inizio frase ${riga(t.inizioFrase)}`); }
    num(`TOTALE ${chi} nel taglio: ${t.montato.toFixed(1)} s montati, parole sicure fuori ${t.perse}, nascoste fuori ${t.nascoste}, frasi tolte ${t.tolte}`);
  }
  num(`${n} parlati su ${indice.length}`);
  if (!n || n < indice.length) process.exitCode = 1;
}
