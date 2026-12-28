// 🖥 La sorveglianza del tablet e del PC (28/12): cron, tablet e PC finti su un orologio finto, con le strade vere del Worker.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  if (s === 'cloudflare:workers') return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
  return next(s, c);
}`));

const SECONDO = 1000, MINUTO = 60 * SECONDO, INIZIO = Date.UTC(2026, 0, 5, 12, 0, 0);
const veroAdesso = Date.now, veroFetch = globalThis.fetch;
let ora = INIZIO, numero = 0, telegramGiu = false;
const messaggi: string[] = [];
Date.now = () => ora;
globalThis.fetch = (async (u: string | URL | Request, o?: RequestInit) => {
  const metodo = new URL(String(u)).pathname.split('/').pop();
  if (metodo !== 'sendMessage') return Response.json({ ok: true, result: {} });
  if (telegramGiu) return Response.json({ ok: false, description: 'giù' });
  messaggi.push(JSON.parse(String(o?.body)).text);
  return Response.json({ ok: true, result: { message_id: ++numero } });
}) as typeof fetch;
after(() => { Date.now = veroAdesso; globalThis.fetch = veroFetch; });

const { default: bot, Memoria } = await import('../src/index');
const { sha256Hex } = await import('../src/b64');
const dati = new Map<string, unknown>();
let scritture = 0; // solo quelle di pc.ts: i lavori social hanno le loro
const storage = {
  get: async (k: string) => structuredClone(dati.get(k)), put: async (k: string, v: unknown) => { if (k.startsWith('pc:')) scritture++; dati.set(k, structuredClone(v)); },
  delete: async (k: string) => { if (k.startsWith('pc:')) scritture++; dati.delete(k); }, setAlarm: async () => {},
  list: async ({ prefix }: { prefix: string }) => new Map([...dati].filter(([k]) => k.startsWith(prefix))),
};
const env: any = { ALLOWED_CHAT_ID: '1', TELEGRAM_SECRET: 's', TELEGRAM_BOT_TOKEN: 't' };
const memoria = new Memoria({ storage }, env);
env.MEMORIA = { idFromName: () => 'm', get: () => memoria };

const chiama = async (strada: string, chiave: string, corpo?: unknown) => (await bot.fetch(new Request(`https://bot.test${strada}`, { method: corpo ? 'POST' : 'GET', headers: { 'x-ultra-chiave': chiave }, body: corpo ? JSON.stringify(corpo) : undefined }), env, { waitUntil: () => {} })).json() as Promise<any>;
const cron = async (quando = ora) => {
  const lavori: Promise<unknown>[] = [];
  await bot.scheduled({ scheduledTime: quando }, env, { waitUntil: (p: Promise<unknown>) => { lavori.push(p); } });
  await Promise.all(lavori);
};
const scrivi = async (text: string) => {
  const lavori: Promise<unknown>[] = [];
  await bot.fetch(new Request('https://bot.test/tg', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 's' }, body: JSON.stringify({ message: { chat: { id: 1 }, message_id: 1, text } }) }), env, { waitUntil: (p: Promise<unknown>) => { lavori.push(p); } });
  await Promise.all(lavori);
  messaggi.length = 0; // la risposta al comando non è un avviso
};
type Mondo = { tablet?: boolean | ((ms: number) => boolean); pc?: boolean | ((ms: number) => boolean) };
/** Passa il tempo: ogni 15 secondi chiamano il tablet e il PC, ogni minuto il cron. Torna i messaggi arrivati. */
async function passa(ms: number, { tablet = false, pc = false }: Mondo = {}) {
  messaggi.length = 0;
  for (let t = 15 * SECONDO; t <= ms; t += 15 * SECONDO) {
    ora += 15 * SECONDO;
    if (typeof tablet === 'function' ? tablet(t) : tablet) await chiama('/pc/sveglia', 'tablet');
    if (typeof pc === 'function' ? pc(t) : pc) {
      const { sveglia } = await chiama('/pc/ordini', 'pc');
      if (sveglia) await chiama('/pc/sveglio', 'pc', { sveglia, minuti: 15, drive: 'acceso' });
    }
    if (!((ora - INIZIO) % MINUTO)) await cron();
  }
  return [...messaggi];
}
/** Casa tranquilla: il tablet chiama, il PC dorme da ore. */
async function casa() {
  dati.clear();
  ora = INIZIO; telegramGiu = false;
  dati.set('pc:chiavi', { pc: await sha256Hex('pc'), tablet: await sha256Hex('tablet') });
  dati.set('pc:info', { cartelle: [], stili: [], stile: 'x', durata_s: 30 });
  dati.set('pc:visto:pc', ora - 180 * MINUTO);
  dati.set('pc:visto:tablet', ora);
}
const ordina = (id: string, titolo = 'Video <X>') => {
  dati.set(`pc:scheda:${id}`, { chat: '1', titolo, stato: 'attesa', quando: ora });
  dati.set(`pc:attesa:${id}`, { id, quando: ora, tipo: 'nuovo', testo: titolo });
};

test('PC sospeso e tablet vivo: nessun avviso, e il cron non scrive niente', async () => {
  await casa();
  assert.deepEqual(await passa(120 * MINUTO, { tablet: true }), []);
  assert.equal(dati.get('pc:silenzio'), undefined);
  scritture = 0;
  for (let i = 0; i < 60; i++) { ora += SECONDO; await cron(); }
  assert.equal(scritture, 0);
});

test('tablet muto: un messaggio dopo 5 minuti, uno solo; un altro quando è tornato davvero', async () => {
  await casa();
  assert.deepEqual(await passa(4 * MINUTO), []);
  const m = await passa(2 * MINUTO);
  assert.equal(m.length, 1);
  assert.match(m[0], /tablet di casa non risponde · visto 5 min fa/);
  scritture = 0;
  assert.deepEqual(await passa(180 * MINUTO), []);
  assert.equal(scritture, 0);
  assert.deepEqual(await passa(4 * MINUTO, { tablet: true }), []);
  const t = await passa(3 * MINUTO, { tablet: true });
  assert.equal(t.length, 1);
  assert.match(t[0], /tablet di casa è tornato/);
  assert.deepEqual(await passa(60 * MINUTO, { tablet: true }), []);
  assert.equal(dati.get('pc:silenzio'), undefined);
  assert.equal((await passa(7 * MINUTO)).length, 1); // un altro episodio
});

test('rete ballerina: niente raffiche', async () => {
  await casa();
  // buchi di 3 minuti: non è muto
  assert.deepEqual(await passa(60 * MINUTO, { tablet: (t) => t % (4 * MINUTO) < MINUTO }), []);
  await passa(7 * MINUTO);
  // muto, poi ricompare per 2 minuti ogni 8: resta un episodio solo
  assert.deepEqual(await passa(80 * MINUTO, { tablet: (t) => t % (8 * MINUTO) >= 6 * MINUTO }), []);
  assert.equal((await passa(8 * MINUTO, { tablet: true })).length, 1);
});

test('Telegram giù: l\'avviso riparte il minuto dopo e non si perde', async () => {
  await casa();
  telegramGiu = true;
  assert.deepEqual(await passa(8 * MINUTO), []);
  telegramGiu = false;
  assert.equal((await passa(MINUTO)).length, 1);
  assert.deepEqual(await passa(30 * MINUTO), []);
});

test('tablet mai collegato, o niente di collegato: silenzio', async () => {
  await casa();
  dati.delete('pc:visto:tablet');
  assert.deepEqual(await passa(20 * MINUTO), []);
  dati.clear();
  assert.deepEqual(await passa(20 * MINUTO), []);
});

test('/sveglia riuscita: solo la risposta del PC', async () => {
  await casa();
  await scrivi('/sveglia');
  const m = await passa(30 * MINUTO, { tablet: true, pc: (t) => t > MINUTO && t < 16 * MINUTO });
  assert.equal(m.length, 1);
  assert.match(m[0], /Il PC è acceso/);
});

test('/sveglia fallita, tablet muto: il segnale non è partito, senza ripetere che il tablet tace', async () => {
  await casa();
  await scrivi('/sveglia');
  assert.deepEqual(await passa(3 * MINUTO), []);
  const m = await passa(12 * MINUTO);
  assert.equal(m.length, 1);
  assert.match(m[0], /segnale per accendere il PC non è partito: il tablet di casa non risponde/);
});

test('/sveglia fallita, tablet vivo: un avviso solo fra GET /pc/sveglia e cron', async () => {
  await casa();
  await scrivi('/sveglia');
  const m = await passa(20 * MINUTO, { tablet: true });
  assert.equal(m.length, 1);
  assert.match(m[0], /non si sveglia: il tablet lo chiama da 3 minuti\. Forse è spento, bloccato o fermo al PIN/);
});

test('/sveglia, il tablet lancia il segnale e poi tace: lo dice il cron', async () => {
  await casa();
  await scrivi('/sveglia');
  const m = await passa(4 * MINUTO, { tablet: (t) => t <= MINUTO });
  assert.equal(m.length, 1);
  assert.match(m[0], /non si sveglia: il tablet l'ha chiamato, poi ha smesso di rispondere/);
});

test('segnale non partito, il tablet torna e il PC non si sveglia lo stesso: lo dice, contando da quando lo chiama', async () => {
  await casa();
  await scrivi('/sveglia');
  assert.equal((await passa(6 * MINUTO)).length, 1);
  assert.deepEqual(await passa(3 * MINUTO, { tablet: true }), []);
  const m = await passa(MINUTO, { tablet: true });
  assert.equal(m.length, 1);
  assert.match(m[0], /il tablet lo chiama da 3 minuti/);
});

test('rete ballerina con una richiesta aperta: i buchi non azzerano il conto', async () => {
  const buchi = (t: number) => t <= MINUTO || t % (3.5 * MINUTO) < MINUTO;
  await casa();
  await scrivi('/sveglia');
  let m = await passa(15 * MINUTO, { tablet: buchi });
  assert.equal(m.length, 1);
  assert.match(m[0], /non si sveglia/);
  await casa();
  ordina('d');
  m = await passa(15 * MINUTO, { tablet: buchi });
  assert.equal(m.length, 1);
  assert.match(m[0], /non si sveglia/);
});

test('un ordine: gli stessi due casi, col titolo; preso dal PC non avvisa', async () => {
  await casa();
  ordina('a');
  let m = await passa(15 * MINUTO);
  assert.equal(m.length, 1);
  assert.match(m[0], /Video &lt;X&gt;<\/b>\nIl segnale[\s\S]*L'ordine resta qui/);
  await casa();
  ordina('b');
  m = await passa(15 * MINUTO, { tablet: true });
  assert.equal(m.length, 1);
  assert.match(m[0], /non si sveglia/);
  await casa();
  ordina('c');
  await chiama('/pc/stato', 'pc', { ordine: 'c', stato: 'in_corso' });
  assert.deepEqual(await passa(15 * MINUTO, { tablet: true }), []);
});

test('/sveglia e poi /sospendi: non aspetta più niente', async () => {
  await casa();
  await scrivi('/sveglia');
  await scrivi('/sospendi');
  assert.deepEqual(await passa(4 * MINUTO), []);
});

test('il PC risponde mentre parte l\'avviso: la conferma non si perde', async () => {
  await casa();
  const s = { quando: ora, chat: '1' };
  dati.set('pc:sveglia', { ...s, preso: true });
  await memoria.pcSegna({ cosa: 'non_sveglia', chat: '1', testo: '', chiave: 'pc:sveglia', quando: s.quando });
  assert.equal((dati.get('pc:sveglia') as any).preso, true);
  dati.delete('pc:sveglia');
  await memoria.pcSegna({ cosa: 'non_sveglia', chat: '1', testo: '', chiave: 'pc:sveglia', quando: s.quando });
  assert.equal(dati.get('pc:sveglia'), undefined);
});

test('col cron ogni minuto i lavori social partono come prima, ogni 3 ore al minuto 17', async () => {
  await casa();
  const partiti: string[] = [];
  // martedì 6 gennaio 2026
  for (let i = 0; i < 24 * 60; i++) {
    ora = Date.UTC(2026, 0, 6, 0, i);
    dati.set('pc:visto:tablet', ora);
    await cron();
    for (const l of (dati.get('social:coda') as string[] | undefined) || []) partiti.push(`${new Date(ora).toISOString().slice(11, 16)} ${l}`);
    dati.delete('social:coda');
  }
  assert.deepEqual(partiti, ['06:17 mattina', '09:17 esplosioni', '12:17 esplosioni', '15:17 esplosioni', '18:17 esplosioni', '21:17 esplosioni']);
});
