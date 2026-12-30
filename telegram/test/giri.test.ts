// ⏰ I giri di GitHub avviati dal cron del bot: orari di Roma con l'ora solare e legale, input che i workflow accettano, un secondo tentativo.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, test } from 'node:test';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  if (s === 'cloudflare:workers') return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
  return next(s, c);
}`));
const { giriProgrammati, giroFondo } = await import('../src/giri');

/** ogni minuto di un giorno: workflow → orari UTC */
function giornata(giorno: string) {
  const g: Record<string, string[]> = {};
  for (let m = 0; m < 1440; m++) {
    const q = new Date(Date.parse(`${giorno}T00:00:00Z`) + m * 60_000);
    for (const x of giriProgrammati(q)) (g[x.workflow] ??= []).push(q.toISOString().slice(11, 16));
  }
  return g;
}

test('un giorno intero: 13:45 e 7:41 di Roma d\'inverno e d\'estate, riordino ogni 3 ore', () => {
  const riordino = ['00:41', '03:41', '06:41', '09:41', '12:41', '15:41', '18:41', '21:41'];
  assert.deepEqual(giornata('2026-01-15'), { 'riordino.yml': riordino, 'guardia.yml': ['06:41'], 'editoriale-pubblica.yml': ['12:45'] });
  assert.deepEqual(giornata('2026-07-15'), { 'riordino.yml': riordino, 'guardia.yml': ['05:41'], 'editoriale-pubblica.yml': ['11:45'] });
});

test('🏆 risultati: solo il lunedì alle 9:07 di Roma, d\'inverno e d\'estate', () => {
  assert.deepEqual(['2026-01-12', '2026-07-13', '2026-01-13', '2026-01-18'].map((g) => giornata(g)['risultati.yml']), [['08:07'], ['07:07'], undefined, undefined]);
});

test('sorter in background: ogni ora in prova, ogni 3 da acceso, mai da spento', () => {
  const quanti = (fase?: string) => Array.from({ length: 1440 }, (_, m) => giroFondo(new Date(Date.parse('2026-01-15T00:00:00Z') + m * 60_000), fase).length).reduce((a, b) => a + b, 0);
  assert.deepEqual([quanti('prova'), quanti('acceso'), quanti('provato'), quanti('spento'), quanti()], [24, 8, 0, 0, 0]);
});

test('i workflow esistono, si possono avviare e hanno quegli input', () => {
  for (const g of [...giriProgrammati(new Date('2026-01-15T06:41:00Z')), ...giriProgrammati(new Date('2026-01-15T12:45:00Z')), ...giriProgrammati(new Date('2026-01-12T08:07:00Z'))]) {
    const yml = fs.readFileSync(new URL(`../../.github/workflows/${g.workflow}`, import.meta.url), 'utf8');
    assert.match(yml, /^ {2}workflow_dispatch:/m, g.workflow);
    for (const i of Object.keys(g.inputs || {})) assert.match(yml, new RegExp(`^ {6}${i}:$`, 'm'), `${g.workflow}: ${i}`);
  }
});

test('il cron vero: avvia il giro su main e riprova una volta se GitHub cade', async () => {
  const veroFetch = globalThis.fetch;
  after(() => { globalThis.fetch = veroFetch; });
  const { default: bot, Memoria } = await import('../src/index');
  const dati = new Map<string, unknown>();
  const storage = { get: async (k: string) => dati.get(k), put: async (k: string, v: unknown) => { dati.set(k, v); }, delete: async (k: string) => dati.delete(k), setAlarm: async () => {}, list: async () => new Map() };
  const env: any = { ALLOWED_CHAT_ID: '1', TELEGRAM_SECRET: 's', TELEGRAM_BOT_TOKEN: 't', GITHUB_TOKEN: 'g', GITHUB_REPO: 'x/y' };
  const memoria = new Memoria({ storage } as any, env);
  env.MEMORIA = { idFromName: () => 'm', get: () => memoria };
  const viste: string[] = [];
  let stati = [503, 204];
  globalThis.fetch = (async (u: string, o?: RequestInit) => {
    if (!String(u).includes('/dispatches')) return Response.json({ ok: true, result: {} });
    viste.push(`${String(u).split('/workflows/')[1]} ${o?.body}`);
    return new Response(null, { status: stati.shift() });
  }) as typeof fetch;
  const cron = async (iso: string) => {
    const lavori: Promise<unknown>[] = [];
    await bot.scheduled({ scheduledTime: Date.parse(iso) }, env, { waitUntil: (p: Promise<unknown>) => { lavori.push(p); } });
    await Promise.all(lavori);
  };
  const atteso = 'editoriale-pubblica.yml/dispatches {"ref":"main","inputs":{"azione":"orario"}}';
  await cron('2026-01-15T12:45:00Z');
  assert.deepEqual(viste, [atteso, atteso]);
  await cron('2026-01-15T12:46:00Z');
  assert.equal(viste.length, 2);
});
