# Synthesizes a short ice-crack: sharp bright transient + micro-crackles + brief icy partials (~120 ms)
import numpy as np, wave, sys
from scipy.signal import butter, sosfilt
SR = 44100; rng = np.random.default_rng(7)
N = int(0.13 * SR); out = np.zeros(N)
hp = butter(4, 2200, 'highpass', fs=SR, output='sos')
bp = butter(2, [3000, 9000], 'bandpass', fs=SR, output='sos')
def burst(t0, dur, amp, decay):
    n = int(dur * SR); i0 = int(t0 * SR)
    e = np.exp(-np.arange(n) / (decay * SR))
    s = sosfilt(hp, rng.standard_normal(n)) * e * amp
    out[i0:i0 + n] += s[: N - i0]
# main crack: very fast attack, ~8 ms decay
burst(0.0, 0.04, 1.0, 0.006)
# micro-crackles spreading through the ice
for t, a in [(0.012, .55), (0.021, .35), (0.034, .45), (0.047, .22), (0.061, .28), (0.078, .14), (0.093, .09)]:
    burst(t + rng.uniform(-.002, .002), 0.015, a, 0.0022)
# brief icy ring (inharmonic partials), gone within ~40 ms
t = np.arange(N) / SR
ring = sum(a * np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) for f, a in [(3170, .5), (4790, .35), (6420, .25), (8230, .15)])
out += ring * np.exp(-t / 0.014) * 0.22
out = sosfilt(bp, out) * 0.6 + out * 0.4
# 3 ms fade-out tail, normalize to -3 dBFS
out[-int(.01 * SR):] *= np.linspace(1, 0, int(.01 * SR))
out *= 0.707 / np.abs(out).max()
w = wave.open(sys.argv[1], 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((out * 32767).astype(np.int16).tobytes()); w.close()
