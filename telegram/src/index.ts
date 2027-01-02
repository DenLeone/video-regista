// Bot Telegram "Regista": il pannello di controllo del montaggio automatico.
// Gira su Cloudflare Workers (sempre acceso, anche a PC spento).
//
//   POST /tg       webhook di Telegram (verificato con il secret token)
//   POST /notify   JSON da scripts/regista.mjs e dal workflow: fasi, esiti, elenco cartelle
//   POST /video    multipart da scripts/regista.mjs: video finale (anteprima ≤ 50 MB)
//   POST /foto-profilo  multipart dal workflow foto-bot: foto profilo del bot
//   POST /copertina     multipart dal workflow regista: copertina del video (nome, foto)
//   GET  /stili.jpg      anteprima degli stili (mostrata quando chiede lo stile)
//   /pc/…        ordini per il PC di Denis e per il tablet che lo sveglia (pc.ts)
//   GET  /setup?k= collega webhook e menu comandi (protetto da TELEGRAM_SECRET)
//
// Telegram riceve subito "ok" e il lavoro continua dopo (waitUntil): niente attese sui
// tasti e niente aggiornamenti rimandati due volte se una risposta tarda.
//
// Ogni schermata si aggiorna nello stesso messaggio; ogni montaggio ha una scheda
// di avanzamento che si modifica da sola fase per fase. Comandi solo dalle chat in
// ALLOWED_CHAT_ID (separati da virgola); le notifiche vanno a tutte.

import { DurableObject } from 'cloudflare:workers';
import { avvisoFinestraReel } from './orari';
import { ANTEPRIMA_STILI } from './anteprima-stili';
import { correggiStileSalvato, riceviEsitoStile } from './stile-api';
import { gestisciApp } from './api';
import { avvisoUtente } from './push';
import STILI_BASE from '../../scripts/stili-base.json';
import { dividi, gruppoGiro } from '../../scripts/richiesta-campi.mjs';
import type { Ops, Segreti } from './ops';
import { CODICI_FORMATO, flussoOrizzontale, formatoPerWorkflow, misureTelegram, type ScelteFormato } from './formato-uscita';
import { briefVocale, capisciVocale, riepilogoVocale, trascriviVocale, type Comando } from './vocale';
import { commentiNuovi, controllaEsplosioni, K_RADAR, kCommento, nascondiCommento, proposte, reportSettimana, rispondiCommento, testoCommento, type CommentoSalvato } from './crescita';
import type { ChiaveTikTok } from './social';
import { LIMITE_BYTE, K_STATO_SQUADRA, leggiInvio, type StatoSalvato } from './squadra-stato';
import { sha256Hex, timingSafeEqual } from './b64';
import { giriProgrammati, giroFondo, oraNotte, type GiroProgrammato } from './giri';
import { buongiorno, diNotte, esitoNotte, notiziaNotte, partenzaNotte, tastoNotte, votiNotte, type DepsNotte, type Notizia as NotiziaNotte } from './notte';
import { pcAcceso, comandoPc, comandoSospendi, comandoSveglia, controllo, gestisciPc, guardia, rispostaPc, segna, sorveglia, tastoPc, testoPc, type Allarme, type AttesaPc, type DepsPc } from './pc';
import { CARTELLE as CARTELLE_DRIVE, controllaNuovi, notiziaScegli, tastoScegli, testoScegli, videoNuovo, type AttesaScegli, type DepsScegli } from './scegli-video';
import { controllaSfide, esitoSfida, ricordaSfida, tastoSfida, type Apertura, type DepsSfida, type Sfida } from './sfida';
import { ASPETTA_TIKTOK, cambiaCoda, controllaCoda, leggiCoda, prendiCoda, quandoTesto, rigaCoda, tastoCoda, tastoTikTok, testoCoda, togliVecchi, type AttesaCoda, type DepsCoda, type Presi, type Voce } from './coda';
import { notiziaRisultati, tastoRisultati, type DepsRisultati, type NotiziaRisultati } from './risultati';
import { K_FONDO, notiziaSorter, tastoSorter, testoSorter, type AttesaSorter, type DepsSorter, type Fondo } from './sorter';
import { ANNULLA, aCoppie, dettagli, errore, esc, fondo, link, MENU, pagina, tasto, titolo, tronca, vuoto, type Button, type Kb, type Schermo } from './ui';
import { PAGINA_PRIVACY, PAGINA_TERMINI, chiaveCaricamentoTikTok, chiaveFacebook, completaLoginTikTok, fotografa, K_TT, linkLoginTikTok, numeriReel, pianoDelGiorno, statoTikTok, storiaSettimana, type DepsSocial } from './social';

export interface Env {
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_SECRET: string;
  ALLOWED_CHAT_ID: string;  // uno o più chat id separati da virgola
  GITHUB_TOKEN: string;      // fine-grained, Actions read & write sul repo
  GITHUB_REPO: string;       // "DenLeone/video-regista"
  NOTIFY_TOKEN: string;      // condiviso con il workflow
  STATO_APP_CHIAVE?: string; // chiave SOLO per scrivere lo stato della Squadra (POST /squadra-stato): la stessa nei secret di Den
  IG_TOKEN?: string;         // chiave Instagram (secret): IGAA… dura 60 giorni e la rinnova il bot, EAA… non scade
  IG_USER_ID?: string;       // id dell'account Instagram, per la chiave del login unificato (EAA…)
  APP_SETUP_CODE?: string;   // codice segreto per registrare o sostituire la passkey dell'app
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  DRIVE_CLIENT_ID?: string;
  DRIVE_CLIENT_SECRET?: string;
  DRIVE_REFRESH_TOKEN?: string;
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  TIKTOK_CLIENT_KEY?: string;     // app TikTok for Developers (Login Kit + Display API), per /social
  TIKTOK_CLIENT_SECRET?: string;
  BUFFER_API_KEY?: string;        // Buffer: pubblica davvero su TikTok; senza, solo bozze
  ASSETS?: { fetch(req: Request): Promise<Response> };
  MEMORIA: DurableObjectNamespace<Memoria>;
}

// ---------- memoria (una sola istanza, chiave/valore) ----------
export class Memoria extends DurableObject {
  // /social: dopo la risposta a Telegram il Worker ha ~30 s, il piano (Instagram, TikTok, AI) ne
  // chiede di più. L'allarme dell'oggetto ha 15 minuti: il lavoro si sposta qui
  // anche i commenti (/commenti) e il report della settimana (/report): stesso motivo
  async socialDopo(chat: string, msg?: number, tipo: 'piano' | 'commenti' | 'report' = 'piano') {
    await this.ctx.storage.put('social:richiesta', { chat, msg, tipo });
    await this.ctx.storage.setAlarm(Date.now());
  }
  // lavori del cron, uno per allarme: ognuno ha il suo limite di ~50 chiamate esterne (piano gratuito),
  // tutti insieme nello stesso giro lo supererebbero
  async accoda(lavori: LavoroSocial[]) {
    const coda = ((await this.ctx.storage.get('social:coda')) as LavoroSocial[] | undefined) || [];
    await this.ctx.storage.put('social:coda', [...coda, ...lavori]);
    await this.ctx.storage.setAlarm(Date.now());
  }
  async alarm() {
    const env = this.env as Env;
    const coda = ((await this.ctx.storage.get('social:coda')) as LavoroSocial[] | undefined) || [];
    if (coda.length) {
      const [lavoro, ...resto] = coda;
      await this.ctx.storage.put('social:coda', resto);
      if (resto.length || (await this.ctx.storage.get('social:richiesta'))) await this.ctx.storage.setAlarm(Date.now() + 2000);
      try { await eseguiLavoro(env, lavoro); } catch (e) { console.error(e); }
      return;
    }
    const r = (await this.ctx.storage.get('social:richiesta')) as { chat: string; msg?: number; tipo?: string } | undefined;
    await this.ctx.storage.delete('social:richiesta');
    if (!r) return;
    try {
      if (r.tipo === 'commenti') await completaCommenti(env, r.chat, r.msg);
      else if (r.tipo === 'report') await completaReport(env, r.chat, r.msg);
      else await completaSocial(env, r.chat, r.msg);
    } catch (e) { await segnalaErrore(env, r.chat, e); }
  }
  async leggi(k: string): Promise<unknown> { return this.ctx.storage.get(k); }
  async scrivi(k: string, v: unknown) { await this.ctx.storage.put(k, v); }
  async cancella(k: string) { await this.ctx.storage.delete(k); }
  async elenco(prefisso: string): Promise<Record<string, unknown>> { return Object.fromEntries(await this.ctx.storage.list({ prefix: prefisso })); }
  // 🖥 il PC e il tablet chiedono di continuo se c'è un ordine: tutto in una chiamata
  async pcControllo(impronta: string) { return controllo(this.ctx.storage, impronta, Date.now()); }
  // 🗓 coda di pubblicazione (coda.ts)
  async codaCambia(metti: Voce[], togli: string[] = []): Promise<Voce[]> { return cambiaCoda(this.ctx.storage, metti, togli); }
  async codaPrendi(): Promise<Presi> { return prendiCoda(this.ctx.storage, Date.now()); }
  // la sorveglianza del cron: cosa dire, e poi cosa è arrivato
  async pcGuardia() { return guardia(this.ctx.storage, autorizzati(this.env as Env), Date.now()); }
  async pcSegna(a: Allarme) { await segna(this.ctx.storage, a); }
  // 🔒 i dati di un giro del Regista (22/12): si tengono 14 giorni, per i rilanci dello stesso giro
  async salvaRichiesta(id: string, dati: Record<string, string>) {
    const tutte = (await this.ctx.storage.list({ prefix: 'richiesta:' })) as Map<string, { quando: number }>;
    const vecchie = [...tutte].filter(([, v]) => Date.now() - v.quando > 14 * 86400_000).map(([k]) => k).slice(0, 128);
    if (vecchie.length) await this.ctx.storage.delete(vecchie);
    await this.ctx.storage.put(`richiesta:${id}`, { dati, quando: Date.now() });
  }
  // atomiche (dentro l'oggetto nessun'altra richiesta si inserisce tra get e put):
  // servono quando Telegram consegna più file nello stesso istante
  async aggiungi(k: string, v: unknown): Promise<number> {
    const a = ((await this.ctx.storage.get(k)) as unknown[] | undefined) || [];
    a.push(v);
    await this.ctx.storage.put(k, a);
    return a.length;
  }
  async prenota(k: string): Promise<boolean> {
    if (await this.ctx.storage.get(k)) return false;
    await this.ctx.storage.put(k, true);
    return true;
  }
  // in cima a un elenco (senza doppioni dello stesso giro), al massimo n elementi
  async inCima(k: string, v: { runId: string }, n: number) {
    const a = ((await this.ctx.storage.get(k)) as { runId: string }[] | undefined) || [];
    await this.ctx.storage.put(k, [v, ...a.filter((x) => x.runId !== v.runId)].slice(0, n));
  }
}
type LavoroSocial = 'mattina' | 'commenti' | 'esplosioni' | 'rinnovo';
const mem = (env: Env) => env.MEMORIA.get(env.MEMORIA.idFromName('denis'));
// i metodi chiamati da remoto (RPC) non portano il tipo generico: lo rimetto qui
const leggi = async <T>(env: Env, k: string) => (await mem(env).leggi(k)) as T | undefined;
function memoriaApp(env: Env) {
  return {
    leggi: (k: string) => leggi(env, k),
    scrivi: (k: string, v: unknown) => mem(env).scrivi(k, v),
    cancella: (k: string) => mem(env).cancella(k),
  };
}
async function avvisaApp(env: Env, a: { tipo: string; titolo: string; corpo: string; url?: string }) {
  try { await avvisoUtente(env, memoriaApp(env), a); } catch (e) { console.error(e); }
}
const autorizzati = (env: Env) => env.ALLOWED_CHAT_ID.split(',').map((s) => s.trim()).filter(Boolean);
const ok = (env: Env, chat: string) => autorizzati(env).includes(chat);

// ---------- costanti ----------
const WORKFLOW = 'regista.yml';
const URL_97 = 'https://drive.google.com/drive/folders/1wKYoQPmiuu7H65pr1lqiMi8bcefWmtaB';
const URL_98 = 'https://drive.google.com/drive/folders/1icN7ww-f6CrClZ5nhxi9eiX3_rO3MC4D';
const URL_STILI = 'https://drive.google.com/drive/folders/1HD6Qv-KO3tmAQORJXuvsSnCALpK85e8w';
const cartellaDrive = (id: string) => `https://drive.google.com/drive/folders/${id}`;
const PROVA_S = 10; // render di prova di uno stile: i primi N secondi del video
const VERSIONE_COMANDI = 15; // cambia → il bot ri-registra da solo il menu comandi
let ORIGINE_BOT = ''; // https://regista-telegram…workers.dev (dalla richiesta in corso)
const ANTEPRIMA_URL = () => (ORIGINE_BOT ? `${ORIGINE_BOT}/stili.jpg?v=1` : undefined);

// stili pronti: gli stessi nomi di STILI in scripts/regista.mjs; in più quelli su misura che
// Denis crea su Drive (cartelle in "12 · Risorse/Stili", elenco mandato dal workflow)
type Stile = { nome: string; tasto: string; cosa: string };
// stessi nomi di scripts/regista.mjs: l'elenco sta in scripts/stili-base.json
// archiviato = il codice resta, ma il tasto non si vede più (Denis, 10/12: blackden-v1; Kal Orizzontale torna per i video 16:9)
const STILI: Stile[] = (STILI_BASE as (Stile & { archiviato?: boolean })[]).filter((s) => !s.archiviato);
let STILI_DRIVE: string[] = []; // letti dalla memoria a ogni richiesta
// cartella su Drive e riga "Quando usarlo" di stile.txt (dal workflow), per descrizioni e link
type InfoStile = { nome: string; id?: string; desc?: string };
let INFO_STILI: InfoStile[] = [];
let STILI_APP: { nome: string; desc?: string }[] = []; // studiati nell'app, chiave app:stili
const infoStile = (nome: string) => INFO_STILI.find((x) => x.nome.toLowerCase() === nome.toLowerCase());
// stili studiati nell'app e archiviati (Denis, 11/11: restano solo Cinematico, Kal e Ultra)
const APP_ARCHIVIATI = new Set(['techapps', 'cinematic talk', 'strategic creator']);
// 10/12 (Denis): blackden-v1 resta sempre il primo stile e predefinito.
// Fase 4B: se esistono altri stili salvati con `ultron` in `stili/<slug>/style.json` su main (escluse le fixture),
// vengono aggiunti dinamicamente dopo blackden-v1.
let STILI_LIBRERIA: Stile[] = [];
let STILI_LIBRERIA_AT = 0;
const STILI_LIBRERIA_TTL = 60_000;

export function impostaStiliLibreria(lista: Stile[]) {
  STILI_LIBRERIA = lista.filter((s) => s.nome && s.nome.toLowerCase() !== 'blackden-v1');
  STILI_LIBRERIA_AT = Date.now();
}

function decodificaB64Utf8(b64: string): string {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export async function caricaStiliLibreria(env: Env, forza = false): Promise<Stile[]> {
  if (!forza && STILI_LIBRERIA_AT > 0 && Date.now() - STILI_LIBRERIA_AT < STILI_LIBRERIA_TTL) {
    return STILI_LIBRERIA;
  }
  if (!env?.GITHUB_TOKEN || !env?.GITHUB_REPO) {
    STILI_LIBRERIA = [];
    STILI_LIBRERIA_AT = Date.now();
    return STILI_LIBRERIA;
  }
  try {
    const r = await gh(env, '/contents/stili?ref=main');
    if (!r.ok) {
      STILI_LIBRERIA = [];
      STILI_LIBRERIA_AT = Date.now();
      return STILI_LIBRERIA;
    }
    const items = (await r.json()) as { name?: string; type?: string }[];
    const dirs = (Array.isArray(items) ? items : [])
      .filter((x) => x.type === 'dir' && x.name && x.name.toLowerCase() !== 'blackden-v1')
      .map((x) => String(x.name));
    const trovati: Stile[] = [];
    for (const slug of dirs) {
      const rf = await gh(env, `/contents/stili/${encodeURIComponent(slug)}/style.json?ref=main`);
      if (!rf.ok) continue;
      const jf = (await rf.json()) as { content?: string };
      if (!jf?.content) continue;
      const parsed = JSON.parse(decodificaB64Utf8(jf.content)) as {
        meta?: { id?: string; nome?: string; descrizione?: string; fixture?: boolean };
        hookTitle?: { fontId?: string };
      };
      if (parsed?.meta?.fixture === true) continue;
      const id = String(parsed?.meta?.id || slug).trim();
      if (!id || id.toLowerCase() === 'blackden-v1') continue;
      const cosa = String(
        parsed?.meta?.descrizione || `Stile parametrico (${parsed?.hookTitle?.fontId || 'custom'})`,
      ).trim();
      trovati.push({ nome: id, tasto: `✨ ${id}`, cosa });
    }
    trovati.sort((a, b) => a.nome.localeCompare(b.nome));
    STILI_LIBRERIA = trovati;
    STILI_LIBRERIA_AT = Date.now();
  } catch {
    // in caso di errore di rete resta l'ultimo elenco noto (al minimo blackden-v1)
  }
  return STILI_LIBRERIA;
}

export const tuttiStili = (): Stile[] => [...STILI, ...STILI_LIBRERIA];
// nome esatto; se il tasto l'ha accorciato (64 byte), l'unico stile che inizia così
function nomeStile(x?: string) {
  const t = String(x || '').toLowerCase();
  if (!t) return undefined;
  const tutti = tuttiStili();
  const inizio = tutti.filter((y) => y.nome.toLowerCase().startsWith(t));
  return (tutti.find((y) => y.nome.toLowerCase() === t) || (inizio.length === 1 ? inizio[0] : undefined))?.nome;
}
const stileDelBrief = (brief?: string) => nomeStile(/\bstile\s*:\s*([^.\n]+)/i.exec(brief || '')?.[1]?.trim());
// stesso brief con un altro stile (Cambia stile)
const conAltroStile = (brief: string | undefined, stile: string) =>
  [`Stile: ${stile}`, (brief || '').replace(/\bstile\s*:\s*[^.\n]*\.?\s*/i, '').trim()].filter(Boolean).join('. ');
// la descrizione dello stile senza i nomi interni dei motori
const cosaFa = (x: Stile) => x.cosa.replace(/\s*\(motore[^)]*\)/i, '');
// tasti degli stili, due per riga
const righeStili = (fai: (x: Stile) => Button): Kb => {
  const t = tuttiStili().map(fai);
  return Array.from({ length: Math.ceil(t.length / 2) }, (_, i) => t.slice(i * 2, i * 2 + 2));
};

// ai = AI principale; l'altra fa sempre da riserva automatica; stile = quello proposto di default
// prova = come esce il Reel: reel di prova che passa ai follower quando lo decide Denis (manuale, di base: Denis 10/12
// «prova attiva sempre»), da solo se va bene (auto) oppure Reel normale (no) se lo sceglie in ⚙️ Impostazioni.
// provaScelta: Denis ha premuto un tasto della prova in ⚙️ Impostazioni
type Imp = { versione: 'stabile' | 'beta'; ai: 'gemini' | 'claude'; modello: 'haiku' | 'sonnet' | 'opus'; gemini: 'flash' | 'pro'; stile: string; prova: 'manuale' | 'auto' | 'no'; provaScelta?: boolean };
const IMP_BASE: Imp = { versione: 'stabile', ai: 'gemini', modello: 'sonnet', gemini: 'flash', stile: 'blackden-v1', prova: 'manuale' };
const PROVA: Record<Imp['prova'], { nome: string; api: string }> = {
  manuale: { nome: 'reel di prova · ai follower quando decidi tu', api: 'MANUAL' },
  auto: { nome: 'reel di prova · ai follower da solo se va bene', api: 'SS_PERFORMANCE' },
  no: { nome: 'Reel normale (subito ai follower)', api: '' },
};
const RAMO: Record<Imp['versione'], string> = { stabile: 'main', beta: 'regista-v2' };
const NOME_MODELLO: Record<Imp['modello'], string> = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' };
const NOME_GEMINI: Record<Imp['gemini'], string> = { flash: 'Flash', pro: 'Pro' };
async function impostazioni(env: Env): Promise<Imp> {
  const i = { ...IMP_BASE, ...((await leggi<Partial<Imp>>(env, 'impostazioni')) || {}) };
  if (i.ai !== 'claude') i.ai = 'gemini'; // il vecchio "auto" diventa Gemini
  i.stile = nomeStile(i.stile) || STILI[0].nome;
  return i;
}
const motore = (i: Imp) => {
  const g = `Gemini ${NOME_GEMINI[i.gemini]}`, c = `Claude ${NOME_MODELLO[i.modello]}`;
  return `${i.versione === 'beta' ? 'Beta · ' : ''}${i.ai === 'gemini' ? `${g} (riserva ${c})` : `${c} (riserva ${g})`}`;
};

// ---------- Telegram ----------
const opzioniAnteprima = (s: Schermo) => (s.anteprima
  ? { url: s.anteprima, prefer_large_media: true, show_above_text: true }
  : { is_disabled: true });

async function tg<T = unknown>(env: Env, method: string, body: unknown): Promise<{ ok: boolean; result?: T; description?: string }> {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    // 17/12: senza timeout un Telegram fermo teneva appeso il Worker
    signal: AbortSignal.timeout(30_000),
  });
  return r.json();
}
// righe vuote (tasti facoltativi tutti assenti): Telegram rifiuterebbe il messaggio
const tastiera = (t?: Kb) => ({ inline_keyboard: (t || []).filter((r) => r.length) });
async function invia(env: Env, chat: string, s: Schermo, silenzioso = false): Promise<number | undefined> {
  const r = await tg<{ message_id: number }>(env, 'sendMessage', {
    chat_id: chat, text: s.testo, parse_mode: 'HTML', link_preview_options: opzioniAnteprima(s), disable_notification: silenzioso,
    reply_markup: tastiera(s.tasti),
  });
  return r.result?.message_id;
}
// modifica sul posto; se il messaggio non esiste più (o è un video) ne manda uno nuovo. Restituisce l'id valido.
async function mostra(env: Env, chat: string, s: Schermo, msgId?: number, silenzioso = false): Promise<number | undefined> {
  if (msgId) {
    const r = await tg(env, 'editMessageText', {
      chat_id: chat, message_id: msgId, text: s.testo, parse_mode: 'HTML', link_preview_options: opzioniAnteprima(s),
      reply_markup: tastiera(s.tasti),
    });
    if (r.ok || /not modified/i.test(r.description || '')) return msgId;
  }
  return invia(env, chat, s, silenzioso);
}
const togliTasti = (env: Env, chat: string, msgId?: number) =>
  msgId ? tg(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: msgId, reply_markup: { inline_keyboard: [] } }) : null;
const kTok = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
// durata leggibile: "38.5 s", oltre il minuto "4:32 min" (i discorsi)
const durataTesto = (s: number) => { const t = Math.round(s); return t >= 60 ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} min` : `${s} s`; };
const ora = (iso: string | number) => new Date(iso).toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const minuti = (from: string, to = new Date().toISOString()) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60000));
// 📱 la Mini App dentro Telegram (solo in chat private): l'accesso lo dà la firma di Telegram (tg-login.ts)
const appInTelegram = (text: string): Button => ({ text, web_app: { url: `${origineBot()}/` } });

// ---------- GitHub ----------
// risposta storta di GitHub come testo tecnico per errore() (ui.ts), che la traduce
const erroreGh = async (r: Response) => `GitHub ${r.status}: ${tronca(await r.text().catch(() => ''), 300)}`;
async function gh(env: Env, path: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com/repos/${env.GITHUB_REPO}${path}`, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(30_000),
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json',
      'user-agent': 'regista-telegram', 'x-github-api-version': '2022-11-28', ...(init.headers || {}),
    },
  });
}
// azione "render": rifà solo il render con la regia salvata (origine 98), senza AI;
// secondi: render di prova, solo i primi N secondi (Cambia stile → 🧪 Prova)
type Inputs = { formato?: string; cartella?: string; brief?: string; origine?: '97' | '98'; correzione?: string; telegram?: string; azione?: 'render'; secondi?: number; r2?: string; stili?: string };
// 🔒 22/12: il repo è pubblico e il titolo di un giro lo legge chiunque. Cartella, brief, correzione, stili, file e foto restano
// nella memoria del bot (rotta /richiesta, letta dal giro con NOTIFY_TOKEN); a GitHub va un codice a caso, più la coda cifrata.
// Anche «squadra» (28/12): Den risale dal codice alla cartella (bot/src/arrivi.js, `titoliVeri`).
async function inputsOpachi(env: Env, inputs: Record<string, string>): Promise<Record<string, string>> {
  const { dati, pubblici } = dividi(inputs);
  if (!Object.keys(dati).length) return inputs;
  const richiesta = crypto.randomUUID().replace(/-/g, '');
  await mem(env).salvaRichiesta(richiesta, dati);
  const coda = (await sha256Hex(`${env.TELEGRAM_BOT_TOKEN}|${gruppoGiro(inputs)}`)).slice(0, 16);
  return { ...pubblici, richiesta, coda };
}
export const dispatch = async (env: Env, ref: string, inputs: Record<string, string>): Promise<Response> => {
  const manda = (i: Record<string, string>) => gh(env, `/actions/workflows/${WORKFLOW}/dispatches`, { method: 'POST', body: JSON.stringify({ ref, inputs: i }) });
  const opachi = await inputsOpachi(env, inputs);
  const r = await manda(opachi);
  // un ramo col workflow di prima (Beta) non conosce il codice: gli input di sempre
  if (r.status === 422 && opachi !== inputs && /\brichiesta\b/.test(await r.clone().text())) return manda(inputs);
  return r;
};

async function avvia(env: Env, i: Inputs, imp: Imp): Promise<string | null> {
  const base: Record<string, string> = { cartella: i.cartella || '', brief: i.brief || '', origine: i.origine || '97', correzione: i.correzione || '' };
  if (i.telegram) base.telegram = i.telegram; // indispensabile: se il workflow non lo conosce, meglio fallire che montare altro
  if (i.azione) base.azione = i.azione;
  if (i.secondi) base.secondi = String(i.secondi); // idem: senza, partirebbe il render intero
  if (i.r2) base.r2 = i.r2; // girato già su R2: il runner non lo riscarica da Drive
  if (i.stili) base.stili = i.stili; // confronto: 2 o 3 nomi separati da |
  const formato = formatoPerWorkflow(i.formato); // 16:9 o 4:3 scelti nel bot (formato_uscita); verticale e vecchi flussi: niente, dispatch identico
  if (formato) base.formato_uscita = formato;
  const styleId = stileDelBrief(i.brief) || imp.stile || STILI[0].nome;
  let r = await dispatch(env, RAMO[imp.versione], { ...base, style_id: styleId, ai: imp.ai, modello: imp.modello, modello_gemini: imp.gemini });
  // il workflow della versione stabile non conosce ancora ai/modello/style_id: riprovo senza
  if (r.status === 422) {
    const t = await r.text();
    if (!/unexpected inputs/i.test(t)) return `GitHub 422: ${t}`;
    if (i.r2 && /\br2\b/.test(t)) return 'Il workflow non conosce ancora il caricamento dall\'app (input r2). Aggiorna il ramo Stabile.';
    if (i.secondi && /secondi/.test(t)) return 'La versione Beta non ha ancora il render di prova: passa a Stabile da ⚙️ Impostazioni → 🔧 Avanzate.';
    if (formato && /formato_uscita/.test(t)) return 'Il workflow non ha ancora il formato di uscita (input formato_uscita). Serve il codice aggiornato sul ramo che stai usando.';
    if (i.stili && /\bstili\b/.test(t)) return 'Il workflow non ha ancora il confronto stili. Serve il codice aggiornato sul ramo che stai usando.';
    r = await dispatch(env, RAMO[imp.versione], base);
  }
  return r.status === 204 ? null : `GitHub ${r.status}: ${await r.text()}`;
}

type Run = { id: number; status: string; conclusion: string | null; created_at: string; run_started_at?: string; updated_at: string; html_url: string; head_branch?: string };
async function giri(env: Env): Promise<Run[] | string> {
  const r = await gh(env, `/actions/workflows/${WORKFLOW}/runs?per_page=15`);
  if (!r.ok) return `GitHub ${r.status}`;
  return ((await r.json()) as { workflow_runs: Run[] }).workflow_runs;
}

// ---------- scheda di avanzamento ----------
const FASI = [
  { id: 'scarico', nome: 'Scarico', emoji: '📥' },
  { id: 'prepara', nome: 'Analisi', emoji: '🎞' },
  { id: 'regia', nome: 'Regia AI', emoji: '🧠' },
  { id: 'tagli', nome: 'Tagli', emoji: '✂️' },
  { id: 'render', nome: 'Render', emoji: '🎬' },
  { id: 'carico', nome: 'Invio', emoji: '📤' },
] as const;
type IdFase = (typeof FASI)[number]['id'];
type Card = {
  nome: string; fasi: Partial<Record<IdFase, string>>; corrente?: IdFase; minuti: number;
  msg: Record<string, number>; versione?: string; brief?: string; correzione?: string; fine?: 'ok' | 'ko'; errore?: string; inCoda?: boolean;
  prova?: number; soloRender?: boolean;
};
// pubblica: dati del video finito (dal workflow) e scelte di Denis per Instagram/YouTube;
// pubblicato: 'in corso' o il riepilogo con i link
// TikTok (29/12): 'diretto' = video normale, 'prodotto' = uguale, ma dopo ricorda di collegare il prodotto nell'app; assente = bozza
type ModoTikTok = 'diretto' | 'prodotto';
type Pubblica = {
  fileId: string; file?: string; didascalia: string; copertina?: number; copertinaId?: string; youtube?: { titolo?: string; descrizione?: string } | null;
  ig?: boolean; yt?: boolean; tt?: boolean; ttModo?: ModoTikTok;
  percorso?: string; casa?: string; // video scelto da Drive (src/scegli-video.ts): dov'è, e la sua cartella di servizio
};
// azione/secondi: com'era partito il giro (🔁 Riprova di un render di prova rifà la prova, non un montaggio)
type RunMemo = {
  nome: string; origine?: '97' | '98'; correzione?: string; brief?: string; pubblica?: Pubblica; pubblicato?: string;
  azione?: 'render'; secondi?: number; stile?: string; approvato?: boolean;
  quando?: number; // solo i video scelti da Drive: da quando sono pronti
};
type Pendente = { nome: string; chat: string; msg?: number; quando: number; card: Card; origine?: '97' | '98'; azione?: 'render'; secondi?: number };

function faseDaTesto(t: string): IdFase | undefined {
  if (t.includes('📥')) return 'scarico';
  if (t.includes('🎞')) return 'prepara';
  if (t.includes('🧠') || t.includes('🔁')) return 'regia';
  if (t.includes('✂')) return 'tagli';
  if (t.includes('🎬')) return 'render';
  if (t.includes('📤')) return 'carico';
  return undefined;
}
const pulisci = (t: string) => t.replace(/^(✏️ Correzione · )?\s*[\p{Extended_Pictographic}️‍]+\s*/u, '').replace(/\s*\(\d+ min\)\s*$/, '').trim();

// prima la fase di adesso con quanto manca e il tempo; quello già fatto sta chiuso nei dettagli
function scheda(c: Card): string {
  const idx = c.corrente ? FASI.findIndex((f) => f.id === c.corrente) : -1;
  const fatte = c.fine === 'ok' ? FASI.length : Math.max(0, idx);
  const adesso = idx >= 0 && c.fine !== 'ok' ? FASI[idx] : undefined;
  const righe = [c.fine === 'ok' ? `✅ <b>${esc(c.nome)}</b> · finito in ${c.minuti} min`
    : c.fine === 'ko' ? `⚠️ <b>${esc(c.nome)}</b> · fermo dopo ${c.minuti} min`
    : c.inCoda ? `🚀 <b>${esc(c.nome)}</b> · in partenza` : `⚙️ <b>${esc(c.nome)}</b> · ${c.minuti} min`];
  if (c.inCoda) righe.push('Accendo il server: 1–3 minuti, poi vedi qui a che punto è.');
  else if (c.fine !== 'ok') {
    righe.push(`${'▰'.repeat(fatte)}${'▱'.repeat(FASI.length - fatte)} ${fatte} di ${FASI.length}`);
    if (adesso) righe.push(`${c.fine === 'ko' ? '❌ Si è fermato qui' : `${adesso.emoji} Adesso`}: <b>${adesso.nome}</b>${c.fasi[adesso.id] ? ` — <i>${esc(tronca(c.fasi[adesso.id] as string, 110))}</i>` : ''}`);
    const poi = FASI.slice(idx + 1).map((f) => f.nome);
    if (!c.fine && poi.length) righe.push(`Poi: ${poi.join(' · ')}`);
  }
  if (c.prova) righe.push(`🧪 <i>Prova: solo i primi ${c.prova} s</i>`);
  else if (c.soloRender) righe.push('🔄 <i>Stessa regia: rifaccio solo grafica e colori</i>');
  if (c.correzione) righe.push(`✏️ <i>${esc(tronca(c.correzione, 120))}</i>`);
  else if (c.brief) righe.push(`📝 <i>${esc(tronca(c.brief, 120))}</i>`);
  const chiuse = FASI.slice(0, fatte).map((f) => `✅ ${f.nome}${c.fasi[f.id] ? ` — ${esc(tronca(c.fasi[f.id] as string, 110))}` : ''}`);
  if (chiuse.length) righe.push(dettagli([...chiuse, ...(c.versione ? [`Versione: ${esc(c.versione)}`] : [])]));
  return righe.join('\n');
}
const tastiScheda = (runUrl?: string): Kb => [[tasto('📊 Stato', 'stato'), ...(runUrl ? [link('🔧 Dettagli tecnici', runUrl)] : [])]];

async function aggiornaCard(env: Env, runId: string, c: Card, runUrl?: string) {
  for (const chat of autorizzati(env)) c.msg[chat] = (await mostra(env, chat, { testo: scheda(c), tasti: tastiScheda(runUrl) }, c.msg[chat], true)) ?? c.msg[chat];
  await mem(env).scrivi(`card:${runId}`, c);
}

// la prima notizia di un giro: se l'ho avviato io da qui, adotto il messaggio "in coda"
async function cardDelGiro(env: Env, runId: string, nome: string, versione?: string, richiesto?: string): Promise<Card> {
  const esistente = await leggi<Card>(env, `card:${runId}`);
  if (esistente) return esistente;
  const pendenti = ((await leggi<Pendente[]>(env, 'pendenti')) || []).filter((p) => Date.now() - p.quando < 40 * 60000);
  // richiesto: il nome chiesto dal bot (la cartella può essere diventata "Nome (2)")
  const stesso = pendenti.findIndex((p) => [nome, richiesto].filter(Boolean).some((x) => p.nome.toLowerCase() === String(x).toLowerCase()));
  const i = stesso >= 0 ? stesso : pendenti.findIndex((p) => p.nome === ''); // avvio "prima con VAI"
  let card: Card = { nome, fasi: {}, minuti: 0, msg: {}, versione };
  if (i >= 0) {
    const p = pendenti.splice(i, 1)[0];
    card = { ...p.card, nome, inCoda: false, msg: p.msg ? { [p.chat]: p.msg } : {}, versione: p.card.versione || versione };
    // quello già saputo dal giro (dati per pubblicare, stile) resta: l'avvio aggiunge brief e scelte
    const giro = await leggi<RunMemo | string>(env, `run:${runId}`);
    await mem(env).scrivi(`run:${runId}`, {
      nome, origine: p.origine, correzione: p.card.correzione, brief: p.card.brief, azione: p.azione, secondi: p.secondi,
      ...(typeof giro === 'object' ? giro : {}),
    } satisfies RunMemo);
  }
  await mem(env).scrivi('pendenti', pendenti);
  return card;
}

// ---------- schermate ----------
async function adesso(env: Env): Promise<string> {
  const g = await giri(env);
  if (typeof g === 'string') return '⚠️ Non riesco a leggere i montaggi adesso: riprova tra un minuto.';
  const attivi = g.filter((w) => w.status !== 'completed');
  if (!attivi.length) return '💤 Nessun montaggio in corso';
  const righe: string[] = [];
  for (const a of attivi) {
    const c = await leggi<Card>(env, `card:${a.id}`);
    const min = minuti(a.run_started_at || a.created_at);
    if (!c) { righe.push(`⚙️ <b>montaggio in corso</b> · ${min} min`); continue; }
    const fase = c.corrente ? FASI.find((f) => f.id === c.corrente)?.nome : 'preparazione server';
    righe.push(`⚙️ <b>${esc(c.nome)}</b> · ${fase} · ${min} min`);
  }
  return righe.join('\n');
}

// i video mandati in chat li scarica il workflow con le chiavi Telegram (TG_API_ID, TG_API_HASH,
// TELEGRAM_BOT_TOKEN nei secret di GitHub): il workflow dice a ogni giro se ci sono (tgFile)
const fileInChatPronti = async (env: Env) => leggi<boolean>(env, 'tg_file');

// quello che aspetta Denis, letto dalla memoria: file mandati in chat e video finiti da pubblicare (mai le prove)
async function daFare(env: Env, chat: string): Promise<string[]> {
  const righe: string[] = [];
  const file = (await leggi<FileTg[]>(env, kR(chat).file)) || [];
  if (file.length) righe.push(`📥 <b>${esc((await leggi<string>(env, kR(chat).nome)) || 'Un video')}</b>: ${file.length} file ${file.length === 1 ? 'aspetta' : 'aspettano'} il via`);
  const nomi: string[] = [], laCoda = await leggiCoda(depsCoda(env)), inCoda = new Set(laCoda.map((v) => v.runId));
  for (const v of ((await leggi<VideoFatto[]>(env, 'video')) || []).filter((x) => !x.prova)) {
    const memo = await leggi<RunMemo | string>(env, `run:${v.runId}`);
    if (typeof memo === 'object' && memo.pubblica && !memo.pubblicato && !inCoda.has(v.runId) && !nomi.includes(v.nome)) nomi.push(v.nome);
  }
  if (laCoda.length) righe.push(rigaCoda(laCoda));
  if (nomi.length) righe.push(`📤 Da pubblicare: <b>${esc(tronca(nomi[0], 40))}</b>${nomi.length > 1 ? ` e ${nomi.length === 2 ? 'un altro' : `altri ${nomi.length - 1}`}` : ''}`);
  return righe;
}

async function pannello(env: Env, chat: string): Promise<Schermo> {
  const tgFile = await fileInChatPronti(env);
  return {
    testo: [
      titolo('🎬', 'Video Regista', await adesso(env)),
      ...(await daFare(env, chat)), '',
      `Monto un video da una cartella di Drive${tgFile === false ? '' : ' o dai file che mi mandi qui'} e te lo rimando finito.`,
      '<i>Per la catena completa, dalle foto ai testi, usa il bot Squadra.</i>',
    ].join('\n'),
    tasti: [
      [tasto('🆕 Nuovo video', 'nuovo', 'primary')],
      [tasto('📊 Stato', 'stato'), tasto('📤 Pubblica', 'pv')],
      ...((await leggiCoda(depsCoda(env))).length ? [[tasto('🗓 Coda di pubblicazione', 'cq')]] : []),
      [tasto('🖥 Monta sul PC', 'pc'), tasto('🎨 Stili', 'stili')],
      [tasto('📈 Social', 'soc'), tasto('🧰 Altro', 'altro')],
      [appInTelegram('📱 Apri la app')],
    ],
  };
}

async function schermoStato(env: Env): Promise<Schermo> {
  const g = await giri(env);
  const righe = [titolo('📊', 'Stato')];
  if (typeof g === 'string') righe.push(errore('Non riesco a leggere i montaggi', g));
  else {
    righe.push(await adesso(env));
    const pendenti = ((await leggi<Pendente[]>(env, 'pendenti')) || []).filter((p) => Date.now() - p.quando < 40 * 60000);
    if (pendenti.length) righe.push(`🚀 ${pendenti.length === 1 ? 'Un montaggio sta partendo' : `${pendenti.length} montaggi stanno partendo`}`);
    // i giri "a vuoto" (nessuna cartella da montare) durano ~1 min: non sono video, li nascondo
    const veri = g.filter((w) => w.status === 'completed' && (w.conclusion !== 'success' || minuti(w.run_started_at || w.created_at, w.updated_at) >= 3));
    if (veri.length) {
      const fatti: string[] = [];
      for (const w of veri.slice(0, 10)) {
        const m = await leggi<RunMemo | string>(env, `run:${w.id}`);
        const nome = typeof m === 'string' ? m : m?.nome;
        const icona = w.conclusion === 'success' ? '✅' : w.conclusion === 'cancelled' ? '⏹' : '⚠️';
        fatti.push(`${icona} <b>${esc(nome || 'Senza nome')}</b> · ${ora(w.created_at)} · ${minuti(w.run_started_at || w.created_at, w.updated_at)} min`);
      }
      righe.push('', '<b>Ultimi montaggi</b>', ...fatti.slice(0, 5), ...(fatti.length > 5 ? [dettagli(fatti.slice(5))] : []), '<i>✅ riuscito · ⚠️ non riuscito · ⏹ fermato</i>');
    }
  }
  righe.push('', `<i>Aggiornato alle ${ora(Date.now()).split(', ')[1] || ''}</i>`);
  return { testo: righe.join('\n'), tasti: [[tasto('🔄 Aggiorna', 'stato', 'primary')], [tasto('📼 Ultimi video', 'video')], [MENU]] };
}

const sel = (on: boolean, t: string) => `${on ? '● ' : '○ '}${t}`;
const DESC = {
  stabile: 'la versione di tutti i giorni',
  beta: 'le novità in prova, prima del rilascio',
  gemini: 'se è al limite passa da sola a Claude',
  claude: 'se è al limite passa da sola a Gemini',
  flash: 'veloce, legge bene le immagini, limiti alti (consigliato)',
  pro: 'ragiona meglio sui tagli; più lento, limiti giornalieri bassi',
  haiku: 'il più economico, scelte più semplici',
  sonnet: 'equilibrio tra qualità e consumi (consigliato)',
  opus: 'il più bravo, consuma molto di più',
};

// ⚙️ quattro sezioni (28/12): Stile, AI, Pubblicazione, Collegamenti
async function schermoImpostazioni(env: Env): Promise<Schermo> {
  const i = await impostazioni(env);
  const c = await collegamenti(env);
  return {
    testo: [
      titolo('⚙️', 'Impostazioni', 'Tocca una sezione per cambiarla.'), '',
      `🎨 <b>Stile di sempre</b>: ${esc(i.stile)}`,
      `🧠 <b>AI</b>: ${esc(motore(i))}`,
      `📤 <b>Pubblicazione</b>: ${PROVA[i.prova].nome}`,
      `🔗 <b>Collegamenti</b>: Instagram ${statoIg(c)} · YouTube ${statoYt(c)} · TikTok ${c.tt ? '✅' : '⚠️ da collegare'}`,
    ].join('\n'),
    tasti: [[tasto('🎨 Stile', 'stili'), tasto('🧠 AI', 'imp:ai')], [tasto('📤 Pubblicazione', 'imp:pub'), tasto('🔗 Collegamenti', 'col')], fondo('altro')],
  };
}
async function schermoImpAi(env: Env): Promise<Schermo> {
  const i = await impostazioni(env);
  return {
    testo: [
      titolo('🧠', 'AI', 'Chi sceglie i momenti e scrive i testi del video.'), '',
      `<b>Principale: ${i.ai === 'claude' ? 'Claude' : 'Gemini'}</b>\n<i>${DESC[i.ai]}</i>`, '',
      `<b>Modello di Gemini: ${NOME_GEMINI[i.gemini]}</b>\n<i>${DESC[i.gemini]}</i>`,
    ].join('\n'),
    tasti: [
      [tasto(sel(i.ai === 'gemini', 'Gemini'), 'i:ai:gemini'), tasto(sel(i.ai === 'claude', 'Claude'), 'i:ai:claude')],
      [tasto(sel(i.gemini === 'flash', 'Gemini Flash'), 'i:gemini:flash'), tasto(sel(i.gemini === 'pro', 'Gemini Pro'), 'i:gemini:pro')],
      [tasto('🔧 Avanzate', 'i:avanzate')],
      fondo('imp'),
    ],
  };
}
async function schermoImpPubblicazione(env: Env): Promise<Schermo> {
  const i = await impostazioni(env);
  return {
    testo: [
      titolo('📤', 'Pubblicazione', `Adesso: ${PROVA[i.prova].nome}.`), '',
      'Come esce il Reel su Instagram quando premi 📤 Pubblica:',
      '<b>Reel normale</b>: subito ai follower.',
      '<b>Prova, decido io</b>: prima a chi non ti segue; ai follower lo mandi tu dall\'app.',
      '<b>Prova automatica</b>: ai follower da solo, se va bene.',
      '', '<i>YouTube e TikTok non cambiano.</i>',
    ].join('\n'),
    tasti: [
      [tasto(sel(i.prova === 'no', 'Reel normale'), 'i:prova:no')],
      [tasto(sel(i.prova === 'manuale', 'Prova, decido io'), 'i:prova:manuale')],
      [tasto(sel(i.prova === 'auto', 'Prova automatica'), 'i:prova:auto')],
      fondo('imp'),
    ],
  };
}

// ---------- collegamenti per 📤 Pubblica ----------
// Instagram: la chiave la custodisce il bot (secret IG_TOKEN, poi rinnovata ogni settimana).
// YouTube: i secret sono su GitHub, il workflow dice a ogni giro se ci sono (undefined = non ancora saputo).
// ttBozza: la nostra app può mandare bozze; ttDiretto: c'è la chiave di Buffer. tt: almeno una delle due
type Collegamenti = { ig: boolean; igRinnovata?: number; yt?: boolean; tt?: boolean; ttBozza?: boolean; ttDiretto?: boolean };
async function collegamenti(env: Env): Promise<Collegamenti> {
  const chiave = await leggi<ChiaveIg>(env, 'ig_token');
  // TikTok: collegato con il permesso di caricare (video.upload) e con l'accesso non scaduto
  const tt = await leggi<ChiaveTikTok>(env, K_TT);
  const ttPronto = Boolean(tt && String(tt.scope || '').split(',').includes('video.upload') && tt.refreshScade > Date.now());
  return { ig: Boolean(chiave?.token || env.IG_TOKEN), igRinnovata: chiave?.rinnovata, yt: await leggi<boolean>(env, 'yt_pronto'), tt: ttPronto || Boolean(env.BUFFER_API_KEY), ttBozza: ttPronto, ttDiretto: Boolean(env.BUFFER_API_KEY) };
}
const statoIg = (c: Collegamenti) => (c.ig ? '✅' : '⚠️ da collegare');
const statoYt = (c: Collegamenti) => (c.yt ? '✅' : c.yt === false ? '⚠️ da collegare' : '❔ da verificare');

async function schermoCollegamenti(env: Env, runId?: string): Promise<Schermo> {
  const c = await collegamenti(env);
  const richiesto = (await leggi<number>(env, 'elenco_richiesto')) || 0;
  const verifica = Date.now() - richiesto < 3 * 60000;
  const stato = (si: boolean | undefined, come = '') => (si ? `✅ collegato${come}` : si === false ? '⚠️ da collegare' : '❔ da verificare: premi 🔄');
  return {
    testo: [
      titolo('🔗', 'Collegamenti', verifica ? '⏳ Controllo YouTube, circa un minuto…' : 'Si fanno una volta sola. Tocca un riquadro per i passi.'), '',
      `📸 <b>Instagram</b>: ${stato(c.ig, c.igRinnovata ? ` (chiave rinnovata il ${ora(c.igRinnovata).split(',')[0]})` : '')}`,
      dettagli([
        '1. Account Instagram <b>professionale</b> (creator o business).',
        '2. developers.facebook.com → la tua app → Instagram → <i>API setup with Instagram business login</i> → <b>Generate token</b>.',
        '3. Cloudflare → Workers → <code>regista-telegram</code> → Settings → Variables and Secrets → secret <code>IG_TOKEN</code> con quella chiave.',
        'Poi la rinnovo io ogni settimana.',
      ]),
      `▶️ <b>YouTube</b>: ${stato(c.yt)}`,
      dettagli([
        '1. console.cloud.google.com → nuovo progetto → abilita <b>YouTube Data API v3</b> e <b>YouTube Analytics API</b> (per i 🏆 risultati).',
        '2. Schermata di consenso OAuth: esterna, stato <b>In production</b>.',
        '3. Credenziali → ID client OAuth <i>Applicazione web</i>, URI di reindirizzamento <code>https://developers.google.com/oauthplayground</code>.',
        '4. OAuth Playground → ⚙️ <i>Use your own OAuth credentials</i> → incolla tutti e tre gli scope, separati da uno spazio: <code>https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly</code> → Authorize → <i>Exchange authorization code for tokens</i> → copia il <b>refresh token</b>.',
        '5. GitHub → Settings → Secrets → Actions: <code>YT_CLIENT_ID</code>, <code>YT_CLIENT_SECRET</code>, <code>YT_REFRESH_TOKEN</code>.',
        'Finché Google non verifica l\'app, YouTube tiene i video privati: li rendi pubblici da YouTube Studio.',
      ]),
      `🎵 <b>TikTok</b>: ${c.ttDiretto ? '✅ pubblica davvero, con Buffer' : c.tt ? '✅ solo bozze (arrivano nella posta della tua app)' : '⚠️ da collegare: tocca 🎵 TikTok e usa il link (serve il permesso di caricare video)'}`,
      ...(c.ttDiretto ? [] : [dettagli([
        'Per pubblicare davvero, senza bozza (gratis):',
        '1. buffer.com → crea un account gratuito → Channels → collega TikTok.',
        '2. Buffer → Settings → API → crea una chiave con <b>tutti i permessi</b>.',
        '3. Cloudflare → Workers → <code>regista-telegram</code> → Settings → Variables and Secrets → secret <code>BUFFER_API_KEY</code> con quella chiave.',
      ])]),
    ].join('\n'),
    tasti: [
      [tasto('🔄 Verifica YouTube', runId ? `colv:${runId}` : 'colv'), tasto('🎵 TikTok', 'tiktok')],
      [link('📸 Meta for Developers', 'https://developers.facebook.com/apps/'), link('☁️ Cloudflare', 'https://dash.cloudflare.com/')],
      [link('▶️ Google Cloud', 'https://console.cloud.google.com/apis/library/youtube.googleapis.com'), link('🔑 OAuth Playground', 'https://developers.google.com/oauthplayground')],
      [link('🔐 Chiavi su GitHub', `https://github.com/${env.GITHUB_REPO}/settings/secrets/actions`)],
      fondo(runId ? `pubr:${runId}` : 'imp'),
    ],
  };
}

// ---------- 🎨 stili ----------
async function schermoStili(env: Env): Promise<Schermo> {
  const imp = await impostazioni(env);
  const c = await leggi<Cartelle>(env, 'cartelle');
  const richiesto = (await leggi<number>(env, 'elenco_richiesto')) || 0;
  const aggiorno = Date.now() - richiesto < 3 * 60000 && (!c || c.aggiornato < richiesto);
  const tutti = tuttiStili();
  return {
    testo: [
      titolo('🎨', 'Stili', `Di sempre: <b>${esc(imp.stile)}</b>. Tocca uno stile per cambiarlo.`), '',
      ...tutti.map((x) => `${x.tasto}${x.nome === imp.stile ? ' ⭐' : ''}\n<i>${esc(tronca(cosaFa(x), 150))}</i>`), '',
      dettagli([
        '⭐ = lo propongo in ogni nuovo montaggio.',
        `🎬 <b>Su un video già fatto</b>: tocca 🎨 Cambia stile sotto il video. C'è una prova di ${PROVA_S} s prima del video intero.`,
        '✨ <b>Stile nuovo</b>: su Drive copia <i>_Modello nuovo stile</i> dentro Stili, rinominala e compila <code>stile.txt</code>. La riga <i>Quando usarlo</i> diventa la descrizione qui.',
      ]),
      ...(aggiorno ? ['⏳ <i>Aggiorno l\'elenco, circa un minuto…</i>'] : c ? [`<i>Elenco di Drive delle ${ora(c.aggiornato).split(', ')[1]}</i>`] : []),
    ].join('\n'),
    tasti: [
      ...tutti.map((x) => {
        const id = infoStile(x.nome)?.id;
        return [tasto(sel(x.nome === imp.stile, x.tasto), `st:def:${x.nome}`), ...(id ? [link('📂 Drive', cartellaDrive(id))] : [])];
      }),
      [link('📂 Cartella Stili', URL_STILI), tasto('🔄 Aggiorna', 'st:agg')],
      fondo('imp'),
    ],
  };
}

// ---------- 📼 ultimi video ----------
// Ogni video finito (anche le prove) resta qui: dall'elenco lo si rimanda giù in chat con i suoi
// tasti, senza cercarlo tra i messaggi. video/foto: file_id di Telegram, si rimanda all'istante.
type VideoFatto = {
  runId: string; nome: string; file?: string; stile?: string; durata?: number; prova?: number; link?: string;
  runUrl?: string; quando: number; video?: string; foto?: string; corpo: string; sfida?: boolean;
};
const MAX_VIDEO = 12;
const versioneDi = (nome: string, file?: string, prova?: number) =>
  (prova ? `prova ${prova} s` : file ? file.replace(/\.mp4$/i, '').replace(`${nome} - `, '') : 'FINALE');
async function ricordaVideo(env: Env, v: VideoFatto) {
  if (v.runId) await mem(env).inCima('video', v, MAX_VIDEO);
  if (v.runId && !v.prova) await togliVecchi(depsCoda(env), v.nome, v.runId);
}

async function schermoVideo(env: Env, quale = 0): Promise<Schermo> {
  const elenco = (await leggi<VideoFatto[]>(env, 'video')) || [];
  if (!elenco.length) {
    return {
      testo: vuoto('📼', 'Ultimi video', 'Ogni video finito compare qui, pronto da pubblicare o da correggere.\n<i>Quelli vecchi sono su Drive.</i>'),
      tasti: [[tasto('🆕 Nuovo video', 'nuovo', 'primary')], [link('📂 Fatti', URL_98)], [MENU]],
    };
  }
  const p = pagina(elenco, quale, 'video:', 6);
  const righe: string[] = [];
  const tasti: Kb = [];
  for (const v of p.voci) {
    const memo = await leggi<RunMemo | string>(env, `run:${v.runId}`);
    const uscito = typeof memo === 'object' ? memo.pubblicato : undefined;
    const icona = v.prova ? '🧪' : '🎬';
    const versione = versioneDi(v.nome, v.file, v.prova);
    const stato = v.prova ? 'prova' : uscito === 'in corso' ? '⏳ in pubblicazione' : uscito ? '✅ pubblicato' : 'non pubblicato';
    righe.push(`${icona} <b>${esc(v.nome)}</b> · ${stato}\n<i>${v.prova ? '' : `${esc(versione)} · `}${v.stile ? `${esc(v.stile)} · ` : ''}${ora(v.quando)}</i>`);
    tasti.push([tasto(`${icona} ${tronca(`${v.nome} · ${versione}`, 42)}`, `vid:${v.runId}`)]);
  }
  return {
    testo: [titolo('📼', 'Ultimi video', `${p.dove ? `${elenco.length} video, ${p.dove}. ` : ''}Tocca un video: te lo rimando qui sotto con i suoi tasti.`), '', ...righe].join('\n'),
    tasti: [...tasti, p.tasti, [link('📂 Fatti', URL_98)], [MENU]],
  };
}

async function rimandaVideo(env: Env, chat: string, v: VideoFatto) {
  const tasti = tastiRisultato(v.runId, v.runUrl, { prova: v.prova, stile: v.stile, link: v.link, sfida: v.sfida });
  if (v.video || v.foto) {
    const r = await tg(env, v.video ? 'sendVideo' : 'sendPhoto', {
      chat_id: chat, [v.video ? 'video' : 'photo']: v.video || v.foto, caption: v.corpo, parse_mode: 'HTML', reply_markup: tastiera(tasti),
    });
    if (r.ok) return;
  }
  await invia(env, chat, { testo: v.corpo, tasti });
}

async function schermoAvanzate(env: Env): Promise<Schermo> {
  const i = await impostazioni(env);
  return {
    testo: [
      titolo('🔧', 'Avanzate', 'Di solito non servono.'), '',
      `<b>Versione del montaggio: ${i.versione === 'beta' ? 'Beta' : 'Stabile'}</b>\n<i>${DESC[i.versione]}</i>`, '',
      `<b>Modello di Claude: ${NOME_MODELLO[i.modello]}</b>\n<i>${DESC[i.modello]}</i>`,
    ].join('\n'),
    tasti: [
      [tasto(sel(i.versione === 'stabile', 'Stabile'), 'i:versione:stabile'), tasto(sel(i.versione === 'beta', 'Beta'), 'i:versione:beta')],
      ...aCoppie([tasto(sel(i.modello === 'haiku', 'Haiku'), 'i:modello:haiku'), tasto(sel(i.modello === 'sonnet', 'Sonnet'), 'i:modello:sonnet'), tasto(sel(i.modello === 'opus', 'Opus'), 'i:modello:opus')]),
      fondo('imp:ai'),
    ],
  };
}

// ❓ la guida: un indice, ogni voce apre la sua sezione nello stesso messaggio (28/12)
const SEZIONI_GUIDA: Record<string, { tasto: string; righe: string[]; tasti?: Kb }> = {
  girato: { tasto: '📂 Il girato', righe: [
    '📂 <b>Su Drive</b>: <code>05 · Archivio/Prodotto/</code> con tutte le clip (iPhone, Sony, Insta360, B-roll, audio del microfono). A fine montaggio le metto in <code>B-roll</code>, riusati nei video dopo, e <code>Parlato</code>.',
    '📥 <b>In chat</b>: mandami i file come <b>File</b> (📎 → File, così non vengono compressi), col nome del video come didascalia.',
    '⚡ <b>VAI</b>: un file con questo nome segna la cartella. Non parte da sola: da 🆕 Nuovo video, «Tutte con VAI» le monta tutte.',
    '🎙 <b>Audio</b>: microfono esterno, poi Insta360, iPhone, Sony. Le camere si sincronizzano da sole.',
    '🎨 <b>Colori</b>: non li tocco. Se il girato è in log scrivilo nelle note: «i-Log» o «s-Log».',
  ] },
  montaggio: { tasto: '🎬 Il montaggio', righe: [
    '🆕 <b>Nuovo video</b>: cartella, stile, serie, poi 🚀 Avvia. Sponsor, durata, tono, giudizio e note sono facoltativi: dal riepilogo, ⚙️ Altre opzioni.',
    '✍️ <b>Più veloce</b>: scrivimi il nome della cartella e ti propongo di montarla. Oppure un vocale con quello che vuoi.',
    '📦 <b>Più video</b>: scegli tante cartelle e uno stile, partono insieme.',
    '🖥 <b>Sul PC</b>: /pc monta in DaVinci sul PC di casa, anche se dorme.',
    '🎙️ <b>Un solo video nella cartella = discorso</b>: tengo tutto il parlato in ordine e alla durata vera (anche 4–5 min). Tolgo solo pause, false partenze e ripetizioni, poi colore e scritte dello stile. Per la regia normale scegli una durata o scrivi <i>regia completa</i> nelle note.',
    '🏁 <b>Giudizio finale</b>: solo se lo dai tu, nel video o nel riepilogo, con le tue parole.',
    '⏳ La scheda si aggiorna da sola: 10–30 minuti.',
  ], tasti: [[tasto('🆕 Nuovo video', 'nuovo')]] },
  finito: { tasto: '📼 Il video finito', righe: [
    '📤 <b>Pubblica</b> dal menu: scegli un video qualsiasi (bot, PC, archivio) e ti preparo copertina 9:16 e testo.',
    '✅ <b>Poi</b>: Instagram, YouTube Shorts e bozza TikTok. Prima ti mostro didascalia e titolo, che puoi cambiare. Poi ti mando i link, e il video passa in 03 · Da pubblicare.',
    '🗓 <b>Coda</b> (/coda): scegli più video, li approvi insieme ed escono da soli nei giorni e negli orari che vuoi. Quelli con prodotto: su TikTok aspettano un tuo tocco.',
    '✏️ <b>Correggi</b>: scrivi cosa cambiare.',
    `🎨 <b>Cambia stile</b>: stessa regia, altro stile. Prima 🧪 una prova dei primi ${PROVA_S} s, poi 🎬 il video intero se ti piace.`,
    '👍 <b>Approva</b>: segna che va bene.',
    '➕ <b>Altre azioni</b>: 🔄 Rifai solo la grafica (stessa regia, pochi minuti) e 🔁 Rifai da zero.',
    '📼 <b>Ultimi video</b>: tutti i video finiti, anche le prove. Toccane uno: te lo rimando con i suoi tasti.',
    '📸 Come esce il Reel si sceglie in ⚙️ Impostazioni → 📤 Pubblicazione. Gli account, una volta sola, in 🔗 Collegamenti.',
  ], tasti: [[tasto('📼 Ultimi video', 'video')]] },
  stili: { tasto: '🎨 Stili nuovi', righe: [
    'Senza codice: su Drive, in <code>12 · Risorse/Stili</code>, copia la cartella <i>_Modello nuovo stile</i> e rinominala (es. <i>Narrativo</i>). Dentro trovi:',
    '• <code>stile.txt</code>: font, colori, sottotitoli, look, musica, indicazioni per la regia',
    '• <code>asset/</code>: tuoi font .ttf/.otf, musiche .mp3, LUT .cube',
    '• <code>esempi/</code>: video di riferimento',
    'Compare in 🎨 Stili con ✨ dopo 🔄 Aggiorna. Per cambiarlo modifichi <code>stile.txt</code>.',
  ], tasti: [[tasto('🎨 Stili', 'stili')]] },
  chat: { tasto: '📥 Video in chat', righe: [
    'Per mandarmi i video qui serve un\'attivazione, una volta sola:',
    '1. Su my.telegram.org → API development tools crea un\'app e copia <i>api_id</i> e <i>api_hash</i>.',
    '2. Su GitHub (DenLeone/video-regista → Settings → Secrets and variables → Actions) aggiungi <code>TG_API_ID</code>, <code>TG_API_HASH</code> e <code>TELEGRAM_BOT_TOKEN</code> (il token del bot da @BotFather).',
  ] },
  comandi: { tasto: '⌨️ Tutti i comandi', righe: [
    '<b>Video</b>: /menu · /nuovo · /stato · /pubblica · /coda · /video · /stili · /annulla',
    '<b>PC di casa</b>: /pc · /sveglia · /sospendi',
    '<b>Social</b>: /risultati · /social · /commenti · /report · /radar · /tiktok',
    '<b>Altro</b>: /altro · /motion · /impostazioni · /app · /aiuto', '',
    '<code>/monta Nome | indicazioni</code>: avvio rapido con lo stile di sempre, o <code>Stile: blackden-v1</code> nelle indicazioni.',
    '<code>/pc bottiglia, 45 secondi</code>: monta sul PC tutto in una riga.',
  ] },
};
const GUIDA: Schermo = {
  testo: `${titolo('❓', 'Guida', 'Qui monti e pubblichi i video. Tocca un argomento.')}\n\nPer cartelle, idee, caroselli e testi c'è l'altro bot, <b>Squadra</b>.`,
  tasti: [...aCoppie(Object.entries(SEZIONI_GUIDA).map(([k, x]) => tasto(x.tasto, `g:${k}`))), fondo('altro')],
};
const sezioneGuida = (quale: string): Schermo => {
  const x = SEZIONI_GUIDA[quale];
  if (!x) return GUIDA;
  const [emoji, ...nome] = x.tasto.split(' ');
  return { testo: `${titolo(emoji, nome.join(' '))}\n\n${x.righe.join('\n')}`, tasti: [...(x.tasti || []), fondo('guida')] };
};

// ---------- nuovo montaggio: passi ----------
// Percorso veloce: cartella → stile → riepilogo con 🚀 Avvia. Sponsor, durata, tono, giudizio,
// note e tavola si aprono dal riepilogo, solo quando servono.
type Brief = {
  cartella?: string; scritta?: string; stile?: string; sponsor?: string; durata?: string; tono?: string;
  giudizio?: string; tavola?: string; note?: string; telegram?: boolean; confronta?: string[];
  senzaTagli?: boolean; // ✂️ il girato resta intero, la regia fa solo la grafica (16/11)
  serie?: string; // blackden-v1 (10/12): GOD MODE, FERMATELO, VALE I SOLDI? ('' = la sceglie la regia)
  formato?: ScelteFormato; // 📐 uscita dei video orizzontali: 16:9 o 4:3 (9:16 = verticale, nessun parametro)
  carosello?: boolean; // 🗂 carosello «Parte 2» il giorno dopo: la didascalia rimanda alle prove
  sfida?: boolean; // 🥊 tre aperture dello stesso video da provare su Instagram (src/sfida.ts)
};
// Le 3 serie fisse dei Reel (blackden-v1): stessi nomi di SERIE in editoriale/tema.ts
export const SERIE_REEL = ['GOD MODE', 'FERMATELO', 'VALE I SOLDI?'] as const;
type Passo = 'cartella' | 'stile' | 'serie' | 'sponsor' | 'sponsor_testo' | 'durata' | 'tono' | 'giudizio' | 'tavola' | 'note' | 'formato' | 'riepilogo' | 'confronta' | 'opzioni';
type Attesa =
  | AttesaMotion
  | AttesaPc
  | AttesaSorter
  | AttesaScegli
  | AttesaCoda
  | { tipo: 'nuovo'; passo: Passo; dati: Brief; msg?: number; modifica?: boolean; pagina?: number }
  | { tipo: 'lotto'; scelte: string[]; stile?: string; msg?: number; pagina?: number }
  | { tipo: 'nome_raccolta'; poi: 'subito' | 'domande' | 'scheda'; msg?: number }
  | { tipo: 'correzione'; nome: string; runId?: string; msg?: number }
  | { tipo: 'didascalia'; runId: string; campo: 'didascalia' | 'titolo'; msg?: number }
  // nome di una cartella scritto senza domande in sospeso: "La monto?"
  | { tipo: 'rapido'; cartella: string; msg?: number }
  // risposta scritta da Denis a un commento di Instagram (✏️)
  | { tipo: 'commento'; id: string; msg?: number }
  // schermata da ridisegnare quando arriva l'elenco aggiornato dal workflow (stili, secret YouTube)
  | { tipo: 'schermo'; quale: 'stili' | 'collegamenti'; runId?: string; msg?: number };
// ✨ Motion: aspetto i testi per il modello scelto (righe: testo, sotto, invito)
type AttesaMotion = { tipo: 'motion'; modello: ModelloMotion; msg?: number; correggi?: boolean };
const kAttesa = (chat: string) => `attesa:${chat}`;

// ---------- ✨ Motion (motion.yml + scripts/motion.mjs) ----------
type ModelloMotion = 'luce' | 'intro' | 'codice' | 'titolo' | 'idea';
type TestiMotion = { testo: string; sotto?: string; invito?: string; correzione?: string; base?: string };
// ✍️ ultima animazione scritta dall'AI per questa chat: serve a ✏️ Correggi
type UltimaIdea = { prompt: string; codice?: string; formato?: string };
const kUltimaIdea = (chat: string) => `motion-ultima:${chat}`;
type SceltaMotion = { modello: ModelloMotion; testi: TestiMotion };
const kMotion = (chat: string) => `motion:${chat}`;
const MODELLI_MOTION: Record<ModelloMotion, { nome: string; cosa: string; righe: string[]; esempio: string }> = {
  luce: { nome: '✨ Logo che si accende', cosa: 'chiusura di 4–5 s: la scritta si accende d\'argento, poi linea, firma e invito', righe: ['nome o logo', 'firma (es. @itsblackden)', 'invito (es. Seguimi per altri prodotti.)'], esempio: 'BlackDen\n@itsblackden\nSeguimi per altri prodotti.' },
  intro: { nome: '🌟 Intro in una lama di luce', cosa: 'apertura di 2 s: la scritta emerge e una lama di luce riempie lo schermo (il video parte dal bianco)', righe: ['nome o titolo'], esempio: 'BlackDen' },
  codice: { nome: '💻 Dal codice al logo', cosa: '5,5 s: il codice si scrive, la parola vola al centro e diventa il logo', righe: ['nome o logo', 'firma (facoltativa)'], esempio: 'BlackDen\n@itsblackden' },
  idea: { nome: '✍️ Descrivi tu', cosa: 'scrivi o detta l\'animazione che vuoi: l\'AI la prepara e la controlla da sola (5–10 min)', righe: ['la tua idea, con tutti i dettagli: sfondo, oggetti, movimenti, testi, atmosfera'], esempio: 'Sfondo verde fluo con linee bianche tenui e sfocate. Al centro una cartella in vetro liquido con inciso un logo musicale. Un cursore ci clicca sopra e ne escono tre album che si mettono in fila, con un alone di luce, e continuano a ondeggiare piano.' },
  titolo: { nome: '🔤 Titolo animato', cosa: '4 s: titolo grande parola per parola (fino a 3 righe) e una riga sotto', righe: ['titolo', 'riga sotto (facoltativa)'], esempio: 'Ho testato il caricabatterie più piccolo del mondo\nSpoiler: non è quello che pensi' },
};
const MOTION_BLACKDEN = 'BlackDen\n@itsblackden\nSeguimi per altri prodotti.';
// una riga per campo, nell'ordine del modello
function testiMotion(modello: ModelloMotion, testo: string): TestiMotion {
  if (modello === 'idea') return { testo: testo.trim().slice(0, 1500) || 'Logo BlackDen che si accende' };
  const r = testo.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const t: TestiMotion = { testo: (r[0] || 'BlackDen').slice(0, modello === 'titolo' ? 60 : 28) };
  if (modello !== 'intro' && r[1]) t.sotto = r[1].slice(0, 40);
  if (modello === 'luce' && r[2]) t.invito = r[2].slice(0, 48);
  return t;
}
const SCHERMO_MOTION: Schermo = {
  testo: [titolo('✨', 'Motion', 'Loghi e titoli animati. Scegli il modello, poi scrivi i testi.'),
    ...Object.values(MODELLI_MOTION).map((m) => `<b>${m.nome}</b>\n<i>${m.cosa}</i>`),
    '<i>⚡ BlackDen: parte coi tuoi testi già pronti.</i>'].join('\n\n'),
  tasti: [
    [tasto('✨ Logo luce', 'mo:m:luce'), tasto('⚡ BlackDen', 'mo:q:luce')],
    [tasto('🌟 Intro', 'mo:m:intro'), tasto('⚡ BlackDen', 'mo:q:intro')],
    [tasto('💻 Dal codice', 'mo:m:codice'), tasto('⚡ BlackDen', 'mo:q:codice')],
    [tasto('🔤 Titolo animato', 'mo:m:titolo'), tasto('✍️ Descrivi tu', 'mo:m:idea')],
    fondo('altro'),
  ],
};
// 🧰 Altro (25/11): quello che serve ogni tanto, con guida e cartelle di Drive
const SCHERMO_ALTRO: Schermo = {
  testo: [titolo('🧰', 'Altro'), '',
    '📦 <b>Più video</b>: tante cartelle, partono insieme',
    '🎞 <b>Documentario</b>: video lungo in più capitoli, o 3 reel da un video lungo',
    '✨ <b>Motion</b>: loghi e titoli animati',
    '🗂 <b>Ordina girato</b>: riconosce i file di 05 · Archivio e li mette in cartelle, dopo il tuo ok',
    '🌙 <b>Regista di notte</b>: trova storie nel girato mai montato, al mattino trovi i Reel',
    '⚙️ <b>Impostazioni</b>: stile di sempre, AI, pubblicazione, collegamenti',
    '❓ <b>Guida</b>: come funziona e tutti i comandi'].join('\n'),
  tasti: [
    [tasto('📦 Più video', 'lotto'), tasto('🎞 Documentario', 'doc')],
    [tasto('✨ Motion', 'mo'), tasto('⚙️ Impostazioni', 'imp')],
    [tasto('🗂 Ordina girato', 'so'), tasto('🌙 Regista di notte', 'nt')],
    [tasto('❓ Guida', 'guida')],
    [link('📂 Da editare', URL_97), link('📂 Fatti', URL_98)],
    [MENU],
  ],
};
// 📈 Social (28/12): prima il tasto faceva partire subito il piano (un minuto); ora si sceglie. «social» nei vecchi messaggi fa come prima
const SCHERMO_SOCIAL: Schermo = {
  testo: [titolo('📈', 'Social'), '',
    '🏆 <b>Risultati</b>: quali ganci, durate, argomenti e copertine funzionano. Arrivano da soli il lunedì mattina',
    '📊 <b>Piano di oggi</b>: i numeri di Instagram e TikTok e cosa fare (circa un minuto)',
    '💬 <b>Commenti</b>: i nuovi su Instagram, con la risposta pronta',
    '📈 <b>Report</b>: la settimana raccontata dall\'AI: domande nei commenti, orari, radar (circa un minuto)',
    '🛰 <b>Radar</b>: gli account che tieni d\'occhio',
    '🎵 <b>TikTok</b>: collega l\'account per numeri e bozze'].join('\n'),
  tasti: [
    [tasto('🏆 Risultati', 'ri', 'primary'), tasto('📊 Piano di oggi', 'social')],
    [tasto('💬 Commenti', 'commenti'), tasto('📈 Report', 'report')],
    [tasto('🛰 Radar', 'radar'), tasto('🎵 TikTok', 'tiktok')],
    [MENU],
  ],
};
function schermoTestiMotion(modello: ModelloMotion): Schermo {
  const m = MODELLI_MOTION[modello];
  return {
    testo: `<b>${m.nome}</b>\n<i>${m.cosa}</i>\n\n✏️ ${modello === 'idea' ? 'Scrivimi' : 'Scrivimi i testi, <b>una riga per cosa</b>'}:\n${m.righe.map((r, i) => `${i + 1}. ${r}`).join('\n')}\n\nEsempio:\n<code>${esc(m.esempio)}</code>`,
    tasti: [[tasto('◀️ Indietro', 'mo'), ANNULLA]],
  };
}
function schermoFormatoMotion(modello: ModelloMotion, t: TestiMotion): Schermo {
  if (modello === 'idea') return {
    testo: [`<b>${MODELLI_MOTION.idea.nome}</b>`, '', `💡 <i>${esc(tronca(t.testo, 600))}</i>`, ...(t.correzione ? [`✏️ <b>${esc(t.correzione)}</b>`] : []), '',
      'Che formato?', '<i>Ci vogliono 5–10 minuti. Poi puoi ✏️ correggerla.</i>'].join('\n'),
    tasti: [[tasto('📱 Verticale', `mo:f:idea:v:1080`), tasto('🖥 Orizzontale', `mo:f:idea:o:1080`)], fondo('mo')],
  };
  const righe = [`<b>${MODELLI_MOTION[modello].nome}</b>`, '', `🔤 <b>${esc(t.testo)}</b>`, ...(t.sotto ? [`✍️ ${esc(t.sotto)}`] : []), ...(t.invito ? [`👉 ${esc(t.invito)}`] : []), '',
    'Che formato?', '<i>1080 basta per Reels e TikTok (3–6 min). 4K per YouTube (10–25 min).</i>'];
  return {
    testo: righe.join('\n'),
    tasti: [
      [tasto('📱 Verticale', `mo:f:${modello}:v:1080`), tasto('🖥 Orizzontale', `mo:f:${modello}:o:1080`)],
      [tasto('📱 Verticale 4K', `mo:f:${modello}:v:4k`), tasto('🖥 Orizzontale 4K', `mo:f:${modello}:o:4k`)],
      [tasto('✏️ Cambia testi', `mo:m:${modello}`)],
      fondo('mo'),
    ],
  };
}
const ORDINE: Passo[] = ['cartella', 'stile', 'serie', 'riepilogo'];
// primo passo dei video mandati in chat (la cartella è già il nome dato al bot)
const PRIMO_TELEGRAM: Passo = 'stile';
const A_TESTO: Passo[] = ['cartella', 'sponsor_testo', 'giudizio', 'tavola', 'note'];
// la tavola esiste solo nel Blueprint
const conTavola = (d: Brief, stileBase: string) => (d.stile || stileBase) === 'Blueprint';
type Cartelle = { elenco: string[]; vai: string[]; aggiornato: number };
// cartelle di 01 (dalla più recente, ordine del workflow): erano 12, e le nuove non si vedevano (21/11). Dal 28/12 a pagine
const MAX_CARTELLE_LOTTO = 40;

// nome scritto a mano: le cartelle più simili dell'elenco ("Giacca autunno" → "Giacca autunnale")
const normNome = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
function distanza(a: string, b: string) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prec = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prec + (a[i - 1] === b[j - 1] ? 0 : 1));
      prec = t;
    }
  }
  return d[b.length];
}
function simili(nome: string, elenco: string[]): string[] {
  const n = normNome(nome);
  return elenco.map((x) => ({ x, d: normNome(x).includes(n) || n.includes(normNome(x)) ? 0 : distanza(normNome(x), n) }))
    .filter((c) => c.d <= Math.max(3, n.length / 3)).sort((p, q) => p.d - q.d).slice(0, 3).map((c) => c.x);
}

// L'elenco di 01 · Da editare arriva dal workflow. Se è vecchio lo chiedo da solo (giro "elenco" ≈1 min)
// e, quando arriva, aggiorno le schermate aperte che lo mostrano.
async function richiediElenco(env: Env, chat: string, forza = false): Promise<boolean> {
  const c = await leggi<Cartelle>(env, 'cartelle');
  const richiesto = (await leggi<number>(env, 'elenco_richiesto')) || 0;
  const inAttesa = new Set((await leggi<string[]>(env, 'attesa_elenco')) || []);
  inAttesa.add(chat);
  await mem(env).scrivi('attesa_elenco', [...inAttesa]);
  if (!forza && c && Date.now() - c.aggiornato < 10 * 60000) return false;
  if (Date.now() - richiesto < 3 * 60000) return true; // già chiesto da poco
  const imp = await impostazioni(env);
  const r = await dispatch(env, RAMO[imp.versione], { azione: 'elenco' });
  if (r.status !== 204) return false;
  await mem(env).scrivi('elenco_richiesto', Date.now());
  return true;
}
async function infoElenco(env: Env): Promise<string> {
  const c = await leggi<Cartelle>(env, 'cartelle');
  const richiesto = (await leggi<number>(env, 'elenco_richiesto')) || 0;
  const aggiorna = Date.now() - richiesto < 3 * 60000 && (!c || c.aggiornato < richiesto) ? ' · ⏳ aggiorno l\'elenco…' : '';
  return c ? `<i>01 · Da editare alle ${ora(c.aggiornato).split(', ')[1]} · ⚡ = ha il file VAI${aggiorna}</i>`
    : `<i>${aggiorna ? '⏳ Recupero l\'elenco delle cartelle (≈1 min)…' : 'Elenco non disponibile: premi Aggiorna o scrivi il nome.'}</i>`;
}

// ---------- più video insieme ----------
async function schermoLotto(env: Env, a: Attesa & { tipo: 'lotto' }): Promise<Schermo> {
  const c = await leggi<Cartelle>(env, 'cartelle');
  const stile = a.stile || (await impostazioni(env)).stile;
  const elenco = (c?.elenco || []).slice(0, MAX_CARTELLE_LOTTO);
  const p = pagina(elenco, a.pagina, 'l:p:', 8);
  const n = a.scelte.length;
  return {
    testo: [
      titolo('📦', 'Più video insieme', n ? `${n} ${n === 1 ? 'scelta' : 'scelte'} · stile <b>${esc(stile)}</b>` : 'Tocca le cartelle da montare.'), '',
      ...(n ? [esc(tronca(a.scelte.join(' · '), 400)), ''] : []),
      'Partono insieme, ognuna con la sua scheda.',
      ...(p.dove ? [`${elenco.length} cartelle, ${p.dove}.`] : []),
      '<i>Per indicazioni su un solo video: un <code>brief.txt</code> nella sua cartella.</i>',
      '', await infoElenco(env),
    ].join('\n'),
    tasti: [
      ...(n ? [[tasto(`🚀 Avvia ${n} ${n === 1 ? 'montaggio' : 'montaggi'}`, 'l:avvia', 'primary')]] : []),
      ...p.voci.map((x, i) => [tasto(`${a.scelte.includes(x) ? '✅' : '⬜'} ${c?.vai.includes(x) ? '⚡ ' : ''}${tronca(x, 34)}`, `l:t:${p.inizio + i}`)]),
      p.tasti,
      ...(elenco.length ? [[tasto('☑️ Tutte', 'l:tutte'), tasto('⬜ Nessuna', 'l:nessuna')]] : []),
      ...righeStili((x) => tasto(sel(stile === x.nome, x.tasto), `l:s:${x.nome}`)),
      [tasto('🔄 Aggiorna elenco', 'l:aggiorna')],
      [tasto('◀️ Indietro', 'altro'), ANNULLA],
    ],
  };
}
async function mostraLotto(env: Env, chat: string, a: Attesa & { tipo: 'lotto' }, msgId?: number) {
  await richiediElenco(env, chat);
  a.msg = await mostra(env, chat, await schermoLotto(env, a), msgId ?? a.msg);
  await mem(env).scrivi(kAttesa(chat), a);
}

function testata(a: Attesa & { tipo: 'nuovo' }) {
  const i = ORDINE.indexOf(a.passo);
  const nome = a.dati.cartella ? esc(a.dati.cartella) : '';
  if (a.modifica || i < 0 || a.passo === 'riepilogo') return titolo('🆕', 'Nuovo video', nome);
  const tot = a.dati.telegram ? 2 : 3, n = a.dati.telegram ? Math.max(1, i) : i + 1;
  return titolo('🆕', 'Nuovo video', `Passo ${n} di ${tot}${nome ? ` · ${nome}` : ''}`);
}
// in ogni passo si torna indietro; dal primo si esce con Annulla
const nav = (a: Attesa & { tipo: 'nuovo' }): Button[] => {
  const primo = a.passo === 'cartella' || (a.passo === 'stile' && a.dati.telegram);
  const dove = a.modifica || a.passo === 'confronta' || a.passo === 'opzioni' ? 'w:riepilogo' : primo ? '' : 'w:indietro';
  return [...(dove ? [tasto('◀️ Indietro', dove)] : []), ANNULLA];
};

function riassunto(d: Brief, imp: Imp): string {
  const opz = [
    d.carosello ? '🗂 carosello domani' : '',
    d.sfida ? '🥊 sfida dei ganci: 3 aperture, qualche minuto in più' : '',
    d.sponsor ? `💰 ${esc(d.sponsor)}` : '',
    d.durata ? `⏱ ${esc(d.durata)}` : '',
    d.tono ? `🎭 ${esc(d.tono)}` : '',
    d.giudizio ? `🏁 ${d.giudizio === '-' ? 'nessuna scritta' : esc(d.giudizio)}` : '',
    d.tavola && conTavola(d, imp.stile) ? `📐 ${esc(d.tavola)}` : '',
    d.senzaTagli ? '✂️ senza tagli' : '',
    d.formato && d.formato !== '9:16' ? `📐 ${d.formato}` : '',
  ].filter(Boolean);
  return [
    d.telegram ? `📥 <b>Video</b>: ${esc(d.cartella || '')} (file mandati qui)` : `📁 <b>Cartella</b>: ${d.cartella ? esc(d.cartella) : '⚡ tutte quelle con VAI'}`,
    `🎨 <b>Stile</b>: ${d.confronta?.length ? `confronto ${esc(d.confronta.join(' · '))}` : esc(d.stile || imp.stile)}`,
    `🎬 <b>Serie</b>: ${d.serie ? esc(d.serie) : '<i>la sceglie la regia</i>'}`,
    ...(opz.length ? [`⚙️ <b>Opzioni</b>: ${opz.join(' · ')}`] : []),
    ...(d.note ? [`📝 <b>Note</b>: ${esc(tronca(d.note, 200))}`] : []),
  ].join('\n');
}

// 🎞 Documentario: la cartella in 01 · Da editare con UN audio (la voce) e le foto con il nome giusto
async function schermoDoc(env: Env, quale = 0): Promise<Schermo> {
  const c = await leggi<Cartelle>(env, 'cartelle');
  const p = pagina(c?.elenco || [], quale, 'doc:p:', 10);
  return {
    testo: [
      titolo('🎞', 'Documentario', 'Scegli la cartella, poi il tipo di video.'), '',
      `📁 <b>Quale cartella?</b>${p.dove ? `\n${c?.elenco.length} cartelle, ${p.dove}.` : ''}\n${await infoElenco(env)}`, '',
      dettagli([
        '<b>Per 📜 Rotolo e 💻 Tech</b> metti nella cartella <b>un file audio</b> (la tua voce) e le <b>foto</b> con il nome giusto:',
        '<code>persona-nome-anno.jpg</code> · <code>luogo-…</code> · <code>prodotto-…</code> · <code>documento-…</code> · <code>ritaglio-….png</code>',
        'Al resto penso io. Per correggere: <code>beats.json</code> nella cartella, poi rilancia.',
      ]),
    ].join('\n'),
    tasti: [
      ...aCoppie(p.voci.map((n, j) => tasto(`📁 ${tronca(n, 22)}`, `doc:c:${p.inizio + j}`))), p.tasti,
      [tasto('🔄 Aggiorna elenco', 'doc:aggiorna'), link('📂 Da editare', URL_97)],
      fondo('altro'),
    ],
  };
}

async function schermoPasso(env: Env, a: Attesa & { tipo: 'nuovo' }): Promise<Schermo> {
  const d = a.dati;
  const imp = await impostazioni(env);
  const domanda = (testo: string, tasti: Kb): Schermo => ({ testo: `${testata(a)}\n\n${testo}`, tasti: [...tasti, nav(a)] });
  switch (a.passo) {
    case 'cartella': {
      if (d.telegram) return domanda('✏️ <b>Come si chiama il video?</b>\nScrivimi il nome: diventa la sua cartella su Drive.', []);
      const c = await leggi<Cartelle>(env, 'cartelle');
      const righe: Kb = [];
      let avviso = '';
      if (d.scritta) {
        const sim = simili(d.scritta, c?.elenco || []);
        avviso = `⚠️ <b>Non trovo «${esc(d.scritta)}»</b> in 01 · Da editare.${sim.length ? ' Intendevi una di queste?' : ''}\n\n`;
        for (const x of sim) righe.push([tasto(`👉 ${tronca(x, 40)}`, `w:c:${(c?.elenco || []).indexOf(x)}`)]);
        righe.push([tasto(`Usa comunque «${tronca(d.scritta, 30)}»`, 'w:usa')]);
      }
      const p = pagina(c?.elenco || [], a.pagina, 'w:p:', 10);
      righe.push(...aCoppie(p.voci.map((n, j) => tasto(`${c?.vai.includes(n) ? '⚡ ' : '📁 '}${tronca(n, 22)}`, `w:c:${p.inizio + j}`))), p.tasti);
      righe.push([tasto('⚡ Tutte con VAI', 'w:c:*'), tasto('🔄 Aggiorna elenco', 'w:aggiorna')]);
      return domanda(`${avviso}📁 <b>Quale cartella?</b>\nToccala, oppure scrivimi il nome.${p.dove ? `\n${c?.elenco.length} cartelle, ${p.dove}.` : ''}\n\n${await infoElenco(env)}`, righe);
    }
    case 'stile':
      return {
        ...domanda(`🎨 <b>Che stile?</b>\n${tuttiStili().map((x) => `${x.tasto}: <i>${esc(tronca(cosaFa(x), 170))}</i>`).join('\n')}`,
          righeStili((x) => tasto(`${x.tasto}${x.nome === (d.stile || imp.stile) ? ' ✓' : ''}`, `w:v:stile:${x.nome}`))),
        anteprima: ANTEPRIMA_URL(),
      };
    case 'confronta': {
      const scelti = d.confronta || [];
      const lista = tuttiStili();
      return domanda(`👁 <b>Confronta gli stili</b>\nScegline 2 o 3: ti mando i primi 10 secondi di ognuno e tu scegli quale monto per intero.\n\nScelti: ${scelti.length ? `<b>${scelti.map(esc).join(' · ')}</b>` : '<i>nessuno</i>'}`, [
        ...(scelti.length >= 2 ? [[tasto(`🧪 Prova ${scelti.length} stili`, 'w:ante', 'primary')]] : []),
        ...righeStili((x) => tasto(sel(scelti.includes(x.nome), x.tasto), `w:cf:${lista.findIndex((s) => s.nome === x.nome)}`)),
      ]);
    }
    case 'serie':
      return domanda('🎬 <b>Che serie?</b>\n🧠 GOD MODE: <i>AI pratica, 30–40 s, da salvare</i>\n🔥 FERMATELO: <i>opinione, 80–135 s, da commentare</i>\n💶 VALE I SOLDI?: <i>recensione, 25–55 s, verdetto</i>',
        aCoppie([...SERIE_REEL.map((x) => tasto(`${x}${x === d.serie ? ' ✓' : ''}`, `w:v:serie:${x}`)), tasto('Scegli tu', 'w:v:serie:')]));
    case 'sponsor':
      return domanda('💰 <b>C\'è uno sponsor?</b>', [[tasto('No', 'w:v:sponsor:no'), tasto('Sì', 'w:v:sponsor:si')]]);
    case 'sponsor_testo':
      return domanda('💰 Scrivimi <b>marca o prodotto</b> e <b>cosa si prova</b>.\n<i>Per esempio: eSUN PETG, stampa Benchy veloce</i>', []);
    case 'durata':
      return domanda('⏱ <b>Quanto deve durare?</b>', [[tasto('30 s', 'w:v:durata:30 s'), tasto('45 s', 'w:v:durata:45 s')], [tasto('60 s', 'w:v:durata:60 s'), tasto('Automatica', 'w:v:durata:')]]);
    case 'tono':
      return domanda('🎭 <b>Che tono?</b>', [[tasto('Diretto', 'w:v:tono:diretto'), tasto('Ironico', 'w:v:tono:ironico')], [tasto('Tecnico', 'w:v:tono:tecnico'), tasto('Entusiasta', 'w:v:tono:entusiasta')], [tasto('Automatico', 'w:v:tono:')]]);
    case 'giudizio':
      return domanda('🏁 <b>Che giudizio finale?</b>\nDiventa la scritta di chiusura. Toccalo, oppure scrivilo tu (<code>8/10</code>, <code>da prendere</code>).\n<i>«Dal video»: prendo quello che dici, se lo dici.</i>', [
        [tasto('PROMOSSO ✓', 'w:v:giudizio:PROMOSSO ✓'), tasto('BOCCIATO ✗', 'w:v:giudizio:BOCCIATO ✗')],
        [tasto('CI STA', 'w:v:giudizio:CI STA'), tasto('NON È MALE', 'w:v:giudizio:NON È MALE')],
        [tasto('Dal video', 'w:v:giudizio:'), tasto('Nessuna scritta', 'w:v:giudizio:-')],
      ]);
    case 'tavola':
      return domanda('📐 <b>Che numero di tavola?</b>\nScrivilo (es. <code>TAV. 05</code>) oppure:', [[tasto('Automatica', 'w:v:tavola:')]]);
    case 'note':
      return domanda('📝 <b>Indicazioni per la regia?</b>\nCosa dire del prodotto, battute, cosa evitare: scrivile qui.', [[tasto('Nessuna', 'w:v:note:')]]);
    case 'formato':
      return domanda('📐 <b>In che formato esce?</b>\n<b>16:9</b>: il video orizzontale com\'è.\n<b>4:3</b>: ritagliato dal 16:9, centrato sul viso.\n<b>9:16</b>: verticale, come sempre.', [[tasto('16:9', 'w:v:formato:169'), tasto('4:3', 'w:v:formato:43')], [tasto('Verticale 9:16', 'w:v:formato:916')]]);
    case 'opzioni':
      return domanda(`⚙️ <b>Altre opzioni</b>\nTutte facoltative: senza, decide la regia.\n\n${riassunto(d, imp)}`, aCoppie([
        tasto('⏱ Durata', 'w:mod:durata'), tasto('🎭 Tono', 'w:mod:tono'), tasto('💰 Sponsor', 'w:mod:sponsor'), tasto('🏁 Giudizio', 'w:mod:giudizio'),
        tasto('📝 Note', 'w:mod:note'), tasto(d.senzaTagli ? '✂️ Senza tagli ✓' : '✂️ Senza tagli', 'w:st'),
        ...(conTavola(d, imp.stile) ? [tasto('📐 Tavola', 'w:mod:tavola')] : []),
      ]));
    case 'riepilogo': {
      const stileAttuale = d.stile || imp.stile;
      const haAltriStili = tuttiStili().length > 1;
      return {
        testo: `${titolo('🆕', 'Nuovo video', 'Controlla e avvia: poi non serve altro.')}\n\n${riassunto(d, imp)}`,
        tasti: [
          [tasto('🚀 Avvia montaggio', 'w:avvia', 'primary')],
          ...aCoppie([
            ...(d.telegram ? [] : [tasto('📁 Cartella', 'w:mod:cartella')]),
            ...(haAltriStili ? [tasto(`🎨 Stile (${stileAttuale})`, 'w:mod:stile')] : []),
            tasto('🎬 Serie', 'w:mod:serie'),
            tasto(d.formato && d.formato !== '9:16' ? `📐 Formato ${d.formato}` : '📐 Formato', 'w:mod:formato'),
            tasto(d.carosello ? '🗂 Carosello domani ✓' : '🗂 Carosello domani', 'w:car'),
            ...(haAltriStili ? [tasto(d.confronta?.length ? `👁 Confronta (${d.confronta.length})` : '👁 Confronta stili', 'w:con')] : []),
          ]),
          [tasto(d.sfida ? '🥊 Sfida dei ganci ✓' : '🥊 Sfida dei ganci', 'w:sf')],
          [tasto('⚙️ Altre opzioni', 'w:opz')],
          nav(a),
        ],
      };
    }
  }
}

async function vaiAPasso(env: Env, chat: string, a: Attesa & { tipo: 'nuovo' }, msgId?: number, nuovoMessaggio = false) {
  if (a.passo === 'cartella' && !a.dati.telegram) await richiediElenco(env, chat);
  a.msg = await mostra(env, chat, await schermoPasso(env, a), nuovoMessaggio ? undefined : (msgId ?? a.msg));
  await mem(env).scrivi(kAttesa(chat), a);
}

export function prossimo(a: Attesa & { tipo: 'nuovo' }, appena: Passo, valore: string): Passo {
  if (appena === 'sponsor' && valore === 'si') return 'sponsor_testo';
  if (a.modifica) return 'riepilogo';
  const i = ORDINE.indexOf(appena);
  let next: Passo = i >= 0 ? ORDINE[i + 1] || 'riepilogo' : 'riepilogo';
  // Se in stili/ c'è solo blackden-v1, salta il passo stile senza passaggi superflui
  if (next === 'stile' && tuttiStili().length <= 1) next = 'serie';
  // flusso orizzontale (stile o note lo dicono): prima del riepilogo si chiede 16:9 o 4:3. Gli altri flussi (9:16) non lo vedono mai.
  if (next === 'riepilogo' && appena !== 'formato' && !a.dati.formato && flussoOrizzontale(a.dati)) next = 'formato';
  return next;
}

async function rispondiPasso(env: Env, chat: string, a: Attesa & { tipo: 'nuovo' }, valore: string, msgId?: number, scritto = false) {
  const d = { ...a.dati };
  const p = a.passo;
  if (p === 'cartella') {
    // scritta a mano: deve esistere in 97 (altrimenti il montaggio fallirebbe dopo minuti)
    if (scritto && !d.telegram) {
      const c = await leggi<Cartelle>(env, 'cartelle');
      const esatta = c?.elenco.find((n) => normNome(n) === normNome(valore));
      if (esatta) valore = esatta;
      else if (c?.elenco.length) return vaiAPasso(env, chat, { ...a, dati: { ...d, scritta: valore } }, msgId, scritto);
    }
    d.cartella = valore;
    delete d.scritta;
  } else if (p === 'stile') d.stile = nomeStile(valore) || d.stile;
  else if (p === 'serie') d.serie = (SERIE_REEL as readonly string[]).includes(valore) ? valore : '';
  else if (p === 'sponsor' && valore !== 'si') d.sponsor = '';
  else if (p === 'sponsor_testo') d.sponsor = valore;
  else if (p === 'durata') d.durata = valore;
  else if (p === 'tono') d.tono = valore;
  else if (p === 'giudizio') d.giudizio = valore;
  else if (p === 'tavola') d.tavola = valore;
  else if (p === 'note') d.note = valore;
  else if (p === 'formato') d.formato = CODICI_FORMATO[valore] || d.formato;
  await vaiAPasso(env, chat, { ...a, dati: d, passo: prossimo(a, p, valore) }, msgId, scritto);
}

export const componiBrief = (d: Brief, stileBase: string) => [
  `Stile: ${d.stile || stileBase}`,
  d.serie ? `Serie: ${d.serie}` : '', d.carosello ? 'Carosello: sì' : '', d.sfida ? 'Sfida ganci: sì' : '',
  d.sponsor ? `Sponsor: ${d.sponsor}` : '',
  d.durata ? `Durata: ${d.durata}` : '', d.tono ? `Tono: ${d.tono}` : '',
  d.giudizio ? (d.giudizio === '-' ? 'Giudizio finale: nessuno, niente scritta di esito' : `Giudizio finale: ${d.giudizio}`) : '',
  d.tavola && conTavola(d, stileBase) ? `Tavola: ${d.tavola}` : '', d.note ? `Note: ${d.note}` : '',
  d.senzaTagli ? 'senza tagli' : '',
].filter(Boolean).join('. ');
// avvii senza domande (/monta, video in chat "Monta subito"): stile predefinito se non è già indicato
const conStile = (brief: string, stileBase: string) => (/\bstile\s*:/i.test(brief) ? brief : [`Stile: ${stileBase}`, brief].filter(Boolean).join('. '));

// avvio: il messaggio diventa la scheda "in coda", poi la adotta il primo aggiornamento del giro
async function lancia(env: Env, chat: string, i: Inputs, msgId?: number): Promise<string | null> {
  await mem(env).cancella(kAttesa(chat));
  const imp = await impostazioni(env);
  const err = await avvia(env, i, imp);
  if (err) {
    await mostra(env, chat, { testo: errore('Il montaggio non è partito', err), tasti: [[tasto('🆕 Nuovo video', 'nuovo')], [MENU]] }, msgId);
    return err;
  }
  const card: Card = {
    nome: i.cartella || '⚡ cartelle con VAI', fasi: {}, minuti: 0, msg: {}, inCoda: true,
    versione: imp.versione === 'beta' ? 'v2 beta' : undefined,
    brief: i.stili ? `${i.brief || ''} · confronto: ${i.stili.split('|').join(', ')}`.trim() : i.brief, correzione: i.correzione,
    prova: i.secondi, soloRender: i.azione === 'render',
  };
  const id = await mostra(env, chat, { testo: scheda(card), tasti: [[tasto('📊 Stato', 'stato'), MENU]] }, msgId);
  const pendenti = ((await leggi<Pendente[]>(env, 'pendenti')) || []).filter((p) => Date.now() - p.quando < 40 * 60000);
  pendenti.push({ nome: i.cartella || '', chat, msg: id, quando: Date.now(), card, origine: i.origine || '97', azione: i.azione, secondi: i.secondi });
  await mem(env).scrivi('pendenti', pendenti);
  if (i.origine === '98' && !i.secondi) await togliVecchi(depsCoda(env), i.cartella || '');
  return null;
}

// nome di una cartella di 97 scritto in chat (senza domande in sospeso): propongo di montarla.
// Testo lungo, domande o niente di simile: false (si mostra il pannello come prima).
async function proponiCartella(env: Env, chat: string, testo: string): Promise<boolean> {
  if (!testo || testo.length > 60 || /[?\n]/.test(testo)) return false;
  const elenco = (await leggi<Cartelle>(env, 'cartelle'))?.elenco || [];
  const esatta = elenco.find((n) => normNome(n) === normNome(testo));
  if (esatta) { await mostraRapido(env, chat, esatta); return true; }
  if (normNome(testo).length < 4) return false;
  const sim = simili(testo, elenco);
  if (!sim.length) return false;
  await invia(env, chat, {
    testo: `📁 <b>Non trovo «${esc(testo)}»</b> in 01 · Da editare. Intendevi:`,
    tasti: [...sim.map((x) => [tasto(`👉 ${tronca(x, 40)}`, `q:c:${elenco.indexOf(x)}`)]), [MENU]],
  });
  return true;
}
async function mostraRapido(env: Env, chat: string, cartella: string, msgId?: number) {
  const imp = await impostazioni(env);
  const c = await leggi<Cartelle>(env, 'cartelle');
  const id = await mostra(env, chat, {
    testo: `${titolo('🆕', 'La monto adesso?', c?.vai.includes(cartella) ? '⚡ Ha il file VAI' : '')}\n\n${riassunto({ cartella }, imp)}`,
    tasti: [[tasto('🚀 Avvia montaggio', 'q:m', 'primary')], [tasto('✂️ Senza tagli', 'q:s'), tasto('⚙️ Stile e opzioni', 'q:o')], [ANNULLA]],
  }, msgId);
  await mem(env).scrivi(kAttesa(chat), { tipo: 'rapido', cartella, msg: id } satisfies Attesa);
}

// ---------- messaggi ----------
type FileMsg = { file_id?: string; file_name?: string; file_size?: number; mime_type?: string };
type Msg = {
  message_id: number; chat: { id: number }; text?: string; caption?: string; reply_to_message?: { message_id: number };
  video?: FileMsg; document?: FileMsg; photo?: FileMsg[]; animation?: FileMsg; video_note?: FileMsg; voice?: FileMsg; audio?: FileMsg;
};

// ---------- video mandati direttamente al bot ----------
// La Bot API fa scaricare ai bot solo 20 MB: qui si raccolgono i riferimenti ai messaggi,
// il download vero (fino a 2 GB a file) lo fa il workflow via MTProto.
type FileTg = { m: number; n: string; size: number; tipo: 'video' | 'audio' | 'foto' | 'testo'; compresso?: boolean };
const EST_VIDEO = /\.(mov|mp4|m4v|mkv|webm|insv)$/i, EST_AUDIO = /\.(wav|mp3|m4a|aac|flac|aiff?|ogg)$/i, EST_FOTO = /\.(jpe?g|png|heic|webp)$/i;
function fileDelMessaggio(msg: Msg): FileTg | null | 'rifiutato' {
  const id = msg.message_id;
  if (msg.document) {
    const n = msg.document.file_name || `file_${id}`, mime = msg.document.mime_type || '', size = msg.document.file_size || 0;
    if (mime.startsWith('video/') || EST_VIDEO.test(n)) return { m: id, n, size, tipo: 'video' };
    if (mime.startsWith('audio/') || EST_AUDIO.test(n)) return { m: id, n, size, tipo: 'audio' };
    if (mime.startsWith('image/') || EST_FOTO.test(n)) return { m: id, n, size, tipo: 'foto' };
    if (/\.txt$/i.test(n)) return { m: id, n: /brief/i.test(n) ? 'brief.txt' : n, size, tipo: 'testo' };
    return 'rifiutato';
  }
  const v = msg.video || msg.video_note || msg.animation;
  if (v) return { m: id, n: v.file_name || `video_${id}.mp4`, size: v.file_size || 0, tipo: 'video', compresso: true };
  if (msg.audio) return { m: id, n: msg.audio.file_name || `audio_${id}.m4a`, size: msg.audio.file_size || 0, tipo: 'audio' };
  if (msg.voice) return { m: id, n: `vocale_${id}.ogg`, size: msg.voice.file_size || 0, tipo: 'audio', compresso: true };
  if (msg.photo?.length) { const f = msg.photo[msg.photo.length - 1]; return { m: id, n: `foto_${id}.jpg`, size: f.file_size || 0, tipo: 'foto', compresso: true }; }
  return null;
}
const pesoLeggibile = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace('.', ',')} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
const kR = (chat: string) => ({ file: `raccolta:${chat}`, nome: `raccolta_nome:${chat}`, msg: `raccolta_msg:${chat}`, scheda: `raccolta_scheda:${chat}` });
const nomeDaDidascalia = (c?: string) => (c || '').split('\n')[0].replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60);
const nomeAutomatico = () => `Video ${new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(/[/:]/g, '-').replace(', ', ' ')}`;

async function schermoRaccolta(env: Env, chat: string): Promise<Schermo> {
  const k = kR(chat);
  const files = (await leggi<FileTg[]>(env, k.file)) || [];
  const nome = await leggi<string>(env, k.nome);
  const totale = files.reduce((t, f) => t + f.size, 0);
  const icona = { video: '🎥', audio: '🎙', foto: '🖼', testo: '📝' };
  const compressi = files.filter((f) => f.compresso && f.tipo === 'video').length;
  const imp = await impostazioni(env);
  const righe = [
    titolo('📥', 'File ricevuti', `${files.length} file · ${pesoLeggibile(totale)}${nome ? ` · <b>${esc(nome)}</b>` : ''}`), '',
    ...((await fileInChatPronti(env)) === false ? ['⚠️ <b>I video in chat non sono ancora attivi</b>: il montaggio non riuscirebbe. Per ora caricali su Drive in 01 · Da editare; per attivarli vedi /aiuto.', ''] : []),
    ...files.slice(0, 8).map((f) => `${icona[f.tipo]} ${esc(tronca(f.n, 40))} · ${pesoLeggibile(f.size)}${f.compresso && f.tipo === 'video' ? ' ⚠️ compresso' : ''}`),
    ...(files.length > 8 ? [`… e altri ${files.length - 8}`] : []),
    ...(nome ? [] : ['', '✏️ <b>Manca il nome</b>: te lo chiedo all\'avvio, o mettilo come didascalia.']),
  ];
  if (compressi) righe.push(`\n⚠️ Telegram ha compresso ${compressi} video: per la qualità piena rimandalo come <b>File</b> (📎 → File).`);
  righe.push('<i>Puoi mandare altri file: si aggiungono qui. Massimo 2 GB a file (4 GB con Premium).</i>');
  return {
    testo: righe.join('\n'),
    tasti: [
      [tasto('🚀 Avvia montaggio', 'r:subito', 'primary')],
      [tasto('⚙️ Stile e opzioni', 'r:domande'), tasto('✏️ Nome', 'r:nome')],
      [tasto('✖️ Annulla', 'r:svuota', 'danger')],
    ],
  };
}
const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function onFile(env: Env, chat: string, msg: Msg, f: FileTg) {
  const k = kR(chat);
  await mem(env).aggiungi(k.file, f);
  const didascalia = nomeDaDidascalia(msg.caption);
  if (didascalia && !(await leggi<string>(env, k.nome))) await mem(env).scrivi(k.nome, didascalia);
  // una sola scheda anche se arrivano tanti file nello stesso istante
  if (await mem(env).prenota(k.scheda)) {
    const id = await invia(env, chat, await schermoRaccolta(env, chat));
    await mem(env).scrivi(k.msg, id);
    await pausa(2500); // aspetto gli altri file dello stesso invio e aggiorno una volta
    return mostra(env, chat, await schermoRaccolta(env, chat), id);
  }
  let id = await leggi<number>(env, k.msg);
  if (!id) { await pausa(3000); id = await leggi<number>(env, k.msg); }
  if (id) await mostra(env, chat, await schermoRaccolta(env, chat), id);
}

async function nomeRaccolta(env: Env, chat: string, a: Attesa & { tipo: 'nome_raccolta' }, nome: string) {
  await mem(env).cancella(kAttesa(chat));
  await togliTasti(env, chat, a.msg);
  const k = kR(chat);
  await mem(env).scrivi(k.nome, nome);
  if (a.poi === 'subito') return lanciaRaccolta(env, chat, nome, conStile('', (await impostazioni(env)).stile));
  if (a.poi === 'domande') return vaiAPasso(env, chat, { tipo: 'nuovo', passo: PRIMO_TELEGRAM, dati: { cartella: nome, telegram: true } });
  await togliTasti(env, chat, await leggi<number>(env, k.msg));
  await mem(env).scrivi(k.msg, await invia(env, chat, await schermoRaccolta(env, chat)));
}

async function svuotaRaccolta(env: Env, chat: string) {
  const k = kR(chat);
  for (const x of [k.file, k.nome, k.msg, k.scheda]) await mem(env).cancella(x);
}

async function lanciaRaccolta(env: Env, chat: string, nome: string, brief: string, msgId?: number, stili?: string, formato?: string) {
  const files = (await leggi<FileTg[]>(env, kR(chat).file)) || [];
  if (!files.length) return mostra(env, chat, { testo: '📥 Non ho file in attesa: mandameli qui e poi premi Monta.', tasti: [[MENU]] }, msgId);
  const telegram = JSON.stringify(files.map((f) => ({ m: f.m, n: f.n })));
  const vecchia = await leggi<number>(env, kR(chat).msg);
  await svuotaRaccolta(env, chat);
  if (vecchia && vecchia !== msgId) await togliTasti(env, chat, vecchia);
  return lancia(env, chat, { cartella: nome, brief, telegram, ...(stili ? { stili } : {}), ...(formato ? { formato } : {}) }, msgId);
}

async function onMessage(env: Env, msg: Msg): Promise<unknown> {
  const chat = String(msg.chat.id);
  const text = (msg.text || '').trim();
  if (!ok(env, chat)) {
    if (text.startsWith('/start')) await invia(env, chat, { testo: `🔒 Bot privato. Il tuo chat id è <code>${chat}</code>: chiedi a Denis di aggiungerlo.` });
    return;
  }
  const f = fileDelMessaggio(msg);
  if (f === 'rifiutato') return invia(env, chat, { testo: '🤔 Questo tipo di file non lo uso. Mandami video, audio del microfono, foto o un <code>brief.txt</code>.' });
  // 🎙️ un vocale può essere un comando («monta Stuzzicadenti in Ultra»): lo capisce onVocale
  if (f && msg.voice?.file_id && env.GROQ_API_KEY) return onVocale(env, chat, msg, f);
  if (f) return onFile(env, chat, msg, f);
  const cmd = text.match(/^\/(\w+)(?:@\w+)?\s*(.*)$/s);
  if (cmd) {
    const [, nome, resto] = cmd;
    if (nome === 'annulla') { await mem(env).cancella(kAttesa(chat)); return invia(env, chat, await pannello(env, chat)); }
    if (nome === 'stato') return invia(env, chat, await schermoStato(env));
    if (nome === 'pubblica') return tastoScegli(depsScegli(env), chat, 'pv', undefined, async () => undefined);
    if (nome === 'coda') return tastoCoda(depsCoda(env), chat, 'cq', undefined, async () => undefined);
    if (nome === 'video') return invia(env, chat, await schermoVideo(env));
    if (nome === 'stili') return invia(env, chat, await schermoStili(env));
    if (nome === 'impostazioni') return invia(env, chat, await schermoImpostazioni(env));
    if (nome === 'aiuto' || nome === 'guida') return invia(env, chat, GUIDA);
    if (nome === 'app') return invia(env, chat, { testo: '📱 <b>La app</b>: montaggi, video e stili in un posto solo.', tasti: [[appInTelegram('📱 Apri la app')], [MENU]] });
    if (nome === 'altro') return invia(env, chat, SCHERMO_ALTRO);
    if (nome === 'motion') return invia(env, chat, SCHERMO_MOTION);
    if (nome === 'social') return social(env, chat);
    if (nome === 'tiktok') return invia(env, chat, await schermoTikTok(env));
    if (nome === 'commenti') return commentiOra(env, chat);
    if (nome === 'risultati') return tastoRisultati(depsRisultati(env), chat, 'ri', undefined, async () => undefined);
    if (nome === 'report') return reportOra(env, chat);
    if (nome === 'radar') return schermoRadar(env, chat, resto);
    if (nome === 'pc') return comandoPc(depsPc(env), chat, resto.trim());
    if (nome === 'sveglia') return comandoSveglia(depsPc(env), chat);
    if (nome === 'sospendi') return comandoSospendi(depsPc(env), chat);
    if (nome === 'nuovo') return vaiAPasso(env, chat, { tipo: 'nuovo', passo: 'cartella', dati: {} });
    if (nome === 'monta') {
      const [cartella = '', brief = ''] = resto.split('|').map((s) => s.trim());
      return lancia(env, chat, { cartella, brief: conStile(brief, (await impostazioni(env)).stile) });
    }
    return invia(env, chat, await pannello(env, chat)); // /start, /menu e comandi sconosciuti
  }

  // risposta a un video montato sul PC: è una modifica a quel video
  if (msg.reply_to_message && text && await rispostaPc(depsPc(env), chat, msg.reply_to_message.message_id, text)) return;
  // testo libero: risposta a una domanda in sospeso?
  const attesa = await leggi<Attesa>(env, kAttesa(chat));
  if (attesa?.tipo === 'commento' && text) {
    await mem(env).cancella(kAttesa(chat));
    return pubblicaRisposta(env, chat, attesa.id, text, attesa.msg);
  }
  if (attesa?.tipo === 'nome_raccolta' && text) return nomeRaccolta(env, chat, attesa, nomeDaDidascalia(text) || nomeAutomatico());
  if (attesa?.tipo === 'didascalia' && text) {
    await togliTasti(env, chat, attesa.msg);
    await mem(env).cancella(kAttesa(chat));
    const memo = await leggi<RunMemo>(env, `run:${attesa.runId}`);
    if (!memo?.pubblica) return invia(env, chat, { testo: 'Non trovo più questo video.', tasti: [[MENU]] });
    const pubblica = attesa.campo === 'titolo'
      ? { ...memo.pubblica, youtube: { ...(memo.pubblica.youtube || {}), titolo: text.replace(/\s+/g, ' ').slice(0, 100) } }
      : { ...memo.pubblica, didascalia: text.slice(0, 2200) };
    const nuovo = { ...memo, pubblica } satisfies RunMemo;
    await mem(env).scrivi(`run:${attesa.runId}`, nuovo);
    return invia(env, chat, await schermoPubblica(env, attesa.runId, nuovo));
  }
  if (attesa?.tipo === 'correzione') {
    await togliTasti(env, chat, attesa.msg);
    const memo = attesa.runId ? await leggi<RunMemo | string>(env, `run:${attesa.runId}`) : undefined;
    return lancia(env, chat, { cartella: attesa.nome, origine: '98', correzione: text, brief: typeof memo === 'object' ? memo?.brief : undefined });
  }
  if (attesa?.tipo === 'motion' && text) {
    await togliTasti(env, chat, attesa.msg);
    await mem(env).cancella(kAttesa(chat));
    let testi = testiMotion(attesa.modello, text);
    if (attesa.correggi) {
      const u = await leggi<UltimaIdea>(env, kUltimaIdea(chat));
      if (u) testi = { testo: u.prompt, correzione: text.trim().slice(0, 600), base: u.codice };
    }
    await mem(env).scrivi(kMotion(chat), { modello: attesa.modello, testi } satisfies SceltaMotion);
    return invia(env, chat, schermoFormatoMotion(attesa.modello, testi));
  }
  if (attesa?.tipo === 'nuovo' && A_TESTO.includes(attesa.passo) && text) return rispondiPasso(env, chat, attesa, text, undefined, true);
  if (attesa?.tipo === 'pc' && text) return testoPc(depsPc(env), chat, attesa, text);
  if (attesa?.tipo === 'scegli' && text) return testoScegli(depsScegli(env), chat, text);
  if (attesa?.tipo === 'coda' && text) return testoCoda(depsCoda(env), chat, attesa, text);
  if (attesa?.tipo === 'sorter' && text) return testoSorter(depsSorter(env), chat, attesa, text);
  if (await proponiCartella(env, chat, text)) return;
  return invia(env, chat, await pannello(env, chat));
}

// 🎙️ Montaggio a voce (16/11): vocale → trascrizione e comando (Groq, gratis) → riepilogo con ▶️ Parti.
// Se c'è una domanda in sospeso che vuole testo, il vocale vale come risposta scritta; se si stanno raccogliendo
// file per un montaggio, o il vocale non è un comando, resta audio per il video (come prima).
type VocaleInAttesa = { comando: Comando; file: FileTg; testo: string };
async function onVocale(env: Env, chat: string, msg: Msg, f: FileTg): Promise<unknown> {
  const raccolta = await leggi<FileTg[]>(env, kR(chat).file);
  if (raccolta?.length) return onFile(env, chat, msg, f);
  const testo = await trascriviVocale(fetch, env.GROQ_API_KEY!, env.TELEGRAM_BOT_TOKEN, msg.voice!.file_id!).catch(() => undefined);
  if (!testo) return onFile(env, chat, msg, f);
  const attesa = await leggi<Attesa>(env, kAttesa(chat));
  if (attesa && (['commento', 'didascalia', 'correzione', 'nome_raccolta', 'motion'].includes(attesa.tipo) || (attesa.tipo === 'nuovo' && A_TESTO.includes(attesa.passo)))) {
    return onMessage(env, { message_id: msg.message_id, chat: msg.chat, text: testo });
  }
  const imp = await impostazioni(env);
  const cartelle = (await leggi<Cartelle>(env, 'cartelle'))?.elenco || [];
  const comando = await capisciVocale(fetch, env.GROQ_API_KEY!, testo, cartelle, tuttiStili().map((x) => x.nome));
  if (comando.azione === 'nessuna') return onFile(env, chat, msg, f);
  if (comando.azione !== 'correggi' && comando.cartella && !cartelle.includes(comando.cartella)) comando.cartella = simili(comando.cartella, cartelle)[0] || comando.cartella;
  await mem(env).scrivi(`vocale:${chat}`, { comando, file: f, testo } satisfies VocaleInAttesa);
  return invia(env, chat, {
    testo: `🎙 <i>«${esc(tronca(testo, 400))}»</i>\n\n${riepilogoVocale(comando, imp.stile, esc)}${comando.azione !== 'correggi' && !cartelle.includes(comando.cartella || '') ? '\n\n⚠️ Questa cartella non è nell\'elenco di 01 · Da editare: controlla il nome.' : ''}`,
    tasti: [[tasto('🚀 Avvia', 'vc:ok', 'primary')], [tasto('📎 Era audio per il video', 'vc:file')], [tasto('✖️ Annulla', 'vc:no')]],
  });
}
async function eseguiVocale(env: Env, chat: string, v: VocaleInAttesa, msgId?: number) {
  const c = v.comando, nome = c.cartella || '';
  if (c.azione === 'monta') return lancia(env, chat, { cartella: nome, brief: briefVocale(c, (await impostazioni(env)).stile) }, msgId);
  if (c.azione === 'correggi') return lancia(env, chat, { cartella: nome, origine: '98', correzione: c.correzione }, msgId);
  const [wf, inputs] = c.azione === 'tre_reel'
    ? ['tre-reel.yml', { sorgente: `01 · Da editare/${nome}` }]
    : ['doc169.yml', { sorgente: `01 · Da editare/${nome}`, uscita: `02 · Fatti/${nome}`, ...(c.azione === 'youtube' ? { archivio: 'sì' } : {}) }];
  const r = await gh(env, `/actions/workflows/${wf}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main', inputs }) });
  return mostra(env, chat, r.status === 204
    ? { testo: `${riepilogoVocale(c, '', esc)}\n\n🚀 Partito. L'avanzamento arriva sul bot della Squadra.`, tasti: [[MENU]] }
    : { testo: errore('Non è partito', await erroreGh(r)), tasti: [[tasto('🎞 Scegli la cartella', 'doc')], [MENU]] }, msgId);
}

// ---------- tasti ----------
type Callback = { id: string; data?: string; message?: { message_id: number; chat: { id: number } } };

async function onCallback(env: Env, cb: Callback) {
  const chat = String(cb.message?.chat.id ?? '');
  const msgId = cb.message?.message_id;
  const data = cb.data || '';
  const avviso = (text?: string) => tg(env, 'answerCallbackQuery', { callback_query_id: cb.id, ...(text ? { text } : {}) });
  if (!ok(env, chat)) return avviso();

  // confronto stili: il giro è già acceso e aspetta questo tasto. Non parte un montaggio nuovo.
  if (data.startsWith('cs:')) {
    const [, runId, idx] = data.split(':');
    const slot = await leggi<SceltaStile>(env, `scegli:${runId}`);
    if (!slot) return avviso('Questa scelta è scaduta');
    if (slot.scelta) return avviso(`Già scelto: ${slot.scelta}`);
    const stile = slot.stili[Number(idx)];
    if (!stile) return avviso('Stile non trovato');
    await mem(env).scrivi(`scegli:${runId}`, { ...slot, scelta: stile });
    await avviso(`Monto in ${stile}`);
    return mostra(env, chat, { testo: `✅ <b>${esc(slot.nome)}</b>\nStile scelto: <b>${esc(stile)}</b>\nIl video intero parte adesso, senza riscaricare il girato.`, tasti: [[tasto('📊 Stato', 'stato'), MENU]] }, msgId);
  }

  // 📰 Editoriale (7/12): «Pubblica ora» / «Salta» sotto l'anteprima del carosello → workflow editoriale-pubblica
  if (data.startsWith('ed:')) {
    const [, cosa, giorno] = data.split(':');
    const azione = cosa === 's' ? 'salta' : 'pubblica';
    const r = await gh(env, '/actions/workflows/editoriale-pubblica.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { azione, data: giorno || '' } }) });
    if (r.status !== 204) return avviso(`${azione === 'salta' ? 'Non sono riuscito a saltarlo' : 'La pubblicazione non è partita'}: riprova tra un minuto (GitHub ${r.status})`);
    await avviso(azione === 'salta' ? 'Saltato' : 'Pubblico');
    await togliTasti(env, chat, msgId);
    return invia(env, chat, { testo: `📰 <b>Carosello del ${esc((giorno || '').split('-').slice(1).reverse().join('/'))}</b>\n${azione === 'salta' ? '⏭ Saltato: non va su Instagram.' : 'Lo pubblico adesso. Ti scrivo il link quando è su Instagram.'}` });
  }

  if (data.startsWith('vc:')) {
    const v = await leggi<VocaleInAttesa>(env, `vocale:${chat}`);
    if (!v) { await avviso('Vocale scaduto: rimandalo'); return togliTasti(env, chat, msgId); }
    await mem(env).cancella(`vocale:${chat}`);
    if (data === 'vc:no') { await avviso('Annullato'); return togliTasti(env, chat, msgId); }
    if (data === 'vc:file') { await avviso(); await togliTasti(env, chat, msgId); return onFile(env, chat, { message_id: v.file.m, chat: { id: Number(chat) } }, v.file); }
    await avviso('Parto');
    return eseguiVocale(env, chat, v, msgId);
  }
  if (data === 'menu') { await avviso(); return mostra(env, chat, await pannello(env, chat), msgId); }
  if (data === 'social') { await avviso(); return social(env, chat); }
  if (data === 'soc') { await avviso(); return mostra(env, chat, SCHERMO_SOCIAL, msgId); }
  if (data === 'commenti') { await avviso(); return commentiOra(env, chat); }
  if (data === 'report') { await avviso(); return reportOra(env, chat); }
  // commento di Instagram: s = pubblica la risposta proposta, e = scrivila tu, h = nascondi, x = salta
  if (data.startsWith('cm:')) {
    const [, azione, id] = data.split(':');
    const c = await leggi<CommentoSalvato>(env, kCommento(id));
    if (!c) { await avviso('Commento non più in memoria'); return togliTasti(env, chat, msgId); }
    if (azione === 's') {
      if (!c.proposta) return avviso('Nessuna risposta proposta: usa ✏️');
      await avviso('Pubblico…');
      return pubblicaRisposta(env, chat, id, c.proposta, msgId);
    }
    if (azione === 'e') {
      await avviso();
      await mem(env).scrivi(kAttesa(chat), { tipo: 'commento', id, msg: msgId } satisfies Attesa);
      return invia(env, chat, { testo: `✏️ Scrivi qui la risposta per <b>@${esc(c.utente)}</b>: la pubblico così com'è.`, tasti: [[ANNULLA]] });
    }
    if (azione === 'h') {
      try { await nascondiCommento(await depsSocial(env), id); } catch (e) { await avviso(); return invia(env, chat, { testo: errore('Non sono riuscito a nasconderlo', (e as Error).message), tasti: [[tasto('🔁 Riprova', `cm:h:${id}`)]] }); }
      await avviso('Nascosto');
      const fatto = { ...c, fatto: '🙈 <i>Nascosto</i>' };
      await mem(env).scrivi(kCommento(id), fatto);
      return mostra(env, chat, { testo: testoCommento(fatto) }, msgId);
    }
    await avviso();
    return togliTasti(env, chat, msgId);
  }
  if (data === 'stato') { await avviso(); return mostra(env, chat, await schermoStato(env), msgId); }
  if (data === 'imp') { await avviso(); return mostra(env, chat, await schermoImpostazioni(env), msgId); }
  if (data === 'imp:ai') { await avviso(); return mostra(env, chat, await schermoImpAi(env), msgId); }
  if (data === 'imp:pub') { await avviso(); return mostra(env, chat, await schermoImpPubblicazione(env), msgId); }
  if (data === 'guida') { await avviso(); return mostra(env, chat, GUIDA, msgId); }
  if (data.startsWith('g:')) { await avviso(); return mostra(env, chat, sezioneGuida(data.slice(2)), msgId); }
  if (data === 'annulla') { await avviso('Annullato'); await mem(env).cancella(kAttesa(chat)); return mostra(env, chat, await pannello(env, chat), msgId); }
  if (data === 'pc' || data.startsWith('pc:')) return tastoPc(depsPc(env), chat, data, msgId, avviso);
  if (data === 'pv' || data.startsWith('pv:')) return tastoScegli(depsScegli(env), chat, data, msgId, avviso);
  if (data === 'cq' || data.startsWith('cq:')) return tastoCoda(depsCoda(env), chat, data, msgId, avviso);
  if (data.startsWith('sf:')) return tastoSfida(depsSfida(env), chat, data, msgId, avviso);
  if (data === 'ri' || data.startsWith('ri:')) return tastoRisultati(depsRisultati(env), chat, data, msgId, avviso);
  if (data === 'nt' || data.startsWith('nt:')) return tastoNotte(depsNotte(env), chat, data, msgId, avviso);
  if (data === 'so' || data.startsWith('so:')) return tastoSorter(depsSorter(env), chat, data, msgId, avviso);
  if (data === 'nuovo') { await avviso(); return vaiAPasso(env, chat, { tipo: 'nuovo', passo: 'cartella', dati: {} }, msgId); }
  if (data === 'lotto') { await avviso(); return mostraLotto(env, chat, { tipo: 'lotto', scelte: [] }, msgId); }
  if (data === 'video' || data.startsWith('video:')) { await avviso(); return mostra(env, chat, await schermoVideo(env, Number(data.slice(6))), msgId); }
  // 🎞 Documentario (motore Rotolo, documentario.yml): cartella → risoluzione → via
  if (data === 'doc' || data === 'doc:aggiorna') {
    await avviso(data === 'doc:aggiorna' ? 'Aggiorno l\'elenco…' : undefined);
    await richiediElenco(env, chat, data === 'doc:aggiorna');
    return mostra(env, chat, await schermoDoc(env), msgId);
  }
  if (data.startsWith('doc:p:')) { await avviso(); return mostra(env, chat, await schermoDoc(env, Number(data.slice(6))), msgId); }
  const doc = /^doc:(c|s|v|n|y|r):(\d+)(?::(rotolo|tech))?(?::(1080|4k))?$/.exec(data);
  if (doc) {
    const elenco = (await leggi<Cartelle>(env, 'cartelle'))?.elenco || [];
    const nome = elenco[Number(doc[2])];
    if (!nome) { await avviso('Elenco cambiato, riprova'); return mostra(env, chat, await schermoDoc(env), msgId); }
    if (doc[1] === 'c') {
      await avviso();
      return mostra(env, chat, {
        testo: [
          titolo('🎞', 'Che video faccio?', esc(nome)), '',
          '📜 <b>Rotolo</b>: carta di riso, inchiostro, timbri rossi. Per storie ed epoche.',
          '💻 <b>Tech</b>: fondo scuro, schede di vetro, numeri enormi. Per i prodotti.',
          '🎬 <b>Netflix 16:9</b>: il tuo video che parla, colore da documentario, titoli e parole rosse. Un brano nella cartella fa da musica.',
          '🎬 <b>YouTube</b>: come Netflix, più capitoli, immagini d\'archivio libere e date. Col copione del 📜 Redattore nella cartella segue quello.',
          '✂️ <b>3 reel</b>: dal video lungo, i 3 momenti più forti.',
        ].join('\n'),
        tasti: [[tasto('📜 Rotolo', `doc:s:${doc[2]}:rotolo`), tasto('💻 Tech', `doc:s:${doc[2]}:tech`)], [tasto('🎬 Netflix 16:9', `doc:n:${doc[2]}`), tasto('🎬 YouTube', `doc:y:${doc[2]}`)], [tasto('✂️ 3 reel', `doc:r:${doc[2]}`)], fondo('doc')],
      }, msgId);
    }
    if (doc[1] === 'r') {
      // ✂️ Video lungo → 3 reel (workflow tre-reel, 16/11): un reel per stile, li monta il Regista
      const r = await gh(env, '/actions/workflows/tre-reel.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { sorgente: `01 · Da editare/${nome}` } }) });
      if (r.status !== 204) { await avviso(); return mostra(env, chat, { testo: errore('I 3 reel non sono partiti', await erroreGh(r)), tasti: [[tasto('🔁 Riprova', data)], fondo(`doc:c:${doc[2]}`)] }, msgId); }
      await avviso('Partito');
      return mostra(env, chat, {
        testo: `${titolo('✂️', `3 reel da ${esc(nome)}`, '🚀 Partito.')}\n\nScelgo i 3 momenti più forti e li taglio (5–10 minuti). Poi li monto in blackden-v1: arrivano qui come ogni video.`,
        tasti: [[MENU]],
      }, msgId);
    }
    if (doc[1] === 'n' || doc[1] === 'y') {
      // 🎬 Documentario 16:9 (workflow doc169, 16/11): il video più grande della cartella, la musica se c'è;
      // 🎬 YouTube = in più capitoli, immagini d'archivio libere e date (archivio: sì)
      const r = await gh(env, '/actions/workflows/doc169.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { sorgente: `01 · Da editare/${nome}`, uscita: `02 · Fatti/${nome}`, ...(doc[1] === 'y' ? { archivio: 'sì' } : {}) } }) });
      if (r.status !== 204) { await avviso(); return mostra(env, chat, { testo: errore('Il documentario non è partito', await erroreGh(r)), tasti: [[tasto('🔁 Riprova', data)], fondo(`doc:c:${doc[2]}`)] }, msgId); }
      await avviso('Partito');
      return mostra(env, chat, {
        testo: `${titolo('🎬', `${doc[1] === 'y' ? 'YouTube' : 'Netflix 16:9'} · ${esc(nome)}`, '🚀 Partito: circa 15 minuti, di più per i video lunghi.')}\n\nL'avanzamento arriva sul bot della Squadra; il video va in <b>02 · Fatti/${esc(nome)}</b>.`,
        tasti: [[link('📂 Fatti', URL_98)], [MENU]],
      }, msgId);
    }
    if (doc[1] === 's') {
      await avviso();
      return mostra(env, chat, {
        testo: `${titolo('🎞', 'In che risoluzione?', `${esc(nome)} · ${doc[3] === 'tech' ? '💻 Tech' : '📜 Rotolo'}`)}\n\n1080: circa 10–15 minuti.\n4K: più lento, anche 40–60 minuti.`,
        tasti: [[tasto('📱 1080×1920', `doc:v:${doc[2]}:${doc[3]}:1080`), tasto('🖥 4K', `doc:v:${doc[2]}:${doc[3]}:4k`)], fondo(`doc:c:${doc[2]}`)],
      }, msgId);
    }
    const r = await gh(env, '/actions/workflows/documentario.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { cartella: nome, mondo: doc[3] || 'rotolo', risoluzione: doc[4] || '1080' } }) });
    if (r.status !== 204) { await avviso(); return mostra(env, chat, { testo: errore('Il documentario non è partito', await erroreGh(r)), tasti: [[tasto('🔁 Riprova', data)], fondo(`doc:c:${doc[2]}`)] }, msgId); }
    await avviso('Partito');
    return mostra(env, chat, {
      testo: `${titolo('🎞', `Documentario · ${esc(nome)}`, `🚀 Partito: ${doc[3] === 'tech' ? '💻 Tech' : '📜 Rotolo'}, ${doc[4] === '4k' ? '4K, anche 40–60 minuti' : '1080, circa 10–15 minuti'}.`)}\n\nIl video arriva qui; il file intero va in <b>02 · Fatti/${esc(nome)}</b>.`,
      tasti: [[link('📂 Fatti', URL_98)], [MENU]],
    }, msgId);
  }
  // ✨ Motion (workflow motion.yml, 17/11): modello → testi scritti → formato → video in chat e su Drive
  if (data === 'mo') { await avviso(); return mostra(env, chat, SCHERMO_MOTION, msgId); }
  if (data === 'altro') { await avviso(); return mostra(env, chat, SCHERMO_ALTRO, msgId); }
  if (data === 'radar') { await avviso(); return schermoRadar(env, chat, ''); }
  if (data === 'tiktok') { await avviso(); return invia(env, chat, await schermoTikTok(env)); }
  const mo = /^mo:(m|q|f|c):([a-z]+)(?::(v|o):(1080|4k))?$/.exec(data);
  if (mo) {
    if (mo[1] === 'c') {   // ✏️ correggi l'ultima animazione scritta dall'AI
      const u = await leggi<UltimaIdea>(env, kUltimaIdea(chat));
      if (!u?.codice) { await avviso('Non trovo l\'ultima animazione'); return mostra(env, chat, SCHERMO_MOTION, msgId); }
      await mem(env).scrivi(kAttesa(chat), { tipo: 'motion', modello: 'idea', msg: msgId, correggi: true } satisfies Attesa);
      await avviso();
      return invia(env, chat, { testo: `✏️ <b>Cosa cambio?</b>\n<i>${esc(tronca(u.prompt, 300))}</i>\n\nScrivi o detta la correzione (es. «più lento», «album più grandi», «sfondo più scuro»).`, tasti: [[ANNULLA]] });
    }
    if (mo[1] === 'm' || mo[1] === 'q') {
      const modello = mo[2] as ModelloMotion;
      if (!MODELLI_MOTION[modello]) { await avviso('Modello sconosciuto'); return mostra(env, chat, SCHERMO_MOTION, msgId); }
      if (mo[1] === 'q') {   // ⚡ testi di BlackDen già pronti
        const testi = testiMotion(modello, MOTION_BLACKDEN);
        await mem(env).scrivi(kMotion(chat), { modello, testi } satisfies SceltaMotion);
        await avviso();
        return mostra(env, chat, schermoFormatoMotion(modello, testi), msgId);
      }
      await mem(env).scrivi(kAttesa(chat), { tipo: 'motion', modello, msg: msgId } satisfies Attesa);
      await avviso();
      return mostra(env, chat, schermoTestiMotion(modello), msgId);
    }
    const scelta = await leggi<SceltaMotion>(env, kMotion(chat));
    if (!scelta) { await avviso('Riparti da ✨ Motion'); return mostra(env, chat, SCHERMO_MOTION, msgId); }
    const formato = mo[3] === 'o' ? 'orizzontale' : 'verticale', qualita = mo[4] || '1080';
    // i testi restano nel bot: il workflow (repo pubblico) riceve solo un codice e li chiede a /motion-testi, nascosti dal log
    const codice = crypto.randomUUID().slice(0, 12);
    await mem(env).scrivi(`motion-testi:${codice}`, { testi: scelta.testi, quando: Date.now() });
    if (scelta.modello === 'idea') await mem(env).scrivi(`motion-lavoro:${codice}`, { chat, prompt: scelta.testi.testo, formato, quando: Date.now() });
    const r = await gh(env, '/actions/workflows/motion.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { modello: scelta.modello, testi: `id:${codice}`, formato, qualita } }) });
    if (r.status !== 204) { await avviso(); return mostra(env, chat, { testo: errore('L\'animazione non è partita', await erroreGh(r)), tasti: [[tasto('🔁 Riprova', data)], fondo('mo')] }, msgId); }
    await avviso('Partito');
    return mostra(env, chat, {
      testo: `<b>${MODELLI_MOTION[scelta.modello].nome}</b>\n🚀 Partito, ${formato} ${qualita === '4k' ? '4K' : '1080'}: ${scelta.modello === 'idea' ? '5–10' : qualita === '4k' ? '10–25' : '3–6'} minuti.\n\nIl video arriva qui; il file intero va in <b>02 · Fatti/Motion</b>.`,
      tasti: [[tasto('✨ Un altro', 'mo'), link('📂 Fatti', URL_98)], [MENU]],
    }, msgId);
  }
  if (data === 'stili') { await avviso(); return mostra(env, chat, await schermoStili(env), msgId); }
  if (data === 'col') { await avviso(); return mostra(env, chat, await schermoCollegamenti(env), msgId); }

  // 📼 ultimi video: rimando giù il video con i suoi tasti
  if (data.startsWith('vid:')) {
    const v = ((await leggi<VideoFatto[]>(env, 'video')) || []).find((x) => x.runId === data.slice(4));
    if (!v) { await avviso('Non lo trovo più'); return mostra(env, chat, await schermoVideo(env), msgId); }
    await avviso();
    return rimandaVideo(env, chat, v);
  }

  // 🎨 stili: predefinito e aggiornamento dell'elenco da Drive
  if (data.startsWith('st:')) {
    const [, azione, ...resto] = data.split(':');
    if (azione === 'def') {
      const stile = nomeStile(resto.join(':'));
      if (stile) await mem(env).scrivi('impostazioni', { ...(await impostazioni(env)), stile } satisfies Imp);
      await avviso(stile ? `Predefinito: ${stile}` : 'Stile non trovato');
    } else if (azione === 'agg') {
      await caricaStiliLibreria(env, true);
      await avviso((await richiediElenco(env, chat, true)) ? 'Elenco stili aggiornato' : 'Stili libreria aggiornati');
      await mem(env).scrivi(kAttesa(chat), { tipo: 'schermo', quale: 'stili', msg: msgId } satisfies Attesa);
    } else await avviso();
    return mostra(env, chat, await schermoStili(env), msgId);
  }

  // 🔗 collegamenti: "Verifica" chiede al workflow se i secret di YouTube ci sono (giro "elenco")
  if (data === 'colv' || data.startsWith('colv:')) {
    const runId = data.split(':')[1];
    await avviso((await richiediElenco(env, chat, true)) ? 'Controllo su GitHub, ≈1 min' : 'Non riesco a controllare adesso');
    await mem(env).scrivi(kAttesa(chat), { tipo: 'schermo', quale: 'collegamenti', runId, msg: msgId } satisfies Attesa);
    return mostra(env, chat, await schermoCollegamenti(env, runId), msgId);
  }

  // nome di cartella scritto in chat: 👉 suggerimento, 🚀 monta, ⚙️ opzioni
  if (data.startsWith('q:')) {
    const [, azione, x = ''] = data.split(':');
    if (azione === 'c') {
      const nome = (await leggi<Cartelle>(env, 'cartelle'))?.elenco[Number(x)];
      if (!nome) { await avviso('Elenco cambiato, riscrivi il nome'); return; }
      await avviso();
      return mostraRapido(env, chat, nome, msgId);
    }
    const a = await leggi<Attesa>(env, kAttesa(chat));
    if (a?.tipo !== 'rapido') { await avviso('Questa proposta è scaduta'); return mostra(env, chat, await pannello(env, chat), msgId); }
    if (azione === 'm') { await avviso('Avvio…'); return lancia(env, chat, { cartella: a.cartella, brief: `Stile: ${(await impostazioni(env)).stile}` }, msgId); }
    if (azione === 's') { await avviso('Avvio senza tagli…'); return lancia(env, chat, { cartella: a.cartella, brief: `Stile: ${(await impostazioni(env)).stile}. senza tagli` }, msgId); }
    if (azione === 'o') { await avviso(); return vaiAPasso(env, chat, { tipo: 'nuovo', passo: 'stile', dati: { cartella: a.cartella } }, msgId); }
    return avviso();
  }

  if (data.startsWith('r:')) {
    const [, azione, poi = ''] = data.split(':');
    const k = kR(chat);
    const files = (await leggi<FileTg[]>(env, k.file)) || [];
    if (!files.length) { await avviso('Nessun file in attesa'); return mostra(env, chat, await pannello(env, chat), msgId); }
    if (azione === 'svuota') {
      await avviso('Annullato');
      await svuotaRaccolta(env, chat);
      return mostra(env, chat, { testo: '🗑 Raccolta annullata. I file restano nella chat: rimandameli quando vuoi.', tasti: [[MENU]] }, msgId);
    }
    if (azione === 'nomeauto') {
      await avviso();
      const att = await leggi<Attesa>(env, kAttesa(chat));
      const p = (['subito', 'domande', 'scheda'].includes(poi) ? poi : 'scheda') as 'subito' | 'domande' | 'scheda';
      return nomeRaccolta(env, chat, att?.tipo === 'nome_raccolta' ? att : { tipo: 'nome_raccolta', poi: p, msg: msgId }, nomeAutomatico());
    }
    const nome = await leggi<string>(env, k.nome);
    if (nome && azione === 'subito') { await avviso('Avvio…'); return lanciaRaccolta(env, chat, nome, conStile('', (await impostazioni(env)).stile), msgId); }
    if (nome && azione === 'domande') { await avviso(); return vaiAPasso(env, chat, { tipo: 'nuovo', passo: PRIMO_TELEGRAM, dati: { cartella: nome, telegram: true } }, msgId); }
    // serve il nome (o lo si vuole cambiare)
    await avviso();
    const dopo: 'subito' | 'domande' | 'scheda' = azione === 'subito' || azione === 'domande' ? azione : 'scheda';
    const id = await invia(env, chat, {
      testo: `✏️ <b>Come si chiama il video?</b>\nScrivimi il nome: diventa la sua cartella su Drive.${nome ? `\nAdesso: <i>${esc(nome)}</i>` : ''}`,
      tasti: [[tasto(`Usa «${nomeAutomatico()}»`, `r:nomeauto:${dopo}`)], [ANNULLA]],
    });
    return mem(env).scrivi(kAttesa(chat), { tipo: 'nome_raccolta', poi: dopo, msg: id } satisfies Attesa);
  }

  if (data.startsWith('l:')) {
    const a = await leggi<Attesa>(env, kAttesa(chat));
    if (a?.tipo !== 'lotto') { await avviso('Questa schermata è scaduta'); return mostra(env, chat, await pannello(env, chat), msgId); }
    const [, azione, x = ''] = data.split(':');
    const c = await leggi<Cartelle>(env, 'cartelle');
    const elenco = (c?.elenco || []).slice(0, MAX_CARTELLE_LOTTO);
    if (azione === 't') {
      const n = elenco[Number(x)];
      if (n) a.scelte = a.scelte.includes(n) ? a.scelte.filter((y) => y !== n) : [...a.scelte, n];
    } else if (azione === 'tutte') a.scelte = [...elenco];
    else if (azione === 'nessuna') a.scelte = [];
    else if (azione === 'p') a.pagina = Number(x) || 0;
    else if (azione === 's') a.stile = nomeStile(x) || a.stile;
    else if (azione === 'aggiorna') { await avviso((await richiediElenco(env, chat, true)) ? 'Aggiorno l\'elenco, ≈1 min' : 'Elenco non disponibile'); return mostraLotto(env, chat, a, msgId); }
    else if (azione === 'avvia' && a.scelte.length) {
      await avviso(`Avvio ${a.scelte.length}…`);
      const scelte = [...a.scelte];
      const stile = a.stile || (await impostazioni(env)).stile;
      await mostra(env, chat, { testo: `${titolo('📦', scelte.length === 1 ? 'Avviato 1 montaggio' : `Avviati ${scelte.length} montaggi`, `Stile ${esc(stile)}`)}\n\n${scelte.map((n) => `• ${esc(n)}`).join('\n')}\n\n<i>Ognuno ha la sua scheda qui sotto; il video arriva appena è pronto.</i>`, tasti: [[tasto('📊 Stato', 'stato'), MENU]] }, msgId);
      for (const n of scelte) await lancia(env, chat, { cartella: n, brief: `Stile: ${stile}` });
      return;
    }
    await avviso();
    return mostraLotto(env, chat, a, msgId);
  }
  if (data === 'noop') return avviso();

  if (data.startsWith('i:')) {
    const [, chiave, valore] = data.split(':') as [string, keyof Imp | 'avanzate', string];
    if (chiave === 'avanzate') { await avviso(); return mostra(env, chat, await schermoAvanzate(env), msgId); }
    const imp = { ...(await impostazioni(env)), [chiave]: valore, ...(chiave === 'prova' ? { provaScelta: true } : {}) } as Imp;
    await mem(env).scrivi('impostazioni', imp);
    await avviso('Salvato');
    // si resta nella sezione che si sta cambiando
    const sezione = chiave === 'versione' || chiave === 'modello' ? schermoAvanzate : chiave === 'ai' || chiave === 'gemini' ? schermoImpAi : chiave === 'prova' ? schermoImpPubblicazione : schermoImpostazioni;
    return mostra(env, chat, await sezione(env), msgId);
  }

  if (data.startsWith('w:')) {
    const a = await leggi<Attesa>(env, kAttesa(chat));
    if (a?.tipo !== 'nuovo') { await avviso('Questa procedura è scaduta'); return mostra(env, chat, await pannello(env, chat), msgId); }
    const [, azione, x = '', y = ''] = data.split(':');
    if (azione === 'aggiorna') {
      await avviso((await richiediElenco(env, chat, true)) ? 'Aggiorno l\'elenco, ≈1 min' : 'Elenco non disponibile: scrivi il nome');
      return vaiAPasso(env, chat, a, msgId);
    }
    if (azione === 'indietro') {
      await avviso();
      // il formato si chiede dopo la serie, fuori da ORDINE
      return vaiAPasso(env, chat, { ...a, passo: a.passo === 'formato' ? 'serie' : ORDINE[Math.max(0, ORDINE.indexOf(a.passo) - 1)] }, msgId);
    }
    if (azione === 'p' && a.passo === 'cartella') { await avviso(); return vaiAPasso(env, chat, { ...a, pagina: Number(x) || 0 }, msgId); }
    if (azione === 'opz') { await avviso(); return vaiAPasso(env, chat, { ...a, passo: 'opzioni', modifica: false }, msgId); }
    if (azione === 'usa' && a.passo === 'cartella' && a.dati.scritta) { await avviso(); return rispondiPasso(env, chat, a, a.dati.scritta, msgId); }
    if (azione === 'riepilogo') { await avviso(); return vaiAPasso(env, chat, { ...a, passo: 'riepilogo', modifica: false }, msgId); }
    if (azione === 'mod') { await avviso(); return vaiAPasso(env, chat, { ...a, passo: x as Passo, modifica: true }, msgId); }
    if (azione === 'car') {
      const carosello = !a.dati.carosello;
      await avviso(carosello ? 'Carosello domani: la didascalia rimanda alle prove' : 'Niente carosello collegato');
      return vaiAPasso(env, chat, { ...a, dati: { ...a.dati, carosello }, passo: 'riepilogo', modifica: false }, msgId);
    }
    if (azione === 'sf') {
      const sfida = !a.dati.sfida;
      await avviso(sfida ? 'Tre aperture dello stesso video: qualche minuto in più' : 'Una sola apertura, come sempre');
      return vaiAPasso(env, chat, { ...a, dati: { ...a.dati, sfida }, passo: 'riepilogo', modifica: false }, msgId);
    }
    if (azione === 'st') {
      const senzaTagli = !a.dati.senzaTagli;
      await avviso(senzaTagli ? 'Senza tagli: il video resta intero' : 'Con i tagli della regia');
      return vaiAPasso(env, chat, { ...a, dati: { ...a.dati, senzaTagli }, passo: 'riepilogo', modifica: false }, msgId);
    }
    if (azione === 'avvia' || azione === 'ante') {
      const stili = azione === 'ante' ? (a.dati.confronta || []) : [];
      if (azione === 'ante' && stili.length < 2) return avviso('Scegline almeno 2');
      await avviso(azione === 'ante' ? 'Avvio il confronto…' : 'Avvio…');
      const base = (await impostazioni(env)).stile;
      const brief = componiBrief(a.dati, stili[0] || base);
      const extra = stili.length >= 2 ? { stili: stili.join('|') } : {};
      if (a.dati.telegram) return lanciaRaccolta(env, chat, a.dati.cartella || '', brief, msgId, extra.stili, a.dati.formato);
      return lancia(env, chat, { cartella: a.dati.cartella, brief, ...extra, formato: a.dati.formato }, msgId);
    }
    if (azione === 'con') { await avviso(); return vaiAPasso(env, chat, { ...a, passo: 'confronta' }, msgId); }
    if (azione === 'cf' && a.passo === 'confronta') {
      const st = tuttiStili()[Number(x)];
      if (!st) return avviso('Stile non trovato');
      const cur = a.dati.confronta || [];
      if (!cur.includes(st.nome) && cur.length >= 3) { await avviso('Massimo 3'); return; }
      await avviso();
      const confronta = cur.includes(st.nome) ? cur.filter((n) => n !== st.nome) : [...cur, st.nome];
      return vaiAPasso(env, chat, { ...a, dati: { ...a.dati, confronta } }, msgId);
    }
    if (azione === 'c' && a.passo === 'cartella') {
      const c = await leggi<Cartelle>(env, 'cartelle');
      const nome = x === '*' ? '' : c?.elenco[Number(x)];
      if (nome === undefined) { await avviso('Elenco cambiato, riprova'); return vaiAPasso(env, chat, a, msgId); }
      await avviso();
      return rispondiPasso(env, chat, a, nome, msgId);
    }
    if (azione === 'v' && a.passo === x) { await avviso(); return rispondiPasso(env, chat, a, y, msgId); }
    return avviso(); // tasto di un passo già superato
  }

  // tasti sul video finito / sull'errore (stile: terza parte, per Cambia stile)
  const [azione, runId, ...resto] = data.split(':');
  const memoGrezzo = runId ? await leggi<RunMemo | string>(env, `run:${runId}`) : undefined;
  const memo: RunMemo | undefined = typeof memoGrezzo === 'string' ? { nome: memoGrezzo } : memoGrezzo;
  if (!memo) return avviso('Non trovo più questo montaggio');
  if (azione === 'ok') {
    await avviso('Approvato ✔︎');
    await mem(env).scrivi(`run:${runId}`, { ...memo, approvato: true });
    const v = ((await leggi<VideoFatto[]>(env, 'video')) || []).find((x) => x.runId === runId);
    return tg(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: msgId, reply_markup: { inline_keyboard: [[tasto('📤 Pubblica', `pub:${runId}`, 'primary')], ...rigaSfida(runId, v), [tasto('✅ Approvato', 'noop'), tasto('➕ Altre azioni', `piu:${runId}`)], [link('📂 Drive', URL_98)]] } });
  }
  // ➕ gli altri tasti, sullo stesso messaggio
  if (azione === 'piu' || azione === 'meno') {
    await avviso();
    const v = ((await leggi<VideoFatto[]>(env, 'video')) || []).find((x) => x.runId === runId);
    const tasti = azione === 'piu' ? tastiAltreAzioni(runId, v?.runUrl, v) : tastiRisultato(runId, v?.runUrl, v);
    return tg(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: msgId, reply_markup: tastiera(tasti) });
  }
  if (azione.startsWith('pub')) return tastoPubblica(env, chat, azione, runId, memo, msgId, avviso);
  // 🎨 Cambia stile: scelta dello stile → 🧪 prova dei primi secondi o 🎬 video intero, con la stessa regia
  if (azione === 'stl') { await avviso(); return mostra(env, chat, schermoCambiaStile(runId, memo), msgId); }
  if (azione === 'sts' || azione === 'sp' || azione === 'sv') {
    const stile = nomeStile(resto.join(':'));
    if (!stile) { await avviso('Stile non trovato'); return mostra(env, chat, schermoCambiaStile(runId, memo), msgId); }
    if (azione === 'sts') { await avviso(); return mostra(env, chat, schermoProvaStile(runId, memo, stile), msgId); }
    await avviso(azione === 'sp' ? `Prova ${PROVA_S} s · ${stile}…` : `Video intero · ${stile}…`);
    return lancia(env, chat, { cartella: memo.nome, origine: '98', brief: conAltroStile(memo.brief, stile), azione: 'render', secondi: azione === 'sp' ? PROVA_S : undefined }, msgId);
  }
  if (azione === 'fix') {
    await avviso();
    const id = await invia(env, chat, {
      testo: `✏️ <b>Cosa cambio in ${esc(memo.nome)}?</b>\nScrivilo normale, per esempio:\n<i>hook più corto · più inquadrature del prodotto · togli APP ANKER · chiudi su BOCCIATO · parole chiave più in alto</i>`,
      tasti: [[tasto('✖️ Annulla', 'annulla')]],
    });
    return mem(env).scrivi(kAttesa(chat), { tipo: 'correzione', nome: memo.nome, runId, msg: id } satisfies Attesa);
  }
  if (azione === 'redo') {
    await avviso();
    return invia(env, chat, {
      testo: `🔁 <b>Rifaccio ${esc(memo.nome)} da zero?</b>\nNuova regia: tagli e testo possono cambiare. Il video attuale resta su Drive.\n\n<i>Per tenere la stessa regia usa 🔄 Rifai solo la grafica o 🎨 Cambia stile.</i>`,
      tasti: [[tasto('✅ Sì, rifai da zero', `redo!:${runId}`, 'success')], [ANNULLA]],
    });
  }
  if (azione === 'redo!') { await avviso('Avvio…'); return lancia(env, chat, { cartella: memo.nome, origine: '98', brief: memo.brief }, msgId); }
  // stessa regia, nuovo render (colore, grafica, stile aggiornati): niente AI, pochi minuti
  if (azione === 'ren') { await avviso('Rifaccio il render…'); return lancia(env, chat, { cartella: memo.nome, origine: '98', brief: memo.brief, azione: 'render' }); }
  if (azione === 'retry') {
    await avviso('Riprovo…');
    return lancia(env, chat, {
      cartella: memo.nome, origine: memo.origine || (memo.correzione || memo.azione ? '98' : '97'), correzione: memo.correzione, brief: memo.brief,
      azione: memo.azione, secondi: memo.secondi,
    });
  }
  return avviso();
}

function schermoCambiaStile(runId: string, memo: RunMemo): Schermo {
  const attuale = memo.stile || stileDelBrief(memo.brief);
  return {
    testo: [
      titolo('🎨', `Cambia stile a ${esc(memo.nome)}`, attuale ? `Adesso: <b>${esc(attuale)}</b>` : ''), '',
      'Tagli e testo restano uguali: cambiano grafica, colore e sottotitoli.', '',
      ...tuttiStili().map((x) => `${x.tasto}: <i>${esc(tronca(cosaFa(x), 90))}</i>`),
    ].join('\n'),
    tasti: [...righeStili((x) => tasto(`${x.tasto}${x.nome === attuale ? ' ✓' : ''}`, `sts:${runId}:${x.nome}`)), [ANNULLA]],
  };
}
function schermoProvaStile(runId: string, memo: RunMemo, stile: string): Schermo {
  return {
    testo: [
      titolo('🎨', `${esc(memo.nome)} in ${esc(stile)}`, 'Il video attuale resta su Drive.'), '',
      `🧪 <b>Prova ${PROVA_S} s</b>: solo l'inizio, arriva prima. Per vedere colore e grafica.`,
      '🎬 <b>Video intero</b>: tutto il video col nuovo stile, come nuova versione su Drive.',
    ].join('\n'),
    tasti: [
      [tasto(`🧪 Prova ${PROVA_S} s`, `sp:${runId}:${stile}`, 'primary')], [tasto('🎬 Video intero', `sv:${runId}:${stile}`)],
      [tasto('◀️ Indietro', `stl:${runId}`), ANNULLA],
    ],
  };
}

// ---------- 📤 Pubblica: Instagram (reel di prova) e YouTube Shorts ----------
// Il bot avvia il workflow "pubblica" (scripts/pubblica.mjs) con l'ID del video su Drive, la
// didascalia e le scelte di Denis; il workflow risponde su /notify (tipo 'pubblicato') con lo
// stesso codice monouso (nonce), così l'esito arriva sul messaggio giusto.
const PUB_WORKFLOW = 'pubblica.yml';

// dove si pubblica davvero: scelto da Denis e collegato (YouTube non ancora saputo = si prova)
const destinazioni = (p: Pubblica, c: Collegamenti) => ({ ig: p.ig !== false && c.ig, yt: p.yt !== false && c.yt !== false, tt: p.tt !== false && Boolean(c.tt) });
const elencoDest = (d: { ig: boolean; yt: boolean; tt: boolean }) => [d.ig && 'Instagram', d.yt && 'YouTube', d.tt && 'TikTok'].filter(Boolean) as string[];

// «Instagram, YouTube e TikTok»
const inFila = (x: string[]) => (x.length > 1 ? `${x.slice(0, -1).join(', ')} e ${x[x.length - 1]}` : x[0] || '');
async function schermoPubblica(env: Env, runId: string, memo: RunMemo): Promise<Schermo> {
  const p = memo.pubblica!;
  const imp = await impostazioni(env);
  const c = await collegamenti(env);
  const { ig, yt, tt } = destinazioni(p, c);
  const daCollegare = !c.ig || c.yt === false || !c.tt;
  const scelte = elencoDest({ ig, yt, tt });
  const sceglieModo = tt && Boolean(c.ttDiretto); // il tasto verde dice anche che tipo di video è: su TikTok cambia l'etichetta
  const inCoda = (await leggiCoda(depsCoda(env))).find((v) => v.runId === runId);
  const no = '<i>no</i>', manca = '⚠️ <i>da collegare</i>';
  return {
    testo: [
      titolo('📤', `Pubblica ${esc(memo.nome)}`, scelte.length ? `Pronto per ${inFila(scelte)}. Niente parte finché non premi il tasto verde.` : '⚠️ Nessuna piattaforma scelta: toccane una qui sotto.'), '',
      `📸 Instagram: ${!c.ig ? manca : ig ? `✅ ${esc(PROVA[imp.prova].nome)}` : no}`,
      `▶️ YouTube Shorts: ${c.yt === false ? manca : yt ? `✅ «${esc(p.youtube?.titolo || memo.nome)}»` : no}`,
      `🎵 TikTok: ${!c.tt ? manca : sceglieModo ? '✅ online subito, con la didascalia' : tt ? '✅ <i>bozza nella tua app: testo e copertina li metti tu</i>' : no}`,
      ...(sceglieModo ? ['<i>🛍 Con prodotto = esce senza etichetta: collega subito il prodotto nell\'app, ti mando i passi.</i>'] : []),
      ...(ig ? [avvisoFinestraReel()] : []), ...(inCoda ? [`🗓 In coda: esce da solo <b>${quandoTesto(inCoda.quando)}</b>. Se lo pubblichi adesso lo tolgo dalla coda.`] : []), '',
      p.didascalia ? `<b>Didascalia</b> (vale anche su YouTube)\n<blockquote expandable>${esc(p.didascalia)}</blockquote>` : '⚠️ <b>Manca la didascalia</b>: scrivila con ✏️, oppure pubblica senza.',
    ].join('\n'),
    tasti: [
      ...(sceglieModo
        ? [[tasto('✅ Pubblica: video normale', `pubn!:${runId}`, 'success')], [tasto('🛍 Pubblica: con prodotto', `pubp!:${runId}`, 'success')], ...(c.ttBozza ? [[tasto('📥 Pubblica, su TikTok solo bozza', `pubb!:${runId}`)]] : [])]
        : scelte.length ? [[tasto(`✅ Pubblica su ${inFila(scelte)}`, `pub!:${runId}`, 'success')]] : []),
      ...(inCoda ? [[tasto('🗓 Vedi in coda', `cq:v:${runId}`)]] : scelte.length ? [[tasto('🗓 Metti in coda', `cq:una:${runId}`, 'primary')]] : []),
      ...aCoppie([...(c.ig ? [tasto(`${ig ? '✅' : '⬜️'} Instagram`, `pubig:${runId}`)] : []), ...(c.yt !== false ? [tasto(`${yt ? '✅' : '⬜️'} YouTube`, `pubyt:${runId}`)] : []), ...(c.tt ? [tasto(`${tt ? '✅' : '⬜️'} TikTok`, `pubtt:${runId}`)] : [])]),
      [tasto('✏️ Didascalia', `pubm:${runId}`), tasto('✏️ Titolo YouTube', `pubt:${runId}`)],
      ...(daCollegare ? [[tasto('🔗 Collega', `pubguida:${runId}`)]] : []),
      [ANNULLA],
    ],
  };
}

// dalla coda (coda.ts): come esce il Reel l'ha già approvato Denis; `parte` divide i video con prodotto, dove TikTok aspetta il suo tocco
type DallaCoda = { prova: string; parte: 'tutto' | 'senza-tiktok' | 'tiktok' };
type InUscita = { runId: string; chat: string; msg?: number; sfida?: string; parte?: DallaCoda['parte']; prima?: string };
async function confermaPubblicazione(env: Env, chat: string, runId: string, memo: RunMemo, msgId?: number, coda?: DallaCoda): Promise<string | null> {
  if (!memo.pubblica?.fileId || !memo.pubblica.file) return 'Mancano i dati per pubblicare. Rifallo con Solo render.';
  if (memo.pubblicato === 'in corso') return 'Pubblicazione già in corso';
  const soloTikTok = coda?.parte === 'tiktok'; // il resto è già uscito
  if (memo.pubblicato && !soloTikTok) return 'Già pubblicato';
  const imp = await impostazioni(env);
  const prova = PROVA[(coda?.prova as Imp['prova']) || imp.prova] || PROVA[imp.prova];
  const p = memo.pubblica;
  const c = await collegamenti(env);
  const dest = destinazioni(p, c);
  if (soloTikTok) dest.ig = dest.yt = false;
  if (coda?.parte === 'senza-tiktok') dest.tt = false;
  const ttModo = dest.tt && c.ttDiretto ? p.ttModo : undefined;
  if (!dest.ig && !dest.yt && !dest.tt) return p.ig === false && p.yt === false && p.tt === false ? 'Scegli almeno una piattaforma' : 'Prima collega Instagram, YouTube o TikTok';
  if (dest.tt && !ttModo && !c.ttBozza) return 'Per TikTok scegli dal bot: video normale o con prodotto';
  const nonce = crypto.randomUUID().replace(/-/g, '');
  const dati = {
    nonce, nome: memo.nome, file: p.file, fileId: p.fileId, didascalia: p.didascalia, titolo: p.youtube?.titolo || memo.nome,
    copertina: p.copertina ?? 0, ...(p.copertinaId ? { copertinaId: p.copertinaId } : {}), ...(p.percorso ? { percorso: p.percorso, casa: p.casa } : {}), ig: dest.ig, yt: dest.yt, tt: dest.tt, ...(ttModo ? { ttModo } : {}), prova: prova.api,
  };
  const r = await gh(env, `/actions/workflows/${PUB_WORKFLOW}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { dati: JSON.stringify(dati) } }) });
  if (r.status !== 204) return `GitHub ${r.status}: ${(await r.text()).slice(0, 300)}`;
  await mem(env).scrivi(`run:${runId}`, { ...memo, pubblicato: 'in corso' } satisfies RunMemo);
  await mem(env).scrivi(`pub:${nonce}`, { runId, chat, msg: msgId, ...(coda ? { parte: coda.parte, prima: memo.pubblicato } : {}) } satisfies InUscita);
  if (!coda && (await leggiCoda(depsCoda(env))).some((v) => v.runId === runId)) await mem(env).codaCambia([], [runId]); // pubblicato a mano prima dell'ora
  if (coda && !soloTikTok) return null; // esce da solo: un messaggio unico, quando è online
  const dove = [dati.ig ? `📸 Instagram (${prova.nome})` : '', dati.yt ? '▶️ YouTube Shorts' : '', dati.tt ? `🎵 TikTok (${ttModo === 'prodotto' ? 'online, poi colleghi il prodotto' : ttModo ? 'online' : 'bozza nella tua app'})` : ''].filter(Boolean).join('\n');
  await mostra(env, chat, { testo: `⏳ <b>Pubblico ${esc(memo.nome)}</b>\n${dove}\n<i>2–4 minuti: ti scrivo qui i link appena è online.</i>` }, msgId);
  return null;
}

async function tastoPubblica(env: Env, chat: string, azione: string, runId: string, memo: RunMemo, msgId: number | undefined, avviso: (t?: string) => Promise<unknown>) {
  if (!memo.pubblica?.fileId || !memo.pubblica.file) {
    await avviso();
    return invia(env, chat, { testo: `${titolo('📤', `${esc(memo.nome)} non è pronto da pubblicare`)}\nMancano didascalia e titolo: è una prova, o un video vecchio.\nRifai solo la grafica: pochi minuti, stessa regia, e arriva pronto.`, tasti: [[tasto('🔄 Rifai solo la grafica', `ren:${runId}`, 'primary')], [MENU]] });
  }
  if (memo.pubblicato) {
    await avviso(memo.pubblicato === 'in corso' ? 'Pubblicazione già in corso' : 'Già pubblicato');
    return memo.pubblicato === 'in corso' ? undefined : invia(env, chat, { testo: `✅ <b>${esc(memo.nome)}</b> è già pubblicato.\n${memo.pubblicato}`, tasti: [[MENU]] });
  }
  const imp = await impostazioni(env);
  if (azione === 'pub') { await avviso(); return invia(env, chat, await schermoPubblica(env, runId, memo)); }
  if (azione === 'pubr') { await avviso(); return mostra(env, chat, await schermoPubblica(env, runId, memo), msgId); }
  if (azione === 'pubguida') { await avviso(); return mostra(env, chat, await schermoCollegamenti(env, runId), msgId); }
  if (azione === 'pubig' || azione === 'pubyt' || azione === 'pubtt') {
    const k = azione === 'pubig' ? 'ig' : azione === 'pubyt' ? 'yt' : 'tt';
    const nuovo = { ...memo, pubblica: { ...memo.pubblica, [k]: memo.pubblica[k] === false } } satisfies RunMemo;
    await mem(env).scrivi(`run:${runId}`, nuovo);
    await avviso();
    return mostra(env, chat, await schermoPubblica(env, runId, nuovo), msgId);
  }
  if (azione === 'pubm' || azione === 'pubt') {
    await avviso();
    const campo = azione === 'pubt' ? 'titolo' : 'didascalia';
    const attuale = campo === 'titolo' ? memo.pubblica.youtube?.titolo || memo.nome : memo.pubblica.didascalia;
    const id = await mostra(env, chat, {
      testo: `✏️ <b>Scrivimi ${campo === 'titolo' ? 'il titolo nuovo per YouTube' : 'la didascalia nuova'}</b>\n${esc(memo.nome)} · ${campo === 'didascalia' ? 'hashtag e link compresi' : 'al massimo 100 caratteri'}.\n\nAdesso (tocca per copiare):\n<code>${esc(attuale || '—')}</code>`,
      tasti: [[tasto('◀️ Indietro', `pubr:${runId}`), ANNULLA]],
    }, msgId);
    return mem(env).scrivi(kAttesa(chat), { tipo: 'didascalia', runId, campo, msg: id } satisfies Attesa);
  }
  // il tipo di video si salva nel montaggio: 🔁 Riprova lo ripete uguale
  if (azione === 'pubn!' || azione === 'pubp!' || azione === 'pubb!') memo = { ...memo, pubblica: { ...memo.pubblica, ttModo: azione === 'pubn!' ? 'diretto' : azione === 'pubp!' ? 'prodotto' : undefined } };
  else if (azione !== 'pub!') return avviso();
  await avviso('Avvio la pubblicazione…');
  const err = await confermaPubblicazione(env, chat, runId, memo, msgId);
  if (err) return mostra(env, chat, { testo: errore('La pubblicazione non è partita', err), tasti: [[tasto('🔁 Riprova', `${azione}:${runId}`)], [tasto('◀️ Indietro', `pubr:${runId}`), MENU]] }, msgId);
}

type EsitoPiattaforma = { ok: boolean; id?: string; link?: string; errore?: string; saltato?: boolean; prova?: boolean; privato?: boolean; bozza?: boolean; inAttesa?: boolean; diretto?: boolean; prodotto?: boolean };
// TikTok Shop, Accademia UE (18/05/2026): i video senza prodotto degli ultimi 30 giorni si collegano dall'app, solo con prodotti in vetrina
const COLLEGA_PRODOTTO = '\n\n🛍 <b>Collega subito il prodotto</b>: finché non lo fai il video è senza etichetta\nApp TikTok → TikTok Shop Creator Center → Toolkit → <b>Collega prodotti</b> → <b>Collega</b> su questo video → scegli il prodotto.\n<i>Deve essere già nella tua vetrina. Una volta messo non si cambia più. Se dopo non vedi l\'etichetta della commissione, accendi tu la divulgazione dei contenuti nelle impostazioni del post.</i>';
async function onPubblicato(env: Env, n: { nonce?: string; nome?: string; instagram?: EsitoPiattaforma; youtube?: EsitoPiattaforma; tiktok?: EsitoPiattaforma; spostato?: boolean; errore?: string; run_url?: string }) {
  const k = `pub:${String(n.nonce || '').replace(/[^0-9a-f]/gi, '')}`;
  const p = n.nonce ? await leggi<InUscita>(env, k) : undefined;
  if (!p) return;
  await mem(env).cancella(k);
  if (p.sfida) return esitoSfida(depsSfida(env), p.chat, p.runId, p.sfida, n.instagram, n.errore);
  const memo = await leggi<RunMemo>(env, `run:${p.runId}`);
  const nome = memo?.nome || n.nome || 'Il video';
  const riga = (icona: string, chi: string, e?: EsitoPiattaforma, extra = '') => !e ? ''
    : e.inAttesa ? `${icona} ${chi}: ⏳ <i>${esc(tronca(e.errore || 'TikTok sta ancora elaborando', 300))}</i>`
    : e.ok ? `${icona} ${chi}: ✅ online${extra}` : e.saltato ? `${icona} ${chi}: <i>${esc(e.errore || 'saltato')}</i>` : `${icona} ${chi}: ❌ ${esc(tronca(e.errore || 'errore', 300))}`;
  const righe = [
    riga('📸', 'Instagram', n.instagram, n.instagram?.prova ? ' come reel di prova (lo vedono prima i non follower)' : ''),
    riga('▶️', 'YouTube', n.youtube, n.youtube?.privato ? '\n<i>⚠️ YouTube lo tiene privato finché il collegamento non è verificato: rendilo pubblico da YouTube Studio.</i>' : ''),
    riga('🎵', 'TikTok', n.tiktok, n.tiktok?.diretto ? '' : ' · 📥 <b>bozza pronta</b> nella posta della tua app TikTok: aprila, aggiungi testo e copertina e pubblica tu'),
    n.errore ? `⚠️ ${esc(tronca(n.errore, 300))}` : '',
    n.spostato ? '<i>Il video è in 03 · Da pubblicare.</i>' : '',
  ].filter(Boolean);
  const riuscito = Boolean(n.instagram?.ok || n.youtube?.ok || n.tiktok?.ok);
  const links = [
    ...(n.instagram?.ok && n.instagram.link ? [link('📸 Apri su Instagram', n.instagram.link)] : []),
    ...(n.youtube?.ok && n.youtube.link ? [link('▶️ Apri su YouTube', n.youtube.link)] : []),
    ...(n.tiktok?.ok && n.tiktok.link ? [link('🎵 Apri su TikTok', n.tiktok.link)] : []),
  ];
  if (memo) {
    const fatto = [n.instagram?.ok ? `📸 ${n.instagram.link}` : '', n.youtube?.ok ? `▶️ ${n.youtube.link}` : '', n.tiktok?.ok ? (n.tiktok.diretto ? `🎵 ${n.tiktok.link || 'TikTok: online'}` : '🎵 TikTok: bozza nella tua app') : ''].filter(Boolean).join('\n');
    // pubblicato da una parte sola: l'altra si può ritentare (il video è già in 99, quindi solo da qui)
    // dalla coda, TikTok esce dopo il resto: i link di prima restano, e il file intanto può essere passato in 03
    const pubblica = p.parte === 'senza-tiktok' && n.spostato && memo.pubblica ? { pubblica: { ...memo.pubblica, percorso: `${CARTELLE_DRIVE['03'].drive}/${memo.pubblica.file}` } } : {};
    await mem(env).scrivi(`run:${p.runId}`, { ...memo, ...pubblica, pubblicato: riuscito ? [p.prima, fatto].filter(Boolean).join('\n') : p.prima } satisfies RunMemo);
  }
  const aspettaTikTok = p.parte === 'senza-tiktok' && riuscito;
  const tikTokNo = p.parte === 'tiktok' && !riuscito; // resta in attesa: si può ritoccare il tasto
  if (aspettaTikTok || tikTokNo) { const v = (await leggiCoda(depsCoda(env))).find((x) => x.runId === p.runId); if (v) await mem(env).codaCambia([{ ...v, partito: undefined, aspetta: true }]); }
  else if (p.parte) await mem(env).codaCambia([], [p.runId]);
  await mostra(env, p.chat, {
    testo: `${riuscito ? '✅' : '⚠️'} <b>${esc(nome)}${riuscito ? ' è uscito' : ' non è uscito'}</b>\n${righe.join('\n')}${n.tiktok?.ok && n.tiktok.prodotto ? COLLEGA_PRODOTTO : ''}${n.tiktok?.ok && !n.tiktok.diretto && memo?.pubblica?.didascalia ? `\n\n🎵 <b>Testo per la bozza TikTok</b> (tocca per copiare):\n<pre>${esc(tronca(memo.pubblica.didascalia, 2000))}</pre>` : ''}${aspettaTikTok ? `\n\n${ASPETTA_TIKTOK}` : ''}`,
    tasti: [
      ...(aspettaTikTok ? [tastoTikTok(p.runId)] : []),
      ...(links.length ? [links] : []),
      [...(!riuscito ? [tasto('🔁 Riprova', `${p.parte === 'tiktok' ? 'cq:tt' : 'pub!'}:${p.runId}`)] : []), ...(n.run_url ? [link('🔧 Dettagli tecnici', n.run_url)] : [])],
      [MENU],
    ],
  }, p.msg);
}

// chiave Instagram: la prima arriva dal secret IG_TOKEN, poi il bot la rinnova ogni settimana
// (dura 60 giorni) e tiene in memoria quella nuova
// `base`: il secret da cui viene la chiave rinnovata. Se Denis mette un secret nuovo vince quello
// (30/10: "Cannot parse token" con una chiave vecchia in memoria al posto della nuova). Spazi, a capo
// e virgolette incollati per sbaglio si tolgono.
type ChiaveIg = { token: string; rinnovata: number; base?: string };
const pulisciChiave = (t?: string) => (t || '').trim().replace(/^["']+|["']+$/g, '').replace(/\s+/g, '') || undefined;
async function chiaveInstagram(env: Env): Promise<string | undefined> {
  const segreto = pulisciChiave(env.IG_TOKEN);
  const m = await leggi<ChiaveIg>(env, 'ig_token');
  if (segreto && (!m || m.base !== segreto)) return segreto;
  return pulisciChiave(m?.token) || segreto;
}
async function rinnovaChiaveInstagram(env: Env) {
  const token = await chiaveInstagram(env);
  // la chiave di sistema del login unificato (EAA…) non scade: niente da rinnovare
  if (!token || chiaveFacebook(token)) return;
  const r = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(30_000) });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; error?: { message?: string } };
  if (r.ok && j.access_token) { await mem(env).scrivi('ig_token', { token: j.access_token, rinnovata: Date.now(), base: pulisciChiave(env.IG_TOKEN) } satisfies ChiaveIg); return; }
  for (const chat of autorizzati(env)) {
    await invia(env, chat, { testo: errore('Chiave di Instagram non rinnovata', `HTTP ${r.status}: ${j.error?.message || 'nessun dettaglio'}`, 'Se è scaduta serve una chiave nuova: i passi sono in 🔗 Collegamenti.'), tasti: [[tasto('🔗 Collegamenti', 'col')], [MENU]] }, true);
  }
}

// ---------- notifiche da regista.mjs ----------
// prova: render di prova (primi N s); link: il video su Drive; esempi/link: analisi degli esempi di uno stile
type Info = {
  file?: string; durata?: number; tagli?: number; sorgenti?: number; voce?: string; keywords?: string[]; note?: string; stile?: string;
  ai?: { chi: string; modello: string; input: number; output: number; usd?: number } | null; minuti?: number; correzione?: string; errore?: string;
  pubblica?: Pubblica; prova?: number; link?: string; esempi?: number; confronta?: boolean;
  documentario?: boolean; // giro di documentario.yml (motore Rotolo): sotto il video solo Drive e log
  motion?: boolean; // ✨ Motion (motion.yml): didascalia corta, niente tagli né sorgenti
  idea?: boolean; // ✍️ animazione scritta dall'AI: sotto il video ✏️ Correggi
  scaletta?: string[]; avvisi?: string[];
  orizzontale?: boolean; // video 16:9 (Kal Orizzontale): a Telegram si dichiara 1280x720, non 720x1280
  quattroTerzi?: boolean; // video 4:3 (1440×1080): a Telegram 960x720
  sfida?: Apertura[]; // 🥊 le altre aperture dello stesso video (A = questo)
};
type SceltaStile = { nome: string; stili: string[]; scelta?: string };
// azione: com'è partito il giro (monta, render, esempi, regia, elenco); prova: secondi del render di prova
type Notify = {
  tipo?: 'fase' | 'esito' | 'cartelle' | 'vuoto' | 'pubblicato' | 'avviso'; esito?: string; nome: string; testo: string; ok?: boolean; foto?: string;
  nonce?: string; instagram?: EsitoPiattaforma; youtube?: EsitoPiattaforma; spostato?: boolean; errore?: string;
  run_url?: string; run_id?: string; step?: IdFase; minuti?: number; versione?: string; origine?: '97' | '98'; info?: Info; richiesto?: string;
  cartelle?: string[]; vai?: string[]; tgFile?: boolean; stili?: string[]; stili_info?: InfoStile[]; yt?: boolean;
  azione?: string; prova?: number;
};

function didascalia(nome: string, info?: Info, testo = ''): string {
  if (!info || info.durata == null) return `✅ <b>${esc(nome)}</b>\n\n${esc(tronca(testo, 900))}`;
  if (info.motion) return `✨ <b>${esc(nome)}</b>\n${esc(info.stile || 'Motion')}\n⏱ ${durataTesto(info.durata)}  ·  ⌛ ${info.minuti ?? '?'} min`;
  const versione = info.file ? info.file.replace(/\.mp4$/i, '').replace(`${nome} - `, '') : 'FINALE';
  const ai = info.ai ? `🧠 ${esc(info.ai.chi)} ${esc(info.ai.modello.replace(/^claude-/, '').replace(/-\d{8}$/, ''))} · ${kTok(info.ai.input + info.ai.output)} token${info.ai.usd != null ? ` (≈ $${info.ai.usd.toFixed(2)} API)` : ''}` : '';
  const righe = [
    info.prova ? `🧪 <b>${esc(nome)}</b> · prova: i primi ${info.prova} s` : `✅ <b>${esc(nome)}</b> · ${esc(versione)}`,
    `${info.stile ? `🎨 ${esc(info.stile)} · ` : ''}⏱ ${durataTesto(info.durata)}`,
    info.correzione ? `✏️ ${esc(tronca(info.correzione, 80))}` : '',
    info.prova ? '<i>Ti piace? Monta il video intero, oppure prova un altro stile.</i>' : '',
    info.avvisi?.length ? `⚠️ ${esc(tronca(info.avvisi.join(' · '), 180))}` : '',
  ].filter(Boolean);
  const altro = [
    `✂️ ${info.tagli} tagli · 🎥 ${info.sorgenti} ${info.sorgenti === 1 ? 'sorgente' : 'sorgenti'} · ⌛ ${info.minuti ?? '?'} min`,
    info.voce ? `🎙 voce ${esc(info.voce)}` : '',
    info.keywords?.length ? `🔑 ${esc(tronca(info.keywords.join(' · '), 160))}` : '',
    info.scaletta?.length ? `📋 ${esc(tronca(info.scaletta.join(' → '), 140))}` : '',
    ai,
  ].filter(Boolean);
  if (info.note) altro.push(`📝 ${esc(tronca(info.note, Math.max(80, 900 - righe.join('\n').length - altro.join('\n').length)))}`);
  return `${righe.join('\n')}\n${dettagli(altro)}`;
}

// tasti sotto il video: render di prova → video intero o altro stile; video vero → le azioni di ogni giorno, il resto in «Altre azioni»
type SottoVideo = Pick<Info, 'prova' | 'stile' | 'link' | 'documentario' | 'idea'> & { sfida?: unknown };
const rigaSfida = (runId: string, info?: SottoVideo): Kb => (info?.sfida ? [[tasto('🥊 Sfida dei ganci', `sf:apri:${runId}`)]] : []);
const fondoVideo = (runUrl?: string, info?: SottoVideo): Button[] => [link('📂 Drive', info?.link || URL_98), ...(runUrl ? [link('🔧 Dettagli tecnici', runUrl)] : [])];
function tastiRisultato(runId?: string, runUrl?: string, info?: SottoVideo): Kb {
  const drive = fondoVideo(runUrl, info);
  if (info?.idea) return [[tasto('✏️ Correggi', 'mo:c:idea'), tasto('✨ Un altro', 'mo')], drive];
  if (!runId || info?.documentario) return [drive];
  if (info?.prova) {
    return [
      [tasto('🎬 Monta il video intero', info.stile ? `sv:${runId}:${info.stile}` : `ren:${runId}`, 'primary')],
      [tasto('🎨 Prova un altro stile', `stl:${runId}`)],
      drive,
    ];
  }
  return [
    [tasto('📤 Pubblica', `pub:${runId}`, 'primary')],
    ...rigaSfida(runId, info),
    [tasto('✏️ Correggi', `fix:${runId}`), tasto('🎨 Cambia stile', `stl:${runId}`)],
    [tasto('👍 Approva', `ok:${runId}`), tasto('➕ Altre azioni', `piu:${runId}`)],
    [link('📂 Drive', info?.link || URL_98)],
  ];
}
const tastiAltreAzioni = (runId: string, runUrl?: string, info?: SottoVideo): Kb => [
  [tasto('🔄 Rifai solo la grafica', `ren:${runId}`)],
  [tasto('🔁 Rifai da zero', `redo:${runId}`)],
  fondoVideo(runUrl, info),
  [tasto('◀️ Indietro', `meno:${runId}`), MENU],
];

// memo del giro alla fine: dati per pubblicare, stile e (se non partito da qui) com'era partito
const memoFinale = (vecchio: RunMemo | string | undefined, nome: string, origine?: '97' | '98', info?: Info, azione?: string): RunMemo => ({
  ...(typeof vecchio === 'object' ? vecchio : {}), nome,
  ...(origine ? { origine } : {}),
  ...(info?.correzione ? { correzione: info.correzione } : {}),
  ...(info?.pubblica ? { pubblica: info.pubblica, pubblicato: undefined } : {}),
  ...(info?.stile ? { stile: info.stile } : {}),
  ...(azione === 'render' ? { azione: 'render' as const } : {}),
  ...(info?.prova ? { secondi: info.prova } : {}),
});

async function onNotify(env: Env, n: Notify) {
  if (n.tipo === 'pubblicato') return onPubblicato(env, n);
  const chats = autorizzati(env);
  if (typeof n.tgFile === 'boolean' && (await fileInChatPronti(env)) !== n.tgFile) await mem(env).scrivi('tg_file', n.tgFile);
  if (n.tipo === 'cartelle') {
    await mem(env).scrivi('cartelle', { elenco: n.cartelle || [], vai: n.vai || [], aggiornato: Date.now() } satisfies Cartelle);
    if (Array.isArray(n.stili)) { await mem(env).scrivi('stili_drive', n.stili); STILI_DRIVE = n.stili; }
    if (Array.isArray(n.stili_info)) { await mem(env).scrivi('stili_info', n.stili_info); INFO_STILI = n.stili_info; }
    if (typeof n.yt === 'boolean') await mem(env).scrivi('yt_pronto', n.yt);
    const inAttesa = (await leggi<string[]>(env, 'attesa_elenco')) || [];
    await mem(env).scrivi('attesa_elenco', []);
    // il giro è arrivato: niente più "⏳ aggiorno" nelle schermate ridisegnate qui sotto
    await mem(env).scrivi('elenco_richiesto', 0);
    for (const chat of inAttesa) {
      const a = await leggi<Attesa>(env, kAttesa(chat));
      if (a?.tipo === 'nuovo' && a.passo === 'cartella') await mostra(env, chat, await schermoPasso(env, a), a.msg);
      else if (a?.tipo === 'lotto') await mostra(env, chat, await schermoLotto(env, a), a.msg);
      else if (a?.tipo === 'schermo') {
        await mostra(env, chat, a.quale === 'stili' ? await schermoStili(env) : await schermoCollegamenti(env, a.runId), a.msg);
        await mem(env).cancella(kAttesa(chat));
      }
    }
    return;
  }
  // 🛡️ avvisi della Guardia (guardia.yml): file troncati su main, token di Claude scaduto, chiave Gemini rifiutata
  if (n.tipo === 'avviso') {
    // l'intestazione dice chi scrive: 🛡️ Guardia (allarmi) o 🎬 Vetrina (video pronto), mai confusi
    const chi = n.nome === 'Vetrina' ? '🎬 <b>Vetrina</b>' : n.nome === 'Editoriale' ? '📰 <b>Editoriale</b>' : '🛡️ <b>Guardia</b>';
    for (const chat of chats) await invia(env, chat, { testo: `${chi}\n${esc(tronca(String(n.testo || ''), 3000))}`, tasti: [[MENU]] });
    return;
  }
  if (n.tipo === 'vuoto') {
    const pendenti = (await leggi<Pendente[]>(env, 'pendenti')) || [];
    const i = pendenti.findIndex((p) => p.nome === '');
    const s: Schermo = { testo: `${titolo('⚡', 'Nessuna cartella con VAI', 'Non ho montato niente.')}\n\nScegli tu la cartella, oppure metti un file <code>VAI</code> in quelle da montare.`, tasti: [[tasto('🆕 Nuovo video', 'nuovo', 'primary')], [link('📂 Da editare', URL_97), MENU]] };
    if (i >= 0) { const p = pendenti.splice(i, 1)[0]; await mem(env).scrivi('pendenti', pendenti); await mostra(env, p.chat, s, p.msg); }
    else for (const chat of chats) await invia(env, chat, s, true);
    return;
  }
  // analisi degli esempi, prova della sola regia, copia degli originali, analisi prima del tap: niente scheda di montaggio
  // 👥 girato dell'app arrivato in 05 · Archivio: da qui continua il bot Squadra
  if (n.azione === 'squadra') {
    if (n.tipo === 'fase') return;
    const s: Schermo = n.ok
      ? { testo: `👥 <b>Girato alla Squadra</b> · ${esc(n.nome)}
${esc(tronca(n.testo, 500))}`, tasti: [[MENU]] }
      : { testo: `⚠️ <b>Girato non arrivato alla Squadra</b> · ${esc(n.nome)}
<blockquote>${esc(tronca(n.testo, 500))}</blockquote>`, tasti: [[MENU]] };
    for (const chat of chats) await invia(env, chat, s, true);
    await avvisaApp(env, { tipo: 'archivio', titolo: n.ok ? 'Girato alla Squadra' : 'Copia non riuscita', corpo: n.nome, url: '/' });
    return;
  }
  if (n.azione === 'esempi' || n.azione === 'regia' || n.azione === 'archivio' || n.azione === 'prepara') {
    if (n.azione === 'prepara') {
      if (n.tipo === 'fase') return;
      const s: Schermo = n.ok
        ? { testo: `🎞 <b>Analisi pronta</b> · ${esc(n.nome)}\nQuando monti, parto dalla trascrizione già fatta. Il video non è ancora montato.`, tasti: [[MENU]] }
        : { testo: `⚠️ <b>Analisi anticipata non riuscita</b> · ${esc(n.nome)}\nIl montaggio la rifà da solo.\n<blockquote>${esc(tronca(n.testo, 400))}</blockquote>`, tasti: [[MENU]] };
      for (const chat of chats) await invia(env, chat, s, true);
      return;
    }
    if (n.azione === 'regia' && n.tipo !== 'fase') {
      await mem(env).scrivi('app:regia', { nome: n.nome, ok: Boolean(n.ok), testo: n.testo, quando: Date.now(), attesa: false, runUrl: n.run_url });
      await avvisaApp(env, { tipo: 'regia', titolo: n.ok ? 'Prova della regia' : 'Prova non riuscita', corpo: n.nome, url: '/' });
    }
    if (n.azione === 'archivio') {
      if (n.tipo === 'fase') return;
      const s: Schermo = n.ok
        ? { testo: `📥 <b>Originali su Drive</b> · ${esc(n.nome)}\n${esc(tronca(n.testo, 500))}`, tasti: [[link('📂 Da editare', URL_97)], [MENU]] }
        : { testo: `⚠️ <b>Copia su Drive non riuscita</b> · ${esc(n.nome)}\n<blockquote>${esc(tronca(n.testo, 500))}</blockquote>`, tasti: [[MENU]] };
      for (const chat of chats) await invia(env, chat, s, true);
      await avvisaApp(env, { tipo: 'archivio', titolo: n.ok ? 'Originali su Drive' : 'Copia non riuscita', corpo: n.nome, url: '/' });
      return;
    }
    if (n.tipo === 'fase') return;
    const log = n.run_url ? [link('🔧 Dettagli tecnici', n.run_url)] : [];
    const s: Schermo = !n.ok
      ? { testo: `⚠️ <b>${n.azione === 'esempi' ? 'Analisi degli esempi' : 'Prova della regia'} non riuscita</b> · ${esc(n.nome)}\n<blockquote>${esc(tronca(n.testo.replace(/^Errore:\s*/, ''), 700))}</blockquote>`, tasti: [[...log, MENU]] }
      : n.azione === 'esempi'
        ? { testo: `🔎 <b>Esempi di ${esc(n.nome)} analizzati</b>\n${n.info?.esempi ?? 'I'} video di riferimento: fogli di fotogrammi in <code>Stili/${esc(n.nome)}/esempi/_analisi</code>, pronti da studiare per lo stile.`, tasti: [[...(n.info?.link ? [link('📂 Apri su Drive', n.info.link)] : []), ...log]] }
        : { testo: `📝 <b>Prova della regia</b> · ${esc(n.nome)}\n<blockquote expandable>${esc(tronca(n.testo, 3500))}</blockquote>`, tasti: [[...log, MENU]] };
    for (const chat of chats) await invia(env, chat, s, true);
    return;
  }
  if (n.tipo === 'fase') {
    if (!n.run_id) { for (const chat of chats) await invia(env, chat, { testo: `<b>${esc(n.nome)}</b> · ${esc(n.testo)}` }, true); return; }
    const c = await cardDelGiro(env, n.run_id, n.nome, n.versione === 'v2' ? 'v2' : undefined, n.richiesto);
    const step = n.step || faseDaTesto(n.testo);
    if (step) { c.corrente = step; c.fasi[step] = pulisci(n.testo); }
    c.minuti = n.minuti ?? Number(/\((\d+) min\)\s*$/.exec(n.testo)?.[1] ?? c.minuti);
    c.inCoda = false;
    if (n.prova) c.prova = n.prova;
    if (n.azione === 'render') c.soloRender = true;
    if (n.origine) {
      const memo = await leggi<RunMemo | string>(env, `run:${n.run_id}`);
      await mem(env).scrivi(`run:${n.run_id}`, {
        ...(typeof memo === 'object' ? memo : {}), nome: n.nome, origine: n.origine,
        ...(n.azione === 'render' ? { azione: 'render' as const } : {}), ...(n.prova ? { secondi: n.prova } : {}),
      } satisfies RunMemo);
    }
    return aggiornaCard(env, n.run_id, c, n.run_url);
  }

  // esito
  if (n.run_id) {
    await mem(env).scrivi(`run:${n.run_id}`, memoFinale(await leggi<RunMemo | string>(env, `run:${n.run_id}`), n.nome, n.origine, n.info, n.azione));
    await ricordaSfida(depsSfida(env), n.run_id, n.nome, n.info?.sfida);
    const c = await cardDelGiro(env, n.run_id, n.nome);
    c.fine = n.ok ? 'ok' : 'ko';
    if (!n.ok) {
      const causa = (n.info?.errore || n.testo || '').replace(/^Errore:\s*/i, '').split('\n').map((s) => s.trim()).filter(Boolean)[0] || '';
      if (causa) c.errore = causa.slice(0, 400);
    }
    if (n.step) c.corrente = n.step;
    if (n.minuti != null) c.minuti = n.minuti;
    if (n.prova) c.prova = n.prova;
    await aggiornaCard(env, n.run_id, c, n.run_url);
  }
  const { muto } = await diNotte(depsNotte(env), n.nome);
  if (!n.ok) {
    const causa = n.info?.errore || n.testo.replace(/^Errore:\s*/, '').split('\n\n')[0];
    const doc = Boolean(n.info?.documentario);
    const cosa = doc ? 'Documentario' : n.prova ? 'Render di prova' : n.azione === 'render' ? 'Render' : 'Montaggio';
    const s: Schermo = {
      testo: `⚠️ <b>${cosa} non riuscito</b> · ${esc(n.nome)}${n.step ? `\nSi è fermato qui: ${FASI.find((f) => f.id === n.step)?.nome}.` : ''}\n<blockquote>${esc(tronca(causa, 700))}</blockquote>`,
      tasti: [
        // documentario: 🔁 rimanda alla scelta della cartella del documentario, non al montaggio classico (regista.yml)
        ...(doc ? [[tasto('🔁 Riprova', 'doc')]] : n.run_id ? [[tasto('🔁 Riprova', `retry:${n.run_id}`)]] : []),
        ...(/non trovo la cartella/i.test(causa) ? [[tasto('🆕 Scegli la cartella', 'nuovo')]] : []),
        [...(n.run_url ? [link('🔧 Dettagli tecnici', n.run_url)] : []), MENU],
      ],
    };
    for (const chat of chats) await invia(env, chat, s, muto);
    return esitoNotte(depsNotte(env), n.nome, false);
  }
  // riuscito ma il video non è passato: foto di anteprima
  const corpo = didascalia(n.nome, n.info, n.testo);
  const tasti = tastiRisultato(n.run_id, n.run_url, n.info);
  let fotoId: string | undefined; // la foto si carica una volta, poi si riusa il file_id
  for (const chat of chats) {
    if (n.foto) {
      const form = new FormData();
      form.append('chat_id', chat);
      form.append('caption', corpo);
      form.append('parse_mode', 'HTML');
      form.append('reply_markup', JSON.stringify(tastiera(tasti)));
      if (muto) form.append('disable_notification', 'true');
      if (fotoId) form.append('photo', fotoId);
      else form.append('photo', new Blob([Uint8Array.from(atob(n.foto), (ch) => ch.charCodeAt(0))], { type: 'image/jpeg' }), 'anteprima.jpg');
      const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`, { method: 'POST', body: form, signal: AbortSignal.timeout(120_000) });
      if (r.ok) {
        const j = (await r.json()) as { result?: { photo?: { file_id: string }[] } };
        fotoId ??= j.result?.photo?.at(-1)?.file_id;
        continue;
      }
    }
    await invia(env, chat, { testo: corpo, tasti }, muto);
  }
  await esitoNotte(depsNotte(env), n.nome, true);
  if (n.run_id && n.info?.durata != null) {
    await ricordaVideo(env, {
      runId: n.run_id, nome: n.nome, file: n.info.file, stile: n.info.stile, durata: n.info.durata, prova: n.info.prova, link: n.info.link,
      runUrl: n.run_url, quando: Date.now(), foto: fotoId, corpo,
    });
    if (!muto) await avvisaApp(env, { tipo: 'video', titolo: n.info.prova ? 'Prova pronta' : 'Video pronto', corpo: n.nome, url: `/?video=${n.run_id}` });
  }
}

// copertina del video per Reel e TikTok: come foto (da guardare) e come file in qualità piena
// (Telegram comprime le foto; su TikTok si carica dal telefono come copertina)
// Dopo la copertina: descrizione e 5 hashtag, ognuno in un blocco da copiare con un tocco
async function onCopertina(env: Env, form: FormData) {
  const foto = form.get('foto');
  const nome = String(form.get('nome') || '');
  const descrizione = String(form.get('descrizione') || '').trim();
  const hashtag = String(form.get('hashtag') || '').trim();
  if ((!foto || typeof foto === 'string') && !descrizione) return 'foto mancante';
  const testi = descrizione ? [
    `📝 <b>Descrizione</b> — ${esc(nome)}`, `<pre>${esc(descrizione.slice(0, 2000))}</pre>`,
    ...(hashtag ? ['#️⃣ <b>Hashtag</b>', `<pre>${esc(hashtag.slice(0, 300))}</pre>`] : []),
    '<i>Tocca un blocco per copiarlo.</i>',
  ].join('\n') : '';
  const { muto } = await diNotte(depsNotte(env), nome);
  for (const chat of autorizzati(env)) {
    if (!foto || typeof foto === 'string') { await invia(env, chat, { testo: testi }, muto); continue; }
    const out = new FormData();
    out.append('chat_id', chat);
    out.append('caption', `🖼 <b>Copertina</b> — ${esc(nome)}\nSu Instagram la metto io quando pubblichi dal bot. Per TikTok: salva il file qui sotto e caricalo come copertina.`);
    out.append('parse_mode', 'HTML');
    out.append('photo', foto, 'copertina.jpg');
    if (muto) out.append('disable_notification', 'true');
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`, { method: 'POST', body: out, signal: AbortSignal.timeout(120_000) });
    const doc = new FormData();
    doc.append('chat_id', chat);
    doc.append('document', foto, `${nome || 'video'} - copertina.jpg`);
    if (muto) doc.append('disable_notification', 'true');
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendDocument`, { method: 'POST', body: doc, signal: AbortSignal.timeout(120_000) });
    if (testi) await invia(env, chat, { testo: testi }, muto);
  }
  return 'ok';
}

// 📰 Editoriale (7/12): anteprima del carosello del giorno (editoriale/genera.mjs) come album, poi la didascalia
// con «Pubblica ora» / «Salta». Senza tasti alle 13:30 lo pubblica comunque il workflow editoriale-pubblica.
async function onEditoriale(env: Env, form: FormData) {
  const giorno = String(form.get('data') || '').slice(0, 10);
  const caption = String(form.get('caption') || '');
  const prova = form.get('prova') === 'true';
  const foto = form.getAll('foto').filter((f): f is File => typeof f !== 'string').slice(0, 10);
  const video = form.getAll('video').filter((f): f is File => typeof f !== 'string');
  if (!foto.length || !/^\d{4}-\d{2}-\d{2}$/.test(giorno)) return new Response('foto o data mancanti', { status: 400 });
  let arrivato = false;
  for (const chat of autorizzati(env)) {
    const album = new FormData();
    album.append('chat_id', chat);
    // pagine animate: il video NN.mp4 prende il posto della foto NN.jpg
    const pagine = foto.map((f) => video.find((v) => v.name.replace(/\.mp4$/, '') === f.name.replace(/\.jpg$/, '')) || f);
    album.append('media', JSON.stringify(pagine.map((f, i) => ({ type: f.name.endsWith('.mp4') ? 'video' : 'photo', media: `attach://p${i}` }))));
    pagine.forEach((f, i) => album.append(`p${i}`, f, f.name.endsWith('.mp4') ? `${String(i + 1).padStart(2, '0')}.mp4` : `${String(i + 1).padStart(2, '0')}.jpg`));
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMediaGroup`, { method: 'POST', body: album, signal: AbortSignal.timeout(120_000) });
    // prova (campo «prova»): stessa anteprima ma senza tasti, «Pubblica ora» pubblicherebbe il carosello vero di oggi
    const id = await invia(env, chat, prova
      ? { testo: `🧪 <b>Prova del carosello</b> · ${foto.length} pagine\nSolo da guardare: non si pubblica.\n\n<pre>${esc(caption.slice(0, 3000))}</pre>` }
      : {
          testo: `📰 <b>Carosello di oggi</b> · ${foto.length} pagine\nVa su Instagram alle 13:30, se non lo salti.\n\n<pre>${esc(caption.slice(0, 3000))}</pre>`,
          tasti: [[tasto('📤 Pubblica ora', `ed:p:${giorno}`), tasto('⏭ Salta', `ed:s:${giorno}`)]],
        });
    arrivato ||= r.ok && Boolean(id);
  }
  return arrivato ? new Response('ok') : new Response('anteprima non arrivata', { status: 502 });
}

// foto profilo del bot (workflow foto-bot, grafica/avatar-bot.jpg): la imposta con
// setMyProfilePhoto e la manda in chat con l'esito, così Denis la ha comunque
async function onFotoProfilo(env: Env, form: FormData) {
  const foto = form.get('foto');
  if (!foto || typeof foto === 'string') return 'foto mancante';
  const imposta = new FormData();
  imposta.append('photo', JSON.stringify({ type: 'static', photo: 'attach://foto' }));
  imposta.append('foto', foto, 'avatar.jpg');
  const r = (await (await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setMyProfilePhoto`, { method: 'POST', body: imposta, signal: AbortSignal.timeout(120_000) })).json()) as { ok: boolean; description?: string };
  const testo = r.ok
    ? '🎬 <b>Nuova foto profilo impostata.</b>\nSe non la vedi subito, chiudi e riapri la chat.'
    : `🎬 <b>Foto profilo del bot</b>\nNon sono riuscito a impostarla da solo (<code>${esc(r.description || 'errore')}</code>): mettila da @BotFather → /mybots → Edit Bot → Edit Botpic, mandando questa foto.`;
  for (const chat of autorizzati(env)) {
    const out = new FormData();
    out.append('chat_id', chat);
    out.append('caption', testo);
    out.append('parse_mode', 'HTML');
    out.append('photo', foto, 'avatar.jpg');
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`, { method: 'POST', body: out, signal: AbortSignal.timeout(120_000) });
    // come file, per poterla salvare in qualità piena
    const doc = new FormData();
    doc.append('chat_id', chat);
    doc.append('document', foto, 'regista-den.jpg');
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendDocument`, { method: 'POST', body: doc, signal: AbortSignal.timeout(120_000) });
  }
  return r.ok ? 'ok' : `non impostata: ${r.description}`;
}

// video finale (≤ 50 MB, limite dei bot): arriva già compresso da regista.mjs.
// Si carica una volta sola; agli altri utenti si rimanda lo stesso file_id.
async function onVideo(env: Env, form: FormData) {
  const nome = String(form.get('nome') || '');
  const runId = String(form.get('run_id') || '');
  const runUrl = String(form.get('run_url') || '');
  const testo = String(form.get('testo') || '');
  let info: Info | undefined;
  try { info = form.get('info') ? JSON.parse(String(form.get('info'))) : undefined; } catch { /* vecchio formato */ }
  const video = form.get('video');
  // file_id: il runner ha già caricato l'anteprima su Telegram (11/11): niente 36 MB da far passare di qui
  const giaCaricato = String(form.get('file_id') || '').trim();
  if (!giaCaricato && (!video || typeof video === 'string')) return false;
  if (runId && !info?.confronta) {
    await mem(env).scrivi(`run:${runId}`, memoFinale(await leggi<RunMemo | string>(env, `run:${runId}`), nome, undefined, info, info?.prova ? 'render' : undefined));
    await ricordaSfida(depsSfida(env), runId, nome, info?.sfida);
    const c = await cardDelGiro(env, runId, nome);
    c.fine = 'ok';
    c.corrente = 'carico';
    if (info?.minuti != null) c.minuti = info.minuti;
    if (info?.prova) c.prova = info.prova;
    await aggiornaCard(env, runId, c, runUrl);
  } else if (runId && info?.confronta) {
    const c = await cardDelGiro(env, runId, nome);
    c.corrente = 'render';
    if (info.minuti != null) c.minuti = info.minuti;
    c.fasi.render = `prova 10 s · ${info.stile || ''}`;
    await aggiornaCard(env, runId, c, runUrl);
  }
  const corpo = info?.confronta
    ? `🧪 <b>${esc(nome)}</b> · ${esc(info.stile || '')}\nprimi 10 secondi. Il tasto arriva sotto, quando ci sono tutte.`
    : didascalia(nome, info, testo);
  const tasti = info?.confronta ? [] : tastiRisultato(runId || undefined, runUrl || undefined, info);
  let fileId: string | undefined = giaCaricato || undefined;
  let almenoUno = false;
  const { muto } = await diNotte(depsNotte(env), nome);
  for (const chat of autorizzati(env)) {
    const out = new FormData();
    out.append('chat_id', chat);
    out.append('caption', corpo);
    out.append('parse_mode', 'HTML');
    out.append('supports_streaming', 'true');
    if (muto) out.append('disable_notification', 'true');
    const misure = misureTelegram(info);
    out.append('width', String(misure.width));
    out.append('height', String(misure.height));
    if (form.get('durata')) out.append('duration', String(Math.round(Number(form.get('durata')))));
    if (tasti.length) out.append('reply_markup', JSON.stringify(tastiera(tasti)));
    if (fileId) out.append('video', fileId);
    else if (video && typeof video !== 'string') out.append('video', video, `${nome}.mp4`);
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendVideo`, { method: 'POST', body: out, signal: AbortSignal.timeout(120_000) });
    if (r.ok) {
      almenoUno = true;
      const j = (await r.json()) as { result?: { video?: { file_id: string } } };
      fileId ??= j.result?.video?.file_id;
    } else {
      await invia(env, chat, { testo: corpo, tasti }, muto); // se il video non passa, almeno la scheda
    }
  }
  if (runId && almenoUno) {
    await ricordaVideo(env, {
      runId, nome, file: info?.file, stile: info?.stile, durata: info?.durata, prova: info?.prova, link: info?.link,
      runUrl: runUrl || undefined, quando: Date.now(), video: fileId, corpo, ...(info?.sfida ? { sfida: true } : {}),
    });
    if (!muto) await avvisaApp(env, { tipo: 'video', titolo: info?.prova ? 'Prova pronta' : 'Video pronto', corpo: nome, url: `/?video=${runId}` });
  }
  await esitoNotte(depsNotte(env), nome, true);
  return almenoUno;
}

// ---------- menu comandi ----------
// ---------- social manager (social.ts) ----------
const depsSocial = async (env: Env): Promise<DepsSocial> => ({
  fetch: (i, o) => fetch(i, o),
  leggi: <T>(k: string) => leggi<T>(env, k),
  scrivi: (k, v) => mem(env).scrivi(k, v),
  cancella: (k) => mem(env).cancella(k),
  igToken: await chiaveInstagram(env),
  igUtente: env.IG_USER_ID,
  ttKey: env.TIKTOK_CLIENT_KEY,
  ttSecret: env.TIKTOK_CLIENT_SECRET,
  geminiKey: env.GEMINI_API_KEY,
  anthropicKey: env.ANTHROPIC_API_KEY,
});
const ORIGINE_FISSA = 'https://regista-telegram.denisnusinovic.workers.dev'; // dal cron non c'è una richiesta da cui leggerla
const origineBot = () => ORIGINE_BOT || ORIGINE_FISSA;

async function social(env: Env, chat: string) {
  const msg = await invia(env, chat, { testo: '⏳ Leggo Instagram e TikTok e preparo il piano… (circa un minuto)' }, true);
  await mem(env).socialDopo(chat, msg);
}
const TASTI_SOCIAL = () => [[tasto('🔄 Aggiorna', 'social'), tasto('💬 Commenti', 'commenti')], [tasto('🏆 Risultati', 'ri:giu'), MENU]];
async function completaSocial(env: Env, chat: string, msg?: number) {
  const testo = await pianoDelGiorno(await depsSocial(env));
  const tasti = TASTI_SOCIAL();
  if (await mostra(env, chat, { testo, tasti }, msg)) return;
  // Telegram ha rifiutato l'HTML: lo stesso testo senza formattazione, piuttosto che niente
  await invia(env, chat, { testo: testo.replace(/<[^>]+>/g, ''), tasti });
}
// ogni mattina dal cron, a tutte le chat autorizzate
async function socialMattina(env: Env) {
  const testo = await pianoDelGiorno(await depsSocial(env));
  for (const chat of autorizzati(env)) await invia(env, chat, { testo, tasti: TASTI_SOCIAL() });
}

// ---------- crescita (crescita.ts): commenti, "sta esplodendo", report, radar ----------
async function commentiOra(env: Env, chat: string) {
  const msg = await invia(env, chat, { testo: '⏳ Leggo i commenti nuovi di Instagram…' }, true);
  await mem(env).socialDopo(chat, msg, 'commenti');
}
async function reportOra(env: Env, chat: string) {
  const msg = await invia(env, chat, { testo: '⏳ Preparo il report della settimana… (circa un minuto)' }, true);
  await mem(env).socialDopo(chat, msg, 'report');
}
async function completaReport(env: Env, chat: string, msg?: number) {
  const testo = await reportSettimana(await depsSocial(env));
  const tasti = TASTI_SOCIAL();
  if (await mostra(env, chat, { testo, tasti }, msg)) return;
  await invia(env, chat, { testo: testo.replace(/<[^>]+>/g, ''), tasti });
}
// un messaggio per commento (al massimo 8 per giro) con la risposta proposta e i tasti
const MAX_COMMENTI = 8;
async function inviaCommenti(env: Env, chats: string[], silenzioso: boolean): Promise<number> {
  const d = await depsSocial(env);
  const nuovi = await commentiNuovi(d);
  if (!nuovi.length) return 0;
  const scelti = nuovi.slice(-MAX_COMMENTI);
  const p = await proposte(d, scelti);
  for (const c of scelti) {
    const salvato: CommentoSalvato = { ...c, proposta: p[c.id]?.risposta || undefined, spam: p[c.id]?.spam };
    const tasti = [
      [...(salvato.proposta && !salvato.spam ? [tasto('✅ Rispondi così', `cm:s:${c.id}`, 'success')] : []), tasto('✏️ Scrivo io', `cm:e:${c.id}`)],
      [tasto('🙈 Nascondi', `cm:h:${c.id}`), tasto('⏭ Salta', `cm:x:${c.id}`)],
    ];
    for (const chat of chats) salvato.msg = await invia(env, chat, { testo: testoCommento(salvato), tasti }, silenzioso);
    await mem(env).scrivi(kCommento(c.id), salvato);
  }
  if (nuovi.length > scelti.length) for (const chat of chats) await invia(env, chat, { testo: `💬 …e altri ${nuovi.length - scelti.length} commenti più vecchi: li trovi su Instagram.` }, true);
  return nuovi.length;
}
async function completaCommenti(env: Env, chat: string, msg?: number) {
  const quanti = await inviaCommenti(env, [chat], false);
  await mostra(env, chat, { testo: quanti ? `💬 ${quanti} commenti nuovi qui sotto.` : '💬 Nessun commento nuovo dall’ultima volta.', tasti: quanti ? undefined : [[MENU]] }, msg);
}
async function pubblicaRisposta(env: Env, chat: string, id: string, testo: string, msgId?: number) {
  const c = await leggi<CommentoSalvato>(env, kCommento(id));
  try {
    await rispondiCommento(await depsSocial(env), id, testo);
  } catch (e) {
    return invia(env, chat, { testo: errore('La risposta non è uscita', (e as Error).message), tasti: [[tasto('✏️ Riscrivila', `cm:e:${id}`)]] });
  }
  if (!c) return invia(env, chat, { testo: '✅ Risposta pubblicata.' });
  const fatto = { ...c, fatto: `✅ <i>Risposto: ${esc(testo)}</i>` };
  await mem(env).scrivi(kCommento(id), fatto);
  return mostra(env, chat, { testo: testoCommento(fatto) }, msgId);
}
// /radar nome1 nome2 … : account Instagram da tenere d'occhio nel report del lunedì (/radar via = svuota)
async function schermoRadar(env: Env, chat: string, resto: string) {
  const nomi = [...new Set((resto.match(/@?[\w.]{2,30}/g) || []).map((x) => x.replace(/^@/, '').toLowerCase()))];
  if (nomi.length === 1 && nomi[0] === 'via') { await mem(env).cancella(K_RADAR); return invia(env, chat, { testo: '🛰 Radar svuotato.', tasti: [[MENU]] }); }
  if (nomi.length) await mem(env).scrivi(K_RADAR, nomi.slice(0, 10));
  const att = (await leggi<string[]>(env, K_RADAR)) || [];
  return invia(env, chat, {
    testo: `🛰 <b>Radar</b>
Gli account che tieni d'occhio.

${att.length ? att.map((x) => `• @${esc(x)}`).join('\n') : '<i>Ancora nessuno.</i>'}

Nel 📈 Report: i loro post andati meglio negli ultimi 14 giorni.
Per cambiarli: <code>/radar nome1 nome2 …</code> (max 10, account creator o business). <code>/radar via</code> li toglie.`,
    tasti: [[tasto('📈 Report adesso', 'report')], fondo('soc')],
  });
}
// i lavori del cron (uno per allarme della Memoria, vedi accoda)
async function eseguiLavoro(env: Env, lavoro: LavoroSocial) {
  const chats = autorizzati(env);
  if (lavoro === 'rinnovo') return rinnovaChiaveInstagram(env);
  if (lavoro === 'mattina') return socialMattina(env);
  if (lavoro === 'commenti') { await inviaCommenti(env, chats, true); return; }
  const avvisi = await controllaEsplosioni(await depsSocial(env));
  for (const a of avvisi) for (const chat of chats) await invia(env, chat, { testo: a, tasti: [[tasto('💬 Commenti', 'commenti'), MENU]] });
}
async function schermoTikTok(env: Env): Promise<Schermo> {
  const d = await depsSocial(env);
  const s = await statoTikTok(d);
  if (!s.app) {
    return {
      testo: `${titolo('🎵', 'TikTok', '⚠️ Da collegare: manca l’app TikTok for Developers.')}\n\nSu Cloudflare → <code>regista-telegram</code> → Variables and Secrets metti <code>TIKTOK_CLIENT_KEY</code> e <code>TIKTOK_CLIENT_SECRET</code>.\nRedirect URI nell’app: <code>${esc(origineBot())}/tiktok/callback</code>`,
      tasti: [[MENU]],
    };
  }
  const scade = s.scade ? new Date(s.scade).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' }) : '';
  return {
    testo: s.collegato
      ? `${titolo('🎵', 'TikTok', '✅ Collegato')}\n\nRinnovo l’accesso da solo fino al ${esc(scade)}. Ricollega solo se 📈 Social dà errore.`
      : `${titolo('🎵', 'TikTok', '⚠️ Da collegare')}\n\nApri il link, accedi con @itsblackden e autorizza statistiche e bozze. Il link vale 15 minuti.`,
    tasti: [[link(s.collegato ? '🔗 Ricollega' : '🔗 Collega TikTok', await linkLoginTikTok(d, origineBot()))], fondo('soc')],
  };
}

// 🗂 sorter del girato (src/sorter.ts): il nome della cartella resta nella memoria del bot, a GitHub va un codice
const depsSorter = (env: Env): DepsSorter => ({
  leggi: <T,>(k: string) => leggi<T>(env, k), scrivi: (k, v) => mem(env).scrivi(k, v), cancella: (k) => mem(env).cancella(k),
  invia: (chat, s) => invia(env, chat, s), mostra: (chat, s, msg) => mostra(env, chat, s, msg), chats: autorizzati(env),
  async documento(chat, file) {
    const f = new FormData();
    f.append('chat_id', chat); f.append('document', file, 'Anteprima del girato.html');
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendDocument`, { method: 'POST', body: f, signal: AbortSignal.timeout(120_000) });
  },
  async lancia(inputs, cartella) {
    const richiesta = cartella ? crypto.randomUUID().replace(/-/g, '') : '';
    if (cartella) await mem(env).salvaRichiesta(richiesta, { cartella });
    const r = await gh(env, '/actions/workflows/riordino.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { ...inputs, ...(richiesta ? { richiesta } : {}) } }) });
    return r.status === 204 ? '' : erroreGh(r);
  },
});
// 🎬 regista di notte (src/notte.ts)
const depsNotte = (env: Env): DepsNotte => ({
  leggi: <T,>(k: string) => leggi<T>(env, k), scrivi: (k, v) => mem(env).scrivi(k, v), chats: autorizzati(env), adesso: () => Date.now(),
  invia: (chat, s, silenzioso) => invia(env, chat, s, silenzioso), mostra: (chat, s, msg) => mostra(env, chat, s, msg),
  async lancia(inputs) {
    const r = await gh(env, '/actions/workflows/regista-notte.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs }) });
    return r.status === 204 ? '' : erroreGh(r);
  },
});
// 🥊 sfida dei ganci (src/sfida.ts): ogni apertura è un giro di pubblica.yml, solo Instagram e sempre reel di prova «decido io»
const depsSfida = (env: Env): DepsSfida => ({
  leggi: <T,>(k: string) => leggi<T>(env, k), scrivi: (k, v) => mem(env).scrivi(k, v), chats: autorizzati(env), adesso: () => Date.now(),
  invia: (chat, s) => invia(env, chat, s), mostra: (chat, s, msg) => mostra(env, chat, s, msg),
  async stato(runId) {
    const memo = await leggi<RunMemo>(env, `run:${runId}`);
    return { didascalia: memo?.pubblica?.didascalia || '', uscito: Boolean(memo?.pubblicato), ig: (await collegamenti(env)).ig };
  },
  async pubblica(chat, runId, v) {
    const memo = await leggi<RunMemo>(env, `run:${runId}`), p = memo?.pubblica;
    if (!memo || !p) return 'Mancano i dati per pubblicare';
    const nonce = crypto.randomUUID().replace(/-/g, '');
    await mem(env).scrivi(`pub:${nonce}`, { runId, chat, sfida: v.lettera });
    const dati = { nonce, sfida: v.lettera, nome: memo.nome, file: v.file, fileId: v.fileId, didascalia: p.didascalia, titolo: p.youtube?.titolo || memo.nome, copertina: v.copertina ?? p.copertina ?? 0, ...(p.copertinaId ? { copertinaId: p.copertinaId } : {}), ig: true, yt: false, tt: false, prova: PROVA.manuale.api };
    const r = await gh(env, `/actions/workflows/${PUB_WORKFLOW}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { dati: JSON.stringify(dati) } }) });
    if (r.status === 204) return '';
    await mem(env).cancella(`pub:${nonce}`);
    return erroreGh(r);
  },
  numeri: async (ids) => numeriReel(await depsSocial(env), ids),
  async prepara(runId, v) {
    const memo = (await leggi<RunMemo>(env, `run:${runId}`))!;
    const nuovo = { ...memo, pubblica: { ...memo.pubblica!, file: v.file, fileId: v.fileId, copertina: v.copertina ?? memo.pubblica!.copertina, ig: false } } satisfies RunMemo;
    await mem(env).scrivi(`run:${runId}`, nuovo);
    return schermoPubblica(env, runId, nuovo);
  },
});
// 🏆 risultati della settimana (src/risultati.ts)
const depsRisultati = (env: Env): DepsRisultati => ({
  leggi: <T,>(k: string) => leggi<T>(env, k), scrivi: (k, v) => mem(env).scrivi(k, v), cancella: (k) => mem(env).cancella(k), chats: autorizzati(env), adesso: () => Date.now(),
  invia: (chat, s) => invia(env, chat, s), mostra: (chat, s, msg) => mostra(env, chat, s, msg),
  async lancia() {
    const r = await gh(env, '/actions/workflows/risultati.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { modo: 'tasto' } }) });
    return r.status === 204 ? '' : erroreGh(r);
  },
});
// 🗓 coda di pubblicazione (src/coda.ts)
const GIORNI_DA_DRIVE = 14; // un video preparato da 📤 Pubblica e mai pubblicato resta tra quelli da scegliere due settimane
const depsCoda = (env: Env): DepsCoda => {
  const memoDi = async (runId: string) => { const m = await leggi<RunMemo | string>(env, `run:${runId}`); return typeof m === 'object' && m.pubblica?.fileId && m.pubblica.file ? m as RunMemo & { pubblica: Pubblica } : undefined; };
  return {
    leggi: <T,>(k: string) => leggi<T>(env, k), scrivi: (k, v) => mem(env).scrivi(k, v), cancella: (k) => mem(env).cancella(k),
    cambia: (metti, togli) => mem(env).codaCambia(metti, togli), prendi: () => mem(env).codaPrendi(),
    invia: (chat, s) => invia(env, chat, s), mostra: (chat, s, msg) => mostra(env, chat, s, msg), adesso: () => Date.now(),
    ttDiretto: async () => Boolean(env.BUFFER_API_KEY), prova: async () => (await impostazioni(env)).prova,
    async video() {
      const inCoda = new Set((await leggiCoda({ leggi: (k) => leggi(env, k) })).map((v) => v.runId));
      const montati = ((await leggi<VideoFatto[]>(env, 'video')) || []).filter((v) => !v.prova).map((v) => ({ runId: v.runId, quando: v.quando }));
      const daDrive = Object.entries(await mem(env).elenco('run:pv')).map(([k, m]) => ({ runId: k.slice(4), quando: (m as RunMemo).quando || 0 })).filter((v) => Date.now() - v.quando < GIORNI_DA_DRIVE * 86400_000);
      const nomi = new Set<string>(), fuori: { runId: string; nome: string; didascalia: boolean }[] = [];
      for (const v of [...montati, ...daDrive].sort((a, b) => b.quando - a.quando)) {
        const memo = await memoDi(v.runId);
        if (!memo || nomi.has(memo.nome)) continue;
        nomi.add(memo.nome); // solo la versione più nuova: se quella è uscita o in coda, le vecchie non si propongono
        const sfida = await leggi<Sfida>(env, `sfida:${v.runId}`); // 🥊 finché non c'è un vincitore non si sa quale apertura far uscire
        if (memo.pubblicato || inCoda.has(v.runId) || (sfida && !sfida.scelta && sfida.versioni.some((x) => x.uscita || x.inCorso))) continue;
        fuori.push({ runId: v.runId, nome: memo.nome, didascalia: Boolean(memo.pubblica.didascalia) });
      }
      return fuori;
    },
    async dove(runId) { const memo = await memoDi(runId); return memo && !memo.pubblicato ? { nome: memo.nome, ...destinazioni(memo.pubblica, await collegamenti(env)) } : null; },
    async pubblica(v, parte, msg) {
      const memo = await memoDi(v.runId);
      return memo ? (await confermaPubblicazione(env, v.chat, v.runId, { ...memo, pubblica: { ...memo.pubblica, ttModo: v.modo } }, msg, { prova: v.prova, parte })) || '' : 'Non trovo più questo video';
    },
    async sblocca(runId) { const memo = await memoDi(runId); if (memo?.pubblicato === 'in corso') await mem(env).scrivi(`run:${runId}`, { ...memo, pubblicato: undefined } satisfies RunMemo); },
  };
};
// 📤 Pubblica un video qualsiasi (src/scegli-video.ts): il video scelto resta nella memoria del bot, a GitHub va un codice
const depsScegli = (env: Env): DepsScegli => ({
  leggi: <T,>(k: string) => leggi<T>(env, k), scrivi: (k, v) => mem(env).scrivi(k, v), cancella: (k) => mem(env).cancella(k),
  invia: (chat, s) => invia(env, chat, s), mostra: (chat, s, msg) => mostra(env, chat, s, msg),
  codice: () => crypto.randomUUID().replace(/-/g, ''), adesso: () => Date.now(), pcAcceso: () => pcAcceso((k) => leggi<number>(env, k), Date.now()),
  async copertina(chat, foto, s, nome) {
    const manda = async (metodo: string, campi: Record<string, string>, campo: string, file: string) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ chat_id: chat, ...campi })) f.append(k, v);
      f.append(campo, foto, file);
      const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${metodo}`, { method: 'POST', body: f, signal: AbortSignal.timeout(120_000) });
      return ((await r.json().catch(() => null)) as { ok?: boolean } | null)?.ok;
    };
    await manda('sendDocument', {}, 'document', `${nome} - copertina.jpg`); // qualità piena, per TikTok
    if (!(await manda('sendPhoto', { caption: s.testo, parse_mode: 'HTML', reply_markup: JSON.stringify(tastiera(s.tasti || [])) }, 'photo', 'copertina.jpg'))) await invia(env, chat, s);
  },
  async lancia(modo, codice, dati) {
    if (dati) await mem(env).salvaRichiesta(codice, dati);
    const r = await gh(env, '/actions/workflows/prepara-pubblica.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { modo, ...(codice ? { richiesta: codice } : {}) } }) });
    return r.status === 204 ? '' : erroreGh(r);
  },
});
// 🖥 Monta sul PC (pc.ts)
const depsPc = (env: Env): DepsPc => ({
  leggi: (k) => leggi(env, k), scrivi: (k, v) => mem(env).scrivi(k, v), cancella: (k) => mem(env).cancella(k),
  elenco: async <T>(prefisso: string) => (await mem(env).elenco(prefisso)) as Record<string, T>,
  controllo: (impronta) => mem(env).pcControllo(impronta), guardia: () => mem(env).pcGuardia(), segna: (a) => mem(env).pcSegna(a),
  invia: (chat, s, silenzioso) => invia(env, chat, s, silenzioso), mostra: (chat, s, msg) => mostra(env, chat, s, msg),
  // l'anteprima arriva già pronta per Telegram e passa di qui senza fermarsi: in memoria non ci starebbe
  togliTasti: (chat, msg) => togliTasti(env, chat, msg),
  video: async (chat, req, tasti) => {
    const dove = new URLSearchParams({ chat_id: chat, reply_markup: JSON.stringify(tastiera(tasti)) });
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendVideo?${dove}`, {
      method: 'POST', headers: { 'content-type': req.headers.get('content-type') || '' }, body: req.body, signal: AbortSignal.timeout(180_000), duplex: 'half',
    } as RequestInit);
    return r.json();
  },
  videoNuovo: () => videoNuovo(depsScegli(env)),
  chats: autorizzati(env), menu: MENU, adesso: () => Date.now(),
});

// nel menu «/» solo i comandi di ogni giorno; gli altri funzionano lo stesso e stanno in ❓ Guida → Tutti i comandi
const COMANDI = [
  { command: 'menu', description: 'Tutto parte da qui' },
  { command: 'nuovo', description: 'Monta un nuovo video' },
  { command: 'stato', description: 'Cosa sta succedendo adesso' },
  { command: 'pubblica', description: 'Scegli un video: copertina, testo, pubblica' },
  { command: 'coda', description: 'Video che escono da soli agli orari scelti' },
  { command: 'video', description: 'Ultimi video: pubblica o correggi' },
  { command: 'social', description: 'Numeri e piano di oggi' },
  { command: 'pc', description: 'Monta sul PC di casa' },
  { command: 'sveglia', description: 'Accendi il PC di casa' },
  { command: 'stili', description: 'Scegli lo stile di sempre' },
  { command: 'aiuto', description: 'Guida e tutti i comandi' },
  { command: 'annulla', description: 'Annulla quello che stavi facendo' },
];
async function aggiornaComandi(env: Env, forza = false) {
  if (!forza && (await leggi<number>(env, 'versione_comandi')) === VERSIONE_COMANDI) return;
  await tg(env, 'setMyCommands', { commands: COMANDI });
  await mem(env).scrivi('versione_comandi', VERSIONE_COMANDI);
}

// un errore del bot non deve restare muto (né far ripetere l'aggiornamento a Telegram)
async function segnalaErrore(env: Env, chat: string | undefined, e: unknown) {
  console.error(e);
  if (chat && ok(env, chat)) {
    await invia(env, chat, { testo: `${errore('Qualcosa non ha funzionato', '', 'Riprova. Se succede ancora, copia il dettaglio qui sotto e mandalo a Claude.')}\n${dettagli([`Dettaglio tecnico: <code>${esc(tronca(String((e as Error)?.message || e), 300))}</code>`])}`, tasti: [[MENU]] }).catch(() => undefined);
  }
}

async function dispatchSemplice(env: Env, inputs: Record<string, string>): Promise<string | null> {
  const imp = await impostazioni(env);
  const r = await dispatch(env, RAMO[imp.versione], inputs);
  if (r.status === 204) return null;
  return `GitHub ${r.status}: ${(await r.text()).slice(0, 300)}`;
}
async function provaRegiaApp(env: Env, cartella: string, brief: string): Promise<string | null> {
  const imp = await impostazioni(env);
  const err = await dispatchSemplice(env, { azione: 'regia', cartella, brief: brief || `Stile: ${imp.stile}`, origine: '98' });
  if (!err) await mem(env).scrivi('app:regia', { nome: cartella, attesa: true, quando: Date.now() });
  return err;
}
async function archiviaApp(env: Env, cartella: string, r2: string): Promise<string | null> {
  return dispatchSemplice(env, { azione: 'archivio', cartella, r2, origine: '97' });
}
// 👥 «regista · <codice> · Squadra» nel nome del giro: il bot Squadra (Den) guarda i giri finiti ogni minuto e,
// visto questo, fa partire il 🧭 Capo squadra sulla cartella di 05 · Archivio. Nessuna chiave in comune tra i bot.
async function allaSquadraApp(env: Env, cartella: string, r2: string): Promise<string | null> {
  return dispatchSemplice(env, { azione: 'squadra', cartella, r2, origine: '97', chi: 'Squadra' });
}
async function anticipaApp(env: Env, cartella: string, r2: string): Promise<string | null> {
  return dispatchSemplice(env, { azione: 'prepara', cartella, r2, origine: '97' });
}

function creaOps(): Ops {
  const e = (env: Segreti) => env as Env;
  return {
    chat: (env) => autorizzati(e(env))[0] || '',
    leggi: (env, k) => leggi(e(env), k),
    scrivi: (env, k, v) => mem(e(env)).scrivi(k, v),
    cancella: (env, k) => mem(e(env)).cancella(k),
    prepara: async (env) => {
      const envBot = e(env);
      STILI_DRIVE = (await leggi<string[]>(envBot, 'stili_drive')) || [];
      INFO_STILI = (await leggi<InfoStile[]>(envBot, 'stili_info')) || [];
      const app = (await leggi<{ nome?: string; desc?: string }[]>(envBot, 'app:stili')) || [];
      STILI_APP = app.filter((s): s is { nome: string; desc?: string } => typeof s?.nome === 'string' && s.nome.trim() !== '');
    },
    impostazioni: (env) => impostazioni(e(env)),
    salvaImpostazioni: async (env, imp) => { await mem(e(env)).scrivi('impostazioni', imp); },
    stili: () => tuttiStili().map((s) => ({ ...s, id: infoStile(s.nome)?.id, desc: infoStile(s.nome)?.desc || s.cosa })),
    cartelle: (env) => leggi(e(env), 'cartelle'),
    richiediElenco: async (env, forza) => richiediElenco(e(env), autorizzati(e(env))[0] || 'app', Boolean(forza)),
    lancia: async (env, i) => {
      const envBot = e(env);
      const chat = autorizzati(envBot)[0];
      if (!chat) return 'Manca ALLOWED_CHAT_ID';
      return lancia(envBot, chat, { ...i, azione: i.azione === 'render' ? 'render' : undefined });
    },
    provaRegia: (env, cartella, brief) => provaRegiaApp(e(env), cartella, brief),
    studiaStile: async (env, r2) => {
      const r = await gh(e(env), '/actions/workflows/stile.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { r2 } }) });
      return r.status === 204 ? null : `GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`;
    },
    archivia: (env, cartella, r2) => archiviaApp(e(env), cartella, r2),
    anticipa: (env, cartella, r2) => anticipaApp(e(env), cartella, r2),
    allaSquadra: (env, cartella, r2) => allaSquadraApp(e(env), cartella, r2),
    giri: (env) => giri(e(env)),
    video: async (env) => (await leggi<VideoFatto[]>(e(env), 'video')) || [],
    memo: async (env, runId) => {
      const m = await leggi<RunMemo | string>(e(env), `run:${runId}`);
      return typeof m === 'string' ? { nome: m } : m;
    },
    scriviMemo: (env, runId, m) => mem(e(env)).scrivi(`run:${runId}`, m),
    card: (env, runId) => leggi(e(env), `card:${runId}`),
    pendenti: async (env) => (await leggi<Pendente[]>(e(env), 'pendenti')) || [],
    collegamenti: async (env) => {
      const envBot = e(env);
      const c = await collegamenti(envBot);
      const imp = await impostazioni(envBot);
      return { ig: c.ig, yt: c.yt, prova: imp.prova, provaNome: PROVA[imp.prova].nome };
    },
    confermaPubblicazione: async (env, runId) => {
      const envBot = e(env);
      const chat = autorizzati(envBot)[0];
      if (!chat) return 'Manca ALLOWED_CHAT_ID';
      const memo = await leggi<RunMemo>(envBot, `run:${runId}`);
      if (!memo) return 'Non trovo più questo montaggio';
      return confermaPubblicazione(envBot, chat, runId, memo);
    },
    inviaTelegram: async (env, testo) => {
      const envBot = e(env);
      const chat = autorizzati(envBot)[0];
      if (!chat) throw new Error('nessuna chat');
      const id = await invia(envBot, chat, { testo });
      if (!id) throw new Error('Telegram non ha accettato il messaggio');
    },
    nomeStile,
    componiBrief,
    conAltroStile,
    conStile,
    PROVA_S,
    url97: URL_97,
    url98: URL_98,
    regia: (env) => leggi(e(env), 'app:regia'),
  };
}

// un secondo tentativo se GitHub non risponde; un doppio avvio non fa danni (giri.ts)
async function avviaGiro(env: Env, g: GiroProgrammato): Promise<void> {
  const manda = () => gh(env, `/actions/workflows/${g.workflow}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main', ...(g.inputs ? { inputs: g.inputs } : {}) }) }).catch(() => null);
  let r = await manda();
  if (!r || r.status >= 500) r = await manda();
  if (r?.status !== 204) console.error(`${g.workflow} non avviato: ${r?.status ?? 'rete'}`);
}

export default {
  async fetch(req: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    const url = new URL(req.url);
    ORIGINE_BOT = url.origin;
    if (req.method === 'POST') {
      STILI_DRIVE = (await leggi<string[]>(env, 'stili_drive').catch(() => undefined)) || STILI_DRIVE;
      INFO_STILI = (await leggi<InfoStile[]>(env, 'stili_info').catch(() => undefined)) || INFO_STILI;
      const app = await leggi<{ nome?: string; desc?: string }[]>(env, 'app:stili').catch(() => undefined);
      if (app) STILI_APP = app.filter((s): s is { nome: string; desc?: string } => typeof s?.nome === 'string' && s.nome.trim() !== '');
    }

    if (url.pathname.startsWith('/api/')) return gestisciApp(req, env, creaOps(), ctx);
    if (url.pathname.startsWith('/pc/')) return gestisciPc(req, depsPc(env));

    if (req.method === 'POST' && url.pathname === '/tg') {
      if (req.headers.get('x-telegram-bot-api-secret-token') !== env.TELEGRAM_SECRET) return new Response('no', { status: 401 });
      const u = (await req.json()) as { message?: Msg; callback_query?: Callback };
      const chat = String(u.message?.chat.id ?? u.callback_query?.message?.chat.id ?? '') || undefined;
      ctx.waitUntil((async () => {
        try {
          await aggiornaComandi(env);
          await caricaStiliLibreria(env);
          if (u.message) await onMessage(env, u.message);
          if (u.callback_query) await onCallback(env, u.callback_query);
        } catch (e) { await segnalaErrore(env, chat, e); }
      })());
      return new Response('ok');
    }

    if (req.method === 'GET' && url.pathname === '/stili.jpg') {
      return new Response(Uint8Array.from(atob(ANTEPRIMA_STILI), (c) => c.charCodeAt(0)), {
        headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400' },
      });
    }

    if (req.method === 'GET' && url.pathname === '/scegli') {
      if (req.headers.get('x-regista-token') !== env.NOTIFY_TOKEN) return new Response('no', { status: 401 });
      const slot = await leggi<SceltaStile>(env, `scegli:${url.searchParams.get('run') || ''}`);
      return Response.json({ scelta: slot?.scelta || null });
    }
    if (req.method === 'POST' && url.pathname === '/scegli') {
      if (req.headers.get('x-regista-token') !== env.NOTIFY_TOKEN) return new Response('no', { status: 401 });
      const corpo = await req.json().catch(() => ({})) as { run_id?: string; nome?: string; stili?: string[]; consigliato?: string; motivo?: string };
      const stili = (corpo.stili || []).map((s) => String(s)).filter(Boolean).slice(0, 3);
      const runId = String(corpo.run_id || '');
      if (!runId || stili.length < 2) return new Response('scelta incompleta', { status: 400 });
      await mem(env).scrivi(`scegli:${runId}`, { nome: String(corpo.nome || ''), stili } satisfies SceltaStile);
      const consigliato = stili.includes(String(corpo.consigliato || '')) ? String(corpo.consigliato) : '';
      const tasti = [stili.map((s, i) => tasto(s === consigliato ? `⭐ ${s}` : s, `cs:${runId}:${i}`))];
      const consiglio = consigliato ? `\n⭐ Consiglio dell'AI: <b>${esc(consigliato)}</b>${corpo.motivo ? ` · ${esc(String(corpo.motivo).slice(0, 200))}` : ''}` : '';
      for (const chat of autorizzati(env)) {
        await invia(env, chat, {
          testo: `👁 <b>${esc(String(corpo.nome || ''))}</b>\nQuale stile monto per intero?${consiglio}\n<i>Se non scegli entro 3 minuti ${consigliato ? 'monto quello consigliato' : 'si ferma e il girato resta dov\'è'}.</i>`,
          tasti,
        });
      }
      return new Response('ok');
    }

    // 📱 lo stato della Squadra per la Mini App: scrive solo chi ha la chiave (secret STATO_APP_CHIAVE, la stessa nei due repo)
    if (req.method === 'POST' && url.pathname === '/squadra-stato') {
      if (!env.STATO_APP_CHIAVE) return new Response('non attivo: manca il secret STATO_APP_CHIAVE', { status: 503 });
      const data = req.headers.get('x-squadra-chiave') || '';
      if (!data || !timingSafeEqual(await sha256Hex(data), await sha256Hex(env.STATO_APP_CHIAVE))) return new Response('no', { status: 401 });
      const testo = await req.text();
      if (testo.length > LIMITE_BYTE) return new Response('troppo grande', { status: 413 });
      let corpo: unknown = null;
      try { corpo = JSON.parse(testo); } catch { /* resta null */ }
      const r = leggiInvio(corpo);
      if (!r.ok) return new Response(r.messaggio, { status: r.stato });
      await mem(env).scrivi(K_STATO_SQUADRA, r.salvato satisfies StatoSalvato);
      return new Response('ok');
    }
    if (req.method === 'POST' && (url.pathname === '/notify' || url.pathname === '/video' || url.pathname === '/foto-profilo' || url.pathname === '/copertina' || url.pathname === '/editoriale' || url.pathname === '/stile-esito' || url.pathname === '/stile-correggi' || url.pathname === '/sorter' || url.pathname === '/notte' || url.pathname === '/risultati' || url.pathname === '/scegli-video')) {
      if (req.headers.get('x-regista-token') !== env.NOTIFY_TOKEN) return new Response('no', { status: 401 });
      if (url.pathname === '/notify') { await onNotify(env, (await req.json()) as Notify); return new Response('ok'); }
      if (url.pathname === '/foto-profilo') return new Response(await onFotoProfilo(env, await req.formData()));
      if (url.pathname === '/copertina') return new Response(await onCopertina(env, await req.formData()));
      if (url.pathname === '/scegli-video') return notiziaScegli(depsScegli(env), await req.formData());
      if (url.pathname === '/risultati') return notiziaRisultati(depsRisultati(env), (await req.json().catch(() => null)) as NotiziaRisultati | null);
      if (url.pathname === '/sorter') return notiziaSorter(depsSorter(env), await req.formData());
      if (url.pathname === '/notte') return notiziaNotte(depsNotte(env), (await req.json()) as NotiziaNotte);
      if (url.pathname === '/editoriale') return onEditoriale(env, await req.formData());
      // esito dello studio di uno stile (workflow stile.yml): bozza nell'app e avviso su Telegram
      if (url.pathname === '/stile-esito') return riceviEsitoStile(env, creaOps(), await req.json().catch(() => ({})));
      // correzione di uno stile salvato nell'app (workflow stile-correggi.yml)
      if (url.pathname === '/stile-correggi') return correggiStileSalvato(env, creaOps(), await req.json().catch(() => ({})));
      const inviato = await onVideo(env, await req.formData());
      return new Response(inviato ? 'ok' : 'video non inviato', { status: inviato ? 200 : 502 });
    }

    // i ✅ e ❌ per il regista di notte (scripts/regista-notte.mjs)
    if (req.method === 'GET' && url.pathname === '/notte') {
      if (req.headers.get('x-regista-token') !== env.NOTIFY_TOKEN) return new Response('no', { status: 401 });
      return Response.json({ voti: await votiNotte(depsNotte(env)) });
    }

    // chat dove il runner carica l'anteprima prima di passarne il file_id a /video
    if (req.method === 'GET' && url.pathname === '/chat-anteprima') {
      if (req.headers.get('x-regista-token') !== env.NOTIFY_TOKEN) return new Response('no', { status: 401 });
      return Response.json({ chat: autorizzati(env)[0] || null });
    }

    // chiave Instagram per il workflow "pubblica" (che non la conosce: la custodisce il bot)
    if (req.method === 'GET' && url.pathname === '/ig-token') {
      if (req.headers.get('x-regista-token') !== env.NOTIFY_TOKEN) return new Response('no', { status: 401 });
      return Response.json({ token: (await chiaveInstagram(env)) || null, utente: env.IG_USER_ID || null });
    }
    // numeri di Instagram e TikTok per il 📊 Analista di Den Squadra (workflow "statistiche"): li legge ora
    // (e li salva nello storico, come il giro del mattino)
    if (req.method === 'GET' && url.pathname === '/statistiche') {
      if (req.headers.get('x-regista-token') !== env.NOTIFY_TOKEN) return new Response('no', { status: 401 });
      try {
        const d = await depsSocial(env), f = await fotografa(d);
        return Response.json(url.searchParams.get('storia') ? { ...f, ...(await storiaSettimana(d)) } : { ...f, video: f.video.map(({ cover: _, ...v }) => v) });
      } catch (e) { return Response.json({ video: [], errori: [(e as Error).message] }); }
    }
    // 🔒 richieste dei giri (22/12): GET ?id=a,b → { a: dati, … } per il giro e per Den (dal codice nel titolo alla cartella);
    // POST { inputs } → { inputs } col codice al posto dei dati, da mandare a regista.yml. Entra il giro (NOTIFY_TOKEN)
    // e la Squadra (STATO_APP_CHIAVE, la stessa nei due repo)
    if (url.pathname === '/richiesta' && (req.method === 'GET' || req.method === 'POST')) {
      const squadra = req.headers.get('x-squadra-chiave') || '';
      const dentro = req.headers.get('x-regista-token') === env.NOTIFY_TOKEN
        || (Boolean(env.STATO_APP_CHIAVE && squadra) && timingSafeEqual(await sha256Hex(squadra), await sha256Hex(env.STATO_APP_CHIAVE as string)));
      if (!dentro) return new Response('no', { status: 401 });
      if (req.method === 'POST') {
        const corpo = await req.json().catch(() => null) as { inputs?: Record<string, string> } | null;
        if (!corpo?.inputs || typeof corpo.inputs !== 'object') return new Response('servono gli inputs', { status: 400 });
        return Response.json({ inputs: await inputsOpachi(env, corpo.inputs) });
      }
      const trovate: Record<string, Record<string, string>> = {};
      for (const id of (url.searchParams.get('id') || '').split(',').filter((x) => /^[a-z0-9]{16,64}$/.test(x)).slice(0, 30)) {
        const v = await leggi<{ dati: Record<string, string> }>(env, `richiesta:${id}`);
        if (v) trovate[id] = v.dati;
      }
      return Response.json(trovate);
    }
    // chiave TikTok per caricare il video come bozza (workflow "pubblica", 📤 Pubblicatore della Squadra)
    // ✨ Motion: i testi scelti in chat, per il workflow (con la chiave del bot), letti una volta sola
    if (req.method === 'GET' && url.pathname === '/motion-testi') {
      if (req.headers.get('x-regista-token') !== env.NOTIFY_TOKEN) return new Response('no', { status: 401 });
      const k = `motion-testi:${(url.searchParams.get('id') || '').replace(/[^a-z0-9-]/gi, '')}`;
      const v = await leggi<{ testi: TestiMotion }>(env, k);
      if (!v) return new Response('non trovati', { status: 404 });
      await mem(env).cancella(k);
      return Response.json(v.testi);
    }
    // ✍️ Motion: il codice scritto dall'AI torna al bot, così ✏️ Correggi riparte da lì
    if (req.method === 'POST' && url.pathname === '/motion-pagina') {
      if (req.headers.get('x-regista-token') !== env.NOTIFY_TOKEN) return new Response('no', { status: 401 });
      const id = (url.searchParams.get('id') || '').replace(/[^a-z0-9-]/gi, '');
      const lavoro = await leggi<{ chat: string; prompt: string; formato?: string }>(env, `motion-lavoro:${id}`);
      if (!lavoro) return new Response('non trovato', { status: 404 });
      const codice = (await req.text()).slice(0, 60000);
      await mem(env).scrivi(kUltimaIdea(lavoro.chat), { prompt: lavoro.prompt, codice, formato: lavoro.formato } satisfies UltimaIdea);
      await mem(env).cancella(`motion-lavoro:${id}`);
      return new Response('ok');
    }
    if (req.method === 'GET' && url.pathname === '/tt-token') {
      if (req.headers.get('x-regista-token') !== env.NOTIFY_TOKEN) return new Response('no', { status: 401 });
      // chiave di Buffer a parte: vale anche se il collegamento per le bozze è scaduto
      const bozze = await depsSocial(env).then(chiaveCaricamentoTikTok).catch((e) => ({ token: null, motivo: (e as Error).message }));
      return Response.json({ ...bozze, ...(env.BUFFER_API_KEY ? { buffer: env.BUFFER_API_KEY } : {}) });
    }

    // verifica del sito per l'app TikTok for Developers (URL prefix, 11/11): firma pubblica, non segreta.
    // Il file scaricato si chiamava …_2.txt (doppio download): si servono entrambi i nomi
    if (req.method === 'GET' && /^\/tiktokFjoXpW2X6bAw6rUSYK2quc26IdVMnk5z(_2)?\.txt$/.test(url.pathname)) {
      return new Response('tiktok-developers-site-verification=FjoXpW2X6bAw6rUSYK2quc26IdVMnk5z', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    if (req.method === 'GET' && (url.pathname === '/privacy' || url.pathname === '/termini')) {
      return new Response(url.pathname === '/privacy' ? PAGINA_PRIVACY : PAGINA_TERMINI, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    // ritorno dal login TikTok (link creato da /tiktok, con stato monouso)
    if (req.method === 'GET' && url.pathname === '/tiktok/callback') {
      const code = url.searchParams.get('code') || '', state = url.searchParams.get('state') || '';
      let esito = '✅ TikTok collegato. Torna su Telegram.';
      try {
        if (!code) throw new Error(url.searchParams.get('error_description') || 'TikTok non ha dato l’autorizzazione.');
        await completaLoginTikTok(await depsSocial(env), url.origin, code, state);
        ctx.waitUntil(Promise.all(autorizzati(env).map((c) => invia(env, c, { testo: '✅ <b>TikTok collegato</b>\nDa domattina i suoi numeri entrano nel piano. Subito: /social', tasti: [[MENU]] }))));
      } catch (e) {
        esito = `❌ ${String((e as Error)?.message || e).slice(0, 300)}`;
      }
      return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font:18px system-ui;padding:40px 16px">${esc(esito)}</body>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }

    if (url.pathname === '/setup' && url.searchParams.get('k') === env.TELEGRAM_SECRET) {
      const r = await tg(env, 'setWebhook', { url: `${url.origin}/tg`, secret_token: env.TELEGRAM_SECRET, allowed_updates: ['message', 'callback_query'] });
      await aggiornaComandi(env, true);
      const info = await tg<{ url?: string; allowed_updates?: string[]; last_error_message?: string }>(env, 'getWebhookInfo', {});
      return Response.json({ set: r, url: info.result?.url, allowed_updates: info.result?.allowed_updates, last_error: info.result?.last_error_message });
    }

    if (req.method === 'GET' && env.ASSETS) {
      const speciale = url.pathname === '/sw.js' || url.pathname === '/manifest.webmanifest';
      const asset = await env.ASSETS.fetch(req);
      if (speciale) {
        const h = new Headers(asset.headers);
        if (url.pathname === '/sw.js') h.set('cache-control', 'no-cache');
        if (url.pathname === '/manifest.webmanifest') h.set('content-type', 'application/manifest+json');
        return new Response(asset.body, { status: asset.status, headers: h });
      }
      if (asset.status !== 404) return asset;
      if (url.pathname === '/' || !url.pathname.includes('.')) {
        const index = await env.ASSETS.fetch(new Request(new URL('/index.html', url.origin), req));
        return new Response(index.body, { status: index.status, headers: index.headers });
      }
      return asset;
    }

    return new Response('regista bot', { status: 200 });
  },

  // cron di wrangler.toml, ogni minuto (un solo cron: il piano gratuito di Cloudflare ne ha pochi per
  // account): sorveglia il tablet e il PC di casa (pc.ts). I lavori social partono come prima, ogni 3 ore al
  // minuto 17. Alle 6:17 UTC il piano del mattino (il lunedì anche rinnovo della chiave Instagram; dal 30/12 il
  // report si apre dal tasto: il lunedì alle 9:07 arrivano i 🏆 risultati, risultati.ts); negli altri giri,
  // tra le 9 e le 23 italiane, "sta esplodendo". I commenti nuovi non
  // arrivano più da soli (Denis, 09/11: troppi messaggi, non li usava): restano /commenti e il tasto 💬
  // Dal 29/12 avvia anche i giri di GitHub a orario (giri.ts)
  async scheduled(evento: { scheduledTime?: number }, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(sorveglia(depsPc(env)).catch((e) => console.error(e)));
    ctx.waitUntil(controllaNuovi(depsScegli(env)).catch((e) => console.error('elenco dei video', e)));
    const quando = new Date(evento?.scheduledTime || Date.now());
    for (const g of giriProgrammati(quando)) ctx.waitUntil(avviaGiro(env, g).catch((e) => console.error(g.workflow, e)));
    if (quando.getUTCMinutes() === 11) ctx.waitUntil(leggi<Fondo>(env, K_FONDO).then((f) => Promise.all(giroFondo(quando, f?.fase).map((g) => avviaGiro(env, g)))).catch((e) => console.error('sorter in background', e)));
    ctx.waitUntil(controllaCoda(depsCoda(env)).catch((e) => console.error('coda di pubblicazione', e)));
    const notte = oraNotte(quando);
    if (notte) ctx.waitUntil((notte === 'parti' ? partenzaNotte : buongiorno)(depsNotte(env)).catch((e) => console.error('regista di notte', e)));
    if (quando.getUTCMinutes() === 23 && [7, 10, 13, 16, 19].includes(quando.getUTCHours())) ctx.waitUntil(controllaSfide(depsSfida(env)).catch((e) => console.error('sfida dei ganci', e)));
    if (quando.getUTCMinutes() !== 17 || quando.getUTCHours() % 3) return;
    const lunedi = quando.getUTCDay() === 1;
    const oraIt = Number(new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' }).format(quando));
    const lavori: LavoroSocial[] = quando.getUTCHours() === 6
      ? [...(lunedi ? ['rinnovo', 'mattina'] as const : ['mattina'] as const)]
      : oraIt >= 9 && oraIt <= 23 ? ['esplosioni'] : [];
    if (lavori.length) ctx.waitUntil(mem(env).accoda(lavori));
  },
};
