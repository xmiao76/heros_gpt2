"""Lü's approach and Guan's forward shoulder drive, including the dash strides."""
from functools import cache
import math
import numpy as np
from PIL import Image, ImageDraw
from pack import pack, source, graft


@cache
def blade():
    return source('guan-cut', 0).crop((498,150,720,366))


# Height of shaft at x=530 and tangent, measured in the decoded take.
shaft = {0:(302,-.34),12:(299,-.34),18:(296,-.33),21:(313,-.34),24:(329,-.3),27:(338,-.25),
         30:(337,-.21),33:(316,-.145),34:(310,-.145),35:(308,-.14),36:(312,-.12),37:(320,-.13),
         38:(328,-.15),39:(335,-.17),40:(333,-.17),41:(326,-.17),42:(319,-.2),45:(313,-.25),
         48:(297,-.26),51:(273,-.28),54:(290,-.37),57:(289,-.44),60:(277,-.54),63:(258,-.61),
         66:(221,-.62),69:(206,-.64),72:(216,-.62),75:(247,-.59),78:(286,-.5),81:(304,-.39),
         84:(305,-.35),93:(295,-.35)}


def approach(raw, i):
    out = Image.new('RGBA', (844,720))
    out.paste(raw,(46,0))
    alpha = np.asarray(raw)[:,:,3]
    edge = np.flatnonzero(alpha[:260,0]>130)
    if len(edge):
        y = edge.mean()
        n = int(3.6 * len(edge))
        ImageDraw.Draw(out).polygon([(46-n,y-n*.47),(47,edge.min()),(47,edge.max())],fill='#bcb8ac')
    edge = np.flatnonzero(alpha[:,719]>130)
    if len(edge):
        t, b = int(edge.min()), int(edge.max())
        for j in range(1,66):
            strip = raw.crop((719-j,t,720-j,b+1))
            h = 1 + int((b-t)*(1-j/66))
            out.paste(strip.resize((1,h)), (765+j,(t+b-h)//2-j//2))
    # Image-plane supporting heel goes right as the root travels left.
    # Spread the two plants over 42 ticks each at 2.52 px per tick.
    pivot = 353 + (i-6)*.5 if i < 30 else 362 + (i-30)*.4
    return out, (46+pivot, 647 if i<30 else 663)


def shoulder(raw, i):
    # Remove the clipped forward blade and rebuild from the original clean take.
    # Preserve the hand and the local shaft angle at each new socket.
    y, slope = shaft[i]
    x = 604 if i in (60,63,66,69,72,75) else 573
    yy = y + (x-530)*slope
    ImageDraw.Draw(raw).rectangle((x-14,0,719,410),fill=0)
    out = Image.new('RGBA',(920,720))
    out.paste(raw,(42,0))
    graft(out,blade(),(52,130),(x+42,yy),math.atan(slope)+.35)
    edge = np.flatnonzero(np.asarray(raw)[:,0,3]>120)
    if len(edge):
        j = int(edge.mean())
        graft(out,source('guan-cut',0).crop((0,425,83,490)),(38,32),(40,j),math.atan(slope)+.35)
    # During contact, anchor a little behind the supporting foot. The lead
    # shoulder, rather than the trailing foot or the weapon, is the hit point.
    pivot = np.interp(i,[0,18,24,27,30,33,36,39,42,48,54,60,69,81,93],
                      [304,303,274,248,208,194,186,193,226,302,362,399,355,312,304])
    floor = int(np.flatnonzero(np.asarray(raw)[:,:,3].max(axis=1)>140)[-1])
    return out,(42+pivot,floor)


def register(action,i,raw):
    return approach(raw,i) if action=='lu-step' else shoulder(raw,i)


if __name__=='__main__':
    step = (.477,list(range(6,54,2)),[3,4]*12,{'plant':0,'otherPlant':42,'loop':0})
    pack('lu-step',step,register,resolution=1.2)
    # The end of this atlas is the low run. Dash and charge have independent clocks.
    samples = [0,12,18,21,24,27,30,*range(33,43),45,48,51,54,57,60,63,66,69,72,75,78,81,84,93]
    starts = [*range(31),32,33]
    drive = (.447,samples+[21,24,27,30,33,36,39,42,45,48,51,54,57,60],
             np.diff(starts).tolist()+[1,2]*7,{'contact':7,'recover':17,'dash':33})
    pack('guan-shoulder',drive,register,resolution=1.2)
