# Regista (video-regista)

Leggi prima `PASSAGGIO.md` (com'è fatto il progetto). **Prima di ogni montaggio, stile o modifica grafica leggi `STYLE-GUIDE.md`** (Style Guide di editing di itsblackden, Denis 1/12): vale per ogni video; se una regola del codice o di uno stile la contraddice, dillo a Denis prima di cambiare. Repo PUBBLICO: mai girato, voce, segreti o nomi dei video di
Denis nel codice o nei log (nei log solo conteggi). Parla con Denis in italiano, frasi brevi (ha l'ADHD).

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
- **«Voice-First» (Denis 7/12, dopo il secondo render vero)** in `scripts/mix-finale.mjs`: prima la voce (il render è senza musica) si misura
  con ebur128 e va a −14 LUFS (`guadagnoVoce`), con una compressione leggera (`COMPRESSORE_VOCE`, ratio 2) e un ritocco misurato dopo il
  compressore (`catenaVoce`); poi si misura il pezzo di musica che va sotto e il suo volume lo mette **21 dB sotto la voce** (≈ −35 LUFS,
  `volumeMusicaMisurata`, `DISTACCO_MUSICA`), qualunque microfono o brano. Partenza senza misure: `LIVELLO_MUSICA` 0,141 (brano a −18).
  Sulla musica restano l'EQ −5 dB a 2200 Hz Q 1 (`SCAVO_VOCE`) e il sidechain sulla voce normalizzata (attacco 5 ms, rilascio 250 ms),
  poi loudnorm −14 e limiter. Chiusura: niente taglio secco 1–2 s prima (lasciava un vuoto): la musica sfuma in 0,4 s e finisce con
  l'ultima parola (`fineMusica`, `USCITA_VOCE`); il vuoto finale resta solo per il fondo della stanza. Più bassa e più lunga della Style
  Guide 5.3 (−26/−30, hard-cut): scelta di Denis. Numeri uguali in `src/volumi.ts` e `scripts/mix-finale.mjs` (test in mix-finale.test.mjs).

## Quello che la regia decide deve arrivare nel video (2/12, Stampa)
Il gancio a 0 s c'era nella regia e un filtro dopo (`piano-elaborato.mjs`, «niente schermate nei primi 2,4 s») lo toglieva. Ogni
filtro nuovo su keywords/schermate lascia passare `gancio`, e si prova con una regia vera (in den: agente `guarda`, poi
`risolviRegia` + `completaPianoElaborato` in locale), non solo con dati inventati.

## Inserti, sottotitoli e chiusura (Denis 7/12, dopo i render veri su Gita)
- **Inserti a tutto schermo in 3D** (`scripts/inserto-3d.mjs`, test `inserto-3d.test.mjs`): ogni foto o screenshot che va a tutto schermo
  diventa una scena three.js di BDM prima del render (`inserti3D`, file `media/ins3d_*.mp4`, campo `inserto.scena3d`): fondo = la stessa
  immagine sfocata e scurita al 30% con vignettatura (mai nero pieno), scheda con spessore e ombra morbida, `M3.pushIn` e poi sempre viva
  (scheda 100→105% lineare fino alla fine, fondo 100→108%: `VIVO`), zero rotazioni, colori veri, niente bloom; stacco netto dentro e fuori.
  Foto orizzontali larghe 960 (89%, il massimo dentro i 60 px); screenshot verticali (testo fitto) larghi 960 e tagliati in alto; schermate
  chiare (luminanza ≥ 72%) spente all'82% (`CHIARA`). Sempre nella striscia y 240–1240, sopra i sottotitoli. Otturatore a 2 sotto-fotogrammi.
  Se la scena non riesce: riserva 2D in `SchedaView` (src/comune.tsx: `FondoInserto` sfocato e scurito, leggero scale-in, niente rotazioni).
- **Sottotitoli nella fascia bassa, 73–78% dell'altezza** (`fondoSottotitoli`, `SOTTOTITOLI.centro` 1450 in src/viso.ts; `mentoSottotitoli`
  in src/comune.tsx): sotto il mento misurato (`piano.mento`, se no `piano.viso`) con 40 px d'aria, nello split-screen il volto scende di
  480 px, sotto le card, mai oltre y 1530; contorno stretto scuro e ombra (`OMBRA_SOTTOTITOLI`). Vale per Cinematico (`Parola`), per le
  righe piccole degli strati (`BloccoUltra`) e per i sottotitoli degli stili su misura in basso/centro (`Sottotitolo`). Più in basso della
  Style Guide 3.2 (1180–1320): scelta di Denis. Le parole giganti degli strati restano dove le mette lo stile.
- **Chiusura viva** (src/hollywood.ts `fraseFinale`, `SPINTA_FINALE` 1,06): sull'ultima frase (il vuoto, se no dall'ultimo punto, 1,2–5 s) il
  viso avanza piano 100→106%, anche con la persona ritagliata (`SpintaFinale` intorno ai ritagli, stessa scala e origine).
- **Prove su un girato**: nel brief metti sempre «Stile: <nome>» (senza, il Regista usa Cinematico: le due prove di Gita del 7/12 sono
  uscite in Cinematico). `guarda` in den dà il piano del FINALE, non quello della prova.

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
