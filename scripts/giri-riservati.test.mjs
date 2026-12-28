// 🔒 doc169 e tre-reel non scrivono sorgente, file, brief, titoli o frasi in quello che GitHub mostra a tutti (28/12, repo pubblico):
// titolo del giro, `env:` degli step, log ed errori. Gli script girano davvero sotto muto.sh, con Drive, Groq, Gemini, bot e GitHub finti.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { errore, motivo } from './giro-riservato.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (f) => fs.readFileSync(path.join(ROOT, '.github/workflows', f), 'utf8');
const RISERVATI = { 'doc169.yml': ['sorgente', 'uscita', 'brief', 'musica', 'titoli', 'redazione'], 'tre-reel.yml': ['sorgente', 'brief'] };
const INPUTS = { sorgente: '01 · Da editare/Zaffiro Finto', uscita: '02 · Fatti/Zaffiro Finto', brief: 'parla del turchese', musica: 'Brano Opale', redazione: '00 · Preparazione/_redazione/Ametista' };
const SEGRETI = ['Zaffiro', 'Topazio', 'turchese', 'Opale', 'Ametista', 'rubino', 'smeraldo'];
const pulito = (testo) => { for (const s of SEGRETI) assert.ok(!testo.includes(s), `esce «${s}»:\n${testo}`); };

test('workflow: i dati riservati non passano da nessuna ${{ }} (titolo, coda, env) e ogni script gira con MUTO_SOLO', () => {
  for (const [f, campi] of Object.entries(RISERVATI)) {
    const yml = leggi(f);
    assert.doesNotMatch(yml, new RegExp(`\\$\\{\\{[^}]*inputs\\.(?:${campi.join('|')})\\b`), f);
    assert.doesNotMatch(yml, /toJSON\((github|inputs)/i, f);
    assert.match(yml, /^run-name: \$\{\{ format\('[^']+ · giro \{0\}', github\.run_number\) \}\}$/m, f);
    const script = (yml.match(/run: bash scripts\/muto\.sh node/g) || []).length;
    assert.ok(script > 0);
    assert.equal((yml.match(/ MUTO_SOLO: /g) || []).length, script, f);
  }
});

test('motivo: di un errore non previsto esce solo il tipo', () => {
  assert.equal(motivo(errore('nella cartella non c\'è un video', 'Zaffiro')), 'nella cartella non c\'è un video');
  assert.equal(motivo(Object.assign(new Error('ENOENT: no such file, open \'/x/Zaffiro.mp4\''), { code: 'ENOENT' })), 'errore ENOENT');
  assert.equal(motivo(new Error('Zaffiro')), 'errore non previsto');
  assert.equal(motivo(Object.assign(new Error('Command failed: rclone copyto gdrive:Zaffiro'), { status: 3 })), 'comando non riuscito (codice 3)');
  try { JSON.parse('Zaffiro'); } catch (e) { assert.equal(motivo(e), 'JSON non valido'); }
});

let dir;
before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'riservati-'));
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=64x36:r=5:d=70', '-f', 'lavfi', '-i', 'sine=d=70', '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '5', '-c:a', 'aac', path.join(dir, 'girato.mp4')]);
  // rclone finto: la cartella ha un video; gli errori ripetono il percorso come quello vero
  fs.writeFileSync(path.join(dir, 'rclone'), `#!/bin/bash
case "$1" in
  lsjson) [ -n "$VUOTA" ] && echo '[]' || echo '[{"Name":"Girato Topazio.mp4","Size":5}]'; exit 0;;
  copyto) case "$2" in gdrive:*.mp4) [ -n "$GUASTO" ] || { cp "${dir}/girato.mp4" "$3"; exit 0; };; gdrive:*) ;; *) case "$3" in *_registri/registro-*) cat "$2" >> "${dir}/registro.txt";; esac; exit 0;; esac;;
  lsf) exit 0;;
esac
echo "ERROR : $*: Failed to copy: Error: non riuscito" >&2; exit 3
`, { mode: 0o755 });
  // la rete: trascrizione, scelta dei momenti, bot e GitHub
  fs.writeFileSync(path.join(dir, 'rete.mjs'), `import fs from 'node:fs';
const segments = Array.from({ length: 14 }, (_, i) => ({ start: i * 5, end: i * 5 + 4.8, text: 'il rubino è fallito, non riuscito: Error: [fase] ' + i }));
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.includes('groq')) return Response.json({ segments, words: [] });
  if (u.includes('generativelanguage')) return Response.json({ candidates: [{ content: { parts: [{ text: process.env.JSON_ROTTO ? 'smeraldo' : JSON.stringify({ reel: [{ da: 0, a: 29.8, titolo: 'smeraldo fallito', gancio: 'rubino' }], titoli: [{ at: 1, dur: 5, grande: 'smeraldo fallito' }], parole: [] }) }] } }] });
  if (u.endsWith('/richiesta')) { fs.appendFileSync('${dir}/bot.txt', o.body); return Response.json({ inputs: { richiesta: 'a'.repeat(32), coda: 'c0da' } }); }
  if (u.includes('/dispatches')) { fs.appendFileSync('${dir}/github.txt', o.body); return new Response(null, { status: 204 }); }
  throw new Error('rete: ' + u);
};
`);
  fs.writeFileSync(path.join(dir, 'evento.json'), JSON.stringify({ inputs: INPUTS }));
});
after(() => { fs.rmSync(dir, { recursive: true, force: true }); for (const d of ['work/doc169', 'work/tre-reel', 'public/doc169']) fs.rmSync(path.join(ROOT, d), { recursive: true, force: true }); });

// uno step come lo scrive il workflow: le variabili sono quelle del suo `env:`
async function gira(f, script, env = {}) {
  const solo = /MUTO_SOLO: '(.*)'/.exec(leggi(f))[1];
  let log = '';
  const p = spawn('bash', ['scripts/muto.sh', 'node', `scripts/${script}`], { cwd: ROOT, env: { PATH: `${dir}:${process.env.PATH}`, HOME: dir, RUNNER_TEMP: dir, GITHUB_EVENT_PATH: path.join(dir, 'evento.json'),
    NODE_OPTIONS: `--import ${path.join(dir, 'rete.mjs')}`, MUTO_SOLO: solo, GEMINI_API_KEY: 'x', GROQ_API_KEY: 'x', NOTIFY_URL: 'https://bot.test/notify', GITHUB_REPOSITORY: 'x/y', GITHUB_TOKEN: 'g', ...env } });
  for (const s of [p.stdout, p.stderr]) s.on('data', (x) => { log += x; });
  const codice = await new Promise((ok) => p.on('close', ok));
  pulito(log);
  return { log, codice };
}

test('tre-reel: dal video ai reel in montaggio, nel log solo conteggi; il Regista parte col codice', async () => {
  const r = await gira('tre-reel.yml', 'tre-reel.mjs');
  assert.equal(r.codice, 0, r.log + fs.readFileSync(path.join(dir, 'registro.txt'), 'utf8'));
  assert.match(r.log, /^\[pubblico\] trascrizione: 14 frasi\n\[pubblico\] fatto: 1 reel su 1 in montaggio\n/);
  assert.match(fs.readFileSync(path.join(dir, 'bot.txt'), 'utf8'), /Zaffiro Finto · reel 1 smeraldo fallito.*turchese/, 'cartella e brief arrivano interi al bot');
  pulito(fs.readFileSync(path.join(dir, 'github.txt'), 'utf8'));
  assert.match(fs.readFileSync(path.join(dir, 'registro.txt'), 'utf8'), /smeraldo/, 'il registro su Drive resta completo');
});

test('doc169: scarico e titoli leggono i dati dall\'evento, nel log solo fasi e conteggi', async () => {
  const scarica = await gira('doc169.yml', 'doc169.mjs', { DOC_FASE: 'scarica' });
  assert.equal(scarica.codice, 0, scarica.log);
  assert.match(scarica.log, /^\[pubblico\] scarica: fatto in \d+ s\n/);
  const stato = JSON.parse(fs.readFileSync(path.join(ROOT, 'work/doc169/stato.json'), 'utf8'));
  assert.deepEqual([stato.sorgente, stato.uscita, stato.nome], [`${INPUTS.sorgente}/Girato Topazio.mp4`, INPUTS.uscita, 'Zaffiro Finto']);
  const titoli = await gira('doc169.yml', 'doc169.mjs', { DOC_FASE: 'titoli' });
  assert.equal(titoli.codice, 0, titoli.log);
  assert.match(titoli.log, /^\[pubblico\] trascrizione: 14 frasi\n\[pubblico\] titoli: fatto/);
});

test('errori: cartella senza video, Drive che non risponde, risposta dell\'AI rotta', async () => {
  for (const [f, s, env] of [['doc169.yml', 'doc169.mjs', { DOC_FASE: 'scarica' }], ['tre-reel.yml', 'tre-reel.mjs', {}]]) {
    const vuota = await gira(f, s, { ...env, VUOTA: '1' });
    assert.equal(vuota.codice, 1);
    assert.match(vuota.log, /^::error::\[pubblico\] nella cartella non c'è un video\./);
    const guasto = await gira(f, s, { ...env, GUASTO: '1' });
    assert.equal(guasto.codice, 1);
    assert.match(guasto.log, /^::error::\[pubblico\] comando non riuscito \(codice 3\)\./);
  }
  const rotto = await gira('tre-reel.yml', 'tre-reel.mjs', { JSON_ROTTO: '1' });
  assert.match(rotto.log, /::error::\[pubblico\] Gemini non ha risposto\./);
});
