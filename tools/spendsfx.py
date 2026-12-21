# Sounds of spending and gaining in a Wildwood Run (src/spendfx.ts), taken from VS Chamber Orchestra: Community Edition
# (Versilian Studios, CC0), the same library as all other SFX. Each is one recording, only cut at its attack, faded out
# and normalised (nothing synthesised):
#   coin    a coin lands on the counter or the ware: a finger cymbal ting (Fing_Cymb, first strike)
#   ballin  a ball arrives at the ball counter: a glockenspiel G5 (the game raises it a step of the scale per ball)
#   sink    a ball offered at a shrine sinks: a short burst of bubbles (bubbles4)
#   chimes  the glow rising from the shrine's water: wind chimes, ascending (windchimes_asc1)
# Picked by ear from a choice of VSCO recordings (shop: also sleigh bell, spoons, metal; shrine: deeper bubbles, bell tree).
# usage: python3 -I tools/spendsfx.py <VSCO-2-CE repo> <out dir>   (writes coin.mp3, ballin.mp3, sink.mp3, chimes.mp3)
import sys, subprocess, os
import numpy as np
repo, out = sys.argv[1:3]
SR = 44100
P = lambda *a: os.path.join(repo, *a)

def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()
def attack(x, rel=0.25):
    """where the first stroke starts: the smoothed level first climbs past `rel` of its top"""
    e = np.convolve(np.abs(x), np.ones(220) / 220, 'same')
    return int(np.argmax(e > e.max() * rel))
def cut(x, start, dur, fade, pre=0.004):
    """`dur` seconds from just before `start`, a 4 ms fade in, the last `fade` share faded out"""
    s = max(0, start - int(pre * SR)); y = x[s:s + int(dur * SR)].copy()
    if len(y) < int(dur * SR): y = np.pad(y, (0, int(dur * SR) - len(y)))
    a = int(pre * SR); y[:a] *= np.linspace(0, 1, a)
    f = int(fade * len(y)); y[-f:] *= np.linspace(1, 0, f) ** 2
    return y
def save(name, x, peak=0.7):
    x = x / (np.abs(x).max() + 1e-9) * peak
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '128k', os.path.join(out, name + '.mp3')],
                   input=x.astype(np.float32).tobytes(), check=True)
    print(name, f'{len(x) / SR:.2f} s')

fing = load(P('VSCO 1 Percussion', 'varMetal', 'various', 'Fing_Cymb.wav'))
save('coin', cut(fing, attack(fing), 0.55, 0.6))
glock = load(P('Percussion', 'Glock', 'glock_medium_G5.wav'))
save('ballin', cut(glock, attack(glock), 0.7, 0.6))
bub = load(P('Miscellania Raw', 'Misc 1', 'bubbles4.wav'))
save('sink', cut(bub, attack(bub, 0.3), 0.6, 0.5))
wc = load(P('VSCO 1 Percussion', 'varMetal', 'various', 'windchimes_asc1.wav'))
save('chimes', cut(wc, attack(wc, 0.15), 2.0, 0.5))
