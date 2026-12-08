// 🛍 Editoriale Shop (8/12): carosello di foto per TikTok (Photo Mode + Shop) su un prodotto che Denis ha provato.
//   1. dal bot Squadra (/shop): schermate della scheda prodotto, link della cartella Drive col girato, note.
//      Il workflow riceve solo una chiave; dati e schermate si chiedono al bot (/editoriale-shop-dati, -foto).
//   2. Gemini Vision legge le schermate → scheda JSON (nome esatto, prezzo e sconto solo se si vedono, stelle,
//      recensioni, specifiche, pro e almeno un contro). Tono oggettivo, niente hype.
//   3. fotogrammi del girato (estrai-frame-shop.mjs); senza video: ritagli delle schermate sul prodotto.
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
import { TEMA } from './tema.ts';
import { esc, comeDataUri, fontFace, GRANA, apriBrowser } from './render.mjs';
import { gemini as geminiVero, oggiRoma, slugga } from './genera.mjs';
import { chiediSquadra, allaSquadra } from './squadra.mjs';
import { frameShop } from './estrai-frame-shop.mjs';
import { inputEvento } from './accoda.mjs';
import { ZONA } from '../scripts/zone.mjs';
import { probe, filtroTecnico } from '../scripts/colore.mjs';
import { DIR_ASSETS, DIR_PUBBLICARE } from '../scripts/cartelle.mjs';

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
  return esc(marchio(senzaEmoji(testo))).replace(/\*\*(?!\s)(.+?)(?<!\s)\*\*/g, '<strong>$1</strong>').replace(/\*(?!\s)(.+?)(?<!\s)\*/g, '<em>$1</em>').replace(/\*/g, '').replace(/ {2,}/g, ' ');
}
// testo semplice (caption.txt): niente marcatori
export const senzaMarcatori = (s) => marchio(String(s ?? '').replace(/\*+/g, ''));

// ── scheda prodotto (Gemini Vision sulle schermate) ───────────────────────────
export const LIMITI_SHOP = { specifiche: [2, 5], pro: [1, 3], contro: [1, 3], gancio: 70, parole: 40, caption: 2200 };

export const PROMPT_SCHEDA = (n, nota = '', errori = []) => `Sei il redattore di itsblackden: recensioni di prodotti oneste, per TikTok Shop. Ti mando ${n} schermate della scheda di un prodotto (pagina del negozio, recensioni).${nota ? `\nNote di Denis (le ha provato lui, valgono più della scheda): ${nota}` : ''}
Leggi SOLO quello che si vede. Il nome del prodotto esatto come sulla scheda. Prezzo, prezzo barrato, sconto, stelle e numero di recensioni: solo se si leggono nelle schermate, altrimenti "" o null. Mai inventare un numero.
Tono oggettivo, asciutto, italiano: niente hype, niente superlativi vuoti, niente emoji. Almeno un contro concreto (un limite vero: dalle recensioni negative, dalle specifiche o dalle note di Denis).
Puoi usare *corsivo* e **grassetto** (poche parole). Il marchio si scrive solo itsblackden.
Rispondi solo JSON:
{
 "prodotto": "<nome esatto>",
 "categoria": "<2-3 parole>",
 "prezzo": "<es. 39,99 €, o "">",
 "prezzo_barrato": "<o "">",
 "sconto": "<es. -25%, o "">",
 "stelle": <numero 0-5 o null>,
 "recensioni": <numero intero o null>,
 "gancio": "<frase di copertina, max ${LIMITI_SHOP.gancio} caratteri>",
 "come_funziona": "<max ${LIMITI_SHOP.parole} parole>",
 "specifiche": ["<dato tecnico breve>", "... (${LIMITI_SHOP.specifiche[0]}-${LIMITI_SHOP.specifiche[1]})"],
 "pro": ["<breve>", "... (${LIMITI_SHOP.pro[0]}-${LIMITI_SHOP.pro[1]})"],
 "contro": ["<breve e concreto>", "... (${LIMITI_SHOP.contro[0]}-${LIMITI_SHOP.contro[1]})"],
 "contesto": "<facoltativo: per chi è, alternative o confronto, max ${LIMITI_SHOP.parole} parole, o "">",
 "verdetto": "<max 30 parole: vale la pena o no, e per chi>",
 "caption": "<didascalia TikTok: 2-4 frasi oggettive, poi 3-5 hashtag>",
 "prodotto_in": [{"schermata": <indice da 0>, "box_2d": [ymin, xmin, ymax, xmax]}]
}
"prodotto_in": dove si vede la foto del prodotto nelle schermate (coordinate 0-1000), per ritagliarla; [] se non c'è.${errori.length ? `\nLa risposta precedente aveva questi errori, correggili: ${errori.join('; ')}` : ''}`;

const taglia = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n).trim();
const lista = (v, max) => (Array.isArray(v) ? v : []).map((x) => taglia(x, 90)).filter(Boolean).slice(0, max);
const numero = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return v !== null && v !== '' && Number.isFinite(n) ? n : null; };
const box = (b) => (Array.isArray(b) && b.length === 4 && b.every((x) => Number.isFinite(x) && x >= 0 && x <= 1000) && b[2] > b[0] && b[3] > b[1] ? b.map(Number) : null);

export function normalizzaScheda(j = {}, nSchermate = 0) {
  const stelle = numero(j.stelle), rec = numero(j.recensioni);
  return {
    prodotto: taglia(j.prodotto, 90),
    categoria: taglia(j.categoria, 40),
    prezzo: taglia(j.prezzo, 20),
    prezzoBarrato: taglia(j.prezzo_barrato, 20),
    sconto: taglia(j.sconto, 12),
    stelle: stelle !== null && stelle > 0 && stelle <= 5 ? Math.round(stelle * 10) / 10 : null,
    recensioni: rec !== null && rec >= 0 ? Math.round(rec) : null,
    gancio: taglia(j.gancio, LIMITI_SHOP.gancio + 10),
    comeFunziona: taglia(j.come_funziona, 400),
    specifiche: lista(j.specifiche, LIMITI_SHOP.specifiche[1]),
    pro: lista(j.pro, LIMITI_SHOP.pro[1]),
    contro: lista(j.contro, LIMITI_SHOP.contro[1]),
    contesto: taglia(j.contesto, 400),
    verdetto: taglia(j.verdetto, 300),
    caption: String(j.caption ?? '').trim().slice(0, LIMITI_SHOP.caption),
    prodottoIn: (Array.isArray(j.prodotto_in) ? j.prodotto_in : [])
      .map((p) => ({ schermata: Number(p?.schermata), box: box(p?.box_2d) }))
      .filter((p) => Number.isInteger(p.schermata) && p.schermata >= 0 && p.schermata < nSchermate && p.box),
  };
}

const conta = (s) => String(s || '').split(/\s+/).filter(Boolean).length;
// gli errori della scheda (vuota = va bene); un prezzo senza cifre è un prezzo inventato o letto male
export function validaScheda(s) {
  const e = [];
  if (!s.prodotto) e.push('manca il nome del prodotto');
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
// slide da scheda + immagini ({ copertina, dettagli: [] }, percorsi o data: URI)
export function slideShop(s, img = {}) {
  const det = img.dettagli || [];
  const out = [
    { tipo: 'copertina', immagine: img.copertina || '' },
    { tipo: 'come', immagine: det[0] || '' },
    { tipo: 'prezzo' },
  ];
  if (s.contesto) out.push({ tipo: 'contesto', immagine: det[1] || '' });
  out.push({ tipo: 'verdetto' });
  return out;
}

const fmtStelle = (n) => String(n).replace('.', ',');
const fmtRec = (n) => new Intl.NumberFormat('it-IT').format(n);
const STELLA = '<svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.2 6.8.7-5.1 4.6 1.4 6.7L12 17.3l-6 3.4 1.4-6.7-5.1-4.6 6.8-.7z"/></svg>';
function stelleHtml(n) {
  const piene = Math.round(n * 2) / 2;
  return `<div class="stelle">${Array.from({ length: 5 }, (_, k) => `<span class="stella" style="--p:${Math.max(0, Math.min(1, piene - k)) * 100}%">${STELLA}<i>${STELLA}</i></span>`).join('')}</div>`;
}
const img = (src, cls = '') => (src ? `<img class="${cls}" src="${comeDataUri(src)}" alt="">` : '');
const voci = (arr, segno) => arr.map((x) => `<li><span class="segno">${segno}</span><span>${mdHtml(x)}</span></li>`).join('');

function corpoShop(slide, s, i, n) {
  const testa = `<div class="occhiello z">${esc(OCCHIELLO)}</div>`;
  const piede = `<div class="contatore">${String(i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}</div>`;
  switch (slide.tipo) {
    case 'copertina':
      return `${img(slide.immagine, 'pieno')}<div class="sfuma"></div><div class="area copertina">${testa}<div class="spinta"></div>
        <div class="categoria z">${mdHtml(s.categoria || 'Provato da me')}</div>
        <h1 class="gancio z adatta">${mdHtml(s.gancio)}</h1>
        <div class="nome z">${mdHtml(s.prodotto)}</div>${piede}</div>`;
    case 'come':
      return `<div class="area">${testa}${slide.immagine ? `<div class="cornice z">${img(slide.immagine)}</div>` : ''}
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
      return `<div class="area">${testa}${slide.immagine ? `<div class="cornice z">${img(slide.immagine)}</div>` : '<div class="spinta"></div>'}
        <h2 class="titolo z">Per <em>chi è</em></h2><p class="testo z adatta">${mdHtml(s.contesto)}</p><div class="spinta"></div>${piede}</div>`;
    case 'verdetto':
      return `<div class="area verdetto">${testa}<div class="spinta"></div><h2 class="titolo z">Il <em>verdetto</em></h2>
        <p class="sentenza z adatta">${mdHtml(s.verdetto)}</p><div class="nome z">${mdHtml(s.prodotto)}</div><div class="spinta"></div>
        <div class="cta z"><span class="linea"></span>Lo trovi nel carrello TikTok Shop</div>${piede}</div>`;
    default: return '';
  }
}

// il CSS delle pagine Shop (tutto qui: le pagine 1080×1350 dell'Editoriale hanno il loro stile.css)
function cssShop() {
  const c = TEMA.colori, z = ZONA_SHOP;
  return `${fontFace()}
:root{--fondo:${c.fondo};--testo:${c.testo};--oro:${c.oro};--ardesia:${c.ardesia};--f-titolo:${TEMA.font.titolo};--f-kicker:${TEMA.font.kicker};--f-corpo:${TEMA.font.corpo};--f-marchio:${TEMA.fontMarchio};--k:1}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:var(--fondo)}
.slide{position:relative;width:${W}px;height:${H}px;overflow:hidden;color:var(--testo);font-family:var(--f-corpo);-webkit-font-smoothing:antialiased;
  background:radial-gradient(ellipse 85% 60% at 50% 40%,#1c1c1f 0%,var(--fondo) 62%,#0d0d0f 100%)}
.grana{position:absolute;inset:0;z-index:41;pointer-events:none;opacity:${TEMA.grana};mix-blend-mode:overlay}
.pieno{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1}
.sfuma{position:absolute;inset:0;z-index:2;background:linear-gradient(to bottom,rgba(20,20,22,.7) 0%,rgba(20,20,22,0) 22%,rgba(20,20,22,0) 42%,rgba(20,20,22,.85) 66%,var(--fondo) 92%)}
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
.cornice{flex-shrink:0;height:calc(640px*var(--k));border-radius:6px;overflow:hidden;box-shadow:0 30px 60px rgba(0,0,0,.55)}
.cornice img{width:100%;height:100%;object-fit:cover;display:block}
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
.cta .linea{width:60px;height:2px;background:var(--oro)}`;
}

// adatta (rimpicciolisce --k finché l'area non trabocca), poi misura le zone: window.__fuori = elementi fuori
const ZONE_JS = `<script>
(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })));
  const area = document.querySelector('.area'), root = document.documentElement;
  for (let k = 1; k >= 0.6 && area.scrollHeight > area.clientHeight + 1; k -= 0.04) root.style.setProperty('--k', k.toFixed(2));
  const z = ${JSON.stringify(ZONA_SHOP)};
  const dentro = ${dentroShop.toString().replace(/^function dentroShop\(\{ x, y, w, h \}, z = ZONA_SHOP\)/, 'function ({ x, y, w, h })')};
  window.__fuori = [...area.querySelectorAll('*')].map((el) => { const r = el.getBoundingClientRect(); return { cls: el.className && el.className.baseVal === undefined ? String(el.className) : el.tagName, x: r.x, y: r.y, w: r.width, h: r.height }; })
    .filter((r) => r.w > 0 && r.h > 0 && !dentro(r));
  window.__trabocca = area.scrollHeight > area.clientHeight + 1;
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
    for (const [i, sl] of slides.entries()) {
      await pagina.setContent(htmlShop(sl, s, i, slides.length), { waitUntil: 'load' });
      await pagina.waitForFunction(() => window.__pronto === true, null, { timeout: 30000 });
      const { fuori, trabocca } = await pagina.evaluate(() => ({ fuori: window.__fuori, trabocca: window.__trabocca }));
      if (fuori.length || trabocca) throw new Error(`pagina ${i + 1}: ${trabocca ? 'testo troppo lungo' : `${fuori.length} elementi fuori dalle zone`}`);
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

// immagini di riserva: ritagli del prodotto dalle schermate (o le schermate intere)
function ritagliSchermate(s, file, dir) {
  const out = [];
  const usati = s.prodottoIn.length ? s.prodottoIn : file.map((_, k) => ({ schermata: k, box: null }));
  for (const [k, p] of usati.slice(0, 3).entries()) {
    const dest = path.join(dir, `ritaglio${k}.jpg`);
    try {
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file[p.schermata], ...(p.box ? ['-vf', filtroRitaglio(p.box)] : []), '-q:v', '2', dest]);
      out.push(dest);
    } catch { /* niente ritaglio */ }
  }
  return out;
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
  log(`schermate: ${schermate.length}, cartella video: ${dati.cartella ? 'sì' : 'no'}`);
  if (!schermate.length) throw new Error('nessuna schermata del prodotto');

  const s = await leggiSchermate(schermate.map((f) => fs.readFileSync(f)), String(dati.nota || '').slice(0, 800));
  log(`scheda: specifiche ${s.specifiche.length}, pro ${s.pro.length}, contro ${s.contro.length}, prezzo ${s.prezzo ? 'sì' : 'no'}`);

  let frame = null;
  try {
    frame = await frameShop({ cartella: dati.cartella, tmp, rclone, gemini: geminiVero, log,
      filtroColore: (f) => { try { return filtroTecnico(probe(f).colore); } catch { return 'format=yuv420p'; } } });
  } catch { log('fotogrammi: errore, uso le schermate'); }
  const ritagli = ritagliSchermate(s, schermate, tmp);
  const immagini = {
    copertina: frame?.copertina || ritagli[0] || schermate[0],
    dettagli: [...(frame?.dettagli || []), ...ritagli.slice(frame?.copertina ? 0 : 1)].slice(0, 2),
  };
  log(`immagini: copertina ${frame?.copertina ? 'dal girato' : 'dalle schermate'}, dettagli ${immagini.dettagli.length}`);

  fontDiDenis(path.join(tmp, 'font'));
  const dir = path.join(tmp, 'uscita');
  const slides = slideShop(s, immagini);
  const pagine = await renderizzaShop(slides, s, dir);
  fs.writeFileSync(path.join(dir, 'caption.txt'), `${captionShop(s)}\n`);
  log(`pagine: ${pagine.length}`);

  let esistenti = [];
  try { esistenti = JSON.parse(rclone('lsjson', remote(DIR_PUBBLICARE), '--dirs-only')).map((v) => v.Name); } catch { /* cartella vuota o nuova */ }
  const cartella = nomeLibero(`${prefissoShop(oggiRoma())}${slugga(s.prodotto) || 'Prodotto'}`, esistenti);
  rclone('copy', dir, remote(DIR_PUBBLICARE, cartella));
  log('salvato su Drive');
  if (!(await inviaShop({ dir, cartella }))) await avvisaShop(`🛍 Editoriale Shop pronto in <b>03 · Da pubblicare</b>, ma l'anteprima non è arrivata.`);
}

export { main };
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(async (e) => {
    console.error('[shop] errore:', e.message);
    await avvisaShop(`🛍 Editoriale Shop non fatto: ${String(e.message).replace(/[<>&]/g, '')}${process.env.RUN_URL ? `\n${process.env.RUN_URL}` : ''}`);
    process.exit(1);
  });
}
