// «unisci» in anticipo (16/12): aspetta i job «pezzo» prima di riunire; il workflow lo fa partire dopo «monta».
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { aspettaPezzi, elencaJobsGiro, pezziFiniti } from './attesa-pezzi.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const job = (name, status) => ({ name, status });

// orologio finto: dormi() fa avanzare il tempo, niente attese vere
function orologio() {
  let t = 0;
  return { ora: () => t, dormi: async (ms) => { t += ms; }, dormite: () => t };
}

test('pezziFiniti conta solo i job «pezzo (i)»', () => {
  const r = pezziFiniti([job('monta', 'completed'), job('pezzo (0)', 'completed'), job('pezzo (1)', 'in_progress'), job('unisci', 'in_progress')]);
  assert.deepEqual(r, { quanti: 2, finiti: 1 });
  assert.deepEqual(pezziFiniti(null), { quanti: 0, finiti: 0 });
});

test('aspetta finché tutti i pezzi sono finiti (anche falliti: completed)', async () => {
  const o = orologio();
  const risposte = [
    [job('pezzo (0)', 'in_progress'), job('pezzo (1)', 'queued')],
    [job('pezzo (0)', 'completed'), job('pezzo (1)', 'in_progress')],
    [job('pezzo (0)', 'completed'), job('pezzo (1)', 'completed')],
  ];
  let n = 0;
  const a = await aspettaPezzi({ elenca: async () => risposte[n++], dormi: o.dormi, ora: o.ora, limiteMs: 60_000, passoMs: 10_000 });
  assert.equal(a.esito, 'finiti');
  assert.equal(n, 3);
  assert.equal(a.ms, 20_000);
});

test("un errore dell'API non fa riunire prima: si riprova", async () => {
  const o = orologio();
  let n = 0;
  const a = await aspettaPezzi({
    elenca: async () => { n++; if (n < 4) throw new Error('HTTP 502'); return [job('pezzo (0)', 'completed')]; },
    dormi: o.dormi, ora: o.ora, limiteMs: 600_000,
  });
  assert.equal(a.esito, 'finiti');
  assert.equal(a.errori, 3);
});

test('limite di tempo: esce e riunisce quello che c\'è (giro normale se manca un pezzo)', async () => {
  const o = orologio();
  const a = await aspettaPezzi({ elenca: async () => [job('pezzo (0)', 'in_progress')], dormi: o.dormi, ora: o.ora, limiteMs: 55 * 60_000 });
  assert.equal(a.esito, 'tempo');
  assert.ok(o.dormite() >= 55 * 60_000 - 10_000 && o.dormite() <= 55 * 60_000);
});

test('nessun job «pezzo»: non aspetta per niente', async () => {
  const o = orologio();
  const a = await aspettaPezzi({ elenca: async () => [job('monta', 'completed')], dormi: o.dormi, ora: o.ora, limiteMs: 60_000 });
  assert.equal(a.esito, 'nessun pezzo');
  assert.ok(o.dormite() <= 20_000);
});

test('elencaJobsGiro chiede i job del tentativo giusto col token dei pezzi', async () => {
  let chiesto = null;
  const fetchFinto = async (url, opts) => { chiesto = { url, opts }; return { ok: true, json: async () => ({ jobs: [job('pezzo (0)', 'completed')] }) }; };
  const jobs = await elencaJobsGiro({ GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '42', GITHUB_RUN_ATTEMPT: '2', PEZZI_TOKEN: 't' }, fetchFinto);
  assert.equal(chiesto.url, 'https://api.github.com/repos/o/r/actions/runs/42/attempts/2/jobs?per_page=100');
  assert.equal(chiesto.opts.headers.authorization, 'Bearer t');
  assert.equal(jobs.length, 1);
  await assert.rejects(elencaJobsGiro({ GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '1' }, async () => ({ ok: false, status: 403 })), /HTTP 403/);
});

test('regista.yml: «unisci» parte dopo «monta» (non dopo i pezzi) e aspetta i pezzi in regista.mjs', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'regista.yml'), 'utf8');
  const unisci = yml.slice(yml.indexOf('\n  unisci:'));
  assert.match(unisci, /^\s+needs: \[monta\]$/m);
  assert.match(unisci, /ATTENDI_PEZZI: '1'/);
  assert.match(unisci, /PEZZI_TOKEN: \$\{\{ github\.token \}\}/);
  const minuti = Number(/timeout-minutes: (\d+)/.exec(unisci)[1]);
  assert.ok(minuti >= 45 + 25, `timeout di unisci (${minuti}) troppo corto per aspettare i pezzi`);
  // l'attesa sta prima di scaricare i pezzi: riunire pezzi a metà vorrebbe dire rifare tutto il render su una macchina
  const reg = fs.readFileSync(path.join(ROOT, 'scripts', 'regista.mjs'), 'utf8');
  const ramo = reg.slice(reg.indexOf('} else if (UNISCI) {'));
  assert.ok(ramo.indexOf('aspettaPezzi(') > 0 && ramo.indexOf('aspettaPezzi(') < ramo.indexOf('scaricaPezziDelGiro('));
});
