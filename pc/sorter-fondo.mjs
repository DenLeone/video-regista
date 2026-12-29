// 🌙 Sorter in background sul PC (29/12): guarda da solo tutto il girato di 05 · Archivio con gemma4 (Ollama). Gratis, niente esce dal PC, non sposta niente.
//   node pc\sorter-fondo.mjs --avvio    lo accende adesso e a ogni accensione di Windows, nascosto
//   node pc\sorter-fondo.mjs --togli    non parte più da solo
//   node pc\sorter-fondo.mjs --ora      guarda subito quello che c'è in coda, si vede a schermo, e a fine coda si chiude
// Lavora solo quando non usi il PC da 5 minuti e la scheda video è libera; un campione di prova invece parte subito. Quando si ferma libera la memoria video.
// La coda la scrive il cloud (scripts/riordino-fondo.mjs). Qui si lascia una risposta per file: se il PC si spegne, riparte dal file dopo.
// Servono: Drive per desktop, ffmpeg, Ollama con gemma4 (`ollama pull gemma4:12b`), Python con faster-whisper (lo mette pc\installa.ps1).
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { percorsoPc } from '../scripts/percorsi-drive.mjs';

const QUI = fileURLToPath(import.meta.url), esegui = promisify(execFile), aspetta = (s) => new Promise((ok) => setTimeout(ok, s * 1000));
const venv = path.join(path.dirname(QUI), '..', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
if (!process.env.PYTHON && fs.existsSync(venv)) process.env.PYTHON = venv; // riordino-guarda.mjs lo legge quando si carica: per questo si importa dopo
const { guarda, MOTORI } = await import('../scripts/riordino-guarda.mjs');
const { CODA_FONDO, RISPOSTE_FONDO } = await import('../scripts/riordino-fondo.mjs');
const { ARCHIVIO } = await import('../scripts/riordino.mjs');

const OLLAMA = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434', MODELLO = MOTORI.ollama.modello(), ORA = process.argv.includes('--ora');
const FERMO_DA = 5 * 60, SCHEDA_LIBERA = 30; // secondi senza toccare il PC, % di uso della scheda video
const chiama = (dove, corpo) => fetch(`${OLLAMA}${dove}`, { signal: AbortSignal.timeout(10_000), ...(corpo ? { method: 'POST', body: JSON.stringify(corpo) } : {}) }).then((r) => r.json());
const pronto = () => chiama('/api/tags').then((j) => (j.models || []).some((m) => m.name === MODELLO), () => false);
const inRete = () => fetch('https://www.googleapis.com/generate_204', { signal: AbortSignal.timeout(10_000) }).then(() => true, () => false);

const INATTIVO = `Add-Type 'using System;using System.Runtime.InteropServices;public class I{[StructLayout(LayoutKind.Sequential)]struct L{public uint s;public uint t;}[DllImport("user32.dll")]static extern bool GetLastInputInfo(ref L l);public static uint S(){L l=new L();l.s=8;GetLastInputInfo(ref l);return ((uint)Environment.TickCount-l.t)/1000;}}';[I]::S()`;
/** '' = si può lavorare, se no il motivo */
async function occupato() {
  if (process.platform === 'win32') {
    const s = await esegui('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(INATTIVO, 'utf16le').toString('base64')], { timeout: 30_000, windowsHide: true }).then((r) => Number(r.stdout.trim()), () => NaN);
    if (!Number.isFinite(s)) return 'non so se stai usando il PC';
    if (s < FERMO_DA) return 'stai usando il PC';
  }
  const uso = await esegui('nvidia-smi', ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits'], { timeout: 10_000, windowsHide: true }).then((r) => Number(r.stdout.split('\n')[0]) || 0, () => 0);
  return uso > SCHEDA_LIBERA ? 'la scheda video sta lavorando' : '';
}

async function ascolta() {
  const coda = percorsoPc(CODA_FONDO), risposte = percorsoPc(RISPOSTE_FONDO), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sorter-fondo-')), segno = path.join(os.tmpdir(), 'regista-sorter-fondo.pid');
  // una copia sola: se ce n'è già una viva, questa si chiude
  const altra = fs.existsSync(segno) ? Number(fs.readFileSync(segno, 'utf8')) : 0;
  let viva = false; try { if (altra && altra !== process.pid) { process.kill(altra, 0); viva = Date.now() - fs.statSync(segno).mtimeMs < 30 * 60_000; } } catch { /* chiusa */ }
  if (viva) { console.log('È già acceso.'); return; }
  try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* resta normale */ }
  const motore = { nome: 'ollama', ...MOTORI.ollama, modello: MODELLO }, falliti = new Map(), tempi = [];
  let letta = 0, lista = [], prova = false, fatti = new Set(), caricato = false, detto = '', diAI = 0;
  const di = (t) => { if (t !== detto) console.log(t); detto = t; };
  const pausa = async (motivo, s = 60) => { di(`In pausa: ${motivo}.`); if (caricato) { await chiama('/api/generate', { model: MODELLO, keep_alive: 0 }).catch(() => {}); caricato = false; } await aspetta(s); };
  const scrivi = (md5, g) => { fs.mkdirSync(risposte, { recursive: true }); const f = path.join(risposte, `${md5}.json`); fs.writeFileSync(`${f}.tmp`, JSON.stringify(g)); fs.renameSync(`${f}.tmp`, f); fatti.add(md5); };
  for (;;) {
    fs.writeFileSync(segno, String(process.pid));
    try {
      const m = fs.statSync(coda).mtimeMs;
      if (m !== letta) { const c = JSON.parse(fs.readFileSync(coda, 'utf8')); lista = c.file; prova = Boolean(c.prova); fatti = new Set(fs.existsSync(risposte) ? fs.readdirSync(risposte).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)) : []); letta = m; }
    } catch { lista = []; letta = 0; } // Drive scollegato, o la coda sta arrivando
    lista = lista.filter((f) => !fatti.has(f.md5));
    const f = lista[0];
    if (!f) { if (ORA) break; await pausa('niente da guardare'); continue; }
    if (!(await pronto())) { if (ORA) { console.log(`Ollama non è pronto: serve ${MODELLO}.`); process.exitCode = 1; break; } await pausa('Ollama non è pronto'); continue; }
    const no = prova || ORA ? '' : await occupato();
    if (no) { await pausa(no); continue; }
    const t = Date.now(); caricato = true;
    try {
      const g = await guarda({ ...f, fonte: percorsoPc(`${ARCHIVIO}/${f.path}`) }, { motore, dir }), sec = +((Date.now() - t) / 1000).toFixed(1);
      if (!g.v && (falliti.get(f.md5) || 0) < 1) throw new Error('risposta non leggibile'); // una riprova
      scrivi(f.md5, { ...g, sec }); tempi.push(sec); diAI = 0; detto = ''; console.log(`${tempi.length} fatti, ne restano ${lista.length - 1} · ${sec} s`);
    } catch (e) {
      lista.push(lista.shift()); // in fondo: si riprova una volta
      // manca la rete o Drive: il file non c'entra e non si conta. Se è l'AI a non rispondere, dopo tre di fila ci si ferma un po' e il conto riparte
      const via = !fs.existsSync(percorsoPc(ARCHIVIO)) || !(await inRete()) ? 'manca la rete o Drive' : '';
      diAI = /AI non risponde/.test(e.message) || ['TypeError', 'TimeoutError'].includes(e.name) ? diAI + 1 : 0;
      if (via || diAI >= 3) {
        falliti.clear(); diAI = 0;
        if (ORA) { console.log(`${via || 'L\'AI non risponde'}: controlla e rilancia, riprende da qui.`); process.exitCode = 1; break; }
        await pausa(via || 'l\'AI non risponde', 600); continue;
      }
      falliti.set(f.md5, (falliti.get(f.md5) || 0) + 1);
      if (falliti.get(f.md5) >= 2) { scrivi(f.md5, { perche: 'non sono riuscito a leggerlo', motore: 'ollama' }); console.log('Un file non si legge: lo segno e vado avanti.'); }
    }
  }
  fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(segno, { force: true });
  if (tempi.length) { const s = tempi.reduce((a, b) => a + b, 0) / tempi.length; console.log(`\nFinito: ${tempi.length} file, in media ${s.toFixed(1)} s l'uno, circa ${(s * 1000 / 3600).toFixed(1)} ore ogni 1000. Tra un minuto, nel bot: 🌙 In background → 📊 Aggiorna.`); }
}

const vbs = path.join(process.env.APPDATA || '', 'Microsoft/Windows/Start Menu/Programs/Startup/Regista sorter.vbs');
if (process.argv.includes('--togli')) { fs.rmSync(vbs, { force: true }); console.log('Fatto: dalla prossima accensione non parte più da solo.'); }
else if (process.argv.includes('--avvio')) {
  if (process.platform !== 'win32') throw new Error('--avvio vale solo su Windows');
  fs.writeFileSync(vbs, `\ufeffCreateObject("WScript.Shell").Run """${process.execPath}"" ""${QUI}""", 0, False\r\n`, 'utf16le');
  spawn('wscript.exe', [vbs], { detached: true, stdio: 'ignore' }).unref();
  console.log('Fatto: è acceso adesso e parte da solo a ogni accensione.');
} else await ascolta();
