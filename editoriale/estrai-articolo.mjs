// 📰 Editoriale (7/12): quando il tema è un link (mandato da Denis sul bot), l'articolo è la fonte.
// estraiArticolo(url) → { url, titolo, testata, data, testo, immagini, via }
//   - prima l'HTML diretto (meta og:/article:, JSON-LD, <article> o tutti i <p>, <img> dentro l'articolo)
//   - se la pagina è bloccata (403, 429, 5xx…) o ha poco testo (pagina fatta in JS, paywall): r.jina.ai/<url>
// immagini nella stessa forma delle foto di Commons/Pexels: { url, titolo, descrizione, anno, credito, fonte: 'Articolo' }
// Repo pubblico: chi chiama scrive nel log solo i conteggi, mai indirizzo, titolo o testata.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
export const TESTO_MINIMO = 600; // sotto questo l'HTML diretto non basta: si prova Jina
const TESTO_MAX = 14_000;
const IMMAGINI_MAX = 8;

// il primo link http(s) nel testo, senza la punteggiatura attaccata in fondo; il resto è la nota
export function trovaLink(testo) {
  const s = String(testo || '');
  const m = /https?:\/\/[^\s<>"']+/i.exec(s);
  if (!m) return null;
  const url = m[0].replace(/[.,;:!?)\]»"'”’]+$/, '');
  const dopo = s.slice(m.index + url.length).replace(/^[.,;:!?)\]»"'”’]+/, '');
  const nota = (s.slice(0, m.index) + ' ' + dopo).replace(/\s+/g, ' ').trim();
  return { url, nota };
}

export const dominio = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

const ENTITA = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', ndash: '–', mdash: '—', egrave: 'è', eacute: 'é', agrave: 'à', ograve: 'ò', ugrave: 'ù', igrave: 'ì', Egrave: 'È' };
export function decodifica(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (t, e) => {
    if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : t; }
    return ENTITA[e] ?? t;
  });
}
const pulito = (h) => decodifica(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (tag, nome) => {
  const m = new RegExp(`[\\s<]${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return decodifica(m ? (m[1] ?? m[2] ?? m[3]) : '').trim();
};
function meta(html, ...nomi) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const k = (attr(tag, 'property') || attr(tag, 'name') || attr(tag, 'itemprop')).toLowerCase();
    if (nomi.includes(k)) { const v = attr(tag, 'content'); if (v) return v; }
  }
  return '';
}
const assoluto = (src, base) => { try { const u = new URL(src, base); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } };
const dataBreve = (d) => (/^(\d{4}-\d{2}-\d{2})/.exec(String(d || '').trim()) || [])[1] || '';

const contaParole = (t) => (String(t || '').match(/\S+/g) || []).length;
// una pagina di blocco non è un articolo; un invito ad abbonarsi in fondo vuol dire che il resto manca
const BLOCCO = /access denied|verify (?:that )?you(?:'| a)re (?:a )?human|enable javascript|unusual traffic|captcha|just a moment|target url returned error/i;
const PAYWALL = /subscribe (?:now )?to (?:continue|read|keep)|to continue reading|already a subscriber|(?:for|available to) (?:[\w ]{0,20})?(?:subscribers|members) only|exclusive to (?:[\w ]{0,20})?subscribers|abbonati per (?:leggere|continuare)|contenuto riservato agli abbonati|per continuare a leggere/i;

/** Abbiamo l'articolo intero? `dichiarate` = le parole che la pagina stessa dice di avere (JSON-LD); senza, si guardano solo i segni di un paywall. */
export function letturaDi({ testo = '', parole: dichiarate = 0, chiuso = false } = {}) {
  const parole = contaParole(testo), base = { parole, dichiarate: dichiarate || null, paragrafi: testo.split('\n').filter(Boolean).length, tagliata: testo.length > TESTO_MAX };
  const motivo = dichiarate && parole < dichiarate * 0.7 ? `${parole} parole su ${dichiarate}`
    : !dichiarate && chiuso ? 'la pagina dice che è a pagamento'
    : PAYWALL.test(testo.slice(-800)) && !(dichiarate && parole >= dichiarate * 0.9) ? 'invito ad abbonarsi in fondo al testo' : '';
  return { completa: !motivo, motivo, ...base };
}

// JSON-LD (schema.org NewsArticle e simili): titolo, data, testata, immagini
function jsonLd(html) {
  const fuori = {};
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1].trim()); } catch { continue; }
    const voci = [j, ...(Array.isArray(j) ? j : []), ...(Array.isArray(j?.['@graph']) ? j['@graph'] : [])].flat();
    for (const v of voci) {
      const tipo = [].concat(v?.['@type'] || []).join(' ');
      if (!/Article|BlogPosting|Report/i.test(tipo)) continue;
      fuori.parole ||= Number(v.wordCount) || contaParole(v.articleBody);
      if (/^false$/i.test(String(v.isAccessibleForFree ?? ''))) fuori.chiuso = true;
      fuori.titolo ||= v.headline || '';
      fuori.data ||= v.datePublished || v.dateCreated || '';
      fuori.testata ||= v.publisher?.name || '';
      fuori.immagini ||= [].concat(v.image || []).map((x) => (typeof x === 'string' ? x : x?.url)).filter(Boolean);
    }
  }
  return fuori;
}

// le foto dentro l'articolo: niente svg, gif, icone, loghi, avatar, pubblicità, immagini piccole
const SCARTA = /\.(svg|gif)(\?|$)|^data:|logo|icon|avatar|sprite|placeholder|pixel|banner|\bads?\b|advert|author|1x1/i;
function immaginiHtml(html, base) {
  const fuori = [];
  for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
    const set = attr(tag, 'srcset') || attr(tag, 'data-srcset');
    const daSet = set ? set.split(',').map((x) => x.trim().split(/\s+/)).sort((a, b) => (parseInt(b[1]) || 0) - (parseInt(a[1]) || 0))[0]?.[0] : '';
    const src = assoluto(attr(tag, 'data-src') || attr(tag, 'data-lazy-src') || daSet || attr(tag, 'src'), base);
    const larga = parseInt(attr(tag, 'width')) || 0;
    if (!src || SCARTA.test(src) || (larga && larga < 400)) continue;
    fuori.push({ url: src, descrizione: attr(tag, 'alt') });
  }
  return fuori;
}

// testo: i paragrafi dentro <article> (o il blocco principale), sennò tutti i <p> della pagina
function testoHtml(html) {
  const senza = html.replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|figure)\b[\s\S]*?<\/\1>/gi, ' ');
  const blocco = /<article\b[\s\S]*<\/article>/i.exec(senza)?.[0] || /<main\b[\s\S]*<\/main>/i.exec(senza)?.[0] || senza;
  const par = (s) => (s.match(/<(p|h2|h3|li)\b[^>]*>[\s\S]*?<\/\1>/gi) || []).map(pulito).filter((t) => t.length > 30);
  let righe = par(blocco);
  if (righe.join(' ').length < TESTO_MINIMO && blocco !== senza) righe = par(senza);
  return [...new Set(righe)].join('\n');
}

export function daHtml(html, url) {
  const ld = jsonLd(html);
  const articolo = /<article\b[\s\S]*<\/article>/i.exec(html)?.[0] || '';
  const og = meta(html, 'og:image', 'twitter:image', 'og:image:url');
  const immagini = [og, ...(ld.immagini || [])].map((x) => ({ url: assoluto(x, url), descrizione: '' }))
    .concat(immaginiHtml(articolo || html, url));
  return {
    titolo: pulito(meta(html, 'og:title', 'twitter:title') || ld.titolo || /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1]),
    testata: pulito(meta(html, 'og:site_name', 'application-name') || ld.testata),
    data: dataBreve(meta(html, 'article:published_time', 'datepublished', 'date', 'pubdate', 'og:article:published_time') || ld.data || attr(/<time\b[^>]*datetime[^>]*>/i.exec(html)?.[0] || '', 'datetime')),
    testo: testoHtml(html),
    parole: ld.parole || 0,
    chiuso: Boolean(ld.chiuso),
    immagini,
  };
}

// r.jina.ai risponde in testo: «Title: …», «URL Source: …», «Published Time: …», «Markdown Content:» e poi il markdown
export function daJina(testo, url) {
  const s = String(testo || '');
  const campo = (k) => (new RegExp(`^${k}:\\s*(.+)$`, 'mi').exec(s) || [])[1]?.trim() || '';
  const i = s.search(/^Markdown Content:\s*$/mi);
  const corpo = i >= 0 ? s.slice(i).replace(/^Markdown Content:\s*/i, '') : s;
  const immagini = [...corpo.matchAll(/!\[([^\]]*)\]\((\S+?)(?:\s+"[^"]*")?\)/g)].map((m) => ({ url: assoluto(m[2], url), descrizione: m[1].replace(/^Image \d+:?\s*/i, '').trim() }));
  const pulitoMd = corpo
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')        // immagini
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')       // link → solo il testo
    .split('\n').map((r) => r.replace(/^[#>*\-\s]+/, '').replace(/[*_`]+/g, '').trim())
    .filter((r) => r.length > 30).join('\n');
  return { titolo: campo('Title'), testata: '', data: dataBreve(campo('Published Time')), testo: pulitoMd, immagini };
}

function rifinisci(a, url, via) {
  const testata = a.testata || dominio(url);
  const visti = new Set();
  const immagini = [];
  for (const im of a.immagini) {
    if (!im.url || SCARTA.test(im.url) || visti.has(im.url)) continue;
    visti.add(im.url);
    immagini.push({ url: im.url, titolo: `${testata} · foto ${immagini.length + 1}`, descrizione: String(im.descrizione || a.titolo || '').slice(0, 220), anno: a.data.slice(0, 4), credito: testata, fonte: 'Articolo' });
    if (immagini.length >= IMMAGINI_MAX) break;
  }
  return { url, titolo: a.titolo, testata, data: a.data, testo: a.testo.slice(0, TESTO_MAX), immagini, lettura: letturaDi(a), via };
}

// null se non si legge in nessuno dei due modi
export async function estraiArticolo(url, { fetchFn = globalThis.fetch, attesa = 30_000 } = {}) {
  let diretto = null;
  try {
    const r = await fetchFn(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'it-IT,it;q=0.9,en;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(attesa) });
    if (r.ok && /html|xml/i.test(r.headers.get('content-type') || 'text/html')) diretto = daHtml(await r.text(), r.url || url);
  } catch { /* bloccato o lento: si prova Jina */ }
  if (diretto && diretto.testo.length < 2500 && BLOCCO.test(diretto.testo)) diretto = null;
  if (diretto && diretto.testo.length >= TESTO_MINIMO && letturaDi(diretto).completa) return rifinisci(diretto, url, 'diretto');
  try {
    const r = await fetchFn(`https://r.jina.ai/${url}`, { headers: { accept: 'text/plain', 'x-with-images-summary': 'false' }, signal: AbortSignal.timeout(attesa * 2) });
    const grezzo = r.ok ? await r.text() : '';
    if (grezzo && !/^Warning: Target URL returned error/mi.test(grezzo)) {
      const j = daJina(grezzo, url);
      if (j.testo.length >= TESTO_MINIMO && !(j.testo.length < 2500 && BLOCCO.test(j.testo))) {
        // dalla pagina diretta (se arrivata) si tengono testata, data e immagini che Jina non dà
        if (diretto) Object.assign(j, { testata: diretto.testata || j.testata, data: j.data || diretto.data, titolo: j.titolo || diretto.titolo, immagini: [...diretto.immagini, ...j.immagini], parole: diretto.parole, chiuso: diretto.chiuso });
        return rifinisci(j, url, 'jina');
      }
    }
  } catch { /* niente */ }
  if (diretto && diretto.testo.length >= TESTO_MINIMO) return rifinisci(diretto, url, 'diretto'); // letto a metà: lo dice `lettura`, e chi chiama si ferma
  return null;
}

// il blocco per il prompt di Gemini: l'articolo è la fonte primaria e vincolante
export function fontiArticolo(a) {
  return `[Articolo: ${a.testata}${a.data ? `, ${a.data}` : ''}]\nTitolo: ${a.titolo}\n${a.testo}`;
}
