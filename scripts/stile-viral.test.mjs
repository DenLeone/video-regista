import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leggiStile } from './stile-su-misura.mjs';

// itsblackden Viral (3/12): le parentesi in fondo a una riga si perdevano e «Colore su misura: sì» scaldava il girato
// (contro NO COLOR CORRECTION e la Style Guide 5.1). Stile scritto come quelli su Drive, contenuto di prova.
const VIRAL = `Nome: itsblackden Viral
Colore titoli: #FFFFFF (bianco pieno)
Colore accento: #F5B041   # ambra della Style Guide
Look: caldo naturale (più caldo del girato)
Soggetto in risalto: naturale -20%
Colore su misura: sì (box e titoli ambra)
Titolo prodotto: sì (marca e modello una volta)
# --- REGIA
Gancio: una scritta enorme a 0 s (le parole che dice Denis, mai sul viso)
Ritmo: tagli sul respiro (niente pause oltre 0,3 s)
Schede: vetro scuro (bordo ambra)`;

test('Viral: la parentesi in fondo alla riga di regia arriva intera all\'AI', () => {
  const { testoAI } = leggiStile(VIRAL, 'x');
  assert.match(testoAI, /Gancio: una scritta enorme a 0 s \(le parole che dice Denis, mai sul viso\)$/m);
  assert.match(testoAI, /Ritmo: tagli sul respiro \(niente pause oltre 0,3 s\)$/m);
  assert.match(testoAI, /Schede: vetro scuro \(bordo ambra\)$/m);
});

test('Viral: nei campi di grafica la parentesi è un chiarimento e il valore resta leggibile', () => {
  const { grafica: g } = leggiStile(VIRAL, 'x');
  assert.equal(g.nome, 'itsblackden Viral');
  assert.equal(g.coloreTitoli, '#FFFFFF');
  assert.equal(g.accento, '#F5B041');
  assert.equal(g.titoloProdotto, true);
});

test('Viral: «Colore su misura: sì» non tocca mai il colore del girato (resta solo per box, titoli e grafiche)', () => {
  const { grafica: g } = leggiStile(VIRAL, 'x');
  assert.equal(g.look, 'naturale', 'niente look caldo sul girato');
  assert.equal(g.risalto, false, 'niente sfondo scurito');
  assert.equal(g.risaltoLuce, undefined);
  assert.equal(g.vignetta, 0);
  // i colori su misura delle grafiche restano quelli scritti
  assert.equal(g.accento, '#F5B041');
  for (const look of ['caldo', 'teal e arancio', 'chiaro caldo', 'freddo']) {
    assert.equal(leggiStile(VIRAL.replace('caldo naturale', look), 'x').grafica.look, 'naturale', look);
  }
});
