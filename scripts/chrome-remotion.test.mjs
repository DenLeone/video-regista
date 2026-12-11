// chrome-remotion.sh (11/12, Step 3): il Chrome di Remotion va in cache dopo il primo scarico e si rimette dopo npm ci.
// `npx` finto: simula «remotion browser ensure» (qui la rete è chiusa), nessuno scarico vero.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'chrome-remotion.sh');
const BIN = 'chrome-headless-shell/linux64/chrome-headless-shell';

function ambiente(npxRiesce) {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-rem-'));
  fs.mkdirSync(path.join(t, 'fb'));
  fs.writeFileSync(path.join(t, 'fb', 'npx'), npxRiesce
    ? `#!/bin/bash\nmkdir -p "$REMOTION_DIR/chrome-headless-shell/linux64" && echo bin > "$REMOTION_DIR/${BIN}"\n`
    : '#!/bin/bash\nexit 1\n', { mode: 0o755 });
  const lancia = () => spawnSync('bash', [SCRIPT], { encoding: 'utf8', env: { ...process.env, PATH: `${path.join(t, 'fb')}:${process.env.PATH}`, CHROME_CACHE_DIR: path.join(t, 'cache'), REMOTION_DIR: path.join(t, 'nm', '.remotion') } });
  return { t, lancia };
}

test('chrome-remotion: primo giro scarica e mette in cache, il secondo lo rimette senza scaricare', () => {
  const { t, lancia } = ambiente(true);
  try {
    const a = lancia();
    assert.equal(a.status, 0);
    assert.match(a.stdout, /scaricato e messo in cache/);
    assert.ok(fs.existsSync(path.join(t, 'cache', BIN)));
    fs.rmSync(path.join(t, 'nm'), { recursive: true }); // npm ci svuota node_modules
    fs.writeFileSync(path.join(t, 'fb', 'npx'), '#!/bin/bash\nexit 1\n', { mode: 0o755 }); // uno scarico ora fallirebbe
    const b = lancia();
    assert.equal(b.status, 0);
    assert.match(b.stdout, /dalla cache/);
    assert.ok(fs.existsSync(path.join(t, 'nm', '.remotion', BIN)));
  } finally { fs.rmSync(t, { recursive: true, force: true }); }
});

test('chrome-remotion: se lo scarico non riesce non ferma il giro (uscita 0, avviso)', () => {
  const { t, lancia } = ambiente(false);
  try {
    const r = lancia();
    assert.equal(r.status, 0);
    assert.match(r.stdout, /::warning::/);
    assert.ok(!fs.existsSync(path.join(t, 'cache')));
  } finally { fs.rmSync(t, { recursive: true, force: true }); }
});
