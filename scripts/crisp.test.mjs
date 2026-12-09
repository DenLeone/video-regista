import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocchiLato, dueRighe, latiBlocchi, postoCrisp, tempiParole } from '../src/crisp.ts';

test('crisp: «dietro» senza ritaglio della persona va davanti (mai sopra la faccia)', () => {
  assert.equal(postoCrisp('dietro', false), 'davanti');
  assert.equal(postoCrisp('dietro', true), 'dietro');
  assert.equal(postoCrisp('lato', false), 'lato');
  assert.equal(postoCrisp(undefined, true), 'davanti');
});

test('crisp: le parole entrano sull\'accento di Denis, se no una ogni 0,18 s', () => {
  const parole = [{ at: 10.0, w: 'Sono' }, { at: 10.3, w: 'dieci' }, { at: 10.9, w: 'founder,' }];
  assert.deepEqual(tempiParole('dieci founder', 10.2, 2, parole).map((x) => +x.toFixed(2)), [0, 0.7]);
  assert.deepEqual(tempiParole('S-TIER ADESSO', 5, 2, []).map((x) => +x.toFixed(2)), [0, 0.18]);
  // mai dopo metà scritta
  assert.ok(tempiParole('A B', 0, 0.2, [{ at: 0.19, w: 'b' }])[1] <= 0.1);
});

test('crisp: la frase dietro la testa si divide in due righe pari', () => {
  assert.deepEqual(dueRighe('AND THE LAST TWO'), ['AND THE', 'LAST TWO']);
  assert.deepEqual(dueRighe('FOUNDER'), ['FOUNDER']);
});

test('regia: posto e sfoca delle scritte crisp arrivano al piano (valori sconosciuti tolti)', async () => {
  const { risolviRegia } = await import('./regia.mjs');
  const parole = 'Sono dieci founder e gli ultimi due hanno portato tanto'.split(' ').map((w, i) => ({ w, s: i * 0.4, e: i * 0.4 + 0.3 }));
  const analisi = { fps: 30, sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 10, orient: 'h', parole }],
    frasi: [{ id: 'F001', principale: 'A', inizio: 0, fine: 4.2, testo: parole.map((p) => p.w).join(' ') }] };
  const { piano } = risolviRegia({ sequenza: [{ frase: 'F001', camera: 'A' }], keywords: [
    { frase: 'F001', word: 'dieci founder', posto: 'dietro', sfoca: true },
    { frase: 'F001', word: 'ultimi due', posto: 'sopra' },
  ] }, analisi);
  const [a, b] = piano.keywords;
  assert.equal(a.posto, 'dietro');
  assert.equal(a.sfoca, true);
  assert.equal(b.posto, undefined);
  assert.equal(b.sfoca, undefined);
});

test('blocchi: ogni parola detta, max 4 righe da 1–2 parole, in ordine, un blocco alla volta', async () => {
  const { blocchiLato } = await import('../src/crisp.ts');
  const testo = 'Tra tutti gli eroi che ci sono mai stati, quello che invidio di più è sempre stato Tony Stark, Iron Man, ma non per la tuta.';
  const parole = testo.split(' ').map((w, i) => ({ w, at: i * 0.25, dur: 0.2 }));
  const b = blocchiLato(parole, []);
  const tutte = b.flatMap((x) => x.righe.flat());
  assert.equal(tutte.length, parole.length);
  assert.ok(!tutte.some((p) => /[,.]$/.test(p.w)));
  for (const x of b) {
    assert.ok(x.righe.length >= 1 && x.righe.length <= 4);
    for (const r of x.righe) assert.ok(r.length >= 1 && r.length <= 2);
  }
  for (let i = 1; i < b.length; i++) assert.ok(b[i].at >= b[i - 1].fine - 1e-9, 'un blocco alla volta');
  const tempi = tutte.map((p) => p.at);
  assert.deepEqual(tempi, [...tempi].sort((a, c) => a - c));
});

test('blocchi: muti sotto una parola grande, ripartono dopo; una pausa svuota il blocco', async () => {
  const { blocchiLato } = await import('../src/crisp.ts');
  const parole = [{ w: 'ho', at: 0 }, { w: 'fatto', at: 0.3 }, { w: 'Aiden', at: 1.0 }, { w: 'che', at: 1.4 }, { w: 'è', at: 3.2 }, { w: 'folle', at: 3.4 }];
  const b = blocchiLato(parole, [{ at: 1.0, dur: 1.5 }]);
  for (const x of b) assert.ok(x.fine <= 1.0 + 1e-9 || x.at >= 2.5 - 1e-9, 'mai sotto la parola grande');
  assert.ok(b.some((x) => x.righe.flat().some((p) => p.w === 'folle')));
  assert.equal(blocchiLato([{ w: 'a', at: 0 }, { w: 'b', at: 2 }]).length, 2);
});

test('blocchi: lato libero dalla testa, a caso quando ci stanno tutti e due, mai tre di fila uguali', () => {
  const bl = Array.from({ length: 12 }, (_, i) => ({ at: i * 2, fine: i * 2 + 1.5 }));
  const viso = (x) => bl.map((b) => [b.at + 0.5, x, 0.4, 0.35]);
  assert.ok(latiBlocchi(bl, viso(0.25)).every((l) => l.lato === 'destra'));
  assert.ok(latiBlocchi(bl, viso(0.75)).every((l) => l.lato === 'sinistra'));
  const c = latiBlocchi(bl).map((l) => l.lato);
  assert.ok(c.includes('destra') && c.includes('sinistra'));
  for (let i = 2; i < c.length; i++) assert.ok(!(c[i] === c[i - 1] && c[i] === c[i - 2]), c.join(' '));
  assert.deepEqual(latiBlocchi(bl), latiBlocchi(bl));
});
