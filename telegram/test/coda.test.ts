// 🗓 Coda di pubblicazione: approvazione in blocco, uscita all'ora giusta una volta sola, prodotti che aspettano Denis su TikTok. Nomi inventati.
import assert from 'node:assert/strict';
import { test as prova } from 'node:test';
import { avvisi, azzera, bottoni, chiamate, dati, env, guasti, lanciati, memoria, messaggi, notifica, ORA, premi, scrivi, spedisciVideo, testoDi, type Esito } from './bot-finto';
import { cambiaCoda, daRoma, leggiQuando, postiLiberi, prendiCoda, TARDI, type Voce } from '../src/coda';
// dopo bot-finto, che finge i moduli di Cloudflare
const { default: bot } = await import('../src/index');

const MIN = 60_000, G = 24 * 60 * MIN; // ORA = lunedì 28/12/2026, 18:30 di Roma
const ultimo = (e: Esito) => messaggi(e).at(-1)!;
const coda = () => (memoria.get('coda') as Voce[] | undefined) || [];
const memo = (id: string) => memoria.get(`run:${id}`) as { pubblicato?: string; pubblica: { percorso?: string } };
const video = (id: string, nome: string, altro = {}) => {
  memoria.set(`run:${id}`, { nome, pubblica: { fileId: `F${id}`, file: `${nome} - FINALE.mp4`, didascalia: `Testo di ${nome}`, ...altro } });
  memoria.set('video', [{ runId: id, nome, quando: ORA - Number(id), corpo: 'x' }, ...(memoria.get('video') as object[])]);
};
/** un minuto del cron, con l'orologio finto portato a `t` */
async function cron(t: number): Promise<Esito> {
  chiamate.length = 0; lanciati.length = 0;
  const lavori: Promise<unknown>[] = [], fermo = Date.now;
  Date.now = () => t;
  try { await bot.scheduled({ scheduledTime: ORA + MIN }, env, { waitUntil: (p) => { lavori.push(p); } }); await Promise.all(lavori); } finally { Date.now = fermo; }
  return { chiamate: [...chiamate], esterne: 0, lanci: lanciati.filter((l) => l.dove === 'pubblica.yml') };
}
const inviato = (e: Esito, i = 0) => JSON.parse((e.lanci[i].inputs as { inputs: { dati: string } }).inputs.dati);
const prepara = () => { azzera(); env.IG_TOKEN = 'IGchiave'; env.BUFFER_API_KEY = 'b'; memoria.set('video', []); video('911', 'Lampada Luna'); video('912', 'Zaino Vento'); video('913', 'Teiera Ambra'); };
const test = (nome: string, fai: () => unknown) => prova(nome, async () => { prepara(); await fai(); });

test('tre video approvati insieme: niente esce prima, poi uno per giorno, all\'ora scelta e una volta sola', async () => {
  await premi('cq:add');
  for (const x of ['cq:t:912', 'cq:t:911', 'cq:t:913', 'cq:t:913']) await premi(x);
  const piano = ultimo(await premi('cq:av'));
  assert.match(testoDi(piano), /mar 29 dic, 18:30<\/b> · Zaino Vento[\s\S]*mer 30 dic, 18:30<\/b> · Lampada Luna[\s\S]*gio 31 dic, 18:30<\/b> · Teiera Ambra 📸 ▶️ 🎵🛍/);
  assert.equal(coda().length, 0, 'senza il tasto verde niente entra in coda');
  const ok = await premi('cq:ok');
  assert.equal(ok.lanci.length, 0);
  assert.deepEqual(coda().map((v) => [v.runId, v.modo, v.prova]), [['912', 'diretto', 'manuale'], ['911', 'diretto', 'manuale'], ['913', 'prodotto', 'manuale']]);
  await premi('cq:ok');
  assert.equal(coda().length, 3, 'il secondo tocco non raddoppia');

  assert.equal((await cron(ORA + G - MIN)).lanci.length, 0);
  // Denis cambia impostazione dopo aver approvato: vale quello che ha approvato
  memoria.set('impostazioni', { prova: 'no' });
  const via = await cron(ORA + G), d = inviato(via);
  assert.equal(via.lanci.length, 1);
  assert.deepEqual([d.fileId, d.ig, d.yt, d.tt, d.ttModo, d.prova], ['F912', true, true, true, 'diretto', 'MANUAL']);
  assert.equal(messaggi(via).length, 0, 'un messaggio solo, quando è online');
  assert.equal((await cron(ORA + G + MIN)).lanci.length, 0);
  const fatto = await notifica({ tipo: 'pubblicato', nonce: d.nonce, instagram: { ok: true, link: 'https://instagram.com/reel/a' }, youtube: { ok: true, link: 'https://youtu.be/a' }, tiktok: { ok: true, diretto: true, link: 'https://tiktok.com/a' } });
  assert.match(testoDi(ultimo(fatto)), /Zaino Vento è uscito/);
  assert.equal(ultimo(fatto).metodo, 'sendMessage', 'un messaggio nuovo: una modifica non suona');
  assert.deepEqual(coda().map((v) => v.runId), ['911', '913']);
});

test('video con prodotto: Instagram e YouTube da soli, TikTok solo col tocco, coi link di prima e il file in 03', async () => {
  await premi('cq:una:911:p');
  const d = inviato(await cron(coda()[0].quando));
  assert.deepEqual([d.ig, d.yt, d.tt], [true, true, false]);
  const e = ultimo(await notifica({ tipo: 'pubblicato', nonce: d.nonce, instagram: { ok: true, link: 'https://instagram.com/reel/a' }, youtube: { ok: true, link: 'https://youtu.be/a' }, spostato: true }));
  assert.match(testoDi(e), /TikTok aspetta te/); assert.ok(dati(e).includes('cq:tt:911'));
  assert.equal((await cron(ORA + 9 * G)).lanci.length, 0, 'TikTok non parte mai da solo');
  const tt = await premi('cq:tt:911'), t = inviato(tt);
  assert.deepEqual([t.ig, t.yt, t.tt, t.ttModo, t.percorso], [false, false, true, 'prodotto', '03 · Da pubblicare/Lampada Luna - FINALE.mp4']);
  assert.equal((await premi('cq:tt:911')).lanci.length, 0, 'due tocchi, un post');
  // TikTok dice di no: si può riprovare, e i link di prima non si perdono
  const no = ultimo(await notifica({ tipo: 'pubblicato', nonce: t.nonce, tiktok: { ok: false, errore: 'rifiutato' } }));
  assert.ok(dati(no).includes('cq:tt:911')); assert.match(memo('911').pubblicato!, /instagram.*\n.*youtu/);
  const t2 = inviato(await premi('cq:tt:911'));
  const si = ultimo(await notifica({ tipo: 'pubblicato', nonce: t2.nonce, tiktok: { ok: true, diretto: true, prodotto: true, link: 'https://tiktok.com/a' } }));
  assert.match(testoDi(si), /Collega subito il prodotto/);
  assert.match(memo('911').pubblicato!, /instagram[\s\S]*youtu[\s\S]*tiktok/); assert.equal(coda().length, 0);
});

test('prodotto con solo TikTok: all\'ora arriva il promemoria, nessun lancio', async () => {
  video('914', 'Penna Grafite', { ig: false, yt: false });
  await premi('cq:una:914:p');
  const e = await cron(coda()[0].quando);
  assert.equal(e.lanci.length, 0); assert.match(testoDi(ultimo(e)), /È l'ora di Penna Grafite/);
  assert.equal(inviato(await premi('cq:tt:914')).tt, true);
});

test('GitHub giù: riprova ogni minuto, dopo mezz\'ora si ferma e lo dice; un giro sparito si segnala', async () => {
  await premi('cq:una:911:n');
  const q = coda()[0].quando;
  guasti.github = 503;
  assert.equal(messaggi(await cron(q)).length, 0); assert.equal(coda()[0].partito, undefined);
  guasti.github = 204;
  assert.equal((await cron(q + MIN)).lanci.length, 1);
  const s = await cron(q + 100 * MIN);
  assert.equal(s.lanci.length, 0); assert.match(testoDi(ultimo(s)), /non so com'è andata/);
  assert.equal(memo('911').pubblicato, undefined); assert.equal(coda().length, 0);

  await premi('cq:una:912:n');
  const tardi = await cron(coda()[0].quando + TARDI + MIN);
  assert.equal(tardi.lanci.length, 0); assert.match(testoDi(ultimo(tardi)), /non è uscito/); assert.equal(coda().length, 0);
});

test('non esce due volte né la versione sbagliata: pubblicato a mano, rifatto, versione nuova', async () => {
  await premi('cq:una:911:n');
  assert.equal((await premi('pubn!:911')).lanci.length, 1); assert.equal(coda().length, 0);
  await premi('cq:una:912:n');
  memoria.set('attesa:1', { tipo: 'correzione', nome: 'Zaino Vento', runId: '912', msg: 5 });
  assert.match((await scrivi('taglia prima')).chiamate.map(testoDi).join(), /tolto dalla coda/); assert.equal(coda().length, 0);
  await premi('cq:una:913:n');
  const e = await spedisciVideo({ nome: 'Teiera Ambra', run_id: '920', file_id: 'V', testo: 'fatto', info: JSON.stringify({ durata: 30, pubblica: { fileId: 'N', file: 'n.mp4', didascalia: 'x' } }) });
  assert.ok(e.chiamate.flatMap(dati).includes('cq:una:920')); assert.equal(coda().length, 0);
});

test('chi si può scegliere: niente pubblicati, già in coda, sfide aperte o senza didascalia; i video da Drive sì', async () => {
  memoria.set('run:911', { ...memo('911'), pubblicato: 'x' });
  await premi('cq:una:912:n');
  memoria.set('sfida:913', { runId: '913', nome: 'x', versioni: [{ lettera: 'A', file: 'a', fileId: 'a', uscita: { quando: ORA } }] });
  video('915', 'Sedia Quercia', { didascalia: '' });
  memoria.set('run:pvabc', { nome: 'Orologio Sabbia', quando: ORA - G, pubblica: { fileId: 'O', file: 'o.mp4', didascalia: 'x' } });
  memoria.set('run:pvold', { nome: 'Vecchio', quando: ORA - 30 * G, pubblica: { fileId: 'Q', file: 'q.mp4', didascalia: 'x' } });
  assert.deepEqual(dati(ultimo(await premi('cq:add'))).filter((x) => x.startsWith('cq:t:')).sort(), ['cq:t:915', 'cq:t:pvabc']);
  assert.ok(dati(ultimo(await premi('cq:t:915'))).includes('pubm:915'));
});

test('spostare: giorno dopo, scritto a mano, orario occupato; orari cambiati e togliere', async () => {
  await premi('cq:una:911:n'); await premi('cq:una:912:n'); // mar 29 e mer 30, 18:30
  await premi('cq:g:911:1'); // mercoledì è occupato: giovedì
  assert.deepEqual(coda().map((v) => v.runId), ['912', '911']); assert.equal(coda()[1].quando, ORA + 3 * G);
  assert.match(avvisi(await premi('cq:g:911:-1')).join(), /mar 29/);
  await premi('cq:w:911');
  assert.match(testoDi(ultimo(await scrivi('mercoledì 18:35'))), /occupato/);
  assert.match(testoDi(ultimo(await scrivi('2/1 alle 20'))), /sab 2 gen, 20:00/);
  await premi('cq:x:911'); assert.deepEqual(coda().map((v) => v.runId), ['912']);
  for (const x of ['cq:gi:6', 'cq:h:1230']) await premi(x);
  assert.deepEqual(memoria.get('coda:orari'), { giorni: [1, 2, 3, 4, 5, 6], ore: ['18:30', '12:30'] });
  assert.match(testoDi(ultimo(await premi('menu'))), /In coda: <b>1<\/b>, il prossimo mer 30 dic, 18:30/);
  assert.ok(bottoni(ultimo(await premi('pub:912'))).some((b) => b.callback_data === 'cq:v:912'));
});

test('date in ora di Roma, ora legale e fine anno', () => {
  assert.equal(new Date(daRoma(2027, 3, 27, 18, 30)).toISOString(), '2027-03-27T17:30:00.000Z');
  assert.equal(new Date(daRoma(2027, 3, 28, 18, 30)).toISOString(), '2027-03-28T16:30:00.000Z');
  assert.deepEqual(postiLiberi({ giorni: [6, 7], ore: ['18:30'] }, [], daRoma(2027, 3, 26, 12, 0), 2), [daRoma(2027, 3, 27, 18, 30), daRoma(2027, 3, 28, 18, 30)]);
  assert.deepEqual(postiLiberi({ giorni: [], ore: ['18:30'] }, [], ORA, 1), []);
  const casi: [string, number | null][] = [['venerdì 19:15', daRoma(2027, 1, 1, 19, 15)], ['lunedì 18', daRoma(2027, 1, 4, 18, 0)], ['lunedì 21', daRoma(2026, 12, 28, 21, 0)], ['domani alle 13', daRoma(2026, 12, 29, 13, 0)], ['dopodomani', daRoma(2026, 12, 30, 18, 30)],
    ['2/1 18:30', daRoma(2027, 1, 2, 18, 30)], ['3 gennaio 20.15', daRoma(2027, 1, 3, 20, 15)], ['12:00', daRoma(2026, 12, 29, 12, 0)], ['oggi 12:00', null], ['31/2 18:00', null], ['27/12 10:00', null], ['quando vuoi', null], ['domani 25:00', null]];
  for (const [t, atteso] of casi) assert.equal(leggiQuando(t, ORA, '18:30'), atteso, t);
});

test('due giri del cron insieme non prendono lo stesso video', async () => {
  const m = new Map<string, unknown>(), s = { get: async (k: string) => m.get(k), put: async (k: string, v: unknown) => { m.set(k, v); } };
  await cambiaCoda(s, [{ runId: '1', nome: 'x', chat: '1', quando: ORA, prova: 'manuale' }]);
  assert.equal((await prendiCoda(s, ORA)).escono.length, 1); assert.equal((await prendiCoda(s, ORA)).escono.length, 0);
});
