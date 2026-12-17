#!/usr/bin/env python3
# Ritaglio della persona da una clip: video con canale alfa (WebM VP9) con solo la persona,
# messo sopra le scritte grandi così sembrano passare dietro a Denis.
# Segmentazione MediaPipe (modello selfie multiclass: tutto tranne lo sfondo = persona).
#
# Uso: python3 ritaglio.py <clip.mp4> <uscita.webm> <modello.tflite> [durata_s] [inizio_s] [morbido]
# «morbido» (sottotitoli gerarchia-3): bordo sfumato di qualche pixel e media della maschera sugli ultimi 3 fotogrammi,
# così la parola gigante dietro la persona non sfarfalla. Senza, tutto come prima.

import json
from collections import deque
import subprocess
import sys

import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions
from mediapipe.tasks.python import vision


def piatta(m):
    # MediaPipe 1.4 dà le maschere (h, w, 1), le versioni prima (h, w): qui sempre (h, w)
    return m[..., 0] if m.ndim == 3 else m


def sfuma(a, r):
    # media su un quadrato di lato 2r+1 (due passate con le somme cumulate), solo numpy
    for asse in (0, 1):
        p = np.pad(a, [(r + 1, r) if i == asse else (0, 0) for i in range(2)], mode='edge')
        c = np.cumsum(p, axis=asse, dtype=np.float32)
        a = (np.take(c, range(2 * r + 1, c.shape[asse]), axis=asse) - np.take(c, range(0, c.shape[asse] - 2 * r - 1), axis=asse)) / (2 * r + 1)
    return a


def main():
    src, out, modello = sys.argv[1], sys.argv[2], sys.argv[3]
    durata = sys.argv[4] if len(sys.argv) > 4 else None
    inizio = sys.argv[5] if len(sys.argv) > 5 else None
    morbido = len(sys.argv) > 6 and sys.argv[6] == 'morbido'
    ultimi = deque(maxlen=3)
    info = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate',
                           '-of', 'csv=p=0', src], capture_output=True, text=True, check=True).stdout.strip().split(',')
    w, h = int(info[0]), int(info[1])
    fps = info[2]
    leggi = subprocess.Popen(['ffmpeg', '-v', 'error', *(['-ss', inizio] if inizio else []), *(['-t', durata] if durata else []), '-i', src, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                             stdout=subprocess.PIPE)
    scrivi = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{w}x{h}', '-r', fps, '-i', '-',
                               '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '6M', '-deadline', 'realtime', '-cpu-used', '8',
                               '-auto-alt-ref', '0', out], stdin=subprocess.PIPE)
    opzioni = vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=modello),
                                           running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True)
    n = 0
    campioni = []  # [t, cima, mento] in frazioni dell'altezza: serve a mettere le parole sotto il mento e dietro la punta della testa
    passo = max(1, round(eval(fps) / 3))
    with vision.ImageSegmenter.create_from_options(opzioni) as seg:
        while True:
            buf = leggi.stdout.read(w * h * 3)
            if len(buf) < w * h * 3:
                break
            img = np.frombuffer(buf, np.uint8).reshape(h, w, 3)
            r = seg.segment_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=img), int(n * 1000 / eval(fps)))
            # maschera 0 = sfondo: la persona è 1 - sfondo; bordi morbidi ma netti
            sfondo = piatta(r.confidence_masks[0].numpy_view())
            alfa = np.clip((1.0 - sfondo - 0.35) / 0.3, 0, 1)
            if morbido:
                ultimi.append(sfuma(alfa, max(1, w // 400)))
                alfa = sum(ultimi) / len(ultimi)
            if n % passo == 0 and len(r.confidence_masks) > 3:
                # classi del modello multiclasse: 0 sfondo, 1 capelli, 2 pelle del corpo, 3 pelle del viso, 4 vestiti, 5 altro
                viso = (piatta(r.confidence_masks[3].numpy_view()) > 0.5).sum(axis=1)
                persona = (alfa > 0.5).sum(axis=1)
                righe_viso = np.where(viso > max(4, w // 90))[0]
                righe_persona = np.where(persona > max(4, w // 90))[0]
                if len(righe_viso) and len(righe_persona):
                    campioni.append([round(n / eval(fps), 2), round(float(righe_persona[0]) / h, 4), round(float(righe_viso[-1]) / h, 4)])
            rgba = np.dstack([img, (alfa * 255).astype(np.uint8)])
            scrivi.stdin.write(rgba.tobytes())
            n += 1
    scrivi.stdin.close()
    scrivi.wait()
    leggi.wait()
    with open(out + '.mento.json', 'w') as f:
        json.dump({'inizio': float(inizio or 0), 'campioni': campioni}, f)
    print(f'ritaglio: {n} fotogrammi {w}x{h}, {len(campioni)} misure del viso')


if __name__ == '__main__':
    main()
