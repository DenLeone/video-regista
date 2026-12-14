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

// Area sicura delle pagine 1080×1350 (guardrail di render.mjs): il testo non esce mai da qui. Non è zone.json (quello è il 9:16).
export const AREA_SICURA = { x0: TEMA.margine, x1: TEMA.larghezza - TEMA.margine, y0: 120, y1: TEMA.altezza - 90 } as const;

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
  paroleTitolo: 12, // titoli parlati e concreti (14/12): al massimo 12 parole
  caratteriKicker: 48,
  caratteriNumero: 14,
  caratteriData: 24,
  vociElencoMin: 3, // elenco concreto («guida», «selezione»): da 3 a 4 voci secche, una riga ciascuna
  vociElencoMax: 4,
  caratteriVoceElenco: 48, // misurato (12/12): 912 px di riga, titolo in maiuscolo condensato + nota in Inter; a 48 anche il caso peggiore resta sopra i 28 px (a 56 scendeva a 24 e a volte sforava)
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
  numero?: string; // copertina e «dato»: cifra chiave gigante (ardesia). In copertina SOLO se è coerente col titolo (qualita.mjs)
  etichetta?: string; // copertina: cosa conta il numero («titoli», «anni di attesa»), legata al titolo; senza etichetta né numero nel titolo il numero non c'è
  elenco?: string[]; // «dato» e «ritaglio»: 3–4 voci secche (una riga ciascuna) al posto del testo, quando il titolo promette una guida o una selezione
  cerca?: string; // copertina, dato e ritaglio: ricerca dell'immagine su Wikimedia Commons (in inglese)
  immagine?: string; // data: URI o file locale, riempito da genera.mjs
  credito?: string; // autore · licenza dell'immagine
  parola?: string; // copertina: parola chiave opzionale
  confronto?: { numero: string; etichetta: string }; // «dato»: cifra di paragone per la barra a confronto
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
    .replace(/\*\*([^*\n]+?)\*\*/g, (m: string, dentro: string, pos: number, tutto: string) => evidenziaPulita(dentro, tutto.slice(pos + m.length, pos + m.length + 8)))
    .replace(/(^|[^*\w])\*([^*\n]+?)\*(?=[^*\w]|$)/g, '$1<em>$2</em>')
    .replace(/\*+/g, '');
}

// Il rettangolo oro non ingloba la punteggiatura: «**9.000 animali.**» → «<strong>9.000 animali</strong>.»
// (anche le virgolette di apertura restano fuori; i punti dentro un numero, come «9.000», restano dentro). Il testo qui è già escapato.
const APERTURA = /^(?:[«“„(\[\s]|&quot;)+/u;
const CHIUSURA = /(?:&quot;|(?<!&#?\w+);|[.,:!?»”…)\]\s])+$/u;
export function evidenziaPulita(dentro: string, seguito = ''): string {
  const prima = (dentro.match(APERTURA) || [''])[0];
  const resto = dentro.slice(prima.length);
  const dopo = (resto.match(CHIUSURA) || [''])[0];
  const nucleo = resto.slice(0, resto.length - dopo.length);
  // punteggiatura attaccata all'evidenziato («Russo,»): la classe `pt` toglie il padding a destra, così non resta uno spazio prima della virgola
  const attaccata = /^[^\s]/.test(dopo) || (!dopo && /^(?:&quot;|[.,;:!?»”…)\]])/u.test(seguito)); // dentro l'evidenziato o subito fuori, prima dello spazio
  return nucleo ? `${prima}<strong${attaccata ? ' class="pt"' : ''}>${nucleo}</strong>${dopo}` : dentro;
}

// Lo stesso testo senza Markdown né asterischi (didascalie e testo piano)
export function senzaMarkdown(testo: string): string {
  return String(testo ?? '').replace(/\*\*([^*\n]+?)\*\*/g, '$1').replace(/\*([^*\n]+?)\*/g, '$1').replace(/\*+/g, '');
}

// ── Hashtag e didascalie (Reel e Caroselli) ──
// vietati gli hashtag generici: portano solo pubblico a caso
export const HASHTAG_VIETATI = ['viral', 'fyp', 'foryou', 'foryoupage', 'perte', 'perteee', 'content', 'explore', 'instagood', 'reels'] as const;

// «#Sony Walkman», «sony_walkman», «#sony» → «#sonywalkman», «#sony_walkman», «#sony»; via doppioni e generici
export function pulisciHashtag(lista: unknown): string[] {
  const arr = Array.isArray(lista) ? lista : String(lista || '').split(/[\s,]+/);
  const fuori: string[] = [];
  for (const h of arr) {
    const t = String(h || '').replace(/^#+/, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '');
    if (t && !(HASHTAG_VIETATI as readonly string[]).includes(t) && !fuori.includes(`#${t}`)) fuori.push(`#${t}`);
  }
  return fuori;
}

// la domanda chiusa: «sì o no?» o «X o Y?» (una sola, con il punto di domanda)
export const domandaChiusa = (d: string) => {
  const t = String(d || '').trim();
  return /\?$/.test(t) && (t.match(/\?/g) || []).length === 1 && /\s(o|oppure)\s/i.test(t);
};

// la domanda chiusa di un Reel: anche sì/no («Lo compreresti?»), mai aperta («Cosa ne pensate?»)
const APERTE = /^(che|cosa|come|perch[eé]|quale|quali|quanto|quanti|quanta|quante|chi|dove|quando)(?![\p{L}])/iu;
export const domandaSiNo = (d: string) => {
  const t = String(d || '').trim();
  return domandaChiusa(t) || (/\?$/.test(t) && (t.match(/\?/g) || []).length === 1 && !APERTE.test(t.replace(/^[^\p{L}]+/u, '')));
};

// La didascalia del carosello «Parte 2» (5 righe, ≤ 600 caratteri): 1. la tesi detta da creator (dal 14/12 niente «Ieri il reel, oggi le prove»);
// 2. il numero chiave; 3. la domanda-bivio (uguale alla slide finale); 4. «Fonte: …» (una sola); 5. 5 hashtag.
export function captionCarosello(c: { tesi?: string; numero?: string; domanda?: string; fonte?: string; hashtag?: string[] }): string {
  const riga = (s?: string) => senzaMarkdown(String(s || '')).replace(/\s+/g, ' ').trim();
  const tag = pulisciHashtag(c.hashtag).slice(0, LIMITI.hashtag).join(' ');
  const righe = [riga(c.tesi), riga(c.numero), riga(c.domanda), c.fonte ? `Fonte: ${riga(c.fonte).replace(/^fonte:\s*/i, '')}` : '', tag];
  return righe.filter(Boolean).join('\n');
}

// Errori della didascalia di un Reel (vuoto = va bene): 200–350 caratteri, ultima riga di testo = UNA domanda
// chiusa, esattamente 5 hashtag mirati (+ #adv in testa se sponsorizzato), niente parole vietate.
export function validaCaptionReel(caption: string, opz: { serie?: string; sponsorizzato?: boolean; carosello?: boolean } = {}): string[] {
  const e: string[] = [];
  const c = String(caption || '').trim();
  const tag = c.match(/#[\p{L}\p{N}_]+/gu) || [];
  const testo = c.replace(/#[\p{L}\p{N}_]+/gu, '').trim();
  if (c.length < LIMITI.caratteriCaptionReelMin || c.length > LIMITI.caratteriCaptionReelMax)
    e.push(`didascalia di ${c.length} caratteri (da ${LIMITI.caratteriCaptionReelMin} a ${LIMITI.caratteriCaptionReelMax})`);
  const mirati = tag.filter((t) => t.toLowerCase() !== '#adv');
  if (mirati.length !== LIMITI.hashtag) e.push(`servono esattamente ${LIMITI.hashtag} hashtag mirati, sono ${mirati.length}`);
  const generici = mirati.filter((t) => (HASHTAG_VIETATI as readonly string[]).includes(t.slice(1).toLowerCase()));
  if (generici.length) e.push(`hashtag generici vietati: ${generici.join(' ')}`);
  if (opz.sponsorizzato && tag[0]?.toLowerCase() !== '#adv') e.push('sponsorizzato: #adv va per primo');
  const righe = testo.split('\n').map((r) => r.trim()).filter(Boolean);
  const ultima = righe.filter((r) => !/le prove nel carosello di domani/i.test(r)).pop() || '';
  if (!domandaSiNo(ultima.replace(/.*[.!]\s+/, ''))) e.push('l\'ultima riga deve essere UNA domanda chiusa (sì/no o X/Y)');
  if (opz.carosello && !/le prove nel carosello di domani/i.test(testo)) e.push('manca «le prove nel carosello di domani»');
  const v = paroleVietate(testo, { serie: opz.serie });
  if (v.length) e.push(`parole vietate: ${v.join(', ')}`);
  return e;
}

// Le 3 serie fisse dei Reel (blackden-v1, 10/12): un solo obiettivo metrico per serie, mai mescolare salvataggi e commenti
export const SERIE = {
  'GOD MODE': { durata: [30, 40], obiettivo: 'salvataggi + follow', chiusura: '«Salvalo, ti serve quando…» + «domani la prossima»; vietata ogni domanda di opinione' },
  'FERMATELO': { durata: [80, 135], obiettivo: 'commenti + repost', chiusura: 'bivio secco «o X o Y — da che parte stai?» + 3 risposte pronte per i commenti' },
  'VALE I SOLDI?': { durata: [25, 55], obiettivo: 'commenti + verdetto', chiusura: 'verdetto ripetuto + bivio («lo compreresti o è una truffa legalizzata?»)' },
} as const;
export type Serie = keyof typeof SERIE;

// «Serie: god mode», «serie: Vale i soldi», «Serie: fermatelo!» → nome ufficiale; null se il brief non la dice
export function serieDalBrief(brief: string): Serie | null {
  const m = /serie\s*:\s*([^\n.,;]+)/i.exec(String(brief || ''));
  if (!m) return null;
  const n = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
  return (Object.keys(SERIE) as Serie[]).find((s) => n(s) === n(m[1])) || null;
}

// il Reel ha un carosello «Parte 2» collegato? («Carosello: sì» nel brief)
export const conCarosello = (brief: string) => /carosello\s*:\s*(s[iì]|yes|domani)/i.test(String(brief || ''));
