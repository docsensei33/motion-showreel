"""Zoomed spectrogram + energy curve with a 1/30 s frame grid and both models' word onsets.

usage: python3 tools/spectrogram_check.py <audio16k.wav> <whisper.json> <parakeet.json> <out.png> <t0:t1> [<t0:t1> ...]
Used to settle each cue onset to the frame (closures, bursts and fricatives are visible here).
"""
import sys, json, wave
import numpy as np
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from scipy.signal import spectrogram

wav, wj, pj, out = sys.argv[1:5]
wins = [tuple(map(float, w.split(":"))) for w in sys.argv[5:]]
wf = wave.open(wav); sr = wf.getframerate()
a = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32768
W = json.load(open(wj))["words"]; P = json.load(open(pj))["words"]
fig, axes = plt.subplots(len(wins) * 2, 1, figsize=(16, 6 * len(wins)), gridspec_kw={"height_ratios": [1, 2] * len(wins)})
axes = np.atleast_1d(axes)
for k, (t0, t1) in enumerate(wins):
    seg = a[int(t0 * sr):int(t1 * sr)]
    hop, win = int(0.0025 * sr), int(0.010 * sr)
    rms = np.array([np.sqrt(np.mean(seg[i:i + win] ** 2) + 1e-12) for i in range(0, len(seg) - win, hop)])
    tr = np.arange(len(rms)) * hop / sr + t0 + win / 2 / sr
    ax, ax2 = axes[2 * k], axes[2 * k + 1]
    ax.plot(tr, 20 * np.log10(rms), lw=1, color="k"); ax.set_xlim(t0, t1); ax.set_ylabel("dB")
    f, ts, S = spectrogram(seg, sr, nperseg=256, noverlap=240)
    ax2.pcolormesh(ts + t0, f, 10 * np.log10(S + 1e-12), shading="auto", cmap="magma", vmin=-115, vmax=-35)
    ax2.set_ylim(0, 8000); ax2.set_xlim(t0, t1)
    for axx in (ax, ax2):
        for fr in range(int(np.ceil(t0 * 30)), int(t1 * 30) + 1):
            axx.axvline(fr / 30, color="#888", lw=.5, alpha=.6, ls=":")
    for ws, col, yy in ((W, "cyan", 7400), (P, "lime", 6600)):
        for w in ws:
            if t0 <= w["start"] <= t1:
                for axx in (ax, ax2): axx.axvline(w["start"], color=col, lw=1.4)
                ax2.text(w["start"] + 0.003, yy, w["word"], color=col, fontsize=11, weight="bold")
plt.tight_layout(); plt.savefig(out, dpi=72)
