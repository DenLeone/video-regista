// ⚖️ La rubrica (31/12): cosa ferma sempre un carosello, cosa è una piccola imprecisione, e quante se ne accettano. Notizie inventate, zero rete.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { affermazioni, datiFuoriFonte } from './scrittura.mjs';
import { arrotondato, pesa, senzaArrotondamenti, temaDelicato } from './rubrica.mjs';
import { avvisoNonVerificato, avvisoRiserve, motivoBlocco, righeImprecisioni, verificaFatti } from './verifica.mjs';
import { analizzaFoto, motivoMisure, soggettoVisibile, versoSbagliato } from './immagini.mjs';
import { decidi } from './pubblica-ig.mjs';

const FONTE = 'Il Comune di Borgo Finto ha aperto 1.187 posti bici. Il 61,4% degli abitanti usa la bici ogni giorno. Il 38,7% va a scuola a piedi. I turisti sono 48.230 l\'anno. L\'abbonamento costa 49,90 euro. Il servizio parte il 14 marzo 2027. Le corsie non sono ancora illuminate.';
const LETTA = 'Gazzetta Finta, 20 dicembre 2026';
const mazzo = (...testi) => ({ slide: [{ layout: 'copertina', titolo: 'Borgo Finto apre i posti bici' }, ...testi.map((testo, i) => ({ layout: 'testo', titolo: `Bici a scuola ${'abc'[i]}`, testo }))] });
const provate = (s) => ({ ...s, prove: affermazioni(s).map(({ slide, testo }) => ({ slide, testo, fonte: 'x', regge: true, trovata: true })) });
const verifica = (s, x = {}) => verificaFatti({ scaletta: s, caption: `Fonte: ${LETTA}`, fonti: FONTE, fonteLetta: LETTA, chiedi: async () => { throw new Error('non va chiamato'); }, ...x });

test('arrotondare va bene, sbagliare no', () => {
  assert.ok(arrotondato('1.200', 'Circa 1.200 posti', FONTE)); assert.ok(arrotondato('61%', 'Il 61% usa la bici', FONTE)); assert.ok(arrotondato('48mila', 'Circa 48mila turisti', FONTE));
  assert.ok(!arrotondato('1.400', 'Circa 1.400 posti', FONTE), 'troppo lontano');
  assert.ok(!arrotondato('1.189', 'Sono 1.189 posti', FONTE), 'preciso ma sbagliato: non è un arrotondamento');
  assert.ok(!arrotondato('50', 'Costa 50 euro', FONTE), 'un prezzo mai');
  assert.ok(!arrotondato('61', 'Sono 61 posti', FONTE), 'un conteggio non nasce da una percentuale');
  assert.ok(!arrotondato('15', 'Parte il 15 marzo', FONTE), 'una data mai');
  assert.ok(!arrotondato('2030', 'Entro il 2030', 'Sono 2.031 posti'), 'un anno mai');
});

test('temi delicati: accuse, salute e soldi; le parole comuni no', () => {
  for (const t of ['È accusato di truffa', 'Riduce i sintomi', 'Un rendimento sicuro', 'Licenziati in cento', 'Tre morti']) assert.ok(temaDelicato(t), t);
  for (const t of ['Apre i posti bici', 'Il processore è nuovo', 'Una multicamera', 'Il tasto accende la luce', 'Dosso davanti alla scuola', 'Morbido al tatto', 'Curato nei dettagli']) assert.ok(!temaDelicato(t), t);
});

test('fino a due imprecisioni il carosello è verificato, ma lo guarda Denis; alla terza è da rifare', async () => {
  const due = await verifica(provate(mazzo('Circa 1.200 posti.', 'Il 61% usa la bici.')));
  assert.deepEqual([due.esito, due.motivi.length, due.imprecisioni.length], ['verificato', 0, 2]);
  assert.equal(motivoBlocco({ esito: 'ok', verifica: due }), '');
  assert.match(avvisoRiserve(righeImprecisioni(due)), /pagina 2: piccola imprecisione, «1\.200»/);
  const stato = { stato: 'pronto', anteprima_inviata: true, programmato: 'a mano' };
  assert.equal(decidi(stato, { manuale: true, qa: { verifica: due } }).fai, true); assert.equal(decidi(stato, { manuale: false, qa: { verifica: due } }).fai, false);
  const tre = await verifica(provate(mazzo('Circa 1.200 posti.', 'Il 61% usa la bici.', 'Circa 48mila turisti.')));
  assert.deepEqual([tre.esito, tre.motivi.length, tre.troppe], ['non verificato', 3, 3]);
  assert.match(avvisoNonVerificato(tre), /3 imprecisioni: il massimo è 2/);
  assert.match(motivoBlocco({ verifica: { ...due, imprecisioni: tre.motivi } }), /troppe imprecisioni/, 'anche il publisher conta');
});

test('blocchi: copertina, titolo, prezzo, data, nome, fonte e tema delicato fermano sempre, anche da soli', async () => {
  const cop = mazzo(); cop.slide[0].titolo = 'Borgo Finto apre 1.200 posti'; const tit = mazzo('Bene.'); tit.slide[1].titolo = 'Ecco 1.200 posti';
  for (const [nome, s] of [['copertina', cop], ['titolo', tit], ['prezzo', mazzo('Costa 50 euro.')], ['data', mazzo('Parte il 15 marzo 2027.')], ['nome', mazzo('Lo gestisce OpenAI.')], ['fonte', mazzo('Secondo Studio Inventato piace.')], ['delicato', mazzo('Il 61% rischia una multa salata.')]]) {
    const v = await verifica(provate(s)); assert.equal(v.esito, 'non verificato', nome); assert.equal(v.imprecisioni.length, 0, nome);
  }
});

test('frasi: passa solo la sfumatura che il revisore chiama dettaglio e che ha una frase vera accanto', async () => {
  const s = mazzo('Le corsie non sono illuminate.'), c = affermazioni(s).find((f) => /corsie/.test(f.testo)), base = provate(s);
  const con = (risposta) => verifica({ ...base, prove: base.prove.filter((p) => p.testo !== c.testo) }, { chiedi: async () => ({ prove: [{ id: c.id, regge: false, fonte: 'Le corsie non sono ancora illuminate.', ...risposta }] }) });
  assert.deepEqual([(await con({ peso: 'dettaglio' })).esito, (await con({ peso: 'dettaglio' })).imprecisioni.length], ['verificato', 1]);
  assert.equal((await con({ peso: 'sostanza' })).esito, 'non verificato');
  assert.equal((await con({})).esito, 'non verificato', 'senza parere è un blocco');
  assert.equal((await con({ peso: 'dettaglio', fonte: 'Una frase che nella fonte non esiste proprio' })).esito, 'non verificato', 'citazione inventata');
  const m = { tipo: 'frase', dove: 'pagina 2', testo: 'Le corsie sono illuminate.' };
  assert.equal(pesa(m, { peso: 'dettaglio', prova: 'Le corsie non sono ancora illuminate.' }), 'blocco', 'senso ribaltato');
  assert.equal(pesa({ ...m, testo: 'Le corsie le ha fatte Velorama.' }, { peso: 'dettaglio', prova: 'Le corsie sono nuove.' }), 'blocco', 'nome aggiunto');
  assert.equal(pesa({ ...m, testo: 'Un gesto da denuncia.' }, { peso: 'dettaglio', prova: 'Un gesto.' }), 'blocco');
});

test('un rilievo del revisore mai chiuso resta un blocco', async () => {
  assert.equal((await verifica(provate(mazzo('Bene.')), { aperti: ['slide 2: dice più della fonte'] })).esito, 'non verificato');
});

test('ultimo tentativo di scrittura: un arrotondamento non butta il lavoro, un prezzo sbagliato sì', () => {
  const err = (s) => datiFuoriFonte(s, FONTE), resta = (s) => senzaArrotondamenti(err(s), s, FONTE);
  const s = mazzo('Circa 1.200 posti.', 'Costa 50 euro.'); assert.equal(err(s).length, 2); assert.equal(resta(s).length, 1); assert.match(resta(s)[0], /«50»/);
  assert.equal(resta(mazzo('Circa 1.200 posti.', 'Il 61% pedala.', 'Circa 48mila turisti.')).length, 3, 'tre sono troppe');
});

test('foto col verso sbagliato: si scarta se del soggetto resta un pezzo', () => {
  const piatte = Array(20).fill(0.05), a = { w: 3000, h: 1000, volti: [], fasce: { x: piatte, y: piatte } }, stretto = { x: 0.37, y: 0, w: 0.267, h: 1 };
  assert.match(versoSbagliato(a, stretto), /orizzontale nel posto sbagliato: resta solo il 27%/);
  const centrata = Array(20).fill(0); centrata[9] = 0.5; centrata[10] = 0.5;
  assert.equal(versoSbagliato({ ...a, fasce: { x: centrata, y: piatte } }, stretto), '', 'il soggetto è tutto lì');
  assert.equal(versoSbagliato({ ...a, volti: [[0.4, 0.2, 0.1, 0.3]] }, stretto), '', 'i volti hanno la loro regola');
  assert.equal(soggettoVisibile({ w: 1, h: 1 }, stretto), 1, 'senza misure non si boccia');
});

// un volto disegnato, dritto e girato: nessuna foto vera
const DISEGNA = `
import cv2, sys, numpy as np
im = np.full((1000, 800, 3), (150, 140, 130), np.uint8)
def e(c, ax, col, t=-1, a=0, b=360): cv2.ellipse(im, c, ax, 0, a, b, col, t)
e((400, 430), (215, 280), (40, 50, 70)); e((400, 470), (180, 240), (150, 180, 225))
for x in (325, 475):
    e((x, 440), (36, 17), (245, 245, 245)); e((x, 440), (15, 15), (60, 40, 30)); e((x, 400), (48, 12), (40, 50, 70), 8, 180, 360)
cv2.line(im, (400, 450), (385, 540), (110, 140, 190), 6); e((400, 545), (28, 10), (100, 130, 185)); e((400, 610), (65, 22), (80, 80, 190))
im = cv2.GaussianBlur(im, (0, 0), 4); d = sys.argv[1]
cv2.imwrite(d + '/su.png', im); cv2.imwrite(d + '/lato.png', cv2.rotate(im, cv2.ROTATE_90_CLOCKWISE)); cv2.imwrite(d + '/giu.png', cv2.rotate(im, cv2.ROTATE_180))
`;
const PY = process.env.EDITORIALE_PYTHON || process.env.PYTHON || 'python3', cv = spawnSync(PY, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'analizza-foto.py'), '--chi']).status === 0;
test('foto messa di lato o capovolta: scartata; dritta no', { skip: cv ? false : 'OpenCV non installato' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verso-'));
  try {
    execFileSync(PY, ['-c', DISEGNA, dir]);
    const [su, lato, giu] = await analizzaFoto(['su', 'lato', 'giu'].map((n) => path.join(dir, `${n}.png`)));
    assert.equal(motivoMisure(su), ''); for (const x of [lato, giu]) assert.match(motivoMisure(x), /di lato o capovolta/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
