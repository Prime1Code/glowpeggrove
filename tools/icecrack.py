# Ice crack for the crystal shields, built from the same CC0 library as all other SFX
# (VS Chamber Orchestra: Community Edition, Versilian Studios): the opening crack of three real
# glass-break recordings, lowered a little (ice sounds duller than glass), placed in a clearly
# audible room: pre-delay, early reflections and a darker, decorrelated stereo tail (~1.3 s),
# so the crack rings out like the peg chimes instead of stopping dead.
# usage: python3 -I tools/icecrack.py <VSCO-2-CE repo> <out dir>
import sys, subprocess
import numpy as np
repo, out = sys.argv[1:3]
SR = 44100
rng = np.random.default_rng(5)

def load(path, thr=0.05):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).copy()
    i = np.argmax(np.abs(x) > thr * np.abs(x).max())
    return x[max(0, i - 40):]
def shift(x, semis):
    r = 2 ** (semis / 12); n = int(len(x) / r)
    return np.interp(np.arange(n) * r, np.arange(len(x)), x).astype(np.float32)
def fit(x, dur, fade):
    n = int(dur * SR); x = x[:n].copy()
    if len(x) < n: x = np.pad(x, (0, n - len(x)))
    f = min(n, int(fade * SR)); x[-f:] *= np.linspace(1, 0, f) ** 2
    return x
def band(x, lo=None, hi=None, order=4):
    n = len(x); X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / SR); g = np.ones_like(f)
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** order)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** order)
    return np.fft.irfft(X * g, n).astype(np.float32)
def conv(x, ir):
    n = 1 << int(np.ceil(np.log2(len(x) + len(ir))))
    return np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(ir, n), n)[: len(x) + len(ir) - 1].astype(np.float32)

def room_ir(seed, length=1.8, predelay=0.028, rt60=1.6):
    """Pre-delay, a handful of early reflections, then a dark diffuse tail."""
    r = np.random.default_rng(seed); n = int(length * SR); ir = np.zeros(n, np.float32)
    for k in range(10):                                   # early reflections 28..90 ms
        t = predelay + r.uniform(0, 0.062); ir[int(t * SR)] += r.uniform(0.25, 0.6) * r.choice([-1, 1])
    t = np.arange(n) / SR
    tail = r.standard_normal(n).astype(np.float32) * np.exp(-6.9 * t / rt60)
    tail[: int((predelay + 0.02) * SR)] = 0
    s = int((predelay + 0.02) * SR); tail[s:s + int(0.04 * SR)] *= np.linspace(0, 1, int(0.04 * SR))
    tail = band(tail, lo=250, hi=3800)                    # darker than the crack, so it reads as room
    ir += tail * 0.09
    return ir / np.sqrt((ir ** 2).sum())

IRL, IRR = room_ir(1), room_ir(2)
GLASS = f'{repo}/Miscellania Raw/Misc 1'
for i, (name, semis) in enumerate([('glass_break', -3), ('glass_break2', -2.5), ('glass_break3', -3.5)], 1):
    dry = band(fit(shift(load(f'{GLASS}/{name}.wav'), semis), 0.16, 0.07), lo=150, hi=9000)
    dur = 1.5; n = int(dur * SR)
    d = np.pad(dry, (0, n - len(dry)))
    wl, wr = conv(dry, IRL)[:n], conv(dry, IRR)[:n]
    wl, wr = [np.pad(w, (0, n - len(w))) for w in (wl, wr)]
    g = 1.6 * np.abs(d).max() / max(np.abs(wl).max(), np.abs(wr).max())
    st = np.stack([d + wl * g, d + wr * g], 1)
    st[-int(0.3 * SR):] *= (np.linspace(1, 0, int(0.3 * SR)) ** 2)[:, None]
    st *= 0.85 / np.abs(st).max()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-b:a', '128k', f'{out}/ice{i}.mp3'], input=st.astype(np.float32).tobytes(), check=True)
    print(f'ice{i}', dur)
