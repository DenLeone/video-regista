// 🧩 Editorial lockup (blackden-cinema-v1): le parole di una frase del gancio si incastrano in un blocco a più righe e restano
// visibili insieme fino alla fine della frase. Qui solo la logica pura (scelta della parola hero, divisione lead-in / hero / tail,
// frasi nella finestra d'apertura, geometria): niente React e niente misure di font, così si prova in Node (--experimental-strip-types).

export type ParolaLockup = { text: string; startSec: number; endSec: number; accent?: boolean };
export type Lockup = {
  startSec: number;
  /** fine della frase: le parole restano insieme fino a qui. */
  endSec: number;
  words: ParolaLockup[];
  /** indice (in `words`) della parola hero. */
  heroIndex: number;
  /** ingombro del viso misurato in questo tratto (px del frame del formato: capelli, mento, lati): il lockup non lo copre mai (adattatore). */
  viso?: VisoBox;
};
export type VisoBox = { alto: number; basso: number; sx: number; dx: number };
export type LockupDiviso = { leadIn: ParolaLockup[]; hero: ParolaLockup; tail: ParolaLockup[] };

// Parole che non possono essere la hero (italiano + inglese): articoli, preposizioni, pronomi, ausiliari, congiunzioni, «ho/ha».
const STOP_IT = 'io tu lui lei noi voi il lo la i gli le un uno una di a da in con su per tra fra e ed o ma se che chi cui non né più poi già ho hai ha abbiamo avete hanno sono sei è siamo siete era ero fu sarà sarebbe questo questa questi queste quello quella quelli quelle mi ti si ci vi lo li ne mio mia miei mie tuo tua suo sua nostro vostro loro come quando dove perché perche cosa anche ancora ogni mai solo però pero allora quindi dunque così cosi qui qua lì là del dello della dei degli delle al allo alla ai agli alle dal dallo dalla dai dagli dalle nel nello nella nei negli nelle sul sullo sulla sui sugli sulle subito'.split(' ');
const STOP_EN = 'the a an of to in on at for from by with and or but if that this these those it its is are was were be been am i you he she we they me my your his her our their them us do does did have has had not no so as than then just very really also too all any'.split(' ');
export const STOP_WORDS: ReadonlySet<string> = new Set([...STOP_IT, ...STOP_EN]);

/** La parola senza punteggiatura e in minuscolo (per confronti e stop-word). */
export const normalizza = (t: string): string => t.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
const apostrofo = (t: string): string => t.toLowerCase().replace(/^(l|un|dell|all|dall|nell|sull|quell|c|d|m|t|s|n|v)['’]/u, '');
export const eStopWord = (t: string): boolean => STOP_WORDS.has(normalizza(apostrofo(t))) || normalizza(t).length < 2;

/**
 * La parola hero di una frase: prima quella che la regia ha già marcato (`accent`, o una in `suggerite`), poi i numeri, poi la più
 * lunga che non sia una stop-word (a parità l'ultima: la parola forte sta spesso in fondo). Tutte stop-word: la più lunga.
 */
export function sceglieHero(words: readonly ParolaLockup[], suggerite: readonly string[] = [], ammessi?: readonly number[]): number {
  if (!words.length) return -1;
  if (ammessi && ammessi.length) {
    // stessa scelta, ma solo fra le posizioni ammesse (es. quelle che lasciano 2–3 parole di coda)
    const sub = ammessi.map((i) => words[i]);
    return ammessi[sceglieHero(sub, suggerite)];
  }
  const sugg = new Set(suggerite.map(normalizza).filter(Boolean));
  const marcata = words.findIndex((w) => w.accent || sugg.has(normalizza(w.text)));
  if (marcata >= 0) return marcata;
  const numero = words.findIndex((w) => /\d/.test(w.text));
  if (numero >= 0) return numero;
  const lunghezza = (w: ParolaLockup) => normalizza(w.text).length;
  let best = -1;
  words.forEach((w, i) => {
    if (eStopWord(w.text)) return;
    if (best < 0 || lunghezza(w) >= lunghezza(words[best])) best = i;
  });
  if (best >= 0) return best;
  return words.reduce((b, w, i) => (lunghezza(w) >= lunghezza(words[b]) ? i : b), 0);
}

/** Divide la frase in lead-in (prima della hero), hero e tail (dopo). Anche su 1–3 parole, anche senza lead-in o senza tail. */
export function dividiLockup(words: readonly ParolaLockup[], heroIndex: number): LockupDiviso {
  const i = Math.min(Math.max(0, heroIndex), words.length - 1);
  return { leadIn: words.slice(0, i), hero: words[i], tail: words.slice(i + 1) };
}

export type OpzioniLockup = {
  /** le frasi cominciano nei primi `finestraSec` secondi (i pezzi che cominciano dopo diventano sottotitoli). */
  finestraSec: number;
  /** parole al massimo per lockup (lead-in + hero + tail): 4–7, così una frase di 10 parole fa 2 blocchi e non 4. */
  maxParole?: number;
  /** una pausa più lunga di così chiude la frase. */
  pausaSec?: number;
  /** quanto resta ferma la frase dopo la sua ultima parola (se non ne segue un'altra subito). */
  codaSec?: number;
  suggerite?: readonly string[];
};

/**
 * Spezza una frase lunga in pezzi bilanciati di al massimo `max` parole. Un pezzo non finisce mai con una stop-word o un ausiliare («ho», «e», «il»):
 * passa all'inizio del pezzo dopo, dove è lead-in. Un ultimo pezzo fatto solo di stop-word (orfano) torna nel precedente.
 */
export function spezzaFrase<T extends { text: string }>(parole: readonly T[], max: number): T[][] {
  // pezzi bilanciati: 10 parole con max 7 fanno 5+5 (non 7+3)
  const n = Math.max(1, Math.ceil(parole.length / Math.max(1, max)));
  const obiettivo = Math.ceil(parole.length / n);
  const pezzi: T[][] = [];
  let i = 0;
  while (i < parole.length) {
    let fine = Math.min(parole.length, i + obiettivo);
    if (fine < parole.length) while (fine - i > 1 && eStopWord(parole[fine - 1].text)) fine -= 1;
    pezzi.push(parole.slice(i, fine));
    i = fine;
  }
  // un ultimo pezzo fatto solo di stop-word, o troppo corto (< 3 parole) se ci sta, torna nel precedente
  const ultimo = pezzi[pezzi.length - 1];
  if (pezzi.length > 1 && (ultimo.every((w) => eStopWord(w.text)) || (ultimo.length < 3 && pezzi[pezzi.length - 2].length + ultimo.length <= max))) {
    pezzi.pop();
    pezzi[pezzi.length - 1].push(...ultimo);
  }
  return pezzi;
}

/** Quante parole di lead-in e di coda sono ammesse in un lockup a 3 livelli (lead ≤ 3, tail 2–3). */
export const LEAD_MAX = 3;
export const TAIL_MIN = 2;
export const TAIL_MAX = 3;

/**
 * Le posizioni della hero che danno il layout a 3 righe: lead-in di al massimo 3 parole e coda di 2–3 parole. Solo per pezzi da 5 parole
 * in su; sotto, nessun vincolo (la scelta resta quella di sceglieHero). Così la hero non cade sull'ultima parola quando c'è una coda.
 */
export function posizioniHero(n: number): number[] | undefined {
  if (n < 5) return undefined;
  const ok: number[] = [];
  for (let i = 0; i < n; i += 1) if (i <= LEAD_MAX && n - 1 - i >= TAIL_MIN && n - 1 - i <= TAIL_MAX) ok.push(i);
  return ok.length ? ok : undefined;
}

/**
 * Le frasi del gancio nella finestra d'apertura: una frase finisce a fine periodo (. ! ? …) o con una pausa lunga, poi si spezza in
 * pezzi di `maxParole` (spezzaFrase). Ogni lockup resta visibile fino all'inizio del successivo (o `codaSec` dopo la sua ultima parola).
 */
export function costruisciLockups(words: readonly ParolaLockup[], opz: OpzioniLockup): Lockup[] {
  const { finestraSec, maxParole = 7, pausaSec = 0.6, codaSec = 0.4, suggerite = [] } = opz;
  const ordinate = [...words].sort((a, b) => a.startSec - b.startSec);
  const frasi: ParolaLockup[][] = [];
  let corrente: ParolaLockup[] = [];
  for (const w of ordinate) {
    const ultima = corrente[corrente.length - 1];
    if (!corrente.length && w.startSec >= finestraSec) break;
    if (ultima && (w.startSec - ultima.endSec > pausaSec || /[.!?…]$/.test(ultima.text))) {
      frasi.push(corrente);
      corrente = [];
      if (w.startSec >= finestraSec) break;
    }
    corrente.push(w);
  }
  if (corrente.length) frasi.push(corrente);
  const pezzi = frasi.flatMap((f) => spezzaFrase(f, maxParole)).filter((p) => p[0].startSec < finestraSec);
  return pezzi.map((parole, k) => {
    const ultima = parole[parole.length - 1];
    // il lockup finisce prima che cominci il successivo (o la prima parola che non è nel lockup: sarà un sottotitolo), mai oltre `codaSec`
    const dopo = ordinate[ordinate.indexOf(ultima) + 1];
    const prossima = pezzi[k + 1]?.[0] ?? dopo;
    const fine = prossima ? Math.min(prossima.startSec, ultima.endSec + codaSec) : ultima.endSec + codaSec;
    return { startSec: parole[0].startSec, endSec: Number(Math.max(fine, ultima.endSec).toFixed(3)), words: parole, heroIndex: sceglieHero(parole, suggerite, posizioniHero(parole.length)) };
  });
}

/** Le parole che restano sottotitoli: quelle dopo l'ultima parola dei lockup (nessuna parola si perde, nessuna è doppia). */
export function paroleDopoLockups<T extends { startSec: number }>(words: readonly T[], lockups: readonly Lockup[]): T[] {
  const ultima = lockups.length ? lockups[lockups.length - 1].words[lockups[lockups.length - 1].words.length - 1].startSec : -Infinity;
  return words.filter((w) => w.startSec > ultima);
}

/** Quando finiscono tutte le frasi del gancio (da qui partono i sottotitoli minimali). */
export const fineLockups = (lockups: readonly Lockup[]): number => (lockups.length ? Math.max(...lockups.map((l) => l.endSec)) : 0);

export type Box = { left: number; top: number; width: number };
export type Misure = { leadW: number; heroW: number; tailW: number };
export type Riga = { left: number; top: number; size: number; width: number };
export type LayoutLockup = { lead: Riga | null; hero: Riga; tail: Riga | null; bottom: number; /** larghezza dell'ingombro del blocco */ larghezza: number };

/**
 * Interlinea (moltiplicatore del corpo) delle tre righe. La hero ha più aria sotto (1,18): i discendenti del corsivo Playfair (la «f» di
 * «microfono») non toccano la coda.
 */
export const INTERLINEA = { lead: 1.1, hero: 1.18, tail: 1.1 } as const;
/** Lead-in e tail non vanno oltre la larghezza della hero (e non si riducono sotto questa quota del loro corpo). */
export const QUOTA_MIN_RIGA = 0.6;

/**
 * Geometria del lockup dentro `box` (l'ingombro del titolo dello stile, già adattato al formato). Il blocco intero è CENTRATO in `box`:
 * - lead-in: sopra la spalla sinistra della hero, mai più largo della hero (si rimpicciolisce fino al 60%);
 * - hero: sotto il lead-in, grande `heroScale` × il lead-in ma rimpicciolita quanto basta per entrare in `box`;
 * - tail: subito sotto, SEMPRE allineata al bordo destro della hero (anche senza lead-in), mai più larga della hero.
 * `m` = larghezze misurate a corpo `leadSize` (lead e tail) e `leadSize * heroScale` (hero).
 */
export function layoutLockup(box: Box, m: Misure, { leadSize, heroScale }: { leadSize: number; heroScale: number }, haLead: boolean, haTail: boolean): LayoutLockup {
  const entra = (w: number) => (w > box.width && w > 0 ? box.width / w : 1);
  const kHero = entra(m.heroW);
  const heroSize = leadSize * heroScale * kHero;
  const heroW = m.heroW * kHero;
  // lead e tail: dentro la larghezza della hero (e del box), non sotto il 60% del corpo
  const stretta = (w: number) => (w > heroW && w > 0 ? Math.max(QUOTA_MIN_RIGA, heroW / w) : 1);
  const kLead = haLead ? Math.min(stretta(m.leadW), entra(m.leadW)) : 1;
  const kTail = haTail ? Math.min(stretta(m.tailW), entra(m.tailW)) : 1;
  const leadSizeEff = leadSize * kLead;
  const tailSizeEff = leadSize * kTail;
  // coordinate relative (hero a x = 0), poi il blocco intero si centra nel box
  let y = box.top;
  let lead: Riga | null = null;
  if (haLead) {
    lead = { left: 0, top: y, size: leadSizeEff, width: m.leadW * kLead };
    y += leadSizeEff * INTERLINEA.lead;
  }
  const hero: Riga = { left: 0, top: y, size: heroSize, width: heroW };
  y += heroSize * INTERLINEA.hero;
  let tail: Riga | null = null;
  if (haTail) {
    const w = m.tailW * kTail;
    tail = { left: heroW - w, top: y, size: tailSizeEff, width: w }; // bordo destro della hero
    y += tailSizeEff * INTERLINEA.tail;
  }
  const righe = [lead, hero, tail].filter((r): r is Riga => r !== null);
  const minX = Math.min(...righe.map((r) => r.left));
  const maxX = Math.max(...righe.map((r) => r.left + r.width));
  const sposta = box.left + (box.width - (maxX - minX)) / 2 - minX;
  for (const r of righe) r.left += sposta;
  return { lead, hero, tail, bottom: y, larghezza: maxX - minX };
}

/** Altezze (frazione dell'altezza del frame) del CENTRO del lockup: a metà frame se non c'è un viso, più in alto se deve schivarlo. */
export const CENTRO_Y = { senzaViso: 0.425, schivaViso: 0.29 } as const;

/**
 * Dove sta il bordo alto del lockup (altezza `blocco` in px): centrato a CENTRO_Y, ma dentro la zona sicura (`yMin`) e sopra il limite basso
 * `yMax` (i sottotitoli). Con un viso misurato (`schivaViso`) il centro sale al ~29%, sopra la testa e lontano dal margine alto dell'interfaccia.
 */
export function topLockup(altezzaFrame: number, blocco: number, { schivaViso, yMin, yMax }: { schivaViso: boolean; yMin: number; yMax: number }): number {
  const centro = altezzaFrame * (schivaViso ? CENTRO_Y.schivaViso : CENTRO_Y.senzaViso);
  return Math.max(yMin, Math.min(centro - blocco / 2, yMax - blocco));
}

// ---- anti-collisione con il viso ----
/** Aria attorno al viso (px): capelli/fronte compresi nel box del viso, più questo margine, mai coperti dal lockup. */
export const MARGINE_VISO = 40;
/** Se il blocco non entra in nessun posto libero si prova più piccolo (quote del corpo). */
export const SCALE_LOCKUP = [1, 0.85, 0.7, 0.55] as const;
export const LARGHEZZA_MIN_LATO = 240;
export type NomePosto = 'default' | 'sopra' | 'sotto' | 'sinistra' | 'destra';
export type PostoLockup = {
  posto: NomePosto;
  /** quota del corpo (1 = quello dello stile). */
  k: number;
  /** il blocco si centra in [x0, x1]. */
  x0: number;
  x1: number;
  top: number;
  /** false = nessun posto libero nemmeno al corpo minimo (si usa il meno peggio). */
  libero: boolean;
};
export type MisuraBlocco = (k: number, larghezzaMax: number) => { w: number; h: number };

const si = (a: { l: number; t: number; r: number; b: number }, f: { l: number; t: number; r: number; b: number }) => a.l < f.r && a.r > f.l && a.t < f.b && a.b > f.t;

/**
 * Il posto del lockup: a metà frame (o al ~29% con un viso) se lì non tocca il viso; se lo tocca, prima sopra la testa, poi sotto il mento
 * (~64–70% del frame in 4:3), poi di lato se la fascia libera è larga abbastanza; se nemmeno così, lo stesso giro con il corpo più piccolo.
 * Il box del viso (`viso`, in px del frame del formato) è allargato di MARGINE_VISO: capelli, fronte e occhi restano liberi. Puro.
 */
export function scegliPostoLockup(o: {
  altezzaFrame: number;
  zona: { xMin: number; xMax: number; yMin: number };
  /** bordo basso concesso (i sottotitoli). */
  yMax: number;
  viso: VisoBox | null | undefined;
  /** larghezza massima del blocco centrato (quella del titolo dello stile). */
  larghezzaMax: number;
  misura: MisuraBlocco;
  margine?: number;
}): PostoLockup {
  const { altezzaFrame, zona, yMax, viso, larghezzaMax, misura, margine = MARGINE_VISO } = o;
  const largo = Math.min(larghezzaMax, zona.xMax - zona.xMin);
  const cx = (zona.xMin + zona.xMax) / 2;
  const pieno = { x0: cx - largo / 2, x1: cx + largo / 2 };
  const F = viso ? { l: viso.sx - margine, t: viso.alto - margine, r: viso.dx + margine, b: viso.basso + margine } : null;
  const prova = (posto: NomePosto, k: number, x0: number, x1: number, topDi: (h: number) => number): PostoLockup | null => {
    if (x1 - x0 < LARGHEZZA_MIN_LATO) return null;
    const { w, h } = misura(k, x1 - x0);
    const top = topDi(h);
    const left = (x0 + x1) / 2 - w / 2;
    const dentro = top >= zona.yMin - 1e-9 && top + h <= yMax + 1e-9 && left >= zona.xMin - 1e-9 && left + w <= zona.xMax + 1e-9;
    const libero = !F || !si({ l: left, t: top, r: left + w, b: top + h }, F);
    return dentro && libero ? { posto, k, x0, x1, top, libero: true } : null;
  };
  const centro = (h: number, schiva: boolean) => topLockup(altezzaFrame, h, { schivaViso: schiva, yMin: zona.yMin, yMax });
  if (!F) {
    const { h } = misura(1, largo);
    return { posto: 'default', k: 1, ...pieno, top: centro(h, false), libero: true };
  }
  for (const k of SCALE_LOCKUP) {
    const p =
      prova('default', k, pieno.x0, pieno.x1, (h) => centro(h, true)) ??
      prova('sopra', k, pieno.x0, pieno.x1, (h) => F.t - h) ??
      prova('sotto', k, pieno.x0, pieno.x1, () => F.b) ??
      prova('sinistra', k, zona.xMin, Math.min(F.l, zona.xMax), (h) => centro(h, false)) ??
      prova('destra', k, Math.max(F.r, zona.xMin), zona.xMax, (h) => centro(h, false));
    if (p) return p;
  }
  // nessun posto libero: il meno peggio è sotto il mento, al corpo minimo, dentro il limite basso
  const k = SCALE_LOCKUP[SCALE_LOCKUP.length - 1];
  const { h } = misura(k, largo);
  return { posto: 'sotto', k, ...pieno, top: Math.max(zona.yMin, Math.min(F.b, yMax - h)), libero: false };
}
