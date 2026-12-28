// 🔒 Il bot lancia regista.yml solo con un codice (22/12): cartella, brief, correzione, file e foto restano nella sua memoria e il
// giro (o la Squadra) li chiede a /richiesta. GitHub, Telegram e memoria finti.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  if (s === 'cloudflare:workers') return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
  return next(s, c);
}`));

const vero = globalThis.fetch;
const lanciati: { ref: string; inputs: Record<string, string> }[] = [];
let vecchioRamo = false;
globalThis.fetch = (async (u: string | URL | Request, o?: RequestInit) => {
  if (!String(u).includes('/dispatches')) return new Response('{}', { status: 404 });
  const corpo = JSON.parse(String(o?.body));
  lanciati.push(corpo);
  if (vecchioRamo && corpo.inputs.richiesta) return new Response('{"message":"Unexpected inputs provided: [\\"richiesta\\", \\"coda\\"]"}', { status: 422 });
  return new Response(null, { status: 204 });
}) as typeof fetch;
after(() => { globalThis.fetch = vero; });

const { default: bot, Memoria, dispatch } = await import('../src/index');
// la vera classe della memoria, con uno storage finto
const magazzino = new Map<string, unknown>();
const storage = {
  get: async (k: string) => magazzino.get(k), put: async (k: string, v: unknown) => { magazzino.set(k, v); },
  delete: async (k: string | string[]) => { for (const x of [k].flat()) magazzino.delete(x); },
  list: async ({ prefix }: { prefix: string }) => new Map([...magazzino].filter(([k]) => k.startsWith(prefix))), setAlarm: async () => {},
};
const memoria = new (Memoria as any)({ storage }, {});
const env: any = {
  ALLOWED_CHAT_ID: '1', TELEGRAM_BOT_TOKEN: 'tok', NOTIFY_TOKEN: 'ntok', STATO_APP_CHIAVE: 'chiave-squadra', GITHUB_TOKEN: 'g', GITHUB_REPO: 'x/y',
  MEMORIA: { idFromName: () => 'm', get: () => memoria },
};
const chiedi = (percorso: string, init: RequestInit = {}) => bot.fetch(new Request(`https://bot.test${percorso}`, init), env, { waitUntil: () => {} } as any);
const GIRO = { 'x-regista-token': 'ntok' }, SQUADRA = { 'x-squadra-chiave': 'chiave-squadra' };
const DATI = { cartella: 'Zaffiro', brief: 'Stile: blackden-v1', style_id: 'blackden-v1' };

test('un montaggio dal bot: a GitHub il codice e la coda cifrata, mai la cartella o il brief; il giro riprende tutto', async () => {
  lanciati.length = 0;
  assert.equal((await dispatch(env, 'main', { ...DATI, origine: '97', correzione: '', ai: '' })).status, 204);
  const [{ ref, inputs }] = lanciati;
  assert.equal(ref, 'main');
  assert.ok(!/Zaffiro|blackden/.test(JSON.stringify(inputs)));
  assert.deepEqual(Object.keys(inputs).sort(), ['ai', 'coda', 'origine', 'richiesta']);
  assert.match(inputs.richiesta, /^[a-f0-9]{32}$/);
  assert.match(inputs.coda, /^[a-f0-9]{16}$/);
  const r = await chiedi(`/richiesta?id=${inputs.richiesta}`, { headers: GIRO });
  assert.deepEqual(await r.json(), { [inputs.richiesta]: DATI });
  // stessa cartella: codice nuovo, stessa coda (GitHub non li fa girare insieme)
  await dispatch(env, 'main', { ...DATI, origine: '98', correzione: 'più corto' });
  assert.ok(lanciati[1].inputs.richiesta !== inputs.richiesta);
  assert.equal(lanciati[1].inputs.coda, inputs.coda);
  assert.equal(lanciati[1].inputs.macchine, '1', 'una correzione resta su una macchina');
});

test('niente da nascondere: gli input di prima; «squadra» col codice (Den risale alla cartella); un ramo che non conosce il codice riceve i vecchi input', async () => {
  lanciati.length = 0;
  await dispatch(env, 'main', { azione: 'elenco' });
  await dispatch(env, 'main', { azione: 'squadra', cartella: 'Zaffiro', r2: 'abcdefgh', chi: 'Squadra' });
  assert.deepEqual(lanciati[0].inputs, { azione: 'elenco' });
  const { richiesta, coda, ...resto } = lanciati[1].inputs;
  assert.deepEqual(resto, { azione: 'squadra', chi: 'Squadra' }, 'il titolo resta «regista · <codice> · Squadra»: Den lo cerca così');
  assert.match(coda, /^[a-f0-9]{16}$/);
  assert.deepEqual((await (await chiedi(`/richiesta?id=${richiesta}`, { headers: SQUADRA })).json())[richiesta], { cartella: 'Zaffiro', r2: 'abcdefgh' });
  lanciati.length = 0; vecchioRamo = true;
  assert.equal((await dispatch(env, 'regista-v2', { ...DATI })).status, 204);
  vecchioRamo = false;
  assert.deepEqual(lanciati.map((l) => Boolean(l.inputs.richiesta)), [true, false]);
  assert.deepEqual(lanciati[1].inputs, DATI);
});

test('/richiesta: solo con le chiavi; la Squadra crea un codice e legge i nomi di più giri insieme', async () => {
  assert.equal((await chiedi('/richiesta?id=x')).status, 401);
  assert.equal((await chiedi('/richiesta?id=x', { headers: { 'x-regista-token': 'no', 'x-squadra-chiave': 'no' } })).status, 401);
  assert.equal((await chiedi('/richiesta', { method: 'POST', headers: SQUADRA, body: '{}' })).status, 400);
  const nuovo = async (cartella: string) => ((await (await chiedi('/richiesta', { method: 'POST', headers: SQUADRA, body: JSON.stringify({ inputs: { cartella, origine: '97', chi: 'Muse' } }) })).json()) as any).inputs;
  const a = await nuovo('Zaffiro'), b = await nuovo('Topazio');
  assert.deepEqual(Object.keys(a).sort(), ['chi', 'coda', 'origine', 'richiesta']);
  const nomi = await (await chiedi(`/richiesta?id=${a.richiesta},${b.richiesta},sconosciuto00000,../x`, { headers: SQUADRA })).json();
  assert.deepEqual(nomi, { [a.richiesta]: { cartella: 'Zaffiro' }, [b.richiesta]: { cartella: 'Topazio' } });
});

test('memoria: le richieste più vecchie di 14 giorni se ne vanno, il resto non si tocca', async () => {
  magazzino.clear();
  magazzino.set('richiesta:vecchia', { dati: {}, quando: Date.now() - 15 * 86400_000 });
  magazzino.set('richiesta:ieri', { dati: {}, quando: Date.now() - 86400_000 });
  magazzino.set('cartelle', { quando: 0 });
  await memoria.salvaRichiesta('oggi', { cartella: 'Zaffiro' });
  assert.deepEqual([...magazzino.keys()].sort(), ['cartelle', 'richiesta:ieri', 'richiesta:oggi']);
});
