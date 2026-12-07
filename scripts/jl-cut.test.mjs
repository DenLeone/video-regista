// ✂️ J-cut e L-cut (scripts/jl-cut.mjs): l'audio si sposta di 0,3–0,5 s solo dentro i silenzi, mai su una parola
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JL, maniglie, pianoJL, silenzi, taglioJL } from './jl-cut.mjs';

const W = (s, e) => ({ w: 'x', s, e });
// sorgente: parole a 1,0–2,0 · 3,5–4,2 · 6,0–7,0 · 7,1–8,0 (pause lunghe 2,0–3,5 e 4,2–6,0; breve 7,0–7,1)
const S = { parole: [W(1, 2), W(3.5, 4.2), W(6, 7), W(7.1, 8)], durata: 20 };

test('silenzi: spazio libero prima e dopo un istante; dentro una parola nessuno', () => {
  assert.deepEqual(silenzi(S.parole, 2.5), { prima: 0.5, dopo: 1 });
  assert.deepEqual(silenzi(S.parole, 1.5), { prima: 0, dopo: 0 });
  assert.deepEqual(silenzi(S.parole, 30), { prima: 22, dopo: Infinity });
});

test('J-cut: coda della clip prima e pre-roll della dopo in silenzio → l\'audio della dopo entra 0,3–0,5 s prima, a fotogramma', () => {
  // a finisce a 2,7 (0,7 s di silenzio dopo «2,0»), b entra a 6,0 da una pausa di 1,8 s → J di 0,5 (il massimo)
  const t = taglioJL({ start: 0.8, end: 2.7 }, S, { start: 5.95, end: 8.2 }, S);
  assert.deepEqual(t, { tipo: 'J', d: 0.5 });
  // coda corta (0,45 s): J di 0,366 (0,45 − 0,08 di aria, giù al fotogramma)
  const corta = taglioJL({ start: 0.8, end: 2.45 }, S, { start: 5.95, end: 8.2 }, S);
  assert.equal(corta.tipo, 'J');
  assert.ok(corta.d >= JL.min && corta.d <= 0.37 && Math.abs(corta.d * 30 - Math.round(corta.d * 30)) < 0.05, JSON.stringify(corta));
});

test('L-cut: niente spazio per il J (la clip prima finisce sulla parola) ma silenzio dopo → l\'audio della prima prosegue', () => {
  // a finisce a 2,0 esatto (fine parola): coda 0 → niente J; dopo 2,0 ci sono 1,5 s di pausa; b inizia a 3,0 con 0,5 s di testa muta
  const t = taglioJL({ start: 0.8, end: 2.0 }, S, { start: 3.0, end: 4.5 }, S);
  assert.equal(t.tipo, 'L');
  assert.ok(t.d >= 0.4 && t.d <= JL.max, JSON.stringify(t));
});

test('nessun J/L quando collide col parlato: parole a cavallo, pause troppo corte, B-roll, voce a parte, rallentatore', () => {
  // b entra a 7,05, nella pausa di 0,1 s tra due parole; a finisce su una parola
  assert.equal(taglioJL({ start: 0.8, end: 2.0 }, S, { start: 7.05, end: 8.5 }, S), null);
  // a finisce a metà parola
  assert.equal(taglioJL({ start: 0, end: 1.5 }, S, { start: 5.9, end: 8 }, S), null);
  const ok = [{ start: 0.8, end: 2.7 }, { start: 5.95, end: 8.2 }];
  for (const extra of [{ broll: true }, { audio: { file: 'v.wav', start: 0 } }, { muto: true }, { lento: 2 }]) {
    assert.equal(taglioJL(ok[0], S, { ...ok[1], ...extra }, S), null, JSON.stringify(extra));
  }
  assert.equal(taglioJL(ok[0], { parole: [] }, ok[1], S), null, 'sorgente senza parole');
  // clip troppo corta: deve tenere almeno 0,3 s del suo audio
  assert.equal(taglioJL({ start: 2.1, end: 2.55 }, S, ok[1], S), null);
  // J impossibile se la clip dopo parte a inizio file (niente sorgente prima del punto d'ingresso)
  const presto = { parole: [W(0.4, 1)] };
  assert.equal(taglioJL(ok[0], S, { start: 0.1, end: 1.2 }, presto)?.tipo === 'J', false);
  // L impossibile oltre la fine della sorgente
  assert.equal(taglioJL({ start: 0.5, end: 2.0 }, { parole: [W(0.5, 2)], durata: 2.1 }, { start: 3.0, end: 4.5 }, S), null);
});

test('piano J/L: offset per clip (− = prima, + = dopo), le parole restano al loro posto; maniglie del pezzo', () => {
  const clips = [{ start: 0.8, end: 2.7 }, { start: 5.95, end: 6.9 }, { start: 9, end: 10, broll: true }, { start: 0.8, end: 2.0 }, { start: 3.0, end: 4.5 }];
  const jl = pianoJL(clips, () => S);
  assert.deepEqual(jl[0], { inizio: 0, fine: -0.5 });
  assert.deepEqual(jl[1], { inizio: -0.5, fine: 0 });
  assert.equal(jl[2], null, 'il B-roll non si tocca');
  assert.equal(jl[3].fine > 0 && jl[4].inizio > 0 && jl[3].fine === jl[4].inizio, true, 'L: la prima finisce dopo, la seconda parte dopo');
  // J: il pezzo dopo si taglia con 0,5 s + 2 fotogrammi davanti; L: il pezzo prima con d + 2 fotogrammi dietro
  assert.deepEqual(maniglie(jl[1]), { testa: +(0.5 + 2 / 30).toFixed(3), coda: 0 });
  assert.deepEqual(maniglie(jl[0]), { testa: 0, coda: 0 });
  assert.equal(maniglie(jl[3]).coda, +(jl[3].fine + 2 / 30).toFixed(3));
  assert.deepEqual(maniglie(null), { testa: 0, coda: 0 });
  // durata del video invariata: l'audio si sposta, le immagini no
  const len = (c) => c.end - c.start;
  assert.equal(clips.reduce((t, c) => t + len(c), 0).toFixed(3), (0.8 + 2.7 - 0.8 - 0.8 + 0.95 + 1 + 1.2 + 1.5 + 0.8 - 0.8).toFixed(3));
  assert.equal(JL.crossfade >= 3 && JL.crossfade <= 5, true, 'micro-crossfade di 3–5 fotogrammi');
});
