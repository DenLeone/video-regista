// 🎬 Regista di notte: gusti e scelta (puri), la storia controllata, e il giro intero cloud → PC → cloud su un Drive finto. rclone, ffmpeg, Whisper, Ollama,
// bot e GitHub sono finti; nomi, prodotti e parole sono inventati.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { controlla, inFrasi } from '../pc/storie.mjs';
import { ANNO, gusti, righeGusti, scegli, togliRiga } from './notte-regole.mjs';
import { cercaBase } from './percorsi-drive.mjs';
import { briefNotte, daAscoltare, gruppi, LIMITI } from './regista-notte.mjs';

const ora = Date.parse('2026-06-01T02:00:00Z');
const S = (id, x = {}) => ({ id, prodotto: `P${id}`, tipo: 'consiglio', titolo: id, voto: 8, file: [{ md5: id }], ...x });
const V = (id, voto, x = {}) => ({ id, quando: '', prodotto: `P${id}`, tipo: 'consiglio', titolo: id, voto, ...x });

test('gusti: si leggono, spostano la scelta e si tolgono', () => {
  const voti = [V('a', 'si', { tipo: 'racconto' }), V('b', 'no', { tipo: 'recensione' }), V('c', 'no', { motivo: 'argomento' }), V('d', 'no', { motivo: 'vecchio' }), V('e', 'no', { tipo: 'racconto', motivo: 'montaggio' })];
  assert.deepEqual(gusti(voti), { tipi: { racconto: 1, recensione: -1 }, bloccati: ['Pc'], vecchio: 1, montaggio: 1 });
  assert.deepEqual(righeGusti(voti).map((r) => r.id), ['t:racconto', 't:recensione', 'v', 'p:Pc']);
  for (const r of righeGusti(voti)) assert.ok(!righeGusti(togliRiga(voti, r.id)).some((x) => x.id === r.id));
  const di = (storie, v = []) => scegli(storie, { gusti: gusti(v), ora }).map((s) => s.id);
  assert.deepEqual(di([S('1'), S('2', { voto: 9 }), S('3'), S('4')]), ['2', '1', '3']); // al massimo 3
  assert.deepEqual(di([S('1', { voto: 6 })]), []); // niente di buono = niente
  assert.deepEqual(di([S('1'), S('2', { prodotto: 'P1' }), S('3', { file: [{ md5: '1' }] })]), ['1']); // una per cartella, mai lo stesso file
  assert.deepEqual(di([S('1', { voto: 7, tipo: 'recensione' }), S('c')], voti), []);
  assert.deepEqual(di([S('1', { voto: 7, girato: new Date(ora - 2 * ANNO).toISOString() })], voti), []);
});

test('la storia usa solo frasi dette: una frase o una cifra inventata non passa', () => {
  const parole = 'Vi hanno sempre detto di pulire il filtro ogni mese. E invece basta farlo due volte l\'anno con acqua fredda. Io ho provato tutti e due i modi per un anno intero. Con l\'acqua calda la plastica si deforma e il filtro perde aria dai lati. Quindi acqua fredda, due volte, e siete a posto.'.split(' ').map((w, i) => ({ w: ` ${w}`, s: i * 0.4, e: i * 0.4 + 0.35 }));
  const f = inFrasi(parole); assert.equal(f.length, 5); assert.equal(f[0].t, 'Vi hanno sempre detto di pulire il filtro ogni mese.');
  assert.equal(inFrasi([{ w: 'a', s: 0, e: 1 }, { w: ' b', s: 3, e: 4 }]).length, 2); // una pausa lunga chiude la frase
  const frasi = new Map(f.map((x, i) => [`1.${i + 1}`, { ...x, file: 'm1' }])), buona = { titolo: 'Il filtro si lava freddo', tipo: 'consiglio', gancio: '1.1', frasi: ['1.5', '1.1', '1.2', '1.3', '1.4'], voto: 8 };
  const s = controlla(buona, frasi); assert.equal(s.titolo, buona.titolo); assert.match(s.testo, /^Vi hanno.*a posto\.$/); assert.deepEqual(s.file, ['m1']); // rimesse in ordine
  assert.equal(controlla({ ...buona, titolo: 'Risparmi 200 euro' }, frasi).titolo, 'Vi hanno sempre detto di pulire');
  for (const x of [{ frasi: [...buona.frasi, '1.9'] }, { voto: 6 }, { tipo: 'boh' }, { tipo: 'constructor' }, { gancio: '9.9' }, { frasi: ['1.1', '1.2'] }]) assert.equal(controlla({ ...buona, ...x }, frasi), null);
  assert.equal(controlla(null, frasi), null);
});

test('cosa si ascolta: mai B-roll, montati, copie dei montati, collegati, finiti, in arrivo, già presi', () => {
  const e = (Path, x = {}) => ({ Path, ID: `i-${Path}`, Size: 100, ModTime: '2026-01-01T10:00:00Z', Hashes: { md5: Path }, ...x });
  const elenco = [e('A/ok.mp4'), e('A/B-roll/x.mp4'), e('A/montato1.mov'), e('A/copia.mp4', { Hashes: { md5: 'A/montato1.mov' } }), e('A/Parlato/V/p.mp4'), e('_Varie/x.mp4'), e('sciolto.mp4'), e('A/nota.wav'), e('A/link.mp4', { ID: 'a\tb' }),
    e('A/collegato.mp4'), e('A/A - FINALE.mp4'), e('A/A - SFIDA B.mp4'), e('A/preso.mp4'), e('A/grande.mp4', { Size: LIMITI.byteFile + 1 }), e('B/ora.mp4', { ModTime: new Date(ora - 60_000).toISOString() }), e('B/vecchio.mp4'), e('C/uso.mp4'), e('D/ok2.mp4'), e('D/ok2 copia.mp4', { Hashes: { md5: 'D/ok2.mp4' } })];
  const f = daAscoltare(elenco, { montati: new Set(['A/montato1.mov']), protetti: new Set(['C/']), usati: new Set(['i-A/collegato.mp4']), presi: { 'a/preso.mp4': '2026' }, ora });
  assert.deepEqual(f.map((x) => x.path), ['A/ok.mp4', 'D/ok2 copia.mp4']);
  const tanti = [...Array.from({ length: LIMITI.clip + 1 }, (_, i) => ({ md5: `a${i}`, path: `A/${i}`, dir: 'A', prodotto: 'A', byte: 1, mod: `2025-01-0${i % 9}` })), { md5: 'b', path: 'B/0', dir: 'B', prodotto: 'B', byte: 1, mod: '2024' }], g = gruppi(tanti);
  assert.deepEqual(g.map((x) => [x.prodotto, x.file.length]), [['A', LIMITI.clip], ['B', 1], ['A', 1]]); // una cartella a turno
  assert.equal(new Set(g.map((x) => x.chiave)).size, 3); assert.deepEqual(gruppi([...tanti].reverse()), g);
});

test('Drive sul PC: vale la lettera che contiene 05 · Archivio', () => {
  assert.equal(cercaBase((p) => p === 'H:/Il mio Drive/05 · Archivio'), 'H:/Il mio Drive');
  assert.equal(cercaBase((p) => p === 'G:/Il mio Drive'), ''); // un altro account
});

test('brief: sotto i 900 caratteri, un solo campo Note, la data vera, niente fatti nuovi', () => {
  const b = briefNotte({ gancio: 'Costa poco. Davvero.', testo: 'x. '.repeat(600), girato: '2025-03-04T10:00:00Z' });
  assert.ok(b.length <= 900, String(b.length)); assert.match(b, /^Stile: blackden-v1\. Durata: 30-45 s\. Motion graphic: no\. Note: aggancio con la frase «Costa poco, Davvero»/); assert.match(b, /marzo 2025.*niente «nuovo»/); assert.match(b, /Non aggiungere fatti/);
});

// ───────────── cloud → PC → cloud ─────────────
const radice = fs.mkdtempSync(path.join(os.tmpdir(), 'notte-')), drive = path.join(radice, 'drive'), bin = path.join(radice, 'bin'), A = '05 · Archivio', N = '00 · Preparazione/_notte';
const leggi = (p) => JSON.parse(fs.readFileSync(path.join(drive, p), 'utf8')), in01 = () => (fs.existsSync(path.join(drive, '01 · Da editare')) ? fs.readdirSync(path.join(drive, '01 · Da editare')).sort() : []);
const metti = (p, testo = p) => { const f = path.join(drive, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, testo); const t = Date.now() / 1000 - 9e5; fs.utimesSync(f, t, t); };
const notizie = [], lanci = [], richieste = []; let voti = [], server, porta, noGithub = false;

before(async () => {
  fs.mkdirSync(bin); fs.mkdirSync(drive);
  fs.writeFileSync(path.join(bin, 'rclone'), `#!/usr/bin/env python3
import sys, os, json, datetime, hashlib, shutil
D = os.environ['FAKE_DRIVE']; a = sys.argv[1:]; cmd = a[0]
def loc(x): return os.path.join(D, x.split(':', 1)[1]) if x.startswith('gdrive:') else x
rem = [x for x in a[1:] if x.startswith('gdrive:')]
if cmd == 'cat':
    p = loc(rem[0])
    if not os.path.isfile(p): sys.stderr.write('not found'); sys.exit(4)
    sys.stdout.write(open(p).read())
elif cmd == 'rcat':
    p = loc(rem[0]); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'w').write(sys.stdin.read())
elif cmd == 'copy':
    for n in open(a[a.index('--files-from-raw') + 1]).read().split('\\n'):
        if n: shutil.copyfile(os.path.join(loc(rem[0]), n), os.path.join(a[2], n))
elif cmd == 'backend' and a[1] == 'shortcut':
    da, d = os.path.join(D, a[3]), os.path.join(D, a[4])
    if not os.path.isfile(da) or os.path.exists(d): sys.exit(1)
    os.makedirs(os.path.dirname(d), exist_ok=True); os.symlink(da, d)
elif cmd == 'lsjson':
    base = loc(rem[0]); out = []
    if not os.path.isdir(base): sys.stderr.write('directory not found'); sys.exit(3)
    for dp, dn, fn in os.walk(base):
        for f in (dn if '--dirs-only' in a else fn):
            p = os.path.join(dp, f); s = os.stat(p); link = os.path.islink(p)
            out.append({'Path': os.path.relpath(p, base), 'Name': f, 'Size': s.st_size, 'ID': str(s.st_ino) + ('\\t' + str(os.lstat(p).st_ino) if link else ''), 'Hashes': {} if os.path.isdir(p) else {'md5': hashlib.md5(open(p, 'rb').read()).hexdigest()}, 'ModTime': datetime.datetime.fromtimestamp(s.st_mtime, datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')})
        if '-R' not in a: break
    print(json.dumps(out))
else: open(os.path.join(D, '..', 'vietato'), 'w').write(' '.join(a)); sys.exit(1)
`, { mode: 0o755 });
  const jpg = path.join(radice, 'q.jpg'); await sharp({ create: { width: 64, height: 36, channels: 3, background: '#456' } }).jpeg().toFile(jpg);
  fs.writeFileSync(path.join(bin, 'ffprobe'), '#!/bin/bash\n[[ "$*" == *csv* ]] && { [[ "${@: -1}" == *muta* ]] || echo 1; exit 0; }\necho \'{"streams":[{"codec_type":"video","width":64,"height":36,"avg_frame_rate":"25/1"},{"codec_type":"audio"}],"format":{"duration":"40"}}\'\n', { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'ffmpeg'), `#!/bin/bash\nfor x in "$@"; do case "$x" in *.jpg) cp "${jpg}" "$x";; esac; done\n`, { mode: 0o755 });
  // Whisper finto: quello che si sente è il testo del file; le mute non hanno audio
  fs.writeFileSync(path.join(bin, 'pyfinto'), `#!/usr/bin/env python3
import sys, json
for l in json.load(open(sys.argv[sys.argv.index('--lista') + 1])):
    if 'muta' in l['file'] or 'rotta' in l['file']: continue
    json.dump([{'w': ' ' + w, 's': i * .5, 'e': i * .5 + .4} for i, w in enumerate(open(l['file']).read().split())], open(l['uscita'], 'w'))
`, { mode: 0o755 });
  server = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
    const j = b ? JSON.parse(b) : {}, ok = (x) => r.end(JSON.stringify(x));
    if (q.url === '/notte') { if (q.method === 'GET') return ok({ voti }); notizie.push(j); return ok({}); }
    if (q.url.startsWith('/richiesta')) { richieste.push(j.inputs); return ok({ inputs: { richiesta: 'a'.repeat(32), chi: j.inputs.chi } }); }
    if (q.url.endsWith('/dispatches')) { lanci.push(j); r.statusCode = noGithub ? 500 : 204; return r.end(); }
    if (q.url === '/api/tags') return ok({ models: [{ name: 'gemma4:12b' }] });
    if (q.url === '/api/generate') return ok({});
    // gemma finta: le prime 5 frasi sono una storia, se si parla del «filtro»; il giudice boccia chi dice «spezzato»
    const t = j.messages[0].content;
    if (j.messages[0].images) return ok({ message: { content: JSON.stringify({ si_capisce: true, si_chiude: !/spezzato/.test(t), gia_montato: false }) } });
    ok({ message: { content: JSON.stringify({ storie: /filtro/.test(t) ? [{ titolo: 'Il filtro freddo', tipo: 'consiglio', gancio: '1.1', frasi: ['1.1', '1.2', '1.3', '1.4', '1.5'], voto: 8 }] : [] }) } });
  }); }).listen(0);
  await new Promise((ok) => setTimeout(ok, 50)); porta = server.address().port;
});
after(() => { server.close(); fs.rmSync(radice, { recursive: true, force: true }); });

const ambiente = () => ({ ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_DRIVE: drive, DRIVE_ATTESA_MS: '0', RICHIESTA_ATTESA_MS: '0', RUNNER_TEMP: radice, TMPDIR: radice, NOTIFY_URL: `http://127.0.0.1:${porta}/notify`, NOTIFY_TOKEN: 't', GEMINI_API_KEY_GRATIS: 'x',
  GITHUB_API_URL: `http://127.0.0.1:${porta}`, GITHUB_REPOSITORY: 'x/y', GITHUB_TOKEN: 'g', GITHUB_REF_NAME: 'main', GITHUB_EVENT_PATH: '', DRIVE_LOCALE: drive, OLLAMA_HOST: `http://127.0.0.1:${porta}`, PYTHON: path.join(bin, 'pyfinto'),
  NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent('const f=globalThis.fetch;globalThis.fetch=(u,o)=>String(u).includes("generate_204")?Promise.resolve(new Response(null,{status:204})):f(u,o)')}` });
const node = (args, env = {}) => new Promise((ok) => execFile('node', args, { timeout: 60_000, env: { ...ambiente(), ...env } }, (e, o, x) => ok({ codice: e?.code ?? 0, log: o + x })));
const cloud = async (MODO, QUANTI = '', env = {}) => { const r = await node(['scripts/regista-notte.mjs'], { MODO, QUANTI, ...env }); assert.doesNotMatch(r.log, /filtro|zeta|omega|vlog|clip_/i); return r; };
const PARLA = (coda) => `Vi hanno sempre detto di pulire il filtro ogni mese. E invece basta farlo due volte ogni anno con acqua fredda. Io ho provato tutti e due i modi per un anno intero. Con acqua calda la plastica si deforma e il filtro perde aria dai lati. Quindi acqua fredda, due volte, e siete a posto. ${coda}`;

test('una notte intera: coda, PC, tre Reel al massimo, mai due volte lo stesso girato', async () => {
  metti(`${A}/Zeta K10/clip_1.mp4`, PARLA('Zeta.')); metti(`${A}/Zeta K10/clip_muta.mp4`); metti(`${A}/Zeta K10/B-roll/mani.mp4`);
  metti(`${A}/Omega X2/clip_1.mp4`, PARLA('Omega.').replace('a posto', 'spezzato')); metti(`${A}/Vlog/clip_9.mp4`, 'prova microfono uno due tre'); metti(`${A}/Rotta/rotta.mp4`);
  metti(`${A}/Lambda/clip_1.mp4`, PARLA('Lambda.')); metti(`${A}/Lambda/_archivio.json`, JSON.stringify({ video: {}, file: {} }));
  let r = await cloud('coda'); assert.equal(r.codice, 0, r.log);
  assert.deepEqual([lanci.length, in01()], [0, []]);
  assert.deepEqual(leggi(`${N}/coda.json`).gruppi.map((g) => g.prodotto).sort(), ['Lambda', 'Omega X2', 'Rotta', 'Vlog', 'Zeta K10']);
  assert.partialDeepStrictEqual(notizie.at(-1), { tipo: 'coda', mancano: 5, pronte: 0, ascoltati: 0, ultimoPc: '' });

  // il PC spento: niente da montare, e lo si dice
  r = await cloud('giro'); assert.equal(r.codice, 0, r.log); assert.partialDeepStrictEqual(notizie.at(-1), { tipo: 'giro', montati: [], pronte: 0 });

  const pc = await node(['pc/sorter-fondo.mjs', '--ora']); assert.equal(pc.codice, 0, pc.log); assert.doesNotMatch(pc.log, /filtro|zeta|omega|lambda|clip_/i);
  const risposte = fs.readdirSync(path.join(drive, N, 'storie')).map((n) => leggi(`${N}/storie/${n}`));
  assert.equal(risposte.length, 5, pc.log); assert.equal(risposte.flatMap((x) => x.storie).length, 2, JSON.stringify([pc.log, risposte])); assert.equal(risposte.filter((x) => x.visti.length === x.nonLetti).length, 1); // la rotta è segnata, non si riprova per sempre

  r = await cloud('giro'); assert.equal(r.codice, 0, r.log);
  assert.deepEqual(in01(), ['Lambda · Il filtro freddo', 'Zeta K10 · Il filtro freddo']);
  const mappa = leggi('01 · Da editare/Zeta K10 · Il filtro freddo/_regista/archivio.json');
  assert.deepEqual([mappa.prodotto, mappa.file.map((f) => f.file).sort()], ['Zeta K10', [`${A}/Zeta K10/clip_1.mp4`, `${A}/Zeta K10/clip_muta.mp4`]]);
  assert.ok(fs.lstatSync(path.join(drive, '01 · Da editare/Zeta K10 · Il filtro freddo/clip_1.mp4')).isSymbolicLink()); // il girato resta in 05
  assert.equal(richieste.length, 2); for (const x of richieste) assert.partialDeepStrictEqual(x, { origine: '97', chi: 'Notte' });
  assert.ok(lanci.every((l) => !/filtro|Zeta|Lambda/.test(JSON.stringify(l)))); // a GitHub va solo un codice
  assert.partialDeepStrictEqual(notizie.at(-1), { tipo: 'giro', mancano: 0, pronte: 0 }); assert.ok(notizie.at(-1).montati.every((m) => m.partito && m.cartella));

  // la notte dopo, anche se le cartelle in 01 non ci sono più: niente da rifare
  fs.rmSync(path.join(drive, '01 · Da editare'), { recursive: true });
  r = await cloud('giro'); assert.equal(r.codice, 0, r.log); assert.deepEqual([notizie.at(-1).montati, in01()], [[], []]);
  assert.ok(!fs.existsSync(path.join(radice, 'vietato')));
});

test('GitHub fermo: la cartella resta pronta e si dice; «uno solo» è uno; una cartella chiusa da un ❌ non torna; senza chiave gratuita non si monta', async () => {
  fs.rmSync(path.join(drive, N), { recursive: true });
  await cloud('coda'); await node(['pc/sorter-fondo.mjs', '--ora']);
  assert.equal((await cloud('giro', '3', { GEMINI_API_KEY_GRATIS: '' })).codice, 1); assert.equal(notizie.at(-1).tipo, 'errore'); assert.deepEqual(in01(), []);
  voti = [{ id: 'x', prodotto: 'Lambda', tipo: 'consiglio', titolo: 'x', voto: 'no', motivo: 'argomento' }, { id: 'y', prodotto: 'y', tipo: 'racconto', titolo: 'Bella', voto: 'si' }];
  noGithub = true; const r = await cloud('giro', '1'); noGithub = false;
  assert.equal(r.codice, 1); assert.deepEqual(notizie.at(-1).montati.map((m) => [m.prodotto, m.partito]), [['Zeta K10', false]]); assert.equal(in01().length, 1);
  assert.deepEqual(leggi(`${N}/coda.json`).esempi, { si: ['Bella'], no: [] });
  await cloud('giro'); assert.deepEqual(notizie.at(-1).montati, []);
  await cloud('spegni'); assert.deepEqual([leggi(`${N}/coda.json`).gruppi, notizie.at(-1).tipo], [[], 'spento']);
});

test('regista.yml: di notte mai la chiave a pagamento né ElevenLabs', () => {
  const y = fs.readFileSync(new URL('../.github/workflows/regista.yml', import.meta.url), 'utf8');
  const righe = y.split('\n').filter((l) => /^\s+(GEMINI_API_KEY|ELEVENLABS_API_KEY): /.test(l));
  assert.equal(righe.filter((l) => /GEMINI/.test(l) && !/chi == 'Notte'/.test(l)).length, 1); // solo «Chiavi», che controlla che ci siano
  assert.ok(righe.filter((l) => /ELEVEN/.test(l)).every((l) => /chi != 'Notte'/.test(l)));
  assert.equal(y.split("REGISTA_GRATIS: ${{ inputs.chi == 'Notte'").length - 1, 3);
});
