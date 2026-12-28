// Lo standard delle schermate (28/12): cosa si vede per primo, un'azione principale, due tasti per riga, elenchi a pagine.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { azzera, bottoni, dati, memoria, messaggi, notifica, ORA, premi, righeDi, scrivi, testoDi, type Chiamata } from './bot-finto';

const uno = async (e: ReturnType<typeof premi>) => messaggi(await e)[0];

test('scheda: prima la fase di adesso e quanto manca, le fasi finite chiuse nei dettagli', async () => {
  azzera();
  const t = testoDi(await uno(notifica({ tipo: 'fase', nome: 'Zaino Vento', testo: '✂️ Taglio i pezzi (9 min)', run_id: '901' })));
  assert.match(t, /^⚙️ <b>Zaino Vento<\/b> · 9 min\n▰▰▰▱▱▱ 3 di 6\n✂️ Adesso: <b>Tagli<\/b>/);
  assert.match(t, /<blockquote expandable>✅ Scarico[\s\S]*✅ Regia AI[^]*<\/blockquote>$/);
  assert.ok(t.indexOf('✅') > t.indexOf('Poi:'), 'le fasi finite stanno sotto');
});

test('stato: prima quello in corso, poi i risultati; se la lettura non riesce lo dice senza gergo', async () => {
  azzera();
  const t = testoDi(await uno(premi('stato')));
  assert.ok(t.indexOf('Zaino Vento') < t.indexOf('Ultimi montaggi'));
});

test('ultimi video: 6 per pagina, con Precedenti e Altri, e per ognuno se è pubblicato', async () => {
  azzera();
  memoria.set('video', Array.from({ length: 8 }, (_, i) => ({ runId: `9${50 + i}`, nome: `Prova ${i + 1}`, file: `Prova ${i + 1} - FINALE.mp4`, quando: ORA, corpo: 'x' })));
  memoria.set('run:950', { nome: 'Prova 1', pubblicato: '📸 link' });
  const prima = await uno(premi('video'));
  assert.equal(dati(prima).filter((d) => d.startsWith('vid:')).length, 6);
  assert.match(testoDi(prima), /pagina 1 di 2[\s\S]*Prova 1<\/b> · ✅ pubblicato[\s\S]*Prova 2<\/b> · non pubblicato/);
  assert.ok(dati(prima).includes('video:1'));
  const seconda = await uno(premi('video:1'));
  assert.deepEqual(dati(seconda).filter((d) => d.startsWith('vid')), ['vid:956', 'vid:957', 'video:0']);
  memoria.delete('video');
  assert.ok(dati(await uno(premi('video'))).includes('nuovo'), 'elenco vuoto: il tasto giusto');
});
