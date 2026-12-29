// 🥊 Sfida dei ganci: tasto nel montaggio, prove su Instagram solo dopo il tocco, regola del vincitore. Bot finto, nomi e numeri inventati.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { azzera, bottoni, dati, env, memoria, messaggi, notifica, ORA, premi, spedisciVideo, testoDi, type Esito } from './bot-finto';
import { controllaSfide, REGOLA, verdetto, type DepsSfida, type Sfida } from '../src/sfida';
import { numeriReel } from '../src/social';

const ultimo = (e: Esito) => messaggi(e).at(-1)!;
const inputs = (e: Esito) => e.lanci.map((l) => { assert.equal(l.dove, 'pubblica.yml'); return JSON.parse((l.inputs as { inputs: { dati: string } }).inputs.dati); });
const SFIDA = [{ lettera: 'A', tipo: 'principale', titolo: 'Pesa metà', file: 'Zaino Vento - FINALE.mp4', fileId: 'F1' }, { lettera: 'B', tipo: 'frase', titolo: 'Costa 40 euro', file: 'Zaino Vento - FINALE - SFIDA B.mp4', fileId: 'F2', copertina: 5200 }, { lettera: 'C', tipo: 'immagini', titolo: 'Il difetto', file: 'Zaino Vento - FINALE - SFIDA C.mp4', fileId: 'F3', copertina: 5900 }];
const INFO = { durata: 38, stile: 'blackden-v1', file: SFIDA[0].file, pubblica: { fileId: 'F1', file: SFIDA[0].file, didascalia: 'Lo zaino <leggero>', copertina: 2000, copertinaId: 'COP' }, sfida: SFIDA };
const arriva = () => spedisciVideo({ nome: 'Zaino Vento', run_id: '901', file_id: 'V901', testo: 'fatto', info: JSON.stringify(INFO) });
const collega = () => { env.IG_TOKEN = 'IGchiave'; };

test('il tasto è spento di base e mette «Sfida ganci: sì» nel brief solo se acceso', async () => {
  azzera();
  const passo = { tipo: 'nuovo', passo: 'riepilogo', dati: { cartella: 'Zaino Vento' }, msg: 5 };
  const brief = (e: Esito) => { const i = (e.lanci[0].inputs as { inputs: { richiesta: string } }).inputs; return (memoria.get(`richiesta:${i.richiesta}`) as { dati: { brief: string } }).dati.brief; };
  memoria.set('attesa:1', structuredClone(passo));
  assert.doesNotMatch(brief(await premi('w:avvia')), /sfida/i);
  memoria.set('attesa:1', structuredClone(passo));
  const s = ultimo(await premi('w:sf'));
  assert.ok(bottoni(s).some((b) => b.text === '🥊 Sfida dei ganci ✓')); assert.match(testoDi(s), /3 aperture/);
  assert.match(brief(await premi('w:avvia')), /Sfida ganci: sì/);
});

test('niente esce finché non si preme: poi tre prove, una volta sola, e un messaggio unico alla fine', async () => {
  azzera(); collega();
  const video = await arriva();
  assert.equal(video.lanci.length, 0);
  const tasti = video.chiamate.flatMap((c) => dati(c));
  assert.ok(tasti.includes('sf:apri:901'));
  assert.ok((await premi('piu:901'), dati((await premi('meno:901')).chiamate.at(-1)!)).includes('sf:apri:901'), 'il tasto resta dopo «Altre azioni»');
  const apri = await premi('sf:apri:901');
  assert.equal(apri.lanci.length, 0);
  assert.match(testoDi(ultimo(apri)), /reel di prova[\s\S]*Lo zaino &lt;leggero&gt;/);
  assert.ok(bottoni(ultimo(apri)).some((b) => b.url?.includes('/F3/')));

  const via = await premi('sf:ok:901'), d = inputs(via);
  assert.deepEqual(d.map((x) => [x.sfida, x.fileId, x.ig, x.yt, x.tt, x.prova, x.copertinaId, x.copertina]), [['A', 'F1', true, false, false, 'MANUAL', 'COP', 2000], ['B', 'F2', true, false, false, 'MANUAL', 'COP', 5200], ['C', 'F3', true, false, false, 'MANUAL', 'COP', 5900]]);
  assert.equal((await premi('sf:ok:901')).lanci.length, 0, 'il secondo tocco non ripubblica');

  const esito = (k: number, ig: object) => notifica({ tipo: 'pubblicato', nonce: d[k].nonce, nome: 'Zaino Vento', instagram: ig });
  assert.equal(messaggi(await esito(0, { ok: true, id: 'M1', link: 'https://instagram.com/reel/a', prova: true })).length, 0);
  assert.equal(messaggi(await esito(1, { ok: false, errore: 'chiave <scaduta>' })).length, 0);
  const fine = ultimo(await esito(2, { ok: true, id: 'M3', link: 'https://instagram.com/reel/c', prova: true }));
  assert.match(testoDi(fine), /2 prove online[\s\S]*chiave &lt;scaduta&gt;[\s\S]*dopo 3 giorni/);
  assert.equal((memoria.get('run:901') as { pubblicato?: string }).pubblicato, undefined, 'il video vero non risulta pubblicato');
  assert.deepEqual(inputs(await premi('sf:ok:901')).map((x) => x.sfida), ['B'], 'si riprova solo quella mancante');
  assert.deepEqual(memoria.get('sfide'), ['901']);
  await arriva(); // lo stesso esito che arriva due volte non cancella le prove uscite
  assert.ok((memoria.get('sfida:901') as Sfida).versioni[0].uscita);

  // la scelta: la schermata di sempre col video vincente, Instagram spento, e ancora nessun lancio
  assert.match(testoDi(ultimo(await premi('sf:win:901:C'))), /Condividi con tutti/);
  const pub = await premi('sf:pub:901');
  assert.equal(pub.lanci.length, 0);
  assert.ok(dati(ultimo(pub)).some((x) => x.startsWith('pub')));
  const p = (memoria.get('run:901') as { pubblica: { fileId: string; ig: boolean } }).pubblica;
  assert.deepEqual([p.fileId, p.ig], ['F3', false]);
});

test('GitHub che rifiuta: errore detto, si può riprovare; video già pubblicato: niente sfida', async () => {
  azzera(); collega(); await arriva();
  const { guasti } = await import('./bot-finto');
  guasti.github = 500;
  assert.match(testoDi(ultimo(await premi('sf:ok:901'))), /GitHub 500/);
  guasti.github = 204;
  assert.equal((await premi('sf:ok:901')).lanci.length, 3);
  azzera(); collega(); await arriva();
  memoria.set('run:901', { ...(memoria.get('run:901') as object), pubblicato: 'x' });
  const e = await premi('sf:ok:901');
  assert.equal(e.lanci.length, 0); assert.match(testoDi(ultimo(e)), /già pubblicato/);
});

const G = 24 * 3_600_000;
const post = (lettera: string, views?: number, salto?: number, visioneMedia?: number) => ({ lettera, file: 'x', fileId: lettera, uscita: { id: lettera, quando: ORA }, ...(views === undefined ? {} : { numeri: { views, salto, visioneMedia } }) });
test('regola del vincitore: 3 giorni, 200 visualizzazioni, e uno stacco che non sia un caso', () => {
  const v = (dopo: number, ...x: ReturnType<typeof post>[]) => { const r = verdetto(x, ORA + dopo); return r.che + (r.lettera || ''); };
  assert.equal(v(2.9 * G, post('A', 900, 60), post('B', 900, 20)), 'presto');
  assert.equal(v(3 * G, post('A', 199, 60), post('B', 900, 20)), 'poche');
  assert.equal(v(3 * G, post('A'), post('B', 900, 20)), 'senza');
  assert.equal(v(3 * G, post('A', 900, 50), post('B', 900, 40), post('C', 900, 55)), 'vinceB');
  assert.equal(v(3 * G, post('A', 220, 50), post('B', 220, 45)), 'vicini', '5 punti con 220 visualizzazioni sono un caso');
  assert.equal(v(3 * G, post('A', 900, 50), post('B', 900, 40), post('C', 900, 41)), 'vicini', 'conta lo stacco dalla seconda');
  assert.equal(v(3 * G, post('A', 900, undefined, 10), post('B', 900, undefined, 12)), 'vinceB');
  assert.equal(v(3 * G, post('A', 900, undefined, 10), post('B', 900, undefined, 11)), 'vicini');
  assert.equal(v(3 * G, post('A', 900, 50), post('B', 900, undefined, 11)), 'senza');
});

test('cron: tace fino a 3 giorni, avvisa una volta sola, e senza numeri si arrende a 7 giorni', async () => {
  const mem = new Map<string, unknown>(), mandati: string[] = [];
  let ora = ORA, numeri: DepsSfida['numeri'] = async (ids) => ids.map((_, i) => ({ views: 1000, salto: i ? 30 : 50 }));
  const d = { leggi: async (k: string) => structuredClone(mem.get(k)), scrivi: async (k: string, v: unknown) => { mem.set(k, v); }, invia: async (_: string, s: { testo: string }) => { mandati.push(s.testo); return 1; }, chats: ['1'], adesso: () => ora, numeri: (x: string[]) => numeri(x) } as unknown as DepsSfida;
  const apri = () => { mandati.length = 0; ora = ORA; mem.set('sfide', ['7']); mem.set('sfida:7', { runId: '7', nome: 'Zaino Vento', versioni: [post('A'), post('B')] }); };
  apri(); await controllaSfide(d); assert.equal(mandati.length, 0);
  ora = ORA + REGOLA.attesa; await controllaSfide(d); await controllaSfide(d);
  assert.equal(mandati.length, 1); assert.match(mandati[0], /Avanti la B/); assert.deepEqual(mem.get('sfide'), []);
  apri(); numeri = async (ids) => ids.map(() => undefined);
  ora = ORA + 4 * G; await controllaSfide(d); assert.equal(mandati.length, 0);
  ora = ORA + 7 * G; await controllaSfide(d); assert.match(mandati[0], /non mi dà i numeri/);
});

test('numeri per ID: un reel rifiutato da Instagram resta senza numeri, gli altri no', async () => {
  const f = (async (u: string) => (u.includes('/M1/insights') ? Response.json({ data: [{ name: 'views', values: [{ value: 500 }] }, { name: 'reels_skip_rate', values: [{ value: 42 }] }, { name: 'ig_reels_avg_watch_time', values: [{ value: 8200 }] }] })
    : u.includes('/insights') ? Response.json({ error: { message: 'no' } }, { status: 400 }) : Response.json({ id: '1', user_id: '1' }))) as unknown as typeof fetch;
  assert.deepEqual(await numeriReel({ fetch: f, igToken: 'IGx' } as never, ['M1', 'M2']), [{ views: 500, salto: 42, visioneMedia: 8.2 }, undefined]);
});
