// 📰 Editoriale News: dalla scaletta alle pagine 1080×1350 (design.ts per misure e colori). Ogni slide è una pagina HTML autonoma
// (font e immagini come data: URI, nessuna rete) e Playwright la fotografa: NN.png per Drive e jpg/NN.jpg per Instagram (il Graph API vuole JPEG).
// Foto: prima si misura il testo, poi si calcola il taglio che tiene volti interi e liberi dai testi. Se non esiste, la pagina diventa tipografica.
// Browser: quello di Playwright se c'è (sandbox), sennò Chrome/Chromium di sistema (runner di GitHub).

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { perLog } from '../scripts/log-pubblico.mjs';
import { DETTAGLIO_MINIMO, dettaglioVisibile, disegnoInterno, misuraContrasto, sfondoDi, sfondoHtml } from './sfondi.mjs';
import { COLORI, FONT, LAYOUT_NEWS, NEWS, VOCI_GRAFICO, distribuisciAccento, enfasiHtml, layoutNews, titoloOro } from './design.ts';
import { GRANA, adatta, carica, comeDataUri, cssBase, documento, due, esc, fontFace, fotoHtml, taglioInPagina, testataHtml } from './pagina.mjs';
import { analizzaFoto, coppieSimili, motivoMisure, versoSbagliato } from './immagini.mjs';
import { preparaFoto } from './foto.mjs';
import { campiNews, controlloFoto, nuovoQa, qaPagina, qaTesti } from './qa.mjs';
export { GRANA, comeDataUri, esc, fontFace };

const CANDIDATI = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

const escRe = (p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const titoloHtml = (titolo, evidenzia = []) => titoloOro(titolo, evidenzia);
export const testoHtml = (testo, titolo = '') => enfasiHtml(testo, titolo);

// pagina «dato»: la cifra è già gigante sopra, il titolo non la ripete («65.000 spettatori» → «spettatori»)
export function senzaNumero(titolo, numero) {
  const t = String(titolo || ''), n = String(numero || '').trim();
  if (!n) return t;
  const cifra = ((n.match(/\d[\d.,]*/) || [])[0] || '').replace(/[.,]+$/, '');
  let out = t;
  for (const p of [n, cifra]) if (p) out = out.replace(new RegExp(`(^|\\s)${escRe(p)}(?=$|[\\s,.:;!?])`, 'iu'), '$1');
  out = out.replace(/\s{2,}/g, ' ').replace(/^[\s,.:;–—-]+/, '').trim();
  return out || t;
}

// Le date non sono quantità: «16 dicembre», «dicembre 2024», «lunedì 3», «12/10/2024», «1979», «80 d.C.» non contano mai
const MESI = 'gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|gen|feb|mar|apr|mag|giu|lug|ago|set|sett|ott|nov|dic';
const GIORNI = 'lunedì|lunedi|martedì|martedi|mercoledì|mercoledi|giovedì|giovedi|venerdì|venerdi|sabato|domenica';
export function èData(testo) {
  const t = String(testo || '').trim().toLowerCase();
  if (new RegExp(`(^|[^\\p{L}])(${MESI}|${GIORNI})(?![\\p{L}])`, 'u').test(t)) return true; // c'è un mese o un giorno della settimana
  if (/\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}/.test(t) || /^\d{1,2}[/]\d{1,2}$/.test(t)) return true; // 12/10/2024, 3/12
  if (/(^|\s)(a\.?\s?c\.?|d\.?\s?c\.?|a\.?\s?e\.?v\.?|e\.?\s?v\.?)(\s|$)/.test(t)) return true; // 80 d.C., 44 a.C.
  return /^(nel\s+|del\s+|dal\s+|anno\s+)?(1[0-9]{3}|20[0-9]{2})$/.test(t); // un anno da solo: «1979», «nel 2010»
}

// «275.000», «5 milioni», «1,2 miliardi», «38%»: il numero iniziale (per contare e disegnare) e il resto; null se
// non è una quantità (es. «N64», una data)
export function numeroDaContare(testo) {
  if (èData(testo)) return null;
  const m = String(testo || '').match(/^(\D{0,2}?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(.*)$/s);
  if (!m) return null;
  const intero = Number(m[2].replace(/\./g, ''));
  const decimali = m[3] ? m[3].length : 0;
  return { prima: m[1], valore: intero + (decimali ? Number(`0.${m[3]}`) : 0), decimali, punti: m[2].includes('.'), dopo: m[4], testo: String(testo).trim() };
}

// «45%» si disegna solo se la slide dice di CHE COSA è la percentuale (campo `etichetta`)
export function grafica(slide) {
  const a = numeroDaContare(slide.numero);
  return a && /^\s*%\s*$/.test(a.dopo) && a.valore > 0 && a.valore <= 100 && String(slide.etichetta || '').trim() ? { tipo: 'percento', p: a.valore / 100 } : { tipo: 'niente' };
}

/**
 * Il grafico della copertina coi dati, ripulito: { unita, voci: [{ etichetta, valore, testo, forte }], nota } o null se non sta in piedi
 * (da 2 a 6 voci, valori numerici non negativi scritti all'italiana). La voce forte è una sola: quella indicata, o la più alta.
 */
export function graficoPulito(g) {
  const numero = (v) => (typeof v === 'number' ? v : /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$|^\d+(?:,\d+)?$/.test(String(v ?? '').replace(/\s|%/g, '')) ? Number(String(v).replace(/\s|%/g, '').replace(/\./g, '').replace(',', '.')) : NaN);
  const voci = (Array.isArray(g?.voci) ? g.voci : []).map((v) => ({ etichetta: String(v?.etichetta || '').replace(/\*+/g, '').replace(/\s+/g, ' ').trim(), valore: numero(v?.valore), forte: v?.forte === true }));
  if (voci.length < VOCI_GRAFICO.min || voci.length > VOCI_GRAFICO.max || voci.some((v) => !v.etichetta || !Number.isFinite(v.valore) || v.valore < 0) || !voci.some((v) => v.valore > 0)) return null;
  const alta = voci.findIndex((v) => v.forte), k = alta >= 0 ? alta : voci.reduce((m, v, i) => (v.valore > voci[m].valore ? i : m), 0);
  const unita = String(g.unita || '').trim();
  const scritto = (v) => { const [i, d] = String(v).split('.'); return i.replace(/\B(?=(\d{3})+$)/g, '.') + (d ? `,${d}` : ''); };
  return { unita, nota: String(g.nota || '').replace(/\s+/g, ' ').trim(), voci: voci.map((v, i) => ({ ...v, forte: i === k, testo: `${scritto(v.valore)}${unita === '%' ? '%' : unita ? `\u00a0${unita}` : ''}` })) };
}
export const BARRA = { spenta: '#66666D', spessore: 22, partenza: 0.72 }; // spenta: 3:1 sul fondo. Nel video partono tutte dal 72%: le proporzioni restano vere
function graficoHtml(dato) {
  const g = graficoPulito(dato);
  if (!g) return '';
  const max = Math.max(...g.voci.map((v) => v.valore)), largo = NEWS.x1 - NEWS.x0;
  const righe = g.voci.map((v) => { const w = Math.max(3, (v.valore / max) * largo); return `<div class="riga-g${v.forte ? ' forte' : ''}"><span>${esc(v.etichetta)}</span><b>${esc(v.testo)}</b><svg width="${largo}" height="${BARRA.spessore}" viewBox="0 0 ${largo} ${BARRA.spessore}"><path class="sbarra" data-w="${w.toFixed(1)}" d="${barra(w)}" fill="${v.forte ? COLORI.accento : BARRA.spenta}"/></svg></div>`; }).join('');
  return `<div class="grafico" style="--passo:${g.voci.length > 4 ? 22 : 40}px">${righe}</div>${g.nota ? `<div class="nota">${esc(g.nota)}</div>` : ''}`;
}
/** Una barra lunga w: dritta sullo zero, arrotondata in punta. Gira uguale anche nella pagina animata. */
export function barra(w, h = 22) { const r = Math.min(4, w / 2); return `M0 0H${(w - r).toFixed(1)}Q${w.toFixed(1)} 0 ${w.toFixed(1)} ${r}V${h - r}Q${w.toFixed(1)} ${h} ${(w - r).toFixed(1)} ${h}H0Z`; }

/** Un numero regge una slide «dato» solo se è una quantità scritta all'italiana e il titolo o l'etichetta dice che cosa conta. */
export function datoForte(slide) {
  const n = String(slide?.numero || '').trim();
  if (!n || !numeroDaContare(n) || /^\p{L}/u.test(n) || /\d\.\d{1,2}(?!\d)/.test(n)) return false; // niente date, niente «N64», niente «5.5x»
  const soggetto = `${senzaNumero(slide.titolo, n)} ${slide.etichetta || ''}`.split(/\s+/).filter((w) => /\p{L}{3,}/u.test(w));
  return soggetto.length >= 2 && String(slide.testo || '').trim().length > 0;
}

// voce «Titolo · nota» → due livelli; senza nota resta solo il titolo
export function elencoHtml(voci) {
  const righe = (voci || []).map((v) => String(v ?? '').replace(/\*+/g, '').trim()).filter(Boolean).map((v) => {
    const m = /^(.+?)\s+(?:·|—|–|-)\s+(.+)$/.exec(v) || /^(.{2,40}?):\s+(.+)$/.exec(v);
    return `<li class="voce"><b>${esc(m ? m[1] : v)}</b>${m ? `<span>${esc(m[2])}</span>` : ''}</li>`;
  });
  return righe.length ? `<ul class="lista">${righe.join('')}</ul>` : '';
}

// due capoversi: il taglio cade alla fine della frase più vicina a metà testo
export function capoversi(testo) {
  const frasi = String(testo || '').split(/(?<=[.!?…])\s+/).filter(Boolean);
  if (frasi.length < 2) return frasi;
  const conta = (a) => a.join(' ').split(/\s+/).length, tot = conta(frasi);
  let k = 1;
  for (let j = 1; j < frasi.length; j++) if (Math.abs(conta(frasi.slice(0, j)) - tot / 2) < Math.abs(conta(frasi.slice(0, k)) - tot / 2)) k = j;
  return [frasi.slice(0, k).join(' '), frasi.slice(k).join(' ')];
}

let cssCache = null;
let cssFontDir = null;
export function cssNews() {
  if (cssCache && cssFontDir === (process.env.EDITORIALE_FONT_DIR || '')) return cssCache;
  cssFontDir = process.env.EDITORIALE_FONT_DIR || '';
  const c = COLORI, G = NEWS;
  cssCache = `${cssBase(G)}
.crediti{position:absolute;z-index:10;left:${G.x0}px;width:${G.x1 - G.x0}px;top:1272px;font-size:20px;line-height:28px;color:${c.secondario};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.contenuto.scena{top:${G.scena.testoY0}px}
.fianco{position:absolute;z-index:5;left:${G.x0}px;bottom:${G.h - G.scena.fotoY1}px;font-size:28px;line-height:36px;font-weight:600;color:${c.secondario}}
.s-copertina .titolo{line-height:.9}
/* copertina: foto o scena sopra, blocco piatto col solo titolo sotto */
.sfuma{position:absolute;left:0;right:0;height:222px;z-index:2;background:linear-gradient(180deg,transparent,${c.fondo})}
.cop-blocco{position:absolute;left:0;right:0;top:${G.copertina.fotoY1}px;bottom:-40px;z-index:4;background:${c.fondo}}
.contenuto.cop{top:${G.copertina.testoY0}px;height:${G.copertina.testoY1 - G.copertina.testoY0}px;justify-content:center}
/* copertina coi dati: barre vere da zero, una sola in Tiffany; nomi e valori nei colori del testo */
.s-copertinaDati .titolo{line-height:.94}
.grafico{flex:1;display:flex;flex-direction:column;justify-content:center;gap:var(--passo,30px);margin-top:44px}
.riga-g{display:grid;grid-template-columns:1fr auto;align-items:end;column-gap:24px;row-gap:12px}
.riga-g span{font-size:34px;line-height:42px;color:${c.corpo}}
.riga-g b{font-family:${FONT.titolo};font-weight:800;font-size:64px;line-height:52px;color:${c.testo};font-variant-numeric:lining-nums tabular-nums;white-space:nowrap}
.riga-g.forte span{font-weight:700;color:${c.testo}}
.riga-g svg{grid-column:1/-1;display:block;overflow:visible}
.s-copertinaDati .nota{margin-top:32px;font-size:26px;line-height:36px;color:${c.secondario}}
/* pagina senza foto: titolo più grande; il corpo dipende da quanto è lungo il testo (corpoAmpio) */
.ampia .testo{font-size:var(--corpo,var(--ampio,42px));line-height:1.42}
.ampia .blocco,.ampia .blocco.nota{font-size:42px;line-height:58px}
.contenuto.pieno.aperta{justify-content:space-between}
/* pagine tipografiche: un blocco solo, al centro ottico (un po' sopra la metà). Mai un buco tra titolo e testo, mai tutto il vuoto sotto */
.contenuto.pieno.ottica::before{content:'';flex:2 0 0}
.contenuto.pieno.ottica::after{content:'';flex:3 0 0}
.ottica .titolo + .testo{margin-top:44px}
.s-dato .numero + .titolo{margin-top:28px}
.s-dato .numero.scende + .titolo{margin-top:72px}
.barra{height:14px;background:${c.superficie};margin:28px 0 12px}
.barra i{display:block;height:100%;width:calc(var(--p)*100%);background:${c.accento};transform-origin:left center}
.s-dato .nota{font-size:28px;line-height:38px;color:${c.secondario};margin-bottom:28px}
.lista{list-style:none;flex:1;display:flex;flex-direction:column;margin-top:44px}
.voce{flex:1;max-height:280px;display:flex;flex-direction:column;justify-content:center;gap:6px;border-top:2px solid ${c.superficie}}
.voce b{font-size:44px;line-height:52px;font-weight:700;letter-spacing:-.01em;color:${c.testo}}
.voce span{font-size:32px;line-height:42px;color:${c.corpo}}
.s-chiusura .blocco{margin-top:44px;font-size:36px;line-height:50px;font-weight:600;color:${c.testo}}
.fonte{margin-top:36px;font-size:26px;line-height:36px;color:${c.secondario}}`;
  return cssCache;
}

const PIENA = { x: 0, y: 0, w: NEWS.w, h: NEWS.h };
const BOX_COPERTINA = { x: 0, y: 0, w: NEWS.w, h: NEWS.copertina.fotoY1 };
const BOX_SCENA = { x: 0, y: NEWS.scena.fotoY0, w: NEWS.w, h: NEWS.scena.fotoY1 - NEWS.scena.fotoY0 };
// Un ritratto verticale a tutta larghezza taglierebbe il volto: allora la foto si stringe, a filo del bordo destro, finché il volto ci sta intero
// (24/12: sette ritratti buoni persi in un giro solo). In copertina 740 lascia il marchio sul fondo piatto, non a cavallo della foto.
const LARGHE = { copertina: [NEWS.w, 740], scena: [NEWS.w, 740, 620] };
const accosta = (b, w) => (w >= b.w ? b : { ...b, x: b.x + b.w - w, w });
/** Il riquadro della foto per il layout (null = layout senza foto). `larga` e `alta` = misure scelte da taglioFoto. */
export const boxFoto = (layout, larga = NEWS.w, alta = NEWS.h) => (layout === 'chiusura' && alta < NEWS.h ? { ...PIENA, h: alta } : layout === 'copertina' ? accosta(BOX_COPERTINA, larga) : layout === 'scena' ? accosta(BOX_SCENA, larga) : ['dato', 'chiusura'].includes(layout) ? PIENA : null);
/** Il riquadro più stretto ammesso: è il confine da spiegare quando una foto non passa nemmeno lì. */
export const boxStretto = (layout) => boxFoto(layout, LARGHE[layout]?.at(-1));
/** Il taglio nella larghezza maggiore che regge: { taglio, riquadri, fotoLarga } o null. */
export function taglioFoto(layout, analisi, ostacoli = [], opz = {}) {
  // ultima pagina: a tutta altezza una foto orizzontale perde fino a metà larghezza. Prima si prova intera, in alto, che sfuma nel fondo (Denis, 28/12)
  const alta = layout === 'chiusura' && analisi?.w ? Math.floor((NEWS.w * analisi.h) / analisi.w) : NEWS.h;
  if (alta < NEWS.h) {
    const t = taglioInPagina(analisi, boxFoto(layout, NEWS.w, alta), ostacoli, { ...opz, zoomMax: 1 });
    if (t) return { ...t, fotoLarga: NEWS.w, fotoAlta: alta };
  }
  for (const larga of LARGHE[layout] || [NEWS.w]) {
    const t = taglioInPagina(analisi, boxFoto(layout, larga), ostacoli, opz);
    if (t) return { ...t, fotoLarga: larga, fotoAlta: undefined };
  }
  return null;
}
const SOTTO_HEADER = [{ x: NEWS.x0, y: NEWS.testa, w: 226, h: 32 }, { x: NEWS.x1 - 76, y: NEWS.testa, w: 76, h: 32 }];
/** I capelli già tagliati nella foto originale si accettano dove la foto finisce comunque in alto (Denis, 24/12). */
const giaTagliata = (layout) => ['copertina', 'scena'].includes(layout);

/** Il taglio probabile prima del render, per scegliere le foto: l'altezza del testo si stima dalle lettere (quello vero si calcola a pagina misurata). */
export function taglioStimato(slide, analisi) {
  const layout = layoutNews(slide, true), box = boxFoto(layout);
  if (!box || !analisi) return null;
  if (layout === 'scena') return taglioFoto(layout, analisi, [], { giaTagliata: true })?.taglio || null;
  if (layout === 'copertina') return taglioFoto(layout, analisi, SOTTO_HEADER, { testa: 110, giaTagliata: true })?.taglio || null;
  const cima = cimaTesto(slide, layout);
  return taglioFoto(layout, analisi, [...SOTTO_HEADER, { x: 0, y: cima, w: NEWS.w, h: NEWS.y1 - cima }], { cima, testa: 110 })?.taglio || null;
}
/** Dove comincia, più o meno, il testo di una pagina con la foto a tutto sfondo (dato, chiusura). */
function cimaTesto(slide, layout) {
  const righe = (t, perRiga) => Math.ceil(String(t || '').replace(/\*+/g, '').length / perRiga);
  const testo = righe(slide.testo, 48) * 53;
  return NEWS.y1 - (layout === 'dato' ? 290 + Math.min(3, righe(slide.titolo, 24)) * 90 + testo + 90 + (slide.kicker ? 56 : 0)
      : Math.min(3, righe(slide.titolo, 24)) * 90 + testo + (slide.domanda ? righe(slide.domanda, 42) * 50 + 110 : 0) + 100);
}
/** Una scritta grande della foto (cartello, insegna, sconto) che finirebbe sotto il testo della pagina: il motivo, o ''. Le scritte minuscole non contano. */
export function scritteSottoTesto(slide, analisi, taglio) {
  const layout = layoutNews(slide, true);
  if (!['dato', 'chiusura'].includes(layout) || !taglio) return '';
  const cima = cimaTesto(slide, layout), H = analisi?.w ? (NEWS.w * analisi.h * taglio.h) / (analisi.w * taglio.w) : NEWS.h; // la foto dell'ultima pagina può essere più bassa della pagina
  const r = (analisi?.righe || []).map(([x, y, w, h]) => ({ x: ((x - taglio.x) / taglio.w) * NEWS.w, y: ((y - taglio.y) / taglio.h) * H, w: (w / taglio.w) * NEWS.w, h: (h / taglio.h) * H }))
    .find((b) => b.h >= 24 && b.w >= 100 && b.y + b.h > cima && b.y < NEWS.h && b.x + b.w > 0 && b.x < NEWS.w);
  return r ? `scritta della foto sotto il testo (alta ${Math.round(r.h)} px, a y ${Math.round(r.y)})` : '';
}

/** Ultima pagina, foto orizzontale intera in alto: finisce prima del testo, quindi una scritta nella foto (un'insegna) non ci va sotto. */
export function fotoSopraTesto(slide, analisi, taglio) {
  if (layoutNews(slide, true) !== 'chiusura' || !analisi?.w || !taglio || taglio.w < 0.999) return false;
  return (NEWS.w * analisi.h * taglio.h) / analisi.w <= cimaTesto(slide, 'chiusura');
}

/** Il corpo delle pagine senza foto: 50 px solo per una frase breve, poi scende con la lunghezza fino a 38 px (paragrafo pieno, ~40 parole). */
export const corpoAmpio = (testo) => Math.round(Math.min(50, Math.max(38, 50 - (String(testo || '').replace(/\*+/g, '').trim().length - 70) * 0.08)));

/** Una frase sola: il titolo può crescere e riempire la pagina. */
const breve = (testo) => String(testo || '').replace(/\*+/g, '').trim().length <= 90;

function corpo(slide, layout, fondo = null) {
  const T = NEWS.titolo;
  const titolo = (max, righe, testo = slide.titolo) => `<h1 class="titolo" ${adatta(max, T.min, righe)}>${titoloOro(testo, slide.evidenzia)}</h1>`;
  const kicker = slide.kicker ? `<div class="kicker">${esc(slide.kicker)}</div>` : '';
  const par = (t = slide.testo) => (t ? `<p class="testo">${enfasiHtml(t, slide.titolo)}</p>` : '');
  const box = boxFoto(layout, slide.fotoLarga, slide.fotoAlta);
  const foto = box && slide.immagine ? fotoHtml(slide.immagine, box, { taglio: slide.taglio, riquadri: slide.riquadri }) : '';
  const scrim = foto && layout !== 'scena' ? `<div class="scrim-alto"></div>${layout === 'copertina' ? '' : '<div class="scrim-testo"></div>'}${box.h < NEWS.h && layout === 'chiusura' ? `<div class="sfuma" style="top:${box.h - 220}px"></div>` : ''}` : '';
  const base = (classe, dentro, attr = '') => `${foto || sfondoHtml(fondo)}${scrim}<div class="contenuto ${classe}"${/ampia/.test(classe) ? ` style="--ampio:${corpoAmpio(slide.testo)}px"` : ''}${attr}>${dentro}</div>`;
  switch (layout) {
    case 'copertina':
      // solo il titolo: niente kicker, paragrafo o fonte (Denis, 24/12)
      return `${base('cop', titolo(T.copertina, T.righeCopertina), ` data-alto="${NEWS.copertina.testoY1 - NEWS.copertina.testoY0}"`)}<div class="cop-blocco"></div>`;
    case 'copertinaDati':
      return base('pieno', `<h1 class="titolo" ${adatta(T.dati, T.datiMin, T.righeDati)}>${titoloOro(slide.titolo, slide.evidenzia)}</h1>${graficoHtml(slide.grafico)}`);
    case 'scena':
      // foto stretta: l'occhiello sta accanto, allineato al piede della foto
      return `${base('scena', `${titolo(T.interno, 2)}${par()}`, ` data-alto="${NEWS.y1 - NEWS.scena.testoY0}"`)}${foto && box.x >= 300 && slide.kicker ? `<div class="fianco" style="width:${box.x - NEWS.x0 - 32}px">${esc(slide.kicker)}</div>` : ''}`;
    case 'testo':
      // il disegno sta dove starebbe la foto, il testo sotto: stessa griglia della «scena»
      if (slide.illustra) return base('scena', `${titolo(T.interno, 2)}${par()}`, ` data-alto="${NEWS.y1 - NEWS.scena.testoY0}"`);
      // sempre al centro ottico: l'impaginazione in basso lasciava un buco in alto, come una foto mancante (Denis, 24/12)
      return base('pieno ottica ampia', `${kicker}${titolo(breve(slide.testo) ? T.testoBreve : T.testo, T.righeTesto)}${capoversi(slide.testo).map(par).join('')}`);
    case 'dato': {
      const g = grafica(slide), t = senzaNumero(slide.titolo, slide.numero);
      const barra = g.tipo === 'percento' ? `<div class="barra"><i class="riempi" data-p="${g.p.toFixed(4)}" style="--p:${g.p.toFixed(4)}"></i></div><div class="nota">${esc(slide.etichetta)}</div>` : '';
      const numero = `<div class="numero${/[gjpqy]/.test(slide.numero) ? ' scende' : ''}" ${adatta(foto ? NEWS.numero.max : NEWS.numero.maxTipo, NEWS.numero.min, 1)}>${esc(slide.numero)}</div>`;
      return foto ? base('basso', `${kicker}${numero}${barra}${titolo(T.interno, T.righe, t)}${par()}`)
        : base('pieno ottica ampia', `${kicker}${numero}${barra}${titolo(breve(slide.testo) ? 120 : T.interno, T.righe, t)}${par()}`);
    }
    case 'elenco':
      return base('pieno', `${kicker}${titolo(T.interno, 2)}${elencoHtml(slide.elenco)}`);
    case 'chiusura': {
      const domanda = slide.domanda ? `<div class="blocco nota">${esc(String(slide.domanda).replace(/\*+/g, ''))}</div>` : '';
      const fonte = slide.fonte ? `<div class="fonte nota">Fonte: ${esc(String(slide.fonte).replace(/^fonte:\s*/i, ''))}</div>` : '';
      return foto ? base('basso', `${titolo(T.interno, T.righe)}${par()}${domanda}${fonte}`)
        : base('pieno aperta ampia', `<div>${titolo(T.testo, T.righeTesto)}${par()}</div><div>${domanda}${fonte}</div>`);
    }
    default:
      throw new Error(`layout sconosciuto: ${slide.layout} (${LAYOUT_NEWS.join(', ')})`);
  }
}

// i = indice della pagina (da 0), n = pagine totali
// slides = tutto il carosello: serve a capire di che marchio parla la pagina
export function htmlSlide(slide, i, n, slides = [slide]) {
  const s = comeDataUri(slide.immagine) ? slide : { ...slide, immagine: '' };
  const layout = layoutNews(s);
  const crediti = s.credito && s.immagine && boxFoto(layout) ? `<div class="crediti">Foto: ${esc(s.credito)}</div>` : '';
  return documento(NEWS, cssNews(), { classe: `s-${layout}${s.immagine && layout !== 'scena' && boxFoto(layout) ? ' su-foto' : ''}`, html: `${testataHtml(i, n)}${corpo(s, layout, sfondoDi(s, i, slides, Boolean(s.immagine && boxFoto(layout))))}${crediti}` });
}

/** Toglie la foto da una slide: il layout diventa da solo quello tipografico. */
export function togliFoto(slide) {
  for (const k of ['immagine', 'credito', 'fotoFile', 'fotoFonte', 'fotoLarga', 'fotoAlta', 'taglio', 'riquadri', 'analisi']) delete slide[k];
  if (slide.layout === 'scena') slide.layout = 'testo';
  return slide;
}

/**
 * Il controllo finale di TUTTE le foto del deck, da qualunque parte arrivino (ricerca, articolo, foto di Denis, scaletta fatta a mano):
 * misure, doppioni quasi uguali (vince la prima), layout che la foto non mostra. Quelle bocciate si tolgono; `scarti` riceve { pagina, motivo }.
 */
export async function verificaFoto(slides, { analizza = analizzaFoto, simili = coppieSimili, scarti = [] } = {}) {
  const via = (s, motivo) => { scarti.push({ pagina: slides.indexOf(s) + 1, motivo }); togliFoto(s); };
  for (const s of slides) if (s.immagine && !boxFoto(layoutNews(s))) togliFoto(s);
  let con = slides.filter((s) => s.immagine);
  const analisi = await analizza(con.map((s) => comeDataUri(s.immagine)));
  con.forEach((s, i) => { const m = motivoMisure(analisi[i]); if (m) via(s, m); else s.analisi = analisi[i]; });
  con = con.filter((s) => s.immagine);
  const coppie = await simili(con.map((s) => comeDataUri(s.immagine)));
  con.forEach((s, j) => { if (coppie ? coppie.some(([a, b]) => b === j && con[a].immagine) : j > 0) via(s, coppie ? 'foto uguale o quasi a un\'altra' : 'confronto tra foto non riuscito'); });
  return scarti;
}

export function chromeDiSistema() {
  return [process.env.CHROME, ...CANDIDATI].find((p) => p && fs.existsSync(p)) || null;
}

async function chromium() {
  for (const nome of ['playwright-core', 'playwright']) {
    try { return (await import(nome)).chromium; } catch {}
  }
  const req = createRequire(import.meta.url);
  for (const dir of ['/opt/node-tools/node_modules/playwright', '/opt/node-tools/node_modules/playwright-core']) {
    try { return req(dir).chromium; } catch {}
  }
  throw new Error('Playwright non trovato (npm i --no-save playwright-core)');
}

// apre il browser: prima quello di Playwright, poi Chrome di sistema
export async function apriBrowser({ args = [] } = {}) {
  const cr = await chromium();
  try { return await cr.launch({ args }); } catch (e) {
    const exe = chromeDiSistema();
    if (!exe) throw e;
    return cr.launch({ executablePath: exe, args: ['--no-sandbox', ...args] });
  }
}

// scrive dir/01.png … e dir/jpg/01.jpg …; restituisce i nomi dei PNG
// compatta(slide, problemi) → slide col testo accorciato (o null): lo dà genera.mjs. `scarti` riceve le foto tolte e perché.
export async function renderizza(scaletta, dir, { log = null, compatta = null, analizza, simili, scarti = [], browser: dato = null } = {}) {
  fs.mkdirSync(path.join(dir, 'jpg'), { recursive: true });
  const slides = scaletta.slide, n = slides.length;
  const qa = nuovoQa('news', dir), tema = scaletta.tema || '';
  qa.blocca(slides.flatMap((s, i) => qaTesti(campiNews(s, i), tema)));
  if (n && scaletta.fonte && layoutNews(slides[n - 1]) === 'chiusura') slides[n - 1].fonte ||= scaletta.fonte;
  distribuisciAccento(slides);
  await verificaFoto(slides, { ...(analizza ? { analizza } : {}), ...(simili ? { simili } : {}), scarti });
  for (const s of scarti) log?.(`foto pagina ${s.pagina} tolta: ${s.motivo}`);
  const browser = dato || await apriBrowser(); // il PC di Denis passa il suo Chrome con la scheda video
  const fatti = [];
  try {
    const pagina = await browser.newPage({ viewport: { width: NEWS.w, height: NEWS.h }, deviceScaleFactor: 1 });
    // stesso trattamento su tutto il deck e recupero delle scure (slide.immagine viene riscritta: vale anche per le animazioni)
    const trattate = await preparaFoto(scaletta, pagina);
    if (log && trattate.foto) log(`foto: ${trattate.foto}${trattate.grigio ? ', colori misti o che stonano → tutte in bianco e nero' : ''}${trattate.recuperate.length ? `, recuperate le scure: pagine ${trattate.recuperate.map((k) => k + 1).join(', ')}` : ''}`);
    for (let i = 0; i < n; i++) {
      const apri = () => carica(pagina, htmlSlide(slides[i], i, n, slides));
      const senzaFoto = (motivo) => { scarti.push({ pagina: i + 1, motivo }); log?.(`foto pagina ${i + 1} tolta: ${motivo}`); togliFoto(slides[i]); };
      let r;
      // guardia: la pagina si esporta solo pulita. Se il testo sfora, fino a due volte lo accorcia `compatta` (solo questa pagina)
      for (let tentativo = 0; ; tentativo++) {
        r = await apri();
        if (slides[i].immagine) {
          // il taglio si calcola con i testi già misurati: volti interi, mai sotto titolo, numero o header
          const t = taglioFoto(layoutNews(slides[i]), slides[i].analisi, r.misure.ostacoli, { tieni: slides[i].tieni || [], cima: r.misure.cima, testa: 110, giaTagliata: giaTagliata(layoutNews(slides[i])) });
          const verso = t && versoSbagliato(slides[i].analisi, t.taglio);
          if (t && !verso) Object.assign(slides[i], t); else senzaFoto(verso || 'la foto non regge questo taglio (volti tagliati, coperti o foto sgranata)');
          r = await apri();
          if (slides[i].immagine && r.problemi.some((p) => /volto/.test(p))) { senzaFoto('volto tagliato o coperto dal testo'); r = await apri(); }
        }
        // un numero che sotto i 160 px non entra non è da slide «dato»: diventa una pagina di testo
        if (layoutNews(slides[i]) === 'dato' && r.problemi.some((p) => p.startsWith('.numero'))) {
          const { numero, etichetta, ...resto } = slides[i];
          slides[i] = togliFoto({ ...resto, layout: 'testo', titolo: `${numero} ${senzaNumero(resto.titolo, numero)}` });
          log?.(`pagina ${due(i + 1)}: numero troppo lungo per «dato», diventa testo`);
          r = await apri();
        }
        if (!r.problemi.length || tentativo >= 2 || !compatta) break;
        let nuova = null;
        try { nuova = await compatta(slides[i], r.problemi); } catch (e) { log?.(`pagina ${due(i + 1)}: compattazione non riuscita (${perLog(e)})`); }
        if (!nuova) break;
        if (qaTesti(campiNews(nuova, i), tema).length) { log?.(`pagina ${due(i + 1)}: testo accorciato male (lingua), resta quello di prima`); break; }
        slides[i] = nuova;
        log?.(`pagina ${due(i + 1)}: ${r.problemi.join('; ')} → testo accorciato ${tentativo + 1}/2`);
      }
      const debole = async (opz) => (await misuraContrasto(pagina, opz)).filter((c) => c.contrasto < c.minimo).map((c) => ({ controllo: 'contrasto', dove: `pagina ${due(i + 1)}`, errore: `${c.dove}: contrasto ${c.contrasto}, minimo ${c.minimo}` }));
      if (!r.problemi.length && slides[i].immagine) { // la foto non deve costare leggibilità a titolo, header o crediti
        const prima = await debole({ punta: 0.95 });
        if (prima.length) { qa.corretto(prima.map((x) => ({ ...x, rimedio: 'foto tolta' }))); senzaFoto(`scritte poco leggibili sulla foto (${prima[0].errore})`); r = await apri(); }
        // e deve vedersi: se il soggetto sta tutto sotto il testo resta una fascia sfocata (28/12, la sede di Nvidia coperta dalla cifra)
        else if (['dato', 'chiusura'].includes(layoutNews(slides[i])) && await dettaglioVisibile(pagina, r.misure.cima) < DETTAGLIO_MINIMO) { senzaFoto('la foto non si capisce: il soggetto finisce tutto sotto il testo'); r = await apri(); }
      }
      qa.blocca(qaPagina(r.problemi, due(i + 1)));
      if (!slides[i].immagine) { // logo e linee non devono mai costare leggibilità: se il contrasto scende il fondo torna pulito
        const prima = await debole();
        if (prima.length) {
          slides[i].senzaSfondo = true;
          await apri();
          qa.blocca(await debole());
          qa.corretto(prima.map((x) => ({ ...x, rimedio: 'logo e linee tolti' })));
          log?.(`pagina ${due(i + 1)}: logo e linee tolti, contrasto basso`);
        }
      }
      const nome = `${due(i + 1)}.png`;
      await pagina.screenshot({ path: path.join(dir, nome), type: 'png' });
      await pagina.screenshot({ path: path.join(dir, 'jpg', `${due(i + 1)}.jpg`), type: 'jpeg', quality: 92 });
      fatti.push(nome);
    }
    // nessuna foto dentro: una pagina di testo prende un disegno. Se la pagina non regge resta com'era, già esportata
    const idea = disegnoInterno(slides);
    if (idea) {
      const { pagina: k, disegno } = idea, nome = due(k + 1);
      slides[k].illustra = disegno;
      const { problemi } = await carica(pagina, htmlSlide(slides[k], k, n, slides));
      if (problemi.length || (await misuraContrasto(pagina)).some((c) => c.contrasto < c.minimo)) { delete slides[k].illustra; log?.(`pagina ${nome}: disegno non messo, il testo non ci sta`); }
      else {
        await pagina.screenshot({ path: path.join(dir, `${nome}.png`), type: 'png' });
        await pagina.screenshot({ path: path.join(dir, 'jpg', `${nome}.jpg`), type: 'jpeg', quality: 92 });
        log?.(`pagina ${nome}: nessuna foto nel carosello, messo un disegno (${disegno.su ? 'quota' : 'oggetto'})`);
      }
    }
  } finally {
    if (!dato) await browser.close();
  }
  qa.corretto(scarti.map((x) => ({ controllo: controlloFoto(x.motivo), dove: `pagina ${x.pagina}`, errore: x.motivo, rimedio: 'foto tolta, pagina tipografica' })));
  qa.fine();
  return fatti;
}

// prova a mano: node --experimental-strip-types editoriale/render.mjs scaletta.json cartella
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [file, dir = 'work/editoriale'] = process.argv.slice(2);
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  renderizza(Array.isArray(j) ? { slide: j } : j, dir, { log: (m) => console.log('[editoriale]', m) }).then((f) => console.log(`[editoriale] ${f.length} pagine`)).catch((e) => { console.error(e); process.exit(1); });
}
