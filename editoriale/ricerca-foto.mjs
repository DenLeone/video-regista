// 🔎 Ricerca immagini mirata per slide (12/12, dal giro reale MCU: 4 slide su 5 nere perché le foto dell'articolo erano tutte scartate): quando le foto
// disponibili non bastano si cerca per la singola slide, con query corte e visive ricavate dal suo soggetto. Moduli puri: li usa aggiungiImmagini.
import { entitaTesto } from './qualita.mjs';

export const PAGINE_FOTO = ['copertina', 'ritaglio', 'dato', 'verdetto'];
/** Quante pagine interne (non copertina, non «elenco») devono avere una foto vera quando esistono candidati validi. */
export const QUOTA_INTERNE = 3;
export const MAX_CONTROLLI_VOCE = 4; // fotografie controllate al massimo per slide e per fase (ogni controllo è una chiamata a Gemini Vision)
export const MAX_CONTROLLI_TOT = 30;

const SERVIZIO = new Set(('il lo la i gli le un uno una di a da in con su per tra fra e ed o ma se che chi cui non piu poi del dello della dei degli delle al allo alla ai agli alle dal dalla nel nella sul sulla '
  + 'come quando dove perche cosa tutto tutti ogni solo the of to in on at for from by with and or but that this it is are was be film essenziali prima dopo guida minima').split(' '));
const senzaAccenti = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Il soggetto del tema: la parte prima di «:», «?», «!» o « - » («Avengers: Doomsday» resta intero se non c'è altro: si tiene tutto il nome). */
export const soggettoDelTema = (tema) => String(tema || '').replace(/^(guida|storia|come|perch[eé]|cosa)\b.*?\b(per|di|su)\s+/i, '').trim();

const corta = (t, max = 5) => String(t || '').replace(/[«»"“”*:;]/g, ' ').split(/\s+/).filter(Boolean).slice(0, max).join(' ');
const parolePiene = (t) => String(t || '').split(/[^\p{L}\p{N}]+/u).filter((p) => p.length >= 4 && !SERVIZIO.has(senzaAccenti(p)));

/**
 * Le query per cercare una foto della slide, dalla più specifica alla più larga, al massimo 3, ognuna di 1–5 parole:
 * - copertina: prima il SOGGETTO DEL TEMA (deve evocare subito titolo e tema), poi il «cerca» del modello, poi le entità della slide;
 * - pagine interne: prima il «cerca» del modello, poi le entità (nomi di opere, persone, eventi), poi il soggetto del tema.
 */
export function queryMirate(slide, tema, { copertina = false } = {}) {
  const s = slide || {};
  const cerca = corta(s.cerca);
  const testo = [s.testo, ...(s.elenco || [])].filter(Boolean).join('. ');
  const entita = entitaTesto(`${testo}. ${s.kicker || ''}`).map((e) => corta(e, 4)).filter((e) => e.split(' ').some((p) => p.length >= 4));
  const ent = entita.slice(0, 2).join(' ');
  const soggetto = corta(soggettoDelTema(tema), 4) || corta(parolePiene(s.titolo).join(' '), 3);
  const ordine = copertina ? [soggetto, cerca, ent] : [cerca, ent, soggetto];
  const viste = new Set();
  return ordine.map((q) => corta(q)).filter((q) => q && !viste.has(senzaAccenti(q)) && viste.add(senzaAccenti(q))).slice(0, 3);
}

/** Le pagine interne a cui serve una foto per la quota: dalla seconda in poi, con un layout da foto e senza «elenco». */
export const pagineInterne = (scaletta) => (scaletta?.slide || []).map((s, i) => ({ s, i })).filter(({ s, i }) => i > 0 && PAGINE_FOTO.includes(s.layout) && !(s.elenco?.length));

/** Quante pagine interne devono avere la foto: la quota, ma mai più di quelle che possono averla. */
export const quotaNecessaria = (scaletta) => Math.min(QUOTA_INTERNE, pagineInterne(scaletta).length);
export const interneConFoto = (scaletta) => pagineInterne(scaletta).filter(({ s }) => s.immagine).length;

/** Gli indici dei candidati in ordine di prova: prima le scelte del modello (la prima, poi le alternative), poi tutti gli altri in ordine di priorità. */
export function ordineDiProva(n, scelte = []) {
  const dalModello = [].concat(scelte ?? []).filter((i) => Number.isInteger(i) && i >= 0 && i < n);
  const visti = new Set();
  const out = [];
  for (const i of [...dalModello, ...Array.from({ length: n }, (_, k) => k)]) if (!visti.has(i)) { visti.add(i); out.push(i); }
  return out;
}
