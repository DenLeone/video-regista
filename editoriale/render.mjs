// 📰 Editoriale (7/12): dalla scaletta alle pagine. Ogni slide diventa una pagina HTML autonoma (font e
// immagini dentro come data: URI, nessuna rete) e Playwright la fotografa a 1080×1350: NN.png per Drive e
// jpg/NN.jpg per Instagram (il Graph API vuole JPEG).
// Browser: quello di Playwright se c'è (sandbox), sennò Chrome/Chromium di sistema (runner di GitHub).

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { TEMA, AREA_SICURA, markdownHtml } from './tema.ts';
import { preparaFoto } from './foto.mjs';

const QUI = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(QUI, '..');
const CANDIDATI = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const due = (n) => String(n).padStart(2, '0');

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// titolo con le parole chiave in oro (confronto senza maiuscole; il maiuscolo lo fa il CSS)
export function titoloHtml(titolo, evidenzia = []) {
  // la punteggiatura ai bordi di una parola in oro resta fuori: «casa.» evidenzia «casa», mai il punto
  const parole = [...new Set((evidenzia || []).map((p) => String(p).trim().replace(/^[«“„"'(\[\s]+|[.,;:!?»”"…)\]\s]+$/gu, '')).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!parole.length) return esc(titolo);
  const re = new RegExp(`(${parole.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'giu');
  const pezzi = String(titolo).split(re);
  // la punteggiatura subito dopo la parola in oro («scelta,»): classe `pt` = niente padding a destra, nessuno spazio prima della virgola
  return pezzi.map((pezzo, k) => (k % 2 ? `<span class="oro${/^[.,;:!?»”…)\]]/u.test(pezzi[k + 1] || '') ? ' pt' : ''}">${esc(pezzo)}</span>` : esc(pezzo))).join('');
}

const escRe = (p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// blackden-v1: testo con **parole chiave** in grassetto e *corsivo*, mai asterischi letterali (helper unico in tema.ts)
export const testoHtml = (testo) => markdownHtml(testo);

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

// l'elenco concreto di una guida o selezione (12/12): 3–4 voci, UNA riga ciascuna; «Titolo · nota» mette il titolo in evidenza
export function elencoHtml(voci) {
  const righe = (voci || []).map((v) => String(v ?? '').replace(/\*+/g, '').trim()).filter(Boolean).map((v) => {
    const m = /^(.+?)\s+(?:·|—|–|-|:)\s+(.+)$/.exec(v);
    return m ? `<li><b>${esc(m[1])}</b><span>${esc(m[2])}</span></li>` : `<li><b>${esc(v)}</b></li>`;
  });
  return righe.length ? `<ul class="elenco">${righe.join('')}</ul>` : '';
}

// la chiusura compatta dell'ultima pagina (12/12): riempie il terzo basso, mai sopra il testo (il contenuto finisce prima: CSS .verdetto .contenuto)
export const CHIUSURA = { sinistra: 'Salva per dopo', destra: 'Rispondi nei commenti' };
const chiusuraHtml = () => `<div class="chiusura"><span class="filo"></span><span class="cta">${esc(CHIUSURA.sinistra)}</span><span class="cta destra">${esc(CHIUSURA.destra)} <i>↓</i></span></div>`;

// due capoversi: il taglio cade alla fine della frase più vicina a metà testo
export function capoversi(testo) {
  const frasi = String(testo || '').split(/(?<=[.!?…])\s+/).filter(Boolean);
  if (frasi.length < 2) return frasi;
  const conta = (a) => a.join(' ').split(/\s+/).length, tot = conta(frasi);
  let k = 1;
  for (let j = 1; j < frasi.length; j++) if (Math.abs(conta(frasi.slice(0, j)) - tot / 2) < Math.abs(conta(frasi.slice(0, k)) - tot / 2)) k = j;
  return [frasi.slice(0, k).join(' '), frasi.slice(k).join(' ')];
}

const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.otf': 'font/otf', '.ttf': 'font/ttf' };
const FORMATO = { '.woff2': 'woff2', '.otf': 'opentype', '.ttf': 'truetype' };
export function comeDataUri(src) {
  if (!src) return '';
  if (/^data:/.test(src)) return src;
  const file = path.isAbsolute(src) ? src : path.join(ROOT, src);
  if (!fs.existsSync(file)) return '';
  return `data:${MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'};base64,${fs.readFileSync(file).toString('base64')}`;
}

// le @font-face di tutti i font (repo + Drive), come data: URI; anche per l'Editoriale Shop
export function fontFace() {
  const dirDrive = process.env.EDITORIALE_FONT_DIR || '';
  const drive = dirDrive ? TEMA.fontDrive.map((f) => ({ ...f, file: path.join(dirDrive, f.file) })).filter((f) => fs.existsSync(f.file)) : [];
  return [...TEMA.fileFont, ...drive].map((f) => `@font-face{font-family:'${f.famiglia}';src:url(${comeDataUri(f.file)}) format('${FORMATO[path.extname(f.file).toLowerCase()] || 'woff2'}');font-weight:${f.peso};font-style:${f.stile};font-display:block}`).join('\n');
}

let cssCache = null;
function css() {
  if (cssCache) return cssCache;
  // i font del Drive di Denis solo se genera.mjs li ha scaricati (EDITORIALE_FONT_DIR); sennò restano i ripieghi
  const font = fontFace();
  const c = TEMA.colori;
  const variabili = `:root{--fondo:${c.fondo};--testo:${c.testo};--oro:${c.oro};--ardesia:${c.ardesia};--f-titolo:${TEMA.font.titolo};--f-kicker:${TEMA.font.kicker};--f-corpo:${TEMA.font.corpo};--f-mono:${TEMA.font.mono};--f-marchio:${TEMA.fontMarchio};--grana:${TEMA.grana};--margine:${TEMA.margine}px}`;
  cssCache = `${font}\n${variabili}\n${fs.readFileSync(path.join(QUI, 'stile.css'), 'utf8')}`;
  return cssCache;
}

// grana analogica: rumore SVG, sopra a tutto in «overlay»
export const GRANA = `<svg class="grana" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#g)"/></svg>`;

// Funzioni della guardia, in JavaScript per la pagina: le usano le pagine dell'Editoriale (ADATTA) e quelle dello Shop (shop.mjs).
// spezzate(el) = le parole il cui testo occupa più righe (a capo a metà parola); largo(el) = testo più largo del suo blocco;
// riquadro(el) = il riquadro del solo testo (non del blocco, che può essere più largo del testo che sborda).
export const FUNZIONI_GUARDIA = `const spezzate = (el) => {
    const out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let nodo; (nodo = w.nextNode());) {
      const re = /\\S+/g;
      for (let m; (m = re.exec(nodo.data));) {
        const r = document.createRange(); r.setStart(nodo, m.index); r.setEnd(nodo, m.index + m[0].length);
        const q = [...r.getClientRects()];
        if (q.some((x) => Math.abs(x.top - q[0].top) > x.height * 0.5)) out.push(m[0]);
      }
    }
    return out;
  };
  const largo = (el) => el.scrollWidth > el.clientWidth + 1;
  const riquadro = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };`;

// Il titolo si rimpicciolisce a passi finché non entra e nessuna parola va a capo a metà (mai «L'INTRATTENIMENT» / «O»);
// poi la guardia controlla la pagina: parole spezzate, testo fuori dall'area sicura, overflow verticale → window.__problemi.
const ADATTA = `<script>
(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })));
  const SICURA = ${JSON.stringify(AREA_SICURA)};
  const COMPATTA = Number(document.documentElement.dataset.compatta || 0); // 1 = secondo giro dopo uno sforamento: soglie minime un filo più basse (ancora leggibili)
  // misura i riquadri dei figli (scrollHeight conta anche i glifi oltre l'interlinea .9 e sbaglia)
  const entra = (box) => {
    const b = box.getBoundingClientRect();
    return [...box.children].every((c) => { const r = c.getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; });
  };
  ${FUNZIONI_GUARDIA}
  const largoVoce = (li) => largo(li) || [...li.children].some(largo); // il testo della voce sta in uno span che taglia (overflow:hidden): il li da solo non se ne accorge
  // come si chiama l'elemento nel messaggio d'errore: la classe, se manca (le voci <li>) il genitore + tag + posizione («.elenco li n.3»)
  const nomeEl = (el) => {
    const classe = (e) => (e.getAttribute('class') || '').trim().split(/\s+/)[0];
    if (classe(el)) return '.' + classe(el);
    const pa = el.parentElement;
    return (pa ? (classe(pa) ? '.' + classe(pa) : pa.tagName.toLowerCase()) + ' ' : '') + el.tagName.toLowerCase() + ' n.' + (pa ? [...pa.children].indexOf(el) + 1 : 1);
  };
  // di quanto il testo esce dall'area sicura, per lato («destra +12px»)
  const sbordo = (r) => [['sinistra', SICURA.x0 - r.left], ['destra', r.right - SICURA.x1], ['alto', SICURA.y0 - r.top], ['basso', r.bottom - SICURA.y1]].filter(([, d]) => d > 2).map(([l, d]) => l + ' +' + Math.round(d) + 'px').join(', ');
  const fuoriX = (el) => { const r = riquadro(el); return r.width > 0 && (r.left < SICURA.x0 - 2 || r.right > SICURA.x1 + 2); };
  for (const box of document.querySelectorAll('.contenuto')) {
    for (const el of box.querySelectorAll('.titolo, .numero')) {
      const v = el.classList.contains('numero') ? '--fn' : '--fs';
      let fs = parseFloat(getComputedStyle(el).fontSize);
      while (fs > 44 - 4 * COMPATTA && (largo(el) || spezzate(el).length || !entra(box))) { fs *= 0.95; el.style.setProperty(v, fs + 'px'); }
    }
  }
  for (const el of document.querySelectorAll('.elenco li')) { // una riga per voce: il corpo scende finché entra
    let fs = parseFloat(getComputedStyle(el).fontSize);
    while (fs > 22 - 2 * COMPATTA && largoVoce(el)) { fs *= 0.95; el.style.fontSize = fs + 'px'; }
  }
  for (const el of document.querySelectorAll('.barra .data')) { // la data sulla barra del tempo: mai fuori dai margini
    let fs = parseFloat(getComputedStyle(el).fontSize);
    while (fs > 20 && fuoriX(el)) { fs *= 0.95; el.style.fontSize = fs + 'px'; }
  }
  // ritaglio con fondo bianco (mappe, documenti): bordi quasi tutti bianchi → un filo più scura, si stacca dalla cornice
  for (const im of document.querySelectorAll('.ritaglio .carta img')) {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const g = c.getContext('2d'); g.drawImage(im, 0, 0, 32, 32);
      const d = g.getImageData(0, 0, 32, 32).data;
      let bordo = 0, bianchi = 0;
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        if (x > 1 && x < 30 && y > 1 && y < 30) continue;
        const k = (y * 32 + x) * 4; bordo++;
        if (Math.min(d[k], d[k + 1], d[k + 2]) > 235) bianchi++;
      }
      if (bianchi / bordo > .6) im.classList.add('chiara');
    } catch {}
  }
  // guardia: dopo il fit niente deve essere rotto (la parola decorativa di sfondo e le righe fisse sono escluse)
  const problemi = [];
  for (const el of document.querySelectorAll('.contenuto .titolo, .contenuto .kicker, .contenuto .testo, .contenuto .domanda, .contenuto .numero, .contenuto .data, .contenuto .elenco li')) {
    const nome = nomeEl(el);
    for (const w of spezzate(el)) problemi.push('parola spezzata in ' + nome + ': ' + w);
    if (!el.classList.contains('data') && (el.tagName === 'LI' ? largoVoce(el) : largo(el))) problemi.push('overflow orizzontale in ' + nome);
    const r = riquadro(el);
    if (r.width > 0 && sbordo(r)) problemi.push('testo fuori area sicura in ' + nome + ' (' + sbordo(r) + ')');
  }
  for (const box of document.querySelectorAll('.contenuto')) if (!entra(box)) problemi.push('overflow verticale in .contenuto');
  window.__problemi = problemi;
  window.__pronto = true;
})();
</script>`;

const xBarra = (i, n) => (n > 1 ? 14 + (72 * i) / (n - 1) : 50); // il punto avanza lungo la barra slide dopo slide
const barraHtml = (etichetta, i, n) => `<div class="barra" style="--x:${xBarra(i, n).toFixed(1)}%"><div class="linea"></div><div class="punto"></div><div class="data">${esc(etichetta)}</div></div>`;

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

// la grafica della pagina «dato» (PR #41 anti-slop: ogni grafica dimostra qualcosa dai numeri veri):
//   · percentuale (0–100%) → barra piena fino a quella quota;
//   · «confronto» con la stessa unità → due barre in proporzione vera;
//   · solo la data → linea del tempo (barraHtml); altrimenti filetto d'oro.
export function grafica(slide) {
  const a = numeroDaContare(slide.numero);
  if (a && /^\s*%/.test(a.dopo) && a.valore > 0 && a.valore <= 100) return { tipo: 'percento', p: a.valore / 100 };
  const c = slide.confronto, b = numeroDaContare(c?.numero);
  const unita = (x) => `${x.prima.trim()}|${x.dopo.trim().toLowerCase()}`;
  if (a && b && c?.etichetta && a.valore > 0 && b.valore > 0 && unita(a) === unita(b)) {
    const max = Math.max(a.valore, b.valore);
    return { tipo: 'confronto', voci: [{ numero: slide.numero, etichetta: slide.kicker || slide.data || '', p: a.valore / max, questa: true }, { numero: c.numero, etichetta: c.etichetta, p: b.valore / max }] };
  }
  if (slide.data) return { tipo: 'tempo' };
  return { tipo: 'filo' };
}
function graficaHtml(g) {
  if (g.tipo === 'percento') return `<div class="viz percento"><div class="traccia"><div class="riempi" data-p="${g.p.toFixed(4)}" style="--p:${g.p.toFixed(4)}"></div></div><div class="scala"><span>0</span><span>100%</span></div></div>`;
  if (g.tipo === 'confronto') {
    return `<div class="viz confronto">${g.voci.map((v) => `<div class="voce${v.questa ? ' questa' : ''}"><div class="traccia"><div class="riempi" data-p="${v.p.toFixed(4)}" style="--p:${v.p.toFixed(4)}"></div></div><div class="cifra"><b>${esc(v.numero)}</b>${v.etichetta ? ` <span>${esc(v.etichetta)}</span>` : ''}</div></div>`).join('')}</div>`;
  }
  if (g.tipo === 'filo') return '<div class="viz"><div class="filo"></div></div>';
  return '';
}

// dato e verdetto con foto (anti-slop: mai il numero o il titolo sopra un volto): fascia foto in bicromia in alto, testo sotto su fondo pulito
const bandaFoto = (img) => `<div class="banda"><img class="foto" src="${img}" alt=""><div class="tono"></div></div>`;

// Il deck visto tutto insieme: serve a regole che una slide da sola non può sapere (la linea del tempo solo con ≥2 date vere).
export const contestoDeck = (slide) => ({ date: (slide || []).filter((s) => String(s?.data || '').trim()).length });
const DECK_LIBERO = { date: 2 }; // htmlSlide da solo (test, anteprime): niente regole di deck

function corpo(slide, i, n, variante = 0, deck = DECK_LIBERO) {
  const kicker = slide.kicker ? `<div class="kicker">${esc(slide.kicker)}</div>` : '';
  const titoloVero = slide.layout === 'dato' ? senzaNumero(slide.titolo, slide.numero) : slide.titolo;
  const titolo = `<h1 class="titolo">${titoloHtml(titoloVero, slide.evidenzia)}</h1>`;
  const elenco = elencoHtml(slide.elenco);
  const testo = elenco || (slide.testo ? `<p class="testo">${testoHtml(slide.testo)}</p>` : ''); // l'elenco prende il posto del testo
  const img = comeDataUri(slide.immagine);
  const etichetta = slide.layout === 'copertina' && slide.numero && slide.etichetta ? `<div class="numero-et">${esc(slide.etichetta)}</div>` : '';
  const numero = slide.numero ? `<div class="numero">${esc(slide.numero)}</div>${etichetta}` : '';
  switch (slide.layout) {
    case 'copertina':
      return {
        classe: img ? 'copertina' : 'copertina senza-foto',
        html: `${img ? `<img class="foto" src="${img}" alt="">` : ''}<div class="sfumatura"></div><div class="contenuto">${kicker}<div class="filetto"></div>${numero}${titolo}${testo}</div>`,
      };
    case 'dato': {
      const g = grafica(slide);
      // con la foto lo spazio è metà: la data va accanto al kicker, la linea del tempo resta alle pagine senza foto
      const barra = slide.data && !img && deck.date >= 2 ? barraHtml(slide.data, i, n) : ''; // mai un pallino isolato
      const sopra = img && slide.data ? `<div class="kicker"><span class="quando">${esc(slide.data)}</span>${slide.kicker ? ` · ${esc(slide.kicker)}` : ''}</div>` : kicker;
      return { classe: `dato${img ? ' con-foto' : ''}`, html: `${img ? bandaFoto(img) : ''}<div class="contenuto">${barra}${sopra}${numero}${graficaHtml(g)}${titolo}${testo}</div>` };
    }
    case 'ritaglio': {
      if (!img) { // nessuna foto vera: pagina di articolo piena, impaginazione alternata (A/B) tra una e l'altra
        const sopra = slide.data && deck.date >= 2 ? barraHtml(slide.data, i, n) : '';
        const occhiello = kicker;
        const par = elenco || capoversi(slide.testo).map((p) => `<p class="testo">${testoHtml(p)}</p>`).join('');
        return { classe: `ritaglio pieno ${variante % 2 ? 'pieno-b' : 'pieno-a'}`, html: `<div class="contenuto">${sopra}${occhiello}${titolo}<div class="paragrafi">${par}</div></div>` };
      }
      // foto dritta editoriale + etichetta da rivista (filetto d'oro, soggetto, fonte in avorio)
      const fonte = slide.credito ? `<span class="fonte">${esc(slide.credito)}</span>` : '';
      const etichetta = slide.kicker || fonte ? `<figcaption class="etichetta"><span class="filo"></span>${slide.kicker ? `<span class="voce">${esc(slide.kicker)}</span>` : ''}${fonte}</figcaption>` : '';
      return { classe: 'ritaglio', html: `<div class="contenuto"><figure class="carta"><div class="scatto"><img src="${img}" alt=""></div>${etichetta}</figure>${titolo}${testo}</div>` };
    }
    case 'verdetto':
      return { classe: `verdetto${img ? ' con-foto' : ''}`, html: `${img ? bandaFoto(img) : ''}<div class="contenuto">${kicker}<div class="riga"></div>${titolo}${testo}${slide.domanda ? `<p class="domanda">${testoHtml(slide.domanda)}</p>` : ''}</div>${chiusuraHtml()}` };
    default:
      throw new Error(`layout sconosciuto: ${slide.layout}`);
  }
}

// quante pagine «ritaglio senza foto» vengono prima di questa: serve ad alternare la loro impaginazione
export const variantePieno = (slide, i) => slide.slice(0, i).filter((s) => s.layout === 'ritaglio' && !comeDataUri(s.immagine)).length;

// i = indice della pagina (da 0), n = pagine totali: una slide = una pagina 1080×1350
export function htmlSlide(slide, i, n, variante = 0, deck = DECK_LIBERO, compatta = slide.compatta || 0) { // slide.compatta: la pagina è stata compattata (vale anche per l'animazione)
  const { classe, html } = corpo(slide, i, n, variante, deck);
  const crediti = slide.credito && !(slide.layout === 'ritaglio' && comeDataUri(slide.immagine)) ? `<div class="crediti">FOTO · ${esc(slide.credito)}</div>` : '';
  const marchio = `<div class="marchio">${esc(TEMA.marchio)}</div>`;
  // indicatore di scorrimento: su tutte le slide tranne l'ultima, mai su una sola
  const rimando = i < n - 1 ? '<div class="rimando"><span class="riga"></span><span class="freccia">→</span></div>' : '';
  const righe = `${marchio}<div class="contatore"><b>${due(i + 1)}</b>/${due(n)}</div>${rimando}`;
  return `<!doctype html><html lang="it" data-stile="${TEMA.nome}" data-compatta="${compatta}"><head><meta charset="utf-8"><style>${css()}</style></head><body>
<div class="slide ${classe}"><div class="carta-fondo"></div>${html}
${righe}${crediti}
<div class="vignetta"></div>${GRANA}</div>${ADATTA}</body></html>`;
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
// compatta(slide, problemi) → slide con il testo accorciato (o null): lo dà genera.mjs; senza, il secondo tentativo salta
export async function renderizza(scaletta, dir, { log = null, compatta = null } = {}) {
  fs.mkdirSync(path.join(dir, 'jpg'), { recursive: true });
  const browser = await apriBrowser();
  const fatti = [];
  try {
    const W = TEMA.larghezza, H = TEMA.altezza;
    const pagina = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const n = scaletta.slide.length;
    // foto: stesso trattamento su tutto il deck e recupero delle scure (slide.immagine viene riscritta: vale anche per le animazioni)
    const trattate = await preparaFoto(scaletta, pagina);
    if (log && trattate.foto) log(`foto: ${trattate.foto}${trattate.grigio ? ', deck misto → tutte in bianco e nero' : ''}${trattate.recuperate.length ? `, recuperate le scure: pagine ${trattate.recuperate.map((k) => k + 1).join(', ')}` : ''}`);
    const deck = contestoDeck(scaletta.slide);
    for (let i = 0; i < n; i++) {
      // guardrail pre-export: dopo il fit automatico la pagina non deve avere parole spezzate, testo fuori area o overflow.
      // Se sfora, prima di fermare il carosello due tentativi SOLO su questa pagina: 1) soglie minime un filo più basse,
      // 2) il testo accorciato da `compatta` (LLM, se c'è); poi si rimisura. Dopo il secondo la pagina non si esporta.
      let problemi = [];
      for (let tentativo = 0; ; tentativo++) {
        await pagina.setContent(htmlSlide(scaletta.slide[i], i, n, variantePieno(scaletta.slide, i), deck), { waitUntil: 'load' });
        await pagina.waitForFunction(() => window.__pronto === true, null, { timeout: 30000 });
        problemi = [...new Set(await pagina.evaluate(() => window.__problemi || []))];
        if (!problemi.length || tentativo >= 2) break;
        if (tentativo === 0) scaletta.slide[i] = { ...scaletta.slide[i], compatta: 1 };
        else {
          let nuova = null;
          try { nuova = compatta ? await compatta(scaletta.slide[i], problemi) : null; } catch (e) { log?.(`pagina ${due(i + 1)}: compattazione non riuscita (${String(e.message).split('\n')[0].slice(0, 120)})`); }
          if (!nuova) break;
          scaletta.slide[i] = { ...nuova, compatta: 1 };
        }
        log?.(`pagina ${due(i + 1)}: ${problemi.join('; ')} → tentativo ${tentativo + 1}/2 di compattazione`);
      }
      if (problemi.length) throw new Error(`pagina ${due(i + 1)} da non esportare: ${problemi.join('; ')}`);
      const nome = `${due(i + 1)}.png`;
      await pagina.screenshot({ path: path.join(dir, nome), type: 'png' });
      await pagina.screenshot({ path: path.join(dir, 'jpg', `${due(i + 1)}.jpg`), type: 'jpeg', quality: 92 });
      fatti.push(nome);
    }
  } finally {
    await browser.close();
  }
  return fatti;
}

// prova a mano: node --experimental-strip-types editoriale/render.mjs scaletta.json cartella
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [file, dir = 'work/editoriale'] = process.argv.slice(2);
  const scaletta = JSON.parse(fs.readFileSync(file, 'utf8'));
  renderizza(scaletta, dir).then((f) => console.log(`[editoriale] ${f.length} pagine`)).catch((e) => { console.error(e); process.exit(1); });
}
