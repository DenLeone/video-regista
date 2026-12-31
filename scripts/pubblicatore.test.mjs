// Pubblicatore (28/12): lo stesso video non esce mai due volte e Denis sa sempre com'è andata.
// Gli script girano davvero, contro Drive, bot, Instagram, YouTube e TikTok finti. Nomi inventati: qui non si pubblica niente.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { linkDelPost, pubblicaContenitore } from './ig-pubblica.mjs';
import { erroriUscita, usciteDi, videoDaFile, videoId } from './produzione.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOME = 'Zaffiro Finto', TESTO = 'didascalia inventata di prova', CAROSELLO = 'Editoriale - 2026-01-02 - Zaffiro';
const attesa = async () => {};

// ---------- media_publish ----------
const rete = (passi) => { const viste = []; return { viste, fetch: async (url, o = {}) => { viste.push(`${o.method || 'GET'} ${new URL(url).pathname}`); const p = passi.shift(); if (p === 'rete') throw new Error('giù'); return Response.json(p[1], { status: p[0] }); } }; };
const pubblica = (r) => pubblicaContenitore({ base: 'https://g.test', io: 'io', token: 't', contenitore: 'c1', fetch: r.fetch, attesa });
const guasto = [500, { error: { message: 'unexpected error' } }];

test('media_publish: 500 ma il post è uscito → non si ripete', async () => {
  const r = rete([guasto, [200, { status_code: 'PUBLISHED' }]]);
  assert.deepEqual(await pubblica(r), { id: '', ripreso: true });
  assert.equal(r.viste.filter((x) => x.startsWith('POST')).length, 1);
});
test('media_publish: 500 e il post non è uscito → si riprova lo stesso contenitore, al massimo 3 volte', async () => {
  const pronto = [200, { status_code: 'FINISHED' }];
  assert.deepEqual(await pubblica(rete(['rete', pronto, [200, { id: 'p1' }]])), { id: 'p1' });
  const r = rete([guasto, pronto, guasto, pronto, guasto, pronto]);
  await assert.rejects(pubblica(r), /500 unexpected error/);
  assert.equal(r.viste.filter((x) => x.startsWith('POST')).length, 3);
});
test('media_publish: un no chiaro non si riprova; se lo stato non si legge si dice di guardare su Instagram', async () => {
  const no = rete([[400, { error: { message: 'limite del giorno' } }], [200, { status_code: 'FINISHED' }]]);
  await assert.rejects(pubblica(no), /limite del giorno/);
  assert.equal(no.viste.length, 2);
  await assert.rejects(pubblica(rete([guasto, guasto, guasto, guasto])), (e) => e.incerto && /guarda su Instagram/.test(e.message));
});
test('linkDelPost: senza id cerca lo stesso testo tra gli ultimi, mai un post di prima', async () => {
  const da = Date.parse('2026-01-02T10:00:00Z'), voce = (timestamp, permalink) => ({ caption: 'Ciao  a\ntutti', timestamp, permalink });
  const cerca = (data) => linkDelPost({ base: 'https://g.test', io: 'io', token: 't', didascalia: 'Ciao a tutti', da, fetch: rete([[200, { data }]]).fetch });
  assert.equal(await cerca([voce('2026-01-02T10:00:20+0000', 'nuovo')]), 'nuovo');
  assert.equal(await cerca([voce('2026-01-01T10:00:20+0000', 'vecchio')]), '');
});

// ---------- giri interi ----------
const RCLONE = `#!/bin/bash
via() { echo "$DISCO/\${1#gdrive:}"; }
[ -f "$DISCO/giu-$1" ] && exit 1
case "$1" in
  config) echo '{"gdrive":{"token":"{\\"access_token\\":\\"a\\"}"}}' ;;
  cat) [ -f "$(via "$2")" ] && cat "$(via "$2")" || exit 3 ;;
  rcat) f=$(via "$2"); mkdir -p "$(dirname "$f")"; cat > "$f" ;;
  copyto|moveto) da=$(via "$2"); a=$(via "$3"); case "$2" in gdrive:*) ;; *) da=$2 ;; esac; case "$3" in gdrive:*) ;; *) a=$3 ;; esac
    [ -e "$da" ] || exit 3; mkdir -p "$(dirname "$a")"; [ "$1" = moveto ] && mv "$da" "$a" || cp "$da" "$a" ;;
  lsjson) d=$(via "$2"); [ -e "$d" ] || exit 3; [ -f "$d" ] && { echo '[{}]'; exit; }
    s='['; for x in "$d"/*; do case "$3" in --dirs-only) [ -d "$x" ] || continue ;; --files-only) [ -f "$x" ] || continue ;; esac; n=$(basename "$x"); s="$s{\\"Name\\":\\"$n\\",\\"ID\\":\\"$n\\"},"; done; s="\${s%,}]"; echo "$s" ;;
  *) exit 3 ;;
esac
`;

/** Un mondo finto: disco (Drive), servizi e i giri. `regola(chiave, volta)` può cambiare la risposta: { stato, corpo, testate } o niente. */
async function mondo(regola = () => null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pubblicatore-')), disco = path.join(dir, 'disco'), m = { disco, viste: [], avvisi: [], uscito: false };
  fs.mkdirSync(disco); fs.writeFileSync(path.join(dir, 'rclone'), RCLONE, { mode: 0o755 });
  const base = { '/ig-token': { token: 'IGAAfinta' }, '/tt-token': { token: 'tt' }, '/v24.0/me': { user_id: 'io', username: 'utente' }, '/v24.0/io/media_publish': { id: 'post' }, '/v24.0/post': { permalink: 'https://ig.test/p/1' }, '/token': { access_token: 'yt' },
    '/v2/post/publish/inbox/video/init/': { data: { publish_id: 'tt1', upload_url: 'QUI/tt-carica' } }, '/v2/post/publish/status/fetch/': { data: { status: 'SEND_TO_USER_INBOX' } }, '/yt-carica': { id: 'yt1', status: { privacyStatus: 'public' } } };
  const srv = http.createServer((q, r) => {
    const pezzi = []; q.on('data', (d) => pezzi.push(d)); q.on('end', () => {
      const p = new URL(q.url, 'http://x').pathname, k = `${q.method} ${p}`, qui = `http://127.0.0.1:${srv.address().port}`, corpo = Buffer.concat(pezzi);
      m.viste.push(k);
      const x = regola(k, m.viste.filter((y) => y === k).length, { corpo, testate: q.headers, m });
      if (x === 'cade') { q.socket.destroy(); return; }
      if (k === 'POST /notify' && !x) m.avvisi.push(JSON.parse(corpo.toString()));
      let j = x?.corpo ?? base[p];
      if (!j && p === '/v24.0/io/media' && q.method === 'POST') j = { id: `c${m.viste.length}` };
      if (!j && /^\/v24\.0\/c\d+$/.test(p)) j = { status_code: m.uscito ? 'PUBLISHED' : 'FINISHED' };
      if (p.startsWith('/upload/youtube')) r.setHeader('location', `${qui}/yt-carica`);
      for (const [a, b] of Object.entries(x?.testate || {})) r.setHeader(a, b);
      r.statusCode = x?.stato || 200;
      r.end(JSON.stringify(j ?? {}).replace('QUI', qui));
    });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const qui = `http://127.0.0.1:${srv.address().port}`;
  // lo script lavora in work/ del repo: ogni mondo ha la sua copia, così i giri non si pestano
  fs.mkdirSync(path.join(dir, 'repo'));
  for (const x of ['scripts', 'editoriale']) fs.cpSync(path.join(ROOT, x), path.join(dir, 'repo', x), { recursive: true, filter: (f) => !/\.(test\.mjs|cube|png|jpg|mp3|mp4|woff2)$/.test(f) });
  for (const x of ['node_modules', 'package.json', 'zone.json', 'stili', 'src', 'motion']) fs.symlinkSync(path.join(ROOT, x), path.join(dir, 'repo', x));
  m.quante = (k) => m.viste.filter((x) => x === k).length;
  m.leggi = (f) => JSON.parse(fs.readFileSync(path.join(disco, f), 'utf8'));
  m.scrivi = (f, t) => { fs.mkdirSync(path.dirname(path.join(disco, f)), { recursive: true }); fs.writeFileSync(path.join(disco, f), typeof t === 'string' ? t : JSON.stringify(t)); };
  m.work = path.join(dir, 'repo/work');
  m.gira = async (script, args = [], inputs = {}, env = {}) => {
    fs.writeFileSync(path.join(dir, 'evento.json'), JSON.stringify({ inputs }));
    const p = spawn(process.execPath, ['--experimental-strip-types', path.join(dir, 'repo', script), ...args], { cwd: dir, env: { PATH: `${dir}:${process.env.PATH}`, HOME: dir, DISCO: disco, RUNNER_TEMP: dir, GITHUB_EVENT_PATH: path.join(dir, 'evento.json'),
      NOTIFY_URL: `${qui}/notify`, IG_BASE: qui, DRIVE_BASE: qui, YT_UPLOAD_BASE: qui, OAUTH_URL: `${qui}/token`, TT_BASE: qui, BUFFER_BASE: `${qui}/buffer`, BUFFER_UPLOAD_BASE: qui, YT_CLIENT_ID: 'a', YT_CLIENT_SECRET: 'b', YT_REFRESH_TOKEN: 'c', PUBBLICA_ATTESE: '0.0005', ...env } });
    let log = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { log += d; });
    const codice = await new Promise((ok) => p.on('close', ok));
    for (const x of [NOME, TESTO, 'Zaffiro']) assert.ok(!log.includes(x), `nel log c'è un dato riservato:\n${log}`);
    return { log, codice, avviso: m.avvisi.at(-1) };
  };
  m.chiudi = () => { srv.closeAllConnections(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); };
  return m;
}
const conMondo = async (regola, f) => { const m = await mondo(regola); try { await f(m); } finally { m.chiudi(); } };
const VIDEO = `02 · Fatti/${NOME}/${NOME}.mp4`, REGISTRO = `02 · Fatti/${NOME}/_squadra/registro-pubblicazione.json`;
const reel = (m, x = {}) => { if (!fs.existsSync(path.join(m.disco, VIDEO))) m.scrivi(VIDEO, 'video finto'); return m.gira('scripts/pubblica.mjs', [], { dati: JSON.stringify({ nonce: 'n1', nome: NOME, file: `${NOME}.mp4`, fileId: 'f1', didascalia: TESTO, titolo: NOME, ig: true, ...x }) }); };
const PUBBLICA = 'POST /v24.0/io/media_publish', APRE = /^POST \/drive/, CHIUDE = /^DELETE \/drive/;

test('Reel: due tocchi sullo stesso video → un post, una bozza e un caricamento soli; il secondo giro ridà i link', async () => conMondo(undefined, async (m) => {
  const a = await reel(m, { yt: true, tt: true });
  assert.equal(a.codice, 0, a.log);
  assert.deepEqual([a.avviso.instagram.link, a.avviso.youtube.link, a.avviso.tiktok.bozza], ['https://ig.test/p/1', 'https://youtube.com/shorts/yt1', true]);
  const b = await reel(m, { yt: true, tt: true });
  assert.equal(b.codice, 0, b.log);
  assert.equal(b.avviso.instagram.link, a.avviso.instagram.link);
  assert.deepEqual([PUBBLICA, 'PUT /yt-carica', 'POST /v2/post/publish/inbox/video/init/'].map(m.quante), [1, 1, 1]);
  assert.equal(m.viste.filter((x) => APRE.test(x)).length, m.viste.filter((x) => CHIUDE.test(x)).length, 'il link pubblico si chiude sempre');
  assert.equal((await reel(m, { fileId: 'f2' })).codice, 0);
  assert.equal(m.quante(PUBBLICA), 2, 'un file nuovo invece esce');
}));

test('Reel: 500 su media_publish e post uscito → esito buono, nessun doppione', async () => conMondo((k, n, { m }) => { if (k === PUBBLICA) { m.uscito = true; return { stato: 500, corpo: { error: { message: 'unexpected error' } } }; } return null; }, async (m) => {
  const r = await reel(m);
  assert.equal(r.codice, 0, r.log);
  assert.equal(m.quante(PUBBLICA), 1);
  assert.ok(m.leggi(REGISTRO).instagram.ok);
}));

test('Reel: il giro di prima è morto mentre pubblicava → il nuovo chiede a Instagram e non ripubblica', async () => conMondo(undefined, async (m) => {
  m.scrivi(REGISTRO, { instagram: { fileId: 'f1', contenitore: 'c9', prova: true, quando: new Date().toISOString() } });
  m.uscito = true;
  const r = await reel(m);
  assert.deepEqual([r.codice, r.avviso.instagram.ok, r.avviso.instagram.prova, m.quante(PUBBLICA)], [0, true, true, 0], r.log);
  m.uscito = false; m.scrivi(REGISTRO, { instagram: { fileId: 'f1', contenitore: 'c9', quando: new Date().toISOString() } });
  assert.equal((await reel(m, { percorso: `03 · Da pubblicare/${NOME}.mp4` })).codice, 0);
  assert.equal(m.quante(PUBBLICA), 1, 'se non era uscito, si pubblica');
}));

test('sfida dei ganci: tre aperture = tre post e tre voci nel registro; un secondo tocco non ne fa altri, e il video resta in 02', async () => conMondo(undefined, async (m) => {
  for (const [sfida, fileId] of [['A', 'f1'], ['B', 'f2'], ['C', 'f3'], ['A', 'f1'], ['B', 'f2']]) {
    const r = await reel(m, { sfida, fileId, prova: 'MANUAL' });
    assert.deepEqual([r.codice, r.avviso.instagram.id, r.avviso.instagram.prova, r.avviso.spostato], [0, 'post', true, undefined], r.log);
  }
  assert.equal(m.quante(PUBBLICA), 3);
  assert.deepEqual(Object.keys(m.leggi(REGISTRO)).sort(), ['instagram-A', 'instagram-B', 'instagram-C']);
  assert.ok(fs.existsSync(path.join(m.disco, VIDEO)));
  assert.equal((await reel(m)).avviso.instagram.gia, true, 'lo stesso file non esce nemmeno col Pubblica di sempre');
  assert.equal(m.quante(PUBBLICA), 3);
}));

test('video scelto da 29: esce una volta sola, resta dov\'è, registro ed esito nella sua cartella di servizio', async () => conMondo(undefined, async (m) => {
  const percorso = `29 - Ultra montaggio/${NOME}.mp4`, casa = '00 · Preparazione/_pubblica/IDFINTO01';
  m.scrivi(percorso, 'video finto');
  const x = { percorso, casa };
  for (let i = 0; i < 2; i++) { const r = await reel(m, x); assert.equal(r.codice, 0, r.log); assert.ok(!r.avviso.spostato); }
  assert.equal(m.quante(PUBBLICA), 1);
  assert.ok(fs.existsSync(path.join(m.disco, percorso)));
  assert.ok(m.leggi(`${casa}/_squadra/registro-pubblicazione.json`).instagram.ok);
  assert.ok(m.leggi(`${casa}/_squadra/pubblicato.json`).instagram.ok);
  assert.ok(!fs.existsSync(path.join(m.disco, REGISTRO)));
}));

test('🧾 ID e visibilità: dalla consegna al registro, all\'esito e al bot; una volta scritti non cambiano', async () => conMondo(undefined, async (m) => {
  const produzione_id = `prd_${'1a'.repeat(16)}`, video_id = await videoId(produzione_id), consegna = `02 · Fatti/${NOME}/consegna.json`;
  m.scrivi(consegna, { schemaVersion: 2, produzione_id, video_id, finale: { fileId: 'f1' } });
  const r = await reel(m, { yt: true, tt: true, prova: 'MANUAL' });
  assert.equal(r.codice, 0, r.log);
  const reg = m.leggi(REGISTRO), uscite = usciteDi(reg);
  assert.deepEqual(uscite.map((u) => [u.piattaforma, u.video_id, u.produzione_id, u.visibilita]), [['instagram', video_id, produzione_id, 'trial'], ['youtube', video_id, produzione_id, reg.youtube.privato ? 'bozza' : 'followers'], ['tiktok', video_id, produzione_id, 'bozza']]);
  assert.deepEqual(uscite.flatMap(erroriUscita), []);
  for (const x of [r.avviso, m.leggi(`02 · Fatti/${NOME}/_squadra/pubblicato.json`)]) assert.deepEqual([x.instagram.video_id, x.instagram.visibilita, x.tiktok.visibilita], [video_id, 'trial', 'bozza']);
  // la consegna cambia dopo: l'ID del video già uscito resta quello
  m.scrivi(consegna, { produzione_id, video_id: `vid_${'9'.repeat(32)}`, finale: { fileId: 'f1' } });
  assert.equal((await reel(m)).avviso.instagram.video_id, video_id);
  // un'altra apertura della sfida è un altro video dello stesso ordine; uno senza consegna prende l'ID dal suo file; Reel normale = followers
  assert.equal((await reel(m, { sfida: 'B', fileId: 'f2', prova: 'MANUAL' })).avviso.instagram.video_id, await videoId(produzione_id, 'sfida-B'));
  const v = (await reel(m, { fileId: 'f7', prova: '' })).avviso.instagram;
  assert.deepEqual([v.video_id, v.produzione_id, v.visibilita], [await videoDaFile('f7'), undefined, 'followers']);
}));

test('Reel: registro illeggibile → ci si ferma prima di pubblicare', async () => conMondo(undefined, async (m) => {
  m.scrivi('giu-cat', '');
  const r = await reel(m);
  assert.equal(r.codice, 1);
  assert.match(r.avviso.errore, /per non rischiare un doppione/);
  assert.equal(m.quante(PUBBLICA), 0);
}));

test('Reel: link pubblico che non si toglie → il post resta buono e Denis lo sa', async () => conMondo((k) => (CHIUDE.test(k) ? { stato: 403 } : null), async (m) => {
  const r = await reel(m);
  assert.equal(r.avviso.instagram.ok, true);
  assert.match(r.avviso.errore, /link pubblico .* rimasto aperto/);
}));

test('Reel: il bot non risponde → il giro va in rosso e lo step del workflow gli manda l\'esito vero', async () => conMondo((k, n) => (k === 'POST /notify' && n <= 3 ? { stato: 500 } : null), async (m) => {
  const r = await reel(m);
  assert.equal(r.codice, 1);
  assert.ok(!fs.existsSync(path.join(m.work, 'avvisato')));
  assert.equal(JSON.parse(fs.readFileSync(path.join(m.work, 'pubblicato.json'), 'utf8')).instagram.ok, true);
}));

test('YouTube: la rete cade a metà → si riprende dal punto giusto, mai da capo', async () => {
  const arrivati = [];
  await conMondo((k, n, { testate, corpo }) => {
    if (k !== 'PUT /yt-carica') return null;
    arrivati.push([testate['content-range'] || '', corpo.toString()]);
    return n === 1 ? { stato: 503 } : n === 2 ? { stato: 308, testate: { range: 'bytes=0-4' } } : null;
  }, async (m) => {
    const r = await reel(m, { ig: false, yt: true });
    assert.equal(r.codice, 0, r.log);
    assert.deepEqual(arrivati, [['', 'video finto'], ['bytes */11', ''], ['bytes 5-10/11', ' finto']]);
    assert.equal(m.viste.filter((x) => x.startsWith('POST /upload/youtube')).length, 1);
  });
});

test('TikTok: una bozza ancora in elaborazione si aspetta, non se ne carica un\'altra', async () => conMondo(undefined, async (m) => {
  m.scrivi(REGISTRO, { tiktok: { fileId: 'f1', publishId: 'tt0', quando: new Date().toISOString() } });
  const r = await reel(m, { ig: false, tt: true });
  assert.deepEqual([r.codice, r.avviso.tiktok.ok, m.quante('POST /v2/post/publish/inbox/video/init/')], [0, true, 0], r.log);
}));

test('TikTok: dopo l\'attesa sta ancora elaborando → non è un errore, il giro resta verde e il bot lo dice', async () => conMondo((k) => (k === 'POST /v2/post/publish/status/fetch/' ? { corpo: { data: { status: 'PROCESSING_UPLOAD' } } } : null), async (m) => {
  const r = await reel(m, { tt: true });
  assert.deepEqual([r.codice, r.avviso.instagram.ok, r.avviso.tiktok.ok, r.avviso.tiktok.inAttesa], [0, true, false, true], r.log);
}));

// ---------- TikTok pubblicato davvero, con Buffer (29/12) ----------
/** Buffer finto: `b.posts` sono i post nati, `b.creati` le richieste di crearne uno, `b.crea` cambia la risposta. */
function bufferFinto(x = {}) {
  const b = { posts: [], creati: [], pezzi: [], canali: [{ id: 'ig', service: 'instagram' }, { id: 'tk', service: 'tiktok' }], esito: 'sent', chiave: 'buf', ...x };
  b.regola = (k, volta, { corpo, testate, m }) => {
    if (k === 'GET /tt-token') return { corpo: { token: 'tt', ...(b.chiave ? { buffer: b.chiave } : {}) } };
    if (k === 'POST /uploads') return { stato: 201, testate: { location: '/uploads/u1' } };
    if (k === 'PATCH /uploads/u1') { const r = b.pezzo?.(volta); if (r) return r; b.pezzi.push([testate['upload-offset'], corpo.length]); return { corpo: { id: 'file1', status: 'ready' } }; }
    if (k === 'HEAD /uploads/u1') return { testate: { 'upload-offset': '0' } };
    if (k !== 'POST /buffer') return null;
    assert.equal(testate.authorization, 'Bearer buf');
    const { query, variables: v } = JSON.parse(corpo.toString());
    if (query.includes('organizations')) return { corpo: { data: { account: { organizations: [{ id: 'o1' }] } } } };
    if (query.includes('channels(')) return { corpo: { data: { channels: b.canali } } };
    if (query.includes('createPost')) {
      b.creati.push(v.i);
      b.segnato = m.leggi(REGISTRO).tiktok; // cosa c'era nel registro prima di pubblicare
      const post = { id: `p${b.creati.length}`, status: b.esito, text: v.i.text, createdAt: new Date().toISOString(), schedulingType: b.tipo || 'automatic', externalLink: 'https://tk.test/v/1', error: { message: 'video non valido' }, assets: [{ id: 'file1' }] };
      const r = b.crea?.(post);
      if (r) return r;
      b.posts.push(post);
      return { corpo: { data: { createPost: { __typename: 'PostActionSuccess', post: { id: post.id } } } } };
    }
    if (query.includes('posts(')) return { corpo: { data: { posts: { edges: b.posts.map((node) => ({ node })) } } } };
    return { corpo: { data: { post: b.posts.find((p) => p.id === v.i.id) } } };
  };
  return b;
}
const tk = (m, x = {}) => reel(m, { ig: false, tt: true, ttModo: 'diretto', copertina: 1234.4, ...x });

test('TikTok diretto: esce online col testo e la copertina, si segna prima di pubblicare, e un secondo tocco non lo ripete', async () => {
  const b = bufferFinto();
  await conMondo(b.regola, async (m) => {
    const r = await tk(m);
    assert.deepEqual([r.codice, r.avviso.tiktok], [0, { ok: true, link: 'https://tk.test/v/1', diretto: true, prodotto: false, assetId: 'file1', canale: 'tk', org: 'o1', quando: r.avviso.tiktok.quando, postId: 'p1', video_id: r.avviso.tiktok.video_id, visibilita: 'followers' }], r.log);
    assert.deepEqual(b.creati, [{ channelId: 'tk', text: TESTO, schedulingType: 'automatic', mode: 'shareNow', needsApproval: false, assets: [{ video: { id: 'file1', metadata: { thumbnailOffset: 1234 } } }], metadata: { tiktok: { isBrandedContent: false } } }]);
    assert.deepEqual([b.pezzi, b.segnato.assetId, b.segnato.postId], [[['0', 11]], 'file1', undefined]);
    assert.equal(m.quante('POST /v2/post/publish/inbox/video/init/'), 0, 'nessuna bozza');
    const percorso = `03 · Da pubblicare/${NOME}.mp4`;
    for (const ttModo of ['prodotto', undefined]) { const due = await tk(m, { ttModo, percorso }); assert.deepEqual([due.avviso.tiktok.gia, due.avviso.tiktok.diretto, b.creati.length], [true, true, 1], due.log); }
    assert.equal(m.quante('POST /v2/post/publish/inbox/video/init/'), 0, 'né come bozza');
  });
});

test('TikTok con prodotto: nessuna etichetta da qui, ma l\'esito dice che il prodotto va collegato', async () => {
  const b = bufferFinto();
  await conMondo(b.regola, async (m) => {
    const r = await tk(m, { ttModo: 'prodotto' });
    assert.deepEqual([r.avviso.tiktok.prodotto, b.creati[0].metadata.tiktok.isBrandedContent], [true, false], r.log);
  });
});

test('TikTok diretto: la risposta si perde ma il post c\'è → si ritrova; se non si trova non si riprova da soli', async () => {
  const b = bufferFinto({ crea: (p) => { b.posts.push(p); return 'cade'; } });
  await conMondo(b.regola, async (m) => { const r = await tk(m); assert.deepEqual([r.codice, r.avviso.tiktok.ok, b.creati.length], [0, true, 1], r.log); });
  const c = bufferFinto({ crea: () => ({ stato: 500, corpo: {} }) });
  await conMondo(c.regola, async (m) => { const r = await tk(m); assert.equal(r.codice, 1); assert.match(r.avviso.tiktok.errore, /Guarda sul tuo profilo/); assert.equal(c.creati.length, 1, r.log); });
});

test('TikTok diretto: il giro di prima è morto dopo aver pubblicato → il post si ritrova dal file, non se ne fa un altro', async () => {
  const b = bufferFinto();
  b.posts.push({ id: 'p9', status: 'sent', text: 'altro', createdAt: new Date().toISOString(), schedulingType: 'automatic', assets: [{ id: 'file1' }] });
  await conMondo(b.regola, async (m) => {
    m.scrivi(REGISTRO, { tiktok: { fileId: 'f1', diretto: true, assetId: 'file1', canale: 'tk', org: 'o1', quando: new Date().toISOString() } });
    const r = await tk(m, { ttModo: undefined });
    assert.deepEqual([r.avviso.tiktok.ok, r.avviso.tiktok.postId, b.creati.length, m.quante('POST /v2/post/publish/inbox/video/init/')], [true, 'p9', 0, 0], r.log);
  });
});

test('TikTok diretto: un pezzo che cade si riprende da dove era', async () => {
  const b = bufferFinto({ pezzo: (volta) => (volta === 1 ? { stato: 503 } : null) });
  await conMondo(b.regola, async (m) => { const r = await tk(m); assert.deepEqual([r.codice, b.pezzi, b.creati.length], [0, [['0', 11]], 1], r.log); });
});

test('TikTok diretto: gli errori si dicono chiari, il video resta in 02 e niente si dà per online', async () => {
  const casi = [
    [{ chiave: '' }, /BUFFER_API_KEY/], [{ canali: [] }, /nessun account TikTok/], [{ canali: [{ id: 'a', service: 'tiktok' }, { id: 'b', service: 'tiktok' }] }, /più account/],
    [{ canali: [{ id: 'a', service: 'tiktok', isDisconnected: true }] }, /ricollegato/], [{ esito: 'error' }, /video non valido/], [{ tipo: 'notification' }, /promemoria/],
    [{ crea: () => ({ corpo: { data: { createPost: { __typename: 'InvalidInputError', message: 'troppi hashtag' } } } }) }, /^Buffer: troppi hashtag$/],
    [{ crea: () => ({ corpo: { errors: [{ message: 'x', extensions: { code: 'UNAUTHORIZED' } }] } }) }, /non accetta la chiave/],
  ];
  for (const [x, atteso] of casi) {
    const b = bufferFinto(x);
    await conMondo(b.regola, async (m) => {
      const r = await tk(m);
      assert.equal(r.codice, 1, r.log); assert.match(r.avviso.tiktok.errore, atteso); assert.equal(r.avviso.tiktok.ok, false);
      assert.ok(fs.existsSync(path.join(m.disco, VIDEO)), 'il video resta in 02');
    });
  }
});

// ---------- carosello ----------
const DIR = `03 · Da pubblicare/${CAROSELLO}`, ARCHIVIO = `05 · Archivio/_Editoriale/${CAROSELLO}`;
const QA = { verifica: { esito: 'verificato', motivi: [], fonte: { letta: true } } };
function preparaCarosello(m, stato = {}) {
  for (const n of ['01.jpg', '02.jpg']) m.scrivi(`${DIR}/jpg/${n}`, 'foto finta');
  m.scrivi(`${DIR}/caption.txt`, TESTO); m.scrivi(`${DIR}/qa.json`, QA);
  m.scrivi(`${DIR}/stato.json`, { stato: 'pronto', anteprima_inviata: true, ...stato });
}
const carosello = (m) => m.gira('editoriale/pubblica-ig.mjs', ['pubblica', '2026-01-02'], { cartella: CAROSELLO }, { MANUALE: '1' });
const detto = (r) => JSON.stringify(r.avviso);

test('Carosello: esce, va in archivio e il secondo tocco non lo ripete', async () => conMondo(undefined, async (m) => {
  preparaCarosello(m);
  const r = await carosello(m);
  assert.equal(r.codice, 0, r.log);
  assert.equal(m.leggi(`${ARCHIVIO}/stato.json`).stato, 'pubblicato');
  await carosello(m);
  assert.equal(m.quante(PUBBLICA), 1);
}));

test('Carosello: uscito ma l\'archivio non va → resta «pubblicato», mai «non pubblicato»', async () => conMondo(undefined, async (m) => {
  preparaCarosello(m); m.scrivi('giu-moveto', '');
  const r = await carosello(m);
  assert.equal(r.codice, 0, r.log);
  assert.match(detto(r), /Carosello pubblicato[\s\S]*spostala tu/);
  assert.equal(m.leggi(`${DIR}/stato.json`).stato, 'pubblicato');
  await carosello(m);
  assert.equal(m.quante(PUBBLICA), 1);
}));

test('Carosello: il giro di prima è morto mentre pubblicava → si chiudono i conti senza ripubblicare', async () => conMondo(undefined, async (m) => {
  preparaCarosello(m, { in_corso: { contenitore: 'c9', quando: new Date().toISOString() } }); m.uscito = true;
  const r = await carosello(m);
  assert.deepEqual([r.codice, m.quante(PUBBLICA)], [0, 0], r.log);
  assert.equal(m.leggi(`${ARCHIVIO}/stato.json`).stato, 'pubblicato');
}));

test('Carosello: Drive non risponde → errore chiaro, non «nessun carosello»', async () => conMondo(undefined, async (m) => {
  preparaCarosello(m); m.scrivi('giu-lsjson', '');
  const r = await carosello(m);
  assert.equal(r.codice, 1);
  assert.match(detto(r), /non pubblicato/);
}));

test('i giri in attesa non si perdono e lo step finisce prima del job', () => {
  for (const f of ['pubblica.yml', 'editoriale-pubblica.yml', 'editoriale-genera.yml', 'editoriale-shop.yml']) assert.match(fs.readFileSync(path.join(ROOT, '.github/workflows', f), 'utf8'), /cancel-in-progress: false\n {2}queue: max/, f);
  for (const f of ['pubblica.yml', 'editoriale-pubblica.yml']) {
    const y = fs.readFileSync(path.join(ROOT, '.github/workflows', f), 'utf8'), min = (re) => Number(re.exec(y)[1]);
    assert.ok(min(/^ {8}timeout-minutes: (\d+)/m) + 5 <= min(/^ {4}timeout-minutes: (\d+)/m), f);
  }
});
