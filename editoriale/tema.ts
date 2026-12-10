// blackden-v1 (10/12): l'unico stile ufficiale di itsblackden, condiviso da caroselli (Editoriale), Editoriale Shop e
// regole dei Reel (parole vietate). Fonte unica di colori, font, misure, limiti, parole vietate e pulizia del Markdown:
// la leggono render.mjs (pagine), genera.mjs (controlli), shop.mjs e i controlli dei Reel. Documentazione:
// .claude/skills/blackden-motion/references/stile.md.
// Solo TypeScript «cancellabile» (niente enum): si importa da .mjs con --experimental-strip-types.

export const TEMA = {
  nome: 'blackden-v1',
  marchio: 'itsblackden',
  larghezza: 1080,
  altezza: 1350,
  margine: 84,
  colori: {
    fondo: '#141416', // carta scura opaca
    testo: '#F4F1EA', // avorio
    oro: '#F5B041', // accento primario, unico: UNA parola chiave per titolo
    ardesia: '#7FA6C9', // accento secondario: solo date e numeri
  },
  font: {
    titolo: "'Sofia Sans Extra Condensed', 'Arial Narrow', sans-serif", // sempre MAIUSCOLO
    kicker: "'Playfair Display', Georgia, serif", // sempre corsivo
    corpo: "'Inter', Arial, sans-serif",
    mono: "'JetBrains Mono', monospace", // numeri, dati, metadati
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
  grana: 0.09, // opacità della grana pellicola
  rotazioneRitaglio: 1.5, // gradi, alternati + e −
} as const;

// Carosello «Parte 2 / dossier prove» (10/12): copertina → 3–4 prove (dato/ritaglio) → verdetto.
export const LAYOUT = ['copertina', 'dato', 'ritaglio', 'verdetto'] as const;
export type Layout = (typeof LAYOUT)[number];

export const LIMITI = {
  slideMin: 5,
  slideMax: 6,
  pagineMax: 6, // una slide = una pagina 1080×1350
  caratteriParola: 12,
  paroleCopertina: 10, // copertina: kicker + titolo + numero, al massimo 10 parole in tutto
  paroleTesto: 40, // corpo Inter: massimo 40 parole per slide
  grassettiMin: 1, // prove (dato/ritaglio): da 1 a 3 parole chiave in **grassetto**
  grassettiMax: 3,
  caratteriTitolo: 70,
  caratteriKicker: 48,
  caratteriNumero: 14,
  caratteriData: 24,
  caratteriCaption: 600, // didascalia del carosello
  caratteriCaptionReelMin: 200, // didascalia dei Reel
  caratteriCaptionReelMax: 350,
  hashtag: 5, // esattamente 5 hashtag mirati (più #adv se sponsorizzato)
} as const;

export type Slide = {
  layout: Layout;
  kicker?: string; // Playfair corsivo, sopra il titolo
  titolo: string; // Sofia Sans Extra Condensed, maiuscolo
  evidenzia?: string[]; // UNA sola parola del titolo in oro
  testo?: string; // corpo Inter, ≤ 40 parole
  data?: string; // «dato»: data sulla barra del tempo (Playfair corsivo, ardesia)
  numero?: string; // copertina e «dato»: cifra chiave gigante (ardesia)
  cerca?: string; // copertina, dato e ritaglio: ricerca dell'immagine su Wikimedia Commons (in inglese)
  immagine?: string; // data: URI o file locale, riempito da genera.mjs
  credito?: string; // autore · licenza dell'immagine
  parola?: string; // copertina: una parola chiave, gigante sullo sfondo
  domanda?: string; // verdetto: UNA domanda chiusa a bivio («X o Y?»), uguale alla riga 3 della didascalia
};

export type Scaletta = {
  tema: string;
  slug: string;
  slide: Slide[];
  caption: string;
  reel_collegato?: string; // titolo o link del Reel uscito il giorno prima («Parte 1»)
};

// ── Parole vietate (Reel e Caroselli: titoli, testi, didascalie, parlato) ──
export const PAROLE_VIETATE = [
  'rivoluzionario', 'fenomeno culturale', 'iconico', 'leggendario', 'immortale', 'per sempre',
  "ha segnato un'epoca", 'ridefinire', 'pietra miliare', "nell'immaginario collettivo", 'incredibile',
  'svolta epocale', 'trionfo', 'game changer', 'AI slop', 'in conclusione', 'in sintesi',
  'fatemi sapere cosa ne pensate', 'lasciate un like', 'iscrivetevi', 'oggi vi parlo di', 'allora',
] as const;
// «pazzesco» è ammesso solo come marchio della serie GOD MODE
export const PAROLE_SOLO_GOD_MODE = ['pazzesco'] as const;

const SENZA_ACCENTI = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’`]/g, "'");
const rx = (p: string) => new RegExp(`(^|[^\\p{L}])${SENZA_ACCENTI(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')}(?=$|[^\\p{L}])`, 'u');

// Le parole vietate trovate nel testo (forme base: «iconico» prende anche «iconica/iconici/iconiche»).
export function paroleVietate(testo: string, opz: { serie?: string } = {}): string[] {
  const t = SENZA_ACCENTI(String(testo || ''));
  const varianti = (p: string) => (/o$/.test(p) && !p.includes(' ') ? [p, p.slice(0, -1) + 'a', p.slice(0, -1) + 'i', p.slice(0, -1) + 'he', p.slice(0, -1) + 'e'] : [p]);
  const lista: string[] = [...PAROLE_VIETATE];
  if (!/god\s*mode/i.test(opz.serie || '')) lista.push(...PAROLE_SOLO_GOD_MODE);
  return lista.filter((p) => varianti(p).some((v) => rx(v).test(t)));
}

// ── Markdown → HTML: niente asterischi letterali nelle slide ──
// Riceve testo grezzo (non ancora escapato): fa l'escape HTML e converte **x** → <strong>, *x* → <em>; gli asterischi
// rimasti spaiati spariscono.
export function markdownHtml(testo: string): string {
  const esc = String(testo ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return esc
    .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\n]+?)\*(?=[^*\w]|$)/g, '$1<em>$2</em>')
    .replace(/\*+/g, '');
}

// Lo stesso testo senza Markdown né asterischi (didascalie e testo piano)
export function senzaMarkdown(testo: string): string {
  return String(testo ?? '').replace(/\*\*([^*\n]+?)\*\*/g, '$1').replace(/\*([^*\n]+?)\*/g, '$1').replace(/\*+/g, '');
}
