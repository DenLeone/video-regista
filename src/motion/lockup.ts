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
};
export type LockupDiviso = { leadIn: ParolaLockup[]; hero: ParolaLockup; tail: ParolaLockup[] };

// Parole che non possono essere la hero (italiano + inglese): articoli, preposizioni, pronomi, ausiliari, congiunzioni, «ho/ha».
const STOP_IT = 'io tu lui lei noi voi il lo la i gli le un uno una di a da in con su per tra fra e ed o ma se che chi cui non né più poi già ho hai ha abbiamo avete hanno sono sei è siamo siete era ero fu sarà sarebbe questo questa questi queste quello quella quelli quelle mi ti si ci vi lo li ne mio mia miei mie tuo tua suo sua nostro vostro loro come quando dove perché perche cosa anche ancora molto tutto tutta tutti tutte ogni sempre mai solo davvero proprio però pero allora quindi dunque così cosi qui qua lì là del dello della dei degli delle al allo alla ai agli alle dal dallo dalla dai dagli dalle nel nello nella nei negli nelle sul sullo sulla sui sugli sulle subito'.split(' ');
const STOP_EN = 'the a an of to in on at for from by with and or but if that this these those it its is are was were be been am i you he she we they me my your his her our their them us do does did have has had not no so as than then just very really also too all any'.split(' ');
export const STOP_WORDS: ReadonlySet<string> = new Set([...STOP_IT, ...STOP_EN]);

/** La parola senza punteggiatura e in minuscolo (per confronti e stop-word). */
export const normalizza = (t: string): string => t.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
const apostrofo = (t: string): string => t.toLowerCase().replace(/^(l|un|dell|all|dall|nell|sull|quell|c|d|m|t|s|n|v)['’]/u, '');
const eStop = (t: string): boolean => STOP_WORDS.has(normalizza(apostrofo(t))) || normalizza(t).length < 2;

/**
 * La parola hero di una frase: prima quella che la regia ha già marcato (`accent`, o una in `suggerite`), poi i numeri, poi la più
 * lunga che non sia una stop-word (a parità l'ultima: la parola forte sta spesso in fondo). Tutte stop-word: la più lunga.
 */
export function sceglieHero(words: readonly ParolaLockup[], suggerite: readonly string[] = []): number {
  if (!words.length) return -1;
  const sugg = new Set(suggerite.map(normalizza).filter(Boolean));
  const marcata = words.findIndex((w) => w.accent || sugg.has(normalizza(w.text)));
  if (marcata >= 0) return marcata;
  const numero = words.findIndex((w) => /\d/.test(w.text));
  if (numero >= 0) return numero;
  const lunghezza = (w: ParolaLockup) => normalizza(w.text).length;
  let best = -1;
  words.forEach((w, i) => {
    if (eStop(w.text)) return;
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
  /** le frasi cominciano nei primi `finestraSec` secondi (una che comincia dentro finisce comunque intera). */
  finestraSec: number;
  maxParole?: number;
  /** una pausa più lunga di così chiude la frase. */
  pausaSec?: number;
  /** quanto resta ferma la frase dopo la sua ultima parola (se non ne segue un'altra subito). */
  codaSec?: number;
  suggerite?: readonly string[];
};

/**
 * Le frasi del gancio nella finestra d'apertura: si chiudono a fine periodo (. ! ? …), con una pausa lunga o a `maxParole` parole
 * (3 di lead-in + hero + 3 di tail al massimo). Ogni frase resta visibile fino all'inizio della successiva (o `codaSec` dopo la sua
 * ultima parola).
 */
export function costruisciLockups(words: readonly ParolaLockup[], opz: OpzioniLockup): Lockup[] {
  const { finestraSec, maxParole = 7, pausaSec = 0.6, codaSec = 0.4, suggerite = [] } = opz;
  const ordinate = [...words].sort((a, b) => a.startSec - b.startSec);
  const frasi: ParolaLockup[][] = [];
  let corrente: ParolaLockup[] = [];
  for (const w of ordinate) {
    const ultima = corrente[corrente.length - 1];
    if (!corrente.length && w.startSec >= finestraSec) break;
    if (ultima && (w.startSec - ultima.endSec > pausaSec || /[.!?…]$/.test(ultima.text) || corrente.length >= maxParole)) {
      frasi.push(corrente);
      corrente = [];
      if (w.startSec >= finestraSec) break;
    }
    corrente.push(w);
  }
  if (corrente.length) frasi.push(corrente);
  return frasi.map((parole, k) => {
    const ultima = parole[parole.length - 1];
    // la frase finisce prima che cominci la successiva (o la prima parola che non è nel lockup: sarà un sottotitolo), mai oltre `codaSec`
    const dopo = ordinate[ordinate.indexOf(ultima) + 1];
    const prossima = frasi[k + 1]?.[0] ?? dopo;
    const fine = prossima ? Math.min(prossima.startSec, ultima.endSec + codaSec) : ultima.endSec + codaSec;
    return { startSec: parole[0].startSec, endSec: Number(Math.max(fine, ultima.endSec).toFixed(3)), words: parole, heroIndex: sceglieHero(parole, suggerite) };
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
export type LayoutLockup = { lead: Riga | null; hero: Riga; tail: Riga | null; bottom: number };

/** Interlinea (moltiplicatore del corpo) delle tre righe: strette, a incastro. */
export const INTERLINEA = { lead: 1.1, hero: 0.92, tail: 1.1 } as const;

/**
 * Geometria del lockup dentro `box` (l'ingombro del titolo dello stile: x, y, maxWidth, già adattato al formato).
 * - lead-in: in alto a sinistra, sopra la spalla sinistra della hero;
 * - hero: sotto il lead-in, allineata a sinistra, grande `heroScale` × il lead-in ma rimpicciolita quanto basta per entrare in `box`;
 * - tail: subito sotto, allineata al bordo destro della hero; senza lead-in la coda si centra sotto la hero, sfalsata.
 * `m` = larghezze misurate a corpo `leadSize` (lead e tail) e `leadSize * heroScale` (hero). Una riga più larga del box si rimpicciolisce.
 */
export function layoutLockup(box: Box, m: Misure, { leadSize, heroScale }: { leadSize: number; heroScale: number }, haLead: boolean, haTail: boolean): LayoutLockup {
  const entra = (w: number) => (w > box.width && w > 0 ? box.width / w : 1);
  const kHero = entra(m.heroW);
  const heroSize = leadSize * heroScale * kHero;
  const heroW = m.heroW * kHero;
  const kLead = haLead ? entra(m.leadW) : 1;
  const kTail = haTail ? entra(m.tailW) : 1;
  const leadSizeEff = leadSize * kLead;
  const tailSizeEff = leadSize * kTail;
  let y = box.top;
  let lead: Riga | null = null;
  if (haLead) {
    lead = { left: box.left, top: y, size: leadSizeEff, width: m.leadW * kLead };
    y += leadSizeEff * INTERLINEA.lead;
  }
  const hero: Riga = { left: box.left, top: y, size: heroSize, width: heroW };
  y += heroSize * INTERLINEA.hero;
  let tail: Riga | null = null;
  if (haTail) {
    const w = m.tailW * kTail;
    const destra = box.left + heroW - w; // bordo destro della hero
    const centrata = box.left + (heroW - w) / 2; // senza lead-in: centrata e sfalsata sotto la hero
    tail = { left: Math.max(box.left, haLead ? destra : centrata), top: y, size: tailSizeEff, width: w };
    y += tailSizeEff * INTERLINEA.tail;
  }
  return { lead, hero, tail, bottom: y };
}
