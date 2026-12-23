# Editoriale v2: da fare prima del merge su `main`

Il merge è vietato finché questa lista non è chiusa. `main` è in uso subito: lo leggono i workflow e il motore caroselli del PC.

- [ ] **Motore caroselli del PC** (`aiden-pc-agent/lib/carosello-locale.mjs`, altro repo): chiama `renderMod.totalePagine` e `renderMod.paginaDi`, che in `render.mjs` non ci sono (mancavano già in `main` prima di questo branch). Va portato sull'interfaccia v2: una slide = una pagina.
- [ ] **PC, strumento foto:** Python 3 con `pip install numpy opencv-python-headless` e il modello `pc/rotolo/modelli/face_detection_yunet_2023mar.onnx`. L'agente copia solo `editoriale/`, `motion/bdm/vendor` e `scripts/cartelle.mjs`: aggiungere il modello, oppure indicarlo con `VISO_MODELLO`. Senza, il giro si ferma con «OpenCV non disponibile».
- [ ] **PC, modello locale:** provare che riesca a rispettare le regole nuove di `scrittura.mjs` entro i suoi tentativi (non usa il revisore di `chiediScaletta`).
- [ ] Una prova vera dei due workflow (`editoriale-genera` con `prova`, `editoriale-shop`) dal branch: installazione di OpenCV, Gemini, foto.
