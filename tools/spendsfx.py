# Sounds of spending and gaining in a Wildwood Run (src/spendfx.ts), built like the game's other effects: samples of
# VS Chamber Orchestra: Community Edition (Versilian Studios, CC0), C major pentatonic, layered, with a stereo plate
# reverb (helpers as in tools/icecrack.py) and levelled to the game's other sounds:
#   coin   a coin lands on the counter or the ware: glockenspiel C7 and a soft triangle
#   till   a purchase is done: sleigh bells and a glockenspiel arpeggio C-E-G-C
#   sink   a ball offered at a shrine sinks: the game's own water drop (drop.mp3), lower, and a soft glockenspiel G4
#   glow   the glow rising from the shrine's water: a harp arpeggio C-E-G-D-C and a bell tree
# A ball that arrives plays the peg notes (note05 and up), no file of its own.
# Picked by ear in the preview from a choice of such designs (since build 253; until build 252 single dry recordings).
# usage: python3 -I tools/spendsfx.py <VSCO-2-CE repo> <game sfx dir, for drop.mp3> <out dir>
#   (writes coin.mp3, till.mp3, sink.mp3, glow.mp3)
import sys, subprocess
import numpy as np
repo, game, out = sys.argv[1:4]
SR = 44100

def decode(path, start=0.0):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(start), '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()
def load(path, start=0.0, thr=0.01):
    x = decode(path, start)
    i = int(np.argmax(np.abs(x) > thr * np.abs(x).max()))
    x = x[max(0, i - 40):]
    return x / (np.abs(x).max() + 1e-9)
def shift(x, semis):
    if abs(semis) < 1e-6: return x
    r = 2 ** (semis / 12); n = int(len(x) / r)
    return np.interp(np.arange(n) * r, np.arange(len(x)), x).astype(np.float32)
def fit(x, dur, fade=0.25):
    n = int(dur * SR); x = x[:n].copy()
    if len(x) < n: x = np.pad(x, (0, n - len(x)))
    f = min(n, int(fade * SR)); x[-f:] *= np.linspace(1, 0, f) ** 2
    return x
def soften(x, attack):
    n = int(attack * SR); x = x.copy(); x[:n] *= np.linspace(0, 1, n) ** 2; return x
def fftfilter(x, lo=None, hi=None):
    n = len(x); X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / SR); g = np.ones_like(f)
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** 4)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 4)
    return np.fft.irfft(X * g, n).astype(np.float32)
def mix(parts, dur):
    # parts: (time, signal, gain, pan -1..1) -> stereo
    o = np.zeros((2, int(dur * SR)), np.float32)
    for p in parts:
        t, x, g = p[:3]; pan = p[3] if len(p) > 3 else 0.0
        i = int(t * SR); x = x[: max(0, o.shape[1] - i)]
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        o[0, i:i + len(x)] += x * g * l * 1.41; o[1, i:i + len(x)] += x * g * r * 1.41
    return o
def plate(length=2.4, seed=0):
    r = np.random.default_rng(seed); n = int(length * SR)
    ir = r.standard_normal(n).astype(np.float32) * np.exp(-np.arange(n) / SR * 3.0)
    ir = fftfilter(ir, lo=180, hi=5500)
    ir[: int(0.015 * SR)] *= np.linspace(0, 1, int(0.015 * SR))
    return ir / np.sqrt((ir ** 2).sum())
IRS = [plate(seed=1), plate(seed=2)]  # two decorrelated plates: a wide stereo tail
def reverb(x, wet=0.3, tail=1.2):
    x = np.pad(x, ((0, 0), (0, int(tail * SR))))
    o = np.empty_like(x)
    for c in range(2):
        IR = IRS[c]; n = 1 << int(np.ceil(np.log2(x.shape[1] + len(IR))))
        w = np.fft.irfft(np.fft.rfft(x[c], n) * np.fft.rfft(IR, n), n)[: x.shape[1]].astype(np.float32)
        w = w / (np.abs(w).max() + 1e-9) * np.abs(x[c]).max()
        o[c] = x[c] * (1 - wet) + w * wet
    return o
def save(name, x, peak_db=-5.5):
    x = x / (np.abs(x).max() + 1e-9) * 10 ** (peak_db / 20)
    n = int(0.03 * SR); x[:, -n:] *= np.linspace(1, 0, n)
    inter = np.ascontiguousarray(x.T).astype(np.float32).tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-b:a', '128k', f'{out}/{name}.mp3'], input=inter, check=True)
    m = 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
    print(f'{name:16s} {x.shape[1] / SR:5.2f} s  rms {m:6.1f} dB')

P = f'{repo}/Percussion'; M2 = f'{repo}/Miscellania Raw/Misc 2'; H = f'{repo}/Strings/Harp'
glock = {n: load(f'{P}/Glock/glock_medium_{n}.wav') for n in ['G4', 'C6', 'G6', 'C7']}
harp = {n: load(f'{H}/KSHarp_{n}.wav') for n in ['C5_mf', 'E5_mf', 'G5_mf', 'D6_mf', 'D7_f']}
def gl(note, semis=0, dur=0.9): return soften(fit(shift(glock[note], semis), dur, 0.5), 0.002)
def hp(note, semis=0, dur=1.2): return soften(fit(shift(harp[note], semis), dur, 0.6), 0.003)
tri_soft = fftfilter(soften(fit(load(f'{P}/Triangle6-HitM_v1_rr1_Sum.wav'), 0.6, 0.4), 0.002), lo=2500)
sleigh2 = soften(fit(load(f'{M2}/sleighbell2_hit_1.wav'), 0.45, 0.3), 0.003)
belltree = soften(fit(load(f'{P}/BellTree_Stroke1_v1_Sum.wav'), 1.6, 0.8), 0.01)
drop = load(f'{game}/drop.mp3')  # the game's own water drop (peg-drop sound)

# coin: one per coin landing, played 4-8 times in quick succession
save('coin', reverb(mix([(0, gl('C7'), 0.8, -0.2), (0.004, tri_soft, 0.25, 0.3)], 0.55), 0.28, 0.7))
# till: once when the purchase is done (E6 is G6 three semitones down)
save('till', reverb(mix([(0, sleigh2, 0.5, 0), (0.0, gl('C6'), 0.55, -0.4), (0.06, gl('G6', -3), 0.5, -0.1),
                         (0.12, gl('G6'), 0.5, 0.15), (0.18, gl('C7'), 0.55, 0.4)], 1.2), 0.3, 1.2))
# sink: one per ball offered into the pond
save('sink', reverb(mix([(0, fit(shift(drop, -3), 0.6, 0.3), 0.75, 0), (0.08, fftfilter(gl('G4', 0, 0.8), hi=2500), 0.3, 0.2)], 0.8), 0.35, 1.0))
# glow: once, the glow rising from the water (C7 is D7 two semitones down)
save('glow', reverb(mix([(0.00, hp('C5_mf'), 0.45, -0.5), (0.07, hp('E5_mf'), 0.45, -0.25), (0.14, hp('G5_mf'), 0.45, 0),
                         (0.21, hp('D6_mf'), 0.45, 0.25), (0.28, hp('D7_f', -2), 0.4, 0.5), (0.3, belltree, 0.3, 0)], 2.0), 0.4, 1.6))
