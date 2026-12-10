// 📰 Editoriale (7/12): dalla scaletta alle pagine. Ogni slide diventa una pagina HTML autonoma (font e
// immagini dentro come data: URI, nessuna rete) e Playwright la fotografa a 1080×1350: NN.png per Drive e
// jpg/NN.jpg per Instagram (il Graph API vuole JPEG).
// Browser: quello di Playwright se c'è (sandbox), sennò Chrome/Chromium di sistema (runner di GitHub).

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { TEMA, markdownHtml } from './tema.ts';

const QUI = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(QUI, '..');
const CANDIDATI = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const due = (n) => String(n).padStart(2, '0');

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// titolo con le parole chiave in oro (confronto senza maiuscole; il maiuscolo lo fa il CSS)
export function titoloHtml(titolo, evidenzia = []) {
  const parole = [...new Set((evidenzia || []).map((p) => String(p).trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!parole.length) return esc(titolo);
  const re = new RegExp(`(${parole.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'giu');
  return String(titolo).split(re).map((pezzo, k) => (k % 2 ? `<span class="oro">${esc(pezzo)}</span>` : esc(pezzo))).join('');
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

// il titolo si rimpicciolisce finché il blocco non entra; poi la pagina dice «pronta»
const ADATTA = `<script>
(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })));
  // misura i riquadri dei figli (scrollHeight conta anche i glifi oltre l'interlinea .9 e sbaglia)
  const entra = (box) => {
    const b = box.getBoundingClientRect();
    return [...box.children].every((c) => { const r = c.getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; });
  };
  for (const box of document.querySelectorAll('.contenuto')) {
    for (const el of box.querySelectorAll('.titolo, .numero')) {
      const v = el.classList.contains('numero') ? '--fn' : '--fs';
      let fs = parseFloat(getComputedStyle(el).fontSize);
      while (fs > 44 && (el.scrollWidth > el.clientWidth + 1 || !entra(box))) { fs *= 0.95; el.style.setProperty(v, fs + 'px'); }
    }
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
  window.__pronto = true;
})();
</script>`;

const xBarra = (i, n) => (n > 1 ? 14 + (72 * i) / (n - 1) : 50); // il punto avanza lungo la barra slide dopo slide
const barraHtml = (etichetta, i, n) => `<div class="barra" style="--x:${xBarra(i, n).toFixed(1)}%"><div class="linea"></div><div class="punto"></div><div class="data">${esc(etichetta)}</div></div>`;

// «275.000», «5 milioni», «1,2 miliardi», «38%»: il numero iniziale (per contare e disegnare) e il resto; null se
// non è una quantità (es. «N64»)
export function numeroDaContare(testo) {
  const m = String(testo || '').match(/^(\D{0,2}?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(.*)$/s);
  if (!m) return null;
  const intero = Number(m[2].replace(/\./g, ''));
  const decimali = m[3] ? m[3].length : 0;
  return { prima: m[1], valore: intero + (decimali ? Number(`0.${m[3]}`) : 0), decimali, punti: m[2].includes('.'), dopo: m[4] };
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

function corpo(slide, i, n, variante = 0) {
  const kicker = slide.kicker ? `<div class="kicker">${esc(slide.kicker)}</div>` : '';
  const titoloVero = slide.layout === 'dato' ? senzaNumero(slide.titolo, slide.numero) : slide.titolo;
  const titolo = `<h1 class="titolo">${titoloHtml(titoloVero, slide.evidenzia)}</h1>`;
  const testo = slide.testo ? `<p class="testo">${testoHtml(slide.testo)}</p>` : '';
  const img = comeDataUri(slide.immagine);
  const numero = slide.numero ? `<div class="numero">${esc(slide.numero)}</div>` : '';
  switch (slide.layout) {
    case 'copertina':
      return {
        classe: img ? 'copertina' : 'copertina senza-foto',
        html: `${img ? `<img class="foto" src="${img}" alt="">` : ''}<div class="sfumatura"></div><div class="contenuto">${kicker}<div class="filetto"></div>${numero}${titolo}${testo}</div>`,
      };
    case 'dato': {
      const g = grafica(slide);
      // con la foto lo spazio è metà: la data va accanto al kicker, la linea del tempo resta alle pagine senza foto
      const barra = slide.data && !img ? barraHtml(slide.data, i, n) : '';
      const sopra = img && slide.data ? `<div class="kicker"><span class="quando">${esc(slide.data)}</span>${slide.kicker ? ` · ${esc(slide.kicker)}` : ''}</div>` : kicker;
      return { classe: `dato${img ? ' con-foto' : ''}`, html: `${img ? bandaFoto(img) : ''}<div class="contenuto">${barra}${sopra}${numero}${graficaHtml(g)}${titolo}${testo}</div>` };
    }
    case 'ritaglio': {
      if (!img) { // nessuna foto vera: pagina di articolo piena, impaginazione alternata (A/B) tra una e l'altra
        const etichetta = slide.data || slide.kicker || '';
        const sopra = etichetta ? barraHtml(etichetta, i, n) : '';
        const occhiello = slide.data && slide.kicker ? kicker : '';
        const par = capoversi(slide.testo).map((p) => `<p class="testo">${testoHtml(p)}</p>`).join('');
        const rimando = '<div class="rimando"><span class="riga"></span><span class="freccia">→</span></div>';
        return { classe: `ritaglio pieno ${variante % 2 ? 'pieno-b' : 'pieno-a'}`, html: `<div class="contenuto">${sopra}${occhiello}${titolo}<div class="paragrafi">${par}</div>${rimando}</div>` };
      }
      // foto dritta editoriale + etichetta da rivista (filetto d'oro, soggetto, fonte in ardesia)
      const fonte = slide.credito ? `<span class="fonte">${esc(slide.credito)}</span>` : '';
      const etichetta = slide.kicker || fonte ? `<figcaption class="etichetta"><span class="filo"></span>${slide.kicker ? `<span class="voce">${esc(slide.kicker)}</span>` : ''}${fonte}</figcaption>` : '';
      return { classe: 'ritaglio', html: `<div class="contenuto"><figure class="carta"><div class="scatto"><img src="${img}" alt=""></div>${etichetta}</figure>${titolo}${testo}</div>` };
    }
    case 'verdetto':
      return { classe: `verdetto${img ? ' con-foto' : ''}`, html: `${img ? bandaFoto(img) : ''}<div class="contenuto">${kicker}<div class="riga"></div>${titolo}${testo}${slide.domanda ? `<p class="domanda">${testoHtml(slide.domanda)}</p>` : ''}</div>` };
    default:
      throw new Error(`layout sconosciuto: ${slide.layout}`);
  }
}

// quante pagine «ritaglio senza foto» vengono prima di questa: serve ad alternare la loro impaginazione
export const variantePieno = (slide, i) => slide.slice(0, i).filter((s) => s.layout === 'ritaglio' && !comeDataUri(s.immagine)).length;

// i = indice della pagina (da 0), n = pagine totali: una slide = una pagina 1080×1350
export function htmlSlide(slide, i, n, variante = 0) {
  const { classe, html } = corpo(slide, i, n, variante);
  const crediti = slide.credito && !(slide.layout === 'ritaglio' && comeDataUri(slide.immagine)) ? `<div class="crediti">FOTO · ${esc(slide.credito)}</div>` : '';
  const marchio = `<div class="marchio">${esc(TEMA.marchio)}</div>`;
  const righe = `${marchio}<div class="contatore"><b>${due(i + 1)}</b>/${due(n)}</div>`;
  return `<!doctype html><html lang="it" data-stile="${TEMA.nome}"><head><meta charset="utf-8"><style>${css()}</style></head><body>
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
export async function renderizza(scaletta, dir) {
  fs.mkdirSync(path.join(dir, 'jpg'), { recursive: true });
  const browser = await apriBrowser();
  const fatti = [];
  try {
    const W = TEMA.larghezza, H = TEMA.altezza;
    const pagina = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const n = scaletta.slide.length;
    for (const [i, s] of scaletta.slide.entries()) {
      await pagina.setContent(htmlSlide(s, i, n, variantePieno(scaletta.slide, i)), { waitUntil: 'load' });
      await pagina.waitForFunction(() => window.__pronto === true, null, { timeout: 30000 });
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
