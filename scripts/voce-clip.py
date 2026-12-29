# Quanta voce c'è in un pezzo di audio (sorter del girato, scripts/riordino-lotti.mjs): Silero VAD, lo stesso che sta dentro faster-whisper.
# Gira qui: l'audio non esce mai dalla macchina.
#   python scripts/voce-clip.py <a.wav> [<b.wav> …]      wav mono a 16 kHz
# Stampa un numero da 0 a 1 (parte del tempo in cui qualcuno parla), oppure null se non si legge.
import json, sys, wave
import numpy as np
from faster_whisper.vad import VadOptions, get_speech_timestamps

parlato = totale = 0
for f in sys.argv[1:]:
    try:
        with wave.open(f) as w:
            audio = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    except (OSError, EOFError, wave.Error):
        continue
    totale += len(audio)
    parlato += sum(t['end'] - t['start'] for t in get_speech_timestamps(audio, VadOptions(min_silence_duration_ms=300, speech_pad_ms=100)))
print(json.dumps(round(min(1, parlato / totale), 3) if totale else None))
