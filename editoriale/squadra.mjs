// 📰 Avvisi e anteprime dell'Editoriale alla Squadra (bot den-squadra, 7/12: il tasto 📰 Editoriale sta lì).
// Niente segreti in comune: il giro si presenta col «tesserino» OIDC firmato da GitHub (come ✨ Motion),
// chiesto di nuovo a ogni invio (dura pochi minuti, il giro anche 25). Il workflow ha `id-token: write`
// e RISPOSTA = indirizzo della Squadra. Se la Squadra non risponde si torna al bot Regista (NOTIFY_URL).
// Qui non si importa nient'altro: accoda.mjs non si porta dietro il render.

export async function tesserino(env = process.env, fetchFn = globalThis.fetch) {
  if (!env.ACTIONS_ID_TOKEN_REQUEST_URL || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) return '';
  const r = await fetchFn(`${env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=den-squadra`, { headers: { authorization: `bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } }).catch(() => null);
  if (!r?.ok) return '';
  return String((await r.json().catch(() => ({}))).value || '');
}

// la risposta della Squadra (o null): l'Editoriale Shop ci legge i dati e le schermate che Denis ha mandato al bot
export async function chiediSquadra(rotta, corpo, { env = process.env, fetchFn = globalThis.fetch } = {}) {
  const base = String(env.RISPOSTA || '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(base)) return null;
  const tess = await tesserino(env, fetchFn);
  if (!tess) return null;
  const json = !(corpo instanceof FormData);
  return fetchFn(`${base}/${rotta}`, { method: 'POST', headers: { authorization: `Bearer ${tess}`, ...(json ? { 'content-type': 'application/json' } : {}) }, body: json ? JSON.stringify(corpo) : corpo }).catch(() => null);
}

// true solo se la Squadra ha risposto 2xx (per l'anteprima: Telegram l'ha presa davvero)
export async function allaSquadra(rotta, corpo, opz = {}) {
  return Boolean((await chiediSquadra(rotta, corpo, opz))?.ok);
}

// extra: campi in più solo per la Squadra (es. il link dell'accoda, per riconoscere il Reply); mai nel log
export async function avvisa(testo, { env = process.env, fetchFn = globalThis.fetch, extra = {} } = {}) {
  if (await allaSquadra('editoriale-avviso', { ...extra, testo }, { env, fetchFn })) return;
  if (!env.NOTIFY_URL) return;
  await fetchFn(env.NOTIFY_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-regista-token': env.NOTIFY_TOKEN || '' },
    body: JSON.stringify({ tipo: 'avviso', nome: 'Editoriale', testo }) }).catch(() => {});
}
