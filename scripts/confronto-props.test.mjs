// Confronto stili (21/12): tutte e tre le anteprime da 10 s crollavano in Remotion con
// «The "from" prop of a sequence must be finite, but got NaN». Causa: confrontaStili dava a ParametricReel il piano.json
// grezzo (clip senza `fromSec`: Math.round(undefined * fps) = NaN) invece dei props dell'adattatore. Fixture = piano con la
// forma di quello vero (3 clip a 25 fps, già tagliato a 10 s; icone, atti e vuoto restano oltre i 10 s) ma testi, nomi e ID inventati.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { propsParametrici, WORK } from './regista.mjs';
import { eventiSfx } from '../src/motion/sfx.ts';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const piano = () => JSON.parse(fs.readFileSync(path.join(AQUI, 'fixtures', 'piano-confronto-10s.json'), 'utf8'));
const STILI = ['blackden-v1', 'blackden-cinema-v1', 'blackden-ritmo-v1'];
const finito = (n) => typeof n === 'number' && Number.isFinite(n);

// i `from` che ParametricReelComposition passa a <Sequence>: clip (fromSec·fps), moduli (startSec), colpi SFX (frame)
function fromDelleSequence(props) {
  const { fps, clips, moduli = [], cards = [], punchIns = [], hook, words = [], sfxEnabled } = props;
  const da = clips.map((c) => ({ dove: `clip ${c.file}`, from: Math.round(c.fromSec * fps), dur: Math.max(1, Math.round(c.durSec * fps)) }));
  for (const m of moduli) da.push({ dove: `modulo ${m.tipo}`, from: Math.round(m.startSec * fps), dur: Math.round((m.endSec - m.startSec) * fps) });
  if (sfxEnabled) {
    const colpi = eventiSfx({
      profilo: props.style.sfxProfile, fps, hook, punchIns, cards, moduli, scala: props.sfxVolumeScale ?? 1,
      parolePop: words.map((w) => ({ startSec: w.startSec })),
    });
    for (const c of colpi) da.push({ dove: `sfx ${c.ruolo}`, from: c.frame, dur: Math.round(fps * 1.2) });
  }
  return da;
}

for (const stile of STILI) {
  test(`confronto 10 s · ${stile}: nessun <Sequence> con from o durata NaN`, async () => {
    fs.mkdirSync(WORK, { recursive: true });
    const { file, adapted } = await propsParametrici(piano(), null, stile);
    const props = JSON.parse(fs.readFileSync(file, 'utf8')); // quello che legge davvero Remotion
    assert.equal(props.clips.length, 3);
    assert.equal(props.fps, 25);
    assert.equal(props.durationSec, 10);
    const sequenze = fromDelleSequence(props);
    assert.ok(sequenze.length >= 3);
    for (const s of sequenze) {
      assert.ok(finito(s.from) && s.from >= 0, `${s.dove}: from ${s.from}`);
      assert.ok(finito(s.dur), `${s.dove}: durata ${s.dur}`);
    }
    assert.deepEqual(props.clips.map((c) => c.fromSec), [0, 4.32, 8.6]);
    assert.equal(adapted.props.clips.length, props.clips.length);
  });
}

test('il piano grezzo NON è utilizzabile come props di ParametricReel (clip senza fromSec): è il bug del confronto', () => {
  const grezzo = piano();
  assert.ok(grezzo.clips.every((c) => c.fromSec === undefined));
  assert.ok(Number.isNaN(Math.round(grezzo.clips[0].fromSec * grezzo.fps)));
});

test('confrontaStili renderizza ParametricReel solo con i props dell\'adattatore', () => {
  const src = fs.readFileSync(path.join(AQUI, 'regista.mjs'), 'utf8');
  const corpo = src.slice(src.indexOf('async function confrontaStili'));
  const riga = corpo.split('\n').find((r) => r.includes('renderizza(out, uno.stile'));
  assert.ok(riga && riga.includes('propsParametrici('), `render del confronto senza adattatore: ${riga}`);
});
