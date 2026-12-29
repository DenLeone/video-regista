// 🗂 Sorter del girato sul PC (29/12): guarda i file del lotto preparato dal bot con gemma4 in locale (Ollama). Gratis, e niente esce dal PC.
//   node pc\sorter.mjs            svolge la coda (00 · Preparazione/_riordino/coda-pc.json) e lascia le risposte lì accanto; poi nel bot «▶️ Continua»
//   node pc\sorter.mjs --prova    solo i primi 5 file, per misurare la velocità
// Servono: Drive per desktop, ffmpeg, Ollama con gemma4 (`ollama pull gemma4:12b`), Python con faster-whisper. Non sposta e non cancella niente.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BASE_PC, percorsoPc } from '../scripts/percorsi-drive.mjs';
import { guarda, MOTORI } from '../scripts/riordino-guarda.mjs';
import { CODA_PC, RISPOSTE_PC } from '../scripts/riordino-lotti.mjs';
import { ARCHIVIO } from '../scripts/riordino.mjs';

const base = process.env.DRIVE_LOCALE || BASE_PC, qui = (p) => percorsoPc(p, base);
const leggi = (p, vuoto) => (fs.existsSync(qui(p)) ? JSON.parse(fs.readFileSync(qui(p), 'utf8')) : vuoto);
const coda = leggi(CODA_PC, null);
if (!coda?.file?.length) { console.log('Nessuna coda: nel bot premi «🗂 Ordina girato» e avvia un\'anteprima.'); process.exit(0); }
const fatte = leggi(RISPOSTE_PC, {}), clip = fatte.lotto === coda.lotto ? fatte.clip : {};
const salva = () => fs.writeFileSync(qui(RISPOSTE_PC), JSON.stringify({ lotto: coda.lotto, aggiornato: new Date().toISOString(), clip }));
const motore = { nome: 'ollama', ...MOTORI.ollama, modello: MOTORI.ollama.modello() }, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sorter-'));
const lavoro = coda.file.filter((f) => !clip[f.md5]).slice(0, process.argv.includes('--prova') ? 5 : undefined), tempi = [];
let errori = 0, difila = 0;
for (const [i, f] of lavoro.entries()) {
  const t = Date.now();
  try { clip[f.md5] = await guarda({ ...f, fonte: qui(`${ARCHIVIO}/${f.path}`) }, { motore, dir }); tempi.push((Date.now() - t) / 1000); difila = 0; } catch (e) {
    errori++; console.log(`  non letto: ${path.basename(f.path)} (${e.message.split('\n')[0].slice(0, 120)})`);
    if (++difila >= 3) { console.log('Tre file di fila non riusciti: controlla che Ollama sia acceso (ollama list) e che Drive sia collegato. Poi rilancia: riprende da qui.'); break; }
    clip[f.md5] = { perche: 'non sono riuscito a leggerlo', motore: 'ollama' };
  }
  console.log(`${i + 1}/${lavoro.length} · ${((Date.now() - t) / 1000).toFixed(1)} s`);
  if ((i + 1) % 5 === 0) salva();
}
if (difila >= 3) for (const f of lavoro) if (clip[f.md5]?.perche) delete clip[f.md5]; // era spento qualcosa: si riprovano
salva(); fs.rmSync(dir, { recursive: true, force: true });
const media = tempi.length ? tempi.reduce((a, b) => a + b, 0) / tempi.length : 0, mancano = coda.file.filter((f) => !clip[f.md5]).length;
console.log(`\nGuardati ${tempi.length}, non letti ${errori}. In media ${media.toFixed(1)} s a file: circa ${Math.round((media * 1000) / 60)} minuti ogni 1000 file.`);
console.log(mancano ? `Ne mancano ${mancano}: rilancia per finire.` : 'Finito. Aspetta che Drive carichi il file (un minuto), poi nel bot premi «▶️ Continua».');
