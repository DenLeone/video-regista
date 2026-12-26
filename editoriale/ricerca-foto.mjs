// 🔎 Ricerca immagini mirata per slide (12/12, dal giro reale MCU: 4 slide su 5 nere perché le foto dell'articolo erano tutte scartate): quando le foto
// disponibili non bastano si cerca per la singola slide, con query corte e visive ricavate dal suo soggetto. Moduli puri: li usa aggiungiImmagini.
import { entitaTesto } from './qualita.mjs';

export const PAGINE_FOTO = ['copertina', 'scena', 'dato', 'chiusura'];
// Gemini Vision: UNA richiesta valuta fino a 6 immagini di una slide (batch). Budget di richieste SEPARATO per fase, così la ricerca mirata non resta mai a secco.
export const MAX_CHIAMATE_VOCE = 2; // richieste al massimo per slide e per fase (fino a 12 immagini)
export const BUDGET_CHIAMATE = { galleria: 14, candidati: 12, mirata: 12, archivio: 9 }; // galleria: una a pagina
export const ARCHIVIO_MAX = 2; // foto d'archivio a carosello, mai in copertina (Denis, 26/12)

const SERVIZIO = new Set(('il lo la i gli le un uno una di a da in con su per tra fra e ed o ma se che chi cui non piu poi del dello della dei degli delle al allo alla ai agli alle dal dalla nel nella sul sulla '
  + 'come quando dove perche cosa tutto tutti ogni solo the of to in on at for from by with and or but that this it is are was be film essenziali prima dopo guida minima').split(' '));
const senzaAccenti = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Il soggetto del tema: la parte prima di «:», «?», «!» o « - » («Avengers: Doomsday» resta intero se non c'è altro: si tiene tutto il nome). */
export const soggettoDelTema = (tema) => String(tema || '').replace(/^(guida|storia|come|perch[eé]|cosa)\b.*?\b(per|di|su)\s+/i, '').trim();

const corta = (t, max = 5) => String(t || '').replace(/[«»"“”*:;]/g, ' ').split(/\s+/).filter(Boolean).slice(0, max).join(' ');
const parolePiene = (t) => String(t || '').split(/[^\p{L}\p{N}]+/u).filter((p) => p.length >= 4 && !SERVIZIO.has(senzaAccenti(p)));

/** Le parole dei nomi propri del carosello (persone, marchi, prodotti, luoghi), senza accenti: si riconoscono dalle maiuscole nei testi. */
export function nomiPropri(scaletta) {
  const testi = [scaletta?.tema, ...(scaletta?.slide || []).flatMap((s) => [s.titolo, s.testo, ...(s.elenco || [])])].filter((t) => t && !/^https?:/.test(t));
  return new Set(testi.flatMap((t) => entitaTesto(t)).flatMap((e) => senzaAccenti(e).split(/[^\p{L}]+/u)).filter((p) => p.length >= 4 && !SERVIZIO.has(p)));
}
// parole che a inizio frase hanno la maiuscola ma non sono un nome («Secondo Musk»)
const APERTURE = new Set('secondo anche oggi ieri intanto inoltre ora cosi poi infine proprio primo prime primi persino mentre dopo prima quando se per ma il la lo i gli le un una nel dal al del'.split(' '));
/** «musk» → «Elon Musk»: i nomi completi (due parole con la maiuscola) scritti nelle slide o nella fonte; tra più nomi vince il più frequente. */
export function nomiCompleti(scaletta, fonte = '') {
  const testi = [...(scaletta?.slide || []).flatMap((s) => [s.titolo, s.testo, s.kicker, ...(s.elenco || [])]), fonte].filter(Boolean).join('\n').replace(/\*+/g, '');
  const conta = new Map();
  for (const m of testi.matchAll(/(?<![\p{L}])(?=(\p{Lu}[\p{Ll}'’]+) (\p{Lu}\p{Ll}[\p{L}'’-]+))/gu)) {
    if (APERTURE.has(senzaAccenti(m[1])) || SERVIZIO.has(senzaAccenti(m[1])) || /['’]s$/.test(m[1])) continue; // «Anthropic's Claude» è un possessivo inglese, non nome e cognome (26/12)
    const c = senzaAccenti(m[2]), nome = `${m[1]} ${m[2]}`, v = conta.get(c) || new Map();
    conta.set(c, v.set(nome, (v.get(nome) || 0) + 1));
  }
  return new Map([...conta].map(([c, v]) => [c, [...v].sort((a, b) => b[1] - a[1])[0][0]]));
}
/** La query col nome intero: un cognome da solo su Commons trova chiunque (24/12: «mccandlish»). */
export function conNomeIntero(query, completi = new Map()) {
  const p = String(query || '').split(/\s+/).filter(Boolean);
  return p.flatMap((w, i) => {
    const nome = completi.get(senzaAccenti(w)), primo = nome && senzaAccenti(nome.split(' ')[0]);
    return nome && senzaAccenti(p[i - 1]) !== primo ? nome.split(' ') : [w];
  }).join(' ');
}

/** Il primo nome proprio dentro la query, o '': vale anche «nome cognome» con le maiuscole che nei testi non c'è. */
export function conNomeProprio(query, propri = new Set()) {
  const q = String(query || ''), coppia = /(?<![\p{L}])\p{Lu}[\p{Ll}'’]+ \p{Lu}[\p{L}'’]+/u.exec(q);
  return q.split(/[^\p{L}]+/u).find((p) => propri.has(senzaAccenti(p))) || coppia?.[0] || '';
}

/**
 * Le query per cercare una foto della slide, dalla più specifica alla più larga, al massimo 3, ognuna di 1–5 parole:
 * - copertina: prima il SOGGETTO DEL TEMA (deve evocare subito titolo e tema), poi il «cerca» del modello, poi le entità della slide;
 * - pagine interne: prima il «cerca» del modello, poi le entità (nomi di opere, persone, eventi), poi il soggetto del tema.
 * Il tema vale solo se ci sta intero: il titolo di un articolo tagliato a 4 parole non cerca niente («Tesla consegna il primo», prova del 24/12).
 */
export function queryMirate(slide, tema, { copertina = false, completi = new Map() } = {}) {
  const s = slide || {};
  const cerca = corta(conNomeIntero(s.cerca, completi));
  const testo = [s.testo, ...(s.elenco || [])].filter(Boolean).join('. ');
  const entita = entitaTesto(`${testo}. ${s.kicker || ''}`).map((e) => corta(e, 4)).filter((e) => e.split(' ').some((p) => p.length >= 4));
  // una persona si cerca da sola, con nome e cognome; le altre entità in coppia, senza parole doppie
  const interi = entita.map((e) => conNomeIntero(e, completi)), persona = completi.size && interi.find((e) => [...completi.values()].some((n) => senzaAccenti(e).startsWith(senzaAccenti(n))));
  const ent = persona ? [...completi.values()].find((n) => senzaAccenti(persona).startsWith(senzaAccenti(n))) : [...new Set(interi.slice(0, 2).join(' ').split(' '))].join(' ');
  const intero = corta(soggettoDelTema(tema), 99), soggetto = intero ? (intero.split(' ').length <= 4 ? intero : '') : corta(parolePiene(s.titolo).join(' '), 3);
  const ordine = copertina ? [soggetto, cerca, ent] : [cerca, ent, soggetto];
  const viste = new Set();
  // solo cifre e simboli («32,9% 49,2%», 26/12) non cercano niente
  return ordine.map((q) => corta(q)).filter((q) => /\p{L}{3}/u.test(q) && !viste.has(senzaAccenti(q)) && viste.add(senzaAccenti(q))).slice(0, 3);
}

/** Gli indici dei candidati in ordine di prova: prima le scelte del modello (la prima, poi le alternative), poi tutti gli altri in ordine di priorità. */
export function ordineDiProva(n, scelte = []) {
  const dalModello = [].concat(scelte ?? []).filter((i) => Number.isInteger(i) && i >= 0 && i < n);
  const visti = new Set();
  const out = [];
  for (const i of [...dalModello, ...Array.from({ length: n }, (_, k) => k)]) if (!visti.has(i)) { visti.add(i); out.push(i); }
  return out;
}

// ───── TMDB: solo per i temi di cinema e serie TV ─────
const CINEMA = /(^|[^\p{L}])(film|movie|movies|cinema|cinematografic\p{L}*|serie tv|serie|stagione|episodi\p{L}*|trailer|regista|registi|attore|attrice|attori|streaming|netflix|disney\+?|hbo|prime video|apple tv\+?|marvel|mcu|avengers|doomsday|thunderbolts|doctor strange|fantastic four|loki|star wars|batman|superman|dc studios|oscar|box office|sceneggiat\p{L}*|saga|franchise|blockbuster|sequel|prequel|spin-?off|anime|miniserie|sitcom)(?![\p{L}])/iu;

/** Il carosello parla di cinema o serie TV? (tema, titoli, kicker e testi delle slide): gate di TMDB, che altrimenti non si interroga. */
export function eTemaCinema(scaletta) {
  const t = [scaletta?.tema, ...(scaletta?.slide || []).flatMap((s) => [s.titolo, s.kicker, s.testo, s.cerca, ...(s.elenco || [])])].filter(Boolean).join(' . ');
  return CINEMA.test(t);
}

/**
 * I titoli di opere da cercare su TMDB per una slide, uno per query (TMDB cerca un'opera alla volta): per la copertina prima il soggetto del tema, poi le
 * entità della slide una per una (anche le voci dell'elenco: «Endgame · il punto…» → «Endgame»), poi il «cerca» del modello. Al massimo 3.
 */
export function queryOpere(slide, tema, { copertina = false } = {}) {
  const s = slide || {};
  const dalleVoci = (s.elenco || []).map((v) => String(v).split(/\s+[·—–-]\s+/)[0]).filter(Boolean);
  const testo = [s.testo, s.kicker].filter(Boolean).join('. ');
  const entita = entitaTesto(testo).map((e) => corta(e, 4)).filter((e) => e.split(' ').some((p) => p.length >= 4));
  const soggetto = corta(soggettoDelTema(tema), 4);
  const cerca = corta(s.cerca);
  const ordine = copertina ? [soggetto, ...entita, ...dalleVoci, cerca] : [...entita, ...dalleVoci.map((v) => corta(v, 4)), cerca, soggetto];
  const viste = new Set();
  const tutte = ordine.map((q) => corta(q)).filter((q) => q && !viste.has(senzaAccenti(q)) && viste.add(senzaAccenti(q)));
  // «strange» dentro «doctor strange»: una sola query (la più lunga)
  return tutte.filter((q, i) => !tutte.some((altra, j) => j !== i && altra.length > q.length && senzaAccenti(altra).includes(senzaAccenti(q)))).slice(0, 3);
}

// ───── bande fotografiche panoramiche (12/12) ─────
// `scena` mostra la foto in una fascia orizzontale (1080×610, circa 16:9): un ritratto verticale perderebbe la testa. Lì servono foto ORIZZONTALI.
// Le altre pagine con foto (copertina, dato, chiusura) sono a tutta pagina 4:5. Il taglio vero lo decide immagini.mjs, sui volti.
export const LAYOUT_PANORAMICI = ['scena'];
export const eBandaPanoramica = (slide) => LAYOUT_PANORAMICI.includes(slide?.layout);
/** Candidato verticale (larghezza < altezza, quando le misure si conoscono): in una banda panoramica si prova per ultimo (24/12: buttarli via lasciava fuori quasi tutti i ritratti). */
export const eVerticale = (c) => Boolean(c?.w && c?.h && c.w < c.h);
/** Più è orizzontale, prima va: a parità, l'ordine di arrivo non cambia (le misure ignote restano nel mezzo). */
export const larghezzaRelativa = (c) => (c?.w && c?.h ? c.w / c.h : 1.5);
export const ordinaPanoramici = (lista) => lista.map((c, i) => ({ c, i })).sort((a, b) => eVerticale(a.c) - eVerticale(b.c) || (Math.min(larghezzaRelativa(b.c), 1.6) - Math.min(larghezzaRelativa(a.c), 1.6)) || a.i - b.i).map((x) => x.c);
