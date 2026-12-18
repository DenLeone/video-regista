// Stile `blackden-tahrima-v1` (17/12, Fase 1, solo 9:16): edit editoriale da podcast, talking head + inserti. Tutto minuscolo, due font
// (Inter 900 per le parole chiave, Instrument Serif corsivo per connettori), 3 livelli, accumulo parola per parola, reset a fine blocco.
// Modulo puro (niente Remotion): impagina i blocchi, sceglie il beat visivo di ogni blocco (con ripieghi dichiarati quando manca un
// asset o la persona) e dà le misure già pronte. Riusa da gerarchia.ts solo funzioni pure (blocchi, classificazione, misure del testo):
// niente di quel file cambia, quindi la #84 resta com'è.
import {
  agganciaReset, classificaBlocco, dividiInBlocchi, INCHIOSTRO, larghezzaTesto, luceMedia,
  type Blocco, type Box, type Classificazione, type Livello, type Luce, type ParolaIn, type Rect,
} from './gerarchia.ts';

export const TAHRIMA = {
  formato: '9:16' as '9:16' | '16:9',
  /** 16:9: il testo sta in una colonna laterale libera (dal lato opposto al volto); 9:16: nelle fasce sopra e sotto il volto. */
  colonne: false,
  W: 1080,
  H: 1920,
  /** box del volto quando non è misurato (da cui si tiene lontano il testo). */
  defaultVolto: { alto: 430, basso: 1010, sx: 300, dx: 780 },
  /** card 9:16 fluttuante al centro (solo 16:9): altezza in frazione del fotogramma (rapporto 9:16 fisso), angoli, velo scuro dietro. */
  card: { h: 0.78, raggio: 28, velo: 0.55 },
  /** collage: il velo scuro sul girato toglie luce; la luce misurata sul girato originale si scala di ~0,7 prima del confronto con la soglia. */
  luceVelo: 0.7,
  // zona sicura del 9:16 (tassativa): niente sopra 240, né sotto 1530; sotto 970 non oltre 920 (tasti di Instagram)
  xMin: 60, xMax: 1020, yMin: 240, yMax: 1530, uiCutX: 920, uiCutY: 970,
  // il testo finisce sopra il watermark (che sta a 1496): niente collisioni sul fondo della zona sicura
  testoYMax: 1470,
  margineX: 24,
  // padding fisso della barra piena attorno alla chiave (sempre dentro la zona sicura)
  barraPad: 20,
  // la stima di larghezza di Inter nei pesi pieni è corta di ~6% sul render vero (verificato con le zone disegnate): fattori prudenti
  corr900: 1.07, corr800: 1.045,
  chiaveMax: 240, chiaveMin: 180, chiaveSopraMin: 130, // talking_head: con supporto sopra la testa la chiave può scendere fino a 130 (spazio libero ~220–250 px)
  chiavePavimento: 100, // chiave: 180–240 px (sotto 180 solo se la parola non ci sta nella zona sicura, mai sotto 100)
  chiaveLarghezzaMax: 896,
  supportoFont: 96, supportoMin: 72,
  connettoreMin: 30, connettoreMax: 40, // ≈ 1/6 della chiave
  tracking: -0.04,
  interlinea: 0.92,
  gap: 22,
  margineViso: 24,
  // tempi
  entrataMs: 150, saleY: 8, popDa: 0.96, evidenziatoreMs: 150, barraMs: 180, wipeMs: 360, flashFrame: 2,
  maxNegativi: 2,
  // spessore del contorno oro dello split_scene (px): si disegna dentro il ritaglio (ritaglio.py --contorno), non più con un filtro SVG per fotogramma
  contornoPx: 5,
  // leggibilità del talking_head: sotto questa luce il bianco piatto va bene; sopra (felpa chiara) si passa a inchiostro scuro o a barra oro
  // misurate su Wall repair (felpa bianca): chiave a luce 134 con il 26% di celle chiare, 118 con il 29%, 94 con il 15% → con le soglie di prima (150, 35%) il bianco restava
  luceChiara: 115, cellaChiara: 150, quotaChiara: 0.2,
  watermark: { testo: 'BLACK DEN', opacita: 0.4, y: 1496, fontSize: 24 },
} as const;

export type Formato = '9:16' | '16:9';
type Num<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends string ? string : T[K] extends boolean ? boolean : T[K] extends object ? Num<T[K]> : T[K] };
/** La geometria di un formato: stesse chiavi di TAHRIMA (9:16), numeri diversi. */
export type GeoTahrima = Num<typeof TAHRIMA>;
/**
 * 16:9 nativo (1920×1080, zona sicura di zone.json «orizzontale»: x 96–1824, y 60–1000, in basso 80 px per la barra del lettore).
 * Chiave 130–200 px, supporto 64→48, connettori 28–36. Il testo sta nella colonna laterale libera, il watermark in basso al centro dentro la zona sicura.
 */
export const TAHRIMA_169: GeoTahrima = {
  ...TAHRIMA,
  formato: '16:9', colonne: true, W: 1920, H: 1080,
  defaultVolto: { alto: 150, basso: 760, sx: 760, dx: 1160 },
  xMin: 96, xMax: 1824, yMin: 60, yMax: 1000, uiCutX: 1824, uiCutY: 1000,
  testoYMax: 940, margineX: 24, barraPad: 16,
  chiaveMax: 200, chiaveMin: 130, chiaveSopraMin: 130, chiavePavimento: 100, chiaveLarghezzaMax: 700,
  supportoFont: 64, supportoMin: 48,
  connettoreMin: 28, connettoreMax: 36,
  gap: 16, margineViso: 24, saleY: 6,
  watermark: { testo: 'BLACK DEN', opacita: 0.4, y: 968, fontSize: 18 },
};
/** La card 9:16 al centro del 16:9: stesso rapporto del video verticale (mai ritagliato né deformato), centrata. */
export function rettCard(geo: GeoTahrima = TAHRIMA_169): Rect {
  const h = Math.round(geo.H * geo.card.h), w = Math.round((h * 9) / 16);
  return { x: Math.round((geo.W - w) / 2), y: Math.round((geo.H - h) / 2), w, h };
}
export const geoDi = (f?: Formato | string | null): GeoTahrima => (f === '16:9' ? TAHRIMA_169 : TAHRIMA);

export const CONTORNO_PX = TAHRIMA.contornoPx;

export const COLORI = {
  inchiostro: '#141416', nero: '#0B0B0C', bianco: '#FFFFFF', oro: '#FF6A13',
  rosso: '#C0141C', rossoScuro: '#2A0709',
} as const;

export const BEAT_IDS = [
  'talking_head', 'collage', 'split_scene', 'piramide_tv', 'prodotto_piedistallo', 'beat_negativo_rombo', 'chiusura_illustrazione',
] as const;
export type BeatId = (typeof BEAT_IDS)[number];
/** Beat che la Fase 1 disegna davvero (il negativo solo nella variante tipografica). */
export const BEAT_FASE1: readonly BeatId[] = ['talking_head', 'collage', 'split_scene', 'beat_negativo_rombo'];
/** Dove ricade un beat che chiede asset dedicati (Fase 2) o ancora non disegnato. */
export const RIPIEGO_ASSET: Partial<Record<BeatId, BeatId>> = {
  piramide_tv: 'split_scene',
  prodotto_piedistallo: 'collage',
  chiusura_illustrazione: 'talking_head',
};
const CICLO: BeatId[] = ['talking_head', 'collage', 'split_scene'];
export const TRATTAMENTI = ['piatto', 'evidenziatore', 'barra'] as const;
export type Trattamento = (typeof TRATTAMENTI)[number];
const ANGOLI = [-6, 5, -4, 7, -8, 6];

// parole che chiamano il beat negativo (rosso): difetti, errori, fallimenti. Mai nel primo blocco (il gancio non parte in rosso)
const NEGATIVE = new Set(
  `errore errori sbagliato sbagliati sbagli sbagliare male peggio peggiore problema problemi difetto difetti rotto rovinato fallito
  fallimento perso perdere perdita stancato stanco stufo odio brutto disastro sprecato truffa fregatura pessimo scadente delusione`.split(/\s+/),
);
export const eNegativa = (t: string) => NEGATIVE.has(t);

export type ClipB = { file: string; start: number; end: number };
export type ContestoTahrima = {
  tagli: number[];
  visoNelBlocco: (a: number, b: number) => Box | null;
  eBroll: (t: number) => boolean;
  /** c'è un ritaglio della persona che copre [a, b]? */
  mascheraTra: (a: number, b: number) => boolean;
  ai?: (Classificazione | null)[];
  /** griglia di luce (0–255) della clip al tempo t: serve al talking_head per capire se il fondo è troppo chiaro per il testo bianco. */
  luceA?: (t: number) => Luce | null;
  durataSec: number;
  /** B-roll del montaggio (file diversi, in ordine di comparsa): servono a `split_scene`. */
  broll: ClipB[];
  /** override a mano: {"<blocco>": "split_scene" | "split_scene+flash"} (piano.tahrimaBeat). */
  forzati?: Record<string, string>;
  accento?: string;
  rosso?: string;
  /** cosa copre la camera nel tratto [a, b]: una card 9:16 al centro (video verticale inserito in 16:9), un altro inserto o niente. */
  copertura?: (a: number, b: number) => 'card' | 'inserto' | null;
  /** formato di uscita: '16:9' nativo (1920×1080) o 9:16 (di base). */
  formato?: Formato;
};

export type Linea = { x: number; y: number; w: number; h: number; /** colore della riga se diverso da quello della zona (talking_head su fondo chiaro: inchiostro scuro). */ colore?: string; /** etichetta opaca dietro la riga: bianca (testo scuro sulla sagoma) o nera (testo chiaro sui B-roll). */ etichetta?: 'bianca' | 'nera'; /** bordo destro se la riga è allineata a destra (il disegno ancora la riga lì: niente errori di stima). */ dx?: number; parole: { testo: string; startSec: number }[] };
export type ZonaTesto = { fontSize: number; colore: string; linee: Linea[]; rect: Rect; targhetta: boolean; angolo: number };
export type ChiaveOut = {
  testo: string; righe: string[]; x: number; y: number; w: number; h: number; dx?: number; fontSize: number; startSec: number;
  trattamento: Trattamento; colore: string; rect: Rect; ridotta: boolean;
  /** barra piena d'oro (testo scuro) al posto di quella nera: la chiave del talking_head su fondo chiaro. */
  barra?: 'oro';
};
/** Come è stata scelta la leggibilità di un pezzo di testo del talking_head (per work/tahrima.json): luce dietro, quota di celle chiare, scelta. */
export type Leggibilita = { zona: string; luce: number; quotaChiara: number; scelta: 'bianco' | 'inchiostro' | 'barra_oro' | 'barra_nera' | 'targhetta_oro'; motivo?: string };
export type Ripiego = { blocco: number; voluto: BeatId; usato: BeatId; motivo: string };
export type BloccoTahrima = {
  startSec: number;
  resetSec: number;
  beat: BeatId;
  voluto: BeatId;
  /** vero se il beat disegna la persona ritagliata (collage, split_scene). */
  maschera: boolean;
  flash: boolean;
  variante?: 'tipografica';
  sfondo: 'trasparente' | 'scuro' | 'rosso';
  accento: string;
  rosso: string;
  chiave: ChiaveOut;
  supporto: ZonaTesto | null;
  connettori: ZonaTesto | null;
  /** beat negativo: la parola gigante semitrasparente dietro il testo. */
  fantasma?: { testo: string; fontSize: number; x: number; y: number; w: number };
  split?: { a: ClipB; b: ClipB };
  /** cosa copre la camera sotto il testo (solo 16:9): card 9:16 centrata o altro inserto; la luce della camera non decide il colore del testo. */
  copertura: 'card' | 'inserto' | null;
  /** formato in cui il blocco è impaginato: cambia misure, split (9:16 sopra/sotto, 16:9 sinistra/destra) e watermark. */
  formato: Formato;
  /** fasce libere scelte: K chiave, S supporto, C connettori (sopra o sotto il volto). */
  fasce: Fasce;
  /** leggibilità del testo sul fondo (solo talking_head, e solo se la luce della clip è stata misurata). */
  leggibilita: Leggibilita[];
  /** area della persona (testa e corpo) dove il testo scuro libero non si legge: lì barra o etichetta opaca. */
  sagoma: Rect | null;
  sfx: { tipo: 'wipe' | 'pan'; sec: number }[];
  viso: Box | null;
};
export type Gruppo = 'K' | 'S' | 'C';
export type Fascia = 'sopra' | 'sotto' | 'sinistra' | 'destra';
export type Fasce = Record<Gruppo, Fascia>;
export type ReportTahrima = { ripieghi: Ripiego[]; segnalazioni: string[] };

// ---------------------------------------------------------------- misure del testo

const LARGH_SERIF = 0.44; // Instrument Serif corsivo: larghezza media di un carattere / corpo (stima, nessuna metrica nel repo)
export const larghezzaSerif = (testo: string, fontSize: number) => Math.round([...testo].length * fontSize * LARGH_SERIF);
export const larghezzaChiave = (testo: string, fontSize: number) => Math.round(larghezzaTesto(testo, fontSize, 900, TAHRIMA.tracking) * TAHRIMA.corr900);
export const larghezzaSupporto = (testo: string, fontSize: number) => Math.round(larghezzaTesto(testo, fontSize, 800, -0.02) * TAHRIMA.corr800);

export type Adatta = { fontSize: number; righe: string[]; w: number; h: number; ridotta: boolean };
/** La chiave più grande possibile tra 180 e 240 px dentro 896 px di larghezza; a due righe (una parola per riga) se serve; sotto 180 solo se non ci sta. */
export function adattaChiave(testo: string, maxW: number = TAHRIMA.chiaveLarghezzaMax, geo: GeoTahrima = TAHRIMA): Adatta {
  const T = geo;
  const parole = testo.split(' ').filter(Boolean);
  const prova = (righe: string[]) => {
    for (let f = T.chiaveMax; f >= T.chiavePavimento; f--) {
      const w = Math.max(...righe.map((r) => larghezzaChiave(r, f)));
      if (w <= maxW) return { fontSize: f, w, righe };
    }
    return { fontSize: T.chiavePavimento, w: Math.max(...righe.map((r) => larghezzaChiave(r, T.chiavePavimento))), righe };
  };
  let best = prova([testo]);
  if (parole.length > 1 && best.fontSize < T.chiaveMin) {
    const due = prova(parole.length === 2 ? parole : [parole.slice(0, Math.ceil(parole.length / 2)).join(' '), parole.slice(Math.ceil(parole.length / 2)).join(' ')]);
    if (due.fontSize > best.fontSize) best = due;
  }
  const h = Math.round(best.righe.length * best.fontSize * T.interlinea);
  return { ...best, h, ridotta: best.fontSize < T.chiaveMin };
}

type Voce = { testo: string; startSec: number };
function avvolgi(voci: Voce[], maxW: number, larg: (t: string) => number, maxRighe: number): Voce[][] | null {
  const spazio = larg(' ');
  const righe: Voce[][] = [[]];
  let w = 0;
  for (const v of voci) {
    const lw = larg(v.testo);
    if (righe[righe.length - 1].length && w + spazio + lw > maxW) { righe.push([]); w = 0; }
    w += (righe[righe.length - 1].length ? spazio : 0) + lw;
    righe[righe.length - 1].push(v);
  }
  return righe.length <= maxRighe ? righe : null;
}
const largRiga = (r: Voce[], larg: (t: string) => number) => larg(r.map((v) => v.testo).join(' '));

// ---------------------------------------------------------------- impaginazione

const inZona = (x: number, y: number, w: number, h: number) => {
  const T = TAHRIMA;
  return x >= T.xMin && x + w <= T.xMax && y >= T.yMin && y + h <= T.yMax && (y + h <= T.uiCutY || x + w <= T.uiCutX);
};
export const intersecaRect = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const rectDi = (b: Box): Rect => ({ x: b.sx, y: b.alto, w: b.dx - b.sx, h: b.basso - b.alto });
/** Volto da non coprire: il viso con i capelli sopra, il mento sotto e il margine. */
export function boxVolto(viso: Box | null, geo: GeoTahrima = TAHRIMA): Box {
  if (!viso) return { ...geo.defaultVolto };
  const h = viso.basso - viso.alto, lw = viso.dx - viso.sx;
  return { alto: viso.alto - 0.35 * h, basso: viso.basso + 0.15 * h, sx: viso.sx - 0.4 * lw, dx: viso.dx + 0.4 * lw };
}

type ZonaGrezza = Omit<ZonaTesto, 'colore' | 'targhetta' | 'angolo'>;
export type Disposizione = { chiave: Omit<ChiaveOut, 'trattamento' | 'colore'>; supporto: ZonaGrezza | null; connettori: ZonaGrezza | null; fasce: Fasce };

/** Area occupata dalla persona (testa con i capelli e corpo, larga ~3,4 volte il viso) fino al bordo basso. */
export function boxSagoma(viso: Box | null, geo: GeoTahrima = TAHRIMA): Box {
  const v = viso ?? (geo.formato === '16:9' ? { alto: 200, basso: 560, sx: 830, dx: 1090 } : { alto: 560, basso: 830, sx: 400, dx: 680 });
  const h = v.basso - v.alto, lw = v.dx - v.sx, cx = (v.sx + v.dx) / 2;
  return { alto: v.alto - 0.35 * h, basso: geo.H, sx: Math.max(0, cx - 1.7 * lw), dx: Math.min(geo.W, cx + 1.7 * lw) };
}

// come si dividono i tre gruppi (K chiave, S supporto, C connettori) nelle due fasce libere, A = la fascia preferita, B = l'altra.
// Dalla più «compatta» alla più sparpagliata: si prova prima la chiave grande, poi ogni disposizione, e si stringe solo se non c'è posto
const DISPOSIZIONI: ((A: Fascia, B: Fascia) => Fasce)[] = [
  (A, B) => ({ K: A, S: A, C: B }),
  (A, B) => ({ K: A, S: B, C: B }),
  (A, B) => ({ K: A, S: B, C: A }),
  (A, B) => ({ K: A, S: A, C: A }),
  (A, B) => ({ K: B, S: A, C: A }),
  (A, B) => ({ K: B, S: B, C: A }),
  (A, B) => ({ K: B, S: A, C: B }),
  (A, B) => ({ K: B, S: B, C: B }),
];

/** La chiave a `fs` px: una riga se ci sta in `maxW`, se no due (una parola per riga); null se nemmeno così. */
function disponiChiave(testo: string, fs: number, maxW: number, geo: GeoTahrima = TAHRIMA): Adatta | null {
  const T = geo;
  if (larghezzaChiave(testo, fs) <= maxW) return { fontSize: fs, righe: [testo], w: larghezzaChiave(testo, fs), h: Math.round(fs * T.interlinea), ridotta: fs < T.chiaveMin };
  const parole = testo.split(' ').filter(Boolean);
  if (parole.length < 2) return null;
  const m = Math.ceil(parole.length / 2);
  const righe = [parole.slice(0, m).join(' '), parole.slice(m).join(' ')];
  const w = Math.max(...righe.map((r) => larghezzaChiave(r, fs)));
  return w <= maxW ? { fontSize: fs, righe, w, h: Math.round(righe.length * fs * T.interlinea), ridotta: fs < T.chiaveMin } : null;
}

/**
 * Posti del testo di un blocco. La chiave resta grande (180–240 px): prima si cerca la disposizione che la tiene al massimo, mettendola
 * nella fascia libera più ampia (sopra la testa o sotto il mento) e spostando supporto e connettori nell'altra; si stringe prima il supporto
 * (96 → 72) e solo per ultima la chiave, e sotto 180 solo se la parola non ci sta in larghezza o non c'è proprio posto (mai sotto 100).
 * `sopraPreferito`: nel collage la fascia sopra la testa è bianca pulita, lì il testo si legge sempre. `destra`: blocchi alterni a destra.
 */
export function impagina(
  chiaveTesto: string, supporto: Voce[], connettori: Voce[], chiaveStart: number, viso: Box | null, destra: boolean, sopraPreferito = false, chiaveESupportoSopra = false,
  geo: GeoTahrima = TAHRIMA,
  ostacolo: Box | null = null,
): Disposizione {
  if (geo.colonne) return impagina169(chiaveTesto, supporto, connettori, chiaveStart, viso, destra, geo, ostacolo);
  const T = TAHRIMA;
  const F = boxVolto(viso);
  const alt: Record<'sopra' | 'sotto', number> = { sopra: Math.max(0, F.alto - T.margineViso - T.yMin), sotto: Math.max(0, T.testoYMax - (F.basso + T.margineViso)) };
  const sx = T.xMin + T.margineX;
  // sotto y 970 niente oltre x 920: la fascia bassa (che lo attraversa) è sempre stretta
  const limiteX = (f: Fascia) => (f === 'sotto' || T.yMin + alt.sopra > T.uiCutY ? T.uiCutX : T.xMax) - T.margineX;
  const dxLimite = (f: Fascia) => limiteX(f);
  const A: Fascia = sopraPreferito && alt.sopra >= 170 ? 'sopra' : alt.sopra >= alt.sotto ? 'sopra' : 'sotto';
  const B: Fascia = A === 'sopra' ? 'sotto' : 'sopra';
  const taglie = new Set<number>();
  for (let f = T.chiaveMax; f >= T.chiavePavimento; f -= 10) taglie.add(f);
  for (const f of [A, B]) { const c = adattaChiave(chiaveTesto, limiteX(f) - sx - T.barraPad); taglie.add(c.fontSize); }
  const ordine = [...taglie].sort((x, y) => y - x);
  const sizeSup = [T.supportoFont, 88, 80, T.supportoMin];

  type Prova = { ch: Adatta; fasce: Fasce; sup: Voce[][] | null; fsSup: number; con: Voce[][] | null; fsCon: number; hS: number; hC: number };
  const prova = (fk: number, fasce: Fasce, fsSup: number): Prova | null => {
    const ch = disponiChiave(chiaveTesto, fk, limiteX(fasce.K) - sx - T.barraPad);
    if (!ch) return null;
    const fsCon = Math.round(Math.min(T.connettoreMax, Math.max(T.connettoreMin, ch.fontSize / 6)));
    const sup = supporto.length ? avvolgi(supporto, limiteX(fasce.S) - sx, (t) => larghezzaSupporto(t, fsSup), fsSup === T.supportoMin ? 3 : 2) : null;
    if (supporto.length && !sup) return null;
    const con = connettori.length ? avvolgi(connettori, Math.min(640, limiteX(fasce.C) - sx), (t) => larghezzaSerif(t, fsCon), 3) : null;
    if (connettori.length && !con) return null;
    const hS = sup ? Math.round(sup.length * fsSup) : 0, hC = con ? Math.round(con.length * fsCon * 1.25) : 0;
    const altezza = (f: Fascia) => {
      const parti = [fasce.K === f ? ch.h : 0, fasce.S === f ? hS : 0, fasce.C === f ? hC : 0].filter((h) => h > 0);
      return parti.reduce((a, b) => a + b, 0) + Math.max(0, parti.length - 1) * T.gap * 1.2;
    };
    return altezza('sopra') <= alt.sopra && altezza('sotto') <= alt.sotto ? { ch, fasce, sup, fsSup, con, fsCon, hS, hC } : null;
  };
  let scelta: Prova | null = null;
  // talking_head: chiave e supporto insieme nella fascia libera sopra la testa (stanza dietro, non il corpo con la felpa), anche a costo di una chiave più
  // piccola ma mai sotto 180; se non ci stanno così, si torna alla ricerca di sempre
  if (chiaveESupportoSopra && alt.sopra >= 170) {
    cercaSopra: for (const fk of ordine) {
      if (fk > T.chiaveMax || fk < T.chiaveSopraMin) continue;
      for (const fs of sizeSup) {
        const p = prova(fk, { K: 'sopra', S: 'sopra', C: connettori.length && alt.sotto >= 60 ? 'sotto' : 'sopra' }, fs) ?? prova(fk, { K: 'sopra', S: 'sopra', C: 'sopra' }, fs);
        if (p && p.ch.fontSize === fk) { scelta = p; break cercaSopra; }
      }
    }
  }
  cerca: if (!scelta) for (const fk of ordine) {
    if (fk > T.chiaveMax) continue;
    for (const d of DISPOSIZIONI) for (const fs of sizeSup) {
      const p = prova(fk, d(A, B), fs);
      if (p && p.ch.fontSize === fk) { scelta = p; break cerca; }
    }
  }
  if (!scelta) {
    // niente posto neanche così (volto enorme): la disposizione compatta, chiave al pavimento, supporto al minimo; y poi si tiene dentro la zona
    const fasce = DISPOSIZIONI[0](A, B);
    const ch = disponiChiave(chiaveTesto, T.chiavePavimento, 960) ?? adattaChiave(chiaveTesto);
    const fsCon = T.connettoreMin;
    const sup = supporto.length ? avvolgi(supporto, limiteX(fasce.S) - sx, (t) => larghezzaSupporto(t, T.supportoMin), 3) ?? [supporto] : null;
    const con = connettori.length ? avvolgi(connettori, 640, (t) => larghezzaSerif(t, fsCon), 3) ?? [connettori] : null;
    scelta = { ch, fasce, sup, fsSup: T.supportoMin, con, fsCon, hS: sup ? sup.length * T.supportoMin : 0, hC: con ? Math.round(con.length * fsCon * 1.25) : 0 };
  }
  const { ch, fasce, sup, fsSup, con, fsCon, hS, hC } = scelta;

  // posizioni: ogni fascia impila i suoi gruppi (K, S, C); sopra dal bordo alto della zona, sotto dal bordo basso del testo
  const gruppi: Gruppo[] = ['K', 'S', 'C'];
  const alte: Record<Gruppo, number> = { K: ch.h, S: hS, C: hC };
  const presente: Record<Gruppo, boolean> = { K: true, S: Boolean(sup), C: Boolean(con) };
  const y0: Partial<Record<Gruppo, number>> = {};
  for (const f of ['sopra', 'sotto'] as Fascia[]) {
    const g = gruppi.filter((x) => presente[x] && fasce[x] === f);
    if (!g.length) continue;
    const tot = g.reduce((a, x) => a + alte[x], 0) + (g.length - 1) * T.gap * 1.2;
    let y = f === 'sopra' ? T.yMin : Math.max(F.basso + T.margineViso, T.testoYMax - tot);
    for (const x of g) { y0[x] = Math.round(y); y += alte[x] + T.gap * 1.2; }
  }
  const linee = (righe: Voce[][], yIni: number, alt1: number, larg: (t: string) => number, aDestra: boolean, f: Fascia): Linea[] =>
    righe.map((r, i) => {
      const w = largRiga(r, larg), y = yIni + i * alt1;
      const x = aDestra ? Math.max(sx, dxLimite(f) - w) : sx;
      return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(alt1), ...(aDestra ? { dx: Math.round(dxLimite(f)) } : {}), parole: r };
    });
  const xk = destra ? Math.max(sx, dxLimite(fasce.K) - ch.w) : sx;
  const out: Disposizione = {
    chiave: { testo: chiaveTesto, righe: ch.righe, x: Math.round(xk), y: y0.K as number, w: Math.round(ch.w), h: ch.h, ...(destra ? { dx: Math.round(dxLimite(fasce.K)) } : {}), fontSize: ch.fontSize, startSec: chiaveStart, rect: { x: Math.round(xk), y: y0.K as number, w: Math.round(ch.w), h: ch.h }, ridotta: ch.ridotta },
    supporto: null, connettori: null, fasce,
  };
  if (sup) {
    const l = linee(sup, y0.S as number, fsSup, (t) => larghezzaSupporto(t, fsSup), destra, fasce.S);
    out.supporto = { fontSize: fsSup, linee: l, rect: rettangolo(l) };
  }
  if (con) {
    // i connettori stanno dal lato opposto della chiave (asimmetria)
    const l = linee(con, y0.C as number, Math.round(fsCon * 1.25), (t) => larghezzaSerif(t, fsCon), !destra, fasce.C);
    out.connettori = { fontSize: fsCon, linee: l, rect: rettangolo(l) };
  }
  return out;
}
const rettangolo = (linee: Linea[]): Rect => {
  const x = Math.min(...linee.map((l) => l.x)), y = Math.min(...linee.map((l) => l.y));
  return { x, y, w: Math.max(...linee.map((l) => l.x + l.w)) - x, h: Math.max(...linee.map((l) => l.y + l.h)) - y };
};


/**
 * 16:9 nativo: composizione asimmetrica. Il testo sta tutto in UNA colonna laterale libera, dal lato opposto al volto (la più larga; a parità
 * alterna), agganciato al bordo esterno della zona sicura e centrato in verticale sul volto; mai sul volto. La chiave è la più grande possibile
 * tra 200 e 130 px (a due righe se serve) e scende fino a 100 (e, solo se una parola lunga non ci sta in colonna e altrimenti coprirebbe il volto, fino a 72).
 * Sopra la chiave non c'è mai niente: chiave, supporto e connettori si impilano nella colonna.
 */
function impagina169(chiaveTesto: string, supporto: Voce[], connettori: Voce[], chiaveStart: number, viso: Box | null, destra: boolean, T: GeoTahrima, ostacolo: Box | null = null): Disposizione {
  // con una card al centro l'ostacolo è la card (il volto ci sta sotto): il testo va nello spazio libero a sinistra o a destra, mai sopra
  const F = ostacolo ?? boxVolto(viso, T);
  const sinistra = { x0: T.xMin, x1: Math.min(T.xMax, F.sx - T.margineViso) };
  const dest = { x0: Math.max(T.xMin, F.dx + T.margineViso), x1: T.xMax };
  const wS = Math.max(0, sinistra.x1 - sinistra.x0), wD = Math.max(0, dest.x1 - dest.x0);
  const preferitaDestra = Math.abs(wS - wD) < 40 ? destra : wD > wS;
  const altMax = T.testoYMax - T.yMin;
  const sizeSup = [T.supportoFont, 60, 56, T.supportoMin];
  const taglie: number[] = [];
  for (let f = T.chiaveMax; f >= T.chiavePavimento; f -= 10) taglie.push(f);
  for (let f = T.chiavePavimento - 8; f >= 72; f -= 8) taglie.push(f);

  type Prova169 = { ch: Adatta; sup: Voce[][] | null; fsSup: number; con: Voce[][] | null; fsCon: number; hS: number; hC: number; tot: number };
  const cerca = (aDestra: boolean, pavimento: number): { prova: Prova169; aDestra: boolean } | null => {
    const col = aDestra ? dest : sinistra;
    const Wc = Math.max(0, col.x1 - col.x0 - 2 * T.margineX);
    for (const fk of taglie) {
      if (fk < pavimento) break;
      const ch = disponiChiave(chiaveTesto, fk, Wc - T.barraPad, T);
      if (!ch) continue;
      for (const fs of sizeSup) {
        const sup = supporto.length ? avvolgi(supporto, Wc, (t) => larghezzaSupporto(t, fs), fs === T.supportoMin ? 3 : 2) : null;
        if (supporto.length && !sup) continue;
        const fsCon = Math.round(Math.min(T.connettoreMax, Math.max(T.connettoreMin, ch.fontSize / 6)));
        const con = connettori.length ? avvolgi(connettori, Math.min(Wc, 560), (t) => larghezzaSerif(t, fsCon), 3) : null;
        if (connettori.length && !con) continue;
        const hS = sup ? Math.round(sup.length * fs) : 0, hC = con ? Math.round(con.length * fsCon * 1.25) : 0;
        const parti = [ch.h, hS, hC].filter((h) => h > 0);
        const tot = parti.reduce((a, b) => a + b, 0) + Math.max(0, parti.length - 1) * T.gap * 1.2;
        if (tot <= altMax && ch.fontSize === fk) return { prova: { ch, sup, fsSup: fs, con, fsCon, hS, hC, tot }, aDestra };
      }
    }
    return null;
  };
  // prima la colonna preferita con la chiave ≥ 100, poi l'altra; solo se nessuna regge si scende sotto 100 (mai sul volto)
  const scelta = cerca(preferitaDestra, T.chiavePavimento) ?? cerca(!preferitaDestra, T.chiavePavimento) ?? cerca(preferitaDestra, 72) ?? cerca(!preferitaDestra, 72);
  let aDestra = scelta?.aDestra ?? preferitaDestra;
  let pr = scelta?.prova;
  if (!pr) {
    // niente regge neanche a 72 px (volto enorme): la chiave a due righe al pavimento, supporto al minimo, senza scappatoie
    const ch = disponiChiave(chiaveTesto, 72, 9999, T) ?? adattaChiave(chiaveTesto, 9999, T);
    const sup = supporto.length ? ([supporto] as Voce[][]) : null;
    const con = connettori.length ? ([connettori] as Voce[][]) : null;
    pr = { ch, sup, fsSup: T.supportoMin, con, fsCon: T.connettoreMin, hS: sup ? T.supportoMin : 0, hC: con ? Math.round(T.connettoreMin * 1.25) : 0, tot: ch.h };
  }
  const col = aDestra ? dest : sinistra;
  const { ch, sup, fsSup, con, fsCon, hS, hC } = pr;
  const lato: Fascia = aDestra ? 'destra' : 'sinistra';
  const fasce: Fasce = { K: lato, S: lato, C: lato };
  const bordo = aDestra ? col.x1 - T.margineX : col.x0 + T.margineX;
  // la pila (chiave, supporto, connettori) è centrata in verticale sul volto, dentro la zona sicura
  const gruppi: [Gruppo, number][] = [['K', ch.h], ['S', hS], ['C', hC]];
  const presenti = gruppi.filter(([, h]) => h > 0);
  const tot = presenti.reduce((a, [, h]) => a + h, 0) + Math.max(0, presenti.length - 1) * T.gap * 1.2;
  const yc = (F.alto + F.basso) / 2;
  let y = Math.max(T.yMin, Math.min(T.testoYMax - tot, Math.round(yc - tot / 2)));
  const y0: Partial<Record<Gruppo, number>> = {};
  for (const [g, h] of presenti) { y0[g] = Math.round(y); y += h + T.gap * 1.2; }

  const linee = (righe: Voce[][], yIni: number, alt1: number, larg: (t: string) => number): Linea[] =>
    righe.map((r, i) => {
      const w = largRiga(r, larg);
      return { x: Math.round(aDestra ? bordo - w : bordo), y: Math.round(yIni + i * alt1), w: Math.round(w), h: Math.round(alt1), ...(aDestra ? { dx: Math.round(bordo) } : {}), parole: r };
    });
  const xk = aDestra ? bordo - ch.w : bordo;
  const out: Disposizione = {
    chiave: { testo: chiaveTesto, righe: ch.righe, x: Math.round(xk), y: y0.K as number, w: Math.round(ch.w), h: ch.h, ...(aDestra ? { dx: Math.round(bordo) } : {}), fontSize: ch.fontSize, startSec: chiaveStart, rect: { x: Math.round(xk), y: y0.K as number, w: Math.round(ch.w), h: ch.h }, ridotta: ch.fontSize < T.chiaveMin },
    supporto: null, connettori: null, fasce,
  };
  if (sup) { const l = linee(sup, y0.S as number, fsSup, (t) => larghezzaSupporto(t, fsSup)); out.supporto = { fontSize: fsSup, linee: l, rect: rettangolo(l) }; }
  if (con) { const l = linee(con, y0.C as number, Math.round(fsCon * 1.25), (t) => larghezzaSerif(t, fsCon)); out.connettori = { fontSize: fsCon, linee: l, rect: rettangolo(l) }; }
  return out;
}

// ---------------------------------------------------------------- i beat

function personaLibera(ctx: Pick<ContestoTahrima, 'tagli' | 'eBroll'>, a: number, z: number): boolean {
  if (ctx.eBroll(a + 0.01)) return false;
  return !ctx.tagli.some((t) => t > a && t < z && ctx.eBroll(t + 0.01));
}
function baseBeat(v: string): { beat: BeatId | null; flash: boolean } {
  const [nome, extra] = String(v || '').split('+');
  return { beat: (BEAT_IDS as readonly string[]).includes(nome) ? (nome as BeatId) : null, flash: extra === 'flash' };
}

/** Entrata di una parola `msDa` ms dopo la comparsa: chiave = pop 96 → 100% + dissolvenza; il resto = dissolvenza e salita di 8 px (ease-out). */
export function entrataTesto(msDa: number, tipo: 'chiave' | 'testo'): { opacita: number; scala: number; dy: number } {
  const T = TAHRIMA;
  if (msDa < 0) return { opacita: 0, scala: tipo === 'chiave' ? T.popDa : 1, dy: tipo === 'chiave' ? 0 : T.saleY };
  const p = Math.min(1, msDa / T.entrataMs), e = 1 - (1 - p) ** 3;
  return { opacita: e, scala: tipo === 'chiave' ? T.popDa + (1 - T.popDa) * e : 1, dy: tipo === 'chiave' ? 0 : T.saleY * (1 - e) };
}

/** Il bianco piatto non si legge: luce media dietro il testo ≥ 115 oppure almeno il 20% di celle chiare (≥ 150). */
export const fondoTroppoChiaro = (luce: number, quota: number): boolean => luce >= TAHRIMA.luceChiara || quota >= TAHRIMA.quotaChiara;

/** Quota (0–1) di celle chiare (≥ 150 su 255) della griglia di luce dentro il rettangolo: un fondo misto con una felpa chiara pesa anche se la media è bassa. */
export function quotaChiara(luce: Luce, r: Rect, W: number = TAHRIMA.W, H: number = TAHRIMA.H): number {
  const cw = W / luce.colonne, ch = H / luce.righe;
  const c0 = Math.max(0, Math.min(luce.colonne - 1, Math.floor(r.x / cw))), c1 = Math.max(c0, Math.min(luce.colonne - 1, Math.floor((r.x + r.w - 1) / cw)));
  const r0 = Math.max(0, Math.min(luce.righe - 1, Math.floor(r.y / ch))), r1 = Math.max(r0, Math.min(luce.righe - 1, Math.floor((r.y + r.h - 1) / ch)));
  let n = 0, chiare = 0;
  for (let i = r0; i <= r1; i++) for (let j = c0; j <= c1; j++) { n++; if ((luce.valori[i * luce.colonne + j] ?? 0) >= TAHRIMA.cellaChiara) chiare++; }
  return n ? chiare / n : 0;
}

/** Una riga con etichetta o targhetta si vede solo da quando entra la sua prima parola: mai un rettangolo vuoto prima del testo. */
export const lineaVisibile = (l: Linea, t: number): boolean => l.parole.length > 0 && t >= l.parole[0].startSec;
/** Quante etichette (bianche o nere) e targhette (oro) sono visibili nel blocco al tempo t (sec): serve a provare che prima delle parole non ce n'è nessuna. */
export function elementiVisibili(b: BloccoTahrima, t: number): { etichette: number; targhette: number } {
  const etichette = (b.supporto?.linee ?? []).filter((l) => l.etichetta && lineaVisibile(l, t)).length;
  const targhette = b.connettori?.targhetta ? b.connettori.linee.filter((l) => lineaVisibile(l, t)).length : 0;
  return { etichette, targhette };
}

export function costruisciTahrima(words: ParolaIn[], ctx: ContestoTahrima, opz: { max?: number } = {}): { blocchi: BloccoTahrima[]; report: ReportTahrima } {
  const T = geoDi(ctx.formato);
  const blocchi = dividiInBlocchi(words, { max: opz.max });
  const accento = ctx.accento || COLORI.oro, rosso = ctx.rosso || COLORI.rosso;
  const report: ReportTahrima = { ripieghi: [], segnalazioni: [] };
  const nota = (s: string) => { if (!report.segnalazioni.includes(s)) report.segnalazioni.push(s); };
  let k = 0, negativi = 0, ultimoNeg = -9, flashFatto = false, splitN = 0, tr = 0;
  const out: BloccoTahrima[] = blocchi.map((b: Blocco, bi: number) => {
    const cl: Classificazione = ctx.ai?.[bi] ?? classificaBlocco(b.parole);
    const dopo = blocchi[bi + 1];
    const fineNaturale = Math.min(dopo ? dopo.startSec : ctx.durataSec, b.endSec + 0.35);
    let resetSec = agganciaReset(fineNaturale, ctx.tagli, b.parole[b.parole.length - 1].startSec + 0.1);
    if (dopo) resetSec = Math.min(resetSec, dopo.startSec);
    resetSec = Math.min(resetSec, ctx.durataSec);
    const a = b.startSec;

    // 1) beat voluto: override a mano → negativo (parola negativa, mai nel primo blocco, mai due di fila) → ciclo
    const forz = baseBeat(ctx.forzati?.[String(bi)] ?? '');
    // 16:9: cosa copre la camera in questo blocco (card 9:16 al centro o altro inserto); in 9:16 niente cambia
    const cop = T.colonne ? ctx.copertura?.(a, resetSec) ?? null : null;
    const neg = !cop && bi >= 1 && negativi < T.maxNegativi && ultimoNeg !== bi - 1 && b.parole.some((p) => eNegativa(p.testo));
    let voluto: BeatId = forz.beat ?? (neg ? 'beat_negativo_rombo' : CICLO[k++ % CICLO.length]);
    if (forz.beat) k++;
    // 2) ripieghi dichiarati
    let usato: BeatId = voluto;
    const ripiega = (a2: BeatId, motivo: string) => { report.ripieghi.push({ blocco: bi, voluto, usato: a2, motivo }); usato = a2; };
    if (RIPIEGO_ASSET[voluto]) {
      ripiega(RIPIEGO_ASSET[voluto] as BeatId, 'asset dedicato non disponibile (Fase 2): ripiego pulito');
      nota(`${voluto}: non disponibile senza asset dedicato, uso ${usato}`);
    }
    // lo split disegna la persona ritagliata: serve la maschera; altrimenti il collage sul girato (mai uno sfondo bianco)
    if (usato === 'split_scene' && !(personaLibera(ctx, a, resetSec) && ctx.mascheraTra(a, resetSec))) {
      ripiega('collage', 'nessun ritaglio della persona su tutto il blocco (B-roll sotto o maschera assente)');
    }
    if (usato === 'split_scene' && cop) {
      ripiega('collage', cop === 'card' ? 'una card 9:16 copre la camera al centro: niente persona ritagliata' : 'un inserto copre la camera: niente persona ritagliata');
    }
    if (usato === 'split_scene' && new Set(ctx.broll.map((c) => c.file)).size < 2) {
      ripiega('collage', 'servono almeno 2 B-roll diversi per lo split');
    }
    if (usato === 'beat_negativo_rombo') {
      nota('beat_negativo_rombo: solo la variante tipografica (mani con rim light e rombo richiedono asset dedicati)');
      negativi++; ultimoNeg = bi;
    }
    const negativo = usato === 'beat_negativo_rombo';

    // 3) livelli → testo
    const voce = (i: number): Voce => ({ testo: b.parole[i].testo, startSec: b.parole[i].startSec });
    // beat negativo: la parola gigante è proprio quella negativa (non la più lunga del blocco)
    const iNeg = negativo ? b.parole.findIndex((p) => eNegativa(p.testo)) : -1;
    const chiaveIdx = iNeg >= 0 ? [iNeg] : cl.chiave;
    const chiaveTesto = chiaveIdx.map((i) => b.parole[i].testo).join(' ');
    const sup = b.parole.map((_, i) => i).filter((i) => (cl.livelli[i] === (2 as Livello) || (cl.chiave.includes(i) && !chiaveIdx.includes(i))) && !chiaveIdx.includes(i)).map(voce);
    const con = b.parole.map((_, i) => i).filter((i) => cl.livelli[i] === (3 as Livello) && !chiaveIdx.includes(i)).map(voce);
    const viso = negativo ? null : ctx.visoNelBlocco(a, resetSec);
    const ink = false; // testo sempre chiaro: il collage sta sul girato scurito, non su bianco
    const destra = bi % 2 === 1;
    const lay = impagina(chiaveTesto, sup, con, b.parole[chiaveIdx[0]].startSec, viso, destra, usato === 'collage' || usato === 'talking_head', usato === 'talking_head', T,
      cop === 'card' ? (() => { const r = rettCard(T); return { alto: r.y, basso: r.y + r.h, sx: r.x, dx: r.x + r.w }; })() : null);
    // leggibilità: dove il testo cade sulla sagoma (vestiti scuri nel collage) o sui B-roll (split) niente testo libero, ma barra o etichetta opaca
    const sagoma = usato === 'split_scene' ? rectDi(boxSagoma(viso, T)) : null;
    const suSagoma = (r: Rect) => Boolean(sagoma) && intersecaRect(r, sagoma as Rect);
    let trattamento: Trattamento = negativo ? 'piatto' : TRATTAMENTI[tr++ % TRATTAMENTI.length];
    if (usato === 'split_scene') trattamento = 'barra';
    if (lay.supporto && sagoma) {
      for (const l of lay.supporto.linee) if (usato === 'split_scene') l.etichetta = 'nera'; else if (suSagoma({ x: l.x, y: l.y, w: l.w, h: l.h })) l.etichetta = 'bianca';
    }
    const testoChiaro = negativo || !ink;
    let colChiave: string = trattamento === 'barra' ? COLORI.bianco : testoChiaro ? COLORI.bianco : COLORI.inchiostro;
    const colTesto = testoChiaro ? COLORI.bianco : COLORI.inchiostro;
    const targhetta = usato === 'collage' || usato === 'split_scene' || (!negativo && bi % 2 === 1);
    // talking_head: dove la luce dietro il testo è troppo alta per il bianco piatto (felpa chiara) → inchiostro scuro #1E1E20; la chiave → barra oro piena
    // con testo scuro (niente box improvvisati, ombre o stroke). La scelta di ogni pezzo va in work/tahrima.json. Senza luce misurata resta il bianco
    const leggibilita: Leggibilita[] = [];
    let barraOro = false;
    // talking_head e collage (girato scurito, non nero): stessa misura della luce dietro ogni pezzo di testo
    // sotto una card o un inserto la luce della camera non vale: lo strato visibile è scurito (card) o non misurato (inserto) → bianco, e si scrive perché
    const luceGrezza = !cop && (usato === 'talking_head' || usato === 'collage') ? ctx.luceA?.((a + resetSec) / 2) ?? null : null;
    // collage: il girato è scurito dal velo (~0,7 della luce originale): si confronta la luce che si vede davvero, così l'inchiostro scatta solo su fondi davvero chiari (cielo), non sulla felpa scurita
    const luceTh = luceGrezza && usato === 'collage' ? { ...luceGrezza, valori: luceGrezza.valori.map((v) => v * T.luceVelo) } : luceGrezza;
    if (luceTh) {
      const misura = (r: Rect) => ({ luce: Math.round(luceMedia(luceTh, r, T.W, T.H)), quota: +quotaChiara(luceTh, r, T.W, T.H).toFixed(2) });
      const chiaro = (m: { luce: number; quota: number }) => fondoTroppoChiaro(m.luce, m.quota);
      const motivo = (m: { luce: number; quota: number }) => (m.luce >= T.luceChiara ? `luce ${m.luce} ≥ ${T.luceChiara}` : `${Math.round(m.quota * 100)}% celle chiare ≥ ${Math.round(T.quotaChiara * 100)}%`);
      const mk = misura(lay.chiave.rect);
      if (!chiaro(mk)) leggibilita.push({ zona: 'chiave', luce: mk.luce, quotaChiara: mk.quota, scelta: 'bianco' });
      else if (trattamento === 'barra') leggibilita.push({ zona: 'chiave', luce: mk.luce, quotaChiara: mk.quota, scelta: 'barra_nera', motivo: `${motivo(mk)}: barra nera già opaca` }); // il bianco ci sta
      else { trattamento = 'barra'; barraOro = true; colChiave = INCHIOSTRO; leggibilita.push({ zona: 'chiave', luce: mk.luce, quotaChiara: mk.quota, scelta: 'barra_oro', motivo: motivo(mk) }); }
      const righe = (z: typeof lay.supporto, nome: string, targhettaOpaca = false) => (z?.linee ?? []).forEach((l, i) => {
        const m = misura({ x: l.x, y: l.y, w: l.w, h: l.h });
        if (!chiaro(m)) leggibilita.push({ zona: `${nome}:${i}`, luce: m.luce, quotaChiara: m.quota, scelta: 'bianco' });
        else if (targhettaOpaca) leggibilita.push({ zona: `${nome}:${i}`, luce: m.luce, quotaChiara: m.quota, scelta: 'targhetta_oro', motivo: `${motivo(m)}: targhetta oro piena con testo scuro` });
        else { l.colore = INCHIOSTRO; leggibilita.push({ zona: `${nome}:${i}`, luce: m.luce, quotaChiara: m.quota, scelta: 'inchiostro', motivo: motivo(m) }); }
      });
      righe(lay.supporto, 'supporto');
      righe(lay.connettori, 'connettori', usato === 'collage' && targhetta && !negativo);
    }
    if (cop && (usato === 'talking_head' || usato === 'collage')) {
      const motivo = cop === 'card' ? 'card 9:16 sopra la camera: fondo scurito dal velo, la luce della camera non decide' : 'inserto sopra la camera: la luce della camera non decide';
      const una = (zona: string) => leggibilita.push({ zona, luce: 0, quotaChiara: 0, scelta: 'bianco', motivo });
      una('chiave');
      lay.supporto?.linee.forEach((_, i) => una(`supporto:${i}`));
      lay.connettori?.linee.forEach((_, i) => una(`connettori:${i}`));
    }
    const angolo = ANGOLI[bi % ANGOLI.length];

    const blocco: BloccoTahrima = {
      startSec: a, resetSec, beat: usato, voluto, formato: T.formato as Formato, copertura: cop, maschera: usato === 'split_scene',
      flash: false, sfondo: negativo ? 'rosso' : usato === 'collage' && cop !== 'card' ? 'scuro' : 'trasparente', accento, rosso,
      chiave: { ...lay.chiave, trattamento, colore: colChiave, ...(barraOro ? { barra: 'oro' as const } : {}) },
      supporto: lay.supporto ? { ...lay.supporto, colore: colTesto, targhetta: false, angolo: 0 } : null,
      connettori: lay.connettori ? { ...lay.connettori, colore: targhetta && !negativo ? COLORI.inchiostro : colTesto, targhetta, angolo } : null,
      fasce: lay.fasce,
      leggibilita,
      sagoma,
      sfx: [],
      viso,
      ...(negativo ? { variante: 'tipografica' as const } : {}),
    };
    if (negativo) {
      // parola gigante a tutta larghezza (fino a 420 px), al centro della zona sicura, a opacità bassa
      let fs = 420;
      while (fs > 160 && larghezzaChiave(chiaveTesto, fs) > T.xMax - T.xMin) fs -= 4;
      const w = larghezzaChiave(chiaveTesto, fs);
      blocco.fantasma = { testo: chiaveTesto, fontSize: fs, x: Math.round(Math.max(T.xMin, (T.W - w) / 2)), y: Math.round((T.yMin + T.yMax) / 2 - fs * 0.5), w };
    }
    if (usato === 'split_scene') {
      const lista = ctx.broll.filter((c, i, arr) => arr.findIndex((x) => x.file === c.file) === i);
      blocco.split = { a: lista[splitN % lista.length], b: lista[(splitN + 1) % lista.length] };
      splitN++;
      blocco.sfx.push({ tipo: 'wipe', sec: a });
    }
    // flash invertito: al massimo una volta nel video, sul primo beat negativo (o dove lo chiede l'override)
    if (!flashFatto && (forz.flash || negativo)) { blocco.flash = true; flashFatto = true; }
    return blocco;
  });
  return { blocchi: out, report };
}

/** Le finestre della persona divise per beat: `tutte` (collage e split_scene) e `split` (solo lo split, che vuole il contorno oro nel ritaglio). */
export function finestrePersonaTipi(words: ParolaIn[], ctx: Omit<ContestoTahrima, 'mascheraTra'>): { tutte: [number, number][]; split: [number, number][] } {
  const { blocchi } = costruisciTahrima(words, { ...ctx, mascheraTra: () => true });
  const f = (ok: (b: BloccoTahrima) => boolean) => blocchi.filter((b) => b.maschera && ok(b) && b.resetSec > b.startSec).map((b) => [b.startSec, b.resetSec] as [number, number]);
  return { tutte: f(() => true), split: f((b) => b.beat === 'split_scene') };
}

/** Finestre [da, a] in cui serve il ritaglio della persona (beat collage e split_scene), come se la maschera ci fosse ovunque. */
export function finestrePersona(words: ParolaIn[], ctx: Omit<ContestoTahrima, 'mascheraTra'>): [number, number][] {
  const { blocchi } = costruisciTahrima(words, { ...ctx, mascheraTra: () => true });
  return blocchi.filter((b) => b.maschera && b.resetSec > b.startSec).map((b) => [b.startSec, b.resetSec] as [number, number]);
}


/** Il riassunto ispezionabile (work/tahrima.json): un record per blocco con tempo, chiave, beat, trattamento, corpo, maschera, fasce e ripieghi. */
export function riassuntoTahrima(blocchi: BloccoTahrima[], report: ReportTahrima, opz: { stile: string; accento?: string; rosso?: string }) {
  const zona = (z: ZonaTesto | null) => (z ? { corpo: z.fontSize, rect: z.rect, righe: z.linee.map((l) => l.parole.map((p) => p.testo).join(' ')), etichette: z.linee.map((l) => l.etichetta ?? null) } : null);
  return {
    stile: opz.stile,
    accento: opz.accento ?? COLORI.oro,
    rosso: opz.rosso ?? COLORI.rosso,
    blocchi: blocchi.map((b, i) => ({
      blocco: i,
      formato: b.formato,
      ...(b.copertura ? { copertura: b.copertura } : {}),
      da: +b.startSec.toFixed(2),
      a: +b.resetSec.toFixed(2),
      chiave: b.chiave.testo,
      beat: b.beat,
      voluto: b.voluto,
      trattamento: b.chiave.trattamento,
      ...(b.chiave.barra ? { barra: b.chiave.barra } : {}),
      corpo: b.chiave.fontSize,
      chiaveRidotta: b.chiave.ridotta,
      maschera: b.maschera,
      flash: b.flash,
      ...(b.variante ? { variante: b.variante } : {}),
      sfondo: b.sfondo,
      fasce: b.fasce,
      ...(b.leggibilita.length ? { leggibilita: b.leggibilita } : {}),
      rect: b.chiave.rect,
      supporto: zona(b.supporto),
      connettori: zona(b.connettori),
      ...(b.split ? { split: [b.split.a.file, b.split.b.file] } : {}),
      sfx: b.sfx,
    })),
    ripieghi: report.ripieghi,
    segnalazioni: report.segnalazioni,
  };
}
