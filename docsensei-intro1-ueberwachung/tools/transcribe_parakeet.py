"""Second, independent word timing: NVIDIA Parakeet TDT 0.6B v3 (multilingual) via sherpa-onnx.

usage: python3 tools/transcribe_parakeet.py <model_dir> <audio16k.wav> <out.json>
Model: sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8 (k2-fsa/sherpa-onnx GitHub release "asr-models").
Token timestamps come on an 80 ms grid.
"""
import sys, json, wave
import numpy as np
import sherpa_onnx

d = sys.argv[1]
rec = sherpa_onnx.OfflineRecognizer.from_transducer(
    encoder=f"{d}/encoder.int8.onnx", decoder=f"{d}/decoder.int8.onnx", joiner=f"{d}/joiner.int8.onnx",
    tokens=f"{d}/tokens.txt", model_type="nemo_transducer", num_threads=4, decoding_method="greedy_search")
wf = wave.open(sys.argv[2])
a = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
st = rec.create_stream(); st.accept_waveform(wf.getframerate(), a); rec.decode_stream(st)
r = st.result
words = []
for t, s in zip(r.tokens, r.timestamps):
    if t.startswith("▁") or not words:
        words.append({"word": t.lstrip("▁ "), "start": round(s, 3)})
    else:
        words[-1]["word"] += t
for w in words:
    print(f"{w['start']:7.3f}  {w['word']}")
json.dump({"model": "parakeet-tdt-0.6b-v3", "words": words}, open(sys.argv[3], "w"), ensure_ascii=False, indent=1)
