// 🎞→🗂 Porta nel catalogo media le descrizioni B-roll già fatte (28/12, Passo 2), senza rifare nessuna chiamata AI.
// Da `00 · Preparazione/_broll-catalogo.json` ({ "<percorso in Sfondi e B-roll>": { id, byte, durata, mostra, temi, voto, scritte } }, 23/12)
// a `00 · Preparazione/catalogo-media.json` (scripts/catalogo-media.mjs). Il vecchio file resta com'è.
//   node scripts/importa-broll.mjs           → prova: legge Drive, controlla e scrive solo i numeri
//   node scripts/importa-broll.mjs --scrivi  → salva il catalogo su Drive (workflow catalogo-media.yml)
// Si può rilanciare: una scheda che c'è già non si tocca. Repo PUBBLICO: nei log solo conteggi, mai nomi o descrizioni.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DIR_ASSETS } from './cartelle.mjs';
import { CATALOGO_MEDIA, CatalogoSchema, errori, normalizzaPercorso, SCHEMA_VERSION } from './catalogo-media.mjs';

const LIBRERIA = 'Sfondi e B-roll'; // dentro Assets
const R = process.env.REGISTA_REMOTE || 'gdrive';
const VECCHIO = path.posix.join(path.posix.dirname(CATALOGO_MEDIA), '_broll-catalogo.json');

/**
 * vecchio = _broll-catalogo.json, file = rclone lsjson -R --hash di «Sfondi e B-roll», catalogo = quello che c'è già (o null).
 * Il file si riconosce dall'ID di Drive (il percorso può essere cambiato) e solo se pesa uguale: se no la descrizione parla di un altro file.
 */
export function importaBroll({ vecchio, file, catalogo = null, descrittoIl, adesso }) {
  const media = { ...catalogo?.media }, perId = new Map(file.map((f) => [f.ID, f]));
  const conti = { descrizioni: 0, nuove: 0, giaPresenti: 0, copie: 0, spariti: 0, cambiati: 0, senzaMd5: 0, vuote: 0 };
  // in ordine di percorso: tra due copie dello stesso file vince sempre la stessa
  for (const [vecchioPercorso, v] of Object.entries(vecchio).sort(([a], [b]) => (a < b ? -1 : 1))) {
    conti.descrizioni++;
    const f = perId.get(v.id), md5 = f?.Hashes?.md5?.toLowerCase();
    if (!v.mostra?.trim()) { conti.vuote++; continue; }
    if (!f) { conti.spariti++; continue; }
    if (f.Size !== v.byte) { conti.cambiati++; continue; }
    if (!md5) { conti.senzaMd5++; continue; }
    if (media[md5]) { conti[catalogo?.media[md5] ? 'giaPresenti' : 'copie']++; continue; }
    // f.ID di un collegamento di Drive è «<file vero>\t<collegamento>»: nella scheda va il file vero
    const immagine = /\.(jpe?g|png|webp)$/i.test(vecchioPercorso);
    media[md5] = {
      tipo: immagine ? 'immagine' : 'video', fileId: f.ID.split('\t')[0], percorso: normalizzaPercorso(`${LIBRERIA}/${f.Path}`), byte: f.Size,
      mostra: v.mostra.trim(),
      oggetti: [...new Set((v.temi || []).map((t) => t.trim().toLowerCase()).filter(Boolean))], // il vecchio prompt chiedeva «cose concrete che si vedono»: mai metafore
      ...(typeof v.scritte === 'boolean' ? { testo: v.scritte } : {}),
      ...(v.voto ? { crop916: { voto: v.voto } } : {}), // il voto era sul ritaglio verticale al centro, non sull'immagine intera
      ...(!immagine && v.durata ? { video: { durata: v.durata } } : {}),
      analisi: { motore: 'gemini', prompt: 'broll-1', data: descrittoIl },
    };
    conti.nuove++;
  }
  return { catalogo: { schemaVersion: SCHEMA_VERSION, aggiornato: adesso, media }, conti };
}

const rclone = (args, opts = {}) => execFileSync('rclone', args, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 5 * 60 * 1000, stdio: ['pipe', 'pipe', 'ignore'], ...opts });

export function giro({ scrivi = false, log = console.log, adesso = new Date().toISOString() } = {}) {
  const cartella = path.posix.dirname(CATALOGO_MEDIA);
  const inCartella = JSON.parse(rclone(['lsjson', `${R}:${cartella}`, '--files-only']));
  const leggi = (p) => JSON.parse(rclone(['cat', `${R}:${p}`]));
  const quanti = (p) => inCartella.filter((f) => f.Name === path.posix.basename(p));
  const [fonte] = quanti(VECCHIO);
  if (!fonte) throw new Error('le vecchie descrizioni B-roll non ci sono su Drive');
  // il catalogo c'è o non c'è lo dice l'elenco: un errore di lettura non deve mai passare per «catalogo vuoto» e cancellare le schede
  const presenti = quanti(CATALOGO_MEDIA);
  if (presenti.length > 1) throw new Error('su Drive ci sono due catalogo-media.json: tenerne uno');
  const prima = presenti.length ? leggi(CATALOGO_MEDIA) : null;
  const rotti = prima ? errori(CatalogoSchema, prima) : [];
  if (rotti.length) throw new Error(`il catalogo su Drive non è valido, non lo tocco (${rotti.length} errori, il primo: ${rotti[0]})`);

  const { catalogo, conti } = importaBroll({
    vecchio: leggi(VECCHIO), file: JSON.parse(rclone(['lsjson', '-R', '--files-only', '--hash', `${R}:${DIR_ASSETS}/${LIBRERIA}`])),
    catalogo: prima, descrittoIl: new Date(fonte.ModTime).toISOString(), adesso,
  });
  const nuovi = errori(CatalogoSchema, catalogo);
  if (nuovi.length) throw new Error(`catalogo nuovo non valido, non salvo niente (${nuovi.length} errori, il primo: ${nuovi[0]})`);
  const salvo = scrivi && conti.nuove > 0;
  if (salvo) {
    rclone(['rcat', `${R}:${CATALOGO_MEDIA}`], { input: `${JSON.stringify(catalogo, null, 1)}\n` });
    if (errori(CatalogoSchema, leggi(CATALOGO_MEDIA)).length) throw new Error('il catalogo riletto da Drive non è valido');
  }
  log(`[catalogo] fatto: ${Object.entries(conti).map(([k, n]) => `${k} ${n}`).join(', ')}; schede in tutto ${Object.keys(catalogo.media).length}; ${salvo ? 'salvato e riletto' : scrivi ? 'niente di nuovo da salvare' : 'prova, non salvato'}`);
  return { catalogo, conti };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // solo il motivo nostro: un errore di rclone porta dentro il comando, che non serve nel log pubblico
  try { giro({ scrivi: process.argv.includes('--scrivi') }); } catch (e) { console.log(`::error::catalogo media: ${e.status !== undefined || e.code ? 'Drive non risponde' : e instanceof SyntaxError ? 'un file su Drive non è un JSON leggibile' : e.message}`); process.exitCode = 1; }
}
