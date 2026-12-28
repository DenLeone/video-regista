// 📄 Editoriale: i pezzi comuni alle pagine News (render.mjs) e Shop (shop-pagine.mjs): font, base CSS, foto col suo taglio,
// adattamento dei testi e guardia prima dell'export. I valori stanno in design.ts.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLORI, FONT, GRANA as OPACITA_GRANA, MARCHIO, SCRIM } from './design.ts';
import { calcolaTaglio, riquadriInPagina, stileTaglio } from './immagini.mjs';

const QUI = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(QUI, '..');
export const due = (n) => String(n).padStart(2, '0');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.otf': 'font/otf', '.ttf': 'font/ttf' };
const FORMATO = { '.woff2': 'woff2', '.otf': 'opentype', '.ttf': 'truetype' };
export function comeDataUri(src) {
  if (!src) return '';
  if (/^data:/.test(src)) return src;
  const file = path.isAbsolute(src) ? src : path.join(ROOT, src);
  if (!fs.existsSync(file)) return '';
  return `data:${MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'};base64,${fs.readFileSync(file).toString('base64')}`;
}

// le @font-face (repo + logo dal Drive), come data: URI
export function fontFace() {
  const dir = process.env.EDITORIALE_FONT_DIR || '';
  const drive = dir ? FONT.drive.map((f) => ({ ...f, file: path.join(dir, f.file) })).filter((f) => fs.existsSync(f.file)) : [];
  return [...FONT.file, ...drive].map((f) => `@font-face{font-family:'${f.famiglia}';src:url(${comeDataUri(f.file)}) format('${FORMATO[path.extname(f.file).toLowerCase()] || 'woff2'}');font-weight:${f.peso};font-style:${f.stile};font-display:block}`).join('\n');
}

// grana: rumore SVG molto leggero, sotto i testi
export const GRANA = `<svg class="grana" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#g)"/></svg>`;

const rgba = (a) => `rgba(20,20,22,${a})`;
// CSS di base di una griglia (NEWS o SHOP). Livelli: foto 1, sfumature 2, grana 3, testi 10, header 20
export function cssBase(G) {
  const c = COLORI;
  return `${fontFace()}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${G.w}px;height:${G.h}px;overflow:hidden;background:${c.fondo}}
.slide{position:relative;width:${G.w}px;height:${G.h}px;overflow:hidden;background:${c.fondo};color:${c.testo};font-family:${FONT.corpo};-webkit-font-smoothing:antialiased}
.foto{position:absolute;overflow:hidden;z-index:1;background:${c.superficie}}
.foto img{position:absolute;display:block;max-width:none}
.foto img.centro{inset:0;width:100%;height:100%;object-fit:cover}
.scrim-alto{position:absolute;left:0;right:0;top:0;height:${G.scrimAlto}px;z-index:2;background:var(--testa,linear-gradient(180deg,${rgba(SCRIM.alto)},${rgba(0)}))}
.scrim-testo{position:absolute;left:0;right:0;bottom:0;top:var(--scrim,45%);z-index:2;background:linear-gradient(180deg,${rgba(0)} 0,${rgba(SCRIM.testo)} 170px,${rgba(SCRIM.fondo)} 100%)}
.grana{position:absolute;inset:0;z-index:3;pointer-events:none;opacity:${OPACITA_GRANA};mix-blend-mode:overlay}
.logo,.contatore{position:absolute;top:${G.testa}px;z-index:20;line-height:32px;white-space:nowrap}
.logo{left:${G.x0}px;font-family:${FONT.logo};font-weight:900;font-size:24px;letter-spacing:.02em}
.contatore{right:${G.w - G.x1}px;font-size:24px;font-weight:500;color:${c.secondario};font-variant-numeric:tabular-nums}
.contatore b{font-weight:600;color:${c.accento}}
.contenuto{position:absolute;z-index:10;left:${G.x0}px;width:${G.x1 - G.x0}px;max-height:${G.y1 - G.y0}px;display:flex;flex-direction:column}
.contenuto.alto{top:${G.y0}px}
.contenuto.basso{bottom:${G.h - G.y1}px}
.contenuto.pieno{top:${G.y0}px;height:${G.y1 - G.y0}px}
.titolo{font-family:${FONT.titolo};font-weight:800;text-transform:uppercase;line-height:.94;letter-spacing:-.005em;overflow-wrap:normal;word-break:keep-all;hyphens:none;text-wrap:balance}
.titolo .oro{color:${c.accento};white-space:nowrap}
.kicker{font-weight:600;font-size:28px;line-height:36px;color:${c.secondario};margin-bottom:20px}
.testo{font-size:var(--corpo,${G.corpo.px}px);line-height:1.46;font-weight:400;color:${c.corpo};text-wrap:pretty}
.testo strong{font-weight:700;color:${c.testo};white-space:nowrap}
.titolo + .testo{margin-top:32px}
.testo + .testo{margin-top:24px}
.numero{font-family:${FONT.titolo};font-weight:800;color:${c.accento};line-height:.86;white-space:nowrap;letter-spacing:-.01em;font-variant-numeric:lining-nums}
.su-foto .contatore{color:${c.testo}}
.su-foto .kicker{color:${c.corpo}}
.blocco{background:${c.superficie};padding:32px 36px;border-radius:4px}`;
}

export const testataHtml = (i, n) => `<div class="logo">${esc(MARCHIO)}</div><div class="contatore"><b>${due(i + 1)}</b>/${due(n)}</div>`; // la pagina in Tiffany: il segno fisso del marchio

// la foto nel suo riquadro della pagina; `taglio` da calcolaTaglio (senza, centrata: solo anteprime e prove)
export function fotoHtml(src, box, { taglio = null, riquadri = [], colore = '' } = {}) {
  const uri = comeDataUri(src);
  if (!uri) return '';
  const fondo = colore ? `;background:${colore}` : '';
  return `<div class="foto" style="left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px${fondo}" data-riquadri="${esc(JSON.stringify(riquadri))}"><img ${taglio ? `style="${stileTaglio(taglio)}"` : 'class="centro"'} src="${uri}" alt=""></div>`;
}

// un titolo o un numero che si misura prima e si rimpicciolisce finché entra: massimo, minimo e righe consentite
export const adatta = (max, min, righe) => `data-max="${max}" data-min="${min}" data-righe="${righe}" style="font-size:${max}px"`;

// JavaScript della pagina: adatta i testi, mette la sfumatura dove comincia il testo, controlla tutto → __problemi, __misure, __pronto
export const adattaJs = (G) => `<script>
(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })));
  const G = ${JSON.stringify({ x0: G.x0, x1: G.x1, y0: G.y0, y1: G.y1, h: G.h, corpo: G.corpo, testa: G.testa, scrimAlto: G.scrimAlto })}, SCRIM_ALTO = ${SCRIM.alto};
  const tutti = (q) => [...document.querySelectorAll(q)];
  // le parole che stanno su più righe (spezzate a metà)
  const spezzate = (el) => {
    const out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let nodo; (nodo = w.nextNode());) for (const m of nodo.data.matchAll(/\\S+/g)) {
      const r = document.createRange(); r.setStart(nodo, m.index); r.setEnd(nodo, m.index + m[0].length);
      const q = [...r.getClientRects()].filter((x) => x.width > 0);
      if (q.some((x) => Math.abs(x.top - q[0].top) > x.height * 0.5)) out.push(m[0]);
    }
    return out;
  };
  const largo = (el) => el.scrollWidth > el.clientWidth + 1;
  const riquadro = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
  const righe = (el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
  const c = document.createElement('canvas').getContext('2d');
  // 1. misura preventiva in larghezza: la parola più lunga (o tutto il numero) deve entrare nella colonna; poi le righe
  const misura = (el, max) => {
    const s = getComputedStyle(el), maiuscolo = s.textTransform === 'uppercase';
    c.font = s.fontWeight + ' 100px ' + s.fontFamily;
    const t = maiuscolo ? el.textContent.toUpperCase() : el.textContent;
    const pezzi = s.whiteSpace === 'nowrap' ? [t.trim()] : t.split(/[ \\n]+/) /* lo spazio fisso tiene unito: conta come una parola */;
    const maxLargo = Math.max(1, ...pezzi.map((p) => c.measureText(p).width));
    return Math.min(max, Math.floor(el.clientWidth / maxLargo * 100));
  };
  const box = document.querySelector('.contenuto');
  const problemi = [];
  const adattabili = tutti('[data-max]');
  for (const el of adattabili) {
    const max = +el.dataset.max, min = +el.dataset.min, R = +el.dataset.righe;
    let f = misura(el, max); el.style.fontSize = f + 'px';
    while (f > min && (righe(el) > R || largo(el) || spezzate(el).length)) { f -= 2; el.style.fontSize = f + 'px'; }
    if (f < min || righe(el) > R) problemi.push('.' + el.classList[0] + ' troppo lungo (' + righe(el) + ' righe a ' + f + ' px)');
  }
  // 2. se il blocco non entra in altezza: prima il corpo fino al minimo, poi i titoli
  const alto = G.y1 - G.y0, limite = parseFloat(box.dataset.alto) || alto;
  // altezza vera dei blocchi (scrollHeight conta anche i glifi che sporgono dall'interlinea)
  const alta = () => { const r = [...box.children].map((el) => el.getBoundingClientRect()); return Math.max(...r.map((x) => x.bottom)) - Math.min(...r.map((x) => x.top)); };
  const trabocca = () => alta() > limite + 1;
  const corpo = document.querySelector('.testo');
  for (let p = corpo ? parseFloat(getComputedStyle(corpo).fontSize) : G.corpo.px; trabocca() && p > G.corpo.min; ) { p -= 1; document.documentElement.style.setProperty('--corpo', p + 'px'); }
  for (let giro = 0; trabocca() && giro < 60; giro++) {
    const el = adattabili.filter((e) => parseFloat(e.style.fontSize) > +e.dataset.min).sort((a, b) => parseFloat(b.style.fontSize) - parseFloat(a.style.fontSize))[0];
    if (!el) break;
    el.style.fontSize = parseFloat(el.style.fontSize) - 4 + 'px';
  }
  // 2 bis. nei titoli mai una riga con una sola parola corta («BASE»): si scende un po' di corpo finché risale, altrimenti resta com'era
  const orfana = (el) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), per = new Map();
    const alta = parseFloat(getComputedStyle(el).lineHeight);
    for (let nodo; (nodo = w.nextNode());) for (const m of nodo.data.matchAll(/\\S+/g)) {
      const r = document.createRange(); r.setStart(nodo, m.index); r.setEnd(nodo, m.index + m[0].length);
      const k = Math.round((r.getBoundingClientRect().top - el.getBoundingClientRect().top) / alta); per.set(k, [...(per.get(k) || []), m[0]]);
    }
    return per.size > 1 && [...per.values()].some((p) => p.length === 1 && p[0].replace(/[^\\p{L}\\p{N}]/gu, '').length <= 6);
  };
  for (const el of adattabili) {
    if (!el.classList.contains('titolo') || !orfana(el)) continue;
    const f0 = parseFloat(el.style.fontSize), minimo = Math.max(+el.dataset.min, f0 * 0.7);
    let f = f0;
    while (f > minimo && orfana(el)) { f -= 2; el.style.fontSize = f + 'px'; }
    if (orfana(el)) el.style.fontSize = f0 + 'px';
  }
  if (trabocca()) problemi.push('testo troppo lungo: ' + Math.round(alta() - limite) + ' px oltre lo spazio');
  // 3. la sfumatura arriva piena dove comincia il testo
  const testi = tutti('.contenuto .titolo, .contenuto .numero, .contenuto .kicker, .contenuto .testo, .contenuto .voce, .contenuto .riga-g > span, .contenuto .riga-g > b, .contenuto .riga-dato > *, .contenuto .nome, .contenuto .pill, .contenuto .nota, .frase, .crediti').filter((el) => el.textContent.trim());
  const cima = Math.min(G.h, ...testi.map((el) => riquadro(el).top));
  document.querySelector('.slide').style.setProperty('--scrim', Math.max(0, cima - 190) + 'px');
  // l'header si legge su qualsiasi foto: se dietro è chiara la sfumatura in alto resta più scura fin sotto l'header, poi svanisce
  const alto_ = document.querySelector('.scrim-alto'), im = document.querySelector('.foto img');
  if (alto_ && im) {
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    const q = document.createElement('canvas'), I = im.getBoundingClientRect(); q.width = 40; q.height = 8;
    const x = q.getContext('2d', { willReadFrequently: true });
    let serve = 0;
    for (const h of tutti('.logo, .contatore')) {
      const r = riquadro(h), sx = im.naturalWidth / I.width, sy = im.naturalHeight / I.height;
      x.drawImage(im, (r.left - I.left) * sx, (r.top - I.top) * sy, r.width * sx, r.height * sy, 0, 0, 40, 8);
      const d = x.getImageData(0, 0, 40, 8).data, punti = [];
      for (let k = 0; k < d.length; k += 4) punti.push([d[k], d[k + 1], d[k + 2]]);
      punti.sort((a, b) => lum(...b) - lum(...a));
      const chiaro = punti[Math.floor(punti.length * 0.05)];
      for (let a = 0; a <= 0.9; a += 0.02) if ((lum(129, 216, 208) + 0.05) / (lum(...chiaro.map((v, k) => v * (1 - a) + [20, 20, 22][k] * a)) + 0.05) >= 4.5) { serve = Math.max(serve, a); break; }
    }
    const fine = G.testa + 34, sfondo = (a) => 'rgba(20,20,22,' + a.toFixed(2) + ')';
    if (serve > SCRIM_ALTO * (1 - fine / G.scrimAlto)) {
      alto_.style.height = fine + 170 + 'px';
      alto_.style.setProperty('--testa', 'linear-gradient(180deg,' + sfondo(Math.max(SCRIM_ALTO, serve)) + ' 0,' + sfondo(serve) + ' ' + fine + 'px,' + sfondo(0) + ' 100%)');
    }
  }
  // 4. guardia
  const nome = (el) => { const c = el.classList[0], pari = c && c === 'voce' ? [...document.querySelectorAll('.' + c)] : []; return '.' + (c || el.tagName.toLowerCase()) + (pari.length ? ' n.' + (pari.indexOf(el) + 1) : ''); };
  for (const el of testi) {
    const r = riquadro(el), sp = spezzate(el);
    if (sp.length) problemi.push(sp.length + ' parole spezzate in ' + nome(el));
    if (largo(el)) problemi.push('testo più largo del blocco in ' + nome(el));
    if (el.classList.contains('crediti')) continue;
    const m = 2 + parseFloat(getComputedStyle(el).fontSize) * 0.18; // il riquadro del testo è più alto dell'interlinea stretta dei titoli
    const lati = [['sinistra', G.x0 - r.left], ['destra', r.right - G.x1], ['alto', G.y0 - r.top], ['basso', r.bottom - G.y1]].filter(([, d]) => d > m).map(([l, d]) => l + ' +' + Math.round(d) + 'px');
    if (lati.length) problemi.push('testo fuori area sicura in ' + nome(el) + ' (' + lati.join(', ') + ')');
  }
  const linee = (el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top / 8))).size; };
  for (const el of tutti('.logo, .contatore, .kicker, .pill, .numero, .frase')) if (linee(el) > 1) problemi.push(nome(el) + ' va a capo');
  for (const el of tutti('.oro, .testo strong')) if (new Set([...el.getClientRects()].map((r) => Math.round(r.top))).size > 1) problemi.push('enfasi spezzata su due righe');
  const rett = (r) => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
  const ostacoli = [...testi, ...tutti('.logo, .contatore')].map((el) => rett(riquadro(el))).filter((r) => r.w && r.h);
  for (const f of tutti('.foto')) {
    const F = f.getBoundingClientRect();
    for (const v of JSON.parse(f.dataset.riquadri || '[]')) {
      if (v.x < F.left - 1 || v.y < F.top - 1 || v.x + v.w > F.right + 1 || v.y + v.h > F.bottom + 1) problemi.push('volto o prodotto tagliato dal bordo');
      if (ostacoli.some((o) => v.x < o.x + o.w && v.x + v.w > o.x && v.y < o.y + o.h && v.y + v.h > o.y)) problemi.push('testo sopra un volto o il prodotto');
    }
  }
  window.__misure = { ostacoli, cima };
  window.__problemi = [...new Set(problemi)];
  window.__pronto = true;
})();
</script>`;

// «USB-C», «Wi-Fi», «USB-C/USB-A» non vanno a capo sul trattino o sulla barra (Shop del 24/12: giro fermato per questo). Solo nei testi, mai dentro i tag
export const parolaUnita = (html) => html.split(/(<[^>]*>)/).map((p, i) => (i % 2 ? p : p.replace(/(?<![\p{L}\d&;#])[\p{L}\d]+(?:[.,]\d+)*(?:[-/][\p{L}\d]+(?:[.,]\d+)*)+(?![\p{L}\d;])/gu, (t) => (t.length <= 18 ? `<nobr>${t}</nobr>` : t)))).join('');

export const documento = (G, css, slide) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><style>${css}</style></head><body><div class="slide ${slide.classe}">${parolaUnita(slide.html.replace(/(?<=\p{L})&#39;(?=[\p{L}\d«])/gu, '’')).replace(/(?<=\d) (?=(?:W|Wh|mAh|g|kg|cm|mm|m|ml|GB|TB|€|\$)(?![\p{L}\d]))/gu, '\u00a0')}${GRANA}</div>${adattaJs(G)}</body></html>`;

/** Il taglio di una foto con gli ostacoli veri della pagina (header e testi già misurati). null = la foto non regge. */
export function taglioInPagina(analisi, box, ostacoli = [], { tieni = [], cima = null, testa = 0, libera = 0, giaTagliata = false, zoomMax } = {}) {
  const locali = ostacoli.map((o) => ({ x: o.x - box.x - 8, y: o.y - box.y - 8, w: o.w + 16, h: o.h + 16 }));
  const y1 = cima === null ? box.h : Math.min(box.h, Math.max(1, cima - box.y));
  const taglio = calcolaTaglio(analisi, { larghezza: box.w, altezza: box.h, ostacoli: locali, tieni, libera, giaTagliata, zoomMax, zona: { y0: Math.min(testa, y1 * 0.3), y1 } });
  return taglio && { taglio, riquadri: riquadriInPagina(analisi, taglio, box, tieni, giaTagliata) };
}

/** Carica la pagina e restituisce { problemi, misure }. */
export async function carica(pagina, html) {
  await pagina.setContent(html, { waitUntil: 'load' });
  await pagina.waitForFunction(() => window.__pronto === true, null, { timeout: 30_000 });
  return pagina.evaluate(() => ({ problemi: window.__problemi || [], misure: window.__misure }));
}
