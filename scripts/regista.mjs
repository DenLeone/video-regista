// Regista automatico: prende UNA cartella da "01 · Da editare" su Drive che contiene
// un file VAI, prepara il materiale, fa decidere la regia all'AI,
// renderizza con Remotion e rimette il risultato su Drive in "02 · Fatti" (nomi in cartelle.mjs).
//
// Requisiti nell'ambiente (GitHub Actions o PC):
//   rclone configurato con un remote chiamato "gdrive" (account denisnusinovic)
//   ffmpeg / ffprobe nel PATH
//   GROQ_API_KEY            trascrizione Whisper
//   CLAUDE_CODE_OAUTH_TOKEN Claude Code con l'abbonamento (comando `claude`)
//   GEMINI_API_KEY          Gemini (AI principale di default)
//   REGISTA_AI              gemini (default) | claude: l'AI principale; l'altra fa da riserva automatica
//   REGISTA_MODEL           modello Claude (default sonnet) · GEMINI_MODEL flash (default) | pro
//   GEMINI_MODELLI          (facoltativo) elenco fisso "a,b,c" al posto della rotazione automatica dei Flash
//   PIXABAY_API_KEY         (facoltativo) B-roll di repertorio per gli stili con "B-roll stock: sì" (Motion);
//                           PEXELS_API_KEY in alternativa
//   NOTIFY_URL / NOTIFY_TOKEN (opzionali) bot Telegram: fasi, esito, anteprima video
//
// Modalità correzione (dal bottone ✏️ del bot): ORIGINE=98, CARTELLA=<nome>,
// CORREZIONE=<testo>. Riparte dalla regia salvata in 02 · Fatti/<nome>/_regista/
// e produce "<nome> - FINALE v2.mp4" (v3, ...) nella stessa cartella.

import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { clipDelTratto, dividi, fotogrammiClip, sceltePerCopertina } from './pezzi.mjs';
import { composizioneCopertina, cropCopertina916, filtroCopertina916, visoAlTempo } from './copertina.mjs';
import path from 'node:path';
import { audioMuto, frasi, inviluppo, limitaParoleAlSuono, silenziSorgente, silenziStanza, sincronizza, sogliaVoce, conVoceNascosta } from './audio.mjs';
import { assicuraCartellaDrive, DIR_ASSETS, DIR_EDITARE, DIR_FATTI, DIR_STILI } from './cartelle.mjs';
import { aggiungiAlParlato, archiviaOriginali, cartellaParlato, DIR_ARCHIVIO, fontiRegia, idPerNome, leggiRegistro, ordinaArchivio, prodottoDelVideo, prodottoEsistente, recuperaMancanti, scaricaBrollProdotto, segnaIdDrive, stessoVideo } from './archivio.mjs';
import { preparaSuoni, suoniDelloStile } from './suoni-veri.mjs';
import { loghiDetti, nomiLogo, scegliFont } from './libreria.mjs';
import { clipDelCatalogo, clipDiscorsoAccese, clipNelDiscorso, mettiNellaRegia, proponiClip, soloFaccia } from './clip-discorso.mjs';
import { fotoNelDiscorso, galleriaAccesa, indiceFoto, proponiFoto } from './galleria-discorso.mjs';
import { metaforeAttive, mixAcceso, mixNelVideo } from './mix-creativo.mjs';
import { aggiornaUso, orientaStock, perFormato, promptLibreria, REGISTRO_STOCK, sceltaPerAI } from './libreria-broll.mjs';
import { HDR, curvaChiara, curvaEsposizione, filtroTecnico, misuraPezzo, perFiltro, probe, riconosciLog } from './colore.mjs';
import { bloccaClip, chiaveStock, chiusuraScoperta, conSequenzaDi, correzioneSoloGrafica, materialePerAI, normFrase, RIMANDO, risolviRegia, senzaBuchi, sequenzaDiscorso, successiva, usaTuttoIlMateriale } from './regia.mjs';
import { movimento, syncMovimento } from './sync-visivo.mjs';
import { CATENA_PODCAST, LOOK_FFMPEG, leggiStile, promptSuMisura } from './stile-su-misura.mjs';
import { completaPianoElaborato } from './piano-elaborato.mjs';
import { QUALITA } from './qualita.mjs';
import { chiaveStileR2, preparaStileApp } from './stile-app.mjs';
import { bloccoRemoteR2, comandiCancellaR2, comandiCopiaDrive, comandiScaricoR2, comandiCopiaPezzoR2, comandiScaricaPezziR2, comandiCancellaPezziR2 } from './rete.mjs';
import { scegliCartella } from './scegli-cartella.mjs';
import { progettoDaVinci } from './davinci.mjs';
import { filtroRampa, grigliaBattute, motoRipresa, pianoBeat, scegliTratto, tagliABattuta } from './beat.mjs';
import { maniglie, pianoJL } from './jl-cut.mjs';
import { DIR_LUT, filtroFilm, preparaLutFilm, sceltaFilm } from './film-finish.mjs';
import { compatibile, controllaLut } from './lut-check.mjs';
import { aggiornaCatalogo, analizzaBrano, argomentiMusica, descriviCatalogo, DIR_MUSICA, ESTENSIONI_MUSICA, momentiParlati, richiestaMusica, scegliBrano, scegliMusica, vuoleElevenLabs } from './musica.mjs';
import { AUDIO_EXT, IMAGE_EXT, NOMI_DISPOSITIVO, VIDEO_EXT, dispositivo, prioritaAudio, tagsPiatti } from './sorgenti.mjs';
import { filtroRitaglioVolto, tracciaVolto, vuoleVerticale } from './volto.mjs';
import { costruisciMento } from './persona-misure.mjs';
import { generaSchermateAI } from './schermate-ai.mjs';
import { conCarosello, pulisciHashtag, senzaMarkdown, SERIE, serieDalBrief, validaCaptionReel } from '../editoriale/tema.ts';
// moduli.ts e formato.ts (motore unico) portano con sé zod, stili/schema.ts e fonts.ts (DOM): si caricano solo in main(),
// con il percorso in una variabile, così i test del bot (che importano questo file senza installare le dipendenze del
// repo) e il loro tsc non li toccano, come per adatta-regia.mjs più sotto
const MOD_MODULI = '../stili/moduli.ts', MOD_FORMATO = '../stili/formato.ts', MOD_ETERNO = './stili/eterno.mjs';
let PROMPT_MODULI, PROMPT_ETERNO, formatoDalBrief;
async function caricaMotoreUnico() {
  ({ PROMPT_MODULI } = await import(MOD_MODULI));
  ({ PROMPT_ETERNO } = await import(MOD_ETERNO));
  ({ formatoDalBrief } = await import(MOD_FORMATO));
}
import { regolaStile } from './regolatore.mjs';
import { REGOLA_ZONE, filtroZone } from './zone.mjs';
import { produzioneDelGiro, videoId } from './produzione.mjs';
import { guardiaZone } from './guardia-zone.mjs';
import { preparaMappe } from './mappe-verticali.mjs';
import { correggiGancio, pausaMassimaTraParole, silenzioPiuLungoNeiPezzi } from './controlli-video.mjs';
import { vuoleHollywood } from './hollywood.mjs';
import { LIVELLO_MUSICA, mixFinale } from './mix-finale.mjs';
import { argomentiUnione, FINE_APERTURA, pianiAperture, vuoleMatrice } from './ganci-matrice.mjs';
import { argomentiSfida, argomentiSuoni, clipDellaSfida, musicaSpostata, nonSiPuo, PROMPT_SFIDA, propsCorpo, propsTesta, scegliAperture, vuoleSfida } from './sfida-ganci.mjs';
import { PROMPT_PROVE, stileConProve } from './prove-visive.mjs';
import { vuoleCarrello, applicaCarrello } from './carrello.mjs';
import { aggiungi, daiFase, dollari, registra, riassunto, riepilogoMarkdown, tokenGemini, voceClaude, VOCI } from './telemetria.mjs';
import { cacheSorgente, improntaMateriale, riusoAnalisiIntera, scegliCacheAnalisi } from './cache-analisi.mjs';
import { chiaveProfilo, parlatoMancante, profiloTaglio, timelineSenzaParlato } from './taglio.mjs';
import { chiaveClip, datiClip, salvaCacheClip, scaricaCacheClip } from './cache-clip.mjs';
import { allineaParole } from './allinea.mjs';
import { cronometro, notaScarico } from './tempi-prepara.mjs';
import { heroFrame } from './hero-frame.mjs';
import { chiedeVoceBroadcast, pulisciVoceAsync, vocePulitaAttiva, volumeFinale } from './voce-pulita.mjs';
import { fileMusicaGiro, generaMusica, musicaDelGiro, trascriviElevenLabs } from './sfx-cloud.mjs';
import { impaccaVoci, voceDelGiro } from './voce-pulita.mjs';
import {
  calcolaConcorrenzaFfmpeg,
  calcolaConcorrenzaRemotion,
  eErroreTransitorioDrive,
  eseguiConStderr,
  eseguiSyncConStderr,
  ispezionaMediaPreventivo,
  LIMITE_GROQ_AUDIO_BYTE,
  leggiCheckpoint,
  memoriaProcessoMb,
  pulisciCheckpoint,
  pulisciTemporanei,
  ritentaConBackoff,
  ritentaSyncConBackoff,
  salvaCheckpoint,
} from './resilienza.mjs';
import {
  comandiVideoSoloSottotitoli,
  costruisciPianoSoloSottotitoli,
  isSoloSottotitoli,
  sanitizzaGraficaSoloSottotitoli,
} from './solo-sottotitoli.mjs';

const REMOTE = process.env.REGISTA_REMOTE || 'gdrive';
const IN_DIR = DIR_EDITARE;
const OUT_DIR = DIR_FATTI;
const CORREZIONE = (process.env.CORREZIONE || '').trim();
const SOLO_SOTTOTITOLI = isSoloSottotitoli(process.env);
// ✏️ correzione che tocca solo scritte, titoli, card, schermate o sottotitoli: tagli e durata restano quelli di prima (3/12)
const SOLO_GRAFICA = Boolean(CORREZIONE) && correzioneSoloGrafica(CORREZIONE);
const RIRENDER = process.env.AZIONE === 'render' || process.env.AZIONE === 'kit'; // rifà solo il render con la regia salvata (origine 98)
// 🎣🎣🎣 «3 ganci» (19/11, solo se Denis lo scrive nel brief): dopo il video, due varianti con aperture diverse.
// Ogni variante è un «render» con «Gancio: F012» nel brief; le varianti partono una dopo l'altra («Ganci dopo»),
// perché GitHub tiene un solo giro in attesa per cartella. Le varianti non toccano la regia salvata.
export const VARIANTE = (() => {
  const b = String(process.env.BRIEF_EXTRA || '');
  const g = /^gancio:\s*(.+)$/im.exec(b);
  if (!g || !RIRENDER) return null;
  let dopo = [];
  try { dopo = JSON.parse((/^ganci dopo:\s*(.+)$/im.exec(b) || [])[1] || '[]'); } catch { /* niente dopo */ }
  return { gancio: g[1].trim(), n: Number((/^variante:\s*(\d+)/im.exec(b) || [])[1]) || 2, dopo: Array.isArray(dopo) ? dopo : [] };
})();
// dal 3/12 «3 ganci» da solo è la Hook Matrix (scripts/ganci-matrice.mjs, un render solo); le varianti col gancio detto diverso
// (un montaggio intero ciascuna) si chiedono con «3 ganci parlati»
export const vuoleTreGanci = (brief = '') => /\b(3|tre)\s+ganci\s+parlat/i.test(brief);
// il brief di una variante: gancio, numero e quelle che restano da fare
export function briefVariante(stile, gancio, n, dopo) {
  return [stile ? `Stile: ${stile}` : '', `Gancio: ${[].concat(gancio).join(', ')}`, `Variante: ${n}`, dopo.length ? `Ganci dopo: ${JSON.stringify(dopo)}` : ''].filter(Boolean).join('\n');
}
// render di prova (input "secondi"): solo i primi N secondi del montaggio, per provare look e
// grafica di uno stile in pochi minuti; esce come "<nome> - PROVA Ns.mp4", senza didascalie
// "40-60" = un pezzo in mezzo, dal secondo 40 al 60 del montaggio (PROVA_DA = 40, PROVA_SECONDI = 20)
const PROVA_PEZZO = /^\s*(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)\s*$/.exec(process.env.PROVA_SECONDI || '');
const PROVA_DA = PROVA_PEZZO ? Number(PROVA_PEZZO[1].replace(',', '.')) : 0;
const PROVA_SECONDI = PROVA_PEZZO ? Math.max(1, Number(PROVA_PEZZO[2].replace(',', '.')) - PROVA_DA) : Math.max(0, Number(process.env.PROVA_SECONDI) || 0);
// style_id esplicito in «render»: la prova (N secondi) lo usa sempre; il video intero solo se non è lo stile ufficiale di base (blackden-v1 o vuoto),
// così i giri di sempre restano com'erano. In quel caso il giro non riscrive la cartella (regia, materiale, piano e brief salvati restano intatti).
const stileEsplicito = () => String(process.env.STYLE_ID || '').trim();
const stileDelGiroVince = () => RIRENDER && Boolean(stileEsplicito()) && (PROVA_SECONDI > 0 || stileEsplicito() !== 'blackden-v1');
const cacheNonRiscritta = () => RIRENDER && (PROVA_SECONDI > 0 || (Boolean(stileEsplicito()) && stileEsplicito() !== 'blackden-v1'));
const PROVA_NOME = PROVA_PEZZO ? `${PROVA_PEZZO[1]}-${PROVA_PEZZO[2]}s` : `${PROVA_SECONDI}s`;
// Confronto stili: un solo scarico, 2 o 3 anteprime da 10 s, il server aspetta il tasto
// e monta il video intero nello stile scelto senza riscaricare. Nomi separati da |.
const STILI_CONFRONTO = (process.env.STILI_SCELTA || '').split('|').map((s) => s.trim()).filter(Boolean).slice(0, 3);
const ATTESA_SCELTA_MS = Math.max(60_000, Number(process.env.ATTESA_SCELTA_MS) || 3 * 60 * 1000);
// file mandati direttamente al bot: [{"m": id_messaggio, "n": "nome.mov"}, ...]
const TELEGRAM_FILE = (process.env.TELEGRAM_FILE || '').trim();
const DA_TELEGRAM = Boolean(TELEGRAM_FILE && TELEGRAM_FILE !== '[]');
// girato caricato dall'app su R2: il runner lo scarica da lì (niente Drive nel collo di bottiglia)
// e copia gli originali in 01 · Da editare in sottofondo
const R2_ID = (process.env.R2_ID || '').trim();
const DA_R2 = /^[A-Za-z0-9_-]{8,80}$/.test(R2_ID);
const CHIAVI_TELEGRAM = Boolean(process.env.TG_API_ID && process.env.TG_API_HASH && process.env.TELEGRAM_BOT_TOKEN);
const SRC_DIR = process.env.ORIGINE === '98' || CORREZIONE ? OUT_DIR : IN_DIR;
// Render diviso su più macchine (10/11). PEZZO="i/N": questa macchina taglia, ritaglia e
// renderizza solo il tratto i di N e carica video e audio su Drive, in _regista/pezzi/<giro>. UNISCI=1:
// questa macchina li scarica e li riunisce al posto di tagli e render (se ne manca uno, giro normale).
// I pezzi passano da Drive e non dagli artifact di GitHub: il repo è pubblico, il girato no.
const PEZZO = (() => { const m = /^(\d+)\/(\d+)$/.exec(process.env.PEZZO || ''); return m ? { i: Number(m[1]), n: Number(m[2]) } : null; })();
const UNISCI = process.env.UNISCI === '1';
// PREPARA=1 (regista.yml, montaggi veri su più macchine): questa macchina scarica, analizza e scrive la
// regia, la salva su Drive e si ferma; tagli e render li fanno i job «pezzo», il resto «unisci».
const PREPARA = process.env.PREPARA === '1';
// ATTENDI=1 (regista.yml): le macchine dei pezzi partono insieme alla prima, installano e scaricano
// mentre lei scrive la regia, poi aspettano il via. I segnali stanno su Drive in 02/_giri/<giro>:
// cartella.json (quale video, appena si sa), via.json (regia salvata), fine.json (niente pezzi).
const ATTENDI = process.env.ATTENDI === '1';
const remoteGiro = (...p) => remote(OUT_DIR, '_giri', GIRO_PEZZI, ...p);
function segnale(nome, dati = {}) {
  try {
    const f = path.join(WORK, `segnale-${nome}.json`);
    fs.mkdirSync(WORK, { recursive: true });
    fs.writeFileSync(f, JSON.stringify(dati));
    rclone('copyto', f, remoteGiro(`${nome}.json`));
    return true;
  } catch (e) { log(`segnale ${nome} non scritto`, String(e.message).split('\n')[0]); }
  return false;
}
// le foto per la copertina fatte dalle macchine dei pezzi: indice della clip → [3 jpg]
let fotoCopertina = null;
const GIRO_PEZZI = `${process.env.GITHUB_RUN_ID || 'locale'}-${process.env.GITHUB_RUN_ATTEMPT || '1'}`;
let ripiegoPezzi = false;
const CACHE = '_regista'; // sottocartella con regia.json, piano.json e materiale.json di ogni video
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const WORK = path.join(ROOT, 'work');
const MEDIA = path.join(ROOT, 'public', 'media');
// girato originale: sul runner va nel disco grande /mnt (il workflow imposta REGISTA_SCARICO)
const SCARICO = process.env.REGISTA_SCARICO || path.join(WORK, 'in');

const log = (...a) => console.log('[regista]', ...a);
// con stdio 'inherit' execFileSync restituisce null: non va trattato come errore
// Per ffmpeg/ffprobe catturiamo lo stderr così ogni errore espone il motivo reale nei log e su Telegram.
const run = (cmd, args, opts = {}) => {
  if ((cmd === 'ffmpeg' || cmd === 'ffprobe') && !opts.stdio) {
    return eseguiSyncConStderr(cmd, args, opts);
  }
  return String(execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28, ...opts }) ?? '');
};
const rclone = (...args) => ritentaSyncConBackoff(
  () => eseguiSyncConStderr('rclone', args),
  {
    tentativi: 4,
    baseMs: 1500,
    maxMs: 15000,
    ritentaSe: eErroreTransitorioDrive,
    onRetry: (e, n, ms) => log(`rclone ${args[0] || ''} fallito (${String(e.message).split('\n')[0].slice(0, 140)}), riprovo ${n}/3 tra ${(ms / 1000).toFixed(1)} s`),
  },
);
function assicuraRemoteR2() {
  const dir = path.join(os.homedir(), '.config', 'rclone');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'rclone.conf');
  const attuale = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (/^\[r2\]/m.test(attuale)) return;
  fs.appendFileSync(file, `\n${bloccoRemoteR2({
    accountId: process.env.R2_ACCOUNT_ID || '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
  })}`);
}
function scaricaDaR2(id, dest) {
  assicuraRemoteR2();
  rclone(...comandiScaricoR2({ id, bucket: process.env.R2_BUCKET || '', dest }));
}
function cancellaR2(id) {
  try { rclone(...comandiCancellaR2({ id, bucket: process.env.R2_BUCKET || '' })); }
  catch (e) { log('R2 non svuotato', e.message); }
}
function r2PezziAttivo() {
  const bucket = process.env.R2_BUCKET || '';
  return /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)
    && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_ACCOUNT_ID;
}
function caricaPezzoSuR2(dir, indice) {
  if (!r2PezziAttivo()) return false;
  try {
    assicuraRemoteR2();
    rclone(...comandiCopiaPezzoR2({ dir, bucket: process.env.R2_BUCKET, giro: GIRO_PEZZI, indice }));
    return true;
  } catch (e) {
    log('pezzo su R2 non caricato, lo metto su Drive', String(e.message).split('\n')[0]);
    return false;
  }
}
function scaricaPezziDelGiro(dest, nomeCartella) {
  fs.mkdirSync(dest, { recursive: true });
  if (r2PezziAttivo()) {
    try {
      assicuraRemoteR2();
      rclone(...comandiScaricaPezziR2({ bucket: process.env.R2_BUCKET, giro: GIRO_PEZZI, dest }));
    } catch (e) { log('pezzi su R2 non trovati', String(e.message).split('\n')[0]); }
  }
  try { rclone('copy', remote(SRC_DIR, nomeCartella, CACHE, 'pezzi', GIRO_PEZZI), dest, '--transfers', '8'); }
  catch (e) { log('pezzi su Drive non trovati', String(e.message).split('\n')[0]); }
}
function cancellaPezziDelGiro(nomeCartella) {
  if (r2PezziAttivo()) {
    try { assicuraRemoteR2(); rclone(...comandiCancellaPezziR2({ bucket: process.env.R2_BUCKET, giro: GIRO_PEZZI })); }
    catch (e) { log('pezzi non cancellati da R2', String(e.message).split('\n')[0]); }
  }
  try { rclone('purge', remote(SRC_DIR, nomeCartella, CACHE, 'pezzi')); }
  catch (e) { log('pezzi non cancellati da Drive', e.message.split('\n')[0]); }
}
const remote = (...parts) => `${REMOTE}:${parts.join('/')}`;
const isVai = (name) => path.parse(name).name.toUpperCase() === 'VAI';

// fetch con nuovi tentativi: tra una chiamata e l'altra passano minuti di ffmpeg e
// la connessione tenuta aperta da Node viene chiusa dal server ("fetch failed").
// riprove per host (17/12): quante chiamate a Groq/Gemini sono state ripetute, nella riga dei tempi di prepara
const RIPROVE = {};
async function fetchRiprova(url, opts = {}, tentativi = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { ...opts, headers: { connection: 'close', ...(opts.headers || {}) }, signal: AbortSignal.timeout(5 * 60 * 1000) });
      if (r.status >= 500 || r.status === 429) {
        const ra = Number(r.headers?.get?.('retry-after'));
        const err = new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
        if (Number.isFinite(ra) && ra > 0) err.retryAfterMs = Math.min(60000, ra * 1000);
        throw err;
      }
      return r;
    } catch (e) {
      const causa = e.cause ? ` (${e.cause.code || e.cause.message || e.cause})` : '';
      if (i >= tentativi) throw new Error(`${new URL(url).host}: ${e.message}${causa}`);
      RIPROVE[new URL(url).host] = (RIPROVE[new URL(url).host] || 0) + 1;
      const attesaMs = e.retryAfterMs || Math.min(60000, 5000 * 2 ** (i - 1));
      log(`chiamata a ${new URL(url).host} fallita (${e.message}${causa}), riprovo ${i}/${tentativi - 1} tra ${(attesaMs / 1000).toFixed(0)} s`);
      // attesa crescente (5, 10, 20, 40 s… o Retry-After): un servizio sovraccarico di solito si libera in un paio di minuti
      await new Promise((ok) => setTimeout(ok, attesaMs));
    }
  }
}
// VAI "prenotato" appena parte un montaggio: un altro avvio non lo riprende due volte
const isInCorso = (name) => /^_VAI_in_corso_/i.test(name);
const nomeVaiOriginale = (name) => name.replace(/^_VAI_in_corso_/i, '');
// file generati da noi o segnali: mai materiale di montaggio
const isNostro = (name) => isVai(name) || isInCorso(name) || /^_VAI_usato_/i.test(name) || /FINALE| - GANCIO \d| - PROVA [\d.,-]+s| - documentario\b| - COPERTINA\b/i.test(name) || /^(NOTE|ERRORE|_ERRORE.*)\.txt$/i.test(name);

// data di ripresa: metadati della camera, altrimenti dal nome (VID_20261018_…, IMG_20261018…)
// ora esatta della ripresa dai metadati (niente ripiego sul nome del file, che dà solo il giorno)
function oraRipresa(tags) {
  for (const k of ['com.apple.quicktime.creationdate', 'creation_time']) {
    const d = Date.parse(tags?.[k] || '');
    if (d > Date.UTC(2015, 0, 1)) return d;
  }
  return null;
}

// Due file della stessa camera girati in momenti che non si sovrappongono sono riprese una dopo
// l'altra, non due inquadrature dello stesso momento: non si sincronizzano. CapCut, 27/10: 4 riprese
// Insta360 di fila, la quarta "agganciata" alla seconda per un'eco nel parlato (punteggio 0.30) →
// immagini sbagliate sulla voce e il suo pezzo (la terza app) sparito. 10 s di tolleranza, e vale
// sia se i metadati segnano l'inizio sia se segnano la fine della ripresa
export function ripreseDiverse(a, b) {
  if (a.dispositivo !== b.dispositivo || a.ora == null || b.ora == null) return false;
  return Math.abs(a.ora - b.ora) > Math.max(a.durata, b.durata) + 10;
}

// «Parlato: solo il più recente» nel brief (Denis, 23/11: due video nella stessa cartella di 05): restano solo le
// voci del giorno più recente; le altre escono dal montaggio (nemmeno come B-roll) e restano in 05 per il loro video
export const vuoleSoloUltimoParlato = (brief = '') => /parlato\s*:\s*solo\s+(il\s+)?pi[uù]\s+recente/i.test(brief);
const giornoRoma = (t) => new Date(t).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' });
export function parlatiVecchi(sorgenti) {
  const voci = sorgenti.filter((s) => s.parlato && s.data);
  if (!voci.length) return [];
  const ultimo = giornoRoma(Math.max(...voci.map((s) => s.data)));
  return voci.filter((s) => giornoRoma(s.data) !== ultimo);
}

function dataRipresa(tags, nome) {
  for (const k of ['com.apple.quicktime.creationdate', 'creation_time', 'date']) {
    const d = Date.parse(tags?.[k] || '');
    if (d > Date.UTC(2015, 0, 1)) return d;
  }
  const m = /(20\d{2})(\d{2})(\d{2})/.exec(nome);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
}

// brief del giro: brief.txt + quello dal bot + (correzione / solo render) quello del giro prima.
// Senza doppioni e con una sola riga "Dal telegram": prima ogni rifacimento riaccodava il brief
// vecchio al nuovo (30 righe "Stile: …" ripetute dopo una decina di prove). Quella del bot è sempre
// la più recente; senza, vale l'ultima del giro prima (la prima riga "Dal telegram" salvata).
export function unisciBrief(briefFile = '', extra = '', briefPrima = '') {
  const righe = [];
  const visti = new Set();
  const aggiungi = (r) => {
    const t = String(r).trim();
    const k = t.toLowerCase().replace(/\s+/g, ' ');
    if (t && !visti.has(k)) { visti.add(k); righe.push(t); }
  };
  String(briefFile || '').split('\n').forEach(aggiungi);
  let telegram = String(extra || '').trim() ? `Dal telegram: ${String(extra).trim()}` : null;
  for (const r of String(briefPrima || '').split('\n')) {
    if (/^dal telegram:/i.test(r.trim())) { if (!telegram) telegram = r.trim(); } else aggiungi(r);
  }
  if (telegram) aggiungi(telegram);
  return righe.join('\n');
}

// Regola di Denis (20/10): una cartella con un solo video è un suo discorso (es. "Sommossa", 4 min e
// mezzo). Niente regia: nessun accorciamento né riordino, solo pause, false partenze e ripetizioni
// tolte (regia.mjs sequenzaDiscorso), il look e le scritte dello stile. "regia completa" nel brief
// la toglie, come una durata scelta dal bot ("Durata: 60 s": va accorciato, quindi serve la regia);
// "modalità discorso" / "solo pulizia" / "niente regia" la forzano anche con più video.
// un solo video parlato e gli altri solo B-roll (nessuna seconda voce né camera sincronizzata): è
// ancora un discorso, con i B-roll di Denis sopra la voce (Motion, 21/10)
export function discorsoConBroll(sorgenti, brief = '') {
  if (!modoDiscorso(1, brief)) return false;
  const voci = sorgenti.filter((s) => s.principale);
  return voci.length === 1 && voci[0].tipo === 'video' && !sorgenti.some((s) => s.sync || (!s.principale && s.parlato && !s.soloImmagini && !nomeDaBroll(s.file || s.originale)))
    && sorgenti.some((s) => s.tipo === 'video' && !s.principale);
}
// nome da B-roll (prefisso BR_ dell'archivio o «broll»/«b-roll» nel nome): mai voce principale, anche se dentro
// c'è una voce (Aiden, 8/12: lo screen recording «accensione aiden broll» con la voce di AIDEN era diventato una
// seconda voce, con le sue frasi; il montaggio lo metteva in fondo, piccolo su nero, e il B-roll vero restava fuori)
export const nomeDaBroll = (nome = '') => /^BR_|(^|[^a-z])b[\s_-]?roll([^a-z]|$)/i.test(path.basename(String(nome)));
export function modoDiscorso(nVideo, brief = '') {
  if (/\bregia\s+(completa|normale)\b|\bmontaggio\s+completo\b|\bdurata\s*:\s*\d/i.test(brief)) return false;
  if (/\bmodalit[àa]\s+discorso\b|\bsolo\s+pulizia\b|\bniente\s+regia\b/i.test(brief) || senzaTagli(brief)) return true;
  return nVideo === 1;
}
// «senza tagli» nel brief (Denis, 15/11): il girato resta intero, pause comprese; l'AI sceglie solo la grafica
export const senzaTagli = (brief = '') => /\bsenza\s+tagli\b|\bsolo\s+silenzi\b/i.test(brief);
// «già montato da me» (Denis, 8/12, AIDEN): il montaggio è suo e finito (B-roll, musica, lampo e SFX già dentro): Kal Orizzontale non rimette il lampo
export const giaMontato = (brief = '') => /già montato da me/i.test(brief);
// «solo silenzi» (Denis, 30/11): tutto il discorso resta, escono solo le pause tra una frase e l'altra; mai un pezzo di discorso tolto a metà
export const soloSilenzi = (brief = '') => /\bsolo\s+silenzi\b/i.test(brief);
let SENZA_TAGLI = false;
// ⏱️ durata chiesta nel brief, [min, max] in secondi (o null). 16/11, due recensioni (tastiera e microfono): il brief della squadra
// porta le regole dell'Analista («tra 28 e 45 secondi»), l'AI ha accorciato il discorso a ~40 s e il
// Regista, vedendo tolto il 75%, ha rimesso TUTTO il parlato (video di 2,5 e 5 minuti, con ogni inciampo).
// Solo intervalli da almeno 15 s: «i primi 2 secondi» o «tagli ogni 2-3 s» non sono la durata del video.
export function durataChiesta(testo = '') {
  const t = String(testo);
  for (const m of t.matchAll(/(\d{1,3})\s*(?:-|–|—|e|a)\s*(\d{1,3})\s*(?:secondi|sec|s)\b/giu)) {
    const a = Number(m[1]), b = Number(m[2]);
    if (a >= 15 && b >= a && b <= 600) return [a, b];
  }
  const m = t.match(/(\d{1,2})\s*(?:-|–|—|e|a)\s*(\d{1,2})\s*minut[oi]\b/iu);
  if (m && Number(m[1]) >= 1 && Number(m[2]) >= Number(m[1]) && Number(m[2]) <= 10) return [Number(m[1]) * 60, Number(m[2]) * 60];
  // solo il tetto (17/11, regola dell'Analista «Mantieni i video sotto i 40 secondi»): senza questa lettura il
  // Regista non sapeva di dover accorciare, il taglio dell'AI a ~40 s finiva sotto la sicura del 70% e tornava
  // tutto il parlato (Nano charger 239 s, Fantic 215 s, Smartwatch 184 s). Tetto N → da 70% di N a N
  const max = t.match(/(?:sotto\s+(?:i|ai)|massimo|max|entro|non\s+più\s+di|meno\s+di|al\s+massimo)\s+(\d{2,3})\s*(?:secondi|sec|s)\b/iu);
  if (max && Number(max[1]) >= 15 && Number(max[1]) <= 600) return [Math.max(15, Math.round(Number(max[1]) * 0.7)), Number(max[1])];
  return null;
}
let DURATA_BRIEF = null;
// 🎥 «camera fissa» nel brief: niente avanzamento lento sulle clip parlate (src/camera.ts, piano.microPush)
export const vuoleCameraFissa = (testo = '') => /camera\s+fissa|senza\s+(micro[\s-]?)?(push|zoom\s+lento)/i.test(testo);
let BRIEF_PIENO = ''; // il brief con le durate (le regole dei numeri all'AI arrivano senza: vedi sceltaDurata)
// quanto parlato deve restare perché il taglio dell'AI valga (sotto si torna al discorso intero): il 70%; se il
// brief chiede un video più corto del discorso, basta 3/4 della durata minima chiesta (28–45 s → 21 s)
export const daAccorciare = (totale, durata) => Boolean(durata && totale > durata[1] * 1.15);
export const minimoDiscorso = (totale, durata) => (daAccorciare(totale, durata) ? Math.min(0.7 * totale, 0.75 * durata[0]) : 0.7 * totale);
let DISCORSO = false;     // modalità discorso del giro in corso
let analisiCorrente = null; // il materiale del giro in corso (per il prompt)
// regia.json porta con sé le fonti (id della sorgente → file e ID di Drive): chi legge solo la regia ritrova il girato
function conFonti() {
  const p = path.join(WORK, 'regia.json');
  try {
    const fonti = fontiRegia(analisiCorrente);
    if (!Object.keys(fonti).length || !fs.existsSync(p)) return;
    fs.writeFileSync(p, JSON.stringify({ ...JSON.parse(fs.readFileSync(p, 'utf8')), fonti }, null, 1));
  } catch { /* regia illeggibile: resta com'è */ }
}
const ID_DRIVE = new Map();
const CHIAVE_CLIP = new Map(); // nome del file scaricato → chiave della cache unica per clip (MD5 di Drive, scripts/cache-clip.mjs) // nome del file scaricato → ID vero su Drive (3/12: rifai e varianti ritrovano il girato anche se spostato)
// 🔄 da_zero (15/12): niente cache (frasi, regia, trascrizioni per clip): trascrizione, pause e ripetizioni si rifanno da capo.
// Le macchine dei pezzi (PEZZO) leggono invece la regia e l'analisi che la macchina «monta» ha appena salvato: sono di QUESTO giro
const DA_ZERO = /^(1|true)$/i.test(process.env.DA_ZERO || '');
let discorso = null;      // { sequenza, tolte, durata } della modalità discorso (per il prompt)
// Soglie del taglio del giro (15/12, scripts/taglio.mjs): input `ritmo` del workflow (di base serrato) e richieste nel brief (note_regia)
let PROFILO = profiloTaglio({ ritmo: process.env.RITMO, brief: process.env.BRIEF_EXTRA });
// montaggi che non hanno la voce apposta: stile Beat (a tempo di musica) e «copia inquadratura per inquadratura» (stile con la «Sequenza dell'originale»)
const senzaVoceVoluto = () => Boolean(stileSuMisura?.grafica.beat || /Sequenza dell'originale/i.test(stileSuMisura?.testoAI || ''));
function impostaProfilo(brief = '') {
  PROFILO = profiloTaglio({ ritmo: process.env.RITMO, brief: [brief, process.env.BRIEF_EXTRA].filter(Boolean).join('\n') });
  log(`taglio ${PROFILO.id} (${PROFILO.da}): pause oltre ${Math.round(PROFILO.pausaMax * 1000)} ms tagliate, respiro ${Math.round(PROFILO.attacco * 1000)} ms prima / ${Math.round(PROFILO.coda * 1000)} ms dopo la voce`);
  return PROFILO;
}
function preparaDiscorso(analisi) {
  const d = sequenzaDiscorso(analisi, { tutte: SENZA_TAGLI, forte: true });
  const durata = d.sequenza.reduce((t, it) => { const f = analisi.frasi.find((x) => x.id === it.frase); return t + (f ? f.fine - f.inizio : 0); }, 0);
  // B-roll di Denis nella cartella (con i loro fogli provino): l'AI li mette sopra la voce
  const conBroll = analisi.sorgenti.some((s) => !s.principale && s.tipo === 'video' && s.fogli?.length);
  discorso = { ...d, durata, conBroll };
  return discorso;
}
// la sequenza del discorso vince su quella dell'AI (tiene solo le sue aggiunte di stile: "bn", e nel
// Motion "fumo", "stock" e gli inserti); `discorso: true` dice a risolviRegia di alternare lo zoom solo
// dove c'è un salto. Anche per correzioni e "Solo render" di un discorso (DISCORSO senza la sequenza nuova)
const AGGIUNTE_DISCORSO = ['bn', 'fumo', 'stock', 'inserto', 'inserto_da', 'broll', 'broll_perche', 'da', 'lento', 'zoom', 'telefono', 'guarda', 'guarda_da', 'da_parola', 'fino_a', 'stock_perche', 'evidenzia', 'mappa', 'grafico'];
const aggiunteDi = (x) => Object.fromEntries(AGGIUNTE_DISCORSO.filter((k) => (k === 'bn' || k === 'fumo' || k === 'lento' || k === 'zoom' || k === 'telefono' ? x[k] === true : x[k] != null && x[k] !== '')).map((k) => [k, x[k]]));
// Dal 10/11 l'AI può anche TOGLIERE frasi dal discorso (ripetizioni, autocorrezioni, giri a vuoto: nel
// mouse Ajazz «nel receiver, nel ricevitore» era rimasto tutto), mai riordinare o aggiungere. Se ne
// toglie troppe (sotto minimoDiscorso, o meno di 3 frasi) non ci si fida: resta la sequenza intera.
// Il modello di riserva (Gemini «lite») non sa farlo: nella prova del 10/11 ha lasciato gli inciampi e
// tolto pezzi buoni («quindi questo per» → «me è un best buy»). Con lui il discorso resta intero.
const modelloDebole = () => /lite/i.test(String(consumi.ai?.modello || ''));
// ⚠️ la regia di questo giro l'ha fatta il modello leggero (17/11): Denis lo deve sapere, perché la qualità
// scende (clip scelte peggio, testo meno pulito). Nel discorso c'è già la nota sul testo non ripulito
export const notaModello = (modello = consumi.ai?.modello, giaDetto = false) => (/lite/i.test(String(modello || '')) && !giaDetto
  ? `⚠️ Regia fatta col modello leggero di Gemini (${String(modello).replace(/^gemini-/, '')}): i modelli pieni erano esauriti o sovraccarichi. Se il montaggio non convince, rifallo più tardi`
  : '');

// ⚠️ sincronizzazione (17/11, dall'analisi dei due repo): i casi in cui il labiale rischia di non tornare,
// detti a Denis in chiaro. La camera muta ha già il suo avviso (provataVisiva)
export function avvisiSync(sorgenti) {
  const out = [];
  const voci = sorgenti.filter((s) => s.principale && s.parole?.length);
  const video = sorgenti.filter((s) => s.tipo === 'video' && !s.soloImmagini);
  // voce dal microfono esterno (file solo audio) e nessun video agganciato: la voce va su immagini scollegate
  for (const v of voci.filter((x) => x.tipo === 'audio')) {
    if (video.length && !video.some((x) => x.sync?.con === v.id)) {
      out.push(`la voce del microfono (${v.id}) non si aggancia a nessun video: il labiale non tornerà. Controlla che sia della stessa registrazione, o lascia acceso il microfono della camera (serve per sincronizzare)`);
    }
  }
  // due voci che parlano entrambe e non si agganciano tra loro: montate come due discorsi separati
  const parlanti = voci.filter((x) => x.tipo === 'video');
  if (parlanti.length && voci.some((x) => x.tipo === 'audio') && parlanti.some((x) => !x.sync)) {
    out.push(`${parlanti.filter((x) => !x.sync).map((x) => x.id).join(', ')} ha${parlanti.filter((x) => !x.sync).length > 1 ? 'nno' : ''} una voce sua che non si aggancia al microfono: l'ho usata come discorso separato`);
  }
  return out;
}
function sequenzaPulita(r) {
  if (SENZA_TAGLI) { discorso.tenute = discorso.sequenza.length; return discorso.sequenza; }
  if (modelloDebole()) { discorso.tenute = discorso.sequenza.length; discorso.riserva = true; return discorso.sequenza; }
  const scelte = new Set((r.sequenza || []).map((y) => normFrase(y.frase)));
  let tenute = discorso.sequenza.filter((it) => scelte.has(it.frase));
  // se una frase tenuta rimanda a prima e la precedente è stata tolta, la rimetto:
  // «quindi questo per» → «me è un best buy» non deve più succedere
  for (let i = 0; i < tenute.length; i++) {
    const f = analisiCorrente?.frasi.find((x) => x.id === tenute[i].frase);
    if (!f || !RIMANDO.test(f.testo.trim())) continue;
    const k = analisiCorrente.frasi.indexOf(f);
    const prec = analisiCorrente.frasi.slice(Math.max(0, k - 2), k).reverse().find((g) => g.principale === f.principale);
    if (!prec || tenute.some((it) => it.frase === prec.id)) continue;
    const pos = discorso.sequenza.findIndex((it) => it.frase === prec.id);
    if (pos >= 0) tenute.splice(i, 0, discorso.sequenza[pos]);
  }
  const durata = (seq) => seq.reduce((t, it) => { const f = analisiCorrente?.frasi.find((x) => x.id === it.frase); return t + (f ? f.fine - f.inizio : 0); }, 0);
  const totale = durata(discorso.sequenza), tenuto = durata(tenute), minimo = minimoDiscorso(totale, DURATA_BRIEF);
  const buona = tenute.length >= 3 && tenuto >= minimo;
  discorso.tenute = buona ? tenute.length : discorso.sequenza.length;
  // il ritorno al discorso intero si vede nelle note (16/11: era muto, e i video uscivano lunghi senza un perché)
  discorso.troppo = buona ? null : `l'AI teneva ${Math.round(tenuto)} s su ${Math.round(totale)} (${tenute.length} pezzi), sotto il minimo di ${Math.round(minimo)} s: è rimasto tutto il parlato`;
  return conGancio(buona ? tenute : discorso.sequenza, r);
}
// 🎣 il gancio (Denis, 16/11: «se c'è una frase che può fare da gancio, deve sempre essere quella, basta tenere
// un senso»): l'AI indica in "gancio" il pezzo più forte detto più avanti (prezzo, dato, verdetto, sorpresa);
// va in testa (da "da_parola" se c'è) e non si ripete dopo. Se il pezzo prima lo introduceva e resta appeso
// («il prezzo è ultra competitivo perché»), esce anche lui. Mai con un gancio che rimanda a prima.
const FINE_APPESA = /(?:^|\s)(perché|che|quindi|e|ma|a|di|da|per|con|il|la|lo|i|gli|le|un|una|è)\s*$/iu;
// 19/11 (Skill): il gancio può essere di più pezzi («cos'è» + «dove lo trovi»): "gancio": ["F006","F007","F003"]
// o "F006, F007". Vanno in testa tutti, nell'ordine scritto; il primo non deve rimandare a prima.
export function idGancio(g) {
  return (Array.isArray(g) ? g : String(g || '').split(/[,;\s]+/)).map((x) => normFrase(String(x))).filter(Boolean);
}
export function spostaGancio(seq, r, frasi) {
  const ids = idGancio(r?.gancio);
  if (ids.length > 1) {
    const presenti = ids.filter((x, i) => ids.indexOf(x) === i && seq.some((it) => it.frase === x));
    if (!presenti.length || presenti.every((x, i) => seq[i]?.frase === x)) return { seq };
    const f = frasi.find((x) => x.id === presenti[0]);
    const el = (r.sequenza || []).find((y) => normFrase(y.frase) === presenti[0]) || {};
    const testo = el.da_parola && f ? f.testo.slice(Math.max(0, f.testo.toLowerCase().indexOf(String(el.da_parola).toLowerCase()))) : f?.testo || '';
    if (!f || RIMANDO.test(testo.trim())) return { seq, avviso: `gancio ${presenti[0]} non usato: rimanda a qualcosa detto prima («${testo.trim().split(/\s+/).slice(0, 4).join(' ')}…»)` };
    const testa = presenti.map((x) => seq.find((it) => it.frase === x));
    return { seq: [...testa, ...seq.filter((it) => !presenti.includes(it.frase))], avviso: `gancio: ${presenti.join(' + ')} in apertura` };
  }
  const id = ids[0] || '';
  const k = seq.findIndex((it) => it.frase === id);
  if (!id || k <= 0) return { seq };
  const f = frasi.find((x) => x.id === id);
  const el = (r.sequenza || []).find((y) => normFrase(y.frase) === id) || {};
  const testo = el.da_parola && f ? f.testo.slice(Math.max(0, f.testo.toLowerCase().indexOf(String(el.da_parola).toLowerCase()))) : f?.testo || '';
  if (!f || RIMANDO.test(testo.trim())) return { seq, avviso: `gancio ${id} non usato: rimanda a qualcosa detto prima («${testo.trim().split(/\s+/).slice(0, 4).join(' ')}…»)` };
  const resto = seq.filter((_, i) => i !== k);
  const prima = resto[k - 1] && frasi.find((x) => x.id === resto[k - 1].frase);
  const via = prima && (successiva(frasi, prima)?.id === id || FINE_APPESA.test(String(prima.testo).trim().replace(/[,;:]$/, ''))) ? k - 1 : -1;
  return { seq: [seq[k], ...resto.filter((_, i) => i !== via)], avviso: `gancio: ${id} in apertura${via >= 0 ? `, tolto ${resto[via].frase} che lo introduceva` : ''}` };
}
// 🧵 il filo del discorso, anche nelle CORREZIONI (lì l'AI riordina libera: 16/11, FIFINE v2 «A 50€… | Quindi se
// volete aumentare il livello | Ho appena sbustato… | Il prezzo è ultra competitivo perché | questo qua…»).
// Criterio del Regista per «continua nella successiva» (regia.mjs successiva: stessa voce, senza punto, pausa
// sotto 0,8 s):
// - un pezzo che continua in un altro pezzo presente ma messo altrove va SUBITO PRIMA della sua continuazione;
//   se la continuazione è il gancio in apertura, il pezzo esce;
// - un pezzo che finisce appeso («…perché», «…e») e la cui continuazione non c'è, esce (non l'ultimo).
// Il primo pezzo (il gancio) non si tocca; mai sotto 3 pezzi. Le frasi complete (col punto, o con una pausa
// dopo) non si toccano: spostamenti chiesti da Denis restano.
// `base` (discorso nuovo): gli id della sequenza di partenza, già senza false partenze e pause; un pezzo seguito
// dal suo successivo lì dentro ha il filo, anche se in mezzo lo script aveva tolto un inciampo.
export function controllaFilo(seq, frasi, base = null) {
  const per = new Map(frasi.map((f) => [f.id, f]));
  const id = (it) => (it?.frase ? normFrase(it.frase) : '');
  const parlati = (v) => v.filter((x) => x.frase).length;
  let out = [...seq];
  const tolti = [], spostati = [];
  for (let giro = 0; giro < 8; giro++) {
    let cambiato = false;
    for (let i = 1; i < out.length && !cambiato; i++) {
      const it = out[i];
      const f = it.frase && !it.fino_a ? per.get(id(it)) : null;
      if (!f) continue;
      const dopo = id(out.slice(i + 1).find((x) => x.frase));
      const s = successiva(frasi, f);
      if (s && dopo === s.id) continue; // la continuazione è al suo posto
      // il pezzo dopo è quello che lo seguiva davvero, anche dopo una pausa lunga («…perché» [1 s] «costa 50 €»):
      // la frase dopo nella sequenza di partenza, o la successiva della stessa voce. Il filo c'è
      const k = frasi.indexOf(f), b = base ? base.indexOf(f.id) : -1;
      const vera = base ? (b >= 0 ? base[b + 1] : null) : frasi[k + 1]?.principale === f.principale ? frasi[k + 1].id : null;
      if (vera && dopo === vera) continue;
      const j = s ? out.findIndex((x) => id(x) === s.id) : -1;
      // l'ultimo pezzo appeso non esce: la chiusura la completa o la pulisce risolviRegia (regia.mjs)
      const ultimo = !dopo;
      if (j > 0) {
        out.splice(i, 1);
        out.splice(out.findIndex((x) => id(x) === s.id), 0, it);
        spostati.push(it.frase);
        cambiato = true;
      } else if ((j === 0 || (!ultimo && FINE_APPESA.test(String(f.testo).trim().replace(/[,;:]$/, '')))) && parlati(out) > 3) {
        out.splice(i, 1);
        tolti.push(it.frase);
        cambiato = true;
      }
    }
    if (!cambiato) break;
  }
  return { seq: out, tolti, spostati };
}
// la regia si risolve 4–5 volte per giro (controllo, prova di lettura, B-roll…): lo stesso avviso si scrive una volta
const giaDetti = new Set();
const logUnaVolta = (m) => { if (!giaDetti.has(m)) { giaDetti.add(m); log(m); } };
let REGIA_NUOVA = true; // false in "Solo render" e nelle macchine dei pezzi: la regia salvata è già controllata
function conGancio(seq, r) {
  if (SENZA_TAGLI || modelloDebole() || !analisiCorrente) return seq;
  const g = spostaGancio(seq, r, analisiCorrente.frasi);
  if (g.avviso) logUnaVolta(g.avviso);
  return g.seq;
}
const conSequenza = (r) => (discorso ? { ...r, sequenza: sequenzaPulita(r).map((it) => {
  const x = (r.sequenza || []).find((y) => normFrase(y.frase) === it.frase);
  const piu = x ? aggiunteDi(x) : {};
  if (modelloDebole() || SENZA_TAGLI) { delete piu.da_parola; delete piu.fino_a; }
  return { ...it, ...piu };
}) } : r);
// in più: i video e le immagini di Denis che l'AI non ha usato vanno messi lo stesso (usaTuttoIlMateriale)
// Il filo del discorso si controlla sulla regia NUOVA: nel discorso nuovo (pezzi tolti dall'AI che lasciano appeso
// quello prima, con la sequenza di partenza come riferimento) e nelle correzioni (sequenza dell'AI). La regia si
// salva già controllata, così "Solo render" e le macchine dei pezzi montano lo stesso video (16/11: lo rifacevano
// loro, con un criterio diverso, e il video finale non era quello riletto dalla prova di lettura).
const conFilo = (r) => {
  if (!REGIA_NUOVA || SENZA_TAGLI || !analisiCorrente?.frasi?.length || !Array.isArray(r.sequenza)) return r;
  const { seq, tolti, spostati } = controllaFilo(r.sequenza, analisiCorrente.frasi, discorso ? discorso.sequenza.map((it) => it.frase) : null);
  if (tolti.length || spostati.length) logUnaVolta(`filo del discorso:${spostati.length ? ` spostati ${spostati.join(', ')} prima della loro continuazione;` : ''}${tolti.length ? ` tolti ${tolti.join(', ')} (appesi)` : ''}`);
  return { ...r, sequenza: seq };
};
// 23/12: dove il motore unico non disegna le prove (16:9, gerarchia, tahrima) non si chiedono; se la regia ne ha (stile cambiato, correzione) si
// tolgono dalla sequenza, così l'immagine resta un inserto normale invece di sparire (regia.mjs toglie la scheda sotto una prova)
// (stessa regola di `conProve` in stili/adatta-regia.mjs, che qui non si può caricare: vedi MOD_ADATTA; un test controlla che dicano lo stesso)
export function proveNelloStile(slug, formato = '9:16') {
  if (formato !== '9:16') return false;
  try { return !/^(gerarchia-3|tahrima)$/.test(JSON.parse(fs.readFileSync(path.join(ROOT, 'stili', slug || STILE_PREDEFINITO, 'style.json'), 'utf8')).subtitles?.displayMode); } catch { return true; }
}
const editorialeDi = (slug) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'stili', slug || STILE_PREDEFINITO, 'style.json'), 'utf8')).editoriale || null; } catch { return null; } }; // 🎬 eterno-v1
const proveNelVideo = () => stileConProve(motoreRegia(stileCorrente), stileSuMisura) && (stileCorrente !== 'ParametricReel' || proveNelloStile(stileParametrico, formatoGiro()));
const senzaProve = (r) => (proveNelVideo() || !Array.isArray(r?.sequenza) ? r : { ...r, sequenza: r.sequenza.map(({ evidenzia, mappa, grafico, ...it }) => it) });
const perRegia = (r0) => { const r = senzaProve(r0); return usaTuttoIlMateriale(DISCORSO ? { ...conFilo(conSequenza(r)), discorso: true, ...(SENZA_TAGLI ? { senzaTagli: true } : {}) } : r, analisiCorrente); };
// per i test (scripts/discorso.test.mjs): un discorso risolto come nel giro vero, dalla sequenza di partenza alla regia
export function _discorsoPerTest(analisi, regia, { brief = '', modello = 'gemini-3.8-flash', nuova = true, correzione = false, parametrico = null } = {}) {
  if (parametrico) { stileCorrente = 'ParametricReel'; stileParametrico = parametrico; }
  analisiCorrente = analisi; DISCORSO = true; SENZA_TAGLI = senzaTagli(brief); DURATA_BRIEF = durataChiesta(brief); REGIA_NUOVA = nuova;
  consumi.ai = { chi: 'Gemini', modello };
  // correzioni e "Solo render" non hanno la sequenza di partenza (come nel giro vero)
  if (nuova && !correzione) preparaDiscorso(analisi); else discorso = null;
  const r = perRegia(regia);
  return { sequenza: r.sequenza, discorso, ...risolviRegia(r, analisi) };
}

// ---------- 1. trova la cartella da fare ----------
// video da Telegram: la cartella non esiste ancora, scelgo un nome libero in 97 e 98
function nomeLibero(richiesto) {
  const pulito = String(richiesto || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
    || `Video ${new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome' }).replace(/[/:]/g, '-')}`;
  const esistenti = new Set();
  for (const d of [IN_DIR, OUT_DIR]) {
    try { for (const x of JSON.parse(rclone('lsjson', remote(d), '--dirs-only'))) esistenti.add(x.Name.toLowerCase()); } catch { /* cartella vuota */ }
  }
  let nome = pulito;
  for (let k = 2; esistenti.has(nome.toLowerCase()); k++) nome = `${pulito} (${k})`;
  return nome;
}

// nome scritto a mano che non esiste ("Giacca autunno" per "Giacca autunnale", 18/10):
// errore chiaro con le cartelle dal nome più simile
function cartellaNonTrovata(nome, errore) {
  let simili = [];
  try {
    const norm = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const dist = (a, b) => {
      const d = Array.from({ length: b.length + 1 }, (_, j) => j);
      for (let i = 1; i <= a.length; i++) {
        let prec = d[0]; d[0] = i;
        for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prec + (a[i - 1] === b[j - 1] ? 0 : 1)); prec = t; }
      }
      return d[b.length];
    };
    const n = norm(nome);
    simili = JSON.parse(rclone('lsjson', remote(SRC_DIR), '--dirs-only')).map((x) => x.Name)
      .map((x) => ({ x, d: norm(x).includes(n) || n.includes(norm(x)) ? 0 : dist(norm(x), n) }))
      .filter((c) => c.d <= Math.max(3, n.length / 3)).sort((a, b) => a.d - b.d).slice(0, 3).map((c) => c.x);
  } catch { /* elenco non disponibile */ }
  return new Error(`non trovo la cartella "${nome}" in ${SRC_DIR}${simili.length ? `. Forse intendevi: ${simili.map((x) => `"${x}"`).join(', ')}` : ` (${String(errore?.message || '').split('\n')[0]})`}`);
}

// stessa cartella a meno di spazi e maiuscole: su Drive "Manifestazioni " (spazio in fondo), dal bot
// "Manifestazioni" (20/10: due montaggi falliti con "non trovo la cartella"). Il nome vero o null
function cartellaUguale(nome) {
  try {
    const nomi = JSON.parse(rclone('lsjson', remote(SRC_DIR), '--dirs-only')).map((x) => x.Name);
    return scegliCartella(nome, nomi);
  } catch { return null; }
}

function trovaCartella() {
  if (DA_R2) return { nome: nomeLibero(process.env.CARTELLA), files: [], vai: null };
  if (DA_TELEGRAM) return { nome: nomeLibero(process.env.CARTELLA), files: [], vai: null };
  // avvio da Telegram/manuale con cartella esplicita: VAI non obbligatorio
  const richiesta = String(process.env.CARTELLA || '').trim();
  if (richiesta) {
    let nome = richiesta;
    let files;
    try { files = JSON.parse(rclone('lsjson', remote(SRC_DIR, nome), '--files-only', '--hash')); } catch (e) {
      const vero = cartellaUguale(nome);
      if (!vero) throw cartellaNonTrovata(nome, e);
      if (vero !== nome) log('cartella trovata con un nome simile');
      nome = vero;
      files = JSON.parse(rclone('lsjson', remote(SRC_DIR, nome), '--files-only', '--hash'));
    }
    const vai = files.find((f) => isVai(f.Name) || isInCorso(f.Name));
    return { nome, files, vai: vai ? vai.Name : null };
  }
  const dirs = JSON.parse(rclone('lsjson', remote(IN_DIR), '--dirs-only'))
    .map((d) => d.Name)
    .sort();
  for (const d of dirs) {
    const files = JSON.parse(rclone('lsjson', remote(IN_DIR, d), '--files-only'));
    const vai = files.find((f) => isVai(f.Name));
    if (vai) return { nome: d, files, vai: vai.Name };
  }
  return null;
}

// ---------- 2. prepara il materiale ----------
// conversione tecnica (scripts/colore.mjs), poi `curva` (esposizione del singolo pezzo), la LUT
// creativa dello stile se c'è (asset/*.cube o il look 12K) e il colore dei look in ffmpeg.
// Look 12K: dopo la LUT la nitidezza (CAS: incide i dettagli del soggetto senza aloni né rumore
// sulle zone lisce, come negli esempi)
function filtroColore(c, curva = null, film = FILM_LOOK) {
  const base = filtroTecnico(c);
  const dopo = [
    curva ? `curves=master='${curva}'` : '',
    LUT_STILE ? `lut3d=file='${perFiltro(LUT_STILE)}':interp=tetrahedral` : '',
    LOOK_12K ? `cas=strength=${NITIDEZZA_12K}` : '',
    LOOK_STILE?.filtro || '',
    film ? filtroFilm(film) : '',
  ].filter(Boolean);
  if (!dopo.length) return base;
  return `${base.replace(/,?format=yuv420p$/, '').replace(/^$/, 'null')},${dopo.join(',')},format=yuv420p`;
}
// prima/dopo la conversione colore su un fotogramma (a metà clip): va in _regista per
// controllare la resa della LUT I-Log senza scaricare il girato
function confrontoColore(file, id, durata, colore) {
  const out = path.join(WORK, `colore-${id}.jpg`);
  try {
    run('ffmpeg', ['-y', '-v', 'error', '-ss', (durata / 2).toFixed(2), '-i', file, '-frames:v', '1', '-filter_complex',
      `[0:v]scale=540:-2,split[a][b];[a]format=yuv420p[a1];[b]${filtroColore(colore)}[b1];[a1][b1]hstack`, ...JPG_PIENO, '-q:v', '3', out]);
  } catch (e) { log(`confronto colore di ${id} non riuscito`, e.message); }
}

// Si ricodificano solo i pezzi usati dal montaggio (1080p, colori SDR). Prima si convertiva
// tutto il girato 4K: 40 dei 58 minuti del primo giro reale.
// lanczos: dal 4K al 1080 resta più dettaglio del bicubico di default. `zoom` (punch-in del jump
// cut): si ritaglia dall'originale prima di ridurre, invece di ingrandire nel browser il pezzo già a
// 1080 (dal 4K il dettaglio c'è ancora). Colori dichiarati BT.709: senza, il render li indovina.
// I JPEG vogliono la gamma piena: con ffmpeg 7 un fotogramma a gamma limitata (il nostro BT.709 "tv")
// faceva fallire mjpeg ("Non full-range YUV is non-standard", Olivetti 09/11) e il foglio non usciva
const JPG_PIENO = ['-pix_fmt', 'yuvj420p'];
const TAG_709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
// Look 12K, voce e camere sincronizzate: se il pezzo ha la luce della ripresa intera si usa la misura
// di tutta la ripresa, così i pezzi dello stesso volto escono con la stessa curva (misurati uno per
// uno, il soggetto che si muove spostava la misura e la luce saltava da un taglio all'altro: nel
// discorso sono decine di tagli sulla stessa inquadratura). Se la luce cambia (si cammina, si esce)
// vale quella del pezzo; i B-roll sempre pezzo per pezzo.
const misureRiprese = new Map();
function misuraPerLook(s, start, dur) {
  const tec = filtroTecnico(s.colore);
  const m = misuraPezzo(s.originale, start, dur, tec);
  if (!m || !(s.principale || s.sync)) return m;
  if (!misureRiprese.has(s.id)) misureRiprese.set(s.id, misuraPezzo(s.originale, 0, s.durata, tec, [0.1, 0.25, 0.4, 0.55, 0.7, 0.85]));
  const r = misureRiprese.get(s.id);
  const pelleSimile = (m.pelle == null) === (r?.pelle == null) && (m.pelle == null || Math.abs(m.pelle - r.pelle) < 0.05);
  return r && pelleSimile && Math.abs(m.medio - r.medio) < 0.05 && Math.abs(m.nero - r.nero) < 0.03 && Math.abs(m.bianco - r.bianco) < 0.08 ? r : m;
}
// `lento` (rallentatore): `dur` secondi di sorgente stirati di quel fattore, a `fps` fotogrammi al secondo
// Stessi argomenti di prima, con -threads fissi: 4 tagli insieme non saturano la CPU e due giri
// sullo stesso pezzo restano identici (il preset e il crf del master non cambiano).
// Sempre fps del video e tempi da zero (2/12): il girato a 29,97 tagliato a metà fotogramma partiva da 0,033 s e
// Remotion ripeteva un fotogramma a ogni taglio (prova: 7 ripetuti in 8 s → 0)
// `rampa` (stile Beat): `dur` = durata in uscita, della sorgente se ne usano rampa.fonte secondi a velocità variabile
export function comandiTaglio(s, start, dur, out, conAudio, senzaLook = false, zoom = 1, lento = 1, fps = 30, rampa = null) {
  // repertorio orizzontale: ritaglio centrale 9:16, poi lo zoom
  // girato orizzontale in verticale (brief «Formato: verticale»): il ritaglio segue il viso; senza viso, al centro
  const ritaglio = (s.ritaglia916 ? (s.volto ? filtroRitaglioVolto(s.volto, start, dur, dur * lento) : 'crop=trunc(ih*9/16/2)*2:ih,') : '') + (zoom > 1 ? `crop=trunc(iw/${zoom}/2)*2:trunc(ih/${zoom}/2)*2,` : '');
  const rallenta = rampa ? `${filtroRampa(rampa, dur)},` : lento > 1 ? `setpts=${lento}*PTS,` : '';
  let curva = null;
  // REGOLA DI DENIS (19/11, «NO COLOR CORRECTION»): l'esposizione si corregge SOLO sul girato in log dichiarato nel
  // brief (i-Log / s-Log). Tutto il resto resta com'è: il buio voluto resta buio (Luna Ultra: volto 0,22 schiarito a 0,45)
  const correggibile = Boolean(s.colore?.log);
  if (!senzaLook && !s.colore?.puro && correggibile) {
    // look 12K: la sua curva; look chiari ("chiaro caldo" del Narrativo): centro e volto ben esposti;
    // gli altri stili: solo se il soggetto è proprio al buio (Moero air, 20/10: volto a 0,14 in controluce),
    // e solo su chi parla: un unboxing su scrivania nera non è «al buio» (14/11, AJ139 V3: primo pezzo schiarito)
    // repertorio (Pexels): già esposto bene, prende solo il colore dello stile
    const m = s.stock ? null : misuraPerLook(s, start, dur);
    curva = !m ? null : LOOK_12K ? curvaEsposizione(m) : LOOK_STILE?.esposizione ? curvaChiara(m, LOOK_STILE.esposizione)
      : (s.parlato || s.principale) && ((m.pelle != null && m.pelle < 0.2) || m.medio < 0.25) ? curvaChiara(m, { obiettivo: 0.45, obiettivoPelle: 0.3 }) : null;
    if (m) log(`  ${path.basename(out)}: soggetto ${m.medio.toFixed(2)}${m.pelle != null ? `, volto ${m.pelle.toFixed(2)}` : ''}, neri ${m.nero.toFixed(2)}, bianchi ${m.bianco.toFixed(2)}${curva ? ` → curva ${curva}` : ''}`);
  }
  return ['-y', '-v', 'error', '-ss', start.toFixed(3), '-i', s.originale, '-t', (rampa ? dur + 0.03 : dur * lento + 0.1).toFixed(3),
    '-vf', `${rallenta}${ritaglio}scale='if(gt(iw,ih),1920,1080)':-2:flags=lanczos,${senzaLook ? filtroTecnico(s.colore) : filtroColore(s.colore, curva, filmDi(s))},fps=${fps},setpts=PTS-STARTPTS`,
    '-max_muxing_queue_size', '1024',
    '-threads', '2',
    '-c:v', 'libx264', '-preset', QUALITA.masterPreset, '-crf', QUALITA.masterCrf, '-pix_fmt', 'yuv420p', ...TAG_709,
    ...(conAudio && lento === 1 && !rampa ? ['-c:a', 'aac', '-b:a', QUALITA.masterAudio] : ['-an']), '-movflags', '+faststart', out];
}
function eseguiUno(cmd, args) {
  return eseguiConStderr(cmd, args, { log });
}
async function pool(lavori, lavoratori) {
  let i = 0;
  let errore = null;
  const n = Math.max(1, Math.min(lavoratori, lavori.length || 1));
  async function lavoratore() {
    while (!errore) {
      const k = i++;
      if (k >= lavori.length) return;
      try { await lavori[k](); }
      catch (e) { errore = e; return; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(n, lavori.length) }, lavoratore));
  if (errore) throw errore;
}
export async function eseguiFfmpeg(lista, lavoratori = 4) {
  await pool(lista.map((args) => () => eseguiUno('ffmpeg', args)), lavoratori);
}

// da = secondo del montaggio da cui partire (prova di un pezzo in mezzo: "secondi" = "40-60")
function troncaPiano(piano, secondi, da = 0) {
  const totale = piano.clips.reduce((a, c) => a + (c.end - c.start), 0);
  if (da > 0 && da > totale - secondi) da = Math.max(0, totale - secondi); // oltre la fine: gli ultimi secondi
  if (da > 0) {
    let t = 0;
    const clips = [];
    for (const c of piano.clips) {
      const dur = c.end - c.start, salta = da - t;
      t += dur;
      if (t <= da + 0.05) continue;
      if (salta <= 0.05) { clips.push(c); continue; }
      if (c.lento || c.rampa) continue; // il rallentatore non si accorcia da davanti: si parte dal pezzo dopo
      const n = { ...c, start: +(c.start + salta).toFixed(3) };
      if (c.audio) n.audio = { ...c.audio, start: +(c.audio.start + salta).toFixed(3) };
      if (c.inserto?.tipo === 'video' && c.inserto.start != null) n.inserto = { ...c.inserto, start: +(c.inserto.start + salta).toFixed(3) };
      clips.push(n);
    }
    // l'inizio vero è dove parte il primo pezzo tenuto
    const inizio = t - clips.reduce((a, c) => a + (c.end - c.start), 0);
    const sposta = (x) => ({ ...x, at: +(x.at - inizio).toFixed(3) });
    const dentro = (x) => x.at + (x.dur ?? 0) > inizio + 0.3;
    piano.clips = clips;
    piano.keywords = piano.keywords.filter(dentro).map(sposta).map((k) => (k.at < 0 ? { ...k, dur: +(k.dur + k.at).toFixed(3), at: 0 } : k));
    piano.parole = (piano.parole || []).filter((w) => w.at >= inizio).map(sposta);
    piano.flickers = (piano.flickers || []).filter((f) => f.at >= inizio).map(sposta);
    for (const campo of ['schermate', 'schede', 'icone', 'mappe', 'grafici', 'moduli']) if (piano[campo]) piano[campo] = piano[campo].filter((x) => x.at >= inizio).map(sposta);
    if (piano.documenti) piano.documenti = piano.documenti.filter((x) => x.at >= inizio).map((d) => ({ ...sposta(d), evidenzia: d.evidenzia.map(sposta) }));
    if (piano.atti) piano.atti = piano.atti.map((x) => +(x - inizio).toFixed(3)).filter((x) => x > 0);
    if (piano.vuoto) piano.vuoto = sposta(piano.vuoto);
    if (piano.sponsorAt != null) piano.sponsorAt = Math.max(0, piano.sponsorAt - inizio);
    if (piano.musica) piano.musica = { ...piano.musica, da: piano.musica.da + inizio, parlato: piano.musica.parlato.map(([a, b]) => [a - inizio, b - inizio]).filter(([, b]) => b > 0) };
  }
  let t = 0;
  const clips = [];
  for (const c of piano.clips) {
    if (t >= secondi - 0.05) break;
    const dur = c.end - c.start, resta = secondi - t;
    clips.push(dur > resta ? { ...c, end: +(c.start + resta).toFixed(3) } : c);
    t += Math.min(dur, resta);
  }
  piano.clips = clips;
  piano.keywords = piano.keywords.filter((k) => k.at < t - 0.3).map((k) => ({ ...k, dur: +Math.min(k.dur, t - k.at).toFixed(3) }));
  piano.parole = (piano.parole || []).filter((w) => w.at < t);
  piano.flickers = (piano.flickers || []).filter((f) => f.at < t);
  if (piano.schermate) piano.schermate = piano.schermate.filter((x) => x.at < t - 0.3).map((x) => ({ ...x, dur: +Math.min(x.dur, t - x.at).toFixed(3) }));
}

// B-roll di repertorio (stili con "B-roll stock: sì", come il Motion): per ogni "stock" della regia
// (una ricerca in inglese) un video da Pixabay o Pexels, aggiunto alle sorgenti. Le chiavi sono i
// secret PIXABAY_API_KEY / PEXELS_API_KEY, messi da Denis su GitHub (Pexels non dà più chiavi nuove,
// 21/10): senza, o senza risultati, la frase resta sulla sua inquadratura. Si preferiscono i video
// verticali; gli orizzontali si ritagliano al centro in 9:16 (taglia). Restituisce quanti ne ha scaricati
const PIXABAY = () => process.env.PIXABAY_URL || 'https://pixabay.com';
const PEXELS = () => process.env.PEXELS_URL || 'https://api.pexels.com';
const FONTI_STOCK = {
  // candidati: { id, durata, link, w, h, autore, pagina }
  // Pixabay: solo riprese vere, niente animazioni ("supermarket price tags" dava un buono sconto disegnato, 21/10)
  Pixabay: async (q) => {
    const r = await fetchRiprova(`${PIXABAY()}/api/videos/?key=${encodeURIComponent(process.env.PIXABAY_API_KEY)}&q=${encodeURIComponent(q)}&video_type=film&safesearch=true&per_page=20`, {}, 2);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const { hits = [] } = await r.json();
    return hits.map((h) => {
      // il file più piccolo che basta per 1080×1920 (gli orizzontali vanno ritagliati: serve l'altezza)
      const files = Object.values(h.videos || {}).filter((x) => x?.url && x.width && x.height);
      const verticale = files.some((x) => x.height > x.width);
      const ok = files.filter((x) => (verticale ? x.width >= 720 : x.height >= 1080)).sort((x, y) => x.width * x.height - y.width * y.height)[0]
        || files.sort((x, y) => y.width * y.height - x.width * x.height)[0];
      return ok && { id: `pixabay-${h.id}`, durata: h.duration, link: ok.url, w: ok.width, h: ok.height, autore: h.user, pagina: h.pageURL };
    }).filter(Boolean);
  },
  Pexels: async (q) => {
    const r = await fetchRiprova(`${PEXELS()}/videos/search?query=${encodeURIComponent(q)}&orientation=portrait&size=medium&per_page=10`,
      { headers: { Authorization: process.env.PEXELS_API_KEY } }, 2);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const { videos = [] } = await r.json();
    return videos.map((v) => {
      const file = (v.video_files || []).filter((x) => x.height > x.width && x.width >= 720 && /mp4/.test(x.file_type || 'mp4') && x.link)
        .sort((a, b) => Math.abs(a.width - 1080) - Math.abs(b.width - 1080))[0];
      return file && { id: `pexels-${v.id}`, durata: v.duration, link: file.link, w: file.width, h: file.height, autore: v.user?.name, pagina: v.url };
    }).filter(Boolean);
  },
};
export const fontiStock = () => Object.keys(FONTI_STOCK).filter((n) => process.env[`${n.toUpperCase()}_API_KEY`]);
// B-roll e foto di Denis (13/11): Assets/Sfondi e B-roll (Video B-roll, Foto stock e quello che aggiunge
// dopo; i Gradienti no, sono sfondi). Vengono PRIMA di Pixabay/Pexels: l'AI vede i nomi dei file (sono
// descrittivi: «broll-citta-notte-aerea-01») e ne sceglie uno con "stock": "<nome>". Un file nuovo nella
// cartella entra da solo al montaggio dopo. REGISTA_LIBRERIA_STOCK=0 la spegne
const LIB_STOCK = 'Sfondi e B-roll';
const VIDEO_LIB = /\.(mp4|mov|m4v|webm)$/i, FOTO_LIB = /\.(jpe?g|png|webp)$/i;
export const libreriaStock = () => (process.env.REGISTA_LIBRERIA_STOCK === '0' ? []
  : elencoLibreria(LIB_STOCK).filter((p) => (VIDEO_LIB.test(p) || FOTO_LIB.test(p)) && !/(^|\/)(gradient|_)/i.test(p)).sort());
const chiaveLib = (q) => chiaveStock(String(q || '').replace(/^\s*libreria\s*:\s*/i, '').replace(/\.[a-z0-9]{2,4}$/i, ''));
// 12/12: sottocartelle 9-16/ e 16-9/ (scripts/libreria-broll.mjs); la libreria si SOMMA alle riprese di Denis, ruotata per uso
// (00 · Preparazione/_stock-usati.json, letto una volta per giro, aggiornato solo a montaggio finito)
// Kal Orizzontale è sempre 16:9, anche senza «Formato:» nel brief: con le clip nei discorsi accese prende dalla libreria quelle orizzontali
const formatoGiro = () => (stileCorrente === 'KalOrizzontale' && clipDiscorsoAccese() ? '16:9' : formatoDalBrief ? formatoDalBrief(BRIEF_PIENO) : '9:16');
let registroStock = null;
function registroStockLetto() {
  if (!registroStock) {
    try { registroStock = JSON.parse(rclone('cat', remote(REGISTRO_STOCK))); } catch { registroStock = {}; }
  }
  return registroStock;
}
// con la galleria accesa le foto le sceglie un passaggio a parte (scripts/galleria-discorso.mjs): alla regia i loro nomi non servono
const libreriaPerAI = () => sceltaPerAI(galleriaAParte() ? libreriaStock().filter((p) => !FOTO_LIB.test(p)) : libreriaStock(), registroStockLetto(), { formato: formatoGiro(), seme: String(process.env.CARTELLA || ''), conShop: /\bshop\b/i.test(BRIEF_PIENO) });
// 🗂 il catalogo media (scripts/catalogo-media.mjs), letto una volta per giro e solo se una funzione che lo usa è accesa; {} = non c'è o non si legge
let catalogoMedia = null;
async function catalogoMediaLetto() {
  if (!catalogoMedia) {
    try {
      const { CATALOGO_MEDIA, CatalogoSchema, errori } = await import('./catalogo-media.mjs'), c = JSON.parse(rclone('cat', remote(CATALOGO_MEDIA))), rotti = errori(CatalogoSchema, c);
      if (rotti.length) log(`catalogo media non valido (${rotti.length} errori), non lo uso`);
      catalogoMedia = rotti.length ? {} : c;
    } catch { log('catalogo media non letto da Drive, non lo uso'); catalogoMedia = {}; }
  }
  return catalogoMedia;
}
// una foto diventa un video di 6 s con una lenta panoramica dall'alto in basso (colori com'è: niente filtri)
function fotoInVideo(foto, dest) {
  run('ffmpeg', ['-y', '-v', 'error', '-loop', '1', '-t', '6', '-i', foto, '-vf',
    "scale=1296:2304:force_original_aspect_ratio=increase,crop=1296:2304,crop=1080:1920:(iw-ow)/2:(ih-oh)*t/6,fps=30,format=yuv420p",
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-an', dest]);
}
// i video e le immagini di Denis nella cartella (oltre alla voce): se ci sono si usano quelli e
// nessun altro, niente repertorio (Beats pokemon, 22/10)
export const materialeProprio = (analisi) => analisi.sorgenti.some((s) => s.tipo === 'video' && !s.principale && !s.sync && !s.stock)
  || (analisi.immagini || []).length > 0;
async function scaricaStock(regia, analisi, formato = formatoGiro()) {
  // la libreria di Denis vale sempre (si somma alle sue riprese); Pixabay/Pexels solo se non ci sono file suoi e lo stile li vuole
  const esterni = Boolean(stileSuMisura?.grafica.stock) && !materialeProprio(analisi);
  const richieste = [...new Set((regia.sequenza || []).map((it) => String(it.stock || '').trim()).filter(Boolean))].slice(0, 12);
  if (!richieste.length) return 0;
  const fonti = esterni ? fontiStock() : [];
  const libreria = new Map(perFormato(libreriaStock(), formato).map((p) => [chiaveLib(path.parse(p).name), p]));
  if (!fonti.length && !libreria.size) { log(`stock: ${richieste.length} B-roll chiesti ma la libreria non ha file per il formato ${formato}: restano le inquadrature`); return 0; }
  analisi.stock = analisi.stock || {};
  // 🖼️ motore unico: la foto della libreria entra come inserto, tagliata sul soggetto o intera (regia.mjs), non come video ritagliato al centro
  analisi.fotoInserto = stileCorrente === 'ParametricReel' && proveNelloStile(stileParametrico, formato);
  const dir = path.join(WORK, 'stock');
  fs.mkdirSync(dir, { recursive: true });
  const usati = new Set(analisi.sorgenti.filter((s) => s.stock).map((s) => s.idStock));
  let scaricati = 0;
  for (const q of richieste) {
    const chiave = chiaveStock(q);
    if (!chiave || analisi.stock[chiave]) continue;
    try {
      // prima la libreria di Denis (nome esatto di un suo file), poi Pixabay/Pexels
      const daLib = libreria.get(chiaveLib(q));
      if (daLib) {
        const id = `stock${analisi.sorgenti.filter((s) => s.stock).length + 1}`;
        const grezzo = path.join(dir, `${id}-libreria${path.extname(daLib).toLowerCase()}`);
        const dest = path.join(dir, `${id}.mp4`);
        rclone('copyto', remote(DIR_ASSETS, LIB_STOCK, daLib), grezzo);
        if (FOTO_LIB.test(daLib)) fotoInVideo(grezzo, dest); else fs.renameSync(grezzo, dest);
        const info = probe(dest);
        if (!info.durata) throw new Error('file della libreria non leggibile');
        // 9:16: l'orizzontale si ritaglia al centro; 16:9 e 4:3: solo orizzontali, a schermo pieno (un verticale è in una cartella sbagliata)
        const o = orientaStock(formato, info.w, info.h);
        if (!o) { log(`stock: ${id} dalla libreria non adatto al formato ${formato} (${info.w}×${info.h}): lo salto, resta l'inquadratura`); fs.rmSync(dest, { force: true }); continue; }
        const foto = FOTO_LIB.test(daLib) ? { file: `img_${id}.jpg` } : null;
        if (foto) {
          run('ffmpeg', ['-y', '-v', 'error', '-i', grezzo, '-frames:v', '1', '-vf', SCALA_FOTO, ...JPG_PIENO, '-q:v', '3', path.join(MEDIA, foto.file)]);
          const f = probe(path.join(MEDIA, foto.file));
          Object.assign(foto, { orient: f.w > f.h ? 'h' : 'v', ar: +(f.w / f.h).toFixed(3) });
        }
        analisi.sorgenti.push({ id, file: `${id}.mp4`, originale: dest, ...(foto ? { foto } : {}), tipo: 'video', dispositivo: 'stock', nomeDispositivo: 'libreria',
          durata: +info.durata.toFixed(2), orient: o.orient, ritaglia916: o.ritaglia916, haAudio: false, colore: info.colore, fps: info.fps,
          soloImmagini: 'repertorio', stock: true, idStock: `lib-${daLib}`, crediti: null });
        analisi.stock[chiave] = id;
        scaricati++;
        log(`stock: ${id} dalla libreria di Denis (nome non scritto: repo pubblico), ${info.w}×${info.h} ${info.durata.toFixed(1)} s`);
        continue;
      }
      if (!fonti.length) { log('stock: una richiesta non è un file della libreria di questo formato (nome non scritto: repo pubblico)'); continue; }
      // il primo video di almeno 4 s non già usato, prima i verticali, fonte per fonte
      let scelto = null;
      for (const fonte of fonti) {
        const candidati = (await FONTI_STOCK[fonte](q)).filter((c) => c.durata >= 4 && !usati.has(c.id));
        const c = candidati.find((x) => x.h > x.w) || candidati[0];
        if (c) { scelto = { ...c, fonte }; break; }
      }
      if (!scelto) { log(`stock "${q}": nessun video adatto`); continue; }
      const id = `stock${analisi.sorgenti.filter((s) => s.stock).length + 1}`;
      const dest = path.join(dir, `${id}.mp4`);
      const d = await fetchRiprova(scelto.link, {}, 3);
      if (!d.ok) throw new Error(`download HTTP ${d.status}`);
      fs.writeFileSync(dest, Buffer.from(await d.arrayBuffer()));
      const info = probe(dest);
      if (!info.durata) throw new Error('file non leggibile');
      usati.add(scelto.id);
      // orizzontale: ritagliato al centro in 9:16 al taglio, poi è un verticale come gli altri
      analisi.sorgenti.push({ id, file: `${id}.mp4`, originale: dest, tipo: 'video', dispositivo: 'stock', nomeDispositivo: scelto.fonte,
        durata: +info.durata.toFixed(2), orient: 'v', ritaglia916: info.w > info.h, haAudio: false, colore: info.colore, fps: info.fps,
        soloImmagini: 'repertorio', stock: true, idStock: scelto.id, crediti: `${scelto.autore || scelto.fonte} (${scelto.pagina || scelto.fonte})` });
      analisi.stock[chiave] = id;
      scaricati++;
      log(`stock "${q}": ${id} da ${scelto.fonte}, ${info.w}×${info.h} ${info.durata.toFixed(1)} s di ${scelto.autore || '—'}`);
    } catch (e) { log(`stock "${q}" non scaricato: ${e.message}`); }
  }
  return scaricati;
}

const ZOOM_PUNCH = 1.18; // come in src/comune.tsx
const TAGLI_INSIEME = 4;
const ANTICIPO_BROLL = 0.2;
const ANTICIPO_BEAT = 0.4;
async function tagliaSegmenti(piano, analisi, solo = null, conMusica = false) {
  const perFile = new Map(analisi.sorgenti.filter((s) => s.tipo === 'video').map((s) => [s.file, s]));
  const lavori = [];
  const film = sceltaFilm({ stile: stileSuMisura?.nome || stileCorrente, brief: BRIEF_PIENO || analisi.brief || '', testoStile: stileSuMisura?.testoAI || '' });
  FILM_LOOK = film && { intensita: film.intensita, forzata: Boolean(film.nome), lut: preparaLutFilm({ nome: film.nome, log,
    elenca: () => JSON.parse(rclone('lsjson', '-R', '--files-only', remote(DIR_LUT))),
    scarica: (p, file) => rclone('copyto', remote(DIR_LUT, p), file) }) };
  if (FILM_LOOK?.lut) FILM_LOOK.nomeLut = path.basename(FILM_LOOK.lut).replace(/^[0-9a-f]{12}-/, '');
  FILM_CLIP.clear();
  AVVISI_FILM.length = 0;
  // tutte le sorgenti del piano, anche quelle che taglia un'altra macchina: stesse decisioni e stesse note dappertutto
  for (const s of new Set(piano.clips.map((c) => perFile.get(c.file)).filter(Boolean))) filmDi(s);
  if (FILM_LOOK) log(`🎞️ film look: ${FILM_LOOK.lut ? `LUT ${path.basename(FILM_LOOK.lut)} al ${Math.round(FILM_LOOK.intensita * 100)}%` : 'senza LUT (colori del girato)'}, halation e grana`);
  // ✂️ J/L-cut (7/12, scripts/jl-cut.mjs): sui tagli tra clip parlate l'audio anticipa o prosegue nei silenzi; si calcola
  // qui, sui tempi della sorgente, uguale per ogni macchina del render a pezzi
  const fps = piano.fps || 30;
  const jl = pianoJL(piano.clips, (c) => perFile.get(c.file), fps);
  piano.clips.forEach((c, i) => {
    const s = perFile.get(c.file);
    if (!s) throw new Error(`sorgente sconosciuta ${c.file}`);
    const dur = c.end - c.start;
    const seg = `seg_${String(i).padStart(3, '0')}.mp4`;
    // punch-in delle clip verticali fatto qui (le orizzontali stanno "contenute": resta a Remotion)
    const zoom = c.punch && s.orient !== 'h' ? (typeof c.punch === 'number' ? c.punch : ZOOM_PUNCH) : 1; // numero: micro-salto del critico del gancio
    // rallentatore: dur è la durata sul video, della sorgente ne serve dur / lento
    const lento = c.lento > 1 ? c.lento : 1;
    // ✂️ stacco che anticipa (Denis, 1/12: tagli sul ritmo della voce): dal volto a un B-roll, il B-roll si vede 0,2 s prima
    // della sua frase, sopra la fine del volto (la voce resta dov'è). Il pezzo si taglia 0,2 s più lungo davanti
    const prima = piano.clips[i - 1];
    // con la musica il pezzo si taglia 0,4 s più lungo: lo stacco poi si mette sulla battuta (beat.mjs tagliABattuta)
    const davanti = conMusica ? ANTICIPO_BEAT : ANTICIPO_BROLL;
    const anticipo = c.broll && prima && !prima.broll && lento === 1 && c.start >= davanti + 0.05 ? davanti : 0;
    // J/L: audio in più davanti (J) e dietro (L) nel pezzo; mai insieme all'anticipo (quello è dei B-roll)
    const { testa: testaJL, coda } = maniglie(jl[i], fps);
    const testa = anticipo || testaJL;
    const start = c.start - testa;
    // render a pezzi: le clip degli altri tratti prendono solo i dati del taglio, senza tagliare
    const mia = !solo || solo.has(i);
    // la curva del look si misura adesso, in ordine: due pezzi della stessa ripresa non si pestano i piedi
    const args = !mia ? null : comandiTaglio(s, start, dur / lento + testa + coda, path.join(MEDIA, seg), !c.audio && !c.muto && s.haAudio, false, zoom, lento, piano.fps || 30, c.rampa || null);
    lavori.push(async () => {
      if (args) await eseguiUno('ffmpeg', args);
      Object.assign(c, { file: seg, start: testa, end: +(testa + dur).toFixed(3), sorgente: s.id, daSorgente: start + testa, ...(s.driveId ? { driveId: s.driveId } : {}), ...(anticipo ? { anticipo } : {}), ...(jl[i] ? { jl: jl[i] } : {}) });
      if (zoom > 1) c.punch = false;
      if (lento > 1) c.rallentata = lento; // per il progetto DaVinci
      delete c.lento; // il pezzo è già al rallentatore
    });
    // inserto video: il suo pezzo, senza look creativo (le schermate restano fedeli); con l'audio solo
    // per le clip "audio …"/"guarda …" (prima era sempre muto: le "audio …" di Blackden non si sentivano)
    if (c.inserto?.tipo === 'video') {
      const si = perFile.get(c.inserto.file);
      if (!si) { lavori.push(async () => { delete c.inserto; }); return; }
      const ins = `ins_${String(i).padStart(3, '0')}.mp4`;
      const d = c.inserto.end - c.inserto.start;
      const iStart = c.inserto.start;
      const argsI = !mia ? null : comandiTaglio(si, iStart, d, path.join(MEDIA, ins), Boolean(c.inserto.audio && si.haAudio), true, 1, 1, piano.fps || 30);
      lavori.push(async () => {
        if (argsI) await eseguiUno('ffmpeg', argsI);
        // sorgente e punto d'ingresso originali: servono al progetto per DaVinci
        // orient: il verticale (9:16) arriva a Remotion con il suo rapporto (il pezzo è 1080×1920, senza bande pre-cotte): blackden-tahrima-v1 in 16:9 lo mostra come card
        Object.assign(c.inserto, { file: ins, start: 0, end: +d.toFixed(3), sorgente: si.id, daSorgente: iStart, orient: c.inserto.orient || (si.orient === 'h' ? 'h' : 'v') });
      });
    }
  });
  if (AVVISI_FILM.length) piano.note = [...AVVISI_FILM.map((a) => `⚠️ ${a}`), piano.note].filter(Boolean).join(' · ');
  const nJL = jl.filter((x) => x?.inizio).length;
  const concorrenza = calcolaConcorrenzaFfmpeg(analisi.sorgenti, { defaultLavoratori: TAGLI_INSIEME });
  log(`taglio di ${solo ? `${solo.size} clip su ${piano.clips.length}` : `${lavori.length} pezzi`}, ${Math.min(concorrenza, lavori.length)} alla volta${concorrenza < TAGLI_INSIEME ? ' (ridotto per file pesanti/RAM)' : ''}${nJL ? `, ${nJL} J/L-cut` : ''}`);
  await pool(lavori, concorrenza);
}

// icona (logo di un'app o di una marca): PNG con trasparenza, oppure quadrata e piccola. Le icone
// entrano con bagliore quando Denis le nomina, non come scheda (CapCut, 27/10: "quando carico
// icone vanno messe sempre", con un glow e un effetto in entrata). Screenshot e foto restano inserti
function eIcona(file) {
  // chiamata "icona …" o "logo …" (anche icon/logo in inglese): è un'icona, comunque sia fatta
  if (/(^|[\s_-])(icona|icone|icon|logo)([\s_.-]|$)/i.test(path.basename(file))) return true;
  try {
    const j = JSON.parse(run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,pix_fmt', '-of', 'json', file]));
    const { width: w, height: h, pix_fmt: pix = '' } = j.streams?.[0] || {};
    const alfa = /^(rgba|bgra|argb|abgr|ya8|ya16|rgba64|yuva)/.test(pix);
    const quadrata = w && h && w / h > 0.85 && w / h < 1.18;
    // Solo PNG: un JPG non ha trasparenza, e le foto prodotto quadrate su fondo bianco non sono icone
    // (Ajazz AJ159 V2, 10/11: tre foto del mouse messe come icone "a metà video")
    if (!/\.png$/i.test(file)) return false;
    return (alfa && quadrata) || (quadrata && Math.max(w, h) <= 1300);
  } catch { return false; }
}

// immagini della cartella (screenshot, foto del prodotto): usabili come inserto. Si convertono in
// JPG in public/media e si fa un foglio provino con il nome di ognuna, da far vedere all'AI.
// Le icone restano PNG trasparenti (img_<id>.png, 512 px)
// 28/12: un'orizzontale tiene fino a 2000 px d'altezza (prima 1600 di larghezza = 1067): sotto, a tutto schermo andrebbe ingrandita
const SCALA_FOTO = "scale='min(iw,min(3600,max(1600,2000*iw/ih)))':-2";
function preparaImmagini(foto) {
  const out = [];
  const dir = path.join(WORK, 'fogli', '_immagini');
  fs.mkdirSync(dir, { recursive: true });
  const etichetta = (t) => (FONT ? `,drawtext=fontfile='${FONT.replace(/:/g, '\\:')}':text='${t.replace(/[':\\]/g, ' ')}':x=6:y=6:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=4` : '');
  for (const f of foto) {
    const id = path.parse(f).name;
    // "copertina …": la copertina del post a cui si risponde (stile reazione), all'apertura
    const copertina = /^copertina\b/i.test(id);
    const icona = !copertina && eIcona(path.join(SCARICO, f));
    const file = `img_${id.replace(/[^\w-]+/g, '_')}.${icona ? 'png' : 'jpg'}`;
    try {
      if (icona) run('ffmpeg', ['-y', '-v', 'error', '-i', path.join(SCARICO, f), '-frames:v', '1', '-vf', 'scale=512:512:force_original_aspect_ratio=decrease', path.join(MEDIA, file)]);
      else run('ffmpeg', ['-y', '-v', 'error', '-i', path.join(SCARICO, f), '-frames:v', '1', '-vf', SCALA_FOTO, ...JPG_PIENO, '-q:v', '3', path.join(MEDIA, file)]);
      const info = probe(path.join(MEDIA, file));
      run('ffmpeg', ['-y', '-v', 'error', '-i', path.join(MEDIA, file), '-vf', `scale=240:426:force_original_aspect_ratio=decrease,pad=240:426:(ow-iw)/2:(oh-ih)/2:black${etichetta(icona ? `ICONA ${id}` : id)}`, ...JPG_PIENO, '-q:v', '4', path.join(dir, `${String(out.length).padStart(3, '0')}.jpg`)]);
      out.push({ id, file, originale: path.basename(f), orient: info.w > info.h ? 'h' : 'v', ...(info.w > 0 && info.h > 0 ? { ar: +(info.w / info.h).toFixed(3) } : {}), ...(icona ? { icona: true } : {}), ...(copertina ? { copertina: true } : {}) });
      if (icona) log(`${id}: icona (entra con bagliore quando la nomino)`);
    } catch (e) { log(`immagine ${f} non leggibile (HEIC?): saltata`, e.message.split('\n')[0]); }
  }
  if (!out.length) return { immagini: out, foglio: null };
  const foglio = path.join(WORK, 'fogli', 'immagini.jpg');
  run('ffmpeg', ['-y', '-v', 'error', '-i', path.join(dir, '%03d.jpg'), '-vf', `tile=${Math.min(4, out.length)}x${Math.ceil(out.length / 4)}`, '-frames:v', '1', ...JPG_PIENO, '-q:v', '4', foglio]);
  return { immagini: out, foglio: path.relative(ROOT, foglio).replace(/\\/g, '/') };
}

// libreria di Denis su Drive (DIR_ASSETS): elenco dei file di una sottocartella, una volta per giro.
// Se Drive non risponde si va avanti senza (loghi e font restano quelli della cartella e dello stile)
const elenchiLibreria = new Map();
function elencoLibreria(sotto) {
  if (!elenchiLibreria.has(sotto)) {
    let files = [];
    try { files = JSON.parse(rclone('lsjson', '-R', '--files-only', remote(DIR_ASSETS, sotto))).map((x) => x.Path); }
    catch (e) { log(`libreria ${sotto}: non disponibile (${String(e.message).split('\n')[0]})`); }
    elenchiLibreria.set(sotto, files);
  }
  return elenchiLibreria.get(sotto);
}

// loghi automatici (03/11): le marche e le app che Denis nomina e che stanno in Assets/Loghi entrano
// come icone (bagliore sulla parola), senza metterle nella cartella del video. REGISTA_LOGHI=0 li spegne
function loghiDallaLibreria(analisi) {
  if (process.env.REGISTA_LOGHI === '0') return;
  const testo = (analisi.frasi || []).map((f) => f.testo || '').join(' ');
  if (!testo.trim()) return;
  const gia = new Set((analisi.immagini || []).filter((im) => im.icona).flatMap((im) => nomiLogo(im.id)));
  const detti = loghiDetti(elencoLibreria('Loghi'), testo).filter((l) => !gia.has(l.nome));
  const dir = path.join(WORK, 'loghi');
  fs.mkdirSync(dir, { recursive: true });
  for (const l of detti) {
    const locale = path.join(dir, path.basename(l.file));
    // SVG (es. simple-icons, monocromi neri): resta SVG, lo disegna il browser del render sopra l'alone bianco
    const svg = /\.svg$/i.test(l.file);
    const file = `img_logo_${l.nome.replace(/[^\w]+/g, '_')}.${svg ? 'svg' : 'png'}`;
    try {
      rclone('copyto', remote(DIR_ASSETS, 'Loghi', l.file), locale);
      if (svg) fs.copyFileSync(locale, path.join(MEDIA, file));
      else run('ffmpeg', ['-y', '-v', 'error', '-i', locale, '-frames:v', '1', '-vf', 'scale=512:512:force_original_aspect_ratio=decrease', path.join(MEDIA, file)]);
      analisi.immagini = [...(analisi.immagini || []), { id: l.nome, file, originale: `Assets/Loghi/${l.file}`, orient: 'v', icona: true, libreria: true }];
      log(`logo dalla libreria: ${l.nome} (${l.file})`);
    } catch (e) { log(`logo ${l.file} non scaricato`, String(e.message).split('\n')[0]); }
  }
}

// MediaPipe (segmentazione della persona) in un ambiente a parte: il Python di sistema del runner
// non accetta pip install. Si prepara una volta sola per giro.
let mediapipePronto = null;
function preparaMediaPipe() {
  mediapipePronto ??= (async () => {
    const modello = path.join(WORK, 'selfie_multiclass.tflite');
    let py = process.env.REGISTA_PYTHON || 'python3';
    try { run(py, ['-c', 'import mediapipe'], { stdio: 'ignore' }); } catch {
      const venv = path.join(WORK, 'venv-ritaglio');
      run('python3', ['-m', 'venv', venv]);
      py = path.join(venv, 'bin', 'python');
      run(py, ['-m', 'pip', 'install', '--quiet', 'mediapipe', 'onnxruntime']);
    }
    // nell'immagine dei giri (17/12) il modello è già sul disco: niente scarico
    const pronto = process.env.REGISTA_SELFIE_MODELLO;
    if (!fs.existsSync(modello) && pronto && fs.existsSync(pronto)) fs.copyFileSync(pronto, modello);
    if (!fs.existsSync(modello)) {
      const r = await fetchRiprova('https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite', {}, 3);
      if (!r.ok) throw new Error(`modello di segmentazione: ${r.status}`);
      fs.writeFileSync(modello, Buffer.from(await r.arrayBuffer()));
    }
    return { py, modello };
  })();
  return mediapipePronto;
}

// Bordo fine dello scontorno (22/12, --bordo di ritaglio.py): Robust Video Matting, 15 MB dalla release ufficiale, sempre quel file
// (sha256). Se non arriva si ritaglia con la sola MediaPipe, come prima: mai un errore.
const RVM_URL = 'https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx';
const RVM_SHA256 = '88d4531297118f595bf2fd60f6f566aec2e559393802d1f436c380f0cbbd2828';
async function modelloBordo() {
  const file = path.join(WORK, 'rvm_mobilenetv3.onnx');
  if (fs.existsSync(file)) return file;
  try {
    const r = await fetchRiprova(RVM_URL, {}, 3);
    if (!r.ok) throw new Error(String(r.status));
    const dati = Buffer.from(await r.arrayBuffer());
    if (crypto.createHash('sha256').update(dati).digest('hex') !== RVM_SHA256) throw new Error('file diverso da quello atteso');
    fs.writeFileSync(file, dati);
    return file;
  } catch (e) { log(`bordo fine dello scontorno non disponibile (${String(e.message).split('\n')[0]}): solo MediaPipe`); return null; }
}

// "Soggetto in risalto" (stili su misura): sui pezzi già colorati la persona resta luminosa e nitida,
// lo sfondo scende al buio e vira al petrolio, sfocato solo con "Sfondo sfocato: sì"
// (scripts/look/risalto.py). I pezzi senza una
// persona chiara (dettagli di prodotto) restano come sono; se qualcosa non va, video senza risalto.
// 🎙 voce «da podcast» (stili su misura con «Voce: podcast», 16/11): la traccia della voce di ogni pezzo
// (media/*.voce.wav, quella che Remotion mette sotto le clip) passa da CATENA_PODCAST prima del render.
// Una volta sola per file (segno «.podcast» accanto): le macchine dei pezzi la rifanno uguale sulla loro copia.
// 🎙️ «Voce: pulita» (27/11, nel brief o nello stile): prima rumore e rimbombo via (scripts/voce-pulita.mjs), poi l'eventuale podcast
// 🌫️ Fondo della stanza (3/12): i silenzi veri della voce principale, in loop sotto tutto il montaggio (src/comune.tsx,
// Ambiente: metà volume mentre si parla, rampe di 0,3 s). Riempie i buchi di due fotogrammi a ogni taglio. Mai più forte di
// com'era nella stanza (al massimo −34 LUFS). Non con la voce pulita (di base dall'11/12)/podcast (il rumore tolto tornerebbe) né con l'audio pronto.
export const LIVELLO_STANZA = -34;
function preparaAmbiente(piano) {
  if (['pulita', 'podcast', 'broadcast'].includes(piano.grafica?.voce) || vocePulitaAttiva(BRIEF_PIENO, piano.grafica?.voce) || chiedeVoceBroadcast(BRIEF_PIENO) || /(audio|voce)\s+(già\s+)?pront|già montato da me/i.test(BRIEF_PIENO)) return;
  const conta = new Map();
  for (const c of piano.clips) if (c.audio?.file) conta.set(c.audio.file, (conta.get(c.audio.file) || 0) + 1);
  const file = [...conta].sort((a, b) => b[1] - a[1])[0]?.[0];
  const s = file && (analisiCorrente?.sorgenti || []).find((x) => x.voce === file);
  if (!s || !fs.existsSync(path.join(MEDIA, file))) return;
  const pezzi = silenziStanza((analisiCorrente.frasi || []).filter((f) => f.principale === s.id));
  if (pezzi.reduce((t, [a, b]) => t + b - a, 0) < 0.6) { log('fondo della stanza: silenzi troppo corti, niente'); return; }
  const grezzo = path.join(WORK, 'ambiente.wav'), giro = path.join(WORK, 'ambiente-giro.wav');
  try {
    const fc = pezzi.map(([a, b], i) => `[0:a]atrim=${a}:${b},asetpts=N/SR/TB,afade=t=in:d=0.03,afade=t=out:st=${(b - a - 0.03).toFixed(3)}:d=0.03[p${i}]`).join(';')
      + `;${pezzi.map((_, i) => `[p${i}]`).join('')}concat=n=${pezzi.length}:v=0:a=1[o]`;
    run('ffmpeg', ['-y', '-v', 'error', '-i', path.join(MEDIA, file), '-filter_complex', fc, '-map', '[o]', '-ac', '1', '-ar', '48000', grezzo]);
    run('ffmpeg', ['-y', '-v', 'error', '-stream_loop', '20', '-i', grezzo, '-t', '10', '-ac', '1', '-ar', '48000', giro]);
    const misura = volumeFinale(giro);
    if (!misura || !(misura.lufs > -70)) { log('fondo della stanza: silenzio digitale, niente'); return; }
    const gain = Math.min(0, LIVELLO_STANZA - misura.lufs);
    run('ffmpeg', ['-y', '-v', 'error', '-i', giro, '-af', `volume=${gain.toFixed(1)}dB`, '-ac', '2', '-ar', '48000', '-c:a', 'aac', '-b:a', '128k', path.join(MEDIA, 'ambiente.m4a')]);
    piano.ambiente = { file: 'media/ambiente.m4a' };
    log(`fondo della stanza: ${pezzi.length} silenzi, ${Math.min(misura.lufs + gain, misura.lufs).toFixed(0)} LUFS`);
  } catch (e) { log('fondo della stanza non preparato', String(e.message).split('\n')[0]); }
}

// cosa si fa alla voce in questo montaggio; null = resta com'è
function sceltaVoce(piano) {
  const broadcast = piano.grafica?.voce === 'broadcast' || chiedeVoceBroadcast(BRIEF_PIENO);
  // 11/12: pulita di base (scripts/voce-pulita.mjs vocePulitaAttiva), salvo «Voce: originale» nel brief o nello stile
  const pulita = broadcast || piano.grafica?.voce === 'pulita' || vocePulitaAttiva(BRIEF_PIENO, piano.grafica?.voce);
  if (piano.grafica?.voce !== 'podcast' && !pulita) return null;
  // video già montato da Denis con l'audio finito («audio pronto», «già montato da me» nel brief, 19/11): la voce non si tocca
  if (/(audio|voce)\s+(già\s+)?pront|già montato da me/i.test(BRIEF_PIENO)) { log('voce già pronta (brief): la voce non si tocca'); return null; }
  return { broadcast, pulita, file: [...new Set(piano.clips.map((c) => c.audio?.file).filter(Boolean))] };
}
// 🎙️ 22/12: con il render su più macchine la voce la pulisce solo la prima, prima del «via», e la lascia nella cache del giro
async function voceDelGiroPrima(piano, nome) {
  const v = SOLO_SOTTOTITOLI ? null : sceltaVoce(piano);
  if (!v?.pulita) return;
  try {
    for (const f of v.file) await pulisciVoceAsync(path.join(MEDIA, f), { run, log, dir: WORK, broadcast: v.broadcast, clips: piano.clips });
    for (const n of impaccaVoci({ file: v.file, media: MEDIA, dir: WORK, giro: GIRO_PEZZI, clips: piano.clips, broadcast: v.broadcast, run })) rclone('copyto', path.join(WORK, n), remote(SRC_DIR, nome, CACHE, n));
  } catch (e) { log('voce pulita non salvata per le altre macchine', String(e.message).split('\n')[0]); }
}
async function voceStile(piano) {
  const v = sceltaVoce(piano);
  if (!v) return;
  const { broadcast, pulita } = v;
  for (const f of v.file) {
    if (pulita && !voceDelGiro(path.join(MEDIA, f), { cartella: path.join(WORK, 'cache'), giro: GIRO_PEZZI, clips: piano.clips, broadcast, run, log })) await pulisciVoceAsync(path.join(MEDIA, f), { run, log, dir: WORK, broadcast, clips: piano.clips });
    if (piano.grafica?.voce !== 'podcast') continue;
    const p = path.join(MEDIA, f), segno = `${p}.podcast`;
    if (!fs.existsSync(p) || fs.existsSync(segno)) continue;
    const tmp = p.replace(/\.wav$/i, '') + '.podcast-tmp.wav';
    try {
      run('ffmpeg', ['-y', '-v', 'error', '-i', p, '-af', CATENA_PODCAST, '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', tmp]);
      fs.renameSync(tmp, p);
      fs.writeFileSync(segno, '');
      log(`voce da podcast: ${f}`);
    } catch (e) { fs.rmSync(tmp, { force: true }); log(`voce da podcast non riuscita su ${f}: ${String(e.message).split('\n')[0]}`); }
  }
}
// ✂️ taglio fine e voce in una traccia sola (31/12): li accende lo stile (`parlato.fine` in style.json, eterno-v1). Gli altri stili non passano di qui
async function parlatoFine(piano, analisi) {
  if (SOLO_SOTTOTITOLI || piano.taglioFine || stileCorrente !== 'ParametricReel' || !stileParametrico || /(audio|voce)\s+(già\s+)?pront|già montato da me/i.test(BRIEF_PIENO)) return;
  const { caricaStileProduzione } = await import(MOD_ADATTA), P = caricaStileProduzione(stileParametrico).style.parlato;
  if (!P?.fine) return;
  try {
    const [{ taglioControllato }, { leggiVoce }] = await Promise.all([import(MOD_QA_AUDIO), import('./taglio-fine.mjs')]), voci = {};
    for (const f of new Set(piano.clips.map((c) => c.audio?.file).filter(Boolean))) {
      const s = analisi.sorgenti.find((x) => x.voce === f && x.parole?.length);
      if (s && fs.existsSync(path.join(MEDIA, f))) voci[f] = { pcm: leggiVoce(path.join(MEDIA, f)), parole: s.parole };
    }
    const prima = piano.clips.length, r = taglioControllato(piano, voci, { pausaMax: P.pausaMax });
    Object.assign(piano, r.piano, { taglioFine: { ...r.registro, aperti: r.aperti.map(({ s, sopra, muro }) => ({ s, sopra, muro })), riparazioni: r.riparazioni } });
    log(`taglio fine: ${prima} → ${piano.clips.length} clip, ${r.registro.tolte.length} esitazioni e ripetizioni tolte, ${r.registro.lasciate} nel dubbio lasciate, ${r.registro.pause} pause strette, ${r.riparazioni.length} bordi allargati`);
  } catch (e) { log('taglio fine saltato, restano i tagli di prima:', e.name); }
}
// la voce cucita: un file lungo quanto il video, uguale su ogni macchina; se non riesce la suona Remotion come sempre
let voceCucita = null;
async function cuciParlato(piano) {
  if (!piano.taglioFine) return;
  try {
    const [{ cuciControllata }, v] = await Promise.all([import(MOD_QA_AUDIO), import('./voce-montata.mjs')]);
    const manca = piano.clips.some((c) => c.audio && !c.muto && !fs.existsSync(path.join(MEDIA, c.audio.file)));
    if (manca) return;
    const r = cuciControllata(piano.clips, (f) => path.join(MEDIA, f), { fps: piano.fps || 30 }), grezza = path.join(WORK, 'voce_cucita.wav');
    v.scriviWav(grezza, r.pcm);
    v.masterVoce(grezza, path.join(MEDIA, v.VOCE_MONTATA), { compressa: !sceltaVoce(piano)?.broadcast });
    voceCucita = r;
    log(`voce cucita: ${r.giunti.length} giunti, ${r.riparazioni.length} sfumature allungate, ${r.clic.length} clic rimasti`);
  } catch (e) { voceCucita = null; log('voce cucita non riuscita, la suona Remotion clip per clip:', e.name); }
}
// 🩺 I controlli sul video finito, tutti su questa macchina (31/12): qa-audio-report.json, qa-video-report.json e telemetria-montaggio.json per Den.
// Numeri e secondi, mai parole. Senza taglio fine (blackden-v1) i bordi dei tagli non sono misurati e non compaiono. Un errore qui non ferma la consegna
const RAPPORTI_QA = ['qa-audio-report.json', 'qa-video-report.json', 'telemetria-montaggio.json'];
export async function controlloFinale(piano, video, props) {
  const fps = piano.fps || 30, scrivi = (nome, r) => fs.writeFileSync(path.join(WORK, nome), JSON.stringify(r, null, 1)), video_id = await idVideo(), t = piano.taglioFine, esiti = {};
  for (const f of RAPPORTI_QA) fs.rmSync(path.join(WORK, f), { force: true });
  try {
    const { rapportoAudio, rigaAudio, codaDi, SOGLIE_AUDIO } = await import(MOD_QA_AUDIO), { cuciVoce } = await import('./voce-montata.mjs');
    const dove = (f) => { const p = path.join(MEDIA, f); return fs.existsSync(p) ? p : null; }, clips = piano.clips, intera = clips.some((c) => c.audio && !c.muto) && clips.every((c) => !c.audio || c.muto || dove(c.audio.file));
    const r = rapportoAudio({ video_id, clips, fps, pcm: voceCucita?.pcm ?? (intera ? cuciVoce(clips, dove, { fps }) : null), clicRimasti: voceCucita?.clic ?? null, aperti: t?.aperti ?? null, tolte: t?.tolte,
      riparazioni: [...(t?.riparazioni || []), ...(voceCucita?.riparazioni || [])], mix: video, coda: codaDi(video) }, t ? SOGLIE_AUDIO : { ...SOGLIE_AUDIO, pausaMax: null });
    scrivi('qa-audio-report.json', r); log(rigaAudio(r)); esiti.audio = r;
  } catch (e) { log('QA audio saltata:', e.name); }
  try {
    const { rapportoVideo, rigaVideo, riquadriSchede, fermiDichiarati } = await import('./qa-video.mjs'), { altezzaCard } = await import(MOD_ADATTA), { boxCard, dimensioni } = await import(MOD_FORMATO), { width: w, height: h } = dimensioni(props.formato);
    const r = rapportoVideo({ file: video, video_id, atteso: { w, h, fps, durata: props.durationSec }, fermi: fermiDichiarati(props), dir: path.join(WORK, 'qa-fotogrammi'),
      schede: props.formato === '9:16' ? riquadriSchede(props, boxCard(props.style, '9:16').width, (c, l) => altezzaCard(c, l, props.style)) : [] });
    scrivi('qa-video-report.json', r); log(rigaVideo(r)); esiti.video = r;
  } catch (e) { log('QA video saltata:', e.name); }
  try { const { telemetriaMontaggio } = await import('./qa-video.mjs'); scrivi('telemetria-montaggio.json', telemetriaMontaggio({ video_id, stile: stileParametrico, fps, clips: piano.clips, props, ...esiti })); } catch (e) { log('telemetria del montaggio saltata:', e.name); }
  const male = Object.values(esiti).flatMap((r) => r.controlli).filter((c) => c.esito === 'FAIL');
  if (male.length) piano.note = [`🩺 Da rivedere prima di pubblicare: ${male.map((c) => c.nome.replace(/_/g, ' ')).join(', ')}`, piano.note].filter(Boolean).join(' · ');
  return { audio: esiti.audio?.esito ?? null, video: esiti.video?.esito ?? null };
}
const idVideo = async () => videoId(await produzioneDelGiro(process.env), VARIANTE ? `gancio-${VARIANTE.n}` : 'principale');
async function risaltoPersona(piano, solo = null) {
  if (!piano.grafica?.risalto) return;
  try {
    const { py, modello } = await preparaMediaPipe();
    let n = 0;
    for (const [i, c] of piano.clips.entries()) {
      if (c.orient === 'h' || (solo && !solo.has(i))) continue;
      const src = path.join(MEDIA, c.file), out = path.join(MEDIA, `ris_${c.file}`);
      // «naturale» (documentario verticale, 16/11): persona calda, sfondo solo un po' più scuro, niente petrolio
      const preset = piano.grafica.risalto === 'naturale' ? [`naturale:${piano.grafica.risaltoLuce || 0.8}`] : [];
      const esito = run(py, [path.join(ROOT, 'scripts', 'look', 'risalto.py'), src, out, modello, ...(piano.grafica.sfoca ? ['sfoca'] : []), ...preset], { stdio: ['ignore', 'pipe', 'inherit'] });
      if (/^risalto/m.test(esito) && fs.existsSync(out)) { fs.renameSync(out, src); n++; }
    }
    log(`soggetto in risalto: ${n} pezzi su ${piano.clips.length}`);
  } catch (e) {
    log('soggetto in risalto non riuscito: pezzi senza', e.message.split('\n')[0]);
  }
}

// la persona ritagliata nei momenti delle scritte grandi (stili su misura con "Scritte dietro di me"):
// MediaPipe in scripts/ritaglio.py; se qualcosa non va le scritte restano davanti, il video esce lo stesso
const RITAGLI_INSIEME = Math.max(1, Math.min(3, os.availableParallelism() - 1));
// 🙂 dove sta il viso nei pezzi con una scheda sopra (30/11, Denis: «schede e inserti lontani dal viso»): YuNet ogni 0,5 s
// (scripts/viso-zone.mjs, lo stesso di Ultron) sui pezzi già tagliati; in piano.viso [t, x, y, s] sulla linea del tempo finale.
// Le schede vanno nel posto libero più grande intorno alla testa (src/viso.ts). Kal no: lì la scheda copre tutto col tappetino.
// Se non riesce, le schede restano dove stavano.
// 🔠 Sottotitoli a 3 livelli (gerarchia-3, 16/12): stile con `subtitles.displayMode: "gerarchia-3"` nel 9:16.
// Prima del ritaglio: viso (dove sta la persona), luce dei B-roll (parola gigante nella zona più scura) e, se c'è una
// chiave Gemini, la classificazione delle parole per blocco (se no o se sbaglia: quella deterministica di stili/gerarchia.ts).
const MOD_QA_AUDIO = './qa-audio.mjs', MOD_ADATTA = './stili/adatta-regia.mjs', MOD_GERARCHIA = '../stili/gerarchia.ts', MOD_INSERTI = './stili/inserti-reel.mjs', MOD_FOTO = '../editoriale/immagini.mjs', MOD_QA_FIX = './stili/qa-correzioni.mjs', MOD_CONSEGNA = './consegna.mjs';
const visoGiaMisurato = new WeakSet();
let gerarchiaCache = { slug: undefined, attiva: false };
async function gerarchiaAttiva() {
  if (stileCorrente !== 'ParametricReel' || !stileParametrico || formatoGiro() !== '9:16') return false;
  if (gerarchiaCache.slug !== stileParametrico) {
    let attiva = false;
    try { const { caricaStileProduzione, eStileGerarchia } = await import(MOD_ADATTA); attiva = eStileGerarchia(caricaStileProduzione(stileParametrico).style); } catch { /* stile non leggibile: niente gerarchia */ }
    gerarchiaCache = { slug: stileParametrico, attiva };
  }
  return gerarchiaCache.attiva;
}
// 🎙️ blackden-tahrima-v1 (17/12, solo 9:16): beat visivi per frase (stili/tahrima.ts). Stesse fasi della gerarchia (viso, classificazione AI,
// ritaglio della persona solo dove serve) e un JSON ispezionabile (work/tahrima.json) con il beat di ogni blocco e i ripieghi dichiarati.
const MOD_TAHRIMA = '../stili/tahrima.ts';
let tahrimaCache = { slug: undefined, attiva: false };
async function tahrimaAttiva() {
  if (stileCorrente !== 'ParametricReel' || !stileParametrico || !['9:16', '16:9'].includes(formatoGiro())) return false; // 4:3 no: niente tahrima
  if (tahrimaCache.slug !== stileParametrico) {
    let attiva = false;
    try { const { caricaStileProduzione, eStileTahrima } = await import(MOD_ADATTA); attiva = eStileTahrima(caricaStileProduzione(stileParametrico).style); } catch { /* stile non leggibile: niente tahrima */ }
    tahrimaCache = { slug: stileParametrico, attiva };
  }
  return tahrimaCache.attiva;
}
async function contestoDellaTahrima(piano, opz = {}) {
  const { contestoTahrima, caricaStileProduzione } = await import(MOD_ADATTA);
  return contestoTahrima(piano, caricaStileProduzione(stileParametrico).style, { formato: formatoGiro(), ...opz });
}
// tutte le finestre in cui serve la persona (collage e split_scene) e solo quelle dello split, che vogliono il contorno oro dentro il ritaglio
async function finestreDellaTahrima(piano) {
  const { finestrePersonaTipi, CONTORNO_PX } = await import(MOD_TAHRIMA);
  const { words, ctx } = await contestoDellaTahrima(piano);
  const f = words.length ? finestrePersonaTipi(words, ctx) : { tutte: [], split: [] };
  return { ...f, contorno: `${ctx.accento}:${CONTORNO_PX}` };
}
// split_scene (17/12): se la regia non ha messo 2 B-roll diversi nel montaggio, due brevi clip si tagliano dal pool B-roll della cartella
// (sorgenti già scaricate in «prepara»), con la stessa pipeline colore dei pezzi normali; stanno in piano.tahrimaBroll, fuori dalla linea del tempo
// i pezzi «master» (crf 12, GOP lungo) sono pensati per il montaggio finale; un fondo che si vede 2 secondi dietro la persona si codifica leggero:
// crf 23, veryfast, un fotogramma chiave al secondo (Remotion estrae un fotogramma per volta: con un GOP lungo ogni estrazione decodifica da lontano).
// Stesso filtro, stessi colori, stessa risoluzione 1080×1920.
export function alleggeriscoTaglio(args) {
  const a = [...args];
  const metti = (nome, valore) => { const i = a.indexOf(nome); if (i >= 0) a[i + 1] = valore; return i >= 0; };
  metti('-crf', '23');
  metti('-preset', 'veryfast');
  const i = a.indexOf('-pix_fmt');
  if (i >= 0) a.splice(i + 2, 0, '-g', '25', '-keyint_min', '25', '-bf', '2');
  return a;
}
async function preparaBrollTahrima(piano, analisi) {
  if (!analisi?.sorgenti?.length) return;
  const { costruisciTahrima } = await import(MOD_TAHRIMA);
  const { words, ctx } = await contestoDellaTahrima(piano);
  if (!words.length || ctx.broll.length >= 2) return;
  const finti = [{ file: 'x1', start: 0, end: 3 }, { file: 'x2', start: 0, end: 3 }];
  const nSplit = costruisciTahrima(words, { ...ctx, mascheraTra: () => true, broll: finti }).blocchi.filter((b) => b.beat === 'split_scene').length;
  if (!nSplit) return;
  const { scegliPoolBroll, dueFinestreDaUnaSorgente } = await import('./tahrima-broll.mjs');
  let scelti = scegliPoolBroll(analisi.sorgenti, { max: Math.max(2, Math.min(3, nSplit + 1)), esiste: (f) => fs.existsSync(String(f)) });
  // una sola sorgente B-roll: due finestre diverse della stessa sorgente, una per lato dello split (si ripiega sul collage solo con 0 B-roll)
  if (scelti.length === 1) {
    const due = dueFinestreDaUnaSorgente(analisi.sorgenti.find((x) => x.id === scelti[0].id), scelti[0]);
    if (due) { scelti = due; log('tahrima: 1 sola sorgente B-roll: due finestre diverse della stessa per i due lati dello split'); }
  }
  if (scelti.length < 2) { log(`tahrima: nel pool B-roll della cartella ci sono ${scelti.length} sorgenti utili: lo split ripiega sul collage`); return; }
  const perId = new Map(analisi.sorgenti.map((s) => [s.id, s]));
  const fatti = [];
  await pool(scelti.map((p, k) => async () => {
    const file = `tah_br_${k}.mp4`;
    try {
      await eseguiUno('ffmpeg', alleggeriscoTaglio(comandiTaglio(perId.get(p.id), p.da, p.dur, path.join(MEDIA, file), false, false, 1, 1, piano.fps || 30)));
      fatti[k] = { file, start: 0, end: p.dur, sorgente: p.id, daSorgente: p.da };
    } catch (e) { log(`tahrima: B-roll ${k} per lo split non tagliato`, String(e.message).split('\n')[0]); }
  }), 2);
  piano.tahrimaBroll = fatti.filter(Boolean);
  log(`tahrima: ${piano.tahrimaBroll.length} B-roll tagliati dal pool della cartella per ${nSplit} blocchi split (${scelti[0].dur} s ciascuno)`);
}
async function preparaTahrima(piano, solo = null, analisi = null) {
  await misuraViso(piano, solo);
  visoGiaMisurato.add(piano);
  try { await preparaBrollTahrima(piano, analisi); } catch (e) { log('tahrima: B-roll per lo split non preparati', String(e.message).split('\n')[0]); }
  // luce di ogni clip (griglia 12×20, media di 3 fotogrammi, la stessa della gerarchia): il talking_head passa a testo scuro dove il fondo è chiaro (felpa bianca)
  let nl = 0;
  const orizzontale = formatoGiro() === '16:9';
  for (const [i, c] of piano.clips.entries()) {
    // una luce misurata nell'altro formato (griglia 12×20 del 9:16) non vale per il 16:9: si rifà
    if ((c.luceFusione && (c.luceFusioneOrizz === true) === orizzontale) || (solo && !solo.has(i))) continue;
    try { c.luceFusione = luceFine(path.join(MEDIA, c.file), c.start, c.end, { orizzontale }); c.luceFusioneOrizz = orizzontale; nl++; } catch { /* senza luce: testo bianco, come prima */ }
  }
  if (nl) log(`tahrima: luce misurata su ${nl} clip${orizzontale ? ' (griglia 16:9)' : ''}`);
  try { await classificaGerarchiaAI(piano); } catch (e) { log('tahrima: classificazione AI non riuscita, uso quella fissa', String(e.message).split('\n')[0]); }
}
async function tahrimaJsonDopoRitagli(piano) {
  try {
    const { costruisciTahrima } = await import(MOD_TAHRIMA);
    const { words, ctx } = await contestoDellaTahrima(piano);
    const { blocchi, report } = costruisciTahrima(words, ctx);
    const { riassuntoTahrima } = await import(MOD_TAHRIMA);
    fs.writeFileSync(path.join(WORK, 'tahrima.json'), JSON.stringify(riassuntoTahrima(blocchi, report, { stile: stileParametrico, accento: ctx.accento, rosso: ctx.rosso }), null, 1));
    const conteggio = {};
    for (const b of blocchi) conteggio[b.beat] = (conteggio[b.beat] || 0) + 1;
    log(`tahrima: ${blocchi.length} blocchi (${Object.entries(conteggio).map(([k, n]) => `${k} ${n}`).join(', ')})${report.ripieghi.length ? ` · ${report.ripieghi.length} ripieghi dichiarati in tahrima.json` : ''}`);
  } catch (e) { log('tahrima: tahrima.json non scritto', String(e.message).split('\n')[0]); }
}
async function finestreDellaGerarchia(piano) {
  const { contestoGerarchia } = await import(MOD_ADATTA);
  const { finestreMaschera } = await import(MOD_GERARCHIA);
  const { words, ctx } = contestoGerarchia(piano);
  return words.length ? finestreMaschera(words, ctx) : [];
}
// luce media di un B-roll in una griglia 6×10 (0–255), sul fotogramma a metà, ritagliato a 9:16 come nel render
export function luceDelFotogramma(file, t, { righe = 10, colonne = 6, orizzontale = false } = {}) {
  // orizzontale (16:9 nativo): il fotogramma intero, non il ritaglio centrale 9:16
  const taglio = orizzontale ? "crop='min(iw,ih*16/9)':'min(ih,iw*9/16)'" : "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)'";
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-ss', t.toFixed(3), '-i', file, '-frames:v', '1',
    '-vf', `${taglio},scale=${colonne}:${righe}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 16 });
  if (buf.length < righe * colonne) throw new Error('fotogramma vuoto');
  return { righe, colonne, valori: [...buf.subarray(0, righe * colonne)] };
}
// luce per la fusione e per la riga piccola: griglia più fine (12×20, celle di 90×96 px) e media di tre fotogrammi del pezzo (a 1/4, 1/2 e 3/4),
// perché la persona si muove e una sola misura può cadere su un gesto
export function luceFine(file, da, a, { orizzontale = false } = {}) {
  // 9:16: griglia 12×20; 16:9 nativo: 20×12 (celle di 96×90 px sul fotogramma 1920×1080)
  const righe = orizzontale ? 12 : 20, colonne = orizzontale ? 20 : 12;
  const l = [0.25, 0.5, 0.75].map((q) => luceDelFotogramma(file, da + (a - da) * q, { righe, colonne, orizzontale }));
  return { righe, colonne, valori: l[0].valori.map((_, i) => Math.round(l.reduce((s, x) => s + x.valori[i], 0) / l.length)) };
}
async function classificaGerarchiaAI(piano) {
  const chiave = process.env.GEMINI_API_KEY_GRATIS || process.env.GEMINI_API_KEY;
  if (!chiave) return;
  const { contestoGerarchia } = await import(MOD_ADATTA);
  const { promptClassificazione } = await import(MOD_GERARCHIA);
  const { blocchi } = contestoGerarchia(piano);
  if (!blocchi.length) return;
  const headers = { 'content-type': 'application/json', 'x-goog-api-key': chiave };
  const body = JSON.stringify({ contents: [{ role: 'user', parts: [{ text: promptClassificazione(blocchi) }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } });
  const scadenza = Date.now() + 30000;
  const modelli = process.env.GEMINI_API_KEY_GRATIS ? (await modelliGemini(headers)).filter((m) => /lite/.test(m) && !quotaGiornoFinita(m)).slice(0, 2) : ['gemini-flash-lite-latest'];
  for (const modello of modelli.length ? modelli : ['gemini-flash-lite-latest']) {
    if (Date.now() >= scadenza) break;
    const t = Date.now();
    // 12 s a modello (17/12: un modello che non risponde si prendeva tutti i 30 s e il secondo non partiva mai)
    const esito = await chiamaGemini(modello, body, headers, { scadenza, timeoutMs: 12000, tentativi: 1 });
    segnaAttesaAI({ fase: 'gerarchia', modello, esito: esito.risposta ? 'ok' : esitoDaMotivo(esito.motivo), ms: Date.now() - t, motivo: esito.motivo });
    if (!esito.risposta) continue;
    try {
      const j = await esito.risposta.json();
      const out = JSON.parse((j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').replace(/^```(?:json)?\s*|\s*```$/g, ''));
      if (Array.isArray(out?.blocchi) && out.blocchi.length === blocchi.length) { piano.gerarchiaAI = out.blocchi; break; }
    } catch { /* risposta non usabile: provo il modello dopo */ }
  }
  // nel log solo i numeri (repo pubblico): quanti blocchi ha classificato l'AI, il resto va col metodo fisso
  log(`sottotitoli a 3 livelli: ${blocchi.length} blocchi, ${piano.gerarchiaAI ? 'classificati dall\'AI' : 'classificazione fissa'}`);
}
async function preparaGerarchia(piano, solo = null, analisi = null) {
  if (await tahrimaAttiva()) return preparaTahrima(piano, solo, analisi);
  if (!(await gerarchiaAttiva())) return;
  await misuraViso(piano, solo);
  visoGiaMisurato.add(piano);
  let n = 0;
  for (const [i, c] of piano.clips.entries()) {
    if (!c.broll || c.luce || (solo && !solo.has(i))) continue;
    try { c.luce = luceDelFotogramma(path.join(MEDIA, c.file), (c.start + c.end) / 2); n++; } catch { /* senza luce: riga in basso, come sempre */ }
  }
  if (n) log(`sottotitoli a 3 livelli: luce misurata su ${n} B-roll`);
  // luce di tutte le clip (anche il parlato): serve alla fusione della parola gigante col fondo (guardia di leggibilità)
  let nf = 0;
  for (const [i, c] of piano.clips.entries()) {
    if (c.luceFusione || (solo && !solo.has(i))) continue;
    try { c.luceFusione = luceFine(path.join(MEDIA, c.file), c.start, c.end); nf++; } catch { /* senza luce: parola gigante in bianco pieno */ }
  }
  if (nf) log(`sottotitoli a 3 livelli: luce misurata su ${nf} clip di parlato`);
  try { await classificaGerarchiaAI(piano); } catch (e) { log('sottotitoli a 3 livelli: classificazione AI non riuscita, uso quella fissa', String(e.message).split('\n')[0]); }
}
// dopo i ritagli: la maschera di ogni blocco è quella vera (c.ritaglio c'è o no), non quella prevista
async function gerarchiaJsonDopoRitagli(piano) {
  if (await tahrimaAttiva()) return tahrimaJsonDopoRitagli(piano);
  if (!(await gerarchiaAttiva())) return;
  try { await scriviGerarchiaJson(piano); } catch (e) { log('sottotitoli a 3 livelli: gerarchia.json non scritto', String(e.message).split('\n')[0]); }
}
// JSON intermedio ispezionabile (work/gerarchia.json, poi su Drive nei debug): per ogni blocco parole, parola chiave, posizione,
// maschera e fusione scelta con il motivo di un'eventuale ricaduta. Per correggere a mano: piano.gerarchiaScelte = {"<blocco>": {modo, opacita, chiave}}.
async function scriviGerarchiaJson(piano) {
  const { contestoGerarchia, caricaStileProduzione } = await import(MOD_ADATTA);
  const { costruisciGerarchia } = await import(MOD_GERARCHIA);
  const opz = caricaStileProduzione(stileParametrico).style.subtitles?.fusioneGiganti;
  const { words, ctx } = contestoGerarchia(piano, { opzFusione: opz });
  const blocchi = costruisciGerarchia(words, ctx);
  const out = blocchi.map((b, i) => ({
    blocco: i, da: +b.startSec.toFixed(2), a: +b.resetSec.toFixed(2), broll: b.broll, maschera: b.maschera,
    parole: b.parole.map((p) => p.testo).join(' '), parolaChiave: b.l1.testo, indiciChiave: b.l1.chiave,
    posizione: { modo: b.l1.modo, x: b.l1.x, baseline: b.l1.baseline, fontSize: b.l1.fontSize, rect: b.l1.rect, incastro: b.l1.incastro ?? null },
    fusione: { voluta: b.l1.fusione.richiesta, applicata: b.l1.fusione.modo, opacita: b.l1.fusione.opacita, colore: b.l1.fusione.colore, css: b.l1.fusione.css, luce: b.l1.fusione.luce, contrasto: b.l1.fusione.contrasto, motivo: b.l1.fusione.motivo ?? null },
    rigaBassa: { scuro: b.rigaInk.scuro, parole: b.riga.map((p, k) => ({ testo: p.testo, livello: p.livello, colore: p.colore, ...b.rigaInk.parole[k] })) },
  }));
  fs.writeFileSync(path.join(WORK, 'gerarchia.json'), JSON.stringify({ stile: stileParametrico, config: opz || null, blocchi: out }, null, 1));
  const ricadute = out.filter((x) => x.fusione.motivo).length;
  log(`sottotitoli a 3 livelli: fusione parole giganti ${out.map((x) => x.fusione.applicata).join(' ')}${ricadute ? ` (${ricadute} ricadute per leggibilità, motivo in gerarchia.json)` : ''}${out.some((x) => x.rigaBassa.scuro) ? ` · riga bassa scura su ${out.filter((x) => x.rigaBassa.scuro).length} blocchi` : ''}`);
}

async function misuraViso(piano, solo = null) {
  if (visoGiaMisurato.has(piano)) return; // gerarchia-3: misurato prima del ritaglio (preparaGerarchia)
  // 1/12: anche sotto i titoli (gancio compreso), che col viso misurato vanno sopra la testa o sotto il mento
  // 4/12: anche sotto le icone, che col viso misurato si spostano fuori dalla faccia (src/viso.ts postoIcona), e sotto le
  // schermate (src/SchermateSopra.tsx postoSchermata: sopra la testa o a tutto schermo)
  const titoli = [...(piano.keywords || []), ...(piano.icone || []), ...(piano.schermate || []).map((s) => ({ at: s.at, dur: s.dur || 3 }))].map((k) => [k.at, k.at + k.dur]);
  let t1 = 0;
  // Kal Orizzontale (9/12, Denis: blocchi «destra e sinistra, soprattutto in base a dove sono io»): viso su tutto il video,
  // anche sulle clip orizzontali; i sottotitoli a blocchi vanno dal lato libero (src/crisp.ts latiBlocchi)
  const kalO = stileCorrente === 'KalOrizzontale';
  // ParametricReel (11/12): viso su tutte le clip parlate, è il punto su cui si ancora lo zoom (adatta-regia, `fuoco`); nel 16:9
  // si misurano le clip orizzontali (quelle a tutto schermo), nel 9:16 le verticali
  const param = stileCorrente === 'ParametricReel';
  const orizz = param && formatoDalBrief(BRIEF_PIENO) !== '9:16'; // 16:9 e 4:3 (4:3: stesse clip orizzontali, ritagliate dopo)
  const sotto = piano.clips.map((c) => { const da = t1; t1 += c.end - c.start; return kalO || param || Boolean(c.inserto) || titoli.some(([a, b]) => a < t1 && b > da); });
  if ((/^Kal/.test(stileCorrente) && !kalO) || !piano.clips.some((c, i) => sotto[i] && !c.broll)) return;
  try {
    const { tracciaViso } = await import('./viso-zone.mjs');
    const punti = [];
    let t0 = 0;
    for (const [i, c] of piano.clips.entries()) {
      const dur = c.end - c.start;
      if (sotto[i] && !c.broll && (param ? (c.orient === 'h') === orizz : c.orient !== 'h' || kalO) && (!solo || solo.has(i))) {
        const z = c.punch ? 1.18 : 1; // il punch-in del render ingrandisce dal centro
        for (const p of tracciaViso(path.join(MEDIA, c.file), fs.mkdtempSync(path.join(os.tmpdir(), 'viso-'))) || []) {
          if (p.y == null || p.t < c.start || p.t > c.end) continue;
          punti.push([+(t0 + p.t - c.start).toFixed(2), +(0.5 + (p.x - 0.5) * z).toFixed(4), +(0.5 + (p.y - 0.5) * z).toFixed(4), +(p.s * z).toFixed(4)]);
        }
      }
      t0 += dur;
    }
    if (punti.length) { piano.viso = punti; log(`viso sotto schede e titoli: ${punti.length} misure`); }
    else log('viso sotto schede e titoli: nessuna misura (schede al solito posto)');
  } catch (e) { log('viso sotto le schede non misurato: schede al solito posto', String(e.message).split('\n')[0]); }
}

// 🖼️ foto inserite nel motore unico: volti, soggetto e scritte, per decidere se si possono tagliare a tutto schermo (scripts/stili/inserti-reel.mjs).
// Senza misura non si taglia niente: la foto resta intera
async function misuraInserti(piano) {
  const conFoto = piano.clips.filter((c) => c.inserto?.tipo === 'immagine');
  if (stileCorrente !== 'ParametricReel' || !conFoto.length) return;
  const file = [...new Set(conFoto.map((c) => c.inserto.file))];
  try {
    const [{ pythonViso }, { analizzaFoto }, { misureFoto }] = await Promise.all([import('./viso-zone.mjs'), import(MOD_FOTO), import(MOD_INSERTI)]);
    const misure = (await analizzaFoto(file.map((f) => path.join(MEDIA, f)), { python: pythonViso() || undefined })).map(misureFoto);
    for (const c of conFoto) { const m = misure[file.indexOf(c.inserto.file)]; if (m) c.inserto.misure = m; }
    log(`foto inserite: ${misure.filter(Boolean).length} misurate su ${file.length}`);
  } catch (e) { log('foto inserite non misurate: restano intere', String(e.message).split('\n')[0]); }
}

async function ritagliPersona(piano, solo = null) {
  const g = piano.grafica;
  const reazione = g?.cornice === 'reazione';
  // stile Focus (09/11): le parole grandi passano sempre dietro la persona
  const focus = stileCorrente === 'Focus';
  // Kal Orizzontale (8/12): le scritte crisp «dietro» passano dietro la testa, anche sulle clip orizzontali
  const kalO = stileCorrente === 'KalOrizzontale';
  const dietroKal = kalO ? piano.keywords.filter((k) => k.posto === 'dietro') : [];
  // gerarchia-3 (16/12): la persona serve solo dove la parola gigante è visibile e le passa dietro (stili/gerarchia.ts)
  // tahrima (17/12): la persona serve solo nei blocchi collage e split_scene
  let finestreGerarchia = [], finestreSplit = [], contornoArg = null;
  if (await gerarchiaAttiva()) finestreGerarchia = await finestreDellaGerarchia(piano);
  else if (await tahrimaAttiva()) { const f = await finestreDellaTahrima(piano); finestreGerarchia = f.tutte; finestreSplit = f.split; contornoArg = f.contorno; }
  if (!g?.dietro && !reazione && !focus && !dietroKal.length && !finestreGerarchia.length) return;
  const intervalli = [...dietroKal.map((k) => [k.at, k.at + k.dur]), ...finestreGerarchia];
  // Focus: le parole grandi arrivano ogni 2–3 s (src/Focus.tsx riempie i buchi dal parlato), quindi la persona
  // va ritagliata per tutto il video, non solo sulle parole chiave della regia
  if (focus) intervalli.push([0, piano.clips.reduce((t, c) => t + (c.end - c.start), 0)]);
  // stile reazione e Focus: Denis davanti alle schede delle clip, per tutta la loro durata
  if (reazione || focus) {
    let t0 = 0;
    for (const c of piano.clips) { const d = c.end - c.start; if (c.inserto && !c.inserto.telefono) intervalli.push([t0, t0 + d]); t0 += d; }
  }
  if (g?.apertura === 'grande' && piano.parole?.length) {
    // stessa regola di fineApertura in src/SuMisura.tsx
    const parole = piano.parole, fineFrase = parole.find((p) => /[.!?]$/.test(p.w));
    const pause = parole.filter((p, i) => p.at + p.dur <= 5 && p.at + p.dur >= 1.5 && (/[,;:.!?]$/.test(p.w) || (parole[i + 1] && parole[i + 1].at - (p.at + p.dur) > 0.35)));
    const fine = fineFrase && fineFrase.at + fineFrase.dur <= 5 ? Math.max(1.5, fineFrase.at + fineFrase.dur)
      : pause.length ? pause[pause.length - 1].at + pause[pause.length - 1].dur : 5;
    intervalli.push([0, fine + 0.6]);
  }
  if (g?.titoli && g.tipoTitoli === 'frasi') for (const k of piano.keywords) intervalli.push([k.at, k.at + k.dur]);
  // strati con le scritte dietro: il ritaglio copre tutto il parlato, così numeri e parole forti ci passano sotto
  if (g?.dietro && g.sottotitoli === 'strati') {
    let t0 = 0;
    for (const c of piano.clips) {
      const d = c.end - c.start;
      if (!c.muto && c.orient !== 'h') intervalli.push([t0, t0 + d]);
      t0 += d;
    }
  }
  if (!intervalli.length) return;
  // blackden-tahrima-v1 in 16:9 nativo: il parlato è orizzontale, e anche lì la persona si ritaglia (solo nei blocchi split_scene)
  const orizzTahrima = (await tahrimaAttiva()) && formatoGiro() === '16:9';
  try {
    const { py, modello } = await preparaMediaPipe();
    // solo dove il ritaglio dura poco (gerarchia, tahrima, Kal Orizzontale): costa circa il doppio del tempo per fotogramma, e gli
    // stili che ritagliano tutto il video (Focus, strati) si allungherebbero di minuti
    const bordo = finestreGerarchia.length || dietroKal.length ? await modelloBordo() : null;
    let t = 0;
    const lavori = [];
    for (const [i, c] of piano.clips.entries()) {
      const dur = c.end - c.start;
      const sovrapposti = intervalli.map(([a, b]) => [Math.max(a, t), Math.min(b, t + dur)]).filter(([a, b]) => b - a > 0.1);
      if (sovrapposti.length && (c.orient !== 'h' || kalO || orizzTahrima) && !(kalO && c.broll) && (!c.inserto || reazione || focus || kalO) && (!solo || solo.has(i))) {
        const da = Math.min(...sovrapposti.map(([a]) => a)) - t, a = Math.max(...sovrapposti.map(([, b]) => b)) - t;
        const out = `rit_${String(i).padStart(3, '0')}.webm`;
        // tahrima: il contorno oro si disegna dentro il ritaglio solo dove c'è uno split_scene (stessa maschera, una sola segmentazione, due uscite)
        const conContorno = Boolean(contornoArg) && finestreSplit.some(([x, y]) => Math.min(y, t + dur) - Math.max(x, t) > 0.1);
        lavori.push(async () => {
          await eseguiUno(py, [path.join(ROOT, 'scripts', 'ritaglio.py'), path.join(MEDIA, c.file), path.join(MEDIA, out), modello, (a - da).toFixed(3), da.toFixed(3), ...(finestreGerarchia.length ? ['morbido'] : []), ...(conContorno ? ['--contorno', contornoArg] : []), ...(bordo ? ['--bordo', bordo] : [])]);
          c.ritaglio = { file: out, da: +da.toFixed(3), dur: +(a - da).toFixed(3), ...(conContorno ? { contorno: out.replace(/\.webm$/, '.c.webm') } : {}) };
          // dove sono la testa e il mento: le parole dell'Elaborato si mettono sotto il mento (scripts/persona-misure.mjs)
          try { const m = JSON.parse(fs.readFileSync(path.join(MEDIA, `${out}.mento.json`), 'utf8')); if (m.campioni?.length) c.ritaglio.misure = m.campioni; } catch { /* nessuna misura: quota fissa */ }
        });
      }
      t += dur;
    }
    // più pezzi insieme (09/11): uno dopo l'altro, in Focus (persona ritagliata per tutto il video)
    // erano 6 s di calcolo per ogni secondo di video, la fase più lunga dopo il render
    await pool(lavori, RITAGLI_INSIEME);
    log(`ritagli della persona: ${lavori.length}, ${Math.min(RITAGLI_INSIEME, lavori.length)} alla volta${bordo ? ', bordo fine' : ''}`);
    const mento = costruisciMento(piano.clips);
    if (mento.length) { piano.mento = mento; log(`misure di testa e mento: ${mento.length}, mento a ${Math.min(...mento.map((m) => m[2]))}–${Math.max(...mento.map((m) => m[2]))} px`); }
  } catch (e) {
    log('ritaglio della persona non riuscito: scritte davanti', e.message.split('\n')[0]);
    for (const c of piano.clips) delete c.ritaglio;
  }
}

// con tanti video in parallelo Groq può andare al limite orario: si passa al modello turbo (quota separata).
// lingua null: la riconosce Whisper (video di esempio, spesso in inglese)
// nomi: marchi e prodotti del brief ("Prodotto: Ajazz AK980"), suggeriti a Whisper per scriverli giusti
async function trascrivi(file, lingua = 'it', nomi = []) {
  const mp3 = path.join(WORK, `${path.parse(file).name}.trascrizione.mp3`);
  try {
    run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', mp3]);
    // Limite API Groq Whisper = 25 MB: su video lunghi/pesanti riduciamo il bitrate dell'MP3 per evitare HTTP 413
    for (const br of ['24k', '16k']) {
      if (fs.existsSync(mp3) && fs.statSync(mp3).size <= LIMITE_GROQ_AUDIO_BYTE) break;
      log(`trascrizione: audio MP3 troppo grande (${(fs.statSync(mp3).size / 1e6).toFixed(1)} MB), ricodifico a ${br}`);
      run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-b:a', br, mp3]);
    }
    const audioBuf = fs.readFileSync(mp3);
    for (const modello of ['whisper-large-v3', 'whisper-large-v3-turbo']) {
      const form = new FormData();
      form.append('file', new Blob([audioBuf]), path.basename(mp3));
      form.append('model', modello);
      if (lingua) form.append('language', lingua);
      if (nomi.length) form.append('prompt', nomi.join(', '));
      form.append('response_format', 'verbose_json');
      form.append('timestamp_granularities[]', 'word');
      const t = Date.now();
      try {
        const res = await fetchRiprova(process.env.GROQ_URL || 'https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST', headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` }, body: form,
        }, 3);
        if (!res.ok) throw new Error(`Groq ${res.status}: ${await res.text()}`);
        const j = await res.json();
        registra({ fase: 'trascrizione', servizio: 'groq', modello, ms: Date.now() - t, secondi: j.duration || 0 });
        return (j.words || []).map((w) => ({ w: w.word, s: +w.start.toFixed(2), e: +w.end.toFixed(2) }));
      } catch (e) {
        registra({ fase: 'trascrizione', servizio: 'groq', modello, esito: 'errore', ms: Date.now() - t, motivo: (/Groq \d+/.exec(e.message) || ['non risponde'])[0] });
        if (modello.endsWith('turbo')) {
          if (process.env.ELEVENLABS_API_KEY) {
            log(`trascrizione Groq non riuscita (${e.message}), passo a ElevenLabs Scribe v2`);
            const parole11 = await trascriviElevenLabs(mp3, { lingua });
            if (parole11) return parole11;
          }
          throw e;
        }
        log(`trascrizione con ${modello} non riuscita (${e.message}), provo whisper-large-v3-turbo`);
      }
    }
  } finally {
    fs.rmSync(mp3, { force: true });
  }
}

// Marchi e nomi di prodotto: Whisper li sbaglia ("Ajax" per Ajazz, 980 del 20/10) e negli stili
// con le parole a schermo l'errore si vede. Si scrivono nel brief ("Prodotto: Ajazz AK980" o
// "Nomi: ..."): una parola trascritta con la maiuscola o con cifre quasi uguale a uno di questi
// (stessa iniziale, 1–2 lettere di differenza) diventa quella giusta, punteggiatura compresa.
export function nomiDelBrief(brief) {
  const righe = [...String(brief || '').matchAll(/\b(?:prodott[oi]|nomi|marc(?:a|he))\s*:\s*([^.\n]+)/gi)].map((m) => m[1]);
  return [...new Set(righe.flatMap((r) => r.match(/[\p{L}\p{N}][\p{L}\p{N}-]{2,}/gu) || []))];
}
// Anche il nome della cartella, quando è un prodotto: c'è una sigla con cifre ("Ajazz AJ159 V2",
// 10/11: senza brief il video diceva "la J159V2 della Ajax"). Cartelle come "Test Impact" non contano.
export function nomiDellaCartella(nome) {
  const parole = String(nome || '').match(/[\p{L}\p{N}][\p{L}\p{N}-]*/gu) || [];
  if (!parole.some((w) => /\d/.test(w) && /\p{L}/u.test(w))) return [];
  return [...new Set(parole.filter((w) => w.length >= 3 && !/^\d+$/.test(w)))];
}
// 🏷️ Il nome del progetto («Luna Ultra 5»: Luna, Ultra) per il prompt di Whisper/Groq: «Luna Ultra» uscito «Insta 360 Link» (Luna Ultra 15/12). Il numero
// finale della cartella («5») è del giro, non del prodotto. Solo suggerimento di trascrizione: le correzioni sui nomi restano a nomiDelVideo.
export function nomiDelProgetto(cartella) {
  return [...new Set((String(cartella || '').match(/[\p{L}\p{N}][\p{L}\p{N}-]*/gu) || []).filter((w) => w.length >= 3 && !/^\d+$/.test(w)))];
}
export const nomiPerTrascrizione = (brief, cartella) => [...new Set([...nomiDelBrief(brief), ...nomiDelProgetto(cartella)])];
// nomi che l'AI di lettura non può «correggere» in altro («Luna» → «Go 3», Luna Ultra 15/12)
let NOMI_PROTETTI = new Set();
export const proteggiNomi = (nomi) => { NOMI_PROTETTI = new Set((nomi || []).map((n) => String(n).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ''))); };
export const nomiDelVideo = (brief, cartella) => [...new Set([...nomiDelBrief(brief), ...nomiDellaCartella(cartella)])];
const nucleo = (w) => String(w).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
function distanzaParole(a, b) {
  let riga = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const nuova = [i];
    for (let j = 1; j <= b.length; j++) nuova[j] = Math.min(riga[j] + 1, nuova[j - 1] + 1, riga[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    riga = nuova;
  }
  return riga[b.length];
}
export function correggiNomi(parole, nomi) {
  if (!nomi.length) return parole;
  return parole.map((p) => {
    const m = /^([^\p{L}\p{N}]*)([\p{L}\p{N}][\p{L}\p{N}'-]*)(.*)$/u.exec(String(p.w).trim());
    if (!m || !(/^\p{Lu}/u.test(m[2]) || /\d/.test(m[2]))) return p;
    const n = nucleo(m[2]);
    const giusto = nomi.find((x) => {
      const k = nucleo(x);
      return k !== n && k.length >= 4 && k[0] === n[0] && distanzaParole(n, k) <= (k.length >= 5 ? 2 : 1);
    });
    return giusto ? { ...p, w: `${m[1]}${giusto}${m[3]}` } : p;
  });
}

// traccia voce in WAV: Remotion la legge con tempi esatti
const estraiVoce = (src, dst) => run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', dst]);

const FONT = ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'C:/Windows/Fonts/arialbd.ttf'].find((p) => fs.existsSync(p));

// Fogli provino: fino a 32 riquadri per clip, 16 per foglio, col tempo scritto sopra.
// offset: tempo scritto = tempo nella clip - offset (per le camere sincronizzate = tempo della voce)
// Dal girato originale si decodificano solo i fotogrammi chiave (molto più veloce sul 4K).
// I riquadri partono insieme: uno dopo l'altro, su un 4K lungo, era il pezzo lento dell'analisi.
function argsRiquadro(file, out, t, filtro, soloChiave) {
  return ['-y', '-v', 'error', ...(soloChiave ? ['-skip_frame', 'nokey'] : []), '-ss', t.toFixed(2), '-i', file, '-frames:v', '1', '-vf', filtro, ...JPG_PIENO, '-q:v', '4', out];
}
function ffmpegSilenzioso(args) {
  return new Promise((ok) => {
    const c = spawn('ffmpeg', args, { stdio: 'ignore' });
    c.on('error', () => ok(false));
    c.on('close', (code) => ok(code === 0));
  });
}
async function fogliProvino(file, id, durata, offset = 0, colore = null) {
  const n = Math.min(32, Math.max(4, Math.ceil(durata / 1.5)));
  const passo = durata / n;
  const dir = path.join(WORK, 'fogli', '_riquadri', id);
  fs.mkdirSync(dir, { recursive: true });
  let etichette = Boolean(FONT);
  let soloChiave = true;
  const base = `scale=240:-2,${filtroColore(colore)}`;
  let pending = [...Array(n).keys()];
  for (let giro = 0; giro < 4 && pending.length; giro++) {
    const falliti = [];
    await pool(pending.map((k) => async () => {
      const t = (k + 0.5) * passo;
      const out = path.join(dir, `${String(k).padStart(3, '0')}.jpg`);
      const scritta = `${(t - offset).toFixed(1)}s`;
      const filtro = etichette
        ? `${base},drawtext=fontfile='${FONT.replace(/:/g, '\\:')}':text='${scritta}':x=6:y=6:fontsize=24:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=4`
        : base;
      const ok = await ffmpegSilenzioso(argsRiquadro(file, out, t, filtro, soloChiave));
      if (!ok || !fs.existsSync(out) || fs.statSync(out).size === 0) {
        try { fs.rmSync(out, { force: true }); } catch { /* file assente */ }
        falliti.push(k);
      }
    }), 4);
    if (!falliti.length) { pending = []; break; }
    if (soloChiave) { soloChiave = false; pending = falliti; continue; }
    if (etichette) { etichette = false; pending = falliti; continue; }
    throw new Error('nessun fotogramma');
  }
  const fogli = [];
  for (let s = 0; s * 16 < n; s++) {
    const foglio = path.join(WORK, 'fogli', `${id}-${s + 1}.jpg`);
    run('ffmpeg', ['-y', '-v', 'error', '-start_number', String(s * 16), '-i', path.join(dir, '%03d.jpg'),
      '-frames:v', '1', '-vf', 'tile=4x4:padding=4:color=black', ...JPG_PIENO, '-q:v', '4', foglio]);
    fogli.push(path.relative(ROOT, foglio).replace(/\\/g, '/'));
  }
  return { fogli, passo: +passo.toFixed(1), etichette };
}

// Fogli di tutte le clip insieme (3 alla volta). Nel discorso quelli della voce non servono (niente scelte di
// inquadratura), quelli dei B-roll sì: senza fogli il prompt dice all'AI di ignorare i B-roll (Aiden 2, 8/12: con
// «senza tagli» il B-roll di 14 s restava fuori). forza: la correzione li vuole tutti.
export const clipDaFogli = (sorgenti, discorso) => sorgenti.filter((x) => x.tipo === 'video' && (!discorso || (!x.principale && !x.sync)));
async function faiFogli(sorgenti, frasi, { forza = false } = {}) {
  const clip = clipDaFogli(sorgenti, !forza && DISCORSO && frasi.length >= 3);
  for (const s of sorgenti) if (s.tipo === 'video' && !clip.includes(s)) s.fogli = [];
  if (!clip.length) return;
  const insieme = Math.max(1, Math.min(3, os.availableParallelism() - 1));
  await pool(clip.map((s) => async () => {
    const fp = await fogliProvino(s.originale, s.id, s.durata, s.sync ? s.sync.offset : 0, s.colore);
    s.fogli = fp.fogli;
    s.passoFogli = fp.passo;
  }), insieme);
}

// ---------- musica sotto il video (SEMPRE dal 7/12, tranne «Musica: no» nel brief: scripts/musica.mjs) ----------
let catalogoMusica = null; // { "nome file": misure } dei brani nella cartella Musica
function preparaCatalogoMusica() {
  const dir = path.join(WORK, 'musica');
  fs.mkdirSync(dir, { recursive: true });
  const brani = JSON.parse(rclone('lsjson', remote(DIR_MUSICA), '--files-only')).filter((x) => ESTENSIONI_MUSICA.test(x.Name));
  let catalogo = {};
  try { rclone('copyto', remote(DIR_MUSICA, '_catalogo.json'), path.join(dir, '_catalogo.json')); catalogo = JSON.parse(fs.readFileSync(path.join(dir, '_catalogo.json'), 'utf8')); } catch { /* primo giro */ }
  let nuovi = 0;
  // 7/12: un brano rinominato su Drive tiene le sue misure (stesso ID), senza rianalizzarlo
  const agg = aggiornaCatalogo(catalogo, brani);
  catalogo = agg.catalogo;
  for (const b of agg.daAnalizzare) {
    try {
      rclone('copyto', remote(DIR_MUSICA, b.Name), path.join(dir, b.Name));
      catalogo[b.Name] = { ...analizzaBrano(path.join(dir, b.Name)), dimensione: b.Size, ...(b.ID ? { id: b.ID } : {}) };
      nuovi++;
    } catch (e) { log(`musica: ${b.Name} non analizzabile`, e.message.split('\n')[0]); }
  }
  if (agg.rinominati) log(`musica: ${agg.rinominati} brani rinominati, misure tenute`);
  if (nuovi || agg.rinominati || agg.tolti) {
    fs.writeFileSync(path.join(dir, '_catalogo.json'), JSON.stringify(catalogo, null, 1));
    rclone('copyto', path.join(dir, '_catalogo.json'), remote(DIR_MUSICA, '_catalogo.json'));
  }
  log(`musica: ${Object.keys(catalogo).length} brani nel catalogo (${nuovi} analizzati ora)`);
  return catalogo;
}
// il brano scelto, a volume uniforme (-18 LUFS), in public/media; volumi e momenti parlati per il render.
// 7/12: scelta per stile (scegliMusica: brief → prefisso nel nome → catalogo → neutro_*); il brano parte da `entrata`, si
// ripete con una dissolvenza incrociata se è più corto del video e si taglia alla sua durata (argomentiMusica): da = 0
const LIVELLO_ELEVENLABS = +(LIVELLO_MUSICA * 10 ** (3 / 20)).toFixed(3); // ≈ 0,247
const COME_MUSICA = { brief: 'chiesta da Denis', nome: 'mood dal nome', catalogo: 'mood dalle misure', ai: "scelta dall'AI", riserva: 'di riserva', stile: 'dello stile', elevenlabs: 'generata da ElevenLabs' };
// ElevenLabs sempre (9/12), tranne un brano o mood chiesto nel brief o il brano dello stile su misura (asset/)
const musicaElevenLabs = (r) => vuoleElevenLabs(r) && (!!r.nome || !stileSuMisura?.grafica?.musica?.file);
function preparaMusica(piano, regia, richiesta, generata = null) {
  // 🎵 brano generato da ElevenLabs (sempre dal 9/12, musicaElevenLabs): vince su stile e libreria
  if (generata) return mixaMusica(piano, generata, { nome: 'ElevenLabs', come: 'elevenlabs' }, analizzaBrano(generata));
  // la musica dello stile su misura (asset/, «Musica: sì» in stile.txt) vince sulla libreria, se il brief non ne chiede una
  const dalloStile = !richiesta?.nome && stileSuMisura?.grafica?.musica?.file ? path.join(ROOT, 'public', stileSuMisura.grafica.musica.file) : null;
  if (!dalloStile && (!catalogoMusica || !Object.keys(catalogoMusica).length)) return null;
  const scelta = dalloStile ? { nome: path.basename(dalloStile), come: 'stile' } : scegliMusica(catalogoMusica, { richiesto: richiesta?.nome, dellAI: regia?.musica, stile: stileSuMisura?.nome || stileCorrente });
  if (!scelta) return null;
  const nomeBrano = scelta.nome;
  const sorgente = dalloStile || path.join(WORK, 'musica', nomeBrano);
  if (!fs.existsSync(sorgente)) rclone('copyto', remote(DIR_MUSICA, nomeBrano), sorgente);
  const m = mixaMusica(piano, sorgente, scelta, dalloStile ? analizzaBrano(sorgente) : catalogoMusica[nomeBrano]);
  return dalloStile ? m : { ...m, libreria: true, ...(catalogoMusica[nomeBrano].id ? { driveId: catalogoMusica[nomeBrano].id } : {}) }; // per consegna.json
}
function mixaMusica(piano, sorgente, scelta, misure) {
  const nomeBrano = scelta.nome;
  // solo l'audio: gli mp3 di Suno hanno la copertina come flusso video e l'.m4a la rifiutava (14/11, AJ139 V3 senza musica)
  // video senza voce (unboxing a tempo, 14/11): la musica è la protagonista, piena e al volume dei social
  const parlato = momentiParlati(piano.parole);
  const soloMusica = !parlato.length;
  const totale = piano.clips.reduce((t, c) => t + c.end - c.start, 0);
  const pronta = argomentiMusica({ sorgente, uscita: path.join(MEDIA, 'musica.m4a'), entrata: misure.entrata || 0, durata: misure.durata, serve: +(totale + 3).toFixed(2), lufs: soloMusica ? -14 : -18, voce: !soloMusica });
  run('ffmpeg', pronta.args);
  log(`musica: ${nomeBrano} (${COME_MUSICA[scelta.come]})${pronta.copie > 1 ? ` · ripetuta ${pronta.copie} volte con dissolvenza` : ''}${soloMusica ? ' · senza voce: volume pieno' : ''}`);
  // ElevenLabs un po' più alta (Denis, 9/12: «quasi non si sente»): +3 dB sul livello della libreria
  return { file: 'media/musica.m4a', nome: nomeBrano, da: 0, volume: soloMusica ? 1 : scelta.come === 'elevenlabs' ? LIVELLO_ELEVENLABS : LIVELLO_MUSICA, parlato };
}

// ---------- stile Beat: montaggio a tempo di musica, senza regia dell'AI (scripts/beat.mjs) ----------
async function montaBeat(analisi, nome) {
  await fase(nome, '🥁 Beat: trovo le battute del brano e il movimento delle riprese', 'regia');
  // il brano: quello dello stile (asset/), se no quello chiesto o il più energico della cartella Musica
  let brano = stileSuMisura.grafica.musica?.file ? path.join(ROOT, 'public', stileSuMisura.grafica.musica.file) : null;
  let nomeBrano = brano ? path.basename(brano) : null;
  if (!brano) {
    catalogoMusica = catalogoMusica || preparaCatalogoMusica();
    const voci = Object.entries(catalogoMusica).filter(([, m]) => m.bpm >= 80 && m.bpm <= 140).sort((a, b) => b[1].energia - a[1].energia);
    nomeBrano = scegliBrano(catalogoMusica, { richiesto: richiestaMusica(analisi.brief)?.nome, dellAI: voci[0]?.[0] });
    if (!nomeBrano) throw new Error('Beat: nessun brano (mettine uno in asset/ dello stile o nella cartella Musica)');
    brano = path.join(WORK, 'musica', nomeBrano);
    if (!fs.existsSync(brano)) rclone('copyto', remote(DIR_MUSICA, nomeBrano), brano);
  }
  const griglia = grigliaBattute(brano);
  const tratto = scegliTratto(griglia, 14);
  log(`beat: ${nomeBrano} · ${griglia.bpm} BPM · ${tratto.n} battute da ${tratto.da.toFixed(2)} s (${tratto.dur.toFixed(1)} s)`);
  const riprese = analisi.sorgenti.filter((s) => s.tipo === 'video' && !s.reazione && !s.stock)
    .map((s) => ({ id: s.id, file: s.file, durata: s.durata, fps: s.fps, orient: s.orient, moto: motoRipresa(s.originale, s.durata) }));
  if (!riprese.length) throw new Error('Beat: nessuna ripresa video nella cartella');
  const { clips: scelte, scintille } = pianoBeat({ riprese, griglia, tratto });
  const perId = new Map(riprese.map((r) => [r.id, r]));
  const clips = scelte.map((c) => ({ file: c.file, start: c.da, end: +(c.da + c.dur).toFixed(3), orient: perId.get(c.sorgente)?.orient || 'v', muto: true,
    rampa: { ...c.rampa, fonte: c.fonte }, transizione: c.transizione }));
  // il tratto del brano, a volume pieno e uniforme, con le battute che partono dallo 0 del video
  run('ffmpeg', ['-y', '-v', 'error', '-ss', tratto.da.toFixed(3), '-i', brano, '-t', (tratto.dur + 1).toFixed(3),
    '-map', '0:a:0', '-vn', '-af', 'loudnorm=I=-14:TP=-1:LRA=11', '-ar', '48000', '-ac', '2', '-c:a', 'aac', '-b:a', '192k', path.join(MEDIA, 'musica.m4a')]);
  const usate = new Set(scelte.map((c) => c.sorgente)).size;
  const piano = {
    titolo: nome, tavola: '', soggetto: nome.toUpperCase(), clips, keywords: [], flickers: [], sponsor: null, sponsorAt: 0,
    note: `🥁 Beat: ${nomeBrano}, ${griglia.bpm} BPM, ${clips.length} inquadrature su ${tratto.n} battute da ${usate} riprese`,
    testo: '', parole: [],
    musica: { file: 'media/musica.m4a', nome: nomeBrano, da: 0, volume: 0.95, parlato: [] },
    beat: { battuta: griglia.beat, bpm: griglia.bpm, scintille },
  };
  const regia = { titolo: nome, beat: true, sequenza: [], keywords: [], flickers: [], note: piano.note, tratto, clips: scelte };
  fs.writeFileSync(path.join(WORK, 'regia.json'), JSON.stringify(regia, null, 1));
  return { regia, risultato: { piano, avvisi: [] } };
}

// ---------- 3. l'AI scrive la regia ----------
let DNA_LETTO;
function dnaGusto() {
  if (DNA_LETTO !== undefined) return DNA_LETTO;
  try { DNA_LETTO = String(execFileSync('rclone', ['cat', `${REMOTE}:${path.posix.dirname(DIR_STILI)}/_dna/dna.md`], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 30_000 })).trim().slice(0, 2500); }
  catch { DNA_LETTO = ''; }
  if (DNA_LETTO) log('gusto di Denis (DNA): sì');
  return DNA_LETTO;
}
// 📊 Imparare dai numeri (17/11, Denis: «il regista nei prossimi edit impara dai miei video precedenti»).
// L'📊 Analista della squadra (Den, scripts/analista.mjs) legge retention, curve di YouTube e numeri di
// Instagram/TikTok e scrive su Drive (privato):
//   00 · Preparazione/_analista-regista.md   regole di montaggio per tutti (durata, primi 2 s, ritmo, finale)
//   12 · Risorse/Stili/<stile>/_formula.md   la formula dello stile dai suoi video migliori (stili su misura)
//   12 · Risorse/Stili/_formule/<stile>.md   la stessa cosa per Kal, Ultra e Cinematico
const DIR_PREPARAZIONE = process.env.DIR_PREPARAZIONE || '00 · Preparazione';
const leggiDrive = (dove, max = 2500) => {
  try { return String(execFileSync('rclone', ['cat', `${REMOTE}:${dove}`], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 30_000 })).trim().slice(0, max); }
  catch { return ''; }
};
let REGOLE_NUMERI;
export const regoleNumeri = () => (REGOLE_NUMERI ??= leggiDrive(`${DIR_PREPARAZIONE}/_analista-regista.md`, 800));
// le regole dell'Analista nel brief (così valgono anche la durata chiesta e il resto), una volta sola: i
// montaggi della squadra le portano già (regista-squadra.mjs); quelli dal bot no
export function conRegoleNumeri(brief = '', regole = '') {
  if (!String(regole).trim() || /Dai numeri dei social/i.test(brief)) return brief;
  return `${brief}\n\nDai numeri dei social di Denis (📊 Analista), tienine conto:\n${String(regole).trim()}`.trim();
}
// ⏱️ la durata giusta per il TIPO di video (17/11, Denis: «video prodotti su quelle tempistiche, video
// approfondimento anche molto di più»). Vince, in ordine: la durata scritta da Denis nel brief; quella dello stile
// («Durata: 30–45 secondi», o «Durata: libera» per gli approfondimenti come Impact); quella della formula dello
// stile scritta dall'Analista; per ultima la regola generale dei numeri, che non vale per gli stili «liberi».
// Dal testo dei numeri che va all'AI si tolgono le durate: la durata arriva solo da qui, come numero.
export function separaNumeri(brief = '') {
  const i = String(brief).search(/Dai numeri dei social/i);
  return i < 0 ? { proprio: String(brief), numeri: '' } : { proprio: String(brief).slice(0, i), numeri: String(brief).slice(i) };
}
export const senzaDurate = (testo = '') => String(testo).split('\n').filter((r) => !durataChiesta(r)).join('\n');
export const durataLibera = (testoStile = '') => /^\s*durata\s*:\s*(libera|lunga|nessun)/im.test(String(testoStile));
export function sceltaDurata(brief = '', { stile = '', formula = '' } = {}) {
  const { proprio, numeri } = separaNumeri(brief);
  const fonti = [['brief', proprio], ['stile', durataLibera(stile) ? '' : String(stile).split('\n').filter((r) => /^\s*durata\s*:/i.test(r)).join('\n')],
    ['formula dello stile', formula], ...(durataLibera(stile) ? [] : [['numeri dell\'Analista', numeri]])];
  const brief0 = fonti.shift();
  { const d = durataChiesta(brief0[1]); if (d) return { durata: d, da: 'brief' }; }
  // blackden-v1 (10/12): la serie del brief ha la sua durata (GOD MODE 30–40, FERMATELO 80–135, VALE I SOLDI? 25–55)
  const serie = serieDalBrief(brief);
  if (serie) return { durata: [...SERIE[serie].durata], da: `serie ${serie}` };
  for (const [da, t] of fonti) { const d = durataChiesta(t); if (d) return { durata: d, da }; }
  return { durata: null, da: durataLibera(stile) ? 'stile (durata libera)' : '' };
}
// 3/12: le regole dell'Analista non stanno più nel brief che legge l'AI (valevano quanto le parole di Denis): arrivano nella
// sezione «Regole dai numeri» del prompt, sotto brief e stile (sezioneAnalista). Nel brief pieno restano solo per la durata
export const briefPerAI = (brief = '') => separaNumeri(brief).proprio.trimEnd();
// 📊 le regole generali dell'Analista (00 · Preparazione/_analista-regista.md) nel prompt di regia di OGNI montaggio nuovo
// (bot Regista, Ultron, Squadra), come il DNA: senza durate (la durata arriva solo come numero, sceltaDurata) e sotto brief e stile
export function sezioneAnalista(regole = '') {
  const t = senzaDurate(String(regole).replace(/^.*Dai numeri dei social.*$/im, '')).trim();
  return t ? `\n\n## Regole dai numeri dei social (📊 Analista)\nRicavate da retention e numeri dei video di Denis: valgono per tutti gli stili, per le scelte che il brief e lo stile lasciano libere (gancio, ritmo, quali frasi tenere, finale). Se vanno contro il brief di Denis o lo stile, vincono brief e stile.\n${t}` : '';
}

// 27/11: una formula da 1-2 video è un caso, non una regola, e guida OGNI montaggio dello stile (durata compresa: per
// Kal, Ultra e Cinematico vince su tutto tranne il brief). L'Analista scrive in testa «Da N video»: sotto 3 si ignora
export const VIDEO_PER_FORMULA = 3;
export const formulaDaPochi = (testo = '') => { const n = Number((/^Da (\d+) video/m.exec(String(testo)) || [])[1]); return n > 0 && n < VIDEO_PER_FORMULA; };
const formule = new Map();
function formulaStile() {
  const chiave = stileSuMisura?.nome || stileCorrente || '';
  if (!chiave) return '';
  if (!formule.has(chiave)) {
    const locale = path.join(WORK, 'stile', '_formula.md');
    const testo = stileSuMisura && fs.existsSync(locale) ? fs.readFileSync(locale, 'utf8').trim().slice(0, 2500)
      : stileSuMisura ? '' : leggiDrive(`${DIR_STILI}/_formule/${chiave}.md`);
    formule.set(chiave, formulaDaPochi(testo) ? '' : testo);
    if (formulaDaPochi(testo)) log(`formula dello stile dai numeri (${chiave}): ignorata, viene da meno di ${VIDEO_PER_FORMULA} video`);
    else if (testo) log(`formula dello stile dai numeri (${chiave}): sì`);
  }
  return formule.get(chiave);
}

// 🎞 Clip della libreria nei discorsi (scripts/clip-discorso.mjs), spente di base. Solo discorsi senza B-roll di Denis; «solo faccia», «senza B-roll» e
// «senza tagli» le spengono, e senza le descrizioni del catalogo tutto resta com'era. Quando lavorano, la regia non riceve più i nomi dei file
let clipLibreria = {};
const clipAParte = () => Boolean(Object.keys(clipLibreria).length && discorso && !discorso.conBroll && !SENZA_TAGLI && !stileSuMisura && !soloFaccia(BRIEF_PIENO));
// 🖼 Foto della libreria sopra il parlato (scripts/galleria-discorso.mjs), spente di base: valgono anche fuori dai discorsi, non negli stili su misura
let indiceGalleria = null;
const galleriaAParte = () => Boolean(indiceGalleria?.foto.length && !SENZA_TAGLI && !stileSuMisura && !soloFaccia(BRIEF_PIENO));
async function preparaLibreria() {
  const verticale = formatoGiro() === '9:16', catalogo = clipDiscorsoAccese() || galleriaAccesa() ? await catalogoMediaLetto() : {};
  clipLibreria = clipDiscorsoAccese() ? clipDelCatalogo(catalogo, { verticale }) : {};
  indiceGalleria = null;
  if (galleriaAccesa()) {
    // la regia trova un file dal nome: due file con lo stesso nome non si propongono, uscirebbe quello sbagliato
    const usabili = perFormato(libreriaStock(), formatoGiro()), quanti = new Map(); for (const p of usabili) { const k = chiaveLib(path.parse(p).name); quanti.set(k, (quanti.get(k) || 0) + 1); }
    indiceGalleria = indiceFoto(catalogo, usabili.filter((p) => quanti.get(chiaveLib(path.parse(p).name)) === 1));
  }
}
let usiMedia = null;
async function usiMediaLetti() { // import qui dentro: usi-media.mjs usa zod, che il controllo del bot non ha
  if (!usiMedia) {
    try { const { leggiUsi } = await import('./usi-media.mjs'), r = leggiUsi(rclone, remote, { adesso: new Date().toISOString(), video: String(job.nome || process.env.CARTELLA || '') }); usiMedia = r.usi; log(`uso dei media: ${r.letti} montaggi letti${r.rotti ? `, ${r.rotti} file non validi saltati` : ''}`); }
    catch { log('uso dei media non letto da Drive: le foto si scelgono senza riposo'); usiMedia = {}; }
  }
  return usiMedia;
}
const conShop = () => /\bshop\b/i.test(BRIEF_PIENO);
// i pezzi del discorso come si sentiranno: { frase, testo, dur }
const pezziDetti = (regia, analisi) => conSequenza(regia).sequenza.filter((it) => it.frase).map((it) => {
  const f = analisi.frasi.find((x) => x.id === normFrase(it.frase)), testo = f && testoPezzo(it, analisi.frasi);
  return f && { frase: f.id, testo, dur: (f.fine - f.inizio) * Math.min(1, testo.length / Math.max(1, f.testo.trim().length)) };
}).filter(Boolean);
// una domanda all'AI dopo la regia, al massimo 60 s; se non risponde resta quello che c'era, mai un montaggio fermo
async function passaggio(faseAI, cosa, lavoro, chiedi) {
  const t = Date.now(), scadenza = t + 60_000; let esito = 'ok', r = null;
  try { chiedi ||= (await import('./lib/gemini-veloce.mjs')).chiediVeloce; r = await lavoro((parts) => chiedi(parts, { scadenza, timeoutMs: 30_000 })); } catch (e) { esito = 'errore'; log(`${cosa} nel discorso non aggiunte`, String(e.message).split('\n')[0]); }
  segnaAttesaAI({ fase: faseAI, modello: 'gemini-flash-latest', esito, ms: Date.now() - t });
  return r;
}
// dopo la regia si aggiungono solo clip e foto: frasi e ordine non cambiano. Senza mix prima le clip, poi le foto dove è rimasto posto;
// col mix (scripts/mix-creativo.mjs) si propongono insieme e il posto lo dà la gerarchia, sui tempi veri
async function aggiungiMedia(out, analisi, valida, chiedi) {
  const conClip = clipAParte(), conFoto = galleriaAParte();
  if (!conClip && !conFoto) return out;
  const opzClip = () => ({ regia: out.regia, pezzi: pezziDetti(out.regia, analisi), catalogo: clipLibreria, registro: registroStockLetto(), log,
    percorsi: Object.values(sceltaPerAI(libreriaStock(), registroStockLetto(), { formato: formatoGiro(), seme: String(process.env.CARTELLA || ''), conShop: conShop(), perGruppo: Infinity, totale: Infinity })).flat() });
  const opzFoto = async () => ({ regia: out.regia, pezzi: pezziDetti(out.regia, analisi), indice: indiceGalleria, log, usi: await usiMediaLetti(), riposo: (await import('./usi-media.mjs')).giorniRiposo(), verticale: formatoGiro() === '9:16', metafore: metaforeAttive(),
    nomi: [...nomiDelBrief(BRIEF_PIENO), ...nomiDellaCartella(job.nome || process.env.CARTELLA)], immagini: analisi.immagini || [] });
  const monta = (nuova) => { if (nuova && nuova !== out.regia) { const risultato = valida(nuova); out.regia = nuova; out.risultato = risultato; } };
  try {
    if (mixAcceso()) {
      const proposte = (await Promise.all([conClip && passaggio('clip', 'clip', (ai) => proponiClip({ ...opzClip(), chiedi: ai }), chiedi), conFoto && passaggio('galleria', 'foto', async (ai) => proponiFoto({ ...(await opzFoto()), chiedi: ai }), chiedi)])).flatMap((x) => x || []);
      monta(mettiNellaRegia(out.regia, mixNelVideo({ proposte, pezzi: pezziDetti(out.regia, analisi), regia: out.regia, log, prova: (p) => risolviRegia(perRegia(mettiNellaRegia(out.regia, p)), conFinti(analisi, p)).piano })));
      return out;
    }
    if (conClip) monta(await passaggio('clip', 'clip', (ai) => clipNelDiscorso({ ...opzClip(), chiedi: ai }), chiedi));
    if (conFoto) { const scelte = await passaggio('galleria', 'foto', async (ai) => fotoNelDiscorso({ ...(await opzFoto()), chiedi: ai }), chiedi); if (scelte?.length) monta(mettiNellaRegia(out.regia, scelte)); }
  } catch (e) { log('clip e foto della libreria non aggiunte', String(e.message).split('\n')[0]); }
  return out;
}
// clip e foto non sono ancora scaricate: per sapere dove cadono bastano segnaposto con la loro durata
function conFinti(analisi, proposte) {
  const durate = new Map(Object.values(catalogoMedia?.media || {}).map((s) => [chiaveLib(path.parse(s.percorso).name), s.video?.durata]));
  const finti = proposte.map((p, i) => ({ id: `finto${i}`, file: `finto${i}.mp4`, tipo: 'video', stock: true, soloImmagini: 'repertorio', durata: durate.get(chiaveLib(p.nome)) || 6, orient: 'v', ...(p.tipo === 'foto' ? { foto: { file: `finto${i}.jpg`, orient: 'v' } } : {}) }));
  return { ...analisi, fotoInserto: true, sorgenti: [...analisi.sorgenti, ...finti], stock: { ...analisi.stock, ...Object.fromEntries(proposte.map((p, i) => [chiaveStock(p.nome), `finto${i}`])) } };
}

// per i test (scripts/clip-discorso.test.mjs): il passaggio vero su un discorso, con libreria, catalogo e AI finti
export async function _mediaPerTest(analisi, regia, { catalogo, libreria, registro = {}, usi = {}, chiedi, brief = '', stile = 'blackden-v1' }) {
  await caricaMotoreUnico();
  elenchiLibreria.set(LIB_STOCK, libreria); registroStock = registro; catalogoMedia = catalogo; usiMedia = usi; stileSuMisura = null; BRIEF_PIENO = brief;
  _discorsoPerTest(analisi, regia, { brief, parametrico: stile });
  await preparaLibreria();
  const valida = (r) => risolviRegia(perRegia(r), analisi), out = { regia, risultato: valida(regia) };
  return aggiungiMedia(out, analisi, valida, chiedi);
}
export function _formatoPerTest(stile, brief = '') { const prima = [stileCorrente, BRIEF_PIENO]; [stileCorrente, BRIEF_PIENO] = [stile, brief]; try { return formatoGiro(); } finally { [stileCorrente, BRIEF_PIENO] = prima; } }
// per i test: il prompt di regia vero, con Drive finto (scripts/analista-regia.test.mjs)
export const _promptPerTest = (o) => promptRegia(o);
// blackden-v1 (10/12): la serie scelta nel brief («Serie: GOD MODE») nel prompt di regia, con struttura, durata e chiusura
export function sezioneSerie(brief = '') {
  const s = serieDalBrief(brief);
  if (!s) return '\n\n## SERIE\nIl brief non dice la serie: scegli tu la più adatta tra GOD MODE, FERMATELO e VALE I SOLDI? (sezione «Le 3 serie») e scrivila in `"serie"`.';
  const d = SERIE[s];
  return `\n\n## SERIE: ${s} (scelta da Denis)\nScrivi \`"serie": "${s}"\`. Durata ${d.durata[0]}–${d.durata[1]} s, obiettivo ${d.obiettivo}. Segui la struttura della serie (sezione «Le 3 serie»). Chiusura: ${d.chiusura}.${s === 'FERMATELO' ? ' Scrivi anche `"risposte_commenti"`: 3 risposte pronte per i commenti.' : ''}`;
}
// 11/12: gli stili parametrici (ParametricReel) usano la regia di Cinematico, il motore che blackden-v1 aveva sotto
// (scripts/stili/Cinematico.md, prove visive, B-roll alternati); cambia solo la composizione del render
export const motoreRegia = (stile) => (stile === 'ParametricReel' ? 'Cinematico' : stile);
function promptRegia({ modo, testoMateriale, regiaPrecedente }) {
  let p = fs.readFileSync(path.join(ROOT, 'scripts', 'prompt-regista.md'), 'utf8')
    .replace('{{GRAFICA}}', stileSuMisura ? promptSuMisura(stileSuMisura.grafica, stileSuMisura.testoAI, { stock: fontiStock().length > 0 && !(analisiCorrente && materialeProprio(analisiCorrente)),
      libreria: Object.values(libreriaPerAI()).flat().map((p) => path.parse(p).name) })
      : fs.readFileSync(path.join(ROOT, 'scripts', 'stili', `${motoreRegia(stileCorrente)}.md`), 'utf8').trim());
  // 12/12: la libreria di Denis in ogni motore (blackden, Kal Orizzontale…), non solo negli stili su misura con «B-roll stock: sì»
  if (!stileSuMisura?.grafica.stock && (regiaPrecedente || !clipAParte())) { const lib = promptLibreria(libreriaPerAI(), { conShop: conShop() }); if (lib) p += `\n\n${lib}`; }
  // zone.json (Denis 19/11, tassative): ogni «top» e ogni grafica del verticale le rispetta; lo script poi le fa rispettare comunque
  if (proveNelVideo()) p += `\n\n${PROMPT_PROVE}`;
  // 🧩 motore unico (11/12): le 4 grafiche di ParametricReel (stili/moduli.ts), con le regole anti-spam
  const E = stileCorrente === 'ParametricReel' && editorialeDi(stileParametrico);
  if (E) p += `\n\n${PROMPT_ETERNO(E)}`; else if (stileCorrente === 'ParametricReel') p += `\n\n${PROMPT_MODULI}`;
  if (vuoleMatrice(BRIEF_PIENO, stileSuMisura?.grafica)) p += '\n\n## 3 GANCI (Hook Matrix)\nDenis vuole tre aperture visive dello stesso video: la cifra (il tuo gancio), una prova visiva e una domanda. Scrivi in cima alla regia `"gancio_domanda": "<domanda o contrasto, al massimo 6 parole, con le parole di Denis>"` (es. «Vale davvero 40 €?»). Se puoi, metti almeno una prova visiva (vedi PROVE VISIVE) nel video.';
  if (vuoleSfida(BRIEF_PIENO)) p += `\n\n${PROMPT_SFIDA}`;
  p += sezioneSerie(BRIEF_PIENO);
  p += `\n\n## ${REGOLA_ZONE}\nNei video verticali scegli «top» e posizioni dentro queste zone, guardando nei fogli provino dove sta la faccia in quell'inquadratura.`;
  // 📘 Style Guide di itsblackden (Denis, 1/12: «le regole voglio che le segua il Regista»): intera, in ogni montaggio. L'AI la segue
  // per quello che sceglie lei (racconto, gancio, scritte, B-roll e prove visive, ritmo); colori, suono, export li fa lo script
  const guida = (() => { try { return fs.readFileSync(path.join(ROOT, 'STYLE-GUIDE.md'), 'utf8'); } catch { return ''; } })();
  if (guida) p += `\n\n## STYLE GUIDE DI DENIS (vale per ogni video)\nSeguila in tutto quello che decidi tu: struttura e hook (sulla prima frase, se c'è, una PROVA VISIVA come \`inserto\`: notizia, screenshot, grafico, foto del prodotto col prezzo), ritmo, B-roll che mostrano esattamente quello che Denis dice, testi con le sue parole e le cifre in numeri. Le parti su colore, audio, font ed export le applica lo script. Se una regola dello stile qui sopra dice altro sulla grafica, vince lo stile.\n\n${guida.replace(/^# .*\n/, '')}`;
  if (regiaPrecedente) {
    p += `\n\n## MODALITÀ CORREZIONE\nEsiste già un montaggio, questa è la sua regia:\n\`\`\`json\n${JSON.stringify(regiaPrecedente, null, 1)}\n\`\`\`\nDenis l'ha guardato e chiede queste modifiche:\n\n> ${CORREZIONE.replace(/\n/g, '\n> ')}\n\nParti da questa regia e applica SOLO quello che chiede, lasciando invariato il resto. I tempi li ricalcola lo script. Nella \`note\` elenca in breve cosa hai cambiato.${SOLO_GRAFICA ? '\n\nÈ una correzione SOLO GRAFICA: la `sequenza` (frasi, camere, B-roll, ordine) resta identica, lo script la rimette comunque com\'era. Cambia solo scritte, titoli, card, schermate e sottotitoli.' : ''}`;
  }
  // video senza voce con la sequenza dell'originale nello stile (Copiatore): si copia inquadratura per
  // inquadratura, stesse durate e stessa azione (Denis, 14/11: «nei video senza parlato copia frame per frame»)
  const sequenzaOriginale = /Sequenza dell'originale\s*:/i.test(stileSuMisura?.testoAI || '');
  if (sequenzaOriginale && (analisiCorrente?.frasi?.length || 0) < 3) {
    p += `\n\n## COPIA INQUADRATURA PER INQUADRATURA (video senza voce)\nLo stile contiene la «Sequenza dell'originale»: il video di riferimento inquadratura per inquadratura, con i secondi. Il montaggio la deve COPIARE: \`sequenza\` con lo STESSO numero di elementi \`{"broll": "<id>", "da": <s>, "dur": <s>}\`, nello stesso ordine, ogni \`dur\` UGUALE alla durata di quella inquadratura dell'originale (anche 0,4–0,5 s: è il ritmo dello stile). Per ogni inquadratura scegli nel girato (fogli provino) il momento che mostra la STESSA azione e la stessa inquadratura (es. «mano mostra il cavo vicino alla camera» → il momento in cui Denis mostra il cavo); \`da\` = l'istante esatto in cui l'azione è nel pieno, non l'attacco né lo stop della mano. Se un'azione dell'originale nel girato non c'è, usa quella più simile, senza saltare inquadrature e senza cambiarne la durata. Niente scritte se lo stile non le ha. In \`note\` scrivi per ogni inquadratura quale clip hai usato.`;
  }
  if (discorso && !regiaPrecedente) {
    const durata = discorso.durata;
    // cartelli a tutto schermo (Motion): pochi, uno ogni ~45 s (Manifestazioni, 21/10: 7 in 2 minuti erano troppi)
    const cartelli = stileSuMisura?.grafica.tipoTitoli === 'cartelli';
    const quante = cartelli ? Math.max(1, Math.min(4, Math.round(durata / 45))) : Math.max(3, Math.min(20, Math.round(durata / 20)));
    // stili senza scritte grandi (12K Quality): niente keywords da distribuire
    const scritte = !stileSuMisura || stileSuMisura.grafica.titoli
      ? `Il video dura circa ${Math.round(durata)} s: distribuisci ${cartelli ? 'al massimo' : 'circa'} ${quante} ${cartelli ? 'cartelli' : 'scritte grandi'} su tutta la durata (${cartelli ? 'uno ogni ~45 s' : 'una ogni ~20 s'}), sulle frasi più forti; questo vale più del numero indicato nella sezione Grafica.`
      : 'Questo stile non ha scritte grandi: in `keywords` solo il gancio.';
    const { conBroll } = discorso;
    p += `\n\n## MODALITÀ DISCORSO (regola di Denis: nella cartella c'è un solo video parlato)\nÈ un discorso di Denis: l'ORDINE resta il suo, ma il testo deve uscire sensato, conciso e lineare (Denis, 10/11: «non posso ripetere tre volte la stessa cosa»). ${SENZA_TAGLI ? '**SENZA TAGLI** (lo chiede Denis nel brief): il video resta INTERO' + (soloSilenzi(BRIEF_PIENO) ? ' (tolte solo le pause tra le frasi: nessuna frase e nessun pezzo di discorso si toglie)' : ', pause comprese') + '. Copia la sequenza qui sotto IDENTICA, tutti gli elementi, senza togliere niente e senza `da_parola`/`fino_a`; le regole qui sotto su cosa togliere NON valgono. Il tuo lavoro è solo la grafica dello stile. ' : ''}Parti da questa sequenza (lo script ha già tolto pause e false partenze evidenti):\n\`\`\`json\n"sequenza": ${JSON.stringify(discorso.sequenza)}\n\`\`\`\nOgni elemento è un pezzo di frase tra due respiri, corto apposta. **MAI togliere un pezzo in mezzo a una frase per accorciare** (Denis, 4/12: «invitati ad Israele, completamente, | vitto e alloggio» è un riassunto con le forbici, la frase esce rotta): una frase si tiene tutta o esce tutta, e un pezzo che finisce con la virgola o senza punto va col suo seguito. Copiala nella regia togliendo SOLO: le false partenze e le ripetizioni complete (lo stesso concetto detto due volte: tieni la versione più chiara, di solito l'ultima), le autocorrezioni («nel receiver, nel ricevitore»: resta solo la parola giusta), le frasi lasciate a metà e poi riprese, le code morte («quindi…», «niente», «boh») e le frasi INTERE che non aggiungono niente. Non riordinare (unica eccezione: il GANCIO, qui sotto), non aggiungere frasi che non sono nell'elenco, ${daAccorciare(discorso.durata, DURATA_BRIEF) ? `non togliere l'aggancio né la chiusura. **DURATA (dal brief): ${DURATA_BRIEF[0]}–${DURATA_BRIEF[1]} s**, il discorso ne dura ${Math.round(discorso.durata)}: dopo ripetizioni e inciampi togli anche le frasi INTERE meno importanti (dettagli secondari, esempi in più, divagazioni) finché ci stai, sempre in ordine e mai un pezzo in mezzo a una frase. Restano cos'è, i dati che contano (prezzo, pregi e difetti principali) e il verdetto, e il filo si deve seguire: un pezzo che finisce appeso («…perché», «…quindi») esce insieme alla sua continuazione o resta con lei.` : 'non togliere informazioni (un dato, un pregio o un difetto detti una volta sola restano), non togliere l\'aggancio né la chiusura; togli al massimo un terzo del discorso.'} Gli inciampi DENTRO un pezzo (stesso respiro, niente pausa) si tolgono con due campi sull'elemento, solo per false partenze, autocorrezioni e code morte, mai per accorciare il discorso: \`"da_parola": "<prime parole da tenere>"\` fa partire il pezzo da lì (toglie una falsa partenza: «anche se anche completely black non è male» → \`"da_parola": "anche completely"\`), \`"fino_a": "<ultime parole da tenere>"\` lo chiude lì (toglie una coda poi ridetta: «in carica nel receiver,» seguito da «nel ricevitore ed è qui» → \`"fino_a": "carica"\`). Scrivi le parole esattamente come nel testo del pezzo. Controlla una per una le coppie di pezzi vicini: se il secondo ridice o corregge il primo (stessa parola in italiano e in inglese, stesso soggetto ripreso, «cioè», «anzi»), uno dei due esce. **GANCIO (regola di Denis): i primi 2 secondi decidono tutto.** Se più avanti c'è un pezzo più forte dell'apertura (il prezzo, un dato che sorprende, il verdetto, una promessa: «a 50€ vi portate a casa un mic semi-professionale»), scrivi in cima alla regia \`"gancio": "<frase>"\` (o più pezzi di fila, nell'ordine in cui vanno detti, se l'apertura giusta è fatta di due frasi: \`"gancio": ["F006","F007","F003"]\`, es. «cos'è» + «dove lo trovi»): lo script li porta in apertura e non li ripete dopo. Se il pezzo comincia con una parola che rimanda a prima («perché», «quindi», «e»…), sull'elemento metti \`"da_parola"\` sulla parte forte («a 50€»). Se il pezzo prima lo introduceva («il prezzo è ultra competitivo perché»), toglilo. Il resto del discorso deve continuare a filare. Se l'apertura di Denis è già la frase più forte, niente \`gancio\`.${vuoleTreGanci(BRIEF_PIENO) ? ' **3 GANCI** (lo chiede Denis): scrivi anche \`"ganci_alternativi": [<gancio 2>, <gancio 3>]\` con due aperture DIVERSE da quella scelta (ognuna una frase o una lista di frasi di fila, stesse regole del gancio): verranno montate due versioni in più del video, una per apertura.' : ''} Scrivi \`testo_montato\` con le frasi rimaste (il gancio per primo) e rileggilo: nessun concetto due volte, nessuna frase monca, il filo si segue. In \`note\` elenca le frasi tolte e perché. Poi la grafica dello stile (sezione Grafica): \`titolo\`, \`soggetto\`, \`copertina\`, \`enfasi\` se lo stile ha l'apertura a lettere enormi (sulle prime parole del discorso), le \`keywords\` con le regole dello stile e, se lo stile ha il bianco e nero nei momenti, \`"bn": true\` su qualche elemento della sequenza${stileSuMisura?.grafica.fumo || stileSuMisura?.grafica.stock ? '; se la sezione Grafica li prevede, puoi aggiungere agli elementi anche `fumo`, `stock` e `inserto` (sempre con la stessa `frase`)' : ''}. ${scritte} ${stileSuMisura?.grafica.cornice === 'reazione' && analisiCorrente?.sorgenti?.some((s) => s.reazione) ? 'Nella cartella ci sono le clip dell\'altro creator a cui Denis risponde (vedi Sorgenti, con cosa dicono e quando): mettile come `"inserto": "<id>", "inserto_da": <secondi>` sulle frasi in cui Denis ne parla, le cita o le commenta, come dice la sezione Grafica; anche le immagini (screenshot, copertina) come `inserto`. Le clip "DA GUARDARE IN SILENZIO" invece vanno con `"guarda": "<id>"` (e `"guarda_da"`) sulla frase subito prima del silenzio in cui Denis la guarda (vedi i silenzi elencati in Sorgenti), una per silenzio. Usale TUTTE almeno una volta. Ignora le regole su durata, scaletta e scelta delle frasi.' : conBroll ? 'Nella cartella ci sono anche dei B-roll di Denis (vedi Sorgenti e fogli provino): mettili sopra la voce aggiungendo all\'elemento `"broll": "<id>", "da": <secondi>` (stessa `frase`), dove mostrano quello che dice in quel momento, ' + (motoreRegia(stileCorrente) === 'Cinematico' ? 'ALTERNANDO Denis alla scrivania e i B-roll del prodotto in modo coerente (stile Cinematico, 10/11): circa metà del video sui B-roll, pezzi da 2–4 s, sulle frasi che descrivono il prodotto, le sue parti e cosa fa; Denis in volto su aggancio, opinioni, confronti e verdetto; mai due B-roll uguali di fila, riusa la stessa clip solo da un momento diverso ("da")' : 'circa uno ogni 8–12 s') + ', mai sull\'aggancio né sulla chiusura: usali TUTTI almeno una volta (anche le registrazioni dello schermo e le immagini, come `inserto`). Le regole sui B-roll valgono (niente bocca che parla, non riusare lo stesso momento); ignora quelle su durata, scaletta e scelta delle frasi.' : 'Ignora le regole su durata, scaletta, inquadrature e B-roll.'} \`scaletta\` = i 3–6 temi del discorso.`;
  }
  if (musicaElevenLabs(richiestaMusica(BRIEF_PIENO))) {
    p += `\n\n## Musica (generata su misura)\nLa musica di questo video si genera con ElevenLabs. Scrivi in cima alla regia \`"musica_prompt"\`: una descrizione IN INGLESE (max 400 caratteri) di un brano strumentale di sottofondo adatto al tema e al tono di QUESTO video: genere, mood, BPM, strumenti principali, energia costante e semplice sotto la voce. Niente voce né cori, niente nomi di artisti o canzoni. Es. "Minimal warm lo-fi hip hop, 85 BPM, soft Rhodes piano, mellow bass, light vinyl crackle, calm and focused, instrumental, no vocals, steady background for a spoken product review".`;
  } else if (catalogoMusica && Object.keys(catalogoMusica).length) {
    p += `\n\n## Musica\nDenis vuole la musica sotto la voce (bassa, scende quando parla). Scegli il brano più adatto al tono e al ritmo di QUESTO video e scrivilo nel campo \`"musica"\` in cima alla regia (il nome esatto, tra virgolette): energico e veloce per prodotti, tech e ritmo serrato; morbido e lento per racconti, riflessioni e discorsi seri; mai un brano allegro su un argomento serio.\n${descriviCatalogo(catalogoMusica)}`;
  }
  // 🧬 DNA del gusto (16/11): le preferenze di Denis imparate dai suoi 👍/👎 (squadra Den, scripts/dna.mjs),
  // lette da Drive (privato): valgono per tutti gli stili, ma lo stile scelto e il brief vincono
  const dna = dnaGusto();
  if (dna && !regiaPrecedente) p += `\n\n## Gusto di Denis (DNA)\nImparato dai video che ha votato. Vale per TUTTI gli stili: usalo per le scelte che lo stile e il brief lasciano libere (inquadrature, ritmo, quali frasi tenere, scritte, musica). Se va contro lo stile o il brief, vincono stile e brief.\n${dna}`;
  const formula = regiaPrecedente ? '' : formulaStile();
  if (formula) p += `\n\n## Formula di questo stile (dai numeri dei video di Denis)\nL'📊 Analista l'ha ricavata da retention, punti di abbandono e numeri dei suoi video migliori in questo stile: seguila per gancio, struttura, ritmo, durata e schermate, dentro le regole dello stile. Se va contro il brief, vince il brief.\n${formula}`;
  // 📊 regole generali dell'Analista (3/12): lette da Drive come il DNA, ignorate se il file non c'è; non nelle correzioni
  if (!regiaPrecedente) p += sezioneAnalista(regoleNumeri());
  // discorso: fogli provino solo dei B-roll, se ci sono
  const fogliDaLeggere = !discorso || discorso.conBroll;
  p += modo === 'claude'
    ? `\n\n## Come consegnare\n${!fogliDaLeggere ? 'Scrivi' : 'Leggi i fogli provino con lo strumento Read, tutti nello stesso turno (letture in parallelo), poi scrivi'} la regia con lo strumento Write in \`work/regia.json\` e rispondi con 3 righe di riepilogo.`
    : `\n\n## Come consegnare\n${!fogliDaLeggere ? '' : 'I fogli provino sono allegati in ordine, ognuno preceduto dal suo nome. '}Rispondi SOLO con il JSON della regia.`;
  return `${p}\n\n---\n\n${testoMateriale}\n`;
}

const consumi = { ai: null, groqSec: 0, stima: null };

// Stima prima dell'invio, per Claude: testo ≈ 1 token ogni 3,5 caratteri; immagini come le
// conta Claude (lato lungo ridotto a 1568 px, token ≈ pixel / 750). È il peso di UN passaggio:
// Claude Code rilegge il contesto a ogni passaggio, quindi il totale reale è più alto.
function stimaToken(testo, fogli) {
  let immagini = 0;
  for (const f of fogli) {
    try {
      const [w, h] = run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path.join(ROOT, f)])
        .trim().split(',').map(Number);
      const s = Math.min(1, 1568 / Math.max(w, h));
      immagini += Math.round((w * s * h * s) / 750);
    } catch { immagini += 1800; }
  }
  return { testo: Math.round(testo.length / 3.5), immagini, totale: Math.round(testo.length / 3.5) + immagini };
}

function regiaConClaude(prompt) {
  const modello = process.env.REGISTA_MODEL || 'sonnet';
  fs.rmSync(path.join(WORK, 'regia.json'), { force: true });
  // Claude Code si installa solo quando serve (con Gemini principale di solito non serve)
  const c = spawnSync('claude', ['--version'], { encoding: 'utf8', shell: process.platform === 'win32' });
  if (c.error || c.status !== 0) {
    log('installo Claude Code');
    run('npm', ['install', '-g', '@anthropic-ai/claude-code'], { stdio: 'inherit', shell: process.platform === 'win32' });
  }
  // il testo lungo passa da stdin: niente limiti di lunghezza della riga di comando
  const r = spawnSync('claude', ['-p', 'Segui le istruzioni e usa il materiale ricevuti in input.', '--model', modello,
    '--allowedTools', 'Read,Write', '--output-format', 'json'], {
    cwd: ROOT, encoding: 'utf8', input: prompt, stdio: ['pipe', 'pipe', 'pipe'], timeout: 30 * 60 * 1000, maxBuffer: 1 << 26,
  });
  let j = {};
  try { j = JSON.parse(r.stdout || '{}'); } catch { /* output non JSON */ }
  if (r.status !== 0 || j.is_error) {
    const motivo = String(j.result || r.stderr || r.stdout || r.error?.message || '').trim().slice(-400);
    throw new Error(`Claude non ha risposto (codice ${r.status}): ${motivo}`);
  }
  log('Claude:', String(j.result || '').slice(-1500));
  registra({ fase: 'regia', ...voceClaude(j, modello), ms: j.duration_ms || 0 });
  const u = j.usage || {};
  consumi.ai = {
    chi: 'Claude', modello: Object.keys(j.modelUsage || {}).join('+') || modello,
    input: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0),
    output: u.output_tokens || 0, usd: j.total_cost_usd, turni: j.num_turns,
  };
  return JSON.parse(fs.readFileSync(path.join(WORK, 'regia.json'), 'utf8'));
}

// flash = veloce, ottima visione, limiti alti (predefinito) · pro = ragiona meglio, limiti più bassi
// ---------- Gemini: rotazione dei modelli secondo i limiti del piano gratuito ----------
// Sul piano gratuito ogni modello Flash ha i SUOI limiti: 20 richieste al giorno e 5 al
// minuto (visto il 18/10: 3.8 Flash a 21/20, gli altri Flash quasi intatti). Ruotando i
// Flash completi si hanno ~80 regie al giorno di qualità piena; i Flash Lite (500 al giorno,
// ma meno bravi a costruire un racconto) solo come riserva, poi Claude. L'elenco arriva da
// Google (ListModels), così i modelli nuovi entrano da soli. GEMINI_MODELLI="a,b,c" lo forza.
const GEMINI_BASE = () => process.env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta';
const attesa = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const nomeBreveGemini = (m) => m.replace(/^gemini-/, '').replace(/-preview$/, '').split('-')
  .map((x) => (/^\d/.test(x) ? x : x[0].toUpperCase() + x.slice(1))).join(' ');

export function ordinaModelliGemini(nomi, scelta = 'flash') {
  const versione = (n) => Number((/^gemini-(\d+(?:\.\d+)?)/.exec(n) || [])[1] || 0);
  const tipo = (n) => (/^gemini-\d+(?:\.\d+)?-flash-lite(-preview)?$/.test(n) ? 'lite'
    : /^gemini-\d+(?:\.\d+)?-flash(-preview)?$/.test(n) ? 'flash' : /^gemini-\d+(?:\.\d+)?-pro(-preview)?$/.test(n) ? 'pro' : null);
  // un solo nome per versione: la versione stabile batte la preview
  const scegli = (t) => {
    const perVersione = new Map();
    for (const n of nomi.filter((x) => tipo(x) === t)) {
      const v = versione(n), prima = perVersione.get(v);
      if (!prima || (prima.endsWith('-preview') && !n.endsWith('-preview'))) perVersione.set(v, n);
    }
    return [...perVersione.entries()].sort((x, y) => y[0] - x[0]).map(([, n]) => n);
  };
  const lista = [...scegli('flash').slice(0, 4), ...scegli('lite').slice(0, 2)];
  return scelta === 'pro' ? [...scegli('pro').slice(0, 1), ...lista] : lista;
}

async function modelliGemini(headers) {
  if (process.env.GEMINI_MODELLI) return process.env.GEMINI_MODELLI.split(',').map((x) => x.trim()).filter(Boolean);
  try {
    const r = await fetchRiprova(`${GEMINI_BASE()}/models?pageSize=200`, { headers }, 2);
    if (r.ok) {
      const nomi = ((await r.json()).models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => m.name.replace(/^models\//, ''));
      const lista = ordinaModelliGemini(nomi, process.env.GEMINI_MODEL);
      if (lista.length) return lista;
    }
  } catch (e) { log('elenco dei modelli Gemini non disponibile', e.message); }
  return ['gemini-flash-latest', 'gemini-flash-lite-latest'];
}

// Una chiamata a un modello. 90 s e un solo retry: un modello fermo non tiene il giro per 15 minuti.
// Limite del giorno (PerDay) → si ricorda per tutto il run e non si richiama;
// limite al minuto → si aspetta quanto dice Google e si riprova una volta; sovraccarico → un retry.
// 11/12 (Step 2, fail-fast): un modello che va in timeout NON si riprova (nei giri del 11/12 il secondo tentativo
// è sempre scaduto anche lui: 95 s buttati), si passa subito al modello dopo. Il retry resta solo per gli errori
// di rete veloci (connessione caduta), che di solito al secondo giro passano.
export const GEMINI_TIMEOUT_MS = 90_000;
// 28/12: due riprove con l'attesa che raddoppia (2 s, 4 s) invece di una dopo 5 s; un po' di caso evita che più macchine riprovino insieme
export const GEMINI_TENTATIVI = 3;
export const attesaRiprova = (tentativo, caso = Math.random()) => Math.round(2000 * 2 ** (tentativo - 1) * (1 + caso / 4));
// budget dell'intera fase regia (tutti i modelli + rilettura): era 8 minuti (7:40 il 11/12 con un modello fermo)
export const TETTO_REGIA_MS = 5 * 60 * 1000;
// la rilettura parte solo se nel budget restano almeno 60 s, e ha un solo tentativo
export const RILETTURA_MIN_MS = 60_000;
// spenta di base (Denis 11/12): si riaccende solo con REGISTA_RILETTURA=1
export const riletturaAccesa = (env = process.env) => env.REGISTA_RILETTURA === '1';
// Ogni attesa di un'AI (riuscita, timeout, errore, saltata) finisce qui e nel riepilogo tempi: niente fallback silenziosi.
// Solo modello, esito, secondi e motivo tecnico: niente testi (il log è pubblico).
export const ATTESE_AI = [];
export function segnaAttesaAI({ fase: f, modello, esito, ms = 0, motivo = '', poi = null }) {
  const e = { fase: f, modello, esito, attesa_s: +(ms / 1000).toFixed(1), ...(motivo ? { motivo: String(motivo).slice(0, 160) } : {}), ...(poi ? { poi } : {}) };
  ATTESE_AI.push(e);
  // telemetria: la fase va sulla chiamata appena pagata; quelle senza risposta si segnano qui (spenta, saltata e budget non sono mai partite)
  if (!daiFase(f, modello, esito === 'ok' ? null : motivo) && !['ok', 'spenta', 'saltata', 'budget'].includes(esito)) {
    registra({ fase: f, servizio: 'gemini', modello, esito, ms, motivo: e.motivo, ...(poi ? { poi } : {}), ...(f === 'regia' && ['timeout', 'superata'].includes(esito) && consumi.stima?.esatta ? { inputMandato: consumi.stima.totale } : {}) });
  }
  log(`[ai] ${JSON.stringify(e)}`);
  return e;
}
export function rigaAttese(attese = ATTESE_AI) {
  return attese.map((e) => `${e.fase} ${nomeBreveGemini(e.modello)} ${e.esito} ${Math.round(e.attesa_s)} s${e.poi ? ` → ${nomeBreveGemini(e.poi)}` : ''}`).join(', ');
}
export const esitoDaMotivo = (motivo = '') => (/timeout|non risponde/i.test(motivo) ? 'timeout' : /tempo massimo|budget/i.test(motivo) ? 'budget' : 'errore');
const TETTO_DIDASCALIE_MS = 4 * 60 * 1000;
export const DIDASCALIE_MODELLI = 4;
const modelliGiornoFinito = new Set();
// credito prepagato finito (27/11: 429 «Your prepayment credits are depleted» su tutti i modelli per un giorno intero,
// letto come «limite al minuto»: ogni regia aspettava e riprovava 6 modelli, poi Claude). Vale per tutta la chiave
// (quella a pagamento), non per la gratuita: si ricorda la chiave, non il modello.
export const CREDITO_FINITO = /prepay|credits? (are|is|have been) depleted/i;
export const MOTIVO_CREDITO = 'credito finito (ricaricalo su AI Studio)';
const chiaviSenzaCredito = new Set();
export function azzeraQuoteGiorno() { modelliGiornoFinito.clear(); chiaviSenzaCredito.clear(); }
export function segnaQuotaGiorno(modello) { if (modello) modelliGiornoFinito.add(modello); }
export function quotaGiornoFinita(modello) { return modelliGiornoFinito.has(modello); }
export async function chiamaGemini(modello, body, headers, opzioni = {}) {
  const chiave = headers?.['x-goog-api-key'] || '';
  if (chiaviSenzaCredito.has(chiave)) return { motivo: MOTIVO_CREDITO, credito: true };
  if (quotaGiornoFinita(modello)) return { motivo: 'richieste del giorno finite' };
  const url = `${GEMINI_BASE()}/models/${modello}:generateContent`;
  const scadenza = opzioni.scadenza || 0;
  const tentativi = opzioni.tentativi || GEMINI_TENTATIVI;
  for (let tentativo = 1; tentativo <= tentativi; tentativo++) {
    if (scadenza && Date.now() + 1000 >= scadenza) return { motivo: 'tempo massimo del giro finito' };
    const timeout = Math.min(opzioni.timeoutMs || GEMINI_TIMEOUT_MS, scadenza ? scadenza - Date.now() : GEMINI_TIMEOUT_MS);
    let r, testo;
    const t = Date.now();
    const limite = AbortSignal.timeout(timeout);
    try {
      r = await fetch(url, { method: 'POST', headers: { connection: 'close', ...headers }, body, signal: opzioni.signal ? AbortSignal.any([opzioni.signal, limite]) : limite });
      // il corpo si legge qui, dentro lo stesso limite: una risposta che si ferma a metà conta come timeout, non come regia sbagliata
      testo = await r.text();
    } catch (e) {
      if (opzioni.signal?.aborted) return { motivo: 'superata da un altro modello', superata: true };
      // timeout: il modello è lento, non instabile → niente secondo tentativo (fail-fast)
      if (e?.name === 'TimeoutError' || /timeout/i.test(e?.message || '')) return { motivo: `non risponde (timeout ${Math.round(timeout / 1000)} s)`, timeout: true, ms: Date.now() - t };
      if (tentativo === tentativi) return { motivo: `non risponde (${e.message}${e.cause?.code ? ` ${e.cause.code}` : ''})` };
      await attesa(attesaRiprova(tentativo)); continue;
    }
    if (r.ok) {
      let j = {};
      try { j = JSON.parse(testo); } catch { /* lo dice chi legge la risposta */ }
      registra({ servizio: 'gemini', modello: j.modelVersion || modello, chiesto: modello, ms: Date.now() - t, ...tokenGemini(j.usageMetadata), gratis: process.env.REGISTA_GRATIS === '1' || (chiave === process.env.GEMINI_API_KEY_GRATIS && chiave !== process.env.GEMINI_API_KEY) });
      return { risposta: new Response(testo, { status: r.status, headers: { 'content-type': 'application/json' } }) };
    }
    if (r.status === 402 || (r.status === 429 && CREDITO_FINITO.test(testo))) { chiaviSenzaCredito.add(chiave); return { motivo: MOTIVO_CREDITO, credito: true }; }
    if (r.status === 429) {
      if (/PerDay/i.test(testo)) { segnaQuotaGiorno(modello); return { motivo: 'richieste del giorno finite' }; }
      const ritardo = Number((/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(testo) || [])[1] || 20);
      const entro = !scadenza || Date.now() + ritardo * 1000 < scadenza;
      if (tentativo === 1 && tentativi > 1 && ritardo <= 65 && entro) { log(`Gemini ${modello}: limite al minuto, aspetto ${Math.ceil(ritardo)} s`); await attesa(ritardo * 1000 + 500); continue; }
      return { motivo: 'limite al minuto' };
    }
    if (r.status >= 500) {
      if (tentativo < tentativi) { log(`Gemini ${modello}: ${r.status}, riprovo ${tentativo}/${tentativi - 1}`); await attesa(attesaRiprova(tentativo)); continue; }
      return { motivo: `sovraccarico (${r.status})` };
    }
    return { motivo: r.status === 404 ? 'modello non disponibile' : `errore ${r.status}: ${testo.slice(0, 200)}` };
  }
  return { motivo: 'non risponde' };
}

// 28/12: modelli «a scaletta». Dai log dal 10 al 28/12: 43 regie riuscite di 3.8 Flash in 16–81 s (metà entro 37, 9 su 10 entro 54) e 5 ferme fino al
// timeout di 90 s; il secondo modello, chiamato dopo, rispondeva in 20–30 s. Se il primo tarda oltre la soglia si chiede anche al secondo SENZA
// chiudere il primo: vince chi arriva prima, l'altro si annulla. Un errore (503, limite) fa partire subito il prossimo.
// Nota: dall'8/10/2026 Google gira le richieste di gemini-3.7-flash a 3.8 Flash (pagina «deprecations»): il secondo è un altro tentativo dello
// stesso modello, il primo modello davvero diverso è 3.6. Quale ha risposto lo dice modelVersion.
export async function chiamaAScaletta(modelli, body, headers, { soglia, alProssimo = () => {}, ...opzioni }) {
  const persi = [], corse = [];
  let i = 0, chiuso = false, timer = null;
  return new Promise((ok) => {
    const chiudi = (r) => { chiuso = true; clearTimeout(timer); for (const c of corse) if (c.viva) c.ferma.abort(); ok({ ...r, persi, provati: i }); };
    const parti = () => {
      clearTimeout(timer);
      const c = { modello: modelli[i++], ferma: new AbortController(), t: Date.now(), viva: true };
      corse.push(c);
      if (i < modelli.length) timer = setTimeout(() => { alProssimo({ da: c.modello, a: modelli[i], motivo: `ancora niente dopo ${Math.round(soglia / 1000)} s`, insieme: true }); parti(); }, soglia);
      chiamaGemini(c.modello, body, headers, { ...opzioni, signal: c.ferma.signal }).catch((e) => ({ motivo: `non risponde (${e.message})` })).then((esito) => {
        if (chiuso) return;
        c.viva = false;
        const ms = Date.now() - c.t;
        if (esito.risposta) {
          for (const x of corse) if (x.viva) persi.push({ modello: x.modello, esito: 'superata', ms: Date.now() - x.t, motivo: `lenta, ha risposto prima ${c.modello}`, poi: c.modello });
          return chiudi({ modello: c.modello, esito, ms });
        }
        const dopo = esito.credito ? null : modelli[i] || null;
        persi.push({ modello: c.modello, esito: esitoDaMotivo(esito.motivo), ms, motivo: esito.motivo, poi: dopo || corse.find((x) => x.viva)?.modello || null });
        if (esito.credito) return chiudi({ modello: c.modello, esito, ms });
        if (dopo) { alProssimo({ da: c.modello, a: dopo, motivo: esito.motivo }); parti(); } else if (!corse.some((x) => x.viva)) chiudi({ modello: c.modello, esito, ms });
      });
    };
    parti();
  });
}
// la soglia si adatta: 85% delle ultime regie di quel modello + 10%, tra 40 e 70 s; con meno di 8 misure 55 s
export const SOGLIA_BASE_MS = 55_000;
export function sogliaRiserva(secondi = []) {
  const v = secondi.filter((x) => x > 0).sort((a, b) => a - b);
  if (v.length < 8) return SOGLIA_BASE_MS;
  return Math.round(Math.min(70, Math.max(40, v[Math.floor((v.length - 1) * 0.85)] * 1.1)) * 1000);
}
// secondi delle ultime 30 regie per modello, su Drive accanto ai registri (solo numeri). Se Drive non risponde vale la soglia di base
const FILE_LATENZE = ['12 · Risorse', '_registri', 'latenze-gemini.json'];
const leggiLatenze = () => new Promise((ok) => execFile('rclone', ['cat', remote(...FILE_LATENZE)], { timeout: 10_000 }, (e, out) => { try { ok(e ? {} : JSON.parse(out) || {}); } catch { ok({}); } }));
// contano anche le corse superate e i timeout (coi secondi aspettati): senza, resterebbero solo le veloci e la soglia scenderebbe da sola
export function aggiungiLatenze(latenze, corse) {
  const nuove = { ...latenze };
  for (const { modello, ms } of corse) nuove[modello] = [...(nuove[modello] || []), Math.round(ms / 1000)].slice(-30);
  return nuove;
}
function salvaLatenze(latenze, corse) {
  if (!process.env.GITHUB_ACTIONS) return;
  try {
    const f = path.join(WORK, 'latenze-gemini.json');
    fs.writeFileSync(f, JSON.stringify(aggiungiLatenze(latenze, corse)));
    inSottofondo('rclone', ['copyto', f, remote(...FILE_LATENZE)]);
  } catch (e) { log('tempi di Gemini non salvati', String(e.message).split('\n')[0]); }
}

async function regiaConGemini(prompt, fogli, valida, chiave = process.env.GEMINI_API_KEY) {
  const parts = [{ text: prompt }];
  for (const f of fogli) {
    parts.push({ text: `Foglio provino ${f}:` });
    parts.push({ inline_data: { mime_type: 'image/jpeg', data: fs.readFileSync(path.join(ROOT, f)).toString('base64') } });
  }
  const contents = [{ role: 'user', parts }];
  const headers = { 'content-type': 'application/json', 'x-goog-api-key': chiave };
  const modelli = await modelliGemini(headers);
  log(`Gemini: modelli in ordine ${modelli.join(', ')}`);
  const latenzeP = leggiLatenze();
  // conteggio esatto prima dell'invio: countTokens non consuma le richieste di generazione
  try {
    const c = await fetchRiprova(`${GEMINI_BASE()}/models/${modelli[0]}:countTokens`, { method: 'POST', headers, body: JSON.stringify({ contents }) }, 2);
    if (c.ok) { const t = (await c.json()).totalTokens; consumi.stima = { totale: t, esatta: true }; log(`Gemini: ${t} token da inviare`); }
  } catch (e) { log('conteggio token Gemini non riuscito', e.message); }
  const generationConfig = { responseMimeType: 'application/json', temperature: 0.4 };
  const leggi = async (risposta, modello) => {
    const j = await risposta.json();
    const testo = (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('');
    const u = j.usageMetadata || {};
    const prima = consumi.ai?.chi === 'Gemini' ? consumi.ai : { input: 0, output: 0 };
    consumi.ai = { chi: 'Gemini', modello: j.modelVersion || modello, input: prima.input + (u.promptTokenCount || 0), output: prima.output + (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) };
    return { testo, regia: JSON.parse(testo.replace(/^```(?:json)?\s*|\s*```$/g, '')) };
  };
  // difetti del racconto che il controllo automatico trova (ordine rimescolato, frasi staccate,
  // chiusura a metà): Gemini rilegge la sua regia con l'elenco e la riscrive, una volta sola
  // Nelle CORREZIONI l'ordine nuovo è quello che chiede Denis (19/11, Skill: «apri con cos'è la skill» → la rilettura
  // lo considerava un difetto e rimetteva l'ordine di prima): lì «ordine del discorso» non è un difetto
  const difetti = (r) => (r.avvisi || []).filter((a) => (CORREZIONE ? /staccata|lasciata a metà|apertura|finisce a metà|finisce senza punto/ : /ordine del discorso|staccata|lasciata a metà|apertura|finisce a metà|finisce senza punto/).test(a));
  const scadenza = Date.now() + TETTO_REGIA_MS;
  let motivo = 'nessun modello';
  const latenze = await latenzeP;
  // Flash Lite sceglie le clip molto peggio (CapCut, 27/10: tutti i Flash in 503, regia fatta dal
  // Lite, clip sballate). Se i Flash pieni sono solo sovraccarichi, prima del Lite si aspetta un
  // minuto e si riprova il migliore, una volta sola
  const coda = [...modelli];
  let ripreso = false;
  for (let i = 0; i < coda.length; i++) {
    const modello = coda[i];
    if (Date.now() >= scadenza) { motivo = 'tempo massimo del giro finito'; segnaAttesaAI({ fase: 'regia', modello, esito: 'budget', motivo: `budget regia di ${TETTO_REGIA_MS / 60000} min finito` }); break; }
    if (/lite/i.test(modello) && !ripreso && /sovraccarico/.test(motivo) && !/lite/i.test(modelli[0]) && Date.now() + 90000 < scadenza) {
      ripreso = true;
      log(`Gemini: Flash sovraccarichi, aspetto 60 s e riprovo ${modelli[0]} prima di ${modello}`);
      await fase(job.nome, `⏳ Gemini sovraccarico: aspetto un minuto e riprovo ${nomeBreveGemini(modelli[0])} invece del Lite`, 'regia');
      await attesa(60000);
      coda.splice(i, 0, modelli[0]);
      i--;
      continue;
    }
    if (quotaGiornoFinita(modello)) {
      motivo = 'richieste del giorno finite';
      log(`Gemini ${modello}: richieste del giorno finite, salto`);
      continue;
    }
    // solo i Flash pieni in fila stanno sulla scaletta: Pro pensa più a lungo (si chiederebbe sempre anche a Flash), i Lite restano l'ultima riserva
    const pieno = (m) => /flash/.test(m) && !/lite/i.test(m);
    let fino = i + 1;
    if (pieno(modello)) while (fino < coda.length && pieno(coda[fino]) && !quotaGiornoFinita(coda[fino])) fino++;
    const scala = await chiamaAScaletta(coda.slice(i, fino), JSON.stringify({ contents, generationConfig }), headers, {
      scadenza, soglia: sogliaRiserva(latenze[modello]),
      alProssimo: ({ da, a, motivo: perche, insieme }) => {
        log(`Gemini ${da}: ${perche} → ${insieme ? 'chiedo anche a' : 'provo'} ${a}`);
        fase(job.nome, `⏳ Gemini ${nomeBreveGemini(da)}: ${perche}, ${insieme ? 'chiedo anche a' : 'uso'} ${nomeBreveGemini(a)}`, 'regia');
      },
    });
    const { esito, modello: chi } = scala;
    const persi = esito.risposta ? scala.persi : scala.persi.slice(0, -1); // l'ultimo errore si scrive sotto, col modello che viene dopo
    for (const p of persi) segnaAttesaAI({ fase: 'regia', ...p });
    i += scala.provati - 1;
    if (esito.risposta) {
      try {
        let { testo, regia } = await leggi(esito.risposta, chi);
        segnaAttesaAI({ fase: 'regia', modello: chi, esito: 'ok', ms: scala.ms });
        salvaLatenze(latenze, [{ modello: chi, ms: scala.ms }, ...scala.persi.filter((p) => p.esito !== 'errore')]);
        let risultato = valida(regia);
        // discorso: la sequenza è fissa (la decide lo script), una rilettura sprecherebbe una richiesta
        const problemi = discorso ? [] : difetti(risultato);
        if (problemi.length && !riletturaAccesa()) {
          // Denis 11/12 (Step 2): in 6 giri su 6 la rilettura non ha mai tolto un difetto (4 timeout, 2 risposte con gli
          // stessi difetti) e costava 60–185 s. Spenta di base, nessuna chiamata AI; REGISTA_RILETTURA=1 la riaccende
          segnaAttesaAI({ fase: 'rilettura', modello: chi, esito: 'spenta', motivo: `spenta di base (REGISTA_RILETTURA=1 la riaccende), difetti tenuti: ${problemi.length}` });
        } else if (problemi.length) {
          log(`Gemini: rilettura della regia (${problemi.join(' | ')})`);
          await fase(job.nome, `✍️ Rileggo la regia: ${problemi.length} punt${problemi.length === 1 ? 'o' : 'i'} da sistemare nel racconto`, 'regia');
          // senza i fogli: la rilettura è solo sul testo, e con le immagini andava in timeout
          const soloTesto = contents.map((c) => ({ ...c, parts: (c.parts || []).filter((p) => p.text) }));
          const correzione = [...soloTesto, { role: 'model', parts: [{ text: testo }] }, { role: 'user', parts: [{ text:
            `Il controllo automatico del tuo montaggio ha trovato:\n- ${problemi.join('\n- ')}\n`
            + 'Riscrivi la regia COMPLETA correggendo questi punti: ordine del discorso di Denis, frasi che rimandano a prima messe dopo ciò a cui si riferiscono, frasi lasciate a metà seguite dalla loro continuazione, apertura che si capisce da sola, chiusura su una frase che finisce col punto. Stesse regole, stesso formato JSON.' }] }];
          // fail-fast (11/12): un solo tentativo e solo se il budget della fase lo permette; se no si tiene la regia
          // com'è, e lo si scrive (niente salti silenziosi)
          const resta = scadenza - Date.now();
          if (resta < RILETTURA_MIN_MS) {
            segnaAttesaAI({ fase: 'rilettura', modello: chi, esito: 'saltata', motivo: `budget regia: restano ${Math.round(resta / 1000)} s (servono ${RILETTURA_MIN_MS / 1000})` });
          } else {
            const tRil = Date.now();
            const esito2 = await chiamaGemini(chi, JSON.stringify({ contents: correzione, generationConfig }), headers, { scadenza, tentativi: 1 });
            if (esito2.risposta) {
              try {
                const nuova = await leggi(esito2.risposta, chi);
                const r2 = valida(nuova.regia);
                segnaAttesaAI({ fase: 'rilettura', modello: chi, esito: 'ok', ms: Date.now() - tRil });
                log(`Gemini: dopo la rilettura ${difetti(r2).length} difetti (prima ${problemi.length})`);
                if (difetti(r2).length < problemi.length) ({ regia, risultato } = { regia: nuova.regia, risultato: r2 });
              } catch (e) { segnaAttesaAI({ fase: 'rilettura', modello: chi, esito: 'errore', ms: Date.now() - tRil, motivo: `non usabile: ${e.message}` }); }
            } else {
              segnaAttesaAI({ fase: 'rilettura', modello: chi, esito: esitoDaMotivo(esito2.motivo), ms: Date.now() - tRil, motivo: esito2.motivo });
              log(`rilettura non riuscita: ${esito2.motivo} · tengo la regia del primo giro`);
            }
          }
        }
        fs.writeFileSync(path.join(WORK, 'regia.json'), JSON.stringify(regia, null, 1));
        return { regia, risultato };
      } catch (e) { esito.motivo = `regia inutilizzabile (${e.message.slice(0, 120)})`; }
    }
    motivo = esito.motivo;
    const dopo = coda[i + 1];
    segnaAttesaAI({ fase: 'regia', modello: chi, esito: esitoDaMotivo(motivo), ms: scala.ms, motivo, poi: esito.credito ? null : dopo || null });
    if (esito.credito) { log(`Gemini: ${motivo}, salto tutti i modelli`); break; }
    log(`Gemini ${chi}: ${motivo}${dopo ? ` → provo ${dopo}` : ''}`);
    if (dopo) await fase(job.nome, `⏳ Gemini ${nomeBreveGemini(chi)}: ${motivo}, uso ${nomeBreveGemini(dopo)}`, 'regia');
  }
  throw new Error(`Gemini: ${motivo} su tutti i modelli (${modelli.map(nomeBreveGemini).join(', ')})`);
}

// AI principale (default Gemini se c'è la chiave) e l'altra come riserva automatica.
// `valida` controlla la regia: se è inutilizzabile si prova il modello o l'AI successiva.
// 27/11: la chiave gratuita (stessi Flash, un altro progetto Google) serve alla regia solo se quella a pagamento si è
// fermata per il credito o per il limite al minuto: con una regia sbagliata o Gemini lento rifarebbe lo stesso
export const serveChiaveGratuita = (messaggio = '') => /credito|limite al minuto/i.test(messaggio);
// Elaborato («Schermate: sì» + «Parole sul petto»): un secondo passaggio dedicato (Claude Opus, o Gemini) aggiunge le schermate informative alla regia,
// che ne mette poche (4 in 230 s). Finiscono in regia.schermate, quindi in regia.json: tutte le macchine del render vedono le stesse.
async function chiediRegia(testoMateriale, fogli, regiaPrecedente, valida = (r) => r) {
  if (!regiaPrecedente) await preparaLibreria();
  const out = await chiediRegiaBase(testoMateriale, fogli, regiaPrecedente, valida);
  if (out?.regia && !regiaPrecedente) await aggiungiMedia(out, analisiCorrente, valida);
  const g = stileSuMisura?.grafica;
  if (!g || g.schermate !== 'sopra' || !g.sulPetto || regiaPrecedente || process.env.REGISTA_SCHERMATE_AI === '0' || !out?.regia) return out;
  try {
    out.regia.schermate = await generaSchermateAI({ testoMateriale, regia: out.regia, log });
    out.risultato = valida(out.regia);
  } catch (e) { log('schermate informative non aggiunte', String(e.message).split('\n')[0]); }
  return out;
}
async function chiediRegiaBase(testoMateriale, fogli, regiaPrecedente, valida = (r) => r) {
  const scelta = (process.env.REGISTA_AI || 'gemini').toLowerCase();
  const haGemini = Boolean(process.env.GEMINI_API_KEY);
  const gratis = process.env.GEMINI_API_KEY_GRATIS !== process.env.GEMINI_API_KEY ? process.env.GEMINI_API_KEY_GRATIS || '' : '';
  const ordine = scelta === 'claude' || !haGemini ? ['claude', ...(haGemini ? ['gemini'] : [])] : ['gemini', ...(gratis ? ['gratis'] : []), 'claude'];
  const nomi = { gemini: 'Gemini', gratis: 'Gemini con la chiave gratuita', claude: 'Claude' };
  let errore;
  for (let i = 0; i < ordine.length; i++) {
    const chi = ordine[i];
    try {
      const prompt = promptRegia({ modo: chi === 'gratis' ? 'gemini' : chi, testoMateriale, regiaPrecedente });
      if (chi === 'gemini' || chi === 'gratis') return await regiaConGemini(prompt, fogli, valida, chi === 'gratis' ? gratis : undefined);
      const regia = regiaConClaude(prompt);
      return { regia, risultato: valida(regia) };
    } catch (e) {
      errore = e;
      if (chi === 'gemini' && ordine[i + 1] === 'gratis' && !serveChiaveGratuita(e.message)) ordine.splice(i + 1, 1);
      if (i === ordine.length - 1) break;
      log(`${e.message}\n→ passo a ${nomi[ordine[i + 1]]}`);
      const motivo = chi === 'gemini' || chi === 'gratis' ? e.message.replace(/^Gemini: /, '') : /regia|frasi|clip/.test(e.message) ? 'ha scritto una regia inutilizzabile' : 'non ha risposto';
      await fase(job.nome, `🔁 ${nomi[chi]}: ${motivo}. Uso ${nomi[ordine[i + 1]]}`, 'regia');
    }
  }
  throw errore;
}

// ---------- render su più macchine ----------
const DIR_PEZZO = path.join(WORK, 'pezzo');
// lo stesso piano su tutte le macchine: se una ne calcola uno diverso i pezzi non si riuniscono
// descrizione del brano ElevenLabs: quella della regia o, se manca, una calma e neutra
const promptMusica = (regia) => regia?.musica_prompt || 'Calm modern instrumental background music, 95 BPM, soft synth pads, light percussion, warm bass, steady and unobtrusive under a spoken voice, no vocals';
function improntaPiano(piano, stile) {
  const dati = { stile, fps: piano.fps || 30, prova: process.env.PROVA_SECONDI || '', clips: piano.clips.map((c) => [c.file, +c.start.toFixed(3), +c.end.toFixed(3)]), keywords: (piano.keywords || []).map((k) => [k.word, k.at, k.dur]) };
  return crypto.createHash('sha1').update(JSON.stringify(dati)).digest('hex');
}
// le clip che la copertina guarda (prima dei tagli): chi riunisce i pezzi taglia solo queste
function clipPerCopertina(piano, analisi) {
  const voci = new Set(analisi.sorgenti.filter((x) => x.principale || x.sync).map((x) => x.id));
  const idDi = new Map(analisi.sorgenti.map((x) => [x.file, x.id]));
  const candidati = piano.clips.map((c, i) => ({ c, i })).filter(({ c }) => voci.has(idDi.get(c.file)) && !c.inserto && +(c.end - c.start).toFixed(3) >= 0.6);
  return new Set(sceltePerCopertina(candidati).map((x) => x.i));
}
// i pezzi scaricati da Drive (una cartella l'uno con v.ts, a.aac e pezzo.json): tutti, in ordine
function leggiPezzi(dir, impronta) {
  try {
    const trovati = fs.readdirSync(dir).map((d) => path.join(dir, d)).filter((d) => fs.existsSync(path.join(d, 'pezzo.json')))
      .map((d) => ({ dir: d, ...JSON.parse(fs.readFileSync(path.join(d, 'pezzo.json'), 'utf8')) }));
    const buoni = trovati.filter((x) => x.fatto && x.impronta === impronta && fs.existsSync(path.join(x.dir, 'v.ts')) && fs.existsSync(path.join(x.dir, 'a.aac')));
    const quanti = buoni[0]?.quanti;
    if (!quanti) return null;
    const ordine = Array.from({ length: quanti }, (_, i) => buoni.find((x) => x.i === i));
    if (ordine.some((x) => !x)) { log(`pezzi: ne servono ${quanti}, buoni ${buoni.length} su ${trovati.length} trovati`); return null; }
    return ordine;
  } catch (e) { log('pezzi non leggibili', e.message); return null; }
}
async function unisciPezzi(pezzi, out) {
  const { combineChunks } = await import('@remotion/renderer');
  const { passo, durata, fps } = pezzi[0];
  await combineChunks({
    outputLocation: out, videoFiles: pezzi.map((x) => path.join(x.dir, 'v.ts')), audioFiles: pezzi.map((x) => path.join(x.dir, 'a.aac')),
    codec: 'h264', audioCodec: 'aac', fps, framesPerChunk: passo, preferLossless: false, compositionDurationInFrames: durata, audioBitrate: '320k', logLevel: 'error',
  });
  INSIEME['pezzi riuniti'] = pezzi.length;
  log(`riuniti ${pezzi.length} pezzi (${durata} fotogrammi)`);
  dichiaraColori(out);
}

function validaPiano(p, solo = null) {
  const err = (m) => { throw new Error(`piano non valido: ${m}`); };
  if (!Array.isArray(p.clips) || p.clips.length === 0) err('nessuna clip');
  for (const [i, c] of p.clips.entries()) {
    if ((!solo || solo.has(i)) && !fs.existsSync(path.join(MEDIA, c.file))) err(`file inesistente ${c.file}`);
    if (c.audio && !fs.existsSync(path.join(MEDIA, c.audio.file))) err(`audio inesistente ${c.audio.file}`);
    if (!(c.end > c.start)) err(`clip ${c.file} con end <= start`);
  }
}

// ---------- 4. render ----------
// Stili pronti = composizioni Remotion registrate in src/Root.tsx. Le schede e gli esempi
// stanno su Drive in "12 · Risorse/Stili/<nome>/" (DIR_STILI: stile.txt, esempi/, asset/):
// uno stile nuovo si costruisce da lì e si aggiunge qui, in Root.tsx e in scripts/stili/<nome>.md
// (le istruzioni di grafica per l'AI, inserite nel prompt al posto di {{GRAFICA}}).
// Gli altri stili sono "su misura": una cartella su Drive in DIR_STILI con stile.txt e asset/,
// renderizzata dalla composizione SuMisura (scripts/stile-su-misura.mjs, src/SuMisura.tsx).
const STILI_BASE = JSON.parse(fs.readFileSync(new URL('./stili-base.json', import.meta.url), 'utf8'));
// blackden-v1 (10/12) è lo stile ufficiale unico: non ha un motore suo, monta col motore indicato in «motore»
const STILI = STILI_BASE.filter((s) => !s.motore).map((s) => s.nome);
const ALIAS_STILI = Object.fromEntries(STILI_BASE.filter((s) => s.motore).map((s) => [s.nome.toLowerCase(), s.motore]));
let stileCorrente = STILI[0];
let DIAG_ELABORATO = ''; // numeri di controllo dello stile Elaborato, anche in _regista/tempi.json
let stileSuMisura = null; // { nome, grafica, testoAI, avvisi }
let stileParametrico = null; // StylePack validato da stili/<slug>/style.json (Fase 4B)
// ✨ Ultron: «Motion graphic: sì» nello stile o nel brief; motionFatte = quelle messe (per le note)
export const vuoleMotion = (t) => /motion\s*graphics?\s*:\s*s[iì](?!\p{L})/iu.test(String(t || ''));
// 7/12 (Denis: «tutti gli stili, quando necessario»): senza «Motion graphic: sì» Ultron lavora «quando serve»; «Motion graphic: no» lo spegne
export const rifiutaMotion = (t) => /motion\s*graphics?\s*:\s*no(?!\p{L})/iu.test(String(t || ''));
let motionFatte = null;
let LUT_STILE = null;     // LUT creativa dello stile su misura
// look 12K (Look: teal e arancio): esposizione misurata pezzo per pezzo + lut/12k.cube + nitidezza
let LOOK_12K = false;
// look fatto in ffmpeg al taglio dei pezzi ("Look: chiaro caldo"): { esposizione, filtro }
let LOOK_STILE = null;
// 🎞️ finishing pellicola (scripts/film-finish.mjs): Cinematico e Ultra, o «Film look: sì/no» nel brief; si decide al taglio dei pezzi
let FILM_LOOK = null;
// 🚦 Color Gate (scripts/lut-check.mjs): la LUT si prova su ogni clip prima del taglio; per clip: il film look con la LUT che
// ha passato il controllo (anche ridotta) o senza LUT. Le LUT scartate finiscono nelle note del montaggio
const FILM_CLIP = new Map();
const AVVISI_FILM = [];
function filmDi(s) {
  if (!FILM_LOOK?.lut) return FILM_LOOK;
  if (!FILM_CLIP.has(s.id)) FILM_CLIP.set(s.id, gateFilm(s));
  return FILM_CLIP.get(s.id);
}
function gateFilm(s) {
  const { lut, nomeLut, forzata, intensita } = FILM_LOOK;
  const senza = { ...FILM_LOOK, lut: null };
  // una LUT di una camera non va di default su altri dispositivi o su clip HDR; chiesta nel brief si prova lo stesso
  const cam = compatibile(nomeLut, s);
  if (!cam.ok && !forzata) { log(`  🎞️ ${s.id}: ${cam.motivo}, niente LUT (restano halation e grana)`); return senza; }
  const r = controllaLut({ file: s.originale, durata: s.durata, base: filtroColore(s.colore, null, null), lut, intensita });
  if (r.ok && !r.ridotta) return FILM_LOOK;
  if (r.ok) { log(`  🎞️ ${s.id}: LUT ridotta al ${Math.round(r.intensita * 100)}% (al ${Math.round(intensita * 100)}%: ${r.motivi.join(', ')})`); return { ...FILM_LOOK, intensita: r.intensita }; }
  const avviso = `LUT «${nomeLut}» scartata su ${s.id}: ${r.motivi.join(', ')}`;
  log(`⚠️ ${avviso} (colori del girato, restano halation e grana)`);
  AVVISI_FILM.push(avviso);
  return senza;
}
const NITIDEZZA_12K = 0.5;
const normNome = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
// suoni veri dal pack di Denis (scripts/suoni-veri.mjs), una volta per giro, prima dello stile
let suoniPronti = false;
// lo stile ufficiale (CLAUDE.md, 10/12): vale anche quando il brief e il bot non dicono lo stile
export const STILE_PREDEFINITO = 'blackden-v1';
// slug dello stile parametrico (stili/<slug>/style.json) per lo stile chiesto; { slug: null } = non è parametrico.
// Una fixture dei test non va mai in produzione: si usa lo stile predefinito, con l'avviso
export function stileParametricoDi(richiesto, dir = path.join(ROOT, 'stili')) {
  const slug = String(richiesto || '').trim().toLowerCase().replace(/\s+/g, '-') || STILE_PREDEFINITO;
  let raw;
  try { raw = JSON.parse(fs.readFileSync(path.join(dir, slug, 'style.json'), 'utf8')); } catch { return { slug: null }; }
  if (raw?.meta?.fixture === true) return { slug: STILE_PREDEFINITO, avviso: `lo stile "${slug}" è una prova dei test: ho usato ${STILE_PREDEFINITO}` };
  return { slug };
}
function scegliStile(brief) {
  if (!suoniPronti) {
    suoniPronti = true;
    try { INSIEME['suoni veri'] = Object.keys(preparaSuoni({ ROOT, WORK, rclone, remote, run, log, seme: String(process.env.CARTELLA || '').trim() })).length; }
    catch (e) { log('suoni veri non preparati, restano i sintetici', String(e.message).split('\n')[0]); }
  }
  // in «render» (prova da N secondi o video intero) con style_id esplicito, QUELLO stile vince: lo «Stile:» del brief salvato nella cartella
  // (es. «Claude Studio») non lo scavalca. Il brief salvato resta com'è (vedi cacheNonRiscritta)
  const dalBrief = (/stile\s*:\s*([^\n.,;]+)/i.exec(brief || '') || [])[1]?.trim();
  const esplicito = String(process.env.STYLE_ID || '').trim();
  const richiesto = (stileDelGiroVince() ? esplicito : dalBrief) || esplicito;
  stileSuMisura = null;
  stileParametrico = null;
  LUT_STILE = null;
  LOOK_12K = false;
  LOOK_STILE = null;
  // 11/12 motore unico: PRIMA `stili/<slug>/style.json` (blackden-v1 compreso) → `ParametricReel`, solo dopo gli alias
  // legacy (blackden-v1 non finisce più su Cinematico). Le fixture di test (meta.fixture) non si usano mai: avviso e blackden-v1
  const parametrico = stileParametricoDi(richiesto);
  if (parametrico.slug) { stileParametrico = parametrico.slug; return { stile: 'ParametricReel', avviso: parametrico.avviso }; }
  // «Kal Orizzontale» = KalOrizzontale: spazi e maiuscole non contano
  if (ALIAS_STILI[richiesto.toLowerCase().replace(/\s+/g, '')]) return { stile: ALIAS_STILI[richiesto.toLowerCase().replace(/\s+/g, '')] };
  const trovato = STILI.find((x) => x.toLowerCase() === richiesto.toLowerCase().replace(/\s+/g, ''));
  if (trovato) return { stile: trovato };
  try {
    const cartelle = JSON.parse(rclone('lsjson', remote(DIR_STILI), '--dirs-only')).map((d) => d.Name).filter((d) => !d.startsWith('_'));
    const nome = cartelle.find((d) => normNome(d) === normNome(richiesto));
    if (nome) {
      caricaStile(nome);
      return { stile: 'SuMisura', avviso: stileSuMisura.avvisi.join(' · ') || undefined };
    }
  } catch (e) { log('stili su Drive non leggibili', e.message); }
  if (leggiStileAppDaR2(richiesto)) {
    return { stile: 'SuMisura', avviso: stileSuMisura.avvisi.filter(Boolean).join(' · ') || undefined };
  }
  return { stile: STILI[0], avviso: `lo stile "${richiesto}" non esiste in ${DIR_STILI}: ho usato ${STILI[0]}` };
}

// Stile studiato nell'app: niente cartella su Drive, solo stile.txt su R2. Nessun asset.
function applicaStileTesto(nome, testo) {
  const p = preparaStileApp(nome, testo);
  LOOK_12K = p.look12k;
  LOOK_STILE = p.lookFfmpeg;
  LUT_STILE = LOOK_12K ? path.join(ROOT, 'lut', '12k.cube') : null;
  stileSuMisura = { nome: p.nome, grafica: p.grafica, testoAI: p.testoAI, avvisi: p.avvisi };
}

function leggiStileAppDaR2(nome) {
  const bucket = process.env.R2_BUCKET || '';
  const chiave = chiaveStileR2(nome);
  if (!chiave || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) || !process.env.R2_ACCESS_KEY_ID) return false;
  try {
    assicuraRemoteR2();
    const dest = path.join(WORK, 'stile-app.txt');
    fs.rmSync(dest, { force: true });
    rclone('copyto', `r2:${bucket}/${chiave}`, dest);
    if (!fs.existsSync(dest) || !fs.statSync(dest).size) return false;
    applicaStileTesto(nome, fs.readFileSync(dest, 'utf8'));
    log('stile app letto da R2');
    return true;
  } catch {
    log('stile app su R2 non letto');
    return false;
  }
}

// scarica da Drive stile.txt e asset/ (niente video di esempio), legge la grafica e prepara
// font, musica e LUT in public/stili/<nome>/ per il render
function caricaStile(nome) {
  const dir = path.join(WORK, 'stile');
  const pub = path.join(ROOT, 'public', 'stili', 'corrente');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(pub, { recursive: true, force: true });
  fs.mkdirSync(pub, { recursive: true });
  rclone('copy', remote(DIR_STILI, nome), dir, '--exclude', 'esempi/**', '--exclude', '_laboratorio/**', '--exclude', '*.{mp4,MP4,mov,MOV,m4v,webm,insv}', '--max-size', '80M');
  const tutti = [];
  const giro = (d) => { for (const x of fs.existsSync(d) ? fs.readdirSync(d) : []) { const p = path.join(d, x); if (fs.statSync(p).isDirectory()) giro(p); else tutti.push(p); } };
  giro(dir);
  const txt = tutti.find((p) => /^stile\.txt$/i.test(path.basename(p)));
  const avvisi = [];
  if (!txt) avvisi.push(`stile ${nome}: manca stile.txt, uso le impostazioni base (copia quello del modello)`);
  const { grafica, testoAI, musica, volumeMusica } = leggiStile(txt ? fs.readFileSync(txt, 'utf8') : '', nome);
  // font: file in asset/ con il nome indicato, altrimenti Google Fonts
  const fileFont = tutti.filter((p) => /\.(ttf|otf|woff2?)$/i.test(p));
  // poi la libreria (Assets/Fonts, 03/11): "Font titoli: Apple Garamond Bold" prende AppleGaramond-Bold.ttf
  // da lì senza copiarlo nello stile. Il peso e il corsivo scelgono il file giusto della famiglia
  for (const k of ['fontApertura', 'fontSottotitoli', 'fontTitoli', 'fontCorsivo']) {
    const ft = grafica[k];
    if (!ft) continue;
    let file = scegliFont(fileFont, ft);
    if (!file) {
      const daLibreria = scegliFont(elencoLibreria('Fonts'), ft);
      if (daLibreria) {
        try {
          file = path.join(dir, '_libreria', path.basename(daLibreria));
          rclone('copyto', remote(DIR_ASSETS, 'Fonts', daLibreria), file);
          log(`stile ${nome}: font ${ft.famiglia} ${ft.peso}${ft.corsivo ? ' corsivo' : ''} dalla libreria (${daLibreria})`);
        } catch (e) { file = null; log(`font ${daLibreria} non scaricato`, String(e.message).split('\n')[0]); }
      }
    }
    if (file) {
      const dest = `font-${path.basename(file).replace(/[^\w.-]+/g, '_')}`;
      fs.copyFileSync(file, path.join(pub, dest));
      ft.file = `stili/corrente/${dest}`;
    }
  }
  if (SOLO_SOTTOTITOLI) {
    LOOK_12K = false;
    LOOK_STILE = null;
    LUT_STILE = null;
    const graficaPulita = sanitizzaGraficaSoloSottotitoli(grafica);
    stileSuMisura = { nome: graficaPulita.nome || nome, grafica: graficaPulita, testoAI, avvisi };
    log(`stile su misura ${nome} (solo sottotitoli: font, colori, ombre, animazioni e safe zone)`);
    return;
  }
  // foto profilo di Denis per la pagina profilo (stile Elaborato): propic.jpg/png nella cartella dello stile su Drive, mai nel repo
  const propic = tutti.find((p) => /^propic\.(jpe?g|png|webp)$/i.test(path.basename(p)));
  if (propic) {
    const dest = `propic${path.extname(propic).toLowerCase()}`;
    fs.copyFileSync(propic, path.join(pub, dest));
    grafica.fotoProfilo = `stili/corrente/${dest}`;
    log(`stile ${nome}: foto profilo ${path.basename(propic)}`);
  }
  // musica: un brano a caso tra quelli in asset/, o quello indicato
  const brani = tutti.filter((p) => /\.(mp3|m4a|aac|wav|ogg)$/i.test(p) && !/\/suoni\//i.test(p.replace(/\\/g, '/')));
  if (musica) {
    const scelto = musica === '*' ? brani[Math.floor(Math.random() * brani.length)] : brani.find((p) => normNome(path.basename(p)).includes(normNome(musica)));
    if (scelto) {
      const dest = `musica${path.extname(scelto).toLowerCase()}`;
      fs.copyFileSync(scelto, path.join(pub, dest));
      grafica.musica = { file: `stili/corrente/${dest}`, volume: volumeMusica };
      log(`stile ${nome}: musica ${path.basename(scelto)}`);
    } else avvisi.push(`stile ${nome}: musica richiesta ma nessun brano in asset/`);
  }
  // effetti sonori dello stile (asset/suoni, es. quelli estratti dall'edit di Blackden): per nome del file
  // ("entrata scheda.wav" → "entrata scheda"), usati dalle grafiche che li cercano (src/Reazione.tsx)
  const suoni = tutti.filter((p) => /\/suoni\//i.test(p.replace(/\\/g, '/')) && /\.(wav|mp3|m4a|aif|aiff|ogg)$/i.test(p));
  if (suoni.length) {
    fs.mkdirSync(path.join(pub, 'suoni'), { recursive: true });
    grafica.suoni = {};
    suoni.forEach((p, i) => {
      const dest = `suoni/s${String(i).padStart(2, '0')}.wav`;
      run('ffmpeg', ['-y', '-v', 'error', '-i', p, '-ar', '48000', '-ac', '2', path.join(pub, dest)]);
      grafica.suoni[normNome(path.parse(p).name)] = `stili/corrente/${dest}`;
    });
    log(`stile ${nome}: ${suoni.length} effetti sonori propri (${Object.keys(grafica.suoni).join(', ')})`);
    try { suoniDelloStile({ ROOT, run, log, suoni: grafica.suoni }); } catch (e) { log('suoni dello stile non applicati', String(e.message).split('\n')[0]); }
  }
  // 🛠️ mattoni con gli asset comprati da Denis (13/11): bruciatura di pellicola sui tagli e cornice Super 8.
  // Il file si cerca in asset/ dello stile (nome con «pellicola»/«burn» o «cornice»/«super 8»), poi nella
  // libreria (Assets/Film Burns, Assets/Letterboxes+). Sul runner, mai nel repo; un video orizzontale si
  // gira di 90° e riempie il verticale. Se manca il file la transizione torna il fumo e la cornice non c'è.
  const mattone = (cosa, nomeStile, cartellaLibreria, nomeLibreria, filtri, secondi) => {
    try {
      let src = tutti.find((p) => /\.(mov|mp4|m4v|webm)$/i.test(p) && nomeStile.test(path.basename(p)));
      if (!src) {
        const candidati = elencoLibreria(cartellaLibreria).filter((p) => /\.(mov|mp4|m4v|webm)$/i.test(p) && nomeLibreria.test(p) && !/tutorial/i.test(p))
          .sort((a, b) => /mobile/i.test(b) - /mobile/i.test(a) || a.localeCompare(b));
        if (!candidati.length) return null;
        src = path.join(dir, '_libreria', `${cosa}${path.extname(candidati[0]).toLowerCase()}`);
        rclone('copyto', remote(DIR_ASSETS, cartellaLibreria, candidati[0]), src);
      }
      const info = JSON.parse(run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', src]));
      const v = (info.streams || []).find((x) => x.codec_type === 'video');
      const d = Number(info.format?.duration) || 0;
      if (!v || !d) return null;
      const veloce = secondi && d > secondi ? Math.min(3, d / secondi) : 1; // una bruciatura lunga si stringe, così c'è tutta
      const vf = [veloce > 1 ? `setpts=PTS/${veloce.toFixed(3)}` : null, v.width > v.height ? 'transpose=1' : null, 'scale=1080:1920', 'fps=30', ...filtri].filter(Boolean).join(',');
      const dest = `${cosa}.mp4`;
      run('ffmpeg', ['-y', '-v', 'error', '-i', src, ...(secondi ? ['-t', String(secondi)] : ['-t', '8']), '-vf', vf, '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', path.join(pub, dest)]);
      const durata = Math.min(secondi || 8, d / veloce);
      log(`stile ${nome}: ${cosa} pronta (${durata.toFixed(1)} s)`);
      return { file: `stili/corrente/${dest}`, durata: +durata.toFixed(2) };
    } catch (e) { log(`${cosa} non preparata`, String(e.message).split('\n')[0]); return null; }
  };
  if (grafica.transizione === 'pellicola') {
    grafica.pellicola = mattone('pellicola', /pellicol|burn|leak/i, 'Film Burns', /burn|screen/i, [], 1.6);
    if (!grafica.pellicola) avvisi.push(`stile ${nome}: bruciatura di pellicola non trovata (Assets/Film Burns), uso il fumo`);
  }
  if (grafica.vuoleCornicePellicola) {
    grafica.cornicePellicola = mattone('cornice', /cornice|super ?8|letterbox/i, 'Letterboxes+', /multiply/i, [], 0);
    if (!grafica.cornicePellicola) avvisi.push(`stile ${nome}: cornice Super 8 non trovata (Assets/Letterboxes+ … multiply)`);
  }
  delete grafica.vuoleCornicePellicola;
  // LUT: quella in asset/ dello stile; con "Look: teal e arancio" il look 12K del repo (lut/12k.cube,
  // scripts/look/lut12k.py) con l'esposizione adattata a ogni pezzo
  // colori sempre naturali (25/10): la LUT creativa in asset/ non si usa più
  const lutAsset = null;
  if (tutti.some((p) => /\.cube$/i.test(p))) log(`stile ${nome}: LUT in asset/ ignorata (colori naturali)`);
  LOOK_12K = !lutAsset && grafica.look === 'teal';
  const lut = lutAsset || (LOOK_12K ? path.join(ROOT, 'lut', '12k.cube') : null);
  if (lut) { LUT_STILE = lut; log(`stile ${nome}: LUT ${path.basename(lut)}${LOOK_12K ? ' (look 12K: esposizione per pezzo e nitidezza)' : ''}`); }
  LOOK_STILE = LOOK_FFMPEG[grafica.look] || null;
  if (LOOK_STILE) log(`stile ${nome}: look ${grafica.look} (volto ben esposto pezzo per pezzo, ${LOOK_STILE.filtro})`);
  stileSuMisura = { nome: grafica.nome || nome, grafica, testoAI, avvisi };
  log(`stile su misura ${nome}: ${JSON.stringify(grafica)}`);
}

// Remotion scrive la matrice BT.709 ma lascia "sconosciuti" primari e curva: si dichiarano tutti
// (flusso h264 e atomo colr dell'mp4) senza ricodificare, così Instagram non deve indovinarli
function dichiaraColori(file) {
  const tmp = file.replace(/(\.mp4)?$/i, '.colori.mp4');
  try {
    run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-map', '0', '-c', 'copy',
      '-bsf:v', 'h264_metadata=video_full_range_flag=0:colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1',
      ...TAG_709, '-movflags', '+faststart+write_colr', tmp]);
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    log('metadati colore non scritti (il video resta com\'è)', e.message.split('\n')[0]);
  }
}

// ---------- pacchetto Remotion, una volta sola ----------
// Prima ogni render e ogni copertina reimpacchettavano il progetto (45–75 s l'uno, copia di public/media
// compresa). Dal 09/11 il pacchetto si prepara in sottofondo appena parte il giro, mentre si scarica e
// si analizza: quando serve è già pronto. La sua cartella "public" è un collegamento a quella vera, così
// vede i pezzi tagliati dopo. Se qualcosa va storto si torna a src/index.ts, come prima.
let PACCHETTO = null;
let pacchettoPronto = Promise.resolve();
function preparaPacchetto() {
  // REGISTA_PACCHETTO_DIR: cartella tenuta in cache tra un giro e l'altro (regista.yml, chiave = codice
  // degli stili). Se il pacchetto c'è già non si rifà: sul runner erano ~100 s in sottofondo.
  const base = process.env.REGISTA_PACCHETTO_DIR || path.join(os.tmpdir(), `regista-pacchetto-${process.pid}`);
  const dir = path.join(base, 'pacchetto'), vuota = path.join(base, 'vuota');
  const collega = () => {
    fs.rmSync(path.join(dir, 'public'), { recursive: true, force: true });
    fs.symlinkSync(path.join(ROOT, 'public'), path.join(dir, 'public'), 'junction');
    PACCHETTO = dir;
  };
  if (process.env.REGISTA_PACCHETTO_DIR && fs.existsSync(path.join(dir, 'index.html'))) {
    try { collega(); INSIEME['pacchetto pronto dopo'] = 0; log('pacchetto Remotion già pronto (cache)'); return; }
    catch (e) { log('pacchetto in cache non usabile, lo rifaccio', e.message); }
  }
  const t = Date.now();
  try {
    fs.rmSync(base, { recursive: true, force: true });
    fs.mkdirSync(vuota, { recursive: true });
  } catch { return; }
  pacchettoPronto = new Promise((ok) => {
    const c = spawn('npx', ['remotion', 'bundle', 'src/index.ts', `--out-dir=${dir}`, `--public-dir=${vuota}`],
      { cwd: ROOT, stdio: 'ignore', shell: process.platform === 'win32' });
    c.on('error', () => ok());
    c.on('close', (code) => {
      try {
        if (code !== 0 || !fs.existsSync(path.join(dir, 'index.html'))) throw new Error(`codice ${code}`);
        collega();
        INSIEME['pacchetto pronto dopo'] = Math.round((Date.now() - T0) / 1000);
        log(`pacchetto Remotion pronto in sottofondo (${Math.round((Date.now() - t) / 1000)} s)`);
      } catch (e) {
        log('pacchetto Remotion non preparato, si impacchetta al render', e.message);
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* resta com'è */ }
      }
      ok();
    });
  });
}
const ingressoRemotion = () => (PACCHETTO && fs.existsSync(path.join(PACCHETTO, 'index.html')) ? PACCHETTO : 'src/index.ts');

// ---------- tempi del giro ----------
// Quanto dura ogni tratto (09/11): in fondo al log e in _regista/tempi.json, per sapere dove
// conviene velocizzare. Le cose fatte insieme durante il carico stanno in "insieme".
const TAPPE = [];
const INSIEME = {};
const tappa = (nome) => { if (TAPPE.at(-1)?.nome !== nome) TAPPE.push({ nome, t: Date.now() }); };
const cronometra = (nome, p) => { const t = Date.now(); return Promise.resolve(p).finally(() => { INSIEME[nome] = Math.round((Date.now() - t) / 1000); }); };
// i pezzi di una tappa, uno dopo l'altro (11/12: il render da 3:54 era un blocco unico, non si sapeva cosa pesava)
const DENTRO = {};
// ⏱️ le sotto-fasi di scarico e prepara (17/12, scripts/tempi-prepara.mjs): una riga nel log e `prepara` in tempi.json
const SOTTO = cronometro();
const byteIn = (dir) => { let t = 0; try { for (const f of fs.readdirSync(dir)) { try { const st = fs.statSync(path.join(dir, f)); if (st.isFile()) t += st.size; } catch { /* file sparito */ } } } catch { /* cartella assente */ } return t; };
function scaricoMisurato(nome, dir, fn) {
  const prima = byteIn(dir), t = Date.now();
  try { return SOTTO.misura(nome, fn); } finally { SOTTO.nota(nome, notaScarico(byteIn(dir) - prima, Date.now() - t)); }
}
function logTempiPrepara() {
  if (SOTTO.vuoto()) return;
  const groq = RIPROVE['api.groq.com'] ? `, Groq ${RIPROVE['api.groq.com']} riprove` : '';
  const ai = ATTESE_AI.length ? `, AI ${ATTESE_AI.length} chiamate` : '';
  log(`⏱️ scarico e prepara, dentro: ${SOTTO.riga()}${groq}${ai}`);
}
async function misura(nome, fn) { const t = Date.now(); try { return await fn(); } finally { DENTRO[nome] = (DENTRO[nome] || 0) + Math.round((Date.now() - t) / 1000); } }
function tempiGiro() {
  const fine = Date.now(), per = {};
  TAPPE.forEach((x, i) => { per[x.nome] = (per[x.nome] || 0) + ((TAPPE[i + 1]?.t ?? fine) - x.t) / 1000; });
  return { totale: Math.round((fine - T0) / 1000), tappe: Object.fromEntries(Object.entries(per).map(([k, v]) => [k, Math.round(v)])), insieme: INSIEME, dentro: DENTRO, ai: ATTESE_AI, prepara: SOTTO.dati() };
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function rigaTempi() {
  const t = tempiGiro();
  const insieme = Object.entries(t.insieme).map(([k, v]) => `${k} ${mmss(v)}`).join(', ');
  const dentro = Object.entries(DENTRO).map(([k, v]) => `${k} ${mmss(v)}`).join(', ');
  return `${Object.entries(t.tappe).map(([k, v]) => `${k} ${mmss(v)}`).join(' · ')}${insieme ? ` (insieme: ${insieme})` : ''}${dentro ? ` (dentro: ${dentro})` : ''}${ATTESE_AI.length ? ` (AI: ${rigaAttese()})` : ''} · totale ${mmss(t.totale)}`;
}
function salvaTempi(dir, nome) {
  try {
    const t = { ...tempiGiro(), quando: new Date().toISOString(), azione: process.env.AZIONE || 'monta', stile: stileCorrente || '', prova: PROVA_SECONDI || 0, ...(DIAG_ELABORATO ? { diag: DIAG_ELABORATO } : {}) };
    fs.writeFileSync(path.join(WORK, 'tempi.json'), JSON.stringify(t, null, 1));
    rclone('copyto', path.join(WORK, 'tempi.json'), remote(dir, nome, CACHE, 'tempi.json'));
  } catch (e) { log('tempi non salvati', String(e.message).split('\n')[0]); }
}
// 💶 telemetria-giro.json (scripts/telemetria.mjs): token, secondi, modelli, ripieghi, tempi e costo stimato. In work/ e in _regista su Drive.
// Su più macchine la prima passa a «unisci» le sue chiamate e i suoi tempi (telemetria.json tra i segnali del giro).
let tappePrima = null, passata = false;
function telemetriaGiro() {
  const { ai, tappe, ...durate } = tempiGiro();
  return riassunto(VOCI, { giro: process.env.GITHUB_RUN_ID || '', azione: process.env.AZIONE || 'monta', durate: { ...durate, tappe: { ...tappePrima, ...tappe } } });
}
function salvaTelemetria(dir, nome) {
  try {
    const f = path.join(WORK, 'telemetria-giro.json');
    fs.writeFileSync(f, JSON.stringify(telemetriaGiro(), null, 1));
    rclone('copyto', f, remote(dir, nome, CACHE, 'telemetria-giro.json'));
  } catch (e) { log('telemetria non salvata', String(e.message).split('\n')[0]); }
}
function riprendiTelemetria() {
  try {
    const prima = JSON.parse(rclone('cat', remoteGiro('telemetria.json')));
    aggiungi(prima.voci); tappePrima = prima.tappe;
  } catch { log('telemetria della prima macchina non trovata: i costi di regia e trascrizione non sono nel totale'); }
}
process.on('exit', () => {
  if (TAPPE.length < 2) return;
  console.log(`[regista] tempi: ${rigaTempi()}`);
  if (PEZZO) return;
  const r = telemetriaGiro();
  console.log(`[regista] costo stimato ${dollari(r.costo.totaleUsd)}, ripieghi ${r.fallback.length}`);
  if (process.env.GITHUB_STEP_SUMMARY) try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${riepilogoMarkdown(r, passata)}\n`); } catch { /* il riepilogo non ferma il giro */ }
});

// ParametricReel legge i props dell'adattatore (adatta-regia), mai il piano grezzo: le clip senza `fromSec` danno
// «The "from" prop of a sequence must be finite, but got NaN» (confronto stili del 21/12). Un posto solo per montaggio e confronto.
// `conFile` = false: chi riunisce i pezzi non ha tutti i file, i controlli sulle immagini li ha fatti chi rendeva
export async function propsParametrici(piano, regia, slug = stileParametrico, { conFile = true } = {}) {
  const { adattaRegiaAParametricReel, caricaStileProduzione } = await import(MOD_ADATTA);
  const { style: stylePack, modifiche } = caricaStileProduzione(slug);
  const adapted = adattaRegiaAParametricReel({ piano, style: stylePack, regia, formato: formatoGiro() });
  if (voceCucita) { const { suonaMontata } = await import('./voce-montata.mjs'); adapted.props.clips = suonaMontata(adapted.props.clips); }
  for (const a of adapted.cropAvvisi || []) log(`⚠️ 4:3: ${a}`);
  if (adapted.props.formato === '4:3') log(`4:3 da 16:9: ${adapted.props.clips.filter((c) => c.cropX != null).length} clip ritagliate sul viso (1440×1080)`);
  // 🛠️ difetti che si possono correggere da soli, prima di 15 minuti di render (28/12, scripts/stili/qa-correzioni.mjs)
  let correzioni = [];
  if (!SOLO_SOTTOTITOLI) try {
    const qa = await import(MOD_QA_FIX);
    if (qa.qaFixAcceso()) correzioni = await misura('QA correzioni', () => qa.correggiProps(adapted.props, { media: conFile ? MEDIA : null }));
    if (correzioni.length) log(`QA prima del render: ${correzioni.length} correzioni (${qa.rigaCorrezioni(correzioni)})`);
  } catch (e) { log('QA prima del render saltata:', e.name); }
  const file = path.join(WORK, 'parametric-props.json');
  fs.writeFileSync(file, JSON.stringify(adapted.props, null, 1));
  log(`ParametricReel: stile "${stylePack.meta.id}" (${adapted.props.clips.length} clip, ${adapted.props.words.length} parole, ${adapted.props.cards.length} card${adapted.cardScartate?.length ? ` (${adapted.cardScartate.length} fuori dal viso: scartate)` : ''}, ${adapted.props.moduli.length} moduli${adapted.moduliScartati.length ? ` (${adapted.moduliScartati.length} scartati)` : ''}, ${adapted.props.formato}${modifiche.length ? `, ${modifiche.length} adattamenti zone` : ''}; regia: apertura ${adapted.regole.openingMechanic}, enfasi ${adapted.regole.emphasisMechanic})`);
  return { file, adapted, correzioni };
}
// un fotogramma vero per mappa, grafico, documento, foto e logo (nel mio tratto, se siamo in più macchine): un riquadro vuoto esce dai props
async function qaFotogrammi(pp, tratto = null) {
  if (SOLO_SOTTOTITOLI) return;
  try {
    const qa = await import(MOD_QA_FIX);
    if (!qa.qaFixAcceso()) return;
    const r = await misura('QA fotogrammi', () => qa.controllaFotogrammi(pp.adapted.props, { entryPoint: ingressoRemotion(), propsPath: pp.file, dir: path.join(WORK, 'qa'), tratto }));
    if (r.guardati) log(`QA fotogrammi: ${r.guardati} guardati, ${r.correzioni.length} tolti${r.correzioni.length ? ` (${qa.rigaCorrezioni(r.correzioni)})` : ''}`);
    if (!r.correzioni.length) return;
    pp.correzioni.push(...r.correzioni);
    fs.writeFileSync(pp.file, JSON.stringify(pp.adapted.props, null, 1));
  } catch (e) { log('QA fotogrammi saltata: fotogrammi non resi,', e.name); }
}

// 🥊 B e C: due teste e i primi secondi del corpo resi qui, il resto è il video già fatto (scripts/sfida-ganci.mjs). Un errore non ferma mai il video principale
async function apertureSfida({ sfida, pp, piano, stile, principale, outFile, nome, brief }) {
  const fatte = [], usati = [principale, `${principale}.wav`], fps = piano.fps || 30;
  const ff = (c, a) => run(c, a, { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const props = pp?.adapted.props, no = props ? nonSiPuo(props) : 'mancano i dati del render';
    if (no) { log(`🥊 sfida saltata: ${no}`); return fatte; }
    await fase(nome, '🥊 Sfida dei ganci: le altre aperture', 'render');
    await pacchettoPronto;
    const rendi = (che, p, frames) => {
      const f = path.join(WORK, `sfida-${che}.json`), v = path.join(WORK, `sfida-${che}.mp4`);
      fs.writeFileSync(f, JSON.stringify(p)); usati.push(v);
      renderizza(v, stile, { props: f, frames });
      return v;
    };
    const c = propsCorpo(props), corpo = rendi('corpo', c.props, `0-${c.frame - 1}`);
    for (const ap of sfida.aperture) {
      const file = path.basename(outFile).replace(/\.mp4$/i, ` - SFIDA ${ap.lettera}.mp4`), out = path.join(path.dirname(outFile), file);
      try {
        const t = propsTesta(props, ap), frameTesta = Math.round(t.durationSec * fps), d = frameTesta / fps;
        const testa = rendi(ap.lettera, t, `0-${frameTesta - 1}`);
        ff('ffmpeg', argomentiSfida({ testa, frameTesta, corpo, frame: c.frame, principale, out, fps, bitrate: QUALITA.videoBitrate }));
        let sfx = null;
        if (fs.existsSync(`${principale}.wav`)) { sfx = path.join(WORK, `sfida-${ap.lettera}.wav`); usati.push(sfx); ff('ffmpeg', argomentiSuoni(`${principale}.wav`, d, sfx)); }
        const musica = piano.musica?.sidechain ? musicaSpostata({ ...piano.musica, file: path.join(ROOT, 'public', piano.musica.file) }, d) : null;
        mixFinale(out, { musica, sfx, totale: probe(out).durata, vuoto: piano.vuoto?.at == null ? undefined : piano.vuoto.at + d, run: ff, log });
        if (vuoleCarrello(brief || '')) await applicaCarrello({ video: out, log });
        dichiaraColori(out);
        fatte.push({ lettera: ap.lettera, tipo: ap.tipo, titolo: ap.titolo, file, durata: +probe(out).durata.toFixed(1), testa: d });
      } catch (e) { fs.rmSync(out, { force: true }); log(`🥊 apertura ${ap.lettera} non riuscita (uscita ${e.status ?? e.name})`); }
    }
    log(`🥊 sfida dei ganci: ${fatte.length + 1} versioni pronte`);
  } catch (e) { log(`🥊 sfida non riuscita, resta il video principale (uscita ${e.status ?? e.name})`); } finally { for (const f of usati) fs.rmSync(f, { force: true }); }
  return fatte;
}

function renderizza(out, stile = STILI[0], { props = path.join(WORK, 'piano.json'), frames = null } = {}) {
  // controllo (27/11): cosa arriva davvero al render dello stile Elaborato (solo numeri, il log è pubblico)
  try {
    const pc = JSON.parse(fs.readFileSync(path.join(WORK, 'piano.json'), 'utf8'));
    log(`render: parole medie ${pc.grafica?.paroleMedie ? 'sì' : 'no'} (${(pc.enfasiMedia || []).length}), parole grandi ${(pc.enfasi || []).length}, schede editor ${(pc.schedeEditor || []).length}, pagina profilo ${(pc.paginaProfilo || []).length}, icone ${(pc.iconeConcetto || []).length}`);
  } catch { /* nessun piano da controllare */ }
  // A pezzi in parallelo (scripts/render-pezzi.mjs, 10/11), solo con REGISTA_RENDER_PEZZI=1. Su un PC
  // con processore libero rende (in prova 61–75 s contro 95); sul runner di GitHub no: tre giri di
  // prova di 20 s, intero 135 s, a pezzi 151 e 164 s (i 4 processori sono già pieni). Resta spento
  // lì; lo script serve per dividere il render su più macchine.
  if (PACCHETTO && process.env.REGISTA_RENDER_PEZZI === '1' && !frames) {
    try {
      run(process.execPath, [path.join(ROOT, 'scripts', 'render-pezzi.mjs'), PACCHETTO, stile, out, path.join(WORK, 'piano.json')], { cwd: ROOT, stdio: 'inherit' });
      INSIEME['render a pezzi'] = 1;
      dichiaraColori(out);
      return;
    } catch (e) {
      INSIEME['render a pezzi'] = 0;
      log('render a pezzi non riuscito, faccio quello intero', String(e.message).split('\n')[0]);
    }
  }
  // Il primo render a volte fallisce per un errore transitorio del compositor
  // (visto nel test del 16/10): fino a 3 tentativi.
  for (let tentativo = 1; ; tentativo++) {
    try {
      // 1080×1920 ad alto bitrate (scripts/qualita.mjs, 40 Mbps dal 27/11; prima 15): il formato che TikTok/Instagram caricano meglio (meglio di un 4K pesante).
      // Fotogrammi PNG (senza perdite: col JPEG 80 di default si perdeva dettaglio nelle ombre) e
      // colori BT.709 a gamma limitata: prima usciva "yuvj420p" BT.601 a gamma piena, che app e
      // lettori possono leggere con neri grigi o colori spostati (prova del 20/10: col JPEG 100 +
      // BT.709 Remotion sbaglia i colori, col PNG sono esatti)
      INSIEME['render dal pacchetto pronto'] = PACCHETTO ? 1 : 0;
      const concRemotion = calcolaConcorrenzaRemotion(analisiCorrente?.sorgenti || []);
      if (concRemotion !== '100%') log(`render Remotion: concorrenza adattata a ${concRemotion} (file pesante/RAM)`);
      run('npx', ['remotion', 'render', ingressoRemotion(), stile, out, `--props=${props}`, ...(frames ? [`--frames=${frames}`] : []),
        '--codec=h264', `--video-bitrate=${QUALITA.videoBitrate}`, `--max-rate=${QUALITA.maxRate}`, `--buffer-size=${QUALITA.buffer}`, `--x264-preset=${QUALITA.x264Preset}`, `--audio-bitrate=${QUALITA.audio}`, `--concurrency=${concRemotion}`,
        '--image-format=png', '--color-space=bt709', '--enforce-audio-track', // dalla 4.0.552 senza suoni non ci sarebbe nemmeno la traccia muta
        // browser già installato (es. Chrome sul PC) invece di quello che Remotion scarica
        ...(process.env.REMOTION_BROWSER ? [`--browser-executable=${process.env.REMOTION_BROWSER}`] : [])],
      { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
      dichiaraColori(out);
      return;
    } catch (e) {
      if (tentativo >= 3) throw e;
      if (PACCHETTO) { PACCHETTO = null; log('render fallito col pacchetto pronto: riprovo impacchettando da capo'); }
      else log(`render fallito (tentativo ${tentativo}), riprovo`);
    }
  }
}

// ---------- copertina per Reel e TikTok ----------
// Un fotogramma pulito (dai pezzi già tagliati e colorati, senza scritte) di un'inquadratura con la
// voce principale, il più nitido tra alcuni candidati, e il titolo che l'AI ha scritto in `copertina`
// (senza: il titolo del video), nei font e colori dello stile (src/Copertina.tsx). Restituisce il jpg
function nitidezza(file) {
  try {
    const r = spawnSync('ffmpeg', ['-v', 'info', '-i', file, '-vf', 'scale=540:-2,blurdetect', '-f', 'null', '-'], { encoding: 'utf8' });
    const m = /blur mean:\s*([\d.]+)/.exec(r.stderr || '');
    return m ? Number(m[1]) : 99;
  } catch { return 99; }
}
function copertina(piano, regia, analisi, out) {
  try {
    const voci = new Set(analisi.sorgenti.filter((x) => x.principale || x.sync).map((x) => x.id));
    let t = 0;
    const pezzi = piano.clips.map((c, k) => { const p = { c, da: t, k }; t += c.end - c.start; return p; })
      .filter(({ c }) => voci.has(c.sorgente) && !c.inserto && c.end - c.start >= 0.6);
    if (!pezzi.length) return null;
    // fino a 6 inquadrature sparse sul video, tre fotogrammi ciascuna: vince il meno mosso
    const scelti = sceltePerCopertina(pezzi);
    const dir = path.join(WORK, 'copertina');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    let migliore = null;
    scelti.forEach(({ c, k, da }, i) => [0.3, 0.5, 0.7].forEach((q, j) => {
      const jpg = path.join(dir, `${i}-${j}.jpg`);
      // giro su più macchine: la foto l'ha già fatta la macchina di quel tratto
      if (fotoCopertina?.get(k)?.[j]) { fs.copyFileSync(fotoCopertina.get(k)[j], jpg); }
      else run('ffmpeg', ['-y', '-v', 'error', '-ss', ((c.end - c.start) * q).toFixed(2), '-i', path.join(MEDIA, c.file), '-frames:v', '1', ...JPG_PIENO, '-q:v', '2', jpg]);
      const b = nitidezza(jpg);
      if (!migliore || b < migliore.b) migliore = { jpg, b, t: da + (c.end - c.start) * q };
    }));
    // sempre 9:16 (1080×1920), anche per i montaggi 4:3 e 16:9 (tranne Kal Orizzontale, YouTube): il fotogramma orizzontale si ritaglia a pieno
    // schermo centrato sul viso già rilevato (piano.viso), viso e titolo nella fascia y 15%–82%; senza viso, centro 50% (e lo dice)
    const comp = composizioneCopertina(stileCorrente);
    const sfondo = path.join(MEDIA, 'copertina-sfondo.jpg');
    if (comp === 'Copertina') {
      const d = probe(migliore.jpg);
      const viso = visoAlTempo(piano.viso, migliore.t);
      const crop = cropCopertina916({ w: d.w, h: d.h }, viso);
      if (d.w > d.h) {
        log(`copertina 9:16 da ${d.w}×${d.h}: ${viso ? `viso a ${(viso.x * 100).toFixed(0)}%, zoom ${crop.zoom}${crop.fascia ? '' : ' (fascia y 15–82% non raggiungibile)'}` : '⚠️ nessun viso rilevato, ritaglio al centro (50%)'}`);
        run('ffmpeg', ['-y', '-v', 'error', '-i', migliore.jpg, '-vf', filtroCopertina916(crop), ...JPG_PIENO, '-q:v', '2', sfondo]);
      } else fs.copyFileSync(migliore.jpg, sfondo);
    } else fs.copyFileSync(migliore.jpg, sfondo);
    const cop = regia.copertina && typeof regia.copertina === 'object' ? regia.copertina : {};
    const testo = String(cop.testo || piano.titolo || '').trim().slice(0, 60);
    const props = { sfondo: 'media/copertina-sfondo.jpg', testo, evidenzia: [].concat(cop.evidenzia || []).map(String).slice(0, 3), grafica: piano.grafica || null };
    fs.writeFileSync(path.join(WORK, 'copertina.json'), JSON.stringify(props));
    run('npx', ['remotion', 'still', ingressoRemotion(), comp, out, `--props=${path.join(WORK, 'copertina.json')}`, '--image-format=jpeg', '--jpeg-quality=92',
      ...(process.env.REMOTION_BROWSER ? [`--browser-executable=${process.env.REMOTION_BROWSER}`] : [])], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
    log(`copertina: "${testo}" su un fotogramma di ${path.basename(migliore.jpg)} (sfocatura ${migliore.b.toFixed(2)})`);
    return out;
  } catch (e) { log('copertina non fatta', e.message); return null; }
}
// la copertina al bot (come foto e come file in qualità piena, per TikTok)
// insieme, descrizione e 5 hashtag da copiare per Instagram e TikTok
async function inviaCopertina(file, nome, didascalie = null) {
  if (!process.env.NOTIFY_URL || (!file && !didascalie?.descrizione)) return;
  try {
    const form = new FormData();
    form.append('nome', nome);
    if (file) form.append('foto', new Blob([fs.readFileSync(file)], { type: 'image/jpeg' }), path.basename(file));
    if (didascalie?.descrizione) form.append('descrizione', didascalie.descrizione);
    if (didascalie?.hashtag?.length) form.append('hashtag', didascalie.hashtag.join(' '));
    const r = await fetchRiprova(process.env.NOTIFY_URL.replace(/\/notify$/, '/copertina'), { method: 'POST', headers: { 'x-regista-token': process.env.NOTIFY_TOKEN || '' }, body: form }, 2);
    log(`copertina al bot: ${r.status}`);
  } catch (e) { log('copertina non mandata al bot', e.message); }
}

// ---------- 5. notifiche (bot Telegram) ----------
const RUN_URL = process.env.GITHUB_RUN_ID
  ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
  : undefined;
// nel giro su più macchine il tempo parte da quando è partita la prima (REGISTA_T0)
const T0 = Number(process.env.REGISTA_T0) || Date.now();
const kTok = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
function rigaConsumi() {
  const c = consumi.ai;
  const parti = [];
  if (c) {
    const extra = c.chi === 'Claude'
      ? `${c.turni ? `, ${c.turni} passaggi` : ''}${c.usd != null ? ` (≈ $${c.usd.toFixed(2)} se fosse API; con l'abbonamento consuma il limite d'uso)` : ''}`
      : ' (API Gemini)';
    parti.push(`🧠 ${c.chi} ${c.modello}: ${kTok(c.input)} token letti + ${kTok(c.output)} scritti${extra}`);
  }
  if (consumi.stima) parti.push(`📏 materiale ${consumi.stima.esatta ? '' : '≈ '}${kTok(consumi.stima.totale)} token`);
  if (consumi.groqSec) parti.push(`🎙️ Groq ${Math.round(consumi.groqSec / 60)} min di audio`);
  const costo = riassunto().costo.totaleUsd;
  if (costo > 0) parti.push(`💶 API ≈ ${dollari(costo)}`);
  parti.push(`⏱️ GitHub Actions ~${Math.ceil((Date.now() - T0) / 60000) + 2} min`);
  return `Consumi: ${parti.join(' · ')}`;
}
const trascorso = () => `${Math.round((Date.now() - T0) / 60000)} min`;

// 28/12: l'esito è arrivato al bot. Senza questo file lo step «Avvisa il bot se il montaggio si è interrotto» lo dice lui (tempo finito, memoria finita)
const segnaAvvisato = () => { if (process.env.RUNNER_TEMP) fs.writeFileSync(path.join(process.env.RUNNER_TEMP, 'regista-avvisato'), ''); };
async function invia(payload) {
  if (!process.env.NOTIFY_URL) return;
  // render a pezzi: al bot parla solo la prima macchina (le fasi) e quella che riunisce (dal carico in poi)
  if (PEZZO && PEZZO.i > 0) return;
  // montaggio da zero su più macchine: scarico, analisi e regia li ha già raccontati la prima macchina
  if ((PEZZO || UNISCI) && process.env.AZIONE_DETTA && payload.tipo === 'fase' && ['scarico', 'prepara', 'regia'].includes(payload.step)) return;
  if (UNISCI && !ripiegoPezzi && payload.tipo === 'fase' && payload.step !== 'carico') return;
  try {
    await fetchRiprova(process.env.NOTIFY_URL, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-regista-token': process.env.NOTIFY_TOKEN || '' },
      // richiesto = nome chiesto dal bot (la cartella può essere diventata "Nome (2)"): serve ad agganciare la scheda
      // tgFile: ci sono le chiavi per scaricare i video mandati in chat (il bot avvisa se mancano)
      // azione e prova: il bot sceglie la scheda giusta (video, render di prova, esempi, prova regia)
      body: JSON.stringify({ run_url: RUN_URL, run_id: process.env.GITHUB_RUN_ID, origine: SRC_DIR === OUT_DIR ? '98' : '97', richiesto: process.env.CARTELLA || '', tgFile: CHIAVI_TELEGRAM,
        azione: process.env.AZIONE_DETTA || process.env.AZIONE || 'monta', ...(PROVA_SECONDI ? { prova: PROVA_SECONDI } : {}), ...payload }),
    });
    if (payload.tipo === 'esito') segnaAvvisato();
  } catch (e) { log('notifica fallita', e.message); }
}

// a ogni fase il bot aggiorna la sua scheda di avanzamento (scarico, prepara, regia, tagli, render, carico)
let ultimaFase = '';
const VERSIONE = 'v2';
const fase = (nome, testo, step) => {
  log(`[fase] ${testo.replace(/“[^”]*”/g, '“…”')}`); // 🔒 le virgolette sono parole di Denis (la correzione): solo al bot, il log è pubblico
  if (step) { ultimaFase = step; tappa(step); }
  return invia({ tipo: 'fase', nome, testo: `${testo} (${trascorso()})`, step, minuti: Math.round((Date.now() - T0) / 60000), versione: VERSIONE });
};

async function notifica(esito, nome, testo, { ok = false, foto, info } = {}) {
  log(`${esito}: ${nome}\n${testo}`);
  // 🔒 il riepilogo di GitHub è pubblico come il log: solo l'esito, mai nome, testo detto o errore (28/12: prima ci finivano)
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${esito}\n\n`);
  await invia({ tipo: 'esito', esito, nome, testo, ok, foto, info, step: ultimaFase, minuti: Math.round((Date.now() - T0) / 60000) });
}

// 8 fotogrammi del finale in una griglia 4×2, in _regista, per controllarlo senza scaricarlo:
// l'apertura, il centro delle scritte grandi (si vede se passano dietro alla persona) e il resto
// distribuito sul video. Con tante scritte (discorso di 4–5 minuti) se ne prendono 7 sparse su
// tutta la durata, non le prime 7
function fotogrammiFinale(outFile, durata, piano) {
  const out = path.join(WORK, 'fotogrammi.jpg');
  const dir = path.join(WORK, 'fotogrammi');
  try {
    const scritte = (piano.keywords || []).map((k) => k.at + Math.min(1, k.dur * 0.6)).filter((t) => t < durata - 0.1);
    const sparse = scritte.length > 7 ? Array.from({ length: 7 }, (_, i) => scritte[Math.round((i * (scritte.length - 1)) / 6)]) : scritte;
    const tempi = [Math.min(1.2, durata / 2), ...sparse];
    for (let i = 0; i < 8 && tempi.length < 8; i++) {
      const t = (durata * (i + 0.5)) / 8;
      if (tempi.every((x) => Math.abs(x - t) > 1.5)) tempi.push(t);
    }
    const scelti = tempi.slice(0, 8).sort((a, b) => a - b);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    // nei verticali le zone disegnate sopra (zone.json): si vede subito se qualcosa esce dalla zona sicura
    const [vw, vh] = run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', outFile]).trim().split(',').map(Number);
    const verticale = vh > vw;
    scelti.forEach((t, i) => run('ffmpeg', ['-y', '-v', 'error', '-ss', t.toFixed(2), '-i', outFile, '-frames:v', '1', '-vf', `scale=360:-2${verticale ? `,${filtroZone()}` : ''}`, ...JPG_PIENO, '-q:v', '4', path.join(dir, `${String(i).padStart(2, '0')}.jpg`)]));
    run('ffmpeg', ['-y', '-v', 'error', '-i', path.join(dir, '%02d.jpg'), '-vf', `tile=4x${Math.ceil(scelti.length / 4)}`, '-frames:v', '1', ...JPG_PIENO, '-q:v', '4', out]);
    return out;
  } catch (e) { log('fotogrammi del finale non riusciti', e.message); return null; }
}

// il fotogramma di copertina: a metà della prima parola chiave (o a 1/3 del video); serve anche
// come copertina del Reel quando si pubblica dal bot
const tempoCopertina = (piano, durata) => {
  const k = piano.keywords?.[0];
  return k ? Math.min(durata - 0.1, k.at + Math.min(1, k.dur / 2)) : durata / 3;
};

function anteprima(outFile, piano, durata) {
  const t = tempoCopertina(piano, durata);
  const jpg = path.join(WORK, 'anteprima.jpg');
  try {
    run('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', outFile, '-frames:v', '1', '-vf', 'scale=540:-2', ...JPG_PIENO, '-q:v', '4', jpg]);
    return fs.readFileSync(jpg).toString('base64');
  } catch { return undefined; }
}

// ---------- didascalie per i social (tasto 📤 Pubblica del bot) ----------
// Una chiamata breve a Gemini sul testo montato: didascalia di Instagram e titolo/descrizione
// per YouTube, nella voce di Denis. Senza Gemini (o se non risponde) niente didascalie: il bot
// le fa scrivere a mano prima di pubblicare.
// ✍️ anti-slop (19/11, dalla skill .claude/skills/anti-slop-writing): testi che non sembrano scritti da un'AI
export const ANTI_SLOP = `Che non sembri scritto da un'AI (regole anti-slop):
- Un dettaglio concreto detto nel video vale più di qualsiasi aggettivo: niente importanza gonfiata senza un fatto che la regga.
- Vietati: «non è solo X, è Y», «non X. Y.», tre aggettivi di fila, «rivoluzionario», «incredibile», «game changer», «cambia tutto»,
  «il futuro di», «scopriamo insieme», «in un mondo dove», «che tu sia X o Y», domande retoriche generiche («Sei pronto?»),
  chiusure morali o riassuntive («alla fine…», «in definitiva…»), trattini lunghi (—).
- Frasi come le direbbe Denis a voce: brevi, dirette, con le sue parole; ritmo vario, non tutte della stessa lunghezza.`;
const PROMPT_DIDASCALIE = `Scrivi i testi per pubblicare questo video verticale di Denis, creator italiano che parla di prodotti e della sua vita.
Rispondi SOLO con JSON: {"descrizione": "...", "hashtag": ["#...", "#...", "#...", "#...", "#..."], "youtube_titolo": "...", "youtube_descrizione": "..."}

Regole:
- Italiano, in prima persona come se scrivesse Denis; mai "Denis" in terza persona.
- Solo cose dette nel video o scritte nel brief: niente prezzi, dati tecnici o giudizi inventati. Se dà un giudizio, usa le sue parole.
- descrizione (per Instagram e TikTok, stile blackden-v1): 2–3 frasi, e con i 5 hashtag la didascalia intera sta tra 200 e 350 caratteri. Prima frase = la promessa, il verdetto o la domanda-bivio con cui si apre il Reel. Ultima riga = UNA sola domanda chiusa (sì/no oppure «X o Y?»), mai una domanda aperta. MAI riassumere il video. Senza hashtag, al massimo 2 emoji, niente link né "link in bio". Le parole con cui la gente cerca il video (marca e modello per intero) mettile dentro le frasi in modo naturale.
- Serie GOD MODE: niente domande di opinione; l'ultima riga resta una domanda chiusa pratica («Lo provi stasera, sì o no?»).
- hashtag: ESATTAMENTE 5, mirati al video (argomento, prodotto, categoria), soprattutto italiani, ognuno con # e senza spazi; vietati quelli generici (#viral, #fyp, #perte, #content, #explore, #reels).
- Se il brief parla di sponsor o collaborazione pagata: "#adv" all'inizio della descrizione (non conta tra i 5).
- youtube_titolo: massimo 70 caratteri, chiaro e cercabile (prodotto + cosa succede), senza hashtag.
- youtube_descrizione: 2–3 righe, poi 3 hashtag tra cui #shorts.
${ANTI_SLOP}`;

// cosa dice il brief per la didascalia del Reel: serie, carosello collegato, sponsor
export const opzioniDidascalia = (brief = '') => ({ serie: serieDalBrief(brief) || undefined, carosello: conCarosello(brief),
  sponsorizzato: /\b(sponsor|sponsorizzat|collaborazione\s+pagata|#adv|adv\b)/i.test(String(brief || '')) });

// testo dell'AI → { descrizione, hashtag (5), instagram, youtube_titolo, youtube_descrizione }
// blackden-v1 (10/12): 5 hashtag mirati (via i generici), #adv per primo se sponsorizzato, niente asterischi del Markdown
export function pulisciDidascalie(d, { sponsorizzato = false } = {}) {
  const testoDi = (x, max) => String(x || '').trim().slice(0, max);
  const tutti = pulisciHashtag(Array.isArray(d.hashtag) ? d.hashtag : String(d.hashtag || ''));
  const hashtag = tutti.filter((h) => h !== '#adv').slice(0, 5);
  let descrizione = senzaMarkdown(testoDi(d.descrizione || String(d.instagram || '').replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, ''), 2000));
  if (!descrizione) return null;
  descrizione = descrizione.replace(/^#adv\s*/i, '');
  if (sponsorizzato || tutti.includes('#adv')) descrizione = `#adv ${descrizione}`;
  return { descrizione, hashtag, instagram: testoDi(`${descrizione}${hashtag.length ? `\n\n${hashtag.join(' ')}` : ''}`, 2200),
    youtube_titolo: testoDi(d.youtube_titolo, 100), youtube_descrizione: testoDi(d.youtube_descrizione, 4000) };
}

// ultima riserva, senza AI: le parole di Denis (prima frase) e hashtag dalle parole chiave e dal titolo
function didascalieSemplici({ titolo, testo, keywords }) {
  const frase = (String(testo || '').match(/^.{20,180}?[.!?](\s|$)/) || [String(testo || '').slice(0, 160)])[0].trim();
  const parole = [...keywords, ...String(titolo || '').split(/\s+/)].map((w) => String(w).replace(/[^\p{L}\p{N}]/gu, ''))
    .filter((w) => w.length > 3 && !/^(questo|questa|sono|della|delle|perch|anche|come)/i.test(w));
  return pulisciDidascalie({ descrizione: [titolo, frase].filter(Boolean).join('\n'), hashtag: parole, youtube_titolo: titolo, youtube_descrizione: frase });
}

// Claude Code (abbonamento) come riserva quando Gemini è sovraccarico: senza strumenti, solo testo
function didascalieConClaude(testoPrompt, opz = {}) {
  return new Promise((ok) => {
    if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) return ok(null);
    const c = spawnSync('claude', ['--version'], { encoding: 'utf8' });
    if (c.error || c.status !== 0) {
      try { run('npm', ['install', '-g', '@anthropic-ai/claude-code'], { stdio: 'ignore' }); } catch { return ok(null); }
    }
    const p = spawn('claude', ['-p', 'Rispondi solo con il JSON richiesto nel testo ricevuto.', '--model', process.env.REGISTA_MODEL || 'sonnet', '--output-format', 'json'],
      { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    const timer = setTimeout(() => p.kill('SIGKILL'), 5 * 60 * 1000); // 5 min: c'è anche il tempo dei consulti con Opus
    p.on('error', () => { clearTimeout(timer); ok(null); });
    p.stdout.on('data', (x) => { out += x; });
    p.on('close', () => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out);
        registra({ fase: 'didascalie', ...voceClaude(j, process.env.REGISTA_MODEL || 'sonnet'), ms: j.duration_ms || 0 });
        const testo = String(j.result || '');
        ok(pulisciDidascalie(JSON.parse(testo.slice(testo.indexOf('{'), testo.lastIndexOf('}') + 1)), opz));
      } catch { ok(null); }
    });
    p.stdin.end(testoPrompt);
  });
}

async function scriviDidascalie({ titolo, testo, brief, keywords }) {
  if (!testo) return null;
  const opz = opzioniDidascalia(brief);
  const dati = [`Titolo del video: ${titolo}`, `Testo detto nel video (montato): ${testo}`, `Scritte a schermo: ${keywords.join(' · ') || '—'}`, `Brief: ${brief || '—'}`,
    ...(opz.serie ? [`Serie: ${opz.serie}`] : []), ...(opz.carosello ? ['Il Reel ha un carosello collegato: penultima riga «Le prove nel carosello di domani.»'] : [])].join('\n');
  // lavoro facile (16/11): prima la chiave gratuita (GEMINI_API_KEY_GRATIS), poi Claude (abbonamento), e la chiave
  // a pagamento solo alla fine e solo con Flash-Lite
  const body = JSON.stringify({ contents: [{ role: 'user', parts: [{ text: `${PROMPT_DIDASCALIE}\n\n${dati}` }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.7 } });
  let riserva = null; // la prima didascalia arrivata, se nessuna rispetta tutte le regole
  const conChiave = async (chiave, soloLite) => {
    const headers = { 'content-type': 'application/json', 'x-goog-api-key': chiave };
    const scadenza = Date.now() + TETTO_DIDASCALIE_MS;
    // lavoro facile: prima i Flash-Lite (veloci), poi gli altri (16/11: sulla chiave gratuita Flash andava in timeout)
    const tutti = soloLite ? ['gemini-flash-lite-latest'] : (await modelliGemini(headers)).filter((m) => !quotaGiornoFinita(m))
      .sort((a, b) => Number(/lite/.test(b)) - Number(/lite/.test(a)));
    for (const modello of tutti.slice(0, DIDASCALIE_MODELLI)) {
      if (Date.now() >= scadenza) { log('didascalie: tempo massimo'); break; }
      const t = Date.now();
      const esito = await chiamaGemini(modello, body, headers, { scadenza });
      segnaAttesaAI({ fase: 'didascalie', modello, esito: esito.risposta ? 'ok' : esitoDaMotivo(esito.motivo), ms: Date.now() - t, motivo: esito.motivo });
      if (!esito.risposta) { log(`didascalie: ${modello} ${esito.motivo}`); continue; }
      try {
        const j = await esito.risposta.json();
        const out = pulisciDidascalie(JSON.parse((j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').replace(/^```(?:json)?\s*|\s*```$/g, '')), opz);
        if (!out) continue;
        // blackden-v1: una didascalia fuori regola (lunghezza, domanda chiusa, hashtag, parole vietate) → provo il modello dopo
        const errori = validaCaptionReel(out.instagram, opz);
        if (!errori.length) return out;
        log(`didascalie: ${modello} fuori regola (${errori.length})`);
        riserva ||= out;
      } catch (e) { log(`didascalie: risposta di ${modello} non usabile`, e.message); }
    }
    return null;
  };
  const gratis = process.env.GEMINI_API_KEY_GRATIS;
  if (gratis) { const out = await conChiave(gratis, false); if (out) return out; }
  else if (process.env.GEMINI_API_KEY) { const out = await conChiave(process.env.GEMINI_API_KEY, true); if (out) return out; }
  // MacBook, 29/10: Gemini sovraccarico (503) e niente descrizione. Prima Claude, poi le parole di Denis
  const daClaude = await didascalieConClaude(`${PROMPT_DIDASCALIE}\n\n${dati}`, opz);
  if (daClaude && !validaCaptionReel(daClaude.instagram, opz).length) { log('didascalie: scritte da Claude'); return daClaude; }
  riserva ||= daClaude;
  if (gratis && process.env.GEMINI_API_KEY) { const out = await conChiave(process.env.GEMINI_API_KEY, true); if (out) return out; }
  if (riserva) { log('didascalie: nessuna rispetta tutte le regole, uso la prima'); return riserva; }
  log('didascalie: nessuna AI ha risposto, descrizione semplice dalle parole del video');
  return didascalieSemplici({ titolo, testo, keywords });
}

// 📖 Prova di lettura (16/11, Denis dopo il FIFINE: «trova il modo di rendere questi errori meno presenti»).
// Prima del render un'AI economica legge il testo ESATTAMENTE come lo sentirà chi guarda, pezzo per pezzo:
//   - pezzi appesi o fuori filo («Quindi se volete aumentare il livello» staccato da tutto) → si tolgono
//     (mai il primo, al massimo 3, ne restano almeno 3) e il piano si rifà;
//   - parole che Whisper ha capito male e che lì non hanno senso («mutuo» in un video su un microfono → «muto»)
//     → si correggono nei sottotitoli e nel testo.
// Chiave gratuita con i Flash-Lite (lavoro facile), poi la chiave a pagamento solo Lite; se nessuna risponde
// il video esce com'era. Non vale per «senza tagli» (solo le parole) né per «Solo render».
const PROMPT_LETTURA = `Sei il primo spettatore di un video verticale di Denis, creator italiano di recensioni tech. Questo è il testo che si sentirà, nell'ordine, diviso nei pezzi del montaggio:
{{PEZZI}}
{{CONTESTO}}
Leggilo come lo sentirà chi guarda e trova SOLO errori veri:
1. "togli": i pezzi che rendono il discorso sconnesso: frasi lasciate a metà che non continuano nel pezzo dopo, pezzi che cominciano rimandando a qualcosa che non c'è subito prima («quindi…», «perché…»), lo stesso concetto detto due volte. Mai il primo pezzo, al massimo 3. Se il discorso fila, lista vuota.
2. "parole": parole che il riconoscimento vocale ha scritto male e che in questo contesto non hanno senso (es. «mutuo» in un video su un microfono è «muto»; nomi di prodotti e marche storpiati). Solo errori evidenti di trascrizione, mai sinonimi o cambi di stile. "sbagliata" = UNA parola, scritta esattamente come nel testo.
Rispondi SOLO con JSON: {"togli":["F009"],"parole":[{"sbagliata":"mutuo","giusta":"muto"}],"filo":"una frase: il discorso fila o no, e perché"}`;
const normParola = (w) => String(w || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
// le parole corrette: nei sottotitoli (piano.parole, stessa punteggiatura e maiuscola) e nei testi
const parolaIntera = (w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu');
// una correzione si può riapplicare quante volte si vuole: la parola giusta non contiene quella sbagliata
const correzioneValida = (c) => {
  const da = String(c?.sbagliata || '').trim(), a = String(c?.giusta || '').trim();
  return Boolean(da && a && !/\s/.test(da) && !NOMI_PROTETTI.has(normParola(da)) && normParola(da) !== normParola(a) && a.length <= 30 && !parolaIntera(da).test(a));
};
export function applicaParole(piano, regia, correzioni) {
  const fatte = [];
  for (const c of correzioni || []) {
    if (!correzioneValida(c)) continue;
    const da = String(c.sbagliata).trim(), a = String(c.giusta).trim();
    let n = 0;
    for (const p of piano.parole || []) {
      if (normParola(p.w) !== normParola(da)) continue;
      const fuori = String(p.w).match(/^([^\p{L}\p{N}]*)[\s\S]*?([^\p{L}\p{N}]*)$/u);
      const maiuscola = /^\p{Lu}/u.test(String(p.w).replace(/^[^\p{L}\p{N}]+/u, ''));
      p.w = `${fuori?.[1] || ''}${maiuscola ? a[0].toUpperCase() + a.slice(1) : a}${fuori?.[2] || ''}`;
      n++;
    }
    const re = parolaIntera(da);
    for (const o of [piano, regia]) for (const k of ['testo', 'testo_montato']) if (typeof o?.[k] === 'string') o[k] = o[k].replace(re, (m) => (/^\p{Lu}/u.test(m) ? a[0].toUpperCase() + a.slice(1) : a));
    if (n) fatte.push(`«${da}» → «${a}» (${n})`);
  }
  return fatte;
}
// ✏️ sostituzioni di FRASI nei sottotitoli, scritte da Denis nel brief o nella correzione (19/11, DDL: Whisper aveva
// scritto «Il DDL è antisemitismo» al posto di «Il DDL antisemitismo», cioè il contrario):  «A» → «B»  (anche ->).
// Le parole di B prendono il posto di quelle di A nei sottotitoli, con i loro tempi; B può essere più corta o vuota.
export const sostituzioniDa = (testo = '') => [...String(testo).matchAll(/«([^»]+)»\s*(?:→|->)\s*«([^»]*)»/g)].map((m) => ({ da: m[1].trim(), a: m[2].trim() }));
export function applicaFrasi(piano, regia, sostituzioni) {
  const fatte = [];
  for (const { da, a } of sostituzioni || []) {
    const cerca = da.split(/\s+/).map(normParola).filter(Boolean);
    const nuove = a ? a.split(/\s+/) : [];
    if (!cerca.length) continue;
    const ps = piano?.parole || [];
    let n = 0;
    for (let i = 0; i + cerca.length <= ps.length; i++) {
      if (!cerca.every((w, k) => normParola(ps[i + k].w) === w)) continue;
      const pezzo = ps.slice(i, i + cerca.length);
      const coda = (String(pezzo.at(-1).w).match(/[^\p{L}\p{N}]+$/u) || [''])[0]; // la punteggiatura finale resta
      const inizio = pezzo[0].at, fine = pezzo.at(-1).at + (pezzo.at(-1).dur || 0);
      const passo = nuove.length ? (fine - inizio) / nuove.length : 0;
      const sost = nuove.map((w, k) => ({ ...pezzo[Math.min(k, pezzo.length - 1)], w: k === nuove.length - 1 ? w + coda : w, at: +(inizio + k * passo).toFixed(3), dur: +passo.toFixed(3) }));
      ps.splice(i, cerca.length, ...sost);
      i += Math.max(0, sost.length - 1);
      n++;
    }
    const re = new RegExp(da.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'gi');
    for (const o of [piano, regia]) for (const k of ['testo', 'testo_montato']) if (typeof o?.[k] === 'string') o[k] = o[k].replace(re, a);
    if (n) fatte.push(`«${da}» → «${a}» (${n})`);
  }
  return fatte;
}

// le correzioni salvate nella regia, di nuovo su un piano rifatto dalla regia
export function riapplicaParole(piano, regia) {
  if (piano && regia?.parole_corrette?.length) applicaParole(piano, regia, regia.parole_corrette);
  const frasi = sostituzioniDa(`${BRIEF_PIENO}\n${CORREZIONE || ''}`);
  if (piano && frasi.length) { const f = applicaFrasi(piano, regia, frasi); if (f.length) log(`sottotitoli corretti: ${f.join(', ')}`); }
}
// unione delle correzioni (l'ultima vince sulla stessa parola sbagliata)
export function unisciParole(prima = [], nuove = []) {
  const per = new Map();
  for (const c of [...(prima || []), ...(nuove || [])].filter(correzioneValida)) per.set(normParola(c.sbagliata), { sbagliata: String(c.sbagliata).trim(), giusta: String(c.giusta).trim() });
  return [...per.values()].slice(0, 30);
}
// il testo di un pezzo come si sente (da_parola / fino_a)
function testoPezzo(it, frasi) {
  const f = frasi.find((x) => x.id === normFrase(it.frase));
  let t = String(f?.testo || '');
  if (it.da_parola) { const i = t.toLowerCase().indexOf(String(it.da_parola).toLowerCase()); if (i > 0) t = t.slice(i); }
  if (it.fino_a) { const fa = String(it.fino_a).toLowerCase(); const i = t.toLowerCase().lastIndexOf(fa); if (i >= 0) t = t.slice(0, i + fa.length); }
  return t.trim();
}
async function provaDiLettura(regia, piano, avvisi, analisi, brief) {
  // mai un montaggio fermo per colpa della prova di lettura: se qualcosa va storto, il video resta com'era
  try { return await provaDiLetturaInterna(regia, piano, avvisi, analisi, brief); } catch (e) { log('prova di lettura saltata:', e.message.split('\n')[0]); return { regia, piano, avvisi }; }
}
async function provaDiLetturaInterna(regia, piano, avvisi, analisi, brief) {
  if (!piano?.testo || !analisi?.frasi?.length) return { regia, piano, avvisi };
  const seq = (perRegia(regia).sequenza || []).filter((it) => it.frase);
  const pezzi = seq.map((it) => ({ id: normFrase(it.frase), testo: testoPezzo(it, analisi.frasi) })).filter((x) => x.testo);
  if (pezzi.length < 2) return { regia, piano, avvisi };
  const testo = PROMPT_LETTURA.replace('{{PEZZI}}', pezzi.map((x) => `[${x.id}] ${x.testo}`).join('\n'))
    .replace('{{CONTESTO}}', brief ? `\nContesto (brief): ${String(brief).replace(/\s+/g, ' ').slice(0, 400)}\n` : '');
  const body = JSON.stringify({ contents: [{ role: 'user', parts: [{ text: testo }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.1 } });
  const prova = async (chiave, soloLite) => {
    const headers = { 'content-type': 'application/json', 'x-goog-api-key': chiave };
    const scadenza = Date.now() + 90_000;
    const tutti = soloLite ? ['gemini-flash-lite-latest'] : (await modelliGemini(headers)).filter((m) => !quotaGiornoFinita(m)).sort((a, b) => Number(/lite/.test(b)) - Number(/lite/.test(a)));
    for (const modello of tutti.slice(0, 3)) {
      if (Date.now() >= scadenza) break;
      const t = Date.now();
      const esito = await chiamaGemini(modello, body, headers, { scadenza });
      segnaAttesaAI({ fase: 'lettura', modello, esito: esito.risposta ? 'ok' : esitoDaMotivo(esito.motivo), ms: Date.now() - t, motivo: esito.motivo });
      if (!esito.risposta) continue;
      try { const j = await esito.risposta.json(); return JSON.parse((j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { /* il prossimo */ }
    }
    return null;
  };
  let esito = null;
  try {
    if (process.env.GEMINI_API_KEY_GRATIS) esito = await prova(process.env.GEMINI_API_KEY_GRATIS, false);
    if (!esito && process.env.GEMINI_API_KEY) esito = await prova(process.env.GEMINI_API_KEY, true);
  } catch (e) { log('prova di lettura: non riuscita', e.message.split('\n')[0]); }
  if (!esito) { log('prova di lettura: nessuna AI ha risposto, il video resta com\'è'); return { regia, piano, avvisi }; }
  if (esito.filo) log(`prova di lettura: ${String(esito.filo).slice(0, 200)}`);
  const note = [];
  const primo = pezzi[0].id;
  const togli = [...new Set((esito.togli || []).map(normFrase))].filter((id) => id !== primo && pezzi.some((x) => x.id === id)).slice(0, 3);
  if (!SENZA_TAGLI && !SOLO_GRAFICA && togli.length && pezzi.length - togli.length >= 3) {
    const nuova = { ...regia, sequenza: (regia.sequenza || []).filter((it) => !togli.includes(normFrase(it.frase))) };
    const dopo = (perRegia(nuova).sequenza || []).filter((it) => it.frase).map((it) => normFrase(it.frase));
    // nei discorsi, sotto il 70% del parlato il Regista torna al discorso INTERO: togliere allungherebbe il video
    if (dopo.length < pezzi.length && !togli.some((x) => dopo.includes(x))) {
      regia = nuova;
      ({ piano, avvisi } = risolviRegia(perRegia(regia), analisi));
      riapplicaParole(piano, regia);
      note.push(`tolti ${togli.join(', ')} (appesi o fuori filo)`);
    } else log(`prova di lettura: non tolgo ${togli.join(', ')} (il discorso tornerebbe intero)`);
  }
  // una parola scritta da Denis nel brief è giusta per definizione (Luna Ultra, 19/11: «Luna» corretta in «Go»)
  const delBrief = new Set(String(brief || '').split(/\s+/).map(normParola).filter(Boolean));
  const parole = applicaParole(piano, regia, (esito.parole || []).filter((c) => !delBrief.has(normParola(c?.sbagliata))));
  if (parole.length) {
    note.push(`parole corrette: ${parole.join(', ')}`);
    regia = { ...regia, parole_corrette: unisciParole(regia.parole_corrette, esito.parole) };
  }
  if (note.length) { log(`prova di lettura: ${note.join(' · ')}`); piano.note = [`📖 Prova di lettura: ${note.join(' · ')}`, piano.note].filter(Boolean).join(' · '); }
  return { regia, piano, avvisi };
}

// comando lungo in parallelo al resto (es. copia degli originali su Drive)
function inSottofondo(cmd, args) {
  const exec = () => eseguiConStderr(cmd, args, { log });
  const p = cmd === 'rclone'
    ? ritentaConBackoff(exec, {
      tentativi: 4,
      baseMs: 1500,
      maxMs: 20000,
      ritentaSe: eErroreTransitorioDrive,
      onRetry: (e, n, ms) => log(`rclone (sottofondo) ${args[0] || ''} fallito (${String(e.message).split('\n')[0].slice(0, 140)}), riprovo ${n}/3 tra ${(ms / 1000).toFixed(1)} s`),
    })
    : exec();
  p.catch(() => {}); // l'errore si legge quando lo si aspetta
  return p;
}

const mb = (bytes) => (bytes / 1e6 >= 1000 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`);

// ---------- analisi: sorgenti, audio principale, sincronizzazione, frasi ----------
// fps del video finito: quelli della camera principale (la voce), altrimenti del girato più lungo.
// 23,98 → 24 (la differenza è un fotogramma ogni 40 s), 50 → 25 e 60 → 30 (uno sì e uno no, fluido).
// A 30 fps fissi la Sony a 23,98 (980, 20/10) ripeteva un fotogramma ogni quattro: movimenti a scatti
export function fpsVideo(sorgenti) {
  const video = sorgenti.filter((s) => s.tipo === 'video' && s.fps > 0);
  const base = video.some((s) => s.principale) ? video.filter((s) => s.principale) : video;
  const durata = new Map();
  for (const s of base) {
    const n = s.fps < 24.5 ? 24 : s.fps < 26 ? 25 : s.fps < 48 ? 30 : s.fps < 55 ? 25 : 30;
    durata.set(n, (durata.get(n) || 0) + (s.durata || 1));
  }
  return [...durata.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 30;
}

export async function analizza(nome, brief, cache) {
  impostaProfilo(brief);
  const parolePrecedenti = (file) => (file ? (cache?.sorgenti || cache?.video || []).find((v) => v.file === file || v.voce === file)?.parole : undefined);
  const sorgenti = [];
  const foto = [];
  const idUsati = new Set();
  const logRiconosciuti = [], logScuri = []; // clip I-Log riconosciute dai colori, clip I-Log sottoesposte
  // 🧠 cache unica per clip: lo stesso file già analizzato in un'altra cartella (o spostato in 05) non si ritrascrive
  const dirClip = path.join(WORK, 'cache-clip');
  const clipCache = RIRENDER || DA_ZERO ? new Map() : SOTTO.misura('cache-clip', () => scaricaCacheClip({ rclone, R: REMOTE, chiavi: [...CHIAVE_CLIP.values()], dir: dirClip }));
  if (!RIRENDER && !DA_ZERO) SOTTO.nota('cache-clip', `${clipCache.size} hit, ${Math.max(0, new Set(CHIAVE_CLIP.values()).size - clipCache.size)} miss`);
  const daClip = (file) => clipCache.get(CHIAVE_CLIP.get(path.basename(String(file || ''))))?.regista || null;
  if (clipCache.size) log(`cache per clip: ${clipCache.size} file già visti`);
  // 🦸 Hero Frame (4/12, scripts/hero-frame.mjs): sui B-roll i tratti nitidi e fermi per la regia; una volta per clip (cache).
  // Anche quando l'analisi si riusa dalla cache del giro prima (Gita 4/12: nei rifacimenti da 02 saltava): si misurano solo i mancanti
  const heroBroll = () => {
    const broll = sorgenti.filter((s) => s.tipo === 'video' && !s.principale && !s.sync && !s.schermo && !s.reazione);
    let heroFatti = 0;
    for (const s of broll) {
      if (s.hero) continue;
      const c = daClip(s.originale)?.hero;
      if (c) { s.hero = c; continue; }
      const h = fs.existsSync(String(s.originale)) ? SOTTO.misura('hero frame', () => heroFrame(s.originale, { dir: WORK, log })) : null;
      if (h) { s.hero = h; heroFatti++; }
    }
    if (broll.length) log(`hero frame: ${broll.filter((s) => s.hero).length}/${broll.length} B-roll con i tratti migliori (${heroFatti} misurati ora)`);
  };
  for (const f of fs.readdirSync(SCARICO).sort()) {
    const src = path.join(SCARICO, f);
    const ext = path.extname(f).toLowerCase();
    if (isNostro(f) || fs.statSync(src).isDirectory()) continue;
    let id = path.parse(f).name;
    while (idUsati.has(id.toLowerCase())) id += '_b';
    idUsati.add(id.toLowerCase());
    if (VIDEO_EXT.includes(ext)) {
      const info = SOTTO.misura('ffprobe', () => probe(src));
      const byte = fs.statSync(src).size;
      const prev = ispezionaMediaPreventivo(info, { file: f, byte });
      if (!prev.ok) throw new Error(`controllo preventivo fallito: ${prev.errori.join('; ')}`);
      for (const a of prev.avvisi) log(`⚠️ ${a}`);
      const disp = dispositivo(f, info.tags);
      // In solo_sottotitoli il video è già editato: non tocchiamo log/colore/volto/crop
      const lg = SOLO_SOTTOTITOLI ? { iLog: false } : SOTTO.misura('colore', () => riconosciLog(src, info, disp, brief || '', WORK));
      const iLog = lg.iLog;
      if (lg.scartato) log(`  ${id}: colori spenti ma dopo la LUT ${lg.motivo || 'quasi nero'} (${lg.luce.toFixed(2)}): non è ${lg.tipo}, colori originali`);
      if (lg.riconosciuto) {
        logRiconosciuti.push(lg.tipo === 'S-Log3' ? `${id} (Sony)` : id);
        log(`  ${id}: ${disp === 'sony' ? 'colori spenti' : '10 bit e colori spenti'} (saturazione ${lg.sat.toFixed(1)}): la tratto come ${lg.tipo}`);
      }
      const hdr = !iLog && HDR.includes(info.colore?.trc);
      log(`video ${f} (${NOMI_DISPOSITIVO[disp]}, ${info.durata.toFixed(1)} s, ${info.w}x${info.h}, ${info.fps} fps${prev.vfr ? ' VFR' : ''}${prev.dieciBit ? ', 10-bit' : ''}, ${info.codec || '?'}${iLog ? `, ${lg.tipo} → Rec709` : hdr ? ', HDR → SDR' : ''})`);
      if (disp === 'insta') log(`  ${id}: colore ${JSON.stringify(info.colore)} · metadati ${JSON.stringify(info.tags).slice(0, 800)}`);
      if (iLog) {
        if (lg.scuro) logScuri.push(id);
        if (lg.luce !== null) log(`  ${id}: luminosità dopo la LUT ${lg.luce.toFixed(2)}${info.colore.alza ? `, schiarita a ${info.colore.alza.a}` : ''}`);
        // solo render e macchine dei pezzi: il confronto colore è già nel giro che ha scritto la regia
        if (!( (RIRENDER && cache?.frasi?.length) || process.env.AZIONE === 'prepara')) SOTTO.misura('colore', () => confrontoColore(src, id, info.durata, info.colore));
      }
      // `file` è il nome logico usato dalla regia; i pezzi veri si tagliano dall'originale dopo la regia
      // registrazione dello schermo (nome tipico o formato da telefono più stretto di 9:16): ottima come inserto
      const schermo = !SOLO_SOTTOTITOLI && (/screen|registraz|rpreplay|schermo|scherm/i.test(f) || (info.h > info.w && info.w / info.h < 0.5));
      // brief «Formato: verticale»: un girato orizzontale (es. Sony dietro il teleprompter) si ritaglia in 9:16 seguendo il viso
      const daVerticale = !SOLO_SOTTOTITOLI && vuoleVerticale(brief) && info.w > info.h && !schermo;
      const volto = daVerticale ? (daClip(f)?.volto || SOTTO.misura('volto 9:16', () => tracciaVolto(src, info.durata, log))) : null;
      sorgenti.push({ id, file: `${id}.mp4`, originale: src, byte, tipo: 'video', dispositivo: disp, nomeDispositivo: NOMI_DISPOSITIVO[disp],
        durata: +info.durata.toFixed(2), orient: info.w > info.h ? 'h' : 'v', haAudio: info.audio, colore: info.colore, data: dataRipresa(info.tags, f), ora: oraRipresa(info.tags), fps: info.fps,
        codec: info.codec, audioCodec: info.audioCodec, vfr: prev.vfr, bitDepth: info.bitDepth, preventivo: prev,
        ...(schermo ? { schermo: true } : {}), ...(daVerticale ? { orient: 'v', ritaglia916: true, ...(volto ? { volto } : {}) } : {}) });
    } else if (AUDIO_EXT.includes(ext)) {
      if (SOLO_SOTTOTITOLI) continue;
      const info = SOTTO.misura('ffprobe', () => probe(src));
      log(`audio ${f} (mic esterno, ${info.durata.toFixed(1)} s)`);
      SOTTO.misura('voce wav', () => estraiVoce(src, path.join(MEDIA, `${id}.voce.wav`)));
      sorgenti.push({ id, file: null, originale: src, byte: fs.statSync(src).size, voce: `${id}.voce.wav`, tipo: 'audio', dispositivo: 'mic', nomeDispositivo: NOMI_DISPOSITIVO.mic,
        durata: +info.durata.toFixed(2), haAudio: true });
    } else if (IMAGE_EXT.includes(ext)) {
      if (!SOLO_SOTTOTITOLI) foto.push(f);
    }
  }
  if (!sorgenti.some((s) => s.tipo === 'video')) throw new Error('nessun video nella cartella');

  if (SOLO_SOTTOTITOLI) {
    const improntaSolo = improntaMateriale(sorgenti);
    const ck = leggiCheckpoint(nome, 'trascrizione', {
      valida: (d) => d.impronta === improntaSolo && Array.isArray(d.sorgentiParole),
    });
    const nomi = nomiDelVideo(brief, nome);
    for (const s of sorgenti.filter((x) => x.tipo === 'video')) {
      s.principale = true;
      s.fogli = [];
      const salvate = ck?.sorgentiParole?.find((x) => x.id === s.id)?.parole;
      if (Array.isArray(salvate)) {
        s.parole = salvate;
        log(`checkpoint trascrizione riusato per ${s.id} (${s.parole.length} parole)`);
      } else if (s.haAudio) {
        const grezze = await SOTTO.misura('trascrizione', () => trascrivi(s.originale, 'it', nomi));
        consumi.groqSec += s.durata;
        const { parole: corrette } = correggiNomi(grezze, nomi);
        s.parole = corrette;
      } else {
        s.parole = [];
      }
    }
    try {
      salvaCheckpoint(nome, 'trascrizione', {
        impronta: improntaSolo,
        soloSottotitoli: true,
        sorgentiParole: sorgenti.map((s) => ({ id: s.id, parole: s.parole || [] })),
      });
    } catch (e) { log('checkpoint trascrizione non salvato', String(e.message).split('\n')[0]); }
    return { cartella: nome, brief, sorgenti, frasi: [], foto: [], avvisi: [], fps: fpsVideo(sorgenti), impronta: improntaSolo, modoDiscorso: false, soloSottotitoli: true };
  }

  // Video già montati (TikTok, Reel, export…) e girati di altri giorni: solo immagini.
  // In Lark A2 c'erano un TikTok già finito e una conversazione di settembre, e le loro voci
  // finivano tra le frasi candidate. Scelta di Denis (18/10): restano come B-roll, la voce mai.
  // stile reazione (Blackden, 29/10): "clip …" = video di un altro, nella scheda e muto; "audio …" =
  // video di un altro di cui si sente anche la voce (più bassa di quella di Denis). Mai voce di Denis,
  // e non contano per la data delle riprese (sono di altri giorni per forza: il test su Manifestazioni
  // aveva reso "solo immagini" il discorso di Denis)
  for (const s of sorgenti.filter((x) => x.tipo === 'video')) {
    // "guarda …" (30/10): Denis la introduce e la guarda in silenzio; suona a volume pieno nel suo silenzio
    if (/^(clip|audio|guarda)\b/i.test(path.parse(s.originale).name) || /^v\d{5}g[a-z0-9]{16,}$/i.test(s.id)) {
      s.reazione = true;
      if (/^(audio|guarda)\b/i.test(path.parse(s.originale).name)) s.audioClip = true;
      if (/^guarda\b/i.test(path.parse(s.originale).name)) s.guarda = true;
    }
  }
  const recente = Math.max(0, ...sorgenti.filter((s) => s.tipo === 'video' && s.data && !s.reazione).map((s) => s.data));
  // registrazioni dello schermo e video scaricati (TikTok salva col nome "v12044g…"): mai voce.
  // Beats pokemon, 22/10: Whisper aveva "sentito" un "Grazie a tutti" sulla musica della
  // registrazione dello schermo, diventata seconda voce: niente discorso e B-roll scelti a caso
  const altriVideo = sorgenti.filter((x) => x.tipo === 'video' && !x.schermo).length > 0;
  for (const s of sorgenti.filter((x) => x.tipo === 'video')) {
    const perche = s.reazione ? (s.audioClip ? 'clip di un altro, con la sua voce' : 'clip di un altro')
      : s.schermo && altriVideo ? 'registrazione dello schermo'
      : /^v\d{5}g[a-z0-9]{16,}$/i.test(s.id) ? 'video scaricato da TikTok'
      // «… HQ grade» (Denis, 19/11): è il SUO girato già colorato, col parlato da agganciare alla voce, non un video montato
      : !/grade/i.test(s.id) && /tik ?tok|reel|export|montat/i.test(s.id) ? 'video già montato'
      : recente && s.data && recente - s.data > 3 * 86400e3 ? `girato il ${new Date(s.data).toLocaleDateString('it-IT')}, non con il resto` : null;
    if (perche) { s.soloImmagini = perche; log(`${s.id}: solo immagini (${perche})`); }
  }

  // correzione, solo render e macchine dei pezzi: stesse frasi e stessa sincronizzazione,
  // così gli id F001... della regia precedente puntano agli stessi pezzi.
  // Stesso girato rilanciato (stesso nome e stessa dimensione): si saltano Groq e l'aggancio
  // visivo del 4K. I fogli provino si rifanno solo se l'AI deve scegliere di nuovo.
  const impronta = improntaMateriale(sorgenti);
  const opzioniCache = { correzione: Boolean(CORREZIONE), soloRender: Boolean(RIRENDER) };
  // stessi file ma regole cambiate (es. 19/11: «HQ grade» non è più «già montato»): se un video cambia ruolo
  // (solo immagini sì/no) l'analisi vecchia non vale, perché sincronizzazione e voce vanno rifatte
  const ruoli = (lista) => (lista || []).filter((x) => x.tipo === 'video').map((x) => `${x.id}:${x.soloImmagini ? 1 : 0}`).sort().join('|');
  const stessiRuoli = !cache?.sorgenti || ruoli(cache.sorgenti) === ruoli(sorgenti);
  const intera = riusoAnalisiIntera(cache, impronta, DISCORSO, chiaveProfilo(PROFILO)) && stessiRuoli;
  if ((CORREZIONE || (RIRENDER && cache?.frasi?.length) || intera) && cache?.frasi?.length) {
    for (const s of sorgenti) {
      const c = (CORREZIONE || RIRENDER)
        ? (cache.sorgenti || cache.video || []).find((x) => x.id === s.id)
        : cacheSorgente(cache, s, opzioniCache);
      if (!c) continue;
      Object.assign(s, {
        principale: c.principale, sync: c.sync, parlato: c.parlato, parole: c.parole, livello: c.livello, ...(c.silenzi ? { silenzi: c.silenzi } : {}), ...(c.viso ? { viso: c.viso } : {}),
        ...(c.audioMuto ? { audioMuto: true } : {}),
        ...(c.provataVisiva ? { provataVisiva: true } : {}),
        ...(c.testoClip ? { testoClip: c.testoClip } : {}),
        ...(c.hero ? { hero: c.hero } : {}),
      });
      if (c.principale && c.voce) {
        s.voce = c.voce;
        if (!fs.existsSync(path.join(MEDIA, s.voce))) SOTTO.misura('voce wav', () => estraiVoce(s.originale, path.join(MEDIA, s.voce)));
      }
    }
    log(`analisi dalla cache${RIRENDER ? ' (solo render: niente trascrizione né fogli)' : intera ? ' (stessi file, trascrizione e sync già fatti)' : ''}`);
    SOTTO.nota('cache-analisi', RIRENDER ? 'hit, solo render' : intera ? 'hit, intera' : 'hit, correzione');
    if (!RIRENDER) heroBroll();
    if (RIRENDER) {
      for (const s of sorgenti) if (s.tipo === 'video') s.fogli = [];
    } else {
      await SOTTO.misura('fogli provino', () => faiFogli(sorgenti, cache.frasi, { forza: Boolean(CORREZIONE) }));
    }
    return {
      cartella: nome, brief, sorgenti, frasi: cache.frasi, foto, fps: fpsVideo(sorgenti),
      impronta, modoDiscorso: DISCORSO, taglio: PROFILO, chiaveTaglio: chiaveProfilo(PROFILO),
      ...(intera && !CORREZIONE && !RIRENDER ? { avvisi: cache.avvisi || [] } : {}),
    };
  }

  SOTTO.nota('cache-analisi', cache ? 'parziale (per sorgente)' : 'miss');
  // inviluppi audio (dall'originale: si legge solo la traccia audio) e rilevamento parlato
  const db = new Map();
  for (const s of sorgenti) {
    if (!s.haAudio || s.soloImmagini) continue;
    const e = SOTTO.misura('livelli audio', () => inviluppo(s.voce ? path.join(MEDIA, s.voce) : s.originale));
    if (!e) continue;
    db.set(s.id, e);
    const v = sogliaVoce(e);
    s.parlato = v.haVoce;
    s.livello = +v.voce.toFixed(1);
    if (s.tipo === 'video' && audioMuto(e)) s.audioMuto = true;
    log(`livelli ${s.id}: fondo ${v.fondo.toFixed(0)} dB, voce ${v.voce.toFixed(0)} dB${v.haVoce ? ' → parlato' : s.audioMuto ? ' → audio muto' : ''}`);
  }

  if (vuoleSoloUltimoParlato(brief)) {
    const via = new Set(parlatiVecchi(sorgenti).map((s) => s.id));
    for (let i = sorgenti.length - 1; i >= 0; i--) if (via.has(sorgenti[i].id)) sorgenti.splice(i, 1);
    log(`parlato più recente: ${via.size} clip parlate di un giorno prima tolte dal montaggio`);
  }

  // audio principale: mic esterno > Insta360 > iPhone > altre camere > Sony.
  // Chi è sincronizzato con una voce migliore diventa solo un'inquadratura.
  const candidati = sorgenti.filter((s) => s.parlato && !nomeDaBroll(s.file || s.originale)).sort((a, b) => prioritaAudio(a.dispositivo) - prioritaAudio(b.dispositivo) || b.durata - a.durata);
  const principali = [];
  const prova = (s) => {
    for (const p of principali) {
      if (!p.principale) continue; // voce scartata (niente parole): non aggancia più nessuno
      if (ripreseDiverse(s, p)) { log(`sync ${s.id} ↔ ${p.id}: riprese diverse della stessa camera (${Math.round(Math.abs(s.ora - p.ora) / 1000)} s di distanza), niente sincronizzazione`); continue; }
      const r = SOTTO.misura('sync audio', () => sincronizza(db.get(p.id), db.get(s.id)));
      log(`sync ${s.id} ↔ ${p.id}: offset ${r.offset} s, punteggio ${r.punteggio}, spicco ${r.spicco}${r.affidabile ? '' : ' (non affidabile)'}`);
      if (r.affidabile) { s.sync = { con: p.id, offset: r.offset, punteggio: r.punteggio }; return true; }
    }
    return false;
  };
  for (const s of candidati) {
    if (prova(s)) continue;
    s.principale = true;
    principali.push(s);
  }
  for (const s of sorgenti) if (!s.principale && !s.sync && db.has(s.id) && s.tipo === 'video') prova(s);
  for (const s of sorgenti) if (s.parlato && nomeDaBroll(s.file || s.originale)) log(`${s.id}: ha una voce ma il nome dice B-roll, non è una voce principale`);

  // trascrizione solo delle voci principali (le altre camere non servono)
  const tutteFrasi = [];
  for (let k = 0; k < principali.length; k++) {
    const p = principali[k];
    if (!p.voce) { p.voce = `${p.id}.voce.wav`; SOTTO.misura('voce wav', () => estraiVoce(p.originale, path.join(MEDIA, p.voce))); }
    const cCache = cacheSorgente(cache, p, opzioniCache);
    const byteDiverso = (cache?.sorgenti || []).some((x) => x.id === p.id && x.byte != null && x.byte !== p.byte);
    let parole = cCache?.parole || (!byteDiverso ? (parolePrecedenti(p.file) || parolePrecedenti(p.voce)) : undefined);
    if (cCache?.parole) log(`${p.id}: trascrizione dalla cache`);
    let allineate = Boolean(cCache?.parole && cCache.allineate);
    if (!parole && daClip(p.originale)?.parole?.length) { parole = daClip(p.originale).parole; allineate = Boolean(daClip(p.originale).allineate); log(`${p.id}: trascrizione dalla cache per clip${allineate ? ' (già allineata)' : ''}`); }
    proteggiNomi(nomiDelProgetto(nome));
    if (!parole && process.env.GROQ_API_KEY) {
      parole = await SOTTO.misura('trascrizione', () => trascrivi(path.join(MEDIA, p.voce), 'it', nomiPerTrascrizione(brief, nome)));
      consumi.groqSec += p.durata;
    }
    // 🎯 allineamento forzato (4/12, scripts/allinea.mjs): una volta per clip, poi nella cache per clip; se non va, tempi di Groq
    if (parole?.length && !allineate) {
      const a = SOTTO.misura('allineamento', () => allineaParole(path.join(MEDIA, p.voce), parole, { dir: WORK, log }));
      if (a.allineate) { parole = conVoceNascosta(a.parole, limitaParoleAlSuono(parole, db.get(p.id)), db.get(p.id)); allineate = true; }
      log(`${p.id}: allineamento ${a.allineate ? 'fatto' : 'saltato'} (${a.motivo})`);
    }
    p.allineate = allineate;
    p.parole = correggiNomi(parole || [], nomiDelVideo(brief, nome));
    // parole che Groq allunga sul silenzio: finiscono dove finisce il suono; e i silenzi veri per i tagli dentro la frase (15/12)
    if (db.get(p.id)) { p.parole = limitaParoleAlSuono(p.parole, db.get(p.id)); p.silenzi = silenziSorgente(db.get(p.id)); }
    // 🙂 Kal (15/12): i titoli stanno fuori dal viso → il viso si misura una volta sola sulla sorgente verticale (YuNet ogni 0,5 s), qui in analisi, così
    // ogni macchina del render trova gli stessi punti nel materiale salvato. Solo con stile Kal nel brief o nell'input: costa un po' di minuti.
    if (/\bstile\s*:\s*kal\b/i.test(`${brief}\n${process.env.BRIEF_EXTRA || ''}`) && p.orient !== 'h' && !p.viso) {
      try {
        // 6 fotogrammi campione (ffmpeg -ss, 540 px, 8 bit), non tutto il file da GB (tracciaViso decodificava 3 minuti e falliva senza dire perché)
        const { tracciaVisoCampioni } = await import('./viso-zone.mjs');
        const r = SOTTO.misura('viso Kal', () => tracciaVisoCampioni(p.originale, p.durata, fs.mkdtempSync(path.join(os.tmpdir(), 'viso-'))));
        if (r.punti?.length) { p.viso = r.punti.map((x) => [x.t, +x.x.toFixed(4), +x.y.toFixed(4), +x.s.toFixed(4)]); log(`viso sulla sorgente per i titoli di Kal: ${p.viso.length} misure da campioni in ${r.ms} ms`); }
        else log(`viso sulla sorgente non misurato (${r.ms} ms): ${r.motivo || 'nessuna misura'}; titoli di Kal al posto sicuro in alto`);
      } catch (e) { log('viso sulla sorgente non misurato: errore', String(e.message).split('\n')[0]); }
    }
    // vento, musica, rumore scambiati per voce: meno di 10 parole al minuto = B-roll
    if (p.parole.length < Math.max(3, (p.durata / 60) * 10)) {
      log(`${p.id}: quasi nessuna parola trascritta (${p.parole.length}), la tratto come B-roll`);
      p.principale = false; p.parlato = false; p.parole = [];
      // chi era agganciato a questa "voce" torna in gioco e può essere la voce vera (980, 19/10:
      // la clip parlata Ak980 agganciata per sbaglio a una ripresa col solo rumore della tastiera,
      // scartata quella, restava senza trascrizione e il montaggio usava solo 22 s di parlato)
      for (const s of sorgenti.filter((x) => x.sync?.con === p.id)) {
        delete s.sync;
        if (s.parlato && !prova(s)) { s.principale = true; principali.push(s); log(`${s.id}: diventa voce principale`); }
      }
      continue;
    }
    // discorso: pezzi corti (un respiro l'uno), così l'AI può togliere un'autocorrezione o un giro di
    // parole in mezzo a una frase (10/11: «nel receiver, nel ricevitore» stava in un blocco solo)
    for (const f of frasi(p.parole, db.get(p.id), p.durata, { ...(DISCORSO ? { maxDur: 3, minDur: 0.6 } : {}), pausaMax: PROFILO.pausaMax, attacco: PROFILO.attacco, coda: PROFILO.coda, tagliaPause: true, allineate: p.allineate })) tutteFrasi.push({ ...f, principale: p.id });
  }
  // clip "audio …" (stile reazione): cosa dice l'altro e quando, per scegliere il pezzo giusto da far sentire
  for (const s of sorgenti.filter((x) => x.audioClip && !x.testoClip)) {
    const gia = cacheSorgente(cache, s, opzioniCache);
    if (gia?.testoClip) { s.testoClip = gia.testoClip; continue; }
    if (!process.env.GROQ_API_KEY) break;
    try {
      const w = await SOTTO.misura('trascrizione', () => trascrivi(s.originale, null));
      consumi.groqSec += s.durata;
      const righe = [];
      let cur = null;
      for (const x of w) {
        if (!cur || x.s - cur.e > 0.6 || /[.!?]$/.test(cur.t)) { cur = { s: x.s, e: x.e, t: x.w.trim() }; righe.push(cur); } else { cur.t += ` ${x.w.trim()}`; cur.e = x.e; }
      }
      s.testoClip = righe.map((r) => `${r.s.toFixed(1)}–${r.e.toFixed(1)} ${r.t}`).join('\n');
    } catch (e) { log(`${s.id}: trascrizione della clip non riuscita`, e.message.split('\n')[0]); }
  }
  tutteFrasi.forEach((f, i) => { f.id = `F${String(i + 1).padStart(3, '0')}`; });

  // camere con audio muto: si agganciano dalle immagini, confrontando il movimento
  // (mani, prodotto, gesti) con quello della camera della voce. Decodificare il 4K
  // costa qualche minuto, quindi solo per le riprese lunghe girate insieme alla voce
  // (il volto che parla dura quanto il parlato; i B-roll corti restano B-roll) e solo 45 s.
  const vociVideo = sorgenti.filter((s) => s.principale && s.tipo === 'video');
  const durataVoce = Math.max(0, ...vociVideo.map((p) => p.durata));
  for (const s of sorgenti.filter((x) => x.tipo === 'video' && x.audioMuto && !x.sync && !x.principale)) {
    const c = cacheSorgente(cache, s, opzioniCache);
    if (!c?.provataVisiva && !c?.sync?.visivo) continue;
    if (c.sync) s.sync = c.sync;
    s.provataVisiva = true;
    log(`sync dalle immagini ${s.id}: già in cache, non ricodifico il 4K`);
  }
  const movRif = new Map();
  for (const s of sorgenti.filter((x) => x.tipo === 'video' && x.audioMuto && !x.sync && !x.principale && !x.provataVisiva && x.durata >= Math.max(15, durataVoce * 0.4))) {
    s.provataVisiva = true;
    const t0 = Date.now();
    await fase(nome, `🔗 ${s.id} ha l'audio muto: la aggancio alla voce dalle immagini (qualche minuto)`, 'prepara');
    const dur = Math.min(45, s.durata), da = +((s.durata - dur) / 2).toFixed(2);
    try {
      const pezzo = SOTTO.misura('sync immagini', () => movimento(s.originale, { orizzontale: s.orient === 'h', da, dur }));
      for (const p of vociVideo) {
        if (!movRif.has(p.id)) movRif.set(p.id, SOTTO.misura('sync immagini', () => movimento(p.originale, { orizzontale: p.orient === 'h' })));
        const r = syncMovimento(movRif.get(p.id), pezzo);
        const offset = +(r.offset + da).toFixed(3);
        // plausibile solo se almeno metà della camera muta cade dentro la registrazione della voce
        const dentro = Math.min(p.durata, s.durata - offset) - Math.max(0, -offset);
        const ok = r.affidabile && dentro >= s.durata * 0.5;
        log(`sync dalle immagini ${s.id} ↔ ${p.id}: offset ${offset} s, spicco ${r.spicco}${ok ? '' : ' (non affidabile)'} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
        if (ok) { s.sync = { con: p.id, offset, punteggio: r.punteggio, visivo: true }; break; }
      }
    } catch (e) { log(`sync dalle immagini ${s.id} non riuscita: ${e.message}`); }
  }
  movRif.clear();

  if (process.env.AZIONE === 'prepara') {
    for (const s of sorgenti) if (s.tipo === 'video') s.fogli = [];
  } else {
    await SOTTO.misura('fogli provino', () => faiFogli(sorgenti, tutteFrasi));
  }
  // camere con audio muto e non sincronizzate: Denis deve saperlo (di solito un
  // ricevitore wireless collegato alla presa microfono ma spento, che esclude il microfono interno)
  const avvisi = sorgenti.filter((s) => s.provataVisiva).map((s) => s.sync
    ? `${s.id} (${s.nomeDispositivo}) ha registrato solo fruscio (microfono collegato ma spento?): l'ho agganciata dalle immagini. Se il labiale non torna, dimmelo.`
    : `${s.id} (${s.nomeDispositivo}) ha registrato solo fruscio, senza voce (microfono collegato ma spento?) e non sono riuscito ad agganciarla nemmeno dalle immagini: l'ho usata solo come B-roll. Lascia acceso il microfono della camera, anche quello interno basta.`);
  avvisi.push(...avvisiSync(sorgenti));
  // stessa Insta360, stesso set: se le altre clip sono a colori normali, quella «spenta» non è I-Log ma solo buia
  // (PGYTECH 19/11: 10 B-roll normali + il parlato al buio preso per I-Log → color correction non voluta)
  {
    const insta = sorgenti.filter((x) => x.tipo === 'video' && x.dispositivo === 'insta');
    const normali = insta.filter((x) => !x.colore?.log).length;
    for (const x of insta) {
      const i = logRiconosciuti.indexOf(x.id);
      if (i < 0 || normali < 2 || normali < insta.length / 2) continue;
      for (const k of ['log', 'alza', 'puro']) delete x.colore[k];
      logRiconosciuti.splice(i, 1);
      log(`  ${x.id}: le altre ${normali} clip Insta360 sono a colori normali: non la tratto come I-Log`);
    }
  }
  if (logRiconosciuti.length) avvisi.push(`${logRiconosciuti.join(', ')}: riconosciut${logRiconosciuti.length > 1 ? 'e' : 'a'} come girato in log (colori spenti) e convertit${logRiconosciuti.length > 1 ? 'e' : 'a'} con la LUT tecnica (I-Log Insta360, S-Log3 Sony). Se non era in log scrivi "senza i-Log" (Insta360) o "senza s-log" (Sony) nel brief.`);
  if (logScuri.length) avvisi.push(`${logScuri.join(', ')}: molto scur${logScuri.length > 1 ? 'e' : 'a'} anche dopo la LUT, ho schiarito il possibile. In I-Log con poca luce meglio aggiungere luce o esporre +0,7 EV.`);
  if (/\bi-?log\b/i.test(brief || '') && !/\b(senza|no)\s+i-?log\b/i.test(brief || '') && !sorgenti.some((s) => s.colore?.log)) {
    avvisi.push('nel brief c\'è "i-Log" ma nessuna clip è riconosciuta come Insta360: colori lasciati come sono');
  }
  heroBroll();
  const nuove = sorgenti.filter((s) => { const c = daClip(s.originale); return !c || (s.parole?.length && !c.parole?.length) || (s.allineate && !c.allineate) || (s.hero && !c.hero); })
    .map((s) => [CHIAVE_CLIP.get(path.basename(String(s.originale))), datiClip(s)]);
  const scritte = SOTTO.misura('cache-clip salva', () => salvaCacheClip({ rclone, R: REMOTE, dir: dirClip, chi: 'regista', nuove, voci: clipCache }));
  if (scritte) log(`cache per clip: ${scritte} file salvati`);
  const risultatoAnalisi = { cartella: nome, brief, sorgenti, frasi: tutteFrasi, foto, avvisi, fps: fpsVideo(sorgenti), impronta, modoDiscorso: DISCORSO, taglio: PROFILO, chiaveTaglio: chiaveProfilo(PROFILO) };
  try {
    salvaCheckpoint(nome, 'trascrizione', {
      impronta,
      modoDiscorso: DISCORSO,
      analisi: risultatoAnalisi,
    });
  } catch (e) { log('checkpoint trascrizione non salvato', String(e.message).split('\n')[0]); }
  return risultatoAnalisi;
}

// ---------- main ----------
let job = {};
// Prova veloce della sola regia (azione "regia"): rilegge il materiale già analizzato
// (_regista/materiale.json del montaggio precedente), chiede la regia e manda il testo che
// verrebbe montato, su Telegram e in _regista/prova-regia.txt. Niente download del girato e
// niente render: 1–2 minuti invece di 10–20. Serve a mettere a punto il racconto.
// azione "descrizione": per un video già montato (02 · Fatti) riscrive descrizione e 5 hashtag dal
// montaggio salvato e li manda al bot con la copertina, senza rifare niente (MacBook, 29/10)
async function soloDescrizione() {
  const nome = process.env.CARTELLA;
  job = { nome };
  if (!nome) throw new Error('manca la cartella');
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(path.join(WORK, 'cache'), { recursive: true });
  rclone('copy', remote(OUT_DIR, nome, CACHE), path.join(WORK, 'cache'), '--include', '{piano.json,materiale.json}');
  const fp = path.join(WORK, 'cache', 'piano.json');
  if (!fs.existsSync(fp)) throw new Error(`non trovo il montaggio salvato di ${nome} in ${OUT_DIR}`);
  const piano = JSON.parse(fs.readFileSync(fp, 'utf8'));
  let brief = '';
  try { brief = JSON.parse(fs.readFileSync(path.join(WORK, 'cache', 'materiale.json'), 'utf8')).brief || ''; } catch { /* senza brief */ }
  const scritte = await scriviDidascalie({ titolo: piano.titolo || nome, testo: piano.testo, brief, keywords: (piano.keywords || []).map((k) => k.word) });
  if (!scritte) throw new Error('il montaggio salvato non ha testo parlato');
  fs.writeFileSync(path.join(WORK, 'didascalie.json'), JSON.stringify(scritte, null, 1));
  rclone('copyto', path.join(WORK, 'didascalie.json'), remote(OUT_DIR, nome, CACHE, 'didascalie.json'));
  // la copertina già fatta, se c'è (la più recente)
  let copertina = null;
  try {
    const elenco = JSON.parse(rclone('lsjson', remote(OUT_DIR, nome), '--files-only', '--include', '*COPERTINA.jpg')).sort((a, b) => String(b.ModTime).localeCompare(String(a.ModTime)));
    if (elenco[0]) { copertina = path.join(WORK, 'copertina.jpg'); rclone('copyto', remote(OUT_DIR, nome, elenco[0].Path), copertina); }
  } catch (e) { log('copertina non trovata', e.message); }
  await inviaCopertina(copertina, nome, scritte);
  log(`descrizione mandata: ${scritte.descrizione.slice(0, 80)}… ${scritte.hashtag.join(' ')}`);
}

async function provaRegia() {
  const nome = process.env.CARTELLA;
  job = { nome };
  if (!nome) throw new Error('prova regia: manca la cartella');
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(path.join(WORK, 'cache'), { recursive: true });
  let dir = null;
  for (const d of [OUT_DIR, IN_DIR]) {
    try { rclone('copy', remote(d, nome, CACHE), path.join(WORK, 'cache'), '--max-depth', '1'); } catch { continue; }
    if (fs.existsSync(path.join(WORK, 'cache', 'materiale.json'))) { dir = d; break; }
  }
  if (!dir) {
    await notifica('⚠️ prova regia', nome, 'Non trovo il materiale già analizzato: serve prima un montaggio completo di questa cartella.');
    process.exitCode = 1;
    return;
  }
  const analisi = JSON.parse(fs.readFileSync(path.join(WORK, 'cache', 'materiale.json'), 'utf8'));
  if (process.env.BRIEF_EXTRA) analisi.brief = `Dal telegram: ${briefPerAI(process.env.BRIEF_EXTRA)}`;
  stileCorrente = scegliStile(analisi.brief).stile;
  for (const s of analisi.sorgenti) s.fogli = []; // i fogli provino non sono salvati: prova solo sul testo
  // un solo video (discorso): come nel montaggio vero, sequenza fissa e l'AI sceglie solo le scritte
  DISCORSO = modoDiscorso(analisi.sorgenti.filter((s) => s.tipo === 'video').length, analisi.brief) && analisi.frasi.length >= 3;
  SENZA_TAGLI = DISCORSO && senzaTagli(analisi.brief);
  if (SENZA_TAGLI && !soloSilenzi(analisi.brief)) senzaBuchi(analisi);
  if (DISCORSO) preparaDiscorso(analisi);
  const testoMateriale = `${materialePerAI(analisi)}\n\n(Prova veloce: i fogli provino non sono inclusi, scegli le inquadrature solo in base alle sorgenti.)`;
  await fase(nome, `📝 Prova della regia${discorso ? ' del discorso' : ''}: solo il testo, senza render`, 'regia');
  const { regia, risultato: { piano, avvisi } } = await chiediRegia(testoMateriale, [], null, (r) => risolviRegia(perRegia(r), analisi));
  if (discorso) Object.assign(regia, { sequenza: conSequenza(regia).sequenza, discorso: true });
  const durata = piano.clips.reduce((t, c) => t + (c.end - c.start), 0);
  const testo = [
    `Testo (${durata.toFixed(0)} s, ${piano.clips.length} tagli, stile ${stileCorrente}): ${piano.testo}`,
    regia.scaletta ? `Scaletta: ${[].concat(regia.scaletta).join(' → ')}` : '',
    avvisi.length ? `Avvisi: ${avvisi.join(' · ')}` : '',
    rigaConsumi(),
  ].filter(Boolean).join('\n\n');
  fs.writeFileSync(path.join(WORK, 'prova-regia.txt'), testo);
  fs.writeFileSync(path.join(WORK, 'regia.json'), JSON.stringify(regia, null, 1));
  try {
    rclone('copyto', path.join(WORK, 'prova-regia.txt'), remote(dir, nome, CACHE, 'prova-regia.txt'));
    rclone('copyto', path.join(WORK, 'regia.json'), remote(dir, nome, CACHE, 'regia-prova.json'));
  } catch (e) { log('prova regia non salvata su Drive', e.message); }
  await notifica('📝 prova regia', nome, testo, { ok: true });
}

// azione "esempi": fogli di fotogrammi dei video di riferimento di uno stile (CARTELLA = nome dello
// stile), salvati su Drive in Stili/<nome>/esempi/_analisi: leggeri, così Claude li studia tutti
// (il collegamento a Drive da cui lavora Claude non scarica video oltre ~5 MB)
async function analizzaEsempi() {
  const nome = process.env.CARTELLA;
  const dir = path.join(WORK, 'esempi');
  const out = path.join(WORK, 'analisi');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  rclone('copy', remote(DIR_STILI, nome), dir, '--include', '*.{mp4,MP4,mov,MOV,m4v,webm}', '--exclude', '_analisi/**');
  const video = [];
  const giro = (d) => { for (const x of fs.existsSync(d) ? fs.readdirSync(d) : []) { const p = path.join(d, x); if (fs.statSync(p).isDirectory()) giro(p); else video.push(p); } };
  giro(dir);
  if (!video.length) throw new Error(`nessun video di esempio in ${DIR_STILI}/${nome}`);
  const righe = [];
  for (const [i, v] of video.entries()) {
    const info = probe(v);
    const base = `es${i + 1}`;
    // tutto il video: 24 fotogrammi; l'apertura: i primi 6 s, un fotogramma ogni 0,5 s a risoluzione piena
    run('ffmpeg', ['-y', '-v', 'error', '-i', v, '-vf', `fps=${(24 / Math.max(1, info.durata)).toFixed(4)},scale=216:-2,tile=6x4`, '-frames:v', '1', ...JPG_PIENO, '-q:v', '4', path.join(out, `${base}-tutto.jpg`)]);
    run('ffmpeg', ['-y', '-v', 'error', '-t', '6', '-i', v, '-vf', 'fps=2,scale=360:-2,tile=6x2', '-frames:v', '1', ...JPG_PIENO, '-q:v', '4', path.join(out, `${base}-apertura.jpg`)]);
    // fotogrammi singoli lungo il video (scritte, inserti, colore) e un ritaglio al centro a
    // risoluzione nativa (nitidezza, grana: stili "di qualità" come 12K Quality, 19/10)
    for (const q of [0.15, 0.3, 0.5, 0.7, 0.85]) run('ffmpeg', ['-y', '-v', 'error', '-ss', (info.durata * q).toFixed(2), '-i', v, '-frames:v', '1', '-vf', 'scale=540:-2', ...JPG_PIENO, '-q:v', '2', path.join(out, `${base}-${Math.round(q * 100)}.jpg`)]);
    run('ffmpeg', ['-y', '-v', 'error', '-ss', (info.durata * 0.5).toFixed(2), '-i', v, '-frames:v', '1', '-vf', 'crop=min(iw\\,720):min(ih\\,720)', ...JPG_PIENO, '-q:v', '2', path.join(out, `${base}-dettaglio.jpg`)]);
    // copia piccola (432 px, ~3 MB al minuto al massimo) da studiare fotogramma per fotogramma: il
    // collegamento a Drive di Claude non scarica file oltre ~5 MB (stile Esplicativo, 19/10)
    run('ffmpeg', ['-y', '-v', 'error', '-i', v, '-vf', 'scale=432:-2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-maxrate', '400k', '-bufsize', '800k',
      '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', path.join(out, `${base}-piccolo.mp4`)]);
    // il parlato con i tempi delle parole: come spiegano e quanto in fretta (lingua riconosciuta da sola)
    let parlato = '';
    if (info.audio && process.env.GROQ_API_KEY) {
      try {
        const parole = await trascrivi(v, null);
        fs.writeFileSync(path.join(out, `${base}-parlato.txt`), parole.map((p) => `${p.s.toFixed(2)}–${p.e.toFixed(2)}\t${p.w.trim()}`).join('\n'));
        const tempo = parole.length ? parole.at(-1).e - parole[0].s : 0;
        parlato = ` · parlato: ${parole.length} parole${tempo ? ` (${(parole.length / tempo).toFixed(1)} al secondo)` : ''}`;
      } catch (e) { log('parlato non trascritto', e.message); }
    }
    // ritmo: cambi di inquadratura (scene change) e durata media delle inquadrature
    let tagli = [];
    try {
      const tmp = path.join(WORK, 'tagli.txt');
      fs.rmSync(tmp, { force: true });
      run('ffmpeg', ['-y', '-v', 'error', '-i', v, '-vf', `scale=320:-2,select='gt(scene,0.3)',metadata=print:file='${perFiltro(tmp)}'`, '-an', '-f', 'null', '-']);
      tagli = [...fs.readFileSync(tmp, 'utf8').matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
    } catch (e) { log('tagli non rilevati', e.message); }
    const c = probe(v).colore || {};
    righe.push(`${base}: ${path.basename(v)} · ${info.durata.toFixed(1)} s · ${info.w}x${info.h} · ${c.pix || '?'} ${c.trc || ''}${info.audio ? ' · audio' : ''}`
      + ` · ${tagli.length} tagli (inquadratura media ${(info.durata / (tagli.length + 1)).toFixed(2)} s): ${tagli.map((t) => t.toFixed(1)).join(' ')}${parlato}`);
  }
  fs.writeFileSync(path.join(out, 'indice.txt'), righe.join('\n'));
  rclone('copy', out, remote(DIR_STILI, nome, 'esempi', '_analisi'));
  let link = '';
  try {
    const id = JSON.parse(rclone('lsjson', remote(DIR_STILI, nome, 'esempi'), '--dirs-only')).find((d) => d.Name === '_analisi')?.ID;
    if (id) link = `https://drive.google.com/drive/folders/${id}`;
  } catch (e) { log('cartella _analisi senza ID', e.message); }
  await notifica('🔎 esempi analizzati', nome, `${video.length} video di riferimento: fogli di fotogrammi in Stili/${nome}/esempi/_analisi.\n${righe.join('\n')}`,
    { ok: true, info: { esempi: video.length, link } });
}

// Originali arrivati dopo, da Wi-Fi: finiscono nella cartella già usata, senza un nuovo render.
// Un montaggio già partito non li vede: per usarli serve 🔁 Rifai.
// 👥 dest = 05 · Archivio quando il girato va alla Squadra (azione «squadra»): da lì il 🧭 Capo squadra del bot Squadra
async function archiviaDaR2(squadra = false) {
  const nome = String(process.env.CARTELLA || '').trim();
  // 📦 «Manda il resto» a video già fatto (23/11): niente file veri in 01, vanno in 05 · Archivio/<Prodotto> (piatto, registrati
  // al video in _archivio.json, 3/12) e in 02 c'è un collegamento (Rifai li vede). Prima del montaggio restano in 01: a fine montaggio li archivia lui.
  let giaFatto = false;
  if (!squadra && nome) try { giaFatto = JSON.parse(rclone('lsjson', remote(OUT_DIR), '--dirs-only')).some((d) => d.Name === nome); } catch { /* 02 non letto: come prima */ }
  const prodotto = giaFatto ? (prodottoEsistente(rclone, REMOTE, nome) || nome.split(' · ')[0].trim()) : null;
  const qui = squadra ? `${DIR_ARCHIVIO}/${nome}` : giaFatto ? `${DIR_ARCHIVIO}/${prodotto}` : `${IN_DIR}/${nome}`;
  if (!nome) throw new Error('archivio: manca il nome della cartella');
  if (!DA_R2) throw new Error('archivio: manca il caricamento R2');
  fs.rmSync(SCARICO, { recursive: true, force: true });
  fs.mkdirSync(SCARICO, { recursive: true });
  await fase(nome, '📥 Scarico da R2 e copio su Drive', 'scarico');
  scaricaDaR2(R2_ID, SCARICO);
  const n = fs.readdirSync(SCARICO).filter((f) => f !== 'manifest.json');
  if (!n.length) throw new Error('su R2 non ci sono file');
  if (giaFatto) {
    const media = n.filter((x) => VIDEO_EXT.concat(IMAGE_EXT, AUDIO_EXT).includes(path.extname(x).toLowerCase()));
    const { usati, registro } = aggiungiAlParlato({ rclone, R: REMOTE, prodotto, video: nome, dir: SCARICO, file: media });
    let fatti = 0;
    for (const f of usati) try { rclone('backend', 'shortcut', `${REMOTE}:`, `${qui}/${f}`, `${OUT_DIR}/${nome}/${f}`); fatti++; } catch { /* il file è comunque in 05 */ }
    log(`archivio: ${usati.length} file nel prodotto in 05, ${fatti} collegamenti in 02${registro ? '' : ', registro non salvato'}`);
  } else rclone(...comandiCopiaDrive(SCARICO, remote(qui)));
  cancellaR2(R2_ID);
  if (squadra) return notifica('👥 alla Squadra', nome, `${n.length} file in ${qui}. Tra un minuto il bot Squadra ti chiede lo stile e fa partire la catena.`, { ok: true });
  await notifica('📥 originali su Drive', nome, `${n.length} file in ${qui}${giaFatto ? ` (collegati in ${OUT_DIR}/${nome})` : ''}. Il montaggio già partito non li vede: per usarli, 🔁 Rifai da zero.`, { ok: true });
}

// 🧹 Riordino del vecchio (23/11, archivio unico; azione «riordina»). In 02 i file veri del girato vanno in
// 05 · Archivio/<prodotto> (B-roll/ o al primo livello registrato al video, secondo l'analisi salvata del montaggio) e al loro posto resta un
// collegamento (Rifai funziona ancora). Le cartelle rimaste in 01 con file veri, ferme da più di un giorno, passano
// intere in 05 (girato da montare; se il nome c'è già, in una sottocartella). «prova» nel brief: dice solo cosa farebbe.
// Nei log solo conteggi; i nomi vanno solo al bot.
async function riordina() {
  const prova = /\bprova\b/i.test(process.env.BRIEF_EXTRA || '');
  const isMedia = (f) => VIDEO_EXT.concat(IMAGE_EXT, AUDIO_EXT).includes(path.extname(f.Name).toLowerCase()) && !isNostro(f.Name);
  const righe = [];
  const conto = { c02: 0, f02: 0, broll: 0, parlato: 0, falliti: 0, c01: 0, lasciate01: 0 };
  const cartelle = (d) => JSON.parse(rclone('lsjson', remote(d), '--dirs-only')).filter((x) => !x.Name.startsWith('_'));
  for (const { Name: nome } of cartelle(OUT_DIR)) {
    let veri;
    try { veri = JSON.parse(rclone('lsjson', remote(OUT_DIR, nome), '--files-only', '--drive-skip-shortcuts')).filter(isMedia); } catch { continue; }
    if (!veri.length) continue;
    conto.c02++; conto.f02 += veri.length;
    if (prova) { righe.push(`✅ ${nome}: ${veri.length} file`); continue; }
    let analisi = null;
    try { analisi = JSON.parse(rclone('cat', remote(OUT_DIR, nome, CACHE, 'materiale.json'))); } catch { /* senza analisi: tutto nel parlato del video */ }
    const e = archiviaOriginali({ rclone, R: REMOTE, dir: OUT_DIR, nome, analisi, isMedia, log });
    conto.broll += e.broll; conto.parlato += e.parlato; conto.falliti += e.falliti;
    righe.push(`✅ ${nome}: ${e.broll} B-roll, ${e.parlato} parlato${e.falliti ? `, ⚠️ ${e.falliti} non spostati` : ''}`);
  }
  const ieri = Date.now() - 86400e3;
  let in05 = new Set();
  try { in05 = new Set(cartelle(DIR_ARCHIVIO).map((x) => x.Name)); } catch { /* 05 non letto */ }
  for (const d of cartelle(IN_DIR)) {
    let veri;
    try { veri = JSON.parse(rclone('lsjson', remote(IN_DIR, d.Name), '-R', '--files-only', '--drive-skip-shortcuts')).filter((f) => isMedia(f) && !f.Path.split('/').slice(0, -1).some((x) => x.startsWith('_'))); } catch { continue; }
    if (!veri.length) continue;
    if (veri.some((f) => Date.parse(f.ModTime) > ieri)) { conto.lasciate01++; righe.push(`📂 ${d.Name}: lasciata in 01 (toccata nelle ultime 24 ore)`); continue; }
    conto.c01++;
    const dest = in05.has(d.Name) ? `${DIR_ARCHIVIO}/${d.Name}/${d.Name} · da 01` : `${DIR_ARCHIVIO}/${d.Name}`;
    if (prova) { righe.push(`📂 ${d.Name}: ${veri.length} file → ${dest}`); continue; }
    try {
      rclone('move', remote(IN_DIR, d.Name), remote(dest), '--delete-empty-src-dirs');
      try { rclone('rmdirs', remote(IN_DIR, d.Name)); } catch { /* già tolta */ }
      righe.push(`📂 ${d.Name}: ${veri.length} file → ${dest}`);
    } catch { conto.falliti++; righe.push(`📂 ${d.Name}: ⚠️ non spostata`); }
  }
  log(`riordino${prova ? ' (prova, niente spostato)' : ''}: 02 ${conto.c02} cartelle con ${conto.f02} file (${conto.broll} B-roll, ${conto.parlato} parlato), 01 ${conto.c01} cartelle in 05, ${conto.lasciate01} lasciate, ${conto.falliti} non riusciti`);
  const titolo = prova ? '🧹 Riordino: PROVA (non ho spostato niente)' : '🧹 Riordino fatto';
  const testo = [`02 · Fatti: ${conto.c02} cartelle, ${conto.f02} file${prova ? '' : ` (${conto.broll} B-roll, ${conto.parlato} parlato)`}`, `01 · Da editare: ${conto.c01} cartelle in 05, ${conto.lasciate01} lasciate`, '', ...righe].join('\n');
  await invia({ tipo: 'esito', esito: titolo, nome: 'Archivio', testo: testo.slice(0, 3800), ok: !conto.falliti });
}

// Parte da sola quando l'app ha finito di caricare su R2, prima del tap «Monta».
// Non monta, non cancella R2, non scrive materiale.json: solo materiale-anticipato.json.
// Il montaggio, se i file sono gli stessi, riusa trascrizione e sync.
async function preparaSolo() {
  const nome = String(process.env.CARTELLA || '').trim();
  if (!nome) throw new Error('prepara: manca il nome della cartella');
  if (!DA_R2) throw new Error('prepara: manca il caricamento R2');
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.rmSync(SCARICO, { recursive: true, force: true });
  fs.rmSync(MEDIA, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });
  fs.mkdirSync(SCARICO, { recursive: true });
  fs.mkdirSync(MEDIA, { recursive: true });
  await fase(nome, '📥 Analizzo il girato appena caricato, prima del montaggio', 'scarico');
  scaricoMisurato('scarico R2', SCARICO, () => scaricaDaR2(R2_ID, SCARICO));
  const n = fs.readdirSync(SCARICO).filter((f) => f !== 'manifest.json');
  if (!n.length) throw new Error('su R2 non ci sono file per questo caricamento');
  const briefFile = fs.existsSync(path.join(SCARICO, 'brief.txt')) ? fs.readFileSync(path.join(SCARICO, 'brief.txt'), 'utf8') : '';
  const brief = unisciBrief(briefFile, process.env.BRIEF_EXTRA, '');
  const videoInCartella = fs.readdirSync(SCARICO).filter((f) => VIDEO_EXT.includes(path.extname(f).toLowerCase()) && !isNostro(f));
  DISCORSO = modoDiscorso(videoInCartella.length, brief);
  const analisi = await analizza(nome, brief, null);
  logTempiPrepara();
  const fuori = path.join(WORK, 'materiale-anticipato.json');
  fs.writeFileSync(fuori, JSON.stringify(analisi, null, 1));
  try { assicuraCartellaDrive(rclone, remote(IN_DIR, nome, CACHE)); } catch (e) { log('cartella analisi non creata', String(e.message).split('\n')[0]); }
  rclone('copyto', fuori, remote(IN_DIR, nome, CACHE, 'materiale-anticipato.json'));
  log(`analisi anticipata salvata (${analisi.frasi.length} frasi), R2 lasciato per il montaggio`);
  await notifica('🎞 analisi pronta', nome, 'Trascrizione e sync sono pronte. Quando monti, parto da qui. Il video non è ancora stato montato.', { ok: true });
}

// Piano pronto per il render (note, grafica, b/n) senza tagliare i file. La usa il confronto,
// una volta per stile, prima dell'anteprima da 10 secondi.
async function rifinisciPiano(regia, risultato, analisi, avvisoStile) {
  let { piano, avvisi } = risultato;
  if (await scaricaStock(conSequenza(regia), analisi)) ({ piano, avvisi } = risolviRegia(perRegia(regia), analisi));
  if (!stileSuMisura?.grafica.beat) ({ regia, piano, avvisi } = await provaDiLettura(regia, piano, avvisi, analisi, briefPerAI(process.env.BRIEF_EXTRA || '')));
  if (DISCORSO) { Object.assign(regia, { sequenza: conFilo(conSequenza(regia)).sequenza, discorso: true }); fs.writeFileSync(path.join(WORK, 'regia.json'), JSON.stringify(regia, null, 1)); }
  if (avvisi.length) log('avvisi regia:', avvisi.join(' | '));
  if (risultato.card) log(`card/immagini: mantenute ${risultato.card.mantenute.length ? risultato.card.mantenute.map((x) => `«${x}»`).join(', ') : 'nessuna'} · scartate ${risultato.card.tolte.length ? risultato.card.tolte.map((x) => `«${x}»`).join(', ') : 'nessuna'}`);
  if (avvisoStile) piano.note = [`⚠️ ${avvisoStile}`, piano.note].filter(Boolean).join(' · ');
  if (discorso) { if (discorso.troppo) logUnaVolta(`discorso: ${discorso.troppo}`); piano.note = [`🎙️ Discorso (un solo video): tenute ${discorso.tenute ?? discorso.sequenza.length} frasi su ${discorso.sequenza.length}, in ordine${discorso.riserva ? ' (testo NON ripulito: oggi ha risposto solo il modello di riserva di Gemini)' : ''}${discorso.tolte.length ? `, tolte ${discorso.tolte.length} tra false partenze e ripetizioni` : ''}`, discorso.troppo ? `⚠️ Discorso: ${discorso.troppo}` : '', piano.note].filter(Boolean).join(' · '); }
  { const nm = notaModello(consumi.ai?.modello, Boolean(discorso?.riserva)); if (nm) piano.note = [nm, piano.note].filter(Boolean).join(' · '); }
  const livelloVoce = Math.max(-60, ...analisi.sorgenti.filter((s) => s.principale && s.livello != null).map((s) => s.livello));
  piano.sfx = process.env.REGISTA_SFX === '0' ? false
    : { volume: +Math.min(0.6, Math.max(0.1, livelloVoce > -60 ? 10 ** ((livelloVoce + 2) / 20) : 0.25)).toFixed(3) };
  if (stileSuMisura) { piano.grafica = stileSuMisura.grafica; piano.miniatureProfilo = (analisi.immagini || []).filter((im) => !im.icona && !/^copertina\b/i.test(im.id)).map((im) => im.file).slice(0, 5); if (!piano.miniatureProfilo.length) delete piano.miniatureProfilo; DIAG_ELABORATO = completaPianoElaborato(piano); log(DIAG_ELABORATO); }
  piano.fps = analisi.fps || 30;
  if (!stileSuMisura || stileSuMisura.grafica.biancoNero === 'no') for (const c of piano.clips) delete c.bn;
  regolaPiano(piano);
  return { regia, piano, avvisi };
}

// regolatore anti-caos (scripts/regolatore.mjs): toglie quello che la regia ha messo in più
function regolaPiano(piano) {
  const tolti = regolaStile(piano, stileSuMisura?.grafica);
  if (tolti.bn || tolti.inserti) log(`regolatore: tolti ${tolti.inserti} inserti e ${tolti.bn} momenti in b/n in più`);
}

async function regiaDiUnoStile(nomeStile, nome, analisi, testoMateriale, fogliUsati) {
  const { stile, avviso } = scegliStile(`Stile: ${nomeStile}`);
  stileCorrente = stile;
  if (avviso) log(avviso);
  await fase(nome, `🧠 Regia · ${nomeStile}`, 'regia');
  const fatto = stileSuMisura?.grafica.beat ? await montaBeat(analisi, nome)
    : await chiediRegia(testoMateriale, fogliUsati, null, (r) => risolviRegia(perRegia(r), analisi)).catch((e) => {
      if (!discorso) throw e;
      log(`regia del discorso senza AI (${e.message.split('\n')[0]}): niente scritte grandi`);
      const r = { titolo: nome, soggetto: '', sequenza: discorso.sequenza, keywords: [], flickers: [], note: 'scritte grandi non scelte: AI non disponibile', discorso: true };
      return { regia: r, risultato: risolviRegia(r, analisi) };
    });
  const rifinito = await rifinisciPiano(fatto.regia, fatto.risultato, analisi, avviso);
  return { ...rifinito, stile, nomeStile: stileSuMisura?.nome || nomeStile };
}

// Bozze in gara (25/11): Gemini Flash guarda 4 fotogrammi di ogni anteprima da 10 s e consiglia lo stile.
// Se non risponde vale il primo: la scelta non deve mai fermare il montaggio.
export async function giudicaAnteprime(pronti, brief = '') {
  const primo = { nomeStile: pronti[0].nomeStile, motivo: 'giudizio AI non disponibile: propongo il primo stile' };
  if (!process.env.GEMINI_API_KEY) return primo;
  try {
    const parts = [{ text: `Sei il revisore dei video social di Denis (verticali 9:16). Hai le anteprime da 10 secondi dello STESSO video in ${pronti.length} stili, ognuna come 4 fotogrammi in ordine. Scegli lo stile che rende meglio: testo leggibile e dentro le zone, faccia mai coperta, ritmo e pulizia, coerenza col brief.${brief ? `\nBrief: ${String(brief).slice(0, 300)}` : ''}\nRispondi SOLO con JSON: {"scelta":"<nome esatto dello stile>","motivo":"una frase breve in italiano"}\nStili: ${pronti.map((p) => p.nomeStile).join(' | ')}` }];
    for (const p of pronti) {
      for (const t of [1, 3, 5, 8]) {
        const jpg = path.join(WORK, `giudice-${pronti.indexOf(p)}-${t}.jpg`);
        execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', p.anteprima, '-frames:v', '1', '-vf', 'scale=360:-2', jpg]);
        parts.push({ text: `Stile «${p.nomeStile}», secondo ${t}:` }, { inline_data: { mime_type: 'image/jpeg', data: fs.readFileSync(jpg).toString('base64') } });
      }
    }
    const headers = { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY };
    const body = JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } });
    for (const modello of (await modelliGemini(headers)).slice(0, 2)) {
      const t = Date.now();
      const esito = await chiamaGemini(modello, body, headers, { scadenza: Date.now() + 90_000 });
      segnaAttesaAI({ fase: 'giudice stili', modello, esito: esito.risposta ? 'ok' : esitoDaMotivo(esito.motivo), ms: Date.now() - t, motivo: esito.motivo });
      if (!esito.risposta) continue;
      const j = await esito.risposta.json();
      const r = JSON.parse((j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').replace(/^```(?:json)?\s*|\s*```$/g, ''));
      const scelto = pronti.find((p) => p.nomeStile === r.scelta);
      if (scelto) return { nomeStile: scelto.nomeStile, motivo: String(r.motivo || '').slice(0, 200) };
    }
  } catch (e) { log('giudizio sulle anteprime non riuscito', e.message.split('\n')[0]); }
  return primo;
}

// Tre anteprime da 10 secondi, poi attesa del tasto. Ritorna il piano intero dello stile scelto,
// con i file originali ancora da tagliare. null = Denis non ha scelto in tempo.
async function confrontaStili(nome, analisi, testoMateriale, fogliUsati) {
  const pronti = [];
  for (const chiesto of STILI_CONFRONTO) {
    try {
      const uno = await regiaDiUnoStile(chiesto, nome, analisi, testoMateriale, fogliUsati);
      const copia = JSON.parse(JSON.stringify(uno.piano));
      troncaPiano(copia, 10);
      fs.writeFileSync(path.join(WORK, 'piano.json'), JSON.stringify(copia, null, 1));
      await fase(nome, `✂️ Taglio dei primi 10 s · ${uno.nomeStile}`, 'tagli');
      await tagliaSegmenti(copia, analisi);
      await risaltoPersona(copia);
      await preparaGerarchia(copia, null, analisi);
      await ritagliPersona(copia);
      await gerarchiaJsonDopoRitagli(copia);
      await misuraViso(copia);
      await misuraInserti(copia);
      fs.writeFileSync(path.join(WORK, 'piano.json'), JSON.stringify(copia, null, 1));
      const sicuro = uno.nomeStile.replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'stile';
      const out = path.join(ROOT, 'out', `${nome} - PROVA 10s ${sicuro}.mp4`);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      await fase(nome, `🎬 Prova 10 s · ${uno.nomeStile}`, 'render');
      await pacchettoPronto;
      renderizza(out, uno.stile, uno.stile === 'ParametricReel' && stileParametrico ? { props: (await propsParametrici(copia, uno.regia)).file } : {});
      const durataN = probe(out).durata;
      const anteprimaMp4 = process.env.NOTIFY_URL ? await codificaAnteprima(out, durataN) : null;
      await inviaVideo(anteprimaMp4, nome, `Prova 10 secondi · ${uno.nomeStile}`, durataN, {
        prova: 10, stile: uno.nomeStile, confronta: true, tagli: copia.clips.length,
        minuti: Math.round((Date.now() - T0) / 60000),
      });
      uno.anteprima = out;
      pronti.push(uno);
      log(`anteprima pronta: ${uno.nomeStile}`);
    } catch (e) {
      log(`anteprima non riuscita per ${chiesto}:`, e.message.split('\n')[0]);
      await fase(nome, `⚠️ ${chiesto}: ${e.message.split('\n')[0].slice(0, 140)}`, 'regia');
    }
  }
  if (pronti.length < 2) throw new Error(`confronto fermo: servono almeno 2 anteprime, ne ho ${pronti.length}`);
  if (!process.env.NOTIFY_URL) throw new Error('confronto senza NOTIFY_URL: non posso chiedere lo stile in chat');
  const consiglio = await giudicaAnteprime(pronti, analisi.brief);
  log(`consiglio AI: ${consiglio.nomeStile} · ${consiglio.motivo}`);
  const url = process.env.NOTIFY_URL.replace(/\/notify$/, '/scegli');
  const token = process.env.NOTIFY_TOKEN || '';
  const apri = await fetchRiprova(url, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-regista-token': token },
    body: JSON.stringify({ run_id: process.env.GITHUB_RUN_ID || '', nome, stili: pronti.map((p) => p.nomeStile), consigliato: consiglio.nomeStile, motivo: consiglio.motivo }),
  });
  if (!apri.ok) throw new Error(`non riesco a mandare i tasti dello stile (HTTP ${apri.status})`);
  await fase(nome, `⏸ Scegli lo stile in chat (${pronti.map((p) => p.nomeStile).join(' · ')}). Se non scegli entro ${Math.round(ATTESA_SCELTA_MS / 60000)} minuti uso ${consiglio.nomeStile} (consiglio dell'AI)`, 'render');
  const fino = Date.now() + ATTESA_SCELTA_MS;
  let scelta = '';
  while (Date.now() < fino && !scelta) {
    await attesa(5000);
    try {
      const r = await fetch(`${url}?run=${encodeURIComponent(process.env.GITHUB_RUN_ID || '')}`, { headers: { 'x-regista-token': token }, signal: AbortSignal.timeout(30_000) });
      if (!r.ok) continue;
      scelta = String((await r.json())?.scelta || '');
    } catch { /* riprovo */ }
  }
  const uno = pronti.find((p) => p.nomeStile === (scelta || consiglio.nomeStile));
  if (!uno) return null;
  if (!scelta) log(`nessuna scelta in chat: vale il consiglio dell'AI (${uno.nomeStile})`);
  log(`stile scelto: ${uno.nomeStile}`);
  scegliStile(`Stile: ${uno.nomeStile}`);
  stileCorrente = uno.stile;
  fs.writeFileSync(path.join(WORK, 'regia.json'), JSON.stringify(uno.regia, null, 1));
  return uno;
}

async function main() {
  await caricaMotoreUnico();
  if (process.env.AZIONE === 'esempi') {
    return analizzaEsempi().catch(async (e) => {
      log(e.stack || e.message);
      await notifica('⚠️ analisi esempi', process.env.CARTELLA || '—', `Errore: ${e.message}`);
      process.exitCode = 1;
    });
  }
  if (process.env.AZIONE === 'regia') {
    return provaRegia().catch(async (e) => {
      log(e.stack || e.message);
      await notifica('⚠️ prova regia', process.env.CARTELLA || '—', `Errore: ${e.message}`);
      process.exitCode = 1;
    });
  }
  if (process.env.AZIONE === 'descrizione') {
    return soloDescrizione().catch(async (e) => {
      log(e.stack || e.message);
      await notifica('⚠️ descrizione', process.env.CARTELLA || '—', `Errore: ${e.message}`);
      process.exitCode = 1;
    });
  }
  if (process.env.AZIONE === 'riordina') {
    return riordina().catch(async (e) => {
      log(`riordino fermato: ${String(e.message).split('\n')[0].slice(0, 80)}`);
      await invia({ tipo: 'esito', esito: '⚠️ riordino fermato', nome: 'Archivio', testo: `Errore: ${e.message}`, ok: false });
      process.exitCode = 1;
    });
  }
  if (process.env.AZIONE === 'archivio' || process.env.AZIONE === 'squadra') {
    return archiviaDaR2(process.env.AZIONE === 'squadra').catch(async (e) => {
      log(e.stack || e.message);
      await notifica('⚠️ copia su Drive', process.env.CARTELLA || '—', `Errore: ${e.message}`);
      process.exitCode = 1;
    });
  }
  if (process.env.AZIONE === 'prepara') {
    return preparaSolo().catch(async (e) => {
      log(e.stack || e.message);
      await notifica('⚠️ analisi anticipata', process.env.CARTELLA || '—', `Errore: ${e.message}. Il montaggio, quando lo avvii, la rifà.`);
      process.exitCode = 1;
    });
  }
  try { job = trovaCartella() || {}; } catch (e) {
    log(e.stack || e.message);
    await notifica('⚠️ non montato', process.env.CARTELLA || '—', `Errore: ${e.message}`);
    process.exitCode = 1;
    return;
  }
  if (!job.nome) { log('niente da fare'); return; }
  const { nome, files } = job;
  let { vai } = job;
  log(`cartella: ${nome} (${files.length} file)`);
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.rmSync(MEDIA, { recursive: true, force: true });
  fs.rmSync(SCARICO, { recursive: true, force: true });
  fs.mkdirSync(SCARICO, { recursive: true });
  fs.mkdirSync(path.join(WORK, 'fogli'), { recursive: true });
  fs.mkdirSync(MEDIA, { recursive: true });
  tappa('avvio');
  preparaPacchetto();
  // prenoto il VAI (se il workflow non l'ha già fatto): niente doppi montaggi della stessa cartella
  if (vai && isVai(vai)) {
    try { rclone('moveto', remote(SRC_DIR, nome, vai), remote(SRC_DIR, nome, `_VAI_in_corso_${vai}`)); vai = `_VAI_in_corso_${vai}`; }
    catch (e) { log('non riesco a prenotare il VAI', e.message); }
  }
  const vaiUsato = vai ? `_VAI_usato_${nomeVaiOriginale(vai)}` : null;
  // le macchine dei pezzi possono già scaricare (per Telegram e app solo dopo, quando gli originali sono su Drive)
  let cartellaDetta = false; // 🔒 22/12: il nome alle altre macchine lo dice solo Drive, mai gli output del giro (pubblici)
  if (PREPARA && !DA_TELEGRAM && !DA_R2) cartellaDetta = segnale('cartella', { cartella: nome, origine: SRC_DIR === OUT_DIR ? '98' : '97', t0: T0 });

  // Telegram e app: originali in 01/<nome> in sottofondo, risultato direttamente in 02/<nome>
  const DEST = DA_TELEGRAM || DA_R2 ? OUT_DIR : SRC_DIR;
  let copiaOriginali = null;
  let avvisoOriginali = '';
  try {
    const isMedia = (f) => VIDEO_EXT.concat(IMAGE_EXT, AUDIO_EXT).includes(path.extname(f.Name).toLowerCase()) && !isNostro(f.Name);
    if (DA_R2) {
      await fase(nome, '📥 Scarico il girato da R2 (caricato dall\'app)', 'scarico');
      scaricoMisurato('scarico R2', SCARICO, () => scaricaDaR2(R2_ID, SCARICO));
      const n = fs.readdirSync(SCARICO).filter((f) => f !== 'manifest.json');
      if (!n.length) throw new Error('su R2 non ci sono file per questo caricamento');
      copiaOriginali = inSottofondo('rclone', comandiCopiaDrive(SCARICO, remote(IN_DIR, nome)));
    } else if (DA_TELEGRAM) {
      const refs = JSON.parse(TELEGRAM_FILE);
      await fase(nome, `📥 Scarico ${refs.length} file da Telegram`, 'scarico');
      if (!CHIAVI_TELEGRAM) throw new Error(`i video mandati in chat non sono ancora attivi: servono i secret TG_API_ID, TG_API_HASH e TELEGRAM_BOT_TOKEN su GitHub (vedi la Guida del bot). Intanto carica i file su Drive in ${IN_DIR}.`);
      scaricoMisurato('scarico Telegram', SCARICO, () => run(process.env.REGISTA_PYTHON || 'python3', [path.join(ROOT, 'scripts', 'scarica-telegram.py'), SCARICO], { stdio: 'inherit' }));
      // gli originali vanno in 97 mentre analisi, AI e render proseguono
      copiaOriginali = inSottofondo('rclone', ['copy', SCARICO, remote(IN_DIR, nome), '--transfers', '8']);
    } else {
      // correzione di un video nato da Telegram: in 98 c'è solo il risultato, gli originali sono in 97
      let dirMedia = SRC_DIR;
      let cartellaMedia = null; // percorso intero, quando il girato non sta in <dir>/<nome>
      let media = files.filter(isMedia);
      if (SRC_DIR === OUT_DIR && !media.length) {
        try {
          const in97 = JSON.parse(rclone('lsjson', remote(IN_DIR, nome), '--files-only', '--hash')).filter(isMedia);
          if (in97.length) { dirMedia = IN_DIR; media = in97; log(`originali in ${IN_DIR}/${nome}`); }
        } catch { /* non c'è nemmeno in 97 */ }
      }
      // 📦 collegamenti mancanti in 02: il parlato è in 05 · Archivio/<Prodotto> (registrato a questo video in _archivio.json),
      // o nella vecchia Parlato/<video> (i B-roll arrivano sotto)
      let soloQuesti = null;
      if (SRC_DIR === OUT_DIR && !media.length) {
        const prodotto = prodottoEsistente(rclone, REMOTE, nome);
        const inArchivio = prodotto && cartellaParlato(prodotto, nome);
        try {
          const in05 = inArchivio ? JSON.parse(rclone('lsjson', remote(inArchivio), '--files-only', '--hash')).filter(isMedia) : [];
          if (in05.length) { cartellaMedia = inArchivio; media = in05; log('originali in 05 · Archivio'); }
        } catch { /* non c'è la vecchia Parlato/<video> */ }
        if (prodotto && !media.length) {
          try {
            const reg = leggiRegistro(rclone, REMOTE, prodotto);
            const piatti = JSON.parse(rclone('lsjson', remote(DIR_ARCHIVIO, prodotto), '--files-only', '--hash')).filter((f) => isMedia(f) && reg[f.Path]?.video && stessoVideo(reg[f.Path].video, nome));
            if (piatti.length) { cartellaMedia = `${DIR_ARCHIVIO}/${prodotto}`; media = piatti; soloQuesti = piatti.map((f) => f.Name); log(`originali in 05 · Archivio: ${piatti.length}`); }
          } catch { /* non c'è nemmeno in 05 */ }
        }
      }
      for (const [k, v] of idPerNome(media)) ID_DRIVE.set(k, v);
      for (const f of media) { const k = chiaveClip(f); if (k) CHIAVE_CLIP.set(f.Name, k); }
      const peso = media.reduce((t, f) => t + (f.Size || 0), 0);
      await fase(nome, `${CORREZIONE ? '✏️ Correzione · ' : ''}📥 Scarico ${media.length} file (${mb(peso)})`, 'scarico');
      // solo il materiale: niente sottocartelle (_regista), niente video finali/note/segnali
      const elencoSoli = soloQuesti && path.join(WORK, '.da-05.txt');
      if (elencoSoli) fs.writeFileSync(elencoSoli, soloQuesti.join('\n') + '\n');
      scaricoMisurato('scarico Drive', SCARICO, () => rclone('copy', cartellaMedia ? remote(cartellaMedia) : remote(dirMedia, nome), SCARICO, '--max-depth', '1', '--transfers', '8', '--multi-thread-streams', '8', ...(elencoSoli ? ['--files-from-raw', elencoSoli] : []),
        '--exclude', '*.XML', '--exclude', '*.xml', '--exclude', '*FINALE*', '--exclude', '* - GANCIO *', '--exclude', '* - PROVA *', '--exclude', '* - documentario*', '--exclude', '* - COPERTINA*', '--exclude', '_VAI_*', '--exclude', '*.txt'));
    }
    try { rclone('copy', remote(SRC_DIR, nome), SCARICO, '--max-depth', '1', '--include', 'brief.txt'); } catch { /* cartella nuova */ }
    // 📦 i B-roll del prodotto già in 05 · Archivio/<Prodotto>/B-roll (anche dei video vecchi): l'AI sceglie quali usare
    if (!SOLO_SOTTOTITOLI) scaricoMisurato('scarico B-roll', SCARICO, () => scaricaBrollProdotto({ rclone, R: REMOTE, nome, dest: SCARICO, isMedia, dir: SRC_DIR, ids: ID_DRIVE, log }));

    // macchina dei pezzi partita insieme alla prima: il girato è scaricato, ora si aspetta la regia
    if (PEZZO && ATTENDI) {
      const limite = Date.now() + 25 * 60 * 1000;
      let esito = null;
      while (!esito && Date.now() < limite) {
        try {
          const c = rclone('lsf', remoteGiro(), '--files-only');
          if (/^via\.json$/m.test(c)) esito = 'via';
          else if (/^fine\.json$/m.test(c)) esito = 'fine';
        } catch { /* cartella dei segnali non ancora creata */ }
        if (!esito) await attesa(4000);
      }
      if (esito !== 'via') { log(esito === 'fine' ? 'il video si monta su una macchina sola: questo pezzo non serve' : 'nessun via in 25 minuti: mi fermo'); return; }
      log(`regia pronta, parto (${trascorso()})`);
    }
    // cache del giro precedente (trascrizioni già fatte, regia da correggere)
    let cache = null, regiaPrecedente = null, pianoPrecedente = null;
    // Le macchine dei pezzi riprovano per un minuto: la cartella _regista appena creata dalla prima
    // macchina a volte su Drive non si vede ancora per qualche secondo (Moero, 11/11: «directory not
    // found» un secondo dopo «regia salvata», 6 pezzi su 6 falliti e render tutto su una macchina)
    for (let prova = 0; prova < (PEZZO ? 12 : 1); prova++) {
      if (prova) await new Promise((r) => setTimeout(r, 5000));
      try {
        // solo i file della cache: la sottocartella kit (pezzi in piccolo, decine di MB) non serve al giro
        // «da zero» ignora i giri di prima, non questo: «unisci» deve avere la regia e la voce appena salvate da «monta» (22/12)
        if (!DA_ZERO || PEZZO || UNISCI) rclone('copy', remote(SRC_DIR, nome, CACHE), path.join(WORK, 'cache'), '--max-depth', '1');
        const leggiCache = (nomeFile) => {
          try { return JSON.parse(fs.readFileSync(path.join(WORK, 'cache', nomeFile), 'utf8')); }
          catch { return null; }
        };
        const ufficiale = leggiCache('materiale.json');
        const anticipato = leggiCache('materiale-anticipato.json');
        // 🔗 rifai/varianti/solo render: un file del giro di prima che non è arrivato si riprende per ID di Drive o da 05
        if (SRC_DIR === OUT_DIR && !prova && (ufficiale || anticipato)) {
          recuperaMancanti({ rclone, R: REMOTE, materiale: ufficiale || anticipato, dest: SCARICO, prodotto: prodottoEsistente(rclone, REMOTE, nome), log });
        }
        const bytePerId = new Map();
        for (const f of fs.readdirSync(SCARICO)) {
          const p = path.join(SCARICO, f);
          try { if (fs.statSync(p).isFile()) bytePerId.set(path.parse(f).name, fs.statSync(p).size); } catch { /* file sparito */ }
        }
        cache = scegliCacheAnalisi(ufficiale, anticipato, bytePerId);
        if (cache && anticipato && cache === anticipato) log('uso l\'analisi fatta prima del tap');
        regiaPrecedente = leggiCache('regia.json');
        if (SOLO_GRAFICA) pianoPrecedente = leggiCache('piano.json');
        if (VARIANTE && regiaPrecedente?.sequenza && cache?.frasi) {
          const g = spostaGancio(regiaPrecedente.sequenza.map((x) => ({ ...x, frase: normFrase(x.frase) })), { gancio: VARIANTE.gancio, sequenza: regiaPrecedente.sequenza }, cache.frasi);
          regiaPrecedente = { ...regiaPrecedente, sequenza: g.seq };
          log(`variante ${VARIANTE.n}: ${g.avviso || 'gancio non spostato'}`);
        }
      } catch { /* primo giro: nessuna cache */ }
      if (regiaPrecedente || !PEZZO) break;
      log(`regia non ancora visibile su Drive, riprovo (${prova + 1}/12)`);
    }
    // una macchina dei pezzi non scrive mai la regia: ne uscirebbe una diversa per macchina
    if (PEZZO && !regiaPrecedente) throw new Error('regia salvata non trovata');
    if (CORREZIONE && !regiaPrecedente) {
      throw new Error('questo video è stato montato con la versione precedente del regista (o non ha cache): per correggerlo serve un nuovo montaggio da zero.');
    }
    if (SOLO_SOTTOTITOLI) log('modalità solo_sottotitoli: video e audio intatti al 100%, bypasso B-roll, tagli, zoom/crop/pan e regia AI');
    if (!cache && !SOLO_SOTTOTITOLI && !DA_ZERO) {
      const ckTr = leggiCheckpoint(nome, 'trascrizione', { valida: (d) => Boolean(d.analisi?.frasi?.length) });
      if (ckTr?.analisi) {
        cache = ckTr.analisi;
        log('checkpoint trascrizione locale trovato: lo uso come cache');
      }
    }
    await fase(nome, SOLO_SOTTOTITOLI ? '🎙️ Solo sottotitoli: trascrivo la voce (video e audio restano intatti)' : '🎞️ Analizzo il girato (audio, sincronizzazione, trascrizione, fogli provino)', 'prepara');

    const briefFile = fs.existsSync(path.join(SCARICO, 'brief.txt')) ? fs.readFileSync(path.join(SCARICO, 'brief.txt'), 'utf8') : '';
    BRIEF_PIENO = conRegoleNumeri(unisciBrief(briefFile, process.env.BRIEF_EXTRA, CORREZIONE || RIRENDER ? cache?.brief : ''), CORREZIONE || RIRENDER ? '' : regoleNumeri());
    const brief = briefPerAI(BRIEF_PIENO);
    const videoInCartella = fs.readdirSync(SCARICO).filter((f) => VIDEO_EXT.includes(path.extname(f).toLowerCase()) && !isNostro(f));
    DISCORSO = SOLO_SOTTOTITOLI ? false : modoDiscorso(videoInCartella.length, brief);
    SENZA_TAGLI = SOLO_SOTTOTITOLI ? false : senzaTagli(brief);
    discorso = null;
    if (DISCORSO) log(`modalità discorso: ${videoInCartella.length === 1 ? 'un solo video in cartella' : 'chiesta nel brief'} (niente regia, solo pulizia e stile)`);
    const analisi = await analizza(nome, brief, cache);
    // ⚠️ sync a rischio (camera muta, voce del microfono non agganciata): detto subito, durante il montaggio,
    // così Denis può fermarlo prima di aspettare un video col labiale sbagliato (17/11)
    { const sync = (analisi.avvisi || []).filter((a) => /aggancia|fruscio/.test(a)); if (sync.length && !RIRENDER) await fase(nome, `⚠️ ${sync[0].slice(0, 300)}`, 'prepara'); }
    // «senza tagli»: le frasi coprono tutto il girato, pause comprese (solo le prime volte: in correzione e
    // "Solo render" il materiale salvato è già così)
    if (SENZA_TAGLI) { if (!soloSilenzi(brief)) senzaBuchi(analisi); log(soloSilenzi(brief) ? 'solo silenzi: tutto il discorso resta, tolte solo le pause' : 'senza tagli: il girato resta intero, l\'AI sceglie solo la grafica'); }
    if (!SOLO_SOTTOTITOLI) {
      const { immagini, foglio: foglioImmagini } = SOTTO.misura('foto e loghi', () => preparaImmagini(analisi.foto || []));
      analisi.immagini = immagini;
      SOTTO.misura('foto e loghi', () => loghiDallaLibreria(analisi));
      analisi.foglioImmagini = foglioImmagini;
    } else {
      analisi.immagini = [];
      analisi.foglioImmagini = null;
    }
    analisiCorrente = analisi;
    logTempiPrepara();
    segnaIdDrive(analisi, ID_DRIVE);
    fs.writeFileSync(path.join(WORK, 'materiale.json'), JSON.stringify(analisi, null, 1));
    const testoMateriale = SOLO_SOTTOTITOLI ? '' : materialePerAI(analisi);
    if (!SOLO_SOTTOTITOLI) fs.writeFileSync(path.join(WORK, 'materiale.md'), testoMateriale);
    const fogli = SOLO_SOTTOTITOLI ? [] : [...analisi.sorgenti.flatMap((s) => s.fogli || []), ...(analisi.foglioImmagini ? [analisi.foglioImmagini] : [])];

    const sinc = analisi.sorgenti.filter((s) => s.sync).length;
    const voci = analisi.sorgenti.filter((s) => s.principale).map((s) => `${s.id} (${s.nomeDispositivo})`).join(', ');
    const stima = SOLO_SOTTOTITOLI ? { testo: 0, immagini: 0, totale: 0 } : stimaToken(fs.readFileSync(path.join(ROOT, 'scripts', 'prompt-regista.md'), 'utf8') + testoMateriale, fogli);
    consumi.stima = { totale: stima.totale, esatta: false };
    if (!SOLO_SOTTOTITOLI) log(`stima materiale per l'AI: ${stima.testo} token di testo + ${stima.immagini} di immagini (${fogli.length} fogli)`);
    // lo stile chiesto al bot (input brief) vale più di quello scritto in brief.txt o nel giro precedente
    let { stile, avviso: avvisoStile } = scegliStile([process.env.BRIEF_EXTRA || '', brief].join('\n'));
    stileCorrente = stile;
    // 🛑 mai un montaggio di soli B-roll (Anker, 15/12): se il parlato non c'è o non ha parole ma in B-roll/ ci sono file, il giro si ferma
    // (solo_sottotitoli non monta: video e audio restano intatti, qui non si ferma)
    if (!SOLO_SOTTOTITOLI) { const stop = parlatoMancante(analisi, { brief: BRIEF_PIENO || brief, senzaVoceVoluto: senzaVoceVoluto() });
      if (stop) { log(stop); throw new Error(stop); } }
    if (!SOLO_SOTTOTITOLI) {
      const sd = sceltaDurata(BRIEF_PIENO || brief, { stile: stileSuMisura?.testoAI || '', formula: formulaStile() });
      DURATA_BRIEF = sd.durata;
      if (sd.da) log(`durata: ${DURATA_BRIEF ? `${DURATA_BRIEF.join('–')} s` : 'libera'} (da ${sd.da})`);
    }
    if (stile !== STILI[0]) log(`stile: ${stile}`);
    const pesoAI = ` · materiale ≈ ${kTok(stima.totale)} token`;
    // modalità discorso: la sequenza la decide lo script (tutte le frasi in ordine, tolte solo false
    // partenze e ripetizioni); l'AI sceglie solo le scritte dello stile. Se il video non ha parlato
    // (un solo video di sole riprese) si torna alla regia normale
    if (!SOLO_SOTTOTITOLI) {
      if (DISCORSO && analisi.frasi.length < 3) { DISCORSO = false; log('un solo video ma quasi senza parlato: regia normale'); }
      if (!DISCORSO && analisi.frasi.length >= 3 && discorsoConBroll(analisi.sorgenti, brief)) {
        DISCORSO = true;
        log('modalità discorso: un solo video parlato, gli altri sono B-roll (tutto il parlato, B-roll sopra la voce)');
      }
    }
    // nel discorso l'AI vede solo i fogli dei B-roll (le inquadrature della voce non si scelgono)
    const fogliDiscorso = SOLO_SOTTOTITOLI ? [] : analisi.sorgenti.filter((s) => !s.principale).flatMap((s) => s.fogli || []);
    const nuovaRegia = SOLO_SOTTOTITOLI ? true : !(RIRENDER && regiaPrecedente); // "Solo render" riusa la regia salvata
    REGIA_NUOVA = nuovaRegia;
    if (!SOLO_SOTTOTITOLI && DISCORSO && nuovaRegia && !CORREZIONE) {
      const d = preparaDiscorso(analisi), { durata } = d;
      log(`discorso: ${d.sequenza.length} frasi su ${analisi.frasi.length} (${durata.toFixed(0)} s)${d.tolte.length ? `, tolte ${d.tolte.map((x) => `${x.id} ${x.motivo}`).join(', ')}` : ''}`);
      for (const x of d.tolte) log(`✂️ ${x.id} tolta (${x.motivo}): «${String(analisi.frasi.find((f) => f.id === x.id)?.testo || '').slice(0, 80)}»`);
      await fase(nome, `🎙️ Discorso: ${d.sequenza.length} frasi in ordine (${Math.round(durata)} s), tolgo pause e ripetizioni${daAccorciare(durata, DURATA_BRIEF) ? ` e lo accorcio a ${DURATA_BRIEF[0]}–${DURATA_BRIEF[1]} s come chiede il brief` : ''}`, 'regia');
    }
    const confronto = !SOLO_SOTTOTITOLI && STILI_CONFRONTO.length >= 2 && nuovaRegia && !CORREZIONE && !RIRENDER;
    if (!confronto && !SOLO_SOTTOTITOLI) {
      if (RIRENDER) await fase(nome, regiaPrecedente ? '🎨 Rifaccio solo il render: stessa regia, colore e grafica aggiornati' : '⚠️ Nessuna regia precedente: la riscrivo', 'regia');
      else if (!discorso) await fase(nome, CORREZIONE ? `🧠 Applico la correzione: “${CORREZIONE.slice(0, 120)}”${pesoAI}`
        : `🧠 Scelgo i tagli: ${analisi.sorgenti.length} sorgenti, voce da ${voci || '—'}, ${sinc} camere sincronizzate, ${analisi.frasi.length} frasi${brief ? ', con brief' : ''}${pesoAI}`, 'regia');
    }
    const musicaChiesta = SOLO_SOTTOTITOLI ? null : richiestaMusica([process.env.BRIEF_EXTRA || '', brief].join('\n'));
    if (musicaChiesta) {
      try { catalogoMusica = preparaCatalogoMusica(); } catch (e) { log('musica: catalogo non disponibile', e.message.split('\n')[0]); }
    }
    // azione "render": stessa regia del giro prima, si rifanno solo colore, tagli e grafica.
    // Confronto: le anteprime sono già uscite, qui arriva il piano intero dello stile scelto.
    let regia;
    let piano;
    let avvisi = [];
    const ckPiano = (!CORREZIONE && !confronto && nuovaRegia && !RIRENDER)
      ? leggiCheckpoint(nome, 'piano', {
        valida: (d) => d.impronta === analisi.impronta && d.stile === stile && Boolean(d.soloSottotitoli) === SOLO_SOTTOTITOLI && Boolean(d.piano?.clips?.length),
      })
      : null;
    if (ckPiano) {
      regia = ckPiano.regia;
      piano = ckPiano.piano;
      if (regia) fs.writeFileSync(path.join(WORK, 'regia.json'), JSON.stringify(regia, null, 1));
      log(`checkpoint piano riusato (${piano.clips.length} clip, stile ${stile}): salto regia AI`);
    } else if (SOLO_SOTTOTITOLI) {
      ({ regia, piano } = costruisciPianoSoloSottotitoli({ sorgenti: analisi.sorgenti, fps: analisi.fps, nome, stileSuMisura }));
      fs.writeFileSync(path.join(WORK, 'regia.json'), JSON.stringify(regia, null, 1));
      if (avvisoStile) piano.note = [`⚠️ ${avvisoStile}`, piano.note].filter(Boolean).join(' · ');
      log(`solo_sottotitoli: ${piano.clips.length} clip intatte, ${piano.parole.length} parole trascritte, stile ${stileParametrico || stileSuMisura?.nome || stile}`);
    } else if (confronto) {
      const scelto = await confrontaStili(nome, analisi, testoMateriale, discorso ? fogliDiscorso : fogli);
      if (!scelto) {
        if (copiaOriginali) { try { await copiaOriginali; } catch (e) { log('copia degli originali non riuscita', e.message); } }
        try { rclone('copyto', path.join(WORK, 'materiale.json'), remote(SRC_DIR, nome, CACHE, 'materiale.json')); }
        catch (e) { log('cache del confronto non salvata', e.message); }
        await notifica('⏸ scelta non arrivata', nome, 'Non hai scelto uno stile entro 12 minuti. Il girato è ancora in 01 · Da editare e la trascrizione è salvata. Rilancia il confronto quando vuoi.', { ok: false });
        return;
      }
      stile = scelto.stile;
      avvisoStile = scelto.avviso;
      regia = scelto.regia;
      piano = scelto.piano;
      avvisi = scelto.avvisi;
      await fase(nome, `✅ Stile scelto: ${scelto.nomeStile}. Monto il video intero, senza riscaricare`, 'tagli');
    } else {
      const fatto = stileSuMisura?.grafica.beat ? await montaBeat(analisi, nome)
        : !nuovaRegia
        ? (fs.writeFileSync(path.join(WORK, 'regia.json'), JSON.stringify(regiaPrecedente, null, 1)), { regia: regiaPrecedente, risultato: risolviRegia(perRegia(regiaPrecedente), analisi) })
        : await chiediRegia(testoMateriale, discorso ? fogliDiscorso : fogli, CORREZIONE ? regiaPrecedente : null, (r) => risolviRegia(perRegia(r), analisi)).catch((e) => {
          // discorso: senza AI il video esce lo stesso, con i sottotitoli dello stile ma senza scritte grandi
          if (!discorso) throw e;
          log(`regia del discorso senza AI (${e.message.split('\n')[0]}): niente scritte grandi`);
          const r = { titolo: nome, soggetto: '', sequenza: discorso.sequenza, keywords: [], flickers: [], note: 'scritte grandi non scelte: AI non disponibile', discorso: true };
          return { regia: r, risultato: risolviRegia(r, analisi) };
        });
      regia = fatto.regia;
      if (CORREZIONE && regiaPrecedente?.parole_corrette?.length && !regia.parole_corrette) regia.parole_corrette = regiaPrecedente.parole_corrette;
      ({ piano, avvisi } = fatto.risultato);
      // ✏️ solo grafica: la sequenza torna quella salvata (anche se l'AI o la rilettura del racconto l'hanno cambiata)
      if (SOLO_GRAFICA && regiaPrecedente?.sequenza) {
        regia = conSequenzaDi(regia, regiaPrecedente);
        ({ piano, avvisi } = risolviRegia(perRegia(regia), analisi));
        log('correzione solo grafica: sequenza della regia salvata');
      }
      // B-roll di repertorio: si scaricano le ricerche dell'AI e si rifà il piano con quei video
      if (await scaricaStock(conSequenza(regia), analisi)) ({ piano, avvisi } = risolviRegia(perRegia(regia), analisi));
      // le parole corrette dalla prova di lettura stanno nella regia: "Solo render" e le macchine dei pezzi rifanno
      // il piano dalla regia e le riapplicano (16/11: «Ajax» era tornato nei sottotitoli al posto di «Ajazz»)
      riapplicaParole(piano, regia);
      // 📖 prova di lettura del testo montato, prima di tagliare e renderizzare
      if (nuovaRegia && !stileSuMisura?.grafica.beat) {
        await fase(nome, '📖 Rileggo il testo montato come lo sentirà chi guarda', 'regia');
        ({ regia, piano, avvisi } = await provaDiLettura(regia, piano, avvisi, analisi, [briefPerAI(process.env.BRIEF_EXTRA || ''), CORREZIONE || ''].join(' ')));
      }
      // salvata con la sequenza vera: "Solo render" e "Correggi" ripartono da questa
      if (DISCORSO && nuovaRegia) Object.assign(regia, { sequenza: conFilo(conSequenza(regia)).sequenza, discorso: true });
      if (nuovaRegia) fs.writeFileSync(path.join(WORK, 'regia.json'), JSON.stringify(regia, null, 1));
      if (avvisi.length) log('avvisi regia:', avvisi.join(' | '));
      if (regia.scaletta) log('scaletta:', [].concat(regia.scaletta).join(' → '));
      log('testo montato:', piano.testo);
      if (avvisoStile) analisi.avvisi = [...(analisi.avvisi || []), avvisoStile];
      if (analisi.avvisi?.length) piano.note = [...analisi.avvisi.map((a) => `⚠️ ${a}`), piano.note].filter(Boolean).join(' · ');
      if (discorso) { if (discorso.troppo) logUnaVolta(`discorso: ${discorso.troppo}`); piano.note = [`🎙️ Discorso (un solo video): tenute ${discorso.tenute ?? discorso.sequenza.length} frasi su ${discorso.sequenza.length}, in ordine${discorso.riserva ? ' (testo NON ripulito: oggi ha risposto solo il modello di riserva di Gemini)' : ''}${discorso.tolte.length ? `, tolte ${discorso.tolte.length} tra false partenze e ripetizioni` : ''}`, discorso.troppo ? `⚠️ Discorso: ${discorso.troppo}` : '', piano.note].filter(Boolean).join(' · '); }
      if (nuovaRegia) { const nm = notaModello(consumi.ai?.modello, Boolean(discorso?.riserva)); if (nm) piano.note = [nm, piano.note].filter(Boolean).join(' · '); }
      // effetti sonori sotto la voce: più bassa la voce registrata, più bassi gli effetti (~12–16 dB sotto)
      const livelloVoce = Math.max(-60, ...analisi.sorgenti.filter((s) => s.principale && s.livello != null).map((s) => s.livello));
      piano.sfx = process.env.REGISTA_SFX === '0' ? false
        : { volume: +Math.min(0.6, Math.max(0.1, livelloVoce > -60 ? 10 ** ((livelloVoce + 2) / 20) : 0.25)).toFixed(3) };
      if (stileSuMisura) { piano.grafica = stileSuMisura.grafica; piano.miniatureProfilo = (analisi.immagini || []).filter((im) => !im.icona && !/^copertina\b/i.test(im.id)).map((im) => im.file).slice(0, 5); if (!piano.miniatureProfilo.length) delete piano.miniatureProfilo; DIAG_ELABORATO = completaPianoElaborato(piano); log(DIAG_ELABORATO); }
      piano.fps = analisi.fps || 30;
      if (piano.fps !== 30) log(`video a ${piano.fps} fps (come la camera principale)`);
      // b/n solo se lo stile lo prevede: con "Bianco e nero: no" (o uno stile pronto) i "bn" della regia
      // non valgono (12K Quality rifatto sulla regia del Narrativo, 19/10: un pezzo era uscito in b/n)
      if (!stileSuMisura || stileSuMisura.grafica.biancoNero === 'no') for (const c of piano.clips) delete c.bn;
      regolaPiano(piano);
      if (vuoleCameraFissa(BRIEF_PIENO)) piano.microPush = false; // 🎥 src/camera.ts
      // ✏️ solo grafica: stessi tagli (file, inizio e fine sul girato) del piano.json salvato in _regista
      if (SOLO_GRAFICA && pianoPrecedente?.clips?.length) {
        const durata = (cs) => cs.reduce((t, c) => t + (c.end - c.start), 0);
        const nuova = durata(piano.clips), prima = durata(pianoPrecedente.clips);
        if (Math.abs(nuova - prima) > 0.1) log(`correzione solo grafica: la regia rifatta durava ${nuova.toFixed(1)} s, rimetto i tagli di prima (${prima.toFixed(1)} s)`);
        piano.clips = bloccaClip(piano.clips, pianoPrecedente.clips, analisi.sorgenti);
        piano.note = ['✏️ Correzione solo grafica: tagli e durata come prima', piano.note].filter(Boolean).join(' · ');
      } else if (SOLO_GRAFICA) log('correzione solo grafica: piano.json salvato non trovato, blocco solo la sequenza della regia');
    }
    // ✂️ taglio fine del parlato, solo per gli stili che lo chiedono (31/12): prima di impronta e pulizia della voce, uguale su ogni macchina
    if (!SOLO_GRAFICA) await parlatoFine(piano, analisi);
    if (!ckPiano && !PROVA_SECONDI && !VARIANTE) {
      try {
        salvaCheckpoint(nome, 'piano', {
          impronta: analisi.impronta,
          stile,
          soloSottotitoli: SOLO_SOTTOTITOLI,
          regia,
          piano,
        });
      } catch (e) { log('checkpoint piano non salvato', String(e.message).split('\n')[0]); }
    }
    if (confronto) log('testo montato:', piano.testo);
    // Regia e trascrizione salvate subito, dove le cerca il giro dopo (09/11). Prima finivano su Drive
    // solo a render riuscito: un render fallito buttava via la regia già pagata e "Solo render"
    // rispondeva "Nessuna regia precedente". Non per le correzioni: riprovate, si applicherebbero due
    // volte alla regia già corretta.
    let regiaSalvata = !nuovaRegia;
    if (nuovaRegia && !CORREZIONE) {
      // la cartella _regista si crea PRIMA, una volta sola: due copie partite insieme la creavano due volte
      // (su Drive due cartelle con lo stesso nome) e le macchine dei pezzi leggevano quella senza regia.json
      // («regia salvata non trovata», 6 pezzi su 6 falliti e render su una macchina sola: Ajazz AJ159 V2, 12/11)
      try { assicuraCartellaDrive(rclone, remote(SRC_DIR, nome, CACHE)); } catch (e) { log('cartella della regia non creata in anticipo', String(e.message).split('\n')[0]); }
      conFonti();
      const salva = Promise.all(['regia.json', 'materiale.json'].filter((f) => fs.existsSync(path.join(WORK, f)))
        .map((f) => inSottofondo('rclone', ['copyto', path.join(WORK, f), remote(SRC_DIR, nome, CACHE, f)])))
        .then(() => true, (e) => { log('regia non salvata in anticipo', String(e.message).split('\n')[0]); return false; });
      if (PREPARA) regiaSalvata = await salva;
    }
    // Montaggio su più macchine: qui la prima si ferma e passa la mano. Solo per il video intero senza
    // correzioni, prove o confronto; se la regia o gli originali non sono su Drive si va avanti qui, da soli.
    // gerarchia-3 (16/12): mai a pezzi, perché viso, luce dei B-roll, maschera e classificazione AI valgono per blocchi interi
    // e otto macchine le calcolerebbero ognuna per conto suo (blocchi diversi a cavallo dei pezzi, 8 chiamate a Gemini)
    if (PREPARA && regiaSalvata && !CORREZIONE && !PROVA_SECONDI && !confronto && !stileSuMisura?.grafica.beat && !(await gerarchiaAttiva()) && !(await tahrimaAttiva()) && process.env.AZIONE !== 'kit' && process.env.GITHUB_OUTPUT) {
      let originali = true;
      if (copiaOriginali) {
        try { await copiaOriginali; if (DA_R2) cancellaR2(R2_ID); copiaOriginali = null; }
        catch (e) { originali = false; log('originali non ancora su Drive: monto su questa macchina', e.message); }
      }
      if (originali && !cartellaDetta) cartellaDetta = segnale('cartella', { cartella: nome, origine: SRC_DIR === OUT_DIR ? '98' : '97', t0: T0 });
      if (originali && !cartellaDetta) log('Drive non prende il nome del video per le altre macchine: monto su questa');
      if (originali && cartellaDetta) {
        if (vai) { try { rclone('moveto', remote(SRC_DIR, nome, vai), remote(SRC_DIR, nome, vaiUsato)); } catch (e) { log('VAI non rinominato', e.message.split('\n')[0]); } }
        const voceGiro = voceDelGiroPrima(piano, nome); // insieme al brano, si aspetta prima del «via»
        // 🎵 il brano ElevenLabs si genera qui, una volta, e va nella cache del giro prima del «via»
        if (musicaChiesta && musicaElevenLabs(musicaChiesta) && !piano.beat) {
          // +10 s (10/12): il mix ne usa fino a totale+3 e l'attacco del brano si taglia; con +3 era corto e ripartiva da capo alla fine
          const g = await generaMusica({ prompt: promptMusica(regia), durata: piano.clips.reduce((t, c) => t + c.end - c.start, 0) + 10 });
          if (g.file) { try { rclone('copyto', g.file, remote(SRC_DIR, nome, CACHE, fileMusicaGiro(promptMusica(regia)))); } catch (e) { log('brano ElevenLabs non salvato per le altre macchine', String(e.message).split('\n')[0]); } }
          log(`musica ElevenLabs per il giro: ${g.file ? (g.da === 'cache' ? 'dalla cache' : 'generata') : `non generata (${g.errore})`}`);
        }
        await voceGiro;
        segnale('telemetria', { voci: VOCI, tappe: tempiGiro().tappe });
        passata = true;
        segnale('via');
        fs.appendFileSync(process.env.GITHUB_OUTPUT, `pezzi_giro=${GIRO_PEZZI}\npezzi_origine=${SRC_DIR === OUT_DIR ? '98' : '97'}\npezzi_t0=${T0}\n`);
        log(`regia pronta e salvata: tagli e render passano alle altre macchine (${trascorso()})`);
        return;
      }
    }
    const nomeStile = stileSuMisura?.nome || stile;
    // Kal: inquadratura fissa come nei riferimenti, niente zoom alternato sui tagli
    if (stile === 'Kal' || stile === 'KalOrizzontale' || SOLO_SOTTOTITOLI) for (const c of piano.clips) c.punch = false;
    // ParametricReel (11/12, Denis): niente punch alternato a ogni taglio (né quello fatto qui con ffmpeg, dal centro):
    // lo zoom lo fa il motore, ancorato agli occhi (adatta-regia: push-in continuo, punch-in solo sull'enfasi)
    if (stile === 'ParametricReel') for (const c of piano.clips) c.punch = false;
    if (stile === 'KalOrizzontale' && giaMontato(BRIEF_PIENO)) piano.lampo = false;
    // 🎬 «Hollywood: sì» (brief o stile): luce anamorfica e Camera Impact (scripts/hollywood.mjs)
    if (vuoleHollywood(BRIEF_PIENO, stileSuMisura?.grafica)) piano.hollywood = true;
    if (SOLO_SOTTOTITOLI) delete piano.hollywood;
    // 🛑 critico del gancio (scripts/controlli-video.mjs): primi 3 s da scroll-stopper, corretto dove si può; nel log solo numeri
    if (!SOLO_SOTTOTITOLI && !PROVA_SECONDI && !RIRENDER) {
      const g = correggiGancio(piano, { cameraFissa: stile === 'Kal' || stile === 'KalOrizzontale' || piano.microPush === false || vuoleCameraFissa(BRIEF_PIENO) });
      log(`critico del gancio: ${g.prima.ok ? 'ok' : g.prima.problemi.join(', ')} → ${g.dopo.ok ? 'ok' : g.dopo.problemi.join(', ')} (cambi ${g.dopo.numeri.cambi}, fermo ${g.dopo.numeri.fermo} s, prima frase ${g.dopo.numeri.parole} parole, ${g.salti} micro-salti${g.anticipata ? ', grafica anticipata' : ''})`);
      if (g.dopo.problemi.includes('frase')) piano.note = [`🛑 la prima frase ha ${g.dopo.numeri.parole} parole (meglio 14 al massimo)`, piano.note].filter(Boolean).join(' · ');
    }
    // ⏱️ pause di pensiero: la pausa più lunga tra due parole del piano finito (soglie in scripts/taglio.mjs)
    // la stessa cosa misurata sulla traccia: i buchi dentro i pezzi (parole allungate da Groq) non si vedono dai tempi di Whisper
    if (!SOLO_SOTTOTITOLI) { const voci = Object.fromEntries((analisiCorrente?.sorgenti || []).filter((x) => x.voce && x.silenzi?.length).map((x) => [x.voce, x.silenzi]));
      const limite = PROFILO.pausaMax + PROFILO.attacco + PROFILO.coda + 0.1, a = silenzioPiuLungoNeiPezzi(piano, voci, { oltre: limite });
      if (a) { log(`silenzio nei pezzi (sulla traccia): il più lungo ${a.max.toFixed(2)} s${a.dove ? ` a ${a.dove.at} s` : ''}, ${a.n} pezzi sopra ${limite.toFixed(2)} s`); if (a.n) piano.note = [`⚠️ ${a.n} pezzi con un silenzio oltre ${limite.toFixed(2)} s (il più lungo ${a.max.toFixed(1)} s)`, piano.note].filter(Boolean).join(' · '); } }
    if (!SOLO_SOTTOTITOLI) { const limite = PROFILO.pausaMax + PROFILO.attacco + PROFILO.coda + 0.1, p = pausaMassimaTraParole(piano, { oltre: limite });
      log(`pause tra le parole: la più lunga ${p.max.toFixed(2)} s${p.dove ? ` («${p.dove.da}» → «${p.dove.a}» a ${p.dove.at} s)` : ''}, ${p.n} sopra ${limite.toFixed(2)} s (taglio ${PROFILO.id})`);
      if (p.n) piano.note = [`⚠️ ${p.n} pause oltre ${limite.toFixed(2)} s tra le parole (la più lunga ${p.max.toFixed(1)} s)`, piano.note].filter(Boolean).join(' · '); }
    if (!SOLO_SOTTOTITOLI && !PROVA_SECONDI) { const n = chiusuraScoperta(piano); if (n) log(`chiusura a volto scoperto: ${n} tra card e schermate tolte o accorciate sull'ultima frase`); }
    if (!SOLO_SOTTOTITOLI) { const stop = timelineSenzaParlato(piano, analisiCorrente, { brief: BRIEF_PIENO, senzaVoceVoluto: senzaVoceVoluto() });
      if (stop) { log(stop); throw new Error(stop); } }
    if (PROVA_SECONDI) { troncaPiano(piano, PROVA_SECONDI, PROVA_DA); log(`render di prova: ${PROVA_DA ? `da ${PROVA_DA} s, ` : 'primi '}${PROVA_SECONDI} s (${piano.clips.length} tagli)`); }
    // i pezzi scelti, prima del render vero: la card dell'app distingue tagli e render
    await fase(nome, SOLO_SOTTOTITOLI ? `🎞️ Preparo ${piano.clips.length} video intatti (solo sottotitoli)` : `✂️ Taglio ${piano.clips.length} pezzi`, 'tagli');
    // render su più macchine: questa taglia solo il suo tratto, oppure (chi riunisce) solo le clip della copertina
    const impronta = improntaPiano(piano, stile);
    let solo = null, mio = null, pezzi = null;
    // cosa si chiede a Ultron per questo piano; null = spento (solo sottotitoli, prove, «Motion graphic: no»)
    const testoMotion = `${stileSuMisura?.testoAI || ''}\n${brief || ''}`;
    const quandoServe = !vuoleMotion(testoMotion);
    const richiestaUltron = (p) => {
      if (SOLO_SOTTOTITOLI || PROVA_SECONDI || (quandoServe && (rifiutaMotion(testoMotion) || (stile === 'ParametricReel' && editorialeDi(stileParametrico)?.grafiche)))) return null; // eterno-v1: solo se chieste nel brief
      // Ultron 2: con le schermate sopra la testa le motion graphic sono già nel render; restano gli spazi «animazione»
      const spazi = !quandoServe && stileSuMisura?.grafica?.schermate === 'sopra' ? (p.schermate || []).filter((x) => x.tipo === 'animazione') : null;
      // il gancio del render (30/11) sta in alto come le grafiche: Ultron parte dopo
      const g0 = (p.keywords || []).find((k) => k.gancio);
      // «quando serve»: mai sopra le grafiche dello stile (parola grande, icone, schede)
      const occupati = quandoServe ? [...(p.keywords || []), ...(p.icone || []), ...(p.schermate || [])].map((k) => [k.at, k.at + (k.dur || 3)]) : [];
      return { brief: briefPerAI(brief || ''), spazi, libero: g0 ? +(g0.at + g0.dur + 0.3).toFixed(2) : 0, quandoServe, occupati };
    };
    let ultronPrima = null; // ⏱️ 22/12: le scene 3D partono mentre si aspettano i pezzi (scripts/ultron-prima.mjs)
    if (PEZZO) {
      const pos = fotogrammiClip(piano.clips, piano.fps || 30);
      const { passo, intervalli } = dividi(pos.durata, PEZZO.n);
      mio = { i: PEZZO.i, quanti: intervalli.length, passo, durata: pos.durata, fps: piano.fps || 30, impronta, tratto: intervalli[PEZZO.i] || null };
      fs.mkdirSync(DIR_PEZZO, { recursive: true });
      fs.writeFileSync(path.join(DIR_PEZZO, 'pezzo.json'), JSON.stringify(mio));
      if (!mio.tratto) { log(`pezzo ${PEZZO.i + 1}/${PEZZO.n}: il video ha solo ${intervalli.length} pezzi, niente da fare`); return; }
      // le clip del tratto più una per parte: senza margine (prova del 10/11 con 6 macchine) il render
      // chiedeva anche il pezzo vicino e due macchine su sei si fermavano
      solo = clipDelTratto(pos.clip, mio.tratto[0], mio.tratto[1], 1);
      // le clip della copertina che cominciano nel mio tratto: le foto le faccio io (chi riunisce non taglia)
      mio.copertina = [...clipPerCopertina(piano, analisi)].filter((i) => pos.clip[i].da >= mio.tratto[0] && pos.clip[i].da <= mio.tratto[1]);
      log(`pezzo ${PEZZO.i + 1}/${intervalli.length}: fotogrammi ${mio.tratto[0]}–${mio.tratto[1]} di ${pos.durata}, ${solo.size} clip su ${piano.clips.length}`);
    } else if (UNISCI) {
      // 16/12: «unisci» parte insieme ai pezzi e ha già scaricato e preparato tutto: qui aspetta che abbiano finito
      if (process.env.ATTENDI_PEZZI === '1' && process.env.PEZZI_TOKEN) {
        tappa('attesa pezzi');
        try {
          // una copia: le scene a mano entrano nel piano vero più avanti, ma tolgono grafiche e occupano spazi già adesso
          const copia = structuredClone(piano);
          if (!SOLO_SOTTOTITOLI) (await import('./scene-mano.mjs')).scenaNelPiano(copia, brief || '');
          const richiesta = process.env.ULTRON_BDM === '0' ? null : richiestaUltron(copia);
          const { avviaUltronPrima, clipSullaLinea, frasiDaParole } = await import('./ultron-prima.mjs');
          const frasi = frasiDaParole(copia.parole);
          if (richiesta && (richiesta.spazi || frasi.length)) {
            const { dimensioni } = await import(MOD_FORMATO);
            const { width: w, height: h } = dimensioni(stile === 'KalOrizzontale' ? '16:9' : stile === 'ParametricReel' ? formatoGiro() : '9:16');
            ultronPrima = avviaUltronPrima({ richiesta, log, base: { clips: clipSullaLinea(piano.clips, analisi.sorgenti, filtroTecnico), frasi, durata: piano.clips.reduce((t, c) => t + c.end - c.start, 0), fps: piano.fps || 30, w, h } });
          }
        } catch (e) { log('Ultron in anticipo non partito:', String(e.message).slice(0, 160)); }
        const { aspettaPezzi, elencaJobsGiro } = await import('./attesa-pezzi.mjs');
        const a = await aspettaPezzi({ elenca: () => elencaJobsGiro(process.env), dormi: attesa, limiteMs: 55 * 60 * 1000 });
        log(`attesa pezzi: ${a.esito}, ${a.finiti}/${a.quanti} finiti dopo ${Math.round(a.ms / 1000)} s${a.errori ? ` (${a.errori} risposte dell'API non lette)` : ''}`);
        tappa('tagli');
      }
      riprendiTelemetria();
      const qui = path.join(WORK, 'pezzi');
      scaricaPezziDelGiro(qui, nome);
      pezzi = leggiPezzi(qui, impronta);
      { const v = (pezzi || []).flatMap((x) => x.viso || []).sort((a, b) => a[0] - b[0]); if (v.length) { piano.viso = v; log(`viso dai pezzi: ${v.length} misure`); } }
      // la copertina si fa solo per il video intero: nelle prove non si taglia niente
      if (pezzi && !PROVA_SECONDI) {
        // le foto della copertina arrivano dai pezzi; se ne manca qualcuna si tagliano qui quelle clip
        const serve = clipPerCopertina(piano, analisi);
        const trovate = new Map();
        for (const x of pezzi) for (const i of serve) {
          const fs3 = [0, 1, 2].map((j) => path.join(x.dir, 'copertina', `${i}-${j}.jpg`));
          if (fs3.every((f) => fs.existsSync(f))) trovate.set(i, fs3);
        }
        if ([...serve].every((i) => trovate.has(i))) { fotoCopertina = trovate; solo = new Set(); }
        else solo = serve;
      } else if (pezzi) solo = new Set();
      else {
        ripiegoPezzi = true; log('pezzi delle altre macchine incompleti o di un altro piano: faccio tagli e render qui');
        ultronPrima?.pulisci(); ultronPrima = null; // il render intero vuole tutta la CPU e il disco: Ultron dopo, come sempre
      }
    }
    // 🥊 sfida dei ganci (scripts/sfida-ganci.mjs): le aperture B e C si scelgono sul piano; chi riunisce i pezzi taglia anche le loro clip
    let sfida = null;
    if (!mio && stile === 'ParametricReel' && !SOLO_SOTTOTITOLI && !PROVA_SECONDI && !VARIANTE && vuoleSfida(BRIEF_PIENO)) {
      sfida = scegliAperture(piano, regia);
      log(`🥊 sfida dei ganci: ${sfida.aperture.length + 1} aperture${sfida.avvisi.length ? ` (${sfida.avvisi.join('; ')})` : ''}`);
      if (pezzi && sfida.aperture.length) solo = new Set([...solo, ...clipDellaSfida(piano, sfida.aperture)]);
    }
    else if (vuoleSfida(BRIEF_PIENO) && stile !== 'ParametricReel' && !PROVA_SECONDI) piano.note = ['⚠️ Sfida dei ganci saltata: funziona con blackden-v1 e con gli stili salvati', piano.note].filter(Boolean).join(' · ');
    if (SOLO_SOTTOTITOLI) {
      const perFile = new Map(analisi.sorgenti.filter((s) => s.tipo === 'video').map((s) => [s.file, s]));
      const lavori = piano.clips.map((c, i) => async () => {
        const s = perFile.get(c.file);
        if (!s) throw new Error(`sorgente sconosciuta ${c.file}`);
        const seg = `seg_${String(i).padStart(3, '0')}.mp4`;
        const mia = !solo || solo.has(i);
        if (mia) {
          const { modalita, args } = comandiVideoSoloSottotitoli(s, path.join(MEDIA, seg), { fps: piano.fps || 30 });
          log(`solo_sottotitoli: preparo ${seg} (${modalita}, zero crop/zoom/tagli)`);
          await eseguiUno('ffmpeg', args);
        }
        Object.assign(c, { file: seg, start: 0, end: +(c.end - c.start).toFixed(3), sorgente: s.id, daSorgente: 0, punch: false, broll: false, muto: false, volume: 1 });
      });
      const conc = calcolaConcorrenzaFfmpeg(analisi.sorgenti, { defaultLavoratori: TAGLI_INSIEME });
      await pool(lavori, conc);
    } else {
      await tagliaSegmenti(piano, analisi, solo, Boolean(musicaChiesta && !piano.beat));
      tappa('risalto persona');
      if (!pezzi) await risaltoPersona(piano, solo);
      tappa('ritagli persona');
      if (!pezzi) await preparaGerarchia(piano, solo, analisi);
      if (!pezzi) await ritagliPersona(piano, solo);
      if (!pezzi) await gerarchiaJsonDopoRitagli(piano);
      if (!pezzi) await misuraViso(piano, solo);
      if (!pezzi || sfida?.aperture.length) await misuraInserti(piano);
      // 🖼️ foto e screenshot a tutto schermo in 3D (7/12): se una scena non riesce resta la scheda 2D. Il motore unico le disegna da sé
      // (src/stili/InsertoReel.tsx): la scena 3D finiva dentro una scheda da 620 px, e ognuna costava più di un minuto
      if (!pezzi && stile !== 'ParametricReel') {
        tappa('inserti 3D');
        const [{ inserti3D }, { renderScena }] = await Promise.all([import('./inserto-3d.mjs'), import('./bdm.mjs')]);
        await inserti3D(piano, { media: MEDIA, solo, renderScena, run: (c, a) => run(c, a, { stdio: ['ignore', 'pipe', 'pipe'] }), log, fps: piano.fps || 30 });
      }
      { const g = guardiaZone(piano, { conViso: !PEZZO }); if (g.rientrate || g.spostate) log(`guardia zone: ${g.rientrate} scritte rientrate nella zona, ${g.spostate} spostate fuori dalla faccia (su ${g.controllate})`); }
      tappa('prima del render');
      await voceStile(piano);
      await cuciParlato(piano);
      preparaAmbiente(piano);
      await preparaMappe(piano, { dir: WORK, log });
    }
    // prima di cancellarli, gli originali devono essere su Drive; se la copia fallisce il video si consegna lo stesso
    if (copiaOriginali) {
      try {
        await copiaOriginali;
        if (DA_R2) cancellaR2(R2_ID);
      } catch (e) {
        avvisoOriginali = DA_R2
          ? `⚠️ originali non copiati in ${IN_DIR}/${nome} (${e.message}): restano su R2, il montaggio usa la copia locale`
          : `⚠️ originali non copiati in ${IN_DIR}/${nome} (${e.message}): restano nella chat Telegram`;
        log(avvisoOriginali);
      }
    }
    if (!ultronPrima) fs.rmSync(SCARICO, { recursive: true, force: true }); // con Ultron al lavoro servono ancora: si tolgono quando ha finito
    if (musicaChiesta && !piano.beat) {
      try {
        let generata = null;
        if (musicaElevenLabs(musicaChiesta)) {
          // 🎵 ElevenLabs (9/12): brano su misura dal `musica_prompt` della regia; se non arriva, la libreria come sempre
          const durata = piano.clips.reduce((t, c) => t + c.end - c.start, 0) + 3;
          // su più macchine il brano è uno solo, generato dalla prima (musicaDelGiro): i pezzi non chiamano mai l'API
          const g = await musicaDelGiro({ prompt: promptMusica(regia), durata, cacheGiro: path.join(WORK, 'cache'), pezzo: Boolean(PEZZO) });
          log(`musica ElevenLabs: ${g.file ? ({ cache: 'dalla cache', giro: 'dal giro' }[g.da] || 'generata') : `non generata (${g.errore})`}${regia?.musica_prompt ? '' : ' · descrizione di riserva'}`);
          if (g.file) generata = g.file;
          else piano.note = [`⚠️ musica ElevenLabs non generata (${g.errore}): uso la libreria`, piano.note].filter(Boolean).join(' · ');
        }
        piano.musica = preparaMusica(piano, regia, musicaElevenLabs(musicaChiesta) ? {} : musicaChiesta, generata);
        // 🎚️ sidechain (4/12): Remotion rende senza musica, la mette scripts/mix-finale.mjs dopo il render
        if (piano.musica) piano.musica.sidechain = true;
        if (piano.musica) piano.note = [`🎵 musica: ${piano.musica.nome}`, piano.note].filter(Boolean).join(' · ');
        if (piano.musica) {
          // battute del brano come suona sotto il montaggio (da `da` in poi): gli stacchi verso i B-roll ci cadono sopra
          const totale = piano.clips.reduce((t, c) => t + c.end - c.start, 0);
          try {
            const g = grigliaBattute(path.join(MEDIA, 'musica.m4a'), { da: piano.musica.da, dur: totale + 1 });
            log(`tagli sul tempo: ${tagliABattuta(piano.clips, g.battute.map((b) => b - piano.musica.da))} stacchi sulla battuta`);
          } catch (e) { tagliABattuta(piano.clips, []); log('tagli sul tempo saltati', String(e.message).split('\n')[0]); }
        }
        else piano.note = ['⚠️ nessun brano nella cartella Musica: video senza musica', piano.note].filter(Boolean).join(' · ');
      } catch (e) {
        log('musica non preparata', e.message.split('\n')[0]);
        // si vede nel messaggio a Denis: un video senza la musica chiesta non deve sembrare riuscito
        piano.note = [`⚠️ musica («${musicaChiesta.nome || 'a scelta'}») non preparata: video senza musica`, piano.note].filter(Boolean).join(' · ');
      }
      // senza musica lo stacco anticipa come sempre (0,2 s)
      if (!piano.musica) for (const c of piano.clips) if (c.anticipo) c.anticipo = Math.min(c.anticipo, ANTICIPO_BROLL);
    }
    // 🎬 scena fatta a mano chiesta nel brief («Animazione: <nome>», motion/scene): prima del render, così le grafiche
    // che cadrebbero nello stesso momento escono
    if (!SOLO_SOTTOTITOLI && !PROVA_SECONDI) { try { const { scenaNelPiano } = await import('./scene-mano.mjs'); const a = scenaNelPiano(piano, brief || ''); if (a) log(a); } catch (e) { log('scena fatta a mano saltata:', e.message.slice(0, 120)); } }
    fs.writeFileSync(path.join(WORK, 'piano.json'), JSON.stringify(piano, null, 1));
    validaPiano(piano, solo);
    let propsRender = path.join(WORK, 'piano.json');
    let qaMod = null;
    let pp = null;
    let tahrimaProps = null; // blackden-tahrima-v1: blocchi dei beat, per il foglio contatti di debug
    if (stile === 'ParametricReel' && stileParametrico) {
      const modQa = './stili/qa-visivo.mjs';
      qaMod = await import(modQa);
      pp = await propsParametrici(piano, regia, stileParametrico, { conFile: !pezzi });
      propsRender = pp.file;
      tahrimaProps = pp.adapted.props.tahrima?.blocchi?.length ? pp.adapted.props.tahrima : null;
    }
    if (process.env.AZIONE === 'kit') { await preparaKit(piano, nome, DEST); return; }
    if (mio) {
      await fase(nome, `🎬 Render su più macchine: ${mio.quanti} pezzi insieme`, 'render');
      await pacchettoPronto;
      if (!PACCHETTO) throw new Error('pacchetto Remotion non pronto');
      if (pp) await qaFotogrammi(pp, [mio.tratto[0] / mio.fps, (mio.tratto[1] + 1) / mio.fps]);
      for (const i of mio.copertina || []) {
        const c = piano.clips[i];
        fs.mkdirSync(path.join(DIR_PEZZO, 'copertina'), { recursive: true });
        [0.3, 0.5, 0.7].forEach((q, j) => {
          try { run('ffmpeg', ['-y', '-v', 'error', '-ss', ((c.end - c.start) * q).toFixed(2), '-i', path.join(MEDIA, c.file), '-frames:v', '1', ...JPG_PIENO, '-q:v', '2', path.join(DIR_PEZZO, 'copertina', `${i}-${j}.jpg`)]); }
          catch (e) { log(`foto per la copertina ${i}-${j} non fatta`, e.message.split('\n')[0]); }
        });
      }
      run(process.execPath, [path.join(ROOT, 'scripts', 'render-pezzi.mjs'), '--pezzo', PACCHETTO, stile, propsRender,
        String(mio.tratto[0]), String(mio.tratto[1]), path.join(DIR_PEZZO, 'v.ts'), path.join(DIR_PEZZO, 'a.aac'), String(os.availableParallelism())], { cwd: ROOT, stdio: 'inherit' });
      // 🙂 il viso misurato qui (solo il mio tratto) torna a chi riunisce: il piano salvato (guarda, controlli) lo deve avere (Gita, 4/12)
      const visoMio = (piano.viso || []).filter(([t]) => t >= mio.tratto[0] / mio.fps && t < (mio.tratto[1] + 1) / mio.fps);
      if (pp?.correzioni.length) mio.qa = pp.correzioni.filter((c) => c.at >= mio.tratto[0] / mio.fps && c.at < (mio.tratto[1] + 1) / mio.fps);
      fs.writeFileSync(path.join(DIR_PEZZO, 'pezzo.json'), JSON.stringify({ ...mio, fatto: true, ...(visoMio.length ? { viso: visoMio } : {}) }));
      if (caricaPezzoSuR2(DIR_PEZZO, mio.i)) log(`pezzo ${mio.i + 1}/${mio.quanti} pronto su R2`);
      else {
        rclone('copy', DIR_PEZZO, remote(SRC_DIR, nome, CACHE, 'pezzi', GIRO_PEZZI, `pezzo-${mio.i}`), '--transfers', '4');
        log(`pezzo ${mio.i + 1}/${mio.quanti} pronto su Drive`);
      }
      return;
    }

    // nome con versione: FINALE, FINALE v2, FINALE v3...
    const versioni = files.filter((f) => /FINALE( v\d+)?\.mp4$/i.test(f.Name)).length;
    const finale = PROVA_SECONDI ? `${nome} - PROVA ${PROVA_NOME} ${nomeStile}.mp4` : VARIANTE ? `${nome} - GANCIO ${VARIANTE.n}.mp4` : `${nome} - FINALE${versioni ? ` v${versioni + 1}` : ''}.mp4`;
    const outFile = path.join(ROOT, 'out', finale);
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    const durataPiano = piano.clips.reduce((s, c) => s + (c.end - c.start), 0);
    const camereUsate = new Set(piano.clips.map((c) => c.file)).size;
    await fase(nome, `🎬 Render: ${durataPiano.toFixed(0)} s, ${piano.clips.length} tagli da ${camereUsate} sorgenti, ${piano.keywords.length} parole chiave`, 'render');
    if (pezzi) {
      await unisciPezzi(pezzi, outFile);
      // le correzioni le hanno fatte i pezzi, ognuno nel suo tratto
      if (pp && pezzi.some((x) => x.qa)) pp.correzioni = pezzi.flatMap((x) => x.qa || []).sort((a, b) => a.at - b.at);
      cancellaPezziDelGiro(nome);
      try { rclone('purge', remoteGiro()); } catch { /* già tolti */ }
      // segnali vecchi lasciati da giri finiti male
      try { rclone('delete', remote(OUT_DIR, '_giri'), '--min-age', '1d', '--rmdirs'); } catch { /* niente da togliere */ }
    } else {
      await pacchettoPronto;
      if (stile === 'ParametricReel' && stileParametrico && qaMod) {
        await qaFotogrammi(pp);
        try {
          const qa = await misura('QA visivo', () => qaMod.eseguiQaVisivoPreRender({
            entryPoint: ingressoRemotion(),
            composition: 'ParametricReel',
            propsPath: propsRender,
            durationSec: durataPiano,
            fps: piano.fps || 30,
          }));
          if (qa.skipped) log(`QA Visivo pre-render saltato: ${qa.summary || qa.issues?.[0] || 'motivo non dato'}`);
          if (!qa.skipped) {
            log(`QA Visivo 4-still (${qa.model}): ${qa.score}/10 · ${qa.ok ? 'OK' : 'AVVISO'}${qa.issues.length ? ` (${qa.issues.length} note)` : ''}`);
            if (!qa.ok && qa.issues.length) {
              piano.note = [`⚠️ QA Visivo ${qa.score}/10: ${qa.issues.slice(0, 2).join('; ')}`, piano.note].filter(Boolean).join(' · ');
            }
          }
        } catch (e) {
          log('QA Visivo pre-render saltato:', String(e.message).slice(0, 120));
        }
      }
      // 🎙️ tahrima: foglio contatti dei beat (un fotogramma a piena composizione per blocco) tra i file di debug su Drive; non ferma mai il giro
      if (tahrimaProps && !pezzi) {
        try {
          const { fogliBeatTahrima } = await import('./stili/tahrima-fogli.mjs');
          const r = await misura('foglio beat tahrima', () => fogliBeatTahrima({ blocchi: tahrimaProps.blocchi, fps: piano.fps || 30, durataSec: durataPiano, entryPoint: ingressoRemotion(), propsPath: propsRender, out: path.join(WORK, 'tahrima-beat.jpg') }));
          if (r) log(`tahrima: foglio dei beat con ${r.quadri.length} fotogrammi (tahrima-beat.jpg)${r.contorno1x1 ? ' e ritaglio 1:1 del contorno' : ''}`);
        } catch (e) { log('tahrima: foglio dei beat non fatto', String(e.message).split('\n')[0].slice(0, 140)); }
      }
      await misura('Remotion', () => renderizza(outFile, stile, { props: propsRender }));
    }
    if (pp?.correzioni.length) piano.note = [`🛠️ QA: ${pp.correzioni.map((c) => `${c.tipo} a ${c.at} s ${c.azione} (${c.motivo})`).join(', ')}`, piano.note].filter(Boolean).join(' · ');
    // ✨ Ultron (17/11): con «Motion graphic: sì» nello stile (o nel brief) le motion graphic si creano sul parlato
    // del video montato e si sovrappongono sulle parole giuste. Se non riesce, il video resta com'era
    // 7/12: Ultron prima del mix finale; gli SFX delle grafiche (ElevenLabs o della scena) escono in una traccia a parte,
    // che il mix finale abbassa sotto la voce insieme alla musica
    const sfxGrafiche = outFile.replace(/(\.mp4)?$/i, '.sfx.wav');
    fs.rmSync(sfxGrafiche, { force: true });
    const richiesta = richiestaUltron(piano);
    if (richiesta) {
      await fase(nome, quandoServe ? '✨ Motion graphic dove servono' : '✨ Motion graphic sul parlato', 'render');
      try {
        const { ultron, tempiUltron } = await import('./ultron.mjs');
        const fatte = await misura('motion graphic', async () => {
          const pronte = await ultronPrima?.prendi(richiesta) || null;
          if (pronte) { DENTRO['ultron in anticipo'] = pronte.secondi; Object.assign(tempiUltron, pronte.tempi); }
          return ultron({ ...richiesta, video: outFile, sfxUscita: sfxGrafiche, pronte });
        }).finally(() => { for (const [k, v] of Object.entries(tempiUltron)) DENTRO[`ultron ${k}`] = v; });
        if (!fatte?.length) log('Ultron: nessuna motion graphic in questo video');
        if (fatte?.length) { motionFatte = fatte; log(`Ultron: ${fatte.length} motion graphic (${fatte.map((m) => m.tipo).join(', ')})`); }
      } catch (e) { log('Ultron saltato, il video resta senza motion graphic:', e.message.slice(0, 200)); }
      finally { if (ultronPrima) { ultronPrima.pulisci(); fs.rmSync(SCARICO, { recursive: true, force: true }); } }
    }
    // 🥊 le aperture della sfida partono dal video prima della musica: ognuna ha il suo mix, senza salti sulla giunta
    const primaDelMix = sfida?.aperture.length ? outFile.replace(/(\.mp4)?$/i, '.sfida.mp4') : null;
    if (primaDelMix) for (const [da, a] of [[outFile, primaDelMix], [sfxGrafiche, `${primaDelMix}.wav`]]) if (fs.existsSync(da)) fs.copyFileSync(da, a);
    let qaFinale = { audio: null, video: null };
    // 🎚️ mix finale (4/12, scripts/mix-finale.mjs): musica e SFX delle grafiche con sidechain sulla voce, loudnorm −14 LUFS, limiter −1 dBTP
    // In solo_sottotitoli l'audio originale resta intatto al 100%: nessun loudnorm o ricodifica.
    if (!SOLO_SOTTOTITOLI) {
      const m = piano.musica?.sidechain ? { ...piano.musica, file: path.join(ROOT, 'public', piano.musica.file) } : null;
      const totale = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', outFile]).trim()) || 0;
      const come = await misura('mix finale', () => mixFinale(outFile, { musica: m, sfx: sfxGrafiche, totale, vuoto: piano.vuoto?.at, run: (c, a) => run(c, a, { stdio: ['ignore', 'pipe', 'pipe'] }), log }));
      if (m && !come) piano.note = ['⚠️ musica non mixata: video senza musica', piano.note].filter(Boolean).join(' · ');
      if (come) dichiaraColori(outFile);
      if (stile === 'ParametricReel' && pp && !PROVA_SECONDI) qaFinale = await misura('QA finale', () => controlloFinale(piano, outFile, pp.adapted.props));
      fs.rmSync(sfxGrafiche, { force: true });
    }
    // 🛒 Sponsor (24/11): «Sponsor: carrello» nel brief → freccia sul carrello + «Aggiungi al carrello» ogni 5-6 s per 2 s
    if (!SOLO_SOTTOTITOLI && !PROVA_SECONDI && vuoleCarrello(brief || '')) {
      try { await applicaCarrello({ video: outFile, log }); } catch (e) { log('carrello saltato, il video resta com\'era:', e.message.slice(0, 200)); }
    }
    const versioniSfida = primaDelMix ? await misura('sfida dei ganci', () => apertureSfida({ sfida, pp, piano, stile, principale: primaDelMix, outFile, nome, brief })) : [];
    if (sfida && versioniSfida.length < 2) piano.note = [`⚠️ Sfida dei ganci: ${versioniSfida.length ? 'una sola apertura in più' : 'nessuna apertura in più'}, le altre non reggevano`, piano.note].filter(Boolean).join(' · ');
    // 🎣 Hook Matrix (scripts/ganci-matrice.mjs): le aperture 2 e 3, solo i primi 3 s rendati e attaccati al corpo del principale
    const aperture = [];
    if (!SOLO_SOTTOTITOLI && !PROVA_SECONDI && !VARIANTE && vuoleMatrice(BRIEF_PIENO, stileSuMisura?.grafica)) {
      await fase(nome, '🎣 3 ganci: aperture alternative', 'render');
      const m = pianiAperture(piano, regia);
      for (const a of m.avvisi) log(`🎣 ${a}`);
      for (const a of m.aperture) {
        try {
          const props = path.join(WORK, `piano-gancio-${a.n}.json`), testa = path.join(WORK, `gancio-${a.n}-testa.mp4`);
          fs.writeFileSync(props, JSON.stringify(a.piano));
          renderizza(testa, stile, { props, frames: `0-${Math.ceil(FINE_APERTURA * (piano.fps || 30)) + 2}` });
          const file = path.join(path.dirname(outFile), `${nome} - GANCIO ${a.n}.mp4`);
          run('ffmpeg', argomentiUnione(testa, outFile, file, { bitrate: QUALITA.videoBitrate }));
          dichiaraColori(file);
          aperture.push(file);
        } catch (e) { log(`🎣 apertura ${a.n} non riuscita`, String(e.message).split('\n')[0]); }
      }
      log(`🎣 Hook Matrix: ${aperture.length + 1} aperture`);
    }
    await fase(nome, '📤 Carico su Drive', 'carico');
    // 🎞 rotazione della libreria (12/12): +1 ai file finiti nel video, una volta sola, a montaggio vero (mai nelle prove da 10 s)
    if (!PROVA_SECONDI && !VARIANTE && !RIRENDER) {
      const finiti = analisi.sorgenti.filter((s) => s.stock && String(s.idStock).startsWith('lib-') && piano.clips.some((c) => c.sorgente === s.id || (s.foto && c.inserto?.file === s.foto.file))).map((s) => String(s.idStock).slice(4));
      if (finiti.length) {
        try {
          const f = path.join(WORK, '_stock-usati.json');
          fs.writeFileSync(f, JSON.stringify(aggiornaUso(registroStockLetto(), finiti, new Date().toISOString().slice(0, 10)), null, 1));
          rclone('copyto', f, remote(REGISTRO_STOCK));
          log(`libreria B-roll: ${finiti.length} clip segnate come usate (rotazione)`);
        } catch (e) { log('libreria B-roll: rotazione non salvata', String(e.message).split('\n')[0]); }
        // 🗓 e nel registro del catalogo media, un file per montaggio (scripts/usi-media.mjs)
        if (clipDiscorsoAccese() || galleriaAccesa()) {
          try {
            const { idGiro, scriviUso, usoDalPiano } = await import('./usi-media.mjs'), uso = usoDalPiano({ piano, sorgenti: analisi.sorgenti, catalogo: await catalogoMediaLetto(), giro: idGiro(nome), video: nome, adesso: new Date().toISOString() });
            if (uso) { scriviUso(rclone, remote, uso, WORK); log(`uso dei media: ${uso.media.length} segnati`); }
          } catch (e) { log('uso dei media non salvato', String(e.message).split('\n')[0]); }
        }
      }
    }

    const durataN = probe(outFile).durata;
    const durata = durataN.toFixed(1);
    // 🔊 27/11: il volume del video finito, solo misurato (i social stanno intorno a −14 LUFS): per vedere i video troppo bassi
    const volume = volumeFinale(outFile);
    if (volume) log(`volume finale: ${volume.lufs} LUFS, picco ${volume.picco} dBTP`);
    const note = [
      `${CORREZIONE ? `Correzione (“${CORREZIONE}”)` : 'Montato automaticamente'} il ${new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} in ${trascorso()}`,
      `Durata: ${durata} s · ${stile === 'Blueprint' ? piano.tavola : `stile ${nomeStile}`} · ${piano.clips.length} tagli da ${camereUsate} sorgenti · voce: ${voci || 'audio delle clip'}`,
      volume ? `Volume: ${volume.lufs} LUFS · picco ${volume.picco} dBTP${volume.lufs < -18 ? ' (basso: con «Voce: originale» nel brief la voce non si livella)' : ''}` : '',
      `Parole chiave: ${piano.keywords.map((k) => `${k.word} @${k.at.toFixed(1)}s`).join(', ') || '—'}`,
      motionFatte ? `Motion graphic (Ultron): ${motionFatte.map((m) => `${m.tipo} @${m.at.toFixed(1)}s`).join(', ')}` : '',
      piano.testo ? `Testo: ${piano.testo}` : '',
      piano.note ? `Note: ${piano.note}` : '',
      analisi.sorgenti.some((s) => s.stock && piano.clips.some((c) => c.sorgente === s.id)) ? `Repertorio: ${analisi.sorgenti.filter((s) => s.stock && piano.clips.some((c) => c.sorgente === s.id)).map((s) => s.crediti).filter(Boolean).join(', ') || 'libreria di Denis'}` : '',
      `File: ${OUT_DIR}/${nome}/${finale}`,
      DA_TELEGRAM || DA_R2 ? (avvisoOriginali || `Originali: ${IN_DIR}/${nome}`) : '',
      rigaConsumi(),
    ].filter(Boolean).join('\n');
    fs.writeFileSync(path.join(WORK, 'NOTE.txt'), note);

    // Il master va su Drive mentre si preparano didascalie, copertina, anteprima e le note.
    // Sono processi già partiti: la copertina (Remotion) occupa il processo, gli altri no.
    log('carico il video su Drive e, insieme, didascalie, copertina, anteprima e note');
    const uploadVideo = cronometra('video su Drive', inSottofondo('rclone', ['copyto', outFile, remote(DEST, nome, finale)]));
    for (const v of versioniSfida) await inSottofondo('rclone', ['copyto', path.join(path.dirname(outFile), v.file), remote(DEST, nome, v.file)]).catch((e) => { v.persa = true; log('🥊 apertura non caricata', String(e.message).split('\n')[0]); });
    for (const file of aperture) await inSottofondo('rclone', ['copyto', file, remote(DEST, nome, path.basename(file))]).catch((e) => log('🎣 apertura non caricata', String(e.message).split('\n')[0]));
    const anteprimaP = cronometra('anteprima', process.env.NOTIFY_URL ? codificaAnteprima(outFile, durataN) : Promise.resolve(null));
    // l'anteprima parte per Telegram appena è pronta, mentre si finiscono note e copertina
    const suTelegramP = cronometra('anteprima su Telegram', anteprimaP.then((f) => (f ? caricaSuTelegram(f, durataN) : null)));
    const didascalieP = (async () => {
      if (PROVA_SECONDI) return null;
      try {
        const salvate = path.join(WORK, 'cache', 'didascalie.json');
        // le didascalie salvate prima del 29/10 non hanno descrizione e hashtag a parte: si riscrivono
        const vecchie = RIRENDER && fs.existsSync(salvate) ? JSON.parse(fs.readFileSync(salvate, 'utf8')) : null;
        const scritte = vecchie?.hashtag?.length ? vecchie
          : await scriviDidascalie({ titolo: piano.titolo || nome, testo: piano.testo || (piano.beat ? `Video senza parlato, solo riprese del prodotto a tempo di musica: ${nome}` : ''), brief, keywords: piano.keywords.map((k) => k.word) });
        if (scritte) {
          fs.writeFileSync(path.join(WORK, 'didascalie.json'), JSON.stringify(scritte, null, 1));
          rclone('copyto', path.join(WORK, 'didascalie.json'), remote(OUT_DIR, nome, CACHE, 'didascalie.json'));
        }
        return scritte;
      } catch (e) { log('didascalie non scritte', e.message); return null; }
    })();
    const noteP = (async () => {
      conFonti();
      const copie = [
        inSottofondo('rclone', ['copyto', path.join(WORK, 'NOTE.txt'), remote(DEST, nome, 'NOTE.txt')]),
        // il piano di una prova è troncato: non deve coprire quello intero (lo legge "descrizione")
        // una prova da N secondi, o un render con style_id esplicito (non lo stile di base), non riscrive la cartella: brief, regia e piano salvati restano com'erano
        ...(VARIANTE || cacheNonRiscritta() ? [] : ['regia.json', ...(PROVA_SECONDI ? [] : ['piano.json']), 'materiale.json']).map((f) => inSottofondo('rclone', ['copyto', path.join(WORK, f), remote(DEST, nome, CACHE, f)])),
        ...fs.readdirSync(WORK).filter((x) => /^colore-.+\.jpg$/.test(x)).map((f) => inSottofondo('rclone', ['copyto', path.join(WORK, f), remote(DEST, nome, CACHE, f)])),
      ];
      await Promise.all(copie);
      if (fotogrammiFinale(outFile, durataN, piano)) await inSottofondo('rclone', ['copyto', path.join(WORK, 'fotogrammi.jpg'), remote(DEST, nome, CACHE, 'fotogrammi.jpg')]);
    })();
    const copertinaP = (async () => {
      const file = PROVA_SECONDI ? null : copertina(piano, regia, analisi, outFile.replace(/\.mp4$/i, ' - COPERTINA.jpg'));
      if (file) await inSottofondo('rclone', ['copyto', file, remote(DEST, nome, path.basename(file))]);
      return file;
    })();
    const [fileCopertina, didascalie, anteprimaMp4] = await Promise.all([cronometra('copertina', copertinaP), cronometra('didascalie', didascalieP), anteprimaP, uploadVideo, cronometra('note', noteP)]);
    tappa('chiusura');
    if (vai) rclone('moveto', remote(SRC_DIR, nome, vai), remote(SRC_DIR, nome, vaiUsato));
    // 📦 originali in 01: quelli caricati a mano o dal bot, e (23/11) quelli dell'app e di Telegram, se la copia è riuscita
    const caricatiIn01 = (DA_TELEGRAM || DA_R2) && copiaOriginali && !avvisoOriginali;
    if ((SRC_DIR === IN_DIR && !DA_TELEGRAM && !DA_R2) || caricatiIn01) {
      // rclone sposta i file ma lascia le cartelle vuote: la cartella del video restava in 01 vuota
      // (con dentro _regista vuota). --delete-empty-src-dirs toglie le sottocartelle, rmdirs la cartella
      // stessa; rmdirs cancella solo cartelle vuote, quindi un file rimasto indietro non si perde.
      // «move» (non «moveto»: non accetta --delete-empty-src-dirs, e il 10/11 il giro di Insta Mic Pro è
      // finito in errore a video già fatto). Se lo spostamento non riesce il video resta in 01 ma è pronto:
      // non è un motivo per dire "non montato".
      // 📦 prima i file veri in 05 · Archivio/<Prodotto> (B-roll/ o al primo livello, registrato al video in _archivio.json), al loro posto un collegamento:
      // in 02 arriva solo il risultato più i collegamenti (per Rifai). Le cartelle della Squadra hanno già solo collegamenti.
      try { archiviaOriginali({ rclone, R: REMOTE, dir: IN_DIR, nome, analisi, isMedia, log }); } catch { log('archivio: originali non spostati, restano con il video'); }
      // 🚀 lancio da 05: i file sono già in 05, si ordinano in B-roll/ o al primo livello del prodotto
      try { ordinaArchivio({ rclone, R: REMOTE, dir: IN_DIR, nome, analisi, log }); } catch { log('archivio: girato di 05 non ordinato'); }
      try {
        rclone('move', remote(IN_DIR, nome), remote(OUT_DIR, nome), '--delete-empty-src-dirs');
        try { rclone('rmdirs', remote(IN_DIR, nome)); } catch (e) { log(`cartella ${IN_DIR}/${nome} non tolta`, e.message.split('\n')[0]); }
      } catch (e) {
        log(`cartella non spostata in ${OUT_DIR}: il video resta in ${IN_DIR}/${nome}`, e.message.split('\n')[0]);
      }
    }

    // progetto per DaVinci Resolve accanto al video (scripts/davinci.mjs): un file di testo, nessun render in più.
    // Dopo l'archiviazione (28/12): solo adesso i file veri sono al loro posto definitivo in 05
    let prodotto = null, archivio = [];
    if (!PROVA_SECONDI) try {
      prodotto = prodottoDelVideo({ rclone, R: REMOTE, nome, dir: OUT_DIR });
      if (prodotto) try { archivio = JSON.parse(rclone('lsjson', remote(DIR_ARCHIVIO, prodotto), '-R', '--files-only')); } catch { /* si cade sulla cartella del video */ }
      const { w, h } = probe(outFile);
      const { xml, avvisi: avvisiDaVinci } = progettoDaVinci({ piano, sorgenti: analisi.sorgenti, immagini: analisi.immagini || [], nome,
        cartella: `${OUT_DIR}/${nome}`, prodotto, archivio, finale, durataFinale: durataN, dimensioni: { width: w, height: h } });
      const f = path.join(WORK, `${nome} - DaVinci.fcpxml`);
      fs.writeFileSync(f, xml);
      rclone('copyto', f, remote(OUT_DIR, nome, path.basename(f)));
      if (avvisiDaVinci.length) log(`progetto DaVinci: ${avvisiDaVinci.join(' · ')}`);
    } catch (e) { log('progetto DaVinci non scritto', e.name); }

    let fileId = null;
    try { fileId = JSON.parse(run('rclone', ['lsjson', remote(OUT_DIR, nome, finale)]))[0]?.ID || null; } catch (e) { log('ID del video su Drive non trovato', e.message); }
    for (const v of versioniSfida) try { v.fileId = v.persa ? null : JSON.parse(run('rclone', ['lsjson', remote(OUT_DIR, nome, v.file)]))[0]?.ID || null; } catch (e) { log('ID di un\'apertura non trovato', String(e.message).split('\n')[0]); }
    let copertinaId = null;
    if (fileCopertina) try { copertinaId = JSON.parse(run('rclone', ['lsjson', remote(OUT_DIR, nome, path.basename(fileCopertina))]))[0]?.ID || null; } catch (e) { log('ID della copertina su Drive non trovato', e.message); }

    // dati per la scheda del bot
    const info = {
      file: finale, durata: +durataN.toFixed(1), tagli: piano.clips.length, sorgenti: camereUsate, voce: voci,
      keywords: piano.keywords.map((k) => k.word), note: piano.note || '', ai: consumi.ai,
      minuti: Math.round((Date.now() - T0) / 60000), correzione: CORREZIONE || '', versione: VERSIONE, stile: nomeStile,
      ...(regia?.scaletta ? { scaletta: [].concat(regia.scaletta).slice(0, 6) } : {}),
      ...(avvisi?.length ? { avvisi: avvisi.filter((a) => /chiusura|continuat|agganciat|apertura spostata|finisce a metà|lasciata a metà/.test(a)).slice(0, 4) } : {}),
      ...(fileId ? { link: `https://drive.google.com/file/d/${fileId}/view` } : {}),
      // 16:9 (Kal Orizzontale, 23/11): il bot lo dice a Telegram, che se no lo mostra stirato in verticale
      ...((() => { try { const d = probe(outFile); return d.w > d.h ? { orizzontale: true, ...(Math.abs(d.w / d.h - 4 / 3) < 0.05 ? { quattroTerzi: true } : {}) } : {}; } catch { return {}; } })()),
      ...(PROVA_SECONDI ? { prova: PROVA_SECONDI } : {}),
      // 🥊 il bot propone la sfida solo se c'è almeno un'altra apertura arrivata su Drive
      ...(fileId && versioniSfida.some((v) => v.fileId) ? { sfida: [{ lettera: 'A', tipo: 'principale', titolo: pp.adapted.props.hook.text, file: finale, fileId }, ...versioniSfida.filter((v) => v.fileId).map(({ persa, testa, ...v }) => ({ ...v, copertina: Math.round((tempoCopertina(piano, durataN) + testa) * 1000) }))] } : {}),
      ...(fileId && !PROVA_SECONDI ? { pubblica: { fileId, file: finale, didascalia: didascalie?.instagram || '', copertina: Math.round(tempoCopertina(piano, durataN) * 1000), ...(copertinaId ? { copertinaId } : {}), youtube: didascalie ? { titolo: didascalie.youtube_titolo, descrizione: didascalie.youtube_descrizione } : null } } : {}),
    };
    // anteprima: prima provo il video in chat, se non passa mando la foto
    const inviato = await inviaVideo(anteprimaMp4, nome, note, durataN, info, await suTelegramP);
    if (!inviato) await notifica('✅ pronto', nome, note, { ok: true, foto: anteprima(outFile, piano, durataN), info });
    if (!PROVA_SECONDI) {
      // 🎣 la prossima variante: dal video principale (se il brief chiede «3 ganci») o dalla variante appena fatta
      const alt = VARIANTE ? VARIANTE.dopo : (vuoleTreGanci(BRIEF_PIENO) && !RIRENDER ? (regia?.ganci_alternativi || []).slice(0, 2) : []);
      if (alt.length) {
        const n = VARIANTE ? VARIANTE.n + 1 : 2;
        fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
        fs.writeFileSync(path.join(ROOT, 'out', 'ganci.json'), JSON.stringify({ cartella: nome, brief: briefVariante(nomeStile, alt[0], n, alt.slice(1)) }));
        log(`🎣 variante ${n} in coda (gancio ${[].concat(alt[0]).join(', ')})`);
      } else if (vuoleTreGanci(BRIEF_PIENO) && !VARIANTE && !RIRENDER) log('🎣 «3 ganci»: la regia non ha proposto aperture alternative');
    }
    await inviaCopertina(fileCopertina, nome, PROVA_SECONDI ? null : didascalie);
    salvaTempi(OUT_DIR, nome);
    salvaTelemetria(OUT_DIR, nome);
    pulisciCheckpoint(nome);
    // 📦 per ultimo: legge i costi dalla telemetria del giro, se c'è (scripts/consegna.mjs)
    if (!PROVA_SECONDI) try {
      const { consegna, NOME_CONSEGNA } = await import(MOD_CONSEGNA);
      const produzione_id = await produzioneDelGiro(process.env);
      if (stile === 'ParametricReel') for (const f of RAPPORTI_QA) if (fs.existsSync(path.join(WORK, f))) rclone('copyto', path.join(WORK, f), remote(OUT_DIR, nome, CACHE, f.replace('.json', `${VARIANTE ? ` - GANCIO ${VARIANTE.n}` : ''}.json`)));
      const foglio = consegna({ produzione_id, video_id: await idVideo(), qa: qaFinale, giro: process.env.GITHUB_RUN_ID, video: nome, cartella: `${OUT_DIR}/${nome}`, finale: { nome: finale, byte: fs.statSync(outFile).size, fileId }, stile: stileParametrico || nomeStile,
        info: probe(outFile), telemetria: path.join(WORK, 'telemetria-giro.json'), correzioni: pp?.correzioni, piano, analisi, prodotto, archivio });
      const f = path.join(WORK, VARIANTE ? NOME_CONSEGNA.replace('.json', ` - GANCIO ${VARIANTE.n}.json`) : NOME_CONSEGNA);
      fs.writeFileSync(f, JSON.stringify(foglio, null, 1));
      rclone('copyto', f, remote(OUT_DIR, nome, path.basename(f)));
      log(`consegna: ${foglio.asset.length} asset, ${foglio.correzioni.length} correzioni, costi ${foglio.costi.totaleUsd == null ? 'non misurati' : 'presenti'}`);
    } catch (e) { log('consegna.json non scritto:', e.name); }
  } catch (e) {
    if (PEZZO) { log(`pezzo ${PEZZO.i + 1} non riuscito: ${e.message}`); process.exitCode = 1; return; }
    const testo = `Errore: ${e.message}\n\n` + (CORREZIONE ? 'Puoi riprovare la correzione dal bot (✏️) o scrivermi una richiesta diversa.'
      : vai ? `Per riprovare: 🔁 Riprova dal bot, oppure rinomina ${vaiUsato} in ${nomeVaiOriginale(vai)}.` : 'Per riprovare: 🔁 Riprova.');
    fs.mkdirSync(WORK, { recursive: true });
    fs.writeFileSync(path.join(WORK, 'ERRORE.txt'), testo);
    // video da Telegram: gli originali devono arrivare in 97 anche se il montaggio è fallito (così 🔁 Riprova funziona)
    if (copiaOriginali) {
      try {
        await copiaOriginali;
        if (DA_R2) cancellaR2(R2_ID);
      } catch (e3) { log('copia degli originali non riuscita', e3.message); }
    }
    try {
      rclone('copyto', path.join(WORK, 'ERRORE.txt'), remote(SRC_DIR, nome, 'ERRORE.txt'));
      if (vai) rclone('moveto', remote(SRC_DIR, nome, vai), remote(SRC_DIR, nome, vaiUsato));
    } catch (e2) { log('impossibile scrivere ERRORE su Drive', e2.message); }
    salvaTelemetria(SRC_DIR, nome); // anche un giro fallito è costato
    await notifica('⚠️ non montato', nome, testo, { info: { errore: e.message, correzione: CORREZIONE || '' } });
    process.exitCode = 1;
  } finally {
    // Pulizia garantita dei file pesanti temporanei (preserva work/*.json e NOTE/ERRORE.txt per debug su Drive)
    pulisciTemporanei({ dirs: [SCARICO, MEDIA, path.join(WORK, 'cache'), path.join(WORK, 'pezzi')], log });
    const mem = memoriaProcessoMb();
    log(`memoria fine giro: RSS ${mem.rssMb} MB · heap ${mem.heapUsedMb} MB · sistema libera ${mem.freeSysMb} MB`);
  }
}

// Kit di prova (azione "kit", 09/11): niente render. Il piano intero e tutto quello che usa (pezzi già
// tagliati, ritagli della persona, foto) in piccolo su Drive in _regista/kit: così le prove di uno stile
// si fanno in pochi secondi a fotogrammi (remotion still) o con un render a 540 px, senza rifare download,
// analisi, regia e tagli ogni volta. Ogni file resta sotto i 10 MB.
async function preparaKit(piano, nome, dest) {
  const kit = path.join(WORK, 'kit'), media = path.join(kit, 'media');
  fs.rmSync(kit, { recursive: true, force: true });
  fs.mkdirSync(media, { recursive: true });
  const lavori = fs.readdirSync(MEDIA).map((f) => {
    const da = path.join(MEDIA, f), a = path.join(media, f), ext = path.extname(f).toLowerCase();
    if (ext === '.webm') return ['-y', '-v', 'error', '-c:v', 'libvpx-vp9', '-i', da, '-vf', 'scale=540:-2', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p',
      '-b:v', '0', '-crf', '42', '-deadline', 'realtime', '-cpu-used', '8', '-auto-alt-ref', '0', '-an', a];
    if (['.mp4', '.mov', '.m4v'].includes(ext)) return ['-y', '-v', 'error', '-i', da, '-vf', 'scale=540:-2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', a];
    if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) return ['-y', '-v', 'error', '-i', da, '-vf', "scale='min(1080,iw)':-2", a];
    fs.copyFileSync(da, a);
    return null;
  }).filter(Boolean);
  for (let i = 0; i < lavori.length; i += 4) await Promise.all(lavori.slice(i, i + 4).map((args) => inSottofondo('ffmpeg', args)));
  fs.writeFileSync(path.join(kit, 'piano.json'), JSON.stringify(piano, null, 1));
  const grossi = fs.readdirSync(media).filter((f) => fs.statSync(path.join(media, f)).size > 9.5e6);
  if (grossi.length) log(`kit: file sopra i 9,5 MB: ${grossi.join(', ')}`);
  // anche tutto in un solo zip (kit.zip): si scarica con una richiesta sola
  // senza l'audio (per i fotogrammi non serve e la voce in wav pesa): deve stare sotto i 10 MB
  try { run('zip', ['-q', '-r', '-0', path.join(WORK, 'kit.zip'), '.', '-x', '*.wav', '*.m4a', '*.mp3', '*.aac'], { cwd: kit }); } catch (e) { log('kit.zip non creato', e.message.split('\n')[0]); }
  if (fs.existsSync(path.join(WORK, 'kit.zip'))) log(`kit.zip: ${mb(fs.statSync(path.join(WORK, 'kit.zip')).size)}`);
  try { rclone('purge', remote(dest, nome, CACHE, 'kit')); } catch { /* primo kit */ }
  rclone('copy', kit, remote(dest, nome, CACHE, 'kit'), '--transfers', '8');
  if (fs.existsSync(path.join(WORK, 'kit.zip'))) rclone('copyto', path.join(WORK, 'kit.zip'), remote(dest, nome, CACHE, 'kit', 'kit.zip'));
  // regia e materiale salvati: i render dopo ("render") non rifanno la regia
  for (const f of ['regia.json', ...(PROVA_SECONDI ? [] : ['piano.json']), 'materiale.json']) {
    if (fs.existsSync(path.join(WORK, f))) rclone('copyto', path.join(WORK, f), remote(dest, nome, CACHE, f));
  }
  const peso = fs.readdirSync(media).reduce((t, f) => t + fs.statSync(path.join(media, f)).size, 0);
  log(`kit di prova in ${dest}/${nome}/${CACHE}/kit: ${fs.readdirSync(media).length} file, ${mb(peso)}`);
  salvaTempi(dest, nome);
  salvaTelemetria(dest, nome);
  await notifica('🧪 kit di prova pronto', nome, `Piano e pezzi in piccolo in ${dest}/${nome}/${CACHE}/kit (${mb(peso)}): le prove di stile ora si fanno in pochi secondi.`);
}

// Video di anteprima per Telegram: i bot possono inviare al massimo 50 MB,
// quindi bitrate calcolato per stare sotto ~45 MB (1080 o 720 secondo quanto resta).
// veryfast: è una copia per la chat, il master su Drive resta quello del render.
function codificaAnteprima(outFile, durata) {
  const anteprimaMp4 = path.join(WORK, 'anteprima.mp4');
  // il bot accetta fino a 50 MB: 1080 quando il bitrate lo permette, sotto i 3,5 Mbps il 720,
  // sotto 1 Mbps il 540 (discorsi lunghi: oltre arriva solo il messaggio)
  const kbpsAudio = durata > 300 ? 96 : 128;
  const kbps = Math.max(300, Math.min(8000, Math.floor((45 * 8 * 1000) / Math.max(1, durata)) - kbpsAudio - 32));
  const args = ['-y', '-v', 'error', '-i', outFile, '-vf', `scale=${kbps >= 3500 ? 1080 : kbps >= 1000 ? 720 : 540}:-2:flags=lanczos`, '-c:v', 'libx264', '-preset', 'veryfast',
    '-b:v', `${kbps}k`, '-maxrate', `${kbps}k`, '-bufsize', `${kbps * 2}k`, '-pix_fmt', 'yuv420p', ...TAG_709,
    '-c:a', 'aac', '-b:a', `${kbpsAudio}k`, '-movflags', '+faststart', anteprimaMp4];
  return inSottofondo('ffmpeg', args).then(() => {
    const size = fs.statSync(anteprimaMp4).size;
    if (size > 49 * 1e6) { log(`anteprima troppo grande (${mb(size)})`); return null; }
    log(`anteprima codificata (${mb(size)})`);
    return anteprimaMp4;
  }).catch((e) => { log('anteprima video fallita', e.message); return null; });
}
// L'anteprima caricata su Telegram direttamente dal runner (11/11): passando dal bot (Cloudflare) i 36 MB
// facevano due viaggi e ci mettevano 2 min 15 s. Qui si carica in un messaggio silenzioso che poi si
// cancella: al bot resta solo il file_id, con cui manda la scheda vera. Se qualcosa non va: null, e
// l'anteprima passa dal bot come prima.
async function caricaSuTelegram(anteprimaMp4, durata) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !process.env.NOTIFY_URL) return null;
  try {
    const base = process.env.NOTIFY_URL.replace(/\/notify$/, '');
    const r0 = await fetch(`${base}/chat-anteprima`, { headers: { 'x-regista-token': process.env.NOTIFY_TOKEN || '' }, signal: AbortSignal.timeout(30_000) });
    const chat = r0.ok ? (await r0.json()).chat : null;
    if (!chat) return null;
    const form = new FormData();
    form.append('chat_id', String(chat));
    form.append('disable_notification', 'true');
    form.append('supports_streaming', 'true');
    form.append('duration', String(Math.round(durata)));
    form.append('video', new Blob([fs.readFileSync(anteprimaMp4)], { type: 'video/mp4' }), 'anteprima.mp4');
    const t = Date.now();
    const r = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, { method: 'POST', body: form, signal: AbortSignal.timeout(180_000) });
    const j = await r.json().catch(() => ({}));
    const fileId = j?.result?.video?.file_id;
    if (!r.ok || !fileId) { log(`anteprima diretta non riuscita (${r.status})`); return null; }
    log(`anteprima su Telegram in ${Math.round((Date.now() - t) / 1000)} s`);
    fetch(`https://api.telegram.org/bot${token}/deleteMessage`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, message_id: j.result.message_id }), signal: AbortSignal.timeout(30_000) }).catch(() => {});
    return fileId;
  } catch (e) { log('anteprima diretta non riuscita', String(e.message).split('\n')[0]); return null; }
}
async function inviaVideo(anteprimaMp4, nome, testo, durata, info, fileIdPronto) {
  if (!process.env.NOTIFY_URL || !anteprimaMp4) return false;
  try {
    const size = fs.statSync(anteprimaMp4).size;
    // fileIdPronto: già provato mentre si chiudeva il resto (null = non riuscito, si passa dal bot)
    const fileId = fileIdPronto === undefined ? await caricaSuTelegram(anteprimaMp4, durata) : fileIdPronto;
    const form = new FormData();
    form.append('nome', nome);
    form.append('testo', testo);
    form.append('durata', String(durata));
    form.append('run_id', process.env.GITHUB_RUN_ID || '');
    form.append('run_url', RUN_URL || '');
    if (info) form.append('info', JSON.stringify(info));
    if (fileId) form.append('file_id', fileId);
    else form.append('video', new Blob([fs.readFileSync(anteprimaMp4)], { type: 'video/mp4' }), 'anteprima.mp4');
    const url = process.env.NOTIFY_URL.replace(/\/notify$/, '/video');
    const r = await fetchRiprova(url, { method: 'POST', headers: { 'x-regista-token': process.env.NOTIFY_TOKEN || '' }, body: form });
    log(`anteprima video: ${r.status} (${mb(size)})`);
    return r.ok;
  } catch (e) {
    log('anteprima video fallita', e.message);
    return false;
  }
}

// avviato come script (non importato dai test)
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(ROOT, 'scripts', 'regista.mjs')) main();
export { fogliProvino, chiediRegia, rigaConsumi, tagliaSegmenti, scriviDidascalie, scaricaStock, WORK, MEDIA, SCARICO };
