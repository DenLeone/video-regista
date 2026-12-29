// Chiamate a Instagram (Graph API) in comune fra il Reel (pubblica.mjs) e il carosello (editoriale/pubblica-ig.mjs).
// Il 18/12 media_publish ha risposto 500 e il giro si è fermato lì, senza sapere se il post era uscito: ripremere poteva fare un doppione.
// Un contenitore si pubblica una volta sola: riprovare con lo STESSO contenitore non raddoppia mai, e il suo stato (PUBLISHED) dice se il post è già fuori.

export const TEMPO = 60_000; // oltre, una richiesta si considera persa
export const ORE_CONTENITORE = 24; // dopo, Instagram fa scadere un contenitore non pubblicato
// PUBBLICA_ATTESE accorcia le attese solo nelle prove
export const dorme = (ms) => new Promise((ok) => setTimeout(ok, ms * Number(process.env.PUBBLICA_ATTESE ?? 1)));

/** Il JSON della risposta, o un errore. `transitorio` = ha senso riprovare (rete, 429, 5xx, o lo dice Meta con is_transient). */
export async function risposta(r, cosa) {
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = null; }
  if (!r.ok) throw Object.assign(new Error(`${cosa}: ${r.status} ${j?.error?.message || j?.error?.error_user_msg || t.slice(0, 200)}`), { transitorio: r.status >= 500 || r.status === 429 || j?.error?.is_transient === true });
  if (!j) throw Object.assign(new Error(`${cosa}: risposta vuota o illeggibile`), { transitorio: true });
  return j;
}

async function chiama(url, opz, cosa, fetch) {
  let r;
  try { r = await fetch(url, { ...opz, signal: AbortSignal.timeout(TEMPO) }); } catch (e) { throw Object.assign(new Error(`${cosa}: ${e?.name === 'TimeoutError' ? 'nessuna risposta' : 'rete'}`), { transitorio: true }); }
  return risposta(r, cosa);
}

/** Una richiesta che si può ripetere senza danni: letture e contenitori (un contenitore in più, mai pubblicato, scade da solo). */
export async function conRiprove(url, opz, cosa, { fetch = globalThis.fetch, attesa = dorme, pause = [5_000, 15_000, 45_000] } = {}) {
  for (let i = 0; ; i++) {
    try { return await chiama(url, opz, cosa, fetch); } catch (e) {
      if (!e.transitorio || i >= pause.length) throw e;
      await attesa(pause[i]);
    }
  }
}

export const statoContenitore = (id, { base, token, cosa = 'stato Instagram', ...reti }) => conRiprove(`${base}/${id}?fields=status_code,status&access_token=${encodeURIComponent(token)}`, {}, cosa, reti);

/** media_publish. → { id } o { id: '', ripreso: true } se il post era già uscito e si era persa solo la risposta. */
export async function pubblicaContenitore({ base, io, token, contenitore, fetch = globalThis.fetch, attesa = dorme, log = () => {} }) {
  const reti = { base, token, fetch, attesa, pause: [5_000, 15_000] };
  for (let i = 0; ; i++) {
    let errore;
    try {
      const m = await chiama(`${base}/${io}/media_publish`, { method: 'POST', body: new URLSearchParams({ creation_id: contenitore, access_token: token }) }, 'pubblicazione Instagram', fetch);
      if (m.id) return { id: m.id };
      errore = Object.assign(new Error('pubblicazione Instagram: risposta senza id'), { transitorio: true });
    } catch (e) { errore = e; }
    if (errore.transitorio) await attesa(20_000 * (i + 1)); // il post può comparire qualche secondo dopo l'errore
    let s;
    try { s = await statoContenitore(contenitore, reti); } catch {
      if (!errore.transitorio) throw errore; // un no chiaro (permessi, limite del giorno): niente è uscito
      throw Object.assign(new Error(`${errore.message}. Non riesco a sapere se il post è uscito: guarda su Instagram prima di riprovare`), { incerto: true });
    }
    if (s.status_code === 'PUBLISHED') { log('Instagram: la risposta si era persa, ma il post è uscito'); return { id: '', ripreso: true }; }
    if (!errore.transitorio || i >= 2 || s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw errore;
    log(`Instagram: pubblicazione non riuscita, il post non è uscito: riprovo (${i + 2}/3)`);
  }
}

/** L'indirizzo del post. Se l'id si è perso lo si cerca fra gli ultimi, con la stessa didascalia e uscito dopo `da`; '' se non si trova. */
export async function linkDelPost({ base, io, token, id = '', didascalia = '', da = 0, fetch = globalThis.fetch }) {
  const t = encodeURIComponent(token), leggi = (u) => chiama(u, {}, 'link del post', fetch).catch(() => ({}));
  if (id) return (await leggi(`${base}/${id}?fields=permalink&access_token=${t}`)).permalink || '';
  const uguale = (x) => String(x || '').replace(/\s+/g, ' ').trim();
  const l = (await leggi(`${base}/${io}/media?fields=id,permalink,caption,timestamp&limit=5&access_token=${t}`)).data || [];
  return l.find((m) => uguale(m.caption) === uguale(didascalia) && Date.parse(m.timestamp) >= da - 60_000)?.permalink || '';
}
