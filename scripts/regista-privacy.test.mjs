// 🔒 regista.yml non scrive nomi di cartelle, brief, correzioni, stili scelti né file di Denis nei log (22/12, repo pubblico).
// 1) il testo del workflow: i dati riservati non passano da env, if, output, $GITHUB_ENV; 2) gli step girano davvero, con
// Drive, GitHub e bot finti, e si guarda tutto quello che finirebbe nel log: comandi, env espansi, stdout e stderr.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { dividi, gruppoGiro, RISERVATI } from './richiesta-campi.mjs';
import { daOscurare, variabili } from './richiesta.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const YML = fs.readFileSync(path.join(ROOT, '.github/workflows/regista.yml'), 'utf8');
const VARIABILI = Object.keys(variabili());

// job → step { name, id, if, env: {K: v}, run } (solo quello che serve qui: il rientro di regista.yml è fisso)
function stepDi(job) {
  const righe = YML.slice(YML.indexOf(`\n  ${job}:\n`) + 1).split('\n');
  const fine = righe.findIndex((r, i) => i > 0 && /^ {2}\S/.test(r) && !r.trim().startsWith('#'));
  const fuori = [];
  let s = null, dove = '';
  for (const r of righe.slice(0, fine < 0 ? undefined : fine)) {
    if (/^ {6}- /.test(r)) { s = { name: (/name: (.*)/.exec(r) || [])[1] || r.trim(), env: {}, run: '' }; fuori.push(s); dove = ''; continue; }
    if (!s || (/^\s*#/.test(r) && dove !== 'run')) continue;
    const k = /^ {8}([a-z-]+):\s*(.*)$/.exec(r);
    if (k) { dove = k[1]; if (dove === 'run' && k[2] !== '|') { s.run = k[2]; dove = ''; } else if (['if', 'id'].includes(dove)) s[dove] = k[2]; continue; }
    if (dove === 'run' && r.trim() && !r.startsWith(' '.repeat(10))) dove = ''; // un commento tra uno step e l'altro
    if (dove === 'run') s.run += `${r.slice(10)}\n`;
    const e = dove === 'env' && /^ {10}([A-Z0-9_]+):\s*(.*)$/.exec(r);
    if (e) s.env[e[1]] = e[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return fuori;
}
// le espressioni di GitHub usate qui sono anche JavaScript; un campo che non c'è vale ''
const vuoto = (o) => new Proxy(o, { get: (t, k) => (k in t ? (t[k] && typeof t[k] === 'object' ? vuoto(t[k]) : t[k]) : '') });
const passi = (o) => new Proxy(o, { get: (t, k) => vuoto(t[k] || { outputs: {}, outcome: '' }) });
const espandi = (testo, c) => testo.replace(/\$\{\{([\s\S]*?)\}\}/g, (_, x) => String(new Function('inputs', 'steps', 'needs', 'secrets', 'vars', 'github', 'matrix', 'strategy', 'format', 'startsWith',
  `return (${x.replace(/job-total/g, 'jobtotal')})`)(vuoto(c.inputs), passi(c.steps), vuoto(c.needs || { monta: { outputs: {} } }), vuoto(c.secrets), vuoto({}), vuoto(c.github), vuoto({ i: 0 }), vuoto({ jobtotal: 8 }),
  (f, ...a) => f.replace(/\{(\d)\}/g, (__, n) => a[n]), (a, b) => a.startsWith(b))));

test('regista.yml: i dati riservati compaiono solo nella coda dei vecchi lanci e nella condizione che li nasconde; nel titolo mai', () => {
  const riservato = new RegExp(`(?:inputs|github\\.event\\.inputs)\\.(${RISERVATI.join('|')})\\b`, 'g');
  const righe = YML.split('\n').filter((r) => !/^\s*#/.test(r));
  const fuori = righe.filter((r) => !/^run-name:/.test(r) && !/^ {2}group: regista-/.test(r)).map((r) => r.replace(/startsWith\('', inputs\.(stili|correzione)\)/g, ''));
  assert.deepEqual(fuori.filter((r) => r.match(riservato)).map((r) => r.trim().slice(0, 80)), []);
  assert.ok(!/toJSON\((github|inputs|steps|needs)/i.test(YML), 'niente contesti interi');
  // col codice titolo e coda non guardano altro
  const inizia = (r) => assert.ok(r.test(YML), String(r));
  inizia(/^run-name: \$\{\{ inputs\.richiesta && format\('regista · \{0\}\{1\}', inputs\.richiesta, /m);
  inizia(/^ {2}group: regista-\$\{\{ inputs\.coda \|\| inputs\.richiesta \|\| /m);
  // il titolo vero, coi vecchi input e col codice. Den riconosce una cartella da «regista · X · Squadra» (bot/src/arrivi.js): qui non deve scattare
  const titolo = (inputs) => espandi(/^run-name: (.*)$/m.exec(YML)[1], { inputs, steps: {}, secrets: {}, github: { run_id: '77' } });
  const tutto = { cartella: NOME, archivio: ALTRA, brief: BRIEF, correzione: CORREZIONE };
  assert.equal(titolo(tutto), 'regista · senza codice');
  assert.equal(titolo({ ...tutto, chi: 'Aiden' }), 'regista · Aiden · senza codice');
  assert.doesNotMatch(titolo({ ...tutto, chi: 'Squadra' }), / · Squadra$/);
  assert.equal(titolo({ richiesta: 'abc', chi: 'Claude' }), 'regista · abc · Claude');
  assert.equal(titolo({ azione: 'elenco' }), 'regista');
  // la coda: col codice mai nomi; coi vecchi input resta la cartella (non montarla due volte insieme), mai il brief
  const coda = (inputs) => espandi(/^ {2}group: (.*)$/m.exec(YML)[1], { inputs, steps: {}, secrets: {}, github: { run_id: '77' } });
  assert.equal(coda({ richiesta: 'abc', coda: 'c0da' }), 'regista-c0da');
  assert.equal(coda({ ...tutto, azione: 'monta' }), `regista-${NOME}`);
  assert.equal(coda({ ...tutto, azione: 'render', secondi: '20' }), 'regista-prova-77');
  // nessuna variabile riservata in env (di step o in $GITHUB_ENV), né output coi nomi
  // (`steps.archivio.outcome` è solo «success» o «failure»)
  const inEnv = new RegExp(`^\\s+(${VARIABILI.join('|')}): (?!.*\\.outcome \\}\\})|echo "(${VARIABILI.join('|')})[=<]|outputs\\.(cartella_nuova|errore|pezzi_cartella)`);
  assert.deepEqual(righe.filter((r) => inEnv.test(r)).map((r) => r.trim().slice(0, 80)), []);
  for (const [job, quali] of [['pezzo', 'CARTELLA BRIEF_EXTRA STYLE_ID'], ['unisci', 'CARTELLA BRIEF_EXTRA STYLE_ID']]) {
    assert.equal(stepDi(job).find((s) => s.id === 'richiesta').run, `node scripts/richiesta.mjs leggi ${quali}`, `${job}: niente file, foto o correzione`);
  }
});

test('campi: riservati da una parte, il resto in chiaro; correzione e confronto restano su una macchina', () => {
  const { dati, pubblici } = dividi({ cartella: 'Prova', brief: '', correzione: 'taglia', origine: '98', ai: '', macchine: '8', da_zero: true });
  assert.deepEqual(dati, { cartella: 'Prova', correzione: 'taglia' });
  assert.deepEqual(pubblici, { origine: '98', ai: '', macchine: '1', da_zero: 'true' });
  assert.equal(dividi({ cartella: 'Prova', macchine: '8' }).pubblici.macchine, '8');
  assert.equal(variabili({ brief: 'B', formato_uscita: '4:3' }).BRIEF_EXTRA, 'B. Formato: 4:3');
  assert.equal(variabili({ brief: 'B' }).BRIEF_EXTRA, 'B');
  assert.deepEqual(daOscurare(['Nome Lungo', '2026', 'ab', 'riga uno\nriga due', '97']), ['Nome Lungo', 'riga uno', 'riga due']);
  // la coda: stesse regole di `concurrency` per i vecchi input
  assert.equal(gruppoGiro({ cartella: 'X', azione: 'monta' }), 'X');
  assert.equal(gruppoGiro({ cartella: 'X', azione: 'regia' }), 'regia-X');
  assert.equal(gruppoGiro({ cartella: 'X', azione: 'render', secondi: '20', brief: 'b' }), 'prova-X-20-b');
});

// ---------- gli step veri, con tutto finto intorno ----------
const NOME = "Zaffiro l'8° 50% test", ALTRA = 'Quarzo Segreto', BRIEF = 'Stile: blackden-v1\nparla del turchese "raro"', CORREZIONE = 'togli la frase del topazio';
const SEGRETI = [NOME, 'Zaffiro', ALTRA, 'Quarzo', 'turchese', 'topazio', 'Opale'];
const pubblico = (log) => log.split('\n').filter((r) => !r.startsWith('::add-mask::')).join('\n'); // quelle il runner non le stampa
const pulito = (log, chi) => { for (const s of SEGRETI) assert.ok(!pubblico(log).includes(s), `${chi}: nel log c'è «${s}»\n${pubblico(log).split('\n').filter((r) => r.includes(s)).slice(0, 3).join('\n')}`); };

async function mondo(t, inputsVeri, { codice }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'privacy-'));
  const bin = path.join(dir, 'bin'); fs.mkdirSync(bin);
  const visti = { bot: [], github: [] }, memoria = new Map();
  let n = 0;
  const opachi = (inputs) => { const { dati, pubblici } = dividi(inputs); const id = `codice0000000000${++n}`; memoria.set(id, dati); return { ...pubblici, richiesta: id, coda: 'c0da' }; };
  const server = http.createServer((q, r) => {
    let corpo = ''; q.on('data', (x) => { corpo += x; }); q.on('end', () => {
      const u = new URL(q.url, 'http://x');
      if (u.pathname === '/richiesta' && q.headers['x-regista-token'] !== 'ntok') { r.writeHead(401).end(); return; }
      if (u.pathname === '/richiesta' && q.method === 'GET') { const id = u.searchParams.get('id'); r.end(JSON.stringify(memoria.has(id) ? { [id]: memoria.get(id) } : {})); return; }
      if (u.pathname === '/richiesta') { r.end(JSON.stringify({ inputs: opachi(JSON.parse(corpo).inputs) })); return; }
      if (u.pathname === '/notify') { visti.bot.push(JSON.parse(corpo)); r.end('ok'); return; }
      visti.github.push(JSON.parse(corpo)); r.writeHead(204).end();
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  // rclone finto: 01 ha due cartelle (una col VAI), gli errori ripetono il percorso come quello vero
  fs.writeFileSync(path.join(bin, 'rclone'), `#!/usr/bin/env bash
case "$*" in
  "lsf gdrive:01 · Da editare --dirs-only"|"lsf gdrive:02 · Fatti --dirs-only") printf '%s/\\n' "$NOME_01" "$ALTRA_01" ;;
  "lsjson gdrive:01 · Da editare --dirs-only") jq -n --arg a "$NOME_01" --arg b "$ALTRA_01" '[{Name:$a,ModTime:"2026-01-02"},{Name:$b,ModTime:"2026-01-01"}]' ;;
  lsf*"$ALTRA_01"*--files-only) echo VAI.txt ;;
  lsf*Opale*--files-only) echo VAI ;;
  *cartella.json*) [ -z "$NOME_01" ] || jq -n --arg a "$NOME_01" '{cartella:$a, origine:"97", t0:1}' ;;
  moveto*) echo "NOTICE: $*" >&2 ;;
  lsf*) ;;
  lsjson*) echo '[]' ;;
  copy*) ;;
  *) echo "rclone: $*" >&2; exit 1 ;;
esac
`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'sleep'), '#!/bin/sh\n', { mode: 0o755 }); // le attese tra un tentativo e l'altro
  fs.writeFileSync(path.join(bin, 'gh'), '#!/usr/bin/env bash\ncat > "$RUNNER_TEMP/gh-$RANDOM.json"\n', { mode: 0o755 });
  const inputs = { azione: 'monta', origine: '97', macchine: '8', tentativo: '1', da_zero: 'false', ...(codice ? opachi(inputsVeri) : inputsVeri) };
  const evento = path.join(dir, 'evento.json');
  fs.writeFileSync(evento, JSON.stringify({ inputs }));
  const c = { inputs, steps: {}, needs: { monta: { outputs: { pezzi_giro: '77-1', pezzi_origine: '97', pezzi_t0: '1' } } },
    secrets: { NOTIFY_URL: `${base}/notify`, NOTIFY_TOKEN: 'ntok', RCLONE_CONF: 'x', GEMINI_API_KEY: 'x', GROQ_API_KEY: 'x' },
    github: { token: 'gt', server_url: 'https://github.com', repository: 'x/y', run_id: '77', event_name: 'workflow_dispatch', ref_name: 'main' } };
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
  // uno step come lo fa GitHub: intestazione (comando ed env espansi) + quello che stampa
  const gira = async (job, nome, { NOME_01 = NOME, bene = false } = {}) => {
    const s = stepDi(job).find((x) => x.name === nome);
    assert.ok(s?.run, `step «${nome}» non trovato`);
    const env = Object.fromEntries(Object.entries(s.env).map(([k, v]) => [k, espandi(v, c)]));
    const uscite = path.join(dir, `out-${job}-${s.id || 'x'}`), ge = path.join(dir, 'github-env');
    fs.writeFileSync(uscite, ''); if (!fs.existsSync(ge)) fs.writeFileSync(ge, '');
    const testata = `${espandi(s.run, c)}\nenv:\n${Object.entries(env).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n${fs.readFileSync(ge, 'utf8')}`;
    let log = '';
    const uscita = await new Promise((ok) => {
      const p = spawn('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', espandi(s.run, c)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
        env: { PATH: `${bin}:${process.env.PATH}`, HOME: dir, RUNNER_TEMP: dir, GITHUB_EVENT_PATH: evento, GITHUB_OUTPUT: uscite, GITHUB_ENV: ge, GITHUB_REPOSITORY: 'x/y', GITHUB_RUN_ID: '77', GITHUB_RUN_ATTEMPT: '1',
          GITHUB_REF_NAME: 'main', GITHUB_SERVER_URL: 'https://github.com', GITHUB_API_URL: base, DIR_EDITARE: '01 · Da editare', DIR_FATTI: '02 · Fatti', DIR_STILI: '12 · Risorse/Stili',
          RICHIESTA_ATTESA_MS: '1', NOME_01, ALTRA_01: ALTRA, ...env } });
      p.stdout.on('data', (x) => { log += x; }); p.stderr.on('data', (x) => { log += x; }); p.on('close', ok);
    });
    const out = Object.fromEntries(fs.readFileSync(uscite, 'utf8').split('\n').filter((r) => r.includes('=')).map((r) => [r.slice(0, r.indexOf('=')), r.slice(r.indexOf('=') + 1)]));
    if (s.id) c.steps[s.id] = { outputs: out, outcome: uscita ? 'failure' : 'success' };
    if (bene) assert.equal(uscita, 0, `${job} › ${nome}: ${log}`);
    pulito(`${testata}\n${log}\n${JSON.stringify(out)}`, `${job} › ${nome}`);
    return { uscita, log, out };
  };
  // il valore che uno step dopo troverebbe nel file dei dati
  const dato = (k) => new Promise((ok) => { let o = ''; const p = spawn('bash', ['-c', '. "$1"; printf %s "${!2}"', '_', path.join(dir, 'richiesta.env'), k]); p.stdout.on('data', (x) => { o += x; }); p.on('close', () => ok(o)); });
  const elencoFinito = async () => { for (let i = 0; i < 200 && !fs.existsSync(path.join(dir, 'elenco-bot.fatto')); i++) await new Promise((r) => setTimeout(r, 50)); };
  const daGh = () => fs.readdirSync(dir).filter((f) => f.startsWith('gh-')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  // le intestazioni di tutti gli altri step, coi valori di adesso
  const testate = () => { for (const job of ['monta', 'pezzo', 'unisci']) for (const s of stepDi(job)) pulito(Object.values(s.env).map((v) => espandi(v, c)).join('\n'), `${job} › env di «${s.name}»`); };
  return { gira, dato, elencoFinito, daGh, testate, visti, memoria, dir, c };
}

for (const codice of [true, false]) {
  const come = codice ? 'col codice' : 'coi vecchi input (Den)';
  test(`monta ${come}: dalla richiesta al montaggio, niente nomi né brief nel log e i dati arrivano interi`, async (t) => {
    const m = await mondo(t, { cartella: NOME.toUpperCase(), brief: BRIEF, formato_uscita: '4:3', style_id: 'blackden-v1', solo_sottotitoli: 'true' }, { codice });
    await m.gira('monta', 'Leggi la richiesta', { bene: true });
    assert.deepEqual({ ...m.c.steps.richiesta.outputs }, { cartella: 'si', correzione: '', stili: '', r2: '', telegram: '' });
    assert.equal(await m.dato('BRIEF_EXTRA'), `${BRIEF}. Formato: 4:3`);
    assert.equal(fs.statSync(path.join(m.dir, 'richiesta.env')).mode & 0o777, 0o600);
    await m.gira('monta', 'Chiavi', { bene: true });
    await m.gira('monta', "Dall'archivio", { bene: true });
    const check = await m.gira('monta', "C'è qualcosa da fare?");
    assert.equal(check.uscita, 0, check.log);
    assert.equal(check.out.cartella, 'si');
    assert.equal(await m.dato('CARTELLA'), NOME, 'il nome vero su Drive (maiuscole) arriva a «Monta»');
    assert.equal(await m.dato('RICHIESTO'), NOME.toUpperCase());
    await m.elencoFinito();
    m.testate();
    // rilancio: gli stessi input, tentativo 2
    await m.gira('monta', 'Rilancio se è un errore del server', { bene: true });
    const [r] = m.daGh();
    assert.equal(r.ref, 'main'); assert.equal(r.inputs.tentativo, '2'); assert.equal(r.inputs.solo_sottotitoli, 'true'); assert.equal(r.inputs.formato_uscita, '4:3');
    if (codice) { assert.match(r.inputs.richiesta, /^codice/); assert.equal(r.inputs.cartella, undefined); assert.ok(!JSON.stringify(r).includes('Zaffiro')); }
    else assert.equal(r.inputs.cartella, NOME.toUpperCase());
    // il giro fermo prima di montare: il nome va al bot, non nel log
    await m.gira('monta', 'Avvisa il bot se il giro si è fermato prima di montare');
    const a = m.visti.bot.find((x) => x.tipo === 'esito');
    assert.equal(a.nome, NOME); assert.equal(a.richiesto, NOME.toUpperCase());
  });

  test(`pezzo e unisci ${come}: il nome arriva da Drive, solo cartella, brief e stile`, async (t) => {
    const m = await mondo(t, { cartella: NOME, brief: BRIEF, telegram: '[{"m":1,"n":"Opale.mov"}]' }, { codice });
    for (const [job, passo] of [['pezzo', 'Aspetta di sapere quale video'], ['unisci', 'Quale video']]) {
      await m.gira(job, 'Leggi la richiesta', { bene: true });
      const q = await m.gira(job, passo);
      assert.equal(q.uscita, 0, q.log);
      assert.equal(await m.dato('CARTELLA'), NOME);
      assert.equal(await m.dato('BRIEF_EXTRA'), BRIEF);
      assert.equal(await m.dato('TELEGRAM_FILE'), '', 'i file di Telegram li scarica solo «monta»');
    }
    assert.equal(fs.readFileSync(path.join(m.dir, 'github-env'), 'utf8'), 'ORIGINE=97\nREGISTA_T0=1\n');
    m.testate();
  });

  test(`cartella che non c'è e correzione ${come}: l'errore nel log è senza nome, al bot va intero`, async (t) => {
    const m = await mondo(t, { cartella: 'Zaffiro mai visto', correzione: CORREZIONE, origine: '98' }, { codice });
    await m.gira('monta', 'Leggi la richiesta');
    assert.equal(m.c.steps.richiesta.outputs.correzione, 'si');
    const check = await m.gira('monta', "C'è qualcosa da fare?");
    assert.equal(check.uscita, 1);
    assert.equal(check.out.mancante, '1');
    assert.match(check.log, /::error::cartella chiesta non trovata .* in 02 · Fatti/);
    assert.match(m.visti.bot.find((x) => x.tipo === 'esito').testo, /Zaffiro mai visto/);
    m.testate();
    // correzione: una macchina sola, sia per «monta» sia per i pezzi
    const prepara = espandi(stepDi('monta').find((s) => s.name === 'Monta').env.PREPARA, m.c);
    assert.equal(prepara, '');
    if (codice) assert.equal(m.c.inputs.macchine, '1');
  });

  test(`ganci ${come}: la variante parte nello stesso modo del giro`, async (t) => {
    const m = await mondo(t, { cartella: NOME }, { codice });
    const ganci = path.join(ROOT, 'out', 'ganci.json');
    const prima = fs.existsSync(ganci) ? fs.readFileSync(ganci) : null;
    fs.mkdirSync(path.dirname(ganci), { recursive: true });
    fs.writeFileSync(ganci, JSON.stringify({ cartella: NOME, brief: BRIEF }));
    try {
      for (const job of ['monta', 'unisci']) assert.match((await m.gira(job, 'Varianti del gancio')).log, /variante del gancio avviata/);
    } finally { if (prima) fs.writeFileSync(ganci, prima); else fs.rmSync(ganci); }
    assert.equal(m.visti.github.length, 2);
    for (const { inputs } of m.visti.github) {
      assert.equal(inputs.chi, 'Ganci'); assert.equal(inputs.macchine, '1'); assert.equal(inputs.azione, 'render');
      if (codice) { assert.equal(inputs.cartella, undefined); assert.deepEqual(m.memoria.get(inputs.richiesta), { cartella: NOME, brief: BRIEF }); }
      else assert.equal(inputs.cartella, NOME);
    }
  });
}

test('VAI: senza cartella le altre partono col codice, e nel log non c\'è nessun nome', async (t) => {
  const m = await mondo(t, {}, { codice: false });
  await m.gira('monta', 'Leggi la richiesta');
  const check = await m.gira('monta', "C'è qualcosa da fare?", { NOME_01: 'Opale' });
  assert.equal(check.uscita, 0, check.log);
  await m.elencoFinito();
  assert.equal(await m.dato('CARTELLA'), 'Opale');
  assert.equal(m.visti.github.length, 1);
  assert.deepEqual(Object.keys(m.visti.github[0].inputs).sort(), ['coda', 'richiesta']);
  assert.deepEqual(m.memoria.get(m.visti.github[0].inputs.richiesta), { cartella: ALTRA });
});

test('codice sconosciuto o bot che non risponde: lo step si ferma e il bot riceve il motivo', async (t) => {
  const m = await mondo(t, { cartella: NOME }, { codice: true });
  m.memoria.clear();
  assert.equal((await m.gira('monta', 'Leggi la richiesta')).uscita, 1);
  await m.gira('monta', 'Avvisa il bot se il giro si è fermato prima di montare');
  assert.match(m.visti.bot[0].testo, /non riesco a leggere i dati della richiesta/);
});

test('unisci: se Drive non dice quale video si ferma, mai avanti con la cartella vuota (monterebbe la prima con VAI)', async (t) => {
  // `shell: bash` = GitHub usa -eo pipefail, come qui sopra: senza, un jq fallito non fermerebbe lo step
  assert.equal((YML.match(/^    defaults:\n      run:\n        shell: bash$/gm) || []).length, 3);
  const m = await mondo(t, { cartella: NOME }, { codice: true });
  await m.gira('unisci', 'Leggi la richiesta', { bene: true });
  assert.notEqual((await m.gira('unisci', 'Quale video', { NOME_01: '' })).uscita, 0);
  await m.gira('unisci', 'Avvisa il bot se non si sa quale video riunire', { bene: true });
  assert.equal(m.visti.bot[0].nome, NOME);
  assert.match(m.visti.bot[0].testo, /non si è riunito/);
});

test('muto.sh: cartella, brief e correzione oscurati anche dentro un errore, prima del taglio a 200 caratteri', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'muto-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const lunga = `${CORREZIONE} ${'e poi ancora '.repeat(20)}`.trim();
  const log = await new Promise((ok) => {
    let o = '';
    const p = spawn('bash', ['scripts/muto.sh', 'bash', '-c', 'echo "::error::non trovo $CARTELLA"; echo "[fase] applico $CORREZIONE"; echo "riga normale $CARTELLA"; exit 4'], { cwd: ROOT,
      env: { PATH: process.env.PATH, HOME: dir, RUNNER_TEMP: dir, CARTELLA: NOME, CORREZIONE: lunga, BRIEF_EXTRA: BRIEF } });
    p.stdout.on('data', (x) => { o += x; }); p.on('close', (c) => ok(`${o}uscita ${c}`));
  });
  pulito(log, 'muto.sh');
  assert.match(log, /::error::non trovo \*\*\*\n\[fase\] applico \*\*\*\n/);
  assert.match(log, /uscita 4$/);
});

test('muto.sh: nomi dei file e percorsi di Drive non escono nemmeno se nessuna variabile li contiene', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'muto-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const log = await new Promise((ok) => {
    let o = '';
    const p = spawn('bash', ['scripts/muto.sh', 'cat'], { cwd: ROOT, env: { PATH: process.env.PATH, HOME: dir, RUNNER_TEMP: dir } });
    p.stdin.end(['[regista] rclone copyto fallito (Command failed: rclone copyto gdrive:05 · Archivio/Quarzo/VID.mp4 /mnt/x), riprovo 1/3',
      '[regista] voce non riuscita su /mnt/regista/in/Opale di prova.MOV: codice 1', '::error::non riuscito gdrive:05 · Archivio/Zaffiro', '[fase] Taglio 3 clip · 12,5 s', '[regista] tempi: render 40 s'].join('\n'));
    p.stdout.on('data', (x) => { o += x; }); p.on('close', () => ok(o));
  });
  pulito(log, 'muto.sh');
  assert.match(log, /in\/\*\*\*: codice 1\n::error::non riuscito gdrive:\*\*\*\n\[fase\] Taglio 3 clip · 12,5 s\n\[regista\] tempi: render 40 s\n/);
});

test('regista.mjs: le parole di Denis tra “ ” non escono con la riga [fase]', () => {
  const s = fs.readFileSync(path.join(ROOT, 'scripts/regista.mjs'), 'utf8');
  assert.match(s, /log\(`\[fase\] \$\{testo\.replace\(\/“\[\^”\]\*”\/g, '“…”'\)\}`\)/);
  assert.match(s, /Applico la correzione: “\$\{CORREZIONE/);
});
