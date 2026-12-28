// 🗓 Quali media della libreria sono finiti nei video, e quando (28/12, Passo 5): un file per montaggio in 00 · Preparazione/_media-usi/, mai uno
// condiviso. Due montaggi insieme scrivono due file: nessuno cancella i dati dell'altro. Schema: UsoSchema in scripts/catalogo-media.mjs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DIR_USI, errori, percorsoUso, SCHEMA_VERSION, UsoSchema } from './catalogo-media.mjs';

const GIORNO = 86_400_000;
export const MEMORIA = 90; // giorni che si rileggono: dopo il riposo un uso pesa ancora un po' nella scelta
/** Giorni senza rivedere la stessa foto: MEDIA_RIPOSO_GIORNI, 30 di base (0 = nessun riposo) */
export const giorniRiposo = (env = process.env) => { const n = env.MEDIA_RIPOSO_GIORNI === undefined || env.MEDIA_RIPOSO_GIORNI === '' ? 30 : Number(env.MEDIA_RIPOSO_GIORNI); return Number.isFinite(n) && n >= 0 ? n : 30; };

/** I file d'uso → { md5: { n, giorni } } (giorni dall'ultima volta). Lo stesso `video` non conta: rimontarlo non è un uso nuovo. */
export function riassumiUsi(usi, { adesso, video = '' }) {
  const out = {};
  for (const u of usi) {
    if (u.video === video) continue;
    const giorni = (Date.parse(adesso) - Date.parse(u.data)) / GIORNO;
    for (const md5 of new Set(u.media.map((m) => m.md5))) out[md5] = { n: (out[md5]?.n || 0) + 1, giorni: Math.min(giorni, out[md5]?.giorni ?? Infinity) };
  }
  return out;
}

/** Legge da Drive gli usi degli ultimi MEMORIA giorni (il giorno sta nel nome del file). Un file rotto si salta: non blocca né cancella niente. */
export function leggiUsi(rclone, remote, { adesso, video = '' }) {
  if (!JSON.parse(rclone('lsjson', remote(path.posix.dirname(DIR_USI)), '--dirs-only')).some((d) => d.Name === path.posix.basename(DIR_USI))) return { usi: {}, letti: 0, rotti: 0 };
  const da = new Date(Date.parse(adesso) - MEMORIA * GIORNO).toISOString().slice(0, 10);
  const nomi = JSON.parse(rclone('lsjson', remote(DIR_USI), '--files-only')).map((f) => f.Name).filter((n) => /^\d{4}-\d\d-\d\d-[\w-]+\.json$/.test(n) && n.slice(0, 10) >= da);
  if (!nomi.length) return { usi: {}, letti: 0, rotti: 0 };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usi-')), lista = path.join(dir, 'lista.txt'), qui = path.join(dir, 'usi'); let rotti = 0;
  try {
    fs.writeFileSync(lista, nomi.join('\n'));
    rclone('copy', remote(DIR_USI), qui, '--files-from', lista);
    const usi = nomi.flatMap((n) => { try { const u = JSON.parse(fs.readFileSync(path.join(qui, n), 'utf8')); if (!errori(UsoSchema, u).length) return [u]; } catch { /* contato sotto */ } rotti++; return []; });
    return { usi: riassumiUsi(usi, { adesso, video }), letti: usi.length, rotti };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** Il file d'uso di un montaggio finito, dai tempi veri del piano; null = nel video non c'è niente del catalogo. `sorgenti` = analisi.sorgenti (idStock «lib-<percorso>»). */
export function usoDalPiano({ piano, sorgenti, catalogo, giro, video, adesso }) {
  const perPercorso = new Map(Object.entries(catalogo?.media || {}).map(([md5, s]) => [s.percorso, md5]));
  const lib = sorgenti.filter((s) => s.stock && String(s.idStock).startsWith('lib-')).map((s) => ({ s, md5: perPercorso.get(`Sfondi e B-roll/${String(s.idStock).slice(4)}`) })).filter((x) => x.md5);
  const media = []; let t = 0;
  for (const c of piano.clips) {
    const fine = t + c.end - c.start, x = lib.find(({ s }) => c.sorgente === s.id || c.file === s.file || (s.foto && c.inserto?.file === s.foto.file));
    if (x) { const ultimo = media.at(-1); if (ultimo?.md5 === x.md5 && t - ultimo.a < 0.05) ultimo.a = +fine.toFixed(2); else media.push({ md5: x.md5, da: +t.toFixed(2), a: +fine.toFixed(2) }); }
    t = fine;
  }
  return media.length ? { schemaVersion: SCHEMA_VERSION, giro, data: adesso, video, media } : null;
}

/** Un nome diverso per ogni montaggio, anche due nello stesso giro di GitHub; la cartella entra solo come sigla */
export const idGiro = (cartella, env = process.env) => `${env.GITHUB_RUN_ID || `pc${Date.now()}`}-${env.GITHUB_RUN_ATTEMPT || 1}-${crypto.createHash('md5').update(String(cartella)).digest('hex').slice(0, 6)}`;

export function scriviUso(rclone, remote, uso, dir) {
  const rotti = errori(UsoSchema, uso);
  if (rotti.length) throw new Error(`file d'uso non valido (${rotti[0]})`);
  const f = path.join(dir, 'uso-media.json');
  fs.writeFileSync(f, `${JSON.stringify(uso, null, 1)}\n`);
  rclone('copyto', f, remote(percorsoUso(uso)));
}
