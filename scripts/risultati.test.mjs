// 🏆 Risultati della settimana: i conti, e il giro intero con bot, Drive, YouTube, Buffer e Gemini finti. Nomi e numeri inventati.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { aggiorna, collega, confronti, crescita, daClassificare, GIORNO, idDaLink, leggiClassi, opere, primaFrase, REGOLE, riassunto, ricorda, sfida } from './risultati-conti.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), ORA = Date.parse('2026-12-28T08:07:00Z');
const fa = (g) => new Date(ORA - g * GIORNO).toISOString();
const v = (p, id, g, views, x = {}) => ({ p, id, data: fa(g), titolo: `video ${id}`, views, like: 1, commenti: 0, condivisioni: 2, ...x });

test('id dai link di Instagram, YouTube e TikTok', () => {
  assert.deepEqual(['https://www.instagram.com/reel/AbC_-1/', 'https://www.instagram.com/nome/reel/AbC/', 'https://youtube.com/shorts/yt12345', 'https://youtu.be/yt12345', 'https://www.tiktok.com/@x/video/778899?a=1', 'https://www.instagram.com/nome'].map(idDaLink), ['AbC_-1', 'AbC', 'yt12345', 'yt12345', '778899', '']);
});

test('numeri a 7 giorni: si fermano alla prima lettura e non crescono più; sotto i 7 giorni niente', () => {
  let a = aggiorna({}, [v('ig', '1', 3, 100), v('ig', '2', 20, 900)], { sette: { 'ig:2': { views: 500 } }, ora: ORA });
  assert.equal(a.video['ig:1'].n7, undefined);
  assert.equal(a.video['ig:2'].n7.views, 500, 'quelli che il bot aveva a 7 giorni');
  a = aggiorna(a, [v('ig', '1', 3, 400)], { ora: ORA + 5 * GIORNO });
  a = aggiorna(a, [v('ig', '1', 3, 9000)], { ora: ORA + 30 * GIORNO });
  assert.deepEqual([a.video['ig:1'].n7.views, a.video['ig:1'].n.views, Object.keys(a.video).length], [400, 9000, 2]);
});

test('lo stesso video sulle piattaforme si riconosce dal montaggio, poi dal testo; le prove della sfida restano fuori', () => {
  const a = aggiorna({}, [
    v('ig', 'i1', 10, 5, { titolo: 'La lampada che segue il sole', link: 'https://www.instagram.com/reel/AAA/' }), v('yt', 'yt12345', 10, 5, { titolo: 'Titolo diverso', link: 'https://youtube.com/shorts/yt12345' }),
    v('tt', '77', 9, 5, { titolo: 'la lampada che segue il sole #tech' }), v('ig', 'i2', 9, 5, { titolo: 'Zaino leggero da viaggio' }), v('ig', 'i3', 9, 5, { titolo: 'La lampada che segue il sole' }),
  ], { ora: ORA });
  collega(a, [{ nome: 'Lampada', frase: 'Ti serve davvero?', durata: 41, post: [{ link: 'https://www.instagram.com/reel/AAA/', prova: true }, { link: 'https://youtube.com/shorts/yt12345' }, { id: 'i3', sfida: true }] }]);
  const o = opere(a);
  assert.deepEqual(o.map((x) => x.voci.map((y) => y.p).sort().join()).sort(), ['ig', 'ig,tt,yt']);
  const l = o.find((x) => x.voci.length === 3);
  assert.deepEqual([l.frase, l.durata, a.video['ig:i1'].prova], ['Ti serve davvero?', 41, true]);
});

const archivioCon = (n, f) => aggiorna({}, Array.from({ length: n }, (_, i) => v('ig', `x${i}`, 10 + i * 6, f(i).views, { durata: f(i).durata, titolo: `tema${i} parola${i}`, ...(f(i).salto ? { salto: f(i).salto } : {}) })), { ora: ORA });
test('confronto: una differenza netta si vede, una casuale no, con pochi video non si dice niente', () => {
  const durata = (a) => confronti(opere(a)).find((c) => c.id === 'durata');
  const netta = durata(archivioCon(12, (i) => ({ durata: i % 2 ? 20 : 45, views: (i % 2 ? 2000 : 600) + i * 10 })));
  assert.deepEqual([netta.stato, netta.vince.nome, netta.vince.batte, netta.vince.solido], ['vince', 'sotto i 30 secondi', 10, true]);
  assert.equal(durata(archivioCon(12, (i) => ({ durata: i % 2 ? 20 : 45, views: [500, 510, 900, 890, 300, 310][i % 6] }))).stato, 'pari');
  assert.equal(durata(archivioCon(7, (i) => ({ durata: i < 3 ? 20 : 45, views: i < 3 ? 9000 : 100 + i }))).stato, 'pochi', `sotto ${REGOLE.minimo} video per tipo`);
});
test('confronto: numeri a caso danno un vincitore di rado', () => {
  let s = 7, falsi = 0;
  const caso = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  for (let g = 0; g < 200; g++) if (confronti(opere(archivioCon(14, () => ({ durata: caso() < 0.5 ? 20 : 45, views: 100 + Math.floor(caso() * 5000) })))).find((c) => c.id === 'durata').stato === 'vince') falsi++;
  assert.ok(falsi / 200 < 0.1, `falsi: ${falsi} su 200`);
});
test('gancio: conta chi resta dopo 3 secondi quando Instagram lo dà; reel di prova confrontati tra loro', () => {
  const a = archivioCon(10, (i) => ({ durata: 40, views: 500 + i, salto: i < 5 ? 30 + i : 60 + i }));
  Object.values(a.video).forEach((x, i) => { x.frase = 'x'; x.classe = { argomento: 'audio', gancio: i < 5 ? 'domanda' : 'racconto' }; });
  const g = confronti(opere(a)).find((c) => c.id === 'gancio');
  assert.deepEqual([g.misura, g.vince.nome, g.tipi[0].resta], ['resta', 'una domanda', 68]);
  // le prove hanno 10 volte meno visualizzazioni: non per questo valgono meno
  const b = archivioCon(12, (i) => ({ durata: i % 2 ? 20 : 45, views: (i % 2 ? 100 : 1000) + i }));
  Object.values(b.video).forEach((x) => { if (x.durata === 20) x.prova = true; });
  assert.equal(confronti(opere(b)).find((c) => c.id === 'durata').stato, 'pari');
  assert.ok(sfida([2, 2], [1, 1]).batte === 1);
});

test('crescita: da una lettura di 7 giorni fa; un video nuovo conta tutto, uno vecchio mai letto niente', () => {
  const letti = [v('ig', 'a', 20, 150), v('ig', 'nuovo', 2, 40), v('ig', 'perso', 50, 8000), v('yt', 'y', 20, 99)];
  const r = crescita({}, letti, [{ quando: ORA - 7 * GIORNO, views: { 'ig:a': 100 } }, { quando: ORA - GIORNO, views: { 'ig:a': 149, 'yt:y': 98 } }], ORA);
  assert.deepEqual(r.piattaforme, { ig: 90 });
  let a = aggiorna({ settimane: [{ quando: ORA - 7 * GIORNO, totale: 45, views: { ig: 45 } }] }, letti, { ora: ORA });
  const s = riassunto({ archivio: a, letti, letture: [{ quando: ORA - 7 * GIORNO, views: { 'ig:a': 100 } }], ora: ORA });
  assert.deepEqual([s.totale, s.prima, s.usciti, s.migliori.map((m) => m.preso)], [90, 45, 1, [50, 40]]);
  a = ricorda(a, letti, s);
  assert.deepEqual([a.settimane.length, a.letture.at(-1).views['ig:a']], [2, 150]);
  assert.equal(ricorda(a, letti, { ...s, quando: ORA + GIORNO }).settimane.length, 2, 'un aggiornamento a metà settimana non è una settimana nuova');
});

test('risposta dell\'AI: solo valori dell\'elenco, niente viso da una copertina vuota, gancio solo se si sa la frase', () => {
  const g = [{ titolo: 'a', frase: 'Quanto costa?' }, { titolo: 'b' }, { titolo: 'c' }];
  const r = leggiClassi('```json\n{"video":[{"n":1,"gancio":"domanda","argomento":"audio","viso":true,"scritta":false},{"n":2,"gancio":"domanda","argomento":"casa","viso":true,"scritta":true},{"n":3,"argomento":"inventato"}]}\n```', g, [1]);
  assert.deepEqual(r, [{ argomento: 'audio', gancio: 'domanda', viso: true, scritta: false, frase: true }, { argomento: 'casa' }, null]);
  assert.deepEqual(leggiClassi('boh', g), [null, null, null]);
  const o = (x) => ({ voci: [{ data: fa(1) }], ...x });
  assert.equal(daClassificare([o({ classe: r[0], frase: 'x' }), o({ classe: r[1] }), o({ classe: r[1], frase: 'x' }), o({})]).length, 2);
  assert.equal(primaFrase('  Costa 9,90 euro?  Sì. Poi'), 'Costa 9,90 euro?');
});

// ---------- il giro intero ----------
const NOME = 'Zaffiro Finto', TESTO = 'La lampada Zaffiro che segue il sole';
async function giro({ drive = {}, rotte = {}, env = {}, modo = 'lunedi' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'risultati-test-')), disco = path.join(dir, 'disco'), viste = [], corpi = [];
  for (const [f, x] of Object.entries(drive)) { fs.mkdirSync(path.dirname(path.join(disco, f)), { recursive: true }); fs.writeFileSync(path.join(disco, f), typeof x === 'string' ? x : JSON.stringify(x)); }
  fs.mkdirSync(disco, { recursive: true });
  // rclone finto: cat e rcat veri su un disco finto; copy copia tutta la cartella
  fs.writeFileSync(path.join(dir, 'rclone'), `#!/bin/bash
p="${disco}/\${2#gdrive:}"
case "$1" in
cat) [ -f "$p" ] || exit 3; cat "$p";;
rcat) mkdir -p "$(dirname "$p")"; cat > "$p";;
copy) [ -d "$p" ] || exit 3; mkdir -p "$3"; cp -r "$p/." "$3";;
*) exit 1;; esac\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'evento.json'), JSON.stringify({ inputs: { modo } }));
  const foto = await sharp({ create: { width: 90, height: 160, channels: 3, background: '#335577' } }).jpeg().toBuffer();
  let qui;
  const srv = http.createServer((q, r) => { let t = ''; q.on('data', (d) => { t += d; }); q.on('end', () => {
    const dove = q.url.split('?')[0]; viste.push(`${q.method} ${dove}`); if (q.method === 'POST') corpi.push([dove, t]);
    if (dove === '/copertina.jpg') { r.end(foto); return; }
    const k = Object.keys(rotte).find((x) => dove.includes(x)), x = k ? rotte[k](t, qui) : {};
    r.statusCode = x?.stato || 200; r.end(JSON.stringify(x?.corpo ?? x));
  }); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  qui = `http://127.0.0.1:${srv.address().port}`;
  try {
    const p = spawn(process.execPath, ['--experimental-strip-types', path.join(ROOT, 'scripts/risultati.mjs')], { cwd: dir, env: { PATH: `${dir}:${process.env.PATH}`, HOME: dir, RUNNER_TEMP: dir, GITHUB_EVENT_PATH: path.join(dir, 'evento.json'), NOTIFY_URL: `${qui}/notify`, NOTIFY_TOKEN: 't', BUFFER_BASE: `${qui}/buffer`, GEMINI_URL: `${qui}/gemini`, GEMINI_API_KEY_GRATIS: 'g', OAUTH_URL: `${qui}/token`, YT_API_BASE: `${qui}/yt`, YT_ANALYTICS_BASE: `${qui}/analytics`, RISULTATI_PAUSA_MS: '0', DRIVE_ATTESA_MS: '0', ...env } });
    let log = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { log += d; });
    const codice = await new Promise((ok) => p.on('close', ok));
    for (const x of ['Zaffiro', 'lampada', 'Ti serve', '12345']) assert.ok(!log.includes(x), `nel log c'è un dato riservato:\n${log}`);
    const f = path.join(disco, '00 · Preparazione/_risultati/archivio.json');
    return { log, codice, viste, corpi, mandato: corpi.filter(([k]) => k === '/risultati').map(([, t]) => JSON.parse(t)).at(-1), archivio: fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null };
  } finally { srv.closeAllConnections(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
const adesso = (g) => new Date(Date.now() - g * GIORNO).toISOString();
const statistiche = (_, qui) => ({ quando: Date.now(), errori: [], video: [
  { p: 'ig', id: 'i1', data: adesso(10), titolo: TESTO, link: 'https://www.instagram.com/reel/AAA/', views: 12345, like: 3, commenti: 1, condivisioni: 4, salvati: 9, salto: 38, visioneMedia: 14, cover: `${qui}/copertina.jpg` },
  { p: 'tt', id: '7788', data: adesso(10), titolo: `${TESTO} #tech`, views: 800, like: 1, commenti: 0, condivisioni: 1, durata: 41 }],
prima: { quando: Date.now() - 7 * GIORNO, video: [{ p: 'ig', id: 'i1', views: 12000 }, { p: 'tt', id: '7788', views: 500 }] }, sette: {} });
const buffer = (t) => (/channels/.test(t) ? { data: { channels: [{ id: 'c', service: 'tiktok' }] } } : /posts/.test(t) ? { data: { posts: { edges: [{ node: { text: 'x', createdAt: adesso(10), externalLink: 'https://www.tiktok.com/@x/video/7788', metrics: [{ type: 'averageTimeWatched', value: 11.24 }] } }] } } } : { data: { account: { organizations: [{ id: 'o' }] } } });
const gemini = () => ({ candidates: [{ content: { parts: [{ text: '{"video":[{"n":1,"gancio":"domanda","argomento":"casa","viso":true,"scritta":true}]}' }] } }] });
const DRIVE = {
  [`02 · Fatti/${NOME}/_squadra/pubblicato.json`]: { nome: NOME, instagram: { ok: true, link: 'https://www.instagram.com/reel/AAA/', prova: true } },
  [`02 · Fatti/${NOME}/_regista/piano.json`]: { testo: 'Ti serve davvero? No.', parole: [{ at: 40, dur: 1, w: 'x' }] },
};

test('giro intero: numeri, montaggio, Buffer e classe arrivano al bot e su Drive; YouTube non autorizzato è solo un avviso', async () => {
  const r = await giro({ drive: DRIVE, rotte: { '/statistiche': statistiche, '/tt-token': () => ({ buffer: 'b' }), '/buffer': buffer, '/gemini': gemini, '/token': () => ({ access_token: 'x' }), '/yt/': () => ({ stato: 403, corpo: { error: { message: 'insufficient scopes' } } }) }, env: { YT_CLIENT_ID: 'a', YT_CLIENT_SECRET: 'b', YT_REFRESH_TOKEN: 'c' } });
  assert.equal(r.codice, 0, r.log);
  const { modo, risultati: x } = r.mandato;
  assert.deepEqual([modo, x.totale, x.piattaforme, x.maturi, x.migliori.length], ['lunedi', 645, { ig: 345, tt: 300 }, 1, 1]);
  assert.deepEqual([x.migliori[0].resta, x.migliori[0].durata, x.migliori[0].salvati, x.migliori[0].condivisioni], [62, 41, 9, 5]);
  assert.match(x.errori[0], /Rigenera il refresh token/);
  const a = JSON.parse(r.archivio), ig = a.video['ig:i1'];
  assert.deepEqual([ig.prova, ig.frase, ig.classe.gancio, ig.classe.viso, a.video['tt:7788'].n.visioneMedia, ig.cover], [true, 'Ti serve davvero?', 'domanda', true, 11.2, undefined]);
});

test('Gemini e Buffer giù: il riassunto esce lo stesso. Archivio rotto: ci si ferma e non si riscrive', async () => {
  const giu = await giro({ drive: DRIVE, rotte: { '/statistiche': statistiche, '/tt-token': () => ({ buffer: 'b' }), '/buffer': () => ({ errors: [{ message: 'no' }] }), '/gemini': () => ({ stato: 429, corpo: {} }) } });
  assert.equal(giu.codice, 0, giu.log);
  assert.equal(giu.mandato.tipo, 'pronto');
  const rotto = await giro({ drive: { ...DRIVE, '00 · Preparazione/_risultati/archivio.json': '{"video":' }, rotte: { '/statistiche': statistiche } });
  assert.equal(rotto.codice, 1);
  assert.deepEqual([rotto.mandato.tipo, rotto.archivio], ['errore', '{"video":']);
});
