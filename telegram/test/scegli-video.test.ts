// 📤 Pubblica un video: cartelle → video → copertina e testo → schermata «Pubblica», col bot finto. Nomi inventati.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CARTELLE } from '../src/scegli-video';
import { azzera, bottoni, dati, env, guasti, lanciati, memoria, messaggi, ORA, premi, scrivi, spedisci, testoDi } from './bot-finto';
import { sha256Hex } from '../src/b64';

const S = ORA / 1000, ID = 'IDFINTO0000001';
const VIDEO = { '02': [['ID02aaaaaaaa', 'Lampada/Lampada - FINALE.mp4', S - 50, 60]], 29: [[ID, 'Zaino Vento - Ultra montaggio.mp4', S - 90, 240]], '03': null, '05': Array.from({ length: 20 }, (_, i) => [`ID05aaaaaa${i}`, `Tastiera Onda/C00${i}.MP4`, S - 100 - i, 900]) };
const notizia = (d: object, foto = false) => { const f = new FormData(); f.append('dati', JSON.stringify(d)); if (foto) f.append('foto', new File(['x'], 'c.jpg', { type: 'image/jpeg' })); return spedisci('/scegli-video', f); };
const ultimo = (e: Awaited<ReturnType<typeof premi>>) => messaggi(e).at(-1)!;
type Lancio = { dove: string; inputs: { inputs: Record<string, string> } };

test('le cartelle del bot sono quelle del giro', () => {
  const src = readFileSync(new URL('../../scripts/cartelle.mjs', import.meta.url), 'utf8') + readFileSync(new URL('../../scripts/pubblica-scelta.mjs', import.meta.url), 'utf8');
  for (const c of Object.values(CARTELLE)) assert.ok(src.includes(`'${c.drive}'`), c.drive);
});

test('prima volta: legge Drive una volta sola, poi l\'elenco compare da solo; una cartella non letta non cancella quella di prima', async () => {
  azzera();
  assert.ok(dati(ultimo(await premi('menu'))).includes('pv'));
  const a = await premi('pv');
  assert.deepEqual(a.lanci, [{ dove: 'prepara-pubblica.yml', inputs: { ref: 'main', inputs: { modo: 'elenco' } } }]);
  assert.match(testoDi(ultimo(a)), /Leggo i video/);
  assert.equal((await premi('pv:agg')).lanci.length, 0, 'un giro già partito non si raddoppia');
  const e = await notizia({ tipo: 'elenco', cartelle: VIDEO });
  for (const c of ['02', '29', '03', '05']) assert.ok(dati(ultimo(e)).includes(`pv:c:${c}:0`));
  assert.equal((await premi('pv')).lanci.length, 0, 'elenco fresco: non si rilegge');
  await notizia({ tipo: 'elenco', cartelle: { '02': null } });
  assert.equal((memoria.get('pv:02') as { video: unknown[] }).video.length, 1);
});

test('pagine e ricerca in tutte le cartelle', async () => {
  azzera(); await notizia({ tipo: 'elenco', cartelle: VIDEO });
  const p = ultimo(await premi('pv:c:05:0'));
  assert.equal(dati(p).filter((x) => x.startsWith('pv:v:')).length, 8); assert.ok(dati(p).includes('pv:c:05:1'));
  assert.match(bottoni(p)[0].text, /Tastiera Onda · C000/);
  await premi('pv:cerca');
  assert.deepEqual(dati(ultimo(await scrivi('ZAINO'))).slice(0, 1), [`pv:v:${ID}`]);
  assert.match(testoDi(ultimo(await scrivi('niente di simile'))), /Nessun video/);
  await premi(`pv:v:${ID}`); assert.equal(memoria.has('attesa:1'), false);
});

test('scelto il video: a GitHub va solo un codice; tornano copertina e testo; si pubblica il file giusto da dov\'è', async () => {
  azzera(); await notizia({ tipo: 'elenco', cartelle: VIDEO });
  const e = await premi(`pv:v:${ID}`), l = e.lanci[0] as Lancio, codice = l.inputs.inputs.richiesta;
  assert.equal(l.inputs.inputs.modo, 'prepara'); assert.doesNotMatch(JSON.stringify(l), /Zaino|IDFINTO/);
  const chiesta = (memoria.get(`richiesta:${codice}`) as { dati: { video: string; pc: string } }).dati;
  assert.equal(chiesta.pc, 'si'); assert.match(testoDi(ultimo(e)), /Ollama/);
  assert.deepEqual(JSON.parse(chiesta.video), { id: ID, percorso: '29 - Ultra montaggio/Zaino Vento - Ultra montaggio.mp4', saltati: [] });
  const casa = `00 · Preparazione/_pubblica/${ID}`, testo = 'Lo zaino <giusto>. Tu lo useresti, sì o no?\n\n#zaino #a1 #b2 #c3 #d4';
  const pronto = await notizia({ tipo: 'pronto', codice, nome: 'Zaino Vento', file: 'Zaino Vento - Ultra montaggio.mp4', casa, copertinaId: 'COP1', testo, youtube: 'Zaino: la prova', istante: 4.5, motore: 'Ollama sul PC', avvisi: ['Pesa 340 MB'] }, true);
  assert.ok(pronto.chiamate.some((c) => c.metodo === 'sendDocument'));
  const foto = pronto.chiamate.find((c) => c.metodo === 'sendPhoto')!;
  assert.match(testoDi(foto), /<pre>Lo zaino &lt;giusto&gt;[\s\S]*#d4<\/pre>\n⚠️ Pesa/);
  const [pub] = dati(foto);
  assert.match(testoDi(ultimo(await premi(pub))), /Pubblica Zaino Vento/);
  const via = (await premi(pub.replace('pub:', 'pub!:'))).lanci[0] as { dove: string; inputs: { inputs: { dati: string } } }, d = JSON.parse(via.inputs.inputs.dati);
  assert.equal(via.dove, 'pubblica.yml');
  assert.deepEqual([d.fileId, d.percorso, d.casa, d.copertinaId, d.didascalia, d.titolo], [ID, '29 - Ultra montaggio/Zaino Vento - Ultra montaggio.mp4', casa, 'COP1', testo, 'Zaino: la prova']);
  // 🔁 Rifai: stesso video, un altro fotogramma
  const altra = (await premi(`pv:r:${codice}`)).lanci[0] as Lancio;
  assert.deepEqual(JSON.parse((memoria.get(`richiesta:${altra.inputs.inputs.richiesta}`) as { dati: { video: string } }).dati.video).saltati, [4.5]);
});

test('PC spento → Gemini; errori con un tasto per riprovare; dati rotti = 400', async () => {
  azzera(); await notizia({ tipo: 'elenco', cartelle: VIDEO });
  memoria.set('pc:visto:pc', ORA - 10 * 60_000);
  const e = await premi(`pv:v:${ID}`), codice = (e.lanci[0] as Lancio).inputs.inputs.richiesta;
  assert.match(testoDi(ultimo(e)), /PC è spento/);
  const no = ultimo(await notizia({ tipo: 'errore', modo: 'prepara', codice, testo: 'Drive <non> risponde' }));
  assert.ok(dati(no).includes(`pv:v:${ID}`)); assert.doesNotMatch(testoDi(no), /<non>/);
  guasti.github = 500; assert.match(testoDi(ultimo(await premi(`pv:v:${ID}`))), /Non è partito/); guasti.github = 204;
  assert.match(testoDi(ultimo(await premi('pv:v:sparito'))), /Pubblica un video/);
  await assert.rejects(() => notizia({ tipo: 'pronto', codice: 'NO!' }));
  await assert.rejects(() => notizia({ tipo: 'pronto', codice })); // senza copertina
});

test('🖥 video finito sul PC: l\'elenco si rilegge da solo, dopo il caricamento su Drive e una volta sola', async () => {
  azzera();
  memoria.set('pc:chiavi', { pc: await sha256Hex('chiave-pc'), tablet: await sha256Hex('chiave-tablet') });
  const { default: bot } = (await import('../src/index')) as any, fermo = Date.now;
  const pronto = (chiave: string) => bot.fetch(new Request('https://bot.test/pc/pronto', { method: 'POST', headers: { 'x-ultra-chiave': chiave }, body: '{}' }), env, { waitUntil() {} });
  const dopo = async (secondi: number) => {
    lanciati.length = 0;
    const lavori: Promise<unknown>[] = [];
    Date.now = () => ORA + secondi * 1000;
    try { await bot.scheduled({ scheduledTime: ORA }, env, { waitUntil: (p: Promise<unknown>) => { lavori.push(p); } }); await Promise.all(lavori); } finally { Date.now = fermo; }
    return lanciati.filter((l) => l.dove === 'prepara-pubblica.yml').map((l) => (l as Lancio).inputs.inputs.modo);
  };
  assert.deepEqual(await dopo(0), [], 'nessun video nuovo: niente giri');
  for (const chiave of ['', 'sbagliata', 'chiave-tablet']) assert.equal((await pronto(chiave)).status, 401);
  assert.equal(memoria.has('pv:nuovo'), false);
  assert.equal((await pronto('chiave-pc')).status, 200);
  assert.deepEqual(await dopo(60), [], 'Drive sta ancora caricando');
  guasti.github = 500; await dopo(200); guasti.github = 204;
  assert.deepEqual(await dopo(260), ['elenco'], 'non era partito: ci riprova');
  assert.deepEqual(await dopo(320), [], 'un giro solo');
  // un giro di prima, ancora in corso, può non aver visto il video: si aspetta la fine
  await pronto('chiave-pc');
  assert.deepEqual(await dopo(200), []);
  await notizia({ tipo: 'elenco', cartelle: VIDEO });
  assert.deepEqual(await dopo(260), ['elenco']);
  // GitHub fermo a lungo: dopo mezz'ora smette
  azzera(); memoria.set('pv:nuovo', ORA);
  guasti.github = 500; await dopo(31 * 60); guasti.github = 204;
  assert.equal(memoria.has('pv:nuovo'), false);
});
