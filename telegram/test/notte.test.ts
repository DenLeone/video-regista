// 🎬 Regista di notte: accendi, montato di notte senza suonare, voto, motivo, gusti che si tolgono, riepilogo del mattino. Nomi inventati.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { azzera, bottoni, dati, memoria, messaggi, premi, spedisci, spedisciVideo, notifica, testoDi } from './bot-finto';
import { buongiorno, notiziaNotte, partenzaNotte, type DepsNotte, type Notizia } from '../src/notte';
import { oraNotte } from '../src/giri';
import type { Schermo } from '../src/ui';

const ultimo = (e: Awaited<ReturnType<typeof premi>>) => messaggi(e).at(-1)!;
const M = { id: 's1', prodotto: 'Zaino Vento', tipo: 'consiglio', titolo: 'La <cinghia> giusta', cartella: 'Zaino Vento · La cinghia giusta', partito: true };
const post = (n: object) => spedisci('/notte', JSON.stringify(n) as unknown as FormData);

test('spento di base; Accendi fa partire solo la coda; Spegni svuota', async () => {
  azzera();
  assert.ok(dati(ultimo(await premi('altro'))).includes('nt'));
  const inizio = ultimo(await premi('nt')); assert.match(testoDi(inizio), /Spento/); assert.ok(!dati(inizio).includes('nt:ora'));
  assert.deepEqual((await premi('nt:si')).lanci, [{ dove: 'regista-notte.yml', inputs: { ref: 'main', inputs: { modo: 'coda' } } }]);
  const s = ultimo(await post({ tipo: 'coda', mancano: 4, pronte: 2, ultimoPc: '2026-12-28T10:00:00Z', secondi: 600, storie: [{ titolo: 'A <b>', prodotto: 'P', gancio: 'g' }] }));
  assert.match(testoDi(s), /Storie pronte: <b>2/); assert.ok(dati(s).includes('nt:ora'));
  assert.match(testoDi(ultimo(await premi('nt:storie'))), /A &lt;b&gt;/);
  assert.deepEqual((await premi('nt:ora')).lanci[0].inputs, { ref: 'main', inputs: { modo: 'giro', quanti: '1' } });
  await premi('nt:no'); assert.equal((memoria.get('notte') as { acceso: boolean }).acceso, false);
});

test('sotto il Reel della notte ✅ e ❌, una volta; il motivo chiude la cartella; la riga si toglie; niente si pubblica', async () => {
  azzera();
  await post({ tipo: 'giro', montati: [M] });
  const invia = () => spedisciVideo({ nome: M.cartella, run_id: '950', file_id: 'V9', info: '{}' });
  const e = await invia(); assert.ok(dati(ultimo(e)).includes('nt:v:s1:si')); assert.match(testoDi(ultimo(e)), /La &lt;cinghia&gt; giusta/);
  assert.ok(!messaggi(await invia()).some((m) => dati(m).includes('nt:v:s1:si')));
  const no = await premi('nt:v:s1:no'); assert.equal(no.lanci.length, 0); assert.equal(dati(ultimo(no)).filter((d) => /^nt:m:s1:\w/.test(d)).length, 5);
  assert.match(testoDi(ultimo(await premi('nt:m:s1:argomento'))), /Zaino Vento/);
  const g = ultimo(await premi('nt:gusti')); assert.match(testoDi(g), /Mai dalla cartella «Zaino Vento»/);
  const via = dati(g).find((d) => d.startsWith('nt:via:'))!; assert.ok(bottoni(g).every((b) => new TextEncoder().encode(b.callback_data || '').length <= 64));
  assert.match(testoDi(ultimo(await premi(via))), /Ancora niente/);
  const si = await premi('nt:v:s1:si'); assert.equal(si.lanci.length, 0);
  assert.deepEqual((memoria.get('notte:voti') as { voto: string }[]).map((v) => v.voto), ['si']);
  // un video qualsiasi resta com'era
  assert.ok(!messaggi(await spedisciVideo({ nome: 'Lampada Luna', run_id: '902', file_id: 'V9', info: '{}' })).some((m) => dati(m).some((d) => d.startsWith('nt:'))));
  await post({ tipo: 'giro', montati: [{ ...M, id: 's2', cartella: 'Altra' }] });
  await notifica({ tipo: 'esito', ok: false, nome: 'Altra', run_id: '951', testo: 'Errore: x' }); assert.equal(memoria.get('notte:e:s2'), 'ko');
});

test('orari di Roma, d\'inverno e d\'estate', () => {
  assert.deepEqual(['2026-01-15T02:17:00Z', '2026-01-15T07:03:00Z', '2026-07-15T01:17:00Z', '2026-07-15T06:03:00Z', '2026-07-15T03:17:00Z'].map((x) => oraNotte(new Date(x))), ['parti', 'racconta', 'parti', 'racconta', undefined]);
});

function finto(adesso: string) {
  const m = new Map<string, unknown>(), inviati: { s: Schermo; muto?: boolean }[] = [], lanci: Record<string, string>[] = [], orologio = { t: Date.parse(adesso) };
  const d: DepsNotte = { leggi: async <T,>(k: string) => m.get(k) as T, scrivi: async (k, v) => m.set(k, v), invia: async (_, s, muto) => { inviati.push({ s, muto }); return 1; }, mostra: async () => 1, lancia: async (i) => { lanci.push(i); return ''; }, chats: ['1'], adesso: () => orologio.t };
  return { m, inviati, lanci, orologio, d };
}
async function notte(n?: Notizia, esiti: Record<string, string> = {}) {
  const f = finto('2026-01-15T02:17:00Z'); f.m.set('notte', { acceso: true });
  await partenzaNotte(f.d); f.orologio.t += 10 * 60_000;
  if (n) await notiziaNotte(f.d, n);
  assert.equal(f.inviati.length, 0); // di notte si tace
  for (const [k, v] of Object.entries(esiti)) f.m.set(`notte:e:${k}`, v);
  f.orologio.t = Date.parse('2026-01-15T07:03:00Z'); await buongiorno(f.d);
  assert.equal(f.inviati.length, 1); return f.inviati[0].s.testo;
}
test('la mattina un messaggio solo e vero: pronti, falliti, niente di buono, PC mai visto, giro muto, errore', async () => {
  const t = await notte({ tipo: 'giro', ascoltati: 3, montati: [M, { ...M, id: 's2', titolo: 'Due' }, { ...M, id: 's3', titolo: 'Tre', partito: false }] }, { s1: 'ok', s2: 'ko' });
  assert.match(t, /un Reel nuovo/); assert.match(t, /Due<\/b>: montaggio non riuscito/); assert.match(t, /Tre<\/b>: non è partito/);
  assert.match(await notte({ tipo: 'giro', montati: [], ascoltati: 3, ultimoPc: '2026-01-14T10:00:00Z' }), /non ho montato niente[\s\S]*14 gennaio/);
  assert.match(await notte({ tipo: 'giro', montati: [], ascoltati: 0 }), /Non ho ancora storie/);
  assert.match(await notte(), /non ha risposto/);
  assert.match(await notte({ tipo: 'errore', testo: 'x <y>' }), /mi sono fermato[\s\S]*x &lt;y&gt;/);
  const f = finto('2026-01-15T02:17:00Z'); f.m.set('notte', { acceso: false }); await partenzaNotte(f.d); await buongiorno(f.d); assert.deepEqual([f.lanci, f.inviati], [[], []]); // spento = niente
});
