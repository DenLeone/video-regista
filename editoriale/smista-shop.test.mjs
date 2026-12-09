// 🛍 Smistatore dello Shop: screenshot sfusi → una cartella per prodotto
import test from 'node:test';
import assert from 'node:assert/strict';
import { sfusi, validaGruppi, nomeCartella, raggruppa, smista } from './smista-shop.mjs';

const ORA = Date.parse('2026-12-09T16:00:00Z');
const v = (Name, min = 60, IsDir = false) => ({ Name, IsDir, ModTime: new Date(ORA - min * 60e3).toISOString() });

test('sfusi: solo immagini al primo livello, ferme da 30 minuti, in ordine naturale', () => {
  const voci = [v('IMG_10.PNG'), v('IMG_9.PNG'), v('Anker', 60, true), v('nota.txt'), v('IMG_11.PNG', 5)];
  assert.deepEqual(sfusi(voci, ORA).map((x) => x.Name), ['IMG_9.PNG', 'IMG_10.PNG']);
});

test('validaGruppi: indici 0-based; doppi, dimenticati o fuori sono errori', () => {
  assert.deepEqual(validaGruppi({ gruppi: [{ nome: 'A/B: X', schermate: [2, 1] }, { nome: 'C', schermate: [3] }] }, 3).gruppi,
    [{ nome: 'A B X', schermate: [0, 1] }, { nome: 'C', schermate: [2] }]);
  assert.ok(validaGruppi({ gruppi: [{ nome: 'A', schermate: [1, 1, 2] }] }, 2).errori.some((e) => e.includes('due gruppi')));
  assert.ok(validaGruppi({ gruppi: [{ nome: 'A', schermate: [1] }] }, 2).errori.some((e) => e.includes('dimenticata')));
  assert.ok(validaGruppi({ gruppi: [{ nome: 'A', schermate: [1, 2, 3] }] }, 2).errori.some((e) => e.includes('fuori')));
  assert.ok(validaGruppi({}, 2).errori.length);
  assert.equal(nomeCartella(''), 'Da controllare');
});

// Gemini finto: raggruppa per la lettera iniziale del nome (A1 A2 A3 B1 …)
const guardaFinto = (chiamate) => async (qui) => {
  chiamate.push(qui.map((f) => f.Name));
  const gruppi = [];
  qui.forEach((f, k) => {
    const p = f.Name[0];
    if (gruppi.at(-1)?.nome === p) gruppi.at(-1).schermate.push(k); else gruppi.push({ nome: p, schermate: [k] });
  });
  return gruppi;
};

test('raggruppa: un prodotto a cavallo di due blocchi resta intero', async () => {
  const file = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2'].map((Name) => ({ Name }));
  const chiamate = [];
  const g = await raggruppa(file, guardaFinto(chiamate), 5);
  assert.deepEqual(g.map((x) => [x.nome, x.file.map((f) => f.Name).join(' ')]), [['A', 'A1 A2 A3'], ['B', 'B1 B2 B3'], ['C', 'C1 C2']]);
  assert.deepEqual(chiamate[1].slice(0, 2), ['B1', 'B2'], 'il B del primo blocco torna in testa al secondo');
});

test('raggruppa: blocco non capito resta sfuso, il resto va avanti', async () => {
  const file = ['A1', 'A2', 'B1', 'B2'].map((Name) => ({ Name }));
  let n = 0;
  const g = await raggruppa(file, async (qui) => (n++ === 0 ? null : [{ nome: 'B', schermate: qui.map((_, k) => k) }]), 2);
  assert.deepEqual(g.map((x) => x.file.map((f) => f.Name)), [['B1', 'B2']]);
});

test('smista: sposta in cartelle nuove, mai sopra una che c\'è già', async () => {
  const voci = [v('A', 60, true), v('IMG_1.PNG'), v('IMG_2.PNG'), v('IMG_3.PNG')];
  const mosse = [];
  const rclone = (cmd, ...a) => { if (cmd === 'lsjson') return JSON.stringify(voci); if (cmd === 'moveto') mosse.push(a); return ''; };
  const remote = (...p) => `g:${p.join('/')}`;
  const gemini = async () => ({ gruppi: [{ nome: 'A', schermate: [1, 2] }, { nome: 'Zeta X', schermate: [3] }] });
  const n = await smista({ dir: 'Shop', rclone, remote, gemini, miniatura: () => ({ mime: 'image/png', dati: '' }), adesso: ORA });
  assert.equal(n, 2);
  assert.deepEqual(mosse, [['g:Shop/IMG_1.PNG', 'g:Shop/A (2)/IMG_1.PNG'], ['g:Shop/IMG_2.PNG', 'g:Shop/A (2)/IMG_2.PNG'], ['g:Shop/IMG_3.PNG', 'g:Shop/Zeta X/IMG_3.PNG']]);
});

test('smista: con «subito» (auto ordina a mano) prende anche gli sfusi appena caricati', async () => {
  const voci = [v('IMG_1.PNG', 2), v('IMG_2.PNG', 1)];
  const mosse = [];
  const rclone = (cmd, ...a) => { if (cmd === 'lsjson') return JSON.stringify(voci); if (cmd === 'moveto') mosse.push(a); return ''; };
  const opz = { dir: 'Shop', rclone, remote: (...p) => p.join('/'), gemini: async () => ({ gruppi: [{ nome: 'A', schermate: [1, 2] }] }), miniatura: () => ({}), adesso: ORA };
  assert.equal(await smista(opz), 0);
  assert.equal(await smista({ ...opz, subito: true }), 1);
  assert.equal(mosse.length, 2);
});
