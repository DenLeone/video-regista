# Stile blackden-v1 (unico stile ufficiale, 10/12)

Fonte unica nel codice: `editoriale/tema.ts` (`TEMA`, `LIMITI`, `PAROLE_VIETATE`, `markdownHtml`). Vale per Reel,
caroselli Editoriale ed Editoriale Shop. Se l'utente dà indicazioni diverse per un singolo video, vincono le sue.

## Palette (bloccata: un solo accento primario per contenuto)
| Ruolo | Colore | Uso |
|---|---|---|
| Sfondo carta scura | `#141416` | con grana pellicola `0.09` |
| Testo | `#F4F1EA` | avorio, tutto il testo |
| Accento primario | `#F5B041` | oro: UNA sola parola chiave per titolo, evidenziazioni |
| Accento secondario | `#7FA6C9` | azzurro ardesia: **solo Editoriale Shop** (`shop.mjs`). Caroselli Editoriale e Reel: mai (11/12) |

Niente altri colori: niente box rossi, niente gradienti decorativi.

**Caroselli Editoriale (11/12, decisione di Denis):** solo nero/grafite `#141416` + avorio/bianco `#F4F1EA` + oro `#F5B041`. Numeri grandi in avorio, date e punto della linea del tempo in oro, linee e griglie in avorio trasparente. L'azzurro ardesia resta in `TEMA.colori.ardesia` solo perché lo usa Shop: non rimetterlo in `stile.css`, in `render.mjs` né nelle scene di `anima.mjs` (c'è un test che lo controlla).

## Tipografia e identità
- **Titoli**: `Sofia Sans Extra Condensed`, tutto MAIUSCOLO, **una sola** parola in `#F5B041` (mai due).
- **Kicker / occhielli**: `Playfair Display` corsivo.
- **Corpo**: `Inter`. **Numeri, dati, metadati**: `JetBrains Mono`.
- Marchio `itsblackden` in alto a sinistra, numero pagina `01/05` (o `01/06`) in alto a destra.
- Margine pagina `84px`; card e ritagli ruotati di `±1.5°` (alternati).
- Vietati: lettere fantasma tagliate sullo sfondo, poliedri wireframe, overlay decorativi casuali, pagina finale
  «Grazie per aver letto / Seguimi…». La parola-chiave gigante sullo sfondo è ammessa solo nella copertina.

## Testo pulito
- Mai asterischi a schermo: `markdownHtml` converte `**x**` → `<strong>` e `*x*` → `<em>` (pagine HTML),
  `senzaMarkdown` li toglie dove l'HTML non serve (didascalie, sottotitoli).
- Parole vietate (Reel, caroselli, titoli, didascalie), controllate da `paroleVietate()`: rivoluzionario, fenomeno
  culturale, iconico, leggendario, immortale, per sempre, ha segnato un'epoca, ridefinire, pietra miliare,
  nell'immaginario collettivo, incredibile, svolta epocale, trionfo, game changer, AI slop, in conclusione, in sintesi,
  fatemi sapere cosa ne pensate, lasciate un like, iscrivetevi, oggi vi parlo di, allora.
  «pazzesco» solo come marchio della serie `GOD MODE`.

# Motion (regole di movimento dentro blackden-v1)

## Ritmo
- Un'idea per volta. Un nuovo elemento ogni 0,3–0,6 s, non tutto insieme.
- Entrate: 0,5–0,8 s con `expoOut` (parte veloce, si posa morbido).
- Uscite: 0,3–0,5 s con `in`, più brevi delle entrate.
- Tenuta: ogni testo resta fermo e leggibile almeno 1,2 s (il tempo di leggerlo due volte ad alta voce).
- Stagger lettere: 0,03–0,06 s. Stagger di righe o card: 0,08–0,15 s.
- Un movimento continuo leggero (spinta di camera 3–6 %, deriva di particelle) evita che la scena sembri ferma.

## Movimento
- Muovi poco ma deciso: spostamenti di 40–120 px su 1080 di larghezza.
- Combina 2 proprietà per entrata (es. `y` + `o`, oppure `clip` + `ls`). Tre al massimo.
- `blur` in entrata 8–16 px per dare velocità; mai blur su testi che devono restare leggibili.
- `back` solo per oggetti piccoli (icone, badge). Sui titoli grandi sembra economico.
- Evita rotazioni oltre ±8° sui testi.

## Tipografia
- Titolo: Sofia Sans Extra Condensed 800–900, 120–180 px in verticale 1080×1920. Massimo 2 righe, una parola oro.
- Sottotitolo / kicker: Playfair Display corsivo 30–44 px.
- Corpo minimo leggibile su telefono: 36 px (Inter). Numeri in JetBrains Mono, avorio (ardesia solo su Shop).
- Sempre file locali (`editoriale/fonts`, `motion/fonts`).

## Colore
- Palette blackden-v1 (sopra): base `#141416`, testo `#F4F1EA`, accento unico `#F5B041`, numeri avorio (`#7FA6C9` solo su Shop).
- Accento solo su 1–2 elementi per scena: la parola chiave del titolo, una linea.
- Contrasto testo/sfondo almeno 4,5:1.

## Zone sicure del verticale (9:16, 1080×1920) — TASSATIVE (Denis 19/11, `zone.json` nella radice di video-regista)
- Tutto (testi, grafiche, loghi, sottotitoli) dentro **x 60–1020, y 240–1530**.
- Sotto **y 970** non oltre **x 920**: lì ci sono i tasti di Instagram (like, commenti, condividi).
- Sotto **y 1530** è il «cimitero» (descrizione, nome): niente di niente.
- **Mai grafiche sopra la faccia**: le grafiche aiutano il video, non sostituiscono Denis.
- Posti buoni: la striscia alta (y 240–~500, sopra la testa), il lato accanto alla testa, la fascia del petto (y ~860–1110), i sottotitoli sotto (y ~1250–1450, x 160–920).
- Nella fascia di Ultron (1080×700) le coordinate sono della fascia: Ultron la mette sopra la testa (da y 240), o se non ci sta accanto alla testa o sul petto, rimpicciolita quanto serve.

## Motion blur
- Nel render finale usa `--mblur 8`: i movimenti veloci (pop, punch, telefono, parole che entrano) sembrano filmati.
- Con il blur i movimenti possono essere un po' più veloci senza diventare scattosi.
- Non serve per scene quasi ferme: allunga il render senza differenze visibili.

## Suono
- Il suono deve cadere esattamente sul fotogramma dell'azione: i preset lo fanno da soli, i keyframe manuali no.
- Un impatto forte solo sui momenti chiave (cambio scena, logo). Troppi impatti stancano.
- Con la musica: gli effetti restano sopra, la musica si abbassa da sola mentre suonano.
- Ultimo mezzo secondo pulito: niente suoni che vengono tagliati a metà alla fine.

## Formati
| Uso | Formato | Note |
|---|---|---|
| TikTok / Reels / Shorts | 1080×1920, 30 fps | `--scale 2` per master 4K |
| Overlay per DaVinci/Fusion | come il progetto, `--alpha` | ProRes 4444 con trasparenza |

## Controllo prima del render finale
- Nessun testo tagliato o sovrapposto in nessun fotogramma di controllo.
- Primo e ultimo fotogramma puliti (utile per loop e tagli).
- Niente elementi importanti fuori dalle zone sicure.
- Ortografia dei testi verificata lettera per lettera.
