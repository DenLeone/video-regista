// blackden-v1 per i Reel (10/12): serie dal brief, durata della serie, didascalia 200–350 con domanda chiusa e 5 hashtag,
// parola in oro nel titolo, prompt di regia senza il vecchio formato 16:9
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { opzioniDidascalia, pulisciDidascalie, sceltaDurata, sezioneSerie } from './regista.mjs';
import { parolaOro } from './regia.mjs';
import { serieDalBrief, validaCaptionReel } from '../editoriale/tema.ts';

test('serie dal brief e durata della serie (il brief vince)', () => {
  assert.equal(serieDalBrief('Serie: god mode'), 'GOD MODE');
  assert.equal(serieDalBrief('serie: Vale i soldi'), 'VALE I SOLDI?');
  assert.equal(serieDalBrief('Serie: boh'), null);
  assert.deepEqual(sceltaDurata('Serie: FERMATELO').durata, [80, 135]);
  assert.deepEqual(sceltaDurata('Serie: GOD MODE').durata, [30, 40]);
  assert.deepEqual(sceltaDurata('Serie: GOD MODE\nDurata: 50-60 secondi').durata, [50, 60]);
  assert.match(sezioneSerie('Serie: fermatelo'), /risposte_commenti/);
  assert.match(sezioneSerie(''), /scegli tu/);
});

test('didascalia Reel: 5 hashtag mirati, #adv per primo, niente asterischi, valida', () => {
  const opz = opzioniDidascalia('Serie: vale i soldi\nCarosello: sì\nsponsor Anker');
  assert.deepEqual(opz, { serie: 'VALE I SOLDI?', carosello: true, sponsorizzato: true });
  const d = pulisciDidascalie({ descrizione: '35 euro per delle cuffie ANC: le ho provate in metro e in treno per una settimana intera con le **Anker Q20i**. Le prove nel carosello di domani.\nLe compreresti o no?',
    hashtag: ['#viral', '#Cuffie', 'anker', '#recensione', '#fyp', '#ancitalia', '#tech', '#metro'] }, opz);
  assert.deepEqual(d.hashtag, ['#cuffie', '#anker', '#recensione', '#ancitalia', '#tech']);
  assert.ok(d.instagram.startsWith('#adv '));
  assert.ok(!d.instagram.includes('*'));
  assert.deepEqual(validaCaptionReel(d.instagram, opz), []);
});

test('didascalia Reel fuori regola: domanda aperta, troppo corta, parole vietate', () => {
  const e = validaCaptionReel('Un prodotto incredibile. Cosa ne pensate?\n\n#a #b #c #d #e');
  assert.ok(e.some((x) => /caratteri/.test(x)));
  assert.ok(e.some((x) => /domanda chiusa/.test(x)));
  assert.ok(e.some((x) => /incredibile/.test(x)));
});

test('parola in oro: una sola, e solo se è nel titolo', () => {
  assert.equal(parolaOro('ANC A 35€?', '35€'), '35€');
  assert.equal(parolaOro('ANC A 35€?', '35€ ANC'), '35€');
  assert.equal(parolaOro('ANC A 35€?', 'cuffie'), null);
  assert.equal(parolaOro('ANC A 35€?', ''), null);
});

test('prompt di regia: blackden-v1, 3 serie, mai 16:9', () => {
  const p = fs.readFileSync(new URL('./prompt-regista.md', import.meta.url), 'utf8');
  for (const s of ['GOD MODE', 'FERMATELO', 'VALE I SOLDI?', 'blackden-v1', '2,5', '1,18', 'audio spento'])
    assert.ok(p.includes(s), `manca «${s}»`);
  assert.ok(!/Card e Infografiche 16:9/i.test(p));
});

test('P6: reel di prova di base (Denis 10/12), Reel normale se scelto', async () => {
  const { provaIg } = await import('./pubblica.mjs');
  assert.equal(provaIg(undefined), '');
  assert.equal(provaIg(''), '');
  assert.equal(provaIg('qualcosa'), '');
  assert.equal(provaIg('MANUAL'), 'MANUAL');
  assert.equal(provaIg('SS_PERFORMANCE'), 'SS_PERFORMANCE');
  const bot = fs.readFileSync(new URL('../telegram/src/index.ts', import.meta.url), 'utf8');
  assert.match(bot, /const IMP_BASE: Imp = \{[^}]*prova: 'manuale'/);
  assert.doesNotMatch(bot, /i\.prova = 'no'/);
  // le 3 serie del bot sono quelle di tema.ts
  const { SERIE } = await import('../editoriale/tema.ts');
  const m = /SERIE_REEL = \[([^\]]+)\]/.exec(bot);
  assert.deepEqual(m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')), Object.keys(SERIE));
});
