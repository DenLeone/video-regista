// Pezzi comuni delle schermate (src/ui.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aCoppie, errore, fondo, pagina, tasto, titolo, vuoto } from '../src/ui';

test('tasti: stile solo se chiesto, mai oltre 64 byte, due per riga, in fondo Indietro e Menu', () => {
  assert.deepEqual(tasto('Vai', 'x'), { text: 'Vai', callback_data: 'x' });
  assert.equal(tasto('Vai', 'x', 'primary').style, 'primary');
  assert.ok(new TextEncoder().encode(tasto('Vai', `w:c:${'è'.repeat(60)}`).callback_data).length <= 64);
  assert.deepEqual(aCoppie([1, 2, 3].map((n) => tasto(String(n), 'x'))).map((r) => r.length), [2, 1]);
  assert.deepEqual(fondo('imp').map((b) => b.callback_data), ['imp', 'menu']);
  assert.deepEqual(fondo().map((b) => b.callback_data), ['menu']);
});

test('pagine: 8 voci, posizione chiara, niente tasti fuori dai bordi', () => {
  const venti = Array.from({ length: 20 }, (_, i) => i);
  assert.deepEqual(pagina(venti, 0, 'p:').tasti.map((b) => b.callback_data), ['p:1']);
  const due = pagina(venti, 1, 'p:');
  assert.deepEqual([due.voci[0], due.inizio, due.dove, due.tasti.map((b) => b.callback_data)], [8, 8, 'pagina 2 di 3', ['p:0', 'p:2']]);
  assert.deepEqual(pagina(venti, 99, 'p:').voci, [16, 17, 18, 19]);
  assert.deepEqual(pagina([], undefined, 'p:'), { voci: [], inizio: 0, dove: '', tasti: [] });
});

test('errori: prima cosa fare, il gergo solo in fondo e protetto; una frase già chiara resta com\'è', () => {
  const e = errore('Il montaggio non è partito', 'GitHub 422: {"message":"Unexpected <inputs>"}');
  assert.match(e, /^⚠️ <b>Il montaggio non è partito<\/b>\nLa richiesta è stata rifiutata/);
  assert.match(e, /<blockquote expandable>Dettaglio tecnico: <code>GitHub 422.*&lt;inputs&gt;/);
  assert.match(errore('Non parte', 'GitHub 503: x'), /riprova tra qualche minuto/);
  assert.equal(errore('Non parte', 'Scegli almeno una piattaforma'), '⚠️ <b>Non parte</b>\nScegli almeno una piattaforma');
  assert.equal(titolo('📊', 'Stato', 'fermo'), '📊 <b>Stato</b>\nfermo');
  assert.match(vuoto('📼', 'Ultimi video', 'Montane uno.'), /Ancora niente[\s\S]*Montane uno\./);
});
