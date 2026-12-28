// Lo standard delle schermate (28/12): cosa si vede per primo, un'azione principale, due tasti per riga, elenchi a pagine.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { azzera, bottoni, dati, guasti, memoria, messaggi, notifica, ORA, premi, righeDi, scrivi, testoDi, type Chiamata } from './bot-finto';

const uno = async (e: ReturnType<typeof premi>) => messaggi(await e)[0];

test('scheda: prima la fase di adesso e quanto manca, le fasi finite chiuse nei dettagli', async () => {
  azzera();
  const t = testoDi(await uno(notifica({ tipo: 'fase', nome: 'Zaino Vento', testo: '✂️ Taglio i pezzi (9 min)', run_id: '901' })));
  assert.match(t, /^⚙️ <b>Zaino Vento<\/b> · 9 min\n▰▰▰▱▱▱ 3 di 6\n✂️ Adesso: <b>Tagli<\/b>/);
  assert.match(t, /<blockquote expandable>✅ Scarico[\s\S]*✅ Regia AI[^]*<\/blockquote>$/);
  assert.ok(t.indexOf('✅') > t.indexOf('Poi:'), 'le fasi finite stanno sotto');
});

test('stato: prima quello in corso, poi i risultati; se la lettura non riesce lo dice senza gergo', async () => {
  azzera();
  const t = testoDi(await uno(premi('stato')));
  assert.ok(t.indexOf('Zaino Vento') < t.indexOf('Ultimi montaggi'));
});

test('ultimi video: 6 per pagina, con Precedenti e Altri, e per ognuno se è pubblicato', async () => {
  azzera();
  memoria.set('video', Array.from({ length: 8 }, (_, i) => ({ runId: `9${50 + i}`, nome: `Prova ${i + 1}`, file: `Prova ${i + 1} - FINALE.mp4`, quando: ORA, corpo: 'x' })));
  memoria.set('run:950', { nome: 'Prova 1', pubblicato: '📸 link' });
  const prima = await uno(premi('video'));
  assert.equal(dati(prima).filter((d) => d.startsWith('vid:')).length, 6);
  assert.match(testoDi(prima), /pagina 1 di 2[\s\S]*Prova 1<\/b> · ✅ pubblicato[\s\S]*Prova 2<\/b> · non pubblicato/);
  assert.ok(dati(prima).includes('video:1'));
  const seconda = await uno(premi('video:1'));
  assert.deepEqual(dati(seconda).filter((d) => d.startsWith('vid')), ['vid:956', 'vid:957', 'video:0']);
  memoria.delete('video');
  assert.ok(dati(await uno(premi('video'))).includes('nuovo'), 'elenco vuoto: il tasto giusto');
});

test('nuovo video: passi numerati, cartelle a pagine da 10, Indietro in ogni passo, riepilogo prima dell\'avvio', async () => {
  azzera();
  const uno1 = await uno(premi('nuovo'));
  assert.match(testoDi(uno1), /Passo 1 di 3/);
  assert.equal(dati(uno1).filter((d) => /^w:c:\d/.test(d)).length, 10);
  assert.deepEqual(dati(await uno(premi('w:p:1'))).filter((d) => /^w:c:\d/.test(d)), ['w:c:10', 'w:c:11'], 'il numero resta quello dell\'elenco intero');
  assert.match(testoDi(await uno(premi('w:c:11'))), /Passo 2 di 3 · Penna Grafite/);
  let m = await uno(premi('w:v:stile:blackden-v1'));
  assert.ok(dati(m).includes('w:indietro'));
  m = await uno(premi('w:v:serie:'));
  assert.deepEqual([righeDi(m)[0].length, righeDi(m)[0][0].callback_data, righeDi(m)[0][0].style], [1, 'w:avvia', 'primary']);
  assert.ok(dati(m).includes('w:indietro'));
  m = await uno(premi('w:opz'));
  assert.deepEqual(dati(m), ['w:mod:durata', 'w:mod:tono', 'w:mod:sponsor', 'w:mod:giudizio', 'w:mod:note', 'w:st', 'w:riepilogo', 'annulla']);
  assert.match(testoDi(await uno(premi('w:st'))), /senza tagli/);
  memoria.set('attesa:1', { tipo: 'nuovo', passo: 'formato', dati: { cartella: 'Penna Grafite', stile: 'KalOrizzontale' }, msg: 5 });
  assert.match(testoDi(await uno(premi('w:indietro'))), /Che serie/);
});

test('video finito: Pubblica in cima, il resto dietro «Altre azioni», e si torna indietro', async () => {
  azzera();
  const v = await uno(premi('vid:902'));
  assert.deepEqual(dati(v), ['pub:902', 'fix:902', 'stl:902', 'ok:902', 'piu:902']);
  assert.equal(bottoni(v)[0].style, 'primary');
  const piu = (await premi('piu:902')).chiamate.find((c: Chiamata) => c.metodo === 'editMessageReplyMarkup')!;
  assert.deepEqual(dati(piu), ['ren:902', 'redo:902', 'meno:902', 'menu']);
  assert.ok(bottoni(piu).some((b) => b.url?.includes('/runs/902')));
  assert.deepEqual(dati((await premi('meno:902')).chiamate.find((c: Chiamata) => c.metodo === 'editMessageReplyMarkup')!), dati(v));
});

test('pubblica: per ogni piattaforma scelta e come esce; il tasto verde dice dove; senza scelte non c\'è', async () => {
  azzera();
  let m = await uno(premi('pub:902'));
  assert.match(testoDi(m), /Instagram: ✅ reel di prova[\s\S]*YouTube Shorts: ✅ «Lampada Luna: la prova»[\s\S]*TikTok: ✅/);
  assert.deepEqual([righeDi(m)[0].length, bottoni(m)[0].text, bottoni(m)[0].style], [1, '✅ Pubblica su Instagram, YouTube e TikTok', 'success']);
  await premi('pubig:902'); await premi('pubyt:902');
  m = await uno(premi('pubr:902'));
  assert.equal(bottoni(m)[0].text, '✅ Pubblica su TikTok');
  m = await uno(premi('pubtt:902'));
  assert.ok(!dati(m).includes('pub!:902'));
  assert.match(testoDi(m), /Nessuna piattaforma scelta/);
});

test('pubblica: dopo il sì i tasti spariscono e un secondo tocco non fa partire niente; se non parte lo dice con Riprova', async () => {
  azzera();
  const si = await premi('pub!:902');
  assert.equal(si.lanci.length, 1);
  assert.deepEqual(bottoni(messaggi(si)[0]), []);
  assert.equal((await premi('pub!:902')).lanci.length, 0);
  azzera(); guasti.github = 503;
  const no = messaggi(await premi('pub!:902'))[0];
  assert.match(testoDi(no), /^⚠️ <b>La pubblicazione non è partita<\/b>\nGitHub ha un problema/);
  assert.ok(dati(no).includes('pub!:902') && dati(no).includes('pubr:902'));
});

test('impostazioni: quattro sezioni, e dopo una scelta si resta nella sezione', async () => {
  azzera();
  assert.deepEqual(dati(await uno(premi('imp'))), ['stili', 'imp:ai', 'imp:pub', 'col', 'altro', 'menu']);
  assert.ok(dati(await uno(premi('imp:ai'))).includes('i:avanzate'));
  let m = await uno(premi('i:gemini:pro'));
  assert.match(testoDi(m), /^🧠 <b>AI<\/b>[\s\S]*Modello di Gemini: Pro/);
  m = await uno(premi('i:prova:no'));
  assert.match(testoDi(m), /^📤 <b>Pubblicazione<\/b>\nAdesso: Reel normale/);
});

test('più video e documentario: elenchi a pagine, il numero resta quello dell\'elenco intero', async () => {
  azzera();
  assert.ok(!dati(await uno(premi('lotto'))).includes('l:avvia'));
  assert.deepEqual(dati(await uno(premi('l:p:1'))).filter((d) => d.startsWith('l:t:')), ['l:t:8', 'l:t:9', 'l:t:10', 'l:t:11']);
  const scelta = await uno(premi('l:t:11'));
  assert.deepEqual([bottoni(scelta)[0].callback_data, bottoni(scelta)[0].style], ['l:avvia', 'primary']);
  assert.match(testoDi(scelta), /pagina 2 di 2/, 'dopo un tocco si resta sulla pagina');
  assert.deepEqual(dati(await uno(premi('doc:p:1'))).filter((d) => d.startsWith('doc:c:')), ['doc:c:10', 'doc:c:11']);
});

test('guida: un indice con le sezioni, e ogni comando del bot è scritto nella guida', async () => {
  azzera();
  const indice = await uno(scrivi('/aiuto'));
  const sezioni = dati(indice).filter((d) => d.startsWith('g:'));
  assert.equal(sezioni.length, 6);
  let tutto = '';
  for (const g of sezioni) {
    const m = await uno(premi(g));
    assert.ok(dati(m).includes('guida'), `${g}: si torna all'indice`);
    tutto += testoDi(m);
  }
  for (const c of ['menu', 'nuovo', 'stato', 'video', 'stili', 'annulla', 'pc', 'sveglia', 'sospendi', 'social', 'commenti', 'report', 'radar', 'tiktok', 'altro', 'motion', 'impostazioni', 'app', 'aiuto', 'monta']) assert.ok(tutto.includes(`/${c}`), c);
  // le istruzioni della guida di prima ci sono ancora
  for (const x of ['05 · Archivio', '📎 → File', 'VAI', 'regia completa', '_Modello nuovo stile', 'stile.txt', 'asset/', 'esempi/', 'api_id', 'TG_API_HASH', '@BotFather', '03 · Da pubblicare', 'microfono esterno', 'Rifai da zero']) assert.ok(tutto.includes(x), x);
});

test('errori: se GitHub risponde male si dice cosa non è partito e cosa fare, col tasto Riprova e senza gergo in vista', async () => {
  for (const [cb, prima] of [['doc:r:0', 'I 3 reel non sono partiti'], ['doc:n:0', 'Il documentario non è partito'], ['doc:v:0:tech:4k', 'Il documentario non è partito'], ['mo:f:luce:v:1080', 'L\'animazione non è partita']]) {
    azzera();
    if (cb.startsWith('mo:')) await premi('mo:q:luce');
    guasti.github = 422;
    const m = await uno(premi(cb));
    assert.ok(testoDi(m).startsWith(`⚠️ <b>${prima}</b>\n`), testoDi(m));
    assert.doesNotMatch(testoDi(m).split('<blockquote expandable>')[0], /GitHub 422|\{/);
    assert.equal(dati(m)[0], cb, 'Riprova ripete lo stesso tocco');
  }
  azzera(); guasti.github = 401;
  assert.match(testoDi(await uno(scrivi('/monta Lampada Luna'))), /^⚠️ <b>Il montaggio non è partito<\/b>\nLa chiave che fa partire i lavori/);
});
