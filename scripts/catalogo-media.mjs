// 🗂 Catalogo media unificato (28/12, Passo 2): lo schema di `00 · Preparazione/catalogo-media.json` e dei file d'uso, coi controlli.
// I montaggi lo leggono solo con gli interruttori accesi (clip-discorso.mjs). Sta solo su Drive, MAI nel repo pubblico: qui ci sono le regole, non le schede.
//   { "schemaVersion": 1, "aggiornato": "<ISO>", "media": { "<md5>": scheda } }
// - Chiave = MD5 del contenuto (lo dà Drive): un file rinominato o spostato tiene la sua scheda.
// - `percorso` = relativo ad Assets e sempre con «/» («Sfondi e B-roll/9-16/x.mp4»): così com'è lo legge anche Ultra su Windows.
// - `base: "drive"` (29/12, sorter del girato) = `percorso` parte da «Il mio Drive» («05 · Archivio/…»): B-roll dell'archivio, non della libreria. Senza `base` vale Assets.
//   Chi sceglie foto e clip della libreria guarda solo «Sfondi e B-roll/…», quindi le schede dell'archivio non cambiano niente ai montaggi.
// - `oggetti` = cose che si VEDONO, `metafore` = cosa può voler dire per simbolo: mai la stessa parola in tutti e due.
// - `manuale` = le correzioni di Denis: vincono sui campi dell'AI e nessuno script le riscrive.
// - Un campo che non c'è vuol dire «non lo so ancora» (lo riempie scripts/indicizza-media.mjs), mai un valore inventato.
// Uso: un file per montaggio in `00 · Preparazione/_media-usi/`, così due montaggi insieme non si cancellano i dati a vicenda.
import { z } from 'zod';
import { normalizzaPercorso } from './percorsi-drive.mjs';

export const SCHEMA_VERSION = 1;
const PREPARAZIONE = process.env.DIR_PREPARAZIONE || '00 · Preparazione';
export const CATALOGO_MEDIA = `${PREPARAZIONE}/catalogo-media.json`;
export const DIR_USI = `${PREPARAZIONE}/_media-usi`;

export { normalizzaPercorso };
const percorsoValido = (p) => p !== '' && p === normalizzaPercorso(p) && !/^[a-z]:/i.test(p) && !p.split('/').includes('..');

const Md5 = z.string().regex(/^[0-9a-f]{32}$/, 'non è un MD5 (32 cifre esadecimali minuscole)');
const Quando = z.iso.datetime({ offset: true });
const Testo = (max) => z.string().trim().min(1).max(max);
const Parole = z.array(z.string().max(40).refine((x) => x !== '' && x === x.trim().toLowerCase(), 'parole minuscole, senza spazi ai bordi')).max(12)
  .refine((v) => new Set(v).size === v.length, 'parole ripetute');
const Voto = z.number().int().min(1).max(10);
const Frazione = z.number().min(0).max(1);
const Secondi = z.number().min(0);

// quello che scrive l'AI e che Denis può correggere in `manuale`
const descrizione = {
  mostra: Testo(200).optional(), // cosa si vede, in una frase
  oggetti: Parole.optional(),
  volti: z.number().int().min(0).optional(),
  testo: z.boolean().optional(), // si leggono scritte, loghi o interfacce
  concetti: Parole.optional(),
  metafore: Parole.optional(),
  mood: Testo(40).optional(),
  luce: Testo(40).optional(),
  evita: Parole.optional(), // quando NON usarla
  // nel 9:16: punto da tenere (0–1), voto del ritaglio, e i due modi di scripts/stili/inserti-reel.mjs
  crop916: z.strictObject({ fuoco: z.tuple([Frazione, Frazione]).optional(), voto: Voto.optional(), modo: z.enum(['pieno', 'schermo']).optional() }).optional(),
  voto: Voto.optional(), // qualità dell'immagine intera
};

export const SchedaSchema = z.strictObject({
  tipo: z.enum(['video', 'immagine']),
  fileId: z.string().min(1),
  base: z.literal('drive').optional(),
  percorso: z.string().refine(percorsoValido, 'percorso non normalizzato: relativo ad Assets, con «/»'),
  byte: z.number().int().positive(),
  w: z.number().int().positive().optional(),
  h: z.number().int().positive().optional(),
  orientamento: z.enum(['verticale', 'orizzontale', 'quadrato']).optional(),
  ...descrizione,
  video: z.strictObject({
    durata: Secondi.optional(),
    fps: z.number().positive().optional(),
    movimento: Testo(60).optional(),
    audio: z.enum(['parlata', 'muta']).optional(),
    segmenti: z.array(z.strictObject({ da: Secondi, a: Secondi, mostra: Testo(200), voto: Voto.optional() })).optional(),
  }).optional(),
  // girato di 05 (29/12, sorter in background): chi parla o B-roll, e che ripresa è. Il prodotto è la cartella: sta già nel percorso
  girato: z.strictObject({ ruolo: z.enum(['parlato', 'broll']).optional(), scena: z.enum(['dettaglio', 'uso', 'unboxing', 'schermata', 'altro']).optional() }).optional(),
  analisi: z.strictObject({ motore: Testo(40), modello: Testo(80).optional(), prompt: Testo(40), data: Quando }).optional(), // chi ha scritto la descrizione
  manuale: z.strictObject(descrizione).optional(),
}).superRefine((s, ctx) => {
  const no = (path, message) => ctx.addIssue({ code: 'custom', path, message });
  if (s.tipo === 'immagine' && s.video) no(['video'], 'solo nei video');
  if ((s.w == null) !== (s.h == null)) no(['w'], 'w e h vanno insieme');
  if (s.orientamento && s.w && s.h && s.orientamento !== (s.w === s.h ? 'quadrato' : s.w > s.h ? 'orizzontale' : 'verticale')) no(['orientamento'], 'non torna con w e h');
  if (s.mostra && !s.analisi) no(['analisi'], 'una descrizione deve dire chi l\'ha scritta');
  const finale = { ...s, ...s.manuale };
  if (finale.oggetti?.some((x) => finale.metafore?.includes(x))) no(['metafore'], 'una parola sta anche in oggetti');
  for (const [i, g] of (s.video?.segmenti || []).entries()) {
    if (g.a <= g.da || (s.video.durata != null && g.a > s.video.durata + 0.1)) no(['video', 'segmenti', i], 'tempi impossibili');
  }
});

export const CatalogoSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  aggiornato: Quando,
  media: z.record(Md5, SchedaSchema),
}).superRefine((c, ctx) => {
  for (const campo of ['percorso', 'fileId']) {
    const visti = new Set();
    for (const [md5, s] of Object.entries(c.media)) {
      if (visti.has(s[campo])) ctx.addIssue({ code: 'custom', path: ['media', md5, campo], message: 'è già di un\'altra scheda' });
      visti.add(s[campo]);
    }
  }
});

/** Un montaggio vero = un file: quali media sono finiti nel video, e quando. `video` = la cartella: rimontare lo stesso video non è un uso nuovo. */
export const UsoSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  giro: z.string().regex(/^[\w-]+$/, 'solo lettere, numeri, - e _ (è il nome del file)'),
  data: Quando,
  video: Testo(200),
  media: z.array(z.strictObject({ md5: Md5, da: Secondi, a: Secondi })).min(1),
});
/** dove va il file d'uso: il nome comincia col giorno (si leggono solo gli ultimi) e finisce col giro (due montaggi non si toccano) */
export const percorsoUso = (uso) => `${DIR_USI}/${uso.data.slice(0, 10)}-${uso.giro}.json`;

/** [] = tutto a posto; se no una riga per errore, col campo e il motivo. Mai il valore, né una chiave che non è un MD5: i log del repo sono pubblici. */
export function errori(schema, dati) {
  const r = schema.safeParse(dati);
  const dove = (p, i, tutti) => (i === 1 && tutti[0] === 'media' && typeof p === 'string' ? (/^[0-9a-f]{32}$/.test(p) ? p.slice(0, 8) : '(chiave)') : p);
  return r.success ? [] : r.error.issues.map((x) => `${x.path.map(dove).join('.') || 'file'}: ${x.message}`);
}
