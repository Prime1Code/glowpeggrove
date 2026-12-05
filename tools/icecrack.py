# Ice crack for the crystal shields: the opening crack of three real glass-break recordings from
# VS Chamber Orchestra: Community Edition (Versilian Studios, CC0), the same library as all other SFX.
# Only the first ~0.12 s (the crack, before the shards tinkle) is kept, lowered a little (ice sounds
# a bit duller than glass) and given the same plate reverb as the other effects.
# usage: python3 -I tools/icecrack.py <VSCO-2-CE repo> <out dir>
import sys, subprocess, os
import numpy as np
repo, out = sys.argv[1:3]
SR = 44100
rng = np.random.default_rng(11)

def load(path, start=0.0, thr=0.01):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(start), '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).copy()
    i = np.argmax(np.abs(x) > thr * np.abs(x).max())
    return x[max(0, i - 40):]
def shift(x, semis):
    if abs(semis) < 1e-6: return x
    r = 2 ** (semis / 12); n = int(len(x) / r)
    return np.interp(np.arange(n) * r, np.arange(len(x)), x).astype(np.float32)
def fit(x, dur, fade=0.25):
    n = int(dur * SR); x = x[:n].copy()
    if len(x) < n: x = np.pad(x, (0, n - len(x)))
    f = min(n, int(fade * SR)); x[-f:] *= np.linspace(1, 0, f) ** 2
    return x
def norm(x, peak=0.9): return x / (np.abs(x).max() + 1e-9) * peak
def mix(parts, dur):
    o = np.zeros(int(dur * SR), np.float32)
    for t, x, g in parts:
        i = int(t * SR); x = x[: max(0, len(o) - i)]
        o[i:i + len(x)] += x * g
    return o
def onepole(x, hz):
    # vectorised-ish one-pole lowpass via scipy-free IIR (loop in chunks is fine for short sounds)
    a = np.exp(-2 * np.pi * hz / SR); y = np.empty_like(x); acc = 0.0
    for i in range(len(x)): acc = (1 - a) * x[i] + a * acc; y[i] = acc
    return y
def fftfilter(x, lo=None, hi=None):
    n = len(x); X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / SR); g = np.ones_like(f)
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** 4)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 4)
    return np.fft.irfft(X * g, n).astype(np.float32)
def plate(length=2.4):
    n = int(length * SR)
    ir = rng.standard_normal(n).astype(np.float32) * np.exp(-np.arange(n) / SR * 3.0)
    ir = fftfilter(ir, lo=180, hi=5500)
    ir[: int(0.015 * SR)] *= np.linspace(0, 1, int(0.015 * SR))
    return ir / np.sqrt((ir ** 2).sum())
IR = plate()
def reverb(x, wet=0.3, tail=1.2):
    x = np.pad(x, (0, int(tail * SR)))
    n = 1 << int(np.ceil(np.log2(len(x) + len(IR))))
    w = np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(IR, n), n)[: len(x)].astype(np.float32)
    w = w / (np.abs(w).max() + 1e-9) * np.abs(x).max()
    return x * (1 - wet) + w * wet
def save(name, x, peak=0.85):
    x = norm(x, peak); n = int(0.02 * SR); x[-n:] *= np.linspace(1, 0, n)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-ac', '2', '-b:a', '112k', f'{out}/{name}.mp3'], input=x.astype(np.float32).tobytes(), check=True)
    print(name, round(len(x) / SR, 2))

GLASS = f'{repo}/Miscellania Raw/Misc 1'
for i, (name, keep, semis) in enumerate([('glass_break', 0.13, -2), ('glass_break2', 0.12, -1.5), ('glass_break3', 0.12, -2.5)], 1):
    x = shift(load(f'{GLASS}/{name}.wav', thr=0.05), semis)
    x = fftfilter(fit(x, keep, 0.07), lo=350, hi=9000)
    # just a touch of the plate so it sits in the same room, then a quick decay: no ringing tail
    y = reverb(x, 0.08, 0.1)
    t = np.arange(len(y)) / SR
    save(f'ice{i}', fit(y * np.where(t < 0.025, 1, np.exp(-(t - 0.025) / 0.045)), 0.2, 0.05), 0.8)
