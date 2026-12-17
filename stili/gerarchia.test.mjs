import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GERARCHIA, AZZURRO_TECH, normalizzaParola, dividiInBlocchi, classificaBlocco, validaClassificazioneAI, adattaL1, larghezzaTesto,
  postoL1, postoL1Broll, impaginaRiga, agganciaReset, entrataParola, costruisciGerarchia, soggettoDalViso, interseca, finestreMaschera,
  scegliFusione, uscitaFusione, contrastoFusione, FUSIONI, FUSIONE_SEQUENZA_BASE, coloreParolaRiga, dentroZona, INCHIOSTRO, quotaIncastro, INCASTRO_SOVR_BASSA, INCASTRO_SOVR_ALTA, AFFONDO_MAX_DECENTRATA, AFFONDO_MAX_CENTRATA,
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
  // 17/12: la parola gigante non è mai arancione né accentata (bianco o fusione); gli accenti restano solo sulle parole piccole
  for (const x of b) {
    assert.notEqual(x.l1.colore, ARANCIONE);
    assert.ok(['#FFFFFF', '#E0E0DC', '#2B2B2D'].includes(x.l1.fusione.colore));
    for (const [i, p] of x.parole.entries()) if (x.l1.chiave.includes(i)) assert.equal(p.colore, '#FFFFFF');
  }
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

// ---------------------------------------------------------------- fusione delle parole giganti (17/12)
const luceUnica = (v) => ({ righe: 10, colonne: 6, valori: Array(60).fill(v) });
const RECT = { x: 100, y: 300, w: 800, h: 250 };

test('uscitaFusione: formule W3C su grigi (overlay, soft-light, exclusion, multiply) e opacità', () => {
  assert.equal(uscitaFusione('solido', 0.3, 1), 1);
  assert.ok(Math.abs(uscitaFusione('overlay', 0.2, 1) - 0.4) < 1e-9); // 2·b·f sotto il grigio medio
  assert.equal(uscitaFusione('overlay', 0.8, 1), 1); // sopra: schermo, bianco
  assert.ok(Math.abs(uscitaFusione('exclusion', 0.5, 0.91) - 0.5) < 1e-9); // grigio medio: la parola sparisce
  assert.ok(Math.abs(uscitaFusione('burn_scuro', 0.9, 0.17) - 0.153) < 1e-9);
  assert.ok(Math.abs(uscitaFusione('overlay', 0.2, 1, 0.5) - 0.3) < 1e-9);
});

test('default: exclusion, exclusion, softlight; exclusion smorzata (tono neutro, opacità 0,88); solido e burn_scuro solo come ricaduta', () => {
  assert.deepEqual(FUSIONE_SEQUENZA_BASE, ['exclusion', 'exclusion', 'softlight']);
  assert.equal(FUSIONI.exclusion.colore, '#E0E0DC');
  assert.equal(FUSIONI.exclusion.opacita, 0.88);
  const stile = JSON.parse(readFileSync(new URL('./blackden-gerarchia-v1/style.json', import.meta.url), 'utf8'));
  assert.deepEqual(stile.subtitles.fusioneGiganti.sequenza, ['exclusion', 'exclusion', 'softlight']);
  const scuro = luceUnica(40); // fondo scuro, dove si leggono entrambe
  const f = [0, 1, 2, 3].map((i) => scegliFusione(i, RECT, scuro));
  assert.deepEqual(f.map((x) => x.richiesta), ['exclusion', 'exclusion', 'softlight', 'exclusion']);
  assert.equal(f[0].opacita, 0.88);
  assert.equal(f[0].css, 'exclusion');
});

test('scegliFusione: fondo scuro, exclusion resta e overlay/softlight ricadono con il motivo', () => {
  const buio = luceUnica(25);
  const e = scegliFusione(0, RECT, buio);
  assert.equal(e.modo, 'exclusion');
  assert.equal(e.motivo, undefined);
  const o = scegliFusione(0, RECT, buio, { sequenza: ['overlay'] });
  assert.equal(o.richiesta, 'overlay');
  assert.equal(o.modo, 'solido');
  assert.match(o.motivo, /overlay troppo debole/);
  assert.equal(o.opacita, 1); // il bianco pieno non porta opacità
});

test('scegliFusione: sul muro chiaro exclusion resta (contrasto buono); softlight e solido passano a burn_scuro', () => {
  const muro = luceUnica(182); // come il B-roll del muro bianco di Wall repair (differenza del bianco 0,29)
  const e = scegliFusione(0, RECT, muro, { sequenza: ['exclusion'] });
  assert.equal(e.modo, 'exclusion');
  assert.ok(e.contrasto >= 0.25);
  const s = scegliFusione(0, RECT, muro, { sequenza: ['softlight'] });
  assert.equal(s.modo, 'burn_scuro');
  assert.equal(s.css, 'multiply');
  assert.match(s.motivo, /softlight si legge poco sul fondo chiaro/);
  const b = scegliFusione(0, RECT, muro, { sequenza: ['solido'] });
  assert.equal(b.modo, 'burn_scuro');
  assert.match(b.motivo, /testo scuro/);
  // fondo quasi bianco: exclusion lo inverte in scuro e stacca moltissimo, resta (mai sostituita da solido per sbaglio)
  const bianco = scegliFusione(0, RECT, luceUnica(240), { sequenza: ['exclusion'] });
  assert.equal(bianco.modo, 'exclusion');
  assert.ok(bianco.contrasto > 0.5);
  // softlight e solido su fondo quasi bianco: testo scuro
  assert.equal(scegliFusione(0, RECT, luceUnica(240), { sequenza: ['softlight'] }).modo, 'burn_scuro');
});

test('scegliFusione: grigio medio (exclusion sparisce) non chiaro → bianco; burn_scuro su fondo scuro non vale; niente luce → bianco', () => {
  const medio = luceUnica(128);
  const ex = scegliFusione(0, RECT, medio, { sequenza: ['exclusion'] });
  assert.equal(ex.modo, 'solido');
  assert.match(ex.motivo, /exclusion troppo debole/);
  assert.equal(scegliFusione(0, RECT, luceUnica(40), { sequenza: ['burn_scuro'] }).modo, 'solido');
  assert.equal(scegliFusione(0, RECT, luceUnica(235), { sequenza: ['burn_scuro'] }).modo, 'burn_scuro');
  const n = scegliFusione(1, RECT, null);
  assert.equal(n.modo, 'solido');
  assert.match(n.motivo, /luce non misurata/);
  assert.equal(n.luce, null);
});

test('scegliFusione: opacità regolabile (stile o scelta a mano) e limitata; bianco e testo scuro restano pieni', () => {
  const buio = luceUnica(25);
  assert.equal(scegliFusione(0, RECT, buio, { sequenza: ['exclusion'], opacita: 0.6 }).opacita, 0.6);
  assert.equal(scegliFusione(0, RECT, buio, { sequenza: ['exclusion'], scelte: { 0: { opacita: 0.7 } } }).opacita, 0.7);
  assert.equal(scegliFusione(0, RECT, buio, { sequenza: ['exclusion'], opacita: 5 }).opacita, 1);
  assert.equal(scegliFusione(0, RECT, buio, { sequenza: ['solido'], opacita: 0.5 }).opacita, 1);
});

test('riga bassa, per parola: bianco se stacca, inchiostro #1E1E20 se le celle dietro sono troppo chiare (niente box né contorno)', () => {
  const parola = { x: 84, y: 1350, w: 300, h: 80 };
  assert.equal(coloreParolaRiga(parola, luceUnica(60)).colore, '#FFFFFF');
  const felpa = coloreParolaRiga(parola, luceUnica(215));
  assert.equal(felpa.colore, INCHIOSTRO);
  assert.equal(felpa.scuro, true);
  assert.match(felpa.motivo, /inchiostro scuro/);
  assert.ok(felpa.contrasto > 0.5);
  assert.equal(coloreParolaRiga(parola, null).colore, '#FFFFFF');
  // grigio medio: nessuno dei due stacca bene → resta il bianco, senza cambi a caso
  assert.equal(coloreParolaRiga(parola, luceUnica(128)).scuro, false);
  // caso limite visto su Wall repair (felpa a luce ~153, differenza del bianco 0,40): ora passa all'inchiostro
  assert.equal(coloreParolaRiga(parola, luceUnica(153)).colore, INCHIOSTRO);
  assert.equal(coloreParolaRiga(parola, luceUnica(100)).colore, '#FFFFFF');
  // riga mezza su fondo scuro e mezza su una felpa chiara: ogni parola il suo colore
  const metà = { righe: 10, colonne: 6, valori: Array.from({ length: 60 }, (_, k) => (k % 6 < 2 ? 40 : 220)) };
  assert.equal(coloreParolaRiga({ x: 0, y: 1350, w: 300, h: 80 }, metà).colore, '#FFFFFF');
  assert.equal(coloreParolaRiga({ x: 540, y: 1350, w: 300, h: 80 }, metà).colore, INCHIOSTRO);
});

test('costruisciGerarchia: riga scura sul chiaro, fusione e parola chiave scelta a mano, JSON ispezionabile', () => {
  const w = parole('questo microfono costa cento euro ma vale ogni centesimo davvero');
  const chiaro = costruisciGerarchia(w, ctxBase({ luceFusioneA: () => luceUnica(215) }));
  for (const b of chiaro) {
    assert.equal(b.rigaInk.scuro, true);
    assert.equal(b.rigaInk.parole.length, b.riga.length);
    assert.ok(b.riga.every((p) => p.colore === INCHIOSTRO || p.colore === ARANCIONE || p.colore === '#1B5E8C'));
    assert.ok(b.l1.fusione.modo && b.l1.fusione.richiesta && typeof b.l1.fusione.opacita === 'number');
  }
  const scuro = costruisciGerarchia(w, ctxBase({ luceFusioneA: () => luceUnica(30) }));
  assert.ok(scuro.every((b) => !b.rigaInk.scuro && b.riga.every((p) => p.colore !== INCHIOSTRO)));
  const scelto = costruisciGerarchia(w, ctxBase({ luceFusioneA: () => luceUnica(64), fusione: { scelte: { 0: { modo: 'softlight', chiave: [1] } } } }));
  assert.equal(scelto[0].l1.fusione.modo, 'softlight');
  assert.equal(scelto[0].l1.testo, scelto[0].parole[1].testo);
  assert.deepEqual(scelto[0].l1.chiave, [1]);
  assert.ok(costruisciGerarchia(w, ctxBase()).every((b) => b.l1.fusione.modo === 'solido' && b.riga.every((p) => p.colore === '#FFFFFF')));
  const rotto = costruisciGerarchia(w, ctxBase({ fusione: { scelte: { 0: { chiave: [0, 5] } } } }));
  assert.deepEqual(rotto[0].l1.chiave, costruisciGerarchia(w, ctxBase())[0].l1.chiave);
});

test('safe zone: corpo massimo ridotto e parola gigante sempre dentro i margini (60/1020, 240, 1530) in tutte le posizioni', () => {
  assert.ok(GERARCHIA.l1CapMax <= 240);
  for (const t of ['staccare', 'microfono', 'velocemente', 'wall repair', 'cervello', 'errore']) {
    const a = adattaL1(t);
    assert.ok(a.larghezza <= GERARCHIA.l1MaxLarghezza + 1, t);
    for (const posto of [postoL1(t, null, false), postoL1(t, soggettoDalViso(VISO), false), postoL1(t, soggettoDalViso(VISO), true)]) {
      const p = dentroZona({ ...posto });
      assert.ok(p.rect.x >= GERARCHIA.xMin + GERARCHIA.l1Margine, `${t} sx ${p.rect.x}`);
      assert.ok(p.rect.x + p.rect.w <= GERARCHIA.xMax - GERARCHIA.l1Margine + 1, `${t} dx`);
      assert.ok(p.rect.y >= GERARCHIA.cimaMin + GERARCHIA.l1Margine - 1, `${t} cima ${p.rect.y}`);
      assert.ok(p.rect.y + p.rect.h <= GERARCHIA.fondoMax - GERARCHIA.l1Margine + 1, `${t} fondo`);
    }
  }
  // una parola spinta contro il bordo viene riportata dentro, senza cambiare il corpo
  const f = dentroZona({ x: 10, baseline: 300, fontSize: 200, larghezza: 600, rect: { x: 10, y: 146, w: 600, h: 250 } });
  assert.equal(f.x, GERARCHIA.xMin + GERARCHIA.l1Margine);
  assert.ok(f.rect.y >= GERARCHIA.cimaMin + GERARCHIA.l1Margine);
  assert.equal(f.fontSize, 200);
});

test('occlusione: con la maschera la parola scende dietro la testa ma poco; più è lunga e centrata sopra la testa meno affonda', () => {
  const viso = { alto: 640, basso: 1000, sx: 380, dx: 700 };
  const vh = viso.basso - viso.alto;
  // poca parola sopra la testa (di lato): quota piena; centrata sopra la testa (lettere centrali a rischio): la più alta
  const laterale = quotaIncastro({ x: 0, y: 400, w: 300, h: 180 }, viso);
  const meta = quotaIncastro({ x: 90, y: 400, w: 900, h: 180 }, viso); // lunga: la testa copre circa metà
  const centrata = quotaIncastro({ x: 300, y: 400, w: 480, h: 180 }, viso);
  assert.ok(laterale.sovrapposizione < 0.25 && Math.abs(laterale.quota - INCASTRO_SOVR_BASSA) < 1e-9);
  assert.ok(centrata.sovrapposizione >= 0.6 && Math.abs(centrata.quota - INCASTRO_SOVR_ALTA) < 1e-9);
  assert.ok(meta.sovrapposizione > 0.25 && meta.sovrapposizione < 0.6 && meta.quota < laterale.quota && meta.quota > centrata.quota);
  const corta = laterale, lunga = meta, sul = centrata;
  for (const q of [corta, lunga, sul]) {
    assert.ok(q.baseline <= viso.alto + 0.06 * vh, 'mai sotto la fronte: gli occhi restano liberi');
    assert.ok(q.affondoPx === q.baseline - viso.alto);
  }
  // nel blocco: dietro, più in alto di 84f28d3 (viso.alto + 10% dell'altezza), traccia nel JSON
  const w = parole('questo errore enorme');
  const con = costruisciGerarchia(w, ctxBase({ visoNelBlocco: () => viso, mascheraTra: () => true }))[0];
  const senza = costruisciGerarchia(w, ctxBase({ visoNelBlocco: () => viso, mascheraTra: () => false }))[0];
  const sogg = soggettoDalViso(viso);
  assert.equal(con.maschera, true);
  assert.equal(con.l1.modo, 'dietro');
  assert.ok(con.l1.baseline < viso.alto + 0.1 * vh, 'più alta della quota di prima');
  assert.ok(con.l1.baseline > senza.l1.baseline, 'ma sempre più bassa di senza maschera');
  assert.ok(con.l1.rect.y + con.l1.rect.h > sogg.alto, 'la parola entra nella zona della testa');
  assert.ok(con.l1.incastro && con.l1.incastro.baseline === con.l1.baseline && con.l1.incastro.sovrapposizione >= 0 && typeof con.l1.incastro.affondoPx === 'number');
  assert.equal(senza.maschera, false);
  assert.equal(senza.l1.incastro, undefined);
  assert.ok(senza.l1.rect.y + senza.l1.rect.h <= sogg.alto, 'senza maschera mai sulla testa');
});

test('cima reale della testa: capelli sopra il box viso alzano le parole centrate (lettere centrali salve), le decentrate restano', () => {
  const w = parole('questo errore enorme');
  const viso = { alto: 640, basso: 1000, sx: 380, dx: 700 }; // testa al centro: la parola gigante è centrata sopra di lei
  const senza = costruisciGerarchia(w, ctxBase({ visoNelBlocco: () => viso, mascheraTra: () => true }))[0];
  assert.equal(senza.l1.incastro.picco, undefined);
  // testa che sale: i capelli stanno 120 px sopra il box viso (picco della sagoma a 520)
  const su = costruisciGerarchia(w, ctxBase({ visoNelBlocco: () => viso, mascheraTra: () => true, cimaTesta: () => 520 }))[0];
  const ammesso = su.l1.fontSize * (AFFONDO_MAX_DECENTRATA + (AFFONDO_MAX_CENTRATA - AFFONDO_MAX_DECENTRATA) * su.l1.incastro.peso);
  assert.equal(su.l1.incastro.picco, 520);
  assert.ok(su.l1.baseline < senza.l1.baseline, 'più alta di prima');
  assert.equal(su.l1.baseline, Math.round(520 + ammesso));
  assert.ok(su.l1.incastro.alzataPx > 0 && su.l1.incastro.alzataPx === senza.l1.baseline - su.l1.baseline);
  assert.ok(su.l1.baseline - 520 <= su.l1.fontSize * AFFONDO_MAX_DECENTRATA, 'affonda poco sotto la cima della testa');
  // testa che resta bassa (cima sotto la quota già calcolata): niente cambia
  const giu = costruisciGerarchia(w, ctxBase({ visoNelBlocco: () => viso, mascheraTra: () => true, cimaTesta: () => 700 }))[0];
  assert.equal(giu.l1.baseline, senza.l1.baseline);
  assert.equal(giu.l1.incastro.alzataPx, undefined);
  assert.equal(giu.l1.incastro.picco, 700);
  // senza misura della sagoma nel blocco: come prima
  assert.equal(costruisciGerarchia(w, ctxBase({ visoNelBlocco: () => viso, mascheraTra: () => true, cimaTesta: () => null }))[0].l1.baseline, senza.l1.baseline);
  // testa di lato (parola poco sovrapposta): con capelli appena sopra il box la posizione cambia pochissimo
  const lato = { alto: 640, basso: 1000, sx: 860, dx: 1040 };
  const l0 = costruisciGerarchia(parole('questo ok'), ctxBase({ visoNelBlocco: () => lato, mascheraTra: () => true }))[0];
  const l1 = costruisciGerarchia(parole('questo ok'), ctxBase({ visoNelBlocco: () => lato, mascheraTra: () => true, cimaTesta: () => 600 }))[0];
  assert.ok(l0.l1.incastro ? l0.l1.incastro.peso < 0.5 : true);
  assert.ok(Math.abs(l1.l1.baseline - l0.l1.baseline) <= 20, `decentrata: ${l0.l1.baseline} → ${l1.l1.baseline}`);
});

test('cima reale: solo le parole già troppo affondate si alzano, quelle con affondo entro la soglia restano dove sono', () => {
  const w = parole('questo errore enorme');
  const viso = { alto: 640, basso: 1000, sx: 380, dx: 700 };
  const base = costruisciGerarchia(w, ctxBase({ visoNelBlocco: () => viso, mascheraTra: () => true }))[0];
  const fs = base.l1.fontSize;
  const peso = base.l1.incastro.peso;
  const soglia = fs * (AFFONDO_MAX_DECENTRATA + (AFFONDO_MAX_CENTRATA - AFFONDO_MAX_DECENTRATA) * peso);
  // affondo già dentro la soglia (come «errore», «neon», «cervello»): la posizione non cambia
  const buona = costruisciGerarchia(w, ctxBase({ visoNelBlocco: () => viso, mascheraTra: () => true, cimaTesta: () => base.l1.baseline - 0.8 * soglia }))[0];
  assert.equal(buona.l1.baseline, base.l1.baseline);
  assert.equal(buona.l1.incastro.alzataPx, undefined);
  // affondo 1,5 volte la soglia (come «bagnato»): si alza fino alla soglia, non oltre
  const cattiva = costruisciGerarchia(w, ctxBase({ visoNelBlocco: () => viso, mascheraTra: () => true, cimaTesta: () => base.l1.baseline - 1.5 * soglia }))[0];
  assert.equal(cattiva.l1.baseline, Math.round(base.l1.baseline - 1.5 * soglia + soglia));
  assert.ok(cattiva.l1.incastro.alzataPx > 0 && cattiva.l1.baseline < base.l1.baseline);
});

test('regole del secondo reel: max 3 zone di testo per blocco, respiro pulito dopo l\'ultima parola, reset sul taglio', () => {
  const w = [...parole('guarda questo errore enorme che faccio sempre', 0), ...parole('poi ho provato questa pasta', 4)];
  const b = costruisciGerarchia(w, ctxBase({ tagli: [2.4] }));
  for (const x of b) {
    const righe = new Set(x.riga.map((p) => p.baseline));
    assert.ok(1 + righe.size <= 3, 'parola gigante + al massimo 2 righe');
  }
  // fra la fine del parlato e il blocco dopo (≥ 1 s) non c'è nessuna scritta oltre i 0,35 s di coda
  assert.ok(b[0].resetSec <= b[0].parole.at(-1).startSec + 0.35 + 0.31);
  assert.ok(4 - b[0].resetSec >= 1, 'respiro senza didascalie');
});
