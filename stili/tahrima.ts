// Stile `blackden-tahrima-v1` (17/12, Fase 1, solo 9:16): edit editoriale da podcast, talking head + inserti. Tutto minuscolo, due font
// (Inter 900 per le parole chiave, Instrument Serif corsivo per connettori), 3 livelli, accumulo parola per parola, reset a fine blocco.
// Modulo puro (niente Remotion): impagina i blocchi, sceglie il beat visivo di ogni blocco (con ripieghi dichiarati quando manca un
// asset o la persona) e dà le misure già pronte. Riusa da gerarchia.ts solo funzioni pure (blocchi, classificazione, misure del testo):
// niente di quel file cambia, quindi la #84 resta com'è.
import {
  agganciaReset, classificaBlocco, dividiInBlocchi, larghezzaTesto,
  type Blocco, type Box, type Classificazione, type Livello, type ParolaIn, type Rect,
} from './gerarchia.ts';

export const TAHRIMA = {
  W: 1080,
  H: 1920,
  // zona sicura del 9:16 (tassativa): niente sopra 240, né sotto 1530; sotto 970 non oltre 920 (tasti di Instagram)
  xMin: 60, xMax: 1020, yMin: 240, yMax: 1530, uiCutX: 920, uiCutY: 970,
  // il testo finisce sopra il watermark (che sta a 1496): niente collisioni sul fondo della zona sicura
  testoYMax: 1470,
  margineX: 24,
  // padding fisso della barra piena attorno alla chiave (sempre dentro la zona sicura)
  barraPad: 20,
  // la stima di larghezza di Inter nei pesi pieni è corta di ~6% sul render vero (verificato con le zone disegnate): fattori prudenti
  corr900: 1.07, corr800: 1.045,
  chiaveMax: 240, chiaveMin: 180, chiavePavimento: 100, // chiave: 180–240 px (sotto 180 solo se la parola non ci sta nella zona sicura, mai sotto 100)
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
  watermark: { testo: 'BLACK DEN', opacita: 0.4, y: 1496, fontSize: 24 },
} as const;

export const COLORI = {
  inchiostro: '#141416', nero: '#0B0B0C', bianco: '#FFFFFF', oro: '#F5B041',
  rosso: '#C0141C', rossoScuro: '#2A0709',
} as const;

export const BEAT_IDS = [
  'talking_head', 'collage_bianco', 'split_scene', 'piramide_tv', 'prodotto_piedistallo', 'beat_negativo_rombo', 'chiusura_illustrazione',
] as const;
export type BeatId = (typeof BEAT_IDS)[number];
/** Beat che la Fase 1 disegna davvero (il negativo solo nella variante tipografica). */
export const BEAT_FASE1: readonly BeatId[] = ['talking_head', 'collage_bianco', 'split_scene', 'beat_negativo_rombo'];
/** Dove ricade un beat che chiede asset dedicati (Fase 2) o ancora non disegnato. */
export const RIPIEGO_ASSET: Partial<Record<BeatId, BeatId>> = {
  piramide_tv: 'split_scene',
  prodotto_piedistallo: 'collage_bianco',
  chiusura_illustrazione: 'talking_head',
};
const CICLO: BeatId[] = ['talking_head', 'collage_bianco', 'split_scene'];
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
  durataSec: number;
  /** B-roll del montaggio (file diversi, in ordine di comparsa): servono a `split_scene`. */
  broll: ClipB[];
  /** override a mano: {"<blocco>": "split_scene" | "split_scene+flash"} (piano.tahrimaBeat). */
  forzati?: Record<string, string>;
  accento?: string;
  rosso?: string;
};

export type Linea = { x: number; y: number; w: number; h: number; /** bordo destro se la riga è allineata a destra (il disegno ancora la riga lì: niente errori di stima). */ dx?: number; parole: { testo: string; startSec: number }[] };
export type ZonaTesto = { fontSize: number; colore: string; linee: Linea[]; rect: Rect; targhetta: boolean; angolo: number };
export type ChiaveOut = {
  testo: string; righe: string[]; x: number; y: number; w: number; h: number; dx?: number; fontSize: number; startSec: number;
  trattamento: Trattamento; colore: string; rect: Rect; ridotta: boolean;
};
export type Ripiego = { blocco: number; voluto: BeatId; usato: BeatId; motivo: string };
export type BloccoTahrima = {
  startSec: number;
  resetSec: number;
  beat: BeatId;
  voluto: BeatId;
  /** vero se il beat disegna la persona ritagliata (collage_bianco, split_scene). */
  maschera: boolean;
  flash: boolean;
  variante?: 'tipografica';
  sfondo: 'trasparente' | 'bianco' | 'rosso';
  accento: string;
  rosso: string;
  chiave: ChiaveOut;
  supporto: ZonaTesto | null;
  connettori: ZonaTesto | null;
  /** beat negativo: la parola gigante semitrasparente dietro il testo. */
  fantasma?: { testo: string; fontSize: number; x: number; y: number; w: number };
  split?: { a: ClipB; b: ClipB };
  sfx: { tipo: 'wipe' | 'pan'; sec: number }[];
  viso: Box | null;
};
export type ReportTahrima = { ripieghi: Ripiego[]; segnalazioni: string[] };

// ---------------------------------------------------------------- misure del testo

const LARGH_SERIF = 0.44; // Instrument Serif corsivo: larghezza media di un carattere / corpo (stima, nessuna metrica nel repo)
export const larghezzaSerif = (testo: string, fontSize: number) => Math.round([...testo].length * fontSize * LARGH_SERIF);
export const larghezzaChiave = (testo: string, fontSize: number) => Math.round(larghezzaTesto(testo, fontSize, 900, TAHRIMA.tracking) * TAHRIMA.corr900);
export const larghezzaSupporto = (testo: string, fontSize: number) => Math.round(larghezzaTesto(testo, fontSize, 800, -0.02) * TAHRIMA.corr800);

export type Adatta = { fontSize: number; righe: string[]; w: number; h: number; ridotta: boolean };
/** La chiave più grande possibile tra 180 e 240 px dentro 896 px di larghezza; a due righe (una parola per riga) se serve; sotto 180 solo se non ci sta. */
export function adattaChiave(testo: string, maxW: number = TAHRIMA.chiaveLarghezzaMax): Adatta {
  const T = TAHRIMA;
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
export function boxVolto(viso: Box | null): Box {
  if (!viso) return { alto: 430, basso: 1010, sx: 300, dx: 780 };
  const h = viso.basso - viso.alto, lw = viso.dx - viso.sx;
  return { alto: viso.alto - 0.35 * h, basso: viso.basso + 0.15 * h, sx: viso.sx - 0.4 * lw, dx: viso.dx + 0.4 * lw };
}

type Pila = { chiave: Adatta; supporto: Voce[][] | null; connettori: Voce[][] | null; fsSup: number; fsCon: number; hK: number; hS: number; hC: number };
type ZonaGrezza = Omit<ZonaTesto, 'colore' | 'targhetta' | 'angolo'>;

function costruisciPila(ch: Adatta, supporto: Voce[], connettori: Voce[], maxW: number = 896): Pila {
  const T = TAHRIMA;
  const fsCon = Math.round(Math.min(T.connettoreMax, Math.max(T.connettoreMin, ch.fontSize / 6)));
  let fsSup = T.supportoFont;
  const larg = (fs: number) => (t: string) => larghezzaSupporto(t, fs);
  let sup = supporto.length ? avvolgi(supporto, maxW, larg(fsSup), 2) : null;
  while (supporto.length && !sup && fsSup > T.supportoMin) sup = avvolgi(supporto, maxW, larg((fsSup -= 4)), 2);
  if (supporto.length && !sup) sup = avvolgi(supporto, maxW, larg(T.supportoMin), 3) ?? [supporto];
  const con = connettori.length ? avvolgi(connettori, 640, (t) => larghezzaSerif(t, fsCon), 3) ?? [connettori] : null;
  return {
    chiave: ch, supporto: sup, connettori: con, fsSup, fsCon, hK: ch.h,
    hS: sup ? Math.round(sup.length * fsSup) : 0, hC: con ? Math.round(con.length * fsCon * 1.25) : 0,
  };
}

/**
 * Posti del testo di un blocco: chiave e supporto insieme nello spazio libero più ampio (sopra o sotto il volto), i connettori
 * nell'altro spazio se ci stanno (se no sotto il supporto). Se la pila non ci sta, la chiave si stringe a passi di 10 px (mai sotto 100).
 * `destra`: blocchi alterni allineati a destra, per la composizione asimmetrica.
 */
export function impagina(chiaveTesto: string, supporto: Voce[], connettori: Voce[], chiaveStart: number, viso: Box | null, destra: boolean): { chiave: Omit<ChiaveOut, 'trattamento' | 'colore'>; supporto: ZonaGrezza | null; connettori: ZonaGrezza | null } {
  const T = TAHRIMA;
  const F = boxVolto(viso);
  const sopra = Math.max(0, F.alto - T.margineViso - T.yMin);
  const sotto = Math.max(0, T.testoYMax - (F.basso + T.margineViso));
  const primo: 'sopra' | 'sotto' = sopra >= sotto ? 'sopra' : 'sotto';
  const spazioAmpio = primo === 'sopra' ? sopra : sotto;
  const spazioAltro = primo === 'sopra' ? sotto : sopra;
  const sx = T.xMin + T.margineX;
  const dxLimite = (y: number) => (y < T.uiCutY ? T.xMax : T.uiCutX) - T.margineX;

  // pila in basso (sotto y 970): niente oltre x 920, quindi la chiave e il supporto si stringono a 812 px
  const maxW = (primo === 'sotto' ? T.uiCutX - T.margineX - sx : T.xMax - T.margineX - sx) - T.barraPad;
  let ch = adattaChiave(chiaveTesto, maxW);
  let pila = costruisciPila(ch, supporto, connettori, maxW);
  const altroOk = (p: Pila) => p.hC > 0 && p.hC <= spazioAltro;
  const altezzaPila = (p: Pila) => p.hK + (p.hS ? T.gap + p.hS : 0) + (p.hC && !altroOk(p) ? Math.round(T.gap * 1.4) + p.hC : 0);
  while (altezzaPila(pila) > spazioAmpio && ch.fontSize > T.chiavePavimento) {
    const fs = Math.max(T.chiavePavimento, ch.fontSize - 10);
    ch = { ...ch, fontSize: fs, w: Math.round(ch.w * (fs / ch.fontSize)), h: Math.round(ch.righe.length * fs * T.interlinea), ridotta: fs < T.chiaveMin };
    pila = costruisciPila(ch, supporto, connettori, maxW);
  }
  const nellAltro = altroOk(pila);
  const tot = altezzaPila(pila);
  // sopra: la pila parte dal bordo alto della zona; sotto: finisce sul bordo basso (più lontana dal volto)
  const y0 = primo === 'sopra' ? T.yMin : Math.max(F.basso + T.margineViso, T.testoYMax - tot);
  const linee = (righe: Voce[][], yIni: number, fs: number, alt: number, larg: (t: string) => number, aDestra: boolean): Linea[] =>
    righe.map((r, i) => {
      const w = largRiga(r, larg), y = yIni + i * alt;
      const x = aDestra ? Math.max(sx, dxLimite(y + alt) - w) : sx;
      return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(alt), ...(aDestra ? { dx: Math.round(dxLimite(y + alt)) } : {}), parole: r };
    });
  const xk = destra ? Math.max(sx, dxLimite(y0 + ch.h) - ch.w) : sx;
  const out: { chiave: Omit<ChiaveOut, 'trattamento' | 'colore'>; supporto: ZonaGrezza | null; connettori: ZonaGrezza | null } = {
    chiave: { testo: chiaveTesto, righe: ch.righe, x: Math.round(xk), y: Math.round(y0), w: Math.round(ch.w), h: ch.h, ...(destra ? { dx: Math.round(dxLimite(y0 + ch.h)) } : {}), fontSize: ch.fontSize, startSec: chiaveStart, rect: { x: Math.round(xk), y: Math.round(y0), w: Math.round(ch.w), h: ch.h }, ridotta: ch.ridotta },
    supporto: null, connettori: null,
  };
  let y = y0 + ch.h + T.gap;
  if (pila.supporto) {
    const l = linee(pila.supporto, y, pila.fsSup, pila.fsSup, (t) => larghezzaSupporto(t, pila.fsSup), destra);
    out.supporto = { fontSize: pila.fsSup, linee: l, rect: rettangolo(l) };
    y += pila.hS + Math.round(T.gap * 1.4);
  }
  if (pila.connettori) {
    const yc = nellAltro ? (primo === 'sopra' ? Math.max(F.basso + T.margineViso, T.testoYMax - pila.hC) : T.yMin) : y;
    // i connettori stanno dal lato opposto della chiave (asimmetria)
    const l = linee(pila.connettori, yc, pila.fsCon, Math.round(pila.fsCon * 1.25), (t) => larghezzaSerif(t, pila.fsCon), !destra);
    out.connettori = { fontSize: pila.fsCon, linee: l, rect: rettangolo(l) };
  }
  return out;
}
const rettangolo = (linee: Linea[]): Rect => {
  const x = Math.min(...linee.map((l) => l.x)), y = Math.min(...linee.map((l) => l.y));
  return { x, y, w: Math.max(...linee.map((l) => l.x + l.w)) - x, h: Math.max(...linee.map((l) => l.y + l.h)) - y };
};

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

export function costruisciTahrima(words: ParolaIn[], ctx: ContestoTahrima, opz: { max?: number } = {}): { blocchi: BloccoTahrima[]; report: ReportTahrima } {
  const T = TAHRIMA;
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
    const neg = bi >= 1 && negativi < T.maxNegativi && ultimoNeg !== bi - 1 && b.parole.some((p) => eNegativa(p.testo));
    let voluto: BeatId = forz.beat ?? (neg ? 'beat_negativo_rombo' : CICLO[k++ % CICLO.length]);
    if (forz.beat) k++;
    // 2) ripieghi dichiarati
    let usato: BeatId = voluto;
    const ripiega = (a2: BeatId, motivo: string) => { report.ripieghi.push({ blocco: bi, voluto, usato: a2, motivo }); usato = a2; };
    if (RIPIEGO_ASSET[voluto]) {
      ripiega(RIPIEGO_ASSET[voluto] as BeatId, 'asset dedicato non disponibile (Fase 2): ripiego pulito');
      nota(`${voluto}: non disponibile senza asset dedicato, uso ${usato}`);
    }
    if ((usato === 'collage_bianco' || usato === 'split_scene') && !(personaLibera(ctx, a, resetSec) && ctx.mascheraTra(a, resetSec))) {
      ripiega('talking_head', 'nessun ritaglio della persona su tutto il blocco (B-roll sotto o maschera assente)');
    }
    if (usato === 'split_scene' && new Set(ctx.broll.map((c) => c.file)).size < 2) {
      ripiega(personaLibera(ctx, a, resetSec) && ctx.mascheraTra(a, resetSec) ? 'collage_bianco' : 'talking_head', 'servono almeno 2 B-roll diversi per lo split');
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
    const ink = usato === 'collage_bianco';
    const destra = bi % 2 === 1;
    const lay = impagina(chiaveTesto, sup, con, b.parole[chiaveIdx[0]].startSec, viso, destra);
    const trattamento: Trattamento = negativo ? 'piatto' : TRATTAMENTI[tr++ % TRATTAMENTI.length];
    const testoChiaro = negativo || !ink;
    const colChiave = trattamento === 'barra' ? COLORI.bianco : testoChiaro ? COLORI.bianco : COLORI.inchiostro;
    const colTesto = testoChiaro ? COLORI.bianco : COLORI.inchiostro;
    const targhetta = usato === 'collage_bianco' || (!negativo && bi % 2 === 1);
    const angolo = ANGOLI[bi % ANGOLI.length];

    const blocco: BloccoTahrima = {
      startSec: a, resetSec, beat: usato, voluto, maschera: usato === 'collage_bianco' || usato === 'split_scene',
      flash: false, sfondo: negativo ? 'rosso' : usato === 'collage_bianco' ? 'bianco' : 'trasparente', accento, rosso,
      chiave: { ...lay.chiave, trattamento, colore: colChiave },
      supporto: lay.supporto ? { ...lay.supporto, colore: colTesto, targhetta: false, angolo: 0 } : null,
      connettori: lay.connettori ? { ...lay.connettori, colore: targhetta && !negativo ? COLORI.inchiostro : colTesto, targhetta, angolo } : null,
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

/** Finestre [da, a] in cui serve il ritaglio della persona (beat collage_bianco e split_scene), come se la maschera ci fosse ovunque. */
export function finestrePersona(words: ParolaIn[], ctx: Omit<ContestoTahrima, 'mascheraTra'>): [number, number][] {
  const { blocchi } = costruisciTahrima(words, { ...ctx, mascheraTra: () => true });
  return blocchi.filter((b) => b.maschera && b.resetSec > b.startSec).map((b) => [b.startSec, b.resetSec] as [number, number]);
}

