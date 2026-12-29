# 🖼 Misura i fotogrammi candidati per la copertina (scripts/prepara-pubblica.mjs, 29/12): nitidezza, luce, volto e scritte già nel video.
# Gira tutto qui: nessuna immagine esce dalla macchina.
#   python scripts/copertina-candidati.py <foto1.jpg> [<foto2.jpg> …]
# Stampa un JSON, una voce per foto: {"nitida", "luce", "viso": [x, y, w, h] | null, "scritte": [[x0, y0, x1, y1]], "testi": [..]}
# (misure in frazioni del fotogramma). Senza RapidOCR le scritte non si vedono: "scritte": null.
import json, os, sys
import cv2

MODELLO = os.environ.get('VISO_MODELLO') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'pc', 'rotolo', 'modelli', 'face_detection_yunet_2023mar.onnx')
try:
    from rapidocr_onnxruntime import RapidOCR
    ocr = RapidOCR()
except Exception:
    ocr = None
det = cv2.FaceDetectorYN.create(MODELLO, '', (320, 320), 0.7) if os.path.exists(MODELLO) else None
out = []
for f in sys.argv[1:]:
    img = cv2.imread(f)
    if img is None:
        out.append(None); continue
    h, w = img.shape[:2]
    grigi = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    voce = {'nitida': round(float(cv2.Laplacian(grigi, cv2.CV_64F).var()), 1), 'luce': round(float(grigi.mean()) / 255, 3), 'viso': None, 'scritte': None, 'testi': []}
    if det is not None:
        det.setInputSize((w, h))
        _, facce = det.detect(img)
        if facce is not None and len(facce):
            x, y, fw, fh = max(facce, key=lambda v: v[2] * v[3])[:4]
            voce['viso'] = [round(float(x) / w, 4), round(float(y) / h, 4), round(float(fw) / w, 4), round(float(fh) / h, 4)]
    if ocr is not None:
        righe, _ = ocr(img)
        voce['scritte'] = []
        for box, testo, sicuro in righe or []:
            if float(sicuro) < 0.6 or len(str(testo).strip()) < 2: continue
            xs, ys = [p[0] / w for p in box], [p[1] / h for p in box]
            voce['scritte'].append([round(float(v), 4) for v in (min(xs), min(ys), max(xs), max(ys))])
            voce['testi'].append(str(testo).strip())
    out.append(voce)
print(json.dumps(out, ensure_ascii=False))
