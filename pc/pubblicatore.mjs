// 📤 Pubblicatore sul PC (29/12): quando nel bot scegli un video, titolo e testo li scrive gemma4 di questo PC (Ollama), gratis. A PC spento risponde Gemini.
//   node pc\pubblicatore.mjs            resta in ascolto (Ctrl+C per chiudere)
//   node pc\pubblicatore.mjs --avvio    lo fa partire da solo, nascosto, a ogni accensione di Windows (e subito)
//   node pc\pubblicatore.mjs --togli    non parte più da solo
// Servono: Drive per desktop e Ollama con gemma4 (`ollama pull gemma4:12b`). Legge le domande in 00 · Preparazione/_pubblica/pc e scrive lì le risposte.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOTORI as BASE } from '../scripts/indicizza-media.mjs';
import { percorsoPc } from '../scripts/percorsi-drive.mjs';
import { POSTA, RISPOSTA_ENTRO } from '../scripts/pubblica-ai.mjs';

const OLLAMA = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434', MODELLO = process.env.MODELLO || BASE.ollama.modello;
const pronto = () => fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).then((j) => (j.models || []).some((m) => m.name === MODELLO), () => false);

/** Un giro: prende le domande nuove e risponde. Ollama chiuso o modello assente = non la prende, così il cloud passa a Gemini. → quante risposte */
export async function giro(dir, { ora = Date.now(), log = console.log } = {}) {
  if (!fs.existsSync(dir)) return 0;
  const domande = fs.readdirSync(dir).filter((f) => /^[a-z0-9]+\.json$/.test(f)).map((f) => f.slice(0, -5));
  let fatte = 0;
  for (const c of domande) {
    const qui = (x) => path.join(dir, `${c}${x}`);
    if (fs.existsSync(qui('.presa')) || fs.existsSync(qui('.risposta.json'))) continue;
    let d; try { d = JSON.parse(fs.readFileSync(qui('.json'), 'utf8')); } catch { continue; } // Drive la sta ancora scaricando
    if (ora - d.quando > RISPOSTA_ENTRO || !(await pronto())) continue;
    fs.writeFileSync(qui('.presa'), 'si');
    const t = Date.now();
    let esito;
    try {
      const r = await fetch(`${OLLAMA}/api/chat`, { method: 'POST', signal: AbortSignal.timeout(RISPOSTA_ENTRO),
        body: JSON.stringify({ model: MODELLO, stream: false, format: d.formato, options: { temperature: 0.6, num_ctx: 16384 }, messages: [{ role: 'user', content: d.prompt, images: [d.immagine] }] }) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      esito = { testo: (await r.json()).message?.content || '' };
    } catch (e) { esito = { errore: e.name }; }
    fs.writeFileSync(qui('.risposta.json'), JSON.stringify(esito));
    fatte++; log(`${esito.testo ? 'risposto' : 'Ollama non è riuscito'} in ${((Date.now() - t) / 1000).toFixed(0)} s`);
  }
  return fatte;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const vbs = path.join(process.env.APPDATA || '', 'Microsoft/Windows/Start Menu/Programs/Startup/Regista pubblicatore.vbs');
  if (process.argv.includes('--togli')) { fs.rmSync(vbs, { force: true }); console.log('Fatto: dalla prossima accensione non parte più da solo.'); }
  else if (process.argv.includes('--avvio')) {
    if (process.platform !== 'win32') throw new Error('--avvio vale solo su Windows');
    fs.writeFileSync(vbs, `\ufeffCreateObject("WScript.Shell").Run """${process.execPath}"" ""${fileURLToPath(import.meta.url)}""", 0, False\r\n`, 'utf16le');
    spawn('wscript.exe', [vbs], { detached: true, stdio: 'ignore' }).unref();
    console.log('Fatto: è acceso adesso e parte da solo a ogni accensione.');
  } else {
    const dir = percorsoPc(POSTA);
    // una copia sola: se ce n'è già una viva, questa si chiude (due copie risponderebbero due volte)
    const segno = path.join(process.env.TEMP || process.env.TMPDIR || '/tmp', 'regista-pubblicatore.pid');
    const altra = fs.existsSync(segno) ? Number(fs.readFileSync(segno, 'utf8')) : 0;
    let viva = false; try { if (altra && altra !== process.pid) { process.kill(altra, 0); viva = Date.now() - fs.statSync(segno).mtimeMs < 60_000; } } catch { /* chiusa */ }
    if (viva) { console.log('È già acceso.'); process.exit(0); }
    console.log(`In ascolto. Ollama: ${await pronto() ? `pronto (${MODELLO})` : `non pronto, serve ${MODELLO}`}.`);
    for (;;) {
      fs.writeFileSync(segno, String(process.pid));
      await giro(dir).catch((e) => console.log(`riprovo (${e.code || e.name})`));
      await new Promise((ok) => setTimeout(ok, 5000));
    }
  }
}
