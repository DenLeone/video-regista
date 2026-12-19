#!/usr/bin/env python3
# Ritaglio della persona da una clip: video con canale alfa (WebM VP9) con solo la persona,
# messo sopra le scritte grandi così sembrano passare dietro a Denis.
# Segmentazione MediaPipe (modello selfie multiclass: tutto tranne lo sfondo = persona).
#
# Uso: python3 ritaglio.py <clip.mp4> <uscita.webm> <modello.tflite> [durata_s] [inizio_s] [morbido] [--contorno "#RRGGBB:px"]
# «morbido» (sottotitoli gerarchia-3): bordo sfumato di qualche pixel e media della maschera sugli ultimi 3 fotogrammi,
# così la parola gigante dietro la persona non sfarfalla. Senza, tutto come prima.
# --contorno (blackden-tahrima-v1, split_scene; opzionale e spento di base: senza, l'uscita è identica a prima, gerarchia-3 compresa):
# oltre all'uscita normale scrive «<uscita>.c.webm» con la persona e un contorno pieno e netto di `px` pixel (1–12) del colore dato.
# Prima di dilatare l'alfa si puliscono i pixel isolati di MediaPipe (apertura 3×3 e componenti piccole), così il bordo resta continuo.

import json
from collections import deque
import os
import re
import subprocess
import sys

import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions
from mediapipe.tasks.python import vision

try:
    import cv2  # c'è con mediapipe; senza, si va di sola numpy (più lenta)
except Exception:  # pragma: no cover
    cv2 = None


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


def estrai_opzioni(argv):
    """Toglie `--contorno "#RRGGBB:px"` dagli argomenti: restano i posizionali di sempre, identici. Ritorna (posizionali, (r, g, b, px) | None)."""
    pos, contorno, i = [], None, 0
    while i < len(argv):
        a = argv[i]
        if a == '--contorno' or a.startswith('--contorno='):
            v = a.split('=', 1)[1] if '=' in a else (argv[i + 1] if i + 1 < len(argv) else '')
            i += 1 if '=' in a else 2
            m = re.fullmatch(r'#([0-9a-fA-F]{6}):(\d{1,2})', v.strip())
            if m and 1 <= int(m.group(2)) <= 12:
                c = m.group(1)
                contorno = (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16), int(m.group(2)))
            continue
        pos.append(a)
        i += 1
    return pos, contorno


def _erodi(b, r):
    # minimo su un quadrato (2r+1) con le sole shift: nessuna dipendenza
    for asse in (0, 1):
        for _ in range(r):
            a = np.pad(b, [(1, 1) if i == asse else (0, 0) for i in range(2)], mode='edge')
            n = b.shape[asse]
            b = np.minimum(np.minimum(np.take(a, range(0, n), axis=asse), np.take(a, range(1, n + 1), axis=asse)), np.take(a, range(2, n + 2), axis=asse))
    return b


def _dilata(b, r):
    for asse in (0, 1):
        for _ in range(r):
            a = np.pad(b, [(1, 1) if i == asse else (0, 0) for i in range(2)], mode='edge')
            n = b.shape[asse]
            b = np.maximum(np.maximum(np.take(a, range(0, n), axis=asse), np.take(a, range(1, n + 1), axis=asse)), np.take(a, range(2, n + 2), axis=asse))
    return b


def dilata_disco(b, px):
    """Dilatazione della maschera binaria con un disco di raggio `px` (ellisse di OpenCV; senza, ottagono con la sola numpy)."""
    if cv2 is not None:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * px + 1, 2 * px + 1))
        return cv2.dilate(b.astype(np.uint8), k).astype(bool)
    out = b.astype(bool)
    for i in range(px):  # quadrato e croce alternati ≈ disco (ottagono)
        if i % 2 == 0:
            out = _dilata(out, 1)
        else:
            su = np.zeros_like(out); su[1:] = out[:-1]
            giu = np.zeros_like(out); giu[:-1] = out[1:]
            sx = np.zeros_like(out); sx[:, 1:] = out[:, :-1]
            dx = np.zeros_like(out); dx[:, :-1] = out[:, 1:]
            out = out | su | giu | sx | dx
    return out


def _isole_numpy(b, soglia):
    """Senza OpenCV: etichetta le componenti connesse (8 vicini) su una copia ridotta 1/4 e restituisce (maschera con le sole componenti ≥ soglia px, area maggiore)."""
    p = 4
    piccola = b[::p, ::p]
    h, w = piccola.shape
    lab = np.zeros((h, w), np.int32)
    aree = [0]
    for y0 in range(h):
        for x0 in range(w):
            if not piccola[y0, x0] or lab[y0, x0]:
                continue
            k = len(aree)
            lab[y0, x0] = k
            coda = deque([(y0, x0)])
            n = 0
            while coda:
                y, x = coda.popleft()
                n += 1
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        yy, xx = y + dy, x + dx
                        if 0 <= yy < h and 0 <= xx < w and piccola[yy, xx] and not lab[yy, xx]:
                            lab[yy, xx] = k
                            coda.append((yy, xx))
            aree.append(n * p * p)
    resta = np.zeros(len(aree), bool)
    resta[1:] = np.array(aree[1:]) >= soglia
    grande = max(aree[1:]) if len(aree) > 1 else 0
    return resta, aree, grande, lab, p


def pulisci_alfa(alfa, area_min=0.0004, rel_min=0.05):
    """Pulizia morfologica dell'alfa prima del contorno: apertura 3×3 (toglie pixel isolati e filamenti sottili) e poi via le isole staccate:
    le componenti connesse più piccole di `area_min` dell'immagine o del `rel_min` (5%) della più grande (macchie spurie di MediaPipe, come una
    mano staccata dalla sagoma). Si tiene l'alfa morbido originale solo vicino a ciò che resta (bordo non indurito)."""
    b = alfa > 0.5
    b = _dilata(_erodi(b.astype(np.uint8), 1), 1).astype(bool)
    soglia_abs = max(32, area_min * b.size)
    if cv2 is not None:
        n, lab, stat, _ = cv2.connectedComponentsWithStats(b.astype(np.uint8), connectivity=8)
        aree = stat[1:, cv2.CC_STAT_AREA]
        soglia = max(soglia_abs, rel_min * (aree.max() if len(aree) else 0))
        resta = np.zeros(n, bool)
        resta[1:] = aree >= soglia
        b = resta[lab]
    elif b.any():
        _, aree, grande, lab, p = _isole_numpy(b, soglia_abs)
        soglia = max(soglia_abs, rel_min * grande)
        resta = np.zeros(len(aree), bool)
        resta[1:] = np.array(aree[1:]) >= soglia
        piccola = resta[lab]
        grande_mask = np.repeat(np.repeat(piccola, p, axis=0), p, axis=1)[: b.shape[0], : b.shape[1]]
        b = b & _dilata(grande_mask.astype(np.uint8), p).astype(bool)  # la copia ridotta campiona 1 px su 4: si allarga di p per non mangiare il bordo
    vicino = _dilata(b.astype(np.uint8), 2).astype(bool)
    return (alfa * vicino).astype(np.float32), b


def contorno_rgba(img, alfa, contorno):
    """RGBA con la persona e un contorno pieno del colore dato, spesso `px` pixel, netto e continuo (bordo esterno sfumato di 1 px)."""
    r, g, b, px = contorno
    pulita, bin_ = pulisci_alfa(alfa)
    spessa = dilata_disco(bin_, px)
    sp = spessa.astype(np.float32)
    esterno = 0.5 * sp + 0.5 * sfuma(sp, 1)  # bordo esterno appena smussato (mezzo pixel), non sfumato: il contorno resta netto
    a = np.maximum(pulita, esterno)
    colore = np.array([r, g, b], np.float32)
    p = pulita[..., None]
    rgb = img.astype(np.float32) * p + colore * (1.0 - p)
    return np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), (np.clip(a, 0, 1) * 255).astype(np.uint8)])


def compone(img, alfa):
    """L'RGBA di sempre (la persona con la sua alfa): identico a prima del contorno."""
    return np.dstack([img, (alfa * 255).astype(np.uint8)])


def main():
    argv, contorno = estrai_opzioni(sys.argv[1:])
    src, out, modello = argv[0], argv[1], argv[2]
    durata = argv[3] if len(argv) > 3 else None
    inizio = argv[4] if len(argv) > 4 else None
    morbido = len(argv) > 5 and argv[5] == 'morbido'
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
    out_c = os.path.splitext(out)[0] + '.c' + os.path.splitext(out)[1]
    scrivi_c = None
    if contorno:
        scrivi_c = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{w}x{h}', '-r', fps, '-i', '-',
                                     '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '6M', '-deadline', 'realtime', '-cpu-used', '8',
                                     '-auto-alt-ref', '0', out_c], stdin=subprocess.PIPE)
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
            rgba = compone(img, alfa)
            scrivi.stdin.write(rgba.tobytes())
            if scrivi_c is not None:
                scrivi_c.stdin.write(contorno_rgba(img, alfa, contorno).tobytes())
            n += 1
    scrivi.stdin.close()
    scrivi.wait()
    if scrivi_c is not None:
        scrivi_c.stdin.close()
        scrivi_c.wait()
    leggi.wait()
    with open(out + '.mento.json', 'w') as f:
        json.dump({'inizio': float(inizio or 0), 'campioni': campioni}, f)
    print(f'ritaglio: {n} fotogrammi {w}x{h}, {len(campioni)} misure del viso')


if __name__ == '__main__':
    main()
