#!/usr/bin/env bash
# Whisper e lettore di scritte per il pubblicatore. La usano prepara-pubblica.yml e la sua prova (pubblicatore-voce.yml): così si prova la stessa cosa.
# Uso: bash scripts/voce-pubblicatore.sh [modello...]   (di base medium e small)
set -euo pipefail
python3 -m pip install --quiet --break-system-packages faster-whisper==1.2.1 rapidocr-onnxruntime
# rapidocr porta con sé opencv-python, che vuole le librerie grafiche: resta solo quello senza schermo
python3 -m pip uninstall --quiet --yes --break-system-packages opencv-python
python3 -m pip install --quiet --break-system-packages --force-reinstall --no-deps opencv-python-headless
python3 -c 'import cv2, rapidocr_onnxruntime'
# Il modello si scarica qui e non a metà giro (29/12: la voce non è stata trascritta e il log non diceva perché). Se non arriva si va avanti senza voce.
for m in "${@:-medium small}"; do for nome in $m; do
  for pausa in 0 10 30; do
    sleep "$pausa"
    if python3 -c 'import sys; from faster_whisper import download_model; download_model(sys.argv[1])' "$nome"; then echo "[voce] modello $nome pronto"; continue 2; fi
  done
  echo "::warning::modello della voce $nome non scaricato"
done; done
