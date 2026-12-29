// 🗂 Ordina girato: cartella → anteprima → errori → ok → annulla, col bot finto. Nomi inventati.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { azzera, bottoni, dati, memoria, messaggi, premi, scrivi, spedisci, testoDi } from './bot-finto';

const ANTEPRIMA = { tipo: 'anteprima', lotto: 'abc123', totale: 8, giusti: 5, sbagliati: 0, incerti: 1, doppioni: 1, nonLetti: 1, daSpostare: 5, restano: 40, decise: [1, 2, 3, 4, 6], numeri: 8, motore: 'nvidia' };
const notizia = (d: object, pagina = false) => { const f = new FormData(); f.append('dati', JSON.stringify(d)); if (pagina) f.append('pagina', new File(['<p>x</p>'], 'a.html', { type: 'text/html' })); return spedisci('/sorter', f); };
const ultimo = (e: Awaited<ReturnType<typeof premi>>) => messaggi(e).at(-1)!;

test('la cartella scritta da Denis non va su GitHub: solo un codice', async () => {
  azzera();
  assert.ok(dati(ultimo(await premi('altro'))).includes('so'));
  assert.ok(dati(ultimo(await premi('so'))).includes('so:cart'));
  await premi('so:cart');
  const e = await scrivi('Zaino Vento');
  assert.equal(e.lanci.length, 1);
  const { dove, inputs } = e.lanci[0] as { dove: string; inputs: { inputs: Record<string, string> } };
  assert.equal(dove, 'riordino.yml'); assert.equal(inputs.inputs.modo, 'anteprima');
  assert.doesNotMatch(JSON.stringify(inputs), /Zaino/);
  assert.equal((memoria.get(`richiesta:${inputs.inputs.richiesta}`) as { dati: { cartella: string } }).dati.cartella, 'Zaino Vento');
  assert.equal(memoria.has('attesa:1'), false);
});

test('anteprima col file, errori segnati e contati, spostamento solo dopo ✅, poi si annulla', async () => {
  azzera();
  const e = await notizia(ANTEPRIMA, true);
  assert.ok(e.chiamate.some((c) => c.metodo === 'sendDocument'));
  assert.deepEqual([e.lanci.length, bottoni(ultimo(e))[0].callback_data], [0, 'so:ok:abc123']);
  await premi('so:err:abc123');
  assert.match(testoDi(ultimo(await scrivi('3, 99'))), /99 non c'è/);
  const segnati = ultimo(await scrivi('3 e 5'));
  assert.match(testoDi(segnati), /4 giusti, 1 sbagliati, 1 incerti/);
  assert.deepEqual((await premi('so:ok:abc123')).lanci, [{ dove: 'riordino.yml', inputs: { ref: 'main', inputs: { modo: 'sposta', lotto: 'abc123', sbagliati: '3,5' } } }]);
  const fatto = ultimo(await notizia({ ...ANTEPRIMA, tipo: 'spostato', giusti: 4, sbagliati: 1, spostati: 4, fermi: 1, persi: 0, catalogo: 2 }));
  assert.match(testoDi(fatto), /4 file spostati/); assert.ok(dati(fatto).includes('so:ann:abc123'));
  assert.ok(dati(ultimo(await premi('so'))).includes('so:ann:abc123'));
  assert.deepEqual((await premi('so:ann:abc123')).lanci, [{ dove: 'riordino.yml', inputs: { ref: 'main', inputs: { modo: 'rimetti', lotto: 'abc123' } } }]);
  await notizia({ tipo: 'rimesso', lotto: 'abc123', rimessi: 4, fermi: 0 });
  assert.ok(!dati(ultimo(await premi('so'))).includes('so:ann:abc123'));
});

test('ogni notizia ha un messaggio con tasti vivi; dati rotti = 400', async () => {
  azzera(); await notizia(ANTEPRIMA);
  for (const n of [{ tipo: 'vuoto', inUso: 1, recenti: 2 }, { tipo: 'pc', lotto: 'abc123', mancano: 12 }, { tipo: 'pausa', lotto: 'abc123', perche: 'limite', guardati: 3, totale: 9 }, { tipo: 'saltato', lotto: 'abc123' },
    { tipo: 'errore', modo: 'sposta', lotto: 'abc123', testo: 'Drive <non> risponde' }, { tipo: 'rimesso', lotto: 'abc123', rimessi: 1, fermi: 1 }]) {
    const m = ultimo(await notizia(n)); assert.ok(bottoni(m).length, n.tipo); assert.doesNotMatch(testoDi(m), /undefined|NaN|<non>/, n.tipo);
  }
  await assert.rejects(() => notizia({ tipo: 'anteprima' }));
  assert.match(testoDi(ultimo(await premi('so:ok:sparito'))), /Ordina girato/);
});

test('in background: spento → prova → errori segnati → acceso → fuori posto; il passaggio muto non scrive in chat', async () => {
  azzera();
  assert.ok(dati(ultimo(await premi('so'))).includes('so:fondo'));
  assert.deepEqual(dati(ultimo(await premi('so:fondo'))).slice(0, 1), ['so:fpro']); // prima la prova, poi tutto
  const lancio = (e: { lanci: { inputs: unknown }[] }) => (e.lanci[0].inputs as { inputs: Record<string, string> }).inputs;
  assert.deepEqual(lancio(await premi('so:fpro')), { modo: 'fondo-prova' });
  assert.match(testoDi(ultimo(await notizia({ tipo: 'fondo', fase: 'prova', totale: 40, fatti: 0, muto: false }))), /sorter-fondo\.mjs --avvio/);
  const fine = await notizia({ tipo: 'fondo', fase: 'provato', totale: 40, fatti: 40, letti: 38, fuori: 1, archivio: 9000, gb: 1900, secondi: 30, muto: false }, true);
  assert.ok(fine.chiamate.some((c) => c.metodo === 'sendDocument')); assert.match(testoDi(ultimo(fine)), /9\.000 \(1\.900 GB\): circa 75 ore, cioè 3 giorni/);
  await premi('so:ferr'); assert.match(testoDi(ultimo(await scrivi('39'))), /da 1 a 38/);
  assert.match(testoDi(ultimo(await scrivi('2, 5'))), /36 su 38<\/b> \(95%\)/);
  assert.deepEqual(lancio(await premi('so:fsi')), { modo: 'fondo-si', sbagliati: '2,5' });
  const acceso = { tipo: 'fondo', fase: 'acceso', totale: 9000, fatti: 1200, nonLetti: 3, fuori: 2, secondi: 30, ultimo: '2026-12-29T10:00:00Z' };
  assert.equal(messaggi(await notizia({ ...acceso, muto: true })).length, 0);
  const s = ultimo(await premi('so:fondo')); assert.match(testoDi(s), /1\.200 file guardati su 9\.000/); assert.doesNotMatch(testoDi(s), /undefined|NaN/);
  assert.deepEqual(lancio(await premi('so:ffuo')), { modo: 'anteprima', fuori: 'si' });
  assert.deepEqual(lancio(await premi('so:fagg')), { modo: 'fondo', rispondi: 'si' }); assert.deepEqual(lancio(await premi('so:fno')), { modo: 'fondo-no' });
  for (const n of [{ fase: 'acceso', totale: 5, fatti: 5 }, { fase: 'acceso', totale: 5, fatti: 0 }, { fase: 'spento' }]) { const m = ultimo(await notizia({ tipo: 'fondo', ...n })); assert.ok(bottoni(m).length); assert.doesNotMatch(testoDi(m), /undefined|NaN/); }
});
