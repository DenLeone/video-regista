import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAYOUT, LIMITI, PAROLE_VIETATE, TEMA, captionCarosello, domandaChiusa, domandaSiNo, markdownHtml, paroleVietate, pulisciHashtag, senzaMarkdown, validaCaptionReel } from './tema.ts';

test('blackden-v1: palette, font e limiti bloccati', () => {
  assert.equal(TEMA.nome, 'blackden-v1');
  assert.equal(TEMA.colori.fondo, '#141416');
  assert.equal(TEMA.colori.testo, '#F4F1EA');
  assert.equal(TEMA.colori.oro, '#F5B041');
  assert.equal(TEMA.colori.ardesia, '#7FA6C9');
  assert.equal(TEMA.grana, 0.09);
  assert.deepEqual([...LAYOUT], ['copertina', 'dato', 'ritaglio', 'verdetto']);
  assert.ok(!LAYOUT.includes('panorama'));
  assert.deepEqual([LIMITI.slideMin, LIMITI.slideMax, LIMITI.pagineMax, LIMITI.paroleTesto, LIMITI.caratteriCaption], [5, 6, 6, 40, 600]);
  assert.deepEqual([LIMITI.caratteriCaptionReelMin, LIMITI.caratteriCaptionReelMax, LIMITI.hashtag], [200, 350, 5]);
});

test('parole vietate: tutte e 22, con le varianti; «pazzesco» solo in GOD MODE', () => {
  assert.equal(PAROLE_VIETATE.length, 22);
  for (const p of PAROLE_VIETATE) assert.deepEqual(paroleVietate(`Ecco: ${p}.`), [p], p);
  assert.deepEqual(paroleVietate('Una foto ICONICA e leggendarie imprese'), ['iconico', 'leggendario']);
  assert.deepEqual(paroleVietate('Una cosa pazzesca'), ['pazzesco']);
  assert.deepEqual(paroleVietate('Una cosa pazzesca', { serie: 'GOD MODE' }), []);
  assert.deepEqual(paroleVietate('Allora, vediamo'), ['allora']);
  assert.deepEqual(paroleVietate('Le allorali e i trionfanti'), [], 'parole intere, non pezzi');
});

test('Markdown → HTML: mai asterischi letterali', () => {
  assert.equal(markdownHtml('Un **dato** e un *corsivo* <b>'), 'Un <strong>dato</strong> e un <em>corsivo</em> &lt;b&gt;');
  assert.equal(markdownHtml('Spaiato * e **rotto'), 'Spaiato  e rotto');
  assert.equal(senzaMarkdown('**150 $** e *ieri* *'), '150 $ e ieri ');
});

test('hashtag mirati: puliti, senza doppioni né generici', () => {
  assert.deepEqual(pulisciHashtag(['#Sony Walkman', 'sony', '#viral', '#FYP', '#perte', '#content', '#sony', 'Città']), ['#sonywalkman', '#sony', '#citta']);
  assert.deepEqual(pulisciHashtag('#a, #b #a'), ['#a', '#b']);
});

test('domande: bivio per i caroselli, sì/no anche per i Reel, mai aperte', () => {
  assert.ok(domandaChiusa('Walkman o smartphone?'));
  assert.ok(!domandaChiusa('Cosa ne pensate?'));
  assert.ok(!domandaChiusa('Walkman o smartphone? E tu?'));
  assert.ok(domandaSiNo('Lo compreresti?'));
  assert.ok(!domandaSiNo('Cosa ne pensate?'));
  assert.ok(!domandaSiNo('Perché succede?'));
});

test('caption carosello «Parte 2»: 5 righe, ≤ 600 caratteri', () => {
  const c = captionCarosello({ tesi: 'Starlink costa **troppo**.', numero: '45 € al mese', domanda: 'Lo paghi o resti con la fibra?', fonte: 'Fonte: AGCOM, 2026', hashtag: ['#starlink', '#internet', '#viral', '#satelliti', '#fibra', '#musk', '#extra'] });
  assert.deepEqual(c.split('\n'), ['Ieri il reel, oggi le prove. Starlink costa troppo.', '45 € al mese', 'Lo paghi o resti con la fibra?', 'Fonte: AGCOM, 2026', '#starlink #internet #satelliti #fibra #musk']);
  assert.ok(c.length <= LIMITI.caratteriCaption);
});

test('caption Reel: 200–350 caratteri, 5 hashtag mirati, chiude con una domanda chiusa', () => {
  const corpo = 'Questa skill gratuita ti scrive i test al posto tuo in trenta secondi, e funziona davvero anche su un progetto vecchio che nessuno tocca da anni. Il comando è nel video, copialo e provalo subito.';
  const tag = '#claudecode #programmazione #ai #sviluppo #github';
  const buona = `${corpo}\nLa useresti?\n${tag}`;
  assert.ok(buona.length >= 200 && buona.length <= 350, String(buona.length));
  assert.deepEqual(validaCaptionReel(buona), []);
  assert.match(validaCaptionReel('Corta? #a').join(), /9 caratteri[\s\S]*esattamente 5 hashtag/);
  assert.match(validaCaptionReel(`${corpo}\nFatemi sapere cosa ne pensate.\n${tag}`).join(), /domanda chiusa[\s\S]*fatemi sapere/);
  assert.match(validaCaptionReel(`${corpo}\nLa useresti?\n#viral #fyp #ai #sviluppo #github`).join(), /generici vietati: #viral #fyp/);
  assert.match(validaCaptionReel(buona, { sponsorizzato: true }).join(), /#adv va per primo/);
  assert.match(validaCaptionReel(buona, { carosello: true }).join(), /le prove nel carosello di domani/);
  const conCarosello = `${corpo}\nLa useresti?\nLe prove nel carosello di domani.\n${tag}`;
  assert.deepEqual(validaCaptionReel(conCarosello, { carosello: true }), []);
  assert.deepEqual(validaCaptionReel(`#adv ${buona}`.slice(0, 350), { sponsorizzato: true }), []);
});
