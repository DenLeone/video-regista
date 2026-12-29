// 📰 Editoriale, pubblicazione (7/12): il carosello del giorno su Instagram, poi in archivio.
//   node --experimental-strip-types editoriale/pubblica-ig.mjs [pubblica|salta] [AAAA-MM-GG]
// Alle 13:30 (orario automatico; più tardi se GitHub avvia il giro in ritardo) pubblica solo se la cartella di oggi in 03 · Da pubblicare ha stato «pronto»
// e l'anteprima è arrivata su Telegram (Denis ha potuto premere «Salta»). «Pubblica ora» dal bot passa di qui.
// Carosello con le Graph API: un figlio per pagina (is_carousel_item), il contenitore CAROUSEL, media_publish.
// Le pagine animate vanno come video (video/NN.mp4), le altre come JPG; tutte rese pubbliche su Drive solo per il tempo della pubblicazione.
// 🔒 Prima di tutto qa.json: senza «verifica: verificato» non pubblica niente, né col tasto né a orario né alle 13:30 (verifica.mjs).
// Doppi post (28/12): il contenitore si segna in stato.json («in_corso») PRIMA di pubblicarlo. Se il giro muore o la risposta si perde, il giro dopo chiede
// a Instagram se quel contenitore è uscito e, se sì, chiude i conti senza ripubblicare.
// Dopo: stato.json con il link, cartella in 05 · Archivio/_Editoriale, avviso su Telegram.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { DIR_PUBBLICARE } from '../scripts/cartelle.mjs';
import { ORE_CONTENITORE, conRiprove, dorme, linkDelPost, pubblicaContenitore, statoContenitore } from '../scripts/ig-pubblica.mjs';
import { perLog } from '../scripts/log-pubblico.mjs';
import { DIR_PREPARAZIONE, oggiRoma, prefissoCartella, avvisa } from './genera.mjs';
import { inputEvento } from './accoda.mjs';
import { salvaUso } from './galleria.mjs';
import { scriviUso, usoCarosello } from './media.mjs';
import { elencoMotivi, motivoBlocco } from './verifica.mjs';

const REMOTE = process.env.RCLONE_REMOTE || 'gdrive';
const DIR_ARCHIVIO = process.env.DIR_ARCHIVIO || '05 · Archivio';
export const DIR_EDITORIALE = '_Editoriale'; // il «_» lo fa saltare a Ispettore, Archivista e Fabbrica
const log = (...a) => console.log('[editoriale]', ...a);
const rclone = (...args) => String(execFileSync('rclone', args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }));
const remote = (...parti) => `${REMOTE}:${parti.join('/')}`;

// le sottocartelle; vuoto solo se la cartella non c'è (rclone esce con 3). Un Drive che non risponde non è «nessun carosello»: ci si ferma
const sottocartelle = (dove) => { try { return JSON.parse(rclone('lsjson', dove, '--dirs-only')).map((d) => d.Name); } catch (e) { if (e.status === 3) return []; throw e; } };

// aspetta che Instagram abbia scaricato ed elaborato il contenitore
async function pronto(id, { base, token, fetch, attesa, cosa, giri = 60 }) {
  for (let i = 0; ; i++) {
    const s = await statoContenitore(id, { base, token, fetch, attesa, cosa: `stato ${cosa}` });
    if (s.status_code === 'FINISHED') return;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram ha rifiutato ${cosa}: ${s.status || s.status_code}`);
    if (i >= giri) throw new Error(`Instagram non ha finito ${cosa} in tempo`);
    await attesa(5000);
  }
}

// i tre passi del carosello; restituisce { id, link, video } (video = pagine andate su come video).
// Ogni pagina è l'URL di un'immagine o { foto, video }: il video se Instagram lo accetta, se no la foto.
// `segna(contenitore)` si chiama un attimo prima di pubblicare; se lancia non si pubblica.
export async function pubblicaCarosello({ base, io, token, urls, caption, fetch = globalThis.fetch, attesa = dorme, log: dì = log, segna = () => {} }) {
  if (urls.length < 2 || urls.length > 10) throw new Error(`un carosello vuole da 2 a 10 immagini, sono ${urls.length}`);
  const figlio = async (campi, i) => (await conRiprove(`${base}/${io}/media`, { method: 'POST', body: new URLSearchParams({ ...campi, is_carousel_item: 'true', access_token: token }) }, `pagina ${i + 1}`, { fetch, attesa })).id;
  const pagine = urls.map((u) => (typeof u === 'string' ? { foto: u } : u));
  const figli = [];
  for (const [i, p] of pagine.entries()) figli.push(await figlio(p.video ? { media_type: 'VIDEO', video_url: p.video } : { image_url: p.foto }, i));
  let video = 0;
  for (const [i, id] of figli.entries()) {
    if (!pagine[i].video) { await pronto(id, { base, token, fetch, attesa, cosa: `la pagina ${i + 1}` }); continue; }
    try { await pronto(id, { base, token, fetch, attesa, cosa: `il video della pagina ${i + 1}`, giri: 120 }); video++; continue; } catch (e) {
      dì(`pagina ${i + 1}: video non accettato, va la foto (${perLog(e)})`);
    }
    figli[i] = await figlio({ image_url: pagine[i].foto }, i);
    await pronto(figli[i], { base, token, fetch, attesa, cosa: `la pagina ${i + 1}` });
  }
  const c = await conRiprove(`${base}/${io}/media`, { method: 'POST', body: new URLSearchParams({ media_type: 'CAROUSEL', children: figli.join(','), caption, access_token: token }) }, 'contenitore del carosello', { fetch, attesa });
  await pronto(c.id, { base, token, fetch, attesa, cosa: 'il carosello' });
  const da = Date.now();
  await segna(c.id);
  const m = await pubblicaContenitore({ base, io, token, contenitore: c.id, fetch, attesa, log: dì });
  return { id: m.id, link: await linkDelPost({ base, io, token, id: m.id, didascalia: caption, da, fetch }), video };
}

// cosa fare con la cartella di oggi: 'pubblica' | 'aspetta' (motivo) — l'orario automatico è più prudente del tasto
export function decidi(stato, { manuale, qa = null }) {
  if (!stato) return { fai: false, perche: 'stato.json mancante' };
  if (stato.stato === 'pubblicato') return { fai: false, perche: 'già pubblicato' };
  if (stato.stato === 'saltato') return { fai: false, perche: 'saltato da Denis' };
  const blocco = motivoBlocco(qa); // vale per tutti: anche se il tasto c'è, anche se il workflow parte a mano da GitHub
  if (blocco) return { fai: false, perche: blocco, nonVerificato: true };
  // una prova si pubblica solo col tasto (o all'orario scelto da Denis): mai dal giro delle 13:30
  // il generatore del PC (Ollama) scrive «prova: true» senza il campo stato
  if ((stato.stato === 'prova' || (!stato.stato && stato.prova === true)) && manuale) return { fai: true };
  if (stato.stato !== 'pronto') return { fai: false, perche: `stato «${stato.stato}»` };
  if (!manuale && !stato.anteprima_inviata) return { fai: false, perche: 'anteprima mai arrivata su Telegram' };
  // programmato da Denis a un'altra ora: lo pubblica il bot a quell'ora, non il giro delle 13:30
  if (!manuale && stato.programmato) return { fai: false, perche: `programmato alle ${stato.programmato}` };
  return { fai: true };
}

const rifiuto = (cartella, perche, qa) => { const m = elencoMotivi(qa?.verifica); return `⛔ <b>Non pubblico «${cartella.replace(/[<>&]/g, '')}»</b>: ${perche}.${m ? `\n${m}` : ''}\nRifallo con un testo che riporta questi dati.`; };

// la cartella in 03 · Da pubblicare: per nome esatto (tasti del bot, anche le prove) o la prima della data
export function scegliCartella(cartelle, { data, cartella = '' }) {
  return cartelleDelGiorno(cartelle, { data, cartella })[0] || null;
}
export function cartelleDelGiorno(cartelle, { data, cartella = '' }) {
  if (cartella) return cartelle.includes(cartella) ? [cartella] : [];
  return cartelle.filter((c) => c.startsWith(prefissoCartella(data))).sort();
}

async function main() {
  const [azione = 'pubblica', dataArg] = process.argv.slice(2).filter(Boolean);
  const manuale = process.env.MANUALE === '1'; // tasto «Pubblica ora» dal bot (o l'orario scelto con «Programma»)
  const data = dataArg || oggiRoma();
  const nome = String(inputEvento('cartella') || process.env.CARTELLA || '').trim(); // nome esatto della cartella (dal bot), dall'evento: l'env si vede nel log pubblico
  const ora = String(process.env.ORA || '').trim(); // azione «programma»: HH:MM, vuoto = togli
  if (!['pubblica', 'salta', 'programma'].includes(azione)) throw new Error(`azione «${azione}» sconosciuta (pubblica, salta o programma)`);
  if (nome && /[\/]/.test(nome)) throw new Error('cartella: solo il nome, senza «/»');
  if (ora && !/^\d{1,2}:\d{2}$/.test(ora)) throw new Error('ora: HH:MM');

  const cartelle = sottocartelle(remote(DIR_PUBBLICARE));
  const candidate = cartelleDelGiorno(cartelle, { data, cartella: nome });
  const leggi = (c, file) => { try { return JSON.parse(rclone('cat', `${remote(DIR_PUBBLICARE, c)}/${file}`)); } catch { return null; } };
  let cartella = candidate[0] || null;
  let stato = cartella ? leggi(cartella, 'stato.json') : null, qa = cartella ? leggi(cartella, 'qa.json') : null;
  // più caroselli nello stesso giorno (Fabbrica, 8/12): si pubblica il primo che si può, gli altri hanno il loro orario
  if (azione === 'pubblica' && !nome) {
    for (const c of candidate.slice(1)) {
      if (decidi(stato, { manuale, qa }).fai) break;
      const s = leggi(c, 'stato.json'), q = leggi(c, 'qa.json');
      if (decidi(s, { manuale, qa: q }).fai) { cartella = c; stato = s; qa = q; }
    }
  }
  // il giro automatico passa due volte al giorno (il bot alle 13:30, poi il cron di GitHub di riserva): se quello di oggi è già uscito, basta così
  if (azione === 'pubblica' && !manuale) {
    if (cartelleDelGiorno(sottocartelle(remote(DIR_ARCHIVIO, DIR_EDITORIALE)), { data }).length) { log('quello di oggi è già uscito'); return; }
  }
  if (!cartella) {
    log(nome ? 'cartella non trovata' : 'nessun carosello per la data');
    if (manuale) await avvisa(nome ? `📰 Non trovo «${nome}» in <b>${DIR_PUBBLICARE}</b> (pubblicato o spostato?).` : `📰 Nessun carosello del ${data} in <b>${DIR_PUBBLICARE}</b>.`);
    return;
  }

  const dir = remote(DIR_PUBBLICARE, cartella);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'editoriale-'));
  const salvaStato = () => { fs.writeFileSync(path.join(tmp, 'stato.json'), JSON.stringify(stato, null, 2)); rclone('copyto', path.join(tmp, 'stato.json'), `${dir}/stato.json`); };

  if (azione === 'programma') { // il bot lo pubblica a quell'ora; qui solo il segno, così le 13:30 non lo anticipano
    if (!stato || stato.stato === 'pubblicato') { log('niente da programmare'); return; }
    if (ora && motivoBlocco(qa)) { log(`non programmo: ${motivoBlocco(qa)}`); await avvisa(rifiuto(cartella, motivoBlocco(qa), qa)); return; }
    stato = { ...stato, programmato: ora || undefined };
    salvaStato();
    log(ora ? `programmato alle ${ora}` : 'programmazione tolta');
    return;
  }

  if (azione === 'salta') {
    if (stato?.stato === 'pubblicato') { await avvisa('📰 Troppo tardi per saltarlo: il carosello è già pubblicato.'); return; }
    stato = { ...(stato || { data }), stato: 'saltato', saltato: new Date().toISOString() };
    salvaStato();
    log('saltato');
    await avvisa(`📰 Carosello del ${data} <b>saltato</b>: resta in ${DIR_PUBBLICARE}, non lo pubblico.`);
    return;
  }

  const d = decidi(stato, { manuale, qa });
  if (!d.fai) {
    log(`non pubblico: ${d.perche}`);
    if (d.nonVerificato) await avvisa(rifiuto(cartella, d.perche, qa));
    else if (manuale || d.perche.startsWith('anteprima')) await avvisa(`📰 Carosello del ${data} non pubblicato: ${d.perche}.`);
    return;
  }

  const pagine = JSON.parse(rclone('lsjson', `${dir}/jpg`, '--files-only')).filter((f) => /^\d+\.jpg$/.test(f.Name)).sort((a, b) => a.Name.localeCompare(b.Name));
  // pagine animate: video/NN.mp4 accanto a jpg/NN.jpg (la foto resta per quando Instagram rifiuta il video)
  let video = [];
  try { video = JSON.parse(rclone('lsjson', `${dir}/video`, '--files-only')).filter((f) => /^\d+\.mp4$/.test(f.Name)); } catch { /* nessuna */ }
  const videoDi = (p) => video.find((v) => v.Name === p.Name.replace(/\.jpg$/, '.mp4'));
  const caption = rclone('cat', `${dir}/caption.txt`).trim();
  const ig = await import('../scripts/pubblica.mjs');
  const chiave = await ig.chiaveInstagram();
  ig.usaChiave(chiave.token);
  const me = await ig.accountIg(chiave.token, chiave.utente);
  // un giro di prima si è fermato proprio mentre pubblicava: se il suo contenitore è uscito non si ripubblica, si chiudono solo i conti
  let fatto = null;
  const prima = stato.in_corso;
  if (prima?.contenitore && Date.now() - Date.parse(prima.quando) < ORE_CONTENITORE * 3_600_000) {
    const s = await statoContenitore(prima.contenitore, { base: ig.IG(), token: chiave.token }).catch((e) => { throw new Error(`c'è una pubblicazione iniziata prima e non riesco a sapere se è uscita (${e.message}): guarda su Instagram e riprova tra poco`); });
    if (s.status_code === 'PUBLISHED') {
      log('era già uscito nel giro di prima: non lo ripeto');
      fatto = { id: '', video: 0, link: await linkDelPost({ base: ig.IG(), io: me.io, token: chiave.token, didascalia: caption, da: Date.parse(prima.quando) }) };
    }
  }
  const aperti = [];
  let restaAperto = false;
  if (!fatto) try {
    for (const f of [...pagine, ...pagine.map(videoDi).filter(Boolean)]) { await ig.linkPubblico(f.ID, true); aperti.push(f.ID); }
    const urls = pagine.map((p) => (videoDi(p) ? { foto: ig.linkDrive(p.ID), video: ig.linkDrive(videoDi(p).ID) } : ig.linkDrive(p.ID)));
    fatto = await pubblicaCarosello({ base: ig.IG(), io: me.io, token: chiave.token, urls, caption,
      segna: (contenitore) => { stato = { ...stato, in_corso: { contenitore, quando: new Date().toISOString() } }; salvaStato(); } });
  } finally {
    for (const id of aperti) await ig.linkPubblico(id, false).catch((e) => { restaAperto = true; log(perLog(e)); });
  }
  const link = fatto.link || `https://www.instagram.com/${me.username || ''}`;
  log(`pubblicato: ${pagine.length} pagine, ${fatto.video} video`);

  // da qui in poi il post è fuori: niente può più diventare «non pubblicato» (Denis ripremerebbe). Prima lo stato, poi l'archivio
  stato = { ...stato, stato: 'pubblicato', in_corso: undefined, pubblicato: { id: fatto.id, link, quando: new Date().toISOString() } };
  let note = restaAperto ? '\n⚠️ Qualche foto su Drive è rimasta col link pubblico: toglilo a mano (Condividi → Con limitazioni).' : '';
  try { salvaStato(); } catch (e) { log(`ATTENZIONE stato.json non aggiornato: ${perLog(e)}`); note += '\n⚠️ Non sono riuscito a segnarlo su Drive come pubblicato: <b>non ripremere «Pubblica ora»</b>.'; }
  // le foto della galleria pubblicate restano ferme 30 giorni. Se non riesce il post è già fuori: si avvisa e basta
  let storico = '';
  try { salvaUso(rclone, remote(DIR_PREPARAZIONE), tmp, stato.galleria, oggiRoma(), true); } catch (e) { log(`ATTENZIONE storico delle foto non aggiornato: ${perLog(e)}`); storico = '\n⚠️ Storico delle foto non aggiornato: le foto di questo carosello possono tornare presto.'; }
  // e nel registro comune, così nemmeno i video le riprendono subito (media.mjs)
  try { scriviUso(rclone, remote(DIR_PREPARAZIONE), tmp, usoCarosello({ usate: stato.galleria, cartella, giro: `${process.env.GITHUB_RUN_ID || `pc${Date.now()}`}-${process.env.GITHUB_RUN_ATTEMPT || 1}`, data: new Date().toISOString() })); } catch { log('ATTENZIONE registro d\'uso dei media non aggiornato'); }
  let spostato = false;
  try {
    if (sottocartelle(remote(DIR_ARCHIVIO, DIR_EDITORIALE)).includes(cartella)) log('in archivio c\'è già una cartella con questo nome: la lascio dov\'è');
    else { rclone('moveto', dir, remote(DIR_ARCHIVIO, DIR_EDITORIALE, cartella)); spostato = true; }
  } catch (e) { log(`ATTENZIONE cartella non archiviata: ${perLog(e)}`); note += `\n⚠️ La cartella è rimasta in ${DIR_PUBBLICARE}: spostala tu in archivio.`; }
  await avvisa(`📰 Carosello pubblicato su Instagram (${pagine.length} pagine).\n${link}${spostato ? `\nCartella in <b>${DIR_ARCHIVIO}/${DIR_EDITORIALE}</b>.` : ''}${storico}${note}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  // il segno per lo step «Avvisa se il giro si ferma»: se manca, questo script è stato interrotto e Denis non sa niente
  const detto = () => { if (process.env.RUNNER_TEMP) fs.writeFileSync(path.join(process.env.RUNNER_TEMP, 'editoriale-avvisato'), ''); };
  main().then(detto).catch(async (e) => {
    console.error('[editoriale] errore:', perLog(e));
    detto();
    await avvisa(`📰 Carosello non pubblicato: ${String(e.message).replace(/[<>&]/g, '')}${process.env.RUN_URL ? `\n${process.env.RUN_URL}` : ''}`);
    process.exit(1);
  });
}
