// Formato di uscita 16:9 / 4:3 nel bot Regista (11/12): la domanda compare solo nei flussi orizzontali, il 9:16 resta identico.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { register } from 'node:module';
import { CODICI_FORMATO, flussoOrizzontale, formatoNelTesto, formatoPerWorkflow, misureTelegram } from '../src/formato-uscita';

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  if (s === 'cloudflare:workers') return { url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true };
  return next(s, c);
}`));
const { componiBrief, prossimo } = await import('../src/index');

type A = Parameters<typeof prossimo>[0];
const nuovo = (dati: A['dati'], passo: A['passo'] = 'serie'): A => ({ tipo: 'nuovo', passo, dati }) as A;

test('flusso 9:16 (nessun segnale orizzontale): dopo la serie va dritto al riepilogo, come prima', () => {
  assert.equal(prossimo(nuovo({ cartella: 'Stuzzicadenti', stile: 'blackden-v1' }), 'serie', 'GOD MODE'), 'riepilogo');
  assert.equal(prossimo(nuovo({ note: 'Formato: verticale' }), 'serie', ''), 'riepilogo');
  assert.equal(prossimo(nuovo({ formato: undefined }), 'serie', ''), 'riepilogo');
});

test('flusso orizzontale: stile Kal Orizzontale o note «Formato: 16:9» → prima del riepilogo chiede 16:9 o 4:3', () => {
  assert.equal(prossimo(nuovo({ stile: 'Kal Orizzontale' }), 'serie', ''), 'formato');
  assert.equal(prossimo(nuovo({ note: 'Formato: 16:9, clip orizzontale' }), 'serie', ''), 'formato');
  assert.equal(prossimo(nuovo({ note: 'Formato: orizzontale' }), 'serie', ''), 'formato');
  // già scelto: non lo richiede
  assert.equal(prossimo(nuovo({ stile: 'Kal Orizzontale', formato: '4:3' }), 'serie', ''), 'riepilogo');
  // dal passo formato si torna al riepilogo (anche in modifica)
  assert.equal(prossimo(nuovo({ stile: 'Kal Orizzontale' }, 'formato'), 'formato', '43'), 'riepilogo');
  assert.equal(prossimo({ ...nuovo({}, 'formato'), modifica: true } as A, 'formato', '169'), 'riepilogo');
});

test('segnali: solo quelli veri; le cartelle senza segnale non ricevono la domanda', () => {
  assert.equal(flussoOrizzontale({}), false);
  assert.equal(flussoOrizzontale({ stile: 'blackden-v1', note: 'parla del prodotto' }), false);
  assert.equal(flussoOrizzontale({ stile: 'Kal Orizzontale' }), true);
  assert.equal(flussoOrizzontale({ note: 'Formato: 4:3' }), true);
  assert.equal(flussoOrizzontale({ formato: '16:9' }), true);
  assert.equal(formatoNelTesto('Formato: 4x3'), '4:3');
  assert.equal(formatoNelTesto('Formato: 16:9'), '16:9');
  assert.equal(formatoNelTesto('niente'), '9:16');
});

test('tasti: codici senza i due punti (il callback_data li usa come separatore)', () => {
  assert.deepEqual(CODICI_FORMATO, { '169': '16:9', '43': '4:3', '916': '9:16' });
  for (const k of Object.keys(CODICI_FORMATO)) assert.ok(!k.includes(':'));
});

test('workflow: formato_uscita parte solo per 16:9 e 4:3; verticale e nessuna scelta = dispatch identico', () => {
  assert.equal(formatoPerWorkflow('4:3'), '4:3');
  assert.equal(formatoPerWorkflow('16:9'), '16:9');
  assert.equal(formatoPerWorkflow('9:16'), undefined);
  assert.equal(formatoPerWorkflow(undefined), undefined);
  assert.equal(formatoPerWorkflow(''), undefined);
});

test('brief: il formato non entra nel brief del bot (va nel parametro del workflow); il brief 9:16 non cambia', () => {
  assert.equal(componiBrief({ formato: '4:3' }, 'blackden-v1'), 'Stile: blackden-v1');
  assert.equal(componiBrief({ serie: 'GOD MODE' }, 'blackden-v1'), 'Stile: blackden-v1. Serie: GOD MODE');
});

test('Telegram: un 4:3 si dichiara 960×720 (non stirato), il 16:9 1280×720, il verticale 720×1280', () => {
  assert.deepEqual(misureTelegram({ orizzontale: true, quattroTerzi: true }), { width: 960, height: 720 });
  assert.deepEqual(misureTelegram({ orizzontale: true }), { width: 1280, height: 720 });
  assert.deepEqual(misureTelegram({}), { width: 720, height: 1280 });
  assert.deepEqual(misureTelegram(undefined), { width: 720, height: 1280 });
});
