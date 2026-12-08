// 📰 Editoriale (7/12): design system dei caroselli Instagram giornalieri, identità itsblackden.
// Fonte unica di colori, font, misure e limiti: la leggono render.mjs (pagine) e genera.mjs (controlli).
// Solo TypeScript «cancellabile» (niente enum): si importa da .mjs con --experimental-strip-types.

export const TEMA = {
  marchio: 'itsblackden',
  larghezza: 1080,
  altezza: 1350,
  margine: 84,
  colori: {
    fondo: '#141416', // carta antracite opaca
    testo: '#F4F1EA', // avorio
    oro: '#F5B041', // accento primario: parole chiave
    ardesia: '#7FA6C9', // accento secondario: date e numeri
  },
  font: {
    titolo: "'Sofia Sans Extra Condensed', 'Arial Narrow', sans-serif",
    kicker: "'Playfair Display', Georgia, serif", // sempre corsivo
    corpo: "'Inter', Arial, sans-serif",
    mono: "'JetBrains Mono', monospace",
  },
  // file dei font (licenza OFL): Inter e JetBrains Mono sono già in motion/fonts
  fileFont: [
    { famiglia: 'Sofia Sans Extra Condensed', file: 'editoriale/fonts/SofiaSansExtraCondensed-var.woff2', peso: '100 1000', stile: 'normal' },
    { famiglia: 'Playfair Display', file: 'editoriale/fonts/PlayfairDisplay-Italic-var.woff2', peso: '400 900', stile: 'italic' },
    { famiglia: 'Inter', file: 'motion/fonts/Inter-var.woff2', peso: '100 900', stile: 'normal' },
    { famiglia: 'JetBrains Mono', file: 'motion/fonts/JetBrainsMono-400.woff2', peso: '400', stile: 'normal' },
  ],
  // font del marchio dal Drive di Denis (12 · Risorse/Assets/Fonts, licenza sua: mai nel repo). genera.mjs li scarica
  // in una cartella temporanea e la passa in EDITORIALE_FONT_DIR; se mancano resta Inter 900 (--f-marchio)
  fontDrive: [{ famiglia: 'Tactic Sans Wide', file: 'TacticSansExtExd-Blk.otf', peso: '900', stile: 'normal' }],
  fontMarchio: "'Tactic Sans Wide', 'Inter', Arial, sans-serif",
  grana: 0.09, // opacità della grana analogica
  // ultima pagina di ogni carosello (8/12): il punto finale della storia in grande, una riga di sintesi
  // (da Gemini, se no dal verdetto) e in basso la firma sobria, niente «grazie / seguimi / salva»
  chiusura: { firma: 'itsblackden', handle: '@itsblackden' },
} as const;

// «panorama» (7/12, Denis): la copertina larga il doppio (2160×1350) tagliata in due pagine, titolo a sinistra,
// descrizione a destra, immagine o grafica al centro sul taglio. La sceglie genera.mjs (circa un carosello su due)
export const LAYOUT = ['copertina', 'panorama', 'dato', 'ritaglio', 'verdetto'] as const;
export type Layout = (typeof LAYOUT)[number];

export const LIMITI = {
  slideMin: 6,
  slideMax: 9, // senza panorama: 9 + chiusura = 10 pagine, il massimo di Instagram (col panorama una in meno)
  pagineMax: 10,
  caratteriParola: 12,
  paroleDescrizione: 30, // testo a destra della doppia pagina iniziale
  paroleTesto: 40, // corpo Inter: massimo 40 parole per slide
  caratteriTitolo: 70,
  caratteriKicker: 48,
  caratteriNumero: 14,
  caratteriData: 24,
  caratteriCaption: 2200, // limite di Instagram
} as const;

export type Slide = {
  layout: Layout;
  kicker?: string; // Playfair corsivo, sopra il titolo
  titolo: string; // Sofia Sans Extra Condensed, maiuscolo
  evidenzia?: string[]; // parole del titolo in oro
  testo?: string; // corpo Inter, ≤ 40 parole
  data?: string; // «dato»: data sulla barra del tempo (Playfair corsivo, ardesia)
  numero?: string; // «dato»: cifra chiave (ardesia)
  cerca?: string; // copertina e ritaglio: ricerca dell'immagine su Wikimedia Commons (in inglese)
  immagine?: string; // data: URI o file locale, riempito da genera.mjs
  credito?: string; // autore · licenza dell'immagine
  parola?: string; // panorama: una parola chiave, al centro della doppia pagina quando manca la foto
  descrizione?: string; // panorama: la descrizione breve della seconda pagina
  confronto?: { numero: string; etichetta: string }; // «dato»: la cifra di paragone, per la barra a confronto
  punto?: string; // chiusura: il verdetto netto della storia, in grande (3–7 parole)
  sintesi?: string; // chiusura: l'ultima riga, una frase
};

export type Scaletta = {
  tema: string;
  slug: string;
  slide: Slide[];
  caption: string;
};
