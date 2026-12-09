import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 9/12, AIDEN v3: sul runner di GitHub il Python di sistema non ha cv2 e rifiuta pip install, e il viso non veniva
// mai misurato (in silenzio). Ora tracciaViso prova un ambiente a parte (python -m venv) prima di arrendersi.
test('tracciaViso: senza cv2 e con pip rifiutato prova un venv, e se non va dà null senza rompersi', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'viso-test-'));
  const chiamate = path.join(dir, 'chiamate.txt');
  const py = path.join(dir, 'py');
  fs.writeFileSync(py, `#!/bin/bash\necho "$*" >> "${chiamate}"\nexit 1\n`, { mode: 0o755 });
  const [vecchioPy, vecchioTmp] = [process.env.PYTHON, process.env.TMPDIR];
  process.env.PYTHON = py;
  process.env.TMPDIR = dir;
  try {
    const { tracciaViso } = await import('./viso-zone.mjs');
    assert.equal(tracciaViso(path.join(dir, 'nessuno.mp4'), dir), null);
    const fatte = fs.readFileSync(chiamate, 'utf8');
    assert.match(fatte, /pip install/);
    assert.match(fatte, /-m venv/);
  } finally {
    if (vecchioPy === undefined) delete process.env.PYTHON; else process.env.PYTHON = vecchioPy;
    if (vecchioTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = vecchioTmp;
  }
});
