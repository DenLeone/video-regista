# Editoriale v2: da fare prima del merge su `main`

Il merge è vietato finché questa lista non è chiusa. `main` è in uso subito: lo leggono i workflow e il motore caroselli del PC.

- [ ] **Motore caroselli del PC** (`aiden-pc-agent/lib/carosello-locale.mjs`, altro repo): chiama `renderMod.totalePagine` e `renderMod.paginaDi`, che in `render.mjs` non ci sono (mancavano già in `main` prima di questo branch). Va portato sull'interfaccia v2: una slide = una pagina.
- [ ] **PC, strumento foto:** serve Python 3. Sul PC, una volta sola:

  ```bash
  python -m pip install numpy opencv-python-headless
  ```

  Se il comando Python del PC non è `python3`, indicarlo con `EDITORIALE_PYTHON` (su Windows di solito `python`).
- [ ] **PC, modello dei volti:** `pc/rotolo/modelli/face_detection_yunet_2023mar.onnx`. L'agente copia solo `editoriale/`, `motion/bdm/vendor` e `scripts/cartelle.mjs`: far copiare anche questo file nello stesso percorso, oppure dare il percorso completo in `VISO_MODELLO`. Senza OpenCV o senza modello il giro si ferma con «OpenCV non disponibile».
- [ ] **PC, modello locale:** provare che riesca a rispettare le regole nuove di `scrittura.mjs` entro i suoi tentativi (non usa il revisore di `chiediScaletta`).
- [ ] Una prova vera dei due workflow (`editoriale-genera` con `prova`, `editoriale-shop`) dal branch: installazione di OpenCV, Gemini, foto.
