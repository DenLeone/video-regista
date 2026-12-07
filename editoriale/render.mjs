// 📰 Editoriale (7/12): dalla scaletta alle pagine. Ogni slide diventa una pagina HTML autonoma (font e
// immagini dentro come data: URI, nessuna rete) e Playwright la fotografa a 1080×1350: NN.png per Drive e
// jpg/NN.jpg per Instagram (il Graph API vuole JPEG).
// Browser: quello di Playwright se c'è (sandbox), sennò Chrome/Chromium di sistema (runner di GitHub).

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { TEMA } from './tema.ts';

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

// testo con **parole chiave** in grassetto (gli asterischi spaiati spariscono)
export function testoHtml(testo) {
  return esc(testo).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*\*/g, '');
}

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

const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
export function comeDataUri(src) {
  if (!src) return '';
  if (/^data:/.test(src)) return src;
  const file = path.isAbsolute(src) ? src : path.join(ROOT, src);
  if (!fs.existsSync(file)) return '';
  return `data:${MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'};base64,${fs.readFileSync(file).toString('base64')}`;
}

let cssCache = null;
function css() {
  if (cssCache) return cssCache;
  const font = TEMA.fileFont.map((f) => `@font-face{font-family:'${f.famiglia}';src:url(${comeDataUri(f.file)}) format('woff2');font-weight:${f.peso};font-style:${f.stile};font-display:block}`).join('\n');
  const c = TEMA.colori;
  const variabili = `:root{--fondo:${c.fondo};--testo:${c.testo};--oro:${c.oro};--ardesia:${c.ardesia};--f-titolo:${TEMA.font.titolo};--f-kicker:${TEMA.font.kicker};--f-corpo:${TEMA.font.corpo};--f-mono:${TEMA.font.mono};--grana:${TEMA.grana};--margine:${TEMA.margine}px}`;
  cssCache = `${font}\n${variabili}\n${fs.readFileSync(path.join(QUI, 'stile.css'), 'utf8')}`;
  return cssCache;
}

// grana analogica: rumore SVG, sopra a tutto in «overlay»
const GRANA = `<svg class="grana" xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#g)"/></svg>`;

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
  window.__pronto = true;
})();
</script>`;

const xBarra = (i, n) => (n > 1 ? 14 + (72 * i) / (n - 1) : 50); // il punto avanza lungo la barra slide dopo slide
const barraHtml = (etichetta, i, n) => `<div class="barra" style="--x:${xBarra(i, n).toFixed(1)}%"><div class="linea"></div><div class="punto"></div><div class="data">${esc(etichetta)}</div></div>`;

// icone dei social (contorno, colore del testo)
const ICONE = {
  Instagram: '<svg class="icona" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none"/></svg>',
};

function corpo(slide, i, n, variante = 0) {
  const kicker = slide.kicker ? `<div class="kicker">${esc(slide.kicker)}</div>` : '';
  const titoloVero = slide.layout === 'dato' ? senzaNumero(slide.titolo, slide.numero) : slide.titolo;
  const titolo = `<h1 class="titolo">${titoloHtml(titoloVero, slide.evidenzia)}</h1>`;
  const testo = slide.testo ? `<p class="testo">${testoHtml(slide.testo)}</p>` : '';
  const img = comeDataUri(slide.immagine);
  switch (slide.layout) {
    case 'copertina':
      return {
        classe: img ? 'copertina' : 'copertina senza-foto',
        html: `${img ? `<img class="foto" src="${img}" alt="">` : ''}<div class="sfumatura"></div><div class="contenuto">${kicker}${titolo}${testo}</div>`,
      };
    case 'dato': {
      const barra = slide.data ? barraHtml(slide.data, i, n) : '';
      const numero = slide.numero ? `<div class="numero">${esc(slide.numero)}</div>` : '';
      return { classe: 'dato', html: `<div class="contenuto">${barra}${kicker}${numero}${titolo}${testo}</div>` };
    }
    case 'ritaglio': {
      if (!img) { // nessuna foto vera: pagina di articolo piena, impaginazione alternata (A/B) tra una e l'altra
        const etichetta = slide.data || slide.kicker || '';
        const sopra = etichetta ? barraHtml(etichetta, i, n) : '';
        const occhiello = slide.data && slide.kicker ? kicker : '';
        const par = capoversi(slide.testo).map((p) => `<p class="testo">${testoHtml(p)}</p>`).join('');
        const chiusura = '<div class="chiusura"><span class="riga"></span><span class="freccia">→</span></div>';
        return { classe: `ritaglio pieno ${variante % 2 ? 'pieno-b' : 'pieno-a'}`, html: `<div class="contenuto">${sopra}${occhiello}${titolo}<div class="paragrafi">${par}</div>${chiusura}</div>` };
      }
      const rot = (i % 2 ? 1 : -1) * TEMA.rotazioneRitaglio;
      const carta = `<figure class="carta" style="--rot:${rot}deg"><img src="${img}" alt="">${slide.kicker ? `<figcaption class="didascalia">${esc(slide.kicker)}</figcaption>` : ''}</figure>${titolo}`;
      return { classe: 'ritaglio', html: `<div class="contenuto">${carta}${testo}</div>` };
    }
    case 'verdetto':
      return { classe: 'verdetto', html: `<div class="contenuto">${kicker}<div class="riga"></div>${titolo}${testo}<div class="firma">${esc(TEMA.marchio)}</div></div>` };
    case 'chiusura': { // pagina fissa finale: marchio, grazie, invito a seguire, social
      const c = TEMA.chiusura;
      const social = c.social.map((x) => `<div class="social">${ICONE[x.rete] || ''}<span class="rete">${esc(x.rete)}</span><span class="nome">${esc(x.nome)}</span></div>`).join('');
      const marchio = String(TEMA.marchio).replace(/den$/i, '');
      return { classe: 'chiusura', html: `<div class="contenuto"><div class="kicker">${esc(c.grazie)}</div><div class="riga"></div><div class="logo">${esc(marchio)}<span class="oro">den</span></div><p class="invito">${esc(c.invito)}</p><div class="elenco">${social}</div><div class="nota">${esc(c.nota)}</div></div>` };
    }
    default:
      throw new Error(`layout sconosciuto: ${slide.layout}`);
  }
}

// quante pagine «ritaglio senza foto» vengono prima di questa: serve ad alternare la loro impaginazione
export const variantePieno = (slide, i) => slide.slice(0, i).filter((s) => s.layout === 'ritaglio' && !comeDataUri(s.immagine)).length;

export function htmlSlide(slide, i, n, variante = 0) {
  const { classe, html } = corpo(slide, i, n, variante);
  const crediti = slide.credito ? `<div class="crediti">FOTO · ${esc(slide.credito)}</div>` : '';
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><style>${css()}</style></head><body>
<div class="slide ${classe}"><div class="carta-fondo"></div>${html}
${slide.layout === 'chiusura' ? '' : `<div class="marchio">${esc(TEMA.marchio)}</div>`}<div class="contatore"><b>${due(i + 1)}</b>/${due(n)}</div>${crediti}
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
    const pagina = await browser.newPage({ viewport: { width: TEMA.larghezza, height: TEMA.altezza }, deviceScaleFactor: 1 });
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
