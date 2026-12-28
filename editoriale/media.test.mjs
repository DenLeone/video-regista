// 🗂 Catalogo media e registro d'uso visti dai caroselli (28/12). Schede, nomi e impronte sono finti.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CatalogoSchema, DIR_USI, UsoSchema, errori, percorsoUso } from '../scripts/catalogo-media.mjs';
import { brutta, conUsi, leggiCatalogo, leggiUsi, schedaFoto, scriviUso, usoCarosello } from './media.mjs';
import { GALLERIA, attinenza, candidate, paroleComuni, sedeDelNominato, stessaParola } from './galleria.mjs';
import { motivoScarto } from './filtro-foto.mjs';
import { galleriaDiDenis } from './genera.mjs';

const P = 'gdrive:00 · Preparazione', OGGI = '2026-12-28', md5 = (c) => c.repeat(32);
const scheda = (n, extra = {}) => ({ tipo: 'immagine', fileId: `id-${n}`, percorso: `Sfondi e B-roll/Foto stock/${n}.jpg`, byte: 1000, mostra: `foto finta ${n}`, analisi: { motore: 'finto', prompt: 'v1', data: '2026-12-28T10:00:00Z' }, ...extra });
const catalogo = (media) => ({ schemaVersion: 1, aggiornato: '2026-12-28T10:00:00Z', media });
// una Drive in memoria, con le cartelle e «copy --files-from»
const drive = (file = {}) => ({ file, rc: (cmd, a, b, _, lista) => {
  const figli = Object.keys(file).filter((k) => k.startsWith(`${a}/`)).map((k) => k.slice(a.length + 1));
  if (cmd === 'cat') return file[a];
  if (cmd === 'lsjson') return JSON.stringify(b === '--dirs-only' ? [...new Set(figli.filter((k) => k.includes('/')).map((k) => k.split('/')[0]))].map((Name) => ({ Name })) : figli.filter((k) => !k.includes('/')).map((Name) => ({ Name, Path: Name, Hashes: { md5: md5(Name[0]) } })));
  if (cmd === 'copy') { for (const n of fs.readFileSync(lista, 'utf8').split('\n')) fs.writeFileSync(path.join(b, n), file[`${a}/${n}`]); return ''; }
  if (cmd === 'copyto') { file[b] = fs.readFileSync(a, 'utf8'); return ''; }
  throw new Error(cmd);
} });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'media-'));

test('catalogo: legge il formato vero (schemaVersion 1), le correzioni di Denis vincono, i video non contano', () => {
  const c = catalogo({ [md5('a')]: scheda('a', { oggetti: ['ponte'], concetti: ['viaggio'], metafore: ['legame'], voto: 7, manuale: { oggetti: ['diga'] } }), [md5('b')]: scheda('b', { tipo: 'video' }), [md5('c')]: { tipo: 'immagine', fileId: 'x', percorso: 'Sfondi e B-roll/Foto stock/c.jpg', byte: 5 } });
  assert.deepEqual(errori(CatalogoSchema, c), [], 'il catalogo del test è valido per lo schema vero');
  const { schede, stato } = leggiCatalogo(drive({ [`${P}/catalogo-media.json`]: JSON.stringify(c) }).rc, P);
  assert.equal(stato, 'letto'); assert.deepEqual([...schede.keys()], [`md5-${md5('a')}`], 'né i video né le foto ancora da descrivere');
  assert.deepEqual(schede.get(`md5-${md5('a')}`).oggetti, ['diga']);
  assert.deepEqual([brutta(schedaFoto(scheda('x', { voto: 4 }))), brutta(schedaFoto(scheda('x', { voto: 5 }))), brutta(schedaFoto(scheda('x'))), brutta(undefined)], [true, false, false, false]);
});

test('catalogo assente, rotto, di un altro formato o senza foto: si va avanti coi nomi, mai un errore', () => {
  const con = (t) => leggiCatalogo(drive({ [`${P}/catalogo-media.json`]: t }).rc, P);
  for (const [t, stato] of [['{"media":', 'non si legge'], ['[]', 'formato diverso da quello previsto'], [JSON.stringify({ schemaVersion: 2, media: {} }), 'formato diverso da quello previsto'], [JSON.stringify(catalogo({ [md5('b')]: scheda('b', { tipo: 'video' }) })), 'senza foto descritte']]) { const r = con(t); assert.equal(r.stato, stato); assert.equal(r.schede.size, 0); }
  assert.equal(leggiCatalogo(drive({ [`${P}/altro.json`]: '1' }).rc, P).stato, 'non c\'è');
  assert.equal(leggiCatalogo(() => { throw new Error('rete'); }, P).stato, 'Drive non risponde');
});

test('uso: il file del carosello è valido per lo schema vero, sta dove lo cercano i video e si rilegge', () => {
  const d = drive({ [`${P}/x.json`]: '1' }), t = tmp();
  const uso = usoCarosello({ usate: [{ slide: 3, chiave: `md5-${md5('a')}` }, { slide: 4, chiave: 'senza-impronta' }], cartella: 'Editoriale - 2026-12-20 - Finto', giro: '123-1', data: '2026-12-20T12:30:00.000Z' });
  assert.deepEqual(errori(UsoSchema, uso), []); assert.deepEqual(uso.media, [{ md5: md5('a'), da: 2, a: 3 }]);
  scriviUso(d.rc, P, t, uso);
  assert.ok(d.file[`gdrive:${percorsoUso(uso)}`], 'stesso percorso di percorsoUso'); assert.ok(`gdrive:${DIR_USI}`.startsWith(P));
  d.file[`${P}/_media-usi/2026-12-21-rotto.json`] = '{'; d.file[`${P}/_media-usi/2026-11-01-vecchio.json`] = JSON.stringify({ ...uso, media: [{ md5: md5('f'), da: 0, a: 1 }] });
  assert.deepEqual(leggiUsi(d.rc, P, t, { oggi: OGGI, giorni: 30 }), { [`md5-${md5('a')}`]: '2026-12-20' }, 'il file rotto si salta, quello vecchio non conta');
  assert.deepEqual(leggiUsi(() => { throw new Error('rete'); }, P, t, { oggi: OGGI, giorni: 30 }), {});
  assert.equal(usoCarosello({ usate: [], cartella: 'x', giro: '1', data: '' }), null); scriviUso(() => { throw new Error('no'); }, P, t, null);
  assert.deepEqual(conUsi({ a: { n: 3, ultimo: '2026-12-25' }, b: { n: 0, proposta: '2026-12-01' } }, { a: '2026-12-20', b: '2026-12-22', c: '2026-12-23' }), { a: { n: 3, ultimo: '2026-12-25' }, b: { n: 1, proposta: '2026-12-01', ultimo: '2026-12-22' }, c: { n: 1, ultimo: '2026-12-23' } });
});

test('galleriaDiDenis: attacca le schede e ferma la foto appena uscita in un video', () => {
  const S = 'gdrive:12 · Risorse/Assets/Sfondi e B-roll/Foto stock';
  const d = drive({ [`${S}/a-img.jpg`]: 'x', [`${S}/b-img.jpg`]: 'x', [`${P}/catalogo-media.json`]: JSON.stringify(catalogo({ [md5('a')]: scheda('a', { oggetti: ['ponte'] }) })),
    [`${P}/_media-usi/2026-12-26-v.json`]: JSON.stringify({ schemaVersion: 1, giro: 'v', data: '2026-12-26T10:00:00Z', video: 'v', media: [{ md5: md5('b'), da: 1, a: 3 }] }) });
  const g = galleriaDiDenis('Tema', tmp(), { oggi: OGGI, rc: d.rc }), slide = { titolo: 'Il ponte crolla: img' };
  assert.equal(g.foto.length, 2); assert.deepEqual(g.foto.map((f) => Boolean(f.scheda)), [true, false]);
  assert.deepEqual(candidate({ ...g, slide }).map((f) => f.percorso), ['a-img.jpg']);
});

const f = (percorso, extra = {}) => ({ url: `galleria:${percorso.length}`, chiave: percorso, percorso, titolo: percorso, fonte: GALLERIA, ...extra });
const nomi = (foto, slide, opz = {}) => candidate({ foto, slide, oggi: OGGI, minimo: 2, ...opz }).map((x) => x.percorso);

test('parole: singolare e plurale sì, parole che si somigliano no', () => {
  for (const [a, b] of [['banca', 'banche'], ['ufficio', 'uffici'], ['treno', 'treni'], ['luce', 'luci'], ['giornale', 'giornali'], ['phone', 'phones']]) assert.ok(stessaParola(a, b), `${a}/${b}`);
  for (const [a, b] of [['treno', 'trend'], ['controller', 'controllo'], ['casa', 'caso'], ['chiavi', 'chiave2'], ['nazionale', 'nazione']]) assert.ok(!stessaParola(a, b), `${a}/${b}`);
});

test('selezione: niente foto di altri marchi né parole tecniche; una parola qualunque nel testo non basta', () => {
  const foto = [f('console-playstation-bianca.jpg'), f('palazzo-primo-piano.jpg'), f('anthropic-sede-esterno.jpg'), f('tesla-fabbrica.jpg'), f('chiavi-tavolo.jpg')];
  const slide = { titolo: 'Anthropic chiude la console in fabbrica', testo: 'Il primo piano prevede nuove chiavi.' }, propri = new Set(['anthropic']);
  assert.deepEqual(nomi(foto, slide, { propri }), ['anthropic-sede-esterno.jpg']);
  assert.deepEqual(nomi(foto, { titolo: 'PlayStation perde la console' }), ['console-playstation-bianca.jpg']);
  assert.equal(attinenza('openai-ufficio.jpg', { titolo: 'ChatGPT cambia ufficio' }) > 0, true, 'ChatGPT è di OpenAI: non è un altro marchio');
  assert.deepEqual([sedeDelNominato('anthropic-sede-esterno.jpg', slide, '', propri), sedeDelNominato('anthropic-conferenza.jpg', slide, '', propri), sedeDelNominato('google-sede.jpg', slide, '', propri)], [true, false, false]);
});

test('selezione col catalogo: trova la foto da quello che si vede, rispetta «evita», voto, formato e scritte', () => {
  const s = (extra) => ({ scheda: schedaFoto(scheda('x', extra)) }), slide = { titolo: 'La diga blocca il fiume' };
  assert.deepEqual(nomi([f('IMG_0001.jpg')], slide), [], 'dal solo nome non si può sapere');
  assert.deepEqual(nomi([f('IMG_0001.jpg', s({ oggetti: ['diga'] }))], slide), ['IMG_0001.jpg']);
  assert.deepEqual(nomi([f('IMG_0001.jpg', s({ concetti: ['fiumi'] }))], slide), ['IMG_0001.jpg'], 'anche per argomento');
  assert.deepEqual(nomi([f('IMG_0001.jpg', s({ metafore: ['diga'] }))], slide), [], 'un simbolo da solo non basta');
  for (const no of [{ evita: ['fiume'] }, { voto: 3 }, { w: 1000, h: 1500 }]) assert.deepEqual(nomi([f('diga.jpg', s({ oggetti: ['diga'], ...no }))], slide), [], JSON.stringify(no));
  assert.deepEqual(nomi([f('diga.jpg', s({ oggetti: ['acqua'], w: 1000, h: 1500 }))], slide, { sfondo: true }), ['diga.jpg'], 'verticale: a tutta pagina va');
  assert.deepEqual(nomi([f('diga.jpg', s({ oggetti: ['acqua'], testo: true }))], slide, { sfondo: true }), [], 'scritte: mai sotto il testo');
});

test('insegna su un edificio: in galleria non è un logo; altrove e senza il posto sì', () => {
  assert.equal(motivoScarto({ titolo: 'finta-logo-facciata-negozio.jpg', fonte: GALLERIA }), '');
  for (const c of [{ titolo: 'finta-logo-facciata-negozio.jpg', fonte: 'Commons' }, { titolo: 'finta-logo-sfondo.jpg', fonte: GALLERIA }, { titolo: 'finta-banner-sede.jpg', fonte: GALLERIA }]) assert.match(motivoScarto(c), /^logo/);
});

test('galleria piena (400 foto): poche candidate e mai le parole di mezza cartella in testa', () => {
  const foto = Array.from({ length: 400 }, (_, i) => f(i < 60 ? `smartphone-mano-${i}.jpg` : i < 63 ? `faro-costa-${i}.jpg` : `varie-${String.fromCharCode(97 + (i % 26))}aaa${String.fromCharCode(97 + (i % 25))}-${i}.jpg`));
  const comuni = paroleComuni(foto);
  assert.ok(comuni.has('smartphone')); assert.ok(!comuni.has('faro')); assert.equal(paroleComuni(foto.slice(0, 40)).size, 0);
  assert.deepEqual(nomi(foto, { titolo: 'Lo smartphone guida il faro' }, { comuni }), ['faro-costa-60.jpg', 'faro-costa-61.jpg', 'faro-costa-62.jpg']);
});
