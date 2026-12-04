// 🧠 Cache unica per clip (3/12): quello che costa rifare su un file (trascrizione, viso, livello della voce, parlato o
// B-roll) si salva una volta sola in 00 · Preparazione/_squadra/cache-clip/<chiave>.json e vale per ogni cartella e ogni
// agente (Regista, Archivista in den: scripts/proposte.mjs ha la stessa chiave). La chiave è l'MD5 che Drive dà gratis
// (rclone lsjson --hash): resta uguale se il file viene spostato, rinominato o collegato. Senza MD5: peso|data.
// Ogni agente scrive solo il suo campo ({ regista: {...}, archivista: {...} }): uno non cancella i dati dell'altro.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DIR_CACHE_CLIP = process.env.DIR_CACHE_CLIP || '00 · Preparazione/_squadra/cache-clip';

// riga di rclone lsjson (con --hash) → chiave; null se non c'è niente di stabile
export function chiaveClip(f) {
  const md5 = f?.Hashes?.md5 || f?.Hashes?.MD5;
  if (md5) return `md5-${String(md5).toLowerCase()}`;
  if (f?.Size == null || !f?.ModTime) return null;
  return `pd-${crypto.createHash('sha1').update(`${f.Size}|${f.ModTime}`).digest('hex').slice(0, 24)}`;
}

// scarica le voci che ci sono (una copia sola, le mancanti si ignorano) → Map chiave → contenuto
export function scaricaCacheClip({ rclone, R, chiavi, dir }) {
  const voci = new Map();
  const uniche = [...new Set((chiavi || []).filter(Boolean))];
  if (!uniche.length) return voci;
  fs.mkdirSync(dir, { recursive: true });
  const lista = path.join(dir, '.cache-clip.txt');
  fs.writeFileSync(lista, uniche.map((k) => `${k}.json`).join('\n') + '\n');
  try { rclone('copy', `${R}:${DIR_CACHE_CLIP}`, dir, '--files-from-raw', lista, '--ignore-errors'); } catch { /* cache vuota o assente */ }
  for (const k of uniche) {
    try { voci.set(k, JSON.parse(fs.readFileSync(path.join(dir, `${k}.json`), 'utf8'))); } catch { /* non c'è */ }
  }
  return voci;
}

// salva il campo `chi` delle voci nuove, tenendo i campi degli altri agenti; ritorna quante ne ha scritte
export function salvaCacheClip({ rclone, R, dir, chi, nuove, voci = new Map() }) {
  const scritte = [];
  fs.mkdirSync(dir, { recursive: true });
  for (const [k, dati] of nuove || []) {
    if (!k || !dati) continue;
    const tutto = { ...(voci.get(k) || {}), [chi]: { ...dati, quando: new Date().toISOString() } };
    fs.writeFileSync(path.join(dir, `${k}.json`), JSON.stringify(tutto));
    voci.set(k, tutto);
    scritte.push(`${k}.json`);
  }
  if (!scritte.length) return 0;
  const lista = path.join(dir, '.cache-clip-nuove.txt');
  fs.writeFileSync(lista, scritte.join('\n') + '\n');
  try { rclone('copy', dir, `${R}:${DIR_CACHE_CLIP}`, '--files-from-raw', lista); } catch { return 0; }
  return scritte.length;
}

// cosa del Regista vale per il file in sé (non per il montaggio): durata, voce sì/no, livello, parole, viso.
// Le parole solo della voce principale (quelle trascritte davvero). null = niente di utile.
export function datiClip(s) {
  if (!s || !['video', 'audio'].includes(s.tipo)) return null;
  const d = { tipo: s.tipo, durata: s.durata };
  if (s.parlato != null) d.parlato = Boolean(s.parlato);
  if (s.livello != null) d.livello = s.livello;
  if (s.audioMuto) d.audioMuto = true;
  if (s.principale && s.parole?.length) { d.parole = s.parole; if (s.allineate) d.allineate = true; } // allineate: scripts/allinea.mjs
  if (s.volto) d.volto = s.volto;
  if (s.hero) d.hero = s.hero; // tratti nitidi e fermi dei B-roll (scripts/hero-frame.mjs)
  return d;
}
