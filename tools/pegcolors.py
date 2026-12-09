"""Static gold and red peg art, made once from the orange peg (no tinting at run time).

Writes public/ui/peg_gold.webp and public/ui/peg_red.webp (menus, skill tree, HUD chip) and
adds a gold and a red slot to the in-game atlases: sprites/peg_round.png gets two more columns
(blue, orange, green, purple, gold, red) and sprites/peg_brick.png two more rows. It always
starts from the first four slots, so running it again gives the same files.
Usage: python3 tools/pegcolors.py
"""
from PIL import Image
import numpy as np

ROOT = 'public/'
# hue shift in 1/256 turns, saturation and value factors: orange (18°) -> gold (45°), red (342°)
LOOKS = {'gold': (19, 0.92, 1.06, 6), 'red': (-21, 1.12, 0.88, 0)}


def recolour(im, look):
    dh, s_mul, v_mul, v_add = look
    im = im.convert('RGBA')
    alpha = im.getchannel('A')
    hsv = np.asarray(im.convert('RGB').convert('HSV')).astype(np.int32)
    h = (hsv[..., 0] + dh) % 256
    s = np.clip(hsv[..., 1] * s_mul, 0, 255)
    v = np.clip(hsv[..., 2] * v_mul + v_add, 0, 255)
    out = Image.fromarray(np.stack([h, s, v], -1).astype(np.uint8), 'HSV').convert('RGB')
    out.putalpha(alpha)
    return out


orange = Image.open(ROOT + 'ui/peg_orange.webp')
for name, look in LOOKS.items():
    recolour(orange, look).save(f'{ROOT}ui/peg_{name}.webp', 'WEBP', quality=92, method=6)

# round atlas: 256 px columns side by side
r = Image.open(ROOT + 'sprites/peg_round.png').convert('RGBA')
cell = r.height
base = r.crop((0, 0, cell * 4, cell))
out = Image.new('RGBA', (cell * 6, cell))
out.paste(base, (0, 0))
src = base.crop((cell, 0, cell * 2, cell))  # orange
for i, name in enumerate(LOOKS):
    out.paste(recolour(src, LOOKS[name]), (cell * (4 + i), 0))
out.save(ROOT + 'sprites/peg_round.png', optimize=True)

# brick atlas: rows stacked top to bottom
b = Image.open(ROOT + 'sprites/peg_brick.png').convert('RGBA')
row = 215
base = b.crop((0, 0, b.width, row * 4))
out = Image.new('RGBA', (b.width, row * 6))
out.paste(base, (0, 0))
src = base.crop((0, row, b.width, row * 2))  # orange
for i, name in enumerate(LOOKS):
    out.paste(recolour(src, LOOKS[name]), (0, row * (4 + i)))
out.save(ROOT + 'sprites/peg_brick.png', optimize=True)
print('ok')
