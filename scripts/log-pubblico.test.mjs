// 🔒 pubblica, editoriale-pubblica ed editoriale-genera non scrivono nomi, titoli o testi nel log pubblico (28/12).
// Gli script girano davvero, con rclone e bot finti, e si guarda tutto quello che uscirebbe. Nomi inventati.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { perLog } from './log-pubblico.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOME = 'Zaffiro Finto', TESTO = 'didascalia inventata di prova';
const leggi = (f) => fs.readFileSync(path.join(ROOT, '.github/workflows', f), 'utf8');

test('i dati riservati non passano mai da una ${{ }}: GitHub stamperebbe il valore', () => {
  for (const [f, campi] of [['pubblica.yml', 'dati'], ['editoriale-pubblica.yml', 'cartella'], ['editoriale-genera.yml', 'tema|testo|reel_collegato']]) {
    assert.doesNotMatch(leggi(f), new RegExp(`\\$\\{\\{[^}]*inputs\\.(?:${campi})\\b`), f);
    assert.doesNotMatch(leggi(f), /^run-name:/m, f);
  }
});

test('perLog: via comandi, percorsi, pezzi di JSON e testi tra virgolette', () => {
  assert.equal(perLog(Object.assign(new Error(`Command failed: rclone cat gdrive:x/${NOME}\nboh`), { status: 3 })), 'comando non riuscito (codice 3)');
  try { JSON.parse(NOME); } catch (e) { assert.equal(perLog(e), 'JSON non valido'); }
  assert.equal(perLog(new Error(`cifra finale «${NOME}» diversa da «${NOME}`)), 'cifra finale «…» diversa da «…»');
  assert.equal(perLog(new Error('stato Instagram: 400 permesso scaduto')), 'stato Instagram: 400 permesso scaduto');
});

// rclone finto: `caso` risponde come serve, tutto il resto fallisce scrivendo il percorso su stderr come quello vero
async function gira(comando, inputs, { env = {}, caso = '' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'log-pubblico-')), avvisi = [];
  fs.writeFileSync(path.join(dir, 'rclone'), `#!/bin/bash\ncase "$*" in\n${caso}\nesac\necho "ERROR : $*: directory not found" >&2; exit 3\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'evento.json'), JSON.stringify({ inputs }));
  const srv = http.createServer((q, r) => { let t = ''; q.on('data', (d) => { t += d; }); q.on('end', () => { avvisi.push(t); r.end('{}'); }); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  try {
    const p = spawn(comando[0], comando.slice(1), { cwd: dir, env: { PATH: `${dir}:${process.env.PATH}`, HOME: dir, GITHUB_EVENT_PATH: path.join(dir, 'evento.json'), NOTIFY_URL: `http://127.0.0.1:${srv.address().port}/notify`, RUN_URL: 'https://esempio.it/1', ...env } });
    let log = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { log += d; });
    const codice = await new Promise((ok) => p.on('close', ok));
    return { log, codice, avvisi: avvisi.join('\n') };
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
const pulito = (log) => { for (const x of [NOME, TESTO, 'Zaffiro']) assert.ok(!log.includes(x), `nel log c'è un dato riservato:\n${log}`); };
const dati = JSON.stringify({ nonce: 'n1', nome: NOME, file: `${NOME}.mp4`, fileId: 'x', didascalia: TESTO, titolo: NOME, tt: true, yt: true });

test('pubblica: il video manca su Drive, il nome arriva solo al bot', async () => {
  const r = await gira([process.execPath, path.join(ROOT, 'scripts/pubblica.mjs')], { dati });
  pulito(r.log);
  assert.equal(r.codice, 1);
  assert.equal(JSON.parse(r.avvisi).nome, NOME);
});

test('pubblica: anche quando fallisce lo scarico per YouTube e TikTok', async () => {
  const r = await gira([process.execPath, path.join(ROOT, 'scripts/pubblica.mjs')], { dati }, { caso: 'lsjson*) echo "[]"; exit 0;;', env: { YT_CLIENT_ID: 'a', YT_CLIENT_SECRET: 'b', YT_REFRESH_TOKEN: 'c' } });
  pulito(r.log);
  assert.match(r.log, /YouTube: comando non riuscito \(codice 3\)/);
});

test('pubblica: l\'avviso di errore del workflow legge i dati dall\'evento', async () => {
  const run = leggi('pubblica.yml').split("Avvisa il bot dell'errore")[1].split('run: |\n')[1];
  const r = await gira(['bash', '-ec', run], { dati });
  pulito(r.log);
  assert.equal(r.codice, 0);
  assert.deepEqual([JSON.parse(r.avvisi).nonce, JSON.parse(r.avvisi).nome], ['n1', NOME]);
  // il bot non rispondeva allo script: arriva l'esito vero, non «si è fermato»; se l'aveva già ricevuto, niente
  const vero = await gira(['bash', '-ec', `mkdir work; echo '{"nonce":"n1","instagram":{"ok":true}}' > work/pubblicato.json\n${run}`], { dati });
  assert.equal(JSON.parse(vero.avvisi).instagram.ok, true);
  assert.equal((await gira(['bash', '-ec', `mkdir work; touch work/avvisato\n${run}`], { dati })).avvisi, '');
});

test('editoriale-pubblica: la cartella si legge dall\'evento e non finisce nel log', async () => {
  const cmd = [process.execPath, '--experimental-strip-types', path.join(ROOT, 'editoriale/pubblica-ig.mjs'), 'salta', '2026-01-02'];
  const manca = await gira(cmd, { cartella: NOME }, { env: { MANUALE: '1' }, caso: 'lsjson*) echo "[]"; exit 0;;' });
  pulito(manca.log);
  assert.match(manca.avvisi, new RegExp(NOME));
  const guasta = await gira(cmd, { cartella: NOME }, { env: { MANUALE: '1' }, caso: `lsjson*) echo '[{"Name":"${NOME}"}]'; exit 0;;` }); // la scrittura su Drive non riesce
  pulito(guasta.log);
  assert.match(guasta.log, /comando non riuscito \(codice 3\)/);
});
