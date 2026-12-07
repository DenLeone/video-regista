# Volti in fotogrammi singoli (controllo colori della LUT, scripts/lut-check.mjs): YuNet, lo stesso modello di pc/rotolo/viso.py.
#   python scripts/viso-foto.py <foto1.ppm> [<foto2.ppm> …]
# Stampa un JSON: per ogni foto il volto più grande [x, y, w, h] in frazioni del fotogramma, o null.
import json, os, sys
import cv2

MODELLO = os.environ.get('VISO_MODELLO') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'pc', 'rotolo', 'modelli', 'face_detection_yunet_2023mar.onnx')
out = []
det = None
for f in sys.argv[1:]:
    img = cv2.imread(f)
    if img is None or not os.path.exists(MODELLO):
        out.append(None); continue
    h, w = img.shape[:2]
    if det is None: det = cv2.FaceDetectorYN.create(MODELLO, '', (w, h), 0.7)
    det.setInputSize((w, h))
    _, facce = det.detect(img)
    if facce is None or not len(facce):
        out.append(None); continue
    x, y, fw, fh = max(facce, key=lambda v: v[2] * v[3])[:4]
    out.append([round(float(x) / w, 4), round(float(y) / h, 4), round(float(fw) / w, 4), round(float(fh) / h, 4)])
print(json.dumps(out))
