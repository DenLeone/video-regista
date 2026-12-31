// 🧾 Carta d'identità di un video, uguale in video-regista e in Den (31/12): questo file e contratti/produzione-v1.json sono copie identiche nei
// due repo, e un test in ognuno ne controlla l'impronta. Zero dipendenze: gira nei Worker e negli script senza node_modules.
//   produzione_id  prd_ + 32 cifre esadecimali: un ordine di montaggio. Lo crea chi lancia (Den); se manca si ricava dal codice della richiesta o dal
//                  numero del giro, così tutte le macchine dello stesso giro trovano lo stesso.
//   video_id       vid_ + 32 cifre: un file che si può pubblicare (principale, GANCIO n, sfida B…). Si ricava dall'ordine e dalla variante.
// Dentro non c'è mai un nome: si possono scrivere in un log pubblico. Una volta scritti non si cambiano.
const ESA = /^[a-f0-9]{32}$/;
export const VERSIONE_CONTRATTO = 1;
export const eProduzione = (x) => typeof x === 'string' && x.startsWith('prd_') && ESA.test(x.slice(4));
export const eVideo = (x) => typeof x === 'string' && x.startsWith('vid_') && ESA.test(x.slice(4));

const esa = (byte) => [...new Uint8Array(byte)].map((b) => b.toString(16).padStart(2, '0')).join('');
const impronta = async (t) => esa(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))).slice(0, 32);

export const nuovaProduzione = (casuali = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))) => `prd_${esa(casuali(16))}`;
/** @param {Record<string, string | undefined>} env */
export async function produzioneDelGiro(env = {}) {
  if (eProduzione(env.PRODUZIONE_ID)) return env.PRODUZIONE_ID;
  if (ESA.test(env.RICHIESTA_CODICE || '')) return `prd_${await impronta(`richiesta:${env.RICHIESTA_CODICE}`)}`;
  if (env.GITHUB_RUN_ID) return `prd_${await impronta(`giro:${env.GITHUB_REPOSITORY || ''}:${env.GITHUB_RUN_ID}`)}`;
  return nuovaProduzione();
}
export async function videoId(produzione, variante = 'principale') {
  if (!eProduzione(produzione)) throw new Error('produzione_id non valido');
  return `vid_${await impronta(`${produzione}:${variante}`)}`;
}
/** Video montati prima del contratto: l'ID del file su Drive è già univoco e non cambia. Den e video-regista trovano lo stesso */
export const videoDaFile = async (fileId) => (fileId ? `vid_${await impronta(`file:${fileId}`)}` : null);

/** Chi lo vede adesso: 'trial' = reel di prova (solo non follower), 'followers' = tutti, 'bozza' = non ancora in giro */
export const VISIBILITA = ['trial', 'followers', 'bozza'];
export function visibilitaDi(piattaforma, esito) {
  if (!esito?.ok) return null;
  if (piattaforma.startsWith('instagram')) return esito.prova ? 'trial' : 'followers';
  return (piattaforma === 'youtube' ? esito.privato : esito.bozza) ? 'bozza' : 'followers';
}

/** Un'uscita: quello che video-regista scrive in registro e pubblicato.json e Den legge. Dà gli errori, vuoto = valida */
export function erroriUscita(u) {
  const e = [];
  if (u?.versione !== VERSIONE_CONTRATTO) e.push('versione');
  if (!eVideo(u?.video_id)) e.push('video_id');
  if (u?.produzione_id != null && !eProduzione(u.produzione_id)) e.push('produzione_id');
  if (!/^(instagram(-[ABC])?|youtube|tiktok)$/.test(u?.piattaforma || '')) e.push('piattaforma');
  if (!VISIBILITA.includes(u?.visibilita)) e.push('visibilita');
  if (!Number.isFinite(Date.parse(u?.quando))) e.push('quando');
  if (u?.link != null && !/^https:\/\//.test(u.link)) e.push('link');
  for (const k of Object.keys(u || {})) if (!['versione', 'video_id', 'produzione_id', 'piattaforma', 'visibilita', 'quando', 'link', 'post_id'].includes(k)) e.push(`campo in più: ${k}`);
  return e;
}
/** le uscite dentro un registro-pubblicazione.json o un pubblicato.json; quelle senza video_id (vecchie) restano fuori */
export function usciteDi(registro) {
  return Object.entries(registro || {}).filter(([k, v]) => /^(instagram|youtube|tiktok)/.test(k) && v?.ok && eVideo(v.video_id)).map(([piattaforma, v]) => ({
    versione: VERSIONE_CONTRATTO, video_id: v.video_id, ...(v.produzione_id ? { produzione_id: v.produzione_id } : {}), piattaforma,
    visibilita: v.visibilita || visibilitaDi(piattaforma, v), quando: v.quando || registro.quando, ...(v.link ? { link: v.link } : {}), ...(v.id ? { post_id: String(v.id) } : {}),
  })).filter((u) => !erroriUscita(u).length);
}
