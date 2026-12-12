// 🎬 TMDB (12/12): still e backdrop puliti di film e serie per le slide su cinema e TV, dove Commons e le foto stock non hanno nulla.
// Chiave nel secret `TMDB_API_KEY`: va bene sia la «API Key» (v3, nell'indirizzo come `api_key`) sia il «API Read Access Token» (v4, un JWT che
// comincia con «eyJ», nell'intestazione `Authorization: Bearer`). Senza chiave (o senza risposte) restituisce [] e non fa errori.
// La chiave v3 sta nell'indirizzo: l'indirizzo non si scrive mai nel log. Credito sulla pagina: «<opera> · TMDB».
const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/w1280';
export const BACKDROP_LARGHEZZA_MIN = 1280;
export const BACKDROP_PER_OPERA = 4;
export const OPERE_PER_QUERY = 2;

/** Il nome dell'opera nel credito: oltre 30 caratteri si tronca su una parola con «…» (il credito sta in una riga sola, a destra dell'eyebrow). */
export const NOME_CREDITO_MAX = 30;
export const nomeCorto = (nome) => {
  const n = String(nome || '').trim();
  if (n.length <= NOME_CREDITO_MAX) return n;
  const t = n.slice(0, NOME_CREDITO_MAX);
  return `${t.slice(0, Math.max(t.lastIndexOf(' '), 12)).replace(/[\s,:;·-]+$/, '')}…`;
};

/** Il token v4 (JWT) va nell'intestazione, la chiave v3 nell'indirizzo. */
export const eTokenBearer = (chiave) => /^eyJ/.test(String(chiave || '').trim());

async function chiama(percorso, params, chiave, fetchFn) {
  const u = new URL(`${API}${percorso}`);
  const bearer = eTokenBearer(chiave);
  Object.entries({ ...params, ...(bearer ? {} : { api_key: String(chiave).trim() }) }).forEach(([k, v]) => u.searchParams.set(k, v));
  const headers = { accept: 'application/json', ...(bearer ? { authorization: `Bearer ${String(chiave).trim()}` } : {}) };
  const r = await fetchFn(u, { headers, signal: AbortSignal.timeout(30_000) });
  return r.ok ? r.json() : null;
}

/**
 * Backdrop puliti (`iso_639_1` nullo = senza scritte, mai locandine né title card) di film e serie citati nella query: i primi OPERE_PER_QUERY risultati
 * di film o serie, al massimo BACKDROP_PER_OPERA immagini a testa, larghe almeno BACKDROP_LARGHEZZA_MIN px, le più votate prima.
 */
export async function cercaTmdb(q, fetchFn = globalThis.fetch, chiave = process.env.TMDB_API_KEY) {
  if (!chiave || !String(q || '').trim()) return [];
  try {
    const trovati = await chiama('/search/multi', { query: String(q).slice(0, 100), include_adult: 'false', language: 'en-US', page: '1' }, chiave, fetchFn);
    const opere = (trovati?.results || []).filter((o) => ['movie', 'tv'].includes(o?.media_type) && o?.id).slice(0, OPERE_PER_QUERY);
    const fuori = [];
    for (const o of opere) {
      const nome = String(o.title || o.name || '').slice(0, 80);
      const anno = (/^(\d{4})/.exec(o.release_date || o.first_air_date || '') || [])[1] || '';
      const img = await chiama(`/${o.media_type}/${o.id}/images`, { include_image_language: 'null' }, chiave, fetchFn);
      const buoni = (img?.backdrops || [])
        .filter((b) => b?.file_path && (b.iso_639_1 === null || b.iso_639_1 === undefined) && (b.width || 0) >= BACKDROP_LARGHEZZA_MIN)
        .sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0))
        .slice(0, BACKDROP_PER_OPERA);
      for (const b of buoni) {
        fuori.push({ url: `${IMG}${b.file_path}`, titolo: `${nome} · scena ${b.file_path.replace(/^\//, '').slice(0, 8)}`, descrizione: `Still di «${nome}»${anno ? ` (${anno})` : ''}`, anno,
          credito: `${nomeCorto(nome)} · TMDB`, fonte: 'TMDB', opera: nome, w: b.width || 0, h: b.height || 0 });
      }
    }
    return fuori;
  } catch { return []; }
}
