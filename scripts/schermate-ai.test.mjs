import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leggiSchermateAI, PROMPT_SCHERMATE, unisciSchermate } from './schermate-ai.mjs';

const materiale = 'F001 [0-4s] Nel 1920 il prezzo era basso.\nF002 [4-9s] Oggi costa molto di più.\nF003 [9-14s] Capisci cos\'è la Nakba.';

test('schermate dell\'AI: tipi e frasi valide, cifre solo se dette, minimo di voci', () => {
  const risposta = 'Ecco:\n```json\n' + JSON.stringify([
    { frase: 'F001', ritardo: 0.5, dur: 3, tipo: 'numeri', voci: ['1920', 'prezzo basso'] },
    { frase: 'F002', ritardo: 0, dur: 3, tipo: 'numeri', voci: ['9999', 'oggi'] },        // cifra inventata
    { frase: 'F009', ritardo: 0, dur: 3, tipo: 'parola', testo: 'COSTA *MOLTO*' },          // frase inesistente
    { frase: 'F003', ritardo: 1, dur: 9, tipo: 'titolo', titolo: 'esodo palestinese del 1948', testo: 'LA *NAKBA*' }, // la didascalia del titolo può avere date
    { frase: 'F002', ritardo: 0, dur: 3, tipo: 'barre', voci: ['a', 'b'] },                 // tipo sconosciuto
    { frase: 'F002', ritardo: 0, dur: 3, tipo: 'lista', voci: ['una sola'] },              // troppe poche voci
  ]) + '\n```';
  const s = leggiSchermateAI(risposta, materiale);
  assert.deepEqual(s.map((x) => x.tipo), ['numeri', 'titolo']);
  assert.equal(s[1].dur, 4, 'durata limitata a 4 s');
  assert.deepEqual(leggiSchermateAI('niente json', materiale), []);
});

test('si uniscono a quelle della regia senza doppioni sulla stessa frase', () => {
  const m = unisciSchermate([{ frase: 'F001', tipo: 'titolo', testo: 'X' }], [{ frase: 'F001', tipo: 'numeri', voci: ['1', '2'] }, { frase: 'F002', tipo: 'parola', testo: 'Y' }]);
  assert.deepEqual(m.map((x) => `${x.frase}:${x.tipo}`), ['F001:titolo', 'F002:parola']);
});

test('il prompt porta le regole (solo cose dette, niente giudizi) e il materiale', () => {
  const p = PROMPT_SCHERMATE(materiale, [{ tipo: 'titolo', frase: 'F001' }]);
  assert.match(p, /MAI numeri, date o nomi che Denis non ha detto/);
  assert.match(p, /F002 \[4-9s\]/);
  assert.match(p, /titolo@F001/);
});

test('il prompt vieta le etichette di giudizio nella riga piccola', () => {
  assert.match(PROMPT_SCHERMATE(materiale), /NEUTRA: mai etichette di giudizio/);
});
