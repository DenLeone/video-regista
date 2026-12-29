// 🔎 429 di Gemini: il log dice quale contatore è scattato e non lascia uscire chiavi, indirizzi o testi
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { motivo429, ripulisci } from './errore-gemini.mjs';

const T = 'type.googleapis.com/google.rpc.';
const corpo = (message, details = []) => JSON.stringify({ error: { code: 429, message, status: 'RESOURCE_EXHAUSTED', details } });
const CHIAVE = `AIza${'Sy0aB_c-9'.repeat(4)}`;

test('quota: escono contatore, metrica, valore, motivo e attesa', () => {
  const r = motivo429(corpo('You exceeded your current quota, please check your plan and billing details. For more information, head to: https://ai.google.dev/gemini-api/docs/rate-limits.\n* Quota exceeded for metric: free_tier_requests, limit: 20', [
    { '@type': `${T}Help`, links: [{ url: 'https://ai.google.dev/x' }] },
    { '@type': `${T}QuotaFailure`, violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests', quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaDimensions: { model: 'm' }, quotaValue: '20' }, { quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', quotaValue: 5 }] },
    { '@type': `${T}ErrorInfo`, reason: 'RATE_LIMIT_EXCEEDED', domain: 'googleapis.com' },
    { '@type': `${T}RetryInfo`, retryDelay: '36.5s' }]));
  assert.match(r, /^quotaId: GenerateRequestsPerDayPerProjectPerModel-FreeTier, GenerateRequestsPerMinutePerProjectPerModel-FreeTier · quotaMetric: generate_content_free_tier_requests · quotaValue: 20, 5 · reason: RATE_LIMIT_EXCEEDED · retryDelay: 36\.5s · message: «You exceeded/);
  assert.doesNotMatch(r, /https?:|\n/);
});

test('spesa o credito: senza quotaId restano motivo e messaggio; risposta vuota o strana non rompe niente', () => {
  assert.equal(motivo429(corpo('Your prepayment credits are depleted.')), 'message: «Your prepayment credits are depleted.»');
  assert.match(motivo429(corpo('Spend cap reached', [{ '@type': `${T}ErrorInfo`, reason: 'BILLING_CAP', metadata: { quota_limit: 'SpendCap', quota_limit_value: '10' } }])), /quotaId: SpendCap · quotaValue: 10 · reason: BILLING_CAP · message/);
  for (const c of ['', '<html>429</html>', 'null', '[]', '{}', '{"error":null}', '{"error":{"details":"x"}}', '{"error":{"details":[null,{"@type":"google.rpc.QuotaFailure","violations":[null]}]}}']) assert.equal(motivo429(c), 'nessun dettaglio leggibile nella risposta', c);
});

test('pulizia: niente chiavi, indirizzi, progetto, email, testi del prompt o comandi per il log', () => {
  const segreto = 'chiave-di-forma-nuova-123', prompt = 'Scrivi un carosello su:\n«Il furgone elettrico arriva da solo dal primo cliente», con note private.';
  const sporco = `Key ${CHIAVE} o ${segreto} non va, ?key=abc123&x=1, api_key: zzz999, Bearer tok.en, vedi https://x.it/a?key=${CHIAVE} e www.x.it/b, projects/123456789, project_number:987654321, di uno@posta.it, richiesta "Il furgone elettrico arriva da solo" rifiutata\n::error::finto`;
  for (const r of [ripulisci(sporco, { segreti: [segreto], prompt }), motivo429(corpo(sporco), { segreti: [segreto], prompt })]) {
    assert.doesNotMatch(r, /AIza|forma-nuova|abc123|zzz999|tok\.en|x\.it|\d{6}|posta|furgone|arriva|\n/, r);
    assert.match(r, /\[chiave\].*\[url\]/);
  }
  assert.match(ripulisci(sporco, { segreti: [segreto], prompt }), /richiesta \[testo\] rifiutata ::error::finto$/);
  // un campo che non è un identificativo non esce, il messaggio lungo si taglia dopo la pulizia
  assert.equal(motivo429(corpo('', [{ '@type': `${T}ErrorInfo`, reason: 'una frase intera del prompt' }, { '@type': `${T}QuotaFailure`, violations: [{ quotaId: CHIAVE }] }])), 'nessun dettaglio leggibile nella risposta');
  const lungo = motivo429(corpo(`${'parola '.repeat(30)}${CHIAVE}${' coda'.repeat(50)}`));
  assert.ok(lungo.length < 260 && !lungo.includes('AIza'), lungo);
});

test('gemini(): il 429 dice contatore e chiave una volta per modello, e se è finita la quota del giorno non si riprova', async () => {
  const { gemini } = await import('./genera.mjs');
  const env = { GEMINI_API_KEY_GRATIS: 'gratis-1234567', GEMINI_API_KEY: 'altra-1234567' }, righe = [], vero = console.log;
  let n = 0;
  const fetch = async (_u, o) => { n++; return o.headers['x-goog-api-key'] === env.GEMINI_API_KEY_GRATIS ? new Response(corpo(`Quota for ${env.GEMINI_API_KEY_GRATIS}: testo segretissimo del mio carosello`, [{ '@type': `${T}QuotaFailure`, violations: [{ quotaId: 'PerDay-FreeTier' }] }]), { status: 429 }) : Response.json({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }); };
  console.log = (...a) => righe.push(a.join(' '));
  try { assert.deepEqual(await gemini('testo segretissimo del mio carosello', { fetch, env, attese: [0, 0] }), { ok: true }); } finally { console.log = vero; }
  assert.equal(n, 2, 'un tentativo con la prima chiave, uno con la seconda');
  const t = righe.join('\n');
  assert.equal(t.match(/: 429/g).length, 1);
  assert.equal(t.match(/chiave gratuita, 429: quotaId: PerDay-FreeTier · message: «Quota for \[chiave\]: \[testo\]»/g)?.length, 1, t);
  assert.doesNotMatch(t, /1234567|segretissimo/);
});
