"""Word-level timestamps with faster-whisper.

usage: python3 tools/transcribe_whisper.py <audio16k.wav> <model_dir_or_name> <out.json>
Create the wav with: ffmpeg -i reference/clip.mp4 -ac 1 -ar 16000 audio16k.wav
(Used here: Whisper small, CTranslate2 int8.)
"""
import sys, json, wave
import numpy as np
from faster_whisper import WhisperModel

wf = wave.open(sys.argv[1])
audio = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
model = WhisperModel(sys.argv[2], device="cpu", compute_type="int8")
segments, _ = model.transcribe(audio, language="de", word_timestamps=True, beam_size=5, vad_filter=False)
words = []
for s in segments:
    for w in s.words:
        words.append({"word": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3), "prob": round(w.probability, 3)})
        print(f"{w.start:7.3f} {w.end:7.3f}  {w.probability:.2f}  {w.word}")
json.dump({"model": sys.argv[2], "words": words}, open(sys.argv[3], "w"), ensure_ascii=False, indent=1)
