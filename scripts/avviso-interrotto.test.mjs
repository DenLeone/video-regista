// 28/12: 4 giri tra l'1 e il 15/12 si sono fermati a 45 minuti senza una riga nel log e senza un avviso; il bot che non risponde per
// qualche secondo faceva fallire il giro. Qui: il log esce in diretta, l'avviso parte una volta sola, i tentativi hanno l'attesa che raddoppia.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const YML = fs.readFileSync(path.join(ROOT, '.github/workflows/regista.yml'), 'utf8');

async function mondo(t, risposte = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'interrotto-'));
  const visti = [];
  const server = http.createServer((q, r) => {
    let corpo = ''; q.on('data', (x) => { corpo += x; }); q.on('end', () => {
      const stato = risposte.shift() || 200;
      visti.push({ url: q.url, stato, corpo });
      r.writeHead(stato, { 'content-type': 'application/json' }).end(stato === 200 ? '{"codice0000000000a":{"cartella":"Prova"}}' : '');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const bin = path.join(dir, 'bin'); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'rclone'), '#!/bin/sh\necho "$@" >> "$RUNNER_TEMP/rclone.txt"\n', { mode: 0o755 });
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const env = { PATH: `${bin}:${process.env.PATH}`, HOME: dir, RUNNER_TEMP: dir, NOTIFY_URL: `http://127.0.0.1:${server.address().port}/notify`, NOTIFY_TOKEN: 'x' };
  const gira = (cmd, args, { extra = {}, stdin = null, riga = () => {} } = {}) => new Promise((ok) => {
    const p = spawn(cmd, args, { cwd: ROOT, env: { ...env, ...extra }, stdio: [stdin == null ? 'ignore' : 'pipe', 'pipe', 'pipe'] }); // senza stdin niente pipe: uno script che esce subito la chiudeva (EPIPE su GitHub)
    let log = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', (x) => { log += x; riga(String(x)); });
    p.on('close', (uscita) => ok({ uscita, log })); p.stdin?.end(stdin);
  });
  return { dir, visti, gira };
}

test('muto.sh: le fasi escono subito, non alla fine', async (t) => {
  const m = await mondo(t);
  let quando = 0;
  await m.gira('bash', ['scripts/muto.sh', 'bash', '-c', 'echo "[fase] uno"; sleep 1.5; echo "[fase] due"'], { riga: (x) => { if (!quando && x.includes('uno')) quando = Date.now(); } });
  assert.ok(Date.now() - quando > 1000, `la prima riga è arrivata solo ${Date.now() - quando} ms prima della fine`);
});

test('montaggio interrotto senza esito: al bot il nome e l\'ultima fase, nel log pubblico nessuno dei due', async (t) => {
  const m = await mondo(t);
  fs.mkdirSync(path.join(m.dir, 'registri'));
  fs.writeFileSync(path.join(m.dir, 'registri', 'registro-regista-1.txt'), '[regista] [fase] 📥 Scarico\n[regista] [fase] 🎬 Render: Zaffiro\n[regista] altro\n');
  fs.writeFileSync(path.join(m.dir, 'richiesta.env'), "export CARTELLA='Zaffiro'\n");
  const { uscita, log } = await m.gira('bash', ['scripts/montaggio-interrotto.sh']);
  assert.equal(uscita, 0);
  const esito = JSON.parse(m.visti[0].corpo);
  assert.equal(esito.tipo, 'esito'); assert.equal(esito.ok, false); assert.equal(esito.nome, 'Zaffiro');
  assert.match(esito.testo, /Ultima fase: 🎬 Render: Zaffiro/);
  assert.ok(!log.includes('Zaffiro'), log);
  assert.match(fs.readFileSync(path.join(m.dir, 'rclone.txt'), 'utf8'), /copyto .*registro-regista-1\.txt gdrive:12 · Risorse\/_registri\/registro-regista-1\.txt/);
});

test('se il Regista ha già detto l\'esito, niente secondo avviso', async (t) => {
  const m = await mondo(t);
  fs.writeFileSync(path.join(m.dir, 'regista-avvisato'), '');
  await m.gira('bash', ['scripts/montaggio-interrotto.sh']);
  assert.equal(m.visti.length, 0);
});

test('avvisa-bot.sh: riprova su 503, non sul 401; mai un errore per chi chiama', async (t) => {
  const m = await mondo(t, [503, 200, 401]);
  const bene = await m.gira('bash', ['scripts/avvisa-bot.sh'], { stdin: '{"a":1}' });
  assert.deepEqual(m.visti.map((v) => [v.stato, v.corpo]), [[503, '{"a":1}'], [200, '{"a":1}']]);
  assert.deepEqual(bene, { uscita: 0, log: '' });
  const male = await m.gira('bash', ['scripts/avvisa-bot.sh'], { stdin: '{}' });
  assert.equal(m.visti.length, 3);
  assert.equal(male.uscita, 0); assert.match(male.log, /non arrivato \(HTTP 401\)/);
});

test('richiesta: quattro 502 e un 429 di fila non fermano più il giro; un 401 si ferma subito e dice cosa controllare', async (t) => {
  const evento = (m) => { const f = path.join(m.dir, 'e.json'); fs.writeFileSync(f, '{"inputs":{"richiesta":"codice0000000000a"}}'); return { GITHUB_EVENT_PATH: f, RICHIESTA_ATTESA_MS: '1' }; };
  const m = await mondo(t, [502, 502, 429, 502, 502]);
  const r = await m.gira(process.execPath, ['scripts/richiesta.mjs', 'leggi'], { extra: evento(m) });
  assert.equal(r.uscita, 0, r.log); assert.equal(m.visti.length, 6);
  const n = await mondo(t, [401]);
  const k = await n.gira(process.execPath, ['scripts/richiesta.mjs', 'leggi'], { extra: evento(n) });
  assert.equal(k.uscita, 1); assert.equal(n.visti.length, 1);
  assert.match(k.log, /HTTP 401: NOTIFY_TOKEN non è quello del bot/);
  const giu = await m.gira(process.execPath, ['scripts/richiesta.mjs', 'leggi'], { extra: { ...evento(m), NOTIFY_URL: 'http://127.0.0.1:59999/segreto/notify' } });
  assert.equal(giu.uscita, 1); assert.match(giu.log, /ECONNREFUSED/); assert.ok(!giu.log.includes('segreto'), 'mai l\'indirizzo del bot nel log');
});

test('regista.yml: lo step si ferma prima del job (se no GitHub lo segna «annullato» e nessuno avvisa) e l\'avviso sta in monta e unisci', () => {
  const minuti = (s) => Number(/timeout-minutes: (\d+)/.exec(s)[1]);
  for (const [job, id] of [['monta', 'monta'], ['unisci', 'riunisce']]) {
    const j = YML.slice(YML.indexOf(`\n  ${job}:\n`));
    const passo = j.slice(j.indexOf(`        id: ${id}\n`));
    assert.ok(minuti(passo) + 10 <= minuti(j), `${job}: ${minuti(passo)} contro ${minuti(j)}`);
    assert.match(j, new RegExp(`if: failure\\(\\) && steps\\.${id}\\.outcome == 'failure'\\n[\\s\\S]*?montaggio-interrotto\\.sh`));
  }
  assert.ok(YML.indexOf('"${ferma:-}" = "manca" ]; then\n            if [ -n "$NOTIFY_URL"') < YML.indexOf('manda_elenco() {'), 'cartella assente: prima l\'errore, poi l\'elenco');
});
