// Fase 4B: selezione dinamica stili su regista-telegram (stili/ su GitHub, blackden-v1 sempre primo e default,
// fixture escluse, nessun passo extra se c'è solo blackden-v1, style_id passato al workflow regista.yml).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  if (s === 'cloudflare:workers') return { url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true };
  return next(s, c);
}`));

type Chiamata = { metodo: string; corpo: any };
const chiamate: Chiamata[] = [];
const lanciati: { url: string; corpo: any }[] = [];
let stiliSuGithub: Record<string, unknown> = {};

const b64 = (obj: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(obj))));
const veroFetch = globalThis.fetch;

globalThis.fetch = (async (u: string | URL | Request, o?: RequestInit) => {
  const url = String(u);
  if (url.includes('/dispatches')) {
    lanciati.push({ url, corpo: JSON.parse(String(o?.body || '{}')) });
    return new Response(null, { status: 204 });
  }
  if (/\/contents\/stili\?ref=main$/.test(url)) {
    const names = Object.keys(stiliSuGithub);
    if (names.length === 0) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify(names.map((name) => ({ name, type: 'dir' }))), { status: 200 });
  }
  const m = /\/contents\/stili\/([^/]+)\/style\.json\?ref=main$/.exec(url);
  if (m) {
    const slug = decodeURIComponent(m[1]);
    if (!stiliSuGithub[slug]) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify({ content: b64(stiliSuGithub[slug]) }), { status: 200 });
  }
  if (url.includes('api.telegram.org')) {
    chiamate.push({ metodo: url.split('/').pop() || '', corpo: JSON.parse(String(o?.body || '{}')) });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 11 } }));
  }
  return new Response(JSON.stringify({}), { status: 404 });
}) as typeof fetch;

after(() => {
  globalThis.fetch = veroFetch;
});

const memoria = new Map<string, unknown>();
const env: any = {
  ALLOWED_CHAT_ID: '1',
  TELEGRAM_SECRET: 's',
  TELEGRAM_BOT_TOKEN: 't',
  NOTIFY_TOKEN: 'ntok',
  GITHUB_TOKEN: 'gh-tok',
  GITHUB_REPO: 'DenLeone/video-regista',
  MEMORIA: {
    idFromName: () => 'm',
    get: () => ({
      leggi: async (k: string) => memoria.get(k),
      scrivi: async (k: string, v: unknown) => { memoria.set(k, v); },
      cancella: async (k: string) => { memoria.delete(k); },
      aggiungi: async () => 1,
      salvaRichiesta: async (id: string, dati: unknown) => { memoria.set(`richiesta:${id}`, { dati, quando: Date.now() }); },
      socialDopo: async () => {},
    }),
  },
};

const { default: bot, caricaStiliLibreria, impostaStiliLibreria, tuttiStili } = await import('../src/index');

async function manda(update: unknown) {
  chiamate.length = 0;
  const lavori: Promise<unknown>[] = [];
  const r = await bot.fetch(
    new Request('https://bot.test/tg', {
      method: 'POST',
      headers: { 'x-telegram-bot-api-secret-token': 's' },
      body: JSON.stringify(update),
    }),
    env,
    { waitUntil: (p: Promise<unknown>) => lavori.push(p) },
  );
  assert.equal(r.status, 200);
  await Promise.all(lavori);
  return chiamate.filter((c) => /^send|^edit|^answer/.test(c.metodo));
}

// 🔒 22/12: a GitHub va solo il codice, cartella, brief e stile restano nella memoria del bot
const datiDi = (l: Chiamata | { corpo: any }) => (memoria.get(`richiesta:${l.corpo.inputs.richiesta}`) as { dati: Record<string, string> }).dati;

const premi = (data: string) =>
  manda({ callback_query: { id: 'cb', data, from: { id: 1 }, message: { chat: { id: 1 }, message_id: 11 } } });

const bottoniDi = (c: Chiamata): { text: string; callback_data?: string }[] =>
  (c.corpo.reply_markup?.inline_keyboard || []).flat();

test('con solo blackden-v1 in stili/: scelta tra blackden-v1 e Kal Orizzontale (16:9), serie e carosello intatti, lancia blackden-v1', async () => {
  stiliSuGithub = {
    'blackden-v1': { meta: { id: 'blackden-v1', nome: 'Blackden v1', fixture: false } },
    'test-alt': { meta: { id: 'test-alt', nome: 'Test Alt', fixture: true } },
  };
  await caricaStiliLibreria(env, true);
  // 10/12 (Denis): Kal Orizzontale torna per i video 16:9, sempre dopo blackden-v1
  assert.deepEqual(tuttiStili().map((s) => s.nome), ['blackden-v1', 'KalOrizzontale']);

  // Avvia Nuovo montaggio con una cartella salvata
  memoria.set('cartelle', { elenco: ['Recensione Mic'], vai: [], aggiornato: Date.now() });
  await premi('nuovo');
  const dopoCartella = await premi('w:c:0');
  const schermoStile = dopoCartella.find((c) => c.corpo.reply_markup)!;
  assert.deepEqual(
    bottoniDi(schermoStile).filter((b) => b.callback_data?.startsWith('w:v:stile:')).map((b) => b.callback_data),
    ['w:v:stile:blackden-v1', 'w:v:stile:KalOrizzontale'],
  );
  const dopoStile = await premi('w:v:stile:blackden-v1');
  const schermoSerie = dopoStile.find((c) => c.corpo.reply_markup)!;
  assert.match(String(schermoSerie.corpo.text), /Che serie\?/);

  // Scegli GOD MODE -> va al riepilogo
  const dopoSerie = await premi('w:v:serie:GOD MODE');
  const riepilogo = dopoSerie.find((c) => c.corpo.reply_markup)!;
  const bottoni = bottoniDi(riepilogo);
  assert.ok(bottoni.some((b) => b.callback_data === 'w:mod:serie'));
  assert.ok(bottoni.some((b) => b.callback_data === 'w:car'));

  lanciati.length = 0;
  await premi('w:avvia');
  assert.equal(lanciati.length, 1);
  assert.equal(datiDi(lanciati[0]).style_id, 'blackden-v1');
  assert.match(datiDi(lanciati[0]).brief, /Stile: blackden-v1.*Serie: GOD MODE/);
});

test('con stili extra salvati da ultron in stili/: mostra 🎨 Stile (<attuale>) e passa style_id selezionato', async () => {
  stiliSuGithub = {
    'blackden-v1': { meta: { id: 'blackden-v1', nome: 'Blackden v1', fixture: false } },
    'hormozi-clean': {
      meta: { id: 'hormozi-clean', nome: 'Hormozi Clean', descrizione: 'Sottotitoli gialli bold', fixture: false },
      hookTitle: { fontId: 'montserrat' },
    },
    'test-alt': { meta: { id: 'test-alt', nome: 'Fixture', fixture: true } },
  };
  await caricaStiliLibreria(env, true);
  assert.deepEqual(tuttiStili().map((s) => s.nome), ['blackden-v1', 'KalOrizzontale', 'hormozi-clean']);

  memoria.set('cartelle', { elenco: ['Recensione Mic'], vai: [], aggiornato: Date.now() });
  await premi('nuovo');
  // Con stili extra si apre la scelta stile con blackden-v1 sempre primo
  const dopoCartella = await premi('w:c:0');
  const schermoStile = dopoCartella.find((c) => c.corpo.reply_markup)!;
  const tastiStile = bottoniDi(schermoStile).filter((b) => b.callback_data?.startsWith('w:v:stile:'));
  assert.deepEqual(
    tastiStile.map((b) => b.callback_data),
    ['w:v:stile:blackden-v1', 'w:v:stile:KalOrizzontale', 'w:v:stile:hormozi-clean'],
  );

  // Scegli hormozi-clean -> serie -> riepilogo
  await premi('w:v:stile:hormozi-clean');
  const dopoSerie = await premi('w:v:serie:VALE I SOLDI?');
  const riepilogo = dopoSerie.find((c) => c.corpo.reply_markup)!;
  const bottoni = bottoniDi(riepilogo);
  const tastoStile = bottoni.find((b) => b.callback_data === 'w:mod:stile');
  assert.ok(tastoStile, 'deve mostrare il tasto dinamico stile');
  assert.equal(tastoStile?.text, '🎨 Stile (hormozi-clean)');
  assert.ok(bottoni.some((b) => b.callback_data === 'w:mod:serie'));
  assert.ok(bottoni.some((b) => b.callback_data === 'w:car'));

  lanciati.length = 0;
  await premi('w:avvia');
  assert.equal(lanciati.length, 1);
  assert.equal(datiDi(lanciati[0]).style_id, 'hormozi-clean');
  assert.match(datiDi(lanciati[0]).brief, /Stile: hormozi-clean.*Serie: VALE I SOLDI\?/);

  // Ripulisce lo stato in memoria per non influenzare altri test
  impostaStiliLibreria([]);
});
