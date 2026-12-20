"""Pack the two complete live takes: fall, ground contact, pause and rise.

Run with the original 720px decodes in .work/<action>/frames. Ordinals are
monotone, including the recovery; neither actor's descent is played backwards.
"""
from functools import lru_cache
import sys

import numpy as np
from PIL import Image, ImageDraw
from pack import pack, graft, source


EVENTS = dict(fall=0, impact=20, down=24, defeat=24, rise=34, stance=63)
# 0..19 stagger/fall; 20..23 absorb weight; 24..33 still down (silk settles).
# Use the same beat markers for either actor so a KO can freeze on 'defeat'.
TAKES = {
    'guan-down': (.45,
        [0,8,10,11,12,13,14,15,16,17,18,19,20,21,23,24,25,26,27,28],
        [30,32,35,39,46],
        [51,53,55,57,59,61,63,65,67,69,70,72,73,74,75,76,77,78,79,80,
         81,82,83,84,85,86,87,88,92,93]),
    'lu-down': (.49,
        [0,8,10,13,15,17,19,21,23,24,25,26,27,28,29,30,31,32,33,35],
        [37,39,43,46,48],
        [50,52,54,56,58,59,60,61,62,63,64,65,67,69,71,72,73,74,75,76,
         77,78,79,81,82,83,85,86,88,94]),
}


@lru_cache(None)
def plate(who, i):
    return source(who + '-down', i)


# Visible section of the moving crescent, x/y at the seam and blade angle
# relative to frame 0. Only replace the cut-off steel; keep the live tassel.
EDGE = {
    8:(675,218,0), 10:(684,211,0), 11:(688,204,-.03),
    12:(688,203,-.04), 13:(688,204,-.04), 14:(686,205,-.08),
    15:(680,211,-.1), 16:(671,220,-.13),
    51:(675,431,.14),53:(681,438,.19),55:(689,447,.22),57:(692,458,.22),
    59:(692,463,.22),61:(690,460,.22),63:(689,459,.22),65:(685,460,.22),
    67:(683,469,.21),69:(681,476,.22),70:(680,474,.22),72:(675,457,.19),
    73:(673,439,.16),74:(676,415,.14),75:(687,383,.14),76:(699,354,.14),
    77:(712,324,.14),78:(722,296,.11),79:(736,269,.10),80:(747,245,.10),
    81:(753,219,.09),82:(754,202,.09),83:(749,191,.09),84:(740,182,.08),
    85:(726,178,.08),86:(706,181,.08),87:(678,190,.03),
}
PAD = 48


def guan(i, raw, out):
    if i in EDGE:
        x,y,rot = EDGE[i]
        # Graft with a short overlap even at maximum extension (82).
        edge = min(x-7,710)
        ImageDraw.Draw(out).rectangle((PAD+edge,y-50,PAD+720,y+40), fill=0)
        blade = plate('guan',0).crop((607,150,720,262))
        graft(out, blade, (53,75), (x+PAD,y), rot)
        if 84 <= i <= 87:
            # The whipping red tassel also crosses the edge of the camera.
            ends = {84:(673,226,.32),85:(661,224,.26),86:(646,222,.16),87:(624,226,.05)}
            u,v,a = ends[i]
            ImageDraw.Draw(out).rectangle((u+PAD,v+2,720+PAD,v+88), fill=0)
            # Isolate the red silk from the steel immediately above it.
            tuft = np.array(plate('guan',88).crop((610,222,712,259)))
            tuft[tuft[:,:,0].astype(int) < tuft[:,:,1]+32.,3] = 0
            graft(out,Image.fromarray(tuft),(0,17),(u+PAD,v+7),a)
    if 16 <= i <= 21:
        # The chroma key loses the fine end of the flapping headband.
        # Remove the detached speck on these fast-moving frames.
        right,bottom = [(224,291),(216,303),(197,311),(187,319),(185,341),(183,365)][i-16]
        ImageDraw.Draw(out).rectangle((PAD+125,240,PAD+right,bottom),fill=0)
    if i in (30,32,35,39,72,73):
        # Brass cap on the butt, seen beyond frame left during impact.
        x,y,rot = {30:(-1,604,.05),32:(-8,598,.07),35:(-2,589,.1),
                   39:(7,583,.12),72:(3,593,.17),73:(6,593,.17)}[i]
        end = plate('guan',0).crop((0,427,64,475))
        graft(out,end,(12,32),(PAD+x,y),rot)
    # Plant first on the extended foot, then the tucked boot. During the
    # sit-up, the hem lies on the dirt and the lead boot replants at 69.
    x = np.interp(i,[0,14,17,24,30,39,46,60,69,79,82,84,85,88],
                    [414,417,416,416,427,438,442,431,421,405,402,409,416,414])
    y = np.interp(i,[0,10,12,16,21,25,28,30,32,35,39,46,60,65,69,73,77,80,84,85,95],
                    [630,629,626,629,629,625,617,611,604,598,592,588,590,594,598,605,609,606,613,620,629])
    # Match the guard's boot spacing on entry and on return. The stance is
    # centered at x=304, not the leading edge of the skirt. Roll back from it.
    x -= np.interp(i,[0,10,24,44,70,87,95],[110,101,46,46,62,104,110])
    return x,y


def lu(i, raw, out):
    if i in (65,67,69,81,82,83,85,86):
        # Reconstruct the spear point with the same bevel from his final guard.
        seam = {65:406,67:409,69:402,81:216,82:211,83:209,85:207,86:202}[i]
        overhang = {65:9,67:13,69:6,81:14,82:23,83:29,85:24,86:14}[i]
        tip = plate('lu',94).crop((0,180,62,225))
        ImageDraw.Draw(out).rectangle((PAD,seam-24,PAD+15,seam+9),fill=0)
        graft(out, tip, (20+overhang,18+.38*overhang), (PAD+20,seam), 0)
    if i in (37,39):
        # Continue the clipped streaming plume with its own tapering fibres.
        top,bottom,dy = (515,545,-1) if i == 37 else (582,613,1)
        for j in range(24):
            strip = raw.crop((719-j,top,720-j,bottom))
            h = round((bottom-top)*(24-j)/24)
            out.paste(strip.resize((1,h)),(PAD+720+j,(top+bottom-h)//2+dy*j//2))
    # Do not align the body to the butt spike projecting below the boots.
    x = np.interp(i,[0,10,18,24,29,36,43,53,63,69,82,85,94],
                    [413,413,407,407,414,418,420,418,408,413,413,424,425])
    y = np.interp(i,[0,22,27,38,50,64,73,83,88],
                    [638,638,646,647,648,646,644,644,640])
    x -= np.interp(i,[0,12,23,36,52,70,87,94],[58,56,41,8,8,41,67,70])
    return x,y


def register(action, i, raw):
    out = Image.new('RGBA',(900,720))
    out.paste(raw,(PAD,0))
    x,y = (guan if action == 'guan-down' else lu)(i,raw,out)
    return out,(PAD+x,y)


if __name__ == '__main__':
    for name in sys.argv[1:] or TAKES:
        scale,fall,settle,rise = TAKES[name]
        holds = [1]*20 + [2,2,4,3,3] + [1]*30
        pack(name, (scale,fall+settle+rise,holds,EVENTS), register, resolution=1.2)
