// 🎯 allineamento forzato (scripts/allinea.py + allinea.mjs): Viterbi CTC in numpy su emissioni costruite a mano, numeri in
// lettere, parole lontane da Groq, controllo del grafo ONNX con due modelli finti (giusto e sbagliato), ripieghi su Groq.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { allineaParole, azzeraAllinea, preparaAllinea } from './allinea.mjs';

const QUI = path.dirname(fileURLToPath(import.meta.url));
const py = process.env.REGISTA_PYTHON || 'python3';
const ha = (m) => spawnSync(py, ['-c', `import ${m}`], { stdio: 'ignore' }).status === 0;
const conNumpy = ha('numpy'), conOnnx = ha('numpy, onnxruntime, onnx'), conFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const pyJson = (codice) => {
  const r = spawnSync(py, ['-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(QUI)}); import allinea as A\n${codice}`], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
  return JSON.parse(r.stdout);
};

test('Viterbi CTC: ritrova le parole dove le emissioni le mettono; numeri in lettere; lontano da Groq solo se è sicuro', { skip: !conNumpy && 'senza numpy' }, () => {
  const r = pyJson(`
import numpy as np
diz = {c: i for i, c in enumerate(A.MMS_FA)}
T = 200
lp = np.full((T, len(diz)), -20.0); lp[:, 0] = 0.0
def metti(testo, da, passo=3):
    t = da
    for c in testo:
        lp[t:t + passo, :] = -20.0; lp[t:t + passo, diz[c]] = 0.0; t += passo
        lp[t, :] = -20.0; lp[t, 0] = 0.0; t += 1
metti('ciao', 20)            # 0,40 s
metti('quarantacinque', 80)  # «45» detto in lettere, 1,60 s
metti('mondo', 160)          # 3,20 s
groq = [{'w': 'Ciao,', 's': 0.1, 'e': 0.9}, {'w': '45', 's': 1.4, 'e': 2.0}, {'w': 'mondo.', 's': 3.0, 'e': 3.9}]
nuove, trovate = A.allinea(groq, lp, diz, 4.0)
print(json.dumps({'nuove': nuove, 'trovate': trovate, 'lettere': A.in_lettere(2017), 'vuota': A.lettere('?!', diz),
  'lontana': A.allinea([{'w': 'ciao', 's': 2.5, 'e': 2.9}], lp, diz, 4.0),
  'incerta': A.allinea([{'w': 'ciao', 's': 2.5, 'e': 2.9}], np.where(lp == 0, -3.0, -20.0), diz, 4.0),
  'troppo': A.allinea([{'w': 'ciao', 's': 5.9, 'e': 6.3}], lp, diz, 7.0),
  'pausa': A.allinea([{'w': 'ciao', 's': 0.4, 'e': 0.7}, {'w': 'mondo', 's': 0.7, 'e': 3.6}], lp, diz, 4.0)}))`);
  assert.equal(r.trovate, 3);
  assert.ok(Math.abs(r.nuove[0].s - 0.40) < 0.03 && Math.abs(r.nuove[0].e - 0.70) < 0.05, JSON.stringify(r.nuove[0]));
  assert.ok(Math.abs(r.nuove[1].s - 1.60) < 0.03, `«45» → quarantacinque a 1,60 s: ${JSON.stringify(r.nuove[1])}`);
  assert.ok(Math.abs(r.nuove[2].s - 3.20) < 0.03, JSON.stringify(r.nuove[2]));
  assert.deepEqual(r.nuove.map((p) => p.w), ['Ciao,', '45', 'mondo.'], 'le parole restano scritte come le ha date Groq');
  assert.equal(r.lettere, 'duemiladiciassette');
  assert.deepEqual(r.vuota, []);
  // trovata a 0,40 s ma Groq la dava a 2,5 s: vince il modello solo se è sicuro, e mai oltre 5 s; non conta tra le «trovate»
  assert.equal(r.lontana[1], 0);
  assert.ok(Math.abs(r.lontana[0][0].s - 0.40) < 0.03, JSON.stringify(r.lontana));
  assert.equal(r.incerta[0][0].s, 2.5);
  assert.equal(r.troppo[0][0].s, 5.9);
  // il caso vero (23/12): dopo una pausa Groq fa partire «mondo» appena finisce «ciao», 2,5 s prima di quando si sente
  assert.ok(Math.abs(r.pausa[0][1].s - 3.20) < 0.03, `inizio di frase: ${JSON.stringify(r.pausa)}`);
});

// modello ONNX finto: audio (1, n) → (1, n/320, V) con una matrice fissa; V giusto (28 = MMS_FA) o sbagliato
function modelloFinto(file, V) {
  const r = spawnSync(py, ['-c', `
import numpy as np, onnx
from onnx import helper as h, TensorProto as T
W = np.random.default_rng(1).normal(0, 0.01, (320, ${V})).astype(np.float32)
g = h.make_graph([
  h.make_node('Reshape', ['audio', 'forma'], ['fot']),
  h.make_node('MatMul', ['fot', 'W'], ['logits'])], 'finto',
  [h.make_tensor_value_info('audio', T.FLOAT, [1, 'n'])], [h.make_tensor_value_info('logits', T.FLOAT, [1, 'f', ${V}])],
  [h.make_tensor('forma', T.INT64, [3], [1, -1, 320]), onnx.numpy_helper.from_array(W, 'W')])
m = h.make_model(g, opset_imports=[h.make_opsetid('', 13)]); m.ir_version = 8
onnx.save(m, ${JSON.stringify(file)})`], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
}

test('grafo ONNX: con il vocabolario giusto gira fino in fondo; sbagliato → log chiaro, tempi di Groq e niente altri tentativi', { skip: (!conOnnx || !conFfmpeg) && 'senza onnxruntime/onnx/ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'allinea-'));
  try {
    const audio = path.join(dir, 'voce.wav');
    spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=f=300:d=3:sample_rate=16000', '-ac', '1', audio]);
    const groq = [{ w: 'uno', s: 0.2, e: 0.6 }, { w: 'due', s: 1.2, e: 1.5 }, { w: 'tre', s: 2.2, e: 2.6 }];
    const giusto = path.join(dir, 'giusto.onnx'), sbagliato = path.join(dir, 'sbagliato.onnx');
    modelloFinto(giusto, 28);
    modelloFinto(sbagliato, 10);
    const righe = [];
    const log = (...a) => righe.push(a.join(' '));
    azzeraAllinea();
    const ok = allineaParole(audio, groq, { dir, log, env: { ALLINEA_MODELLO: giusto } });
    assert.equal(ok.parole.length, 3);
    assert.ok(ok.parole.every((p, i) => p.w === groq[i].w && p.e > p.s && (i === 0 || p.s >= ok.parole[i - 1].e)), JSON.stringify(ok.parole));
    assert.ok(righe.some((r) => /grafo .*audio.*logits/.test(r)), 'al primo giro i nomi del grafo vanno nel log');
    azzeraAllinea();
    righe.length = 0;
    const no = allineaParole(audio, groq, { dir, log, env: { ALLINEA_MODELLO: sbagliato } });
    assert.equal(no.allineate, false);
    assert.equal(no.parole, groq);
    assert.match(no.motivo, /grafo ONNX: vocabolario del modello 10, dizionario 28/);
    assert.ok(righe.some((r) => /grafo .*"logits"/.test(r)));
    assert.equal(allineaParole(audio, groq, { dir, log, env: { ALLINEA_MODELLO: sbagliato } }).motivo, 'spento', 'dopo un grafo sbagliato non riprova sulle altre clip');
  } finally { azzeraAllinea(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('ripieghi: senza modello, senza Python o con un indirizzo che non risponde restano i tempi di Groq', () => {
  const groq = [{ w: 'ciao', s: 0, e: 0.4 }];
  const righe = [];
  const log = (...a) => righe.push(a.join(' '));
  azzeraAllinea();
  assert.deepEqual(allineaParole('x.wav', groq, { log, env: {} }), { parole: groq, allineate: false, motivo: 'spento' });
  assert.ok(righe.some((r) => /allineamento spento: nessun modello/.test(r)));
  azzeraAllinea();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'allinea-'));
  const finto = path.join(dir, 'm.onnx');
  fs.writeFileSync(finto, 'x');
  assert.equal(allineaParole('x.wav', groq, { log, env: { ALLINEA_MODELLO: finto, REGISTA_PYTHON: path.join(dir, 'nessun-python') } }).allineate, false);
  azzeraAllinea();
  const r = allineaParole('x.wav', groq, { log, env: { ALLINEA_MODELLO_URL: 'https://127.0.0.1:9/modello.onnx', ALLINEA_DIR: dir } });
  assert.equal(r.allineate, false);
  assert.ok(righe.some((x) => /modello non scaricato da 127\.0\.0\.1/.test(x)));
  assert.ok(!fs.readdirSync(dir).some((f) => f.endsWith('.parte')), 'niente file a metà nella cache');
  assert.deepEqual(allineaParole('x.wav', [], { log, env: {} }).motivo, 'nessuna parola');
  azzeraAllinea();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('acceso di base in regista.yml (23/12): modello e dizionario dai rilasci del repo; «no» lo spegne', () => {
  const yml = fs.readFileSync(path.join(QUI, '..', '.github', 'workflows', 'regista.yml'), 'utf8');
  const base = 'https://github.com/DenLeone/video-regista/releases/download/allineatore-it-v1/allineatore-it-';
  assert.ok(yml.includes(`  ALLINEA_MODELLO_URL: \${{ vars.ALLINEA_MODELLO_URL || '${base}int8.onnx' }}`));
  assert.ok(yml.includes(`(vars.ALLINEA_MODELLO_URL == '' && '${base}dizionario.json')`), 'un altro modello non prende il dizionario di questo');
  azzeraAllinea();
  assert.equal(preparaAllinea({ env: { ALLINEA_MODELLO_URL: 'no' } }), null);
  azzeraAllinea();
});
