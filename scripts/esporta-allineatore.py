# Prova dell'allineatore (22/12): un modello CTC italiano da Hugging Face → ONNX per scripts/allinea.py (fp32 e int8) + dizionario.
#   python3 scripts/esporta-allineatore.py <modello HF> <cartella di uscita>
# Si ferma se la licenza non permette l'uso commerciale (MMS, il modello previsto il 4/12, è CC-BY-NC).
# Il grafo esce già adatto ad allinea.py: lettere accentate sommate a quelle senza accento, il separatore di parola «|» sommato al blank.
import json, os, re, sys, unicodedata, urllib.request

APERTE = {'apache-2.0', 'mit', 'bsd-2-clause', 'bsd-3-clause', 'cc0-1.0', 'cc-by-4.0'}

def gruppi(voc, blank, separatore='|'):
    # vocabolario del modello → classi di allinea.py: 0 = blank (con «|»), poi una per lettera senza accento
    classi, diz = [[blank]], {'-': 0}
    for c, i in sorted(voc.items(), key=lambda x: x[1]):
        if i == blank: continue
        if c == separatore: classi[0].append(i); continue
        base = ''.join(x for x in unicodedata.normalize('NFD', c.lower()) if unicodedata.category(x) != 'Mn').replace('’', "'")
        if len(base) != 1 or not (base.isalpha() or base == "'"): continue
        if base not in diz: diz[base] = len(classi); classi.append([])
        classi[diz[base]].append(i)
    return classi, diz

def main():
    nome, fuori = sys.argv[1:3]
    os.makedirs(fuori, exist_ok=True)
    scheda = urllib.request.urlopen(f'https://huggingface.co/{nome}/raw/main/README.md', timeout=60).read().decode('utf8')
    testa = scheda.split('---')[1] if scheda.startswith('---') else ''
    m = re.search(r'^license:\s*\n?\s*-?\s*([\w.-]+)', testa, re.M)
    licenza = (m.group(1) if m else 'non dichiarata').lower()
    print(json.dumps({'licenza': licenza}), flush=True)
    if licenza not in APERTE: sys.exit(3)
    import torch
    from transformers import Wav2Vec2ForCTC
    from huggingface_hub import hf_hub_download
    voc = json.load(open(hf_hub_download(nome, 'vocab.json'), encoding='utf8'))
    rete = Wav2Vec2ForCTC.from_pretrained(nome, attn_implementation='eager').eval()
    classi, diz = gruppi(voc, rete.config.pad_token_id)

    class Adatta(torch.nn.Module):
        def __init__(self):
            super().__init__(); self.rete = rete
        def forward(self, audio):
            lp = torch.log_softmax(self.rete(audio).logits, dim=-1)
            return torch.stack([torch.logsumexp(lp[:, :, c], dim=-1) for c in classi], dim=-1)

    f = os.path.join(fuori, 'fp32.onnx')
    with torch.no_grad():
        torch.onnx.export(Adatta(), (torch.randn(1, 48000),), f, input_names=['audio'], output_names=['lp'], opset_version=17, dynamo=False,
                          dynamic_axes={'audio': {1: 'n'}, 'lp': {1: 'f'}})
    json.dump(diz, open(os.path.join(fuori, 'dizionario.json'), 'w', encoding='utf8'), ensure_ascii=False)
    from onnxruntime.quantization import QuantType, quantize_dynamic
    quantize_dynamic(f, os.path.join(fuori, 'int8.onnx'), weight_type=QuantType.QInt8, op_types_to_quantize=['MatMul'])
    print(json.dumps({'classi': len(classi), 'mb': {k: round(os.path.getsize(os.path.join(fuori, f'{k}.onnx')) / 1e6) for k in ('fp32', 'int8')}}), flush=True)

if __name__ == '__main__':
    main()
