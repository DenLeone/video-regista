// 🩺 Il catalogo dei media letto dal PC: ogni scheda di catalogo-media.json trova davvero il suo file sotto Google Drive per desktop?
//   node pc\verifica-catalogo.mjs                                    (Drive in «G:\Il mio Drive», o DRIVE_LOCALE)
//   node pc\verifica-catalogo.mjs --drive "H:\Il mio Drive" --catalogo C:\copia\catalogo-media.json
// Legge soltanto: non apre i video, non li scarica e non cambia niente. Uscita 1 se qualcosa non va. Solo sul PC: scrive i nomi dei file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGO_MEDIA, CatalogoSchema, errori } from '../scripts/catalogo-media.mjs';
import { BASE_PC, percorsoAssets, percorsoPc } from '../scripts/percorsi-drive.mjs';

export function verificaCatalogo(catalogo, { base = BASE_PC(), stat = fs.statSync } = {}) {
  const schema = errori(CatalogoSchema, catalogo);
  const esito = { schede: 0, trovati: 0, schema, problemi: [] };
  if (schema.length) return esito;
  const visti = new Map(); // per Windows «A.mp4» e «a.mp4» sono lo stesso file
  const guarda = (f) => { try { return stat(f); } catch { return null; } };
  for (const s of Object.values(catalogo.media)) {
    const file = percorsoPc(percorsoAssets(s.percorso), base), chiave = file.toLowerCase();
    const no = (motivo) => esito.problemi.push({ percorso: s.percorso, motivo });
    esito.schede++;
    if (visti.has(chiave)) { no(`su Windows è lo stesso nome di «${visti.get(chiave)}»`); continue; }
    visti.set(chiave, s.percorso);
    const f = guarda(file);
    if (!f?.isFile()) no(guarda(`${file}.lnk`) ? 'è un collegamento di Drive (.lnk), non il file' : `non c'è${file.length > 259 ? ' (percorso oltre 259 caratteri)' : ''}`);
    else if (f.size !== s.byte) no('peso diverso da quello del catalogo');
    else esito.trovati++;
  }
  return esito;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const valore = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
  const base = valore('--drive') || BASE_PC(), file = valore('--catalogo') || percorsoPc(CATALOGO_MEDIA, base);
  let catalogo;
  try { catalogo = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(`Non riesco a leggere il catalogo (${file}): ${e.code || 'non è JSON valido'}`); process.exit(1); }
  const e = verificaCatalogo(catalogo, { base });
  for (const x of e.schema) console.log(`❌ catalogo non valido · ${x}`);
  for (const x of e.problemi) console.log(`❌ ${x.percorso}: ${x.motivo}`);
  console.log(`\n${e.schema.length || e.problemi.length ? '⚠️' : '✅'} ${e.trovati} file trovati su ${e.schede} schede.`);
  process.exitCode = e.schema.length || e.problemi.length ? 1 : 0;
}
