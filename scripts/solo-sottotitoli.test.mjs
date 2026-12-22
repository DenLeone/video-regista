import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  comandiVideoSoloSottotitoli,
  costruisciPianoSoloSottotitoli,
  isSoloSottotitoli,
  sanitizzaGraficaSoloSottotitoli,
} from './solo-sottotitoli.mjs';
import { adattaRegiaAParametricReel, caricaStileProduzione } from './stili/adatta-regia.mjs';
import { zoomDelClip } from '../src/motion/zoom.ts';
import { leggiStile } from './stile-su-misura.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('isSoloSottotitoli: default false e parsing booleano esplicito', () => {
  assert.equal(isSoloSottotitoli({}), false);
  assert.equal(isSoloSottotitoli({ SOLO_SOTTOTITOLI: '' }), false);
  assert.equal(isSoloSottotitoli({ SOLO_SOTTOTITOLI: 'false' }), false);
  assert.equal(isSoloSottotitoli({ SOLO_SOTTOTITOLI: '0' }), false);
  assert.equal(isSoloSottotitoli({ SOLO_SOTTOTITOLI: 'true' }), true);
  assert.equal(isSoloSottotitoli({ SOLO_SOTTOTITOLI: '1' }), true);
  assert.equal(isSoloSottotitoli({ SOLO_SOTTOTITOLI: true }), true);
});

test('regista.yml dichiara input booleano solo_sottotitoli (default false) e lo propaga ai job', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'regista.yml'), 'utf8');
  assert.match(yml, /solo_sottotitoli:\s*\n[\s\S]*?type:\s*boolean[\s\S]*?default:\s*false/);
  const occ = yml.match(/SOLO_SOTTOTITOLI:\s*\$\{\{\s*inputs\.solo_sottotitoli\s*\}\}/g) || [];
  assert.ok(occ.length >= 3, `attese almeno 3 propagazioni SOLO_SOTTOTITOLI (monta, pezzo, unisci), trovate ${occ.length}`);
  // il rilancio (dal 22/12) rimanda tutti gli input dell'evento: la prova vera è in regista-privacy.test.mjs
  assert.match(yml, /inputs: \(\(\.inputs \/\/ \{\} \| with_entries\(select\(\.value != null\)\)\) \+ \{tentativo: "2"\}\)/);
});

test('costruisciPianoSoloSottotitoli bypassa tagli, B-roll, zoom, SFX e card preservando video/audio e parole', () => {
  const { regia, piano } = costruisciPianoSoloSottotitoli({
    nome: 'Reel Già Editato',
    fps: 25,
    sorgenti: [
      {
        id: 'edit_finale',
        file: 'edit_finale.mp4',
        tipo: 'video',
        durata: 42.5,
        orient: 'v',
        haAudio: true,
        parole: [
          { w: 'Questo', s: 0.2, e: 0.5 },
          { w: 'video', s: 0.5, e: 0.9 },
          { w: 'resta', s: 0.9, e: 1.3 },
          { w: 'intatto.', s: 1.3, e: 1.8 },
        ],
      },
    ],
  });

  assert.equal(regia.soloSottotitoli, true);
  assert.equal(piano.soloSottotitoli, true);
  assert.equal(piano.clips.length, 1);
  assert.equal(piano.clips[0].start, 0);
  assert.equal(piano.clips[0].end, 42.5);
  assert.equal(piano.clips[0].punch, false);
  assert.equal(piano.clips[0].broll, false);
  assert.equal(piano.clips[0].muto, false);
  assert.equal(piano.clips[0].volume, 1);
  assert.equal(piano.microPush, false);
  assert.equal(piano.zoomConcetti, false);
  assert.equal(piano.sfx, false);
  assert.equal(piano.keywords.length, 0);
  assert.equal(piano.schede.length, 0);
  assert.equal(piano.moduli.length, 0);
  assert.equal(piano.parole.length, 4);
  assert.equal(piano.parole[0].w, 'Questo');
  assert.equal(piano.parole[0].at, 0.2);
});

test('comandiVideoSoloSottotitoli: remux lossless -c copy su MP4 compatibile e zero crop/zoom su VFR/10-bit', () => {
  const compat = comandiVideoSoloSottotitoli(
    {
      originale: '/tmp/pronto.mp4',
      haAudio: true,
      codec: 'h264',
      audioCodec: 'aac',
      vfr: false,
      colore: { pix: 'yuv420p', trc: 'bt709' },
    },
    '/tmp/out.mp4',
    { fps: 30 },
  );
  assert.equal(compat.modalita, 'copy');
  assert.ok(compat.args.includes('-c') && compat.args.includes('copy'));
  assert.equal(compat.args.includes('-vf'), false);

  const vfr10bit = comandiVideoSoloSottotitoli(
    {
      originale: '/tmp/sony_iphone.mov',
      haAudio: true,
      codec: 'hevc',
      audioCodec: 'aac',
      vfr: true,
      colore: { pix: 'yuv420p10le', trc: 'bt709' },
      preventivo: { vfr: true, dieciBit: true, codec: 'hevc' },
    },
    '/tmp/out2.mp4',
    { fps: 25 },
  );
  assert.equal(vfr10bit.modalita, 'transcode-conservativo');
  const vfIdx = vfr10bit.args.indexOf('-vf');
  assert.ok(vfIdx >= 0);
  const vf = vfr10bit.args[vfIdx + 1];
  assert.ok(vf.includes('format=yuv420p'));
  assert.ok(vf.includes('fps=25'));
  assert.equal(/crop=|scale=|lut3d=/.test(vf), false, `nessun crop/scale/lut consentito: ${vf}`);
  // Audio AAC originale copiato senza ricodifica
  const caIdx = vfr10bit.args.indexOf('-c:a');
  assert.equal(vfr10bit.args[caIdx + 1], 'copy');
});

test('solo_sottotitoli carica correttamente almeno 2 stili parametrici diversi (blackden-v1 e blackden-ritmo-v1) con zero zoom/crop/tagli', () => {
  const { piano } = costruisciPianoSoloSottotitoli({
    nome: 'Test Due Stili',
    fps: 30,
    sorgenti: [
      {
        id: 'edit',
        file: 'seg_000.mp4',
        tipo: 'video',
        durata: 12,
        orient: 'h',
        haAudio: true,
        parole: [
          { w: 'Prima', s: 0.3, e: 0.7 },
          { w: 'frase', s: 0.7, e: 1.2 },
          { w: 'del', s: 1.2, e: 1.5 },
          { w: 'video.', s: 1.5, e: 2.1 },
        ],
      },
    ],
  });

  // Stile 1: blackden-v1
  const s1 = caricaStileProduzione('blackden-v1');
  const res1 = adattaRegiaAParametricReel({ piano, style: s1.style, formato: '4:3' });

  // Stile 2: blackden-ritmo-v1
  const s2 = caricaStileProduzione('blackden-ritmo-v1');
  const res2 = adattaRegiaAParametricReel({ piano, style: s2.style, formato: '9:16' });

  for (const [nome, res, atteso] of [
    ['blackden-v1', res1, s1.style],
    ['blackden-ritmo-v1', res2, s2.style],
  ]) {
    assert.equal(res.props.clips.length, 1, `${nome}: 1 clip intera`);
    assert.equal(res.props.clips[0].start, 0, `${nome}: start 0`);
    assert.equal(res.props.clips[0].end, 12, `${nome}: end 12`);
    assert.equal(res.props.clips[0].punch, false, `${nome}: niente punch`);
    assert.equal(res.props.clips[0].cropX, undefined, `${nome}: nessun crop pan/4:3`);
    assert.equal(res.props.punchIns.length, 0, `${nome}: nessun punchIn`);
    assert.equal(res.props.hook, null, `${nome}: nessun hook`);
    assert.equal(res.props.cards.length, 0, `${nome}: nessuna card`);
    assert.equal(res.props.moduli.length, 0, `${nome}: nessun modulo`);
    assert.equal(res.props.sfxEnabled, false, `${nome}: nessun SFX`);
    assert.equal(res.props.musica, null, `${nome}: nessuna musica`);
    // Zoom sempre 1.000 in ogni istante del video
    for (const t of [0, 0.5, 3, 6, 11.5]) {
      assert.equal(zoomDelClip(res.props.clips[0], 0, t, res.props.style, res.props.punchIns), 1, `${nome}: zoom 1 a t=${t}`);
    }
    // Font, colori, ombre, animazioni e safe zone dello stile scelto preservati
    assert.equal(res.props.style.subtitles.fontId, atteso.subtitles.fontId);
    assert.equal(res.props.style.subtitles.color, atteso.subtitles.color);
    assert.equal(res.props.style.subtitles.accentColor, atteso.subtitles.accentColor);
    assert.deepEqual(res.props.style.subtitles.shadow, atteso.subtitles.shadow);
    assert.deepEqual(res.props.style.subtitles.entryAnimation, atteso.subtitles.entryAnimation);
    assert.equal(res.props.style.canvas.safeZone.xMin, 60);
    assert.equal(res.props.style.canvas.safeZone.xMax, 1020);
    assert.equal(res.props.style.canvas.safeZone.yMin, 240);
    assert.equal(res.props.style.canvas.safeZone.yMax, 1530);
    assert.equal(res.props.words.length, 4);
  }

  // I due stili devono effettivamente avere configurazioni sottotitoli distinte
  assert.notEqual(res1.props.style.subtitles.fontId, res2.props.style.subtitles.fontId);
});

test('solo_sottotitoli con stile SuMisura da Stili/<stile>/stile.txt preserva font/colori e azzera look/vignetta/musica', () => {
  const { grafica } = leggiStile(
    [
      'Font sottotitoli: Playfair Display Bold',
      'Colore sottotitoli: #FFF8E7',
      'Colore accento: #F5B041',
      'Sottotitoli: parola',
      'Maiuscolo sottotitoli: sì',
      'Look: bianco e nero',
      'Vignetta: forte',
      'Musica: qualsiasi',
    ].join('\n'),
    'MioStileDrive',
  );
  const pulita = sanitizzaGraficaSoloSottotitoli(grafica);
  assert.equal(pulita.fontSottotitoli.famiglia, 'Playfair Display');
  assert.equal(pulita.coloreSottotitoli, '#FFF8E7');
  assert.equal(pulita.maiuscolo, true);
  assert.equal(pulita.sottotitoli, 'parola');
  assert.equal(pulita.look, 'nessuno');
  assert.equal(pulita.vignetta, 0);
  assert.equal(pulita.musica, undefined);
  assert.equal(pulita.fumo, false);
});
