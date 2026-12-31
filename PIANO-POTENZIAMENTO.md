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

**Rami e unione**: una PR per repo. Il prompt vietava l'unione su `main`; la regola di fine task di Denis (deploy ed email) vale di più, quindi le due PR si uniscono solo alla fine,
con i controlli verdi. Restano tutti gli altri limiti: niente force-push, pubblicazioni, scritture su Drive, giri a mano o interruttori accesi.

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
| 2.1 Audit del taglio | regista | DA FARE | | | |
| 2.2 Taglio del parlato v2 | regista | DA FARE | | | |
| 2.3 Mastering | regista | DA FARE | | | |
| 2.4 QA audio con riparazione | regista | DA FARE | | | |
| 3.1 Stile `eterno-v1` | regista | DA FARE | | | |
| 3.2 QA video locale | regista | DA FARE | | | |
| 3.3 Rubrica dei caroselli | regista | DA FARE | | | |
| 4.1 Schede video immutabili | Den | DA FARE | | | |
| 4.2 Analista per id | Den | DA FARE | | | |
| 4.3 Test Cieco dei 10 Video | Den | DA FARE | | | |
| 4.4 Bot, Aiden e MCP | Den | DA FARE | | | |
| 5.1 Controlli finali | entrambi | DA FARE | | | |
| 5.2 Report, PR, deploy | entrambi | DA FARE | | | |

## Audit (0.2)

- **Fotogrammi col viso a NVIDIA: confermato.** `scripts/stili/qa-visivo.mjs:137` monta il foglio di 4 fotogrammi e `:174` lo manda a `chiamaNvidiaNim`
  (`scripts/lib/nvidia-nim.mjs`) con la chiave di prova. La chiave arriva al montaggio da `.github/workflows/regista.yml:605` e `:1078`. Si chiude con 1.1.
- NVIDIA resta in altri due punti: `scripts/clona-stile/` (video di riferimento caricati a mano) e `scripts/riordino-guarda.mjs` (solo prove, niente volti). Fuori dal montaggio: decide Denis.
- Titoli dei giri: solo `clona-stile.yml` (nome dello stile) e `stile.yml` (nome dello stile salvato) mettono un testo libero; gli altri usano codici o numeri.
- Log del montaggio: `regista.mjs` scrive testo parlato e nomi nel registro, ma in Actions passa da `scripts/muto.sh`, che pubblica solo fasi, tempi ed errori oscurati.
- Canale PC e calendario di Aiden: già corretti su `main` di Den (`3df9bba`, `20ea215`).

## Perché quasi tutti i Reel di dicembre sono usciti di prova (1.4)

- Il bot Regista parte da «reel di prova, manuale» (`telegram/src/index.ts`, `IMP_BASE.prova = 'manuale'`). Ai follower ci va solo se si tocca «Condividi con tutti» nell'app.
- Den manda sempre `prova: 'MANUAL'` (`scripts/pubblicatore.mjs:133`), senza possibilità di scelta.
- I due `CLAUDE.md` si contraddicono: qui «reel di prova di base», in Den «Reel normale di base». Il comportamento non è stato cambiato: è una scelta di Denis.
- Adesso consegna, registro ed esito portano `visibilita`, e Den ricorda una volta a settimana quelli fermi da almeno 3 giorni.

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

**Mix** (stato di `main`)

| Caso | LUFS | True peak | Sotto 60 Hz | Ultimi 2 ms |
|---|---|---|---|---|
| Voce a −26 LUFS | −14,0 | −8,4 dBTP | −55,7 dB | −70 dB |
| Voce che satura | −14,0 | −8,4 | −55,7 | −70 |
| Musica troppo alta | −14,0 | −5,4 | −43,8 | −70 |
| Rimbombo a 40 Hz | −14,0 | −6,4 | **−22,4** | −57 |

**Grafica** (piano finto di 60 s con due prove vere e altre parole decorative, stile `blackden-v1`): zoom fino a 1,18×, 11 punch-in, 6 schede da 2 a 6 s, sottotitoli su 150 parole su 150.

## DECISIONI PER DENIS

- Reel di prova o normale come partenza? I due repo dicono cose opposte e il codice fa sempre «prova». Lasciato com'è.

## PROSSIMO PASSO ESATTO

Task 2.1 e 2.2: `scripts/taglio-fine.mjs` (modulo puro sul piano finito), prova con `node scripts/benchmark/regia.mjs --stile=eterno-v1`.
