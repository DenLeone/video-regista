// Rete di sicurezza dell'interfaccia (28/12): ogni schermata raggiungibile dai menu si apre con Telegram finto, nessun tasto è morto,
// i limiti di Telegram sono rispettati e ogni callback_data già usato in chat fa quello che faceva prima (effetti-tasti.json:
// memoria, lanci e chiamate, registrati sul bot di main prima di toccare le schermate).
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { avvisi, azzera, bottoni, dati, memoria, messaggi, notifica, premi, righeDi, scrivi, spedisciVideo, testoDi, type Chiamata, type Esito } from './bot-finto';

const FILE = new URL('./effetti-tasti.json', import.meta.url);
const nuovo = (passo: string, dati: object = {}, altro = {}) => ({ tipo: 'nuovo', passo, dati: { cartella: 'Lampada Luna', ...dati }, msg: 5, ...altro });
const pc = (altro = {}) => ({ tipo: 'pc', elenco: ['Lampada Luna', 'Zaino Vento'], testo: 'Lampada Luna', msg: 5, ...altro });
// tutti i callback_data riconosciuti dal bot il 28/12, con la domanda in sospeso che serve al tasto
const NOTI: [string, object?][] = [
  ...['menu', 'social', 'commenti', 'report', 'stato', 'imp', 'guida', 'annulla', 'pc', 'nuovo', 'lotto', 'video', 'doc', 'doc:aggiorna', 'mo', 'altro', 'radar', 'tiktok', 'stili', 'col', 'colv', 'colv:902', 'noop'].map((d): [string] => [d]),
  ...['cs:907:1', 'cs:000:1', 'ed:p:2026-12-28', 'ed:s:2026-12-28', 'vc:ok', 'vc:no', 'vc:file', 'cm:s:C1', 'cm:e:C1', 'cm:h:C1', 'cm:x:C1', 'cm:s:C9'].map((d): [string] => [d]),
  ...['doc:c:0', 'doc:s:0:rotolo', 'doc:s:0:tech', 'doc:v:0:rotolo:1080', 'doc:v:0:tech:4k', 'doc:n:0', 'doc:y:0', 'doc:r:0', 'doc:c:99'].map((d): [string] => [d]),
  ...['mo:m:luce', 'mo:m:intro', 'mo:m:codice', 'mo:m:titolo', 'mo:m:idea', 'mo:q:luce', 'mo:q:intro', 'mo:q:codice', 'mo:f:luce:v:1080', 'mo:f:luce:o:4k', 'mo:c:idea'].map((d): [string] => [d]),
  ...['vid:902', 'vid:000', 'st:def:blackden-v1', 'st:def:KalOrizzontale', 'st:agg', 'q:c:0'].map((d): [string] => [d]),
  ...['q:m', 'q:s', 'q:o'].map((d): [string, object] => [d, { tipo: 'rapido', cartella: 'Lampada Luna', msg: 5 }]),
  ...['r:subito', 'r:domande', 'r:nome', 'r:svuota', 'r:nomeauto:subito', 'r:nomeauto:domande', 'r:nomeauto:scheda'].map((d): [string] => [d]),
  ...['l:t:0', 'l:t:1', 'l:tutte', 'l:nessuna', 'l:s:KalOrizzontale', 'l:aggiorna', 'l:avvia'].map((d): [string, object] => [d, { tipo: 'lotto', scelte: ['Lampada Luna', 'Zaino Vento'], msg: 5 }]),
  ...['i:stile:KalOrizzontale', 'i:ai:gemini', 'i:ai:claude', 'i:gemini:flash', 'i:gemini:pro', 'i:prova:no', 'i:prova:manuale', 'i:prova:auto', 'i:avanzate', 'i:versione:stabile', 'i:versione:beta', 'i:modello:haiku', 'i:modello:sonnet', 'i:modello:opus'].map((d): [string] => [d]),
  ...['w:c:0', 'w:c:*', 'w:aggiorna', 'w:indietro'].map((d): [string, object] => [d, { tipo: 'nuovo', passo: 'cartella', dati: {}, msg: 5 }]),
  ['w:usa', { tipo: 'nuovo', passo: 'cartella', dati: { scritta: 'Lampada Lune' }, msg: 5 }],
  ['w:v:stile:KalOrizzontale', nuovo('stile')], ['w:indietro', nuovo('serie')], ['w:v:serie:GOD MODE', nuovo('serie')], ['w:v:serie:', nuovo('serie')],
  ['w:v:sponsor:no', nuovo('sponsor', {}, { modifica: true })], ['w:v:sponsor:si', nuovo('sponsor', {}, { modifica: true })],
  ['w:v:durata:45 s', nuovo('durata', {}, { modifica: true })], ['w:v:tono:ironico', nuovo('tono', {}, { modifica: true })],
  ['w:v:giudizio:PROMOSSO ✓', nuovo('giudizio', {}, { modifica: true })], ['w:v:giudizio:-', nuovo('giudizio', {}, { modifica: true })],
  ['w:v:tavola:', nuovo('tavola', {}, { modifica: true })], ['w:v:note:', nuovo('note', {}, { modifica: true })],
  ...['169', '43', '916'].map((f): [string, object] => [`w:v:formato:${f}`, nuovo('formato')]),
  ...['w:riepilogo', 'w:mod:cartella', 'w:mod:stile', 'w:mod:serie', 'w:mod:sponsor', 'w:mod:durata', 'w:mod:tono', 'w:mod:giudizio', 'w:mod:tavola', 'w:mod:note', 'w:mod:formato', 'w:car', 'w:st', 'w:con', 'w:avvia'].map((d): [string, object] => [d, nuovo('riepilogo')]),
  ['w:cf:1', nuovo('confronta')], ['w:ante', nuovo('confronta', { confronta: ['blackden-v1', 'KalOrizzontale'] })], ['w:avvia'],
  ...['ok:902', 'pub:902', 'pubr:902', 'pubguida:902', 'pubig:902', 'pubyt:902', 'pubtt:902', 'pubm:902', 'pubt:902', 'pub!:902', 'pub:903', 'pub:905', 'pub!:905'].map((d): [string] => [d]),
  ...['stl:902', 'sts:902:KalOrizzontale', 'sp:902:KalOrizzontale', 'sv:902:KalOrizzontale', 'fix:902', 'redo:902', 'redo!:902', 'ren:902', 'retry:903', 'retry:904', 'ok:000'].map((d): [string] => [d]),
  ...['pc:collega', 'pc:x:o1', 'pc:x:o2', 'pc:x:o3', 'pc:r:o3', 'pc:ok:o3', 'pc:m:o3', 'pc:dormi', 'pc:sveglia', 'pc:resta', 'pc:subito', 'pc:f:0'].map((d): [string] => [d]),
  ...['pc:f:1', 'pc:s:1', 'pc:d:0', 'pc:d:60', 'pc:via'].map((d): [string, object] => [d, pc()]),
];
// comandi e testi scritti a mano che il bot riconosce
const SCRITTI: [string, object?][] = [
  ...['/start', '/menu', '/annulla', '/stato', '/video', '/stili', '/impostazioni', '/aiuto', '/guida', '/app', '/altro', '/motion', '/social', '/tiktok', '/commenti', '/report', '/radar', '/radar via', '/radar uno.due tre', '/pc', '/pc bottiglia, 45 secondi', '/sveglia', '/sospendi', '/nuovo', '/monta Lampada Luna | Durata: 30 s', 'lampada luna', 'lampada lona', 'come va oggi?'].map((t): [string] => [t]),
  ['risposta mia', { tipo: 'commento', id: 'C1', msg: 5 }], ['Nome Nuovo', { tipo: 'nome_raccolta', poi: 'scheda', msg: 5 }], ['Testo nuovo #uno', { tipo: 'didascalia', runId: '902', campo: 'didascalia', msg: 5 }],
  ['Titolo nuovo', { tipo: 'didascalia', runId: '902', campo: 'titolo', msg: 5 }], ['taglia prima', { tipo: 'correzione', nome: 'Lampada Luna', runId: '902', msg: 5 }], ['NOME\n@prova', { tipo: 'motion', modello: 'luce', msg: 5 }],
  ['lampada lune', { tipo: 'nuovo', passo: 'cartella', dati: {}, msg: 5 }], ['zaino vento', { tipo: 'nuovo', passo: 'cartella', dati: {}, msg: 5 }], ['marca finta', nuovo('sponsor_testo', {}, { modifica: true })],
  ['8/10', nuovo('giudizio', {}, { modifica: true })], ['punta sul prezzo', pc()],
];
const NOTIFICHE: [string, () => Promise<Esito>][] = [
  ['fase', () => notifica({ tipo: 'fase', nome: 'Zaino Vento', testo: '✂️ Taglio i pezzi (9 min)', run_id: '901', run_url: 'https://github.com/x/y/actions/runs/901', origine: '97' })],
  ['esito ok', () => notifica({ tipo: 'esito', ok: true, nome: 'Zaino Vento', testo: 'fatto', run_id: '901', info: { durata: 38, tagli: 12, sorgenti: 4, stile: 'blackden-v1', file: 'Zaino Vento - FINALE.mp4', minuti: 17, note: 'musica <piano>' } })],
  ['esito prova', () => notifica({ tipo: 'esito', ok: true, nome: 'Zaino Vento', testo: 'fatto', run_id: '901', info: { durata: 10, tagli: 4, sorgenti: 4, stile: 'KalOrizzontale', prova: 10, minuti: 6 } })],
  ['esito ko', () => notifica({ tipo: 'esito', ok: false, nome: 'Zaino Vento', testo: 'Errore: non trovo la cartella <Zaino>', run_id: '901', run_url: 'https://github.com/x/y/actions/runs/901', step: 'scarico' })],
  ['doc ko', () => notifica({ tipo: 'esito', ok: false, nome: 'Zaino Vento', testo: 'Errore: manca la voce', info: { documentario: true } })],
  ['vuoto', () => notifica({ tipo: 'vuoto', nome: '', testo: '' })],
  ['avviso', () => notifica({ tipo: 'avviso', nome: 'Guardia', testo: 'chiave <scaduta>' })],
  ...['squadra', 'prepara', 'archivio', 'esempi', 'regia'].flatMap((azione): [string, () => Promise<Esito>][] => [true, false].map((ok) => [`${azione} ${ok ? 'ok' : 'ko'}`, () => notifica({ tipo: 'esito', azione, ok, nome: 'Zaino Vento', testo: 'riga <uno>', run_url: 'https://github.com/x/y/actions/runs/901', info: { esempi: 2 } })])),
  ['pubblicato', async () => { memoria.set('pub:abc', { runId: '902', chat: '1', msg: 5 }); return notifica({ tipo: 'pubblicato', nonce: 'abc', nome: 'Lampada Luna', instagram: { ok: true, link: 'https://instagram.com/reel/y', prova: true }, youtube: { ok: false, errore: 'quota <finita>' }, tiktok: { ok: true, bozza: true }, spostato: true }); }],
  ['non pubblicato', async () => { memoria.set('pub:abc', { runId: '902', chat: '1', msg: 5 }); return notifica({ tipo: 'pubblicato', nonce: 'abc', nome: 'Lampada Luna', instagram: { ok: false, errore: 'chiave scaduta' }, run_url: 'https://github.com/x/y/actions/runs/908' }); }],
  ['video', () => spedisciVideo({ nome: 'Zaino Vento', run_id: '901', run_url: 'https://github.com/x/y/actions/runs/901', file_id: 'V901', testo: 'fatto', info: JSON.stringify({ durata: 38, tagli: 12, sorgenti: 4, stile: 'blackden-v1', file: 'Zaino Vento - FINALE.mp4', minuti: 17, voce: 'microfono', keywords: ['luce', 'peso'] }) })],
];

const prepara = (attesa?: object) => { azzera(); if (attesa) memoria.set('attesa:1', structuredClone(attesa)); };
// memoria dopo, senza gli id dei messaggi (modificare o mandare un messaggio li cambia) e senza la versione dei comandi
const pulita = () => JSON.parse(JSON.stringify(Object.fromEntries([...memoria].sort(([a], [b]) => (a < b ? -1 : 1))), (k, v) => (['msg', 'corpo'].includes(k) ? undefined : v))) as Record<string, unknown>;
async function effetto(attesa: object | undefined, fai: () => Promise<Esito>) {
  prepara(attesa);
  const prima = pulita();
  const e = await fai();
  const dopo = pulita();
  const cambi = Object.fromEntries([...new Set([...Object.keys(prima), ...Object.keys(dopo)])].filter((k) => JSON.stringify(prima[k]) !== JSON.stringify(dopo[k]) && !/^pc:msg:|_msg:|^versione_comandi$/.test(k)).map((k) => [k, dopo[k] ?? null]));
  return { e, dato: { cambi, lanci: e.lanci, rete: e.esterne } };
}
const casi: [string, object | undefined, () => Promise<Esito>][] = [
  ...NOTI.map(([d, a]): [string, object | undefined, () => Promise<Esito>] => [`tasto ${d}${a ? ` · ${(a as any).passo || (a as any).tipo}` : ''}`, a, () => premi(d)]),
  ...SCRITTI.map(([t, a]): [string, object | undefined, () => Promise<Esito>] => [`testo ${t}${a ? ` · ${(a as any).campo || (a as any).passo || (a as any).tipo}` : ''}`, a, () => scrivi(t)]),
  ...NOTIFICHE.map(([n, f]): [string, undefined, () => Promise<Esito>] => [`notifica ${n}`, undefined, f]),
];

function controlla(c: Chiamata, dove: string) {
  const t = testoDi(c), didascalia = c.corpo.caption !== undefined;
  const nudo = t.replace(/<[^>]+>/g, '').replace(/&(lt|gt|amp|quot);/g, '.');
  assert.ok(nudo.trim(), `${dove}: messaggio vuoto`);
  assert.ok(nudo.length <= (didascalia ? 1024 : 4096), `${dove}: ${nudo.length} caratteri`);
  const aperti: string[] = [];
  for (const [tutto, chiude, nome] of t.matchAll(/<(\/?)([a-z-]+)[^>]*>/g)) {
    assert.match(nome, /^(b|i|u|s|a|code|pre|blockquote|tg-spoiler)$/, `${dove}: tag ${tutto}`);
    if (chiude) assert.equal(aperti.pop(), nome, `${dove}: ${tutto} fuori posto`); else aperti.push(nome);
  }
  assert.deepEqual(aperti, [], `${dove}: tag non chiusi`);
  assert.doesNotMatch(t.replace(/<\/?(b|i|u|s|a|code|pre|blockquote|tg-spoiler)\b[^>]*>/g, ''), /</, `${dove}: < non protetto`);
  for (const b of bottoni(c)) {
    assert.ok(b.text?.trim(), `${dove}: tasto senza nome`);
    assert.ok(b.callback_data || b.url || b.web_app, `${dove}: «${b.text}» non fa niente`);
    if (b.callback_data) assert.ok(new TextEncoder().encode(b.callback_data).length <= 64, `${dove}: ${b.callback_data} oltre 64 byte`);
  }
}
const risponde = (e: Esito) => e.chiamate.some((c) => c.metodo !== 'answerCallbackQuery') || avvisi(e).some(Boolean);
const viste: Record<string, { testo: string; tasti: unknown; avviso: string[] }[]> = {};
const ricorda = (nome: string, e: Esito) => { viste[nome] = messaggi(e).map((c) => ({ testo: testoDi(c), tasti: c.corpo.reply_markup?.inline_keyboard || [], avviso: avvisi(e) })); };

test('ogni tasto, comando e testo di prima fa quello che faceva: stessa memoria, stessi lanci, non più chiamate', async () => {
  const registro: Record<string, unknown> = {};
  const attesi = process.env.REGISTRA_EFFETTI ? null : JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, { cambi: unknown; lanci: unknown; rete: number }>;
  if (attesi) assert.deepEqual(casi.map(([n]) => n).filter((n) => !attesi[n]), [], 'casi non registrati');
  for (const [nome, attesa, fai] of casi) {
    const { e, dato } = await effetto(attesa, fai);
    ricorda(nome, e);
    for (const c of messaggi(e)) controlla(c, nome);
    if (nome.startsWith('tasto ') && nome !== 'tasto noop') assert.ok(risponde(e), `${nome}: nessuna risposta`);
    if (nome.startsWith('tasto ')) assert.equal(avvisi(e).length, 1, `${nome}: si risponde al tocco una volta sola`);
    registro[nome] = dato;
    if (!attesi) continue;
    const visto = JSON.parse(JSON.stringify(dato));
    assert.deepEqual(visto.cambi, attesi[nome].cambi, `${nome}: memoria`);
    assert.deepEqual(visto.lanci, attesi[nome].lanci, `${nome}: lanci`);
    assert.ok(visto.rete <= attesi[nome].rete + 1, `${nome}: ${visto.rete} chiamate, prima ${attesi[nome].rete}`);
  }
  if (!attesi) writeFileSync(FILE, `{\n${Object.entries(registro).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
});

test('da /menu, /altro e dai messaggi del bot si arriva ovunque e nessun tasto è morto', async () => {
  const fatti = new Set<string>();
  const coda: { data: string; stato: Map<string, unknown>; da: string }[] = [];
  const aggiungi = (e: Esito, da: string) => {
    for (const c of messaggi(e)) { controlla(c, da); for (const d of dati(c)) if (!fatti.has(d)) { fatti.add(d); coda.push({ data: d, stato: structuredClone(memoria), da }); } }
    for (const c of e.chiamate.filter((x) => x.metodo === 'editMessageReplyMarkup')) for (const d of dati(c)) if (!fatti.has(d)) { fatti.add(d); coda.push({ data: d, stato: structuredClone(memoria), da }); }
  };
  for (const t of ['/menu', '/altro', '/pc']) { prepara(); aggiungi(await scrivi(t), t); }
  for (const [n, f] of NOTIFICHE) { prepara(); aggiungi(await f(), n); }
  const passi: Record<string, string> = {};
  while (coda.length) {
    const { data, stato, da } = coda.shift()!;
    azzera(); memoria.clear(); for (const [k, v] of stato) memoria.set(k, v);
    const e = await premi(data);
    passi[data] = da;
    assert.ok(data === 'noop' || risponde(e), `«${data}» (da ${da}) non risponde`);
    assert.ok(!e.chiamate.some((c) => /Errore del bot|Qualcosa non ha funzionato/.test(testoDi(c))), `«${data}» (da ${da}) dà errore: ${e.chiamate.map(testoDi).join(' ')}`);
    ricorda(`giro ${data}`, e);
    // lo standard delle schermate: al massimo due tasti per riga e un'azione principale
    for (const c of messaggi(e)) {
      assert.ok(righeDi(c).every((r) => r.length <= 2), `«${data}»: più di due tasti in una riga`);
      assert.ok(bottoni(c).filter((b) => b.style === 'primary').length <= 1, `«${data}»: più di un'azione principale`);
    }
    aggiungi(e, data);
  }
  for (const d of ['nuovo', 'lotto', 'doc', 'mo', 'commenti', 'report', 'radar', 'tiktok', 'imp', 'i:avanzate', 'col', 'stili', 'video', 'stato', 'social', 'guida', 'pc', 'pc:collega', 'w:avvia', 'w:con', 'pub:902', 'pub!:902', 'fix:902', 'redo:902', 'ren:902', 'stl:902']) assert.ok(fatti.has(d), `«${d}» non si raggiunge più dai menu`);
  if (process.env.SCHERMATE_FUORI) writeFileSync(process.env.SCHERMATE_FUORI, JSON.stringify(viste, null, 1));
});
