import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bloccaClip, conSequenzaDi, correzioneSoloGrafica, risolviRegia } from './regia.mjs';

// ✏️ Correzione «solo grafica» (3/12). Honor Watch X5i: correzione «solo le scritte», ma l'AI e la rilettura del racconto
// hanno rifatto anche la sequenza e il video è passato da 23 a 37 s. Ora: stessa sequenza e stessi tagli del piano salvato.

test('correzione solo grafica: riconosce scritte/card/titoli/schermate/sottotitoli, non tagli o durata', () => {
  for (const t of ['cambia solo le scritte', 'le card troppo in basso, alzale', 'Il titolo è sbagliato: scrivi «Watch X5i»',
    'togli la schermata della chat', 'sottotitoli più grandi', 'solo le scritte, non toccare i tagli', 'alza le card e tieni la musica',
    'cambia il colore delle scritte, lascia la stessa durata']) assert.equal(correzioneSoloGrafica(t), true, t);
  for (const t of ['accorcia il finale', 'togli la frase sul prezzo', 'metti il b-roll del cinturino', 'la scritta va bene ma taglia i primi 3 secondi',
    'più ritmo', 'cambia la musica', 'il video è troppo lungo', '']) assert.equal(correzioneSoloGrafica(t), false, t);
});

const paroleDi = (testo, da) => testo.split(' ').map((w, i) => ({ w, s: +(da + i * 0.35).toFixed(2), e: +(da + i * 0.35 + 0.3).toFixed(2) }));
const FRASI = ['Questo è il nuovo Honor Watch.', 'Costa solo novanta euro.', 'La batteria dura dieci giorni.', 'Lo schermo si vede bene al sole.', 'Il cinturino è comodo.'];
function analisi() {
  const frasi = FRASI.map((testo, i) => ({ id: `F00${i + 1}`, principale: 'A', inizio: i * 4, fine: i * 4 + 2.6, testo }));
  return { fps: 30, cartella: 'Prova',
    sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 30, orient: 'v', parole: frasi.flatMap((f) => paroleDi(f.testo, f.inizio)) },
      { id: 'B', file: 'b.mp4', tipo: 'video', durata: 12, orient: 'v' }],
    frasi };
}
// come tagliaSegmenti: nel piano.json salvato le clip sono già tagliate (seg_NNN.mp4 + sorgente e punto sul girato)
const salvato = (clips, an) => clips.map((c, i) => ({ ...c, file: `seg_${String(i).padStart(3, '0')}.mp4`, start: 0, end: +(c.end - c.start).toFixed(3),
  sorgente: an.sorgenti.find((s) => s.file === c.file).id, daSorgente: c.start }));
const tempi = (clips) => clips.map((c) => [c.file, c.start, c.end]);

test('correzione solo grafica: la regia rifatta dall\'AI non cambia i tagli, cambiano solo le scritte', () => {
  const an = analisi();
  const prima = { titolo: 'Honor', sequenza: [{ frase: 'F001', camera: 'A' }, { frase: 'F002', camera: 'A' }, { frase: 'F003', camera: 'A' }],
    keywords: [{ frase: 'F002', word: 'NOVANTA EURO' }] };
  const vecchio = risolviRegia(prima, an).piano;
  const pianoSalvato = { ...vecchio, clips: salvato(vecchio.clips, an) };

  // l'AI ha cambiato la scritta (richiesta) ma anche la sequenza (non richiesta): due frasi in più
  const corretta = { ...prima, sequenza: [...prima.sequenza, { frase: 'F004', camera: 'A' }, { frase: 'F005', camera: 'A' }],
    keywords: [{ frase: 'F002', word: '90 €' }] };
  // il codice di prima usava questa: il video si allungava (è il difetto)
  const comePrima = risolviRegia(corretta, an).piano;
  assert.notDeepEqual(tempi(comePrima.clips), tempi(vecchio.clips));

  // adesso: sequenza della regia salvata, poi i tagli del piano salvato
  const { piano } = risolviRegia(conSequenzaDi(corretta, prima), an);
  piano.clips = bloccaClip(piano.clips, pianoSalvato.clips, an.sorgenti);
  assert.deepEqual(tempi(piano.clips), tempi(vecchio.clips), 'stessi file, stessi inizio e fine sul girato');
  assert.equal(piano.keywords.length, 1);
  assert.equal(piano.keywords[0].word, '90 €');
  assert.equal(piano.keywords[0].at, vecchio.keywords[0].at, 'la scritta resta sulla stessa frase, allo stesso secondo');
});

test('bloccaClip: anche se la regia nuova ha clip diverse, tornano le clip salvate (senza i dati del taglio)', () => {
  const an = analisi();
  const salvate = [
    { file: 'seg_000.mp4', start: 0, end: 2.6, sorgente: 'A', daSorgente: 0, audio: true },
    { file: 'seg_001.mp4', start: 0.2, end: 3.0, sorgente: 'B', daSorgente: 4.2, anticipo: 0.2, broll: true, inserto: { file: 'ins_001.mp4' } },
  ];
  const nuove = [{ file: 'a.mp4', start: 0, end: 2.6, audio: true, inserto: { tipo: 'immagine', file: 'nuova.jpg' } }, { file: 'a.mp4', start: 8, end: 10.6 }];
  const b = bloccaClip(nuove, salvate, an.sorgenti);
  assert.deepEqual(b[0], { file: 'a.mp4', start: 0, end: 2.6, audio: true, inserto: { tipo: 'immagine', file: 'nuova.jpg' } }, 'stessa ripresa: tiene la grafica nuova');
  assert.deepEqual(b[1], { file: 'b.mp4', start: 4.2, end: 7, broll: true }, 'ripresa diversa: torna il B-roll salvato, 2,8 s come prima');
});
