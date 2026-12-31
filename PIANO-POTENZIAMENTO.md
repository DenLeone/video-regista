# Piano di potenziamento (video-regista + Den)

Fonte di verità del programma avviato il 31/12. Repo pubblico: qui solo numeri e nomi di file del codice, mai nomi di video, prodotti o cartelle.
Il file gemello per la parte Den è `PIANO-POTENZIAMENTO-DEN.md` in `DenLeone/Den`.

## Mappa

| | video-regista | Den |
|---|---|---|
| Ramo | `claude/potenziamento-regia-v2` | `claude/potenziamento-den-v2` |
| Base (`origin/main`) | `91bff87` | `713e664` |
| Test di partenza | 1298: 1297 ok, 0 falliti, 1 saltato (151 s) | bot 504: 503 ok, 0 falliti, 1 todo; script, den-gate e ultron 165 ok |

**Ambiente**: Linux nel cloud, 4 CPU, 15 GB di RAM, Node 22.24, ffmpeg 6.1.1, Python 3.13. Niente GPU, niente rclone, niente accesso a Drive.

**Catena**: trascrizione (`audio.mjs`, `allinea.mjs`) → frasi e tagli (`audio.mjs frasi`, `taglio.mjs`, `regia.mjs risolviRegia`) → stile (`stili/<slug>/style.json`,
`scripts/stili/adatta-regia.mjs`) → render (`src/stili/ParametricReelComposition.tsx`) → mix (`mix-finale.mjs`) → QA (`stili/qa-visivo.mjs`, `stili/qa-correzioni.mjs`) →
consegna (`consegna.mjs`) → pubblicazione (`pubblica.mjs`, `ig-pubblica.mjs`, bot in `telegram/`) → numeri (`risultati.mjs` qui, `scripts/analista.mjs` in Den).

**Rami e unione**: Denis il 31/12 ha chiesto deploy ed email alla fine di ogni task (vale più del «mai unire su main» del prompt). Quindi: una PR per repo alla volta, unita coi controlli verdi,
poi il ramo riparte da `main`; verifica del deploy; una email; l'email inviata va nel cestino. Le Fasi 0, 1 e 2 vanno insieme. Restano gli altri limiti: niente force-push, pubblicazioni, scritture su Drive, giri a mano con nomi veri o interruttori accesi.

## Task

| ID | Repo | Stato | Commit | Test / misure | Note |
|---|---|---|---|---|---|
| 0.1 Ricognizione e piano | entrambi | FATTO | questo | - | |
| 0.2 Audit sicurezza e privacy | entrambi | FATTO | questo | - | vedi «Audit» |
| 0.3 Strumenti | entrambi | FATTO | questo | - | vedi «Strumenti» |
| 0.4 Benchmark sintetico | regista | FATTO | questo | 3 test nuovi ok | `scripts/benchmark/` |
| 1.1 Niente fotogrammi a NVIDIA | regista | FATTO | questo | 6 test nuovi, 62 collegati ok | controlli locali; modello solo su indirizzo privato (`QA_VISIVO_LOCALE`); chiave tolta da `regista.yml` |
| 1.2 Auth di Aiden e calendario | Den | SALTATO | `3df9bba`, `20ea215` | 503 test del bot ok | già corretto e già provato su main, niente da aggiungere |
| 1.3 `produzione_id` / `video_id` | entrambi | FATTO | `f1a116a` + questo | contratto uguale nei 2 repo, 5 test per repo; 1 giro intero finto | nessun input nuovo: l'ID nasce dal codice `richiesta`, che Den conosce già |
| 1.4 Visibilità trial / followers | entrambi | FATTO | questo | 5 test in Den | causa qui sotto; promemoria una volta a settimana |
| 2.1 Audit del taglio | regista | FATTO | questo | - | vedi «Difetti del taglio» |
| 2.2 Taglio del parlato v2 | regista | FATTO | questo | 8 test nuovi; benchmark qui sotto | `scripts/taglio-fine.mjs`, `scripts/voce-montata.mjs`; lo accende `parlato.fine` nello stile |
| 2.3 Mastering | regista | FATTO | questo | 1 test nuovo; benchmark qui sotto | passa-alto 75 Hz, compressione 2:1, chiusura sfumata; sidechain e −14 LUFS di `mix-finale.mjs` come prima |
| 2.4 QA audio con riparazione | regista | FATTO | questo | 2 test nuovi + consegna | `scripts/qa-audio.mjs` → `qa-audio-report.json`, al massimo 2 giri di riparazione |
| 3.1 Stile `eterno-v1` | regista | FATTO | questo | 8 test nuovi; 5 fotogrammi veri resi con materiale finto | `scripts/stili/eterno.mjs`; `blackden-v1` identico (numeri fissati in un test) |
| 3.2 QA video locale e dossier | regista | FATTO | questo | 7 test nuovi; provato su 14 s resi da `eterno-v1` | `scripts/qa-video.mjs` → `qa-video-report.json` e `telemetria-montaggio.json`; gira su tutti i Reel del motore unico, un FAIL avvisa nelle note |
| 3.3 Rubrica dei caroselli | regista | FATTO | questo | 9 test nuovi | `editoriale/rubrica.mjs`: blocchi e imprecisioni (massimo 2); foto girate o col verso sbagliato scartate. Contrasto e area sicura c'erano già (`misuraContrasto`, `render.mjs`), con i loro test |
| 4.1 Schede video immutabili | Den + regista | FATTO | Den #53, qui #137 | 10 test in Den, 177 del bot qui | `scripts/schede-video.mjs`; `statistiche.yml` passa anche i numeri a 1, 3 e 7 giorni |
| 4.2 Analista per id | Den | FATTO | Den #53 | negli stessi 10 | `scripts/schede-conti.mjs`: almeno 4 video per stile e stacco di 1,25 volte, se no non dice niente |
| 4.3 Test Cieco dei 10 Video | Den | FATTO | Den #54 | 8 test | `scripts/test-cieco.mjs`; mai fatto su video veri |
| 4.4 Bot, Aiden e MCP | Den | FATTO | Den #54 | 3 test nuovi | stile nei tasti e per Muse, blocco se il controllo è bocciato, voto col momento |
| 5.1 Controlli finali | entrambi | FATTO | questo | numeri nel report | |
| 5.2 Report, PR, deploy | entrambi | FATTO | questo | - | qui sotto |

## Audit (0.2)

- **Fotogrammi col viso a NVIDIA: confermato.** `scripts/stili/qa-visivo.mjs:137` monta il foglio di 4 fotogrammi e `:174` lo manda a `chiamaNvidiaNim`
  (`scripts/lib/nvidia-nim.mjs`) con la chiave di prova. La chiave arriva al montaggio da `.github/workflows/regista.yml:605` e `:1078`. Si chiude con 1.1.
- NVIDIA resta in altri due punti: `scripts/clona-stile/` (video di riferimento caricati a mano) e `scripts/riordino-guarda.mjs` (solo prove, niente volti). Fuori dal montaggio: decide Denis.
- Titoli dei giri: solo `clona-stile.yml` (nome dello stile) e `stile.yml` (nome dello stile salvato) mettono un testo libero; gli altri usano codici o numeri.
- Log del montaggio: `regista.mjs` scrive testo parlato e nomi nel registro, ma in Actions passa da `scripts/muto.sh`, che pubblica solo fasi, tempi ed errori oscurati.
- Canale PC e calendario di Aiden: già corretti su `main` di Den (`3df9bba`, `20ea215`).

## Perché quasi tutti i Reel di dicembre sono usciti di prova (1.4)

- Il bot Regista parte da «reel di prova, manuale» (`telegram/src/index.ts`, `IMP_BASE.prova = 'manuale'`). Ai follower ci va solo se si tocca «Condividi con tutti» nell'app.
- Den manda sempre `prova: 'MANUAL'` (`scripts/pubblicatore.mjs`), senza possibilità di scelta.
- I due `CLAUDE.md` si contraddicono: qui «reel di prova di base», in Den «Reel normale di base». Denis il 31/12 ha confermato: restano di prova.
- Adesso consegna, registro ed esito portano `visibilita`, e Den ricorda una volta a settimana quelli fermi da almeno 3 giorni.

## Difetti del taglio (2.1)

1. **Bordi solo sui tempi della trascrizione.** `frasi` in `scripts/audio.mjs` taglia a parola + cuscinetto fisso: con stanza rumorosa o tempi imprecisi mangia s, f, t in coda (fino a 45 ms).
2. **Clip arrotondate dopo il taglio.** L'audio parte al centesimo, il video al fotogramma: fino a 0,5 fotogrammi di scarto a clip.
3. **Giunti suonati da Remotion con una rampa di 1 fotogramma**: col ronzio della rete si sentono 11 clic su 3 voci.
4. **Esitazioni e doppioni dentro la frase restano** (5 su 24): `ripetizioniDelParlato` in `scripts/regia.mjs` guarda le frasi, non le parole.
5. **Rimbombo**: nessun passa-alto prima del mix finale.
6. **Ancora aperto**: una frase che comincia con una parola corta seguita da «ehm» può perdere quella parola («moncone ripreso», `ripetizioniDelParlato`). Avviene prima del taglio fine
   ed è la strada di tutti gli stili, `blackden-v1` compreso: non toccata. Vale 1 parola su 186 nel benchmark.

Il taglio fine lavora sul piano già deciso: ascolta la voce in due bande, sposta ogni bordo entro 150 ms, toglie una parola solo con fiducia di almeno 0,8 e porta tutto sulla griglia dei fotogrammi.

## Strumenti (0.3)

| Strumento | Dove gira | Uso |
|---|---|---|
| ffmpeg (silencedetect, ebur128, astats, blackdetect, freezedetect, cropdetect, scdet) | CI e PC | taglio, mix, QA audio e video |
| Node senza dipendenze | CI e PC | benchmark, taglio v2, QA, contratti |
| Python, numpy, opencv | CI e PC | volti e foto (già in uso) |
| scipy, webrtcvad, onnxruntime | solo contenitore, venv isolato `/tmp/venv` | confronto a mano, il codice non ne dipende |
| Whisper grande, Ollama con un modello che vede | PC con GPU | giudizio visivo locale, Test Cieco |

Nessun pacchetto nuovo in `package.json`.

## BENCHMARK PRIMA vs DOPO

Misurato con `node scripts/benchmark/regia.mjs` (28 s, tutto finto, ripetibile): 10 frasi inventate, 3 voci per scenario, 186 parole buone e 24 da scartare
per scenario. Taglio peggiore, pausa e scarto sono i valori peggiori dello scenario.

**Parlato** (stato di `main`, 31/12)

| Scenario | Parole mozzate | Parole sparite | Scarti rimasti (ehm, ripetizioni) | Taglio peggiore | Pausa massima | Clic ai giunti | Scarto audio/video |
|---|---|---|---|---|---|---|---|
| Voce pulita | 0 / 186 | 1 | 5 / 24 | 0 ms | 0,25 s | 0 | 0,50 fotogrammi |
| Stanza rumorosa, consonanti deboli | 4 / 186 | 1 | 5 / 24 | 45 ms | 0,25 s | 0 | 0,47 |
| Ronzio a 50 Hz | 0 / 186 | 1 | 5 / 24 | 0 ms | 0,25 s | 11 | 0,50 |
| Trascrizione imprecisa | 6 / 186 | 2 | 5 / 24 | 43 ms | 0,26 s | 0 | 0,48 |

**Parlato DOPO** (`--stile=eterno-v1`, stesse voci)

| Scenario | Parole mozzate | Parole sparite | Scarti rimasti | Pausa massima | Clic ai giunti | Scarto audio/video |
|---|---|---|---|---|---|---|
| Voce pulita | 0 / 186 | 1 | 0 / 24 | 0,28 s | 0 | 0 |
| Stanza rumorosa, consonanti deboli | 0 / 186 | 1 | 0 / 24 | 0,25 s | 0 | 0 |
| Ronzio a 50 Hz | 0 / 186 | 1 | 0 / 24 | 0,28 s | 0 | 0 |
| Trascrizione imprecisa | 0 / 186 | 2 | 0 / 24 | 0,28 s | 0 | 0 |

**Mix PRIMA** (stato di `main`)

| Caso | LUFS | True peak | Sotto 60 Hz | Ultimi 2 ms |
|---|---|---|---|---|
| Voce a −26 LUFS | −14,0 | −8,4 dBTP | −55,7 dB | −70 dB |
| Voce che satura | −14,0 | −8,4 | −55,7 | −70 |
| Musica troppo alta | −14,0 | −5,4 | −43,8 | −70 |
| Rimbombo a 40 Hz | −14,0 | −6,4 | **−22,4** | −57 |

**Mix DOPO** (`--stile=eterno-v1`)

| Caso | LUFS | True peak | Sotto 60 Hz | Ultimi 2 ms |
|---|---|---|---|---|
| Voce a −26 LUFS | −14,0 | −7,8 dBTP | −57,4 dB | ≤ −89 dB |
| Voce che satura | −14,0 | −7,7 | −57,4 | ≤ −89 |
| Musica troppo alta | −14,0 | −5,0 | −43,9 | ≤ −89 |
| Rimbombo a 40 Hz | −14,0 | −7,5 | **−43,4** | ≤ −89 |

**Grafica** (piano finto di 60 s con due prove vere e altre parole decorative, stile `blackden-v1`): zoom fino a 1,18×, 11 punch-in, 6 schede da 2 a 6 s, sottotitoli su 150 parole su 150.
Stesso piano con `eterno-v1`: zoom 1,00, 0 punch-in, 3 schede (solo le prove) da 4,4 a 13 s, sottotitoli solo sulle parole forti (0 qui: il piano non ne ha di dette).

**CHECKPOINT 2** (31/12): suite completa 1323 test, 1322 ok, 0 falliti, 1 saltato (139 s).

**CHECKPOINT 3** (31/12): suite completa 1349 test, 1348 ok, 0 falliti, 1 saltato; tsc senza errori. Taglio e mix non toccati dopo il CHECKPOINT 2: valgono le misure qui sopra.

## DECISIONI PER DENIS

Prese: i Reel partono sempre di prova (Denis, 31/12); il comportamento resta quello di prima, corretto il `CLAUDE.md` di Den.

Denis ha detto sì (31/12) a pubblicare il bot Squadra con lo spazio 3D di Aiden, e a non ricevere più domande: da qui si sceglie l'opzione consigliata e la si scrive qui e nell'email.

Scelta il 31/12 (3.3): un carosello con 1 o 2 piccole imprecisioni si può pubblicare, ma solo col tasto e mai a orario. Prima una sola bastava a bloccarlo.

Scelta il 31/12 (4.4): un video bocciato dal controllo automatico non si pubblica finché Denis non preme «Pubblica lo stesso».

Aperte:
- `eterno-v1` va contro la Style Guide in quattro punti (niente push-in 100→107%, niente cambio visivo ogni 3–6 s, sottotitoli solo sulle parole forti, schede da 10–13 s): si aggiorna la guida se lo stile piace?

## PROSSIMO PASSO ESATTO

Il programma è finito. Resta la prova dal vivo, che può fare solo Denis: vedi «Come provarlo».

## REPORT FINALE (31/12)

**Controlli** (CHECKPOINT 5, dopo l'ultima modifica al codice)

| Cosa | Risultato |
|---|---|
| video-regista, suite completa | 1349 test: 1348 ok, 0 falliti, 1 saltato (c'era già) |
| video-regista, bot (`scripts/bot-check.sh`) | 177 ok su 177 |
| video-regista, tipi | nessun errore |
| Den, script | 151 ok su 151 |
| Den, bot Squadra | 504: 503 ok, 1 todo (c'era già) |
| Diff dei due repo | nessun segreto, email, nome vero, video o foto; `stili/blackden-v1` identico; i 4 interruttori spenti |

**Cosa NON è stato provato**: niente di tutto questo è passato su un video, un carosello o un post veri. Voci, video e numeri erano finti. Il giudizio di gusto manca.

**Cosa gira dove**

| CI (GitHub) | Solo sul PC di Denis |
|---|---|
| taglio fine, mix, QA audio e video, caroselli, bot: Node, ffmpeg, Python con numpy e opencv | giudizio visivo (`QA_VISIVO_LOCALE`) e Test Cieco: Ollama con un modello che vede |

Nessun pacchetto nuovo da installare.

**Fuori perimetro, visti e non toccati**

- `video-regista:scripts/regia.mjs:1240` (`ripetizioniDelParlato`): una frase che comincia con una parola corta seguita da «ehm» può perdere quella parola. Vale per tutti gli stili, 1 parola su 186 nel benchmark.
- `video-regista:scripts/clona-stile/` e `scripts/riordino-guarda.mjs`: usano ancora la chiave NVIDIA di prova, il primo su video di riferimento caricati a mano. Le condizioni di quella chiave non ammettono la produzione.
- `video-regista:.github/workflows/clona-stile.yml` e `stile.yml`: il nome dello stile finisce nel titolo pubblico del giro. Basta non usare nomi privati.

**Come provarlo**

1. `eterno-v1`: monta lo stesso girato due volte, una con BlackDen e una con 🎬 Eterno (tasto 🎨 Stile), e guarda i due video uno accanto all'altro. Nella cartella `_regista` ci sono `qa-audio-report.json`, `qa-video-report.json` e `telemetria-montaggio.json`.
2. Test Cieco, dal PC, nella cartella di Den: `node scripts/test-cieco.mjs prepara …` per 10 video, scrivi le tue note, poi `giudica` e `conta`. I comandi interi sono in cima al file.

**Rivedere e tornare indietro**: ogni task è un commit solo su `main`. Si guarda con `git show <commit>` e si annulla con `git revert <commit>` in una PR.

| Repo | Fasi | Commit |
|---|---|---|
| video-regista | 0–2 | `8e5e79f` (#134) |
| video-regista | 3.1–3.2 | `b2779cd` (#135) |
| video-regista | 3.3 | `e05fedf` (#136) |
| video-regista | 4.1 | `6e94186` (#137) |
| Den | 0–1 | `af68083` (#52) |
| Den | 4.1–4.2 | `60321aa` (#53) |
| Den | 4.3–4.4 | `acbace7` (#54) |

Dopo un revert in Den che tocca `bot/` va rilanciato `bot.yml`; qui il bot si ripubblica da solo.
