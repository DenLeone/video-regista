// 🎚️ curve di volume di musica e fondo (src/volumi.ts): alzata +6 dB nelle pause lunghe, giù 150 ms prima della voce, vuoto finale
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALZATA, alzate, quantoAlzata, volumeAmbiente, volumeMusica, VUOTO } from '../src/volumi.ts';

const m = { volume: 0.35, parlato: [[0, 3], [5, 8], [8.5, 12]] };
const vicino = (a, b) => Math.abs(a - b) < 1e-9;

test('alzate: solo le pause più lunghe di 1,2 s tra due tratti parlati', () => {
  assert.deepEqual(alzate(m.parlato), [[3, 5]]);
  assert.deepEqual(alzate([[0, 2], [3, 4]]), [], '1 s di pausa: niente');
  assert.equal(ALZATA.min, 1.2);
});

test('musica: +6 dB nel mezzo della pausa, già giù 150 ms prima della voce, al 40% sotto la voce', () => {
  assert.ok(vicino(volumeMusica(1.5, m, 20), 0.35 * 0.4), 'sotto la voce');
  assert.ok(vicino(volumeMusica(4, m, 20), 0.7), 'alzata piena: ×2 = +6 dB');
  assert.equal(quantoAlzata(5 - ALZATA.anticipo, [[3, 5]]), 0, 'finita 150 ms prima della voce');
  assert.ok(quantoAlzata(4.7, [[3, 5]]) < 1 && quantoAlzata(4.7, [[3, 5]]) > 0, 'scende prima');
  assert.ok(vicino(volumeMusica(8.25, m, 20), 0.35 * 0.4) || volumeMusica(8.25, m, 20) < 0.35, 'pausa corta: nessuna alzata');
  assert.ok(volumeMusica(4, { volume: 0.8, parlato: m.parlato }, 20) <= 1, 'mai oltre 1');
});

test('musica: taglio secco 1,5 s prima della fine, o 0,40 s prima della frase finale (vuoto)', () => {
  assert.equal(volumeMusica(18.6, m, 20), 0);
  assert.ok(volumeMusica(18.4, m, 20) > 0);
  assert.equal(volumeMusica(8.5 - VUOTO, m, 20, 8.5), 0);
  assert.equal(volumeMusica(15, m, 20, 8.5), 0, 'dopo il vuoto la musica non torna');
  assert.ok(volumeMusica(8.5 - VUOTO - 0.05, m, 20, 8.5) > 0);
});

test('fondo della stanza: metà sotto la voce, zero solo nei 0,40 s del vuoto, poi torna con la frase', () => {
  const parlato = [[0, 3], [8.5, 12]];
  assert.equal(volumeAmbiente(1, parlato), 0.5);
  assert.equal(volumeAmbiente(6, parlato), 1);
  assert.equal(volumeAmbiente(8.3, parlato, 8.5), 0);
  assert.equal(volumeAmbiente(9, parlato, 8.5), 0.5);
});

test('tagli sul tempo: lo stacco verso il B-roll cade sulla battuta dentro 0,4 s, se no resta 0,2 s', async () => {
  const { tagliABattuta } = await import('./beat.mjs');
  const clips = () => [{ start: 0, end: 3 }, { start: 0.4, end: 2.4, anticipo: 0.4, broll: true }, { start: 0, end: 2 }, { start: 0.4, end: 2.4, anticipo: 0.4, broll: true }];
  const a = clips();
  // B-roll a 3 s e a 7 s; battute a 2,7 (dentro la finestra) e a 6,0 (fuori)
  assert.equal(tagliABattuta(a, [2.7, 6.0]), 1);
  assert.equal(a[1].anticipo, 0.3, 'stacco a 2,7 s, sulla battuta');
  assert.equal(a[3].anticipo, 0.2, 'nessuna battuta vicina: anticipo di sempre');
  const b = clips();
  tagliABattuta(b, [3.0]);
  assert.equal(b[1].anticipo, undefined, 'battuta proprio sul taglio: stacco netto senza anticipo');
});
