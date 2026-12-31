# Regista (video-regista)

Leggi prima `STATO.md` (cosa è attivo, spento e da fare: si aggiorna a ogni PR) e `PASSAGGIO.md` (com'è fatto il progetto). **Prima di ogni montaggio, stile o modifica grafica leggi `STYLE-GUIDE.md`** (Style Guide di editing di itsblackden, Denis 1/12): vale per ogni video; se una regola del codice o di uno stile la contraddice, dillo a Denis prima di cambiare. Repo PUBBLICO: mai girato, voce, segreti o nomi dei video di
Denis nel codice o nei log (nei log solo conteggi). Parla con Denis in italiano, frasi brevi (ha l'ADHD).

## blackden-v1: l'unico stile ufficiale (10/12)
- **Fonte unica**: costanti in `editoriale/tema.ts` (`TEMA`, `LIMITI`, `SERIE`, `PAROLE_VIETATE`, `markdownHtml`,
  `paroleVietate`, `validaCaptionReel`), regole in `.claude/skills/blackden-motion/references/stile.md` (design) e
  `regia.md` (Reel). Il bot Regista offre solo blackden-v1 (lo stile predefinito); dal 11/12 blackden-v1 gira sul motore
  unico `ParametricReel` (vedi «Motore unico» sotto); il codice dei vecchi look resta per gli alias legacy, non si propone più. Panorama, pagina «Grazie per aver letto», lettere fantasma,
  poliedri e box rossi non esistono più: non rimetterli.
- **Palette**: sfondo `#141416` con grana 0,09, testo `#F4F1EA`, UN accento `#F5B041` (una sola parola in oro nel titolo,
  mai due), `#7FA6C9` solo su Shop (nei caroselli Editoriale mai: numeri avorio, date oro). Font: Sofia Sans Extra Condensed (titoli MAIUSCOLI), Playfair Display corsivo
  (occhielli), Inter (corpo), JetBrains Mono (numeri). `itsblackden` in alto a sinistra, `01/05` a destra, margine 84 px, ±1,5°.
- **Testi**: niente asterischi (`markdownHtml` li converte), parole vietate centralizzate (valgono per Reel, caroselli,
  titoli, didascalie e Shop; «pazzesco» solo nella serie GOD MODE).
- **Reel**: 9:16 (1080×1920), 30 fps, 16:9 solo con «Formato: 16:9» nel brief (motore unico), mai fotogramma 0 bianco; zone come sotto. Hook entro 2,5 s: titolo con
  una parola in oro dal fotogramma 0 + prima frase PROMESSA/VERDETTO/DOMANDA-BIVIO + prova visiva. Push-in continuo 100→107% sugli occhi, punch-in 1,18× solo sull'enfasi,
  un cambio visivo ogni 5 s, una sequenza di 5–8 s che si capisce ad audio spento. Serie nel brief (`Serie: GOD MODE` 30–40 s,
  `FERMATELO` 80–135 s, `VALE I SOLDI?` 25–55 s): un solo obiettivo per serie. Didascalia 200–350 caratteri, chiusa da UNA
  domanda sì/no o X/Y, esattamente 5 hashtag (#adv in testa se sponsorizzato); con `Carosello: sì` rimanda «le prove nel
  carosello di domani».
- **Pubblicazione**: reel di prova (trial, «decido io») di base (Denis 10/12); Reel normale solo se Denis lo sceglie in ⚙️ Impostazioni
  (`provaIg` in `scripts/pubblica.mjs`). Orari sempre `Europe/Rome`: Reel 18:00–19:00 (4–5 a settimana, avviso nel bot,
  `telegram/src/orari.ts`); carosello «Parte 2» 13:30, 17:30 o 20:30 il giorno dopo il Reel, max 1 a settimana.

## Come scrivere codice qui (4 regole, dalle «Karpathy guidelines», multica-ai/andrej-karpathy-skills, MIT)
1. **Pensa prima di scrivere.** Di' cosa stai dando per scontato; se una richiesta si può capire in due modi, chiedi o
   scegli e dillo. Se c'è una strada più semplice, proponila.
2. **Prima la semplicità.** Il codice minimo che risolve il problema: niente funzioni «per il futuro», niente
   configurazioni che nessuno ha chiesto, niente astrazioni per un solo uso.
3. **Cambi chirurgici.** Tocca solo quello che serve alla richiesta, nello stile del file. Non riscrivere, non
   «sistemare» codice vicino che funziona, non cancellare commenti. Ogni riga cambiata deve servire alla richiesta.
4. **Lavora verso un risultato verificabile.** Decidi prima come si vede che è fatto (un test, un render, un
   fotogramma) e non dire «fatto» finché non l'hai visto: `npm test`, prova in locale, giro vero di sola lettura.

## Zone del verticale (TASSATIVE, Denis 19/11)
Ogni video verticale rispetta `zone.json`: tutto dentro x 60–1020, y 240–1530; sotto y 970 non oltre x 920 (tasti di
Instagram); sotto y 1530 niente; mai grafiche sopra la faccia. Lette da `src/zone.ts` e `scripts/zone.mjs` (non copiare i
numeri altrove); Ultron mette le fasce solo sopra la testa: se non ci stanno si scartano, mai di lato o sul petto (Style Guide 4.3, `scripts/viso-zone.mjs`). Si possono solo stringere.

## Colori (REGOLA DI DENIS, 19/11)
NO COLOR CORRECTION: i colori del girato non si toccano mai, a meno che il brief dica che è in log («i-Log», «s-Log»).
Niente riconoscimento automatico del log, niente curve d'esposizione automatiche. Resta solo la conversione tecnica
HDR → SDR (senza, l'HDR su Instagram esce slavato). Dal 3/12 anche «Colore su misura: sì» non tocca il girato: i colori
su misura valgono solo per box, titoli e grafiche (`scripts/stile-su-misura.mjs`, test `stile-viral.test.mjs`).
**Eccezione voluta (Denis 7/12): il film look** (`scripts/film-finish.mjs`, test `film-finish.test.mjs`), acceso su Cinematico e Ultra,
altrove solo con «Film look: sì» nel brief o nello stile su misura; «Film look: no» lo spegne. Sul girato, al taglio dei pezzi
(`filtroColore`, dopo la conversione tecnica e il look dello stile; sottotitoli e grafiche restano coi colori esatti):
1. LUT di stampa `.cube` dalla cartella `LUT` di Drive (`12 · Risorse/Assets/LUT`, accanto a `Suoni`, con le sottocartelle; `DIR_LUT`),
   scaricata in `.cache/lut/` (in Actions «Cache LUT»; si riscarica se il file su Drive cambia). Col nome nel brief («Film look: cinema
   warm 40%», «Film look: moody») vale il file o la sottocartella che lo contiene (maiuscole e `_`/`-` non contano); senza nome
   `lut-cinematico.cube`, se no `Sony_ZV_E10_II_Cinema_Warm.cube`, al 50%. Nessuna che combacia: niente LUT. `lut/film/` solo se Drive
   non risponde. Mai `.cube` nel repo pubblico;
2. halation: alte luci sopra 0,8, tinte rosso-arancio, sfocate (sigma 16) e in «screen» al 18%;
3. grana 35 mm solo sulla luminanza (forza 3: arriva intatta nel finale a 20 Mbps, a 4 no).
Esce in yuv420p 8 bit, va bene per x264 e h264_nvenc. Il taglio dei pezzi diventa ~2–5 volte più lento.
**Color Gate (7/12, `scripts/lut-check.mjs`, test `lut-check.test.mjs`)**: prima del taglio la LUT si prova su ogni sorgente del piano.
- Camera: una LUT di una camera (`Sony_ZV_E10_II_*`, S-Cinetone, S-Log; Insta360/I-Log; iPhone/Apple Log) va di default solo su quella
  camera e mai su clip HDR/HLG/BT.2020 (dispositivo e metadati ffprobe già letti); se il brief la nomina si prova lo stesso, col gate.
- 3 fotogrammi (20/50/80%), originale contro originale + LUT, in Y'CbCr BT.709 a gamma piena. Bocciata se: bruciati (Y > 245) o
  schiacciati (Y < 16) +12 punti %, o oltre il 20% se cresciuti; SATAVG ×1,5 e +8; media di Cb/Cr spostata di oltre 10 (dominante);
  pelle nel volto (YuNet, `scripts/viso-foto.py`) fuori da tinta 100–155° e croma/luminanza 0,08–0,38, se prima era naturale.
  Soglie in `SOGLIE`, tarate su LUT vere del repo (passano al 50%) e LUT rotte (bocciate).
- Bocciata: una riprova a metà intensità (max 25%); bocciata ancora: niente LUT su quella clip (restano halation e grana) e
  «⚠️ LUT «nome» scartata su <clip>: <motivo>» nel log e nelle note del montaggio. Fotogrammi illeggibili: niente LUT, mai un errore.

## Archivio unico (REGOLA DI DENIS, 23/11)
Un file vero del girato sta solo in `05 · Archivio/<Prodotto>` (al primo livello il nuovo e, dal 3/12, il parlato già montato,
registrato al suo video in `_archivio.json`; `B-roll/` riusati da ogni video del prodotto; le vecchie `Parlato/<video>` si leggono
ancora). In 01 e 02 solo collegamenti di Drive. Ogni sorgente porta il suo `driveId` (materiale, regia, piano): nei giri 98 un file
mancante si riprende per ID. Codice e dettagli: `scripts/archivio.mjs`, `scripts/cache-clip.mjs`, PASSAGGIO.md.

## Musica SEMPRE (REGOLA DI DENIS, 7/12)
Ogni montaggio, di qualsiasi stile, ha la musica sotto; la spegne solo «Musica: no» (o «senza musica») nel brief. Libreria:
`12 · Risorse/Assets/Suoni/Musica` + `_catalogo.json` (bpm, energia, brillantezza, entrata, durata, dimensione, id di Drive).
- **Prefissi nei nomi dei file** (parola di mood all'inizio, separata da `_`): `cinematico_`, `kal_`, `unboxing_`, `tech_`, `ultron_`,
  `phonk_`, `neutro_` (la riserva), o il nome di uno stile su misura (`viral_`). Stile → mood: Cinematico → cinematico; Kal e Kal
  Orizzontale → kal/unboxing/tech; Ultron → ultron/tech; Ultra → tech (`MOOD` in `scripts/musica.mjs`).
- Scelta (`scegliMusica`): a) brano o mood nel brief («Musica: Torque Mode», «Musica: cinematico», «Mood: phonk»); b) prefisso del
  mood dello stile (dentro il gruppo vince la scelta dell'AI sul tono); c) senza prefissi, le misure del catalogo nel profilo del
  mood; d) `neutro_*`, se no il brano più medio. La musica dello stile su misura (asset/) vince se il brief non ne chiede una.
- Un file rinominato su Drive tiene le sue misure (stesso ID, `aggiornaCatalogo`) e il catalogo si riscrive da solo.
- Il brano parte da `entrata`, se è corto si ripete con dissolvenza incrociata di 2 s (`argomentiMusica`), si taglia alla durata;
  ingresso 0,5 s; senza voce sfuma negli ultimi 2 s.
- **Dopo il primo render vero (Denis 7/12, Gita)**: livello `LIVELLO_MUSICA` 0,175 (−6 dB rispetto a 0,35: −18 LUFS × 0,175 ≈ −33 LUFS
  sotto la voce a −14, più basso della Style Guide 5.3 −26/−30: scelta di Denis); sotto la voce EQ che scava le consonanti
  (`SCAVO_VOCE`: −5 dB a 2200 Hz, Q 1, in `argomentiMusica`); sidechain più reattivo (attacco 5 ms, rilascio 250 ms) prima del loudnorm
  −14. Taglio secco a ridosso della fine della voce (`fineMusica`, `TAGLIO`): 1,2 s prima dell'ultima parola, sempre tra 0,8 e 1,5 s;
  il vuoto conta solo se cade lì dentro (prima spegneva la musica 0,4 s prima di una frase finale lunga: 4 s prima della fine).
  Numeri uguali in `src/volumi.ts` e `scripts/mix-finale.mjs` (test in mix-finale.test.mjs).

## Quello che la regia decide deve arrivare nel video (2/12, Stampa)
Il gancio a 0 s c'era nella regia e un filtro dopo (`piano-elaborato.mjs`, «niente schermate nei primi 2,4 s») lo toglieva. Ogni
filtro nuovo su keywords/schermate lascia passare `gancio`, e si prova con una regia vera (in den: agente `guarda`, poi
`risolviRegia` + `completaPianoElaborato` in locale), non solo con dati inventati.

## Inserti e sottotitoli (Denis 7/12, dopo il primo render vero su Gita)
- **Inserti a tutto schermo in 3D** (`scripts/inserto-3d.mjs`, test `inserto-3d.test.mjs`): ogni foto o screenshot che va a tutto schermo
  diventa una scena three.js di BDM prima del render (`inserti3D`, file `media/ins3d_*.mp4`, campo `inserto.scena3d`): fondo = la stessa
  immagine sfocata e scurita al 30% con vignettatura (mai nero pieno), scheda con spessore e ombra morbida, `M3.pushIn` (100→103%,
  riflesso sottile), zero rotazioni, colori veri (niente tone mapping), niente bloom; stacco netto dentro e fuori. Screenshot verticali
  (testo fitto): tutta la larghezza (960) e tagliati in alto. Otturatore a 2 sotto-fotogrammi (a 4: 195 s per 2,4 s). Se la scena non
  riesce: riserva 2D in `SchedaView` (src/comune.tsx: `FondoInserto` sfocato e scurito, leggero scale-in, niente rotazioni).
  Foto orizzontali (`FONDO_ORIZZ`): fondo più chiaro, luce ~48%, saturazione 1.1, vignettatura morbida (con una 16:9 scura il 30%
  era quasi nero). Pagine di testo orizzontali (`eTesto`/`zoomTesto`, riconosciute dai pixel, mai dal nome): zoom al massimo 106%
  (`ZOOM_TESTO`) ma le righe restano sempre intere con il 2% di margine (larghezza del testo misurata dai pixel), leggero pan
  dall'alto verso il centro. Denis: il 120% tagliava pallini e fine riga, no. Cache dei render inserti: `v4`.
- **Foto e inserti del motore unico (Denis 28/12; `scripts/stili/inserti-reel.mjs` decide, `src/stili/InsertoReel.tsx` disegna)**: supera la regola 3D qui sopra per
  `ParametricReel` (blackden-v1 e stili collegati): niente scena 3D, che finiva in una scheda storta da 620 px sulla faccia. Due modi soli: `pieno` = a tutto schermo
  tagliata sul soggetto, solo se il taglio è sicuro (volti interi, almeno l'80% dei dettagli dentro, 60% con un volto, mai una pagina di testo, ingrandita al massimo 1,1×
  zoom compreso); `schermo` = intera, larga fino a 960 px, su fondo scuro: tutte le altre. Mai la scheda piccola sopra la testa (scelta di Denis: coerenza e dettagli
  leggibili). Movimento 100→105% lineare, zero rotazioni, velo sotto i sottotitoli, saturazione −8% solo alle foto della libreria. Senza misure (`misuraInserti`,
  `analizza-foto.py`): niente tagli. Una foto della libreria sta sopra il parlato come quelle della cartella (non più video ritagliato al centro), tranne con
  gerarchia-3 e tahrima. Card, moduli, loghi e punch-in non si sovrappongono a una foto.
- **Sottotitoli sempre nella fascia bassa** (`fondoSottotitoli` in src/viso.ts, `mentoSottotitoli` in src/comune.tsx): centro a y ≈ 1250,
  sotto il mento misurato (`piano.mento`, se no `piano.viso`) con 40 px d'aria, nello split-screen il volto scende di 480 px, mai oltre
  y 1530. Vale per le righe piccole degli strati (`BloccoUltra`) e per i sottotitoli dello stile in basso/centro (`Sottotitolo`); le
  parole giganti degli strati restano dove le mette lo stile.

## Scontorno della persona (22/12)
- `scripts/ritaglio.py --bordo <rvm.onnx>`: il bordo lo fa Robust Video Matting (ONNX su CPU, `modelloBordo` in regista.mjs lo scarica dalla
  release ufficiale e ne controlla lo sha256), il «dentro» e il prodotto in mano restano a MediaPipe (`fondi`): RVM da solo perde metà degli
  oggetti in mano (41% contro 79% su 36 foto COCO). La media di 3 fotogrammi di «morbido» resta sulla parte di MediaPipe: senza, il prodotto trema il doppio.
- Sopra un viso conta solo RVM (`viso` in `fondi`): su una clip vera MediaPipe prendeva per persona lo sfondo scuro e bucava le lettere giganti
  (non lo classifica come capelli: provato, togliere quella classe non serve).
- Acceso solo dove il ritaglio dura poco (gerarchia, tahrima, Kal Orizzontale): su GitHub circa il doppio del tempo (17 s → 35 s per una clip
  da 2,5 s da sola). Focus e strati ritagliano tutto il video e restano com'erano. Il contorno oro di tahrima usa un'alfa lisciata (`liscia`).
- Modello assente, diverso o rotto: sola MediaPipe, con una riga nel log. RVM è GPL-3: si scarica al momento, non sta nel repo né nell'immagine.

## Voce pulita: solo i tratti montati, una volta per giro (22/12)
- A ElevenLabs Audio Isolation va UN FLAC (mono 48 kHz, senza perdite) coi soli tratti usati nel montato, 0,5 s di margine per parte, uniti se si
  toccano (`trattiVoce`, `compatta`, `rimetti` in `scripts/voce-pulita.mjs`). La risposta si riallinea al campione (`ritardo`) e torna al suo posto nella
  traccia intera: i tempi del piano non cambiano. Se ElevenLabs non va: DeepFilterNet o ffmpeg sulla traccia intera, come prima.
- Su più macchine la pulisce solo «monta», prima del «via», e la lascia in `_regista` (`voce-giro.json` + FLAC, come il brano); pezzi e «unisci» la
  rimettono (`voceDelGiro`). Prima erano 9 invii uguali a video.

## Privacy del giro (22/12): niente nomi, brief o correzioni nei log di regista.yml
- **Chi lancia**: il bot manda solo `richiesta` (codice a caso) e `coda` (la cartella, cifrata). I dati riservati (`RISERVATI` in
  `scripts/richiesta-campi.mjs`: cartella, brief, correzione, stili, style_id, telegram, archivio, r2) stanno 14 giorni nella memoria del bot; il giro li
  chiede a `/richiesta` con `NOTIFY_TOKEN`. Un lancio nuovo da uno script: `lancia` di `scripts/richiesta.mjs`, mai il dispatch a mano.
- **Dentro il giro**: «Leggi la richiesta» li scrive in `$RUNNER_TEMP/richiesta.env`; ogni step che li usa comincia con `. "$RUNNER_TEMP/richiesta.env"`.
  MAI in `env:`, `if:`, output, `$GITHUB_ENV` o `echo`: GitHub stampa env e valori delle condizioni dei job. Per gli `if:` ci sono gli output «si»/vuoto;
  per cambiare un dato `… | node scripts/richiesta.mjs annota NOME`. Reti di sicurezza: `::add-mask::` e il filtro di `scripts/muto.sh`.
- **Vecchi input**: ancora accettati (Den segue i montaggi dal titolo «regista · <cartella>»): lì il nome resta nel titolo, non nel log. L'azione `squadra`
  li usa ancora per lo stesso motivo. Quando Den passa al codice si tolgono dal titolo.
- Controllo: `scripts/regista-privacy.test.mjs` esegue gli step veri con Drive, GitHub e bot finti e cerca i nomi in tutto quello che uscirebbe.

## Giro che si interrompe (28/12)
- Lo step «Monta» si ferma a 44 minuti e «Riunisce» a 70, sempre prima del loro job: se scade il job GitHub lo segna «annullato» e nessuno avvisa
  Denis (4 giri tra l'1 e il 15/12). Se il Regista cade senza dire l'esito (`regista-avvisato` manca), `scripts/montaggio-interrotto.sh` manda al bot l'ultima
  fase e salva il registro parziale su Drive. Gli avvisi dei workflow al bot passano da `scripts/avvisa-bot.sh` (riprova su rete, 429, 5xx).
- `muto.sh` scrive le fasi in diretta: mai rimettere `cut` o un `awk` senza `-W interactive` in fondo (tengono tutto fino alla fine).

## Motore unico (11/12, branch `feat/motore-unico-motion-v1`, da approvare da Denis)
- **Routing** (`stileParametricoDi`/`scegliStile` in regista.mjs, `risolviRoutingStile` in adatta-regia.mjs): prima `stili/<slug>/style.json`,
  poi gli alias legacy. Brief vuoto o «blackden-v1» → `ParametricReel` (non più Cinematico.tsx); la regia resta quella di Cinematico
  (`motoreRegia`). Le fixture (`meta.fixture`, test-alt, test-kinetic) in produzione diventano blackden-v1 con un avviso, mai un errore.
- **Molle** (`src/motion/curves.ts`): `SPRING_CRISP` {24, 240, 0.8} per gancio, callout, card e fullscreen (rimbalzo 0,4%);
  `SPRING_POP` {15, 240, 0.7} solo per word-pop e accenti. Niente transizioni CSS. Gancio di blackden-v1 `settle`: opaco e leggibile
  dal fotogramma 0 (Style Guide 2.2), si posa di 14 px in CRISP. Entrate in `src/motion/entrata.ts`.
- **Audio**: «Voce: pulita» accesa di base (`vocePulitaAttiva`; la spengono «Voce: originale/grezza/no», «senza pulizia»); cuscinetto
  dei tagli 120–180 ms (`ATTACCO`/`CODA` in scripts/audio.mjs); micro-crossfade di 1 fotogramma (33 ms) a somma costante su ogni giunto
  (`src/motion/audio.ts`); `amix` sempre `normalize=0` (lo prova un test). SFX per evento dal pacchetto vero (`src/motion/sfx.ts`:
  hook → impatto, callout/card → ui_in, fullscreen → whoosh, punch-in solo con `onPunchIn`), pre-lap di 3 fotogrammi. Dopo il Gate
  (Denis 11/12, «troppo timidi»): blackden-v1 `gainDb` −15, cioè +3 dB sulla Style Guide 5.5 (gancio −15, il resto −19); sidechain
  della musica a rapporto 2 (era 3): sotto la voce +2,3 dB (misurato −27,8 → −25,5 LUFS), pause uguali; ducking 4–6 dB.
- **Moduli 2.5D** (`stili/moduli.ts` schema Zod + `PROMPT_MODULI`, componenti in `src/motion/`): `callout` e `card-prodotto` (micro,
  sopra la testa in 9:16, accanto in 16:9: `posizionaModuli`; se non ci stanno escono), `capitolo` (1–1,8 s) e `confronto` (2,5–4 s,
  pro-contro, prima-dopo, barre) a tutto schermo. Anti-spam (`limitaModuli`): un micro ogni 6 s, una scena a tutto schermo ogni 30 s
  (1 su 30–59 s, 2 su 60 s), mai nei primi 2,5 s né negli ultimi 3; un micro fino a 1 s sotto i 6 s entra più tardi (al massimo
  +1 s, accorciato se tocca il modulo dopo) invece di uscire; le card dello stile che toccano un modulo escono.
- **Card dello stile fuori dal viso** (Denis 11/12, «blocco assoluto»: prima stavano fisse a y 460): `posizionaCard` in adatta-regia,
  come i moduli: 9:16 prima nella fascia alta sopra la testa misurata (60 px d'aria); **Piano B sul petto** (Denis 11/12, testa alta):
  40 px sotto il mento misurato e 40 px sopra i sottotitoli, appoggiata ai sottotitoli, fuori dalla colonna dei tasti; in tutte e due
  le fasce perde prima il testo sotto e poi l'occhiello; esce solo se non entra in nessuna delle due (Style Guide 4.3);
  16:9 accanto alla testa sopra i sottotitoli. Guardia in motore-unico.test.mjs.
- **Camera** (Denis 11/12, dopo il Gate): `motion.pushInZoom` 1,07 in blackden-v1 = push-in continuo 1,00 → 1,07 su ogni clip parlata
  (su almeno 3 s); punch-in a scatto solo sull'enfasi (`punchInEnfasi`: parole chiave dopo il gancio e cifre dette, 1,18, max 2 s;
  punchline 1,14), almeno 4 s tra due, mai sotto una card o un modulo. Niente punch alternato a ogni taglio né quello di ffmpeg dal
  centro (regista.mjs li toglie per ParametricReel). Zoom ancorato agli occhi (`clip.fuoco` da piano.viso: centro − 0,1 dell'altezza
  del viso; misurato su tutte le clip parlate), senza misura `50% 35%` (`src/motion/zoom.ts`). «camera fissa» spegne il push-in.
  La linea del callout solo con una punta data dalla regia (il motore non la inventa).
- **«Dietro di me»**: `layer: "behind-subject"` + `foregroundMatteSrc` (webm con alfa in public/media, lungo quanto il modulo) →
  girato → grafica → ritaglio, con lo zoom del girato (`zoomDelClip`); senza ritaglio la grafica va davanti. Nessun modello GPU.
- **16:9**: «Formato: 16:9» nel brief → 1920×1080 (`stili/formato.ts`, zona `orizzontale` di zone.json: proposta da confermare).
- Tempi misurati (15 s, 4 CPU, locale): main ~102 s, motore unico ~101 s (9:16 e 16:9). Test: `scripts/motore-unico.test.mjs`.

## 🎬 Stile `eterno-v1` (31/12, `stili/eterno-v1`, regole in `scripts/stili/eterno.mjs`, test accanto)
- Si sceglie dal bot o col nome nel brief; `blackden-v1` resta quello di partenza e non passa da questo codice. Lo accendono due blocchi facoltativi di style.json: `parlato` ed `editoriale`.
- **Parlato** (`taglio-fine.mjs`, `voce-montata.mjs`, `qa-audio.mjs`): bordi dei tagli scelti sull'onda entro 150 ms, esitazioni e doppioni via solo con fiducia ≥ 0,8, pause ≤ 0,36 s, clip su fotogrammi
  interi, voce in una traccia sola con giunti da 15 ms. Nei log e nel rapporto mai le parole. Il conto è lo stesso su ogni macchina dei pezzi: niente orari o casualità lì dentro.
- **Grafica**: ogni elemento ha `ruolo` `prova` o `battuta`, senza ruolo esce; al massimo 3 al minuto; durata dalle parole (4–13 s, una scheda grande mai sotto 10). Chi non ha il tempo per essere letta esce, non lampeggia.
- **Schermo diviso** (`metaScena`): la scheda grande o la clip di un altro in una metà, Denis nell'altra. Quando parla Denis la clip è ferma e muta, quando parla l'altro va (`bloccaRiferimenti`).
- Zero zoom, zero punch-in, zero moduli e icone. Sottotitoli solo sulle parole forti (`paroleForti`). Contraddice la Style Guide apposta (push-in, cambio visivo ogni 5 s, sottotitoli): vale solo per questo stile.
- Misure prima/dopo con voci finte: `node scripts/benchmark/regia.mjs --stile=eterno-v1`.

## 🎞️ Controllo del video finito (31/12, `scripts/qa-video.mjs`, `qa-audio.mjs`, test accanto)
- Dopo il mix, su ogni Reel del motore unico: nero, blocchi, lampi di 1–2 fotogrammi, misure, fotogrammi regolari, contrasto e zone delle schede, volume, picchi, pause. Zero rete, zero AI.
- Un blocco voluto va dichiarato nei props (`inserti[].fermo`), se no è un difetto. I fotogrammi da guardare restano in `work/qa-fotogrammi`, mai su Drive, negli artifact o nel repo.
- `telemetria-montaggio.json` è per Den: numeri e secondi, mai parole o nomi. Quello che non è stato misurato è `null`, non «va bene». Un campo nuovo = `schemaVersion` nuovo.

## QA che corregge, prima del render (28/12)
- `scripts/stili/qa-correzioni.mjs` (test accanto), solo `ParametricReel`, zero AI, accesa di base; la variabile di repo `REGISTA_QA_FIX=0` la spegne. Il QA visivo coi 4 still resta un avviso.
  1. `correggiProps`, in `propsParametrici` (su ogni macchina): mappe vuote o col luogo fuori (si allargano o escono), loghi e prove contro il viso **come si vede a schermo**, cioè
     con push-in e punch-in (il logo si sposta o esce, la prova va a tutto schermo), immagini mancanti, rotte o vuote (escono), fondo chiaro sotto i sottotitoli (ombra più forte solo
     sulle parole, `clip.fondoChiaro`: mai un velo sul girato).
  2. `controllaFotogrammi`: un fotogramma vero a metà misura per mappa, grafico, documento, foto e logo (max 10, 60 s); riquadro vuoto = esce. Coi pezzi ogni macchina guarda solo gli
     elementi tutti nel suo tratto, se no una lo toglie e l'altra no.
- Nel log e nelle note solo tipo, secondo, motivo e azione. Griglia prima/dopo con materiale finto: `npm run stili:qa-griglia -- --out=<dir>`.
- Mappe (`mappaLeggibile` in mappe-verticali.mjs): la vista più stretta tra 6°, 14°, 32° e 70° in cui si distingue qualcosa; oltre 20.000 punti confini più semplici, mai paesi tolti.

## Velocità del giro e CI del bot (11/12, Step 2, branch `perf/step2-velocita-pipeline-ci`, da approvare da Denis)
- **Gemini fail-fast** (`chiamaGemini`): un timeout (90 s) non si riprova sullo stesso modello, si passa subito al dopo; il retry
  resta solo per gli errori di rete veloci. Budget della fase regia `TETTO_REGIA_MS` 5 min (era 8). Ordine e modelli invariati
  (Denis 11/12: 3.8 Flash risponde 4 volte su 5, in 79–83 s).
- **Modelli a scaletta (28/12, `chiamaAScaletta`)**: se il primo Flash non risponde entro la soglia (55 s, poi l'85% delle ultime 30 regie + 10%, tra 40 e 70 s;
  numeri in `_registri/latenze-gemini.json`) si chiede anche al successivo senza chiudere il primo, e vince chi arriva prima (l'altro resta nel log come `superata`).
  Solo i Flash pieni: Pro e Lite no. Dall'8/10/2026 Google gira `gemini-3.7-flash` a 3.8 Flash: 3.7 è un secondo tentativo dello stesso modello, 3.6 è il primo diverso.
  Errori di rete e 5xx: due riprove a 2 e 4 s.
- **Rilettura della regia SPENTA di base (Denis 11/12)**: in 6 giri su 6 non ha mai tolto un difetto (4 timeout, 2 risposte con gli
  stessi difetti) e costava 60–185 s a video. Nessuna chiamata AI: riga `[ai]` con esito `spenta` e i difetti tenuti. La riaccende
  solo la variabile di repo `REGISTA_RILETTURA=1` (`riletturaAccesa`); accesa ha un solo tentativo e parte solo con almeno
  `RILETTURA_MIN_MS` (60 s) di budget, se no «saltata» con il motivo.
- **Niente attese AI silenziose**: ogni chiamata di regia, rilettura, lettura, didascalie e giudice finisce in `[ai] {json}` nel
  registro (modello, esito ok/timeout/errore/budget/saltata, `attesa_s`, motivo, `poi`) e nella riga `tempi:` tra «(AI: …)».
  La tappa render si divide in «(dentro: QA visivo, Remotion, motion graphic, mix finale)». Test: `scripts/gemini-failfast.test.mjs`.
- **Ultron mentre si aspettano i pezzi (22/12, `scripts/ultron-prima.mjs`)**: «unisci» sceglie i momenti e fa le scene 3D (`preparaUltron`) in un
  processo a parte durante «attesa pezzi»; sul video finito restano posto lontano dal viso, suoni e sovrapposizione. Le frasi vengono dalle
  parole del piano (niente Groq), lo sfondo della revisione dalle sorgenti (`quadroDaClip`). Se il processo cade o `richiestaUltron` sul piano
  finale non è uguale, si rifà tutto come prima. Solo coi pezzi: su una macchina sola il render usa già tutta la CPU. In tempi.json:
  `ultron in anticipo` (il lavoro), `motion graphic` (quello che resta), `ultron scrittura 3D` e `ultron render 3D`.
- **QA visivo** (solo un avviso): i 4 still con un solo Chromium (`renderStillsInsieme`, PNG identici; se non riesce torna ai 4
  `npx remotion still` e lo scrive). **I fotogrammi non escono dalla macchina (31/12)**: controlli deterministici, zero chiamate; un modello giudica solo con
  `QA_VISIVO_LOCALE` su un indirizzo privato (`indirizzoPrivato`), mai NVIDIA o Gemini. Test `qa-locale.test.mjs` e `qa-budget.test.mjs` in `scripts/stili/`. Ultron vuoto scrive «nessuna motion graphic».
- **Tempi dentro scarico e prepara (17/12)**: riga `⏱️ scarico e prepara, dentro: …` nel log (scarico con GB e MB/s, ffprobe, colore,
  voce wav, livelli audio, sync, trascrizione, allineamento, fogli provino, hero frame, cache-clip hit/miss, cache-analisi, riprove Groq,
  chiamate AI) e `prepara` in tempi.json (`scripts/tempi-prepara.mjs`, test `tempi-prepara.test.mjs`). Solo nomi fissi e numeri.
  Immagine dei giri: MediaPipe e il modello `selfie_multiclass` dentro (`REGISTA_SELFIE_MODELLO`); senza immagine il giro li installa come prima.
- **Costi del giro (28/12, `scripts/telemetria.mjs`, test `telemetria.test.mjs`)**: `telemetria-giro.json` (in work/ e in `_regista` su Drive, anche se il giro
  fallisce) con token, secondi, modello che ha risposto, ripieghi, tempi e costo stimato in USD (`costo.totaleUsd`, `costo.perFase`). Listini datati in `PREZZI_TOKEN`
  e `PREZZI_SECONDO` (il raddoppio dei Flash dal 1/1/2027 entra da solo); un modello senza prezzo finisce in `costo.senzaPrezzo`, mai un numero inventato. Fuori dal
  totale: chiave gratuita, Claude in abbonamento, chiamate annullate (`forseInPiuUsd`). Una chiamata nuova a pagamento passa da `registra`. «monta» passa le sue a
  «unisci» (`telemetria.json` nei segnali). Il riepilogo di GitHub è pubblico: solo esito, fasi, modelli e numeri, mai nome o testo del video.
- **Workflow**: `scripts/workflow-bash.test.mjs` passa `bash -n` su ogni `run:` (una virgoletta non chiusa aveva fermato «Dipendenze» in 0 s).
- **regista.yml**: l'elenco per il bot (05 · Archivio + stile.txt, ~2 min) gira in sottofondo quando c'è un montaggio; lo step
  «Elenco per il bot (in sottofondo)» dopo «Monta» aspetta la fine vera del processo (`tail --pid`, mai troncato), nel log solo
  numeri (uscita, righe di errore) e il registro intero su Drive (`12 · Risorse/_registri/elenco-bot-<giro>.txt`). `npm ci` insieme a strumenti e apt;
  «Conserva piano e note» con un solo rclone.
- **Check `bot`** (`scripts/bot-check.sh`): tipi + test di telegram/ su una copia pulita senza node_modules; gira sulle PR e su
  main per `telegram/**`, `scripts/**`, `stili/**`, `src/piano.ts`, `editoriale/tema.ts`, `zone.json`, `package.json`; la
  pubblicazione su Cloudflare solo fuori dalle PR e solo se cambia un file del Worker. `npm run app:check` usa lo stesso script.
  Guardia sul grafo degli import: `scripts/bot-ci.test.mjs` (se il bot importa un file fuori da quei percorsi, fallisce).

## Scene e motion
- Scene fatte a mano: `motion/scene/*.js` (vedi `scripts/scene-mano.mjs`), motore in `motion/bdm/`.
- **Tutte le motion graphic in 3D con three.js (Denis 6/12, «three.js tutta la vita»)**: per ogni stile con «Motion graphic: sì».
  Nel verticale e nell'orizzontale Ultron manda titoli, numeri e idee a Black Den Motion (`momentiInSpazi`); i modelli 2D di `motion/` restano solo
  come riserva se una scena 3D non riesce. `giudica` (scripts/bdm.mjs) rifiuta le scene senza `M3`. Telefono: `M3.telefono`.
  Orizzontale 16:9 (6/12): riquadro 900×900 accanto alla testa, tra la parola grande e i sottotitoli (`postoOrizzontale`).
- **Motion graphic in tutti gli stili, quando servono (Denis 7/12)**: senza «Motion graphic: sì» Ultron gira «quando serve»: niente titoli
  (li fa lo stile), da 0 a 3 momenti solo su numeri/dati o un'idea, mai mentre è a schermo una grafica dello stile (`occupati`).
  «Motion graphic: no» nello stile o nel brief lo spegne.
- **SFX delle grafiche 3D (7/12)**: Gemini scrive `sfx_prompt` (inglese) per numeri e idee; i titoli restano muti (Style Guide 5.5).
  `scripts/sfx-cloud.mjs` lo genera con ElevenLabs Sound Effects (1,5–2,5 s, cache `.cache/sfx/<hash>.mp3`, in Actions «Cache SFX») e
  prende il posto del suono della scena; senza chiave o con l'API giù resta il suono della scena o niente, mai un errore.
  Variabile: **`ELEVENLABS_API_KEY`** (GitHub Secret, la mette Denis). Ultron gira prima del mix finale e scrive gli SFX in una
  traccia a parte: `scripts/mix-finale.mjs` li abbassa sotto la voce con la musica (sidechain, 6–8 dB a −14 LUFS di voce), poi
  `loudnorm` lineare a −14 LUFS (misura con ebur128, solo se fuori di oltre 1 LU) e il limiter a −1 dBTP.
- **Ottica 3D (7/12)**: ACES a esposizione 1,25 (misurata: 0% di pixel bruciati, anche su schede bianche). Ingresso unico
  `M3.pushIn` (arriva da 500 px più lontano con la curva dei titoli, riflesso di luce a metà, poi 100→103%); niente rotazioni 3D
  gratuite (Style Guide 4.4, regola nella `GUIDA` di bdm.mjs). Micro-bloom nelle fasce (forza 0,2, soglia 0,85): si accende solo sul
  riflesso; l'alfa si salva prima del bloom e si rimette dopo, se no lo sfondo trasparente diventa un velo nero sulla faccia.
- **Otturatore a 180° (7/12)**: ogni scena BDM si fotografa a 4 sotto-fotogrammi per fotogramma (metà del tempo del fotogramma) e
  ffmpeg li media (`filtroMotionBlur`, con premoltiplicazione: niente aloni scuri). Render 3D ~4 volte più lento; `BDM_MBLUR=1` lo spegne.
- **J-cut e L-cut (7/12)**: `scripts/jl-cut.mjs`. Sui tagli tra due clip parlate l'immagine resta secca (Style Guide 2.6) e si sposta
  solo l'audio, 0,3–0,5 s, solo dentro silenzi veri (parole della sorgente): prima J (entra prima l'audio dopo), se no L, se no niente.
  Micro-crossfade di 4 fotogrammi (`audioJL` in src/comune.tsx). Mai su B-roll, clip mute, al rallentatore o con audio a parte.
- Skill: `.claude/skills/blackden-motion` (regia ed esempi), `remotion-regole`, `anti-slop-writing` (testi).

## Editoriale: carosello «Parte 2 / dossier prove» di un Reel (7/12, rifatto 10/12 su blackden-v1)
- Modulo a parte in `editoriale/`: `tema.ts` (colori, font, layout `copertina`/`dato`/`ritaglio`/`verdetto`, limiti),
  `stile.css`, `render.mjs` (Playwright → PNG 1080x1350 + `jpg/`), `genera.mjs`, `pubblica-ig.mjs`, test in `editoriale.test.mjs`.
- **Si parte solo da un testo di Denis (29/12: «togliamo la cosa del link», «in base ad un testo che invierò io»; `leggiTesto`, test `recupero.test.mjs`)**: input `testo`, o `tema` se il
  bot lo mette lì; da 600 a 20.000 caratteri, prima riga = tema. È l'unica fonte e la verifica dei fatti si fa lì. Link tolti e mai aperti; niente ricerca di notizie (GDELT dai giri di GitHub non ha
  mai risposto), niente piano su Drive, niente coda dei link. Ultima riga «Fonte: Testata, data» = la fonte citata; senza, non se ne cita nessuna. Mai a orario: esce solo col tasto.
  Testo assente, corto o solo un link: avviso e giro verde, prima di Drive e Gemini, zero spesa. `editoriale-accoda.yml` resta solo per rispondere al bot Squadra che i link non si usano più.
- Uscita: `03 · Da pubblicare/Editoriale - AAAA-MM-GG - <Slug>/` con `01..0N.png`, `jpg/`, `caption.txt`, `stato.json`.
- Foto: prima quelle di Denis in `00 · Preparazione/Editoriale foto/<tema>` (solo jpg/png/webp, in ordine di nome:
  la prima va in copertina, niente riga di credito), poi Wikipedia/Commons. La voce Wikipedia è quella che sta tutta
  dentro il tema (`vocePerTema`): «storia di Resident Evil» prende la serie, non l'ultimo capitolo. Niente trame/spoiler.
- Foto stock (per le pagine su un'idea o un settore, mai al posto di una persona o un prodotto preciso): Pixabay se c'è il
  secret `PIXABAY_API_KEY`, altrimenti Pexels (`PEXELS_API_KEY`); senza chiavi niente stock. La chiave Pixabay sta
  nell'indirizzo: non loggare mai gli indirizzi.
- Animazioni (`anima.mjs`, three.js da `motion/bdm/vendor/`): copertina e pagine `dato` diventano `video/NN.mp4`
  (6 s, 1080x1350, H.264); `jpg/NN.jpg` resta per ogni pagina (preso dall'ultimo fotogramma). Se un video fallisce o
  Instagram lo rifiuta, quella pagina va come foto. `PROVA=true`: cartella `Prova editoriale - …`, niente anteprima.
  Dopo la pubblicazione la cartella va in `05 · Archivio/_Editoriale/`.
- Pagine (10/12): 5–6 da 1080×1350. 1 `copertina` (occhiello ≤48, tesi ≤70 con una parola in oro, UN numero gigante),
  2–4 `dato`/`ritaglio` (una prova nuova per pagina, ≤40 parole, 1–3 grassetti; nel `dato` il titolo non ripete la cifra,
  `senzaNumero`), 5 il dato da salvare, ultima `verdetto` (conclusione pratica da salvare: titolo = la scelta, `testo` = cosa fare con nome/comando/cifra,
  UNA domanda X o Y che nomina le due opzioni vere). Caption ≤600 caratteri: la tesi detta da creator (dal 14/12 niente «Ieri il reel,
  oggi le prove»), numero chiave, la stessa domanda, `Fonte: …`, 5 hashtag specifici. Campo `reel_collegato` obbligatorio.
- **Meno «AI slop» (14/12, caroselli rivisti su Drive):** titoli ≤12 parole e mai un nome astratto in apertura («La continuità…», «Il paradosso di…»:
  `titoliAstratti`); repo, comandi e codice della fonte restano esatti nelle slide (`datiPratici`/`datiPraticiPersi`, passati anche nel prompt);
  `data` solo se precisa (l'anno corrente da solo e la stessa data ripetuta vengono tolti: `togliDateRiempitive`); lo stesso file foto mai su due pagine
  (chiave = fonte + nome, non l'URL: Pixabay lo cambia a ogni ricerca; rete di sicurezza `togliFotoRipetute`); soglie foto interne 6/5 e la quota
  minima non le allenta più; una foto stock non entra se il controllo visivo non c'è stato; pagine con repo/comandi o `haFoto: false`
  (`senzaFotoUtile`, mai la copertina) restano senza foto, pulite. Test: `editoriale/slop.test.mjs`.
- Più foto (26/12, Denis: «troppo poche immagini»): `cerca` va su tutte le slide se pagina o articolo nominano un'azienda, una persona, un prodotto o un luogo veri; anche le pagine
  `testo` si cercano online e con una foto valida diventano `scena`; nelle pagine interne la sede o l'insegna dell'azienda di cui si parla vale come soggetto. Soglie invariate, copertina com'era.
  Ultima strada, dalle foto stock: la scena la sceglie una richiesta a parte a testi finiti (`PROMPT_SITUAZIONI`), da una parola scritta nella pagina o nell'articolo; al massimo `ARCHIVIO_MAX` = 2 a carosello, mai in copertina, soglia 7/6; robot, codice, tastiere, server e riunioni restano vietati.
- **Dopo il primo carosello vero (28/12, test `editoriale/prova-vera.test.mjs`)**: «fermare la Cina» se la fonte dice «fermare il traffico verso la Cina» blocca il deck (`bersaglioCambiato`); in ultima
  pagina le scritte di una foto orizzontale non la bocciano, perché finisce sopra il testo (`fotoSopraTesto`); in `dato` e `chiusura` una foto che sopra il testo lascia solo una fascia sfocata si toglie (`dettaglioVisibile`).
- **Galleria di Denis, catalogo e telemetria (28/12)**: la galleria (`Foto stock`, piena dal 26/12) si sceglie dal nome del file e, quando c'è, dalla scheda di `catalogo-media.json`
  (`editoriale/media.mjs`; senza schede si va avanti coi nomi). Servono 2 punti: una parola del titolo o un nome proprio; mai il file di un marchio che la pagina non nomina. Una verticale va bene
  a tutta pagina (`dato`, `chiusura`); in `chiusura` una orizzontale resta intera in alto e sfuma nel fondo (`fotoAlta`). La sede di chi la pagina nomina passa con 7 invece di 8, una volta a carosello. Una foto uscita in un video (`_media-usi/`) riposa 30 giorni, e viceversa.
  **Chiave a pagamento solo di riserva (Denis 29/12, `giriGemini`)**: testi su 3.8 e 3.6 Flash gratis, poi a pagamento, Lite per ultimo; controllo delle foto da Flash-Lite gratis; con la ricerca Google
  prima la chiave a pagamento (gratis non cerca). Quota del giorno finita = subito il modello dopo. Vale anche per lo Shop, che tiene il suo elenco. Mai la chiave gratuita di NVIDIA: le condizioni vietano la produzione.
  Modelli fissi con `EDITORIALE_MODELLI`; righe `[ai]`, `tempi:` e costi in `editoriale/telemetria.mjs`, riassunto in `stato.json`. Prova visiva senza AI né Drive: `editoriale/prova-visiva.mjs`.
- **Meno giri persi (28/12; prima 8 su 21, test `editoriale/recupero.test.mjs`)**: se l'unico errore è il testo oltre 40 parole si accorcia solo quella pagina e si ricontrolla (`accorciaLunghe`);
  se l'ultimo tentativo si ferma su una slide sola si riscrive quella e il revisore la rilegge, una volta (`correggiSlide`).
  I controlli restano gli stessi: niente esce senza passarli.
- **I testi pagati non si buttano (29/12, Denis: «non deve dare errore perché perdiamo soldi»; test `editoriale/ripiego.test.mjs`)**: finiti i tentativi esce la bozza migliore (`migliorBozza`), non un errore.
  Le frasi contestate sui fatti si tolgono (`togliFrasi`: mai riscritte, mai titoli). Restano solo rilievi di gusto (`DI_GUSTO`): carosello coi tasti, senza orario, e l'elenco delle cose da guardare. Resta
  un fatto aperto: niente ricerca di foto, anteprima senza tasti, «non verificato» anche se un secondo parere lo promuove. La verifica dei fatti è la stessa di prima. Le frasi con una citazione che nella fonte non c'è
  si riprovano prima delle foto, non dopo. L'errore resta solo se nessuna bozza è arrivata al revisore.
- **Rubrica dei fatti (31/12, `editoriale/rubrica.mjs`, test accanto)**: ogni motivo di `verifica.mjs` pesa `blocco` o `imprecisione`. Blocco sempre: copertina e titoli, senso cambiato, prezzi, date, nomi, fonti,
  citazioni inventate, accuse, salute e soldi, rilievi del revisore mai chiusi, frasi mai controllate. Imprecisione: un numero arrotondato entro il 5% e più tondo della fonte, o una sfumatura che il revisore chiama «dettaglio» con la frase vera
  accanto. Fino a 2 il carosello è verificato ma esce solo col tasto di Denis, mai a orario; dalla terza è da rifare. Nel dubbio è un blocco.
- **Foto col verso sbagliato (31/12, `immagini.mjs`)**: fuori quelle messe di lato o capovolte (volto trovato solo girando la foto) e quelle senza volti di cui nel ritaglio resta meno del 35% dei dettagli.
- Qualità dei testi e delle foto (12/12, dal caso MCU): `editoriale/qualita.mjs` (puro): il numero gigante in copertina c'è SOLO se è nel titolo
  (elenco numerato coerente) o ha un'`etichetta` legata al titolo, altrimenti `normalizzaScaletta` lo toglie (`numeroTolto`); niente fatti ripetuti fra
  slide di mezzo (≥ 2 entità in comune), niente date diverse (mese) per lo stesso fatto, e se la copertina promette una «guida/selezione/elenco» una
  slide di mezzo ha il campo `elenco` (3–4 voci, una riga, ≤ 56 caratteri; sostituisce il `testo`). `editoriale/filtro-foto.mjs`: via loghi, wordmark,
  banner/testate, locandine e immagini con testo (metadati, proporzioni > 2,4:1, licenza «textlogo») PRIMA che il modello scelga, poi controllo
  visivo Gemini sull'immagine scelta (se scartata resta la grafica); crediti: lo studio (Marvel Studios, Disney…) non è mai «Public domain».
  Pipeline foto (12/12, giro reale MCU, rifatta il 12/12 sera): per ogni pagina PRIMA i candidati della slide (TMDB per cinema/TV, ricerca della slide su Commons,
  stock, voce di Wikipedia; le foto di Denis in `Editoriale foto` vanno in pagina senza controlli), POI quelli dell'articolo (spesso title card e header di testata).
  I candidati si valutano a gruppi di 6 in UNA richiesta a Gemini Vision (`valutaFoto`, `promptControlloFoto`): logo/banner/testo/collage/primo piano +
  `pertinenza` e `riconoscibile` (soglie `SOGLIE_FOTO`: copertina 7/7, pagine 5/4, quota 4/3); vince la migliore tra le valide (`punteggioDiScelta`: in copertina il primo
  piano isolato perde 6 punti, i collage orizzontali sono scartati). In COPERTINA Gemini vede il ritaglio 4:5 centrato (`ritaglio-copertina.mjs`, ffmpeg), non la foto intera.
  I verdetti di logo/banner/testo valgono per l'immagine e si ricordano per indirizzo: la stessa foto non si ricontrolla su un'altra slide. Se nessuno passa,
  RICERCA MIRATA (`queryMirate`; TMDB con `queryOpere`) e poi la QUOTA MINIMA (copertina + almeno 3 pagine interne non «elenco»). Budget di richieste per fase
  (`BUDGET_CHIAMATE` 12/12/8, al massimo 2 per slide e fase): la quota non resta mai a secco. TMDB (`tmdb.mjs`) parte solo con il secret `TMDB_API_KEY` (chiave v3 o token
  v4 «eyJ…») e solo se il tema è cinema/TV (`eTemaCinema`): backdrop senza testo, ≥ 1280 px, credito «opera · TMDB». In `stato.json`: `foto` (scelte e scartate con
  motivo e punteggio), `ricerche` (le query usate, per slide e fase) e `fotoRiepilogo`; nel log solo i conteggi. Una virgola o un punto subito
  dopo un evidenziato in oro non ha spazio in mezzo (classe `pt`).
  Ultima pagina: la banda foto finisce a y 592 e il contenuto parte a 648 (margine rigido), sotto c'è lo slot di chiusura («Salva per dopo» /
  «Rispondi nei commenti»). Fixture del caso: `editoriale/caso-mcu.fixture.mjs`, test in `qualita.test.mjs`.
- **Copertina senza foto (29/12, Denis: «asettica»)**: un soggetto solo (marchio, se no oggetto) grande nella metà alta (`postoCopertina` in `oggetti.mjs`, la stessa misura per pagina ferma e scena 3D), sempre sul
  rilievo e inciso dalle sue curve; le scritte larghe restano lisce (`inciso`). Senza soggetto il rilievo ha linee più forti. La quota (1 su 4) resta com'era.
- Workflow: `editoriale-genera.yml` solo a mano o dal bot Squadra (niente giro automatico delle 09:00) e
  `editoriale-pubblica.yml` (alle 13:30 di Roma lo avvia il bot della Squadra con `azione: orario`; il cron è la riserva e vale dalle 13 in poi, perché
  GitHub lo avvia anche 5 ore dopo; se quello di oggi è già in archivio non ne esce un altro; anche 17:30 o 20:30 se scelto). Stesso gruppo di concorrenza `editoriale`.
- Pubblicazione automatica APPROVATA DA DENIS solo per l'Editoriale: il giro delle 13:30 pubblica solo se `stato` è
  `pronto` E l'anteprima è arrivata su Telegram. «⏭ Salta» nel bot la ferma; «📤 Pubblica ora» pubblica subito.
- Anteprima, avvisi e tasti «Pubblica ora»/«Salta» (7/12 sera): nel bot della Squadra (Den, `bot/src/editoriale.js`),
  rotte `/editoriale-anteprima` e `/editoriale-avviso` col tesserino OIDC (`editoriale/squadra.mjs`, permesso
  `id-token: write`). Se la Squadra non risponde si torna al bot Regista su `/editoriale` (resta come riserva). I link Drive delle foto sono pubblici solo
  durante la pubblicazione. Nel log solo numeri (repo pubblico).
- Fonti (7/12, contro i dati vecchi: «Claude 2» nel 2026): il prompt ha sempre `Data odierna: AAAA-MM-GG` e la regola
  di non presentare come attuali modelli, versioni, prezzi o cariche superati.
- Gli input dei workflow (testo, tema, url) si leggono dall'evento (`GITHUB_EVENT_PATH`), mai da `env:`: le env si
  vedono nell'intestazione del log pubblico.
- **Area sicura (14/12, giro 49312248039):** la guardia di `render.mjs` ferma la pagina che esce dall'area sicura e nel messaggio
  nomina l'elemento e di quanto sborda (`testo fuori area sicura in .elenco li n.3 (destra +12px)`). Le voci dell'`elenco`
  si rimpiccioliscono guardando anche lo span (prima il `<li>` non vedeva il testo tagliato e il fit non partiva mai); la
  voce è al massimo 48 caratteri. Se una pagina sfora: tentativo 1 = soglie minime un filo più basse (titolo 40 px, voci 20 px),
  tentativo 2 = `compattaSlide` (Gemini, `genera.mjs`) accorcia solo il testo di QUELLA slide tenendo cifre, grassetti, parola
  in oro e numero di voci (`compattaValida`); poi si rimisura. Dopo il secondo il carosello si ferma come prima. La slide
  compattata porta `compatta: 1`, così l'animazione la rimisura con le stesse soglie.

## Editoriale Shop: carosello TikTok Shop da screenshot (8/12)
- `editoriale/shop.mjs` (+ `estrai-frame-shop.mjs`, test in `shop.test.mjs`), workflow `editoriale-shop.yml`
  (solo `workflow_dispatch`, input `chiave` letto dall'evento, concorrenza `editoriale-shop`, `id-token: write`).
- Si parte SOLO dal tasto «🛍 Genera Editoriale Shop» del bot Squadra (Den, `bot/src/shop.js`): `/shop` con foto o album
  (didascalia `/shop <link Drive> [nota]`) oppure `/shop` e poi screenshot, link e note. Sessione `shop:<chat>`, 15 minuti.
- Guardia pre-export (11/12, come l'Editoriale): i titoli si rimpiccioliscono a passi finché nessuna parola va a capo a metà (`FUNZIONI_GUARDIA` di `render.mjs`, stesse funzioni); poi parole spezzate, testo più largo del blocco e testo fuori dalle zone TikTok **bloccano** la pagina («pagina N da non esportare: …», solo classi e numeri, mai testi). Foto di scena scure o piatte: recupero leggero a tetto (`preparaImmagini` di `foto.mjs`, `uniforma: false`); mai bianco e nero o seppia sui prodotti.
- Il giro chiede al bot (tesserino OIDC) `/editoriale-shop-dati` e `/editoriale-shop-foto`; Gemini Vision legge gli
  screenshot → scheda JSON (nome esatto, prezzo, prezzo barrato, sconto, stelle, recensioni, specifiche, almeno un contro
  concreto; tono oggettivo; 3 tentativi con gli errori nel prompt).
- Frame dal video della cartella Drive (`estrai-frame-shop.mjs`, anche `B-roll/`): ogni clip è **parlato** (≥ 20 s con
  voce ≥ 40%, silencedetect) o **B-roll** (in `B-roll/`, corta o senza audio); 1 frame al secondo, via neri, transizioni e
  mossi/sfocati (varianza del Laplaciano: minimo 20 e 0,45 × la mediana del video) prima di Gemini. Gemini scarta **sempre**
  i frame con sottotitoli/scritte/grafiche (`con_testo`); copertina solo dal parlato (pausa, volto + prodotto in mano
  separati), dettagli dal B-roll (≥ 60% del prodotto, a fuoco). Se Gemini non risponde: niente frame. Solo HDR→SDR
  (`filtroTecnico`), niente color correction.
- `foto_prodotto`: la foto principale ritagliata dagli screenshot (box di Gemini, senza scritte dell'app); copertina se
  manca il parlato, dettaglio se manca il B-roll (mostrata intera su bianco). Cornici di «Come funziona» e «Per chi è»
  sempre verticali 4:5 (`object-fit: cover`, centro). Nome mostrato = `nome_pulito` (`pulisciNome`, max 48 caratteri, mai
  il titolo SEO); unità imperiali → metriche (`metrico`); verdetto con 3 badge (`dati_chiave` + stelle) sopra l'occhiello.
- Uscita: 4-5 PNG 1080x1920 (mai MP4), occhiello `EDITORIALE SHOP · itsblackden` (marchio sempre `itsblackden`), ultima
  pagina con CTA TikTok Shop. Zone più strette del verticale (`ZONA_SHOP`: x 60–960, y 240–1470, sotto y 970 non oltre
  x 920); il render si ferma se qualcosa esce o il testo trabocca.
- Drive: `03 · Da pubblicare/Editoriale Shop - AAAA-MM-GG - <Slug>/` con `01..0N.png` e `caption.txt`; se esiste già
  si aggiunge ` (2)`, ` (3)`… (mai sovrascrivere). Su Telegram arrivano i PNG come documenti (niente compressione) e
  `caption.txt`, rotta `/editoriale-shop-anteprima`; errori su `/editoriale-shop-avviso`.
- NIENTE pubblicazione automatica: l'eccezione dell'Editoriale non vale qui, pubblica Denis a mano.

## Sistema modulare Stili (`stili/`, Fase 1 + Fase 2 + Fase 3)
- Modulo isolato dal Regista legacy: definisce stili 100% parametrici in JSON validati da Zod, senza toccare `blackden-v1`
  né le composizioni esistenti.
- **`stili/fonts.ts`**: catalogo chiuso di 30 Google Fonts reali (5 categorie: `condensed`, `sans`, `serif`, `mono`, `display`),
  tipo `FontId`, pesi supportati e helper `loadRemotionFonts()` con `delayRender()` / `continueRender()` e verifica
  `document.fonts` (niente fallback silenzioso su Arial).
- **`stili/schema.ts`**: `StylePackSchema` (`StylePack`) con blocchi `meta` (`mode: "clone" | "produzione"`), `canvas`,
  `hookTitle`, `subtitles` (`displayMode: "single-word" | "highlight-line" | "progressive-build" | "active-pill"`), `cards`,
  `motion`, `sfxProfile`; font misti sulle parole enfatizzate (`accentFontId`, `accentFontWeight`, `accentItalic`), ombre
  multilivello/glow e helper `adattaAZoneProduzione(style)` per convertire uno stile `"clone"` dentro i vincoli `zone.json`.
- **`stili/loader.ts`**: `caricaStile(id)` e `elencaStili()` (esclude automaticamente le fixture con `meta.fixture: true`).
  Stili inclusi: `stili/blackden-v1/style.json` (allineato a `editoriale/tema.ts` e `zone.json`) e fixture di verifica
  `stili/test-alt/style.json`.
- **Motore parametrico Remotion**: `<ParametricStyleRenderer />` (`src/stili/ParametricStyleRenderer.tsx`, `paintOrder: "stroke fill"`
  sempre attivo su `strokePx > 0`) registrato come `ParametricStylePreview` (1080×1920, 30 fps, 180 frame = 6 s) con fixture
  sintetica `src/stili/demoTimeline.ts` e supporto a testi/sfondo immagine reali (`--override=<file.json>`).
- **CLI di anteprima rapida**: `npm run stili:preview -- (--style=<id> | --style-file=<path>) --mode=stills|video --out=<dir> [--override=<file.json>]`
  (`scripts/stili-preview.mjs`): esporta 5 PNG chiave (frame `15`, `45`, `75`, `115`, `155`) via `npx remotion still` o MP4 H.264 da 6 s.
  Test in `stili/stili.test.mjs`.
- **Autopsia deterministica frame-by-frame @ 30 fps (Fase 2, zero AI)**:
  `npm run stili:autopsia -- --input=<clip.mp4_o_url> --out=<dir> [--anchor-frames=<json>]` (`scripts/clona-stile/`):
  - `scarica.mjs`: ingresso `.mp4` locale primario + URL via `yt-dlp` (cookie opzionali da `YTDLP_COOKIES_B64`, mai loggati;
    blocchi piattaforma restituiti come errore strutturato `ERR_URL_BLOCKED_USE_MP4`), normalizzazione `1080×1920 @ 30 fps` (max `30 s`).
  - `autopsia.mjs`: scansione densa a `30 fps` (max 900 frame), tagli `FFmpeg scdet` calibrati + audio ogni `33 ms` (`cutsFrame`,
    `cutsSec`, `sfxSyncedToCutsRatio`, `sfxSyncedToGraphicsRatio`, `raw/cut_pre.png` + `raw/cut_post.png`), entrate grafiche
    immuni a mani/volto/B-roll (stabilità spaziale ≥ 5 frame / ≥ 150 ms), fino a 14 stati visivi unici (`raw/state_01.png`..),
    3 micro-filmstrip da 6 frame (`filmstrip_hook.png`, `filmstrip_sub.png`, `filmstrip_card.png`: `0ms..+166ms`) e `#HEX`
    separati per regione (`colorsByRegion: { hook, subtitles, cards }`).
  - `griglia.mjs`: griglia righello `100 px` + limiti `zone.json` (`griglia/`), crop 2× (`crop/`), contact sheet JPEG anti-413
    `< 800 KB` (`componiContactSheet`) e confronto `ORIGINALE` | `CLONE` (`componiSideBySide` + `componiSideBySideJpeg`).
  - Workflow manuale `.github/workflows/clona-autopsia.yml` (`workflow_dispatch`, supporta `video_url` oppure `usa_fixture_test: true`
    + `anchor_frames` letti da `GITHUB_EVENT_PATH`, artifact 7 giorni). Test in `scripts/clona-stile/autopsia.test.mjs`.
- **Clonatore AI a loop chiuso (Fase 3)**:
  `npm run stili:clona -- --action=clona|rifinisci|personalizza ... [--save]` (`scripts/clona-stile/` + `scripts/lib/nvidia-nim.mjs`):
  - `scripts/lib/nvidia-nim.mjs`: client condiviso `fetch` verso NVIDIA NIM (`NVIDIA_API_KEY`, `.env.example`), modelli via env
    (`NVIDIA_MODEL_VISION`, `NVIDIA_MODEL_CODE`, `NVIDIA_MODEL_CODE_FALLBACK`), backoff esponenziale su HTTP `429`/`503` (max 3 retry)
    e fallback automatico `CODE` → `CODE_FALLBACK` → Gemini.
  - `analizza-gemini.mjs`: 1 sola chiamata Gemini sul video+audio normalizzato (`overrideTesti`, `anchorSec`, `motionAndFeel`, `unsupportedFeatures`).
  - `clona.mjs`: genera `backdrop.png` pulito anti-doppio-testo + `v0` (`mode: "clone"`) con sanitizzazione Zod, poi fino a 3 iterazioni
    chiuse (`render still` → side-by-side JPEG `< 800 KB` → Critico Vision → Patcher Code JSON Merge Patch parziale) con **best-of rollback**,
    early stop a `score >= 9.0` e video finale `preview_side_by_side.mp4` (`FFmpeg hstack`, `< 12 MB`, audio originale).
  - `modifica.mjs`: `rifinisciStile` (in `mode: "clone"`) e `personalizzaStile` (passa i token `blackden-v1` + applica automaticamente
    `adattaAZoneProduzione()` impostando `meta.mode = "produzione"` dentro `zone.json` + preview 6 s su `demoTimeline.ts`).
  - Workflow `.github/workflows/clona-stile.yml` (`workflow_dispatch`, input letti da `GITHUB_EVENT_PATH`, supporta `usa_fixture_test: true`,
    carica `style.json`, `report.json`, `sbs_best.jpg` e preview MP4 per 7 giorni). Test offline con mock HTTP in `scripts/clona-stile/clona.test.mjs`.
- **Telecomando Telegram 24/7 — Bot `ultron` (Fase 4A)**:
  - Cloudflare Worker `ultron` in `DenLeone/Den/ultron/` (`wrangler.toml`, `src/index.js`, test `ultron/test/ultron.test.mjs`, deploy via `Den/.github/workflows/ultron.yml`).
  - Flusso: invio diretto video MP4 `< 20 MB` (consigliato) o URL Reel/TikTok/Shorts con slug opzionale, comandi `/stili` e `/stato`, bottoni inline `🔁 Rifinisci`, `🎨 Personalizza`, `✅ Salva stile`, `🗑 Scarta` (`ForceReply` `#rifinisci:<slug>` / `#personalizza:<slug>` + stato DO `MEMORIA`).
  - Bozze stateless in `clona-stile.yml` su branch temporaneo `stile-draft/<slug>` (solo `style.json`, `override.json`, `report.json`, `backdrop.png`, `meta.json`; mai MP4 su Git). Ponte Telegram in `scripts/clona-stile/telegram-bridge.mjs` (test `telegram-bridge.test.mjs`). `salva` applica `adattaAZoneProduzione()` → committa `stili/<slug>/style.json` su `main` ed elimina `stile-draft/<slug>`.
  - **Secret richiesti su Cloudflare Worker `ultron`** (impostati da `Den/.github/workflows/ultron.yml`): `TELEGRAM_BOT_TOKEN` (da `ULTRON_TELEGRAM_TOKEN`), `TELEGRAM_ALLOWED_CHAT_ID` (fallback `ALLOWED_CHAT_ID`), `SETUP_TOKEN` (da `NOTIFY_TOKEN`), `GH_TOKEN_REGISTA` (da `SQUADRA_GH_TOKEN`, permessi `actions:write` + `contents:read` su `video-regista`).
  - **Secret richiesti su GitHub Actions (`DenLeone/video-regista`)**: `ULTRON_TELEGRAM_BOT_TOKEN` (stesso token BotFather di Ultron, mai passato nei parametri `workflow_dispatch`), `NVIDIA_API_KEY`, `GEMINI_API_KEY` (o `GEMINI_API_KEY_GRATIS`), `YTDLP_COOKIES_B64` (opzionale).
- **Ponte Produzione Reel & Ciclo Chiuso Completo (Fase 4B)**:
  `ultron (clona/rifinisci/personalizza/salva) → stili/<slug>/style.json → regista-telegram → regista.mjs → ParametricReel`:
  - `scripts/stili/adatta-regia.mjs`: `risolviRoutingStile` (dal 11/12) manda anche `blackden-v1` (e il brief vuoto) su `ParametricReel` prima degli alias legacy (serie, orari `Europe/Rome`, parole vietate e caption restano uguali) e instrada qualsiasi altro stile valido in `stili/<slug>/style.json` (rifiutando fixture e stili inesistenti) su `ParametricReel`, adattandolo automaticamente a `mode: "produzione"` (`zone.json`); `adattaRegiaAParametricReel` converte il `Piano` reale (clip, audio/musica, word timestamps, hook, card, punch-in, SFX) in props tipizzate.
  - `src/stili/ParametricReelComposition.tsx` (registrata come `ParametricReel` in `src/Root.tsx` e `src/stili/StiliPreviewRoot.tsx`): `1080×1920`, durata/fps dinamici, `loadRemotionFonts` con `delayRender`/`continueRender`, applica `motion` (`jumpCutZooms`, `punchInZoom`, `filmGrainOpacity`), `hookTitle`, `subtitles` (4 `displayMode` + font misti + `paintOrder: "stroke fill"`), `cards` e `sfxProfile` (`public/sfx/`, `gainDb`) al girato reale.
  - `scripts/stili/qa-visivo.mjs`: QA Visivo pre-render su 4 still (contact sheet JPEG `< 800 KB`, controlli locali, niente servizi esterni dal 31/12), integrato in `scripts/regista.mjs`.
  - **Tastiera dinamica in `regista-telegram`** (`telegram/src/index.ts`): legge `stili/` su `main` escludendo `meta.fixture === true`; `blackden-v1` resta sempre il primo tasto e predefinito. Se c'è solo `blackden-v1` non mostra passaggi extra; con altri stili salvati mostra `🎨 Stile (<attuale>)` lasciando intatti `🎬 Serie` e `🗂 Carosello domani`, e passa `style_id` a `.github/workflows/regista.yml`.
  - **CLI smoke test produzione**: `npm run stili:render-test -- --style=<slug> [--allow-fixture] [--mode=stills|video]` (`scripts/stili/render-test.mjs`, 8 s). Test in `scripts/stili/adatta-regia.test.mjs` e `telegram/test/stili-dinamici.test.ts`.




## Libreria B-roll di Denis su Drive (12/12)
- `12 · Risorse/Assets/Sfondi e B-roll/9-16/` (solo video 9:16) e `16-9/` (16:9, 4:3 e 9:16: nel 9:16 si ritaglia al centro). Solo video nelle due cartelle; file fuori da esse (Video B-roll, Foto stock): come prima, solo nel 9:16.
- Prefissi del nome: `hook_` (aggancio), `stacco_` (cambio scena), `tech_` (dato tecnico), `shop_` (solo se il brief parla di Shop). Il nome è quello che l'AI scrive in `"stock"` (mai nei log: repo pubblico).
- Vale per ogni motore (blackden, Kal Orizzontale…), si SOMMA ai file di Denis (`scripts/libreria-broll.mjs`; Pixabay/Pexels restano solo per gli stili su misura con «B-roll stock: sì» e senza file suoi).
- Rotazione: `00 · Preparazione/_stock-usati.json` (`{percorso: {n, ultimo}}`), aggiornato una volta a montaggio vero (non prove, varianti, rirender); all'AI al massimo 8 nomi per prefisso e 30 in tutto, i meno usati prima. `REGISTA_LIBRERIA_STOCK=0` la spegne.
- Un verticale in `16-9/` (o nel 16:9/4:3 una clip non orizzontale) si salta, con riga nel log senza nome.

## Catalogo media unificato (Denis 28/12, piano in 7 passi)
- Un solo elenco di immagini e video della libreria, `00 · Preparazione/catalogo-media.json` su Drive, **mai nel repo pubblico**. I montaggi lo leggono solo con gli
  interruttori qui sotto; spenti, la regia sceglie come nella sezione qui sopra. Schema e controlli: `scripts/catalogo-media.mjs` (Zod, `schemaVersion: 1`; test `catalogo-media.test.mjs`).
- Chiave = MD5 del file; `percorso` relativo ad `Assets`, sempre con `/` (così lo legge anche Ultra su Windows), nome identico a Drive. `oggetti` = quello che si vede, `metafore` = il
  simbolo: mai la stessa parola in tutti e due. `manuale` = correzioni di Denis, vincono e nessuno script le riscrive. Campo assente = «non lo so ancora».
- Uso: un file per montaggio in `00 · Preparazione/_media-usi/` (`percorsoUso`), non un registro unico: due montaggi insieme non si cancellano i dati.
- **Indicizzatore (Passo 3)**: `scripts/indicizza-media.mjs`, workflow `indicizza-media.yml` solo a mano, test `indicizza-media.test.mjs`. Lavora solo sugli MD5 che il catalogo non conosce, a gruppi di 8
  (foto a 1.024 px, video in un foglio di 4–6 fotogrammi), salva ogni 5 richieste e riparte da lì. Di base è una **prova** (`DRY_RUN`, niente AI e niente scritto); da vero ha due tetti, `MAX_FILE` (40, mai oltre 500) e
  `MAX_SPESA_USD` (1). `gemini-3.5-flash-lite` con la chiave a pagamento; in locale `MOTORE=ollama` (gemma4), stesso prompt e stessa forma. Prima di salvare rilegge il catalogo: una correzione fatta intanto resta.
  A fine giro 30 schede con l'immagine accanto in `00 · Preparazione/_catalogo-campione.html`; il catalogo com'era sta in `_catalogo-media-prima.json`. Se cambia il prompt cambia `PROMPT_ID` (e «completa» rifà le vecchie).
- **Clip nei discorsi (Passo 4)**: `scripts/clip-discorso.mjs` dopo la regia, al massimo 60 s, test `clip-discorso.test.mjs`. Spente di base: le accende la variabile di repo `REGISTA_CLIP_DISCORSO=1`. Il codice cerca le frasi che nominano
  una cosa che una clip fa vedere (`oggetti`), l'AI dice solo «giusta» o «no»; senza risposta resta il viso. La clip entra 5 fotogrammi prima della parola, 1,2–4,3 s (`finestraStock` in regia.mjs), poi si torna al viso; mai sul gancio, sull'ultima
  frase o vicino a una scheda, 3 s tra due clip, velo sotto i sottotitoli (`clip.stock`). «Solo faccia» o «senza B-roll» le spengono. Accese, la regia del discorso non riceve più i nomi della libreria e Kal Orizzontale prende le clip 16:9.
- **Foto della libreria sopra il parlato (Passo 5)**: `scripts/galleria-discorso.mjs`, test `galleria-discorso.test.mjs`, spente di base: `REGISTA_GALLERIA=1`. Il codice prepara 4–6 candidate per frase (oggetti, argomenti, ritaglio 9:16, formato,
  uso recente; una parola comune a mezzo catalogo pesa quasi zero), l'AI risponde una lettera o «nessuna». Il catalogo intero non va mai in un prompt: tetto di 5.000 token anche con 2.000 file. **Confine**: su una frase di prodotto
  (nome nel brief o nella cartella, prezzo, «guardate qui», cosa mostrata da un'immagine della cartella) mai una foto di galleria. Con la galleria accesa la regia non riceve più i nomi delle foto. Due file con lo stesso nome: nessuno dei due.
- **Registro d'uso**: `scripts/usi-media.mjs`, scritto a montaggio vero se clip o galleria sono accese, un file per montaggio (`idGiro`). Una foto riposa `MEDIA_RIPOSO_GIORNI` (30); rimontare lo stesso video non conta. `_stock-usati.json` resta per le clip.
- **Mix creativo (Passo 6)**: `scripts/mix-creativo.mjs`, test `mix-creativo.test.mjs`, spento di base: `REGISTA_MIX=1` (mette ordine tra clip e galleria, che vanno accese a parte). Decide solo il codice, sui tempi veri di un montaggio di
  prova: 1 prova o prodotto → 2 logo → 3 clip → 4 galleria → 5 viso. I livelli 1 e 2 non si toccano mai. Una cosa alla volta, 3 s tra una e l'altra, mai due foto di seguito salvo un elenco detto a voce; gancio, verdetto (`frasiProtette`) e battuta
  finale restano sul viso. Foto simboliche solo con `METAFORE_ATTIVE=true` e il mix acceso: una a video, solo dove nessuna foto è letterale, mai su prezzi, fatti, nomi o prodotti (`diFatti`).
- Import delle descrizioni B-roll del 23/12 (`_broll-catalogo.json`, che resta com'è): `scripts/importa-broll.mjs`, workflow `catalogo-media.yml` solo a mano (prova di base,
  «salva» per scrivere). Riconosce il file dall'ID di Drive e dal peso, non tocca le schede che ci sono già, si ferma se il catalogo su Drive non è valido o non si legge.

## Sorter del girato (29/12, `scripts/riordino-lotti.mjs`, test accanto)
- Estende `riordino.mjs` coi modi `anteprima`, `sposta`, `salta`, `rimetti` (tasto «🗂 Ordina girato», `telegram/src/sorter.ts`). `vai/prova/continua/annulla/ferma` restano dell'Ispettore di Den.
- **Struttura approvata da Denis** (`riordino-struttura.mjs`, puro): `05 · Archivio/<Marca Modello>/` col parlato, `B-roll/{Dettagli, In uso, Unboxing, Schermate, Altro}`, `_B-roll generico/<soggetto>`,
  `_Da controllare/<cartella d'origine>` per gli incerti; i discorsi senza prodotto restano dove sono.
- **Mai**: cancellare, sovrascrivere, rinominare, togliere cartelle vuote. Doppioni (stesso MD5) solo segnalati; omonimo diverso → sottocartella col nome della cartella d'origine. File in uso (01 e schede in 00) o arrivati da meno di 3 ore: fermi.
- Il piano, con gli ID di Drive, si salva prima di spostare: `rimetti` funziona anche dopo un giro interrotto. Dopo ogni spostamento si ricontrolla che ogni ID sia al suo posto.
- Motore in `riordino-guarda.mjs` (`RIORDINO_MOTORE`): `nvidia` solo prove (30 file, una cartella, niente nomi, niente immagini con volti, nessun ripiego su Gemini), `ollama` sul PC, `gemini-gratis`, `gemini` solo con l'ok. L'audio non va a nessuna AI.
- Il B-roll ordinato entra in `catalogo-media.json` con `base: "drive"` (percorso da «Il mio Drive»); senza `base` resta relativo ad Assets. I montaggi scelgono ancora solo dalla libreria.
- `scaricaBrollProdotto` legge anche le sottocartelle di `B-roll/` (non quelle «_…»).
- **🌙 In background (Denis 29/12: «sono già divisi per cartelle i prodotti»; `scripts/riordino-fondo.mjs`)**: su tutto 05, guarda e NON sposta. Il prodotto è la cartella. Modi `fondo-prova` (40 file da tutte le
  cartelle, pagina da controllare, catalogo intatto), `fondo-si`, `fondo-no`, `fondo` (un passaggio, dal cron del bot al minuto 11: ogni 3 ore, ogni ora in prova; `giroFondo` in giri.ts). Spento di base, si accende solo dal bot.
  Il cloud scrive coda e catalogo; il PC (`pc/sorter-fondo.mjs`, solo Ollama) lascia un file per clip in `_riordino/fondo/<PROMPT_ID>/`, quando il PC è fermo da 5 minuti e la scheda video è libera. Mai due che scrivono lo stesso file.
  Nel catalogo entra anche il parlato: `girato: { ruolo, scena }`. I montaggi non scelgono ancora da lì.
- Fuori posto = la clip mostra un prodotto che ha già un'ALTRA cartella (mai file di `B-roll/` né parlato montato): si apre con l'anteprima di sempre (`fuori: si`) e si sposta solo dopo ✅.

## Pubblicatore: mai due volte lo stesso post (28/12, test `scripts/pubblicatore.test.mjs`)
- Reel, YouTube e TikTok (`scripts/pubblica.mjs`): `02 · Fatti/<video>/_squadra/registro-pubblicazione.json` ricorda per piattaforma il file (ID di Drive), il contenitore o il caricamento già
  avviato e l'esito. Lo stesso file non esce due volte. Per ripubblicarlo apposta: via la voce di quella piattaforma dal registro. Registro illeggibile = ci si ferma prima di pubblicare.
- Instagram (`scripts/ig-pubblica.mjs`, comune col carosello): il contenitore si segna PRIMA di `media_publish`; dopo un errore si chiede il suo stato e si riprova solo con lo STESSO contenitore.
  Carosello: `in_corso` in `stato.json`. Quando il post è fuori, un guasto di Drive o del bot è un avviso, mai «non pubblicato».
- **TikTok pubblicato davvero (29/12, `scripts/tiktok-buffer.mjs`)**: con Buffer (piano gratuito, app già approvata da TikTok); la nostra app da sola fa solo bozze, e TikTok non approva app per un solo account.
  La accende il secret `BUFFER_API_KEY` sul Worker; senza, bozze come prima. Il tipo di video lo sceglie Denis col tasto verde, mai il codice: `ttModo` `diretto` | `prodotto` (nessuna
  etichetta da qui, Denis 29/12: il bot ricorda solo di collegare subito il prodotto); assente = bozza. Il prodotto di TikTok Shop si collega a mano nell'app entro 30 giorni (Toolkit → Collega prodotti). L'id del file caricato va nel registro PRIMA di pubblicare: serve a ritrovare il post.
- I giri in attesa non si annullano fra loro (`queue: max`) e lo step finisce prima del job, così l'avviso parte sempre. Le prove usano servizi finti: mai un giro vero per provare.

## 🗓 Coda di pubblicazione (30/12, `telegram/src/coda.ts`, test `telegram/test/coda.test.ts`)
- La coda sta nella memoria del bot (chiave `coda`), non in Buffer: il cron di ogni minuto (`controllaCoda`) avvia `pubblica.yml` all'ora scelta. Orari `coda:orari`, di base lun–ven 18:30, sempre ora di Roma.
- Niente entra senza il tasto verde di Denis; la strategia del Reel (prova o normale) è quella del momento dell'approvazione. La voce si segna `partito` PRIMA di avviare, dentro l'oggetto durevole (`prendiCoda`): due giri del cron non la prendono due volte.
- Video con prodotto: all'ora escono Instagram e YouTube, TikTok resta `aspetta` finché Denis tocca (deve collegare subito il prodotto nell'app). Mai TikTok con prodotto da solo.
- GitHub giù: si riprova ogni minuto per 30 minuti (`TARDI`), poi si avvisa e non esce a un'ora a caso. Nessun esito dopo 90 minuti: avviso.
- Un video pubblicato a mano, corretto o arrivato in versione nuova esce dalla coda (`togliVecchi`): la versione vecchia non va mai online da sola.

## «📤 Pubblica»: un video qualsiasi, copertina e testo (29/12)
- Bot `telegram/src/scegli-video.ts` → `prepara-pubblica.yml` (`elenco` | `prepara`) → `scripts/prepara-pubblica.mjs` (regole pure in `pubblica-scelta.mjs`, motori in `pubblica-ai.mjs`). Non pubblica:
  il tasto porta alla schermata di sempre e a `pubblica.yml`, con `percorso` e `casa`. A GitHub va solo un codice.
- Cartelle: 02, 03, 05 e `29 - Ultra montaggio` (`CARTELLE`, uguali nel bot: un test le confronta). Copertina, testo e registro dei video fuori da 02 stanno in `00 · Preparazione/_pubblica/<id>/`.
  Dopo la pubblicazione si sposta in 03 solo un video di 02: quelli di 05 e 29 restano dove sono.
- **Motori (Denis 29/12)**: PC acceso → Ollama (`pc/pubblicatore.mjs`, domande e risposte in `_pubblica/pc` su Drive); non prende la domanda in 75 s o PC spento → Gemini con la **sola chiave gratuita**.
  Mai la chiave a pagamento né quella di prova di NVIDIA (vieta le persone riconoscibili). `PUBBLICATORE_MOTORI` cambia l'ordine.
- All'AI vanno il testo detto e un foglio di 8 fotogrammi piccoli. Voce (Whisper), volti (YuNet) e scritte (RapidOCR) si misurano sulla macchina. I sottotitoli già nel video si sfumano sotto il titolo, mai sul viso.
- Test: `scripts/pubblica-scelta.test.mjs`, `telegram/test/scegli-video.test.ts`.

## 🥊 Sfida dei ganci (29/12, `scripts/sfida-ganci.mjs`, `telegram/src/sfida.ts`, test accanto)
- Tasto a parte nel riepilogo del montaggio («Sfida ganci: sì» nel brief), spento di base: senza, il giro è identico a prima. Solo `ParametricReel`. Diverso da «3 ganci» (`ganci-matrice.mjs`), dove cambia la grafica e la voce resta.
- A = il video di sempre. B e C si aprono con un'altra frase intera detta più avanti (C su immagini veloci del girato), poi parte lo stesso corpo senza il titolo di A. Regia, tagli e corpo si fanno una volta: si rendono solo due teste e
  i primi secondi. Una proposta che non regge si scarta (frase non nel montato, cifra non detta, chiusura, rimando): meglio due aperture che una promessa falsa. Un errore qui non ferma mai il video principale.
- File `… - SFIDA B.mp4` in `02 · Fatti/<video>`. Nel registro del pubblicatore ogni prova ha la sua voce (`instagram-A/B/C`), ma lo stesso file non esce due volte nemmeno passando da «📤 Pubblica». Una prova non sposta il video in 03.
- **Esce solo col tocco di Denis**, solo su Instagram, sempre reel di prova `MANUAL`, stessa didascalia e stessa copertina. Vincitore (`REGOLA`, `verdetto`): dopo 3 giorni, almeno 200 visualizzazioni a testa, quota di chi resta dopo 3 secondi
  (100 − `reels_skip_rate`), stacco oltre 2 errori standard; se no «troppo vicine». Senza quel dato la visione media (+15%), detta come indizio. Il bot avvisa una volta e propone: sceglie Denis. «Condividi con tutti» si fa solo dall'app di Instagram.

## 🏆 Risultati della settimana (30/12, `scripts/risultati.mjs`, conti in `risultati-conti.mjs`, bot in `telegram/src/risultati.ts`, test accanto)
- `risultati.yml` parte dal cron del bot il lunedì alle 9:07 di Roma o dal tasto. Numeri: bot (`/statistiche?storia=1`: Instagram e TikTok), YouTube Analytics, Buffer (solo i secondi di visione dei TikTok usciti da lì). TikTok non dà i salvataggi.
- Costo zero: solo la chiave Gemini gratuita, una volta a video, per tipo di gancio, argomento e copertina. Senza AI il riassunto esce lo stesso.
- Frase d'apertura e durata vengono dal montaggio (`_regista/piano.json`), trovato dai link nei registri di pubblicazione: i video pubblicati a mano non hanno il gancio.
- Confronto (`REGOLE`): numeri a 7 giorni dall'uscita, contro il video tipico della stessa piattaforma, reel di prova a parte, aperture B e C della sfida fuori. Almeno 4 video per tipo; vince chi batte gli altri 7 volte su 10
  e sta oltre il caso (z 1,96 = «indizio», 2,58 = netto). Mai abbassare le soglie per avere sempre una risposta.
- Memoria in `00 · Preparazione/_risultati/archivio.json`; nel log solo conteggi. La regia non la legge ancora: quello che impara dai numeri arriva dall'Analista di Den.

## 🌙 Regista di notte (30/12; `scripts/regista-notte.mjs`, `notte-regole.mjs`, `pc/storie.mjs`, `telegram/src/notte.ts`, test accanto)
- Spento finché Denis non lo accende dal bot. Cloud = coda e scelta, PC = ascolto (Whisper) e storie (gemma4) dentro `pc/sorter-fondo.mjs`, prima dei file del sorter; bot = voti, cron 3:17 (giro) e 8:03 (riepilogo). Tutto in `00 · Preparazione/_notte`.
- **Storie vere**: l'AI sceglie frasi già dette, per numero; `controlla` butta la storia con una frase inventata e cambia il titolo con una cifra non detta. Sotto voto 7 niente: una notte senza storie si dice, non si riempie.
- **Mai due volte lo stesso girato**: fuori montati, copie, file collegati da 01/02/03, finali, B-roll e quelli già presi (`presi` in `stato.json`, scritto PRIMA di montare). Solo girato mai montato è l'impostazione di
  partenza, scelta dal coordinatore: per riusare il parlato si cambia `daAscoltare`, dopo un sì di Denis.
- **Costo zero**: il Regista parte con `chi: 'Notte'`; in regista.yml vuol dire chiave Gemini gratuita al posto di quella a pagamento e niente ElevenLabs. Uno step nuovo con quelle chiavi deve fare lo stesso (lo prova il test).
- ✅ e ❌ non pubblicano. I gusti si ricalcolano ogni volta dai voti (`gusti`), una riga per regola, e Denis li toglie dal bot: mai pesi nascosti. «Argomento» e «Già pubblicato» chiudono la cartella.
- `BASE_PC` su Windows cerca la lettera di Drive che contiene `05 · Archivio` (due account = G: e H:); `DRIVE_LOCALE` vince sempre.

## Percorsi verso DaVinci e Ultra (28/12)
- `scripts/percorsi-drive.mjs` (test in `davinci.test.mjs`): un percorso si scrive sempre come su Drive, con «/» e senza disco; quello del PC si calcola alla fine
  (`percorsoPc`: `DRIVE_LOCALE`, di base `G:/Il mio Drive`, caratteri vietati da Windows → `_`). `percorso` di `catalogo-media.json` → `percorsoAssets`.
- Il progetto `.fcpxml` si scrive DOPO l'archiviazione e punta ai file veri: girato in `05 · Archivio` (per ID di Drive, se no per nome se è uno solo), libreria in `Assets`.
  Mai a `02 · Fatti/<video>`: lì ci sono collegamenti, su Windows file `.lnk` che DaVinci non apre. Loghi, mappe, musica e scritte restano nel video finito (traccia spenta in cima).
- Sul PC: `node pc\verifica-catalogo.mjs` controlla che ogni scheda del catalogo trovi il suo file (legge soltanto).

## Foglio di consegna (28/12)
- A fine montaggio `02 · Fatti/<video>/consegna.json` (`scripts/consegna.mjs`, schema Zod `ConsegnaSchema`, `schemaVersion: 1`; varianti: `consegna - GANCIO N.json`), per Pubblicatore e AIDEN:
  video finale (percorso, id, link), durata, fps, formato, stile, costi, asset usati (ruolo, percorso su Drive, secondi a schermo), correzioni della QA. Mai nelle prove.
- Costi da `work/telemetria-giro.json`: se manca sono `null` (non misurati, non «gratis») e la consegna resta valida. Si scrive per ultimo, dopo la telemetria.
- Un campo nuovo = `schemaVersion` nuovo. Nel log solo conteggi: i nomi stanno solo nel file su Drive.

## Workflow, registri su Drive e giri a orario (29/12, dopo l'audit)
- **Orari**: i giri di GitHub a orario li avvia il cron del Worker (`telegram/src/giri.ts`): guardia 7:41 e Editoriale 13:45 di Roma, riordino ogni 3 ore. Un orario
  nuovo si aggiunge lì, mai con `schedule:`: quello di GitHub partiva 5–10 ore dopo o saltava.
- **Strumenti**: rclone si installa solo con `scripts/rclone.sh` (versione e SHA256 fissi, uguali nel Dockerfile); mai `curl … | sudo bash`. wrangler a versione fissa in `bot.yml`.
- **Testi liberi**: si leggono dall'evento con `jq` da `GITHUB_EVENT_PATH`, mai in titolo, coda o `env:` (`scripts/workflow-privacy.test.mjs`). Le ricette di `lab/` non hanno cartelle
  vere di Drive: quelle si provano da un ramo locale. Una coda con nome fisso vuole `queue: max`. Gli errori di rclone in un log pubblico passano da `perLog` (`scripts/log-pubblico.mjs`).
- **Registri su Drive**: un JSON di stato si legge con `scripts/drive-stato.mjs`. Solo il file assente vale vuoto; con `DriveIlleggibile` non si riscrive niente.
- **Rete**: ogni `fetch` nuovo ha `signal: AbortSignal.timeout(…)`.
- **TikTok ancora in elaborazione** dopo l'attesa (`inAttesa`) non è un errore: il giro resta verde e il bot lo dice.
