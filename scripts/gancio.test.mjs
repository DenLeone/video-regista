import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spostaGancio } from './regista.mjs';

// il discorso del FIFINE AM8 (16/11): l'apertura debole, la frase forte a metà
const frasi = [
  { id: 'F001', testo: 'Ho appena sbustato questo Fifine AM8' },
  { id: 'F002', testo: 'sembra tenere abbastanza bene l\'audio.' },
  { id: 'F007', testo: 'Il prezzo è ultra competitivo perché' },
  { id: 'F008', testo: 'a 50€ vi portate a casa un mic che è di qualità semi-professionale' },
  { id: 'F009', testo: 'Quindi se volete aumentare il livello' },
];
const seq = frasi.map((f) => ({ frase: f.id }));

test('il gancio va in apertura e il pezzo che lo introduceva esce', () => {
  const g = spostaGancio(seq, { gancio: 'F008', sequenza: [] }, frasi);
  assert.deepEqual(g.seq.map((x) => x.frase), ['F008', 'F001', 'F002', 'F009']);
  assert.match(g.avviso, /tolto F007/);
});

test('un gancio che rimanda a prima non si sposta, se non parte dalla parola giusta', () => {
  assert.deepEqual(spostaGancio(seq, { gancio: 'F009', sequenza: [] }, frasi).seq, seq);
  const conParola = spostaGancio(seq, { gancio: 'F009', sequenza: [{ frase: 'F009', da_parola: 'se volete' }] }, frasi);
  assert.equal(conParola.seq[0].frase, 'F009');
});

test('senza gancio, o con il gancio già in apertura, non cambia niente', () => {
  assert.deepEqual(spostaGancio(seq, {}, frasi).seq, seq);
  assert.deepEqual(spostaGancio(seq, { gancio: 'F001' }, frasi).seq, seq);
  assert.deepEqual(spostaGancio(seq, { gancio: 'F099' }, frasi).seq, seq);
});

test('nelle correzioni i pezzi separati dalla loro continuazione tornano al loro posto (FIFINE v2)', async () => {
  const { controllaFilo } = await import('./regista.mjs');
  // con i tempi: «continua nella successiva» = stessa voce, senza punto, pausa sotto 0,8 s
  const t = [
    { id: 'F001', testo: 'Ho appena sbustato questo Fifine AM8', inizio: 0, fine: 2 },
    { id: 'F002', testo: "sembra tenere abbastanza bene l'audio.", inizio: 2.2, fine: 4 },
    { id: 'F007', testo: 'Il prezzo è ultra competitivo perché', inizio: 10, fine: 12 },
    { id: 'F008', testo: 'a 50€ vi portate a casa un mic che è di qualità semi-professionale', inizio: 12.2, fine: 15 },
    { id: 'F009', testo: 'Quindi se volete aumentare il livello', inizio: 15.3, fine: 17 },
    { id: 'F010', testo: "questo qua è un ottimo prodotto anche perché ha l'entrata anche XLR.", inizio: 17.2, fine: 20 },
  ].map((f) => ({ ...f, principale: 'A' }));
  const v2 = ['F008', 'F009', 'F001', 'F002', 'F007', 'F010'].map((frase) => ({ frase }));
  const { seq, tolti, spostati } = controllaFilo(v2, t);
  assert.deepEqual(seq.map((x) => x.frase), ['F008', 'F001', 'F002', 'F009', 'F010']);
  assert.deepEqual(tolti, ['F007']);
  assert.deepEqual(spostati, ['F009']);
  // l'ordine giusto non si tocca
  assert.deepEqual(controllaFilo(t.map((f) => ({ frase: f.id })), t).tolti, []);
  // uno spostamento voluto (frase completa, col punto) resta: «chiudi con l'audio»
  const voluto = ['F001', 'F007', 'F008', 'F009', 'F010', 'F002'].map((frase) => ({ frase }));
  const r = controllaFilo(voluto, t);
  assert.deepEqual(r.seq.map((x) => x.frase), ['F001', 'F007', 'F008', 'F009', 'F010', 'F002']);
});

// 🧹 la coda finale e 📖 le parole corrette (16/11, FIFINE: «…è il mutuo quindi»)
const paroleDi = (testo, da) => testo.split(' ').map((w, i) => ({ w, s: da + i * 0.4, e: da + i * 0.4 + 0.3 }));
const analisiFinale = () => {
  const f1 = 'A 50 euro vi portate a casa un microfono.', f2 = 'una cosa utile è il mutuo quindi';
  return { fps: 30, sorgenti: [{ id: 'A', file: 'a.mp4', principale: true, tipo: 'video', durata: 20, orient: 'v', parole: [...paroleDi(f1, 0), ...paroleDi(f2, 4)] }],
    frasi: [{ id: 'F001', principale: 'A', inizio: 0, fine: 3.6, testo: f1 }, { id: 'F002', principale: 'A', inizio: 4, fine: 6.8, testo: f2 }] };
};

test('l\'ultima frase non finisce più su «quindi»', async () => {
  const { risolviRegia } = await import('./regia.mjs');
  const { piano, avvisi } = risolviRegia({ sequenza: [{ frase: 'F001', camera: 'A' }, { frase: 'F002', camera: 'A' }], keywords: [] }, analisiFinale());
  assert.ok(avvisi.some((a) => /tolto «quindi»/.test(a)), avvisi.join(' | '));
  assert.match(piano.testo, /è il mutuo$/);
  assert.ok(!piano.parole.some((p) => /quindi/i.test(p.w)));
});

test('le parole sbagliate si correggono nei sottotitoli e nel testo, con punteggiatura e maiuscola', async () => {
  const { applicaParole } = await import('./regista.mjs');
  const piano = { testo: 'è il mutuo. Mutuo!', parole: [{ w: 'il' }, { w: 'mutuo.' }, { w: 'Mutuo!' }] };
  const regia = { testo_montato: 'è il mutuo.' };
  const fatte = applicaParole(piano, regia, [{ sbagliata: 'mutuo', giusta: 'muto' }, { sbagliata: 'due parole', giusta: 'x' }, { sbagliata: 'il', giusta: 'il' }]);
  assert.deepEqual(piano.parole.map((p) => p.w), ['il', 'muto.', 'Muto!']);
  assert.equal(piano.testo, 'è il muto. Muto!');
  assert.equal(regia.testo_montato, 'è il muto.');
  assert.equal(fatte.length, 1);
});

test('gancio di più pezzi (Skill, 19/11): «cos\'è» + «dove lo trovi» in testa, nell\'ordine scritto', async () => {
  const { idGancio } = await import('./regista.mjs');
  assert.deepEqual(idGancio(['F6', 'F003']), ['F006', 'F003']);
  assert.deepEqual(idGancio('F006, F007 F003'), ['F006', 'F007', 'F003']);
  const fr = [
    { id: 'F001', testo: 'siccome io odio quelli che vi dicono commenta' },
    { id: 'F003', testo: 'lo trovate già nel mio link in bio' },
    { id: 'F006', testo: 'una skill che' },
    { id: 'F007', testo: 'vi permette di avere qualsiasi motion graphics' },
    { id: 'F011', testo: 'poche parole gli insegnate' },
  ];
  const s = fr.map((f) => ({ frase: f.id }));
  const g = spostaGancio(s, { gancio: ['F006', 'F007', 'F003'], sequenza: [] }, fr);
  assert.deepEqual(g.seq.map((x) => x.frase), ['F006', 'F007', 'F003', 'F001', 'F011']);
  assert.match(g.avviso, /F006 \+ F007 \+ F003/);
  // già in testa: niente
  assert.deepEqual(spostaGancio(g.seq, { gancio: 'F006,F007,F003' }, fr).seq, g.seq);
  // il primo pezzo rimanda a prima: non si sposta niente
  const fr2 = fr.map((f) => (f.id === 'F006' ? { ...f, testo: 'quindi una skill che' } : f));
  assert.deepEqual(spostaGancio(s, { gancio: ['F006', 'F003'] }, fr2).seq, s);
});

test('3 ganci: solo se Denis lo chiede; il brief della variante porta gancio, numero e le prossime', async () => {
  const { vuoleTreGanci, briefVariante } = await import('./regista.mjs');
  // dal 3/12 le varianti col gancio detto diverso sono «3 ganci parlati»; «3 ganci» da solo è la Hook Matrix
  assert.equal(vuoleTreGanci('Stile: Ultron\n3 ganci parlati'), true);
  assert.equal(vuoleTreGanci('tre ganci parlati per favore'), true);
  assert.equal(vuoleTreGanci('Stile: Ultron\n3 ganci'), false);
  assert.equal(vuoleTreGanci('Stile: Ultra'), false);
  const b = briefVariante('Ultron', ['F015', 'F016'], 2, [['F020']]);
  assert.equal(b, 'Stile: Ultron\nGancio: F015, F016\nVariante: 2\nGanci dopo: [["F020"]]');
  assert.equal(briefVariante('Ultra', 'F020', 3, []), 'Stile: Ultra\nGancio: F020\nVariante: 3');
});

test('3 ganci: un giro «render» con «Gancio:» nel brief è una variante', async () => {
  const { execFileSync } = await import('node:child_process');
  const leggi = (env) => execFileSync(process.execPath, ['--input-type=module', '-e', "const m = await import('./scripts/regista.mjs'); console.log(JSON.stringify(m.VARIANTE))"], { encoding: 'utf8', env: { ...process.env, ...env } }).trim().split('\n').pop();
  assert.equal(leggi({ AZIONE: 'render', BRIEF_EXTRA: 'Stile: Ultron\nGancio: F015, F016\nVariante: 2\nGanci dopo: [["F020"]]' }), '{"gancio":"F015, F016","n":2,"dopo":[["F020"]]}');
  assert.equal(leggi({ AZIONE: 'monta', BRIEF_EXTRA: 'Gancio: F015' }), 'null');
});

// 🎣 gancio a schermo dal fotogramma 0 (30/11): la prima scritta a 0 s, già entrata
test('la scritta del gancio va a 0 s e finisce dove finiva', async () => {
  const { gancioAlZero } = await import('./regia.mjs');
  const { keywords } = gancioAlZero({ keywords: [{ at: 1.4, dur: 2.2, word: '35 €' }, { at: 9, dur: 2, word: 'ANC' }] });
  assert.deepEqual(keywords.map((k) => [k.at, k.dur, k.word, Boolean(k.gancio)]), [[0, 3.5, '35 €', true], [9, 2, 'ANC', false]]);
});

test('il gancio segnato più avanti resta lì e a 0 s ne va una copia; senza scritte, il prodotto', async () => {
  const { gancioAlZero } = await import('./regia.mjs');
  const { keywords } = gancioAlZero({ keywords: [{ at: 12, dur: 2.4, word: '35 €', gancio: true }] });
  assert.deepEqual(keywords.map((k) => [k.at, k.word, Boolean(k.gancio)]), [[0, '35 €', true], [12, '35 €', false]]);
  assert.deepEqual(gancioAlZero({ keywords: [], soggetto: 'ANKER P30I' }).keywords, [{ at: 0, dur: 2.2, word: 'ANKER P30I', gancio: true }]);
  assert.deepEqual(gancioAlZero({ keywords: [] }).keywords, []);
});

test('con le schermate sopra la testa il gancio è la prima schermata; le altre aspettano il gancio', async () => {
  const { gancioAlZero } = await import('./regia.mjs');
  const r = gancioAlZero({ keywords: [], schermate: [{ at: 0.3, dur: 2.5, tipo: 'titolo' }, { at: 4, dur: 3, tipo: 'numeri' }] });
  assert.deepEqual(r.schermate.map((s) => [s.at, s.dur, Boolean(s.gancio)]), [[0, 2.8, true], [4, 3, false]]);
  const tardi = gancioAlZero({ keywords: [{ at: 0.5, dur: 2, word: 'X5' }], schermate: [{ at: 1.8, dur: 3, tipo: 'chat' }], titoloProdotto: { at: 1, dur: 2.6 } });
  assert.equal(tardi.keywords[0].at, 0);
  assert.ok(tardi.schermate[0].at >= tardi.keywords[0].dur && tardi.titoloProdotto.at >= tardi.keywords[0].dur);
});

test('una scritta subito dopo: il gancio resta almeno 1,5 s', async () => {
  const { gancioAlZero } = await import('./regia.mjs');
  const presto = gancioAlZero({ keywords: [{ at: 0.2, dur: 2.5, word: '35 €' }, { at: 1, dur: 2, word: 'ANKER' }] }).keywords;
  assert.ok(presto[1].at >= presto[0].dur);
  const dopo = gancioAlZero({ keywords: [{ at: 0.2, dur: 2.5, word: '35 €' }, { at: 2, dur: 2, word: 'ANKER' }] }).keywords;
  assert.ok(Math.abs(dopo[0].dur - 1.95) < 0.04 && dopo[1].at === 2); // allineato ai fotogrammi
});

// 🛑 critico del gancio (scripts/controlli-video.mjs) e 🎣 Hook Matrix (scripts/ganci-matrice.mjs), 3/12
const pianoFermo = () => ({
  clips: [{ file: 'A.mp4', start: 10, end: 16, audio: { file: 'A.voce.wav', start: 10 } }, { file: 'B.mp4', start: 0, end: 3, broll: true }],
  keywords: [{ at: 0, dur: 2, word: '40 €', gancio: true }, { at: 3.5, dur: 1.5, word: 'BATTERIA' }],
  parole: 'Questo costa quaranta euro. E dura due settimane'.split(' ').map((w, i) => ({ at: i * 0.4, dur: 0.3, w })),
});

test('critico del gancio: vede apertura ferma e pochi cambi, e la frase lunga', async () => {
  const { criticaGancio, primaFrase, PAROLE_MAX } = await import('./controlli-video.mjs');
  const c = criticaGancio(pianoFermo());
  assert.deepEqual(c.problemi, ['cambi', 'fermo']);
  assert.deepEqual(primaFrase(pianoFermo().parole), ['Questo', 'costa', 'quaranta', 'euro.']);
  const lunga = { ...pianoFermo(), parole: Array.from({ length: 20 }, (_, i) => ({ at: i * 0.3, dur: 0.25, w: 'parola' })) };
  assert.ok(criticaGancio(lunga).problemi.includes('frase') && PAROLE_MAX === 14);
  const senza = { ...pianoFermo(), keywords: [] };
  assert.ok(criticaGancio(senza).problemi.includes('gancio'));
});

test('critico del gancio: corregge con micro-salti e grafica anticipata, voce e durata uguali', async () => {
  const { correggiGancio, MICRO_PUNCH, FERMO_MAX } = await import('./controlli-video.mjs');
  const p = pianoFermo();
  const tot = (x) => x.clips.reduce((t, c) => t + c.end - c.start, 0);
  const prima = tot(p);
  const g = correggiGancio(p);
  assert.equal(g.dopo.ok, true, JSON.stringify(g.dopo));
  assert.ok(g.salti >= 1 && g.dopo.numeri.fermo <= FERMO_MAX);
  assert.equal(g.anticipata, true);
  assert.equal(p.keywords[1].at, 2.3);
  assert.equal(p.keywords[1].dur, 2.7, 'finisce dove finiva');
  assert.equal(+tot(p).toFixed(3), prima, 'la durata non cambia');
  // le clip divise continuano la stessa voce, senza buchi; la seconda metà fa il salto di zoom
  const parlate = p.clips.filter((c) => c.file === 'A.mp4');
  for (let i = 1; i < parlate.length; i++) {
    assert.equal(parlate[i].start, parlate[i - 1].end);
    assert.equal(parlate[i].audio.start - parlate[i - 1].audio.start, parlate[i - 1].end - parlate[i - 1].start);
  }
  assert.ok(parlate.some((c) => c.punch === MICRO_PUNCH));
  // camera fissa: solo il giudizio
  const fissa = pianoFermo();
  const f = correggiGancio(fissa, { cameraFissa: true });
  assert.equal(f.salti, 0);
  assert.equal(fissa.clips.length, 2);
});

test('Hook Matrix: «3 ganci» o «Ganci: 3»; aperture prova e domanda senza le grafiche del principale nei primi 3 s', async () => {
  const { vuoleMatrice, pianiAperture, FINE_APERTURA } = await import('./ganci-matrice.mjs');
  assert.equal(vuoleMatrice('Stile: Viral\n3 ganci'), true);
  assert.equal(vuoleMatrice('3 ganci parlati'), false);
  assert.equal(vuoleMatrice('Stile: Viral', { ganci: 3 }), true);
  assert.equal(vuoleMatrice('Stile: Viral', {}), false);
  const piano = {
    ...pianoFermo(),
    clips: [{ file: 'A.mp4', start: 0, end: 4, inserto: { file: 'x.jpg' } }, { file: 'A.mp4', start: 4, end: 9 }],
    schermate: [{ at: 0, dur: 2, tipo: 'titolo', testo: 'X', gancio: true }],
    grafici: [{ at: 6, dur: 2, forma: 'barre', valori: [{ etichetta: 'a', valore: 1 }, { etichetta: 'b', valore: 2 }] }],
    enfasi: ['costa'],
  };
  const { aperture, avvisi } = pianiAperture(piano, { gancio_domanda: 'Vale davvero 40 €?' });
  assert.deepEqual(aperture.map((a) => [a.n, a.tipo]), [[2, 'prova'], [3, 'domanda']]);
  assert.deepEqual(avvisi, []);
  const [prova, domanda] = aperture.map((a) => a.piano);
  assert.deepEqual(prova.grafici.map((g) => [g.at, g.dur]), [[0, 2.9], [6, 2]], 'la prova a 0 s, quella vera resta al suo posto');
  assert.equal(prova.keywords.some((k) => k.at < FINE_APERTURA), false);
  assert.equal(prova.schermate.length, 0);
  assert.equal(prova.clips[0].inserto, undefined);
  assert.deepEqual(prova.enfasi, []);
  assert.deepEqual(domanda.keywords[0], { at: 0, dur: 2.7, word: 'VALE DAVVERO 40 €?', gancio: true });
  assert.ok(piano.clips[0].inserto && piano.schermate.length === 1, 'il principale non cambia');
  // senza prove e senza domanda: niente aperture, due avvisi
  const vuoto = pianiAperture({ ...pianoFermo() }, {});
  assert.equal(vuoto.aperture.length, 0);
  assert.equal(vuoto.avvisi.length, 2);
});

test('Hook Matrix: ffmpeg attacca i 3 s dell\'apertura al corpo del principale, durata e audio del principale', async (t) => {
  const { execFileSync } = await import('node:child_process');
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { t.skip('senza ffmpeg'); return; }
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { argomentiUnione } = await import('./ganci-matrice.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ganci-'));
  try {
    const crea = (nome, colore, dur) => {
      const f = path.join(dir, nome);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${colore}:s=108x192:r=30:d=${dur}`, '-f', 'lavfi', '-i', `sine=f=440:d=${dur}`, '-c:v', 'libx264', '-c:a', 'aac', '-shortest', f]);
      return f;
    };
    const principale = crea('principale.mp4', 'blue', 8), testa = crea('testa.mp4', 'red', 3.2), out = path.join(dir, 'g2.mp4');
    execFileSync('ffmpeg', argomentiUnione(testa, principale, out, { bitrate: '1M' }));
    const info = (f, sel) => execFileSync('ffprobe', ['-v', 'error', ...sel, '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();
    assert.ok(Math.abs(Number(info(out, ['-show_entries', 'format=duration'])) - Number(info(principale, ['-show_entries', 'format=duration']))) < 0.1);
    // colore a 1 s (apertura, rosso) e a 5 s (corpo, blu)
    const rgb = (s) => [...execFileSync('ffmpeg', ['-v', 'error', '-ss', String(s), '-i', out, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])].slice(0, 3);
    const [r1, , b1] = rgb(1), [r5, , b5] = rgb(5);
    assert.ok(r1 > 150 && b1 < 100, `a 1 s rosso (${r1}, ${b1})`);
    assert.ok(b5 > 150 && r5 < 100, `a 5 s blu (${r5}, ${b5})`);
    assert.equal(info(out, ['-select_streams', 'a', '-show_entries', 'stream=codec_name']), 'aac');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
