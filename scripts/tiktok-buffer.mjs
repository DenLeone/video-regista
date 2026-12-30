// TikTok pubblicato davvero, non come bozza (29/12). La nostra app TikTok da sola non può: finché TikTok non la approva i post diretti restano
// privati, e le app fatte per un solo account non le approva (developers.tiktok.com, «Content Sharing Guidelines»). Buffer ha un'app già approvata
// e un'API anche nel piano gratuito. La chiave (BUFFER_API_KEY) sta sul bot, come quella di Instagram.
// Il prodotto di TikTok Shop non passa da nessuna API aperta a un creator singolo: si collega dopo, nell'app TikTok, entro 30 giorni.
// Mai due post: il file caricato (`assetId`) si segna PRIMA di pubblicare; se la risposta si perde, il post si ritrova da lì.
import { conRiprove, dorme, risposta } from './ig-pubblica.mjs';
import { perLog } from './log-pubblico.mjs';

const API = () => process.env.BUFFER_BASE || 'https://api.buffer.com';
const CARICA = () => process.env.BUFFER_UPLOAD_BASE || 'https://uploads.buffer.com';
const PEZZO = 48 * 1024 * 1024; // Buffer accetta al massimo 100 MB a richiesta
const MAX_SECONDI = 600; // oltre, Buffer non pubblica da solo: manda un promemoria sul telefono
const POST = 'id status text createdAt schedulingType externalLink error { message } assets { id }';

const b64 = (t) => Buffer.from(String(t)).toString('base64');
const pulito = (t) => String(t || '').replace(/\s+/g, ' ').trim();

/** Una domanda a Buffer. Gli errori di GraphQL arrivano con HTTP 200. `pause: []` = mai ripetuta (chi crea un post). */
async function chiedi(chiave, query, variables, pause) {
  const j = await conRiprove(API(), { method: 'POST', headers: { authorization: `Bearer ${chiave}`, 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) }, 'Buffer', pause ? { pause } : {});
  const e = j.errors?.[0];
  if (e) throw Object.assign(new Error(e.extensions?.code === 'UNAUTHORIZED' ? 'Buffer non accetta la chiave: rifalla su Buffer (Settings → API) e rimettila su Cloudflare (BUFFER_API_KEY)' : `Buffer: ${e.message || e.extensions?.code}`), { codice: e.extensions?.code });
  return j.data;
}

/** L'unico account TikTok collegato a Buffer. Con due non si sceglie a caso. */
async function canaleTikTok(chiave) {
  const { account } = await chiedi(chiave, 'query { account { organizations { id } } }');
  const trovati = [];
  for (const o of account?.organizations || []) {
    const { channels } = await chiedi(chiave, 'query($o: OrganizationId!) { channels(input: { organizationId: $o }) { id service isDisconnected isLocked } }', { o: o.id });
    trovati.push(...(channels || []).filter((c) => c.service === 'tiktok').map((c) => ({ ...c, org: o.id })));
  }
  if (!trovati.length) throw new Error('su Buffer non c\'è nessun account TikTok: collegalo da Buffer → Channels');
  if (trovati.length > 1) throw new Error('su Buffer ci sono più account TikTok: lasciane collegato uno solo');
  if (trovati[0].isDisconnected || trovati[0].isLocked) throw new Error('su Buffer l\'account TikTok va ricollegato: Buffer → Channels');
  return trovati[0];
}

/** Il file a Buffer, a pezzi (protocollo tus). Se un pezzo cade si chiede a che punto era e si riparte da lì. → id del file */
async function carica(chiave, org, dati, log) {
  const testate = { authorization: `Bearer ${chiave}`, 'tus-resumable': '1.0.0' };
  const invia = (url, opz) => fetch(url, { ...opz, headers: { ...testate, ...opz.headers }, signal: AbortSignal.timeout(5 * 60_000) }).catch(() => new Response('rete', { status: 599 }));
  const apri = await invia(`${CARICA()}/uploads`, { method: 'POST', headers: { 'upload-length': String(dati.length), 'upload-metadata': `filename ${b64('video.mp4')},organizationId ${b64(org)}` } });
  if (apri.status === 403) throw new Error('la chiave di Buffer non può caricare video: rifalla con tutti i permessi (serve assets:write)');
  if (!apri.ok) await risposta(apri, 'avvio caricamento Buffer');
  const dove = apri.headers.get('location');
  if (!dove) throw new Error('Buffer non ha dato l\'indirizzo di caricamento');
  const url = new URL(dove, `${CARICA()}/uploads`);
  if (url.origin !== new URL(CARICA()).origin) throw new Error('Buffer ha dato un indirizzo di caricamento non suo'); // la chiave va solo a Buffer
  for (let da = 0, cadute = 0; ;) {
    const a = Math.min(da + PEZZO, dati.length);
    const r = await invia(url, { method: 'PATCH', headers: { 'content-type': 'application/offset+octet-stream', 'upload-offset': String(da) }, body: dati.subarray(da, a) });
    if (r.ok && a === dati.length) {
      const f = await risposta(r, 'caricamento Buffer');
      if (!f.id) throw new Error('caricamento Buffer: risposta senza id');
      return f.id;
    }
    if (r.ok) { da = a; continue; }
    if (r.status < 500 && r.status !== 409 && r.status !== 429) await risposta(r, 'caricamento Buffer');
    if (++cadute > 3) throw new Error(`caricamento Buffer interrotto (${r.status}): niente è uscito, riprova tra poco`);
    log(`TikTok: caricamento interrotto (${r.status}), riprendo`);
    await dorme(10_000 * cadute);
    const punto = Number((await invia(url, { method: 'HEAD' })).headers.get('upload-offset') ?? NaN);
    if (punto === dati.length) throw new Error('caricamento Buffer arrivato ma senza risposta: niente è uscito, riprova');
    if (Number.isFinite(punto)) da = punto;
  }
}

/** Il post già creato da un giro di prima, o null. Con `postId` si legge quello, se no si cerca lo stesso file tra i post nati da allora. */
export async function ritrovaPost(chiave, voce, didascalia) {
  if (voce.postId) return (await chiedi(chiave, `query($i: PostInput!) { post(input: $i) { ${POST} } }`, { i: { id: voce.postId } }).catch((e) => { if (e.codice === 'NOT_FOUND') return { post: null }; throw e; })).post; // NOT_FOUND = tolto a mano da Buffer
  const { posts } = await chiedi(chiave, `query($i: PostsInput!) { posts(input: $i) { edges { node { ${POST} } } } }`,
    { i: { organizationId: voce.org, sort: [{ field: 'createdAt', direction: 'desc' }], filter: { channelIds: [voce.canale] } } });
  const da = Date.parse(voce.quando) - 60_000;
  return (posts?.edges || []).map((e) => e.node).find((p) => Date.parse(p.createdAt) >= da && ((p.assets || []).some((x) => x.id === voce.assetId) || pulito(p.text) === pulito(didascalia))) || null;
}

/** Quanti secondi si guardano i TikTok usciti da Buffer (30/12, piano gratuito, una lettura al giorno per 30 giorni): l'API di TikTok non lo dà. */
export async function visioneTikTok(chiave) {
  const c = await canaleTikTok(chiave);
  const { posts } = await chiedi(chiave, 'query($i: PostsInput!) { posts(first: 40, input: $i) { edges { node { text createdAt externalLink metrics { type value } } } } }',
    { i: { organizationId: c.org, sort: [{ field: 'createdAt', direction: 'desc' }], filter: { channelIds: [c.id] } } });
  return (posts?.edges || []).map(({ node: p }) => ({ testo: pulito(p.text), quando: Date.parse(p.createdAt), link: p.externalLink || '', visione: Number((p.metrics || []).find((m) => m.type === 'averageTimeWatched')?.value) || 0 })).filter((p) => p.visione > 0);
}

/** Aspetta che il post sia fuori: al massimo 15 minuti, poi è un'attesa e non un errore. */
export async function attendiPost(chiave, voce, segnaFatto, log) {
  let ultimo = '';
  for (let i = 0; i < 30; i++) {
    await dorme(i ? 30_000 : 10_000);
    let p;
    try { p = await ritrovaPost(chiave, voce); } catch (e) { log(`TikTok: stato non letto (${perLog(e).slice(0, 80)}), riprovo`); continue; }
    if (p?.status !== ultimo) { ultimo = p?.status; log(`TikTok: stato ${ultimo}`); }
    if (ultimo === 'error') throw new Error(`TikTok non ha pubblicato il video: ${p.error?.message || 'motivo non indicato'}`);
    if (ultimo !== 'sent') continue;
    // Buffer l'ha girato in promemoria: non è online, e non va detto che lo è
    if (p.schedulingType === 'notification') throw new Error('Buffer non ha pubblicato da solo: ha mandato un promemoria nella sua app sul telefono. Finisci da lì');
    log('TikTok: pubblicato');
    return segnaFatto({ ...voce, ok: true, link: p.externalLink || '' });
  }
  return { ok: false, inAttesa: true, errore: 'TikTok non ha ancora finito dopo 15 minuti: di solito il video esce lo stesso. Guarda sul tuo profilo prima di riprovare.' };
}

/** d.ttModo: 'diretto' = video normale; 'prodotto' = uguale, ma il bot ricorda di collegare il prodotto nell'app.
 *  Niente etichetta «Partnership retribuita» da qui (Denis 29/12): la mette TikTok col prodotto collegato. */
export async function pubblicaDiretto({ d, chiave, dati, durata, segna, segnaFatto, log }) {
  if (durata > MAX_SECONDI) throw new Error('il video dura più di 10 minuti: TikTok non lo accetta da fuori. Usa «solo bozza»');
  const c = await canaleTikTok(chiave);
  const assetId = await carica(chiave, c.org, dati, log);
  let voce = { diretto: true, prodotto: d.ttModo === 'prodotto', assetId, canale: c.id, org: c.org, quando: new Date().toISOString() };
  segna(voce); // prima di pubblicare: se il giro muore qui, il prossimo ritrova il post
  let post, dubbio;
  try {
    const { createPost: r } = await chiedi(chiave, 'mutation($i: CreatePostInput!) { createPost(input: $i) { __typename ... on PostActionSuccess { post { id } } ... on MutationError { message } } }', {
      i: {
        channelId: c.id, text: d.didascalia || '', schedulingType: 'automatic', mode: 'shareNow', needsApproval: false,
        assets: [{ video: { id: assetId, metadata: { thumbnailOffset: Math.max(0, Math.round(d.copertina || 0)) } } }],
        metadata: { tiktok: { isBrandedContent: false } },
      },
    }, []);
    post = r?.post;
    if (!post) dubbio = Object.assign(new Error(`Buffer: ${r?.message || 'nessuna risposta'}`), { certo: /^(InvalidInput|LimitReached|Unauthorized|NotFound)Error$/.test(r?.__typename) });
  } catch (e) { dubbio = e; }
  if (dubbio) {
    if (dubbio.certo) throw dubbio; // un no chiaro: niente è uscito
    await dorme(20_000);
    post = await ritrovaPost(chiave, voce, d.didascalia).catch(() => null);
    if (!post) throw new Error(`${dubbio.message}. Guarda sul tuo profilo TikTok prima di riprovare`);
    log('TikTok: la risposta si era persa, ma il post c\'è');
  }
  voce = { ...voce, postId: post.id };
  segnaFatto(voce);
  log(`TikTok: caricato (${(dati.length / 1e6).toFixed(0)} MB), attendo che esca…`);
  return attendiPost(chiave, voce, segnaFatto, log);
}
