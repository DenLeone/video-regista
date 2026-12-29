// 🔒 Il lasciapassare per Instagram (24/12): un post era uscito con un «91%» mai scritto da nessuno e una fonte mai aperta.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { affermazioni, attribuzioniFuoriFonte, citazioneTrovata, datiFuoriFonte, numeriSenzaRiscontro } from './scrittura.mjs';
import { avvisoNonVerificato, elencoMotivi, motivoBlocco, verificaFatti } from './verifica.mjs';
import { decidi } from './pubblica-ig.mjs';
import { nuovoQa, segnaVerifica } from './qa.mjs';
import { chiediScaletta, inviaAnteprima } from './genera.mjs';

const TESTO = 'Mistral ha pubblicato Mistral 5 Flash il 17 dicembre. Costa 0,21 dollari per milione di token in ingresso. Il modello è disponibile da subito per tutti gli sviluppatori.';
const FONTI = `[Articolo: Il Post, 2026-12-21]\nTitolo: Mistral 5 Flash è uscito\n${TESTO}`, LETTA = 'Il Post, 21 dicembre 2026';
const buona = (x = {}) => ({ slide: [{ layout: 'copertina', titolo: 'Mistral 5 Flash costa 0,21 dollari' }, { layout: 'testo', titolo: 'Subito per tutti', testo: 'Il modello è disponibile da subito per tutti gli sviluppatori.' }, { layout: 'chiusura', titolo: 'Un modello da pochi centesimi', fonte: LETTA }], tesi: 'Mistral ha pubblicato Mistral 5 Flash.', fatti: 'Costa 0,21 dollari per milione di token.', ...x });
const CAPTION = `Mistral ha pubblicato Mistral 5 Flash.\n\nCosta 0,21 dollari per milione di token.\n\nFonte: ${LETTA}\n\n#ai`;
const provate = (s) => ({ ...s, prove: affermazioni(s).map(({ slide, testo }) => ({ slide, testo, fonte: 'x', regge: true, trovata: true })) });
const mai = async () => { throw new Error('Gemini non va chiamato'); };
const verifica = (s, x = {}) => verificaFatti({ scaletta: s, caption: CAPTION, fonti: FONTI, fonteLetta: LETTA, chiedi: mai, ...x });
const motivi = (v) => v.motivi.map((m) => `${m.tipo} ${m.dove}: ${m.testo}`);

test('numeri: si blocca solo quello che la fonte non scrive', () => {
  assert.deepEqual(numeriSenzaRiscontro('riducendo del **91%** i costi', FONTI), ['91%']);
  assert.deepEqual(numeriSenzaRiscontro('Il 21% dei costi', 'Sono 21 aziende.'), ['21%'], 'una percentuale non nasce da un conteggio');
  for (const [t, f] of [['5.000 posti e 5mila euro', '5,000 seats'], ['1,2 miliardi', '$1.2 billion'], ['1.200 milioni', '1,2 miliardi'], ['44 modelli', 'forty and 44 models'], ['18 aziende', 'eighteen companies'], ['dal 20 al 30%', 'between 20 and 30 percent'],
    ['3 porte e 2 cavi', 'ha USB-C e cavo'], ['Opus 5.6', 'Claude Opus 5.6'], ['Uscito venerdì 18 dicembre 2026', FONTI], ['il 26%', 'il 26 per cento']]) assert.deepEqual(numeriSenzaRiscontro(t, f), [], t);
  assert.deepEqual(numeriSenzaRiscontro('Uscito il 3 marzo 2024', FONTI), ['2024']);
});

test('fonti citate: solo quelle che l\'articolo nomina', () => {
  for (const t of ['Secondo Artificial Analysis i modelli sono tanti', 'I dati di Artificial Analysis', 'Fonte: Artificial Analysis, dicembre 2026', 'contati da Artificial Analysis']) assert.deepEqual(attribuzioniFuoriFonte(t, FONTI), ['Artificial Analysis'], t);
  for (const t of ['Secondo Il Post costa poco', 'Il secondo Natale senza regali', 'secondo gli sviluppatori', 'I dati di Mistral']) assert.deepEqual(attribuzioniFuoriFonte(t, FONTI), [], t);
  assert.match(datiFuoriFonte({ slide: [{ titolo: 'Taglio del 91%', testo: 'Secondo BeevR.' }] }, FONTI).join(' '), /numero «91%».*«BeevR» è citato come fonte/, 'chi scrive lo sa subito e può correggere');
});

test('verificato: tutto provato, fonte giusta, nessuna chiamata a Gemini', async () => {
  const v = await verifica(provate(buona()));
  assert.deepEqual([v.esito, v.motivi, v.fonte.letta, v.fonte.citata], ['verificato', [], LETTA, LETTA]);
  assert.equal(v.frasi.provate, v.frasi.totale); assert.equal(motivoBlocco({ esito: 'ok', verifica: v }), '');
});

test('il post del 24/12: ogni invenzione è nominata, anche se il revisore l\'aveva promossa', async () => {
  const s = buona({ fatti: 'Costi giù fino al 91%.' });
  s.slide[1] = { layout: 'testo', titolo: 'Prezzi giù del 91%', testo: 'Lo dicono i dati di Artificial Analysis.' }; s.slide[2].fonte = 'Artificial Analysis, dicembre 2026';
  const v = await verifica(provate(s), { caption: 'Costi giù fino al 91%.\n\nFonte: Artificial Analysis, dicembre 2026' }), m = motivi(v);
  assert.equal(v.esito, 'non verificato');
  for (const x of ['attribuzione pagina 3: Artificial Analysis, dicembre 2026', 'attribuzione didascalia: Artificial Analysis, dicembre 2026', 'numero pagina 2: 91%', 'attribuzione pagina 2: Artificial Analysis', 'numero didascalia: 91%']) assert.ok(m.includes(x), `${x} in ${m.join(' | ')}`);
});

test('testo cambiato dopo il controllo: si riprova solo quella frase', async () => {
  const s = provate(buona()); s.slide[1].testo = 'È disponibile da subito per tutti.';
  let visto = '';
  const si = await verifica(s, { chiedi: async (p) => { visto = p; return { prove: [{ id: '2b', fonte: 'Il modello è disponibile da subito per tutti gli sviluppatori.', regge: true }] }; } });
  assert.equal(si.esito, 'verificato'); assert.match(visto, /2b\. È disponibile/); assert.doesNotMatch(visto, /1a\./);
  const no = await verifica(s, { chiedi: async () => ({ prove: [{ id: '2b', fonte: 'Il modello è disponibile da subito per tutti gli sviluppatori.', regge: false }] }) });
  assert.match(no.motivi[0].perche, /l'articolo dice: «Il modello/);
  const falsa = await verifica(s, { chiedi: async () => ({ prove: [{ id: '2b', fonte: 'Una frase che nessuno ha mai scritto da nessuna parte', regge: true }] }) });
  assert.match(falsa.motivi[0].perche, /a sostegno nell'articolo non c'è/);
  const muto = await verifica(s, { chiedi: async () => { throw new Error('429'); } });
  assert.deepEqual([muto.esito, muto.motivi[0].perche], ['non verificato', 'nessuno l\'ha confrontata con l\'articolo']);
  assert.match(avvisoNonVerificato(muto), /Gemini non ha risposto.*stesso testo/); assert.match(avvisoNonVerificato(no), /Rimanda il testo con dentro anche questi dati/);
});

test('nome inventato nella didascalia o in un\'etichetta: fermato come nelle slide', async () => {
  const s = buona({ tesi: 'OpenAI ha pubblicato Mistral 5 Flash.' }); s.slide[1].etichetta = 'secondo xAI';
  const m = motivi(await verifica(provate(s)));
  assert.ok(m.includes('nome didascalia: OpenAI') && m.includes('nome pagina 2: xAI'), m.join(' | '));
});

test('nessun articolo letto o letto a metà: mai verificato', async () => {
  assert.equal((await verifica(provate(buona()), { fonteLetta: '', fonti: TESTO })).motivi[0].perche, 'nessun testo letto');
  assert.match((await verifica(provate(buona()), { completa: false })).motivi[0].perche, /solo in parte/);
  assert.equal((await verificaFatti()).esito, 'non verificato');
});

test('etichetta, grafico, metodo e numero chiave passano dal controllo come le altre frasi', () => {
  const f = affermazioni({ slide: [{ titolo: 'T', numero: '26%', etichetta: 'degli italiani', grafico: { unita: '%', nota: 'Quota nel 2026', voci: [{ etichetta: 'Italia', valore: 15.2 }] } }], numero_chiave: 'Il 26% rinuncia.', metodo: 'Sondaggio su 1.000 persone.' });
  assert.deepEqual(f.map((x) => x.testo), ['26% T', '26% degli italiani', 'Italia: 15,2 %', 'Quota nel 2026', 'Il 26% rinuncia.', 'Sondaggio su 1.000 persone.']);
});

test('una riga di tabella citata esatta vale; caselle prese da righe diverse o cifre inventate no', () => {
  const fonte = 'I prezzi di listino sono i seguenti:\n| Modello | Prima | Ora | Variazione |\n| --- | --- | --- | --- |\n| Console con lettore | 499,99 euro | 649,99 euro | +30% |\n| Console Digital | 399,99 euro | 599,99 euro | +50% |\nIl lancio della nuova console non è previsto prima del 2028.';
  const riga = '| Console Digital | 399,99 euro | 599,99 euro | +50% |';
  for (const si of [riga, `${riga} | Il lancio della nuova console non è previsto prima del 2028.`, 'Il lancio della nuova console non è previsto prima del 2028. | Console con lettore | 499,99 euro | 649,99 euro | +30%']) assert.equal(citazioneTrovata(si, fonte), true, si);
  for (const no of ['', '+50%', '| Console Digital | 399,99 euro | 699,99 euro | +50% |', '| Console Digital | 499,99 euro | 649,99 euro | +30% |', '| Il lancio della nuova console non è previsto prima del 2028. | 499,99 euro | 649,99 euro | +30% |', `${riga} | Sony ha già fissato una data ufficiale di uscita.`]) assert.equal(citazioneTrovata(no, fonte), false, no);
});

test('publisher: senza «verificato» non esce niente, né col tasto né a orario né alle 13:30', async () => {
  const ok = { esito: 'ok', verifica: await verifica(provate(buona())) }, no = { esito: 'non verificato', verifica: await verifica(buona()) };
  for (const manuale of [true, false]) for (const stato of [{ stato: 'pronto', anteprima_inviata: true }, { stato: 'prova', anteprima_inviata: true }, { prova: true }, { stato: 'non verificato' }]) for (const qa of [no, null, {}, { esito: 'ok' }, { esito: 'ok con riserva' }, { esito: 'ok', verifica: { esito: 'verificato', motivi: [] } }, { ...ok, esito: 'bloccato' }]) {
    const d = decidi(stato, { manuale, qa }); assert.deepEqual([d.fai, d.nonVerificato], [false, true], JSON.stringify([stato, qa?.esito, manuale]));
  }
  assert.equal(decidi({ stato: 'pronto', anteprima_inviata: true }, { manuale: false }).fai, false, 'chi si dimentica di passare qa.json non pubblica');
  assert.equal(decidi({ stato: 'pronto', anteprima_inviata: true }, { manuale: false, qa: ok }).fai, true);
  assert.equal(decidi({ stato: 'non verificato' }, { manuale: true, qa: ok }).fai, false, 'anche lo stato da solo ferma');
});

test('giro automatico: vale dalle 13 di Roma in poi, anche in ritardo; quello del bot non passa per un tasto', () => {
  const yml = fs.readFileSync(new URL('../.github/workflows/editoriale-pubblica.yml', import.meta.url), 'utf8');
  const passo = yml.split('- name: Ora di Roma')[1].split('run: |\n')[1].split('\n\n')[0];
  const vai = (ora, evento) => {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ed-ora-')), 'out');
    execFileSync('bash', ['-c', `date() { echo ${ora}; }\n${passo}`], { env: { ...process.env, GITHUB_EVENT_NAME: evento, GITHUB_OUTPUT: out } });
    return fs.readFileSync(out, 'utf8').trim();
  };
  assert.deepEqual([0, 9, 12, 13, 18, 22].map((o) => vai(o, 'schedule')), ['vai=no', 'vai=no', 'vai=no', 'vai=si', 'vai=si', 'vai=si']);
  assert.equal(vai(9, 'workflow_dispatch'), 'vai=si', 'tasti e bot passano sempre');
  assert.match(yml, /MANUALE: .*inputs\.azione != 'orario'/, 'il giro del bot resta prudente come quello a orario');
});

test('giro automatico: se quello di oggi è già in archivio non ne esce un altro', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-rc-')), registro = path.join(dir, 'registro');
  const stato = JSON.stringify({ stato: 'pronto', anteprima_inviata: true });
  // un rclone finto: in 03 c'è «b», in archivio quello che dice ARCHIVIO; scrive che cosa gli hanno chiesto
  fs.writeFileSync(path.join(dir, 'rclone'), `#!/bin/bash
echo "$*" >> '${registro}'
case "$1 $2" in
  *_Editoriale) [ -n "$ARCHIVIO" ] && echo "[{\\"Name\\":\\"$ARCHIVIO\\"}]" || exit 3 ;;
  "lsjson "*) echo '[{"Name":"Editoriale - 2026-12-26 - b"}]' ;;
  *stato.json) echo '${stato}' ;;
  *) exit 3 ;;
esac
`, { mode: 0o755 });
  const giro = (archivio, manuale = '') => execFileSync(process.execPath, ['--experimental-strip-types', fileURLToPath(new URL('./pubblica-ig.mjs', import.meta.url)), 'pubblica', '2026-12-26'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { PATH: `${dir}:${process.env.PATH}`, HOME: dir, ARCHIVIO: archivio, MANUALE: manuale },
  });
  assert.match(giro('Editoriale - 2026-12-26 - a'), /già uscito/);
  assert.doesNotMatch(fs.readFileSync(registro, 'utf8'), /caption/);
  for (const [archivio, manuale] of [['Editoriale - 2026-12-25 - a', ''], ['', ''], ['Editoriale - 2026-12-26 - a', '1']]) assert.match(giro(archivio, manuale), /non pubblico: .*verific/i, 'qui si va avanti, e si ferma solo perché manca qa.json');
});

test('Telegram: l\'anteprima non verificata non ha tasti né orario, nemmeno da main; l\'avviso elenca che cosa non torna', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-nv-'));
  fs.mkdirSync(path.join(dir, 'jpg')); fs.writeFileSync(path.join(dir, 'jpg', '01.jpg'), 'x');
  let f; const env = { NOTIFY_URL: 'https://bot.example/notify', GITHUB_REF_NAME: 'main' };
  await inviaAnteprima({ dir, data: '2026-12-24', cartella: 'c', caption: 'Testo', ora: '17:30', env, fetchFn: async (u, o) => { f = o.body; return { ok: true }; } });
  assert.deepEqual([f.get('cartella'), f.get('ora'), f.get('prova')], [null, null, 'true']); assert.match(f.get('caption'), /^⛔ NON VERIFICATO/);
  const v = { motivi: [{ tipo: 'frase', dove: 'pagina 2', testo: 'A <b> & C', perche: 'non c\'è' }, { tipo: 'numero', dove: 'pagina 3', testo: '91%', perche: 'nell\'articolo questo numero non c\'è' }], fonte: { letta: LETTA } }, a = avvisoNonVerificato(v, 'Prova');
  assert.match(a, /\(2\):<\/b>\n• <b>pagina 3<\/b>, numero: «91%»/, 'prima i numeri'); assert.match(a, /«A &lt;b&gt; &amp; C»/); assert.match(a, /Fonte letta: Il Post/);
  const tanti = { motivi: Array.from({ length: 60 }, (_, i) => ({ tipo: 'frase', dove: `pagina ${i}`, testo: 'x'.repeat(300), perche: 'y'.repeat(400) })) };
  assert.ok(avvisoNonVerificato(tanti, 'c').length < 3500, 'il bot taglia a 3.500'); assert.match(elencoMotivi(tanti), /…e altri \d+ in qa\.json$/);
});

test('qa.json: la verifica cambia l\'esito e dice che cosa guardare', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ed-qv-')), leggi = () => JSON.parse(fs.readFileSync(path.join(dir, 'qa.json'), 'utf8')), fatti = (q) => q.controlli.find((c) => c.controllo === 'fatti').esito;
  nuovoQa('news', dir).fine(); assert.equal(fatti(leggi()), 'non eseguito');
  segnaVerifica(dir, await verifica(provate(buona()))); assert.deepEqual([leggi().esito, fatti(leggi()), leggi().da_guardare], ['ok', 'ok', undefined]);
  segnaVerifica(dir, await verifica(provate(buona({ fatti: 'Giù del 91%.' })))); assert.deepEqual([leggi().esito, fatti(leggi())], ['non verificato', 'non verificato']); assert.match(leggi().da_guardare.join(), /didascalia: «91%»: nell'articolo/);
});

test('il testo di Denis senza testata: si verifica e si pubblica, ma una fonte che lui non ha scritto non passa', async () => {
  const s = buona(); for (const x of s.slide) delete x.fonte;
  const senza = CAPTION.replace(/^\s*Fonte:.*$/gim, ''), opz = { fonteLetta: '', testoDiDenis: true };
  const v = await verifica(provate(s), { ...opz, caption: senza });
  assert.deepEqual([v.esito, v.fonte.letta, motivoBlocco({ esito: 'ok', verifica: v })], ['verificato', 'il tuo testo', '']);
  assert.equal((await verifica(provate(s), { ...opz, caption: CAPTION })).motivi[0].tipo, 'attribuzione');
  assert.equal((await verifica(provate(s), { ...opz, caption: senza, fonti: '' })).esito, 'non verificato');
  assert.equal((await verifica(provate(buona({ fatti: 'Giù del 91%.' })), { ...opz, caption: senza })).esito, 'non verificato', 'i fatti si controllano come prima');
});

test('un nome che sta solo nel tema non vale come scritto nella fonte', async () => {
  const chiesti = []; const s = { slide: [{ layout: 'copertina', titolo: 'OpenAI sfida Mistral' }, { layout: 'chiusura', titolo: 'Fine', testo: 'Una frase.' }] };
  await chiediScaletta('OpenAI contro Mistral', '', { gemini: async (p) => { chiesti.push(p); return s; }, fonti: FONTI, articolo: true, tentativi: 2 }).catch(() => {});
  assert.match(chiesti[1], /«OpenAI» non è nella fonte/);
});
