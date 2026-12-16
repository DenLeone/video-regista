import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GERARCHIA, AZZURRO_TECH, normalizzaParola, dividiInBlocchi, classificaBlocco, validaClassificazioneAI, adattaL1, larghezzaTesto,
  postoL1, postoL1Broll, impaginaRiga, agganciaReset, entrataParola, costruisciGerarchia, soggettoDalViso, interseca, finestreMaschera,
} from './gerarchia.ts';

const zone = JSON.parse(readFileSync(new URL('../zone.json', import.meta.url), 'utf8'));
const ARANCIONE = readFileSync(new URL('../motion/bdm/brand.js', import.meta.url), 'utf8').match(/accent:\s*'(#[0-9A-Fa-f]{6})'/)[1];

// parole con tempi finti: 0,3 s ciascuna
function parole(frase, da = 0, passo = 0.3) {
  return frase.split(/\s+/).filter(Boolean).map((text, i) => ({ text, startSec: da + i * passo, endSec: da + i * passo + passo * 0.9 }));
}
const VISO = { alto: 560, basso: 980, sx: 360, dx: 720 }; // testa e collo al centro del 9:16
const ctxBase = (over = {}) => ({
  tagli: [], visoNelBlocco: () => null, eBroll: () => false, luceA: () => null, mascheraTra: () => false,
  colori: { arancione: ARANCIONE }, durataSec: 60, ...over,
});

test('normalizzaParola: minuscolo, niente punteggiatura, apostrofi tenuti, numeri in cifre', () => {
  assert.equal(normalizzaParola('Claude,'), 'claude');
  assert.equal(normalizzaParola('«Davvero?!»'), 'davvero');
  assert.equal(normalizzaParola("L’ho"), "l'ho");
  assert.equal(normalizzaParola("dell'AI."), "dell'ai");
  assert.equal(normalizzaParola('Tre'), '3');
  assert.equal(normalizzaParola('cento'), '100');
  assert.equal(normalizzaParola('100€'), '100');
  assert.equal(normalizzaParola('sei'), 'sei'); // verbo, non numero
  assert.equal(normalizzaParola('...'), '');
});

test('dividiInBlocchi: frasi lunghe in blocchi da max 9 parole, mai vuoti, si chiude sui punti e sulle pause', () => {
  const lunga = parole('questa è una frase molto lunga che non finisce mai perché continuo a parlare senza fermarmi neanche un secondo per respirare davvero');
  const b = dividiInBlocchi(lunga);
  assert.ok(b.length >= 3);
  for (const x of b) {
    assert.ok(x.parole.length >= 1 && x.parole.length <= GERARCHIA.maxParoleBlocco, `blocco da ${x.parole.length}`);
  }
  assert.equal(b.flatMap((x) => x.parole).length, lunga.length);
  const punti = dividiInBlocchi(parole('Ciao a tutti. Oggi provo questo microfono.'));
  assert.deepEqual(punti.map((x) => x.parole.map((p) => p.testo).join(' ')), ['ciao a tutti', 'oggi provo questo microfono']);
  const pausa = [...parole('prima parte', 0), ...parole('dopo la pausa', 2)];
  assert.equal(dividiInBlocchi(pausa).length, 2);
  assert.equal(dividiInBlocchi([{ text: '—', startSec: 0, endSec: 0.2 }]).length, 0);
});

test('classificaBlocco: una chiave (max 2), 3 livelli, max 1 accento', () => {
  const testi = (s) => s.split(' ').map((testo) => ({ testo }));
  const c = classificaBlocco(testi('questo microfono costa troppo per quello che fa'));
  assert.equal(c.chiave.length, 1);
  assert.equal(c.livelli.filter((l) => l === 1).length, 1);
  assert.equal(c.livelli[c.chiave[0]], 1);
  assert.equal(c.livelli[0], 3); // questo
  assert.equal(c.livelli[4], 3); // per
  assert.equal(c.livelli[1] === 2 || c.livelli[1] === 1, true);
  assert.equal(c.accento, null); // la maggior parte dei blocchi è tutta bianca

  const n = classificaBlocco(testi('costa 100 euro e li vale'));
  assert.deepEqual(n.chiave, [1, 2]); // numero + sostantivo
  assert.deepEqual(n.accento, { indice: 1, colore: 'arancione' });

  const t = classificaBlocco(testi('ho chiesto a claude di montare il video'));
  assert.equal(t.accento?.colore, 'azzurro');
  assert.equal(t.chiave[0], 3); // claude: tech preferito come chiave

  const cta = classificaBlocco(testi('salva questo video per dopo'));
  assert.deepEqual(cta.accento, { indice: 0, colore: 'arancione' });

  const vuoto = classificaBlocco(testi('e poi ma'));
  assert.equal(vuoto.chiave.length, 1);
});

test('validaClassificazioneAI: schema rigido, se sbagliata si torna al fallback', () => {
  const p = 'ho provato claude oggi'.split(' ').map((testo) => ({ testo }));
  const ok = validaClassificazioneAI(p, { chiave: [2], livelli: [3, 2, 1, 2], accento: { indice: 2, colore: 'azzurro' } });
  assert.deepEqual(ok, { chiave: [2], livelli: [3, 2, 1, 2], accento: { indice: 2, colore: 'azzurro' } });
  assert.equal(validaClassificazioneAI(p, { chiave: [0, 2], livelli: [1, 2, 1, 2], accento: null }), null); // non contigue
  assert.equal(validaClassificazioneAI(p, { chiave: [1, 2, 3], livelli: [3, 1, 1, 1], accento: null }), null); // 3 parole
  assert.equal(validaClassificazioneAI(p, { chiave: [2], livelli: [3, 2, 1], accento: null }), null); // lunghezza sbagliata
  assert.equal(validaClassificazioneAI(p, { chiave: [2], livelli: [1, 2, 1, 2], accento: null }), null); // livello 1 fuori chiave
  assert.equal(validaClassificazioneAI(p, { chiave: [2], livelli: [3, 2, 1, 2], accento: { indice: 2, colore: 'rosso' } }), null);
  assert.equal(validaClassificazioneAI(p, 'non json'), null);
  // azzurro su una parola non tech: l'accento sparisce, il resto vale
  assert.equal(validaClassificazioneAI(p, { chiave: [1], livelli: [3, 1, 2, 2], accento: { indice: 1, colore: 'azzurro' } }).accento, null);
});

test('adattaL1: parole italiane lunghe dentro l\'85% (918 px), maiuscola tra 200 e 260 quando ci sta', () => {
  const corta = adattaL1('soldi');
  assert.ok(corta.cap >= 200 && corta.cap <= 260, `cap ${corta.cap}`);
  for (const w of ['precisamente', 'sostanzialmente', 'incomprensibilmente', 'precipitevolissimevolmente']) {
    const a = adattaL1(w);
    assert.ok(a.larghezza <= GERARCHIA.l1MaxLarghezza, `${w}: ${a.larghezza}`);
    assert.ok(larghezzaTesto(w, a.fontSize) <= GERARCHIA.l1MaxLarghezza);
  }
  assert.equal(adattaL1('incredibile').sottoPavimento, false); // 11 lettere: ancora ≥ 110 px di maiuscola
  assert.ok(adattaL1('incredibile').cap >= GERARCHIA.l1CapPavimento);
  assert.equal(adattaL1('sostanzialmente').sottoPavimento, true); // 15 lettere: la larghezza (85%) vince sul pavimento
  assert.equal(adattaL1('precipitevolissimevolmente').sottoPavimento, true);
  const due = adattaL1('100 euro');
  assert.ok(due.larghezza <= GERARCHIA.l1MaxLarghezza);
});

test('zone: parola gigante con cima ≥ 240, riga mista dentro la zona, mai nella colonna delle icone né sopra il viso', () => {
  const p = postoL1('microfono', null, false);
  assert.ok(p.rect.y >= zone.sicura.y0 && p.rect.y >= 240, `cima ${p.rect.y}`);
  assert.ok(p.rect.x >= zone.sicura.x0 && p.rect.x + p.rect.w <= zone.sicura.x1);
  assert.ok(p.baseline >= 0.22 * 1920 && p.baseline <= 0.3 * 1920, `baseline ${p.baseline}`);

  const lunga = 'il nuovo microfono wireless costa davvero pochissimo rispetto agli altri'.split(' ').map((testo, i) => ({ testo, livello: i === 2 ? 1 : i % 2 ? 2 : 3 }));
  for (const viso of [null, { alto: 1200, basso: 1600, sx: 300, dx: 640 }]) {
    const r = impaginaRiga(lunga, viso);
    assert.equal(r.parole.length, lunga.length - 1, 'nessuna parola persa');
    for (const w of r.parole) {
      assert.ok(w.x >= zone.sicura.x0, `x ${w.x}`);
      assert.ok(w.x + w.larghezza <= 864, `${w.testo} finisce a ${w.x + w.larghezza}`);
      assert.ok(w.baseline <= 0.78 * 1920 && w.baseline + w.fontSize * 0.24 <= 1530, `baseline ${w.baseline}`);
      assert.ok(w.fontSize >= 44);
      if (viso) assert.ok(!interseca({ x: w.x, y: w.baseline - w.fontSize * 0.76, w: w.larghezza, h: w.fontSize }, { x: viso.sx, y: viso.alto, w: viso.dx - viso.sx, h: viso.basso - viso.alto }), `${w.testo} sul viso`);
    }
  }
  const prima = impaginaRiga(lunga, null).parole[0];
  assert.ok(prima.baseline >= 0.72 * 1920 - 1);
});

test('fallback senza maschera: la parola gigante va sopra o di lato al soggetto, mai sul viso', () => {
  const sogg = soggettoDalViso(VISO);
  const conM = postoL1('microfono', sogg, true);
  assert.equal(conM.modo, 'dietro');
  const senza = postoL1('microfono', sogg, false);
  assert.ok(['sopra', 'lato'].includes(senza.modo), senza.modo);
  assert.ok(!interseca(senza.rect, { x: sogg.sx, y: sogg.alto, w: sogg.dx - sogg.sx, h: sogg.basso - sogg.alto }));
  assert.ok(senza.rect.y >= 240);
  // nessun soggetto trovato: posto standard, niente maschera
  const b = costruisciGerarchia(parole('oggi vi faccio vedere questo microfono'), ctxBase());
  assert.equal(b[0].maschera, false);
  assert.equal(b[0].l1.modo, 'libero');
});

test('maschera solo dove la parola gigante tocca il soggetto e il ritaglio c\'è', () => {
  const w = parole('oggi vi faccio vedere questo microfono');
  const conViso = ctxBase({ visoNelBlocco: () => VISO, mascheraTra: () => true });
  assert.equal(costruisciGerarchia(w, conViso)[0].maschera, true);
  assert.equal(costruisciGerarchia(w, { ...conViso, mascheraTra: () => false })[0].maschera, false);
  // viso in basso a destra, lontano dalla parola: niente maschera
  const lontano = ctxBase({ visoNelBlocco: () => ({ alto: 1300, basso: 1600, sx: 820, dx: 1000 }), mascheraTra: () => true });
  assert.equal(costruisciGerarchia(w, lontano)[0].maschera, false);
  const fin = finestreMaschera(w, { ...ctxBase({ visoNelBlocco: () => VISO }) });
  assert.equal(fin.length, 1);
  assert.ok(fin[0][0] < fin[0][1]);
});

test('reset del blocco: taglio netto agganciato al taglio video entro ±200 ms', () => {
  assert.equal(agganciaReset(3.0, [3.15]), 3.15);
  assert.equal(agganciaReset(3.0, [2.85, 3.1]), 3.1);
  assert.equal(agganciaReset(3.0, [3.25]), 3.0); // troppo lontano
  assert.equal(agganciaReset(3.0, [2.9], 2.95), 3.0); // non prima dell'ultima parola
  const w = [...parole('primo blocco qui.', 0), ...parole('secondo blocco adesso', 2)];
  const b = costruisciGerarchia(w, ctxBase({ tagli: [1.1] }));
  assert.equal(b.length, 2);
  assert.equal(b[0].resetSec, 1.1); // fine naturale ~0.86+0.35 = 1.21 → taglio a 1.1
  assert.ok(b[0].resetSec <= b[1].startSec);
});

test('entrata: livelli 1–2 dissolvenza + scala 97→100% senza rimbalzo, livello 3 dissolvenza rapida', () => {
  assert.deepEqual(entrataParola(-10, 1), { opacita: 0, scala: 0.97 });
  const meta = entrataParola(75, 2);
  assert.ok(meta.opacita > 0.5 && meta.opacita < 1 && meta.scala > 0.97 && meta.scala < 1);
  let prima = 0;
  for (let ms = 0; ms <= 300; ms += 10) {
    const e = entrataParola(ms, 1);
    assert.ok(e.scala <= 1 && e.opacita >= prima); // mai oltre il 100%
    prima = e.opacita;
  }
  assert.deepEqual(entrataParola(150, 1), { opacita: 1, scala: 1 });
  assert.equal(entrataParola(80, 3).opacita, 1);
  assert.equal(entrataParola(40, 3).scala, 1);
});

test('B-roll: la parola gigante va nella zona libera più scura, le piccole nell\'angolo più scuro', () => {
  // griglia 6×10: metà alta chiarissima, metà bassa scura
  const chiaroSopra = { righe: 10, colonne: 6, valori: Array.from({ length: 60 }, (_, i) => (Math.floor(i / 6) < 5 ? 235 : 30)) };
  const p1 = postoL1Broll('tramonto', chiaroSopra, 0.72 * 1920 - 70);
  const p0 = postoL1Broll('tramonto', null, 0.72 * 1920 - 70);
  assert.ok(p1.baseline > p0.baseline, 'scende verso il buio');
  assert.ok(p1.rect.y >= 240 && p1.rect.y + p1.rect.h <= 0.72 * 1920 - 70);
  // tutto chiarissimo: segnalato
  const tutto = { righe: 10, colonne: 6, valori: Array(60).fill(240) };
  assert.equal(postoL1Broll('neve', tutto, 1300).chiaro, true);
  // in basso chiarissimo e in alto scuro: la riga sale nell'angolo alto, la gigante sotto, tutto in zona
  const chiaroSotto = { righe: 10, colonne: 6, valori: Array.from({ length: 60 }, (_, i) => (Math.floor(i / 6) >= 6 ? 240 : 25)) };
  const b = costruisciGerarchia(parole('guarda che spiaggia incredibile oggi'), ctxBase({ eBroll: () => true, luceA: () => chiaroSotto }))[0];
  assert.equal(b.broll, true);
  assert.equal(b.maschera, false);
  assert.ok(b.riga.every((w) => w.baseline < 700), 'riga in alto');
  assert.ok(b.riga.every((w) => w.baseline - w.fontSize * 0.76 >= 240));
  assert.ok(b.l1.baseline <= 1530);
});

test('costruisciGerarchia: colori dal brand, max 1 accento per blocco, tutto minuscolo senza punteggiatura', () => {
  const w = parole("Ho chiesto a Claude: «Quanto costa?» Costa 100 euro, salvalo! L'ho detto.");
  const b = costruisciGerarchia(w, ctxBase());
  assert.ok(b.length >= 2);
  for (const x of b) {
    const accenti = x.parole.filter((p) => p.colore !== '#FFFFFF');
    assert.ok(accenti.length <= 1, JSON.stringify(x.parole));
    for (const p of x.parole) {
      assert.match(p.testo, /^[\p{Ll}\d']+$/u);
      assert.ok([ARANCIONE, AZZURRO_TECH, '#FFFFFF'].includes(p.colore));
    }
    assert.equal(x.parole.filter((p) => p.livello === 1).length >= 1, true);
    assert.equal(x.l1.testo.split(' ').length <= 2, true);
  }
  assert.ok(b.some((x) => x.parole.some((p) => p.colore === AZZURRO_TECH)));
  assert.ok(b.some((x) => x.parole.some((p) => p.colore === ARANCIONE)));
  // AI valida usata al posto del fallback
  const ai = costruisciGerarchia(parole('ho provato questo microfono'), ctxBase({ ai: [{ chiave: [1], livelli: [3, 1, 3, 2], accento: null }] }));
  assert.equal(ai[0].l1.testo, 'provato');
});

test('stile blackden-gerarchia-v1: arancione uguale a brand.js, testo piatto', () => {
  const s = JSON.parse(readFileSync(new URL('./blackden-gerarchia-v1/style.json', import.meta.url), 'utf8'));
  assert.equal(ARANCIONE, '#FF6A13');
  assert.equal(s.subtitles.activeWordColor.toUpperCase(), ARANCIONE.toUpperCase());
  assert.equal(s.subtitles.color.toUpperCase(), '#FFFFFF');
  assert.equal(s.subtitles.displayMode, 'gerarchia-3');
  assert.equal(s.subtitles.strokePx, 0);
  assert.equal(s.subtitles.shadow, 'none');
  assert.equal(s.subtitles.uppercase, false);
});
