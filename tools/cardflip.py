# Card-flip sounds `flip` and `flipland` (relic reveal, src/relicreveal.ts), built from samples of VS Chamber Orchestra: Community
# Edition (Versilian Studios, CC0), the same library as all other SFX. The library has no paper or playing card, so:
# the swish of the turning card is a shaker rustle (Camo's Shaker, shake3), softened; the snap as it lands face up is a
# quiet slapstick (Slapstick.zip, slapstick_quiet1), its woody body filtered away so a light slap is left.
# usage: python3 -I tools/cardflip.py <VSCO-2-CE repo> <out dir>   (writes <out dir>/flip.mp3 and flipland.mp3)
import sys, subprocess, os, zipfile, tempfile
import numpy as np
repo, out = sys.argv[1:3]
SR = 44100
PERC = os.path.join(repo, 'VSCO 1 Percussion')

def load(path, thr=0.02):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).copy()
    i = np.argmax(np.abs(x) > thr * np.abs(x).max())
    return x[max(0, i - 20):]
def norm(x, peak=1.0): return x / (np.abs(x).max() + 1e-9) * peak
def fftfilter(x, lo=None, hi=None, slope=0.25):
    """soft band limits: a gentle roll-off over `slope` octaves rather than a brick wall"""
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR) + 1e-9; g = np.ones_like(f)
    if lo: g *= np.clip((np.log2(f / lo) + slope) / slope, 0, 1)
    if hi: g *= np.clip((np.log2(hi / f) + slope) / slope, 0, 1)
    return np.fft.irfft(X * g, len(x)).astype(np.float32)
def shape(x, dur, attack=0.002, decay=None):
    n = int(dur * SR); x = x[:n].copy()
    if len(x) < n: x = np.pad(x, (0, n - len(x)))
    a = max(1, int(attack * SR)); x[:a] *= np.linspace(0, 1, a)
    if decay: x *= np.exp(-np.arange(n) / SR / decay)
    f = int(0.25 * n); x[-f:] *= np.linspace(1, 0, f) ** 2
    return x

shaker = load(os.path.join(PERC, 'varWood', "Camo's Shaker", 'shake3.wav'))
with zipfile.ZipFile(os.path.join(PERC, 'varWood', 'Slapstick.zip')) as z, tempfile.TemporaryDirectory() as d:
    name = next(n for n in z.namelist() if n.endswith('slapstick_quiet1.wav'))
    z.extract(name, d)
    slap = load(os.path.join(d, name))

# swish: the shaker's rustle, its hiss tamed (a card is softer than seeds in a gourd), swelling into the snap
swish = norm(shape(fftfilter(shaker, lo=1200, hi=6500), 0.13, attack=0.03))
# snap: the slapstick's crack without its wooden knock, short
snap = norm(shape(fftfilter(slap, lo=900, hi=9000), 0.09, attack=0.0008, decay=0.018))

# two files, so the game can time each to the card's turn (src/relicreveal.ts): `flip` the swish, loudest as the card
# stands on its edge (SWISH_PEAK into the file), and `flipland` the snap as it lies flat, face up (at its very start)
def write(x, name):
    x = norm(x, 0.89)
    os.makedirs(out, exist_ok=True)
    dest = os.path.join(out, name + '.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '128k', dest],
                   input=x.astype(np.float32).tobytes(), check=True)
    print('wrote', dest, 'peak at %.0f ms' % (np.argmax(np.convolve(np.abs(x), np.ones(441) / 441, 'same')) / SR * 1000))
write(np.pad(swish, (0, int(0.05 * SR))), 'flip')
write(np.pad(snap, (int(0.002 * SR), int(0.05 * SR))), 'flipland')
