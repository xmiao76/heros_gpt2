"""Guan Yu’s light hit. Run after decode.py guan-hit; ordinals are zero-based."""
from functools import cache

from PIL import Image

from pack import graft, pack, source


# Snap, compression, rebound, then let the eyes, silk and blade settle. Both
# the flinch and the recovery run forward; the take holds still after 52.
POSES = [11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31, 33,
         35, 37, 38, 39, 40, 41, 42, 43, 44, 46, 48, 52]
EVENTS = {'recoil': 0, 'compress': 7, 'recover': 14, 'settle': 21}

# At full tilt the point leaves the right side of the plate. Measured center
# of the steel between the two notches, plus shaft angle relative to frame 42.
# Keep the actual grip, dragon fitting, and swinging tassel of each pose.
STEEL = {
    11: (644, 236, .062), 13: (646, 238, .065), 15: (650, 242, .072),
    17: (655, 249, .089), 19: (660, 258, .114), 21: (670, 268, .144),
    23: (677, 276, .175), 25: (682, 277, .190), 27: (686, 271, .183),
    29: (681, 259, .162), 31: (672, 244, .125), 33: (659, 231, .089),
    35: (646, 219, .048), 48: (644, 232, .047), 52: (644, 232, .051),
}


@cache
def tip():
    return source('guan-hit', 42).crop((607, 125, 717, 255))


def restore(frame, x, y, angle):
    # Crossfade along the steel, not through the silk. Use premultiplied
    # color so partially transparent pixels can't make a dark line at the join.
    patch = Image.new('RGBA', (122, 176))
    graft(patch, tip(), (23, 89), (16, 96), angle)
    box = x - 16, y - 96, x + 106, y + 80
    weights = bytes(max(0, min(255, (i - 6) * 13)) for i in range(patch.width))
    mask = Image.frombytes('L', (patch.width, 1), weights).resize(patch.size)
    joined = Image.composite(patch.convert('RGBa'), frame.crop(box).convert('RGBa'), mask)
    frame.paste(joined.convert('RGBA'), box)


# The original leans *into* the blow before rocking back. Take that drift out
# at the waist, not the pivot. Shift the weapon with both hands as a unit and
# taper the correction down the legs to zero above the soles.
BACK = dict(zip(POSES, [2, 8, 14, 25, 35, 46, 56, 60, 62, 62, 58, 51,
                        42, 33, 28, 24, 19, 15, 10, 7, 5, 2, 1, 0], strict=True))


def register(action, i, raw):
    pad = 80  # allow room for the butt as well as the restored point
    wide = Image.new('RGBA', (raw.width + pad * 2, raw.height))
    wide.paste(raw, (pad, 0))
    if i in STEEL:
        x, y, angle = STEEL[i]
        restore(wide, pad + x, y, angle)
    w, h = wide.size
    d = BACK[i]
    # Match guan-cut 18's 480 px crown-to-sole height and 487 px footprint.
    # The extra three pixels of height here are taken up above the boots.
    bands = [
        ((0, 3, w, 423), (d, 0, d, 420, w+d, 420, w+d, 0)),
        ((0, 423, w, 590), (d, 420, 0, 590, w, 590, w+d, 420)),
        ((0, 590, w, h), (0, 590, 0, h, w, h, w, 590)),
    ]
    out = wide.transform(wide.size, Image.Transform.MESH, bands, Image.Resampling.BICUBIC)
    return out, (pad + 305, 628)


if __name__ == '__main__':
    pack('guan-hit', (.45, POSES, [1] * len(POSES), EVENTS), register)
