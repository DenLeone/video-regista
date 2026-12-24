// 🎨 Editoriale: design system v2 dei caroselli (News 1080×1350 e Shop 1080×1920). Vale SOLO per i caroselli:
// i Reel e gli altri giri leggono ancora tema.ts, che qui non si tocca.
// Regole: due font più quello del logo, fondo piatto, Tiffany solo come accento, niente sfondi colorati dietro le parole.
// TypeScript cancellabile (node --experimental-strip-types): niente enum né namespace.

export const COLORI = {
  fondo: '#141416',
  superficie: '#1E1E21', // righe di «scheda», blocchi pro/contro, blocco secondario in chiusura, pill
  testo: '#F4F1EA', // titoli ed enfasi (Inter 700)
  corpo: '#DBD7CE', // corpo Inter 400
  secondario: '#A8A49B', // contatore, crediti, etichette
  accento: '#81D8D0', // Tiffany (Denis, 23/12), pieno e piatto: mai aloni o sfumature. Solo caroselli: i Reel restano su tema.ts. Una parola del titolo, cifre, segni «+»
} as const;

export const FONT = {
  titolo: "'Sofia Sans Extra Condensed', 'Arial Narrow', sans-serif", // titoli, numeri, prezzi (800)
  corpo: "'Inter', Arial, sans-serif", // tutto il resto
  logo: "'Tactic Sans Wide', 'Inter', Arial, sans-serif", // solo il marchio
  file: [
    { famiglia: 'Sofia Sans Extra Condensed', file: 'editoriale/fonts/SofiaSansExtraCondensed-var.woff2', peso: '100 1000', stile: 'normal' },
    { famiglia: 'Inter', file: 'motion/fonts/Inter-var.woff2', peso: '100 900', stile: 'normal' },
  ],
  // con licenza: solo sul Drive di Denis, mai nel repo (pubblico). Si legge da EDITORIALE_FONT_DIR
  drive: [{ famiglia: 'Tactic Sans Wide', file: 'TacticSansExtExd-Blk.otf', peso: '900', stile: 'normal' }],
} as const;

export const MARCHIO = 'itsblackden';
export const GRANA = 0.04; // sotto i testi, mai sopra
export const SCRIM = { alto: 0.78, testo: 0.86, fondo: 0.95 } as const; // opacità del fondo: dietro l'header, all'inizio del testo, in fondo

// griglie: coordinate in pixel della pagina
export const NEWS = {
  w: 1080, h: 1350,
  x0: 84, x1: 996,
  testa: 60, // y dell'header, uguale su tutte le slide
  y0: 150, y1: 1230,
  scrimAlto: 180,
  copertina: { fotoY1: 770, testoY0: 806, testoY1: 1210 }, // 57% foto (o scena 3D), sotto un blocco piatto col solo titolo (Denis, 24/12)
  scena: { fotoY0: 150, fotoY1: 760, testoY0: 800 },
  titolo: { copertina: 190, dati: 110, datiMin: 88, interno: 96, testo: 160, testoBreve: 190, min: 60, righeCopertina: 3, righeDati: 5, righeTesto: 4, righe: 3 }, // testo = pagine senza foto; dati = titolo da testata
  corpo: { px: 36, min: 32 },
  numero: { max: 340, maxTipo: 440, min: 160 }, // maxTipo = pagina senza foto
} as const;

export const SHOP = {
  w: 1080, h: 1920,
  x0: 84, x1: 900, // anche il contatore finisce a x 900
  testa: 260,
  y0: 340, y1: 1450,
  scrimAlto: 340,
  foto: { copertina: 920, prodotto: 1000, prodottoMax: 1100, perChiY0: 980 }, // copertina y 0–920, prodotto y 0–1000 (fino a 1100 se il prodotto è alto), perChi dal basso
  titolo: { copertina: 96, interno: 88, min: 56, righe: 3 },
  corpo: { px: 40, min: 34 },
  numero: { max: 300, min: 160 },
} as const;

export const LAYOUT_NEWS = ['copertina', 'copertinaDati', 'scena', 'testo', 'dato', 'elenco', 'chiusura'] as const;
export const LAYOUT_SHOP = ['copertina', 'prodotto', 'scheda', 'prezzo', 'proContro', 'perChi', 'verdetto', 'inBreve'] as const;
export const SLIDE_NEWS = { min: 4, max: 14 } as const;
export const MAX_AUTOMATICO = 10; // pubblicazione automatica su Instagram e album di Telegram: oltre, il carosello si carica a mano dall'app
// Tre tipi di carosello. parole = lunghezza del titolo di copertina: [consigliate da, consigliate a, tetto]
export const ARCHETIPI = {
  news: { min: 4, max: 7, copertina: 'copertina', parole: [4, 9, 9] }, // mai meno di 4 pagine (Denis, 24/12): una slide bocciata si sostituisce
  dati: { min: 4, max: 5, copertina: 'copertinaDati', parole: [7, 14, 19] },
  lista: { min: 4, max: 14, copertina: 'copertina', parole: [6, 9, 9] },
} as const;
export type Archetipo = keyof typeof ARCHETIPI;
export const archetipoDi = (v: unknown): Archetipo => (String(v || '').toLowerCase() in ARCHETIPI ? String(v).toLowerCase() as Archetipo : 'news');
export const eCopertina = (layout: unknown): boolean => layout === 'copertina' || layout === 'copertinaDati';
export const VOCI_GRAFICO = { min: 2, max: 6 } as const;
export const SLIDE_SHOP = { min: 3, max: 6 } as const;
export const VOCI_ELENCO = { min: 3, max: 5 } as const;
export const DATI_SCHEDA_MIN = 3;
export const ANIMATE = ['copertina', 'copertinaDati', 'dato'] as const; // gli unici layout che diventano MP4

// titoli Shop vietati: vanno bene per qualsiasi prodotto, quindi non dicono niente di questo
export const TITOLI_VIETATI = ['come funziona', 'prezzo e voti', 'per chi è', 'per chi e', 'il verdetto', 'verdetto', 'pro e contro', 'scheda tecnica', 'caratteristiche', 'in breve', 'perché sceglierlo', 'perche sceglierlo', 'cosa offre', 'i punti di forza', 'vantaggi e svantaggi'] as const;
// titoli da modulo («Valutazione su dati e funzioni», «Costo con sconto attivo»): dicono che pagina è, non che cosa c'è di vero
const DA_MODULO = /^(?:valutazione|specifiche|costo|prezzo|analisi|riepilogo|panoramica|dettagli|informazioni|dati|punti|considerazioni|giudizio)(?: \p{L}+)? (?:su|sul|sulla|sui|di|del|della|dei|con|e|per|tecnic\p{L}+|attual\p{L}+)(?![\p{L}])/iu;
export const titoloGenerico = (t: string): boolean => { const x = String(t || '').replace(/[*.!?:]/g, '').trim(); return (TITOLI_VIETATI as readonly string[]).includes(x.toLowerCase()) || (DA_MODULO.test(x) && !/\d/.test(x)); };

export const PILL_NON_PROVATO = 'Scheda tecnica, non ancora provato';
export const RIGA_CARRELLO = 'Nel carrello TikTok Shop';

type SlideNews = { layout?: string; immagine?: string; elenco?: string[]; haFoto?: boolean; cerca?: string; [k: string]: unknown };

// I nomi vecchi (ritaglio, verdetto) e i ripieghi: senza foto «scena» diventa tipografica, con un elenco vero diventa «elenco».
export function layoutNews(s: SlideNews, conFoto = Boolean(s?.immagine)): string {
  const l = String(s?.layout || '');
  if (l === 'verdetto') return 'chiusura';
  if (eCopertina(l) || l === 'chiusura') return l;
  if (s?.elenco?.length) return 'elenco';
  if (l === 'ritaglio' || l === 'scena') return conFoto ? 'scena' : 'testo';
  return l;
}

const escape = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
const PUNTI = /^[«“„"'(\[\s]+|[.,;:!?»”"…)\]\s]+$/gu;
const NOWRAP_MAX = 26; // oltre, un'enfasi senza a capo sforerebbe la colonna: resta testo normale

// Al massimo UNA enfasi nel corpo: grassetto chiaro, mai uno sfondo, mai spezzata su due righe, mai due lettere, mai parole già nel titolo.
export function enfasiHtml(testo: unknown, titolo = ''): string {
  let fatta = false;
  const nelTitolo = String(titolo).toLowerCase();
  return String(testo ?? '').split(/(\*\*[^*\n]+?\*\*)/g).map((p) => {
    const m = /^\*\*([^*\n]+?)\*\*$/.exec(p);
    if (!m) return escape(p.replace(/\*+/g, ''));
    const nucleo = m[1].replace(PUNTI, '');
    if (fatta || nucleo.length < 3 || nucleo.length > NOWRAP_MAX || nelTitolo.includes(nucleo.toLowerCase())) return escape(m[1]);
    fatta = true;
    const i = m[1].indexOf(nucleo);
    return `${escape(m[1].slice(0, i))}<strong>${escape(nucleo)}</strong>${escape(m[1].slice(i + nucleo.length))}`;
  }).join('');
}

const COMUNI = new Set('anche ancora perché perche quando quanto quello quella questo questa come cosa dove dopo prima sempre senza sono viene vieta fanno fare della delle degli dello dalla dalle nella nelle sulla sulle contro verso tutto tutti tutte molto meno solo oltre circa hanno essere stato stata'.split(' '));
/** La parola da mettere in accento quando chi scrive non l'ha scelta: un nome con la sua versione («Opus 5.6», mai spezzato a capo), una cifra, poi un nome proprio che non apre il titolo, poi la parola piena più lunga. */
export function parolaChiave(titolo: unknown): string {
  const p = String(titolo ?? '').replace(/\*+/g, '').split(/\s+/).map((x) => x.replace(PUNTI, '').replace(/^\p{L}{1,6}['’](?=\p{L}{3})/u, '')).filter((x) => x.length >= 3 && x.length <= NOWRAP_MAX);
  const versione = /(?<!\p{L})\p{Lu}[\p{L}-]{2,} \d+(?:\.\d+)+(?![\p{L}\d])/u.exec(String(titolo ?? '').replace(/\*+/g, ''))?.[0];
  if (versione && versione.length <= NOWRAP_MAX) return versione;
  const urlato = p.length > 0 && p.every((x) => x === x.toUpperCase());
  return p.find((x) => /\d/.test(x)) || (urlato ? '' : p.slice(1).find((x) => /^\p{Lu}/u.test(x) && !COMUNI.has(x.toLowerCase()))) || p.filter((x) => !COMUNI.has(x.toLowerCase())).sort((a, b) => b.length - a.length)[0] || '';
}
/** L'evidenziata scelta da chi scrive se nel titolo c'è davvero, altrimenti la parola chiave: la copertina ha sempre il suo accento. */
export const conAccento = (titolo: unknown, evidenzia: unknown = []): string[] => {
  const scelte = ([] as unknown[]).concat(evidenzia ?? []).map(String);
  return titoloOro(titolo, scelte).includes('class="oro"') ? scelte : [parolaChiave(titolo)].filter(Boolean);
};

/** L'accento sui titoli News (modifica le slide): UNA parola su ogni titolo (Denis, 24/12). Le pagine «dato» hanno già la cifra gigante: lì il titolo resta chiaro. */
export function distribuisciAccento(slides: SlideNews[]): SlideNews[] {
  for (const s of slides) if (layoutNews(s) === 'dato') delete s.evidenzia; else s.evidenzia = conAccento(s.titolo, s.evidenzia);
  return slides;
}

const NB = '\u00a0';
/** Nome e versione non si dividono mai fra due righe: «Claude Opus 5.6», «iPhone 17». */
export const nomiUniti = (t: string): string => t
  .replace(/(?<![\p{L}\d])(\p{Lu}[\p{L}-]{1,9}) (\p{Lu}[\p{L}-]{1,9}) (\d+(?:\.\d+)+)(?![\p{L}\d])/gu, `$1${NB}$2${NB}$3`)
  .replace(/(?<![\p{L}\d])(\p{L}*\p{Lu}[\p{L}-]{2,}) (\d{1,3}(?:\.\d+)*)(?![\p{L}\d.,])/gu, `$1${NB}$2`);

// Al massimo UNA parola del titolo in accento, classe «oro» (la prima valida: almeno 3 caratteri, presente come parola intera)
export function titoloOro(titolo: unknown, evidenzia: unknown = []): string {
  const t = nomiUniti(String(titolo ?? '').replace(/\*+/g, ''));
  for (const e of ([] as unknown[]).concat(evidenzia ?? [])) {
    const p = String(e ?? '').trim().replace(PUNTI, '');
    if (p.length < 3 || p.length > NOWRAP_MAX) continue;
    const m = new RegExp(`(^|[^\\p{L}\\p{N}])(${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')})(?![\\p{L}\\p{N}])`, 'iu').exec(t);
    if (!m) continue;
    const da = m.index + m[1].length;
    return `${escape(t.slice(0, da))}<span class="oro">${escape(m[2])}</span>${escape(t.slice(da + m[2].length))}`;
  }
  return escape(t);
}
