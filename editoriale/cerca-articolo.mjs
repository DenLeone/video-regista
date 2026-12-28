// 🔎 Editoriale News: con il solo tema si cerca un articolo vero e lo si usa come fonte, così il revisore controlla ogni frase (24/12: col solo tema una
// causa inventata era passata). Indice GDELT DOC 2.0: gratuito, senza chiave, ultimi 3 mesi, al massimo una richiesta ogni 5 secondi.
// Se GDELT rifiuta (429, rete), una seconda fonte gratuita e senza chiave: il feed RSS di Bing Notizie, che a differenza di Google News dà l'indirizzo vero
// dell'articolo (28/12: due giri su 21 fermi per questo). Microsoft lo offre per uso personale e non commerciale: resta la riserva, mai la prima strada.
// Repo pubblico: chi chiama scrive nel log solo i conteggi, mai indirizzi, titoli o testate.
import { decodifica, dominio, estraiArticolo } from './estrai-articolo.mjs';
import { radici } from './scrittura.mjs';

const GDELT = 'https://api.gdeltproject.org/api/v2/doc/doc';
const BING = 'https://www.bing.com/news/search', MESI_3 = 92 * 86_400_000;
const RITMO_MS = 6_000, ERRORI_DI_FILA = 3; // GDELT limita per indirizzo di rete: se rifiuta tre volte di fila si smette, il giro ha i minuti contati
export const ARTICOLI_DA_LEGGERE = 4;
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
// parole che non distinguono una notizia dall'altra
const COMUNI = new Set('italia italiano italiana italiani italiane mondo anno anni mese mesi giorno giorni notizia notizie storia guida dicembre gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre natale quattro cinque nuovo nuova nuovi nuove perche come cosa quale quali contro passano dopo prima senza anche tutto tutti fanno farà fara secondo sono della delle degli dello dalla dalle nella nelle sulla sulle posto'.split(' '));

/** Le parole da cercare, dalla più precisa: prima i nomi propri, poi le parole lunghe. */
export function paroleDaCercare(tema) {
  const tutte = String(tema || '').replace(/https?:\/\/\S+/g, ' ').match(/\p{L}[\p{L}'’-]{2,}/gu) || [], viste = new Set();
  const utili = tutte.map((p, i) => ({ p: p.replace(/^.*['’]/, ''), i })).filter(({ p }) => {
    const k = p.toLowerCase();
    return p.length >= 3 && !COMUNI.has(k) && radici(p.length < 4 ? `${p}xx` : p).size && !viste.has(k) && viste.add(k);
  });
  const nome = ({ p, i }) => i > 0 && /^\p{Lu}/u.test(p);
  return utili.sort((a, b) => nome(b) - nome(a) || b.p.length - a.p.length || a.i - b.i).map((x) => x.p);
}

/** Quanta parte delle parole piene del tema sta nel testo (0–1). */
export function copertura(tema, testo) {
  const t = [...radici(String(tema || '').replace(/https?:\/\/\S+/g, ' '))].filter((p) => !/^\d+$/.test(p) && ![...COMUNI].some((c) => c.slice(0, 5) === p));
  const x = radici(testo);
  return t.length ? t.filter((p) => x.has(p)).length / t.length : 0;
}

async function interroga(query, fetchFn) {
  const u = new URL(GDELT);
  Object.entries({ query, mode: 'artlist', format: 'json', maxrecords: '30', sort: 'hybridrel', timespan: '3months' }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetchFn(u, { signal: AbortSignal.timeout(30_000) });
  const corpo = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  let j; try { j = JSON.parse(corpo); } catch { throw new Error('risposta non valida'); } // gli errori di GDELT arrivano come testo, con 200
  return (j?.articles || []).filter((a) => /^https?:\/\//.test(a?.url || '')).map((a) => ({ url: a.url, titolo: String(a.title || ''), lingua: String(a.language || '') }));
}

/** Le notizie degli ultimi 3 mesi dal feed RSS di Bing: stessa forma di `interroga`. */
export async function interrogaBing(query, fetchFn, oggi = Date.now()) {
  const u = new URL(BING);
  Object.entries({ q: query, format: 'rss', setlang: 'it', cc: 'IT' }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetchFn(u, { signal: AbortSignal.timeout(20_000) });
  const corpo = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  if (!/<rss[\s>]/i.test(corpo)) throw new Error('risposta non valida'); // una pagina di blocco arriva come HTML, con 200
  return [...corpo.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(([, x]) => {
    const campo = (n) => decodifica(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`).exec(x)?.[1] || '').trim();
    let url = campo('link'); try { url = new URL(url).searchParams.get('url') || url; } catch { return []; } // il link passa da bing.com/news/apiclick.aspx?url=…
    const data = Date.parse(campo('pubDate'));
    return /^https?:\/\//.test(url) && !(oggi - data > MESI_3) ? [{ url, titolo: campo('title'), lingua: '' }] : [];
  });
}

/**
 * Il tema → { articolo, esito }. `articolo` ha la stessa forma di estraiArticolo ed è letto per intero; null se niente regge.
 * Si cerca prima in italiano con 4 parole, poi con 3 e 2, infine in tutte le lingue; se GDELT ha rifiutato e niente regge, si passa a Bing. Vale solo un articolo che parla davvero del tema.
 */
export async function cercaArticolo(tema, { fetchFn = globalThis.fetch, estrai = estraiArticolo, pausa = attendi, minimo = 0.6 } = {}) {
  const parole = paroleDaCercare(tema), esito = { ricerche: 0, trovati: 0, letti: 0, errori: [] }, provati = new Set();
  if (parole.length < 2) return { articolo: null, esito: { ...esito, motivo: 'tema troppo generico' } };
  const giri = [...new Set([4, 3, 2].map((n) => parole.slice(0, n).join(' ')))].map((q) => `${q} sourcelang:italian`);
  giri.push(parole.slice(0, 3).join(' '));
  // legge i più vicini al tema, uno per testata: l'articolo che regge, o null
  const leggi = async (lista) => {
    esito.trovati += lista.length;
    const testate = new Set();
    const buoni = lista.map((a) => ({ ...a, voto: copertura(tema, a.titolo) })).filter((a) => a.voto > 0 && !provati.has(a.url)).sort((a, b) => b.voto - a.voto)
      .filter((a) => { const d = dominio(a.url); return !testate.has(d) && testate.add(d); });
    for (const a of buoni) {
      if (esito.letti >= ARTICOLI_DA_LEGGERE) return null;
      provati.add(a.url); esito.letti++;
      const x = await estrai(a.url).catch(() => null);
      if (x?.lettura?.completa && copertura(tema, `${x.titolo} ${x.testo}`) >= minimo) return x;
    }
    return null;
  };
  const errore = (e, dove = '') => esito.errori.push(`${dove}${String(e?.name === 'TimeoutError' ? 'tempo scaduto' : e?.message || e).slice(0, 60)}`);
  let fila = 0;
  for (const q of giri) {
    if (fila >= ERRORI_DI_FILA || esito.letti >= ARTICOLI_DA_LEGGERE) break;
    let lista = [];
    for (let t = 0; t < 2 && fila < ERRORI_DI_FILA; t++) {
      if (esito.ricerche) await pausa(RITMO_MS * 2 ** fila); // 6 s fra due ricerche; dopo un rifiuto 12, poi 24
      esito.ricerche++;
      try { lista = await interroga(q, fetchFn); fila = 0; break; } catch (e) { fila++; errore(e); }
    }
    const articolo = await leggi(lista);
    if (articolo) return { articolo, esito };
  }
  if (esito.errori.length && esito.letti < ARTICOLI_DA_LEGGERE) { // GDELT ha rifiutato almeno una volta: la seconda fonte, 3 parole e poi 2
    for (const [i, q] of [...new Set([3, 2].map((n) => parole.slice(0, n).join(' ')))].entries()) {
      if (i) await pausa(RITMO_MS);
      esito.riserva = (esito.riserva || 0) + 1;
      const articolo = await interrogaBing(q, fetchFn).then(leggi).catch((e) => { errore(e, 'Bing: '); return null; });
      if (articolo) return { articolo, esito };
    }
  }
  return { articolo: null, esito: { ...esito, motivo: esito.trovati ? 'nessun articolo leggibile sul tema' : esito.errori.length ? 'ricerca non riuscita' : 'nessun articolo sul tema' } };
}
