// 🎬 eterno-v1: camera ferma, grafiche solo con un ruolo, schede leggibili, clip di un altro bloccata, sottotitoli mirati. Dati inventati.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { StylePackSchema } from '../../stili/schema.ts';
import { metaScena } from '../../stili/formato.ts';
import { benchGrafica, PIANO_GRAFICA } from '../benchmark/regia.mjs';
import { ZONA } from '../zone.mjs';
import { adattaRegiaAParametricReel, altezzaCard, caricaStileProduzione, risolviRoutingStile } from './adatta-regia.mjs';
import { accorcia, bloccaRiferimenti, grafichePossibili, paroleForti, scegliSchede, secondiPerLeggere } from './eterno.mjs';
import { contrastoHex } from './qa-visivo.mjs';

const { style } = caricaStileProduzione('eterno-v1'), G = style.editoriale.grafiche;
const props = (piano, opz = {}) => adattaRegiaAParametricReel({ piano: structuredClone(piano), style, regia: {}, ...opz });

test('lo stile: si sceglie per nome, camera ferma, pausa 0,36 s, contrasto delle schede oltre 4,5; blackden-v1 non ha i blocchi nuovi', () => {
  assert.equal(risolviRoutingStile('eterno-v1').slug ?? risolviRoutingStile('eterno-v1').styleId ?? 'eterno-v1', 'eterno-v1');
  assert.deepEqual([style.motion.pushInZoom, style.motion.punchInZoom, ...style.motion.jumpCutZooms], [1, 1, 1, 1]);
  assert.deepEqual(style.parlato, { fine: true, pausaMax: 0.36 });
  for (const c of [style.cards.textColor, style.cards.accentColor, style.cards.secondaryAccentColor]) assert.ok(contrastoHex(style.cards.bgColor, c) >= 4.5);
  const b = caricaStileProduzione('blackden-v1').style;
  assert.deepEqual([b.parlato, b.editoriale], [undefined, undefined]);
  assert.throws(() => StylePackSchema.parse({ ...style, editoriale: { ...style.editoriale, altro: 1 } }));
});

test('A/B sullo stesso piano: blackden-v1 come prima, eterno-v1 solo le prove, tempo di leggerle, niente zoom', () => {
  assert.deepEqual(benchGrafica('blackden-v1'), { stile: 'blackden-v1', zoomMax: 1.18, punchIn: 11, schede: 6, schedaPiuCorta: 2, schedaPiuLunga: 6, parolePerSottotitolo: 150 });
  const { props: p, cardScartate } = props(PIANO_GRAFICA);
  assert.equal(p.cards.length, 3);
  assert.deepEqual(p.cards.map((c) => c.metric || c.title.slice(0, 5)), ['45 €', '9 ORE', 'Che c']);
  assert.ok(p.cards.every((c) => c.ruolo === 'prova' && c.endSec - c.startSec >= G.secondiMin));
  assert.ok(p.cards[2].endSec - p.cards[2].startSec >= 10, 'la scheda grande resta almeno 10 s');
  assert.deepEqual([p.punchIns, p.moduli, p.words.length], [[], [], 0]);
  assert.equal(cardScartate.length, 3);
  assert.ok(!/ORO|BELLA|MAGIA/.test(JSON.stringify(cardScartate)), 'nei motivi mai i testi');
});

test('ruoli: scritto male o assente su una decorazione = fuori; battuta solo se dichiarata', () => {
  const r = (x) => grafichePossibili({ keywords: [{ at: 5, ...x }] })[0]?.ruolo;
  assert.equal(r({ word: 'BELLA' }), null);
  assert.equal(r({ word: '45 €' }), null, 'un numero senza spiegazione non prova niente');
  assert.equal(r({ word: '45 €', note: 'prezzo di listino' }), 'prova');
  assert.equal(r({ word: 'E INVECE NO', ruolo: 'battuta' }), 'battuta');
  assert.equal(r({ word: '45 €', note: 'prezzo', ruolo: 'decorazione' }), null);
  assert.equal(grafichePossibili({ moduli: [{ tipo: 'capitolo', at: 5, titolo: 'La base' }] }).length, 0);
});

test('durata sul testo: più parole, più secondi, tra i limiti; chi non ha tempo esce, non lampeggia', () => {
  const s = (n, x = {}) => secondiPerLeggere({ ruolo: 'prova', title: Array(n).fill('parola').join(' '), ...x }, G);
  assert.ok(s(3) < s(8) && s(3) >= 4 && s(40, { grande: true }) === 13 && s(12, { grande: true }) >= 10);
  const c = (at, n = 4) => ({ at, ruolo: 'prova', kicker: '', metric: '', title: Array(n).fill('parola').join(' '), body: '', grande: n >= 12 });
  const f = (v, o = {}) => scegliSchede(v, G, { durationSec: 60, ...o });
  assert.deepEqual(f([c(57)]).scartate.map((x) => x.motivo), ['poco tempo per leggerla']);
  assert.deepEqual(f([c(10)], { occupati: [{ startSec: 8, endSec: 14 }] }).scartate.map((x) => x.motivo), ['posto occupato']);
  assert.equal(f([c(10)], { occupati: [{ startSec: 8, endSec: 10.4 }] }).cards[0].startSec, 10.9);
  const tante = f([5, 12, 20, 28, 36, 44].map((t) => c(t)));
  assert.equal(tante.cards.length, 3);
  tante.cards.forEach((x, i, a) => assert.ok(!i || x.startSec >= a[i - 1].endSec + 0.5));
});

test('scheda grande: metà schermo sua, dentro le zone, sopra la persona, testo intero; 16:9 e 4:3 a sinistra', () => {
  for (const formato of ['9:16', '16:9', '4:3']) {
    const { props: p } = props(PIANO_GRAFICA, { formato }), c = p.cards.find((x) => x.grande), z = formato === '9:16' ? ZONA.sicura : ZONA[formato === '16:9' ? 'orizzontale' : 'quattroTerzi'].sicura;
    const { persona, scena } = metaScena(formato, z), h = altezzaCard(c, c.width, style) * c.scala;
    assert.ok(c.left >= z.x0 && c.left + c.width * c.scala <= z.x1 && c.top >= z.y0 && c.top + h <= z.y1 + 1, formato);
    assert.ok(formato === '9:16' ? c.top + h <= persona.top : c.left + c.width * c.scala <= persona.left, `${formato}: mai sulla persona`);
    assert.ok(scena.w > 300 && c.scala >= 1, `${formato}: testo mai più piccolo del normale (${c.scala})`);
    assert.match(c.body, /installare$/);
    assert.ok(p.meta.some((m) => m.startSec === c.startSec && m.endSec === c.endSec));
  }
  assert.equal(accorcia('una frase lunga che finisce qui', 18), 'una frase lunga…');
});

const rif = (x) => ({ file: 'altro.mp4', tipo: 'video', orient: 'h', reazione: true, start: 4, end: 7, ...x });
const clip = (x) => ({ file: 'io.mp4', orient: 'v', start: 0, end: 3, audio: { file: 'v.wav', start: 0 }, ...x });
test('reazione e blocco: parla Denis = clip ferma e muta; parla l\'altro = clip che va, Denis si vede; poi resta sull\'ultimo fotogramma', () => {
  const piano = { fps: 30, parole: [], clips: [clip({ inserto: rif({ audio: true }) }), clip({ muto: true, inserto: rif({ audio: true, start: 4, end: 7 }) }), clip({ inserto: rif() }), clip({ inserto: rif() }), clip({}), clip({}), clip({})] };
  const { props: p } = props(piano), v = p.inserti;
  assert.deepEqual(v.map((x) => [x.modo, Boolean(x.fermo), Boolean(x.audio), x.start]), [['meta', true, false, 4], ['meta', false, true, 4], ['meta', true, false, 6.9], ['meta', true, false, 6.9]]);
  assert.ok(v.every((x) => x.durSec === 3), 'la clip ferma copre tutta la frase');
  assert.deepEqual(p.meta, [0, 3, 6, 9].map((t) => ({ startSec: t, endSec: t + 3 })));
  const altro = adattaRegiaAParametricReel({ piano, style: caricaStileProduzione('blackden-v1').style, regia: {} }).props;
  assert.ok(altro.inserti.every((x) => x.modo !== 'meta' && !x.fermo) && !altro.meta);
  assert.deepEqual(bloccaRiferimenti([clip({ inserto: { file: 'f.jpg', tipo: 'immagine' } })])[0].inserto, { file: 'f.jpg', tipo: 'immagine' });
});

test('sottotitoli: solo le parole forti dette davvero, mai sopra una scheda; spenti e tutti si possono scegliere', () => {
  const words = 'questa lampada consuma pochissimo e non scalda mai la mano'.split(' ').map((text, i) => ({ text, startSec: 5 + i * 0.3, endSec: 5.25 + i * 0.3 })), E = style.editoriale;
  const k = [{ word: 'POCHISSIMO', at: 5.9, dur: 2 }, { word: 'TURBO', at: 6, dur: 2 }], f = (e, o = {}) => paroleForti(words, k, { ...E, ...e }, { durationSec: 60, ...o }).map((w) => w.text);
  assert.deepEqual(f({}), ['pochissimo']);
  assert.deepEqual(f({}, { occupati: [{ startSec: 5, endSec: 8 }] }), []);
  assert.deepEqual([f({ sottotitoli: 'spenti' }).length, f({ sottotitoli: 'tutti' }).length], [0, 10]);
});

test('i 4 interruttori della libreria restano spenti: lo stile non li nomina', () => {
  assert.ok(!/REGISTA_CLIP_DISCORSO|REGISTA_GALLERIA|REGISTA_MIX|METAFORE_ATTIVE/.test(fs.readFileSync(new URL('./eterno.mjs', import.meta.url), 'utf8') + JSON.stringify(style)));
});

test('niente motion graphic automatiche con questo stile: solo se le chiede il brief', () => {
  assert.match(fs.readFileSync(new URL('../regista.mjs', import.meta.url), 'utf8'), /quandoServe && \(rifiutaMotion\(testoMotion\) \|\| \(stile === 'ParametricReel' && editorialeDi\(stileParametrico\)\?\.grafiche\)\)/);
});
