# Editoriale v2: da fare prima del merge su `main`

Il merge è vietato finché questa lista non è chiusa. `main` è in uso subito: lo leggono i workflow e il motore caroselli del PC.

- [ ] **Motore caroselli del PC** (`aiden-pc-agent/lib/carosello-locale.mjs`, altro repo): chiama `renderMod.totalePagine` e `renderMod.paginaDi`, che in `render.mjs` non ci sono (mancavano già in `main` prima di questo branch). Va portato sull'interfaccia v2: una slide = una pagina. Manca anche `renderMod.largo`. Inoltre salta il controllo di `qa.mjs` e `verificaFoto`, e al terzo tentativo accetta una scaletta con errori: deve fermarsi.
- [ ] **PC, strumento foto:** serve Python 3. Sul PC, una volta sola:

  ```bash
  python -m pip install numpy opencv-python-headless
  ```

  Su Windows il codice usa `python`, altrove `python3`. Per un altro comando: `EDITORIALE_PYTHON`.
- [ ] **PC, modello dei volti:** `pc/rotolo/modelli/face_detection_yunet_2023mar.onnx`. L'agente copia solo `editoriale/`, `motion/bdm/vendor` e `scripts/cartelle.mjs`: far copiare anche questo file nello stesso percorso, oppure dare il percorso completo in `VISO_MODELLO`. Senza OpenCV o senza modello il giro si ferma con «OpenCV non disponibile».
- [ ] **PC, font del logo:** `TacticSansExtExd-Blk.otf` non è nel repo (è pubblico, il font ha una licenza). I workflow lo copiano da Drive, `12 · Risorse/Assets/Fonts`; il motore del PC non lo fa. Sul PC indicare la cartella che lo contiene con `EDITORIALE_FONT_DIR`. Se manca, il logo esce in Inter e `qa.json` lo dice alla voce `logo`.
- [ ] **PC, modello locale:** provare che riesca a rispettare le regole nuove di `scrittura.mjs` entro i suoi tentativi (non usa il revisore di `chiediScaletta`).
- [ ] Una prova vera dei due workflow (`editoriale-genera` con `prova`, `editoriale-shop`) dal branch: installazione di OpenCV, Gemini, foto.
