// 🗂 Il catalogo media unificato (scripts/catalogo-media.mjs, schemaVersion 1) visto dai caroselli (28/12): solo lettura del catalogo, più il registro d'uso.
//   catalogo = 00 · Preparazione/catalogo-media.json → cosa si vede nella foto, oltre al nome del file. Se manca, è rotto o non ha ancora le foto si va avanti coi nomi
//   usi      = 00 · Preparazione/_media-usi/: una foto finita in un video da poco non torna in un carosello, e viceversa
// Qui niente zod: il giro di pubblicazione non installa pacchetti e il PC copia solo editoriale/. Che i formati tornino con lo schema vero lo prova media.test.mjs.
// Nel log pubblico solo conteggi, mai nomi.
import fs from 'node:fs';
import path from 'node:path';

export const SCHEMA_VERSION = 1, CATALOGO = 'catalogo-media.json', USI = '_media-usi';
const VOTO_MIN = 5; // sotto, la foto è brutta: stessa soglia delle foto nei video
const lista = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

/** Una scheda → quello che serve ai caroselli, con le correzioni di Denis sopra. null = non descrive ancora la foto. */
export function schedaFoto(s) {
  if (!s || s.tipo !== 'immagine') return null;
  const v = { ...s, ...s.manuale };
  if (!v.mostra && !lista(v.oggetti).length && !lista(v.concetti).length) return null;
  return { mostra: String(v.mostra || ''), oggetti: lista(v.oggetti), concetti: lista(v.concetti), metafore: lista(v.metafore), evita: lista(v.evita), testo: v.testo === true, voto: v.voto ?? null, w: s.w || 0, h: s.h || 0 };
}
/** Il catalogo su Drive → Map(chiave della galleria → scheda). Non lancia mai: senza catalogo la Map è vuota e `stato` dice perché. */
export function leggiCatalogo(rclone, cartella) {
  const niente = (stato) => ({ schede: new Map(), stato });
  try { if (!JSON.parse(rclone('lsjson', cartella, '--files-only')).some((f) => f.Name === CATALOGO)) return niente('non c\'è'); } catch { return niente('Drive non risponde'); }
  let c;
  try { c = JSON.parse(rclone('cat', `${cartella}/${CATALOGO}`)); } catch { return niente('non si legge'); }
  if (c?.schemaVersion !== SCHEMA_VERSION || !c.media || typeof c.media !== 'object') return niente('formato diverso da quello previsto');
  const schede = new Map(Object.entries(c.media).flatMap(([md5, s]) => { const f = schedaFoto(s); return f ? [[`md5-${md5}`, f]] : []; }));
  return { schede, stato: schede.size ? 'letto' : 'senza foto descritte' };
}
export const brutta = (scheda) => scheda?.voto != null && scheda.voto < VOTO_MIN;

// ── registro d'uso ───────────────────────────────────────────────────────────
const giorno = (d) => new Date(d).toISOString().slice(0, 10);
/** Le foto usate negli ultimi `giorni`: { chiave: 'AAAA-MM-GG' }. Un file rotto si salta; se Drive non risponde nessun uso, resta lo storico dei caroselli. */
export function leggiUsi(rclone, cartella, tmp, { oggi, giorni }) {
  const dir = path.join(tmp, 'usi'), usi = {};
  try {
    if (!JSON.parse(rclone('lsjson', cartella, '--dirs-only')).some((d) => d.Name === USI)) return usi;
    const da = giorno(Date.parse(oggi) - giorni * 86_400_000);
    const nomi = JSON.parse(rclone('lsjson', `${cartella}/${USI}`, '--files-only')).map((f) => f.Name).filter((n) => /^\d{4}-\d\d-\d\d-[\w-]+\.json$/.test(n) && n.slice(0, 10) >= da);
    if (!nomi.length) return usi;
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const elenco = path.join(tmp, 'usi.txt');
    fs.writeFileSync(elenco, nomi.join('\n'));
    rclone('copy', `${cartella}/${USI}`, dir, '--files-from', elenco);
    for (const n of nomi) try {
      const u = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
      if (u.schemaVersion !== SCHEMA_VERSION || !Array.isArray(u.media)) continue;
      for (const m of u.media) { const k = `md5-${m.md5}`, q = n.slice(0, 10); if (!usi[k] || usi[k] < q) usi[k] = q; }
    } catch { /* file rotto: si salta */ }
  } catch { /* nessun uso */ }
  return usi;
}
/** Lo storico dei caroselli più gli usi nei video: la data che ferma una foto è la più recente delle due. Non cambia lo storico su Drive. */
export function conUsi(storico, usi) {
  const s = { ...storico };
  for (const [k, quando] of Object.entries(usi)) s[k] = { ...s[k], n: Math.max(s[k]?.n || 0, 1), ultimo: [s[k]?.ultimo || '', quando].sort().at(-1) };
  return s;
}
/** Il file d'uso di un carosello pubblicato (UsoSchema): un carosello non ha secondi, quindi la pagina 3 è «da 2 a 3». null = nessuna foto con l'impronta. */
export function usoCarosello({ usate, cartella, giro, data }) {
  const media = (usate || []).filter((u) => /^md5-[0-9a-f]{32}$/.test(u.chiave)).map((u) => ({ md5: u.chiave.slice(4), da: u.slide - 1, a: u.slide }));
  return media.length ? { schemaVersion: SCHEMA_VERSION, giro: `carosello-${giro}`, data, video: String(cartella).slice(0, 200), media } : null;
}
export function scriviUso(rclone, cartella, tmp, uso) {
  if (!uso) return;
  fs.mkdirSync(tmp, { recursive: true });
  const f = path.join(tmp, 'uso-carosello.json');
  fs.writeFileSync(f, `${JSON.stringify(uso, null, 1)}\n`);
  rclone('copyto', f, `${cartella}/${USI}/${uso.data.slice(0, 10)}-${uso.giro}.json`);
}
