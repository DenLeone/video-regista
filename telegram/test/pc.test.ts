// 🖥 Monta sul PC: dal tasto nel bot al video in chat, con Telegram finto, un PC finto e un tablet finto.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  if (s === 'cloudflare:workers') return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
  return next(s, c);
}`));

type Chiamata = { metodo: string; url: string; corpo: any };
const chiamate: Chiamata[] = [];
let numero = 100;
globalThis.fetch = (async (u: string | URL | Request, o?: RequestInit) => {
  const url = String(u);
  if (!url.includes('api.telegram.org')) return new Response('{}', { status: 404 });
  const metodo = new URL(url).pathname.split('/').pop() || '';
  const testo = o?.body instanceof ReadableStream ? await new Response(o.body).text() : String(o?.body || '{}');
  chiamate.push({ metodo, url, corpo: metodo === 'sendVideo' ? testo : JSON.parse(testo) });
  return Response.json({ ok: true, result: { message_id: metodo.startsWith('edit') ? 0 : ++numero } });
}) as typeof fetch;

const { default: bot, Memoria } = await import('../src/index');
const dati = new Map<string, unknown>();
const storage = {
  get: async (k: string) => structuredClone(dati.get(k)), put: async (k: string, v: unknown) => { dati.set(k, structuredClone(v)); },
  delete: async (k: string) => { dati.delete(k); }, setAlarm: async () => {},
  list: async ({ prefix }: { prefix: string }) => new Map([...dati].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1))),
};
const memoria = new Memoria({ storage }, {});
const env: any = { ALLOWED_CHAT_ID: '1', TELEGRAM_SECRET: 's', TELEGRAM_BOT_TOKEN: 't', NOTIFY_TOKEN: 'n', GITHUB_TOKEN: 'g', GITHUB_REPO: 'x/y', MEMORIA: { idFromName: () => 'm', get: () => memoria } };

async function manda(update: unknown) {
  chiamate.length = 0;
  const lavori: Promise<unknown>[] = [];
  await bot.fetch(new Request('https://bot.test/tg', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 's' }, body: JSON.stringify(update) }), env, { waitUntil: (p: Promise<unknown>) => { lavori.push(p); } });
  await Promise.all(lavori);
  return chiamate.filter((c) => /^send|^edit/.test(c.metodo));
}
const scrivi = (text: string, altro = {}) => manda({ message: { chat: { id: 1 }, message_id: 1, text, ...altro } });
const premi = (data: string, message_id = 5) => manda({ callback_query: { id: 'c', data, message: { chat: { id: 1 }, message_id } } });
const testo = (c: Chiamata[]) => c.map((x) => x.corpo.text).join('\n');
const tasti = (c: Chiamata[]): string[] => c.flatMap((x) => (x.corpo.reply_markup?.inline_keyboard || []).flat().map((b: any) => b.callback_data));
const errori = () => chiamate.filter((c) => /Errore del bot/.test(c.corpo.text || ''));
const chiedi = (strada: string, chiave: string, corpo?: unknown) => {
  chiamate.length = 0;
  return bot.fetch(new Request(`https://bot.test${strada}`, { method: corpo ? 'POST' : 'GET', headers: { 'x-ultra-chiave': chiave }, body: corpo ? JSON.stringify(corpo) : undefined }), env, { waitUntil: () => {} });
};
const ordini = async (chiave: string) => ((await (await chiedi('/pc/ordini', chiave)).json()) as { ordini: any[] }).ordini;
const sveglia = async () => (await (await chiedi('/pc/sveglia', tablet)).json()) as { sveglia: boolean; pc: boolean; sonno: string | null };
const sospendi = async () => ((await (await chiedi('/pc/ordini', pc)).json()) as any).sospendi;
let pc = '', tablet = '';

test('si collega con un codice usato una volta sola, e il bot tiene solo le impronte', async () => {
  assert.match(testo(await premi('pc')), /non è ancora collegato/);
  const codice = /<code>(\d{8})<\/code>/.exec(testo(await premi('pc:collega')))![1];
  assert.equal((await chiedi('/pc/collega', '', { codice: '00000000' === codice ? '1' : '00000000' })).status, 401);
  const r = await chiedi('/pc/collega', '', { codice });
  assert.equal(r.status, 200);
  ({ pc, tablet } = (await r.json()) as { pc: string; tablet: string });
  assert.ok(pc.length > 40 && tablet.length > 40 && pc !== tablet);
  assert.equal((await chiedi('/pc/collega', '', { codice })).status, 401);
  assert.ok(!JSON.stringify([...dati]).includes(pc) && !JSON.stringify([...dati]).includes(tablet));
});

test('dopo cinque codici sbagliati anche quello giusto non vale più', async () => {
  const codice = /<code>(\d{8})<\/code>/.exec(testo(await premi('pc:collega')))![1];
  for (let i = 0; i < 5; i++) await chiedi('/pc/collega', '', { codice: 'x' });
  assert.equal((await chiedi('/pc/collega', '', { codice })).status, 401);
  assert.equal((await chiedi('/pc/ordini', pc)).status, 200); // il PC di prima resta collegato
});

test('senza chiave non si entra, e il tablet può solo sapere se svegliare il PC', async () => {
  for (const s of ['/pc/ordini', '/pc/sveglia']) assert.equal((await chiedi(s, 'sbagliata')).status, 401);
  assert.equal((await chiedi('/pc/ordini', tablet)).status, 401);
  assert.equal((await chiedi('/pc/stato', tablet, { ordine: 'x', stato: 'fatto' })).status, 401);
  assert.equal((await sveglia()).sveglia, false);
});

const INFO = { cartelle: ['Bottiglia', 'Caffè <lungo>'], stili: [{ id: 'high_retention', nome: 'High retention' }, { id: 'elenco', nome: 'Elenco' }], stile: 'high_retention', durata_s: 30 };

test('dai tasti: cartella, stile, durata, via; il PC lo prende e racconta come va', async () => {
  assert.equal((await chiedi('/pc/info', pc, INFO)).status, 200);
  const menu = await premi('pc');
  assert.ok(['pc:f:0', 'pc:f:1', 'menu'].every((x) => tasti(menu).includes(x)));
  await premi('pc:f:1');
  await premi('pc:s:1');
  assert.match(testo(await premi('pc:d:45')), /Caffè &lt;lungo&gt;[\s\S]*Elenco[\s\S]*45 s/);
  await scrivi('punta sul prezzo');
  const via = await premi('pc:via');
  assert.equal(errori().length, 0);
  const [o] = await ordini(pc);
  assert.deepEqual({ ...o, id: 0, quando: 0 }, { id: 0, quando: 0, tipo: 'nuovo', testo: 'Caffè <lungo>', stile: 'elenco', durata_s: 45, nota: 'punta sul prezzo' });
  assert.ok(tasti(via).includes(`pc:x:${o.id}`));
  assert.equal((await sveglia()).sveglia, true);

  // mentre cerca i file l'ordine resta: se il PC si spegne, il tablet lo richiama
  await chiedi('/pc/stato', pc, { ordine: o.id, stato: 'cerco', messaggio: 'Trovati 3 file' });
  assert.equal((await ordini(pc)).length, 1);
  await chiedi('/pc/stato', pc, { ordine: o.id, stato: 'in_corso', messaggio: 'Monto', quota: 0.5 });
  assert.match(testo(chiamate), /▰▰▰▰▰▱▱▱▱▱ {2}Monto/);
  assert.equal((await ordini(pc)).length, 0);
  assert.equal((await sveglia()).sveglia, false);

  // ✖️ Ferma arriva al PC, e sparisce quando il PC si è fermato
  await premi(`pc:x:${o.id}`);
  assert.deepEqual(((await (await chiedi('/pc/ordini', pc)).json()) as any).ferma, [o.id]);
  await chiedi('/pc/stato', pc, { ordine: o.id, stato: 'annullato', messaggio: 'Annullato' });
  assert.deepEqual(((await (await chiedi('/pc/ordini', pc)).json()) as any).ferma, []);
});

test('scritto tutto insieme; il video arriva in chat e rispondendo si cambia', async () => {
  await scrivi('/pc bottiglia, 45 secondi');
  await premi('pc:via');
  const [o] = await ordini(pc);
  assert.equal(o.testo, 'bottiglia, 45 secondi');
  chiamate.length = 0;
  const r = await bot.fetch(new Request(`https://bot.test/pc/video?ordine=${o.id}`, { method: 'POST', headers: { 'x-ultra-chiave': pc, 'content-type': 'multipart/form-data; boundary=x' }, body: '--x video --x--' }), env, { waitUntil: () => {} });
  assert.equal(r.status, 200);
  const dove = new URL(chiamate[0].url).searchParams;
  assert.ok(dove.get('chat_id') === '1' && chiamate[0].corpo === '--x video --x--');
  assert.deepEqual(JSON.parse(dove.get('reply_markup')!).inline_keyboard[0].map((b: any) => b.callback_data), [`pc:ok:${o.id}`, `pc:m:${o.id}`]);
  const video = numero;
  await chiedi('/pc/stato', pc, { ordine: o.id, stato: 'fatto', titolo: 'Bottiglia' });
  assert.match(testo(chiamate), /Pronto/);
  await scrivi('togli il prezzo', { reply_to_message: { message_id: video } });
  const [c] = await ordini(pc);
  assert.deepEqual([c.tipo, c.di, c.nota], ['cambia', o.id, 'togli il prezzo']);
  await chiedi('/pc/stato', pc, { ordine: c.id, stato: 'errore', messaggio: 'Disco pieno.', rimedio: 'Libera spazio.' });
  assert.match(testo(chiamate), /Disco pieno\.\nLibera spazio\./);
  await premi(`pc:r:${c.id}`);
  const [d] = await ordini(pc);
  assert.deepEqual([d.tipo, d.di], ['riprova', c.id]);
  // annullato prima che il PC lo prenda: il PC che l'ha già visto si ferma
  await premi(`pc:x:${d.id}`);
  assert.equal((await ordini(pc)).length, 0);
  assert.deepEqual(await (await chiedi('/pc/stato', pc, { ordine: d.id, stato: 'in_coda' })).json(), { ferma: true });
});

test('se il PC non si sveglia lo dice, una volta sola', async () => {
  await scrivi('/pc bottiglia');
  await premi('pc:via');
  const [o] = await ordini(pc);
  await chiedi('/pc/sveglia', tablet);
  assert.equal(chiamate.length, 0);
  dati.set(`pc:attesa:${o.id}`, { ...o, quando: Date.now() - 4 * 60_000 });
  await chiedi('/pc/sveglia', tablet);
  assert.match(testo(chiamate), /non si sveglia/);
  await chiedi('/pc/sveglia', tablet);
  assert.equal(chiamate.length, 0);
});

test('dice subito se il tablet non risponde', async () => {
  dati.set('pc:visto:pc', Date.now() - 3 * 3_600_000);
  dati.set('pc:visto:tablet', Date.now() - 30 * 60_000);
  await scrivi('/pc bottiglia');
  assert.match(testo(await premi('pc:via')), /tablet non risponde · visto 30 min fa/);
});

test('✅ Approva sospende il PC: lo dice una volta sola, e la chat sa com\'è andata', async () => {
  dati.set('pc:scheda:v1', { chat: '1', titolo: 'Occhiali <X>', stato: 'fatto', quando: Date.now() });
  dati.set('pc:visto:pc', Date.now());
  const r = await premi('pc:ok:v1', 77);
  assert.ok(chiamate.some((c) => c.metodo === 'editMessageReplyMarkup' && c.corpo.message_id === 77 && !c.corpo.reply_markup.inline_keyboard.length));
  assert.match(testo(r), /Occhiali &lt;X&gt;<\/b> approvato\.\n🌙 Chiedo/);
  const messaggio = numero;
  assert.equal(await sospendi(), 'approva');
  assert.equal(await sospendi(), null);
  await chiedi('/pc/sospeso', pc, { esito: 'lavora' });
  assert.match(testo(chiamate), /appena finisce/);
  await chiedi('/pc/sospeso', pc, { esito: 'sospendo' });
  assert.deepEqual([chiamate[0].corpo.message_id, /PC sospeso/.test(chiamate[0].corpo.text)], [messaggio, true]);
  assert.equal((await chiedi('/pc/sospeso', pc, { esito: 'boh' })).status, 400);
});

test('una richiesta vecchia non sospende il PC al risveglio dopo, e a PC spento non si chiede', async () => {
  dati.set('pc:visto:pc', Date.now());
  await premi('pc:ok:v1');
  dati.set('pc:sonno', { ...(dati.get('pc:sonno') as object), quando: Date.now() - 2 * 60_000 });
  assert.equal(await sospendi(), null);
  dati.delete('pc:sonno');
  dati.set('pc:visto:pc', Date.now() - 3_600_000);
  assert.match(testo(await premi('pc:ok:v1')), /già a riposo/);
  assert.equal(dati.get('pc:sonno'), undefined);
});

test('/sospendi: a PC fermo si sospende e lo dice; a PC già a riposo non c\'è niente da fare', async () => {
  dati.delete('pc:sonno');
  dati.set('pc:visto:pc', Date.now() - 3_600_000);
  assert.match(testo(await scrivi('/sospendi')), /a riposo[\s\S]*niente da sospendere/);
  assert.equal(dati.get('pc:sonno'), undefined);
  dati.set('pc:visto:pc', Date.now());
  assert.ok(tasti(await premi('pc')).includes('pc:dormi'));
  assert.match(testo(await premi('pc:dormi')), /Chiedo al PC/);
  const messaggio = numero;
  assert.deepEqual([await sospendi(), await sospendi()], ['bot', null]);
  await chiedi('/pc/sospeso', pc, { esito: 'sospendo' });
  assert.deepEqual([chiamate[0].metodo, chiamate[0].corpo.message_id, chiamate[0].corpo.text], ['editMessageText', messaggio, '🌙 PC sospeso.']);
});

test('😴 con un edit in corso: aspetta, si può ripensarci, e la conferma finale fa suonare il telefono', async () => {
  const chiede = async () => (await (await chiedi('/pc/ordini', pc)).json()) as { sospendi: string | null; resta: boolean };
  dati.set('pc:visto:pc', Date.now());
  await scrivi('/sospendi');
  await chiede();
  await chiedi('/pc/sospeso', pc, { esito: 'lavora', perche: 'edit' });
  assert.match(testo(chiamate), /edit in Resolve/);
  assert.deepEqual(tasti(chiamate), ['pc:resta', 'pc:subito']);
  assert.ok(tasti(await premi('pc')).includes('pc:resta'));
  // resta acceso: vale anche se il PC lo legge tardi, e una volta sola
  await premi('pc:resta', numero);
  dati.set('pc:sonno', { ...(dati.get('pc:sonno') as object), quando: Date.now() - 5 * 60_000 });
  assert.deepEqual([await chiede(), await chiede()].map((x) => [x.sospendi, x.resta]), [[null, true], [null, false]]);
  await chiedi('/pc/sospeso', pc, { esito: 'resta' });
  assert.deepEqual([testo(chiamate), tasti(chiamate)], ['☀️ Il PC resta acceso.', []]);
  assert.equal((await premi('pc:subito')).length, 0); // non sta più aspettando
  assert.equal((await chiede()).sospendi, null);
  // di nuovo, e questa volta arriva in fondo
  await scrivi('/sospendi');
  await chiede();
  await chiedi('/pc/sospeso', pc, { esito: 'lavora', perche: 'coda' });
  assert.deepEqual(tasti(chiamate), ['pc:resta']);
  await chiedi('/pc/sospeso', pc, { esito: 'sospendo' });
  const nuovo = chiamate.find((c) => c.metodo === 'sendMessage')!;
  assert.deepEqual([nuovo.corpo.text, nuovo.corpo.disable_notification], ['🌙 PC sospeso.', false]);
  // subito: non aspetta gli edit
  dati.set('pc:visto:pc', Date.now());
  await scrivi('/sospendi');
  await chiede();
  await chiedi('/pc/sospeso', pc, { esito: 'lavora', perche: 'edit' });
  await premi('pc:subito', numero);
  assert.equal((await chiede()).sospendi, 'subito');
});

test('se il PC resta acceso lo stesso, la chat lo sa una volta sola', async () => {
  const messaggi = () => testo(chiamate.filter((c) => c.metodo === 'sendMessage'));
  const chiesto = (altro: object) => dati.set('pc:sonno', { quando: Date.now(), da: 'bot', chat: '1', msg: 9, ...altro });
  for (const o of await ordini(pc)) await chiedi('/pc/stato', pc, { ordine: o.id, stato: 'annullato' });
  // non ha mai risposto: se ne accorge anche il tablet
  chiesto({ quando: Date.now() - 90_000 });
  await sveglia();
  assert.match(messaggi(), /non ha risposto/);
  await sveglia();
  assert.equal(messaggi(), '');
  // ha detto «sospeso» e un minuto dopo chiede ancora ordini
  chiesto({ preso: true, esito: 'sospendo', detto: Date.now() - 60_000 });
  await sveglia();
  assert.equal(messaggi(), ''); // lo dice solo il PC
  await sospendi();
  assert.match(messaggi(), /di nuovo acceso/);
  await sospendi();
  assert.equal(messaggi(), '');
  // riacceso ore dopo, o svegliato per un ordine: è normale
  chiesto({ preso: true, esito: 'sospendo', detto: Date.now() - 3 * 3_600_000 });
  await sospendi();
  assert.equal(messaggi(), '');
  dati.set('pc:attesa:z', { id: 'z', quando: Date.now(), tipo: 'nuovo', testo: 'x' });
  chiesto({ preso: true, esito: 'sospendo', detto: Date.now() - 60_000 });
  await sospendi();
  assert.equal(messaggi(), '');
  dati.delete('pc:attesa:z');
  // lavora da più di tre ore
  chiesto({ quando: Date.now() - 4 * 3_600_000, preso: true, esito: 'lavora' });
  assert.equal(await sospendi(), null);
  assert.match(messaggi(), /più di tre ore/);
  dati.delete('pc:sonno');
});

test('il tablet chiede di sospendere e legge com\'è andata', async () => {
  dati.set('pc:visto:pc', Date.now() - 3_600_000);
  assert.deepEqual(await (await chiedi('/pc/sospendi', tablet, {})).json(), { pc: false });
  await chiedi('/pc/ordini', pc); // il PC è acceso
  assert.deepEqual(await (await chiedi('/pc/sospendi', tablet, {})).json(), { pc: true });
  assert.deepEqual([(await sveglia()).pc, (await sveglia()).sonno], [true, null]);
  assert.equal(await sospendi(), 'tablet');
  await chiedi('/pc/sospeso', pc, { esito: 'sospendo' });
  assert.equal(chiamate.length, 0); // in chat non serve
  const { pc: acceso, sonno } = await sveglia();
  assert.deepEqual([acceso, sonno], [false, '🌙 PC sospeso.']);
  assert.equal((await chiedi('/pc/sospeso', tablet, { esito: 'sospendo' })).status, 401);
});

test('✏️ Modifica: chiede cosa cambiare, e la risposta diventa un ordine', async () => {
  for (const o of await ordini(pc)) await chiedi('/pc/stato', pc, { ordine: o.id, stato: 'annullato' });
  assert.match(testo(await premi('pc:m:v1')), /Scrivimi cosa cambiare/);
  await scrivi('parti dal prezzo');
  const [o] = await ordini(pc);
  assert.deepEqual([o.tipo, o.di, o.nota], ['cambia', 'v1', 'parti dal prezzo']);
  assert.equal(dati.get('attesa:1'), undefined);
  assert.equal(errori().length, 0);
});

// ---------- /sveglia ----------
const giroPc = async () => (await (await chiedi('/pc/ordini', pc)).json()) as { sveglia: number | null; sospendi: string | null };
const pulito = async (pcVisto: number) => {
  for (const o of await ordini(pc)) await chiedi('/pc/stato', pc, { ordine: o.id, stato: 'annullato' });
  dati.delete('pc:sonno'); dati.delete('pc:sveglia');
  dati.set('pc:visto:tablet', Date.now()); dati.set('pc:visto:pc', pcVisto);
};

test('/sveglia: il tablet lo chiama finché il PC non risponde, poi la chat sa di Drive', async () => {
  await pulito(Date.now() - 3_600_000);
  assert.equal((await sveglia()).sveglia, false);
  assert.ok(tasti(await premi('pc')).includes('pc:sveglia'));
  assert.match(testo(await scrivi('/sveglia')), /tablet sveglia il PC/);
  assert.equal(errori().length, 0);
  assert.equal((await sveglia()).sveglia, true);
  // una risposta persa non conta: lo richiede finché il PC non lo dice
  const { sveglia: quale } = await giroPc();
  assert.ok(quale && (await giroPc()).sveglia === quale);
  await chiedi('/pc/sveglio', pc, { sveglia: quale, minuti: 15, drive: 'avvio' });
  assert.deepEqual([chiamate[0].metodo, chiamate[0].corpo.disable_notification], ['sendMessage', false]);
  assert.match(testo(chiamate), /per 15 minuti[\s\S]*lo sto riaccendendo/);
  const messaggio = numero;
  assert.deepEqual([(await sveglia()).sveglia, (await giroPc()).sveglia], [false, null]);
  await chiedi('/pc/sveglio', pc, { sveglia: quale, minuti: 15, drive: 'riacceso' });
  assert.deepEqual([chiamate[0].metodo, chiamate[0].corpo.message_id], ['editMessageText', messaggio]);
  assert.match(testo(chiamate), /l'ho riacceso/);
  assert.equal((await chiedi('/pc/sveglio', pc, { sveglia: quale, minuti: 15, drive: 'boh' })).status, 400);
  assert.equal((await chiedi('/pc/sveglio', tablet, { sveglia: quale, minuti: 15, drive: 'acceso' })).status, 401);
});

test('/sveglia che non riesce: lo dice una volta, e dopo un quarto d\'ora smette', async () => {
  await pulito(Date.now() - 3_600_000);
  await scrivi('/sveglia');
  const chiesta = dati.get('pc:sveglia') as object;
  dati.set('pc:sveglia', { ...chiesta, quando: Date.now() - 4 * 60_000 });
  assert.equal((await sveglia()).sveglia, true);
  assert.match(testo(chiamate), /non si sveglia/);
  await sveglia();
  assert.equal(chiamate.length, 0);
  dati.set('pc:sveglia', { ...chiesta, quando: Date.now() - 16 * 60_000 });
  assert.equal((await sveglia()).sveglia, false);
  assert.equal((await giroPc()).sveglia, null);
  dati.set('pc:visto:pc', Date.now() - 3_600_000);
  dati.set('pc:visto:tablet', Date.now() - 30 * 60_000);
  assert.match(testo(await scrivi('/sveglia')), /tablet non risponde/);
});

test('/sveglia e /sospendi: vale l\'ultimo, e riacceso apposta non è un allarme', async () => {
  await pulito(Date.now());
  await scrivi('/sospendi');
  assert.match(testo(await scrivi('/sveglia')), /gli chiedo di restarci/);
  let g = await giroPc();
  assert.ok(g.sveglia && !g.sospendi);
  await scrivi('/sospendi');
  g = await giroPc();
  assert.deepEqual([g.sveglia, g.sospendi], [null, 'bot']);
  await pulito(Date.now());
  dati.set('pc:sonno', { quando: Date.now() - 120_000, da: 'bot', chat: '1', msg: 9, preso: true, esito: 'sospendo', detto: Date.now() - 100_000 });
  await scrivi('/sveglia');
  await giroPc();
  assert.equal(chiamate.length, 0);
});

test('durata libera: lo 0 del PC non è un dato mancante, e il tasto vince su ciò che è scritto', async () => {
  for (const zero of [0, '0']) assert.equal((await chiedi('/pc/info', pc, { ...INFO, durata_s: zero })).status, 200);
  const { durata_s: _, ...senza } = INFO;
  assert.equal((await chiedi('/pc/info', pc, senza)).status, 400);
  await premi('pc');
  const scheda = await premi('pc:f:0');
  assert.match(testo(scheda), /⏱ Libera <i>/);
  assert.ok(tasti(scheda).includes('pc:d:0'));
  await premi('pc:d:45');
  assert.match(testo(await premi('pc:d:0')), /⏱ Libera\n/);
  await premi('pc:via');
  assert.equal((await ordini(pc)).at(-1).durata_s, 0);
});
