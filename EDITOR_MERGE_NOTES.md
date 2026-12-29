# Note di merge: Editoriale 2.0 (28/12)

Cose pronte da applicare **dopo** il merge, in file che questa PR non tocca. Tutte in `DenLeone/den`.

## 1. Tempi veri dell'Editoriale
Il bot scrive «tra 5–10 minuti». Misurato sui giri di `editoriale-genera.yml` riusciti dal 26/12 al 28/12 (13 giri):

| | minuti |
|---|---|
| mediana | **17** |
| il più corto e il più lungo | 6,5 e 22,6 |
| 9 su 10 entro | 18 |
| limite del workflow | 25 |

Dove vanno, in mediana: testi 5,8 · ricerca foto online 7,5 · pagine, 3D e verifica 1,6. Prima del 24/12 il giro durava circa 6 minuti: il testo
del bot era giusto allora. Nello stesso periodo 8 giri su 21 si sono fermati con un errore, in mediana dopo 9 minuti.
Lo Shop, nei 3 giri riusciti del 23–24/12: 14, 16 e 17 minuti.

Le frasi **non** stanno in `bot/src/index.js`: stanno in `bot/src/editoriale.js` (3 volte) e `bot/src/shop.js` (1 volta).

```js
// bot/src/editoriale.js, accanto ad ATTESA_MS
export const TEMPO_CAROSELLO = '15–18 minuti'; // mediana 17 su 13 giri veri (26–28/12); prima diceva 5–10
```

```bash
# da den, su un ramo nuovo
sed -i "s/tra 5–10 minuti/tra 15–18 minuti/" bot/src/editoriale.js bot/src/shop.js
grep -rn "5–10 minuti" bot/src bot/test   # deve restare vuoto; se un test cita la frase va cambiato insieme
```

Il `sed` basta da solo. La costante serve solo se si vuole un punto unico.
Da oggi ogni giro scrive in `stato.json` il campo `telemetria` (secondi per fase, chiamate, token, dollari): dopo una decina di giri il numero si ricontrolla da lì.

## 2. Caroselli dal PC (`aiden-pc-agent/lib/carosello-locale.mjs`): oggi non partono
Dal 24/12 `editoriale/galleria.mjs` importa `scripts/cache-clip.mjs`, che il PC non copia. Provato caricando il motore di `origin/main`:
`Cannot find module …/scripts/cache-clip.mjs`. Succede sia con `main` di den sia con `feat/caroselli-pc-v2`.

Su `feat/caroselli-pc-v2` basta una voce in `FILE_MOTORE` (provato: poi il motore si carica):

```js
const FILE_MOTORE = ['editoriale', 'motion/fonts', 'scripts/cartelle.mjs', 'scripts/cache-clip.mjs', 'pc/rotolo/modelli'];
```

Da tenere del ramo: motore ufficiale invece della copia ritoccata, `qa.json` obbligatorio prima di Drive, una cartella di cache per versione, fermarsi se
non c'è una fonte, prova vera di NVENC, `config.editoriale.ref` per provare un ramo. I suoi 6 test passano.
Prima di unirlo: è del 23/12 e va in conflitto con `main` proprio in `carosello-locale.mjs`. Bisogna tenere le modifiche del Game Guard
(`chiudiConIlLavoro`, `segnaleLavoro`, chiusura del WebSocket), arrivate il 27/12. Poi aggiungere la verifica dei fatti (`verificaFatti`), che il ramo non chiama.

## 3. Quando entrano i Passi 3–6 del catalogo media
Niente da cambiare qui. Finché le foto non sono descritte i caroselli scelgono dal nome del file, e lo dicono nel log («senza foto descritte»).
Appena l'indicizzatore scrive le schede delle foto, i caroselli le usano da soli. In `_media-usi/` scrivono file validi per `UsoSchema`, col nome `<giorno>-carosello-<giro>.json`.

## 4. Variabile facoltativa
`EDITORIALE_MODELLI` (variabile di repo di video-regista) cambia l'elenco dei modelli senza toccare il codice.
Senza: `gemini-3.8-flash,gemini-3.6-flash,gemini-3.5-flash-lite` (Shop: `gemini-3.8-flash,gemini-3.7-flash,gemini-3.5-flash-lite`).

## 5. Ordine di merge con la PR che pulisce i log
Questa PR tocca due workflow: `editoriale-genera.yml` e `editoriale-shop.yml`. In ognuno aggiunge solo un commento e la riga `EDITORIALE_MODELLI` nell'`env:`
dello step che genera. Non tocca `pubblica.yml` né `editoriale-pubblica.yml`. Nessun titolo e nessuna riga di log dei workflow è cambiata.
I log scritti dal codice stanno in `editoriale/genera.mjs` e `editoriale/pubblica-ig.mjs`, che questa PR modifica: se l'altra PR li tocca, conviene unire prima questa.
