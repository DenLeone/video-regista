// 🖼️ 28/12: foto e inserti del motore unico (scripts/stili/inserti-reel.mjs). Prima ogni foto era una scheda storta a y 360, sopra la faccia.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DURATA_FOTO, INGRANDITA, insertiDelReel, misureFoto, modoInserto, taglioSicuro, ZOOM_FOTO } from './inserti-reel.mjs';
import { adattaRegiaAParametricReel, caricaStileProduzione } from './adatta-regia.mjs';
import { _discorsoPerTest } from '../regista.mjs';
import { ZONA } from '../zone.mjs';

// dettagli tutti tra `a` e `b` (in ventesimi)
const fasce = (a = 0, b = 20) => Array.from({ length: 20 }, (_, i) => (i >= a && i < b ? 1 / (b - a) : 0));
const foto = (piu = {}) => ({ w: 3000, h: 2000, volti: [], fuoco: [0.75, 0.5], fasce: { x: fasce(13, 18), y: fasce() }, testo: false, ...piu });
// il viso misurato ogni mezzo secondo (come misuraViso): testa bassa, con aria sopra, e testa alta
const viso = (y, s) => Array.from({ length: 41 }, (_, i) => [i / 2, 0.5, y, s]), BASSO = viso(0.45, 0.14), ALTO = viso(0.25, 0.2);
const quando = (piu = {}) => ({ daSec: 5, aSec: 8, viso: BASSO, ...piu });

test('taglio sicuro: il soggetto sta tutto nella finestra 9:16, che lo segue e non resta al centro', () => {
  const t = taglioSicuro(foto());
  assert.ok(t.x <= 0.65 && t.x + t.w >= 0.9, `finestra ${t.x}–${t.x + t.w}`);
  assert.ok(Math.abs(t.w - 0.375) < 1e-6 && t.h === 1);
});
test('taglio non sicuro: soggetto largo, foto piccola, pagina di testo, foto non misurata', () => {
  assert.equal(taglioSicuro(foto({ fasce: { x: fasce(), y: fasce() } })), null);
  assert.equal(taglioSicuro(foto({ testo: true })), null);
  assert.equal(taglioSicuro(null), null);
  const minima = Math.ceil((1920 * ZOOM_FOTO) / INGRANDITA); // l'altezza sotto cui, zoom compreso, si passa 1,1×
  assert.ok(taglioSicuro(foto({ w: minima * 1.5, h: minima })));
  assert.equal(taglioSicuro(foto({ w: minima * 1.5, h: minima - 2 })), null);
});
test('un volto resta intero e mai sotto i sottotitoli; due volti lontani: niente taglio', () => {
  const uno = foto({ volti: [[0.7, 0.3, 0.1, 0.2, 0.9]] });
  const t = taglioSicuro(uno, { ostacoli: [{ x: 0, y: 1260, w: 1080, h: 200 }] });
  assert.ok(t.x < 0.7 && t.x + t.w > 0.8);
  assert.equal(taglioSicuro(foto({ volti: [[0.7, 0.62, 0.1, 0.2, 0.9]] }), { ostacoli: [{ x: 0, y: 1260, w: 1080, h: 200 }] }), null);
  assert.equal(taglioSicuro(foto({ volti: [[0.05, 0.3, 0.1, 0.2, 0.9], [0.85, 0.3, 0.1, 0.2, 0.9]] })), null);
});

test('modo: piena se si può tagliare; se no fascia sopra la testa (almeno 480 px) o a tutto schermo; mai la fascia senza viso misurato', () => {
  const larga = foto({ fasce: { x: fasce(), y: fasce() } });
  const ins = (piu) => ({ file: 'a.jpg', tipo: 'immagine', orient: 'h', ar: 1.778, misure: larga, ...piu });
  assert.equal(modoInserto(ins({ misure: foto() }), quando()).modo, 'pieno');
  const f = modoInserto(ins(), quando());
  assert.equal(f.modo, 'fascia');
  assert.ok(f.box.w >= 480 && f.box.top >= ZONA.sicura.y0 && f.box.top + f.box.h <= ZONA.fasciaAlta.y1);
  assert.equal(modoInserto(ins(), quando({ viso: ALTO })).modo, 'schermo', 'testa alta: la fascia non c\'è');
  assert.equal(modoInserto(ins(), quando({ viso: [] })).modo, 'schermo', 'viso non misurato');
  assert.equal(modoInserto(ins({ ar: 1.5 }), quando()).modo, 'schermo', 'una 3:2 nella fascia sarebbe larga 420 px');
  assert.equal(modoInserto(ins({ misure: { ...larga, testo: true } }), quando()).modo, 'schermo', 'una pagina di testo si legge solo grande');
  assert.equal(modoInserto(ins(), quando({ titolo: true })).modo, 'schermo', 'la fascia alta è del titolo');
  assert.equal(modoInserto(ins({ misure: undefined }), quando()).modo, 'fascia', 'non misurata: intera');
  assert.equal(modoInserto(ins(), quando({ formato: '16:9' })).modo !== 'fascia', true);
});

const clip = (fromSec, durSec, inserto) => ({ fromSec, durSec, inserto });
const im = (file, piu = {}) => ({ file, tipo: 'immagine', orient: 'h', ar: 1.5, ...piu });
test('la stessa foto su clip di fila è una sola; durata tra 1,2 e 3,5 s, più corta sul gancio', () => {
  const uniti = insertiDelReel([clip(3, 1, im('a.jpg')), clip(4, 1.5, im('a.jpg')), clip(5.5, 3, null)], { durationSec: 20 });
  assert.equal(uniti.length, 1); assert.equal(uniti[0].durSec, 2.5);
  assert.equal(insertiDelReel([clip(3, 9, im('a.jpg'))], { durationSec: 20 })[0].durSec, DURATA_FOTO.max);
  assert.equal(insertiDelReel([clip(3, 0.6, im('a.jpg'))], { durationSec: 20 })[0].durSec, DURATA_FOTO.min);
  assert.equal(insertiDelReel([clip(3, 0.6, im('a.jpg'))], { durationSec: 20, allunga: false })[0].durSec, 0.6);
  assert.equal(insertiDelReel([clip(3, 0.6, im('a.jpg')), clip(3.6, 2, im('b.jpg'))], { durationSec: 20 })[0].durSec, 0.6, 'la foto dopo non si copre');
  assert.equal(insertiDelReel([clip(3, 0.6, im('a.jpg'))], { durationSec: 20, stop: [4] })[0].durSec, 1, 'la prova visiva dopo non si copre');
  const g = insertiDelReel([clip(0, 4, im('a.jpg'))], { durationSec: 20, fineGancio: 2.5 })[0];
  assert.equal(g.durSec, DURATA_FOTO.gancio); assert.equal(g.titolo, true);
});

const pianoDi = (inserto, piu = {}) => ({
  fps: 30, viso: BASSO, keywords: [{ at: 0, dur: 2.5, word: 'IL TITOLO', gancio: true }, { at: 4.2, dur: 2, word: '8 SECONDI', note: 'una prova' }], parole: [{ at: 4.3, dur: 0.4, w: '8' }],
  clips: [{ file: 'a.mp4', start: 0, end: 4, orient: 'v' }, { file: 'a.mp4', start: 4, end: 7, orient: 'v', inserto }, { file: 'a.mp4', start: 7, end: 12, orient: 'v' }], ...piu,
});
const props = (piano, slug = 'blackden-v1', formato = '9:16') => adattaRegiaAParametricReel({ piano, style: caricaStileProduzione(slug).style, formato }).props;
test('nel Reel: la foto arriva col suo modo, e card e punch-in non ci finiscono sopra', () => {
  const con = props(pianoDi(im('a.jpg', { misure: foto() }))), senza = props(pianoDi(null));
  assert.equal(con.inserti.length, 1); assert.equal(con.inserti[0].modo, 'pieno');
  assert.equal(senza.inserti, undefined); assert.equal(senza.cards.length, 1); assert.equal(con.cards.length, 0);
  assert.ok(!con.punchIns.some((p) => p.startSec < 7 && p.endSec > 4));
});
test('16:9: la card verticale di tahrima resta alla clip; un\'immagine va a tutto schermo, mai a caso sulla faccia', () => {
  const v = { file: 'b.mp4', tipo: 'video', orient: 'v', start: 0, end: 3 };
  assert.equal(props(pianoDi(v), 'blackden-tahrima-v1', '16:9').inserti, undefined);
  assert.equal(props(pianoDi(im('a.jpg')), 'blackden-v1', '16:9').inserti[0].modo, 'schermo');
});
test('solo sottotitoli: nessun inserto', () => assert.equal(props(pianoDi(im('a.jpg'), { soloSottotitoli: true })).inserti, undefined));

test('foto della libreria: nel motore unico sta sopra il parlato (il viso resta sotto), negli altri resta il video della foto', () => {
  const FRASI = ['questo telefono costa trecento euro e quello vecchio cinquecento', 'poi sono andato al mare con il mio cane', 'la batteria dura due giorni interi davvero'];
  const analisi = (fotoInserto) => {
    const parole = [], frasi = [];
    FRASI.forEach((testo, i) => { const w = testo.split(' '), da = i * 6; w.forEach((x, k) => parole.push({ w: x, s: +(da + 0.2 + k * 0.5).toFixed(2), e: +(da + 0.6 + k * 0.5).toFixed(2) })); frasi.push({ id: `F00${i + 1}`, inizio: da + 0.1, fine: da + 0.2 + w.length * 0.5, testo, principale: 'A' }); });
    return { fps: 30, frasi, immagini: [], fotoInserto, stock: { 'stacco mare': 'stock1' }, sorgenti: [
      { id: 'A', file: 'A.mp4', voce: 'A.wav', tipo: 'video', principale: true, parlato: true, durata: 40, orient: 'v', parole },
      { id: 'stock1', file: 'stock1.mp4', tipo: 'video', durata: 6, orient: 'v', stock: true, soloImmagini: 'repertorio', foto: { file: 'img_stock1.jpg', orient: 'h', ar: 1.5 } }] };
  };
  const clipMare = (fotoInserto) => _discorsoPerTest(analisi(fotoInserto), { sequenza: FRASI.map((_, i) => ({ frase: `F00${i + 1}`, ...(i === 1 ? { stock: 'stacco mare' } : {}) })), keywords: [] }, { parametrico: 'blackden-v1' }).piano.clips;
  const nuovo = clipMare(true).find((c) => c.inserto);
  assert.deepEqual(nuovo.inserto, { file: 'img_stock1.jpg', orient: 'h', ar: 1.5, tipo: 'immagine', stock: true });
  assert.equal(nuovo.file, 'A.mp4');
  const vecchio = clipMare(false);
  assert.ok(!vecchio.some((c) => c.inserto)); assert.ok(vecchio.some((c) => c.file === 'stock1.mp4'));
});
test('misureFoto: tiene solo quello che serve; barra di stato = schermata, mai tagliata', () => {
  const a = { w: 10, h: 20, volti: [], fuoco: [0.5, 0.5], fasce: { x: [1], y: [1] }, testo: { righe: 0, area: 0 }, barraStato: true, hash: 'x' };
  assert.equal(misureFoto(a).testo, true); assert.equal(misureFoto(a).hash, undefined); assert.equal(misureFoto(null), null);
});
