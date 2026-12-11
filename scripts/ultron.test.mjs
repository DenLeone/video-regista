import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cronometra, tempiUltron, pulisciMomenti, filtroSovrapposizioni, PROMPT } from './ultron.mjs';
import { vuoleMotion, rifiutaMotion } from './regista.mjs';

test('ultron: momenti dentro il video, distanziati, un solo «idea», numeri solo con cifre', () => {
  const m = pulisciMomenti([
    { at: 0.4, tipo: 'titolo', testo: 'Questa skill cambia tutto' },
    { at: 2.0, tipo: 'numero', testo: '40 ore' },            // sopra il titolo: fuori
    { at: 4.9, tipo: 'numero', testo: '40 ore', sotto: 'risparmiate' },
    { at: 9.0, tipo: 'idea', prompt: 'tre quadrati' },
    { at: 12.9, tipo: 'idea', prompt: 'altra idea' },         // seconda idea: fuori
    { at: 17, tipo: 'numero', testo: 'tantissime' },          // numero senza cifre: fuori
    { at: 19, tipo: 'titolo', testo: 'troppo tardi' },        // finisce oltre la fine: fuori
    { at: 'x', tipo: 'titolo', testo: 'rotto' }, { at: 3, tipo: 'boh', testo: 'tipo strano' },
  ], 20);
  assert.deepEqual(m.map((x) => [x.tipo, x.at]), [['titolo', 0.4], ['numero', 4.9], ['idea', 9]]);
  assert.equal(m[1].sotto, 'risparmiate');
});

test('ultron: filtro ffmpeg con partenza, dissolvenza e catena delle sovrapposizioni', () => {
  const { filtro, uscita } = filtroSovrapposizioni([{ at: 0.4, dur: 3.8 }, { at: 4.9, dur: 3.2 }], 1080, 1920);
  assert.equal(uscita, '[v1]');
  assert.match(filtro, /\[1:v\]scale=1080:1920,setpts=PTS-STARTPTS\+0\.4\/TB.*fade=t=out:st=3\.85:d=0\.35:alpha=1\[o0\]/);
  assert.match(filtro, /\[v0\]\[o1\]overlay=x=0:y=0:eof_action=pass:enable='between\(t,4\.9,8\.1\)'\[v1\]/);
});

test('ultron: si accende con «Motion graphic: sì» nello stile o nel brief', () => {
  assert.equal(vuoleMotion('Look: naturale\nMotion graphic: sì'), true);
  assert.equal(vuoleMotion('motion graphics: si'), true);
  assert.equal(vuoleMotion('Motion graphic: no'), false);
  assert.equal(vuoleMotion(''), false);
  assert.match(PROMPT([{ a: 0, b: 2, t: 'ciao' }], 10, ''), /\[0–2\] ciao/);
});

// ✨ Ultron 2 (18/11): gli spazi «animazione» lasciati dalla regia
test('spazi animazione: tenuti dentro il video, durata 1,5–4,5 s, al massimo 3', async () => {
  const { spaziValidi } = await import('./ultron.mjs');
  const s = spaziValidi([
    { at: 3, dur: 3.5, prompt: 'una cartella che si apre', testo: 'Dentro ECC' },
    { at: 34.5, dur: 4, prompt: 'troppo tardi' },
    { at: 10, dur: 9, testo: 'solo riserva' },
    { at: 20, dur: 1 },
    { at: 22, dur: 0.2, prompt: 'corta' }, { at: 25, prompt: 'quarta' }, { at: 28, prompt: 'quinta' },
  ], 35);
  assert.deepEqual(s.map((x) => x.at), [3, 10, 22]);
  assert.equal(s[1].dur, 4.5);
  assert.equal(s[2].dur, 1.5);
  assert.equal(s[1].prompt, '');
});

// ✨ Ultron 2 + Black Den Motion (18/11): la scena è una fascia in alto, i suoni vanno sotto la voce
test('scene Black Den Motion: fascia larga quanto il video, in alto; suoni ritardati e mixati senza toccare la voce', async () => {
  const { filtroSuoni } = await import('./ultron.mjs');
  const { filtro } = filtroSovrapposizioni([{ at: 2, dur: 3.5, fascia: { w: 1080, h: 700, y: 60 } }], 1080, 1920);
  assert.match(filtro, /\[1:v\]scale=1080:700,/);
  assert.match(filtro, /overlay=x=0:y=60:/);
  const piccolo = filtroSovrapposizioni([{ at: 2, dur: 3.5, fascia: { w: 1080, h: 700, y: 60 } }], 720, 1280).filtro;
  assert.match(piccolo, /scale=720:466,.*overlay=x=0:y=40:/);
  assert.equal(filtroSuoni([], 2), null);
  const a = filtroSuoni([{ at: 2 }, { at: 7.25 }], 3);
  assert.match(a, /\[3:a\]aresample=48000,adelay=2000:all=1,volume=0\.32\[s0\]/);
  assert.match(a, /\[4:a\].*adelay=7250:all=1/);
  assert.match(a, /\[voce\]\[s0\]\[s1\]amix=inputs=3:duration=first:normalize=0\[a\]/);
});

test('spazi: le scene fatte a mano restano tutte (classifica), le altre animazioni al massimo 3', async () => {
  const { spaziValidi } = await import('./ultron.mjs');
  const s = spaziValidi([...Array.from({ length: 5 }, (_, i) => ({ at: i * 4, dur: 3, scena: 'classifica' })), ...Array.from({ length: 5 }, (_, i) => ({ at: 30 + i * 4, dur: 3, prompt: 'x' }))], 60);
  assert.equal(s.filter((x) => x.scena).length, 5);
  assert.equal(s.filter((x) => !x.scena).length, 3);
});

test('ultron: nel verticale titoli, numeri e idee diventano scene 3D, con il modello 2D di prima come riserva (Denis 6/12)', async () => {
  const { momentiInSpazi, spaziValidi } = await import('./ultron.mjs');
  const s = momentiInSpazi([
    { tipo: 'titolo', at: 0.4, dur: 3.8, testo: 'Il trucco «segreto»', sotto: 'in 3 passi' },
    { tipo: 'numero', at: 7, dur: 3.2, testo: '40 ore', sotto: 'di autonomia' },
    { tipo: 'idea', at: 14, dur: 3.6, prompt: 'una batteria che si riempie' },
  ]);
  assert.equal(s[0].modello, 'titolo'); assert.equal(s[0].testo, 'Il trucco «segreto»');
  assert.match(s[0].prompt, /«Il trucco segreto»/); assert.match(s[0].prompt, /3D/);
  assert.equal(s[1].modello, 'numero'); assert.match(s[1].prompt, /«40 ore»/); assert.match(s[1].prompt, /«di autonomia»/);
  assert.deepEqual(s[2], { at: 14, dur: 3.6, prompt: 'una batteria che si riempie' });
  // dai momenti di Ultron passano fino a 5 animazioni; modello e sotto restano per la riserva
  const v = spaziValidi([...s, { at: 20, dur: 3, prompt: 'a' }, { at: 25, dur: 3, prompt: 'b' }, { at: 30, dur: 3, prompt: 'c' }], 60, 5);
  assert.equal(v.length, 5); assert.equal(v[1].sotto, 'di autonomia'); assert.equal(v[1].modello, 'numero');
  assert.equal(spaziValidi(s, 60).length, 3);
});

// 7/12 (Denis: motion graphic in tutti gli stili quando serve)
test('ultron «quando serve»: niente titoli, mai sopra le grafiche dello stile, al massimo 3, «no» lo spegne', () => {
  const m = pulisciMomenti([
    { at: 1, tipo: 'titolo', testo: 'Il titolo lo fa lo stile' },  // titolo: fuori
    { at: 5, tipo: 'numero', testo: '40 ore' },                     // sopra la parola grande (4–6 s): fuori
    { at: 9, tipo: 'numero', testo: '29 €' },
    { at: 15, tipo: 'idea', prompt: 'batteria che si riempie' },
    { at: 22, tipo: 'numero', testo: '3 trucchi' },
    { at: 28, tipo: 'numero', testo: '2 volte' },                   // il quarto: fuori
  ], 40, 0, { quandoServe: true, occupati: [[4, 6]] });
  assert.deepEqual(m.map((x) => [x.tipo, x.at]), [['numero', 9], ['idea', 15], ['numero', 22]]);
  assert.match(PROMPT([{ a: 0, b: 2, t: 'ciao' }], 10, '', 0, true), /da 0 a 3 MOMENTI/);
  assert.doesNotMatch(PROMPT([{ a: 0, b: 2, t: 'ciao' }], 10, '', 0, true), /"titolo"/);
  assert.match(PROMPT([{ a: 0, b: 2, t: 'ciao' }], 10, ''), /da 3 a 5 MOMENTI/);
  assert.equal(rifiutaMotion('Motion graphic: no'), true);
  assert.equal(rifiutaMotion('Motion graphic: sì'), false);
  assert.equal(rifiutaMotion('Look: naturale'), false);
});

test('scene 3D dei titoli: ingressi puliti, niente rotazioni gratuite (Style Guide 4.4)', async () => {
  const { momentiInSpazi } = await import('./ultron.mjs');
  const [t] = momentiInSpazi([{ tipo: 'titolo', at: 2, dur: 3.8, testo: 'Cambia tutto' }]);
  assert.doesNotMatch(t.prompt, /gira verso/);
  assert.match(t.prompt, /push-in/);
  assert.match(t.prompt, /niente rotazioni/);
});

// 7/12 sound design: sfx_prompt da Gemini per numeri e idee, titoli muti, SFX sul fotogramma della grafica
test('ultron SFX: Gemini scrive sfx_prompt; tenuto per numeri e idee, mai per i titoli; arriva fino agli spazi', async () => {
  const { momentiInSpazi, spaziValidi } = await import('./ultron.mjs');
  assert.match(PROMPT([{ a: 0, b: 2, t: 'ciao' }], 10, ''), /"sfx_prompt"/);
  assert.match(PROMPT([{ a: 0, b: 2, t: 'ciao' }], 10, '', 0, true), /"sfx_prompt"/);
  const m = pulisciMomenti([
    { at: 0.4, tipo: 'titolo', testo: 'Cambia tutto', sfx_prompt: 'big whoosh' },
    { at: 5, tipo: 'numero', testo: '40 ore', sfx_prompt: '  a single  dry soft tick ' },
    { at: 10, tipo: 'idea', prompt: 'batteria che si riempie', sfx_prompt: 'subtle low cinematic sub whoosh' },
  ], 20);
  assert.deepEqual(m.map((x) => x.sfx_prompt), [undefined, 'a single dry soft tick', 'subtle low cinematic sub whoosh']);
  const spazi = spaziValidi(momentiInSpazi(m), 20, 5);
  assert.deepEqual(spazi.map((x) => x.sfx_prompt), [undefined, 'a single dry soft tick', 'subtle low cinematic sub whoosh']);
});

test('ultron SFX: ElevenLabs al posto del suono della scena; se non arriva resta la scena; titoli muti', async () => {
  const { suoniGrafiche, LIVELLO_SFX } = await import('./ultron.mjs');
  const fatti = [
    { tipo: 'titolo 3D', at: 1, dur: 3.8, wav: 'scena-titolo.wav' },
    { tipo: 'numero 3D', at: 6, dur: 3.2, wav: 'scena-numero.wav', sfx_prompt: 'tick' },
    { tipo: 'animazione', at: 11, dur: 3.6, wav: 'scena-idea.wav', sfx_prompt: 'whoosh' },
    { tipo: 'animazione', at: 16, dur: 3.6, wav: 'scena-mano.wav' },
  ];
  const chieste = [];
  const genera = async ({ prompt, durata }) => { chieste.push([prompt, durata]); return prompt === 'tick' ? { file: 'el-tick.mp3', da: 'api' } : null; };
  assert.equal(await suoniGrafiche(fatti, { genera, log: () => {} }), 1);
  assert.equal(fatti[0].wav, undefined, 'titolo muto');
  assert.deepEqual([fatti[1].wav, fatti[1].volume, fatti[1].sfx], ['el-tick.mp3', LIVELLO_SFX, 'elevenlabs']);
  assert.equal(fatti[2].wav, 'scena-idea.wav', 'ElevenLabs giù: resta il suono della scena');
  assert.equal(fatti[3].wav, 'scena-mano.wav', 'scena fatta a mano senza sfx_prompt: com\'era');
  assert.ok(chieste.every(([, d]) => d >= 1.5 && d <= 2.5), JSON.stringify(chieste));
  assert.ok(Math.abs(20 * Math.log10(LIVELLO_SFX) + 16) < 0.1);
});

test('ultron SFX: ingresso sul fotogramma esatto, ritardo dell\'SFX uguale all\'ingresso della grafica, volume per suono', async () => {
  const { aFotogramma, filtroSuoni } = await import('./ultron.mjs');
  assert.equal(aFotogramma(2.41, 30), 2.4);
  assert.equal(aFotogramma(2.44, 30), 2.433);
  assert.equal(aFotogramma(7.25, 25), 7.24);
  const at = aFotogramma(2.44, 30);
  const { filtro } = filtroSovrapposizioni([{ at, dur: 3.2 }], 1080, 1920);
  assert.match(filtro, /setpts=PTS-STARTPTS\+2\.433\/TB.*between\(t,2\.433,/);
  const a = filtroSuoni([{ at, volume: 0.158 }, { at: 7 }], 1);
  assert.match(a, /\[1:a\]aresample=48000,adelay=2433:all=1,volume=0\.158\[s0\]/);
  assert.match(a, /\[2:a\].*adelay=7000:all=1,volume=0\.32\[s1\]/);
});

test('ultron: cronometra somma i secondi per nome, anche se la funzione fallisce, e non registra testi', async () => {
  for (const k of Object.keys(tempiUltron)) delete tempiUltron[k];
  await cronometra('audio+Groq', async () => 'testo segreto');
  await assert.rejects(cronometra('Gemini', async () => { throw new Error('x'); }));
  assert.deepEqual(Object.keys(tempiUltron).sort(), ['Gemini', 'audio+Groq']);
  assert.ok(Object.values(tempiUltron).every((v) => typeof v === 'number'));
});
