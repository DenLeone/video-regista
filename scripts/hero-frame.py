# 🦸 Hero Frame (4/12): per ogni secondo di un B-roll quanto è nitido (varianza del Laplaciano) e quanto si muove (flusso ottico
# Farneback tra due fotogrammi vicini) e quanto trema (scossa: quanto cambia il movimento d'insieme da un fotogramma all'altro;
# una panoramica lenta col gimbal si muove ma non trema). ffmpeg decodifica solo 4 fotogrammi al secondo, 256×256 in grigi (le misure servono a
# confrontare i secondi della stessa clip, la forma schiacciata non conta), e al massimo i primi `--max` secondi: i B-roll 4K
# lunghi non bruciano minuti. Le finestre buone le sceglie scripts/hero-frame.mjs.
#   python3 scripts/hero-frame.py <video> <uscita.json> [--max 45] [--fps 4]
# Uscita: {"fino": secondi analizzati, "secondi": [[t, nitidezza, moto, scossa], ...]} (px tra due fotogrammi a 256 px)
import json, subprocess, sys
import numpy as np
import cv2

LATO = 256

def main():
    video, uscita = sys.argv[1:3]
    arg = sys.argv[3:]
    massimo = float(arg[arg.index('--max') + 1]) if '--max' in arg else 45.0
    fps = int(arg[arg.index('--fps') + 1]) if '--fps' in arg else 4
    # -t prima di -i: ffmpeg smette di leggere dopo `massimo` secondi
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-t', str(massimo), '-i', video, '-an', '-vf', f'fps={fps},scale={LATO}:{LATO},format=gray',
                          '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
    quadri = np.frombuffer(raw, np.uint8).reshape(-1, LATO, LATO)
    nit, moto, vett = [], [], []
    for i, g in enumerate(quadri):
        nit.append(float(cv2.Laplacian(g, cv2.CV_64F).var()))
        if i == 0:
            moto.append(0.0)
            vett.append(np.zeros(2))
            continue
        f = cv2.calcOpticalFlowFarneback(quadri[i - 1], g, None, 0.5, 3, 15, 3, 5, 1.2, 0)
        moto.append(float(np.sqrt((f ** 2).sum(axis=2)).mean()))
        vett.append(np.median(f.reshape(-1, 2), axis=0))  # movimento d'insieme (camera)
    if len(moto) > 1: moto[0], vett[0] = moto[1], vett[1]
    scossa = [0.0] + [float(np.linalg.norm(vett[i] - vett[i - 1])) for i in range(1, len(vett))]
    secondi = []
    for s in range(0, len(quadri), fps):
        n, m, k = nit[s:s + fps], moto[s:s + fps], scossa[s:s + fps]
        secondi.append([s // fps, round(float(np.median(n)), 1), round(float(np.mean(m)), 2), round(float(np.mean(k)), 2)])
    json.dump({'fino': round(len(quadri) / fps, 2), 'secondi': secondi}, open(uscita, 'w'))
    print(json.dumps({'secondi': len(secondi)}))

if __name__ == '__main__':
    main()
