// 🧩 Moduli grafici del motore unico (11/12): 4 grafiche 2.5D di ParametricReel, scelte dalla regia (`regia.moduli`).
// - micro-overlay sul soggetto: `callout` (CalloutDato) e `card-prodotto` (CardProdotto25D);
// - scene a tutto schermo: `capitolo` (StaccoCapitolo, 1–1,8 s) e `confronto` (ConfrontoGrafico, 2,5–4 s).
// Anti-spam (Style Guide 1.2 «una cosa alla volta»): al massimo un micro-overlay ogni 6 s (fino a 1 s sotto entra spostato), 1–2 scene a tutto schermo su
// 30–60 s (una ogni 30 s), mai nel gancio (primi 2,5 s) né sulla punchline (ultimi 3 s), mai due moduli insieme.
// `layer: "behind-subject"` + `foregroundMatteSrc` (Step 2, «Dietro di me»): la grafica va tra il girato e il ritaglio della
// persona; senza ritaglio torna davanti (`front`). Modulo puro (zod e basta): lo usano adatta-regia, regista.mjs e i test.
import { z } from 'zod';

export const LIMITI_MODULI = {
  /** secondi minimi tra l'inizio di due micro-overlay (callout, card-prodotto). */
  gapMicroSec: 6,
  /** 11/12 (Denis dopo il Gate): un micro poco sotto il minimo (es. 5,5 s) entra fino a 1 s dopo invece di uscire. */
  spostaMicroSec: 1,
  /** una scena a tutto schermo ogni N secondi di video (30 s → 1, 60 s → 2), almeno una. */
  secPerFullscreen: 30,
  /** niente moduli nel gancio (titolo dal fotogramma 0) né sulla punchline (solo volto e sottotitolo). */
  ganciSec: 2.5,
  punchlineSec: 3,
  durata: {
    callout: [1.5, 3],
    'card-prodotto': [2, 3.5],
    capitolo: [1, 1.8],
    confronto: [2.5, 4],
  },
} as const;

/** ingombro (px) dei micro-overlay: lo usano i componenti (src/motion) e il posizionamento fuori dal viso (adatta-regia). */
export const MISURE_MODULI = { callout: { w: 380, h: 136 }, 'card-prodotto': { w: 600, h: 200 } } as const;

export const MICRO = ['callout', 'card-prodotto'] as const;
export const FULLSCREEN = ['capitolo', 'confronto'] as const;

const Testo = (max: number) => z.string().trim().min(1).max(max);

const Base = {
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  /** Step 2 «Dietro di me»: con `foregroundMatteSrc` la grafica sta dietro la persona. */
  layer: z.enum(['front', 'behind-subject']).default('front'),
  foregroundMatteSrc: z.string().min(1).optional(),
};

export const CalloutSchema = z
  .object({
    ...Base,
    tipo: z.literal('callout'),
    /** il dato detto (in numeri con l'unità: «40 €», «14 giorni»). */
    valore: Testo(16),
    etichetta: Testo(32).optional(),
    /** posizione scelta dal motore (fuori dal viso): angolo in alto a sinistra del badge; la punta della linea (un oggetto
     *  preciso, in px) solo se data: senza, niente linea. */
    x: z.number().optional(),
    y: z.number().optional(),
    puntaX: z.number().optional(),
    puntaY: z.number().optional(),
  })
  .strict();

export const CardProdottoSchema = z
  .object({
    ...Base,
    tipo: z.literal('card-prodotto'),
    titolo: Testo(40),
    sottotitolo: Testo(60).optional(),
    prezzo: Testo(16).optional(),
    /** immagine in public/media (foto del prodotto, schermata dell'app). */
    immagine: z.string().min(1).optional(),
    x: z.number().optional(),
    y: z.number().optional(),
  })
  .strict();

export const CapitoloSchema = z
  .object({
    ...Base,
    tipo: z.literal('capitolo'),
    numero: z.number().int().min(1).max(9).optional(),
    titolo: Testo(28),
    occhiello: Testo(40).optional(),
  })
  .strict();

const Voce = z.object({ testo: Testo(36), valore: z.number().optional() }).strict();

export const ConfrontoSchema = z
  .object({
    ...Base,
    tipo: z.literal('confronto'),
    variante: z.enum(['pro-contro', 'prima-dopo', 'barre']),
    titolo: Testo(40).optional(),
    sinistra: z.object({ etichetta: Testo(20), voci: z.array(Voce).min(1).max(4) }).strict(),
    destra: z.object({ etichetta: Testo(20), voci: z.array(Voce).min(1).max(4) }).strict().optional(),
    unita: z.string().max(8).optional(),
  })
  .strict();

export const ModuloSchema = z.discriminatedUnion('tipo', [CalloutSchema, CardProdottoSchema, CapitoloSchema, ConfrontoSchema]);
export type Modulo = z.infer<typeof ModuloSchema>;
export type TipoModulo = Modulo['tipo'];

export const eMicro = (m: { tipo: string }) => (MICRO as readonly string[]).includes(m.tipo);
export const eFullscreen = (m: { tipo: string }) => (FULLSCREEN as readonly string[]).includes(m.tipo);
export const maxFullscreen = (durataSec: number) => Math.max(1, Math.floor(durataSec / LIMITI_MODULI.secPerFullscreen));

/** il livello effettivo: dietro la persona solo se c'è il ritaglio, se no davanti (fallback senza costi). */
export const layerEffettivo = (m: { layer?: string; foregroundMatteSrc?: string }) =>
  m.layer === 'behind-subject' && m.foregroundMatteSrc ? 'behind-subject' : 'front';

/**
 * Valida e filtra i moduli di un video: scarta quelli non validi (con il motivo), porta le durate nei limiti del tipo,
 * toglie gancio e punchline, sovrapposizioni e spam. Ordine di priorità: nell'ordine del tempo, vince chi arriva prima.
 */
export function limitaModuli(grezzi: unknown[], durataSec: number): { moduli: Modulo[]; scartati: string[] } {
  const scartati: string[] = [];
  const validi: Modulo[] = [];
  for (const g of Array.isArray(grezzi) ? grezzi : []) {
    const r = ModuloSchema.safeParse(g);
    if (!r.success) {
      scartati.push(`${(g as { tipo?: string })?.tipo || '?'}: ${r.error.issues[0]?.path.join('.') || ''} ${r.error.issues[0]?.message || 'non valido'}`.trim());
      continue;
    }
    const m = r.data;
    const [min, max] = LIMITI_MODULI.durata[m.tipo];
    const dur = Math.min(max, Math.max(min, m.endSec - m.startSec));
    validi.push({ ...m, endSec: +(m.startSec + dur).toFixed(3) });
  }
  validi.sort((a, b) => a.startSec - b.startSec);
  const fine = durataSec - LIMITI_MODULI.punchlineSec;
  const tenuti: Modulo[] = [];
  let ultimoMicro = -Infinity;
  let fullscreen = 0;
  for (const [i, m] of validi.entries()) {
    if (m.startSec < LIMITI_MODULI.ganciSec) { scartati.push(`${m.tipo} a ${m.startSec}s: nel gancio`); continue; }
    if (m.endSec > fine) { scartati.push(`${m.tipo} a ${m.startSec}s: sulla punchline`); continue; }
    const prima = tenuti[tenuti.length - 1];
    if (prima && m.startSec < prima.endSec + 0.2) { scartati.push(`${m.tipo} a ${m.startSec}s: sopra un altro modulo`); continue; }
    if (eMicro(m)) {
      const manca = ultimoMicro + LIMITI_MODULI.gapMicroSec - m.startSec;
      if (manca > LIMITI_MODULI.spostaMicroSec + 1e-9) { scartati.push(`${m.tipo} a ${m.startSec}s: troppo vicino al precedente`); continue; }
      if (manca > 0) {
        // poco sotto il minimo: entra più tardi (al massimo 1 s) e, se serve, si accorcia (mai sotto la sua durata minima)
        // per non toccare la punchline né il modulo dopo
        const dopo = validi[i + 1];
        const startSec = +(m.startSec + manca).toFixed(3);
        const endSec = +Math.min(m.endSec + manca, fine, dopo ? dopo.startSec - 0.2 : Infinity).toFixed(3);
        const spostato = { ...m, startSec, endSec };
        if (endSec - startSec < LIMITI_MODULI.durata[m.tipo][0] - 1e-9) { scartati.push(`${m.tipo} a ${m.startSec}s: troppo vicino al precedente`); continue; }
        Object.assign(m, spostato);
      }
      ultimoMicro = m.startSec;
    } else if (++fullscreen > maxFullscreen(durataSec)) { scartati.push(`${m.tipo} a ${m.startSec}s: troppe scene a tutto schermo`); continue; }
    tenuti.push(m);
  }
  return { moduli: tenuti, scartati };
}

/** Le istruzioni per l'AI della regia (scripts/regista.mjs promptRegia, solo per gli stili di ParametricReel). */
export const PROMPT_MODULI = `## GRAFICHE DEL MOTORE (moduli, facoltative)
Oltre a \`keywords\` puoi scrivere \`"moduli": [...]\`: 4 grafiche editoriali, sobrie, SOLO quando il parlato le giustifica (un dato detto, il prodotto nominato, un cambio di tema, un confronto). Se non servono, \`"moduli": []\`. Ogni modulo si aggancia a una frase usata nel montaggio con \`"frase"\` (+ \`"ritardo"\` 0–1 s, oppure \`"dette": "<parole esatte di Denis>"\` per entrare sulla parola) e ha \`"dur"\`.
- \`{"tipo":"callout","frase":"F012","dette":"quaranta euro","valore":"40 €","etichetta":"prezzo"}\`: un dato chiave accanto a Denis (badge con una linea sottile). ${LIMITI_MODULI.durata.callout[0]}–${LIMITI_MODULI.durata.callout[1]} s.
- \`{"tipo":"card-prodotto","frase":"F020","titolo":"Anker P30i","sottotitolo":"ANC, 45 ore","prezzo":"35 €"}\`: scheda del prodotto, dell'app o dello sponsor (con \`"immagine": "<id di una foto della cartella>"\` se c'è). ${LIMITI_MODULI.durata['card-prodotto'][0]}–${LIMITI_MODULI.durata['card-prodotto'][1]} s.
- \`{"tipo":"capitolo","frase":"F030","numero":2,"titolo":"LA BATTERIA","occhiello":"dopo una settimana"}\`: stacco a tutto schermo quando Denis cambia argomento. ${LIMITI_MODULI.durata.capitolo[0]}–${LIMITI_MODULI.durata.capitolo[1]} s.
- \`{"tipo":"confronto","frase":"F040","variante":"pro-contro"|"prima-dopo"|"barre","titolo":"…","sinistra":{"etichetta":"PRO","voci":[{"testo":"ANC vero"}]},"destra":{"etichetta":"CONTRO","voci":[{"testo":"app lenta"}]}}\`: a tutto schermo per pro/contro, prima/dopo o metriche (in \`barre\` ogni voce ha \`"valore"\` numerico e c'è \`"unita"\`). ${LIMITI_MODULI.durata.confronto[0]}–${LIMITI_MODULI.durata.confronto[1]} s.
Regole anti-spam (lo script le fa rispettare e scarta il resto): al massimo un callout o una card ogni ${LIMITI_MODULI.gapMicroSec}–8 s; al massimo 1–2 scene a tutto schermo (capitolo, confronto) su un video da 30–60 s; mai nei primi ${LIMITI_MODULI.ganciSec} s (c'è il gancio) né negli ultimi ${LIMITI_MODULI.punchlineSec} s (solo volto e sottotitolo); mai due moduli insieme né sopra una scritta di \`keywords\`. I testi sono le parole di Denis, le cifre in numeri con l'unità.`;
