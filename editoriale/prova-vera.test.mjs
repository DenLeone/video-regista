// I quattro difetti visti il 28/12 nel primo carosello vero con le nuove regole. Testi e foto inventati.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bersaglioCambiato, datiFuoriFonte } from './scrittura.mjs';
import { verificaFatti } from './verifica.mjs';
import { esitiDaBatch, esitoControlloFoto } from './filtro-foto.mjs';
import { valutaFoto } from './genera.mjs';
import { apriBrowser, fotoSopraTesto, renderizza } from './render.mjs';
import { animaPagine } from './anima.mjs';

const FONTE = 'Secondo l\'azienda serve a fermare il traffico illegale verso la Cina. Il ministero vuole bloccare le importazioni di acciaio dalla Francia. Rossi attacca Bianchi.';

test('1 · titolo: «fermare la Cina» non è «fermare il traffico verso la Cina»', () => {
  assert.deepEqual(bersaglioCambiato('Chip a noleggio per **fermare** la Cina', FONTE), [{ testo: 'fermare la Cina', fonte: 'fermare il traffico illegale verso la Cina' }]);
  assert.equal(bersaglioCambiato('Il ministero blocca la Francia', FONTE).length, 1, 'anche coniugato e con un complemento in mezzo');
  for (const t of ['Chip a noleggio per fermare il traffico verso la Cina', 'Rossi attacca Bianchi', 'Fermare la Spagna', 'Vendere alla Cina']) assert.deepEqual(bersaglioCambiato(t, FONTE), [], t);
  assert.deepEqual(bersaglioCambiato('Così prova a fermare la Cina', `${FONTE} Il piano vuole fermare la Cina.`), [], 'se la fonte lo dice, va bene');
});
test('1 · titolo: il deck si riscrive e, se resta così, non è verificato', async () => {
  const s = { slide: [{ layout: 'copertina', titolo: 'Chip a noleggio per fermare la Cina' }, { layout: 'chiusura', titolo: 'Fine', testo: 'Il traffico resta illegale.' }] };
  assert.match(datiFuoriFonte(s, FONTE).join(), /slide 1.*«fermare la Cina».*fermare il traffico illegale verso la Cina/);
  const v = await verificaFatti({ scaletta: s, caption: '', fonti: FONTE, fonteLetta: { letta: true }, chiedi: async () => ({}) });
  assert.notEqual(v.esito, 'verificato');
  assert.match(JSON.stringify(v.motivi), /cambia il senso/);
});

const CHIUSURA = { layout: 'chiusura', titolo: 'Il prezzo lo decide la concorrenza', testo: 'Una frase breve di chiusura.' }, INTERA = { x: 0, y: 0, w: 1, h: 1 };
test('2 · ultima pagina: l\'insegna in una foto orizzontale sta sopra il testo e non la boccia', async () => {
  assert.equal(fotoSopraTesto(CHIUSURA, { w: 1600, h: 900 }, INTERA), true);
  assert.equal(fotoSopraTesto(CHIUSURA, { w: 900, h: 1200 }, INTERA), false, 'una verticale va dietro il testo');
  assert.equal(fotoSopraTesto({ ...CHIUSURA, layout: 'dato', numero: '3' }, { w: 1600, h: 900 }, INTERA), false);
  const j = { soggetto: true, contesto: true, scritte: true, pertinenza: 9, riconoscibile: 9 };
  assert.equal(esitoControlloFoto(j).ok, false);
  assert.equal(esitoControlloFoto(j, { sopra: true }).ok, true);
  assert.equal(esitoControlloFoto({ ...j, logo: true }, { sopra: true }).ok, false, 'gli altri controlli restano');
  assert.deepEqual(esitiDaBatch({ immagini: [{ n: 1, ...j }, { n: 2, ...j }] }, 2, { sopra: [false, true] }).map((x) => x.ok), [false, true]);
  // la foto senza giudizio si richiede da sola: `sopra` deve restare la sua
  let giro = 0; const uri = 'data:image/png;base64,AAAA';
  const esiti = await valutaFoto([uri, uri], { gemini: async () => ({ immagini: giro++ ? [{ n: 1, ...j }] : [{ n: 1, ...j }] }) }, { slide: CHIUSURA, sopra: [false, true] });
  assert.deepEqual(esiti.map((x) => x.ok), [false, true]);
});

const foto = (dir, nome, filtro) => { const f = path.join(dir, nome); execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', filtro, '-frames:v', '1', '-y', f]); return `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`; };
const pronto = async (t) => { if (spawnSync('ffmpeg', ['-version']).status !== 0) { t.skip('niente ffmpeg'); return null; } try { return await apriBrowser(); } catch { t.skip('niente browser qui'); return null; } };

test('3 · foto dietro il testo: se sopra resta solo una fascia sfocata la foto si toglie', { timeout: 90_000 }, async (t) => {
  const browser = await pronto(t); if (!browser) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-vera-'));
  try {
    const base = 'testsrc2=s=1080x1350'; // tanti contorni; «sotto»: solo nella metà bassa, dove c'è il testo
    const prova = async (immagine) => {
      const s = { slide: [{ layout: 'copertina', titolo: 'Il noleggio costa tremila euro' }, { layout: 'dato', numero: '3.000 €', titolo: 'Il canone di un mese', testo: 'Vale per ogni macchina.', immagine }, CHIUSURA] }, log = [];
      const buona = { w: 1080, h: 1350, volti: [], testo: { righe: 0, area: 0, bordi: 0 }, righe: [], nitidezza: 900, dettagli: [] };
      await renderizza(s, dir, { browser, log: (x) => log.push(x), analizza: async (f) => f.map(() => ({ ...buona })), simili: async () => [] });
      return { resta: Boolean(s.slide[1].immagine), log: log.join(' | ') };
    };
    const piena = await prova(foto(dir, 'a.png', base)), vuota = await prova(foto(dir, 'b.png', `${base},drawbox=0:0:1080:700:0x555555:fill`));
    assert.equal(piena.resta, true, piena.log);
    assert.equal(vuota.resta, false, vuota.log); assert.match(vuota.log, /non si capisce/);
  } finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('4 · animazione: «10.000 $» conta fino in fondo anche se la pagina usa uno spazio che non va a capo', { timeout: 120_000 }, async (t) => {
  const browser = await pronto(t); if (!browser) return; await browser.close();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-vera-')), log = [];
  fs.mkdirSync(path.join(dir, 'jpg'));
  try {
    assert.deepEqual(await animaPagine({ slide: [{ layout: 'dato', numero: '10.000 $', titolo: 'a settimana', testo: 'Per ogni macchina.' }] }, dir, { log: (m) => log.push(m) }), ['01.mp4'], log.join(' | '));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
