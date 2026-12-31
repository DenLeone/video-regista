// Pubblicazione dal bot Telegram (tasto 📤 Pubblica → workflow "pubblica"): Instagram come
// reel di prova e YouTube Shorts, poi il video passa in 03 · Da pubblicare e il bot riceve i link.
//
// DATI (JSON dal bot): { nonce, nome, file, fileId, didascalia, titolo, descrizioneYt, copertina, copertinaId, ig, yt, tt, prova, squadra }
// tt: TikTok come BOZZA nella casella dell'app (Upload API, permesso video.upload; chiave dal bot su /tt-token).
//   L'API delle bozze non accetta testo né copertina: li mette Denis nell'app (la Squadra glieli manda pronti).
// ttModo (dal bot, 29/12): 'diretto' = video normale pubblicato subito con Buffer | 'prodotto' = idem, e il prodotto
//   si collega poi nell'app TikTok (nessuna etichetta da qui, Denis 29/12) | assente = bozza (scripts/tiktok-buffer.mjs)
// descrizioneYt: descrizione per YouTube (se manca si usa la didascalia)
// sfida: 'A' | 'B' | 'C' = una delle aperture della 🥊 sfida dei ganci (solo Instagram, reel di prova): il video resta in 02 e nel registro
//   ha una voce sua («instagram-B»), così le tre non si cancellano a vicenda
// squadra: avviato dal 📤 Pubblicatore di Den Squadra: l'esito si scrive anche su Drive in
//   02 · Fatti/<nome>/_squadra/pubblicato.json (la Squadra lo legge da lì; il bot Regista lo ignora: nonce non suo)
// copertina: ms del fotogramma di copertina; copertinaId: la copertina fatta dal regista (jpg su Drive), se c'è vince lei
//   prova (dal bot, di base 'MANUAL' dal 10/12 sera): 'MANUAL' (passa ai follower quando lo decide
//   Denis dall'app) | 'SS_PERFORMANCE'
//   (Instagram lo passa da solo se va bene con i non follower) | '' (Reel normale)
// Instagram: chiave custodita (e rinnovata) dal bot, chiesta a /ig-token. Il video lo scarica
// Instagram da un link pubblico temporaneo di Drive, tolto alla fine in ogni caso.
// YouTube: YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN (secret GitHub). Con un progetto
// Google non ancora verificato da YouTube i video restano privati (li rende pubblici Denis).
// Doppi post (28/12): 02 · Fatti/<nome>/_squadra/registro-pubblicazione.json ricorda per ogni piattaforma il file (fileId), il
// contenitore di Instagram o il caricamento di TikTok già avviati, e l'esito. Lo stesso file non esce due volte sulla stessa
// piattaforma: né con due tocchi, né rilanciando il giro, né se il giro muore a metà. pubblicato.json resta l'esito per la Squadra.

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { DIR_FATTI, DIR_PUBBLICARE } from './cartelle.mjs';
import { eProduzione, eVideo, videoDaFile, videoId, visibilitaDi } from './produzione.mjs';
import { ORE_CONTENITORE, conRiprove, dorme as attesa, linkDelPost, pubblicaContenitore, statoContenitore } from './ig-pubblica.mjs';
import { perLog } from './log-pubblico.mjs';
import { attendiPost, pubblicaDiretto, ritrovaPost } from './tiktok-buffer.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const WORK = path.join(ROOT, 'work');
const REMOTE = process.env.RCLONE_REMOTE || 'gdrive';
const OUT_DIR = DIR_FATTI;
const PUB_DIR = DIR_PUBBLICARE;
// chiave del login con Instagram (IGAA…) → graph.instagram.com; chiave di sistema del login unificato
// di Meta (EAA…, app nuove dal 2026) → graph.facebook.com, con l'account per id (IG_USER_ID dal bot)
let IG_FB = false;
export const IG = () => `${process.env.IG_BASE || (IG_FB ? 'https://graph.facebook.com' : 'https://graph.instagram.com')}/${process.env.IG_API_VERSION || 'v24.0'}`;
export const usaChiave = (token) => { IG_FB = /^EA/.test(token); };
const DRIVE = () => process.env.DRIVE_BASE || 'https://www.googleapis.com';
const YT_UPLOAD = () => process.env.YT_UPLOAD_BASE || 'https://www.googleapis.com';
const OAUTH = () => process.env.OAUTH_URL || 'https://oauth2.googleapis.com/token';

// reel di prova solo con una strategia valida scelta apposta (opt-in); tutto il resto = Reel normale (10/12)
export const provaIg = (p) => (p === 'MANUAL' || p === 'SS_PERFORMANCE' ? p : '');
const log = (...a) => console.log('[pubblica]', ...a);
// nessuna richiesta resta appesa: senza un limite il giro moriva col job, e il bot non lo sapeva
const rete = (url, opz = {}, ms = 60_000) => fetch(url, { ...opz, signal: AbortSignal.timeout(ms) });
const rclone = (...args) => String(execFileSync('rclone', args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }));
const remote = (...parti) => `${REMOTE}:${parti.join('/')}`;

export async function json(r, cosa) {
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = null; }
  if (!r.ok) throw new Error(`${cosa}: ${r.status} ${j?.error?.message || j?.error?.error_user_msg || t.slice(0, 300)}`);
  return j;
}

// ---------- registro: cosa è già partito o uscito, per file e per piattaforma ----------
// casa: la cartella di servizio di un video scelto fuori da 02 (scripts/pubblica-scelta.mjs, 29/12); senza, quella del montaggio
const casaDi = (d) => (/^00 · Preparazione\/_pubblica\/[\w-]+$/.test(d.casa || '') ? d.casa : `${OUT_DIR}/${d.nome}`);
const fileRegistro = (d) => remote(casaDi(d), '_squadra', 'registro-pubblicazione.json');
function leggiRegistro(d) {
  try { return JSON.parse(rclone('cat', fileRegistro(d))) || {}; } catch (e) {
    if (e instanceof SyntaxError || e.status === 3 || e.status === 4) return {}; // 3 e 4 = non c'è ancora
    throw new Error('il registro delle pubblicazioni su Drive non si legge: mi fermo, per non rischiare un doppione. Riprova tra poco');
  }
}
// 🧾 gli ID del video (scripts/produzione.mjs): quelli già nel registro, quelli del bot, quelli della consegna; se no dal file di Drive.
// Non trovarli non ferma mai una pubblicazione
async function identita(d, registro) {
  const gia = Object.values(registro).find((v) => v?.fileId === d.fileId && eVideo(v.video_id));
  if (gia) return idDi(gia);
  if (eVideo(d.video_id)) return idDi(d);
  try {
    const n = /GANCIO (\d+)/.exec(d.file)?.[1];
    const c = JSON.parse(rclone('cat', remote(casaDi(d), n ? `consegna - GANCIO ${n}.json` : 'consegna.json')));
    if (c.finale?.fileId === d.fileId && eVideo(c.video_id)) return idDi(c);
    if (/^[BC]$/.test(d.sfida || '') && eProduzione(c.produzione_id)) return { video_id: await videoId(c.produzione_id, `sfida-${d.sfida}`), produzione_id: c.produzione_id };
  } catch { /* montato prima del contratto, o non dal Regista */ }
  return { video_id: await videoDaFile(d.fileId) };
}
const idDi = (x) => ({ video_id: x.video_id, ...(eProduzione(x.produzione_id) ? { produzione_id: x.produzione_id } : {}) });
const conId = (d, chi, voce) => ({ ...d.id, ...voce, ...(voce.ok ? { visibilita: visibilitaDi(chi, voce) } : {}) });
function segna(d, registro, chi, voce) {
  registro[chi] = { fileId: d.fileId, quando: new Date().toISOString(), ...conId(d, chi, voce) };
  execFileSync('rclone', ['rcat', fileRegistro(d)], { input: JSON.stringify(registro, null, 1), stdio: 'pipe' });
}
// a cosa fatta: se Drive non risponde il post è comunque fuori, l'esito non diventa un errore
function segnaFatto(d, registro, chi, esito) {
  try { segna(d, registro, chi, esito); } catch (e) { log('registro non aggiornato:', perLog(e)); }
  return esito;
}
const recente = (v, ore) => Date.now() - Date.parse(v?.quando) < ore * 3_600_000;

// accesso a Drive con lo stesso account di rclone: rclone rinnova il token a ogni comando
// e lo riscrive nella configurazione, da cui lo si legge
function tokenDrive() {
  const conf = JSON.parse(rclone('config', 'dump'))[REMOTE];
  return JSON.parse(conf.token).access_token;
}

export async function linkPubblico(fileId, attiva) {
  const h = { authorization: `Bearer ${tokenDrive()}`, 'content-type': 'application/json' };
  const base = `${DRIVE()}/drive/v3/files/${fileId}/permissions`;
  if (attiva) await conRiprove(`${base}?supportsAllDrives=true`, { method: 'POST', headers: h, body: JSON.stringify({ role: 'reader', type: 'anyone' }) }, 'link Drive');
  else {
    // Drive a volte rifiuta per troppe richieste (403 rateLimitExceeded, 11/11): si riprova con attese
    // crescenti, perché il file non deve restare aperto a chiunque abbia il link
    for (let i = 0; i < 6; i++) {
      const r = await rete(`${base}/anyoneWithLink?supportsAllDrives=true`, { method: 'DELETE', headers: { ...h, authorization: `Bearer ${tokenDrive()}` } }).catch(() => ({ status: 'rete' }));
      if (r.ok || r.status === 404) return;
      log(`link pubblico non tolto (${r.status}), riprovo`);
      await attesa(5000 * 2 ** i);
    }
    throw new Error('link pubblico di Drive non tolto: toglilo a mano dal file');
  }
}

export async function chiaveInstagram() {
  if (!process.env.NOTIFY_URL) throw new Error('manca NOTIFY_URL');
  const j = await conRiprove(process.env.NOTIFY_URL.replace(/\/notify$/, '/ig-token'), { headers: { 'x-regista-token': process.env.NOTIFY_TOKEN || '' } }, 'chiave Instagram dal bot');
  if (!j.token) throw new Error('Instagram non collegato: manca la chiave (IG_TOKEN)');
  return j;
}

// id dell'account Instagram e nome: dalla chiave stessa, o (chiave di Facebook) da IG_USER_ID o dalla pagina collegata
export async function accountIg(token, utente) {
  const t = encodeURIComponent(token);
  if (!IG_FB) {
    const me = await conRiprove(`${IG()}/me?fields=user_id,username&access_token=${t}`, {}, 'account Instagram');
    return { io: me.user_id || me.id, username: me.username };
  }
  // l'id messo a mano, se la chiave lo vede; se no lo si cerca tra le pagine Facebook della chiave
  let io = utente && (await rete(`${IG()}/${utente}?fields=username&access_token=${t}`)).ok ? utente : null;
  if (!io) {
    const p = await conRiprove(`${IG()}/me/accounts?fields=instagram_business_account&access_token=${t}`, {}, 'pagine Facebook');
    io = (p.data || []).map((x) => x.instagram_business_account?.id).find(Boolean);
    if (!io) throw new Error(`Instagram: la chiave di Facebook non vede ${utente ? `l'account ${utente}` : 'nessun account Instagram'} (serve un Instagram collegato a una tua pagina Facebook)`);
  }
  const me = await conRiprove(`${IG()}/${io}?fields=username&access_token=${t}`, {}, 'account Instagram').catch(() => ({}));
  return { io, username: me.username };
}

// link di scaricamento diretto: drive.google.com/uc oltre i ~100 MB risponde con la pagina «impossibile
// cercare virus» e Instagram rifiuta il video (12/11, Anker 105 MB: errore 2207082); con confirm=t no
export const linkDrive = (id) => `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`;

async function instagram(d, registro, avvisi) {
  // uscito come video o come prova della sfida è lo stesso: un file va su Instagram una volta sola
  const chi = /^[ABC]$/.test(d.sfida || '') ? `instagram-${d.sfida}` : 'instagram';
  const mie = Object.entries(registro).filter(([k, v]) => k.startsWith('instagram') && v?.fileId === d.fileId).map(([, v]) => v);
  const gia = mie.find((v) => v.ok) || mie.find((v) => v.contenitore) || null;
  if (gia?.ok) { log('Instagram: questo video è già uscito, non lo ripeto'); return { ok: true, id: gia.id, link: gia.link, prova: gia.prova, gia: true }; }
  const chiave = await chiaveInstagram();
  const token = chiave.token;
  IG_FB = /^EA/.test(token);
  const me = await accountIg(token, chiave.utente);
  const io = me.io, base = IG(), prova = Boolean(provaIg(d.prova));
  const fatto = async (id, da, inProva) => segnaFatto(d, registro, chi, { ok: true, ...(id ? { id } : {}), link: await linkDelPost({ base, io, token, id, didascalia: d.didascalia, da }) || `https://www.instagram.com/${me.username || ''}`, prova: inProva });
  // un giro di prima si è fermato proprio mentre pubblicava: il suo contenitore dice se il post è uscito
  if (gia?.contenitore && recente(gia, ORE_CONTENITORE)) {
    const s = await statoContenitore(gia.contenitore, { base, token }).catch((e) => { throw new Error(`c'è una pubblicazione iniziata prima e non riesco a sapere se è uscita (${e.message}): guarda su Instagram e riprova tra poco`); });
    if (s.status_code === 'PUBLISHED') { log('Instagram: era già uscito nel giro di prima, non lo ripeto'); return fatto('', Date.parse(gia.quando), Boolean(gia.prova)); }
  }
  let conCopertina = false;
  try {
    await linkPubblico(d.fileId, true);
    // la copertina su Drive va resa pubblica come il video, per il tempo della pubblicazione
    conCopertina = Boolean(d.copertinaId) && await linkPubblico(d.copertinaId, true).then(() => true, (e) => { log(`copertina non usata: ${perLog(e)}`); return false; });
    const campi = new URLSearchParams({
      media_type: 'REELS', video_url: linkDrive(d.fileId), caption: d.didascalia || '',
      ...(conCopertina ? { cover_url: linkDrive(d.copertinaId) } : { thumb_offset: String(Math.max(0, Math.round(d.copertina || 0))) }),
      access_token: token,
      ...(prova ? { trial_params: JSON.stringify({ graduation_strategy: provaIg(d.prova) }) } : { share_to_feed: 'true' }),
    });
    const contenitore = await conRiprove(`${base}/${io}/media`, { method: 'POST', body: campi }, 'caricamento Instagram');
    log('Instagram: elaborazione…');
    // Instagram scarica ed elabora il video: di solito 30 s – 2 min
    for (let i = 0; ; i++) {
      await attesa(i ? 10000 : 15000);
      const s = await statoContenitore(contenitore.id, { base, token });
      if (s.status_code === 'FINISHED') break;
      if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram ha rifiutato il video: ${s.status || s.status_code}`);
      if (i > 60) throw new Error('Instagram non ha finito di elaborare il video in 10 minuti');
    }
    const da = Date.now();
    segna(d, registro, chi, { contenitore: contenitore.id, prova }); // prima di pubblicare: se il giro muore qui, il prossimo lo sa
    const media = await pubblicaContenitore({ base, io, token, contenitore: contenitore.id, log });
    log(`Instagram: pubblicato${prova ? ` come reel di prova (${provaIg(d.prova)})` : ' come Reel normale'}`);
    return await fatto(media.id, da, prova);
  } finally {
    await Promise.all([linkPubblico(d.fileId, false), conCopertina ? linkPubblico(d.copertinaId, false) : null].map((p) => Promise.resolve(p).catch((e) => { log(perLog(e)); avvisi.push('il link pubblico del video o della copertina su Drive è rimasto aperto: toglilo a mano (Condividi → Con limitazioni)'); })));
  }
}

// YouTube non accetta < e > nel titolo e nella descrizione
const pulisciYt = (t, max) => String(t || '').replace(/[<>]/g, '').trim().slice(0, max);

// durata dell'mp4 dall'atomo mvhd (sul runner non c'è ffprobe): oltre 3 minuti (un discorso) YouTube
// non ne fa uno Short, quindi niente #shorts e link al video normale
export function durataMp4(b) {
  const cerca = (da, a, tipo) => {
    for (let i = da; i + 8 <= a;) {
      let dim = b.readUInt32BE(i), testa = 8;
      if (dim === 1) { dim = Number(b.readBigUInt64BE(i + 8)); testa = 16; } else if (dim === 0) dim = a - i;
      if (dim < testa) return null;
      if (b.toString('latin1', i + 4, i + 8) === tipo) return { da: i + testa, a: Math.min(a, i + dim) };
      i += dim;
    }
    return null;
  };
  try {
    const moov = cerca(0, b.length, 'moov');
    const mvhd = moov && cerca(moov.da, moov.a, 'mvhd');
    if (!mvhd) return 0;
    const v1 = b[mvhd.da] === 1;
    const scala = b.readUInt32BE(mvhd.da + (v1 ? 20 : 12));
    const durata = v1 ? Number(b.readBigUInt64BE(mvhd.da + 24)) : b.readUInt32BE(mvhd.da + 16);
    return scala ? durata / scala : 0;
  } catch { return 0; }
}

// Il file in un caricamento «resumable»: se la rete cade si chiede a YouTube che cosa ha ricevuto e si riparte da lì.
// Mai un secondo caricamento da capo: se il primo era arrivato, i video sarebbero due.
async function caricaYoutube(dove, dati) {
  const n = dati.length, tipo = { 'content-type': 'video/mp4' };
  let da = 0;
  for (let i = 0; ; i++) {
    let r = await rete(dove, { method: 'PUT', headers: { ...tipo, ...(da ? { 'content-range': `bytes ${da}-${n - 1}/${n}` } : {}) }, body: da ? dati.subarray(da) : dati }, 10 * 60_000).catch(() => null);
    if (r?.ok || (r && r.status < 500 && r.status !== 308 && r.status !== 429)) return json(r, 'caricamento YouTube');
    if (i >= 3) throw new Error(`caricamento YouTube interrotto (${r?.status || 'rete'}): guarda su YouTube Studio prima di riprovare`);
    log(`YouTube: caricamento interrotto (${r?.status || 'rete'}), riprendo`);
    await attesa(10_000 * (i + 1));
    r = await rete(dove, { method: 'PUT', headers: { 'content-range': `bytes */${n}` } }).catch(() => null);
    if (r?.ok) return json(r, 'caricamento YouTube'); // era arrivato tutto
    if (r?.status === 308) da = Number(/-(\d+)$/.exec(r.headers.get('range') || '')?.[1] ?? -1) + 1;
  }
}

async function youtube(d, scarica, registro) {
  const { YT_CLIENT_ID: id, YT_CLIENT_SECRET: segreto, YT_REFRESH_TOKEN: rinnovo } = process.env;
  if (!id || !segreto || !rinnovo) return { ok: false, saltato: true, errore: 'YouTube non ancora collegato' };
  const gia = registro.youtube;
  if (gia?.ok && gia.fileId === d.fileId) { log('YouTube: questo video è già caricato, non lo ripeto'); return { ok: true, link: gia.link, privato: gia.privato, gia: true }; }
  const dati = fs.readFileSync(scarica());
  const t = await conRiprove(OAUTH(), { method: 'POST', body: new URLSearchParams({ client_id: id, client_secret: segreto, refresh_token: rinnovo, grant_type: 'refresh_token' }) }, 'accesso YouTube');
  const durata = durataMp4(dati);
  const short = !durata || durata <= 180;
  if (!short) log(`YouTube: ${Math.round(durata)} s, oltre i 3 minuti degli Shorts: video normale`);
  const base = d.descrizioneYt || d.didascalia || '';
  const descrizione = !short || /#shorts/i.test(base) ? base : `${base}\n\n#shorts`;
  const avvio = await rete(`${YT_UPLOAD()}/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status`, {
    method: 'POST',
    headers: { authorization: `Bearer ${t.access_token}`, 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-length': String(dati.length), 'x-upload-content-type': 'video/mp4' },
    body: JSON.stringify({
      snippet: { title: pulisciYt(d.titolo || d.nome, 100), description: pulisciYt(descrizione, 4900), categoryId: '22', defaultLanguage: 'it', defaultAudioLanguage: 'it' },
      status: { privacyStatus: 'public', selfDeclaredMadeForKids: false },
    }),
  });
  if (!avvio.ok) await json(avvio, 'avvio caricamento YouTube');
  const dove = avvio.headers.get('location');
  if (!dove) throw new Error('YouTube non ha dato l\'indirizzo di caricamento');
  const v = await caricaYoutube(dove, dati);
  log(`YouTube: caricato (${v.status?.privacyStatus})`);
  return segnaFatto(d, registro, 'youtube', { ok: true, link: short ? `https://youtube.com/shorts/${v.id}` : `https://youtu.be/${v.id}`, privato: v.status?.privacyStatus !== 'public' });
}

// ---------- TikTok: bozza nella casella dell'app, file originale (nessuna ricompressione) ----------
const TT = () => process.env.TT_BASE || 'https://open.tiktokapis.com';
// pezzi da 10 MB (TikTok: 5–64 MB, l'ultimo prende il resto fino a 128 MB); sotto i 64 MB un pezzo solo
export function pezziTikTok(dim) {
  if (dim <= 64 * 1024 * 1024) return { chunk: dim, totale: 1 };
  const chunk = 10 * 1024 * 1024;
  return { chunk, totale: Math.floor(dim / chunk) };
}
export async function tiktok(d, scarica, registro = {}) {
  if (!process.env.NOTIFY_URL) throw new Error('manca NOTIFY_URL');
  const gia = registro.tiktok?.fileId === d.fileId ? registro.tiktok : null;
  if (gia?.ok) { log('TikTok: questo video c\'è già, non lo ripeto'); return { ok: true, gia: true, ...(gia.diretto ? { diretto: true, prodotto: gia.prodotto, link: gia.link } : { bozza: true }) }; }
  const c = await conRiprove(process.env.NOTIFY_URL.replace(/\/notify$/, '/tt-token'), { headers: { 'x-regista-token': process.env.NOTIFY_TOKEN || '' } }, 'chiave TikTok dal bot');
  const diretto = d.ttModo === 'diretto' || d.ttModo === 'prodotto', fatto = (v) => segnaFatto(d, registro, 'tiktok', v);
  if ((diretto || gia?.diretto) && !c.buffer) throw new Error('per pubblicare davvero su TikTok manca la chiave di Buffer (BUFFER_API_KEY su Cloudflare)');
  // un post diretto di un giro di prima, di cui si è persa la fine: se è uscito o sta uscendo non se ne fa un altro, nemmeno come bozza
  if (gia?.diretto) {
    const p = await ritrovaPost(c.buffer, gia, d.didascalia);
    if (p && p.status !== 'error') { log('TikTok: c\'è già un post di questo video, aspetto quello'); return attendiPost(c.buffer, { ...gia, postId: p.id }, fatto, log); }
  }
  const h = { authorization: `Bearer ${c.token}`, 'content-type': 'application/json; charset=UTF-8' };
  const stato = (id) => conRiprove(`${TT()}/v2/post/publish/status/fetch/`, { method: 'POST', headers: h, body: JSON.stringify({ publish_id: id }) }, 'stato TikTok', { pause: [] });
  // un caricamento di prima che TikTok sta ancora elaborando: si aspetta quello, un altro farebbe due bozze
  if (gia?.publishId && c.token && recente(gia, 24)) {
    const st = (await stato(gia.publishId).catch(() => null))?.data?.status;
    if (st && st !== 'FAILED') { log('TikTok: c\'è già un caricamento di questo video, aspetto quello'); return attendiBozza(d, registro, gia.publishId, stato); }
  }
  if (diretto) {
    const dati = fs.readFileSync(scarica());
    return pubblicaDiretto({ d, chiave: c.buffer, dati, durata: durataMp4(dati), segna: (v) => segna(d, registro, 'tiktok', v), segnaFatto: fatto, log });
  }
  if (!c.token) return { ok: false, saltato: true, errore: c.motivo || 'TikTok non collegato' };
  const dati = fs.readFileSync(scarica());
  const { chunk, totale } = pezziTikTok(dati.length);
  const init = await json(await rete(`${TT()}/v2/post/publish/inbox/video/init/`, {
    method: 'POST', headers: h,
    body: JSON.stringify({ source_info: { source: 'FILE_UPLOAD', video_size: dati.length, chunk_size: chunk, total_chunk_count: totale } }),
  }), 'avvio caricamento TikTok');
  if (init.error?.code && init.error.code !== 'ok') throw new Error(`TikTok: ${init.error.message || init.error.code}`);
  const { publish_id: id, upload_url: dove } = init.data || {};
  if (!id || !dove) throw new Error('TikTok non ha dato l\'indirizzo di caricamento');
  for (let i = 0; i < totale; i++) {
    const da = i * chunk, a = i === totale - 1 ? dati.length : da + chunk;
    // TikTok a volte risponde 500 su un pezzo (12/11): si riprova lo stesso pezzo fino a 3 volte, anche se cade la rete
    let r;
    for (const pausa of [0, 5000, 15000]) {
      if (pausa) { log(`TikTok: pezzo ${i + 1} rifiutato (${r.status}), riprovo tra ${pausa / 1000} s`); await attesa(pausa); }
      r = await rete(dove, { method: 'PUT', headers: { 'content-type': 'video/mp4', 'content-length': String(a - da), 'content-range': `bytes ${da}-${a - 1}/${dati.length}` }, body: dati.subarray(da, a) }, 5 * 60_000)
        .catch(() => new Response('rete', { status: 599 }));
      if (r.ok || r.status < 500) break;
    }
    if (!r.ok) throw new Error(`caricamento TikTok, pezzo ${i + 1}/${totale}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  }
  segnaFatto(d, registro, 'tiktok', { publishId: id });
  log(`TikTok: caricato (${(dati.length / 1e6).toFixed(0)} MB, ${totale} pezzi), attendo la bozza…`);
  return attendiBozza(d, registro, id, stato);
}

async function attendiBozza(d, registro, id, stato) {
  // TikTok a volte elabora un video grande per più di 7 minuti (13/11, 116 MB): si aspetta fino a 15, si scrive
  // nel log ogni cambio di stato e, se sta ancora elaborando, non è un errore: la bozza di solito arriva dopo
  let ultimo = '';
  for (let i = 0; i < 90; i++) {
    await attesa(i ? 10000 : 5000);
    let s;
    try { s = await stato(id); }
    catch (e) { log(`TikTok: stato non letto (${perLog(e).slice(0, 80)}), riprovo`); continue; }
    const st = s.data?.status || s.error?.code || '?';
    if (st !== ultimo) { log(`TikTok: stato ${st}${s.data?.uploaded_bytes ? ` (${(s.data.uploaded_bytes / 1e6).toFixed(0)} MB ricevuti)` : ''} dopo ${Math.round(i * 10)} s`); ultimo = st; }
    if (st === 'SEND_TO_USER_INBOX' || st === 'PUBLISH_COMPLETE') { log(`TikTok: bozza pronta (${st})`); return segnaFatto(d, registro, 'tiktok', { ok: true, bozza: true }); }
    if (st === 'FAILED') throw new Error(`TikTok ha rifiutato il video: ${s.data?.fail_reason || 'motivo non indicato'}`);
  }
  return { ok: false, inAttesa: true, stato: ultimo, errore: `TikTok sta ancora elaborando il video dopo 15 minuti (stato ${ultimo}): la bozza di solito arriva lo stesso nella posta di TikTok. Se tra un'ora non c'è, ritenta solo TikTok.` };
}

async function avvisaBot(esito) {
  fs.mkdirSync(WORK, { recursive: true });
  fs.writeFileSync(path.join(WORK, 'pubblicato.json'), JSON.stringify(esito));
  if (!process.env.NOTIFY_URL) return;
  // se il bot non risponde l'esito resta in work/pubblicato.json e lo manda lo step «Avvisa il bot» del workflow
  for (const pausa of [0, 3000, 10000]) {
    if (pausa) await attesa(pausa);
    const r = await rete(process.env.NOTIFY_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-regista-token': process.env.NOTIFY_TOKEN || '' }, body: JSON.stringify(esito) }, 30_000).catch(() => null);
    log(`bot: ${r?.status || 'non risponde'}`);
    if (r?.ok) { fs.writeFileSync(path.join(WORK, 'avvisato'), ''); return; }
  }
  process.exitCode = 1;
}

// i dati del bot dal file dell'evento: dall'env finirebbero nell'intestazione del passo, nel log pubblico
export function leggiDati(env = process.env) {
  try { return JSON.parse(env.DATI || JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).inputs.dati); } catch { return {}; } // vuoto = «dati incompleti dal bot»
}

async function main() {
  const d = leggiDati();
  const esito = { tipo: 'pubblicato', nonce: d.nonce, nome: d.nome, run_url: process.env.RUN_URL || '' };
  const errore = (e) => ({ ok: false, errore: String(e.message || e).slice(0, 300) });
  const avvisi = []; // cose da dire a Denis anche se il post è uscito
  try {
    if (!d.fileId || !d.file || !d.nome) throw new Error('dati incompleti dal bot');
    // percorso: il video è già altrove (es. 03 · Da pubblicare, quando si ritenta una piattaforma)
    const sorgente = d.percorso ? `${REMOTE}:${d.percorso}` : remote(OUT_DIR, d.nome, d.file);
    rclone('lsjson', sorgente); // il video c'è ancora? (e rinnova l'accesso a Drive)
    const registro = leggiRegistro(d);
    d.id = await identita(d, registro);
    if (d.ig) {
      try { esito.instagram = await instagram(d, registro, avvisi); } catch (e) { log('Instagram:', perLog(e)); esito.instagram = errore(e); }
    }
    // il file originale serve a YouTube e a TikTok: si scarica una volta sola
    let video = null;
    const scarica = () => {
      if (!video) { fs.mkdirSync(WORK, { recursive: true }); video = path.join(WORK, 'pubblica.mp4'); rclone('copyto', sorgente, video); }
      return video;
    };
    if (d.yt) {
      try { esito.youtube = await youtube(d, scarica, registro); } catch (e) { log('YouTube:', perLog(e)); esito.youtube = errore(e); }
    }
    if (d.tt) {
      try { esito.tiktok = await tiktok(d, scarica, registro); } catch (e) { log('TikTok:', perLog(e)); esito.tiktok = errore(e); }
    }
    // il video passa in 03 · Da pubblicare solo quando TUTTE le piattaforme chieste sono andate (o saltate):
    // se una fallisce resta in 02, così si può ritentare (12/11: Anker, Instagram e TikTok falliti)
    const chieste = [d.ig && esito.instagram, d.yt && esito.youtube, d.tt && esito.tiktok].filter(Boolean);
    // si sposta solo da 02: un video scelto in 03, in 05 (archivio) o in 29 (Ultra) resta dov'è
    const resta = Boolean(d.sfida) || Boolean(d.percorso) && !d.percorso.startsWith(`${OUT_DIR}/`);
    if (!resta && chieste.some((x) => x.ok) && chieste.every((x) => x.ok || x.saltato)) {
      try { rclone('moveto', sorgente, remote(PUB_DIR, d.file)); esito.spostato = true; } catch (e) { log('video non spostato in 99', perLog(e)); }
    }
  } catch (e) {
    esito.errore = String(e.message || e).slice(0, 300);
  }
  for (const chi of ['instagram', 'youtube', 'tiktok']) if (esito[chi]?.ok) esito[chi] = conId(d, chi, esito[chi]);
  if (avvisi.length && !d.squadra) esito.errore = [esito.errore, ...avvisi].filter(Boolean).join(' · '); // la Squadra toglie il link da sola
  // anche dal bot Regista (17/11): l'📊 Analista della squadra abbina i numeri ai montaggi dai link qui dentro
  if (!d.sfida && (d.squadra || chiesteOk(esito))) {
    try { execFileSync('rclone', ['rcat', remote(casaDi(d), '_squadra', 'pubblicato.json')], { input: JSON.stringify({ ...esito, quando: new Date().toISOString() }), stdio: 'pipe' }); } catch (e) { log('esito per la Squadra non scritto', perLog(e)); }
  }
  await avvisaBot(esito);
  // TikTok ancora in elaborazione (29/12: 8 giri rossi su 10 erano questo) è un'attesa, non un errore: il bot la mostra con ⏳
  if (esito.errore || [esito.instagram, esito.youtube, esito.tiktok].some((x) => x && !x.ok && !x.saltato && !x.inAttesa)) process.exitCode = 1;
}

const chiesteOk = (e) => [e.instagram, e.youtube, e.tiktok].some((x) => x?.ok);

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(ROOT, 'scripts', 'pubblica.mjs')) main();
export { main };
