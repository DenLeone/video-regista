# STATO: a che punto siamo

> Aggiornato il **31/12/2026**. Da leggere prima di toccare qualcosa, dopo `CLAUDE.md` (le regole). Chi unisce una modifica su `main` aggiorna questo file nella stessa PR.
> Repo pubblico: qui niente nomi di video, cartelle o clienti.

## In uso adesso
| Cosa | Come |
|---|---|
| Reel | stile unico `blackden-v1`, motore `ParametricReel`, avvio dal bot Regista |
| ID dei video (`produzione_id`, `video_id`) | dal bot a `consegna.json`, registro di pubblicazione ed esito; con `visibilita` (prova o follower). Den ci abbina i post (31/12) |
| Controllo del video finito (31/12) | `qa-audio-report.json`, `qa-video-report.json` e `telemetria-montaggio.json` in `_regista`, esito in `consegna.json`; un difetto grave finisce nelle note del montaggio, non ferma la consegna |
| QA visivo | solo controlli sulla macchina: i fotogrammi non vanno più a NVIDIA (31/12) |
| Stile `eterno-v1` (31/12, dal tasto 🎨 Stile del bot) | alternativa a `blackden-v1`, che resta quello di partenza: camera ferma, pause fino a 0,36 s, solo grafiche che sono prove o battute e restano il tempo di leggerle, clip di un altro ferma quando parla Denis. Mai provato su un video vero |
| QA che corregge prima del render | accesa; si spegne con `REGISTA_QA_FIX=0` |
| Ripiego tra modelli Gemini, costi del giro, `consegna.json`, progetto DaVinci | accesi |
| Editoriale | dal bot Squadra; esce solo se la verifica dei fatti è passata |
| Editoriale, tentativi finiti | esce la bozza migliore invece di un errore: coi tasti se i fatti reggono, senza se no; mai a orario (29/12) |
| Editoriale, rubrica dei fatti | errori gravi bloccano sempre; 1 o 2 piccole imprecisioni passano ma solo col tasto, dalla terza si rifà. Foto girate scartate (31/12) |
| Editoriale, chiavi Gemini | prima i modelli gratuiti, quella a pagamento solo di riserva (29/12) |
| Editoriale, da dove parte | solo da un testo di Denis, almeno 600 caratteri; link e ricerca di notizie tolti. Mai a orario (29/12) |
| Copertina Editoriale senza foto | soggetto grande sul rilievo (29/12, PR 117) |
| Pubblicatore | lo stesso file non esce due volte; TikTok ancora in elaborazione non è un errore |
| TikTok | bozza nell'app; con `BUFFER_API_KEY` su Cloudflare (la mette Denis) esce online subito, video normale o con prodotto (29/12, prima uscita vera riuscita) |
| 🏆 Risultati della settimana (bot Regista, lunedì 9:07 e tasto in 📈 Social) | quali ganci, durate, argomenti e copertine funzionano, da Instagram, TikTok e YouTube; costo zero. Il 📈 Report con l'AI non parte più da solo: si apre dal tasto (30/12, mai girato dal vivo) |
| Giri a orario | li avvia il cron del bot, `telegram/src/giri.ts` (29/12, PR 116) |
| Scelta del video da pubblicare («📤 Pubblica» nel bot Regista) | un video qualsiasi di 02, 03, 05 o 29 → copertina 9:16 e un blocco di testo con 5 hashtag, poi la schermata di sempre; scrive Ollama se il PC è acceso, se no Gemini gratuito (29/12) |
| 🗓 Coda di pubblicazione (`/coda`, o «📤 Pubblica» nel bot Regista) | più video approvati insieme escono da soli nei giorni e negli orari scelti (di base lun–ven 18:30); con prodotto, TikTok aspetta un tocco (30/12, mai provata dal vivo) |
| Sorter del girato («🗂 Ordina girato» nel bot Regista) | anteprima a lotti di 30, sposta solo dopo ✅, si annulla con un tasto; per ora con la chiave NVIDIA di prova, su una cartella alla volta (29/12) |
| Sorter in background («🗂 Ordina girato» → «🌙 In background») | pronto, si accende dal bot dopo una prova su 40 file; guarda tutto 05 col PC (Ollama), non sposta niente (29/12) |
| 🌙 Regista di notte (bot → 🧰 Altro) | spento finché Denis non lo accende dal bot; il PC cerca storie nel girato mai montato, alle 3:17 se ne montano al massimo 3 a costo zero, al mattino ✅ o ❌ (30/12, mai provato dal vivo) |
| 🥊 Sfida dei ganci (tasto nel riepilogo del montaggio) | spenta di base; tre aperture dello stesso video, prove su Instagram solo col tocco, vincitore proposto dopo 3 giorni (29/12, mai provata dal vivo) |
| Ispettore, ricontrollo di ogni giorno | spento: chiamava Gemini a pagamento da solo. Lo riaccende `RIORDINO_AUTO=1` (29/12) |
| Remotion 4.0.552, zod 4.6 | dal 29/12; render confrontati con la 4.0.520 |

## Pronto ma SPENTO (variabili di repo)
Non accenderli senza un sì di Denis. Mai provati con AI, foto e discorsi veri.

| Variabile | Cosa accende |
|---|---|
| `REGISTA_CLIP_DISCORSO=1` | clip della libreria nei discorsi |
| `REGISTA_GALLERIA=1` | foto della libreria sopra il parlato |
| `REGISTA_MIX=1` | mette ordine tra le due (vanno accese anche loro) |
| `METAFORE_ATTIVE=true` | foto simboliche, solo col mix |
| `RIORDINO_MOTORE=ollama` | il sorter coi file guardati dal PC (`node pc\sorter.mjs`): gratis, da misurare. Altri valori: `gemini-gratis`, `gemini` (a pagamento, vuole anche `RIORDINO_A_PAGAMENTO=si`) |
| `REGISTA_RILETTURA=1` | rilettura AI della regia: costava tempo e non toglieva difetti |

Il taglio fine del parlato, la voce cucita e `qa-audio-report.json` (31/12) li accende solo uno stile con `parlato.fine`: `eterno-v1` sì, `blackden-v1` no. Provati solo con voci finte.

Prima di accendere le prime quattro serve il catalogo: `catalogo-media` con «salva» → `indicizza-media` in prova → da vero con pochi file → controllo delle 30 schede campione.

## Da provare dal vivo
- `eterno-v1`: stesso girato con i due stili, uno accanto all'altro; guardare se le schede da 10–13 s hanno il testo giusto e se il viso sta bene nella metà sotto.
- Test Cieco dei 10 video (Den, `scripts/test-cieco.mjs`, sul PC): 5 col vecchio stile e 5 con `eterno-v1`. Report del programma del 31/12: `PIANO-POTENZIAMENTO.md`.
- Taglio fine e voce cucita: ascoltare i giunti del primo montaggio vero e confrontare con lo stesso video in `blackden-v1`.
- `video_id`: al primo Reel nuovo pubblicato controllare che Den lo abbini da solo.
- 🏆 Risultati: YouTube oggi non dà numeri (la chiave ha solo il permesso di caricare): va rifatta coi tre permessi, passi in ⚙️ → 🔗 Collegamenti. Al primo giro guardare quanti video si riconoscono su Drive (è nel log) e se Buffer dà i secondi di visione di TikTok.
- Coda di pubblicazione: la prima uscita vera a orario (quanti minuti dopo l'ora scelta è online) e il primo video con prodotto, con TikTok toccato dopo.
- «📤 Pubblica»: il primo elenco e il primo video veri; sul PC, una volta, `git pull` e `node pc\pubblicatore.mjs --avvio`, poi guardare quanto ci mette Ollama e se risponde entro 75 s.
- Sfida dei ganci: il primo montaggio vero col tasto acceso (minuti in più, aperture scelte), poi se Instagram dà `views` e `reels_skip_rate` anche per i reel di prova: la documentazione non lo dice.
- Regista di notte: sul PC `git pull`, `npm ci`, `pip install faster-whisper` se manca, `node pc\sorter-fondo.mjs --avvio`; poi «🌙 Accendi» nel bot e, con qualche storia pronta, «🎬 Montane uno adesso». Da misurare: minuti di PC a gruppo, storie buone su quelle trovate, se la chiave Gemini gratuita basta per tre montaggi di fila.
- Sorter in background: `git pull` e `npm ci` sul PC, `node pc\sorter-fondo.mjs --avvio`, poi «🧪 Prova con 40 file» nel bot. Da misurare: secondi a file, descrizioni giuste, quanto Drive per desktop scarica davvero di ogni video, e se il controllo «PC fermo» funziona su Windows (provato solo con dati finti su Linux).
- Sorter a lotti: il campione di 30 file con la chiave NVIDIA e la misura giusti/sbagliati/incerti, poi velocità e precisione di Ollama sul PC. Fino ad allora niente resto dell'archivio.
- Copertina nuova su un carosello vero.
- Ripiego dei testi dell'Editoriale: provato con dati finti, il primo caso vero è da guardare.
- Testo lungo dal bot Squadra: da vedere al primo carosello vero se arriva intero (Telegram divide i messaggi oltre 4096 caratteri).
- Controllo foto dell'Editoriale con Flash-Lite: guardare le foto scelte nel primo carosello vero.
- Primo avvio a orario dal bot: guardia 7:41, riordino ogni 3 ore (al minuto 41), Editoriale 13:45.
- Progetto `.fcpxml` aperto in DaVinci su Windows e `node pc\verifica-catalogo.mjs` sul PC.
- Mappe e ombra dei sottotitoli su fondo chiaro nel primo Reel vero.

## Da fare
- Den usa ancora i vecchi input di `regista.yml`: quando passa al codice richiesta si tolgono (e con loro il nome nel titolo del giro).
- Il bot Squadra scrive «5–10 minuti» per l'Editoriale: la mediana vera è 17 (`EDITOR_MERGE_NOTES.md`).
- `scripts/archivio.mjs`, `da-montare`: un registro rovinato vale ancora «vuoto», e i video già montati tornano tra quelli da montare.
- `scripts/riordino.mjs`: con uno stato rovinato avvisa a ogni giro finché il file non è sistemato.
- `CLAUDE.md` è lungo (oltre 500 righe): da accorciare solo se lo chiede Denis.

## Per non fare danni
1. Un ramo e una PR per volta; `npm run controlli` prima di unire. `main` è quello che usano i giri veri.
2. Unire su `main` una modifica a `telegram/**`, `scripts/**`, `stili/**` può ripubblicare il bot: dopo, guardare i giri `bot` e `controlli`.
3. Un giro già partito non cambia: usa il codice di quando è partito. I giri nuovi usano subito `main`.
4. Una modifica a `package-lock.json` o al Dockerfile ricostruisce l'immagine dei montaggi (giro `immagine`): se fallisce resta in uso quella di prima.
5. Versioni di Remotion tutte uguali tra loro. Prima di cambiarle: still e un video, prima e dopo.
6. Se la Guardia avvisa di un file cancellato, controllare la PR: può essere voluto.
7. Niente giri a pagamento, montaggi o pubblicazioni «per provare» senza un sì di Denis.

## Dove sta cosa
`CLAUDE.md` regole · `STYLE-GUIDE.md` stile dei video · `PASSAGGIO.md` com'è fatto il progetto · `PROGRESSO.md`, `NOTTE-*.md` e `VELOCITA.md` storico, non lo stato attuale.
