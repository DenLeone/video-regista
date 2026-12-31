// 🔒 I workflow non mostrano a tutti i testi scritti da Denis (28/12, repo pubblico). GitHub stampa titolo, coda, `env:` e tutto il log.
// 1) il testo dei workflow; 2) gli step di documentario, rinomina e stile-correggi girano davvero, con Drive, bot e motore finti.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, '.github/workflows');
const leggi = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');

// gli input dentro una ${{ }} (titolo, coda, env, condizioni, comandi): tutto quello che GitHub espande lo può leggere chiunque
const espressioni = (yml) => [...yml.split('\n').filter((r) => !/^\s*#/.test(r)).join('\n').matchAll(/\$\{\{([\s\S]*?)\}\}/g)].map((m) => m[1]);
const esposti = (yml) => [...new Set(espressioni(yml).flatMap((x) => [...x.matchAll(/\binputs(?:\.(\w+)|\[\s*'(\w+)')/g)].map((m) => m[1] || m[2])))];

const RISERVATI = { 'documentario.yml': ['cartella', 'brief'], 'rinomina.yml': ['cartella', 'mappa'], 'stile-correggi.yml': ['nome', 'campi', 'note', 'testo'] };

test('documentario, rinomina e stile-correggi: i campi liberi non passano da nessuna ${{ }}', () => {
  for (const [f, campi] of Object.entries(RISERVATI)) {
    const yml = leggi(f);
    assert.deepEqual(esposti(yml).filter((x) => campi.includes(x)), [], f);
    for (const c of campi) assert.match(yml, new RegExp(`^      ${c}:$`, 'm'), `${f}: il nome dell'input «${c}» lo usano i bot`);
  }
  // una coda con nome fisso tiene un solo giro in attesa e annulla gli altri, se non c'è `queue: max`
  assert.match(leggi('documentario.yml'), /\n {2}group: documentario\b.*\n {2}cancel-in-progress: false\n {2}queue: max\b/);
});

// Input che non possono contenere un testo di Denis: scelte chiuse, numeri, codici a caso, date, indirizzi del bot, file di questo repo
const INNOCUI = new Set(['action', 'ai', 'archivio', 'azione', 'chi', 'coda', 'completa', 'da_zero', 'data', 'formato', 'id', 'macchine', 'max_file', 'max_spesa', 'modello', 'modello_gemini', 'modo', 'mondo',
  'nonce', 'ora', 'origine', 'passo', 'produzione_id', 'prova', 'qualita', 'quanti', 'r2', 'ricetta', 'richiesta', 'risoluzione', 'risposta', 'ritmo', 'scena', 'secondi', 'solo_sottotitoli', 'stili', 'style_id']);
// Quello che c'era già il 28/12 e resta, col perché. Una voce che non serve più non fa fallire niente: si può togliere
const ECCEZIONI = {
  'regista.yml': [['cartella', 'brief'], 'vecchi input, finché Den non usa solo il codice (il brief sta solo nella coda dei render di prova)'],
  'stile.yml': [['salva'], 'è nel titolo: Den riconosce da lì la fine dello studio'],
  'motion.yml': [['testi'], 'dal bot arriva un codice; il JSON coi testi solo a mano'],
  'vetrina.yml': [['prompt'], 'testo di una scena che sta già nel repo'],
  'catalogo-media.yml': [['salva'], 'è un sì/no'],
};

test('tutti i workflow: nessun input libero nuovo in titolo, coda, env o comandi', () => {
  const fuori = [];
  for (const f of fs.readdirSync(DIR).filter((x) => /\.ya?ml$/.test(x))) {
    const yml = leggi(f);
    if (espressioni(yml).some((x) => /toJSON\(\s*(github|inputs)(\.event(\.inputs)?)?\s*\)/i.test(x))) fuori.push(`${f}: evento intero`);
    for (const i of esposti(yml)) if (!INNOCUI.has(i) && !ECCEZIONI[f]?.[0].includes(i)) fuori.push(`${f}: ${i}`);
  }
  assert.deepEqual(fuori, [], 'si legge dal file dell\'evento, come in documentario.yml: jq -r \'.inputs.nome // ""\' "$GITHUB_EVENT_PATH"');
});

test('la guardia vede titolo con format, github.event.inputs e parentesi quadre; non i commenti né la lettura con jq', () => {
  assert.deepEqual(esposti("run-name: ${{ format('x · {0}', inputs.cartella) }}\nenv:\n  A: ${{ github.event.inputs.brief }}\n  B: ${{ inputs['nota'] }}\n# C: ${{ inputs.commento }}\nrun: jq -r '.inputs.testo' f"), ['cartella', 'brief', 'nota']);
});

// ---------- gli step veri ----------
const INPUTS = {
  cartella: "Zaffiro l'8° «Opale»", brief: 'parla del "turchese"\nmai dell\'ametista', risoluzione: '1080', mondo: 'tech',
  mappa: '{"topazio è.jpg":"rubino 1.jpg"}', nome: "Stile l'Ambra", campi: '{"Apertura":"grande corallo"}', note: '["DA CREARE: giada"]', testo: 'Look: perla\nRitmo: "lento"',
};
const SEGRETI = ['Zaffiro', 'Opale', 'turchese', 'ametista', 'topazio', 'rubino', 'Ambra', 'corallo', 'giada', 'perla'];
let dir;
before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-privacy-'));
  const bin = path.join(dir, 'bin'); fs.mkdirSync(bin);
  const prog = (n, t) => fs.writeFileSync(path.join(bin, n), `#!/bin/bash\n${t}`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'evento.json'), JSON.stringify({ inputs: INPUTS }));
  // rclone finto: scarica due foto e uno zip, scrive ogni comando in rclone.txt; GUASTO = l'errore vero, col percorso
  prog('rclone', `printf '%s\\n' "$*" >> "${dir}/rclone.txt"
[ -n "$GUASTO" ] && { echo "ERROR : topazio.jpg: Failed to copy: $*" >&2; exit 3; }
case "$1" in
  copy) [ -n "$3" ] && mkdir -p "$3" && touch "$3/topazio.jpg" && { [[ "$2" == *SFX* ]] || echo rotto > "$3/rubino.zip"; };;
  lsjson) echo '[{"Name":"topazio è.jpg","ID":"x1"}]';;
esac
exit 0
`);
  prog('unzip', 'echo "cannot find rubino.zip" >&2; exit 0\n');
  // il motore finto dice tutto quello che dice quello vero, nomi compresi
  prog('motore', `printf '%s\\n' "$@" > "${dir}/motore.txt"
echo "[rotolo] trascrizione con Groq"; echo "[rotolo] più audio, uso topazio.mp3"; echo "⚠ manca rubino.jpg"; echo "note: tempi del turchese"
[ -n "$GUASTO" ] && { echo "Error: ENOENT Zaffiro/topazio.jpg" >&2; exit 5; }
mkdir -p "$(dirname "$5")"; echo x > "$5"; echo '{"beats":[1],"note":["ametista"]}' > "$1/beats.json"; echo "[rotolo] fatto: $5"
`);
  prog('ffmpeg', 'touch anteprima.mp4\n');
  prog('ffprobe', 'echo 12.5\n');
  prog('curl', `for a in "$@"; do printf '%s\\n' "$a" >> "${dir}/curl.txt"; done; [[ "$*" == *stile-correggi* ]] && { echo '{"testo":"Look: perla"}' > risposta.json; printf '%s' "\${CODICE:-200}"; }; exit 0\n`);
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));

function step(f, nome) {
  const righe = leggi(f).split('\n');
  const da = righe.findIndex((r) => r === `      - name: ${nome}`);
  assert.ok(da >= 0, `${f}: manca lo step «${nome}»`);
  const fino = righe.findIndex((r, i) => i > da && /^ {6}\S/.test(r));
  const pezzo = righe.slice(da, fino < 0 ? undefined : fino);
  const k = pezzo.findIndex((r) => r === '        run: |');
  const env = {};
  for (const r of pezzo.slice(0, k)) { const m = /^ {10}([A-Z0-9_]+): (.*)$/.exec(r); if (m) env[m[1]] = m[2].replace(/\$\{\{ inputs\.(\w+) \}\}/g, (_, c) => INPUTS[c]).replace(/\$\{\{.*?\}\}/g, 'x').replace(/^'(.*)'$/, '$1'); }
  return { env, run: pezzo.slice(k + 1).map((r) => r.slice(10)).join('\n') };
}
// quello che finisce nel log: comandi, env dello step, stdout e stderr. `dove` è la cartella di lavoro, tenuta tra uno step e l'altro
function gira(f, nome, dove, extra = {}) {
  const s = step(f, nome);
  const run = s.run.replace('node pc/rotolo/rotolo.mjs', 'motore').replace('node scripts/', `node ${ROOT}/scripts/`);
  const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', run], { cwd: dove, encoding: 'utf8',
    env: { PATH: `${dir}/bin:${process.env.PATH}`, HOME: dir, GITHUB_EVENT_PATH: path.join(dir, 'evento.json'), GITHUB_OUTPUT: path.join(dir, 'output.txt'), GITHUB_RUN_ID: '7', DIR_EDITARE: '01 · Da editare', DIR_FATTI: '02 · Fatti', DIR_SFX: 'SFX', ...s.env, NOTIFY_URL: 'http://bot/notify', ...extra } });
  const log = `${s.run}\n${Object.entries(s.env).map(([k, v]) => `${k}: ${v}`).join('\n')}\n${r.stdout}\n${r.stderr}`;
  for (const x of SEGRETI) assert.ok(!log.includes(x), `${f} · ${nome}: nel log c'è «${x}»\n${r.stdout}\n${r.stderr}`);
  return { codice: r.status, out: r.stdout };
}
const nuova = () => fs.mkdtempSync(path.join(dir, 'giro-'));
const scritto = (f) => fs.readFileSync(path.join(dir, f), 'utf8');

test('documentario: cartella e brief arrivano interi al motore e al bot, nel log solo conteggi', () => {
  const d = nuova();
  const a = gira('documentario.yml', 'Scarica cartella e suoni', d);
  assert.equal(a.codice, 0, a.out);
  assert.match(a.out, /estratto uno zip\ncartella: 1 file\nsuoni: 1 file/);
  const b = gira('documentario.yml', 'Documentario', d);
  assert.equal(b.codice, 0, b.out);
  assert.match(b.out, /^\[rotolo\] trascrizione con Groq$/m); // le fasi restano visibili
  assert.match(b.out, /righe di errore o avviso: 1 /);
  const args = scritto('motore.txt');
  assert.ok(args.startsWith(`work/sorgente/${INPUTS.cartella}\n--nome\n${INPUTS.cartella}\n`), args);
  assert.ok(args.includes(`--brief\n${INPUTS.brief}\n--mondo\ntech`), args);
  const c = gira('documentario.yml', 'Carica su Drive e manda al bot', d, { MINUTI: '1' });
  assert.equal(c.codice, 0, c.out);
  assert.ok(scritto('rclone.txt').includes(`gdrive:02 · Fatti/${INPUTS.cartella}/${INPUTS.cartella} - documentario 1080.mp4`));
  assert.ok(scritto('curl.txt').includes(`nome=${INPUTS.cartella}`));
  assert.match(fs.readFileSync(path.join(d, 'rotolo.log'), 'utf8'), /manca rubino/); // il registro per Drive ha tutto
});

test('documentario: Drive o motore guasti si fermano senza dire nomi, il motivo resta in rotolo.log', () => {
  const d = nuova();
  const a = gira('documentario.yml', 'Scarica cartella e suoni', d, { GUASTO: '1' });
  assert.notEqual(a.codice, 0);
  assert.match(a.out, /::error::cartella non scaricata/);
  assert.match(fs.readFileSync(path.join(d, 'rotolo.log'), 'utf8'), /Failed to copy/);
  fs.mkdirSync(path.join(d, 'work/sorgente', INPUTS.cartella), { recursive: true });
  const b = gira('documentario.yml', 'Documentario', d, { GUASTO: '1' });
  assert.equal(b.codice, 5);
  assert.match(b.out, /righe di errore o avviso: \d/);
  assert.notEqual(gira('documentario.yml', 'Carica su Drive e manda al bot', d, { MINUTI: '1', GUASTO: '1' }).codice, 0);
  assert.equal(gira('documentario.yml', 'Avvisa il bot se si è fermato', d).codice, 0);
});

test('rinomina: cartella e mappa dall\'evento; con Drive guasto nel log solo il codice', () => {
  const a = gira('rinomina.yml', 'Rinomina', nuova());
  assert.equal(a.codice, 0, a.out);
  assert.match(a.out, /rinominati 1 file/);
  assert.match(scritto('rclone.txt'), /moveto .*Zaffiro l'8° «Opale»\/topazio è\.jpg/);
  const b = gira('rinomina.yml', 'Rinomina', nuova(), { GUASTO: '1' });
  assert.equal(b.codice, 1);
  assert.match(b.out, /::error::comando non riuscito \(codice 3\)/);
});

test('stile-correggi: il bot riceve lo stile intero, nel log solo il codice', () => {
  const d = nuova();
  const a = gira('stile-correggi.yml', 'Correggi lo stile', d);
  assert.equal(a.codice, 0, a.out);
  assert.equal(a.out.trim(), 'risposta 200');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, 'corpo.json'), 'utf8')), { nome: INPUTS.nome, campi: { Apertura: 'grande corallo' }, note: ['DA CREARE: giada'], testo: INPUTS.testo });
  assert.notEqual(gira('stile-correggi.yml', 'Correggi lo stile', d, { CODICE: '404' }).codice, 0);
  // campi scritti male: si ferma prima di chiamare il bot
  fs.writeFileSync(path.join(dir, 'rotto.json'), JSON.stringify({ inputs: { ...INPUTS, campi: '{corallo' } }));
  const b = gira('stile-correggi.yml', 'Correggi lo stile', nuova(), { GITHUB_EVENT_PATH: path.join(dir, 'rotto.json') });
  assert.equal(b.codice, 1);
  assert.match(b.out, /non sono JSON valido/);
});

test('le ricette del laboratorio non hanno cartelle vere di Drive', () => {
  const lab = path.join(ROOT, 'lab');
  const conNomi = fs.readdirSync(lab).filter((f) => f.endsWith('.json') && /"(00|01|02|03|05) · /.test(fs.readFileSync(path.join(lab, f), 'utf8')));
  assert.equal(conNomi.length, 0, 'ricette con un percorso di Drive');
});
