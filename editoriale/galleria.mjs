// 🖼 La galleria di Denis nei caroselli News (24/12): le sue foto prima di ogni ricerca online.
//   tema     = 00 · Preparazione/Editoriale foto/<tema>: prima scelta per quel tema, senza fermo, ruota e basta
//   galleria = 12 · Risorse/Assets/Sfondi e B-roll/Foto stock (la usano anche i video verticali)
// Stessi controlli per tutte e due: nome, formato, grandezza, volti interi, voto di Gemini sul ritaglio. Nessuna regge = ricerca online, poi disegno o pagina di testo.
// Storico su Drive (resta fra un giro di GitHub e l'altro): _galleria-usati.json, separato da quello dei video, che girano in parallelo.
//   { "<md5>": { nome, n, ultimo, proposta } }: ultimo = pubblicata (ferma 30 giorni), proposta = solo in anteprima (va in fondo all'ordine).
// Qui solo funzioni pure più lettura e scrittura dello storico; nel log pubblico mai i nomi dei file.
import fs from 'node:fs';
import path from 'node:path';
import { chiaveClip } from '../scripts/cache-clip.mjs';

export const DIR_GALLERIA = 'Sfondi e B-roll/Foto stock'; // dentro DIR_ASSETS
export const STORICO = '_galleria-usati.json';
export const TEMA = 'Foto tua', GALLERIA = 'Galleria';
export const REGOLE = {
  fermo: 30, // giorni senza ripubblicarla
  misurate: 10, perPagina: 4, // quante se ne scaricano e misurano per pagina, e quante ne vede Gemini
  ingrandita: 1.1, sfondo: 1.25, // quanto si può ingrandire: nei riquadri quasi niente, dietro al testo un po' di più
  copertina: { pertinenza: 8, riconoscibile: 7 }, interna: { pertinenza: 8, riconoscibile: 6 },
};
const FOTO = /\.(jpe?g|png|webp)$/i, IMMAGINE = /\.(heic|heif|avif|tiff?|gif|bmp)$/i;

// ── nome del file e pagina ───────────────────────────────────────────────────
// parole che non dicono che cosa si vede: tecniche, generiche o vuote
const VUOTE = new Set(('foto photo img image immagine immagini stock sfondo sfondi background galleria pixabay pexels unsplash copia copy final finale orizzontale verticale jpg jpeg png web hd dsc '
  + 'con per una uno del dei della delle degli dello dal dalla nel nella sul sulla che non piu gli the and for with from this that sono come cosa anche solo ogni tutti tutto dopo prima senza sotto sopra verso loro suo sua suoi fra tra poi ora qui chi cui era').split(' '));
export function parole(t) {
  const pulito = String(t ?? '').replace(/\*+/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const p = [pulito, pulito.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')].flatMap((x) => x.toLowerCase().match(/\p{L}{3,}/gu) || []); // «SamAltman» vale anche «sam altman»
  return [...new Set(p)].filter((w) => !VUOTE.has(w));
}
/** Stessa parola al singolare o al plurale: «regalo/regali», «chip/chips». Tre lettere («ibm») solo identiche. */
export function stessaParola(a, b) {
  if (a === b) return true;
  const corta = Math.min(a.length, b.length);
  if (corta < 4 || Math.abs(a.length - b.length) > 2) return false;
  let n = 0;
  while (n < corta && a[n] === b[n]) n++;
  return n >= corta - 1;
}
/** Quanto il nome del file (o della sottocartella) c'entra con la pagina: 2 punti a parola se sta nel titolo o nella ricerca della slide, 1 nel resto. */
export function attinenza(percorso, slide = {}, { tema = '', copertina = false } = {}) {
  const forti = parole([slide.titolo, slide.kicker, slide.cerca, copertina ? tema : ''].filter(Boolean).join(' ')), deboli = parole([slide.testo, ...(slide.elenco || [])].filter(Boolean).join(' '));
  return parole(percorso.replace(/\.[^./]+$/, '')).reduce((t, w) => t + (forti.some((f) => stessaParola(f, w)) ? 2 : deboli.some((f) => stessaParola(f, w)) ? 1 : 0), 0);
}

// ── storico e ordine ─────────────────────────────────────────────────────────
const giorniDa = (data, oggi) => (data ? (Date.parse(oggi) - Date.parse(data)) / 86_400_000 : Infinity);
export const ferma = (voce, oggi) => giorniDa(voce?.ultimo, oggi) < REGOLE.fermo;
/** Le foto da provare su una pagina, in ordine: quelle del tema, poi la galleria (solo se il nome c'entra e non è ferma). Dentro ogni gruppo: mai proposte di recente, più attinenti, meno usate, più vecchie. */
export function candidate({ foto = [], storico = {}, slide = {}, tema = '', copertina = false, oggi, soloTema = false, minimo = 1 }) {
  const voci = foto.map((f) => ({ f, s: storico[f.chiave] || {}, punti: attinenza(f.percorso, slide, { tema, copertina }) }))
    .filter(({ f, s, punti }) => (f.fonte === TEMA ? true : !soloTema && punti >= minimo && !ferma(s, oggi)));
  const recente = ({ s }) => Number(giorniDa(s.proposta, oggi) < REGOLE.fermo);
  return voci.sort((a, b) => Number(b.f.fonte === TEMA) - Number(a.f.fonte === TEMA) || recente(a) - recente(b) || b.punti - a.punti || (a.s.n || 0) - (b.s.n || 0)
    || String(a.s.ultimo || a.s.proposta || '').localeCompare(String(b.s.ultimo || b.s.proposta || '')) || a.f.percorso.localeCompare(b.f.percorso, 'it', { numeric: true })).map(({ f }) => f);
}

/** Le righe di `rclone lsjson --hash` → foto usabili. La chiave è l'impronta del file: rinominarlo, spostarlo o ricaricarlo non azzera lo storico. */
export function elenco(righe, fonte, cartella) {
  const visti = new Set(), foto = [];
  for (const r of righe) {
    const percorso = r.Path || r.Name, chiave = chiaveClip(r) || r.ID;
    if (!FOTO.test(percorso) || /(^|\/)_/.test(percorso) || !chiave || visti.has(chiave)) continue;
    visti.add(chiave);
    foto.push({ url: `galleria:${chiave}`, chiave, percorso, titolo: percorso, descrizione: '', fonte, remoto: `${cartella}/${percorso}` });
  }
  return { foto, illeggibili: righe.filter((r) => IMMAGINE.test(r.Path || r.Name)).length };
}

/** {} se non è mai stato scritto; lancia se c'è ma non si legge: allora la galleria si salta, e lo storico non riparte mai da zero. */
export function leggiStorico(rclone, cartella) {
  if (!JSON.parse(rclone('lsjson', cartella, '--files-only')).some((f) => f.Name === STORICO)) return {};
  const s = JSON.parse(rclone('cat', `${cartella}/${STORICO}`));
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('storico non valido');
  return s;
}
export function segna(storico, usate, oggi, pubblicata) {
  const nuovo = { ...storico };
  for (const { chiave, file } of usate) {
    const v = nuovo[chiave] || { n: 0 };
    nuovo[chiave] = { ...v, nome: file, ...(pubblicata ? { n: (v.n || 0) + 1, ultimo: oggi } : { proposta: oggi }) };
  }
  return nuovo;
}
/** Rilegge lo storico, segna le foto e lo riscrive. Un giro alla volta: genera e pubblica stanno nello stesso gruppo di GitHub («editoriale»). */
export function salvaUso(rclone, cartella, tmp, usate, oggi, pubblicata) {
  if (!usate?.length) return;
  const nuovo = segna(leggiStorico(rclone, cartella), usate, oggi, pubblicata), file = path.join(tmp, STORICO);
  fs.mkdirSync(tmp, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(nuovo, null, 2));
  rclone('copyto', file, `${cartella}/${STORICO}`);
}
/** Le foto della galleria rimaste davvero in pagina a pagine fatte: vanno in stato.json, da lì le legge il publisher. */
export const usateIn = (slides) => slides.flatMap((s, i) => (s.immagine && s.fotoChiave ? [{ slide: i + 1, chiave: s.fotoChiave, file: s.fotoFile }] : []));

// ── formato, grandezza, voto ─────────────────────────────────────────────────
const cognome = (n) => n.split(' ').at(-1).toLowerCase();
/** Perché questa foto non va su questa pagina, dopo le misure ('' = va). nomi = le persone citate dalla pagina. */
export function motivoFormato(c, { w = 0, h = 0 } = {}, taglio = null, { nomi = [], sfondo = false } = {}) {
  if (h > w && !nomi.some((n) => c.percorso.toLowerCase().includes(cognome(n)))) return 'verticale: va bene solo per il ritratto di una persona citata nella pagina, col nome nel file';
  const massimo = sfondo ? REGOLE.sfondo : REGOLE.ingrandita;
  return taglio?.scala > massimo ? `troppo piccola: ${w}×${h}, andrebbe ingrandita ${taglio.scala.toFixed(2).replace('.', ',')} volte` : '';
}
/** Due voti veri e sopra soglia, o niente: se Gemini non risponde la foto si scarta. */
export function motivoVoto(esito, copertina) {
  const p = esito?.punteggio, s = copertina ? REGOLE.copertina : REGOLE.interna;
  if (!Number.isFinite(p?.pertinenza) || !Number.isFinite(p?.riconoscibile)) return 'Gemini non ha dato i voti: nel dubbio non si usa';
  if (p.pertinenza < s.pertinenza) return `poco pertinente (${p.pertinenza}/10, serve ${s.pertinenza})`;
  return p.riconoscibile < s.riconoscibile ? `poco riconoscibile (${p.riconoscibile}/10, serve ${s.riconoscibile})` : '';
}

const html = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Il messaggio per Telegram: le foto della cartella del tema bocciate su ogni pagina provata, col perché. '' = niente da dire. */
export function avvisoScartate(rapporto, tema, { massimo = 10 } = {}) {
  const usate = new Set(rapporto.filter((r) => r.scelta).map((r) => r.file)), perFile = new Map();
  for (const r of rapporto) {
    if (r.fonte !== TEMA || r.scelta || r.riserva || usate.has(r.file)) continue;
    if (!perFile.has(r.file)) perFile.set(r.file, new Map());
    const m = perFile.get(r.file); m.set(r.motivo, [...(m.get(r.motivo) || []), r.slide]);
  }
  const buone = new Set(rapporto.filter((r) => r.riserva).map((r) => r.file)), righe = [...perFile].filter(([f]) => !buone.has(f));
  if (!righe.length) return '';
  const riga = ([f, m]) => `• <b>${html(f.slice(0, 80))}</b>: ${[...m].slice(0, 2).map(([motivo, pagine]) => `${html(motivo.slice(0, 160))} (pagina ${[...new Set(pagine)].join(', ')})`).join('; ')}`;
  return `🖼 <b>Foto tue non usate</b> per «${html(tema.slice(0, 80))}»\n${righe.slice(0, massimo).map(riga).join('\n')}${righe.length > massimo ? `\n…e altre ${righe.length - massimo} in stato.json` : ''}`;
}
