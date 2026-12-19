# Card-flip sound `flip` (relic reveal, src/relicreveal.ts): a short paper swish as the card turns, then a soft snap as
# it lands face up. Fully synthesised from noise (no samples), so CC0 like the other SFX.
# usage: python3 -I tools/cardflip.py <out dir>     (writes <out dir>/flip.mp3)
import sys, subprocess, os
import numpy as np
out = sys.argv[1]
SR = 44100
rng = np.random.default_rng(7)

def band(x, lo, hi):
    """band-pass with cut-offs that may change per sample (arrays): two one-pole low-passes, one subtracted"""
    lo = np.broadcast_to(lo, x.shape); hi = np.broadcast_to(hi, x.shape)
    a_hi = np.exp(-2 * np.pi * hi / SR); a_lo = np.exp(-2 * np.pi * lo / SR)
    y = np.empty_like(x); p = q = 0.0
    for i in range(len(x)):
        p = (1 - a_hi[i]) * x[i] + a_hi[i] * p   # below hi
        q = (1 - a_lo[i]) * x[i] + a_lo[i] * q   # below lo
        y[i] = p - q
    return y

def at(t): return int(t * SR)
dur = 0.24
o = np.zeros(at(dur), np.float32)

# swish: the card's edge sweeping through the air, its band rising, 0 to 95 ms
n = at(0.095); t = np.arange(n) / SR
env = np.sin(np.pi * np.clip(t / 0.095, 0, 1)) ** 1.6
sw = band(rng.standard_normal(n).astype(np.float32), 900 + 2200 * t / 0.095, 3200 + 5200 * t / 0.095) * env
o[:n] += 0.55 * sw / (np.abs(sw).max() + 1e-9)

# snap: the card lands, a short crisp slap (paper) over a faint low tap (the table), at 88 ms
i = at(0.088); n = at(0.05); t = np.arange(n) / SR
slap = band(rng.standard_normal(n).astype(np.float32), 700, 4200) * np.exp(-t / 0.0065)
slap[:at(0.0012)] *= np.linspace(0, 1, at(0.0012))
tap = np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.012)
o[i:i + n] += 1.0 * slap / (np.abs(slap).max() + 1e-9) + 0.35 * tap
# a faint second flutter of the edge right after
j = at(0.104); m = at(0.02); t2 = np.arange(m) / SR
fl = band(rng.standard_normal(m).astype(np.float32), 1500, 6000) * np.exp(-t2 / 0.004)
o[j:j + m] += 0.25 * fl / (np.abs(fl).max() + 1e-9)

# a touch of room, then fade the tail
room = np.zeros_like(o)
for d, g in ((0.011, 0.22), (0.019, 0.15), (0.031, 0.09), (0.047, 0.05)):
    k = at(d); room[k:] += o[:len(o) - k] * g
o = o + room
f = at(0.06); o[-f:] *= np.linspace(1, 0, f) ** 2
o = o / (np.abs(o).max() + 1e-9) * 0.89

os.makedirs(out, exist_ok=True)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '128k', os.path.join(out, 'flip.mp3')],
               input=o.astype(np.float32).tobytes(), check=True)
print('wrote', os.path.join(out, 'flip.mp3'))
