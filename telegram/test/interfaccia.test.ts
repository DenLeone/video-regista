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

test('nuovo video: passi numerati, cartelle a pagine da 10, Indietro in ogni passo, riepilogo prima dell\'avvio', async () => {
  azzera();
  const uno1 = await uno(premi('nuovo'));
  assert.match(testoDi(uno1), /Passo 1 di 3/);
  assert.equal(dati(uno1).filter((d) => /^w:c:\d/.test(d)).length, 10);
  assert.deepEqual(dati(await uno(premi('w:p:1'))).filter((d) => /^w:c:\d/.test(d)), ['w:c:10', 'w:c:11'], 'il numero resta quello dell\'elenco intero');
  assert.match(testoDi(await uno(premi('w:c:11'))), /Passo 2 di 3 · Penna Grafite/);
  let m = await uno(premi('w:v:stile:blackden-v1'));
  assert.ok(dati(m).includes('w:indietro'));
  m = await uno(premi('w:v:serie:'));
  assert.deepEqual([righeDi(m)[0].length, righeDi(m)[0][0].callback_data, righeDi(m)[0][0].style], [1, 'w:avvia', 'primary']);
  assert.ok(dati(m).includes('w:indietro'));
  m = await uno(premi('w:opz'));
  assert.deepEqual(dati(m), ['w:mod:durata', 'w:mod:tono', 'w:mod:sponsor', 'w:mod:giudizio', 'w:mod:note', 'w:st', 'w:riepilogo', 'annulla']);
  assert.match(testoDi(await uno(premi('w:st'))), /senza tagli/);
  memoria.set('attesa:1', { tipo: 'nuovo', passo: 'formato', dati: { cartella: 'Penna Grafite', stile: 'KalOrizzontale' }, msg: 5 });
  assert.match(testoDi(await uno(premi('w:indietro'))), /Che serie/);
});

test('video finito: Pubblica in cima, il resto dietro «Altre azioni», e si torna indietro', async () => {
  azzera();
  const v = await uno(premi('vid:902'));
  assert.deepEqual(dati(v), ['pub:902', 'fix:902', 'stl:902', 'ok:902', 'piu:902']);
  assert.equal(bottoni(v)[0].style, 'primary');
  const piu = (await premi('piu:902')).chiamate.find((c: Chiamata) => c.metodo === 'editMessageReplyMarkup')!;
  assert.deepEqual(dati(piu), ['ren:902', 'redo:902', 'meno:902', 'menu']);
  assert.ok(bottoni(piu).some((b) => b.url?.includes('/runs/902')));
  assert.deepEqual(dati((await premi('meno:902')).chiamate.find((c: Chiamata) => c.metodo === 'editMessageReplyMarkup')!), dati(v));
});
