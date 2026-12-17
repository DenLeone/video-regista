// Sottotitoli a 3 livelli (16/12, stile `blackden-gerarchia-v1`, displayMode `gerarchia-3`): tipografia piatta alla @thechrishein
// adattata al 9:16 1080×1920. Modulo puro (niente React, niente file): lo usano adatta-regia (props), regista (finestre della
// maschera, classificazione AI) e il componente src/stili/GerarchiaCue.tsx.
// - Livello 1: UNA parola chiave gigante (max 2), Inter bold minuscolo, dietro testa e spalle (maschera persona) o nella zona libera.
// - Livello 2: le altre parole di contenuto, Inter bold 72–84 px, sulla riga mista bassa (baseline 72–78%).
// - Livello 3: parole vuote e ausiliari, Inter regular/medium 52–60 px, sulla stessa riga mista (o sulla seconda riga a sinistra).
// Zone (zone.json, si possono solo stringere): cima ≥ 240, niente oltre x 864 nella fascia y 45–80% (icone IG/TikTok), niente sotto 1530.

export const GERARCHIA = {
  W: 1080,
  H: 1920,
  maxParoleBlocco: 9,
  paroleBloccoIdeali: 7,
  pausaBloccoSec: 0.45,
  // Livello 1
  l1MaxLarghezza: 896, // 83% del fotogramma: 32 px di margine per lato dentro la zona sicura (60–1020)
  l1CapMin: 200,
  l1CapMax: 240, // 17/12: era 260, «staccare» arrivava troppo vicino ai bordi
  l1Margine: 32, // margine dai bordi della zona sicura (cima 240, lati 60/1020, fondo 1530) per la parola gigante
  l1CapPavimento: 110, // parole italiane lunghe
  l1BaselineMin: 0.22,
  l1BaselineMax: 0.3,
  tracking: -0.02,
  interlinea: 0.95,
  // riga mista (livelli 2 e 3)
  l2FontSize: 78,
  l2FontMin: 72,
  l3FontSize: 56,
  l3FontMin: 52,
  rigaBaseline: 0.72,
  rigaBaselineMax: 0.78,
  rigaX: 84,
  // zone
  cimaMin: 240,
  fondoMax: 1530,
  xMin: 60,
  xMax: 1020,
  iconeX: 864, // 80%: colonna delle icone a destra…
  iconeY0: 0.45 * 1920, // …tra y 45% e 80%
  iconeY1: 0.8 * 1920,
  margineViso: 24,
  // tempi
  snapTaglioSec: 0.2,
  entrataMs: 150, // livelli 1–2: dissolvenza + scala 97% → 100%
  entrataL3Ms: 80,
} as const;

export const AZZURRO_TECH = '#7EC8F7';
export const BIANCO = '#FFFFFF';
// Proporzioni di Inter (unità em): altezza delle maiuscole, ascendenti (l, d, b, h, k) e discendenti (g, p, q, y)
export const INTER_CAP = 0.727;
const INTER_ASC = 0.77; // ascendente misurato (0,757) + margine per l’antialiasing: la «l» restava 2 px sopra y 240
const INTER_DISC = 0.24;

export type Livello = 1 | 2 | 3;
export type Accento = 'arancione' | 'azzurro' | null;
export type ParolaIn = { text: string; startSec: number; endSec: number };
export type ParolaBlocco = ParolaIn & { testo: string; originale: string };
export type Blocco = { parole: ParolaBlocco[]; startSec: number; endSec: number };
export type Classificazione = { chiave: number[]; livelli: Livello[]; accento: { indice: number; colore: Exclude<Accento, null> } | null };
export type Box = { alto: number; basso: number; sx: number; dx: number };
export type Rect = { x: number; y: number; w: number; h: number };

// ---------------------------------------------------------------- testo

// numeri sempre in cifre. «uno» (articolo) e «sei» (verbo essere) restano parole
const NUMERI: Record<string, string> = {
  due: '2', tre: '3', quattro: '4', cinque: '5', sette: '7', otto: '8', nove: '9', dieci: '10', undici: '11', dodici: '12',
  quindici: '15', venti: '20', trenta: '30', quaranta: '40', cinquanta: '50', cento: '100', mille: '1000',
  two: '2', three: '3', four: '4', five: '5', seven: '7', eight: '8', nine: '9', ten: '10', twenty: '20', hundred: '100',
};

/** Minuscolo, niente punteggiatura (restano gli apostrofi, ’ → '), numeri in cifre. Vuoto = solo punteggiatura. */
export function normalizzaParola(w: string): string {
  const s = String(w ?? '')
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/[^\p{L}\p{N}']+/gu, '')
    .replace(/^'+/, ''); // apostrofo iniziale no, finale sì (po', be')
  return NUMERI[s] ?? s;
}

// parole vuote e ausiliari (livello 3): articoli, preposizioni, congiunzioni, pronomi atoni, essere/avere/fare/stare
const VUOTE = new Set(
  `il lo la i gli le l' un uno una un' di a da in con su per tra fra del dello della dei degli delle al allo alla ai agli alle
  dal dallo dalla dai dagli dalle nel nello nella nei negli nelle sul sullo sulla sui sugli sulle col coi d' e ed o od ma però se
  che chi cui non né anche pure poi quindi così come quando dove mentre perché perche mi ti si ci vi ne me te se lo gli
  io tu lui lei noi voi loro mio mia miei mie tuo tua suo sua nostro questo questa questi queste quello quella quelli quelle
  è e' sono sei siamo siete era erano sarà sarebbe stato stata essere ho hai ha abbiamo avete hanno avevo aveva avere
  fa fai fanno fare sto sta stai stanno molto più piu già gia ancora solo tutto tutti tutta tutte qui qua lì li là la c'è
  c'era c' dell' all' dall' nell' sull' quest' quell' cos' com' dov' ecco proprio cioè ok tipo
  the a an of to in on at for with by from and or but if that this these those it its is are was were be been am i you he she
  we they my your our his her their me him us them do does did have has had so not no just very really than then there here`
    .split(/\s+/)
    .filter(Boolean),
);
export function eVuota(t: string): boolean {
  return VUOTE.has(t) || (/'$/.test(t) && t.length <= 5);
}

// termini AI/tech (azzurro, solo questi)
const TECH = new Set(
  `ai ia claude chatgpt gpt gemini openai anthropic llm prompt prompts agente agenti agent agents bot chatbot modello modelli
  algoritmo algoritmi app api codice code software hardware cpu gpu chip robot automazione automatizzare cloud server
  intelligenza artificiale machine learning dataset token android ios iphone pc laptop computer tech wifi bluetooth usb
  midjourney copilot cursor whisper python javascript nvidia apple google meta tesla`
    .split(/\s+/)
    .filter(Boolean),
);
export function eTech(t: string): boolean {
  return TECH.has(t.replace(/^l'|^un'|^dell'|^all'/, ''));
}

// richiami all'azione e concetti chiave (arancione .blackden)
const CTA = new Set(
  `segui seguimi salva salvalo commenta condividi link iscriviti compra prova scarica gratis gratuito follow save comment share
  subscribe free attenzione errore sbagliato vietato mai segreto trucco truffa`
    .split(/\s+/)
    .filter(Boolean),
);
const eNumero = (t: string) => /^\d/.test(t);

// ---------------------------------------------------------------- blocchi

/**
 * Divide le parole in blocchi da max 9 (ideale ≤ 7). Si chiude dopo un punto (.!?), dopo una pausa lunga, dopo una virgola
 * quando il blocco ha già 6 parole, a 9 parole sempre. Le parole di sola punteggiatura spariscono.
 */
export function dividiInBlocchi(words: ParolaIn[], opz: { max?: number; ideale?: number; pausa?: number } = {}): Blocco[] {
  const max = Math.max(2, Math.min(GERARCHIA.maxParoleBlocco, opz.max ?? GERARCHIA.maxParoleBlocco));
  const ideale = Math.min(max, opz.ideale ?? GERARCHIA.paroleBloccoIdeali);
  const pausa = opz.pausa ?? GERARCHIA.pausaBloccoSec;
  const blocchi: Blocco[] = [];
  let cur: ParolaBlocco[] = [];
  const chiudi = () => {
    if (cur.length) blocchi.push({ parole: cur, startSec: cur[0].startSec, endSec: cur[cur.length - 1].endSec });
    cur = [];
  };
  const lista = [...(words || [])].sort((a, b) => a.startSec - b.startSec);
  lista.forEach((w, i) => {
    const testo = normalizzaParola(w.text);
    if (!testo) return;
    cur.push({ ...w, testo, originale: w.text });
    const raw = String(w.text).trim();
    const dopo = lista[i + 1];
    const buco = dopo ? dopo.startSec - w.endSec : Infinity;
    const fineFrase = /[.!?…]["»”)]*$/.test(raw);
    const virgola = /[,;:]["»”)]*$/.test(raw);
    if (cur.length >= max || buco > pausa || (fineFrase && cur.length >= 2) || (virgola && cur.length >= ideale - 1) || cur.length >= ideale + 1) chiudi();
  });
  chiudi();
  return blocchi;
}

// ---------------------------------------------------------------- classificazione

/**
 * Classificazione deterministica (fallback dell'AI e test): parole vuote → 3; chiave = il numero (col sostantivo dopo, «100 euro»)
 * o la parola di contenuto più lunga, preferendo un termine tech o un richiamo; il resto del contenuto → 2.
 * Accento (max 1): azzurro se la chiave (o, se no, una parola) è tech; arancione se la chiave è un numero o un richiamo; se no niente.
 */
export function classificaBlocco(parole: { testo: string }[]): Classificazione {
  const n = parole.length;
  const t = parole.map((p) => p.testo);
  const contenuto = t.map((x, i) => (!eVuota(x) ? i : -1)).filter((i) => i >= 0);
  const candidati = contenuto.length ? contenuto : t.map((_, i) => i);
  const punteggio = (i: number) => (eNumero(t[i]) ? 1000 : 0) + (CTA.has(t[i]) ? 500 : 0) + (eTech(t[i]) ? 300 : 0) + t[i].replace(/'/g, '').length;
  let k = candidati[0];
  for (const i of candidati) if (punteggio(i) > punteggio(k)) k = i;
  const chiave = [k];
  if (eNumero(t[k]) && k + 1 < n && !eVuota(t[k + 1]) && !eNumero(t[k + 1])) chiave.push(k + 1);
  const livelli: Livello[] = t.map((x, i) => (chiave.includes(i) ? 1 : eVuota(x) ? 3 : 2));
  let accento: Classificazione['accento'] = null;
  const tech = chiave.find((i) => eTech(t[i])) ?? t.findIndex((x, i) => livelli[i] === 2 && eTech(x));
  if (tech != null && tech >= 0) accento = { indice: tech, colore: 'azzurro' };
  else if (eNumero(t[k]) || CTA.has(t[k])) accento = { indice: k, colore: 'arancione' };
  return { chiave, livelli, accento };
}

/**
 * Valida la risposta dell'AI per un blocco (schema rigido): `chiave` 1–2 indici contigui, `livelli` uno per parola (1 solo sulla
 * chiave), `accento` null o {indice, colore}. L'azzurro vale solo su un termine tech: altrimenti l'accento si toglie.
 * Qualsiasi altra cosa → null (si usa classificaBlocco).
 */
export function validaClassificazioneAI(parole: { testo: string }[], r: unknown): Classificazione | null {
  if (!r || typeof r !== 'object') return null;
  const o = r as Record<string, unknown>;
  const n = parole.length;
  const chiave = o.chiave;
  if (!Array.isArray(chiave) || chiave.length < 1 || chiave.length > 2) return null;
  if (!chiave.every((i) => Number.isInteger(i) && i >= 0 && i < n)) return null;
  const ch = [...(chiave as number[])].sort((a, b) => a - b);
  if (ch.length === 2 && ch[1] !== ch[0] + 1) return null;
  const liv = o.livelli;
  if (!Array.isArray(liv) || liv.length !== n || !liv.every((l) => l === 1 || l === 2 || l === 3)) return null;
  if (!liv.every((l, i) => (l === 1) === ch.includes(i))) return null;
  let accento: Classificazione['accento'] = null;
  if (o.accento != null) {
    const a = o.accento as Record<string, unknown>;
    if (typeof a !== 'object' || !Number.isInteger(a.indice) || (a.indice as number) < 0 || (a.indice as number) >= n) return null;
    if (a.colore !== 'arancione' && a.colore !== 'azzurro') return null;
    accento = { indice: a.indice as number, colore: a.colore };
    if (accento.colore === 'azzurro' && !eTech(parole[accento.indice].testo)) accento = null;
  }
  return { chiave: ch, livelli: liv as Livello[], accento };
}

/** Testo da mandare all'AI per un elenco di blocchi (indici delle parole e schema JSON atteso). */
export function promptClassificazione(blocchi: { parole: { testo: string }[] }[]): string {
  const righe = blocchi.map((b, i) => `${i}: ${b.parole.map((p, j) => `${j}=${p.testo}`).join(' ')}`).join('\n');
  return [
    'Sottotitoli a 3 livelli. Per ogni blocco scegli UNA parola chiave (max 2 contigue, es. numero + sostantivo) = livello 1,',
    'le altre parole di contenuto = livello 2, articoli/preposizioni/congiunzioni/ausiliari = livello 3.',
    'Accento: al massimo uno per blocco e MAI sulla parola chiave (la parola gigante resta bianca); "azzurro" solo per termini AI/tech, "arancione" per un invito all\'azione;',
    'la maggior parte dei blocchi NON ha accento (null).',
    'Rispondi SOLO con JSON: {"blocchi":[{"chiave":[indici],"livelli":[1|2|3 per ogni parola],"accento":null|{"indice":n,"colore":"arancione"|"azzurro"}}]}',
    'nello stesso ordine dei blocchi.',
    righe,
  ].join('\n');
}

// ---------------------------------------------------------------- misure

// larghezze di Inter (em, senza tracking), tenute un po' larghe: misurato in eccesso il testo non esce mai dalla zona
const LARGH_BOLD: Record<string, number> = {
  a: 0.58, b: 0.62, c: 0.56, d: 0.62, e: 0.59, f: 0.39, g: 0.62, h: 0.61, i: 0.28, j: 0.28, k: 0.58, l: 0.28, m: 0.92,
  n: 0.61, o: 0.61, p: 0.62, q: 0.62, r: 0.41, s: 0.54, t: 0.39, u: 0.61, v: 0.58, w: 0.84, x: 0.57, y: 0.58, z: 0.54,
  "'": 0.26, ' ': 0.27,
};
const LARGH_CIFRA = 0.63;
const DIACRITICI = /[̀-ͯ]/g;
function emCarattere(c: string, peso: number): number {
  const base = c.normalize('NFD').replace(DIACRITICI, '');
  const w = /\d/.test(base) ? LARGH_CIFRA : LARGH_BOLD[base] ?? 0.62;
  return peso >= 600 ? w : w * 0.94; // regular/medium un po' più stretto del bold
}

/** Larghezza in px di un testo in Inter (tracking in em, -0.02 = -2%). */
export function larghezzaTesto(testo: string, fontSize: number, peso = 700, tracking: number = GERARCHIA.tracking): number {
  const chars = [...testo];
  const em = chars.reduce((s, c) => s + emCarattere(c, peso) + tracking, 0);
  return Math.max(0, em * fontSize);
}

export type AdattaL1 = { fontSize: number; cap: number; righe: string[]; larghezza: number; altezza: number; sottoPavimento: boolean };

/**
 * Corpo della parola gigante: altezza delle maiuscole tra 200 e 260 px quando ci sta, mai oltre l'85% del fotogramma (918 px).
 * Parole lunghe: si scende fino a 110 px di maiuscola; due parole che non ci stanno vanno su due righe. Sotto 110 px solo se
 * neanche così ci sta (la larghezza vince, `sottoPavimento: true`).
 */
export function adattaL1(testo: string, opz: { maxLarghezza?: number; capMax?: number; maxAltezza?: number } = {}): AdattaL1 {
  const maxW = opz.maxLarghezza ?? GERARCHIA.l1MaxLarghezza;
  const capMax = opz.capMax ?? GERARCHIA.l1CapMax;
  const fontMax = capMax / INTER_CAP;
  const misura = (righe: string[]) => {
    const em = Math.max(...righe.map((r) => larghezzaTesto(r, 1)));
    let fs = Math.min(fontMax, maxW / Math.max(em, 0.01));
    const alt = (f: number) => f * (INTER_ASC + INTER_DISC) + (righe.length - 1) * f * GERARCHIA.interlinea;
    if (opz.maxAltezza && alt(fs) > opz.maxAltezza) fs = opz.maxAltezza / (alt(1));
    fs = Math.floor(fs);
    return { fontSize: fs, cap: Math.round(fs * INTER_CAP), righe, larghezza: Math.round(em * fs), altezza: Math.round(alt(fs)) };
  };
  const parole = testo.split(' ').filter(Boolean);
  let r = misura([parole.join(' ')]);
  if (parole.length === 2 && r.cap < GERARCHIA.l1CapMin) {
    const due = misura(parole);
    if (due.cap > r.cap) r = due;
  }
  return { ...r, sottoPavimento: r.cap < GERARCHIA.l1CapPavimento };
}

// ---------------------------------------------------------------- geometria

export function interseca(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
const daBox = (b: Box): Rect => ({ x: b.sx, y: b.alto, w: b.dx - b.sx, h: b.basso - b.alto });

/** Ingombro della persona dal viso: capelli (35% del viso sopra), testa e spalle fino in fondo al fotogramma (largo 2,2 volte il viso). */
export function soggettoDalViso(viso: Box | null, H: number = GERARCHIA.H, W: number = GERARCHIA.W): Box | null {
  if (!viso) return null;
  const lw = viso.dx - viso.sx;
  return { alto: Math.max(0, viso.alto - 0.35 * (viso.basso - viso.alto)), basso: H, sx: Math.max(0, viso.sx - 0.6 * lw), dx: Math.min(W, viso.dx + 0.6 * lw) };
}

/** Rettangolo occupato dal livello 1 con la baseline (della prima riga) a `baseline` e il bordo sinistro a `x`. */
export function rectL1(a: AdattaL1, x: number, baseline: number): Rect {
  const y = baseline - a.fontSize * INTER_ASC;
  return { x, y, w: a.larghezza, h: a.altezza };
}

/** La riga dei livelli 2–3 in questa fascia y deve restare a sinistra della colonna delle icone (x ≤ 864 tra y 45% e 80%). */
function limiteDestro(y0: number, y1: number): number {
  return y1 > GERARCHIA.iconeY0 && y0 < GERARCHIA.iconeY1 ? GERARCHIA.iconeX : GERARCHIA.xMax;
}

export type PostoL1 = { x: number; baseline: number; fontSize: number; cap: number; righe: string[]; larghezza: number; modo: 'dietro' | 'sopra' | 'lato' | 'libero' | 'scuro'; rect: Rect };

/**
 * Livello 1 sul parlato. Baseline al 22–30% (cima della parola sempre ≥ y 240), centrato.
 * - Con la maschera: resta lì anche se tocca testa e spalle (la persona gli passa davanti), `modo: 'dietro'`.
 * - Senza maschera (soggetto trovato ma ritaglio no): sopra la testa se ci sta con almeno 110 px di maiuscola, se no di lato
 *   (dal lato più largo), se no il più grande dei due rimpiccioliti. Mai sopra il viso.
 * - Senza soggetto: al solito posto, `modo: 'libero'`.
 */
export function postoL1(testo: string, soggetto: Box | null, conMaschera: boolean): PostoL1 {
  const G = GERARCHIA;
  const base = (a: AdattaL1, modo: PostoL1['modo'], x?: number, baseline?: number): PostoL1 => {
    const bl = baseline ?? Math.ceil(Math.max(G.H * G.l1BaselineMin, G.cimaMin + G.l1Margine + a.fontSize * INTER_ASC));
    const xx = x ?? Math.round((G.W - a.larghezza) / 2);
    return { x: Math.round(xx), baseline: Math.round(bl), fontSize: a.fontSize, cap: a.cap, righe: a.righe, larghezza: a.larghezza, modo, rect: rectL1(a, xx, bl) };
  };
  const a = adattaL1(testo);
  const centro = base(a, 'libero');
  if (!soggetto) return centro;
  if (!interseca(centro.rect, daBox(soggetto))) return { ...centro, modo: conMaschera ? 'dietro' : 'libero' };
  if (conMaschera) return { ...centro, modo: 'dietro' };
  // sopra la testa: tra y 240 e la testa (meno il margine)
  const spazioSopra = soggetto.alto - G.margineViso - G.cimaMin - G.l1Margine;
  const sopra = spazioSopra > 40 ? adattaL1(testo, { maxAltezza: spazioSopra }) : null;
  const pSopra = sopra ? base(sopra, 'sopra', undefined, G.cimaMin + G.l1Margine + sopra.fontSize * INTER_ASC) : null;
  if (pSopra && !sopra!.sottoPavimento) return pSopra;
  // di lato: dal lato più largo, nella fascia alta
  const sx = soggetto.sx - G.margineViso - G.xMin;
  const dx = G.xMax - (soggetto.dx + G.margineViso);
  const largo = Math.max(sx, dx);
  const lato = largo > 60 ? adattaL1(testo, { maxLarghezza: Math.min(G.l1MaxLarghezza, largo) }) : null;
  const pLato = lato
    ? base(lato, 'lato', sx >= dx ? soggetto.sx - G.margineViso - lato.larghezza : soggetto.dx + G.margineViso)
    : null;
  const scelte = [pSopra, pLato].filter((p): p is PostoL1 => Boolean(p) && !interseca(p!.rect, daBox(soggetto)));
  if (!scelte.length) return { ...centro, modo: 'libero' }; // soggetto che riempie tutto: niente posto libero
  return scelte.sort((p, q) => q.cap - p.cap)[0];
}

// ---------------------------------------------------------------- B-roll: zona libera più scura

export type Luce = { righe: number; colonne: number; valori: number[] }; // griglia di grigi 0–255 del fotogramma (righe × colonne)

/** Luminanza media (0–255) della griglia dentro un rettangolo in px del fotogramma 1080×1920. */
export function luceMedia(luce: Luce, r: Rect, W: number = GERARCHIA.W, H: number = GERARCHIA.H): number {
  let s = 0, n = 0;
  for (let i = 0; i < luce.righe; i++) {
    for (let j = 0; j < luce.colonne; j++) {
      const cella = { x: (j * W) / luce.colonne, y: (i * H) / luce.righe, w: W / luce.colonne, h: H / luce.righe };
      if (interseca(cella, r)) { s += luce.valori[i * luce.colonne + j]; n++; }
    }
  }
  return n ? s / n : 0;
}

export const LUCE_TROPPO_CHIARA = 175;

// ---------------------------------------------------------------- fusione della parola gigante (17/12)
// Livello 1: mai arancione. Bianco pieno (`solido`) alternato a una fusione col fondo (mix-blend-mode CSS: il render è
// Remotion/Chrome, che fonde da sé anche i bordi con l'alfa del testo, quindi niente passaggi ffmpeg). La persona sta sopra.
export type FusioneModo = 'solido' | 'overlay' | 'softlight' | 'exclusion' | 'burn_scuro';
export const FUSIONE_MODI: FusioneModo[] = ['solido', 'overlay', 'softlight', 'exclusion', 'burn_scuro'];
export const FUSIONI: Record<FusioneModo, { colore: string; css: string; opacita: number }> = {
  solido: { colore: '#FFFFFF', css: 'normal', opacita: 1 },
  overlay: { colore: '#FFFFFF', css: 'overlay', opacita: 1 },
  softlight: { colore: '#FFFFFF', css: 'soft-light', opacita: 1 },
  // 17/12: exclusion un filo smorzata (tono neutro e opacità) contro l'effetto neon sul parlato scuro: il cambio colore col fondo resta
  exclusion: { colore: '#E0E0DC', css: 'exclusion', opacita: 0.88 },
  burn_scuro: { colore: '#2B2B2D', css: 'multiply', opacita: 1 },
};
/** Di base (Denis, 17/12): domina exclusion, alternata a softlight. `solido` e `burn_scuro` entrano solo come ricaduta della guardia. */
export const FUSIONE_SEQUENZA_BASE: FusioneModo[] = ['exclusion', 'exclusion', 'softlight'];
/** Sopra questa luce media (0–255) dietro la parola il fondo è «chiaro»: se la parola bianca o fusa si legge poco, testo scuro. */
export const LUCE_FONDO_CHIARO = 150;
/** Differenza minima di luminosità (0–1) tra parola e fondo, e quota massima di celle sotto soglia nella zona della parola. */
export const FUSIONE_SOGLIA = 0.25;
/** Le fusioni «tono su tono» (overlay, soft-light col bianco) per natura staccano meno: soglia più bassa, sempre sopra «sparisce». */
export const FUSIONE_SOGLIE: Record<FusioneModo, number> = { solido: 0.35, overlay: 0.3, softlight: 0.18, exclusion: 0.25, burn_scuro: 0.35 };
export const FUSIONE_CELLE_DEBOLI = 0.25;
export type FusioneConfig = {
  /** ordine delle modalità per blocco (si ripete). */
  sequenza?: FusioneModo[];
  /** opacità della parola fusa (0,2–1). */
  opacita?: number;
  /** scelte a mano per indice di blocco (dal JSON intermedio): modalità e/o parola chiave (indici contigui, max 2). */
  scelte?: Record<number, { modo?: FusioneModo; opacita?: number; chiave?: number[] }>;
};
export type Fusione = {
  modo: FusioneModo;
  /** modalità voluta prima della guardia di leggibilità (uguale a `modo` se non è scattata). */
  richiesta: FusioneModo;
  colore: string;
  css: string;
  opacita: number;
  /** luminosità media 0–255 dietro la parola (null = non misurata) e differenza stimata 0–1 con la modalità scelta. */
  luce: number | null;
  contrasto: number | null;
  motivo?: string;
};

/** Luminosità (0–1) della parola dopo la fusione col fondo `b` (0–1), colore della parola `f` (0–1), formule W3C compositing. */
export function uscitaFusione(modo: FusioneModo, b: number, f: number, opacita = 1): number {
  let r: number;
  switch (modo) {
    case 'overlay': r = b < 0.5 ? 2 * b * f : 1 - 2 * (1 - b) * (1 - f); break;
    case 'softlight': {
      const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
      r = f <= 0.5 ? b - (1 - 2 * f) * b * (1 - b) : b + (2 * f - 1) * (d - b);
      break;
    }
    case 'exclusion': r = b + f - 2 * b * f; break;
    case 'burn_scuro': r = b * f; break; // multiply
    default: r = f;
  }
  return b + opacita * (r - b);
}
const lumHex = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};
/** Differenza media (0–1) e quota di celle deboli tra parola fusa e fondo, sulle celle di luce sotto il rettangolo. */
export function contrastoFusione(modo: FusioneModo, luce: Luce, r: Rect, opacita = 1, W: number = GERARCHIA.W, H: number = GERARCHIA.H) {
  const f = lumHex(FUSIONI[modo].colore);
  let somma = 0, n = 0, deboli = 0, luceSomma = 0;
  for (let i = 0; i < luce.righe; i++) {
    for (let j = 0; j < luce.colonne; j++) {
      const cella = { x: (j * W) / luce.colonne, y: (i * H) / luce.righe, w: W / luce.colonne, h: H / luce.righe };
      if (!interseca(cella, r)) continue;
      const b = luce.valori[i * luce.colonne + j] / 255;
      const d = Math.abs(uscitaFusione(modo, b, f, opacita) - b);
      somma += d; luceSomma += b * 255; n++;
      if (d < FUSIONE_SOGLIE[modo]) deboli++;
    }
  }
  return n ? { contrasto: somma / n, deboli: deboli / n, luce: luceSomma / n, soglia: FUSIONE_SOGLIE[modo] } : null;
}

/**
 * Sceglie la fusione del blocco `bi` e applica la guardia di leggibilità (contrasto sulle celle di luce dietro la parola):
 * - la modalità voluta resta se stacca abbastanza dal fondo (exclusion su un muro chiaro resta, se il suo contrasto è buono);
 * - se no, su fondo chiaro (luce > LUCE_FONDO_CHIARO) testo antracite `burn_scuro`; su fondo non chiaro bianco pieno `solido`;
 * - senza luce misurata: `solido`. Il motivo di ogni ricaduta resta nel JSON, con modalità voluta, applicata e opacità.
 */
export function scegliFusione(bi: number, rect: Rect, luce: Luce | null, cfg: FusioneConfig = {}): Fusione {
  const sc = cfg.scelte?.[bi];
  const seq = cfg.sequenza?.length ? cfg.sequenza : FUSIONE_SEQUENZA_BASE;
  const richiesta = sc?.modo && FUSIONE_MODI.includes(sc.modo) ? sc.modo : seq[bi % seq.length];
  // opacità: scelta a mano, poi quella dello stile (vale per le fusioni tono su tono), poi quella di base della modalità
  const op = (modo: FusioneModo) => (modo === 'solido' || modo === 'burn_scuro' ? 1 : Math.min(1, Math.max(0.2, sc?.opacita ?? cfg.opacita ?? FUSIONI[modo].opacita)));
  const fai = (modo: FusioneModo, m: ReturnType<typeof contrastoFusione>, motivo?: string): Fusione => ({
    modo, richiesta, colore: FUSIONI[modo].colore, css: FUSIONI[modo].css, opacita: op(modo),
    luce: m ? Math.round(m.luce) : null, contrasto: m ? +m.contrasto.toFixed(2) : null, ...(motivo ? { motivo } : {}),
  });
  if (!luce) return fai('solido', null, richiesta === 'solido' ? undefined : 'luce non misurata: bianco pieno');
  const ok = (m: ReturnType<typeof contrastoFusione>) => Boolean(m) && (m as NonNullable<typeof m>).contrasto >= (m as NonNullable<typeof m>).soglia && (m as NonNullable<typeof m>).deboli <= FUSIONE_CELLE_DEBOLI;
  const mis = (modo: FusioneModo) => contrastoFusione(modo, luce, rect, op(modo));
  const scelta = mis(richiesta);
  const chiaro = Boolean(scelta) && (scelta as NonNullable<typeof scelta>).luce > LUCE_FONDO_CHIARO;
  const d = (m: ReturnType<typeof contrastoFusione>) => (m ? `differenza ${m.contrasto.toFixed(2)} su soglia ${m.soglia}, luce ${Math.round(m.luce)}` : 'non misurabile');
  if (richiesta === 'burn_scuro') {
    if (ok(scelta) && chiaro) return fai('burn_scuro', scelta);
    const b = mis('solido');
    return fai('solido', b, `burn_scuro solo su fondo chiaro (${d(scelta)}): bianco pieno`);
  }
  if (ok(scelta)) return fai(richiesta, scelta);
  // la modalità voluta si legge poco: fondo chiaro → testo scuro, se no bianco pieno
  const scuro = mis('burn_scuro');
  if (chiaro && ok(scuro)) return fai('burn_scuro', scuro, `${richiesta} si legge poco sul fondo chiaro (${d(scelta)}): testo scuro`);
  const bianco = mis('solido');
  if (richiesta !== 'solido' && ok(bianco)) return fai('solido', bianco, `${richiesta} troppo debole sul fondo (${d(scelta)}): bianco pieno`);
  return fai(chiaro && scuro && scuro.contrasto > (bianco?.contrasto ?? 0) ? 'burn_scuro' : 'solido', chiaro && scuro && scuro.contrasto > (bianco?.contrasto ?? 0) ? scuro : bianco, `nessuna modalità con contrasto sufficiente (${d(scelta)}): la migliore`);
}

/**
 * Livello 1 su un B-roll (niente maschera): tre altezze possibili (alta, centro, centro-bassa, sempre sopra la riga mista),
 * si prende quella con la luce media più bassa; `chiaro: true` se anche la migliore è molto chiara (> 175).
 */
export function postoL1Broll(testo: string, luce: Luce | null, rigaY0: number): PostoL1 & { luce: number | null; chiaro: boolean } {
  const G = GERARCHIA;
  const a = adattaL1(testo);
  const x = Math.round((G.W - a.larghezza) / 2);
  const minBl = Math.ceil(Math.max(G.H * G.l1BaselineMin, G.cimaMin + a.fontSize * INTER_ASC));
  const maxBl = rigaY0 - 40 - a.altezza + a.fontSize * INTER_ASC; // il fondo della parola sopra la riga mista
  const quote = [minBl, (minBl + maxBl) / 2, maxBl].filter((b) => b >= minBl && b <= Math.max(minBl, maxBl));
  const posti = quote.map((bl) => {
    const rect = rectL1(a, x, bl);
    return { bl, rect, l: luce ? luceMedia(luce, rect) : null };
  });
  const migliore = luce ? posti.sort((p, q) => (p.l as number) - (q.l as number))[0] : posti[0];
  return {
    x, baseline: Math.round(migliore.bl), fontSize: a.fontSize, cap: a.cap, righe: a.righe, larghezza: a.larghezza,
    modo: luce ? 'scuro' : 'libero', rect: migliore.rect, luce: migliore.l == null ? null : Math.round(migliore.l),
    chiaro: migliore.l != null && migliore.l > LUCE_TROPPO_CHIARA,
  };
}

// ---------------------------------------------------------------- riga mista (livelli 2 e 3)

export type ParolaRiga = { indice: number; testo: string; livello: 2 | 3; x: number; baseline: number; fontSize: number; fontWeight: number; larghezza: number };
export type Riga = { parole: ParolaRiga[]; rect: Rect; fontL2: number; fontL3: number; angolo: 'basso' | 'alto' };

/**
 * Riga mista in basso a sinistra (baseline al 72%, seconda riga sotto, mai oltre il 78%): le parole di livello 2 e 3 nell'ordine
 * del parlato, peso misto. Limite destro 864 (icone), mai sopra il viso: se il viso scende nella fascia si usa il lato libero.
 * `angolo: 'alto'` (B-roll molto chiaro in basso): stessa riga nell'angolo alto a sinistra, sotto y 240.
 */
export function impaginaRiga(parole: { testo: string; livello: Livello }[], viso: Box | null = null, angolo: 'basso' | 'alto' = 'basso'): Riga {
  const G = GERARCHIA;
  const items = parole.map((p, i) => ({ ...p, i })).filter((p) => p.livello !== 1) as { testo: string; livello: 2 | 3; i: number }[];
  // prova una posizione con corpi via via più piccoli; `ok` = tutte le parole dentro
  const prova = (pos: 'base' | 'sopraViso') => {
    let ultima: Riga & { ok: boolean } = null as never;
    for (let f2: number = G.l2FontSize, f3: number = G.l3FontSize; f2 >= G.l2FontMin - 28; f2 -= 2, f3 = Math.max(G.l3FontMin - 8, f3 - 2)) {
      const passo = Math.round(f2 * 1.08);
      let bl1 = angolo === 'alto' ? G.cimaMin + Math.round(f2 * INTER_ASC) + 10 : Math.round(G.H * G.rigaBaseline);
      if (pos === 'sopraViso' && viso) bl1 = Math.round(viso.alto - G.margineViso - f2 * INTER_DISC - passo);
      const bl2 = bl1 + passo;
      const y0 = bl1 - f2 * INTER_ASC, y1 = bl2 + f2 * INTER_DISC;
      let x0: number = G.rigaX, x1 = limiteDestro(y0, y1);
      if (pos === 'base' && viso && viso.basso > y0 && viso.alto < y1) {
        const sx = viso.sx - G.margineViso - x0, dx = x1 - (viso.dx + G.margineViso);
        if (sx >= dx) x1 = Math.min(x1, viso.sx - G.margineViso); else x0 = Math.max(x0, viso.dx + G.margineViso);
      }
      const spazio = f3 * 0.33;
      const out: ParolaRiga[] = [];
      let x = x0, riga = 0, ok = x1 - x0 > 120 && y0 >= G.cimaMin;
      for (const p of ok ? items : []) {
        const fs = p.livello === 2 ? f2 : f3;
        const w = larghezzaTesto(p.testo, fs, p.livello === 2 ? 700 : 500);
        if (x > x0 && x + w > x1) { riga++; x = x0; }
        if (riga > 1 || x + w > x1) { ok = false; break; }
        out.push({ indice: p.i, testo: p.testo, livello: p.livello, x: Math.round(x), baseline: riga ? bl2 : bl1, fontSize: fs, fontWeight: p.livello === 2 ? 700 : 500, larghezza: Math.round(w) });
        x += w + spazio;
      }
      const ul = out.length ? Math.max(...out.map((p) => p.baseline)) : bl1;
      const destra = out.length ? Math.max(...out.map((p) => p.x + p.larghezza)) : x0;
      ultima = { parole: out, rect: { x: x0, y: y0, w: destra - x0, h: ul + f2 * INTER_DISC - y0 }, fontL2: f2, fontL3: f3, angolo, ok };
      if (ok) return ultima;
    }
    return ultima;
  };
  const base = prova('base');
  if (base.ok || !viso || angolo === 'alto') return strip(base);
  // il viso scende nella fascia e di lato non ci sta: la riga sale sopra la testa (sotto la parola gigante)
  const sopra = prova('sopraViso');
  return strip(sopra.ok || sopra.parole.length > base.parole.length ? sopra : base);
}
const strip = ({ ok: _ok, ...r }: Riga & { ok: boolean }): Riga => r;

// ---------------------------------------------------------------- tempi

/** Fine del blocco agganciata al taglio del video se ce n'è uno entro ±200 ms (e non prima dell'ultima parola). */
export function agganciaReset(resetSec: number, tagli: number[], minSec = -Infinity, toll: number = GERARCHIA.snapTaglioSec): number {
  let best = resetSec, d = Infinity;
  for (const t of tagli || []) {
    const dd = Math.abs(t - resetSec);
    if (dd <= toll + 1e-9 && dd < d && t > minSec) { best = t; d = dd; }
  }
  return Number(best.toFixed(3));
}

/** Entrata di una parola `msDa` ms dopo la sua comparsa: livelli 1–2 dissolvenza 150 ms + scala 0,97 → 1 (ease-out), livello 3 solo 80 ms. */
export function entrataParola(msDa: number, livello: Livello): { opacita: number; scala: number } {
  if (msDa < 0) return { opacita: 0, scala: livello === 3 ? 1 : 0.97 };
  const dur = livello === 3 ? GERARCHIA.entrataL3Ms : GERARCHIA.entrataMs;
  const p = Math.min(1, msDa / dur);
  const e = 1 - Math.pow(1 - p, 3); // ease-out cubico: niente rimbalzo
  return { opacita: e, scala: livello === 3 ? 1 : 0.97 + 0.03 * e };
}

// ---------------------------------------------------------------- blocchi impaginati

export type ParolaOut = { testo: string; livello: Livello; colore: string; startSec: number };
export type BloccoOut = {
  startSec: number;
  resetSec: number;
  broll: boolean;
  /** true = la parola gigante va dietro la persona (ritaglio con alfa sopra). */
  maschera: boolean;
  l1: { testo: string; colore: string; startSec: number; x: number; baseline: number; fontSize: number; righe: string[]; modo: PostoL1['modo']; fusione: Fusione; chiave: number[]; rect: Rect; incastro?: Incastro };
  riga: (ParolaRiga & { colore: string; startSec: number })[];
  /** colore della riga piccola dopo la guardia di luce (bianco o inchiostro scuro) con luce e contrasto misurati. */
  rigaInk: RigaInk;
  parole: ParolaOut[];
  chiaro?: boolean;
};

export type InkParola = { luce: number | null; contrasto: number | null; scuro: boolean; motivo?: string };
export type RigaInk = { scuro: boolean; parole: InkParola[] };

export type ContestoBlocco = {
  /** tagli del video (inizi delle clip, s). */
  tagli: number[];
  /** ingombro del viso in px nel tratto del blocco (null = nessuno). */
  visoNelBlocco: (a: number, b: number) => Box | null;
  /** la clip sotto quel momento è un B-roll? */
  eBroll: (t: number) => boolean;
  /** griglia di luce del B-roll in quel momento. */
  luceA: (t: number) => Luce | null;
  /** c'è un ritaglio della persona che copre [a, b]? */
  mascheraTra: (a: number, b: number) => boolean;
  /** griglia di luce della clip (qualunque, anche il parlato) per la fusione della parola gigante. */
  luceFusioneA?: (t: number) => Luce | null;
  /** cima reale della sagoma della persona (px dall'alto, 1920) tra a e b, dalla maschera dei ritagli; null = non misurata. */
  cimaTesta?: (a: number, b: number) => number | null;
  fusione?: FusioneConfig;
  colori: { arancione: string; azzurro?: string; bianco?: string };
  /** classificazioni dell'AI già validate, per indice di blocco (null = fallback). */
  ai?: (Classificazione | null)[];
  durataSec: number;
};

/** Dal parlato ai blocchi pronti per il render (posizioni, colori, tempi). */
// la persona c'è fino al primo taglio verso un B-roll: oltre, la parola gigante non ha niente davanti
function finePersona(ctx: Pick<ContestoBlocco, 'tagli' | 'eBroll'>, a: number, b: number): number {
  const t = ctx.tagli.filter((x) => x > a && x < b && ctx.eBroll(x + 0.01)).sort((x, y) => x - y)[0];
  return t ?? b;
}

export const INCHIOSTRO = '#1E1E20';

/** Quota della parola gigante dietro la testa: quanto si affonda rispetto alla cima del viso e perché (per gerarchia.json). */
export type Incastro = { baseline: number; quota: number; sovrapposizione: number; affondoPx: number; peso: number; /** cima reale della sagoma (px) nel blocco, se misurata */ picco?: number; /** di quanto è stata alzata la parola per non coprire le lettere centrali */ alzataPx?: number };
/** Affondo massimo sotto la cima reale della testa, in frazione del corpo: ampio per le parole decentrate, minimo per quelle centrate sopra la testa. */
// Misurati su Wall repair (affondo sotto la cima reale / corpo): le parole che passavano bene stavano tra 0,14 e 0,23, quelle che perdevano
// le lettere centrali tra 0,28 e 0,39. Oltre la soglia la parola si alza fino alla soglia, sotto non si tocca.
export const AFFONDO_MAX_DECENTRATA = 0.28;
export const AFFONDO_MAX_CENTRATA = 0.22;
/** Affondo (frazione dell'altezza del viso sotto la sua cima) con poca sovrapposizione alla testa e con tanta (parola centrata sopra la testa). */
export const INCASTRO_SOVR_BASSA = 0.05;
export const INCASTRO_SOVR_ALTA = -0.04;
/**
 * Dove mettere la baseline della parola gigante quando passa dietro la testa. La testa copre le lettere che stanno nella sua fascia
 * orizzontale: più la parola le è sovrapposta (centrata sopra la testa) meno deve affondare, così restano leggibili le lettere centrali.
 * sovrapposizione = quota della larghezza della parola che sta sopra la testa (viso allargato del 15% per lato).
 */
export function quotaIncastro(rect: Rect, viso: Box): Incastro {
  const vw = viso.dx - viso.sx, vh = viso.basso - viso.alto;
  const a = viso.sx - 0.15 * vw, b = viso.dx + 0.15 * vw;
  const sov = rect.w > 0 ? Math.max(0, Math.min(rect.x + rect.w, b) - Math.max(rect.x, a)) / rect.w : 0;
  const t = Math.min(1, Math.max(0, (sov - 0.25) / (0.6 - 0.25))); // ≤ 25% di parola sopra la testa: quota piena; ≥ 60%: la più alta
  const quota = INCASTRO_SOVR_BASSA + (INCASTRO_SOVR_ALTA - INCASTRO_SOVR_BASSA) * t;
  const baseline = Math.round(viso.alto + quota * vh);
  return { baseline, quota: +quota.toFixed(3), sovrapposizione: +sov.toFixed(2), affondoPx: Math.round(baseline - viso.alto), peso: +t.toFixed(2) };
}
/**
 * Una parola della riga piccola: bianco se stacca dal fondo, se no inchiostro scuro #1E1E20 (niente box né contorno).
 * Si misura sulle celle di luce dietro quella parola (non sulla riga intera: una riga mezza su un microfono scuro e
 * mezza su una felpa bianca ha bisogno di colori diversi).
 */
export function coloreParolaRiga(rect: Rect, luce: Luce | null): InkParola & { colore: string } {
  if (!luce) return { colore: BIANCO, scuro: false, luce: null, contrasto: null };
  const bianco = contrastoFusione('solido', luce, rect);
  if (!bianco) return { colore: BIANCO, scuro: false, luce: null, contrasto: null };
  const base = { luce: Math.round(bianco.luce) };
  if (bianco.contrasto >= 0.45 && bianco.deboli <= 0.3) return { colore: BIANCO, scuro: false, ...base, contrasto: +bianco.contrasto.toFixed(2) };
  // inchiostro (luminanza ~0,12): differenza col fondo, stessa misura del bianco
  let somma = 0, n = 0;
  for (let i = 0; i < luce.righe; i++) {
    for (let j = 0; j < luce.colonne; j++) {
      const cella = { x: (j * GERARCHIA.W) / luce.colonne, y: (i * GERARCHIA.H) / luce.righe, w: GERARCHIA.W / luce.colonne, h: GERARCHIA.H / luce.righe };
      if (interseca(cella, rect)) { somma += Math.abs(luce.valori[i * luce.colonne + j] / 255 - 0.12); n++; }
    }
  }
  const scuro = n ? somma / n : 0;
  if (scuro > bianco.contrasto + 0.05) {
    return { colore: INCHIOSTRO, scuro: true, ...base, contrasto: +scuro.toFixed(2), motivo: `bianco troppo chiaro dietro la parola (differenza ${bianco.contrasto.toFixed(2)}, luce ${Math.round(bianco.luce)}): inchiostro scuro` };
  }
  return { colore: BIANCO, scuro: false, ...base, contrasto: +bianco.contrasto.toFixed(2) };
}
export const rectParolaRiga = (p: { x: number; baseline: number; fontSize: number; larghezza: number }): Rect => ({ x: p.x, y: p.baseline - p.fontSize * INTER_ASC, w: p.larghezza, h: p.fontSize * (INTER_ASC + INTER_DISC) });

/** Parola gigante sempre dentro la zona sicura con `l1Margine` per lato: sposta x e baseline, non cambia il corpo. */
export function dentroZona<T extends { x: number; baseline: number; fontSize: number; larghezza: number; rect: Rect }>(p: T): T {
  const G = GERARCHIA;
  const x = Math.round(Math.min(Math.max(p.x, G.xMin + G.l1Margine), Math.max(G.xMin + G.l1Margine, G.xMax - G.l1Margine - p.larghezza)));
  const sopra = p.baseline - p.rect.y; // baseline − cima del rettangolo (ascendente)
  const minBl = G.cimaMin + G.l1Margine + sopra;
  const maxBl = G.fondoMax - G.l1Margine - (p.rect.h - sopra);
  const baseline = Math.round(Math.min(Math.max(p.baseline, minBl), Math.max(minBl, maxBl)));
  return { ...p, x, baseline, rect: { ...p.rect, x, y: baseline - sopra } };
}

export function costruisciGerarchia(words: ParolaIn[], ctx: ContestoBlocco, opz: { max?: number } = {}): BloccoOut[] {
  const blocchi = dividiInBlocchi(words, { max: opz.max });
  const G0 = GERARCHIA;
  const col = { arancione: ctx.colori.arancione, azzurro: ctx.colori.azzurro ?? AZZURRO_TECH, bianco: ctx.colori.bianco ?? BIANCO };
  return blocchi.map((b, bi) => {
    let cl = ctx.ai?.[bi] ?? classificaBlocco(b.parole);
    const ch = ctx.fusione?.scelte?.[bi]?.chiave;
    if (ch && ch.length >= 1 && ch.length <= 2 && ch.every((i) => Number.isInteger(i) && i >= 0 && i < b.parole.length) && (ch.length === 1 || ch[1] === ch[0] + 1)) {
      cl = { ...cl, chiave: ch, livelli: cl.livelli.map((l, i) => (ch.includes(i) ? 1 : l === 1 ? 2 : l)) as Livello[] };
    }
    const dopo = blocchi[bi + 1];
    const fineNaturale = Math.min(dopo ? dopo.startSec : ctx.durataSec, b.endSec + 0.35);
    const ultimaParola = b.parole[b.parole.length - 1].startSec;
    let resetSec = agganciaReset(fineNaturale, ctx.tagli, ultimaParola + 0.1);
    if (dopo) resetSec = Math.min(resetSec, dopo.startSec);
    resetSec = Math.min(resetSec, ctx.durataSec);
    // la parola gigante non ha accenti (mai arancione): il suo colore viene dalla fusione; gli accenti restano sulle parole piccole
    const colore = (i: number) => (cl.accento?.indice === i && !cl.chiave.includes(i) ? (cl.accento.colore === 'azzurro' ? col.azzurro : col.arancione) : col.bianco);
    const testoL1 = cl.chiave.map((i) => b.parole[i].testo).join(' ');
    const l1Start = b.parole[cl.chiave[0]].startSec;
    const broll = ctx.eBroll(b.startSec);
    const viso = broll ? null : ctx.visoNelBlocco(b.startSec, resetSec);
    const soggetto = soggettoDalViso(viso);
    const livelli = b.parole.map((p, i) => ({ testo: p.testo, livello: cl.livelli[i] }));
    let riga: Riga, posto: PostoL1 & { chiaro?: boolean };
    let maschera = false;
    let incastro: Incastro | undefined;
    if (broll) {
      const luce = ctx.luceA(b.startSec);
      const basso = impaginaRiga(livelli, null, 'basso');
      const alto = impaginaRiga(livelli, null, 'alto');
      // piccole nell'angolo libero più scuro (in basso di solito); la parola gigante nella zona più scura che resta
      riga = luce && luceMedia(luce, alto.rect) + 25 < luceMedia(luce, basso.rect) && luceMedia(luce, basso.rect) > LUCE_TROPPO_CHIARA ? alto : basso;
      posto = riga.angolo === 'alto'
        ? postoL1BrollSotto(testoL1, luce, riga.rect.y + riga.rect.h)
        : postoL1Broll(testoL1, luce, riga.rect.y);
    } else {
      riga = impaginaRiga(livelli, viso, 'basso');
      let p0 = postoL1(testoL1, soggetto, true);
      // 17/12: con la maschera la parola scende fino alla fronte (baseline a 10% dell'altezza del viso sotto la sua cima: capelli e fronte la coprono, occhi liberi), così passa visibilmente dietro la testa
      if (soggetto && viso && ctx.mascheraTra(l1Start, finePersona(ctx, l1Start, resetSec))) {
        let inc = quotaIncastro(p0.rect, viso);
        // cima reale della sagoma (maschera dei ritagli, percentile alto sul blocco): la parola non affonda sotto di lei più di quanto
        // consente la sovrapposizione. Le parole decentrate (che passano già pulite) restano dove sono; quelle centrate si alzano
        const picco = ctx.cimaTesta?.(l1Start, resetSec) ?? null;
        if (picco != null) {
          const ammesso = p0.fontSize * (AFFONDO_MAX_DECENTRATA + (AFFONDO_MAX_CENTRATA - AFFONDO_MAX_DECENTRATA) * inc.peso);
          const tetto = Math.round(picco + ammesso);
          inc = { ...inc, picco: Math.round(picco), ...(tetto < inc.baseline ? { baseline: tetto, alzataPx: inc.baseline - tetto, affondoPx: tetto - viso.alto } : {}) };
        }
        const sopraBl = p0.baseline - p0.rect.y;
        if (inc.baseline > p0.baseline && inc.baseline <= G0.H * 0.5 && inc.baseline - sopraBl >= G0.cimaMin + G0.l1Margine) {
          p0 = { ...p0, baseline: inc.baseline, rect: { ...p0.rect, y: inc.baseline - sopraBl }, modo: 'dietro' };
          incastro = inc;
        }
      }
      const tocca = soggetto ? interseca(p0.rect, daBox(soggetto)) : false;
      maschera = tocca && ctx.mascheraTra(l1Start, finePersona(ctx, l1Start, resetSec));
      posto = maschera ? p0 : postoL1(testoL1, soggetto, false);
    }
    posto = dentroZona(posto as PostoL1 & { chiaro?: boolean; larghezza: number });
    const luceBlocco = ctx.luceFusioneA?.(b.startSec) ?? (broll ? ctx.luceA(b.startSec) : null);
    const fusione = scegliFusione(bi, posto.rect, luceBlocco, ctx.fusione);
    const inkParole = riga.parole.map((p) => coloreParolaRiga(rectParolaRiga(p), luceBlocco));
    const ink: RigaInk = { scuro: inkParole.some((x) => x.scuro), parole: inkParole.map(({ colore: _c, ...x }) => x) };
    const colRiga = (i: number) => {
      const c = colore(i);
      const k = riga.parole.findIndex((p) => p.indice === i);
      if (k < 0 || !inkParole[k].scuro) return c;
      return c === col.bianco ? INCHIOSTRO : c === col.azzurro ? '#1B5E8C' : c; // accento azzurro scurito sul chiaro, arancione resta
    };
    return {
      startSec: b.startSec,
      resetSec,
      broll,
      maschera,
      l1: { testo: testoL1, colore: fusione.colore, ...(incastro && maschera ? { incastro } : {}), startSec: l1Start, x: posto.x, baseline: posto.baseline, fontSize: posto.fontSize, righe: posto.righe, modo: posto.modo, fusione, chiave: cl.chiave, rect: posto.rect },
      riga: riga.parole.map((p) => ({ ...p, colore: colRiga(p.indice), startSec: b.parole[p.indice].startSec })),
      rigaInk: ink,
      parole: b.parole.map((p, i) => ({ testo: p.testo, livello: cl.livelli[i], colore: colore(i), startSec: p.startSec })),
      ...(posto.chiaro ? { chiaro: true } : {}),
    };
  });
}

// riga in alto (B-roll chiaro in basso): la parola gigante sta sotto la riga, sopra il fondo della zona sicura
function postoL1BrollSotto(testo: string, luce: Luce | null, rigaY1: number) {
  const G = GERARCHIA;
  const a = adattaL1(testo);
  const x = Math.round((G.W - a.larghezza) / 2);
  const minBl = rigaY1 + 40 + a.fontSize * INTER_ASC;
  const maxBl = G.fondoMax - a.altezza + a.fontSize * INTER_ASC - 20;
  const quote = [minBl, (minBl + maxBl) / 2, maxBl];
  const posti = quote.map((bl) => ({ bl, rect: rectL1(a, x, bl), l: luce ? luceMedia(luce, rectL1(a, x, bl)) : null }));
  const m = luce ? posti.sort((p, q) => (p.l as number) - (q.l as number))[0] : posti[0];
  return { x, baseline: Math.round(m.bl), fontSize: a.fontSize, cap: a.cap, righe: a.righe, larghezza: a.larghezza, modo: 'scuro' as const, rect: m.rect, chiaro: m.l != null && m.l > LUCE_TROPPO_CHIARA };
}

/** Finestre in cui serve il ritaglio della persona (livello 1 visibile e sopra il soggetto), per regista → ritaglio.py. */
export function finestreMaschera(words: ParolaIn[], ctx: Omit<ContestoBlocco, 'mascheraTra' | 'colori'> & { colori?: ContestoBlocco['colori'] }): [number, number][] {
  const blocchi = costruisciGerarchia(words, { ...ctx, colori: ctx.colori ?? { arancione: '#FF6A13' }, mascheraTra: () => true });
  return blocchi.filter((b) => b.maschera).map((b) => [b.l1.startSec, finePersona(ctx, b.l1.startSec, b.resetSec)]);
}
