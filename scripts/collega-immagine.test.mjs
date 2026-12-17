// 17/12: «ffmpeg -filters | grep -q» sotto «set -o pipefail» dava arnndn assente per SIGPIPE.
// Il test controlla che lo script e i workflow non rimettano una pipe con grep -q, e che i filtri si salvino prima.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const leggi = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('collega-immagine.sh: nessuna pipe verso grep -q (SIGPIPE con pipefail)', () => {
  const s = leggi('scripts/collega-immagine.sh').split('\n').filter((r) => !r.trim().startsWith('#'));
  const pipe = s.filter((r) => /\|\s*grep\s+-[A-Za-z]*q/.test(r));
  assert.deepEqual(pipe, []);
});

test('installa-strumenti.sh e regista.yml: nessun «| grep -q» sui comandi con molto output', () => {
  assert.doesNotMatch(leggi('scripts/installa-strumenti.sh'), /fc-list[^\n]*\|\s*grep\s+-[A-Za-z]*q/);
  assert.doesNotMatch(leggi('.github/workflows/regista.yml'), /rclone lsf[^\n]*\|\s*grep\s+-qx/);
});

test('collega-immagine.sh: con un ffmpeg che scrive tanto e filtri presenti non dà falsi errori', () => {
  // ffmpeg finto: elenca arnndn per primo e poi migliaia di righe, come quello vero
  const script = `
set -euo pipefail
ffmpeg() { printf ' ... arnndn         A->A\\n'; seq 1 200000; printf ' ... ass A->A\\n'; }
filtri=$(ffmpeg -hide_banner -filters 2>/dev/null || true)
grep -Eq '(^|[[:space:]])arnndn([[:space:]]|$)' <<<"$filtri"
grep -Eq '(^|[[:space:]])ass([[:space:]]|$)' <<<"$filtri"
echo ok`;
  assert.equal(execFileSync('bash', ['-c', script], { encoding: 'utf8' }).trim(), 'ok');
  // e la forma vecchia, con il grep che esce subito, fallisce davvero: il test non è a vuoto
  const vecchia = script.replace(/filtri=.*\n/, '').replace(/<<<"\$filtri"/g, '').replace(/grep -Eq/g, 'ffmpeg -hide_banner -filters | grep -Eq');
  assert.throws(() => execFileSync('bash', ['-c', vecchia], { stdio: 'pipe' }));
});

test('Dockerfile: la GitHub CLI è nell\'immagine (il rilancio dei workflow la chiama)', () => {
  assert.match(leggi('.github/docker/Dockerfile'), /GH_VERSION[\s\S]*gh --version/);
});

test('regista.yml: l\'attesa dell\'elenco per il bot ha un tetto e non usa tail --pid', () => {
  const y = leggi('.github/workflows/regista.yml');
  assert.doesNotMatch(y, /^\s*tail --pid=/m);
  assert.match(y, /al massimo 300 s/);
});
