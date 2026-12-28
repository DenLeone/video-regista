# itsblackden — Style Guide di Editing

> Versione 1.1 (10/12: dati Instagram, vedi 3.4 ter) · Formato verticale 9:16 · Documento vincolante per ogni consegna

> **Eccezione voluta per `blackden-cinema-v1` (Denis, 12/12, «Cinema Glow»).** Solo questo stile, e solo perché lo stile lo chiede (blocco `cinema` in `style.json`); `blackden-v1` e `blackden-ritmo-v1` restano com'erano e valgono tutte le regole sotto. Non è un errore da segnalare:
> 1. **Font:** Inter 500/600/700 per lead-in, sottotitoli e lower-third, Playfair Display Bold Italic 800 per la parola hero (eccezione a 3.1, che vieta Inter come font principale).
> 2. **Glow:** bagliore multi-strato dello stesso colore dell'elemento (`src/motion/halation.ts`), mai contorni né ombre dure (eccezione al divieto di glow nella tabella «da template»).
> 3. **Rosso cinema `#E61E1E`** per la parola hero e la barra del lower-third, grigio `#D4D4D8` per il ruolo; niente ambra (eccezione alla palette di 7.1).
> 4. **Gancio:** il lockup editoriale parte sulla prima parola detta, non al fotogramma 0 (eccezione a 2.2); le frasi restano visibili insieme fino a fine frase.

---

## Indice

1. [Identità visiva e filosofia](#1-identità-visiva-e-filosofia)
2. [Struttura e pacing](#2-struttura-e-pacing)
3. [Tipografia e sottotitoli](#3-tipografia-e-sottotitoli)
4. [B-roll, infografiche e inserti documentali](#4-b-roll-infografiche-e-inserti-documentali)
5. [Color & sound design](#5-color--sound-design)
6. [Workflow e checklist pre-export](#6-workflow-e-checklist-pre-export)
7. [Appendice: valori di riferimento](#7-appendice-valori-di-riferimento)

---

## 1. Identità visiva e filosofia

### 1.1 Il principio

itsblackden è un canale di **commentary critico e divulgazione anti-fuffa**. Ogni scelta di montaggio deve comunicare due cose insieme:

| Obiettivo | Come si ottiene |
|---|---|
| **Autorevolezza** | Estetica editoriale e documentaristica, grafiche sobrie, prove visive vere (fonti, dati, archivio) |
| **Ritenzione** | Hook visivo immediato, ritmo serrato, zero tempi morti, cambio visivo costante |

Il riferimento è il linguaggio di **Vox, Johnny Harris e del giornalismo visivo moderno**, compresso nel formato verticale. **Non** è il linguaggio dei reel "urlati".

### 1.2 Regole generali

- Il montaggio deve sembrare **fatto a mano da un editor**, non generato da un template o da un'app automatica.
- **Una cosa alla volta.** Su schermo c'è al massimo un elemento grafico principale oltre ai sottotitoli.
- Ogni grafica deve **dimostrare** qualcosa (un dato, una fonte, un fatto). Non decora.
- Le scritte usano **le parole che dico nel video**, non riassunti né etichette generiche.
- Grafiche **mai sopra la faccia**.

### 1.3 Divieti assoluti

| ❌ Vietato | Motivo |
|---|---|
| Sticker cartoon, GIF animate, meme pop-up | Rompono l'autorevolezza |
| Emoji a schermo (pop-up, nei sottotitoli, nei titoli) | Linguaggio "TikTok urlato" |
| Testo con bordi spessi, glow, gradienti arcobaleno | Estetica da template |
| Transizioni di serie (zoom-blur, spin, glitch random, swipe colorati) | Effetto "fatto con l'app" |
| Whoosh o pop su ogni titolo o taglio | Il suono-template è la prima cosa che si nota |
| Shake della camera finti, flash bianchi ripetuti | Aggressivi, non editoriali |
| Musica epica, trap o motivazionale | Contraria al tono lucido |
| Grafiche sopra il volto | Regola tassativa del canale |

---

## 2. Struttura e pacing

### 2.1 Mappa temporale

| Fase | Tempo | Obiettivo | Regole chiave |
|---|---|---|---|
| **Hook** | 0–2,5 s | Fermare lo scroll | Prova visiva + voce a gamba tesa, micro-zoom continuo, zero pause |
| **Contesto** | 3–15 s | Agganciare il "perché" | Tagli serrati, J/L-cut, cambio visivo ogni 3–4 s |
| **Corpo** | 15 s – fine −5 s | Argomentare | Alternanza mezzobusto / prova visiva, ritmo che segue la voce |
| **Punchline** | Ultimi 3–5 s | Chiudere con autorità | Sguardo in camera, jump-cut secco, musica in hard-cut |

### 2.2 Hook (0–2,5 secondi, blackden-v1 10/12)

**Obiettivo:** chi scorre deve capire in meno di un secondo *di cosa si parla* e *perché gli interessa*.

- **Il fotogramma 0 non è mai vuoto.** Dal primo frame ci sono:
  - la **prova visiva** (titolo di giornale, dato, grafico, clip d'archivio, prodotto con il prezzo);
  - una **scritta gancio** con la cifra o il concetto più forte, già leggibile e senza animazione d'entrata: titolo gigante in alto a sinistra, bianco, con **una sola parola in `#F5B041`**.
- **Prima frase** solo in una di tre forme: **PROMESSA** («Questa skill gratuita fa X»), **VERDETTO** («Non vale i soldi»), **DOMANDA-BIVIO** («Vi scandalizza davvero o no?»). Vietato aprire col nome del prodotto, unboxing, saluti, elenchi o guardando il telefono. Il verdetto non va mai alla fine.
- **Split-screen immediato:**

  | Metà superiore (y 240–960) | Metà inferiore (y 960–1530) |
  |---|---|
  | Prova visiva (notizia, grafico, archivio) | Mezzobusto che parla |

  In alternativa: prova visiva a tutto schermo per 1–1,5 s, poi taglio sul mezzobusto.
- **Voce a gamba tesa:** la prima parola parte entro **0,1 s**. Niente respiri, "allora", "ciao ragazzi".
- **Micro-zoom continuo** sul mezzobusto: **100% → 107%** lineare (il push-in di base, vedi [2.6](#26-valori-di-zoom-e-taglio)), ancorato agli occhi.
- **Zero pause morte:** ogni silenzio sopra i 120 ms va tagliato.

### 2.3 Contesto (3–15 secondi)

- **Cambio visivo ogni 3–4 secondi.** Vale come cambio:
  - un taglio di inquadratura;
  - un B-roll o un inserto;
  - un punch-in sul viso (**1,18×**, blackden-v1) **solo sull'enfasi** (parola forte, cifra detta), al massimo uno ogni 4 s e mai mentre è a schermo una card o una grafica;
  - una grafica che entra.
- **J-Cut** (l'audio della scena successiva entra prima del video): da usare per anticipare la prova visiva. Il B-roll compare **4–6 frame prima** della frase che lo nomina.
- **L-Cut** (l'audio prosegue sul video successivo): da usare per uscire dal mezzobusto sul B-roll a metà frase.
- **Micro-silenzi:** vanno tolti tra le frasi (soglia 120–150 ms). Le pause **intenzionali** prima di un dato forte restano, al massimo 300 ms.
- **Niente zoom alternato a ogni taglio** (Denis 11/12, dopo il Gate della PR #63): la base è il push-in continuo **100% → 107%** su ogni clip parlata, che riparte da 100% al taglio; lo scatto (punch-in) si tiene solo per l'enfasi e la punchline.

### 2.4 Corpo

- Il ritmo segue **la voce**, non un metronomo: il taglio cade a fine respiro, la grafica sull'**accento** della parola.
- Ogni dato citato a voce ha la sua **prova visiva** entro un secondo.
- Massimo **6 secondi consecutivi** sulla stessa inquadratura senza variazione.

### 2.5 Chiusura e punchline

- Lo sguardo torna **dritto in lente** sulla frase finale: è lì che si taglia.
- **Jump-cut secco a 112–115%** nel frame esatto in cui lo sguardo arriva in camera.
- Niente grafiche sulla punchline: **solo volto e sottotitolo**.
- La musica si interrompe 1–2 s prima della fine (vedi [5.3](#53-musica)).
- Il video finisce **sull'ultima parola**: niente dissolvenze, outro o logo.

### 2.6 Valori di zoom e taglio

| Situazione | Valore | Tipo |
|---|---|---|
| Mezzobusto che parla (hook compreso) | 100% → 107% | Push-in lineare continuo per tutta la frase (su almeno 3 s), riparte da 100% al taglio |
| Jump-cut nel corpo | Nessun salto di zoom | Taglio secco, lo zoom lo dà il push-in |
| Enfasi su una parola forte o una cifra detta | 118% (blackden-v1) | Scatto secco, al massimo 2 s; almeno 4 s tra due; mai sotto una card o una grafica |
| Punchline in camera | 112–115% (114%) | Taglio secco |
| B-roll e foto statiche | 100% → 105% | Keyframe lineare continuo |

> 🎯 Ogni zoom (push-in e punch-in) si ancora **agli occhi**: il punto di scala è sugli occhi misurati, così la testa non salta in verticale quando cambia lo zoom; senza viso misurato, `50% 35%` del quadro. Nel codice: `src/motion/zoom.ts`, `punchInEnfasi` in `scripts/stili/adatta-regia.mjs`.

> ⚠️ Con il girato 4K su timeline 1080×1920 lo zoom fino al 115% non perde definizione. Oltre il 115%, il girato in 1080p va ricampionato.

---

## 3. Tipografia e sottotitoli

### 3.1 Font ufficiali

| Ruolo | Font | Peso | Note |
|---|---|---|---|
| **Sottotitoli parlati** | Sofia Sans | SemiBold 600 | Sans-serif geometrico, alta leggibilità su mobile |
| **Titoli, numeri, scritte dietro il soggetto** | Sofia Sans Extra Condensed | Black 900 | Alto e stretto, le parole lunghe ci stanno |
| **Etichette piccole, fonti, date** | Sofia Sans | Medium 500 | Maiuscoletto, spaziatura +4% |

Font gratuiti (licenza OFL), su Google Fonts. **Vietati** come font principali: Montserrat, Inter, Poppins, Roboto, Bebas Neue (troppo usati nei template).

### 3.2 Sottotitoli parlati

| Parametro | Valore |
|---|---|
| Font | Sofia Sans SemiBold 600 |
| Dimensione | 56–60 px (su 1080 di larghezza) |
| Colore | Bianco puro `#FFFFFF` |
| Ombra | Drop shadow morbida: `0 2px 8px rgba(0,0,0,0.55)` + contorno stretto `0 0 2px rgba(0,0,0,0.7)` |
| Contorno spesso / box di sfondo | ❌ Vietati |
| Parole per riga | **Max 3–4** |
| Righe | **1** (2 solo se inevitabile) |
| Maiuscole | Come si scrive (niente TUTTO MAIUSCOLO) |
| Posizione verticale | Centro riga a **y ≈ 1180–1320** (sotto il mento, sopra i tasti) |
| Entrata | Salita di 10–14 px in 4–5 frame, curva ease-out marcata. **Niente pop, rimbalzi o sfocature** |
| Sincronia | La riga compare sulla **prima sillaba** della prima parola |

**Regole di divisione delle righe:**
- **Mai** chiudere una riga su una parola debole: articoli, preposizioni, congiunzioni ("il", "di", "che", "un", "e"…). La parola debole passa alla riga dopo.
  - ✅ `si ricarica in` → ❌ · `si ricarica` / `in un'ora` → ✅
- Si va a capo nelle **pause naturali** della voce, non a numero fisso di parole.

### 3.3 Evidenziazione della parola chiave

Una sola parola chiave per riga, **solo dove pesa** (numeri, nomi, verbi forti): al massimo una ogni 3–4 secondi.

| Uso | Colore | HEX |
|---|---|---|
| Dati, cifre, concetti neutri o positivi | Ambra | `#F5B041` |
| Problemi, rischi, critiche, cifre negative | Rosso mattone | `#E74C3C` |

- Cambia **solo il colore del testo**: niente box, sottolineature animate o ingrandimenti.
- Mai due parole evidenziate nella stessa riga.

### 3.4 Scritte dietro il soggetto (Masked / Depth Text)

Il **signature look** per numeri, date e concetti cardine: la scritta sta *dietro* di me, la testa la copre in parte.

| Parametro | Valore |
|---|---|
| Uso | **Solo** numeri, date, nomi propri, concetti cardine (es. `2008`, `−40%`, `CENSURA`) |
| Frequenza | Max **1 ogni 6–8 secondi**, max 4–5 per video |
| Font | Sofia Sans Extra Condensed Black 900, MAIUSCOLO |
| Dimensione | 300–520 px di altezza, larga quanto la zona sicura |
| Colore | Bianco `#FFFFFF` all'85–90% di opacità, oppure ambra `#F5B041` per le cifre |
| Posizione | Dietro la parte alta della testa e delle spalle: la base della scritta **non scende sotto la linea degli occhi** |
| Maschera | Rotoscope del soggetto (Magic Mask in DaVinci Resolve), bordo sfumato 2–4 px |
| Entrata | Salita di 40–60 px in 8–10 frame con ease-out, oppure lettere che si compongono sfalsate di 1 frame |
| Uscita | Taglio secco, oppure 5 frame di salita con dissolvenza |
| Durata | 1,5–2,5 s, sincronizzata con la parola detta |

> La scritta deve restare **leggibile per almeno il 70%**. Se la testa la copre troppo, si alza, non si ingrandisce.

### 3.4 bis Eccezione: Kal Orizzontale (Denis, 8/12)

Solo nello stile **Kal Orizzontale** (16:9), voluto da Denis dal suo montaggio di AIDEN:
- **Sottotitoli parlati a blocchi** (Denis, 9/12, eccezione alla 3.2): MAIUSCOLO bianco Sofia Sans 900, una parola alla volta mentre la dico, impilati in 1–4 righe da 1–2 parole accanto alla testa, a destra o a sinistra in base a dove sono (a caso se c’è spazio da tutte e due le parti), girati in prospettiva come se si allontanassero, ogni riga larga uguale (parole corte grandi, lunghe piccole); ogni tanto un blocco corto più in basso o l'ultima parola inclinata; il blocco esce sfocandosi; muti sotto una parola chiave. E parole chiave bianche, Sofia Sans Black 800/900, lettere strette (−0,04 em), con lunghe pause senza testo.
- Entrata **da sfocata a nitida**, parola per parola sull'accento; alcune escono **sfocandosi**. La sfocatura è **solo sul testo**, mai sul video.
- **Scritte dietro la testa** anche per frasi di 3–5 parole, non solo numeri e date (3.4): due righe grandi in alto, la persona ritagliata ci passa sopra; senza ritaglio la scritta va davanti, mai sopra la faccia.
- Registrazioni dello schermo in una **finestra in alto a sinistra** coi bordi sfumati, mentre parlo; B-roll orizzontali a tutto schermo; lampo bianco di 0,5 s all'apertura.

### 3.4 ter Dati Instagram (10/12, decisione di Denis)

Analisi dei dati di @itsblackden fatta dall'AI di Instagram. Denis la considera vincolante e **dove contraddice le regole sopra vince lei**. Vale subito per lo stile **Pulito** (video già montati); per gli altri stili è la direzione da seguire, ma si cambiano solo con l'ok di Denis.

- **Sottotitoli** (eccezione alla 3.2): sempre presenti, **parola per parola**, in basso, **MAIUSCOLO**, bianco grassetto. Sono parte del marchio.
- **Titolo d'apertura**: enorme, in alto a sinistra, bianco grassetto con **una parola chiave arancione `#FF6A13`** (es. «LA GOD MODE DI *CLAUDE*»). È l'unico arancione del video. Negli stili su misura: riga `Titolo apertura: alto a sinistra` in stile.txt (attiva in Pulito); la parola arancione è quella tra `*asterischi*` nella keyword, se no la più lunga.
- **Riprese all'aperto**: solo titolo d'apertura e sottotitoli, nient'altro.
- **Durata**: consigli e recensioni 23–57 s; opinioni 80–168 s.
- **Cosa funziona**: opinioni nette che dividono, temi «god mode». Le recensioni neutre e i caroselli rendono poco: una recensione va chiusa con un verdetto.
- **Export**: resta 1080×1920 (6.2). I 720×1280 / 30 fps misurati sono quasi certamente la ricompressione di Instagram.

### 3.5 Titoli informativi (fonti, date, contesto)

| Elemento | Specifica |
|---|---|
| Etichetta fonte / data | Sofia Sans Medium 500, 32–36 px, maiuscoletto, bianco al 70% |
| Dato principale | Sofia Sans Extra Condensed Black 900, 120–170 px |
| Allineamento | Leggermente fuori centro (±20–30 px) e inclinato al massimo di ±1,5°: deve sembrare posato a mano, non centrato al pixel |
| Entrata | Sulla **sillaba accentata** della parola detta, 8–10 frame, ease-out marcato |

### 3.6 Zone di sicurezza (TASSATIVE)

```
┌──────────────────────────────┐  y 0
│     ❌ UI della piattaforma   │
├──────────────────────────────┤  y 240
│                              │
│   ZONA SICURA                │
│   x 60 → 1020                │
│                              │
├──────────────────┬───────────┤  y 970
│ x 60 → 920       │ ❌ TASTI   │
│                  │  (like,   │
│                  │  commenti)│
├──────────────────┴───────────┤  y 1530
│     ❌ didascalia / nome      │
└──────────────────────────────┘  y 1920
```

| Regola | Valore |
|---|---|
| Area utile | x **60–1020**, y **240–1530** |
| Sotto y 970 | Niente oltre **x 920** (tasti di Instagram e TikTok) |
| Sotto y 1530 | **Niente** |
| Volto | **Mai** grafiche sopra la faccia |

### 3.7 Controllo del testo

- **Revisione ortografica manuale al 100%** di ogni sottotitolo e scritta. La trascrizione automatica sbaglia sempre:

  | Errore tipico della trascrizione | Corretto |
  |---|---|
  | "Cloud" | Claude |
  | "Digit Hub" | GitHub |
  | numeri in lettere ("quaranta euro") | `40 €` |
  | nomi propri, marche, modelli | Come scritti sul prodotto o sulla fonte |

- **Cifre sempre in numeri**, con unità e spazio: `40 €`, `14 giorni`, `120 Hz`, `−12%`.
- **Parole sensibili** (violenza, droghe, armi, termini che attivano i filtri dell'algoritmo):

  | Dove | Trattamento |
  |---|---|
  | Sottotitoli | Censura grafica parziale (`v*olenza`, `ar*i`) oppure sinonimo neutro |
  | Audio | Mute secco, oppure tono a −18 dB per la durata della parola |
  | Scritte grandi | **Mai** parole sensibili |

---

## 4. B-roll, infografiche e inserti documentali

### 4.1 Coerenza semantica (regola d'oro)

> **Ogni immagine deve mostrare esattamente ciò che sto dicendo in quell'istante.**

- Il B-roll entra **sulla parola che lo nomina**, 4–6 frame prima (J-Cut).
- Niente stock generici "di riempimento" (gente che cammina, città a caso, mani su tastiere).
- Ogni fonte citata deve avere **la sua prova visiva vera**: titolo di giornale, documento, grafico originale.

### 4.2 Tipologie di inserto

| Tipo | Quando | Trattamento visivo | Movimento |
|---|---|---|---|
| **Ritagli di giornale / screenshot** | Si cita una notizia o una fonte | Carta leggermente inclinata (±2–3°), ombra morbida, evidenziatore ambra `#F5B041` sulla frase chiave | 100% → 105% lineare |
| **Grafici animati** | Si cita un dato o un trend | Fondo scuro `#0E0F12`, linee bianche, dato chiave in ambra o rosso; si disegnano in 12–18 frame | Fermo, il dato si anima |
| **Archivio storico** | Contesto storico | Bianco e nero, **grana pellicola** leggera (5–8%), vignettatura leggera | 100% → 105% lineare |
| **Animazione 2.5D** (foto in parallasse) | Foto storiche o d'impatto | Soggetto scontornato su 2–3 livelli di profondità | 100% → 105% lento, parallasse ±15 px |
| **Prodotto (recensioni)** | Si nomina il prodotto o una funzione | Macro pulite, luce naturale, rallentatore 50% quando serve | 100% → 105% oppure movimento di camera reale |
| **Schede immagine** | Foto o screenshot accanto a me | Scheda arrotondata (raggio 24–30 px), ombra morbida, **sopra la testa, mai sopra il volto** | Salita 8–12 frame con ease-out |

### 4.3 Regole di posizionamento

- Inserti nello **split-screen**: metà superiore (y 240–960), il mezzobusto resta sotto.
- Schede, immagini e schermate mentre parlo in camera: **solo nella fascia alta (y 240–520), sopra la testa** con almeno 60 px d'aria; mai sul viso, di lato o sul busto (Denis, 4/12). Se non ci stanno, vanno **a tutto schermo** come inserto staccato, intere e sopra i sottotitoli.
- **Foto nei video blackden-v1 e degli stili collegati** (Denis 28/12): sempre a tutto schermo, mai la scheda sopra la testa. Tagliate sul soggetto se il taglio è sicuro, se no intere (larghe fino a 960 px) su fondo scuro.
- **Card dati di blackden-v1 (motore unico), Piano B sul petto** (Denis 11/12, la testa nel verticale spesso è alta): prima scelta la fascia alta sopra la testa come sopra; se lì non c'è spazio la card va **sul petto**, almeno 40 px sotto il mento misurato e 40 px sopra i sottotitoli, appoggiata ai sottotitoli e fuori dalla colonna dei tasti (sotto y 970 mai oltre x 920). In tutte e due le fasce, se non ci sta, perde prima il testo sotto e poi l'occhiello; esce solo se non entra in nessuna delle due. Mai sul viso. Nel codice: `posizionaCard` in `scripts/stili/adatta-regia.mjs`.
- **Una scheda e un titolo mai insieme**: se arriva un titolo, la scheda aspetta o esce.

### 4.4 Movimento

| Elemento | Regola |
|---|---|
| Foto e grafici statici | Sempre vivi: 100% → 105% lineare per tutta la durata |
| Entrate | Ease-out marcato (parte veloce, si posa piano), 8–14 frame |
| Uscite | Accelerano e vanno, 5–7 frame, oppure taglio secco |
| ❌ Vietati | Rimbalzi (overshoot), entrate sfocate di serie, rotazioni 3D gratuite |

---

## 5. Color & sound design

### 5.1 Colore del mezzobusto

- Il girato Sony ZV-E10 II in **S-Log3** arriva **già colorato** con la mia LUT/PowerGrade dedicata.
- **L'editor non tocca il colore del mezzobusto.** Niente look aggiunti, filtri o curve creative.
- Ammessi solo **correttivi tecnici** in caso di problemi evidenti (esposizione sbagliata di una ripresa), sempre segnalati.

### 5.2 Uniformazione dei B-roll esterni

| Sorgente | Trattamento |
|---|---|
| Girato proprio (S-Log3) | Stessa LUT/PowerGrade del mezzobusto |
| Clip HDR (telefono, action cam) | Conversione tecnica **HDR → SDR Rec.709** obbligatoria, altrimenti su Instagram esce slavata |
| Stock e clip esterne | Bilanciamento verso la temperatura del mezzobusto, saturazione −5 / −10% |
| Archivio storico | B/N + grana (vedi [4.2](#42-tipologie-di-inserto)) |
| Screenshot e grafiche | Nessuna correzione |

### 5.3 Musica

| Parametro | Valore |
|---|---|
| Genere | Dark-minimal, ambient, pulsazioni basse, piano/synth essenziali |
| ❌ Vietati | Epica, trap, lo-fi "da studio", brani virali riconoscibili |
| Livello sotto la voce | **−26 / −30 dB** (musica ElevenLabs, generata di base dal 10/12: +3 dB, perché Denis la sentiva troppo bassa) |
| Ducking | Automatico sulla voce, attacco e rilascio 300 ms |
| Ingresso | Dal frame 0, già al suo livello (niente fade-in lunghi) |
| **Chiusura** | **Hard-cut musicale 1–2 secondi prima della fine**, sulla frase finale: la voce resta nuda |

### 5.4 Voce

| Parametro | Valore |
|---|---|
| Loudness integrata | **−14 LUFS** (consegna social) |
| True peak | ≤ **−1 dBTP** |
| Pulizia | Riduzione rumore leggera, de-esser, EQ: taglio sotto 80 Hz, presenza +2 dB intorno a 3–5 kHz |
| Respiri | Tolti o attenuati di −12 dB |

### 5.5 Micro-SFX

Il suono deve sottolineare, **mai** annunciare ogni elemento.

| Evento | SFX | Livello |
|---|---|---|
| Gancio al fotogramma 0 | Impatto basso, corto | **−15 dB** |
| Dato o cifra che entra | Click / tick secco | **−19 dB** |
| Ritaglio di giornale che entra | Fruscio di carta | **−19 dB** |
| Grafico che si disegna | Tick leggero sul dato finale | **−19 dB** |
| Titoli generici, schede, sottotitoli | **Nessun suono** | — |
| Transizioni | Al massimo un soffio ogni 4 s | **−19 dB** |

> Livelli alzati di 3 dB da Denis l'11/12 (prima −18 / −22: «troppo timidi»). Nel codice: `sfxProfile.gainDb` −15 di blackden-v1 (−18 = i vecchi valori).

> Regola: se togli l'SFX e il video non perde niente, l'SFX non serviva.

---

## 6. Workflow e checklist pre-export

### 6.1 Flusso di lavoro

| # | Fase | Output |
|---|---|---|
| 1 | Selezione del parlato: via false partenze, ripetizioni e silenzi | Timeline "voce pulita" |
| 2 | Scelta dell'hook: la frase più forte va in apertura | Primi 3 s definiti |
| 3 | Tagli, J/L-cut, zoom | Struttura e ritmo |
| 4 | B-roll e inserti documentali (coerenza semantica) | Timeline visiva completa |
| 5 | Sottotitoli e scritte, poi revisione ortografica manuale | Testi definitivi |
| 6 | Masked text sui concetti cardine | Signature look |
| 7 | Colore dei B-roll esterni (il mezzobusto non si tocca) | Colore uniforme |
| 8 | Musica, SFX, mix voce | Audio definitivo |
| 9 | Checklist pre-export | ✅ Consegna |

### 6.2 Impostazioni di export

| Parametro | Valore |
|---|---|
| Risoluzione | 1080 × 1920 |
| Frame rate | **25 fps** (o 50 fps se girato a 50), costante, uguale al girato |
| Codec | H.264 High Profile |
| Bitrate | 16–20 Mbps VBR |
| Audio | AAC 48 kHz, 320 kbps, stereo |
| Spazio colore | Rec.709, SDR |
| Nome file | `AAAA-MM-GG_itsblackden_titolo-breve_v01.mp4` |

### 6.3 Checklist pre-export

**Hook (0–3 s)**
- [ ] Il fotogramma 0 ha la prova visiva e la scritta gancio già leggibile
- [ ] La voce parte entro 0,1 s, senza saluti né "allora"
- [ ] Push-in 100% → 107% attivo sul mezzobusto, ancorato agli occhi
- [ ] Nessuna pausa morta nei primi 3 secondi

**Ritmo**
- [ ] Cambio visivo almeno ogni 3–4 s nei primi 15 s
- [ ] Micro-silenzi tra le frasi rimossi (soglia 120–150 ms)
- [ ] J-Cut sui B-roll: l'immagine entra sulla parola che la nomina
- [ ] Nessuna inquadratura ferma per più di 6 s
- [ ] Niente zoom alternato a ogni taglio: punch-in 118% solo su parole forti, almeno 4 s tra due, mai sotto una card
- [ ] Punchline con jump-cut 112–115% sullo sguardo in camera

**Testi**
- [ ] Sottotitoli: Sofia Sans 600, bianco `#FFFFFF`, ombra morbida, max 3–4 parole per riga
- [ ] Nessuna riga chiusa su una parola debole (il, di, che, un…)
- [ ] Parole chiave evidenziate solo in ambra `#F5B041` o rosso `#E74C3C`, una per riga al massimo
- [ ] Ortografia controllata **a mano** al 100% (nomi, marche, modelli, cifre)
- [ ] Cifre scritte in numeri con unità (`40 €`, `14 giorni`)
- [ ] Parole sensibili censurate graficamente e nell'audio
- [ ] Le scritte usano le mie parole, non riassunti o etichette generiche

**Grafiche e posizioni**
- [ ] Tutto dentro x 60–1020 e y 240–1530
- [ ] Sotto y 970 niente oltre x 920
- [ ] Nessuna grafica sopra il volto
- [ ] Masked text: max 1 ogni 6–8 s, leggibile al 70%
- [ ] Mai una scheda e un titolo insieme
- [ ] Nessuno sticker, emoji, transizione di serie o effetto "urlato"

**B-roll e inserti**
- [ ] Ogni B-roll mostra esattamente ciò che sto dicendo
- [ ] Ogni dato citato ha la sua fonte visiva
- [ ] Foto e grafici statici hanno il movimento 100% → 105%
- [ ] Archivio in B/N con grana leggera

**Colore**
- [ ] Colore del mezzobusto **non modificato**
- [ ] Clip HDR convertite in SDR Rec.709
- [ ] B-roll esterni uniformati al mezzobusto

**Audio**
- [ ] Voce a −14 LUFS, true peak ≤ −1 dBTP
- [ ] Musica tra −26 e −30 dB (ElevenLabs +3 dB), con ducking
- [ ] Hard-cut della musica 1–2 s prima della fine
- [ ] SFX solo su gancio, cifre e inserti documentali (−15 / −19 dB)
- [ ] Nessun whoosh su titoli, sottotitoli o schede

**Consegna**
- [ ] Export 1080×1920, frame rate uguale al girato, H.264 16–20 Mbps
- [ ] Nome file secondo la convenzione
- [ ] Rivisto almeno una volta **su telefono, a volume normale e senza audio**

---

## 7. Appendice: valori di riferimento

### 7.1 Palette

| Nome | HEX | Uso |
|---|---|---|
| Bianco | `#FFFFFF` | Sottotitoli, titoli |
| Ambra | `#F5B041` | Parola chiave, dati, evidenziatore |
| Rosso mattone | `#E74C3C` | Parola chiave negativa, rischi |
| Nero grafica | `#0E0F12` | Fondo dei grafici |
| Grigio fonte | `#FFFFFF` al 70% | Etichette, fonti, date |

> **Caroselli Editoriale (11/12):** solo nero/grafite `#141416`, bianco/avorio `#F4F1EA` e oro `#F5B041`. L'azzurro ardesia `#7FA6C9` esiste solo per Editoriale Shop: mai su caroselli e Reel.

### 7.2 Curve di animazione

| Uso | Curva (bezier) | Durata |
|---|---|---|
| Entrata titoli e schede | `0.16, 1, 0.3, 1` (veloce, si posa piano) | 8–14 frame |
| Entrata sottotitoli | `0.16, 1, 0.3, 1` | 4–5 frame |
| Uscite | ease-in cubico | 5–7 frame |
| Zoom continui | lineare | tutta la clip |

### 7.3 Durate di riferimento

| Elemento | Durata |
|---|---|
| Scritta gancio | 2–3,5 s, dal frame 0 |
| Titolo informativo | 2–3 s, esce sulla pausa della voce |
| Masked text | 1,5–2,5 s |
| B-roll | 2–4 s |
| Scheda immagine | almeno 1,2 s |
| Hard-cut musicale finale | 1–2 s di voce nuda |
