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
