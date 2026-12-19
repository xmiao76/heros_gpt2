"""Build jump and kick from guan-kick.mp4 after decode.py guan-kick."""
from functools import lru_cache

import numpy as np
from PIL import Image

from pack import pack, source

# First 32 ticks: J in air. Extension begins at age 6, release after 16.
# The game stretches the 15 recovery ticks to cover the remaining flight.
KICK = [36, 39, 41, 43, 44, 46, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59,
        60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 75, 81, 85, 93]
# The independent K timeline uses the same take without the leg extension.
# Stretch out the tuck. Unfold through the bent knee into the landing.
JUMP = [0, 9, 13, 17, 19, 21, 22, 24, 26, 28, 30, 32, 34, 35, 36, 37, 38,
        39, 40, 41, 43, 44, 69, 70, 71, 73, 75, 77, 79, 81, 83, 85, 89, 93]
HOLDS = [1]*10 + [2]*7 + [2, 3, 2, 2, 1] + [1]*12


@lru_cache(maxsize=1)
def blade():
    return source('guan-kick', 0).crop((640, 140, 720, 260))


def restore_tip(raw):
    # At x=692 we are clear of boot, tassel, and the bronze dragon. Fit the
    # intact outer curve of the opening blade to the visible width and slope
    # of this shot, keeping the moving tassel and socket from each frame.
    out = Image.new('RGBA', (816, 800))
    out.paste(raw, (0, 64))
    if raw.getbbox()[2] == 720:
        mask = np.asarray(raw)[:, :, 3] > 120
        def section(x):
            y = np.flatnonzero(mask[:, x])
            return y[0], y[-1] + 1
        top, bottom = section(692)
        slope = (section(708)[1] - section(680)[1]) / 28
        # Donor at x=660 spans y=194..234. Its lower edge slopes -0.43.
        sy = 40 / (bottom - top)
        shear = -.43 - slope * sy
        coeff = (1, 0, 20, shear, sy, 94 - (bottom + 64)*sy)
        patch = blade().transform((112, 800), Image.Transform.AFFINE, coeff,
                                  Image.Resampling.BICUBIC)
        out.paste(patch, (692, 0))
    return out


# Track the belt/weight shift in the air instead of carrying video translation
# into simulation. Return to a sole anchor at both ends of the take.
ROOT_X = [(0, 296), (13, 300), (20, 331), (26, 326), (33, 303), (41, 298),
          (49, 277), (51, 275), (54, 262), (57, 277), (62, 297), (68, 316), (71, 334), (75, 352),
          (79, 349), (83, 332), (89, 312), (93, 302)]


def register(action, i, raw):
    out = restore_tip(raw)
    x = np.interp(i, *zip(*ROOT_X))
    sole = raw.getbbox()[3]
    y = sole
    if 24 <= i <= 69:
        # Remove the source jump arc. The head is the first solid pixel in
        # the central strip; let the legs tuck above a virtual standing sole.
        crown = raw.crop((264, 0, 390, 720)).getbbox()[1]
        y = crown + 536
        if sole > y:
            # Foreshortening in the source relaxes as the free boot points
            # downward. Take up the extra length below the knee, not in the
            # helmet, torso, extended leg or weapon.
            knee = crown + 340
            leg = out.crop((0, knee+64, out.width, sole+64))
            out.paste((0,0,0,0), (0, knee+64, out.width, out.height))
            out.paste(leg.resize((out.width, y-knee), Image.Resampling.LANCZOS), (0, knee+64))
    # Match the pilot's broader framing without increasing crown height.
    width = round(out.width * 1.10)
    return out.resize((width, out.height), Image.Resampling.BICUBIC), (x * width/out.width, y+64)


if __name__ == '__main__':
    assert len(KICK) == 32 and len(HOLDS) == len(JUMP) and sum(HOLDS) == 46
    events = dict(kick=0, contact=6, contactEnd=16, recover=17, jump=32, apex=55, land=78)
    pack('guan-kick', (.403, KICK+JUMP, [1]*32+HOLDS, events), register, resolution=1.2)
