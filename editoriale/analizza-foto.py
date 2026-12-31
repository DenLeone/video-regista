# 🔍 Editoriale: misure oggettive sulle foto prima di metterle in pagina (le decisioni stanno in immagini.mjs, qui solo numeri).
#   python editoriale/analizza-foto.py <foto1> [<foto2> …]             → JSON: una voce per foto (null = non si apre)
#   python editoriale/analizza-foto.py --simili <foto1> <foto2> […]    → JSON: [[i, j, distanza hash, punti in comune, quota], …]
# Volti: YuNet, lo stesso modello della pipeline video (pc/rotolo/modelli, solo letto). Tutte le misure sono frazioni della foto (0–1).
# Uscite: 3 = OpenCV (o numpy) non installato, 4 = modello dei volti assente. immagini.mjs le trasforma in errori espliciti.
import json, os, sys
try:
    import cv2
    import numpy as np
except ImportError:
    sys.exit(3)

QUI = os.path.dirname(os.path.abspath(__file__))
MODELLO = os.environ.get('VISO_MODELLO') or os.path.join(QUI, '..', 'pc', 'rotolo', 'modelli', 'face_detection_yunet_2023mar.onnx')
SOGLIA_VOLTO = 0.7
LATO = 1000  # ogni foto si misura a questo lato lungo: le soglie valgono per tutte le risoluzioni


def apri(f):
    dati = np.fromfile(f, dtype=np.uint8) if os.path.exists(f) else None
    return cv2.imdecode(dati, cv2.IMREAD_COLOR) if dati is not None and dati.size else None


def riduci(img, lato=LATO):
    h, w = img.shape[:2]
    k = lato / max(h, w)
    return cv2.resize(img, (max(1, round(w * k)), max(1, round(h * k))), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR)


def volti(img):
    h, w = img.shape[:2]
    det = cv2.FaceDetectorYN.create(MODELLO, '', (w, h), SOGLIA_VOLTO)
    _, facce = det.detect(img)
    return [] if facce is None else [[round(float(v), 4) for v in (f[0] / w, f[1] / h, f[2] / w, f[3] / h, f[14])] for f in facce]


# foto messa di lato o capovolta (31/12): dritta non mostra nessun volto, girata ne mostra uno grande e sicuro. Un volto già dritto chiude il discorso
def girata(img, dritti, trova=volti):
    if dritti:
        return 0
    for gradi, come in ((90, cv2.ROTATE_90_CLOCKWISE), (270, cv2.ROTATE_90_COUNTERCLOCKWISE), (180, cv2.ROTATE_180)):
        if any(v[4] >= .85 and v[3] >= .12 for v in trova(cv2.rotate(img, come))):
            return gradi
    return 0


# righe di scritta: gradiente → chiusura orizzontale → blocchi bassi, larghi, pieni e molto contrastati
def righe_testo(grigio):
    h, w = grigio.shape
    grad = cv2.morphologyEx(grigio, cv2.MORPH_GRADIENT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    _, bn = cv2.threshold(grad, 60, 255, cv2.THRESH_BINARY)
    unite = cv2.morphologyEx(bn, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (11, 1)))
    # componenti, non contorni esterni: una cornice (etichetta, scatola, mappa bordata) nasconderebbe tutte le scritte che ha dentro
    _, _, blocchi, _ = cv2.connectedComponentsWithStats(unite)
    righe = []
    for x, y, bw, bh, _ in blocchi[1:].tolist():
        if not (7 <= bh <= 60 and bw >= 1.8 * bh and bw >= 18):
            continue
        zona = bn[y:y + bh, x:x + bw] > 0
        pieno = zona.mean()
        # una scritta alterna tratti e vuoti: molti passaggi per riga, a differenza di un bordo o di una trama liscia
        passaggi = (np.diff(zona.astype(np.int8), axis=1) != 0).sum(axis=1).mean() / (bw / bh)
        # lo sfondo di una scritta è piatto: due toni netti
        toni = grigio[y:y + bh, x:x + bw]
        piatto = max((np.abs(toni.astype(int) - int(np.percentile(toni, q))) < 14).mean() for q in (5, 95, 50))
        if 0.25 <= pieno <= 0.92 and 1.2 <= passaggi <= 9 and piatto >= 0.38:
            righe.append([x / w, y / h, bw / w, bh / h])
    return righe


def dhash(grigio):
    p = cv2.resize(grigio, (9, 8), interpolation=cv2.INTER_AREA).astype(int)
    bit = (p[:, 1:] > p[:, :-1]).flatten()
    return ''.join(f'{int("".join("1" if b else "0" for b in bit[i:i + 4]), 2):x}' for i in range(0, 64, 4))


# dove sta il soggetto quando non ci sono volti: baricentro dei dettagli, i bordi della foto pesano meno
def fuoco(grigio):
    e = cv2.GaussianBlur(np.abs(cv2.Laplacian(grigio, cv2.CV_32F, ksize=3)), (0, 0), 25)
    h, w = e.shape
    yy, xx = np.mgrid[0:h, 0:w]
    peso = np.maximum(e - np.percentile(e, 60), 0) * np.exp(-(((xx / w - .5) / .45) ** 2 + ((yy / h - .5) / .45) ** 2) / 2)
    s = float(peso.sum())
    return [0.5, 0.5] if s <= 0 else [round(float((peso * xx).sum() / s / w), 4), round(float((peso * yy).sum() / s / h), 4)]


# quanti dettagli stanno in ognuna delle 20 fasce verticali (x) e orizzontali (y) della foto, somma 1: dice se un ritaglio tiene il soggetto
def fasce(grigio, n=20):
    e = cv2.GaussianBlur(np.abs(cv2.Laplacian(grigio, cv2.CV_32F, ksize=3)), (0, 0), 25)
    peso = np.maximum(e - np.percentile(e, 60), 0)
    s = float(peso.sum())
    quote = lambda v: [round(float(p.sum()) / s, 4) if s > 0 else round(1 / n, 4) for p in np.array_split(v, n)]
    return {'x': quote(peso.sum(axis=0)), 'y': quote(peso.sum(axis=1))}


def bordo(img):
    h, w = img.shape[:2]
    k = max(2, round(min(h, w) * 0.02))
    b = np.concatenate([img[:k].reshape(-1, 3), img[-k:].reshape(-1, 3), img[:, :k].reshape(-1, 3), img[:, -k:].reshape(-1, 3)]).astype(int)
    m = np.median(b, axis=0)
    # dove sta il prodotto su un fondo uniforme: tutto ciò che si stacca dal colore del bordo
    ys, xs = np.nonzero(cv2.morphologyEx((np.abs(img.astype(int) - m).max(axis=2) > 22).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)))
    dentro = [round(float(v), 4) for v in (xs.min() / w, ys.min() / h, (xs.max() + 1 - xs.min()) / w, (ys.max() + 1 - ys.min()) / h)] if xs.size else None
    return {'colore': [int(m[2]), int(m[1]), int(m[0])], 'uniforme': round(float((np.abs(b - m).max(axis=1) < 16).mean()), 3), 'dentro': dentro}


# barra di stato del telefono: fascia in alto (5%) col fondo piatto e segni piccoli sia a sinistra (orario) sia a destra (batteria, rete)
def barra_stato(grigio):
    h, w = grigio.shape
    if h / w < 1.6:
        return False
    f = grigio[int(h * .008):int(h * .05)]
    if f.shape[0] < 8:
        return False
    fondo = np.median(f)
    segni = np.abs(f.astype(int) - int(fondo)) > 45
    if (np.abs(f.astype(int) - int(fondo)) < 12).mean() < 0.72:
        return False
    a, c, b = segni[:, :int(w * .33)].mean(), segni[:, int(w * .36):int(w * .64)].mean(), segni[:, int(w * .67):].mean()
    alto = lambda z: (z.any(axis=1).sum() / z.shape[0]) if z.any() else 1  # segni bassi, non una forma che attraversa la fascia
    return bool(0.008 < a < 0.3 and 0.008 < b < 0.3 and alto(segni[:, :int(w * .33)]) < 0.85 and alto(segni[:, int(w * .67):]) < 0.85 and c < 0.45)


def analizza(f):
    img = apri(f)
    if img is None:
        return None
    h, w = img.shape[:2]
    p = riduci(img)
    g = cv2.cvtColor(p, cv2.COLOR_BGR2GRAY)
    righe, facce = righe_testo(g), volti(p)
    return {'w': w, 'h': h, 'volti': facce, 'girata': girata(p, facce), 'fuoco': fuoco(g), 'fasce': fasce(g), 'hash': dhash(g), 'bordo': bordo(p), 'barraStato': barra_stato(g),
            'righe': [[round(v, 4) for v in r] for r in righe[:200]],
            'testo': {'righe': len(righe), 'area': round(sum(r[2] * r[3] for r in righe), 4), 'piccole': sum(1 for r in righe if r[3] * g.shape[0] <= 22),
                      'bordi': sum(1 for r in righe if r[1] < .08 or r[1] + r[3] > .92)},
            'nitidezza': round(float(cv2.Laplacian(g, cv2.CV_64F).var()), 1), 'luce': round(float(g.mean()) / 255, 3)}


# la stessa foto anche se specchiata, ritagliata, ridimensionata o con altri colori: punti ORB in comune dentro un'unica trasformazione
def simili(file, solo_impronte=False):
    orb = cv2.ORB_create(800)
    dati = []
    for f in file:
        img = apri(f)
        if img is None:
            dati.append(None); continue
        g = cv2.cvtColor(riduci(img, 640), cv2.COLOR_BGR2GRAY)
        dati.append((int(dhash(g), 16), *orb.detectAndCompute(g, None), int(dhash(cv2.flip(g, 1)), 16)))
    fuori = []
    for i in range(len(dati)):
        for j in range(i + 1, len(dati)):
            a, b = dati[i], dati[j]
            if not a or not b:
                continue
            comuni = 0
            if not solo_impronte and a[2] is not None and b[2] is not None and len(a[1]) >= 20 and len(b[1]) >= 20:
                coppie = cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(a[2], b[2], k=2)
                buone = [m[0] for m in coppie if len(m) == 2 and m[0].distance < 0.75 * m[1].distance]
                if len(buone) >= 12:
                    _, dentro = cv2.estimateAffinePartial2D(np.float32([a[1][m.queryIdx].pt for m in buone]), np.float32([b[1][m.trainIdx].pt for m in buone]), ransacReprojThreshold=5)
                    comuni = int(dentro.sum()) if dentro is not None else 0
            minimo = max(1, min(len(a[1]), len(b[1])))
            fuori.append([i, j, min(bin(a[0] ^ x).count('1') for x in (b[0], b[3])), comuni, round(comuni / minimo, 3)])
    return fuori


# una foto rotta non fa cadere le altre: vale null, come un file che non si apre
def prova(f):
    try:
        return analizza(f)
    except cv2.error:
        return None


if __name__ == '__main__':
    arg = sys.argv[1:]
    if not os.path.exists(MODELLO):
        sys.exit(4)
    if arg[:1] == ['--chi']:  # quale Python risponde: sul PC può essere diverso da quello del terminale
        print(json.dumps({'python': sys.executable, 'versione': sys.version.split()[0], 'opencv': cv2.__version__}))
        sys.exit(0)
    print(json.dumps(simili(arg[1:], arg[0] == '--impronte') if arg[:1] in (['--simili'], ['--impronte']) else [prova(f) for f in arg]))
