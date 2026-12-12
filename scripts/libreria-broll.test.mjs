import test from 'node:test';
import assert from 'node:assert/strict';
import { aggiornaUso, cartellaFormato, orientaStock, ordinaPerUso, perFormato, prefissoDi, promptLibreria, sceltaPerAI } from './libreria-broll.mjs';

const LIB = ['9-16/hook_a.mp4', '9-16/stacco_b.mp4', '16-9/hook_c.mp4', '16-9/stacco_d.mp4', '16-9/tech_e.mp4', '16-9/shop_f.mp4', 'Video B-roll/vecchio.mp4', 'Foto stock/foto.jpg'];

test('cartella e prefisso', () => {
  assert.equal(cartellaFormato('9-16/hook_a.mp4'), '9:16');
  assert.equal(cartellaFormato('16-9/x.mp4'), '16:9');
  assert.equal(cartellaFormato('Video B-roll/x.mp4'), null);
  assert.deepEqual(['hook_a.mp4', '16-9/STACCO_b.mp4', 'tech_x', 'shop_y', 'boh.mp4'].map(prefissoDi), ['hook', 'stacco', 'tech', 'shop', 'altri']);
});

test('formato: 9-16 solo per il 9:16; 16-9 per tutti; il vecchio solo per il 9:16', () => {
  assert.deepEqual(perFormato(LIB, '16:9').sort(), ['16-9/hook_c.mp4', '16-9/shop_f.mp4', '16-9/stacco_d.mp4', '16-9/tech_e.mp4']);
  assert.deepEqual(perFormato(LIB, '4:3').sort(), perFormato(LIB, '16:9').sort());
  assert.equal(perFormato(LIB, '9:16').length, LIB.length);
  assert.ok(!perFormato(LIB, '4:3').some((p) => p.startsWith('9-16/')));
});

test('rotazione: i meno usati prima, poi i più vecchi; il seme cambia l\'ordine a parità', () => {
  const reg = { '16-9/hook_c.mp4': { n: 3, ultimo: '2026-12-01' }, '16-9/stacco_d.mp4': { n: 1, ultimo: '2026-12-10' }, '16-9/tech_e.mp4': { n: 1, ultimo: '2026-12-02' } };
  const o = ordinaPerUso(['16-9/hook_c.mp4', '16-9/stacco_d.mp4', '16-9/tech_e.mp4', '16-9/shop_f.mp4'], reg, 'x');
  assert.deepEqual(o, ['16-9/shop_f.mp4', '16-9/tech_e.mp4', '16-9/stacco_d.mp4', '16-9/hook_c.mp4']);
  const molti = Array.from({ length: 12 }, (_, i) => `16-9/hook_${i}.mp4`);
  assert.deepEqual(ordinaPerUso(molti, {}, 'video1'), ordinaPerUso(molti, {}, 'video1'));
  assert.notDeepEqual(ordinaPerUso(molti, {}, 'video1'), ordinaPerUso(molti, {}, 'video2'));
});

test('sceltaPerAI: shop_ solo con lo Shop, limiti per gruppo, niente foto nelle cartelle nuove', () => {
  const s = sceltaPerAI([...LIB, '16-9/foto.jpg'], {}, { formato: '16:9' });
  assert.ok(!s.shop && !s.altri);
  assert.ok(!Object.values(s).flat().includes('16-9/foto.jpg'));
  assert.ok(sceltaPerAI(LIB, {}, { formato: '16:9', conShop: true }).shop);
  const tanti = Array.from({ length: 20 }, (_, i) => `9-16/hook_${i}.mp4`);
  assert.equal(sceltaPerAI(tanti, {}, { formato: '9:16' }).hook.length, 8);
  // 9:16 vede anche le clip 16-9 e il vecchio; il vecchio con foto resta (come prima)
  const v = sceltaPerAI(LIB, {}, { formato: '9:16' });
  assert.ok(v.altri.includes('Foto stock/foto.jpg'));
});

test('promptLibreria: nomi senza estensione, vuoto se non c\'è niente', () => {
  assert.equal(promptLibreria({}), '');
  const t = promptLibreria(sceltaPerAI(LIB, {}, { formato: '16:9' }));
  assert.match(t, /hook_c/);
  assert.doesNotMatch(t, /\.mp4/);
  assert.doesNotMatch(t, /shop_f/);
});

test('orientaStock: 9:16 ritaglia l\'orizzontale; 16:9 e 4:3 solo orizzontali a schermo pieno', () => {
  assert.deepEqual(orientaStock('9:16', 1920, 1080), { orient: 'v', ritaglia916: true });
  assert.deepEqual(orientaStock('9:16', 1080, 1920), { orient: 'v', ritaglia916: false });
  for (const f of ['16:9', '4:3']) {
    assert.deepEqual(orientaStock(f, 1920, 1080), { orient: 'h', ritaglia916: false });
    assert.equal(orientaStock(f, 1080, 1920), null);
  }
  assert.equal(orientaStock('9:16', 0, 0), null);
});

test('aggiornaUso: +1 una volta per file, data di oggi, il resto resta', () => {
  const r = aggiornaUso({ 'a': { n: 2, ultimo: '2026-01-01' }, 'b': { n: 1, ultimo: '2026-01-02' } }, ['a', 'a', 'c'], '2026-12-12');
  assert.deepEqual(r, { a: { n: 3, ultimo: '2026-12-12' }, b: { n: 1, ultimo: '2026-01-02' }, c: { n: 1, ultimo: '2026-12-12' } });
});
