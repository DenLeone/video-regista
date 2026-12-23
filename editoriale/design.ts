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
  scena: { fotoY0: 150, fotoY1: 760, testoY0: 800 },
  titolo: { copertina: 150, copertinaTipo: 240, interno: 96, testo: 160, testoBreve: 190, min: 60, righeCopertina: 4, righeTipo: 5, righeTesto: 4, righe: 3 }, // testo = pagine senza foto
  corpo: { px: 36, min: 32 },
  numero: { max: 340, maxTipo: 440, min: 160 }, // maxTipo = pagina senza foto
} as const;

export const SHOP = {
  w: 1080, h: 1920,
  x0: 84, x1: 900, // anche il contatore finisce a x 900
  testa: 260,
  y0: 340, y1: 1450,
  scrimAlto: 340,
  foto: { copertina: 920, prodotto: 1000, perChiY0: 980 }, // copertina y 0–920, prodotto y 0–1000, perChi dal basso
  titolo: { copertina: 96, interno: 88, min: 56, righe: 3 },
  corpo: { px: 40, min: 34 },
  numero: { max: 300, min: 160 },
} as const;

export const LAYOUT_NEWS = ['copertina', 'scena', 'testo', 'dato', 'elenco', 'chiusura'] as const;
export const LAYOUT_SHOP = ['copertina', 'prodotto', 'scheda', 'prezzo', 'proContro', 'perChi', 'verdetto', 'inBreve'] as const;
export const SLIDE_NEWS = { min: 4, max: 7 } as const;
export const SLIDE_SHOP = { min: 3, max: 6 } as const;
export const VOCI_ELENCO = { min: 3, max: 5 } as const;
export const DATI_SCHEDA_MIN = 3;
export const ANIMATE = ['copertina', 'dato'] as const; // gli unici layout che diventano MP4

// titoli Shop vietati: vanno bene per qualsiasi prodotto, quindi non dicono niente di questo
export const TITOLI_VIETATI = ['come funziona', 'prezzo e voti', 'per chi è', 'per chi e', 'il verdetto', 'verdetto', 'pro e contro', 'scheda tecnica', 'caratteristiche', 'in breve', 'perché sceglierlo', 'perche sceglierlo', 'cosa offre', 'i punti di forza', 'vantaggi e svantaggi'] as const;
export const titoloGenerico = (t: string): boolean => (TITOLI_VIETATI as readonly string[]).includes(String(t || '').replace(/[*.!?:]/g, '').trim().toLowerCase());

export const PILL_NON_PROVATO = 'Scheda tecnica, non ancora provato';
export const RIGA_CARRELLO = 'Nel carrello TikTok Shop';

type SlideNews = { layout?: string; immagine?: string; elenco?: string[]; haFoto?: boolean; cerca?: string; [k: string]: unknown };

// I nomi vecchi (ritaglio, verdetto) e i ripieghi: senza foto «scena» diventa tipografica, con un elenco vero diventa «elenco».
export function layoutNews(s: SlideNews, conFoto = Boolean(s?.immagine)): string {
  const l = String(s?.layout || '');
  if (l === 'verdetto') return 'chiusura';
  if (l === 'copertina' || l === 'chiusura') return l;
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

// Al massimo UNA parola del titolo in accento, classe «oro» (la prima valida: almeno 3 caratteri, presente come parola intera)
export function titoloOro(titolo: unknown, evidenzia: unknown = []): string {
  const t = String(titolo ?? '').replace(/\*+/g, '');
  for (const e of ([] as unknown[]).concat(evidenzia ?? [])) {
    const p = String(e ?? '').trim().replace(PUNTI, '');
    if (p.length < 3 || p.length > NOWRAP_MAX) continue;
    const m = new RegExp(`(^|[^\\p{L}\\p{N}])(${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![\\p{L}\\p{N}])`, 'iu').exec(t);
    if (!m) continue;
    const da = m.index + m[1].length;
    return `${escape(t.slice(0, da))}<span class="oro">${escape(m[2])}</span>${escape(t.slice(da + m[2].length))}`;
  }
  return escape(t);
}
