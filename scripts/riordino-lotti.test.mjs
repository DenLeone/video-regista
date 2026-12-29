// 🗂 Sorter a lotti: le regole (puro) e il giro intero di riordino.mjs su un Drive finto. rclone, ffmpeg, python e l'AI sono finti; nomi e prodotti sono inventati.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { CatalogoSchema, errori } from './catalogo-media.mjs';
import { MOTORI, PROMPT_SORTER, scegliMotore } from './riordino-guarda.mjs';
import { inventarioSorter, possibili, scegliLotto, trovaCartella } from './riordino-lotti.mjs';
import { CODA_FONDO, RISPOSTE_FONDO, unisci } from './riordino-fondo.mjs';
import { decidi, leggiVerdetto, misura, righe, ruoloDi } from './riordino-struttura.mjs';

// ───────────── le regole ─────────────
const V = (x) => leggiVerdetto({ sicurezza: 0.95, ...x });
const F = (p, x = {}) => { const d = p.split('/'); return { id: p, md5: '', path: p, nome: d.at(-1), dir: d.slice(0, -1).join('/'), radice: d[0], tipo: 'video', byte: 10, inBroll: '', ...x }; };
const dove = (p, v, voce, opz, x) => { const r = decidi(F(p, x), V(v), voce, opz); return [r.esito, r.cartella]; };

test('prodotto: marca e modello al primo livello, B-roll nelle sottocartelle', () => {
  assert.deepEqual(dove('Vecchia/a.mp4', { marca: 'Zeta', modello: 'K10 Pro' }, 0.8), ['sposta', 'Zeta K10 Pro']);
  assert.deepEqual(dove('Vecchia/a.mp4', { marca: 'Zeta', modello: 'Zeta K10 Pro', scena: 'unboxing' }, 0), ['sposta', 'Zeta K10 Pro/B-roll/Unboxing']);
  assert.deepEqual(dove('Zeta/a.mp4', { marca: 'Zeta', modello: 'K10 Pro' }, 0.8, { cartelle: ['Zeta'] }), ['sposta', 'Zeta K10 Pro']); // mai due modelli nella cartella della marca
  assert.deepEqual(dove('zeta k10 pro/a.mp4', { marca: 'Zeta', modello: 'K10 Pro', sicurezza: 0.65 }, 0.8), ['resta', 'zeta k10 pro']); // la cartella conferma
  assert.deepEqual(dove('Vecchia/a.mp4', { marca: 'Zeta', modello: 'K10 Pro' }, 0.8, { cartelle: ['zeta K10-pro'] }), ['sposta', 'zeta K10-pro']);
  assert.deepEqual(dove('Zeta K10/B-roll/a.mp4', { scena: 'uso' }, 0, {}, { inBroll: 'Zeta K10/B-roll' }), ['sposta', 'Zeta K10/B-roll/In uso']);
});

test('incerto = «Da controllare», mai a caso', () => {
  const c = '_Da controllare/Vecchia';
  assert.deepEqual(dove('Vecchia/a.mp4', { marca: 'Zeta', modello: 'K10', sicurezza: 0.85 }, 0.8), ['incerto', c]); // diverso dalla cartella e non letto
  assert.deepEqual(dove('Vecchia/a.mp4', { marca: 'Zeta', modello: 'K10', sicurezza: 0.85, letto: true }, 0.8), ['sposta', 'Zeta K10']);
  assert.deepEqual(dove('Vecchia/a.mp4', { marca: 'Zeta' }, 0), ['incerto', c]);
  assert.deepEqual(dove('Vecchia/a.mp4', { modello: 'K10' }, 0), ['incerto', c]);
  assert.deepEqual(dove('Vecchia/a.mp4', { ambiente: 'citta', sicurezza: 0.5 }, 0), ['incerto', c]);
  assert.deepEqual(dove('Vecchia/a.mp4', { ambiente: 'inventato' }, 0), ['incerto', c]);
  assert.deepEqual(dove('Vecchia/a.mp4', { ambiente: 'citta' }, 'ignota'), ['incerto', c]); // voce non misurata
  assert.deepEqual(dove('Vecchia/a.mp4', { ambiente: 'citta' }, 0.6), ['incerto', c]); // voci, ma nessuno parla in camera
  assert.deepEqual(decidi(F('a/x.mp4'), leggiVerdetto({}), 0).esito, 'incerto'); // risposta vuota
});

test('senza prodotto: generico per soggetto; i discorsi restano; il B-roll di un prodotto riconosciuto resta suo', () => {
  assert.deepEqual(dove('Viaggio/a.mp4', { ambiente: 'citta' }, 0), ['sposta', '_B-roll generico/Città e viaggi']);
  assert.deepEqual(dove('Viaggio/a.jpg', { ambiente: 'natura' }, undefined, {}, { tipo: 'immagine' }), ['sposta', '_B-roll generico/Natura']);
  assert.deepEqual(dove('Pensieri/a.mp4', { persona_parla: true }, 0.9), ['resta', 'Pensieri']);
  assert.deepEqual(dove('Zeta K10/a.mp4', { ambiente: 'casa', scena: 'uso' }, 0, { prodotti: new Set(['Zeta K10']) }), ['sposta', 'Zeta K10/B-roll/In uso']);
  assert.equal(ruoloDi('video', null, V({})), 'broll');
});

test('righe: mai due file nello stesso posto, mai un nome cambiato, i doppioni non si muovono, gli audio seguono il parlato', () => {
  const tutti = [F('A/x.mp4', { md5: '1' }), F('B/x.mp4', { md5: '2' }), F('C/x.mp4', { md5: '1' }), F('A/x.wav', { tipo: 'audio' }), F('Zeta K10/x.mp4', { md5: '9' })];
  const g = { v: V({ marca: 'Zeta', modello: 'K10' }), voce: 0.9 }, r = righe(tutti.slice(0, 4), { 'A/x.mp4': g, 'B/x.mp4': g, 'C/x.mp4': g }, { tutti });
  const per = Object.fromEntries(r.map((x) => [x.da, x]));
  assert.equal(per['A/x.mp4'].a, 'Zeta K10/A/x.mp4');
  assert.equal(per['B/x.mp4'].a, 'Zeta K10/B/x.mp4');
  assert.deepEqual([per['C/x.mp4'].esito, per['C/x.mp4'].a], ['doppione', null]);
  assert.match(per['C/x.mp4'].motivo, /A\/x\.mp4/);
  assert.equal(per['A/x.wav'].a, 'Zeta K10/A/x.wav');
  assert.ok(r.filter((x) => x.a).every((x) => x.a.endsWith(`/${x.da.split('/').pop()}`)));
  assert.deepEqual(misura([{ n: 1, esito: 'sposta', a: 'x' }, { n: 2, esito: 'resta' }, { n: 3, esito: 'incerto', a: 'y' }, { n: 4, esito: 'doppione' }], [2, 3]), { totale: 4, giusti: 1, sbagliati: 1, incerti: 1, doppioni: 1, nonLetti: 0, daSpostare: 2 });
});

test('lotto: tetto, cartelle di servizio, collegamenti, nomi doppi, file in uso, in arrivo e già decisi fuori', () => {
  const vecchio = '2026-01-01T00:00:00Z', e = (Path, x = {}) => ({ Path, Name: Path.split('/').pop(), Size: 5, ID: `id-${Path}`, ModTime: vecchio, Hashes: { md5: Path }, ...x });
  const elenco = [e('A/1.mp4'), e('A/2.mp4'), e('A/3.mp4'), e('A/link.mp4', { ID: 'x\ty' }), e('A/n.txt'), e('B/B-roll/Dettagli/1.mp4'), e('B/B-roll/2.mp4'), e('B/Parlato/3.mp4'), e('_Varie/1.mp4'), e('_Da controllare/A/1.mp4'),
    e('C/d.mp4'), e('C/d.mp4', { ID: 'altro' }), e('D/uso.mp4'), e('E/ora.mp4', { ModTime: new Date().toISOString() }), e('sciolto.mp4')];
  const { file, doppi } = inventarioSorter(elenco, { chiusi: { 'id-A/1.mp4': { e: 'spostato' } } });
  assert.equal(doppi, 2);
  const s = scegliLotto(file, { massimo: 2, protetti: new Set(['D/']) });
  assert.deepEqual([s.lotto.map((f) => f.path), s.restano, s.conti], [['A/2.mp4', 'A/3.mp4'], 1, { inUso: 1, recenti: 1 }]);
  const di = (cartella) => scegliLotto(inventarioSorter(elenco, { cartella }).file, { massimo: 9, cartella }).lotto.map((f) => f.path);
  assert.deepEqual(di('_Varie'), ['_Varie/1.mp4']); // una cartella «_» solo se la chiede lui
  assert.deepEqual(di('_Da controllare'), []);
  assert.equal(trovaCartella(' b / b-ROLL ', elenco), 'B/B-roll');
  assert.equal(trovaCartella('niente', elenco), null);
  // al momento di spostare: ID diverso, posto occupato o in uso = non si tocca
  const m = [{ id: 'id-A/2.mp4', da: 'A/2.mp4', a: 'Z/2.mp4' }, { id: 'vecchio', da: 'A/3.mp4', a: 'Z/3.mp4' }, { id: 'id-A/1.mp4', da: 'A/1.mp4', a: 'a/2.MP4' }, { id: 'id-D/uso.mp4', da: 'D/uso.mp4', a: 'Z/uso.mp4' }];
  assert.deepEqual([possibili(m, elenco, new Set(['D'])).si.length, possibili(m, elenco, new Set(['D'])).no.length], [1, 3]);
});

test('motori: a pagamento solo con l\'ok, NVIDIA solo prove e senza riserva a pagamento', async () => {
  assert.throws(() => scegliMotore({ RIORDINO_MOTORE: 'gemini', GEMINI_API_KEY: 'x' }), /a pagamento/);
  assert.equal(scegliMotore({ RIORDINO_MOTORE: 'gemini', GEMINI_API_KEY: 'x', RIORDINO_A_PAGAMENTO: 'si', MAX_SPESA_USD: '2' }).spesa, 2);
  assert.throws(() => scegliMotore({ RIORDINO_MOTORE: 'boh' }), /può essere/);
  assert.throws(() => scegliMotore({ RIORDINO_MOTORE: 'constructor' }), /può essere/);
  assert.deepEqual([MOTORI.nvidia.massimo, MOTORI.nvidia.soloCartella, MOTORI.nvidia.senzaVolti], [30, true, true]);
  const prima = globalThis.fetch, env = { ...process.env }, chiesti = [];
  globalThis.fetch = async (url, o) => { chiesti.push([String(url), String(o.body)]); return new Response('{}', { status: 400 }); };
  Object.assign(process.env, { NVIDIA_API_KEY: 'finta', GEMINI_API_KEY: 'finta' });
  try { await assert.rejects(MOTORI.nvidia.chiedi('', [{ jpeg: Buffer.from('x'), percorso: 'Segreta/nome-riservato.mp4', tipo: 'video' }])); } finally { globalThis.fetch = prima; process.env = env; }
  assert.ok(chiesti.length && chiesti.every(([u, b]) => /nvidia/.test(u) && !/riservato|Segreta/.test(b)));
  assert.match(PROMPT_SORTER, /"modello"/);
});

// ───────────── il giro intero ─────────────
const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'sorter-')), drive = path.join(radice, 'drive'), bin = path.join(radice, 'bin'), A = '05 · Archivio', S = '00 · Preparazione/_riordino';
const esiste = (p) => fs.existsSync(path.join(drive, p));
const leggi = (p) => JSON.parse(fs.readFileSync(path.join(drive, p), 'utf8'));
let quanti = 0;
const scrivi = (p, testo = `file ${++quanti}`) => { const f = path.join(drive, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, testo); const t = Date.now() / 1000 - 9e5; fs.utimesSync(f, t, t); };
const albero = () => { const out = {}; const giro = (d) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n), s = fs.statSync(p); if (s.isDirectory()) giro(p); else out[s.ino] = `${path.relative(path.join(drive, A), p)}|${fs.readFileSync(p, 'utf8')}`; } }; giro(path.join(drive, A)); return out; };
const elenco = () => Object.values(albero()).map((x) => x.split('|')[0]).sort();
const messaggi = [], chieste = []; let ai, bot, guasto = 0;

before(async () => {
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'rclone'), `#!/usr/bin/env python3
import sys, os, json, fnmatch, datetime, hashlib, shutil
D = os.environ['FAKE_DRIVE']; a = sys.argv[1:]; cmd = a[0]
def loc(x): return os.path.join(D, x.split(':', 1)[1]) if x.startswith('gdrive:') else x
rem = [x for x in a[1:] if x.startswith('gdrive:') or (cmd == 'copyto' and not x.startswith('--'))]
def info(base, p):
    s = os.stat(p)
    return {'Path': os.path.relpath(p, base), 'Name': os.path.basename(p), 'Size': s.st_size, 'ID': str(s.st_ino), 'Hashes': {'md5': hashlib.md5(open(p,'rb').read()).hexdigest()}, 'ModTime': datetime.datetime.fromtimestamp(s.st_mtime, datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'IsDir': False}
if cmd in ('delete', 'deletefile', 'purge', 'rmdir', 'rmdirs', 'cleanup'): open(os.path.join(D, '..', 'vietato'), 'w').write(' '.join(a)); sys.exit(1)
if cmd == 'cat':
    p = loc(rem[0])
    if not os.path.isfile(p): sys.stderr.write('not found'); sys.exit(4)
    sys.stdout.write(open(p).read())
elif cmd == 'rcat':
    p = loc(rem[0]); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'w').write(sys.stdin.read())
elif cmd == 'copyto':
    d = loc(rem[1]); os.makedirs(os.path.dirname(d), exist_ok=True); shutil.copyfile(loc(rem[0]), d)
elif cmd == 'copy':
    da, qui = loc(rem[0]), a[2]
    for n in open(a[a.index('--files-from-raw') + 1]).read().split(): shutil.copyfile(os.path.join(da, n), os.path.join(qui, n))
elif cmd == 'moveto':
    g = os.path.join(D, '..', 'guasto')
    if os.path.exists(g):
        n = int(open(g).read()) - 1; open(g, 'w').write(str(n))
        if n < 0: sys.stderr.write('i/o timeout'); sys.exit(1)
    s, d = loc(rem[0]), loc(rem[1])
    if os.path.exists(d): open(os.path.join(D, '..', 'vietato'), 'w').write('sovrascritto')
    os.makedirs(os.path.dirname(d), exist_ok=True); os.rename(s, d)
elif cmd == 'serve':
    os.chdir(loc(rem[0])); os.execvp('python3', ['python3', '-m', 'http.server', a[a.index('--addr') + 1].split(':')[1], '--bind', '127.0.0.1'])
elif cmd == 'lsjson':
    base = loc(rem[0]); inc = [a[i + 1] for i, x in enumerate(a) if x == '--include']; out = []
    if os.path.isfile(base): out = [info(os.path.dirname(base), base)]
    elif not os.path.isdir(base): sys.stderr.write('directory not found'); sys.exit(3)
    else:
        for dp, dn, fn in os.walk(base):
            for f in fn:
                e = info(base, os.path.join(dp, f))
                if not inc or any(fnmatch.fnmatch(e['Path'], g) for g in inc): out.append(e)
    out.sort(key=lambda e: e['Path'], reverse=True) # Drive non dà un ordine: qui il peggiore, la copia prima dell'originale
    print(json.dumps(out))
`, { mode: 0o755 });
  const jpg = path.join(radice, 'q.jpg'); await sharp({ create: { width: 64, height: 36, channels: 3, background: '#456' } }).jpeg().toFile(jpg);
  // il parlato lo dice il nome («p_…»); «rotto_…» non si legge
  fs.writeFileSync(path.join(bin, 'ffprobe'), '#!/bin/bash\n[[ "${@: -1}" == *rotto_* ]] && exit 1\necho \'{"streams":[{"codec_type":"video","width":64,"height":36,"avg_frame_rate":"25/1"},{"codec_type":"audio"}],"format":{"duration":"20"}}\'\n', { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'ffmpeg'), `#!/bin/bash\nfor x in "$@"; do case "$x" in *.jpg) cp "${jpg}" "$x";; *.wav) echo "$*" > "$x";; esac; done\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'pyfinto'), '#!/bin/bash\nif [[ "$1" == *viso-foto* ]]; then [ -n "$VOLTO" ] && echo "[[0,0,1,1]]" || echo "[null]"; else grep -q "/p_" "$2" && echo 0.9 || echo 0.0; fi\n', { mode: 0o755 });
  // l'AI finta: cosa vede lo dice il nome del file
  const vede = (n) => ({ marca: /zeta/.test(n) ? 'Zeta' : '', modello: /zeta/.test(n) ? 'K10' : '', letto: true, scena: /scatola/.test(n) ? 'unboxing' : 'dettaglio', ambiente: /strada/.test(n) ? 'citta' : 'altro', persona_parla: /p_/.test(n), sicurezza: /boh/.test(n) ? 0.3 : 0.95, motivo: 'prova' });
  ai = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
    if (guasto) { r.statusCode = guasto; r.end('{}'); return; }
    const j = JSON.parse(b), testo = j.contents ? j.contents[0].parts.map((x) => x.text || '').join('\n') : '', n = testo.split('nome del file: ')[1] || ''; chieste.push(n);
    const voce = [{ n: 1, mostra: 'una cosa sul tavolo', oggetti: ['tavolo'], concetti: [], metafore: [], volti: 0, testo: false, voto: 7, voto_verticale: 6, ...vede(n) }];
    r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(j.contents ? { candidates: [{ content: { parts: [{ text: JSON.stringify(voce) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } } : { choices: [{ message: { content: JSON.stringify(voce) } }] }));
  }); }).listen(0);
  bot = http.createServer((q, r) => { const c = []; q.on('data', (d) => c.push(d)); q.on('end', async () => {
    const f = await new Response(Buffer.concat(c), { headers: { 'content-type': q.headers['content-type'] } }).formData();
    const m = JSON.parse(f.get('dati')); Object.defineProperty(m, 'pagina', { value: f.get('pagina') ? await f.get('pagina').text() : '' }); messaggi.push(m); r.end('ok');
  }); }).listen(0);
  await new Promise((ok) => setTimeout(ok, 50));
});
after(() => { ai.close(); bot.close(); fs.rmSync(radice, { recursive: true, force: true }); });

const lancia = (modo, inputs = {}, env = {}) => new Promise((ok) => {
  const ev = path.join(radice, 'evento.json'); fs.writeFileSync(ev, JSON.stringify({ inputs }));
  execFile('node', ['scripts/riordino.mjs'], { timeout: 60_000, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PYTHON: path.join(bin, 'pyfinto'), FAKE_DRIVE: drive, DRIVE_ATTESA_MS: '0', RUNNER_TEMP: radice, GITHUB_EVENT_PATH: ev, MODO: modo,
    RIORDINO_MOTORE: 'gemini-gratis', GEMINI_API_KEY_GRATIS: 'x', GEMINI_API_KEY: '', GEMINI_URL: `http://127.0.0.1:${ai.address().port}`, NVIDIA_API_KEY: 'x', NVIDIA_BASE_URL: `http://127.0.0.1:${ai.address().port}/nvidia`,
    NOTIFY_URL: `http://127.0.0.1:${bot.address().port}/notify`, NOTIFY_TOKEN: 't', ...env } }, (e, out, err) => ok({ codice: e?.code ?? 0, log: out + err }));
});
const NOMI = /zeta|strada|scatola|boh|Vecchia|Viaggio|Lavoro|rotto/i;
let L, prima;

test('anteprima: propone, spiega, non sposta niente; il lotto ha un tetto e la seconda volta non richiama l\'AI', async () => {
  for (const f of ['Vecchia/p_zeta.mp4', 'Vecchia/zeta_scatola.mp4', 'Vecchia/p_zeta.wav', 'Vecchia/boh.mp4', 'Vecchia/rotto_1.mp4', 'Viaggio/strada.mp4', 'Viaggio/zeta_uso.mp4', 'Zeta K10/p_zeta.mp4', 'Lavoro/strada_uso.mp4']) scrivi(`${A}/${f}`);
  scrivi(`${A}/Viaggio/copia.mp4`, fs.readFileSync(path.join(drive, A, 'Vecchia/p_zeta.mp4'), 'utf8'));
  scrivi('00 · Preparazione/x/_squadra/scheda.json', JSON.stringify({ clip: [`${A}/Lavoro/strada_uso.mp4`] })); // un montaggio la usa adesso
  prima = albero();
  const r = await lancia('anteprima', { max_file: '9' });
  assert.equal(r.codice, 0, r.log); assert.doesNotMatch(r.log, NOMI);
  const m = messaggi.at(-1); L = m.lotto;
  assert.deepEqual(albero(), prima);
  assert.partialDeepStrictEqual(m, { tipo: 'anteprima', totale: 9, giusti: 6, incerti: 1, doppioni: 1, nonLetti: 1 });
  assert.match(m.pagina, /Zeta K10\/B-roll\/Unboxing/); assert.match(m.pagina, /data:image\/jpeg/);
  const n = chieste.length;
  assert.equal((await lancia('anteprima')).codice, 0);
  assert.deepEqual([chieste.length, messaggi.at(-1).lotto, messaggi.at(-1).giaPronta], [n, L, true]);
});

test('sposta: solo dopo l\'ok, senza le righe sbagliate, stessi file (ID e contenuto), nomi uguali; il B-roll entra nel catalogo', async () => {
  const lotto = leggi(`${S}/lotti/${L}.json`), sbagliata = lotto.righe.find((x) => x.da === 'Viaggio/strada.mp4').n;
  fs.writeFileSync(path.join(radice, 'guasto'), '2'); // Drive si ferma dopo due spostamenti
  await lancia('sposta', { lotto: L, sbagliati: `${sbagliata}` });
  fs.rmSync(path.join(radice, 'guasto'));
  const r = messaggi.at(-1), dopo = albero();
  assert.partialDeepStrictEqual(r, { tipo: 'spostato', spostati: 2, sbagliati: 1, giusti: 5, incerti: 1, persi: 0 });
  assert.deepEqual(Object.keys(dopo).sort(), Object.keys(prima).sort());
  for (const [id, x] of Object.entries(prima)) assert.deepEqual([path.basename(dopo[id].split('|')[0]), dopo[id].split('|')[1]], [path.basename(x.split('|')[0]), x.split('|')[1]]);
  assert.ok(esiste(`${A}/Viaggio/strada.mp4`) && esiste(`${A}/Viaggio/copia.mp4`) && esiste(`${A}/Lavoro/strada_uso.mp4`));
  assert.ok(!fs.existsSync(path.join(radice, 'vietato')));
  assert.equal(leggi(`${S}/misura.json`).length, 1);
});

test('rimetti: ogni file torna dov\'era, anche senza giornale', async () => {
  fs.rmSync(path.join(drive, S, 'giornale.json'));
  const r = await lancia('rimetti', { lotto: L });
  assert.equal(r.codice, 0, r.log); assert.partialDeepStrictEqual(messaggi.at(-1), { tipo: 'rimesso', rimessi: 2, fermi: 0 });
  assert.deepEqual(albero(), prima);
  assert.equal((await lancia('rimetti', { lotto: L })).codice, 1); assert.match(messaggi.at(-1).testo, /già stato rimesso/);
});

test('una cartella chiesta per nome torna su senza rifare le domande all\'AI; spostamento intero, catalogo valido, annulla riporta i percorsi', async () => {
  const n = chieste.length;
  assert.equal((await lancia('anteprima', { max_file: '30' }, { CARTELLA: 'vecchia' })).codice, 0);
  assert.equal(chieste.length, n); L = messaggi.at(-1).lotto;
  assert.equal(messaggi.at(-1).totale, 5);
  const r = await lancia('sposta', { lotto: L }); assert.equal(r.codice, 0, r.log); assert.doesNotMatch(r.log, NOMI);
  assert.ok(esiste(`${A}/Zeta K10/Vecchia/p_zeta.mp4`) && esiste(`${A}/Zeta K10/p_zeta.mp4`), elenco().join('\n')); // omonimo diverso: sottocartella
  assert.ok(esiste(`${A}/Zeta K10/Vecchia/p_zeta.wav`)); // l'audio segue il parlato
  assert.ok(esiste(`${A}/_Da controllare/Vecchia/boh.mp4`) && esiste(`${A}/Vecchia/rotto_1.mp4`));
  const cat = () => leggi('00 · Preparazione/catalogo-media.json'), schede = Object.values(cat().media);
  assert.deepEqual(errori(CatalogoSchema, cat()), []);
  const s = schede.find((x) => /scatola/.test(x.percorso));
  assert.deepEqual([s.base, s.percorso], ['drive', `${A}/Zeta K10/B-roll/Unboxing/zeta_scatola.mp4`]);
  assert.ok(schede.every((x) => !/p_|boh/.test(x.percorso)));
  assert.equal(leggi(`${S}/giornale.json`).length, 4);
  await lancia('rimetti', { lotto: L });
  assert.deepEqual(albero(), prima); assert.equal(leggi(`${S}/giornale.json`).length, 0);
  assert.ok(Object.values(cat().media).some((x) => x.percorso === `${A}/Vecchia/zeta_scatola.mp4`));
});

test('l\'AI al limite: ci si ferma, si riprende da lì; «salta» chiude senza spostare', async () => {
  scrivi(`${A}/Nuova/strada_1.mp4`); scrivi(`${A}/Nuova/strada_2.mp4`); prima = albero(); guasto = 429;
  assert.equal((await lancia('anteprima', {}, { CARTELLA: 'Nuova' })).codice, 0); guasto = 0;
  assert.partialDeepStrictEqual(messaggi.at(-1), { tipo: 'pausa', perche: 'limite', guardati: 0, totale: 2 });
  await lancia('anteprima'); L = messaggi.at(-1).lotto; assert.equal(messaggi.at(-1).daSpostare, 2);
  await lancia('salta', { lotto: L }); assert.equal(messaggi.at(-1).tipo, 'saltato'); assert.deepEqual(albero(), prima);
  assert.equal((await lancia('sposta', { lotto: L })).codice, 1); assert.deepEqual(albero(), prima);
});

test('NVIDIA (prova): vuole una cartella, e un\'immagine con un volto non parte mai', async () => {
  assert.equal((await lancia('anteprima', {}, { RIORDINO_MOTORE: 'nvidia' })).codice, 1); assert.match(messaggi.at(-1).testo, /scegli una cartella/);
  scrivi(`${A}/Gente/uno.mp4`); const n = chieste.length;
  assert.equal((await lancia('anteprima', {}, { RIORDINO_MOTORE: 'nvidia', CARTELLA: 'Gente', VOLTO: '1' })).codice, 0);
  assert.deepEqual([chieste.length, messaggi.at(-1).nonLetti], [n, 1]); assert.match(messaggi.at(-1).pagina, /persona riconoscibile/);
  await lancia('salta', { lotto: messaggi.at(-1).lotto });
});

test('Ollama: il cloud lascia la coda, il PC risponde, l\'anteprima riparte da lì', async () => {
  scrivi(`${A}/Pc/strada_9.mp4`); const env = { RIORDINO_MOTORE: 'ollama', CARTELLA: 'Pc' };
  assert.equal((await lancia('anteprima', {}, env)).codice, 0); assert.equal(messaggi.at(-1).tipo, 'pc');
  const ollama = http.createServer((q, r) => { q.resume(); q.on('end', () => r.end(JSON.stringify({ message: { content: JSON.stringify([{ n: 1, mostra: 'una via', oggetti: ['via'], ambiente: 'citta', sicurezza: 0.95 }]) } }))); }).listen(0);
  await new Promise((ok) => setTimeout(ok, 30));
  // come sul PC di Denis: nessuna variabile, il Drive è «G:/Il mio Drive» (qui una cartella finta con quel nome)
  fs.mkdirSync(path.join(radice, 'G:')); fs.symlinkSync(drive, path.join(radice, 'G:', 'Il mio Drive'));
  const pc = await new Promise((ok) => execFile('node', [path.resolve('pc/sorter.mjs')], { cwd: radice, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PYTHON: path.join(bin, 'pyfinto'), DRIVE_LOCALE: '', OLLAMA_HOST: `http://127.0.0.1:${ollama.address().port}` } }, (e, o, x) => ok(o + x)));
  ollama.close(); assert.match(pc, /Guardati 1, non letti 0/, pc);
  await lancia('anteprima', {}, env); assert.partialDeepStrictEqual(messaggi.at(-1), { tipo: 'anteprima', totale: 1, daSpostare: 1, motore: 'ollama' });
});

// ───────────── 🌙 in background ─────────────
const F_DIR = () => path.join(drive, RISPOSTE_FONDO), codaFondo = () => leggi(CODA_FONDO).file, stato = () => leggi(`${S}/fondo.json`);
/** il PC vero (pc/sorter-fondo.mjs --ora) con un'Ollama finta: dice quello che c'è nel nome del file */
async function pcGuarda(prodotto = {}) {
  const viste = [], ollama = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
    if (q.url === '/api/tags') return r.end(JSON.stringify({ models: [{ name: 'gemma4:12b' }] }));
    const n = JSON.parse(b).messages[0].content.split('nome del file: ')[1]; viste.push(n);
    r.end(JSON.stringify({ message: { content: JSON.stringify([{ n: 1, mostra: 'una mano sul tavolo', oggetti: ['mano'], scena: 'uso', ambiente: 'casa', persona_parla: /p_/.test(n), sicurezza: 0.95, voto: 7, letto: true, ...(prodotto[n] || {}) }]) } }));
  }); }).listen(0);
  await new Promise((ok) => setTimeout(ok, 30));
  const log = await new Promise((ok) => execFile('node', ['pc/sorter-fondo.mjs', '--ora'], { timeout: 60_000, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: radice, PYTHON: path.join(bin, 'pyfinto'), DRIVE_LOCALE: drive, OLLAMA_HOST: `http://127.0.0.1:${ollama.address().port}`, NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent('const f=globalThis.fetch;globalThis.fetch=(u,o)=>String(u).includes("generate_204")?Promise.resolve(new Response(null,{status:204})):f(u,o)')}` } }, (e, o, x) => ok(o + x)));
  ollama.close(); return { viste, log };
}

test('in background, prova: campione da ogni cartella, pagina coi numeri, catalogo intatto, niente si sposta', async () => {
  fs.rmSync(path.join(drive, A), { recursive: true }); fs.rmSync(path.join(drive, S), { recursive: true }); fs.rmSync(path.join(drive, '00 · Preparazione/catalogo-media.json'), { force: true });
  for (const f of ['Zeta K10/p_uno.mp4', 'Zeta K10/B-roll/mani.mp4', 'Zeta K10/B-roll/Dettagli/vicino.mp4', 'Omega X2/due.mp4', 'Omega X2/rotto_1.mp4', 'Omega X2/nota.wav', '_Editoriale/slide.jpg', '_Da controllare/Omega X2/boh.mp4', '_B-roll generico/Natura/mare.mp4']) scrivi(`${A}/${f}`);
  scrivi(`${A}/Zeta K10/zcopia.mp4`, fs.readFileSync(path.join(drive, A, 'Zeta K10/p_uno.mp4'), 'utf8'));
  prima = albero();
  const r = await lancia('fondo-prova'); assert.equal(r.codice, 0, r.log); assert.doesNotMatch(r.log, /zeta|omega|mani|mare/i);
  assert.partialDeepStrictEqual(messaggi.at(-1), { tipo: 'fondo', fase: 'prova', totale: 6, fatti: 0, muto: false });
  assert.equal(new Set(codaFondo().slice(0, 3).map((f) => f.path.split('/')[0])).size, 3); // un file per cartella a turno
  const { log, viste } = await pcGuarda(); assert.equal(fs.readdirSync(F_DIR()).length, 6, log); assert.equal(viste.length, 5); assert.match(log, /Un file non si legge/);
  assert.equal((await lancia('fondo')).codice, 0);
  const m = messaggi.at(-1); assert.partialDeepStrictEqual(m, { fase: 'provato', totale: 6, fatti: 6, letti: 5, fuori: 0, archivio: 6 }); assert.ok(m.secondi > 0);
  assert.match(m.pagina, /una mano sul tavolo\. Ripresa: In uso\. Qualità 7 su 10/); assert.match(m.pagina, /data:image\/jpeg/);
  assert.ok(!esiste('00 · Preparazione/catalogo-media.json')); assert.deepEqual([albero(), codaFondo()], [prima, []]);
});

test('acceso: le risposte buone entrano nel catalogo, quelle bocciate no, e quello già visto non si riguarda', async () => {
  const bocciata = stato().righe[0], r = await lancia('fondo-si', { sbagliati: '1' }); assert.equal(r.codice, 0, r.log); assert.doesNotMatch(r.log, /zeta|omega|mani|mare/i);
  assert.partialDeepStrictEqual(messaggi.at(-1), { fase: 'acceso', totale: 6, fatti: 6, nonLetti: 2, fuori: 0, muto: false });
  const cat = leggi('00 · Preparazione/catalogo-media.json'); assert.deepEqual(errori(CatalogoSchema, cat), []);
  assert.deepEqual([Object.keys(cat.media).length, cat.media[bocciata]], [4, undefined]);
  for (const s of Object.values(cat.media)) assert.deepEqual([s.base, s.girato.scena, s.girato.ruolo], ['drive', 'uso', /p_uno/.test(s.percorso) ? 'parlato' : 'broll']);
  const n = messaggi.length; assert.equal((await lancia('fondo')).codice, 0); assert.deepEqual([messaggi.length, messaggi.at(-1).muto], [n + 1, true]); // niente di nuovo: il bot si aggiorna in silenzio
  assert.deepEqual([codaFondo(), albero()], [[], prima]);
});

test('girato nuovo e file fuori posto: si propone, si sposta solo con l\'ok, senza richiamare l\'AI', async () => {
  scrivi(`${A}/Omega X2/p_sbagliato.mp4`); scrivi(`${A}/Omega X2/B-roll/confronto.mp4`); scrivi(`${A}/Omega X2/p_terzo.mp4`); prima = albero();
  await lancia('fondo'); assert.equal(codaFondo().length, 3);
  const zeta = { marca: 'Zeta', modello: 'K10' };
  await pcGuarda({ 'p_sbagliato.mp4': zeta, 'confronto.mp4': zeta, 'p_terzo.mp4': { marca: 'Mai', modello: 'Vista 9' } });
  await lancia('fondo', { rispondi: 'si' });
  assert.partialDeepStrictEqual(messaggi.at(-1), { fase: 'acceso', totale: 9, fatti: 9, fuori: 1, muto: false }); // il B-roll e un prodotto senza cartella no
  assert.deepEqual(albero(), prima);
  const n = chieste.length, r = await lancia('anteprima', { fuori: 'si' }, { RIORDINO_MOTORE: 'nvidia' }); assert.equal(r.codice, 0, r.log);
  assert.partialDeepStrictEqual(messaggi.at(-1), { tipo: 'anteprima', totale: 1, daSpostare: 1 }); assert.equal(chieste.length, n);
  await lancia('sposta', { lotto: messaggi.at(-1).lotto }); assert.ok(esiste(`${A}/Zeta K10/p_sbagliato.mp4`));
  await lancia('fondo');
  assert.deepEqual([stato().fuori, codaFondo()], [{}, []]);
  assert.ok(Object.values(leggi('00 · Preparazione/catalogo-media.json').media).some((s) => s.percorso === `${A}/Zeta K10/p_sbagliato.mp4`)); // il catalogo segue il file
});

test('spento: coda vuota, il passaggio dopo non fa niente; Drive fermo non cancella lo stato', async () => {
  await lancia('fondo-no'); assert.partialDeepStrictEqual(messaggi.at(-1), { fase: 'spento', fatti: 9 }); assert.deepEqual(codaFondo(), []);
  const f = path.join(drive, S, 'fondo.json'); fs.writeFileSync(f, '{"fase":"acc'); const n = messaggi.length;
  assert.equal((await lancia('fondo')).codice, 1); assert.deepEqual([fs.readFileSync(f, 'utf8'), messaggi.length], ['{"fase":"acc', n]); // automatico: nessun messaggio
  assert.equal((await lancia('fondo', { rispondi: 'si' })).codice, 1); assert.equal(messaggi.at(-1).tipo, 'errore');
});

test('unisci: il file nuovo con lo stesso nome prende il posto di quello sparito, con le correzioni di Denis', () => {
  const md5 = (c) => c.repeat(32), g = { v: V({ scena: 'uso' }), voce: 0, misure: {}, motore: 'ollama', modello: 'm', scheda: { mostra: 'una mano', oggetti: ['mano'], metafore: [], concetti: [], evita: [] } };
  const uno = F('Zeta/a.mp4', { id: 'vecchio', md5: md5('a') }), due = F('Zeta/a.mp4', { id: 'nuovo', md5: md5('b') }), ora = '2026-12-29T10:00:00Z';
  const c = unisci(null, [uno], new Map([[md5('a'), g]]), ora).catalogo; c.media[md5('a')].manuale = { voto: 9 };
  assert.deepEqual(Object.keys(unisci(c, [due], new Map(), ora).catalogo.media), [md5('a')]); // non ancora guardato: la scheda vecchia aspetta
  const r = unisci(c, [due], new Map([[md5('b'), g]]), ora).catalogo;
  assert.deepEqual(errori(CatalogoSchema, r), []); assert.deepEqual([Object.keys(r.media), r.media[md5('b')].manuale], [[md5('b')], { voto: 9 }]);
});
