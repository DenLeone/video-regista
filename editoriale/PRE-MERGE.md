# Editoriale v2: da fare prima del merge su `main`

Il merge è vietato finché questa lista non è chiusa. `main` è in uso subito: lo leggono i workflow e il motore caroselli del PC.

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
