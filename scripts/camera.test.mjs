import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MICRO_PUSH, microPush } from '../src/camera.ts';
import { vuoleCameraFissa } from './regista.mjs';

// 🎥 Camera viva (3/12): 100% → 103,2% lineare su ogni clip parlata dopo il gancio, da capo a ogni taglio
test('micro-push: lineare da 1 a 1,032 dentro la clip, si azzera al taglio, spento quando serve', () => {
  assert.equal(MICRO_PUSH, 1.032);
  assert.equal(microPush(100, 100, 60), 1);
  assert.ok(Math.abs(microPush(130, 100, 60) - 1.016) < 1e-9);
  assert.ok(Math.abs(microPush(160, 100, 60) - 1.032) < 1e-9);
  assert.equal(microPush(90, 100, 60), 1, 'prima della clip resta a 100%');
  assert.equal(microPush(130, 100, 60, false), 1, 'Kal, «camera fissa», persona ritagliata');
  assert.ok(microPush(159, 100, 60) * 1.08 < 1.15, 'col jump-cut a 108% resta sotto il 115% (Style Guide 2.6)');
});

test('«camera fissa» nel brief spegne il micro-push', () => {
  assert.ok(vuoleCameraFissa('Stile: Cinematico\nCamera fissa, niente movimenti'));
  assert.ok(vuoleCameraFissa('senza micro-push'));
  assert.ok(!vuoleCameraFissa('Stile: Kal'));
});
