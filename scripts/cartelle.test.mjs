import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assicuraCartellaDrive } from './cartelle.mjs';

// 📁 Drive accetta due cartelle con lo stesso nome: mkdir solo se nella madre non c'è già (3/12)
function finto(cartelle) {
  const fatti = [];
  const rclone = (cmd, dove) => {
    fatti.push([cmd, dove]);
    if (cmd === 'lsjson') { if (!(dove in cartelle)) throw new Error('directory not found'); return JSON.stringify(cartelle[dove].map((Name) => ({ Name, IsDir: true }))); }
    if (cmd === 'mkdir') return '';
    throw new Error(cmd);
  };
  return { rclone, fatti };
}

test('assicuraCartellaDrive: c\'era → niente mkdir; mancava → una mkdir; madre assente → mkdir', () => {
  let f = finto({ 'gdrive:01 · Da editare/X': ['_regista'] });
  assert.equal(assicuraCartellaDrive(f.rclone, 'gdrive:01 · Da editare/X/_regista'), 'c\'era');
  assert.ok(!f.fatti.some(([c]) => c === 'mkdir'));
  f = finto({ 'gdrive:01 · Da editare/X': ['altro'] });
  assert.equal(assicuraCartellaDrive(f.rclone, 'gdrive:01 · Da editare/X/_regista'), 'creata');
  assert.deepEqual(f.fatti.filter(([c]) => c === 'mkdir'), [['mkdir', 'gdrive:01 · Da editare/X/_regista']]);
  f = finto({});
  assert.equal(assicuraCartellaDrive(f.rclone, 'gdrive:00 · Preparazione/Nuova'), 'creata');
  // due chiamate di fila nello stesso giro: la seconda vede la prima
  const cartelle = { 'gdrive:12 · Risorse/Stili': [] };
  f = finto(cartelle);
  const r = (cmd, dove) => { const o = f.rclone(cmd, dove); if (cmd === 'mkdir') cartelle['gdrive:12 · Risorse/Stili'].push(dove.split('/').pop()); return o; };
  assicuraCartellaDrive(r, 'gdrive:12 · Risorse/Stili/Kal');
  assert.equal(assicuraCartellaDrive(r, 'gdrive:12 · Risorse/Stili/Kal'), 'c\'era');
  assert.equal(f.fatti.filter(([c]) => c === 'mkdir').length, 1);
});
