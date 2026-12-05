# Crystal-shield sound: a quick high xylophone flam (G6, then C7 30 ms later) over a light tinkle of
# small shards from a glass-break recording, all from VS Chamber Orchestra: Community Edition
# (Versilian Studios, CC0), the same library as all other SFX. Soft attack (the bare glass impact
# sounded like a gunshot) and the same plate reverb as the peg chimes (helpers copied from the SFX
# build script).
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


G = f'{repo}/Miscellania Raw/Misc 1'; X = f'{repo}/Percussion/Xylo'
def soften(x, attack):
    n = int(attack * SR); x = x.copy(); x[:n] *= np.linspace(0, 1, n) ** 2; return x
def shards(name, t0, t1, dur):
    raw = load(f'{G}/{name}.wav', thr=0.05)[int(t0 * SR):int(t1 * SR)]
    return fftfilter(soften(fit(raw, dur, 0.2), 0.01), lo=900, hi=7000)
def xylo(note): return soften(fit(load(f'{X}/Xylo_Medium_{note}_ff_01_far.wav'), 0.7, 0.4), 0.004)
tinkle = shards('glass_break', 0.07, 0.45, 0.36)
save('ice', reverb(mix([(0, xylo('G6'), 0.8), (0.03, xylo('C7'), 0.6), (0.01, tinkle, 0.3)], 0.8), 0.25, 0.6), 0.8)
