// 📰 Editoriale (7/12): quando il tema è un link (mandato da Denis sul bot), l'articolo è la fonte.
// estraiArticolo(url) → { url, titolo, testata, data, testo, immagini, via }
//   - prima l'HTML diretto (meta og:/article:, JSON-LD, <article> o tutti i <p>, <img> dentro l'articolo)
//   - se la pagina è bloccata (403, 429, 5xx…) o ha poco testo (pagina fatta in JS, paywall): r.jina.ai/<url>
// immagini nella stessa forma delle foto di Commons/Pexels: { url, titolo, descrizione, anno, credito, fonte: 'Articolo' }
// Repo pubblico: chi chiama scrive nel log solo i conteggi, mai indirizzo, titolo o testata.

import { radici } from './scrittura.mjs';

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
// prima i tag con un «>» dentro un attributo fra virgolette (AGI, 24/12: l'avanzo del tag finiva nel testo come se fosse una riga dell'articolo)
const pulito = (h) => decodifica(String(h || '').replace(/<\/?[a-z](?:[^<>"']|"[^"<]*"|'[^'<]*')*>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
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
      fuori.sommario ||= typeof v.description === 'string' ? v.description : '';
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

// ── solo l'articolo ──
// Il 24/12 il testo di ainews.it portava con sé menu, piè di pagina e una decina di altri articoli: un fatto preso da lì sarebbe passato per «nella fonte».
// Da questi titoletti in poi non è più l'articolo…
const FINE = /^(?:articoli (?:simili|correlati|recenti|consigliati)|(?:altre|ultime|ultimissime) (?:news|notizie)|notizie (?:correlate|simili)|(?:i |le )?più lett[ie]|related(?: (?:articles|stories|posts|news|content|topics))?|more (?:from|stories|news)(?: .*)?|latest (?:news|stories|articles)|most (?:read|popular)|(?:read|up) next|recommended(?: for you)?|you (?:may|might) also like|(?:ti )?potrebbe(?:ro)? (?:anche )?interessar[et].*|trending(?: now)?|(?:copyright|©).*|all rights reserved.*|tutti i diritti riservati.*|(?:privacy|cookie) policy.*|(?:\d+ )?comment[is]|lascia un commento.*|leave a (?:comment|reply).*)$/i;
// …da questi solo se l'articolo c'è già: possono stare anche in mezzo al testo
const FORSE = /^(?:in evidenza|leggi anche|(?:read|see) also|newsletter|iscriviti (?:alla|a|ora|per).*|subscribe(?: (?:to|now).*)?|sign up(?: (?:for|to).*)?|condividi(?: (?:su|questo|l').*)?|share(?: (?:this|on).*)?|segui(?:ci)? su.*|follow us.*|tags?:?|argomenti:?)$/i;
const RINVIO = /(?:^|\s)(?:continua|continue reading|read more|leggi (?:tutto|di più))\s*(?:\.{2,}|…|»|›)?$/i; // l'anteprima di un altro articolo
const alfabeto = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** La riga è il titolo dell'articolo? La pagina spesso ci aggiunge la testata («… | AI news»). */
const eTitolo = (riga, titolo) => { const a = alfabeto(riga), b = alfabeto(titolo); return Boolean(a && b) && (a === b || (a.split(' ').length >= 3 && a.length >= b.length * 0.5 && b.startsWith(a)) || (b.split(' ').length >= 3 && a.startsWith(b) && a.length <= b.length * 1.5)); };

/**
 * Le righe della pagina → { righe, da, a, tolte }: ciò che sta fra il titolo e la fine dell'articolo, senza menu, rinvii e righe fatte di soli link.
 * righe = [{ testo, titolo: è un titoletto, link: è fatta di link }]. Il titolo può comparire più volte (menu, «ultime notizie»).
 */
export function soloArticolo(righe, titolo = '') {
  const prosa = (t) => t.length >= 80 || (t.length > 30 && /[.!?»”"]$/.test(t));
  const leggi = (da, minimo) => {
    const presi = [];
    let a = righe.length, lunghezza = 0;
    for (let i = da; i < righe.length; i++) {
      const { testo: t, titolo: capo = false, link = false } = righe[i], pieno = lunghezza >= TESTO_MINIMO, corta = t.length <= 60 && !/[.!?]$/.test(t);
      if (PAYWALL.test(t)) { presi.push({ t }); continue; } // resta: è il segno che manca il resto
      if ((corta && FINE.test(t) && lunghezza >= minimo) || (pieno && ((corta && FORSE.test(t)) || (capo && link) || RINVIO.test(t)))) {
        if (RINVIO.test(t) && presi.length && !/[.!?»”"]$/.test(presi.at(-1).t)) presi.pop(); // il titolo di quell'anteprima
        a = i; break;
      }
      if (link || (t.length <= 30 && !/\d\s?%/.test(t)) || (corta && (FINE.test(t) || FORSE.test(t))) || RINVIO.test(t)) continue;
      presi.push({ t, capo }); if (prosa(t)) lunghezza += t.length;
    }
    while (presi.length && presi.at(-1).capo) presi.pop(); // il titoletto di ciò che è stato tagliato
    return { da, a, lunghezza, righe: [...new Set(presi.map((x) => x.t))] };
  };
  const partenze = righe.flatMap((r, i) => (eTitolo(r.testo, titolo) ? [i + 1] : []));
  // un «Commenti» subito sotto il titolo non è la fine: se così resta troppo poco si riprova, fermandosi solo quando l'articolo c'è
  // fra più titoli vale l'ultimo che ha ancora sotto l'articolo: quello in un menu in cima si porterebbe dietro ciò che sta in mezzo
  const migliore = (minimo) => { const l = (partenze.length ? partenze : [0]).map((da) => leggi(da, minimo)), piu = Math.max(...l.map((x) => x.lunghezza)); return l.findLast((x) => x.lunghezza >= piu * 0.6); };
  let m = migliore(1);
  if (m.lunghezza < TESTO_MINIMO) m = migliore(TESTO_MINIMO);
  return { righe: m.righe, da: m.da, a: m.a, tolte: righe.filter((r) => r.testo.length > 30).length - m.righe.length };
}

// testo: i paragrafi dentro <article> (o il blocco principale), sennò tutti i <p> della pagina
function testoHtml(html, titolo = '') {
  const senza = html.replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|figure)\b[\s\S]*?<\/\1>/gi, ' ');
  const blocco = /<article\b[\s\S]*<\/article>/i.exec(senza)?.[0] || /<main\b[\s\S]*<\/main>/i.exec(senza)?.[0] || senza;
  const par = (s) => soloArticolo((s.match(/<(p|h[1-4]|li)\b[^>]*>[\s\S]*?<\/\1>/gi) || []).map((h) => {
    const testo = pulito(h), nei = (h.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || []).map(pulito).join(' ');
    return { testo, titolo: /^<h/i.test(h), link: Boolean(testo) && nei.length >= testo.length * 0.9 };
  }).filter((r) => r.testo), titolo);
  let r = par(blocco);
  if (r.righe.join(' ').length < TESTO_MINIMO && blocco !== senza) r = par(senza);
  return { testo: r.righe.join('\n'), tolte: r.tolte };
}

// Le frasi intere di un testo tagliato dalla pagina («… come promesso dal…»): il pezzo a metà si butta. `meta` = può essere tagliato anche senza puntini
function frasiIntere(t, meta = false) {
  const s = pulito(t), tronca = /(?:…|\.{3})\]?$/.test(s) || (meta && s.length >= 150 && !/[.!?»”"]$/.test(s));
  return tronca ? (/^[\s\S]*[.!?](?=\s|$)/.exec(s.replace(/\s*\[?(?:…|\.{3})\]?$/, ''))?.[0] || '').trim() : s;
}
/**
 * Il sommario: la riga fra il titolo e il primo paragrafo, spesso in un <header> che testoHtml butta coi menu (24/12: un fatto stava solo lì).
 * Se in pagina non c'è, vale la descrizione dell'articolo. Deve parlare di ciò che dice il titolo; se il testo ce l'ha già, niente.
 */
function sommarioHtml(html, titolo, corpo, descrizione) {
  const primo = corpo.split('\n')[0], tema = radici(titolo), comuni = (t) => [...radici(t)].filter((p) => tema.has(p)).length, gia = alfabeto(corpo);
  const buono = (t, minimo) => t.length >= 40 && t.length <= 600 && comuni(t) >= minimo && !PAYWALL.test(t) && !RINVIO.test(t) && !eTitolo(t, titolo) && !gia.includes(alfabeto(t).slice(0, 60));
  const righe = html.replace(/<(script|style|noscript|svg|nav|footer|aside|form|figure)\b[\s\S]*?<\/\1>/gi, ' ')
    .split(/<\/?(?:p|div|h[1-6]|header|section|article|main|ul|ol|li|time|br|hr|table|button)\b[^>]*>/i)
    .map((h) => ({ t: pulito(h), link: (h.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || []).map(pulito).join(' ').length })).filter((r) => r.t);
  const fine = primo ? righe.findIndex((r) => r.t === primo || (r.t.length > 30 && primo.startsWith(r.t))) : -1;
  const da = righe.slice(0, Math.max(0, fine)).findLastIndex((r) => eTitolo(r.t, titolo));
  const inPagina = da >= 0 ? righe.slice(da + 1, fine).filter((r) => r.link < r.t.length * 0.5).map((r) => frasiIntere(r.t)).find((t) => buono(t, 1)) : '';
  if (inPagina || comuni(pulito(descrizione)) < 2) return inPagina || ''; // una parola in comune sola può essere la descrizione del sito
  return [frasiIntere(descrizione, true)].find((t) => buono(t, 1)) || '';
}

export function daHtml(html, url) {
  const ld = jsonLd(html);
  const articolo = /<article\b[\s\S]*<\/article>/i.exec(html)?.[0] || '';
  const og = meta(html, 'og:image', 'twitter:image', 'og:image:url');
  const immagini = [og, ...(ld.immagini || [])].map((x) => ({ url: assoluto(x, url), descrizione: '' }))
    .concat(immaginiHtml(articolo || html, url));
  const titolo = pulito(meta(html, 'og:title', 'twitter:title') || ld.titolo || /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1]);
  const corpo = testoHtml(html, titolo);
  return {
    titolo,
    testata: pulito(meta(html, 'og:site_name', 'application-name') || ld.testata),
    data: dataBreve(meta(html, 'article:published_time', 'datepublished', 'date', 'pubdate', 'og:article:published_time') || ld.data || attr(/<time\b[^>]*datetime[^>]*>/i.exec(html)?.[0] || '', 'datetime')),
    ...corpo,
    sommario: sommarioHtml(html, titolo, corpo.testo, ld.sommario || meta(html, 'og:description', 'description', 'twitter:description')),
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
  const grezze = corpo.split('\n'), LINK = /\[([^\]]*)\]\([^)]*\)/g;
  const righe = grezze.map((g) => {
    const senza = g.replace(/!\[[^\]]*\]\([^)]*\)/g, ' '); // immagini
    const netto = (t) => t.replace(/^[#>*\-\s]+/, '').replace(/[*_`]+/g, '').replace(/\s+/g, ' ').trim();
    const testo = netto(senza.replace(LINK, '$1')), resto = netto(senza.replace(LINK, ' '));
    // fatta di link: fuori dai link non resta una frase («Innovazione - Trasporti, Redazione 24 dic 2026»)
    return { testo, titolo: /^\s*#{1,6}\s/.test(g), link: senza.search(LINK) >= 0 && resto.length < 40 && !/[\p{L}\d»”"')][.!?]$/u.test(resto) };
  });
  const titolo = campo('Title'), r = soloArticolo(righe, titolo);
  // solo le foto dell'articolo (o appena sopra il titolo), non quelle degli altri pezzi in pagina
  const immagini = [...grezze.slice(Math.max(0, r.da - 6), r.a).join('\n').matchAll(/!\[([^\]]*)\]\((\S+?)(?:\s+"[^"]*")?\)/g)].map((m) => ({ url: assoluto(m[2], url), descrizione: m[1].replace(/^Image \d+:?\s*/i, '').trim() }));
  return { titolo, testata: '', data: dataBreve(campo('Published Time')), testo: r.righe.join('\n'), tolte: r.tolte, immagini };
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
  const sommario = via === 'diretto' ? a.sommario || '' : ''; // Jina lo lascia già sopra il testo
  return { url, titolo: a.titolo, testata, data: a.data, testo: [sommario, a.testo].filter(Boolean).join('\n').slice(0, TESTO_MAX), immagini, lettura: { ...letturaDi(a), sommario: Boolean(sommario), tolte: a.tolte || 0 }, via };
}

// null se non si legge in nessuno dei due modi; `perche.motivo` dice che cosa ha risposto il sito, senza indirizzi
export async function estraiArticolo(url, { fetchFn = globalThis.fetch, attesa = 30_000, perche = {} } = {}) {
  let diretto = null;
  try {
    const r = await fetchFn(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'it-IT,it;q=0.9,en;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(attesa) });
    if (r.ok && /html|xml/i.test(r.headers.get('content-type') || 'text/html')) diretto = daHtml(await r.text(), r.url || url);
    else perche.motivo = r.ok ? 'non è una pagina web' : [401, 402, 403, 429, 451].includes(r.status) ? `il sito blocca la lettura, HTTP ${r.status}` : [404, 410].includes(r.status) ? `la pagina non esiste, HTTP ${r.status}` : `il sito risponde HTTP ${r.status}`;
  } catch (e) { perche.motivo = e?.name === 'TimeoutError' ? 'il sito non risponde' : 'il sito non si raggiunge'; } // si prova Jina
  if (diretto && diretto.testo.length < 2500 && BLOCCO.test(diretto.testo)) { diretto = null; perche.motivo = 'blocco anti-bot o pagina riservata agli abbonati'; }
  if (diretto) perche.motivo = `troppo poco testo: ${diretto.testo.length} caratteri, ne servono ${TESTO_MINIMO}`;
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
