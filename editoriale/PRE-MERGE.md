# Editoriale v2: che cosa resta da provare

Unito a `main` il 24/12 su richiesta di Denis, con le voci senza spunta ancora aperte. `main` è in uso subito: lo leggono i workflow e il motore caroselli del PC.

- [x] **Motore caroselli del PC** (`aiden-pc-agent/lib/carosello-locale.mjs`, repo `den`, branch `feat/caroselli-pc-v2`): usa `renderizza` e `animaPagine` di questo repo al posto di `totalePagine`, `paginaDi` e `largo`; esporta solo con `qa.json` a posto; al terzo tentativo con errori si ferma.
- [ ] **Ordine dei merge:** prima questo branch, poi quello di `den`. Al contrario il PC si ferma con «motore vecchio».
- [ ] **PC, strumento foto:** serve Python 3. Sul PC, una volta sola:

  ```bash
  python -m pip install numpy opencv-python-headless
  ```

  Su Windows il codice usa `python`, altrove `python3`. Per un altro comando: `EDITORIALE_PYTHON`.
- [x] **PC, modello dei volti e font del logo:** il motore nuovo copia da solo il modello dei volti e prende il font da `12 · Risorse/Assets/Fonts` su Drive. `VISO_MODELLO` e `EDITORIALE_FONT_DIR` non servono.
- [ ] **PC, modello locale:** provare che riesca a rispettare le regole nuove di `scrittura.mjs` entro i 3 tentativi, revisore compreso.
- [ ] **PC, copertina 3D:** la copertina News si anima con Three.js (WebGL via software, nessuna installazione). Provarla su Windows: `stato.json` deve dire `esito: ok`, non `degradato`.
- [ ] Una prova vera dei due workflow (`editoriale-genera` con `prova`, `editoriale-shop` con `prova` e `rifai:<ID>`) dal branch: installazione di OpenCV, Gemini, foto.
- [x] **Shop, quattro ritocchi ai testi** (24/12, provati solo con testi finti):
  - scheda: porte sulla scocca e cavi integrati in righe diverse, una riga per tipo di porta; se nelle foto si vede una porta che nessun dato nomina, si chiede di aggiungerla;
  - prezzo citato nei pro e contro: col giorno in cui le schermate sono state caricate («75,99 € al 9/12/2026»), non quello del giro;
  - pagina del prezzo: la cifra non torna nel titolo; il verdetto non ripete i pro e contro; «senza portare cavi» solo dicendo per quale tipo di cavo;
  - didascalia: tempi di ricarica e prove di durata solo con la frase della scheda (`citazioni`), controllata sulle schermate.
- [ ] **Shop, prova vera coi testi nuovi** (`prova` e `rifai:<ID>`): Gemini deve rispettare i quattro ritocchi entro i tentativi.
- [x] **Prove e «Pubblica ora»:** le prove lanciate da un branch diverso da `main` arrivano senza tasti («Solo da guardare: non si pubblica»). Su `main` i tasti restano, e chi li preme pubblica davvero.
- [x] **Fatti verificati prima di pubblicare** (24/12, `verifica.mjs`): frasi, numeri, nomi e fonti citate dei testi definitivi devono avere un riscontro nell'articolo letto. `pubblica-ig.mjs` pretende `verifica: verificato` in `qa.json`, dal tasto, a orario e alle 13:30. Senza un articolo letto per intero ci si ferma prima delle slide (`senza fonte`).
- [ ] **Verifica dei fatti, prova vera:** un giro con un link e uno col solo tema, con Gemini e Telegram veri.
- [ ] **PC e verifica dei fatti:** il motore del PC non scrive `verifica` in `qa.json`, quindi i suoi caroselli non si pubblicano finché non la chiama.
- [x] **Galleria di Denis nei caroselli News** (24/12, `galleria.mjs`): prima di ogni ricerca online si provano `00 · Preparazione/Editoriale foto/<tema>` e poi `12 · Risorse/Assets/Sfondi e B-roll/Foto stock`, con gli stessi controlli. Una foto pubblicata resta ferma 30 giorni (`00 · Preparazione/_galleria-usati.json`), una solo proposta va in fondo all'ordine. Nessuna foto regge = ricerca online, poi disegno o pagina di testo.
- [ ] **Galleria, prova vera:** creare la cartella `Foto stock` con qualche foto e fare un giro con Gemini vero: voti, taglio, avviso su Telegram per le foto della cartella del tema scartate.
