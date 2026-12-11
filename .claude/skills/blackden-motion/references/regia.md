# Regia — come far sembrare una motion graphic fatta da un'agenzia

Black Den Motion · stile **blackden-v1** (unico stile ufficiale, 10/12) · skill creata da Den (Black Den)

Queste regole contano più dei preset. Leggile prima dello storyboard e ricontrollale sui fotogrammi.

## 1. Le inquadrature si trasformano, non si dissolvono
- Ogni inquadratura nasce da quella prima: una scheda che avanza e diventa lo sfondo, un numero che si allarga
  e diventa una barra, un logo che si rimpicciolisce e diventa il badge.
- Dissolvenza incrociata tra due scene diverse = ultima risorsa. Prima chiediti: *quale forma di adesso diventa
  la forma di dopo?*
- Nello storyboard ogni riga ha la colonna «diventa»: se è vuota, l'inquadratura non è ancora pensata.

## 2. Quello che conta sta al centro
- L'occhio non deve cercare: il soggetto dell'inquadratura sta sulla croce invisibile al centro.
- Zone del verticale (tassative, `zone.json`): tutto dentro x 60–1020, y 240–1530; sotto y 970 non oltre x 920
  (tasti di Instagram); sotto y 1530 niente; mai grafiche sopra la faccia.

## 3. Qualcosa si muove sempre
- Anche nelle pause: una spinta lenta della camera (`P.drift`, `M3.camera`), una scheda che ondeggia
  (`M3.oscilla`), particelle. Un fotogramma fermo sembra un video bloccato.

## 4. La direzione non torna indietro
- Niente zoom avanti e poi indietro, niente scala che sale e poi scende, niente orbita che si ferma e riparte al contrario.
- Un movimento lungo = una curva sola (`M3.camera` usa un'unica curva con un solo easing). Due tratti
  attaccati si vedono come uno scatto.

## 5. Veloce, poi lento più a lungo
- Le entrate sono rapide (0,3–0,6 s), le tenute lunghe abbastanza da leggere (almeno 1 s ogni 3 parole).
- Le prime versioni sono quasi sempre troppo veloci: nel dubbio, allunga le tenute.
- Easing: `out` o `expoOut` per arrivare, `inOut` per gli spostamenti lunghi, `in` solo per uscire.

## 6. Le forme restano coerenti
- Un oggetto che si trasforma mantiene proporzioni e angoli credibili; le parti che si muovono insieme
  tengono la stessa velocità e la stessa distanza.

## 7. Testi
- Font del brand, righe corte, al massimo 6 parole per riga.
- Entrata da sfocato a nitido con una piccola salita. Niente rimbalzi sui testi lunghi.
- Un solo colore d'accento per inquadratura, sulla parola che conta.

## 8. Luce e profondità (modalità 3D)
- Una sola luce principale, da un lato e dall'alto: è quella che rende il 3D «cinematografico».
- Profondità di campo: a fuoco quello che la camera guarda, lo sfondo morbido (`M3.init({ fuoco })`).
- Nebbia leggera verso il colore di fondo: le schede lontane spariscono invece di tagliarsi.

## 9. Interfacce vere, pulite
- Screenshot veri o ricostruzioni fedeli; via dati personali, notifiche e badge rossi.
- Il logo non si ritaglia da uno screenshot e non si ridisegna a memoria.

## 10. Chiudi con la serie
- Il finale lo decide la serie del Reel (sotto), non un «seguimi» generico. Si progetta il finale e poi si torna indietro.

## 11. Reel blackden-v1 (dati @itsblackden: 96% delle views da non-follower)
- **Formato**: verticale 9:16 (720×1280 o 1080×1920), H.264, 30 fps. Mai 16:9. Mai fotogramma 0 bianco o sovraesposto.
- **Volto**: sempre leggibile. In esterni di notte non si apre sul volto al buio senza una card documentale forte.
- **Hook entro 2,5 s, tutte e tre**: (a) titolo gigante in alto a sinistra, bianco, con UNA sola parola in `#F5B041`, dal
  fotogramma 0; (b) prima frase PROMESSA («Questa skill gratuita fa X»), VERDETTO («Non vale i soldi») o DOMANDA-BIVIO
  («Vi scandalizza davvero o no?»); (c) prova visiva (screenshot, numero, oggetto in mano, prima/dopo).
- **Vietato nei primi 2,5 s**: nome del prodotto, unboxing, saluti, elenchi («12 step»), sguardo in basso sul telefono.
  Il verdetto non va mai alla fine.
- **Ritmo**: talking head sul volto in almeno metà delle frasi; push-in continuo 100→107% sugli occhi, punch-in 1,18× solo sull'enfasi (almeno 4 s tra due); un cambio visivo (zoom, card,
  box dati) ogni 5 s; card-screenshot di prova entro 5 s, poi una ogni ~20 s (dimostrare, mai decorare).
- **Audio spento**: in ogni Reel 5–8 s che si capiscono senza audio e senza italiano (gesto + oggetto + card).
- **Sottotitoli** parola per parola, sempre, in basso, MAIUSCOLO, grassetto bianco.

| Serie | Obiettivo | Durata | Struttura |
|---|---|---|---|
| GOD MODE (AI pratica) | salvataggi + follow | 30–40 s | 0–2,5 promessa + titolo → 3–8 prova a schermo (comando copiabile) → 8–30 max 3 passaggi, 1 per card → 30–35 «Salvalo, ti serve quando…» + «domani la prossima». Mai domande di opinione |
| FERMATELO (opinione) | commenti + repost | 80–135 s | 0–2,5 provocazione a schermo o domanda-scandalo → 3–15 tesi in UNA frase (mai «dipende») → 15–100 2–3 prove datate, 1 per card → ultimi 10 s «o X o Y — da che parte stai?» + 3 risposte pronte |
| VALE I SOLDI? (recensioni) | commenti + verdetto | 25–55 s | 0–2,5 prezzo o verdetto («39 EURO. VALE LA PENA?») → 3–15 prova decisiva → 15–45 max 3 dettagli, 1 per box dati, almeno un numero verificabile → ultimi 5 s verdetto ripetuto + bivio |

- **Didascalia**: 200–350 caratteri, 2–3 frasi; prima = promessa o bivio del Reel; ultima riga = UNA domanda chiusa
  (sì/no o X/Y) + «le prove nel carosello di domani» se c'è il carosello. Mai riassumere. Esattamente 5 hashtag mirati
  (mai #viral, #fyp, #perte, #content); `#adv` in apertura se sponsorizzato.

## Checklist sui fotogrammi di controllo
| Domanda | Se no |
|---|---|
| Ogni passaggio è una trasformazione? | Trova la forma ponte tra le due scene |
| Il soggetto è al centro? | Sposta camera o elemento |
| C'è movimento in ogni fotogramma? | Aggiungi drift/oscilla |
| Nessun movimento torna indietro? | Unisci i tratti in una curva sola |
| Le tenute si leggono? | Allunga di 0,3–0,5 s |
| Testi dentro le zone sicure, niente tagliato? | Riposiziona |
| Hook a 2,5 s: titolo con UNA parola in oro + frase forte + prova? | Rifai l'apertura |
| C'è una sequenza da 5–8 s chiara ad audio spento? | Aggiungi gesto + oggetto + card |
| Nel 3D: luce da un lato, sfondo sfocato? | Controlla `luce` e `fuoco` |
