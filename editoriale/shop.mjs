// 🛍 Editoriale Shop (8/12): carosello di foto per TikTok (Photo Mode + Shop) su un prodotto che Denis ha provato.
//   1. dal bot Squadra (/shop): schermate della scheda prodotto, link della cartella Drive col girato, note.
//      Il workflow riceve solo una chiave; dati e schermate si chiedono al bot (/editoriale-shop-dati, -foto).
//      Oppure la Fabbrica (input «auto», 8/12): il prodotto più vecchio in 12 · Risorse/Shop da fare/<Prodotto>/
//      (schermate + un .txt facoltativo: link della cartella del video e note), max SHOP_AL_GIORNO al giorno.
//      Le cartelle di Denis non si toccano: i fatti si segnano in 00 · Preparazione/_shop-fatti.json (per ID).
//   2. Gemini Vision legge le schermate → scheda JSON (nome esatto, prezzo e sconto solo se si vedono, stelle,
//      recensioni, specifiche, pro e almeno un contro). Tono oggettivo, niente hype.
//   3. fotogrammi del girato (estrai-frame-shop.mjs); senza video o senza B-roll: la foto del prodotto ritagliata dalle schermate.
//   4. 4–5 pagine 1080×1920 (PNG, mai MP4) → 03 · Da pubblicare/Editoriale Shop - AAAA-MM-GG - <Slug>/ + caption.txt
//   5. le pagine (come file, senza ricompressione) e caption.txt a Denis su Telegram. Niente pubblicazione automatica.
// Zone: quelle tassative del verticale (zone.json) strette con quelle di TikTok (sopra 180, sotto 450, destra 120).
// Repo pubblico: nei log solo conteggi, mai prodotto, testi o nomi di file.
// Variabili: GEMINI_API_KEY_GRATIS / GEMINI_API_KEY, RCLONE_REMOTE, RISPOSTA, CHIAVE, NOTIFY_URL, NOTIFY_TOKEN

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { TEMA, markdownHtml, paroleVietate } from './tema.ts';
import { esc, comeDataUri, fontFace, GRANA, apriBrowser, FUNZIONI_GUARDIA } from './render.mjs';
import { preparaImmagini } from './foto.mjs';
import { gemini as geminiVero, oggiRoma, slugga } from './genera.mjs';
import { chiediSquadra, allaSquadra } from './squadra.mjs';
import { smista } from './smista-shop.mjs';
import { frameShop } from './estrai-frame-shop.mjs';
import { inputEvento } from './accoda.mjs';
import { ZONA } from '../scripts/zone.mjs';
import { probe, filtroTecnico } from '../scripts/colore.mjs';
import { DIR_ASSETS, DIR_PUBBLICARE } from '../scripts/cartelle.mjs';

export const DIR_SHOP = process.env.DIR_SHOP || '12 · Risorse/Shop da fare';
export const REGISTRO_SHOP = `${process.env.DIR_PREPARAZIONE || '00 · Preparazione'}/_shop-fatti.json`;
export const SHOP_AL_GIORNO = Number(process.env.SHOP_AL_GIORNO) || 4;
const IMMAGINE = /\.(jpe?g|png|webp)$/i;

// Fabbrica (pura): il prodotto più vecchio non ancora fatto (max 2 tentativi), fermo da almeno 30 minuti
// (Denis potrebbe star ancora caricando le schermate); «Da controllare» dello smistatore non è un prodotto
// i prodotti in coda, dal più vecchio; «senzaVideo» (niente copertina da 05, 9/12) si riprova dopo un giorno
export function prodottiInCoda(voci, registro = {}, adesso = Date.now()) {
  return voci
    .filter((v) => v.IsDir && v.ID && !/^Da controllare( \(\d+\))?$/.test(v.Name) && !registro[v.ID]?.data && (registro[v.ID]?.tentativi || 0) < 2)
    .filter((v) => !registro[v.ID]?.senzaVideo || adesso - Date.parse(registro[v.ID].senzaVideo) >= 24 * 3600e3)
    .filter((v) => adesso - Date.parse(v.ModTime) >= 30 * 60e3)
    .sort((a, b) => Date.parse(a.ModTime) - Date.parse(b.ModTime));
}
export const scegliProdotto = (voci, registro = {}, adesso = Date.now()) => prodottiInCoda(voci, registro, adesso)[0] || null;
// il .txt del prodotto (pura): il primo link di Drive è la cartella del video, il resto è la nota
export function leggiNotaShop(testo = '') {
  const link = String(testo).match(/https?:\/\/drive\.google\.com\/\S+/)?.[0] || '';
  return { cartella: link, nota: String(testo).replace(link, ' ').replace(/\s+/g, ' ').trim() };
}
// senza link nel .txt (9/12, Denis da iPhone non crea .txt): la cartella di 05 · Archivio col nome più simile (pura).
// Vale solo se contiene tutte le parole del prodotto (spazi ignorati: «Powerbank» = «Power Bank»); a pari merito la più corta.
export const DIR_ARCHIVIO = process.env.DIR_ARCHIVIO || '05 · Archivio';
const parole = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
export function cartellaArchivio(nome, cartelle = []) {
  const cerca = parole(nome);
  if (!cerca.length) return null;
  return cartelle
    .filter((c) => c?.ID && cerca.every((w) => parole(c.Name).join('').includes(w)))
    .sort((a, b) => parole(a.Name).join('').length - parole(b.Name).join('').length)[0] || null;
}
// se il nome non basta (Gemini dà nomi lunghi: «Fanttik NEX E1 Max» → «Fantikk E1 Max»), sceglie Gemini tra le cartelle.
// Vale solo un nome esatto della lista che contiene la marca (prima parola, lettere doppie ignorate)
// o le cui parole (almeno 2) sono tutte nel nome del prodotto: meglio nessun video che quello sbagliato.
const scempia = (w) => w.replace(/(.)\1+/g, '$1');
export function stessaMarca(prodotto, cartella) {
  const marca = scempia(parole(prodotto)[0] || '');
  const pc = parole(cartella), pp = parole(prodotto).map(scempia);
  if (pc.length >= 2 && pc.every((w) => pp.includes(scempia(w)))) return true; // «Luna Ultra» in «Insta360 Luna Ultra»
  return marca.length >= 3 && pc.some((w) => scempia(w).includes(marca) || (scempia(w).length >= 4 && marca.includes(scempia(w))));
}
export async function cartellaArchivioGemini(nome, cartelle = [], { gemini = geminiVero } = {}) {
  const valide = cartelle.filter((c) => c?.ID && c.Name && !c.Name.startsWith('_'));
  if (!valide.length || !parole(nome).length) return null;
  let r = null;
  try {
    r = await gemini(`Prodotto: «${nome}». Queste sono le cartelle dei video di un creator, una per prodotto o argomento:
${valide.map((c) => `- ${c.Name}`).join('\n')}
Quale cartella ha i video di QUESTO prodotto (stessa marca e stesso modello, anche se scritto diverso)?
Se nessuna, o se ne vanno bene due o più, rispondi null. Una cartella generica (es. «Smartwatch», «Tastiere») non vale.
Solo JSON: {"cartella": "<nome esatto dalla lista>" | null}`);
  } catch { return null; }
  const scelta = valide.find((c) => c.Name === r?.cartella);
  return scelta && stessaMarca(nome, scelta.Name) ? scelta : null;
}
export const fattiOggi = (registro, data) => Object.values(registro).filter((r) => r?.data === data).length;

const log = (...a) => console.log('[shop]', ...a);
const REMOTE = process.env.RCLONE_REMOTE || 'gdrive';
export const W = 1080, H = 1920;
export const OCCHIELLO = 'EDITORIALE SHOP · itsblackden';
export const prefissoShop = (data) => `Editoriale Shop - ${data} - `;

// zone: le tassative del verticale (zone.json, si possono solo stringere) ∩ TikTok (sopra 180, sotto 450, destra 120)
export const ZONA_SHOP = {
  x0: ZONA.sicura.x0,
  x1: Math.min(ZONA.sicura.x1, W - 120),
  y0: Math.max(ZONA.sicura.y0, 180),
  y1: Math.min(ZONA.sicura.y1, H - 450),
  tasti: { y0: ZONA.tasti.y0, x1: Math.min(ZONA.tasti.x0, W - 120) },
};

// dentro le zone? (pura: la usa anche la pagina, ricopiata in ZONE_JS)
export function dentroShop({ x, y, w, h }, z = ZONA_SHOP) {
  const d = 0.5; // arrotondamenti del browser
  if (x < z.x0 - d || y < z.y0 - d || x + w > z.x1 + d || y + h > z.y1 + d) return false;
  if (y + h > z.tasti.y0 + d && x + w > z.tasti.x1 + d) return false;
  return true;
}

// ── testi ────────────────────────────────────────────────────────────────────
// il marchio è solo itsblackden: «.blackden», «@blackden», «blackden» diventano itsblackden (la @ resta)
export const marchio = (s) => String(s ?? '').replace(/(^|[^\p{L}\p{N}_@.])([@.]?)blackden\b/giu, (m, a, p) => `${a}${p === '@' ? '@' : ''}itsblackden`);
const senzaEmoji = (s) => String(s ?? '').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').replace(/[ \t]{2,}/g, ' ').trim();
// Markdown minimo delle slide: **x** → <strong>, *x* → <em> (mai con lo spazio dentro: «a * b» non è corsivo), nessun asterisco resta a vista
export function mdHtml(testo) {
  return markdownHtml(marchio(senzaEmoji(testo))).replace(/ {2,}/g, ' ');
}
// testo semplice (caption.txt): niente marcatori
export const senzaMarcatori = (s) => marchio(String(s ?? '').replace(/\*+/g, ''));

// ── scheda prodotto (Gemini Vision sulle schermate) ───────────────────────────
export const LIMITI_SHOP = { specifiche: [2, 5], pro: [1, 3], contro: [1, 3], gancio: 70, parole: 40, caption: 2200, nome: 48, badge: 14 };

export const PROMPT_SCHEDA = (n, nota = '', errori = []) => `Sei il redattore di itsblackden: recensioni di prodotti oneste, per TikTok Shop. Ti mando ${n} schermate della scheda di un prodotto (pagina del negozio, recensioni).${nota ? `\nNote di Denis (le ha provato lui, valgono più della scheda): ${nota}` : ''}
Leggi SOLO quello che si vede. Il nome del prodotto esatto come sulla scheda; "nome_pulito" è quello da mostrare: marca, modello e 1-2 dati chiave, max ${LIMITI_SHOP.nome} caratteri, mai il titolo SEO del negozio (niente UFFICIALE, NUOVO, elenchi di usi, virgole, parentesi, parole in maiuscolo), es. "Anker Laptop Power Bank 25.000 mAh · 165W".
Solo unità metriche: cm, m, g, kg, ml (mai ft, in, oz, lbs). Numeri all'italiana (25.000 mAh, 1,5 kg). Prezzo, prezzo barrato, sconto, stelle e numero di recensioni: solo se si leggono nelle schermate, altrimenti "" o null. Mai inventare un numero.
Tono oggettivo, asciutto, italiano: niente hype, niente superlativi vuoti, niente emoji. Almeno un contro concreto (un limite vero: dalle recensioni negative, dalle specifiche o dalle note di Denis).
Puoi usare *corsivo* e **grassetto** (poche parole). Il marchio si scrive solo itsblackden.
Rispondi solo JSON:
{
 "prodotto": "<nome esatto>",
 "nome_pulito": "<nome breve da mostrare>",
 "categoria": "<2-3 parole>",
 "prezzo": "<es. 39,99 €, o "">",
 "prezzo_barrato": "<o "">",
 "sconto": "<es. -25%, o "">",
 "stelle": <numero 0-5 o null>,
 "recensioni": <numero intero o null>,
 "gancio": "<frase di copertina, max ${LIMITI_SHOP.gancio} caratteri>",
 "come_funziona": "<max ${LIMITI_SHOP.parole} parole>",
 "dati_chiave": ["<2-3 numeri chiave brevissimi, max ${LIMITI_SHOP.badge} caratteri, es. 165W, 25.000 mAh, 320 g>"],
 "specifiche": ["<dato tecnico breve>", "... (${LIMITI_SHOP.specifiche[0]}-${LIMITI_SHOP.specifiche[1]})"],
 "pro": ["<breve>", "... (${LIMITI_SHOP.pro[0]}-${LIMITI_SHOP.pro[1]})"],
 "contro": ["<breve e concreto>", "... (${LIMITI_SHOP.contro[0]}-${LIMITI_SHOP.contro[1]})"],
 "contesto": "<facoltativo: per chi è, alternative o confronto, max ${LIMITI_SHOP.parole} parole, o "">",
 "verdetto": "<max 30 parole: vale la pena o no, e per chi>",
 "caption": "<didascalia TikTok: 2-4 frasi oggettive, poi 3-5 hashtag>",
 "foto_prodotto": {"schermata": <indice da 0>, "box_2d": [ymin, xmin, ymax, xmax]}
}
"foto_prodotto": la foto principale del prodotto (quella grande della scheda), coordinate 0-1000, stretta sul prodotto: dentro niente prezzo, tasti, scritte o icone dell'app; null se non c'è.${errori.length ? `\nLa risposta precedente aveva questi errori, correggili: ${errori.join('; ')}` : ''}`;

const taglia = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n).trim();
const lista = (v, max) => (Array.isArray(v) ? v : []).map((x) => taglia(x, 90)).filter(Boolean).slice(0, max);
const numero = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return v !== null && v !== '' && Number.isFinite(n) ? n : null; };
const box = (b) => (Array.isArray(b) && b.length === 4 && b.every((x) => Number.isFinite(x) && x >= 0 && x <= 1000) && b[2] > b[0] && b[3] > b[1] ? b.map(Number) : null);

// unità imperiali → metriche, all'italiana (pura): ft/in → cm o m, oz → g, fl oz → ml, lb/lbs → kg.
// "3 in 1", "2 in parallelo": "in" vale pollici solo se dopo non viene una parola o un numero
const UNITA = [
  [/fl\.?\s?oz\b/i, 29.5735, 'ml'],
  [/(?:ft|feet|foot)\b/i, 30.48, 'cm'],
  [/(?:inch(?:es)?\b|in\b\.?(?!\s*[\p{L}\d])|″)/iu, 2.54, 'cm'], // mai " (nella prosa è una virgoletta)
  [/(?:oz|ounces?)\b/i, 28.3495, 'g'],
  [/(?:lbs?|pounds?)\b/i, 453.592, 'g'],
];
const NUM = String.raw`\d+(?:[.,]\d+)?`;
const it = (n, dec) => n.toFixed(dec).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '').replace('.', ',');
function inMetrico(v, unita) {
  if (unita === 'cm' && v >= 100) return `${it(v / 100, 2)} m`;
  if (unita === 'cm') return `${it(v, v < 10 ? 1 : 0)} cm`;
  if (unita === 'g' && v >= 1000) return `${it(v / 1000, 2)} kg`;
  return `${it(v, v < 10 ? 1 : 0)} ${unita}`;
}
export function metrico(testo) {
  let t = String(testo ?? '');
  for (const [re, f, unita] of UNITA) {
    const tutto = new RegExp(String.raw`(${NUM}(?:\s?[x×]\s?${NUM})*)\s?(?:${re.source})`, re.flags.includes('u') ? 'giu' : 'gi');
    t = t.replace(tutto, (_, numeri) => numeri.split(/\s?[x×]\s?/).map((n) => inMetrico(Number(n.replace(',', '.')) * f, unita))
      .map((x, k, a) => (k < a.length - 1 ? x.replace(/ (cm|m|g|kg|ml)$/, '') : x)).join(' × '));
  }
  return t;
}

// il nome da mostrare (pura): nome_pulito di Gemini se c'è, se no il titolo del negozio ripulito; mai il titolo SEO
// troncato ("UFFICIALE …,"), mai oltre LIMITI_SHOP.nome caratteri (si taglia a fine parola, senza puntini)
const SEO = /\b(ufficiale|official|originale|original|nuovo|nuova|new|novità|hot|offerta|promo|bestseller|best seller|top|20\d\d)\b/gi;
const MINUSCOLE = new Set(['a', 'al', 'da', 'dal', 'di', 'del', 'e', 'in', 'con', 'per', 'su', 'tra', 'fra', 'il', 'la', 'lo', 'le', 'gli', 'un', 'una']);
export function pulisciNome(nomePulito, prodotto = '') {
  const pulito = String(nomePulito || '').trim();
  // nome_pulito di Gemini: si fida (niente tagli su virgole o parole tipo "New"); il titolo del negozio si ripulisce
  let t = pulito ? metrico(pulito).replace(/\s+/g, ' ') : metrico(String(prodotto || ''))
    .replace(/[【\[(（][^】\])）]*[】\])）]/g, ' ')
    .replace(SEO, ' ')
    .split(/\s*(?<!\d),(?!\d)\s*|\s*[|;]\s*|\s+[-–—]\s+/)[0]
    .replace(/(\.{2,}|…)\s*$/, '')
    .replace(/\s+/g, ' ').trim()
    .replace(/[\s,.;:·\-–—]+$/, '').replace(/^[\s,.;:·\-–—]+/, '');
  // tutto maiuscolo (titoli SEO): solo l'iniziale delle parole lunghe, sigle e numeri come sono
  if (!pulito && t.length > 8 && t === t.toUpperCase()) {
    t = t.split(' ').map((p) => (MINUSCOLE.has(p.toLowerCase()) ? p.toLowerCase() : p.length <= 3 ? p : p[0] + p.slice(1).toLowerCase())).join(' ');
  }
  if (t.length > LIMITI_SHOP.nome) t = t.slice(0, LIMITI_SHOP.nome + 1).replace(/\s+\S*$/, '').replace(/[\s,.;:·\-–—]+$/, '');
  return t;
}

// i 3 badge del verdetto (pura): dati chiave brevi con almeno una cifra, poi le stelle se lette
export function badgeChiave(s) {
  const dati = [...new Set((s.datiChiave || []).filter((x) => x.length <= LIMITI_SHOP.badge && /\d/.test(x)))];
  const stelle = s.stelle !== null && s.stelle !== undefined ? [{ testo: fmtStelle(s.stelle), stella: true }] : [];
  return [...dati.slice(0, 3 - stelle.length).map((testo) => ({ testo, stella: false })), ...stelle];
}

export function normalizzaScheda(j = {}, nSchermate = 0) {
  const stelle = numero(j.stelle), rec = numero(j.recensioni);
  const m = (x, n) => metrico(taglia(x, n));
  const lm = (v, max) => lista(v, max).map(metrico);
  const fp = { schermata: Number(j.foto_prodotto?.schermata), box: box(j.foto_prodotto?.box_2d) };
  return {
    prodotto: taglia(j.prodotto, 90),
    nomePulito: pulisciNome(taglia(j.nome_pulito, 90), taglia(j.prodotto, 90)),
    categoria: taglia(j.categoria, 40),
    prezzo: taglia(j.prezzo, 20),
    prezzoBarrato: taglia(j.prezzo_barrato, 20),
    sconto: taglia(j.sconto, 12),
    stelle: stelle !== null && stelle > 0 && stelle <= 5 ? Math.round(stelle * 10) / 10 : null,
    recensioni: rec !== null && rec >= 0 ? Math.round(rec) : null,
    gancio: m(j.gancio, LIMITI_SHOP.gancio + 10),
    comeFunziona: m(j.come_funziona, 400),
    datiChiave: lm(j.dati_chiave, 5).map((x) => x.replace(/[.,;]+$/, '')),
    specifiche: lm(j.specifiche, LIMITI_SHOP.specifiche[1]),
    pro: lm(j.pro, LIMITI_SHOP.pro[1]),
    contro: lm(j.contro, LIMITI_SHOP.contro[1]),
    contesto: m(j.contesto, 400),
    verdetto: m(j.verdetto, 300),
    caption: metrico(String(j.caption ?? '').trim()).slice(0, LIMITI_SHOP.caption),
    fotoProdotto: Number.isInteger(fp.schermata) && fp.schermata >= 0 && fp.schermata < nSchermate && fp.box ? fp : null,
  };
}

const conta = (s) => String(s || '').split(/\s+/).filter(Boolean).length;
// gli errori della scheda (vuota = va bene); un prezzo senza cifre è un prezzo inventato o letto male
export function validaScheda(s) {
  const e = [];
  if (!s.prodotto) e.push('manca il nome del prodotto');
  if (!s.nomePulito) e.push('manca nome_pulito');
  if (!s.gancio) e.push('manca il gancio');
  if (!s.verdetto) e.push('manca il verdetto');
  if (s.contro.length < LIMITI_SHOP.contro[0]) e.push('serve almeno un contro concreto');
  if (s.pro.length < LIMITI_SHOP.pro[0]) e.push('serve almeno un pro');
  if (s.specifiche.length < LIMITI_SHOP.specifiche[0]) e.push(`servono almeno ${LIMITI_SHOP.specifiche[0]} specifiche`);
  for (const k of ['prezzo', 'prezzoBarrato']) if (s[k] && !/\d/.test(s[k])) e.push(`${k} senza cifre: lascialo vuoto se non si legge`);
  if (s.prezzoBarrato && !s.prezzo) e.push('prezzo barrato senza prezzo');
  if (conta(s.comeFunziona) > LIMITI_SHOP.parole) e.push(`come_funziona oltre ${LIMITI_SHOP.parole} parole`);
  if (conta(s.contesto) > LIMITI_SHOP.parole) e.push(`contesto oltre ${LIMITI_SHOP.parole} parole`);
  if (conta(s.verdetto) > 30) e.push('verdetto oltre 30 parole');
  const vietate = paroleVietate([s.gancio, s.comeFunziona, s.contesto, s.verdetto, s.caption, ...s.pro, ...s.contro].join('\n'));
  if (vietate.length) e.push(`parole vietate (blackden-v1): ${vietate.join(', ')}`);
  return e;
}

// tipo dell'immagine dai primi byte (Telegram manda JPEG, ma una schermata può arrivare PNG o WEBP)
export function mimeDi(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
  if (buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return 'image/jpeg';
}

// fino a 3 tentativi: gli errori di un giro tornano nel prompt del successivo
export async function leggiSchermate(schermate, nota = '', { gemini = geminiVero } = {}) {
  const immagini = schermate.map((b) => ({ mime: mimeDi(b), dati: b.toString('base64') }));
  let errori = [];
  for (let t = 1; t <= 3; t++) {
    let s;
    try { s = normalizzaScheda(await gemini(PROMPT_SCHEDA(schermate.length, nota, errori), { immagini }), schermate.length); } catch (e) { errori = ['risposta non valida']; continue; }
    errori = validaScheda(s);
    if (!errori.length) return s;
    log(`scheda: tentativo ${t}, errori ${errori.length}`);
  }
  throw new Error(`scheda prodotto non valida: ${errori.join('; ')}`);
}

// ritaglio del prodotto da una schermata (box di Gemini 0–1000, con un po' di margine): filtro crop di ffmpeg
export function filtroRitaglio(b, margine = 40) {
  const [y0, x0, y1, x1] = [Math.max(0, b[0] - margine), Math.max(0, b[1] - margine), Math.min(1000, b[2] + margine), Math.min(1000, b[3] + margine)];
  const f = (v) => (v / 1000).toFixed(3);
  return `crop=iw*${f(x1 - x0)}:ih*${f(y1 - y0)}:iw*${f(x0)}:ih*${f(y0)}`;
}

// ── pagine ───────────────────────────────────────────────────────────────────
// slide da scheda + immagini ({ copertina, dettagli: [], foto }, percorsi o data: URI); foto = la foto del prodotto
// dalle schermate: si mostra intera (contain), i fotogrammi del girato riempiono la cornice (cover)
export function slideShop(s, img = {}) {
  const det = img.dettagli || [];
  const conFoto = (immagine) => ({ immagine: immagine || '', foto: !!immagine && immagine === img.foto });
  const out = [
    { tipo: 'copertina', ...conFoto(img.copertina) },
    { tipo: 'come', ...conFoto(det[0]) },
    { tipo: 'prezzo' },
  ];
  if (s.contesto) out.push({ tipo: 'contesto', ...conFoto(det[1]) });
  out.push({ tipo: 'verdetto' });
  return out;
}

function fmtStelle(n) { return String(n).replace('.', ','); }
const fmtRec = (n) => new Intl.NumberFormat('it-IT').format(n);
const STELLA = '<svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.2 6.8.7-5.1 4.6 1.4 6.7L12 17.3l-6 3.4 1.4-6.7-5.1-4.6 6.8-.7z"/></svg>';
function stelleHtml(n) {
  const piene = Math.round(n * 2) / 2;
  return `<div class="stelle">${Array.from({ length: 5 }, (_, k) => `<span class="stella" style="--p:${Math.max(0, Math.min(1, piene - k)) * 100}%">${STELLA}<i>${STELLA}</i></span>`).join('')}</div>`;
}
const img = (src, cls = '') => (src ? `<img class="${cls}" src="${comeDataUri(src)}" alt="">` : '');
// cornice verticale 4:5 (mai tagliare in orizzontale un video verticale)
const cornice = (slide) => `<div class="cornice z${slide.foto ? ' foto' : ''}">${img(slide.immagine)}</div>`;
const voci = (arr, segno) => arr.map((x) => `<li><span class="segno">${segno}</span><span>${mdHtml(x)}</span></li>`).join('');

function corpoShop(slide, s, i, n) {
  const testa = `<div class="occhiello z">${esc(OCCHIELLO)}</div>`;
  const piede = `<div class="contatore">${String(i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}</div>`;
  switch (slide.tipo) {
    case 'copertina':
      // foto del negozio (fondo bianco): in cornice 4:5 sopra il titolo, mai a tutto schermo sotto la sfumatura (diventa grigia)
      if (slide.foto) return `<div class="area copertina">${testa}${cornice(slide)}<div class="spinta"></div>
        <div class="categoria z">${mdHtml(s.categoria || 'Provato da me')}</div>
        <h1 class="gancio z adatta">${mdHtml(s.gancio)}</h1>
        <div class="nome z">${esc(s.nomePulito)}</div>${piede}</div>`;
      return `${img(slide.immagine, 'pieno')}<div class="sfuma"></div><div class="area copertina">${testa}<div class="spinta"></div>
        <div class="categoria z">${mdHtml(s.categoria || 'Provato da me')}</div>
        <h1 class="gancio z adatta">${mdHtml(s.gancio)}</h1>
        <div class="nome z">${esc(s.nomePulito)}</div>${piede}</div>`;
    case 'come':
      return `<div class="area">${testa}${slide.immagine ? cornice(slide) : ''}
        <h2 class="titolo z">Come <em>funziona</em></h2>
        <p class="testo z adatta">${mdHtml(s.comeFunziona)}</p>
        <ul class="specifiche z">${voci(s.specifiche, '—')}</ul>${piede}</div>`;
    case 'prezzo': {
      const prezzo = s.prezzo ? `<div class="prezzi z"><span class="prezzo">${esc(s.prezzo)}</span>${s.prezzoBarrato ? `<s class="barrato">${esc(s.prezzoBarrato)}</s>` : ''}${s.sconto ? `<span class="sconto">${esc(s.sconto)}</span>` : ''}</div>` : '';
      const voto = s.stelle !== null ? `<div class="voto z">${stelleHtml(s.stelle)}<span class="media">${fmtStelle(s.stelle)}/5</span>${s.recensioni !== null ? `<span class="rec">${fmtRec(s.recensioni)} recensioni</span>` : ''}</div>` : '';
      return `<div class="area">${testa}<div class="spinta"></div><h2 class="titolo z">Prezzo e <em>voti</em></h2>${prezzo}${voto}
        <div class="bilancia z adatta"><div class="col pro"><h3>Pro</h3><ul>${voci(s.pro, '+')}</ul></div><div class="col contro"><h3>Contro</h3><ul>${voci(s.contro, '–')}</ul></div></div><div class="spinta"></div>${piede}</div>`;
    }
    case 'contesto':
      return `<div class="area">${testa}${slide.immagine ? cornice(slide) : '<div class="spinta"></div>'}
        <h2 class="titolo z">Per <em>chi è</em></h2><p class="testo z adatta">${mdHtml(s.contesto)}</p><div class="spinta"></div>${piede}</div>`;
    case 'verdetto': {
      const b = badgeChiave(s);
      const badge = b.length ? `<div class="badge z">${b.map((x) => `<span class="dato">${esc(x.testo)}${x.stella ? `<span class="stella" style="--p:100%">${STELLA}<i>${STELLA}</i></span>` : ''}</span>`).join('<span class="punto">·</span>')}</div>` : '';
      return `<div class="area verdetto">${badge}${testa}<div class="spinta"></div><h2 class="titolo z">Il <em>verdetto</em></h2>
        <p class="sentenza z adatta">${mdHtml(s.verdetto)}</p><div class="nome z">${esc(s.nomePulito)}</div><div class="spinta"></div>
        <div class="cta z"><span class="linea"></span>Lo trovi nel carrello TikTok Shop</div>${piede}</div>`;
    }
    default: return '';
  }
}

// il CSS delle pagine Shop (tutto qui: le pagine 1080×1350 dell'Editoriale hanno il loro stile.css)
export function cssShop() {
  const c = TEMA.colori, z = ZONA_SHOP;
  return `${fontFace()}
:root{--fondo:${c.fondo};--testo:${c.testo};--oro:${c.oro};--ardesia:${c.ardesia};--f-titolo:${TEMA.font.titolo};--f-kicker:${TEMA.font.kicker};--f-corpo:${TEMA.font.corpo};--f-marchio:${TEMA.fontMarchio};--k:1}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:var(--fondo)}
.slide{position:relative;width:${W}px;height:${H}px;overflow:hidden;color:var(--testo);font-family:var(--f-corpo);-webkit-font-smoothing:antialiased;
  background:radial-gradient(ellipse 85% 60% at 50% 40%,#1c1c1f 0%,var(--fondo) 62%,#0d0d0f 100%)}
.grana{position:absolute;inset:0;z-index:41;pointer-events:none;opacity:${TEMA.grana};mix-blend-mode:overlay}
.pieno{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1}
.sfuma{position:absolute;inset:0;z-index:2;background:linear-gradient(180deg,rgba(20,20,22,0.85) 0%,rgba(20,20,22,0.45) 28%,rgba(20,20,22,0.86) 56%,rgba(20,20,22,0.96) 100%)}
/* copertina: ombra leggera sui testi sopra la foto (Style Guide 3.2) */
.copertina .occhiello,.copertina .gancio,.copertina .categoria,.copertina .nome,.copertina .contatore{text-shadow:0 2px 8px rgba(0,0,0,.55)}
/* parole intere: mai a capo a metà parola (il fit in ZONE_JS rimpicciolisce il titolo) */
.gancio,.titolo,.prezzo,.sentenza,.nome,.categoria{overflow-wrap:normal;word-break:keep-all;hyphens:none}
/* area dei contenuti: tutta dentro le zone (${z.x0 + 24}–${z.tasti.x1 - 20} di larghezza: vale anche accanto ai tasti) */
.area{position:absolute;z-index:20;left:${z.x0 + 24}px;width:${z.tasti.x1 - 20 - (z.x0 + 24)}px;top:${z.y0 + 20}px;height:${z.y1 - 10 - (z.y0 + 20)}px;display:flex;flex-direction:column;gap:calc(34px*var(--k));overflow:hidden}
.spinta{flex:1}
.occhiello{font-family:var(--f-marchio);font-weight:900;font-size:24px;letter-spacing:.06em;color:var(--testo);opacity:.9}
.contatore{position:absolute;right:0;top:4px;font-family:var(--f-corpo);font-size:22px;letter-spacing:.12em;color:rgba(244,241,234,.6)}
em{font-family:var(--f-kicker);font-style:italic;font-weight:400;text-transform:none;color:var(--oro)}
strong{font-weight:800;color:var(--fondo);background:var(--oro);padding:0 .18em;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.titolo{font-family:var(--f-titolo);font-weight:800;text-transform:uppercase;font-size:calc(120px*var(--k));line-height:.92}
.titolo em{text-transform:none;font-size:.86em}
.testo{font-size:calc(40px*var(--k));line-height:1.4;color:rgba(244,241,234,.9)}
.categoria{font-family:var(--f-kicker);font-style:italic;font-size:calc(46px*var(--k));color:var(--oro)}
.gancio{font-family:var(--f-titolo);font-weight:800;text-transform:uppercase;font-size:calc(150px*var(--k));line-height:.9}
.gancio em{text-transform:none;font-size:.82em}
.nome{font-family:var(--f-corpo);font-weight:600;font-size:calc(32px*var(--k));letter-spacing:.02em;color:var(--ardesia)}
.cornice{flex-shrink:0;height:calc(680px*var(--k));aspect-ratio:4/5;width:auto;max-width:100%;align-self:center;border-radius:6px;overflow:hidden;box-shadow:0 30px 60px rgba(0,0,0,.55)}
.cornice img{width:100%;height:100%;object-fit:cover;object-position:center;display:block}
.cornice.foto{background:#fff}
.cornice.foto img{object-fit:contain}
ul{list-style:none;display:flex;flex-direction:column;gap:calc(16px*var(--k))}
li{display:flex;gap:18px;font-size:calc(34px*var(--k));line-height:1.3}
.segno{flex-shrink:0;width:28px;color:var(--ardesia);font-weight:700}
.prezzi{display:flex;align-items:baseline;flex-wrap:wrap;gap:24px}
.prezzo{font-family:var(--f-marchio);font-weight:900;font-size:calc(120px*var(--k));color:var(--oro);line-height:1}
.barrato{font-size:calc(48px*var(--k));color:var(--ardesia);text-decoration-thickness:3px}
.sconto{font-family:var(--f-corpo);font-weight:800;font-size:calc(34px*var(--k));background:var(--oro);color:var(--fondo);padding:4px 14px;border-radius:4px}
.voto{display:flex;align-items:center;flex-wrap:wrap;gap:20px;font-size:calc(34px*var(--k))}
.stelle{display:flex;gap:6px}
.stella{position:relative;width:calc(46px*var(--k));height:calc(46px*var(--k))}
.stella svg{width:100%;height:100%;fill:rgba(244,241,234,.18)}
.stella i{position:absolute;inset:0;width:var(--p);overflow:hidden}
.stella i svg{width:calc(46px*var(--k));fill:var(--oro)}
.media{font-weight:700}
.rec{color:rgba(244,241,234,.65)}
.bilancia{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:calc(16px*var(--k))}
.col{border-top:3px solid var(--oro);padding-top:20px}
.col.contro{border-color:var(--ardesia)}
.col h3{font-family:var(--f-titolo);font-weight:800;text-transform:uppercase;font-size:calc(64px*var(--k));margin-bottom:18px}
.col.pro .segno{color:var(--oro)}
.sentenza{font-family:var(--f-kicker);font-style:italic;font-size:calc(64px*var(--k));line-height:1.2}
.sentenza em{color:var(--oro)}
.cta{display:flex;align-items:center;gap:18px;font-size:28px;letter-spacing:.04em;color:rgba(244,241,234,.78)}
.cta .linea{width:60px;height:2px;background:var(--oro)}
.badge{display:flex;align-items:center;flex-wrap:wrap;gap:14px;font-family:var(--f-marchio);font-weight:900;font-size:calc(40px*var(--k));color:var(--oro);line-height:1}
.badge .dato{display:flex;align-items:center;gap:8px;border:2px solid rgba(245,176,65,.55);border-radius:6px;padding:10px 16px}
.badge .punto{color:var(--ardesia)}
.badge .stella{width:calc(34px*var(--k));height:calc(34px*var(--k))}
.badge .stella i svg{width:calc(34px*var(--k))}`;
}

// Adatta e controlla (stessa guardia dell'Editoriale, render.mjs): i titoli si rimpiccioliscono a passi finché nessuna parola
// va a capo a metà, poi --k finché l'area non trabocca. Poi la guardia: parole spezzate, testo più largo del suo blocco e
// testo fuori dalle zone di TikTok (misurato sul testo, non sul blocco) → window.__problemi (solo classi e numeri: repo pubblico).
const ZONE_JS = `<script>
(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })));
  const area = document.querySelector('.area'), root = document.documentElement;
  ${FUNZIONI_GUARDIA}
  for (let k = 1; k >= 0.6 && area.scrollHeight > area.clientHeight + 1; k -= 0.04) root.style.setProperty('--k', k.toFixed(2));
  for (const el of area.querySelectorAll('.gancio, .titolo, .prezzo, .sentenza, .nome, .categoria')) {
    const f0 = parseFloat(getComputedStyle(el).fontSize);
    let f = f0;
    while (f > f0 * 0.5 && (largo(el) || spezzate(el).length)) { f *= 0.95; el.style.fontSize = f.toFixed(2) + 'px'; }
  }
  const z = ${JSON.stringify(ZONA_SHOP)};
  const dentro = ${dentroShop.toString().replace(/^function dentroShop\(\{ x, y, w, h \}, z = ZONA_SHOP\)/, 'function ({ x, y, w, h })')};
  window.__fuori = [...area.querySelectorAll('*')].map((el) => { const r = el.getBoundingClientRect(); return { cls: el.className && el.className.baseVal === undefined ? String(el.className) : el.tagName, x: r.x, y: r.y, w: r.width, h: r.height }; })
    .filter((r) => r.w > 0 && r.h > 0 && !dentro(r));
  window.__trabocca = area.scrollHeight > area.clientHeight + 1;
  const problemi = [];
  for (const el of area.querySelectorAll('.gancio, .titolo, .categoria, .nome, .testo, .sentenza, .prezzo, .barrato, .sconto, .media, .rec, .cta, .occhiello, h3, li > span:last-child')) {
    const nome = String(el.className || el.tagName).split(' ')[0] || el.tagName.toLowerCase();
    const sp = spezzate(el); if (sp.length) problemi.push(sp.length + ' parole spezzate in .' + nome);
    if (largo(el)) problemi.push('testo più largo del blocco in .' + nome);
    const r = riquadro(el);
    if (r.width > 0 && !dentro({ x: r.x, y: r.y, w: r.width, h: r.height })) problemi.push('testo fuori dalle zone in .' + nome);
  }
  if (window.__trabocca) problemi.push('testo troppo lungo (area piena)');
  window.__problemi = [...new Set(problemi)];
  window.__pronto = true;
})();
</script>`;

export function htmlShop(slide, s, i, n) {
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><style>${cssShop()}</style></head><body><div class="slide">${corpoShop(slide, s, i, n)}${GRANA}</div>${ZONE_JS}</body></html>`;
}

// scrive dir/01.png …; lancia se un elemento esce dalle zone o il testo non entra (meglio nessun carosello che uno sbagliato)
export async function renderizzaShop(slides, s, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const browser = await apriBrowser();
  const fatti = [];
  try {
    const pagina = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    // foto di scena scure o piatte: recupero leggero e a tetto; mai bianco e nero o seppia (i colori del prodotto sono veri);
    // le schermate dello shop (fondo bianco) non si toccano
    const tratte = await preparaImmagini(slides, pagina, { uniforma: false, piatte: true, salta: (x) => x.foto });
    if (tratte.recuperate.length) log(`foto: recuperate (scure o piatte) ${tratte.recuperate.length} su ${tratte.foto}`);
    for (const [i, sl] of slides.entries()) {
      await pagina.setContent(htmlShop(sl, s, i, slides.length), { waitUntil: 'load' });
      await pagina.waitForFunction(() => window.__pronto === true, null, { timeout: 30000 });
      const { fuori, trabocca, problemi } = await pagina.evaluate(() => ({ fuori: window.__fuori, trabocca: window.__trabocca, problemi: window.__problemi || [] }));
      // pagina bloccata: il motivo (classi e numeri, mai i testi: repo pubblico) arriva nel log e su Telegram
      if (fuori.length || trabocca || problemi.length) throw new Error(`pagina ${i + 1} da non esportare: ${[...new Set([...problemi, ...(fuori.length && !problemi.length ? [`${fuori.length} elementi fuori dalle zone`] : [])])].join('; ') || 'testo troppo lungo'}`);
      const nome = `${String(i + 1).padStart(2, '0')}.png`;
      await pagina.screenshot({ path: path.join(dir, nome), type: 'png', clip: { x: 0, y: 0, width: W, height: H } });
      fatti.push(nome);
    }
  } finally {
    await browser.close();
  }
  return fatti;
}

// ── didascalia ───────────────────────────────────────────────────────────────
export function captionShop(s) {
  const righe = [senzaMarcatori(s.caption || `${s.gancio}\n\n${s.verdetto}`)];
  if (!/tiktok shop|carrello/i.test(righe[0])) righe.push('Lo trovi nel carrello TikTok Shop.');
  return righe.join('\n\n').slice(0, LIMITI_SHOP.caption);
}

// ── giro ─────────────────────────────────────────────────────────────────────
const rclone = (...args) => String(execFileSync('rclone', args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }));
const remote = (...parti) => `${REMOTE}:${parti.join('/')}`;

// cartella nuova: se il nome c'è già, « (2)», « (3)»… (mai sovrascrivere)
export function nomeLibero(base, esistenti) {
  const set = new Set(esistenti);
  if (!set.has(base)) return base;
  for (let k = 2; ; k++) if (!set.has(`${base} (${k})`)) return `${base} (${k})`;
}

function fontDiDenis(tmp) {
  fs.mkdirSync(tmp, { recursive: true });
  let n = 0;
  for (const f of TEMA.fontDrive) {
    try { rclone('copyto', remote(DIR_ASSETS, 'Fonts', f.file), path.join(tmp, f.file)); n++; } catch { /* resta Inter */ }
  }
  process.env.EDITORIALE_FONT_DIR = tmp;
  log(`font del marchio: ${n}/${TEMA.fontDrive.length}`);
}

// foto_prodotto_shop: la foto principale del prodotto ritagliata dalla schermata (box di Gemini, margine stretto
// per non prendere scritte dell'app); senza box la prima schermata intera
function fotoShop(s, file, dir) {
  const p = s.fotoProdotto;
  if (!p) return file[0] || '';
  const dest = path.join(dir, 'foto-prodotto.jpg');
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file[p.schermata], '-vf', filtroRitaglio(p.box, 10), '-q:v', '2', dest]);
    return dest;
  } catch { return file[0] || ''; }
}

export async function inviaShop({ dir, cartella, fetchFn = globalThis.fetch, env = process.env }) {
  const f = new FormData();
  f.set('chiave', env.CHIAVE || '');
  f.set('cartella', cartella);
  for (const nome of fs.readdirSync(dir).filter((x) => /^\d\d\.png$/.test(x)).sort())
    f.append('foto', new Blob([fs.readFileSync(path.join(dir, nome))], { type: 'image/png' }), nome);
  f.set('caption', fs.readFileSync(path.join(dir, 'caption.txt'), 'utf8'));
  return allaSquadra('editoriale-shop-anteprima', f, { env, fetchFn });
}

async function avvisaShop(testo) {
  if (await allaSquadra('editoriale-shop-avviso', { testo, chiave: process.env.CHIAVE || '' })) return;
  if (!process.env.NOTIFY_URL) return;
  await fetch(process.env.NOTIFY_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-regista-token': process.env.NOTIFY_TOKEN || '' },
    body: JSON.stringify({ tipo: 'avviso', nome: 'Editoriale Shop', testo }) }).catch(() => {});
}

async function main() {
  const chiave = (process.env.CHIAVE = inputEvento('chiave') || process.env.CHIAVE || '');
  const auto = String(inputEvento('auto') || process.env.AUTO || '').trim();
  if (!chiave && auto === 'ordina') return smistaSfusi(true);
  if (!chiave && auto) return fabbrica(auto);
  if (!/^[\w-]{4,64}$/.test(chiave)) throw new Error('chiave della richiesta mancante');
  const r = await chiediSquadra('editoriale-shop-dati', { chiave });
  if (!r?.ok) throw new Error('la Squadra non dà i dati della richiesta (scaduta?)');
  const dati = await r.json();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-'));
  const dirS = path.join(tmp, 'schermate');
  fs.mkdirSync(dirS, { recursive: true });
  const schermate = [];
  for (let n = 0; n < Math.min(Number(dati.foto) || 0, 10); n++) {
    const rf = await chiediSquadra('editoriale-shop-foto', { chiave, n });
    if (!rf?.ok) continue;
    const buf = Buffer.from(await rf.arrayBuffer());
    const f = path.join(dirS, `s${n}.jpg`);
    fs.writeFileSync(f, buf);
    schermate.push(f);
  }
  await generaShop({ schermate, cartellaVideo: dati.cartella, nota: dati.nota, tmp });
}

// screenshot sfusi in Shop da fare → una cartella per prodotto (smista-shop.mjs); miniature 540 px per Gemini
async function smistaSfusi(subito = false) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'smista-'));
  const cache = new Map();
  const miniatura = (f) => {
    if (!cache.has(f.Name)) {
      const src = path.join(tmp, `s${cache.size}${path.extname(f.Name).toLowerCase()}`), dest = `${src}.jpg`;
      rclone('copyto', remote(DIR_SHOP, f.Name), src);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', 'scale=540:-2', '-q:v', '4', dest]);
      cache.set(f.Name, { mime: 'image/jpeg', dati: fs.readFileSync(dest).toString('base64') });
    }
    return cache.get(f.Name);
  };
  try { return await smista({ dir: DIR_SHOP, rclone, remote, gemini: geminiVero, miniatura, log, subito }); }
  catch { log('smistamento non riuscito: le schermate restano sfuse'); return 0; }
}

// Fabbrica: un prodotto da Shop da fare per giro; «auto» = numero del giro del giorno (solo al primo si avvisa se è vuota)
async function fabbrica(auto) {
  const oggi = oggiRoma();
  let registro = {};
  try { registro = JSON.parse(rclone('cat', remote(REGISTRO_SHOP))) || {}; } catch { /* primo giro */ }
  const rifai = /^rifai:([\w-]{10,})$/.exec(auto)?.[1]; // a mano: «rifai:<ID cartella>» toglie il prodotto dal registro e lo rifà
  if (rifai) { delete registro[rifai]; log('rifaccio un prodotto: tolto dal registro'); }
  if (fattiOggi(registro, oggi) >= SHOP_AL_GIORNO) { log(`oggi già ${SHOP_AL_GIORNO}`); return; }
  await smistaSfusi();
  let voci = [];
  try { voci = JSON.parse(rclone('lsjson', remote(DIR_SHOP), '--dirs-only')); } catch { /* cartella assente */ }
  const coda = prodottiInCoda(voci, registro).sort((a, b) => (b.ID === rifai) - (a.ID === rifai)); // quello da rifare per primo
  log(`prodotti in attesa: ${voci.length}, in coda: ${coda.length}`);
  if (!coda.length) {
    if (auto === '1' && !voci.some((v) => !registro[v.ID]?.data)) await avvisaShop(`🛍 Fabbrica: niente prodotti nuovi in <b>${DIR_SHOP}</b> (una cartella per prodotto con le schermate).`);
    return;
  }
  const salvaRegistro = () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'reg-')), 'r.json');
    fs.writeFileSync(f, JSON.stringify(registro, null, 2));
    rclone('copyto', f, remote(REGISTRO_SHOP));
  };
  let archivio = null;
  // Denis (9/12): senza copertina dai video di 05 il carosello non vale → quel prodotto si salta (senza contarlo) e si prova il prossimo
  for (const p of coda.slice(0, 8)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-'));
    try {
      const file = JSON.parse(rclone('lsjson', remote(DIR_SHOP, p.Name), '--files-only'));
      const txt = file.find((v) => /\.txt$/i.test(v.Name));
      let { cartella, nota } = leggiNotaShop(txt ? rclone('cat', remote(DIR_SHOP, p.Name, txt.Name)) : '');
      if (!cartella) {
        if (!archivio) { try { archivio = JSON.parse(rclone('lsjson', remote(DIR_ARCHIVIO), '--dirs-only')); } catch { archivio = []; } }
        const trovata = cartellaArchivio(p.Name, archivio) || await cartellaArchivioGemini(p.Name, archivio);
        log(`cartella video dal nome: ${trovata ? 'sì' : 'nessuna'}`);
        if (trovata) cartella = `https://drive.google.com/drive/folders/${trovata.ID}`;
      }
      const schermate = [];
      for (const f of file.filter((v) => IMMAGINE.test(v.Name)).sort((a, b) => a.Name.localeCompare(b.Name)).slice(0, 10)) {
        const dest = path.join(tmp, `s${schermate.length}${path.extname(f.Name).toLowerCase()}`);
        rclone('copyto', remote(DIR_SHOP, p.Name, f.Name), dest);
        schermate.push(dest);
      }
      const fatta = await generaShop({ schermate, cartellaVideo: cartella, nota, tmp });
      registro[p.ID] = { nome: p.Name, data: oggi, cartella: fatta };
      salvaRegistro();
      return;
    } catch (e) {
      if (e instanceof SenzaVideo) {
        registro[p.ID] = { ...registro[p.ID], nome: p.Name, senzaVideo: new Date().toISOString() };
        try { salvaRegistro(); } catch { /* resta com'era */ }
        log('saltato: niente copertina dai video di 05, provo il prossimo');
        continue;
      }
      registro[p.ID] = { nome: p.Name, tentativi: (registro[p.ID]?.tentativi || 0) + 1 };
      try { salvaRegistro(); } catch { /* resta com'era */ }
      throw e;
    }
  }
  log('nessun prodotto con i video in 05 tra quelli in coda');
}

// la copertina deve venire dai video di 05 · Archivio (Denis, 9/12: «sennò non viene considerato»)
export class SenzaVideo extends Error {}

async function generaShop({ schermate, cartellaVideo = '', nota = '', tmp }) {
  const dati = { cartella: cartellaVideo };
  log(`schermate: ${schermate.length}, cartella video: ${dati.cartella ? 'sì' : 'no'}`);
  if (!schermate.length) throw new Error('nessuna schermata del prodotto');

  let frame = null;
  try {
    frame = await frameShop({ cartella: dati.cartella, tmp, rclone, gemini: geminiVero, log,
      filtroColore: (f) => { try { return filtroTecnico(probe(f).colore); } catch { return 'format=yuv420p'; } } });
  } catch { log('fotogrammi: errore'); }
  // nessun fotogramma da copertina ma dettagli puliti dal video: la copertina è il primo dettaglio (sempre dal video di 05)
  if (frame && !frame.copertina && frame.dettagli?.length) { frame = { copertina: frame.dettagli[0], dettagli: frame.dettagli.slice(1) }; log('copertina: di riserva, dal primo dettaglio del video'); }
  if (!frame?.copertina) throw new SenzaVideo('niente copertina dai video di 05 · Archivio (serve la cartella video del prodotto)');

  const s = await leggiSchermate(schermate.map((f) => fs.readFileSync(f)), String(nota || '').slice(0, 800));
  log(`scheda: specifiche ${s.specifiche.length}, pro ${s.pro.length}, contro ${s.contro.length}, prezzo ${s.prezzo ? 'sì' : 'no'}`);

  const foto = fotoShop(s, schermate, tmp);
  const immagini = {
    copertina: frame.copertina,
    dettagli: [...new Set([...(frame.dettagli || []), foto].filter(Boolean))].slice(0, 2),
    foto,
  };
  log(`immagini: copertina dal video, dettagli dal B-roll ${frame.dettagli?.length || 0}, foto ritagliata ${s.fotoProdotto ? 'sì' : 'no'}`);

  fontDiDenis(path.join(tmp, 'font'));
  const dir = path.join(tmp, 'uscita');
  const slides = slideShop(s, immagini);
  const pagine = await renderizzaShop(slides, s, dir);
  fs.writeFileSync(path.join(dir, 'caption.txt'), `${captionShop(s)}\n`);
  log(`pagine: ${pagine.length}`);

  let esistenti = [];
  try { esistenti = JSON.parse(rclone('lsjson', remote(DIR_PUBBLICARE), '--dirs-only')).map((v) => v.Name); } catch { /* cartella vuota o nuova */ }
  const cartella = nomeLibero(`${prefissoShop(oggiRoma())}${slugga(s.nomePulito) || 'Prodotto'}`, esistenti);
  rclone('copy', dir, remote(DIR_PUBBLICARE, cartella));
  log('salvato su Drive');
  if (!(await inviaShop({ dir, cartella }))) await avvisaShop(`🛍 Editoriale Shop pronto in <b>03 · Da pubblicare</b>, ma l'anteprima non è arrivata.`);
  return cartella;
}

export { main };
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(async (e) => {
    console.error('[shop] errore:', e.message);
    await avvisaShop(`🛍 Editoriale Shop non fatto: ${String(e.message).replace(/[<>&]/g, '')}${process.env.RUN_URL ? `\n${process.env.RUN_URL}` : ''}`);
    process.exit(1);
  });
}
