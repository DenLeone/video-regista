// 01/12: i quattro mattoni di «Claude Studio» (prima e dopo, guide, commenti, cursore).
import test from 'node:test';
import assert from 'node:assert/strict';
import { schedeEditorDa } from './scheda-editor.mjs';
import { leggiStile, promptSuMisura } from './stile-su-misura.mjs';

test('studio: i campi della scheda accendono i mattoni e il prompt li chiede', () => {
  const s = leggiStile('Nome X\nPrima e dopo affiancati: sì\nGuide tipografiche: sì\nCommenti a schermo: sì\nCursore: sì\n');
  assert.deepEqual([s.grafica.primaDopo, s.grafica.guide, s.grafica.commenti, s.grafica.cursore], [true, true, true, true]);
  const p = promptSuMisura(s.grafica, s.testoAI);
  for (const campo of ['prima_dopo', 'guide', 'commenti', 'cursore']) assert.match(p, new RegExp(`"${campo}"`));
});

test('studio: spenti di base, e il prompt non li chiede', () => {
  const s = leggiStile('Nome X\n');
  assert.ok(!s.grafica.primaDopo && !s.grafica.guide && !s.grafica.commenti && !s.grafica.cursore);
  assert.doesNotMatch(promptSuMisura(s.grafica, s.testoAI), /"prima_dopo"|"cursore"/);
});

test('studio: tempi con distanza e campi in più', () => {
  const inizio = (id) => ({ F1: 3, F2: 4, F3: 6 }[id] ?? null);
  const r = schedeEditorDa([{ frase: 'F1', x: 0.5 }, { frase: 'F2', x: 0.6 }, { frase: 'F3', x: 0.7 }],
    { inizio, totale: 20, dur: 1.6, max: 4, distanza: 1.8, campi: (s) => ({ x: s.x }) });
  assert.deepEqual(r, [{ at: 3, dur: 1.6, x: 0.5 }, { at: 6, dur: 1.6, x: 0.7 }]);
});
