"""Free-hand grab, overhead cast and recovery. Run after decode.py lu-grab."""
import math
from functools import cache

import numpy as np
from PIL import Image
from pack import graft, pack, source

SCALE = .47
PIVOT = (355, 665)
PAD = 192
# Hold the load on the front leg before straightening. Keep every decoded pose
# through the grip so the second actor can be locked to it on individual ticks.
warning = [0, 7, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34]
# Skip 72: the right plume separates from the helmet for one source frame.
follow = [55, 56, 57, 58, 59, 60, 62, 64, 66, 68, 70, 73, 74, 76, 78, 80, 81, 82, 84, 86, 88, 91, 95]
selection = warning + list(range(36, 55)) + follow
starts = ([0, 3, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 27, 30, 32]
          + list(range(34, 53))
          + [53, 54, 56, 58, 60, 62, 65, 68, 71, 74, 77, 80, 84, 88, 91, 94, 97, 100, 104, 108, 112, 116, 121, 126])
events = {'warning': 0, 'grab': 34, 'release': 52, 'landing': 76, 'recover': 91}

# Fingers at the knuckles on the unregistered take, source ordinals 36..54.
hand = [(226,276), (226,277), (225,278), (225,278), (225,278), (226,276),
        (227,272), (229,264), (233,253), (238,239), (243,220), (250,201),
        (258,183), (273,165), (291,146), (307,126), (324,109), (344,93), (361,80)]


@cache
def tip():
    return source('lu-grab', 36).crop((0, 198, 58, 256))


def restore(raw):
    out = Image.new('RGBA', (PAD+720, 720))
    # Only the central spike leaves the plate. Use the last intact steel point
    # and align its bevel to the visible part, keeping both original crescents.
    edge = np.asarray(raw)[:390, :20, 3] > 100
    ys = np.flatnonzero(edge[:, 0])
    if len(ys):
        mid = (ys[0]+ys[-1]+1)/2
        sample = np.flatnonzero(edge[:, 18])
        local = sample[np.abs(sample-mid-8) < 11]
        slope = ((local[0]+local[-1]+1)/2-mid)/18
        extent = max(4, (len(ys)-1)*3)
        graft(out, tip(), (3+extent, 9+.54*extent), (PAD, mid),
              math.atan(slope)-math.atan(.54))
    out.alpha_composite(raw, (PAD, 0))
    return out


def lean(i):
    # Ease into the reach, load, then straighten as the fist passes the brow.
    weight = (1-math.cos(math.pi*max(0, min(1, (i-14)/20, (54-i)/15))))/2
    return weight, math.cos(.25*weight), math.sin(.25*weight)


def register(action, i, raw):
    out = restore(raw)
    f, c, s = lean(i)
    if f:
        # A rigid forward pitch through the hand, head and full weapon. Blend
        # it out across the skirt and knees; neither planted boot is translated.
        def inverse(x, y):
            u, v = x-PAD-226+124*f, y-276-32*f
            limit = 385+max(0, x-PAD-150)*(.50-.19*f)
            k = min(1, max(0, (620-y)/(620-min(596, limit))))
            return x+k*(PAD+226+c*u-s*v-x), y+k*(276+s*u+c*v-y)

        mesh = []
        for x in range(0, out.width, 24):
            for y in range(0, 624, 12):
                r, b = x+24, y+12
                quad = inverse(x,y)+inverse(x,b)+inverse(r,b)+inverse(r,y)
                mesh.append(((x,y,r,b), quad))
        posed = out.transform(out.size, Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)
        posed.paste(out.crop((0,624,out.width,720)), (0,624))
        out = posed
    return out, (PAD+PIVOT[0], PIVOT[1])


def offsets():
    for i, (x,y) in enumerate(hand, 36):
        f,c,s = lean(i)
        u = 226-124*f+c*(x-226)+s*(y-276)
        v = 276+32*f-s*(x-226)+c*(y-276)
        yield [round((PIVOT[0]-u)*SCALE), round((PIVOT[1]-v)*SCALE)]


if __name__ == '__main__':
    print('Hand [forward, above floor] ticks 34..52:', list(offsets()), flush=True)
    spec = (SCALE, selection, np.diff(starts).tolist(), events)
    pack('lu-grab', spec, register, resolution=1.2)
