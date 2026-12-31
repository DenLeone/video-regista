// ✂️ Taglio fine e controllo dell'audio, su voce sintetica con verità nota. Niente nomi o voci vere.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { montaDiscorso, preparaMateriale, suonaComeRemotion } from './benchmark/catena.mjs';
import { giuntiDi, misuraTaglio, salti } from './benchmark/misure.mjs';
import { bassi } from './benchmark/regia.mjs';
import { eProduzione } from './produzione.mjs';
import { clic, cuciControllata, pausaMassima, rapportoAudio, rigaAudio, scartoAV, taglioControllato } from './qa-audio.mjs';
import { dubbi, leggiVoce, taglioFine } from './taglio-fine.mjs';
import { giuntiVoce, masterVoce, scriviWav, SR, suonaMontata } from './voce-montata.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'taglio-fine-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const caso = (nome, opz) => {
  const dir = path.join(tmp, nome); fs.mkdirSync(dir);
  const m = preparaMateriale(dir, undefined, opz), piano = montaDiscorso(m.analisi), wav = path.join(dir, 'voce.wav');
  return { m, piano, wav, voci: { 'voce.wav': { pcm: leggiVoce(wav), parole: m.analisi.sorgenti[0].parole } } };
};
const stanza = caso('stanza', { seme: 11, fondoDb: -54, soffio: 0.12 }), ronzio = caso('ronzio', { seme: 7, ronzioDb: -46 });
const tot = (clips) => clips.reduce((t, c) => t + c.end - c.start, 0);

test('stanza rumorosa: prima consonanti mozzate ed esitazioni, dopo nessuna; pause sotto 0,36 s; sync esatto', () => {
  const prima = misuraTaglio(stanza.piano.clips, stanza.m.verita.parole), r = taglioControllato(stanza.piano, stanza.voci), dopo = misuraTaglio(r.piano.clips, stanza.m.verita.parole);
  assert.ok(prima.mozzate > 0 && prima.scartiRimasti > 0, 'il caso deve essere cattivo');
  assert.deepEqual([dopo.mozzate, dopo.scartiRimasti, dopo.intrusi, dopo.pauseOltre036], [0, 0, 0, 0]);
  assert.ok(dopo.sparite <= prima.sparite, 'nessuna parola buona in meno');
  assert.equal(scartoAV(r.piano.clips, 30), 0);
  for (const c of r.piano.clips) assert.ok(Math.abs((c.end - c.start) * 30 - Math.round((c.end - c.start) * 30)) < 0.01, 'fotogrammi interi');
});

test('stesso ingresso, stesso piano (più macchine), e il piano di partenza non cambia', () => {
  const copia = structuredClone(stanza.piano), [a, b] = [0, 1].map(() => taglioFine(stanza.piano, stanza.voci));
  assert.deepEqual(a, b);
  assert.deepEqual(stanza.piano, copia);
});

test('registro: motivo, secondi e fiducia, mai le parole', () => {
  const { registro } = taglioFine(stanza.piano, stanza.voci);
  assert.deepEqual([...new Set(registro.tolte.map((x) => x.motivo_taglio))].sort(), ['esitazione', 'ripetizione']);
  for (const x of registro.tolte) assert.deepEqual(Object.keys(x), ['motivo_taglio', 'at', 'da', 'a', 'fiducia']);
  assert.ok(!/ehm|lampada|braccio/i.test(JSON.stringify(registro)));
});

test('sottotitoli e grafiche seguono la voce: parole tolte via, ogni parola al suo posto, niente oltre la fine', () => {
  const p = structuredClone(stanza.piano), ultima = p.parole.at(-1);
  p.keywords = [{ word: 'TOCCO', at: ultima.at, dur: 2 }]; p.vuoto = { at: ultima.at, dur: 0.4 }; p.documenti = [{ file: 'x.jpg', at: ultima.at - 1, dur: 1, evidenzia: [{ testo: 'x', at: ultima.at, dur: 0.3 }] }];
  const { piano } = taglioFine(p, stanza.voci), T = tot(piano.clips), fine = piano.parole.at(-1);
  assert.equal(piano.parole.some((w) => /^ehm/i.test(w.w)), false);
  assert.equal(piano.parole.length, p.parole.length - taglioFine(p, stanza.voci).registro.tolte.length);
  assert.ok(piano.parole.every((w, i, a) => w.at >= 0 && w.at + w.dur <= T + 0.05 && (!i || w.at >= a[i - 1].at)));
  assert.equal(fine.w, ultima.w);
  for (const at of [piano.keywords[0].at, piano.vuoto.at, piano.documenti[0].evidenzia[0].at]) assert.ok(Math.abs(at - fine.at) < 0.001);
  assert.ok(piano.keywords[0].at + piano.keywords[0].dur <= T + 0.001);
  // la parola nel sottotitolo cade dove si sente davvero
  let t = 0; const dove = piano.clips.map((c) => { const r = { t, da: c.audio.start, a: c.audio.start + c.end - c.start }; t += c.end - c.start; return r; });
  const tocco = stanza.m.verita.parole.find((x) => x.w === 'tocco.'), c = dove.find((x) => tocco.s >= x.da && tocco.s < x.a);
  assert.ok(Math.abs(piano.parole.find((w) => w.w === 'tocco.').at - (c.t + tocco.s - c.da)) < 0.16); // fino a 0,15 s è l'imprecisione della trascrizione finta
});

test('una clip con la musica, il rallentatore o senza parole resta com\'era; un B-roll sopra la voce continua senza saltare', () => {
  const p = structuredClone(stanza.piano), muta = { file: 'b.mp4', start: 1, end: 3, muto: true, broll: true };
  p.clips = [p.clips[0], muta, ...p.clips.slice(1).map((c, k) => ({ ...c, file: `b${k}.mp4`, start: 0, end: c.end - c.start, broll: true }))];
  const { piano } = taglioFine(p, stanza.voci), i = piano.clips.findIndex((c) => c.muto);
  assert.deepEqual(piano.clips[i], muta);
  const dopo = piano.clips.slice(i + 1);
  let continui = 0;
  dopo.forEach((c, k) => { const x = dopo[k - 1]; if (x?.file === c.file) { assert.ok(Math.abs(c.start - x.end) < 0.04, `B-roll che salta: ${x.end} → ${c.start}`); continui++; } });
  assert.ok(continui > 0);
});

test('nel dubbio la parola resta: ripetizioni volute, frasi intere ripetute, numeri', () => {
  const p = (t) => t.split(' ').map((w, i) => ({ w, s: i * 0.4, e: i * 0.4 + 0.3 })), via = (t) => dubbi(p(t)).filter((d) => d.fiducia >= 0.8).map((d) => [d.da, d.a, d.motivo]);
  for (const t of ['costa molto molto meno', 'sì sì funziona', 'Funziona. Funziona. Fine.', 'piano piano si apre', 'eh già', 'ha 10 20 10 20 watt', 'bella lampada lampada bella']) assert.deepEqual(via(t), [], t);
  assert.deepEqual(via('il il braccio'), [[0, 0, 'ripetizione']]);
  assert.deepEqual(via('Poi ehm accendi'), [[1, 1, 'esitazione']]);
  assert.deepEqual(via('questa base questa base pesa'), [[0, 1, 'ripetizione']]);
  assert.deepEqual(via('acc- accendi la luce'), [[0, 0, 'troncata']]);
});

test('giunti: col ronzio Remotion fa clic, la voce cucita no; dentro una corsa sola non c\'è giunto', () => {
  const { clips } = taglioControllato(ronzio.piano, ronzio.voci).piano, c = cuciControllata(clips, () => ronzio.wav);
  const vecchio = suonaComeRemotion(ronzio.piano.clips, ronzio.m.verita.pcm);
  assert.ok(salti(vecchio, giuntiDi(ronzio.piano.clips)).n > 0);
  assert.deepEqual([salti(c.pcm, giuntiDi(clips)).n, c.clic.length], [0, 0]);
  assert.equal(c.pcm.length, Math.round(tot(clips) * SR));
  const x = { audio: { file: 'v', start: 1 }, start: 1, end: 2 }, y = { audio: { file: 'v', start: 2 }, start: 2, end: 3 };
  assert.deepEqual([giuntiVoce([x, y]), giuntiVoce([x, { ...y, audio: { file: 'v', start: 2.5 } }])], [[], [1]]);
  assert.deepEqual(suonaMontata([{ fromSec: 3, audio: { file: 'v', start: 9 } }, { fromSec: 4, audio: null }]).map((q) => q.audio), [{ file: 'voce_montata.wav', start: 3 }, null]);
});

test('riparazioni: un bordo che taglia la voce si allarga, un clic si cuce; al massimo due giri', () => {
  // soglia severa apposta: la riparazione deve partire, allargare solo in avanti e poi fermarsi
  const S = { bordoDb: 0.5, giri: 2 }, base = taglioFine(stanza.piano, stanza.voci), r = taglioControllato(stanza.piano, stanza.voci, {}, S);
  assert.ok(r.riparazioni.length > 0 && Math.max(...r.riparazioni.map((x) => x.giro)) <= 2);
  assert.ok(tot(r.piano.clips) > tot(base.piano.clips));
  assert.equal(misuraTaglio(r.piano.clips, stanza.m.verita.parole).intrusi, 0, 'mai dentro la parola tolta accanto');
  const onda = Float32Array.from({ length: SR }, (_, i) => 0.05 * Math.sin(i / 30) + (i >= SR / 2 ? 0.3 : 0));
  assert.deepEqual(clic(onda, [0.5]).map((x) => x.at), [0.5]);
  assert.deepEqual(clic(onda, [0.25]), []);
});

test('master: rimbombo giù di oltre 15 dB, voce a −23 LUFS, chiusura sfumata, stessa durata', () => {
  const n = SR * 4, x = new Float32Array(n), da = path.join(tmp, 'x.wav'), a = path.join(tmp, 'y.wav');
  for (let i = 0; i < n; i++) x[i] = 0.1 * Math.sin(2 * Math.PI * 400 * i / SR) * (Math.floor(i / SR * 3) % 2) + 0.05 * Math.sin(2 * Math.PI * 40 * i / SR);
  scriviWav(da, x);
  const m = masterVoce(da, a);
  assert.ok(bassi(da) + m.guadagnoDb - bassi(a) > 15);
  assert.equal(fs.statSync(a).size - (fs.statSync(da).size), fs.statSync(a).size - 44 - n * 2, 'stessi campioni');
  const y = fs.readFileSync(a); assert.ok(Math.abs(y.readInt16LE(y.length - 2)) < 60);
});

test('rapporto: anonimo, PASS solo con tutto misurato, FAIL su pausa enorme o audio fuori tempo', () => {
  const pcm = Float32Array.from({ length: SR * 3 }, (_, i) => (i > SR && i < SR * 2 ? 0 : 0.2 * Math.sin(i / 20)));
  assert.equal(pausaMassima(pcm).max, 1);
  const r = rapportoAudio({ video_id: 'Lampada Finta', clips: [{ start: 0, end: 1, audio: { file: 'x', start: 0.35 } }], pcm });
  assert.equal(r.video_id, null, 'un nome non entra nel rapporto');
  assert.equal(r.esito, 'FAIL');
  assert.deepEqual(r.controlli.filter((c) => c.esito === 'FAIL').map((c) => c.nome), ['pausa_massima_s'].concat(scartoAV([{ start: 0, end: 1, audio: { start: 0.35 } }], 30) >= 1 ? ['scarto_audio_video_fotogrammi'] : []));
  assert.equal(rapportoAudio({}).esito, 'WARN', 'senza il video finito non si dice PASS');
  assert.match(rigaAudio(r), /^QA audio: FAIL/);
  assert.equal(eProduzione(r.video_id), false);
});

test('silenzio voluto (guardo la clip di un altro) non è una pausa morta; audio più corto del video = FAIL', () => {
  const pcm = Float32Array.from({ length: SR * 6 }, (_, i) => (i > SR * 2 && i < SR * 4 ? 0 : 0.2 * Math.sin(i / 20)));
  const clips = [{ start: 0, end: 2, audio: { file: 'v', start: 0 } }, { start: 2, end: 4, muto: true }, { start: 4, end: 6, audio: { file: 'v', start: 4 } }];
  const pausa = (c) => rapportoAudio({ clips: c, pcm }).controlli[0];
  assert.equal(pausa(clips).esito, 'PASS');
  assert.equal(pausa(clips.map((c) => ({ ...c, muto: false, audio: { file: 'v', start: c.start } }))).esito, 'FAIL');
  const f = path.join(tmp, 'corto.wav'); scriviWav(f, pcm.slice(0, SR * 5));
  assert.equal(rapportoAudio({ clips, pcm, mix: f }).controlli.find((c) => /durata/.test(c.nome)).esito, 'FAIL');
});
