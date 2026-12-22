// 17/12: con MediaPipe 1.4 le maschere arrivano (h, w, 1) e sfuma() si schiantava (np.pad con 2 coppie su 3 dimensioni):
// ritaglio della persona non riuscito, scritte davanti. Si prova la catena della maschera con mediapipe finto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ritaglio.py');
const conNumpy = spawnSync('python3', ['-c', 'import numpy']).status === 0;

const PY = `
import sys, types, importlib.util
from collections import deque
import numpy as np
for nome in ['mediapipe', 'mediapipe.tasks', 'mediapipe.tasks.python']:
    sys.modules[nome] = types.ModuleType(nome)
sys.modules['mediapipe.tasks.python'].BaseOptions = object
sys.modules['mediapipe.tasks.python'].vision = object
spec = importlib.util.spec_from_file_location('ritaglio', sys.argv[1])
r = importlib.util.module_from_spec(spec); spec.loader.exec_module(r)

h, w = 40, 30
img = np.zeros((h, w, 3), np.uint8)
for forma in [(h, w), (h, w, 1)]:
    m = np.zeros(forma, np.float32)  # come numpy_view(): float32
    m[10:30, 8:20] = 1.0
    sfondo = r.piatta(1.0 - m)
    assert sfondo.shape == (h, w), forma
    alfa = np.clip((1.0 - sfondo - 0.35) / 0.3, 0, 1)
    ultimi = deque(maxlen=3)
    for _ in range(4):
        ultimi.append(r.sfuma(alfa, 2))
    alfa = sum(ultimi) / len(ultimi)
    assert alfa.shape == (h, w) and alfa.dtype == np.float32, (forma, alfa.shape, alfa.dtype)
    persona = (alfa > 0.5).sum(axis=1)
    viso = (r.piatta(m) > 0.5).sum(axis=1)
    assert persona.shape == (h,) and viso.shape == (h,)
    rgba = np.dstack([img, (alfa * 255).astype(np.uint8)])
    assert rgba.shape == (h, w, 4) and rgba.dtype == np.uint8 and len(rgba.tobytes()) == h * w * 4
    assert alfa[20, 14] > 0.9 and alfa[0, 0] < 0.1
# la forma vecchia (3D dentro sfuma) si schianta davvero: il test non è a vuoto
try:
    r.sfuma(np.zeros((h, w, 1), np.float32), 2)
    sys.exit('sfuma doveva fallire con 3 dimensioni')
except ValueError:
    pass
print('ok')
`;

test('ritaglio.py: maschere (h, w, 1) di MediaPipe 1.4 e (h, w) arrivano fino all\'RGBA senza errori', { skip: !conNumpy && 'senza numpy' }, () => {
  const r = spawnSync('python3', ['-I', '-c', PY, SCRIPT], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'ok');
});

// ---- blackden-tahrima-v1 (18/12): contorno opzionale dentro il ritaglio dello split_scene ----
const PY_CONTORNO = `
import sys, types, importlib.util
from collections import deque
import numpy as np
for nome in ['mediapipe', 'mediapipe.tasks', 'mediapipe.tasks.python']:
    sys.modules[nome] = types.ModuleType(nome)
sys.modules['mediapipe.tasks.python'].BaseOptions = object
sys.modules['mediapipe.tasks.python'].vision = object
spec = importlib.util.spec_from_file_location('ritaglio', sys.argv[1])
r = importlib.util.module_from_spec(spec); spec.loader.exec_module(r)

# 1) gli argomenti di sempre restano identici; --contorno è un'aggiunta opzionale (e un valore sbagliato lo spegne)
base = ['a.mp4', 'o.webm', 'm.tflite', '3.2', '1.0', 'morbido']
pos, c = r.estrai_opzioni(base)
assert pos == base and c is None, (pos, c)
pos, c = r.estrai_opzioni(base + ['--contorno', '#F5B041:5'])
assert pos == base and c == (245, 176, 65, 5), (pos, c)
pos, c = r.estrai_opzioni(['a.mp4', 'o.webm', 'm.tflite', '--contorno=#ff0000:4'])
assert pos == ['a.mp4', 'o.webm', 'm.tflite'] and c == (255, 0, 0, 4), (pos, c)
for sbagliato in ['#GGGGGG:5', '#F5B041', '#F5B041:0', '#F5B041:99', 'oro:5']:
    pos, c = r.estrai_opzioni(base + ['--contorno', sbagliato])
    assert pos == base and c is None, (sbagliato, pos, c)

# 2) senza contorno l'RGBA è byte per byte quello di prima (gerarchia-3 e tutti gli altri usi non cambiano)
h, w = 60, 50
img = (np.arange(h * w * 3).reshape(h, w, 3) % 251).astype(np.uint8)
alfa = np.clip(np.linspace(-0.3, 1.3, h * w, dtype=np.float32).reshape(h, w), 0, 1)
assert r.compone(img, alfa).tobytes() == np.dstack([img, (alfa * 255).astype(np.uint8)]).tobytes()

def prova(usa_cv2):
    if not usa_cv2:
        r.cv2 = None
    H, W = 120, 160
    foto = np.full((H, W, 3), 90, np.uint8)
    a = np.zeros((H, W), np.float32)
    a[30:90, 50:110] = 1.0             # la persona
    a[10, 10] = 1.0; a[100, 140] = 1.0; a[20:22, 140:142] = 1.0   # pixel isolati di MediaPipe
    a[60, 20:48] = 1.0                 # un filamento sottile di 1 px
    pulita, b = r.pulisci_alfa(a)
    assert pulita[10, 10] == 0 and pulita[100, 140] == 0 and pulita[20, 140] == 0, 'pixel isolati rimasti'
    assert pulita[60, 30] == 0, 'filamento rimasto'
    assert pulita[60, 80] == 1.0 and b[30:90, 50:110].all(), 'la persona deve restare intera'
    out = r.contorno_rgba(foto, a, (245, 176, 65, 5))
    assert out.shape == (H, W, 4) and out.dtype == np.uint8
    al = out[..., 3].astype(int)
    # spessore: a 3 px dal bordo pieno e dorato, a 9 px trasparente; il colore è quello chiesto
    assert al[60, 50 - 3] >= 250 and tuple(out[60, 50 - 3, :3]) == (245, 176, 65), (usa_cv2, al[60, 47], out[60, 47])
    assert al[60, 50 - 9] < 20 and al[30 - 9, 80] < 20, usa_cv2
    ring = [al[60, 50 - k] for k in range(1, 6)]
    assert min(ring) >= 200, ring
    # continuo: tutto il perimetro dei lati dritti ha il contorno (niente buchi)
    assert (al[35:85, 50 - 3] > 200).all() and (al[30 - 3, 55:105] > 200).all() and (al[35:85, 110 + 2] > 200).all()
    # niente macchie dorate attorno ai pixel isolati
    assert al[10, 10] == 0 and al[100, 140] == 0 and al[60, 30] == 0
    # dentro resta il colore della persona (qui 90)
    assert tuple(out[60, 80, :3]) == (90, 90, 90) and al[60, 80] == 255
    # isola staccata (12×12 px, come una mano separata dalla maschera): sparisce dal contorno, la persona resta intera
    b2 = np.zeros((H, W), np.float32)
    b2[30:90, 50:110] = 1.0
    b2[100:112, 130:142] = 1.0
    pul2, bin2 = r.pulisci_alfa(b2)
    assert not bin2[100:112, 130:142].any() and pul2[105, 135] == 0, (usa_cv2, 'isola rimasta')
    assert bin2[30:90, 50:110].all(), (usa_cv2, 'la persona deve restare intera')
    out2 = r.contorno_rgba(foto, b2, (255, 106, 19, 5))
    assert out2[100:112, 130:142, 3].max() == 0 and out2[95:117, 125:147, 3].max() == 0, (usa_cv2, 'macchia attorno all isola')
    assert out2[60, 47, 3] >= 250 and tuple(out2[60, 47, :3]) == (255, 106, 19), usa_cv2
    # una componente grande a metà della persona (un secondo corpo) non si perde
    b3 = np.zeros((H, W), np.float32)
    b3[30:90, 20:70] = 1.0
    b3[30:90, 90:140] = 1.0
    assert r.pulisci_alfa(b3)[1][30:90, 90:140].all(), usa_cv2

prova(True)
# senza --contorno l'RGBA è quello di sempre: l'isola resta (pulisci_alfa serve solo al contorno)
isola = np.zeros((120, 160), np.float32); isola[30:90, 50:110] = 1.0; isola[100:112, 130:142] = 1.0
c = r.compone(np.full((120, 160, 3), 90, np.uint8), isola)
assert c[105, 135, 3] == 255 and c[60, 80, 3] == 255 and c[10, 10, 3] == 0
import importlib
r2 = importlib.util.module_from_spec(spec); spec.loader.exec_module(r2)
r = r2
prova(False)  # senza OpenCV (sola numpy)
print('ok')
`;

test('ritaglio.py --contorno: argomenti vecchi identici, RGBA di prima senza contorno, pulizia dei pixel isolati e bordo continuo di px pixel (con e senza OpenCV)', { skip: !conNumpy && 'senza numpy' }, () => {
  const r = spawnSync('python3', ['-I', '-c', PY_CONTORNO, SCRIPT], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.equal(r.stdout.trim(), 'ok');
});

// ---- 22/12: bordo fine (Robust Video Matting) unito a MediaPipe ----
const conCv2 = spawnSync('python3', ['-c', 'import numpy, cv2']).status === 0;
const PY_BORDO = `
import sys, types, importlib.util
import numpy as np
for nome in ['mediapipe', 'mediapipe.tasks', 'mediapipe.tasks.python']:
    sys.modules[nome] = types.ModuleType(nome)
sys.modules['mediapipe.tasks.python'].BaseOptions = object
sys.modules['mediapipe.tasks.python'].vision = object
spec = importlib.util.spec_from_file_location('ritaglio', sys.argv[1])
r = importlib.util.module_from_spec(spec); spec.loader.exec_module(r)

base = ['a.mp4', 'o.webm', 'm.tflite', '3.2', '1.0', 'morbido']
assert r.estrai_bordo(base) == (base, None)
assert r.estrai_bordo(base + ['--bordo', '/x/rvm.onnx']) == (base, '/x/rvm.onnx')
assert r.estrai_bordo(base + ['--bordo']) == (base, None)
pos, b = r.estrai_bordo(base + ['--contorno', '#F5B041:5', '--bordo', 'r.onnx'])
assert b == 'r.onnx' and r.estrai_opzioni(pos) == (base, (245, 176, 65, 5))

if sys.argv[2] == 'cv2':
    H, W = 960, 540
    vuota = lambda: np.zeros((H, W), np.float32)
    rvm = vuota(); rvm[300:900, 150:350] = 1.0
    # il bordo: MediaPipe largo 6 px (l'alone) non allarga quello di RVM
    mp = vuota(); mp[294:906, 144:356] = 1.0
    f = r.fondi(mp, rvm)
    assert f.shape == (H, W) and f.dtype == np.float32
    assert f[600, 146] < 0.05 and f[600, 353] < 0.05 and f[296, 250] < 0.05, 'alone di MediaPipe rimasto'
    assert f[600, 250] == 1.0
    # il prodotto in mano, che RVM non vede, resta intero e pieno
    mp[500:620, 350:470] = 1.0
    f = r.fondi(mp, rvm)
    assert f[505:615, 375:465].min() > 0.95, f[505:615, 375:465].min()
    # dentro la persona un buco di RVM si chiude
    buco = rvm.copy(); buco[560:600, 230:270] = 0.4
    assert r.fondi(mp, buco)[560:600, 230:270].min() > 0.95
    # quello che vede solo RVM (un ciuffo sottile) resta
    ciuffo = rvm.copy(); ciuffo[250:300, 240:243] = 0.7
    assert abs(r.fondi(mp, ciuffo)[270, 241] - 0.7) < 1e-3
    # una macchia scura sopra la testa che MediaPipe prende per capelli e RVM no: via (clip vera del 22/12, bucava le lettere giganti)
    testa = mp.copy(); testa[150:300, 200:300] = 1.0
    capelli = vuota(); capelli[150:330, 200:300] = 1.0
    assert r.fondi(testa, rvm)[200, 250] > 0.9, 'senza la classe dei capelli la macchia resta: il test non è a vuoto'
    f = r.fondi(testa, rvm, capelli)
    assert f[155:270, 205:295].max() < 0.05, f[155:270, 205:295].max()
    assert f[320, 250] == 1.0 and f[505:615, 375:465].min() > 0.95, 'capelli veri e prodotto restano'
    # ma non entra nella linea del contorno oro, che resta netta
    l = r.liscia(r.fondi(mp, ciuffo))
    assert l[270, 241] == 0 and l[600, 250] == 1.0 and l[600, 145] == 0
print('ok')
`;

test('ritaglio.py --bordo: argomenti di prima identici; il bordo è di RVM, il prodotto in mano e il dentro restano di MediaPipe', { skip: !conNumpy && 'senza numpy' }, () => {
  const r = spawnSync('python3', ['-I', '-c', PY_BORDO, SCRIPT, conCv2 ? 'cv2' : 'solo-numpy'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.equal(r.stdout.trim(), 'ok');
});

test('il bordo fine non ferma mai il ritaglio: senza modello o con RVM rotto si va di sola MediaPipe', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(SCRIPT, 'utf8');
  assert.match(src, /bordo = Bordo\(modello_bordo\)\n        except Exception as e:/);
  assert.match(src, /alfa = np\.clip\(fondi\(.*bordo\(img\).*\n                except Exception as e:[\s\S]{0,200}bordo = None/);
  const reg = fs.readFileSync(new URL('./regista.mjs', import.meta.url), 'utf8');
  assert.match(reg, /const bordo = finestreGerarchia\.length \|\| dietroKal\.length \? await modelloBordo\(\) : null;/, 'solo dove il ritaglio dura poco');
  assert.match(reg, /digest\('hex'\) !== RVM_SHA256\) throw/, 'mai un modello diverso da quello provato');
  assert.match(reg, /solo MediaPipe`\); return null; \}/);
});

test('ritaglio.py: la seconda uscita col contorno si crea solo se chiesta (nessun cambio per gerarchia-3)', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(SCRIPT, 'utf8');
  assert.match(src, /scrivi_c = None\n    if contorno:/, 'il secondo scrittore esiste solo con --contorno');
  assert.match(src, /rgba = compone\(img, alfa\)\n            scrivi\.stdin\.write\(rgba\.tobytes\(\)\)/, 'l\'uscita normale è quella di sempre');
  assert.match(src, /if scrivi_c is not None:\n                scrivi_c\.stdin\.write\(contorno_rgba\(img, alfa, contorno\)\.tobytes\(\)\)/);
  // gerarchia-3 chiama il ritaglio senza --contorno
  const reg = fs.readFileSync(new URL('./regista.mjs', import.meta.url), 'utf8');
  assert.match(reg, /\.\.\.\(finestreGerarchia\.length \? \['morbido'\] : \[\]\), \.\.\.\(conContorno \? \['--contorno', contornoArg\] : \[\]\)/);
  assert.match(reg, /const conContorno = Boolean\(contornoArg\) && finestreSplit\.some/, 'conContorno è falso se non c\'è tahrima (contornoArg nullo)');
});
