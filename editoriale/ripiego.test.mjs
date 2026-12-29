// 💸 I testi già pagati non si buttano (29/12): finiti i tentativi esce la bozza migliore, e il lasciapassare dei fatti resta com'era. Dati finti.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chiediScaletta } from './genera.mjs';
import { affermazioni, diFatto, togliFrasi } from './scrittura.mjs';
import { avvisoRiserve, motivoBlocco, verificaFatti } from './verifica.mjs';

const VERA = 'Il Walkman di Sony esce nel 1979 a 150 dollari e non ha il microfono.', FONTI = `[Articolo: Gazzetta Finta, 2026-12-21]\n${VERA} Nel 1979 le radio portatili hanno un solo altoparlante.`;
const FALSA = 'Tutti i genitori lo odiavano da subito.';
const deck = () => ({
  slug: 'Walkman', perche_fermarsi: 'Un registratore senza microfono ha portato la musica in strada.', promessa: 'Perché il Walkman ha cambiato il modo di ascoltare musica.', tesi: 'Nel 1979 Sony mise due prese cuffie su un registratore senza microfono.', fatti: 'Costava 150 dollari.', fonte: 'x', hashtag: ['#walkman'],
  slide: [
    { layout: 'copertina', titolo: 'Il Walkman porta la musica fuori casa' },
    { layout: 'testo', passo: 'come si ascoltava prima', titolo: 'Lo stereo stava in salotto', testo: `Per sentire un disco dovevi sederti lì. ${FALSA}` },
    { layout: 'dato', passo: 'quanto costava provarci', numero: '150 $', titolo: 'Il prezzo del primo modello', testo: 'Mezzo stipendio di uno studente.' },
    { layout: 'chiusura', titolo: 'Ascoltare è diventato un gesto privato', testo: 'Ogni paio di cuffie in metropolitana viene da quella musica in tasca.' },
  ] });
// un Gemini finto: `male` = frasi che dicono di più della fonte, `inventata` = frasi con una citazione che non esiste; vale per il revisore e per la seconda domanda
const finto = ({ male = [], inventata = [], parere = {}, muoreA = 99, d = deck() } = {}) => {
  const c = { scritte: 0, riprove: 0 };
  const gemini = async (p) => {
    if (/FRASI DA PROVARE/.test(p)) {
      if (!/Sei il revisore/.test(p)) c.riprove++;
      const righe = [...p.split('FRASI DA PROVARE')[1].split('FONTE (')[0].matchAll(/^(\d[a-z])\. (?:\[domanda\] )?(.+)$/gm)];
      return { promessa_mantenuta: true, ...parere, prove: righe.map(([, id, t]) => ({ id, fonte: inventata.some((x) => t.includes(x)) ? 'Una frase che nessuno ha mai scritto qui' : VERA, regge: !male.some((x) => t.includes(x)) })) };
    }
    if (/è approvato tranne la slide/.test(p)) return null;
    if (++c.scritte >= muoreA) throw new Error('muto');
    return structuredClone(d);
  };
  return { c, gemini };
};
const gira = async (f, opz = {}) => {
  const vero = console.log, righe = []; console.log = (...x) => righe.push(x.join(' '));
  try { return { righe, s: await chiediScaletta('Walkman', '', { env: {}, articolo: true, fonti: FONTI, tentativi: 2, ripiego: true, gemini: f.gemini, ...opz }) }; } catch (e) { return { righe, e }; } finally { console.log = vero; }
};
const LETTA = 'Gazzetta Finta, 21 dicembre 2026';
const verifica = (s, chiedi) => { s.slide.at(-1).fonte = LETTA; return verificaFatti({ scaletta: s, caption: `${s.tesi}\n\n${s.fatti}\n\nFonte: ${LETTA}`, fonti: FONTI, fonteLetta: LETTA, aperti: s.aperti, chiedi }); };
const mai = async () => { throw new Error('Gemini non va chiamato'); };

test('restano solo rilievi di gusto: il carosello esce con le riserve scritte, e i fatti sono verificati', async () => {
  const { s, e, righe } = await gira(finto({ parere: { fuori_filo: [{ slide: 3, motivo: 'segreto' }] } }));
  assert.ifError(e);
  assert.deepEqual([s.revisore, s.aperti, s.riserve, s.tolte], ['non superato', [], ['slide 3: fuori filo: segreto'], []]);
  assert.equal(s.tentativi.length, 2);
  assert.deepEqual((await verifica(s, mai)).motivi, []);
  assert.ok(!righe.join('\n').includes('segreto'), 'log pubblico: solo conteggi');
  assert.match(avvisoRiserve(s.riserve), /Non parte da solo[\s\S]*pagina 3: fuori filo/);
});

test('una frase dice più della fonte: si toglie quella, il resto è identico e verificato', async () => {
  const { s, e } = await gira(finto({ male: [FALSA] }));
  assert.ifError(e);
  assert.deepEqual([s.tolte, s.aperti], [[FALSA], []]);
  assert.equal(s.slide[1].testo, 'Per sentire un disco dovevi sederti lì.');
  assert.equal(s.slide[2].testo, 'Mezzo stipendio di uno studente.');
  assert.deepEqual((await verifica(s, mai)).motivi, []);
});

test('il fatto sbagliato è nel titolo: niente errore, ma non si pubblica nemmeno se un secondo parere lo promuove', async () => {
  const { s, e } = await gira(finto({ male: ['Lo stereo stava in salotto'] }));
  assert.ifError(e);
  assert.equal(s.aperti.length, 1); assert.match(s.aperti[0], /^slide 2: dice più della fonte/);
  const v = await verifica(s, async (p) => finto().gemini(p));
  assert.equal(v.esito, 'non verificato'); assert.equal(v.motivi[0].dove, 'pagina 2');
  assert.match(motivoBlocco({ esito: 'ok', verifica: v }), /fatti non verificati/);
});

test('citazione che nella fonte non c\'è: si scopre prima delle foto e si può ancora correggere', async () => {
  const f = finto({ inventata: [FALSA] }), { s, e } = await gira(f);
  assert.ifError(e);
  assert.equal(f.c.riprove, 2); assert.equal(f.c.scritte, 2, 'torna a chi scrive come rilievo');
  assert.deepEqual(s.tolte, [FALSA]);
  assert.deepEqual((await verifica(s, mai)).motivi, []);
});

test('Gemini si ferma a metà: si tiene la bozza già letta; senza nessuna bozza l\'errore resta', async () => {
  const no = { fuori_filo: [{ slide: 3, motivo: 'x' }] };
  const { s } = await gira(finto({ parere: no, muoreA: 2 }), { tentativi: 7 });
  assert.equal(s.revisore, 'non superato'); assert.equal(s.tentativi.length, 1);
  assert.match((await gira(finto({ muoreA: 1 }))).e.message, /muto/);
  assert.match((await gira(finto({ parere: no }), { ripiego: false })).e.message, /non valida dopo 2 tentativi/, 'chi non conosce le riserve ha l\'errore di prima');
});

test('di gusto è solo ciò che sta nell\'elenco: il testo citato non inganna, tutto il resto è un fatto', () => {
  for (const x of ['slide 3: fuori filo: x', 'la chiusura ripete la slide 2: x', 'slide 1: copertina che non ferma nessuno: x', 'la promessa della copertina non è mantenuta: x']) assert.equal(diFatto(x), false, x);
  for (const x of ['slide 3: dice più della fonte: «slide 3: fuori filo: x»', 'slide 1: più largo della fonte: x', 'didascalia: non torna con la fonte: x', 'slide 2: interesse taciuto di Y: z', 'slide 2: possibilità data per certa: x', 'mai visto']) assert.equal(diFatto(x), true, x);
  const s = { slide: [{ titolo: 'a' }], fatti: 'Prima frase vera qui. Seconda frase falsa qui.' };
  const r = togliFrasi(s, ['didascalia: non è nella fonte: «Seconda frase falsa qui.»: x', 'didascalia: dice più della fonte: «Seconda frase falsa qui.»: y', 'slide 9: non è nella fonte: «boh»: x']);
  assert.deepEqual([r.s.fatti, r.tolte.length, r.aperti.length], ['Prima frase vera qui.', 1, 1]);
  assert.equal(affermazioni(s).length, 3, 'l\'originale non cambia');
});
