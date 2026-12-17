// Sintassi bash di ogni `run:` dei workflow (11/12, Step 2: una virgoletta non chiusa in «Dipendenze» ha fatto fallire
// lo step in 0 s e il workflow ha rilanciato il giro da solo). `bash -n` su ogni blocco, con le espressioni ${{ }}
// sostituite da una parola.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, '.github', 'workflows');

export function blocchiRun(testo) {
  const righe = testo.split('\n');
  const blocchi = [];
  for (let i = 0; i < righe.length; i++) {
    const m = /^(\s*)(?:- )?run:\s*(.*)$/.exec(righe[i]);
    if (!m) continue;
    const resto = m[2].trim();
    if (resto && !/^[|>][-+]?$/.test(resto)) { blocchi.push({ riga: i + 1, codice: resto }); continue; }
    const base = m[1].length;
    const corpo = [];
    let j = i + 1;
    for (; j < righe.length; j++) {
      const r = righe[j];
      if (r.trim() && r.length - r.trimStart().length <= base) break;
      corpo.push(r);
    }
    const rientro = Math.min(...corpo.filter((r) => r.trim()).map((r) => r.length - r.trimStart().length));
    blocchi.push({ riga: i + 1, codice: corpo.map((r) => r.slice(rientro)).join('\n') });
    i = j - 1;
  }
  return blocchi.map((b) => ({ ...b, codice: b.codice.replace(/\$\{\{[\s\S]*?\}\}/g, 'X') }));
}

test('workflow: ogni run: è bash valido', () => {
  const errori = [];
  let quanti = 0;
  for (const f of fs.readdirSync(DIR).filter((x) => /\.ya?ml$/.test(x))) {
    for (const b of blocchiRun(fs.readFileSync(path.join(DIR, f), 'utf8'))) {
      quanti += 1;
      const r = spawnSync('bash', ['-n'], { input: b.codice, encoding: 'utf8' });
      if (r.status !== 0) errori.push(`${f}:${b.riga} ${r.stderr.trim().split('\n')[0]}`);
    }
  }
  assert.ok(quanti > 50, `trovati solo ${quanti} blocchi run`);
  assert.deepEqual(errori, []);
});

test('la guardia trova una virgoletta non chiusa', () => {
  const [b] = blocchiRun('    steps:\n      - name: x\n        run: |\n          echo "aperta\n          echo ok\n      - name: y\n');
  assert.notEqual(spawnSync('bash', ['-n'], { input: b.codice, encoding: 'utf8' }).status, 0);
});

// Denis 11/12: l'elenco del bot in sottofondo si aspetta fino alla fine vera prima di chiudere il job (mai troncato),
// e il suo registro intero (errori compresi) va su Drive, nel log pubblico solo numeri
test('regista.yml: elenco del bot in sottofondo aspettato col PID e registro su Drive', () => {
  const y = fs.readFileSync(path.join(DIR, 'regista.yml'), 'utf8');
  assert.match(y, /echo "\$!" > "\$RUNNER_TEMP\/elenco-bot\.pid"/);
  const passo = y.slice(y.indexOf('- name: Elenco per il bot (in sottofondo)'), y.indexOf('- name: Conserva piano e note'));
  assert.match(passo, /if: always\(\)/);
  assert.match(passo, /elenco-bot\.fatto/); // 17/12: niente tail --pid (zombie nel container), si guarda .fatto e lo stato del processo
  assert.ok(!/tail --pid/.test(passo));
  assert.ok(!/-ge 180/.test(passo), 'niente tetto che tronca');
  assert.match(passo, /righe di errore/);
  assert.match(passo, /rclone copyto "\$RUNNER_TEMP\/elenco-bot\.txt"/);
  assert.ok(!/cat "\$RUNNER_TEMP\/elenco-bot\.txt"/.test(passo), 'mai il registro intero nel log pubblico');
  assert.ok(y.indexOf('- name: Elenco per il bot (in sottofondo)') > y.indexOf('- name: Monta'), 'dopo Monta');
});
