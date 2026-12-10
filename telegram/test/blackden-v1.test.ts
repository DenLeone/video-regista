// blackden-v1 nel bot Regista (10/12): serie e carosello nel brief, finestra Reel in ora di Roma.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { register } from 'node:module';
import { avvisoFinestraReel, FUSO, oraRoma } from '../src/orari';

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  if (s === 'cloudflare:workers') return { url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true };
  return next(s, c);
}`));
const { componiBrief, SERIE_REEL } = await import('../src/index');

test('orari: sempre Europe/Rome, ora legale compresa', () => {
  assert.equal(FUSO, 'Europe/Rome');
  assert.deepEqual(oraRoma(new Date('2026-12-10T17:30:00Z')), { ora: 18, minuti: 30 }); // inverno: UTC+1
  assert.deepEqual(oraRoma(new Date('2026-07-10T16:30:00Z')), { ora: 18, minuti: 30 }); // estate: UTC+2
});

test('finestra Reel 18:00–19:00 a Roma', () => {
  assert.match(avvisoFinestraReel(new Date('2026-12-10T17:30:00Z')), /Sei nella finestra/);
  assert.match(avvisoFinestraReel(new Date('2026-12-10T18:30:00Z')), /Finestra consigliata.*18:00–19:00/); // 19:30 Roma
  assert.match(avvisoFinestraReel(new Date('2026-12-10T17:30:00Z')), /ora di Roma/);
});

test('brief: serie e carosello domani', () => {
  assert.deepEqual([...SERIE_REEL], ['GOD MODE', 'FERMATELO', 'VALE I SOLDI?']);
  const b = componiBrief({ serie: 'VALE I SOLDI?', carosello: true, sponsor: 'eSUN' }, 'blackden-v1');
  assert.match(b, /^Stile: blackden-v1\. Serie: VALE I SOLDI\?\. Carosello: sì\. Sponsor: eSUN$/);
  assert.equal(componiBrief({}, 'blackden-v1'), 'Stile: blackden-v1');
});
