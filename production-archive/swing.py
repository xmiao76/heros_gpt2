"""Lü Bu's broad swing. Register to the planted boot and restore both ends of the shaft."""
import math
from functools import cache

import numpy as np
from PIL import Image, ImageDraw
from pack import graft, pack, source

# Years of drill: brace, raise, bring the trailing spike around with the torso,
# strike with that end, then draw the blade back over the near shoulder.
poses = [0, 8, 12, 15, 18, 20, 22, 24, 26, 28, 30, 33, 36, 38, 40, 42, 44, 45, 47,
         49, 51, 53, 55, 57, 60, 63, 66, 68, 70, 72, 75, 78, 81, 85, 90, 95]
starts = [0, 3, 6, 9, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 33, 34, 35, 37,
          38, 40, 42, 44, 47, 50, 53, 56, 59, 62, 65, 68, 71, 74, 77, 80, 82, 84]
# x at shaft socket and slope above the hands, from the upper crop boundary.
raise_tip = {18:(204,.53),20:(300,.39),22:(389,.14),24:(469,-.08),26:(546,-.32)}
# Height at left crop, local slope, projection of the end outside the plate.
follow = {47:(268,.06,58),49:(261,.02,274),51:(254,.03,275),53:(251,.055,274),
          55:(253,.06,226),57:(260,.035,210),60:(278,-.04,178),63:(314,-.2,114),66:(392,-.51,15)}


@cache
def parts():
    opening = source('lu-swing', 0)
    head = opening.crop((0, 132, 174, 252))
    shaft = source('lu-swing', 53).crop((0, 237, 105, 273))
    end = source('lu-swing', 38).crop((83, 322, 203, 363))
    return head, shaft, end


def register(action, i, raw):
    head, shaft, end = parts()
    left, top = 312, 128
    result = Image.new('RGBA', (1100, 848))
    if i in raise_tip:
        x, slope = raise_tip[i]
        # Remove only the moving tip above the plumes.
        ImageDraw.Draw(raw).rectangle((x-85, 0, x+85, 90), fill=0)
        anchor = (x+left+95*slope, top+95)
        graft(result, head, (151, 100), anchor, math.atan2(1, slope)-.55, .96)
    if i in follow:
        y, slope, extent = follow[i]
        # The spike, not a second halberd head, points left on this pass.
        ImageDraw.Draw(raw).rectangle((0, y-45, 75, y+45), fill=0)
        for j in range(42, -extent+34, -66):
            graft(result, shaft, (50,17), (left+j,top+y+j*slope), math.atan(slope)-.055)
        j = 58-extent
        graft(result, end, (68,19), (left+j,top+y+j*slope), math.atan(slope)+.15)
    result.alpha_composite(raw, (left,top))
    # Close the last fold where the red fabric exits the conditioning plate.
    edge = np.flatnonzero(np.asarray(raw)[:, -1, 3] > 125)
    if len(edge) > 6:
        t, b = int(edge.min()), int(edge.max())
        for dx in range(1, 43):
            h = round((b-t)*(1-dx/43)) + 1
            col = raw.crop((719-dx,t,720-dx,b+1)).resize((1,h))
            result.paste(col, (left+719+dx, top+(b+t-h)//2-dx//4))
    return result, (left + 355 + max(0, i-46) * .33, top + (660 if i<42 else 662))


if __name__ == '__main__':
    spec = (.477, poses, np.diff(starts).tolist(), {'raise':6, 'contact':38, 'recover':43})
    pack('lu-swing', spec, register, resolution=1.2)
