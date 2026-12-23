# Prova (23/12): i tempi grezzi dell'allineatore, senza la regola «entro 1 s da Groq», col punteggio di ogni parola.
#   python3 prova-grezzi.py <audio> <parole.json> <uscita.json> <modello.onnx> <dizionario.json>
import json, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, onnxruntime as ort
import allinea as A
audio, fp, uscita, modello, diz = sys.argv[1:6]
parole = json.load(open(fp, encoding='utf8')); diz = {k: int(v) for k, v in json.load(open(diz, encoding='utf8')).items()}
pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', audio, '-vn', '-ac', '1', '-ar', str(A.SR), '-f', 's16le', '-'], capture_output=True, check=True).stdout
lp = A.emissioni(ort.InferenceSession(modello, providers=['CPUExecutionProvider']), np.frombuffer(pcm, np.int16).astype(np.float32) / 32768.0)
toks, di = [], []
for i, p in enumerate(parole):
    t = A.lettere(p['w'], diz); toks += t; di += [i] * len(t)
spans = A.viterbi(lp, toks) or [None] * len(toks)
sec, per = A.PASSO / A.SR, {}
for k, tok, sp in zip(di, toks, spans):
    if sp is None: continue
    x = per.setdefault(k, {'a': sp[0], 'b': sp[1], 'p': [], 'n': 0})
    x['a'], x['b'] = min(x['a'], sp[0]), max(x['b'], sp[1])
    x['p'].append(float(lp[sp[0]:sp[1] + 1, tok].max())); x['n'] += 1
out = [None if i not in per else {'s': round(per[i]['a'] * sec, 3), 'e': round((per[i]['b'] + 1) * sec, 3), 'p': round(float(np.mean(per[i]['p'])), 3), 'n': per[i]['n']} for i in range(len(parole))]
json.dump(out, open(uscita, 'w'))
