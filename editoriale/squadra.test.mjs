import test from 'node:test';
import assert from 'node:assert/strict';
import { avvisa, allaSquadra, tesserino } from './squadra.mjs';
import { temaDaTesto } from './genera.mjs';

const OIDC = { ACTIONS_ID_TOKEN_REQUEST_URL: 'https://oidc.example/t?x=1', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'r' };
const finto = (risposte) => {
  const visti = [];
  return { visti, fetchFn: async (u, o = {}) => { visti.push({ u, auth: o.headers?.authorization, corpo: o.body }); const r = risposte(u); return { ok: r === true || r?.ok, json: async () => r?.json || {} }; } };
};

test('tesserino: audience den-squadra, vuoto senza permessi OIDC', async () => {
  const { visti, fetchFn } = finto(() => ({ ok: true, json: { value: 'jwt' } }));
  assert.equal(await tesserino(OIDC, fetchFn), 'jwt');
  assert.equal(visti[0].u, 'https://oidc.example/t?x=1&audience=den-squadra');
  assert.equal(await tesserino({}, fetchFn), '');
});

test('avviso: alla Squadra col tesserino; il bot Regista solo se la Squadra non risponde', async () => {
  const env = { ...OIDC, RISPOSTA: 'https://sq.example/', NOTIFY_URL: 'https://reg.example/notify', NOTIFY_TOKEN: 't' };
  let a = finto((u) => (u.startsWith('https://oidc') ? { ok: true, json: { value: 'jwt' } } : true));
  await avvisa('ciao', { env, fetchFn: a.fetchFn });
  assert.deepEqual(a.visti.map((v) => v.u), ['https://oidc.example/t?x=1&audience=den-squadra', 'https://sq.example/editoriale-avviso']);
  assert.equal(a.visti[1].auth, 'Bearer jwt');
  a = finto((u) => (u.startsWith('https://oidc') ? { ok: true, json: { value: 'jwt' } } : !u.startsWith('https://sq')));
  await avvisa('ciao', { env, fetchFn: a.fetchFn });
  assert.equal(a.visti.at(-1).u, 'https://reg.example/notify');
  // extra (il link dell'accoda) solo alla Squadra, non al bot Regista
  a = finto((u) => (u.startsWith('https://oidc') ? { ok: true, json: { value: 'jwt' } } : true));
  await avvisa('in coda', { env, fetchFn: a.fetchFn, extra: { url: 'https://x.it/a' } });
  assert.deepEqual(JSON.parse(a.visti[1].corpo), { url: 'https://x.it/a', testo: 'in coda' });
  a = finto((u) => (u.startsWith('https://oidc') ? { ok: true, json: { value: 'jwt' } } : !u.startsWith('https://sq')));
  await avvisa('in coda', { env, fetchFn: a.fetchFn, extra: { url: 'https://x.it/a' } });
  assert.ok(!a.visti.at(-1).corpo.includes('x.it'));
});

test('allaSquadra: niente indirizzo https = false, senza chiamate', async () => {
  const a = finto(() => true);
  assert.equal(await allaSquadra('editoriale-avviso', {}, { env: { ...OIDC, RISPOSTA: '' }, fetchFn: a.fetchFn }), false);
  assert.equal(a.visti.length, 0);
});

test('temaDaTesto: prima riga, senza link, al massimo 120 caratteri', () => {
  assert.equal(temaDaTesto('\n  https://x.it/a Claude e i token  \nresto'), 'Claude e i token');
  assert.equal(temaDaTesto('https://x.it/a\nSeconda riga'), 'Seconda riga');
  assert.ok(temaDaTesto('parola '.repeat(40)).length <= 120);
  assert.equal(temaDaTesto(''), '');
});
