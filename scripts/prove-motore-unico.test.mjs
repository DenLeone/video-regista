// 🗞️ 23/12: il motore unico non disegnava né i loghi né documenti, mappe e grafici: la prova era chiesta, la scheda sotto veniva tolta e nel
// video non restava niente.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import Z from '../zone.json' with { type: 'json' };
import { _discorsoPerTest, proveNelloStile } from './regista.mjs';
import { adattaRegiaAParametricReel, caricaStileProduzione, conProve } from './stili/adatta-regia.mjs';
import { elencaStili } from '../stili/loader.ts';
import { build } from 'esbuild';

// src/prove.ts importa senza estensioni (come vuole Remotion): si impacchetta con esbuild, come in prove-visive.test.mjs
const { postoSchermo } = await build({ entryPoints: [new URL('../src/prove.ts', import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent' })
  .then((r) => import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`));

const FRASI = ['questo telefono costa trecento euro e quello vecchio cinquecento', 'poi sono andato al mare con il mio cane', 'la batteria dura due giorni interi davvero', 'secondo me vale la pena comprarlo adesso'];
const analisi = () => {
  const parole = []; const frasi = [];
  FRASI.forEach((testo, i) => { const w = testo.split(' '); const da = i * 6; w.forEach((x, k) => parole.push({ w: x, s: +(da + 0.2 + k * 0.5).toFixed(2), e: +(da + 0.6 + k * 0.5).toFixed(2) })); frasi.push({ id: `F00${i + 1}`, inizio: da + 0.1, fine: da + 0.2 + w.length * 0.5, testo, principale: 'A' }); });
  return { fps: 30, frasi, immagini: [{ id: 'articolo', file: 'articolo.png', orient: 'o', ar: 1.5 }],
    sorgenti: [{ id: 'A', file: 'A.mp4', voce: 'A.wav', tipo: 'video', principale: true, parlato: true, durata: 40, orient: 'v', parole }] };
};
const seq = (piu = {}) => FRASI.map((_, i) => ({ frase: `F00${i + 1}`, ...(piu[i] || {}) }));
const GRAFICO = { forma: 'barre', titolo: 'Prezzo', unita: '€', valori: [{ etichetta: 'Vecchio', valore: 500 }, { etichetta: 'Nuovo', valore: 300 }] };
const nelReel = (piano, slug = 'blackden-v1', formato = '9:16') => adattaRegiaAParametricReel({ piano, style: caricaStileProduzione(slug).style, formato }).props;

test('dalla regia di un discorso al video: grafico e documento chiesti dall\'AI arrivano nel motore unico', () => {
  const { piano } = _discorsoPerTest(analisi(), { sequenza: seq({ 0: { grafico: GRAFICO }, 2: { inserto: 'articolo', evidenzia: [{ parole: 'due giorni', box: [100, 100, 200, 900] }] } }), keywords: [] }, { parametrico: 'blackden-v1' });
  assert.equal(piano.grafici?.length, 1); assert.equal(piano.documenti?.length, 1);
  const { prove } = nelReel(piano);
  assert.equal(prove.grafici.length, 1); assert.equal(prove.documenti.length, 1);
  for (const p of [...prove.grafici, ...prove.documenti]) assert.ok(p.dur >= 1.2 && p.dur <= 4.5, `durata ${p.dur}`);
  assert.ok(prove.documenti[0].evidenzia[0].at >= prove.documenti[0].at, 'il documento è già a schermo quando dice la frase');
});
test('stile che non disegna le prove: l\'immagine citata resta come inserto invece di sparire', () => {
  const a = analisi(); a.immagini[0] = { ...a.immagini[0], id: 'batteria', file: 'batteria.png' };
  const { piano } = _discorsoPerTest(a, { sequenza: seq({ 2: { inserto: 'batteria', evidenzia: ['due giorni'] } }), keywords: [] }, { parametrico: 'blackden-gerarchia-v1' });
  assert.equal(piano.documenti?.length || 0, 0);
  assert.equal(piano.clips.filter((c) => c.inserto?.file === 'batteria.png').length, 1);
});

const base = () => ({ fps: 30, clips: [{ file: 'A.mp4', start: 0, end: 30, orient: 'v' }], keywords: [], parole: [{ at: 0.2, dur: 0.3, w: 'ciao' }], viso: [[1, 0.5, 0.36, 0.2], [20, 0.5, 0.36, 0.2]] });
test('prove e loghi: una cosa alla volta, mai sulla punchline, mai dove le parole giganti occupano lo schermo', () => {
  const piano = { ...base(), grafici: [{ at: 8, dur: 9, ...GRAFICO }, { at: 29.2, dur: 0.8, ...GRAFICO }], icone: [{ file: 'a.png', at: 9, dur: 1.8 }, { file: 'b.png', at: 15, dur: 1.8 }],
    moduli: [{ tipo: 'callout', at: 9, dur: 2.5, testo: '300 €' }], schede: [] };
  const p = nelReel(piano);
  assert.deepEqual(p.prove.grafici.map((g) => [g.at, g.dur]), [[8, 4.5]]);
  assert.deepEqual(p.prove.icone.map((i) => i.file), ['b.png']);
  assert.equal(p.moduli?.length || 0, 0);
  assert.equal(nelReel(base()).prove, undefined, 'senza prove la chiave non c\'è');
  assert.equal(nelReel(piano, 'blackden-v1', '16:9').prove, undefined);
  for (const s of ['blackden-gerarchia-v1', 'blackden-tahrima-v1']) assert.equal(nelReel(piano, s).prove, undefined, s);
});
test('chi chiede le prove (regista) e chi le disegna (motore) hanno la stessa regola per ogni stile', () => {
  for (const s of elencaStili()) { const id = s.id || s.meta?.id || s; for (const f of ['9:16', '16:9', '4:3']) assert.equal(proveNelloStile(id, f), conProve(caricaStileProduzione(id).style, f), `${id} ${f}`); }
});
test('prova a tutto schermo: dentro le zone del verticale, sotto la riga dei tasti mai oltre x 920', () => {
  for (const ar of [0.5, 0.75, 1, 1.32, 1.5, 16 / 9, 3]) for (const scala of [0.92, 1]) {
    const p = postoSchermo(ar, scala);
    assert.ok(p.left >= Z.sicura.x0 && p.top >= Z.sicura.y0 && p.top + p.h <= 1180 && p.left + p.w <= Z.sicura.x1, `${ar}`);
    if (p.top + p.h > Z.tasti.y0) assert.ok(p.left + p.w <= Z.tasti.x0, `tasti ${ar}`);
    assert.ok(p.w >= 430, `${ar}: ${p.w}`);
  }
});
