# Allineamento forzato in cloud (4/12): riaggancia le parole di Groq all'audio con un modello CTC (MMS forced-aligner) in ONNX,
# sulla CPU del runner, senza torch. Come pc/locale/allinea.py (che usa torchaudio sulla scheda video): il testo è già noto,
# si cerca solo DOVE sta nell'audio. I numeri in cifre si allineano scritti in lettere; le parole che il modello non trova, o
# trova lontano da Groq senza esserne sicuro (VICINA, LONTANA, SICURA), tengono i tempi di Groq ristretti tra le vicine. Se meno di metà delle parole torna, tutto resta
# di Groq (uscita con "ok": false).
#   python3 scripts/allinea.py <audio> <parole.json> <uscita.json> <modello.onnx> [dizionario.json]
# Uscita: {"ok": bool, "motivo": str, "grafo": {...}, "parole": [{w, s, e}], "trovate": n}. Niente testo nei log (repo pubblico).
import json, re, subprocess, sys, unicodedata
import numpy as np

SR = 16000
PASSO = 320  # campioni per fotogramma di wav2vec2: 20 ms
# quanto il modello può stare lontano da Groq (23/12, 11 clip vere): Groq fa partire la prima parola dopo una pausa appena finisce quella
# prima, anche 1–3 s in anticipo. Fino a VICINA secondi vale il modello; fino a LONTANA solo se è sicuro della parola (media delle
# log-probabilità delle sue lettere sopra SICURA: quelle giuste stavano tra 0 e -0,83, una sbagliata a -5,9); oltre vale Groq
VICINA, LONTANA, SICURA = 1.0, 5.0, -1.0
# dizionario di torchaudio MMS_FA (bundle.get_dict(star=None)); un altro modello porta il suo (vocab.json: {"a": 1, ...})
MMS_FA = ['-', 'a', 'i', 'e', 'n', 'o', 'u', 't', 's', 'r', 'm', 'k', 'l', 'd', 'g', 'h', 'y', 'b', 'p', 'w', 'c', 'v', 'j', 'z', 'f', "'", 'q', 'x']

UNITA = 'zero uno due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove'.split()
DECINE = 'venti trenta quaranta cinquanta sessanta settanta ottanta novanta'.split()

def in_lettere(n):
    # come pc/locale/allinea.py: 2017 → duemiladiciassette
    if n < 20: return UNITA[n]
    if n < 100:
        d, u = DECINE[n // 10 - 2], n % 10
        return d + ('' if u == 0 else UNITA[u]) if u not in (1, 8) else d[:-1] + UNITA[u]
    if n < 1000:
        c, r = n // 100, n % 100
        return ('cento' if c == 1 else UNITA[c] + 'cento') + (in_lettere(r) if r else '')
    if n < 1_000_000:
        m, r = n // 1000, n % 1000
        return ('mille' if m == 1 else in_lettere(m) + 'mila') + (in_lettere(r) if r else '')
    m, r = n // 1_000_000, n % 1_000_000
    return ('unmilione' if m == 1 else in_lettere(m) + 'milioni') + (in_lettere(r) if r else '')

def lettere(parola, diz):
    # la parola come la dice il modello: minuscole senza accenti, cifre in lettere, solo i caratteri del dizionario
    t = unicodedata.normalize('NFD', str(parola).lower())
    t = ''.join(c for c in t if unicodedata.category(c) != 'Mn').replace('’', "'")
    t = re.sub(r'\d+', lambda m: in_lettere(int(m.group())) if len(m.group()) <= 9 else m.group(), t)
    return [diz[c] for c in t if c in diz and diz[c] != 0]

def viterbi(lp, token, blank=0):
    # allineamento CTC forzato: lp [T, V] log-probabilità, token [L] → per ogni token (inizio, fine) in fotogrammi, o None
    # se non ci sta. Stati 2L+1 (blank, t1, blank, t2, …, blank); da uno stato si resta, si passa al seguente, o si salta il
    # blank tra due token diversi. Un ciclo sui fotogrammi, vettoriale sugli stati
    T, L = lp.shape[0], len(token)
    if L == 0 or T < L: return None
    stati = np.full(2 * L + 1, blank, dtype=np.int64)
    stati[1::2] = token
    S = len(stati)
    salto = np.zeros(S, dtype=bool)
    salto[3::2] = np.asarray(token[1:]) != np.asarray(token[:-1])
    NEG = -1e30
    v = np.full(S, NEG)
    v[0], v[1] = lp[0, stati[0]], lp[0, stati[1]]
    da = np.zeros((T, S), dtype=np.int8)  # 0 = resta, 1 = dal precedente, 2 = salto di due
    for t in range(1, T):
        uno = np.concatenate(([NEG], v[:-1]))
        due = np.where(salto, np.concatenate(([NEG, NEG], v[:-2])), NEG)
        scelte = np.stack([v, uno, due])
        da[t] = np.argmax(scelte, axis=0)
        v = scelte[da[t], np.arange(S)] + lp[t, stati]
    s = S - 1 if v[S - 1] >= v[S - 2] else S - 2
    if v[s] <= NEG / 2: return None
    percorso = np.empty(T, dtype=np.int64)
    for t in range(T - 1, -1, -1):
        percorso[t] = s
        s -= int(da[t, s])
    spans = [None] * L
    for t, st in enumerate(percorso):
        if st % 2 == 1:
            k = st // 2
            spans[k] = (t, t) if spans[k] is None else (spans[k][0], t)
    return spans

def controlla_grafo(sessione, n_diz):
    # nomi e forme del grafo ONNX: un ingresso (1, campioni) float, un'uscita (1, fotogrammi, vocabolario) con il vocabolario
    # grande come il dizionario (o +1 per la «stella» di MMS). Ritorna (info, motivo dell'errore o None)
    ing, usc = sessione.get_inputs(), sessione.get_outputs()
    info = {'ingressi': [[i.name, i.type, list(map(str, i.shape))] for i in ing], 'uscite': [[o.name, o.type, list(map(str, o.shape))] for o in usc]}
    if len(ing) != 1: return info, f'il modello ha {len(ing)} ingressi, ne serve 1 (l\'audio)'
    if 'float' not in ing[0].type or len(ing[0].shape) != 2: return info, f'ingresso {ing[0].name} {ing[0].type} {ing[0].shape}: serve float (1, campioni)'
    if not usc or len(usc[0].shape) != 3: return info, f'uscita {usc[0].name if usc else "-"}: serve (1, fotogrammi, vocabolario)'
    voc = usc[0].shape[2]
    if isinstance(voc, int) and voc not in (n_diz, n_diz + 1): return info, f'vocabolario del modello {voc}, dizionario {n_diz}: non combaciano'
    return info, None

def emissioni(sessione, audio):
    # a pezzi di 30 s con 1 s di contesto per lato (l'attenzione su 90 s intera chiederebbe troppa memoria), log_softmax
    nome = sessione.get_inputs()[0].name
    pezzo, ctx = 30 * SR, 1 * SR
    out = []
    for a in range(0, len(audio), pezzo):
        x0, x1 = max(0, a - ctx), min(len(audio), a + pezzo + ctx)
        x = audio[x0:x1]
        x = (x - x.mean()) / (x.std() + 1e-7)  # come il feature extractor di wav2vec2 (do_normalize)
        e = sessione.run(None, {nome: x[None, :].astype(np.float32)})[0][0]
        k0 = (a - x0) // PASSO
        k1 = k0 + (min(len(audio), a + pezzo) - a + PASSO - 1) // PASSO
        out.append(e[k0:min(k1, len(e))])
    e = np.concatenate(out).astype(np.float64)
    m = e.max(axis=1, keepdims=True)
    return e - m - np.log(np.exp(e - m).sum(axis=1, keepdims=True))

def allinea(parole, lp, diz, durata):
    # parole di Groq [{w, s, e}] + log-probabilità → parole con i tempi nuovi; trovate = quante tornano entro VICINA da Groq
    toks, di = [], []
    for i, p in enumerate(parole):
        t = lettere(p['w'], diz)
        toks += t
        di += [i] * len(t)
    spans = viterbi(lp, toks) if toks else None
    nuove = [dict(p) for p in parole]
    trovate = 0
    if spans:
        per = {}
        for (k, tok, sp) in zip(di, toks, spans):
            if sp is None: continue
            a, b, voti = per.get(k, (sp[0], sp[1], []))
            per[k] = (min(a, sp[0]), max(b, sp[1]), voti + [float(lp[sp[0]:sp[1] + 1, tok].max())])
        sec = PASSO / SR
        for i, (a, b, voti) in per.items():
            s, e = a * sec, min(durata, (b + 1) * sec)
            lontana = abs(s - parole[i]['s'])
            if lontana <= VICINA or (lontana <= LONTANA and sum(voti) / len(voti) > SICURA):
                nuove[i]['s'], nuove[i]['e'] = round(s, 3), round(max(e, s + 0.04), 3)
                trovate += lontana <= VICINA
    # le parole rimaste con i tempi di Groq si stringono tra le vicine (mai sovrapposte, mai all'indietro)
    for i, p in enumerate(nuove):
        if i: p['s'] = round(max(p['s'], nuove[i - 1]['e']), 3)
        if i < len(nuove) - 1: p['e'] = round(min(p['e'], max(p['s'] + 0.04, nuove[i + 1]['s'])), 3)
        p['e'] = round(max(p['e'], p['s'] + 0.02), 3)
    return nuove, trovate

def main():
    sorgente, file_parole, uscita, modello = sys.argv[1:5]
    parole = json.load(open(file_parole, encoding='utf8'))
    diz = {c: i for i, c in enumerate(MMS_FA)}
    if len(sys.argv) > 5:
        diz = {str(k): int(v) for k, v in json.load(open(sys.argv[5], encoding='utf8')).items()}
    risposta = {'ok': False, 'motivo': '', 'grafo': None, 'parole': parole, 'trovate': 0}
    try:
        import onnxruntime as ort
        sessione = ort.InferenceSession(modello, providers=['CPUExecutionProvider'])
        risposta['grafo'], errore = controlla_grafo(sessione, max(diz.values()) + 1)
        if errore:
            risposta['motivo'] = f'grafo ONNX: {errore}'
        else:
            pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', sorgente, '-vn', '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'], capture_output=True, check=True).stdout
            audio = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768.0
            nuove, trovate = allinea(parole, emissioni(sessione, audio), diz, len(audio) / SR)
            risposta['trovate'] = trovate
            if trovate * 2 < len(parole):
                risposta['motivo'] = f'solo {trovate} parole su {len(parole)} ritrovate: restano i tempi di Groq'
            else:
                risposta.update(ok=True, parole=nuove)
    except Exception as e:  # mai un errore che ferma il montaggio: chi chiama tiene Groq
        # solo il tipo: il messaggio può contenere percorsi (repo pubblico)
        risposta['motivo'] = f'errore {type(e).__name__}'
    json.dump(risposta, open(uscita, 'w', encoding='utf8'), ensure_ascii=False)
    print(json.dumps({k: risposta[k] for k in ('ok', 'motivo', 'grafo', 'trovate')}, ensure_ascii=False))

if __name__ == '__main__':
    main()
