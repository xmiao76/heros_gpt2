"""Pack the two stationary turns after decode.py. Coordinates are on 720px plates.
Each contact is three different photographed poses, not a held frame. The two
sides refer to the fighter's initial facing, not the camera's left and right.
"""
from functools import lru_cache
from math import atan
import sys

from PIL import Image, ImageOps
from pack import source, graft, pack


# Start tick : decoded ordinal. Finish ticks are exclusive.
BURST = {
    0:12, 2:15, 4:18, 5:21, 6:24, 7:27, 8:30, 9:33, 10:36, 11:40, 12:42,
    13:44, 14:46, 15:48, 16:50, 17:52, 18:54, 19:56, 20:58, 21:60, 22:62,
    23:64, 25:66, 27:68, 29:70, 31:73, 34:76, 37:78, 40:80, 43:93,
}
SPIN = {
    0:9, 5:12, 10:15, 15:18, 20:21, 25:24, 30:27, 34:28, 37:29, 39:30,
    40:31, 41:32, 42:33, 43:34, 44:35, 45:36, 46:38, 47:39, 48:40,
    49:41, 50:43, 51:44, 52:45, 53:46, 54:47, 56:48, 58:49, 60:51,
    62:54, 64:57, 67:60, 70:62, 72:64, 74:67, 76:69, 78:72, 80:75,
    82:78, 84:81, 87:84, 91:86, 96:87, 102:90, 110:93, 118:95,
}
ACTIONS = {
    'guan-burst': (.45, BURST, 45, dict(coil=0, contactRear=14, rearEnd=16,
                    contactFront=20, frontEnd=22, recover=23, settle=40)),
    'lu-spin': (.49, SPIN, 126, dict(warning=0, drive=30, contactFront=40,
                 frontEnd=42, contactRear=51, rearEnd=53, recover=54, settle=102)),
}

# Root registration follows the supporting boot during weight transfers, not
# the alternating extremes of the cape, skirt or blade. Match the pilot guard.
G_ROOT = [304,303,301,300,290,307,342,376,399,416,419,415,409,397,384,
          373,361,349,337,325,315,307,300,295,294,296,302,307,309,309]
L_ROOT = [355,355,355,355,357,359,365,369,373,377,381,386,392,397,400,
          398,385,372,359,349,341,338,337,339,344,352,361,371,379,383,
          383,383,386,380,368,360,360,372,384,394,398,401,403,403,403]
ROOT = {'guan-burst': dict(zip(BURST.values(), G_ROOT, strict=True)),
        'lu-spin': dict(zip(SPIN.values(), L_ROOT, strict=True))}
PAD = 330
TOP = 140


@lru_cache(None)
def donor(action, i):
    return source(action, i)


@lru_cache(None)
def fitting(guan):
    # Align the original metalwork and a clean section of shaft along +X.
    strip = Image.new('RGBA', (260, 208))
    if guan:
        tex = donor('guan-burst', 12).crop((492, 180, 720, 384))
        graft(strip, tex, (14,125), (20,90), atan(.305))
    else:
        tex = donor('lu-spin', 93).crop((0, 180, 219, 320))
        graft(strip, ImageOps.mirror(tex), (21,100), (20,90), atan(.38))
    return strip


def blade(out, guan, x, y, slope, side, length, scale=1):
    """Project the fitting from the last sound point on the original shaft.
    Use its own keyed grain to bridge the camera crop. Mirror to keep light
    above, and the guandao tassel below, on both sides of the turn.
    """
    strip = fitting(guan)
    extra = max(0, round(length / scale) - (226 if guan else 200))
    pole = Image.new('RGBA', (strip.width + extra, strip.height))
    if extra:
        grain = strip.crop((15, 78, 26, 103)).resize((extra+10,25))
        pole.paste(grain, (10,78))
    pole.alpha_composite(strip, (extra,0))
    anchor = 17
    if side < 0:
        pole = ImageOps.mirror(pole)
        anchor = pole.width-anchor
    graft(out, pole, (anchor,90), (PAD+x,TOP+y), atan(slope), scale)


# Blade splice: x,y join, measured slope, projected exposed length, scale.
# The full extensions put the cutting edge at the outer body of a target
# 285 game units away; intermediate projections shorten as it faces camera.
G_LEFT = {
    44:(232,346,-.11,298,.88), 46:(220,346,-.10,434,1),
    48:(209,345,-.11,441,1), 50:(221,340,-.12,457,1),
    52:(263,332,-.13,314,.86),
}
G_RIGHT = {
    56:(510,291,-.18,319,.88), 58:(583,274,-.18,373,1),
    60:(646,253,-.205,304,1), 62:(650,242,-.25,302,1),
    64:(635,234,-.30,248,.96), 66:(615,231,-.35,224,.94),
    68:(594,232,-.39,209,.9), 70:(567,239,-.45,190,.83),
}


def burst(i, raw, out):
    if i == 27:
        raw.paste(0, (494,310,530,391))  # detached motion speck
    if i in (12,15):
        # Recover the bronze pommel that crossed camera left in the coil.
        end = donor('guan-burst', 93).crop((0,421,95,489))
        raw.paste(0, (0,390,48,480))
        graft(out, end, (82,30), (PAD+48,TOP+(442 if i==12 else 435)), .04)
    if 27 <= i <= 70:
        # A horizontal cut through the crown is baked into the middle of the
        # take. Continue its green folds with the coil's intact silk top.
        a,b = raw.getchannel('A').crop((260,150,500,154)).getbbox()[::2]
        cap = donor('guan-burst',12).crop((265,152,320,174))
        cap = cap.resize((round((b-a)*1.45), 23 if 30<=i<=64 else 17))
        out.alpha_composite(cap, (PAD+260+(a+b-cap.width)//2,TOP+156-cap.height))
    if i in G_LEFT:
        x,y,s,length,k = G_LEFT[i]
        raw.paste(0, (0,270,x,431))
        blade(out, True, x,y,s,-1,length,k)
    if i in G_RIGHT:
        x,y,s,length,k = G_RIGHT[i]
        raw.paste(0, (x,100,720,326))
        blade(out, True, x,y,s,1,length,k)
    out.alpha_composite(raw, (PAD,TOP))
    return 643 if i < 24 or i >= 48 else 637


L_LEFT = {
    29:(243,328,.052,267,.93), 30:(235,324,.04,364,.98),
    31:(201,320,.027,395,1), 32:(187,315,.015,388,1),
    33:(169,310,.01,359,1), 34:(162,305,0,274,.9),
    35:(169,302,-.03,192,.78), 36:(175,297,-.05,130,.63),
    54:(246,203,.32,139,.68), 62:(218,256,.10,173,.84),
    81:(176,219,.58,222,1), 84:(185,279,.38,206,1),
}
L_RIGHT = {
    41:(433,277,-.05,104,.50), 43:(463,267,-.07,354,.9),
    44:(478,260,-.044,437,1), 45:(490,252,-.052,432,1),
    46:(494,246,-.067,427,1), 47:(499,240,-.16,353,.96),
    48:(492,234,-.34,246,.9), 49:(479,226,-.45,145,.71),
    64:(487,282,.045,121,.58), 67:(482,269,.09,215,.95),
    69:(489,236,-.10,244,1), 72:(449,182,-.73,223,.94),
}


def spin(i, raw, out):
    if i in (18,21,41,43):
        end = donor('lu-spin',93).crop((601,410,700,475))
        if i <= 21:
            raw.paste(0, (681,375,720,461))
            graft(out, end, (9,28), (PAD+681,TOP+(441 if i==18 else 407)),
                  .01 if i==18 else -.105)
        else:
            raw.paste(0, (0,256,85,350))
            graft(out, ImageOps.mirror(end), (90,28), (PAD+85,TOP+(299 if i==41 else 305)), .28)
    if i in L_LEFT:
        x,y,s,length,k = L_LEFT[i]
        raw.paste(0, (0, y-124, x, y+(38 if i==54 else 64)))
        blade(out, False, x,y,s,-1,length,k)
    if i in L_RIGHT:
        x,y,s,length,k = L_RIGHT[i]
        raw.paste(0, (x,0,720,y+58))
        blade(out, False, x,y,s,1,length,k)
    if i in (75,78):
        # Rebuild the upward flourish from the same halberd, preserving
        # headroom at the rear boundary of the arena.
        if i==75:
            raw.paste(0,(300,0,460,79))
            graft(out, fitting(False), (20,90), (PAD+364,TOP+85), -1.42, .74)
        else:
            raw.paste(0,(0,0,250,115))
            graft(out, fitting(False), (20,90), (PAD+226,TOP+119), -2.21, .87)
    out.alpha_composite(raw, (PAD,TOP))
    return 642 if 57 <= i <= 64 else 629


def register(action, i, raw):
    out = Image.new('RGBA', (720+2*PAD, 720+TOP))
    ground = (burst if action=='guan-burst' else spin)(i, raw, out)
    x0,y0,x1,y1 = out.getbbox()
    assert x0>0 and y0>0 and x1<out.width and y1<out.height, (action,i,'crop')
    return out, (PAD+ROOT[action][i], TOP+ground)


if __name__=='__main__':
    for action in sys.argv[1:] or ACTIONS:
        scale, timeline, duration, events = ACTIONS[action]
        holds = [b-a for a,b in zip(timeline, list(timeline)[1:]+[duration])]
        assert min(holds)>0 and sum(holds)==duration
        pack(action, (scale,list(timeline.values()),holds,events), register, resolution=1.2)
