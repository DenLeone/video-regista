// 🛟 I quattro motivi per cui 8 giri su 21 si sono fermati tra il 26 e il 28/12, con dati finti: pagina oltre 40 parole, un solo rilievo, ricerca rifiutata, link illeggibile.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chiediScaletta, leggiTesto, slideSola, testoMancante } from './genera.mjs';

const DECK = (testo2 = 'Per sentire un disco dovevi sederti lì. Le radio portatili avevano un solo altoparlante e la stazione la sceglieva qualcun altro.') => ({
  slug: 'Walkman', perche_fermarsi: 'La musica stava chiusa in salotto e un registratore senza microfono l\'ha portata in strada.', promessa: 'Perché il Walkman ha cambiato il modo di ascoltare musica.', tesi: 'Nel 1979 Sony mise due prese cuffie su un registratore senza microfono.', fonte: 'Sony, 1979', hashtag: ['#walkman', '#sony', '#cassette'],
  slide: [
    { layout: 'copertina', titolo: 'Il Walkman porta la musica fuori casa' },
    { layout: 'testo', passo: 'come si ascoltava prima', titolo: 'Lo stereo stava in salotto', testo: testo2 },
    { layout: 'dato', passo: 'quanto costava provarci', numero: '150 $', titolo: 'Il prezzo del primo modello', testo: 'Mezzo stipendio di uno studente.' },
    { layout: 'chiusura', titolo: 'Ascoltare è diventato un gesto privato', testo: 'Ogni paio di cuffie in metropolitana viene da quella musica in tasca.' },
  ] });
const LUNGO = 'Per sentire un disco dovevi sederti lì accanto al mobile di famiglia. Le radio portatili avevano un solo altoparlante e la stazione la sceglieva quasi sempre qualcun altro, di solito il fratello maggiore, mentre tu aspettavi con pazienza la canzone che ti piaceva davvero.';
const CORTO = 'Per sentire un disco dovevi sederti lì. Le radio portatili avevano un solo altoparlante e la stazione la sceglieva qualcun altro.';
const SI = { promessa_mantenuta: true }, NO = { promessa_mantenuta: true, fuori_filo: [{ slide: 4, motivo: 'parla d\'altro' }] };
const gira = async (risposte, opz = {}) => {
  const prompt = [], vero = console.log; console.log = () => {};
  const gemini = async (p) => { prompt.push(p); const r = risposte.shift(); if (r instanceof Error) throw r; return structuredClone(r); };
  try { return { prompt, s: await chiediScaletta('Walkman', '', { env: {}, tentativi: 1, gemini, ...opz }) }; } catch (e) { return { prompt, e }; } finally { console.log = vero; }
};

test('oltre 40 parole: si accorcia solo quella pagina, si ricontrolla e il giro va avanti', async () => {
  const { s, prompt, e } = await gira([DECK(LUNGO), { testo: CORTO, titolo: 'Un titolo che non va preso' }, SI]);
  assert.ifError(e); assert.equal(prompt.length, 3);
  assert.match(prompt[1], /il testo è di 4\d parole, il massimo è 40/); assert.doesNotMatch(prompt[1], /Mezzo stipendio/, 'le altre pagine non ci sono nemmeno');
  assert.equal(s.slide[1].testo, CORTO); assert.equal(s.slide[1].titolo, 'Lo stereo stava in salotto');
  assert.deepEqual([s.slide.length, s.revisore], [4, 'ok'], 'il revisore la rilegge comunque');
});

test('oltre 40 parole: accorciata male o Gemini muto = vale ancora la regola, mai una pagina troppo lunga', async () => {
  for (const r of [{ testo: LUNGO }, new Error('muto')]) {
    const { e } = await gira([DECK(LUNGO), r, null]); // null = nemmeno la correzione mirata riesce
    assert.match(e.message, /non valida dopo 1 tentativi/); assert.match(e.errori[0], /testo di 4\d parole/);
  }
  const cifra = LUNGO.replace('di famiglia', 'del 1965'), { e } = await gira([DECK(cifra), { testo: CORTO }, null]);
  assert.match(e.errori[0], /testo di 4\d parole/, 'una cifra persa non è un accorciamento');
});

test('un solo rilievo del revisore: si riscrive quella slide, le altre restano identiche e il revisore rilegge', async () => {
  const nuovo = 'Dopo il 1979 la musica si ascolta da soli, camminando.';
  const { s, prompt, e } = await gira([DECK(), NO, { titolo: 'Ascoltare è diventato un gesto privato', testo: nuovo, layout: 'copertina' }, SI]);
  assert.ifError(e); assert.equal(prompt.length, 4);
  assert.match(prompt[2], /tranne la slide 4 di 4[\s\S]*fuori filo: parla d'altro/);
  assert.deepEqual([s.slide[3].testo, s.slide[3].layout, s.slide[1].testo, s.revisore], [nuovo, 'chiusura', CORTO, 'ok']);
  assert.deepEqual(s.tentativi.map((x) => x.tentativo), [1, 2]);
});

test('correzione mirata: una volta sola, mai senza rilettura e solo se la slide è una', async () => {
  const slide = { testo: 'Un\'altra frase vera sulla musica in tasca.' };
  const ancora = await gira([DECK(), NO, slide, NO, slide, SI]);
  assert.match(ancora.e.message, /dopo 1 tentativi e una correzione mirata/); assert.equal(ancora.prompt.length, 4);
  const muto = await gira([DECK(), NO, slide, {}]);
  assert.match(muto.e.errori[0], /non ha riletto/);
  const due = await gira([DECK(), { promessa_mantenuta: true, fuori_filo: [{ slide: 2, motivo: 'a' }, { slide: 4, motivo: 'b' }] }, slide, SI]);
  assert.equal(due.prompt.length, 2); assert.equal(due.e.errori.length, 2);
  assert.equal(slideSola(['la chiusura ripete la slide 2: x'], 5), 5);
  assert.equal(slideSola(['slide 3: x', 'slide 3: y'], 5), 3);
  assert.equal(slideSola(['slide 3: x', 'didascalia: y'], 5), 0);
  assert.equal(slideSola([], 5), 0);
});

const RIGA = 'Il Comune sposta il mercato in piazza Inventata. ', MESSAGGIO = `Borgofinto, il mercato cambia piazza\n${RIGA.repeat(40)}`;
test('il testo di Denis: titolo dalla prima riga, link tolti, fonte solo se la scrive lui', () => {
  const a = leggiTesto(`https://gazzettafinta.it/a\n${MESSAGGIO}\nFonte: Gazzetta Finta, 21 dicembre 2026`);
  assert.deepEqual([a.titolo, a.fonte, a.avvisi.length], ['Borgofinto, il mercato cambia piazza', 'Gazzetta Finta, 21 dicembre 2026', 1]);
  assert.doesNotMatch(a.testo, /http|Fonte:/);
  assert.equal(leggiTesto(MESSAGGIO).fonte, ''); assert.equal(leggiTesto(`${MESSAGGIO}\nFonte: https://gazzettafinta.it/a`).fonte, '');
  const tanto = leggiTesto(RIGA.repeat(600)); assert.equal(tanto.testo.length, 20000); assert.match(tanto.avvisi[1], /ho usato i primi 20000/);
  assert.match(leggiTesto('x'.repeat(4090)).avvisi[1], /limite di un messaggio di Telegram/);
});

test('testo assente, corto o solo un link: si dice cosa manca, senza scrivere niente del messaggio', () => {
  for (const [x, m] of [['', /nessun testo/], ['https://gazzettafinta.it/segreto', /i link non si usano più/], ['Il mercato di Borgofinto', /troppo corto, 24 caratteri/]]) {
    const { perche, testo } = leggiTesto(x); assert.match(perche, m); assert.equal(testo, undefined);
    assert.match(testoMancante(perche), /almeno 600 caratteri/); assert.doesNotMatch(testoMancante(perche), /gazzettafinta|Borgofinto|errore/);
  }
});
