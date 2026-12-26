// 🔎 Editoriale News: con il solo tema si cerca un articolo vero e lo si usa come fonte, così il revisore controlla ogni frase (24/12: col solo tema una
// causa inventata era passata). Indice GDELT DOC 2.0: gratuito, senza chiave, ultimi 3 mesi, al massimo una richiesta ogni 5 secondi.
// Repo pubblico: chi chiama scrive nel log solo i conteggi, mai indirizzi, titoli o testate.
import { dominio, estraiArticolo } from './estrai-articolo.mjs';
import { radici } from './scrittura.mjs';

const GDELT = 'https://api.gdeltproject.org/api/v2/doc/doc';
// GDELT limita per indirizzo di rete, e quelli di GitHub sono condivisi: rifiuta spesso anche la prima domanda, poi risponde. Fermarsi a tre rifiuti faceva saltare
// ogni carosello col solo tema (3 giri su 3, 24 e 25/12): si insiste con pause più lunghe, finché c'è tempo. Il resto del giro dura 8–9 minuti su 25.
const RITMO_MS = 6_000, PAUSA_MAX_MS = 30_000;
export const TETTO_RICERCA_MS = 8 * 60_000;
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

/**
 * Il tema → { articolo, esito }. `articolo` ha la stessa forma di estraiArticolo ed è letto per intero; null se niente regge.
 * Si cerca prima in italiano con 4 parole, poi con 3 e 2, infine in tutte le lingue. Vale solo un articolo che parla davvero del tema.
 */
export async function cercaArticolo(tema, { fetchFn = globalThis.fetch, estrai = estraiArticolo, pausa = attendi, minimo = 0.6, adesso = Date.now, tetto = TETTO_RICERCA_MS } = {}) {
  const parole = paroleDaCercare(tema), esito = { ricerche: 0, trovati: 0, letti: 0, errori: [] }, provati = new Set();
  if (parole.length < 2) return { articolo: null, esito: { ...esito, motivo: 'tema troppo generico' } };
  const giri = [...new Set([4, 3, 2].map((n) => parole.slice(0, n).join(' ')))].map((q) => `${q} sourcelang:italian`);
  giri.push(parole.slice(0, 3).join(' '));
  const fine = adesso() + tetto;
  for (const q of giri) {
    let lista = [];
    for (let t = 0; adesso() < fine; t++) {
      if (esito.ricerche) await pausa(Math.min(RITMO_MS * (t + 1), PAUSA_MAX_MS));
      esito.ricerche++;
      try { lista = await interroga(q, fetchFn); break; } catch (e) { esito.errori.push(String(e?.name === 'TimeoutError' ? 'tempo scaduto' : e?.message || e).slice(0, 60)); }
    }
    esito.trovati += lista.length;
    const testate = new Set();
    const buoni = lista.map((a) => ({ ...a, voto: copertura(tema, a.titolo) })).filter((a) => a.voto > 0 && !provati.has(a.url)).sort((a, b) => b.voto - a.voto)
      .filter((a) => { const d = dominio(a.url); return !testate.has(d) && testate.add(d); });
    for (const a of buoni) {
      if (esito.letti >= ARTICOLI_DA_LEGGERE) return { articolo: null, esito: { ...esito, motivo: 'nessun articolo leggibile sul tema' } };
      provati.add(a.url); esito.letti++;
      const x = await estrai(a.url).catch(() => null);
      if (x?.lettura?.completa && copertura(tema, `${x.titolo} ${x.testo}`) >= minimo) return { articolo: x, esito };
    }
  }
  return { articolo: null, esito: { ...esito, motivo: esito.trovati ? 'nessun articolo leggibile sul tema' : esito.errori.length ? 'ricerca non riuscita' : 'nessun articolo sul tema' } };
}
