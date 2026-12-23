// 🎯 Allineamento forzato in cloud (4/12, acceso il 23/12): le parole di Groq riagganciate all'audio con scripts/allinea.py (modello
// CTC in ONNX, CPU, niente torch; quello italiano sta nei rilasci del repo, lo rifà scripts/esporta-allineatore.py). Groq sbaglia i bordi delle parole anche di 0,2–0,3 s; allineate, i tagli possono stare più
// stretti (scripts/audio.mjs frasi, `allineate`). Una clip si allinea una volta sola: il risultato va nella cache per clip.
// Il modello non sta nel repo: ALLINEA_MODELLO = file .onnx già sul disco, oppure ALLINEA_MODELLO_URL = uno o più indirizzi
// separati da spazi (prima la versione int8, poi la fp32: vince il primo che si scarica), salvato in ALLINEA_DIR (la cache di
// GitHub di regista.yml lo rimette a ogni giro). ALLINEA_DIZIONARIO_URL: il vocab.json del modello, se non è quello di MMS_FA.
// Senza modello, senza onnxruntime o con un grafo che non torna: si tengono le parole di Groq, il montaggio va avanti.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'allinea.py');
let pronto; // undefined = non ancora cercato; null = spento; { modello, dizionario }
export const azzeraAllinea = () => { pronto = undefined; };

const nomeDa = (url, est) => `${crypto.createHash('sha1').update(url).digest('hex').slice(0, 12)}${est}`;
function scarica(url, file, log) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return true;
  const tmp = `${file}.parte`;
  const r = spawnSync('curl', ['-fsSL', '--retry', '2', '--max-time', '900', '-o', tmp, url], { stdio: 'ignore' });
  if (r.status !== 0 || !fs.existsSync(tmp)) { fs.rmSync(tmp, { force: true }); log(`allineamento: modello non scaricato da ${new URL(url).host} (curl ${r.status})`); return false; }
  fs.renameSync(tmp, file);
  return true;
}

/** Modello e dizionario pronti, una volta per giro. null = allineamento spento (si resta su Groq) */
export function preparaAllinea({ log = () => {}, env = process.env, py = env.REGISTA_PYTHON || 'python3' } = {}) {
  if (pronto !== undefined) return pronto;
  pronto = null;
  const dir = env.ALLINEA_DIR || path.join(os.homedir(), '.cache', 'regista-allinea');
  let modello = env.ALLINEA_MODELLO && fs.existsSync(env.ALLINEA_MODELLO) ? env.ALLINEA_MODELLO : null;
  const urls = String(env.ALLINEA_MODELLO_URL || '').split(/\s+/).filter((u) => /^https:\/\//.test(u));
  if (!modello && urls.length) {
    fs.mkdirSync(dir, { recursive: true });
    for (const u of urls) { const f = path.join(dir, nomeDa(u, '.onnx')); if (scarica(u, f, log)) { modello = f; break; } }
  }
  if (!modello) { log('allineamento spento: nessun modello (ALLINEA_MODELLO_URL), restano i tempi di Groq'); return pronto; }
  let dizionario = env.ALLINEA_DIZIONARIO && fs.existsSync(env.ALLINEA_DIZIONARIO) ? env.ALLINEA_DIZIONARIO : null;
  if (!dizionario && env.ALLINEA_DIZIONARIO_URL) {
    const f = path.join(dir, nomeDa(env.ALLINEA_DIZIONARIO_URL, '.json'));
    if (!scarica(env.ALLINEA_DIZIONARIO_URL, f, log)) { log('allineamento spento: dizionario del modello non scaricato'); return pronto; }
    dizionario = f;
  }
  if (spawnSync(py, ['-c', 'import onnxruntime, numpy'], { stdio: 'ignore' }).status !== 0) {
    spawnSync(py, ['-m', 'pip', 'install', '--quiet', 'onnxruntime', 'numpy'], { stdio: 'ignore', timeout: 180_000 });
    if (spawnSync(py, ['-c', 'import onnxruntime, numpy'], { stdio: 'ignore' }).status !== 0) { log('allineamento spento: onnxruntime non installabile'); return pronto; }
  }
  pronto = { modello, dizionario, py };
  log(`allineamento: modello pronto (${(fs.statSync(modello).size / 1e6).toFixed(0)} MB)`);
  return pronto;
}

let grafoDetto = false;
/** parole di Groq [{w, s, e}] → { parole, allineate, motivo }. Mai un errore: nel peggio le parole restano quelle di Groq */
export function allineaParole(audio, parole, { dir = os.tmpdir(), log = () => {}, env = process.env } = {}) {
  const resta = (motivo) => ({ parole, allineate: false, motivo });
  if (!parole?.length) return resta('nessuna parola');
  const p = preparaAllinea({ log, env });
  if (!p) return resta('spento');
  const lavoro = fs.mkdtempSync(path.join(dir, 'allinea-'));
  try {
    const entra = path.join(lavoro, 'parole.json'), esce = path.join(lavoro, 'allineate.json');
    fs.writeFileSync(entra, JSON.stringify(parole));
    const r = spawnSync(p.py, [SCRIPT, audio, entra, esce, p.modello, ...(p.dizionario ? [p.dizionario] : [])], { encoding: 'utf8', timeout: 10 * 60_000 });
    let j = null;
    try { j = JSON.parse(fs.readFileSync(esce, 'utf8')); } catch { /* niente uscita */ }
    if (!j) return resta(`allinea.py non ha risposto (uscita ${r.status ?? 'tempo scaduto'})`);
    // al primo giro vero il grafo si scrive nel log: se il modello cambia forma si vede subito perché si resta su Groq
    if (j.grafo && (!grafoDetto || !j.ok)) { grafoDetto = true; log(`allineamento: grafo ${JSON.stringify(j.grafo)}`); }
    if (!j.ok) {
      if (/^grafo ONNX/.test(j.motivo || '')) pronto = null; // il modello non va: inutile riprovare sulle altre clip
      return resta(j.motivo || 'non riuscito');
    }
    if (!Array.isArray(j.parole) || j.parole.length !== parole.length) return resta('uscita con un altro numero di parole');
    return { parole: j.parole.map((x, i) => ({ w: parole[i].w, s: +Number(x.s).toFixed(3), e: +Number(x.e).toFixed(3) })), allineate: true, motivo: `${j.trovate}/${parole.length} parole` };
  } finally { fs.rmSync(lavoro, { recursive: true, force: true }); }
}
