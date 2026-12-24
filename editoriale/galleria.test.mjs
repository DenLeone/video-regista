// 🖼 La galleria di Denis (24/12): prima della ricerca online, coi controlli di tutte le altre, e la stessa foto non torna per 30 giorni.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REGOLE, STORICO, attinenza, avvisoScartate, candidate, elenco, ferma, leggiStorico, motivoFormato, motivoVoto, salvaUso, segna, stessaParola, usateIn } from './galleria.mjs';
import { aggiungiImmagini, galleriaDiDenis } from './genera.mjs';
import { promptControlloFoto, voltoEstraneo } from './filtro-foto.mjs';

const OGGI = '2026-12-24', G = 'Galleria', T = 'Foto tua';
const f = (percorso, fonte = G, chiave = percorso) => ({ url: `galleria:${chiave}`, chiave, percorso, titolo: percorso, descrizione: '', fonte, remoto: percorso });
const nomi = (l) => l.map((x) => x.percorso);
// una Drive in memoria: le stesse risposte di rclone
const drive = (file = {}) => ({ file, rc: (cmd, a, b) => {
  if (cmd === 'cat') { if (!(a in file)) throw Object.assign(new Error('non trovato'), { status: 3 }); return file[a]; }
  if (cmd === 'lsjson') return JSON.stringify(Object.keys(file).filter((k) => k.startsWith(`${a}/`) && !k.slice(a.length + 1).includes('/')).map((k) => ({ Name: k.split('/').at(-1), Path: k.split('/').at(-1) })));
  if (cmd === 'copyto') { file[b] = fs.readFileSync(a, 'utf8'); return ''; }
  throw new Error(cmd);
} });

test('nome del file e pagina: plurali, nomi attaccati, parole vuote', () => {
  for (const [a, b, si] of [['regalo', 'regali', true], ['chip', 'chips', true], ['soldi', 'soldo', true], ['amazon', 'amazzonia', false], ['oro', 'ora', false], ['casa', 'cassaforte', false]]) assert.equal(stessaParola(a, b), si, `${a}/${b}`);
  assert.equal(attinenza('OpenAI/sam-altman-palco.jpg', { titolo: 'Altman rilancia', testo: 'OpenAI cambia piano.' }) >= 3, true);
  assert.equal(attinenza('DeepSeek_sede.png', { titolo: 'La mossa di DeepSeek' }) >= 2, true);
  assert.equal(attinenza('foto-stock-sfondo-01.jpg', { titolo: 'Foto di stock con uno sfondo' }), 0);
  assert.equal(attinenza('data-center.jpg', { titolo: 'Un piano per la scuola', testo: 'Nessun legame.' }), 0);
});

test('ordine: prima il tema, poi la galleria; mai ferme, le già proposte in fondo, poi le più attinenti e le meno usate', () => {
  const slide = { titolo: 'Il data center consuma acqua', testo: 'I chip scaldano.' };
  const foto = [f('chip.jpg'), f('data-center-a.jpg'), f('data-center-b.jpg'), f('data-center-c.jpg'), f('data-center-d.jpg'), f('spiaggia.jpg'), f('mia-2.jpg', T), f('mia-1.jpg', T)];
  const storico = { 'data-center-a.jpg': { n: 1, ultimo: '2026-12-01' }, 'data-center-b.jpg': { n: 0, proposta: '2026-12-23' }, 'data-center-c.jpg': { n: 2, ultimo: '2026-10-01' }, 'mia-1.jpg': { n: 1, ultimo: '2026-12-23', proposta: '2026-12-23' } };
  assert.deepEqual(nomi(candidate({ foto, storico, slide, oggi: OGGI })), ['mia-2.jpg', 'mia-1.jpg', 'data-center-d.jpg', 'data-center-c.jpg', 'chip.jpg', 'data-center-b.jpg']);
  assert.deepEqual(nomi(candidate({ foto, storico, slide, oggi: OGGI, soloTema: true })), ['mia-2.jpg', 'mia-1.jpg']);
  assert.deepEqual([ferma({ ultimo: '2026-11-25' }, OGGI), ferma({ ultimo: '2026-11-24' }, OGGI), ferma({ proposta: OGGI }, OGGI), ferma(undefined, OGGI)], [true, false, false, false], '30 giorni esatti');
});

test('elenco: la chiave è l\'impronta del file, i doppioni contano una volta, HEIC segnalati', () => {
  const r = elenco([{ Path: 'OpenAI/a.jpg', ID: '1', Hashes: { md5: 'AA' } }, { Path: 'copia di a.jpg', ID: '2', Hashes: { md5: 'aa' } }, { Path: 'b.heic', ID: '3' }, { Path: '_vecchie/c.jpg', ID: '4' }, { Path: 'd.webp', ID: '5' }, { Path: 'e.mp4', ID: '6' }], G, 'gdrive:X');
  assert.deepEqual(r.foto.map((x) => [x.percorso, x.chiave, x.remoto]), [['OpenAI/a.jpg', 'md5-aa', 'gdrive:X/OpenAI/a.jpg'], ['d.webp', '5', 'gdrive:X/d.webp']]);
  assert.equal(r.illeggibili, 1);
});

test('storico: resta fra un giro e l\'altro; se non si legge non riparte da zero', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gal-')), P = 'gdrive:00', d = drive({ [`${P}/altro.json`]: '{}' });
  assert.deepEqual(leggiStorico(d.rc, P), {});
  salvaUso(d.rc, P, tmp, [{ slide: 1, chiave: 'k', file: 'a.jpg' }], '2026-12-20', false);
  salvaUso(d.rc, P, tmp, [{ slide: 1, chiave: 'k', file: 'a.jpg' }], OGGI, true);
  assert.deepEqual(leggiStorico(d.rc, P), { k: { n: 1, proposta: '2026-12-20', nome: 'a.jpg', ultimo: OGGI } });
  assert.equal(segna(leggiStorico(d.rc, P), [{ chiave: 'k', file: 'a.jpg' }], '2027-02-01', true).k.n, 2);
  salvaUso(() => { throw new Error('non va chiamato'); }, P, tmp, [], OGGI, true);
  for (const rotto of ['{"k":', '[]', 'null']) {
    d.file[`${P}/${STORICO}`] = rotto;
    assert.throws(() => leggiStorico(d.rc, P)); assert.throws(() => salvaUso(d.rc, P, tmp, [{ chiave: 'z', file: 'z' }], OGGI, true));
    assert.equal(d.file[`${P}/${STORICO}`], rotto, 'il file rovinato non si sovrascrive');
  }
  assert.equal(galleriaDiDenis('X', tmp, { oggi: OGGI, rc: () => { throw new Error('rete'); } }), null, 'storico illeggibile = galleria saltata');
});

test('formato, grandezza e voto', () => {
  const c = f('sam-altman-palco.jpg');
  assert.match(motivoFormato(c, { w: 900, h: 1400 }, { scala: 1 }, { nomi: [] }), /^verticale/);
  assert.equal(motivoFormato(c, { w: 900, h: 1400 }, { scala: 1 }, { nomi: ['Sam Altman'] }), '');
  assert.match(motivoFormato(c, { w: 800, h: 600 }, { scala: 1.35 }), /troppo piccola: 800×600, andrebbe ingrandita 1,35 volte/);
  assert.equal(motivoFormato(c, { w: 2000, h: 1125 }, { scala: 1.2 }, { sfondo: true }), '');
  assert.match(motivoVoto({ ok: true, punteggio: null }, false), /non ha dato i voti/);
  assert.match(motivoVoto({ punteggio: { pertinenza: 7, riconoscibile: 9 } }, false), /poco pertinente \(7\/10, serve 8\)/);
  assert.deepEqual([motivoVoto({ punteggio: { pertinenza: 8, riconoscibile: 6 } }, false), motivoVoto({ punteggio: { pertinenza: 8, riconoscibile: 6 } }, true)], ['', 'poco riconoscibile (6/10, serve 7)']);
  assert.match(voltoEstraneo(f('tim-cook.jpg'), 200, ['Sam Altman']), /di chi la pagina non nomina/, 'il nome nel file dice chi è');
  assert.equal(voltoEstraneo(c, 200, ['Sam Altman']), '');
  assert.match(promptControlloFoto({ tema: 'AI', slide: { titolo: 'T' }, n: 1, nomiFile: ['data-center.jpg'] }), /data-center\.jpg.*data center vero/s);
  assert.doesNotMatch(promptControlloFoto({ tema: 'AI', slide: { titolo: 'T' }, n: 1 }), /galleria curata/);
});

const misura = (w = 2000, h = 1300, volti = []) => ({ w, h, volti, testo: { righe: 0, area: 0, bordi: 0 }, righe: [], barraStato: false, fuoco: [0.5, 0.5] });
const giro = async (foto, slide, { voti = () => ({ pertinenza: 9, riconoscibile: 8 }), misure = () => misura(), storico = {}, muta = false } = {}) => {
  const s = { tema: 'Il data center di Nvidia', slide }, chieste = [], viste = [], rapporto = [], scaricate = [];
  await aggiungiImmagini(s, {
    galleria: { foto, storico, oggi: OGGI, prendi: (x) => { scaricate.push(x.percorso); return `data:${x.percorso}`; } }, rapporto, ritaglia: null, simili: async () => [],
    analizza: async (l) => l.map((x) => misure(x.slice(5))), cerca: async (q) => { chieste.push(q); return []; }, stock: async () => [], tmdb: null, scegli: async (v) => v.map(() => []),
    valuta: async (l, o, ctx) => { viste.push({ nomi: l.map((x) => x.slice(5)), ctx }); if (muta) throw new Error('429'); return l.map((x) => ({ ok: true, motivo: '', punteggio: voti(x.slice(5)) })); },
  });
  return { s, chieste, viste, rapporto, scaricate };
};
const DECK = () => [{ layout: 'copertina', titolo: 'Il data center beve acqua', cerca: 'data center' }, { layout: 'testo', titolo: 'I chip scaldano troppo', testo: 'Serve acqua.', haFoto: false }, { layout: 'testo', titolo: 'La legge arriva tardi', testo: 'Nessuna data.' }, { layout: 'chiusura', titolo: 'Chi paga il conto', testo: 'Nessuno lo dice.' }];

test('giro: la galleria riempie copertina e pagina di testo, lì niente ricerca online; al massimo 4 foto a Gemini', async () => {
  const foto = [...Array.from({ length: 12 }, (_, i) => f(`data-center-${String.fromCharCode(97 + i)}.jpg`)), f('chip-nvidia.jpg')];
  const { s, chieste, viste, scaricate } = await giro(foto, DECK());
  assert.deepEqual(s.slide.map((x) => [x.layout, x.fotoFile || null]), [['copertina', 'data-center-a.jpg'], ['scena', 'chip-nvidia.jpg'], ['testo', null], ['chiusura', null]]);
  assert.ok(viste.every((v) => v.nomi.length <= REGOLE.perPagina)); assert.ok(scaricate.length <= 5, 'si scaricano solo le candidate da guardare');
  assert.ok(!chieste.includes('data center'), 'la copertina è già piena'); assert.equal(s.slide[0].credito, undefined);
  assert.deepEqual(viste[0].ctx.soglia, REGOLE.copertina); assert.deepEqual(viste[0].ctx.nomiFile, viste[0].nomi);
  assert.deepEqual(usateIn(s.slide), [{ slide: 1, chiave: 'data-center-a.jpg', file: 'data-center-a.jpg' }, { slide: 2, chiave: 'chip-nvidia.jpg', file: 'chip-nvidia.jpg' }]);
});

test('giro: nessun ripiego forzato. Voto basso, Gemini muto, foto piccola o volto tagliato = si cerca online e poi pagina senza foto', async () => {
  const foto = [f('data-center.jpg')];
  for (const [caso, opz, perche] of [['voto', { voti: () => ({ pertinenza: 7, riconoscibile: 9 }) }, /poco pertinente/], ['muta', { muta: true }, /controllo visivo|voti/], ['senza voti', { voti: () => null }, /voti/],
    ['piccola', { misure: () => misura(800, 620) }, /troppo piccola|non regge/], ['volto', { misure: () => misura(2000, 1300, [[0, 0.3, 0.98, 0.69]]) }, /non regge il taglio/]]) {
    const { s, chieste, rapporto } = await giro(foto, DECK(), opz);
    assert.ok(s.slide.every((x) => !x.immagine), caso); assert.match(rapporto[0].motivo, perche, caso); assert.ok(chieste.includes('data center'), `${caso}: poi si cerca online`);
    assert.equal(s.slide[1].layout, 'testo');
  }
  const ferma30 = await giro(foto, DECK(), { storico: { 'data-center.jpg': { n: 1, ultimo: '2026-12-10' } } });
  assert.deepEqual([ferma30.viste.length, ferma30.scaricate.length], [0, 0]);
});

test('cartella del tema: vince anche con un voto più basso, e se viene bocciata Telegram dice quale e perché', async () => {
  const { s } = await giro([f('data-center.jpg'), f('mia.jpg', T)], DECK(), { voti: (n) => (n === 'mia.jpg' ? { pertinenza: 8, riconoscibile: 7 } : { pertinenza: 10, riconoscibile: 10 }) });
  assert.equal(s.slide[0].fotoFile, 'mia.jpg');
  const no = await giro([f('mia <1>.jpg', T), f('altra.jpg', T)], DECK(), { voti: (n) => (n === 'altra.jpg' ? { pertinenza: 9, riconoscibile: 9 } : { pertinenza: 2, riconoscibile: 9 }) });
  const a = avvisoScartate(no.rapporto, 'OpenAI');
  assert.match(a, /«OpenAI»\n• <b>mia &lt;1&gt;\.jpg<\/b>: poco pertinente \(2\/10, serve 8\) \(pagina 1/); assert.doesNotMatch(a, /altra\.jpg/);
  assert.equal(avvisoScartate([{ fonte: G, file: 'x', motivo: 'no', slide: 1 }, { fonte: T, file: 'y', motivo: 'valida ma meno adatta', riserva: true, slide: 1 }], 'T'), '');
});
