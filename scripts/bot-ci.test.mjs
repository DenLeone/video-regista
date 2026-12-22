// Guardia del check «bot» (11/12, Step 2). Dopo la #63 il bot è caduto su main: un modulo importato (di passaggio)
// da regista.mjs voleva zod, e bot.yml partiva solo per telegram/**. Qui si calcola il vero grafo degli import di
// telegram/ e si controlla che bot.yml lo copra tutto, sulle PR e su main, e che su main pubblichi quando cambia
// un file che finisce nel Worker.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BOT = fs.readFileSync(path.join(ROOT, '.github/workflows/bot.yml'), 'utf8');

// ogni stringa con un percorso relativo che esiste (import statici, dinamici e `const MOD = '../stili/x.ts'`)
function grafo(cartelle) {
  const visti = new Set();
  const pila = [];
  const aggiungi = (f) => { if (!visti.has(f) && fs.existsSync(f) && fs.statSync(f).isFile()) { visti.add(f); pila.push(f); } };
  for (const d of cartelle) for (const f of fs.readdirSync(path.join(ROOT, d), { recursive: true })) if (/\.(ts|mjs|js)$/.test(f)) aggiungi(path.join(ROOT, d, f));
  while (pila.length) {
    const f = pila.pop();
    if (!/\.(ts|mjs|js)$/.test(f)) continue;
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/['"](\.{1,2}\/[^'"\s]+)['"]/g)) {
      let p = path.resolve(path.dirname(f), m[1]);
      if (!path.extname(p)) for (const e of ['.ts', '.mjs', '.js']) if (fs.existsSync(p + e)) { p += e; break; }
      aggiungi(p);
    }
  }
  return [...visti].map((f) => path.relative(ROOT, f).split(path.sep).join('/')).filter((r) => !r.startsWith('telegram/'));
}

const percorsi = (evento) => {
  const m = new RegExp(`\\n  ${evento}:\\n(?:    .*\\n)*?    paths: \\[([^\\]]+)\\]`).exec(BOT);
  assert.ok(m, `bot.yml: niente paths per ${evento}`);
  return m[1].split(',').map((x) => x.trim().replace(/^'|'$/g, ''));
};
const globRe = (g) => new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]*').replace(/§/g, '.*')}$`);
const coperto = (f, globs) => globs.some((g) => globRe(g).test(f));

test('bot.yml: il check parte su PR e su main per ogni file che il bot importa', () => {
  const pr = percorsi('pull_request');
  assert.deepEqual(percorsi('push'), pr, 'push e pull_request con gli stessi percorsi');
  const usati = grafo(['telegram/src', 'telegram/test']);
  assert.ok(usati.includes('scripts/regista.mjs') && usati.includes('stili/moduli.ts'), 'il grafo deve vedere regista.mjs e il modulo che ha rotto main');
  const fuori = usati.filter((f) => !coperto(f, pr));
  assert.deepEqual(fuori, [], `file importati dal bot fuori dai percorsi di bot.yml: ${fuori.join(', ')}`);
});

test('bot.yml: su PR solo il check (copia pulita), la pubblicazione solo fuori dalle PR e dopo il check', () => {
  assert.match(BOT, /controlla:[\s\S]*?run: bash scripts\/bot-check\.sh/);
  const pubblica = BOT.slice(BOT.indexOf('\n  pubblica:'));
  assert.match(pubblica, /needs: controlla/);
  assert.match(pubblica, /if: github\.event_name != 'pull_request'/);
  assert.ok(!/wrangler/.test(BOT.slice(BOT.indexOf('\n  controlla:'), BOT.indexOf('\n  pubblica:'))), 'niente Cloudflare nel check');
});

test('bot.yml: su main ripubblica quando cambia un file che finisce nel Worker', () => {
  const re = new RegExp(/grep -qE '([^']+)'/.exec(BOT)[1].replace(/\\\\/g, '\\'));
  const worker = grafo(['telegram/src']);
  const persi = worker.filter((f) => !re.test(f));
  assert.deepEqual(persi, [], `file del Worker che non fanno ripubblicare: ${persi.join(', ')}`);
  assert.ok(re.test('telegram/src/index.ts') && re.test('.github/workflows/bot.yml'));
  assert.ok(!re.test('scripts/regista.mjs'), 'regista.mjs non entra nel Worker: solo check');
});

test('scripts/bot-check.sh: copia pulita senza node_modules, stessi comandi del bot', () => {
  const s = fs.readFileSync(path.join(ROOT, 'scripts/bot-check.sh'), 'utf8');
  assert.match(s, /git ls-files -z -co --exclude-standard/);
  assert.match(s, /node_modules nella copia pulita/);
  assert.match(s, /tsc -p telegram\/tsconfig\.json --noEmit/);
  assert.match(s, /--test telegram\/test\/\*\.test\.ts/);
  assert.match(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'), /"app:check": "bash scripts\/bot-check\.sh"/);
});

test('wrangler.toml: i log del Worker sono accesi e senza la parte dopo «?» degli indirizzi (lì passano le chiavi)', () => {
  assert.match(fs.readFileSync(path.join(ROOT, 'telegram/wrangler.toml'), 'utf8'), /\n\[observability\]\nenabled = true\nredact_query_string = true\n/);
});
