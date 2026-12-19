"""Repair the cut, register on planted feet, trim only AFTER registration and pack."""
import json
import math
import sys
from PIL import Image, ImageDraw
from plates import ART, BASE, key


def source(action, i):
    return key(Image.open(BASE.parent/'.work'/action/'frames'/f'{i:03d}.png'))


def graft(out, texture, anchor, dest, angle, scale=1):
    # Inverse map anchored at a point on the shaft. Texture includes the real
    # bronze fitting, tassel, and curved edge, rather than a drawn replacement.
    a, b = math.cos(angle)/scale, math.sin(angle)/scale
    x, y = dest
    coeff = a, b, anchor[0]-x*a-y*b, -b, a, anchor[1]+x*b-y*a
    out.alpha_composite(texture.transform(out.size, Image.Transform.AFFINE, coeff, Image.Resampling.BICUBIC))


def cut(i, raw):
    # Video omits the blade on extension. Reattach a complete crescent from
    # the draw-back, and a pommel from the first pose when it exits frame left.
    out = Image.new('RGBA', (1310, 720))
    out.paste(raw, (110, 0))
    if 22 <= i <= 39:
        y = {24:452, 28:455, 32:452, 36:454, 37:455, 38:455, 39:455}[i]
        tip = source('guan-cut',0).crop((0,425,83,490))
        graft(out, tip, (55,27), (105,y+2), -.012)
    # x/y at socket, measured downward slope and start of contaminated region.
    repairs = {
        40:(574,286,-.32,548), 41:(605,289,-.29,573), 42:(653,282,-.28,581),
        43:(687,279,-.26,602), 44:(748,275,-.24,646), 45:(887,250,-.205,692),
        46:(906,257,-.16,705), 48:(910,271,-.105,708), 51:(917,257,-.153,709),
        56:(889,254,-.18,704), 59:(822,246,-.236,689), 61:(763,244,-.30,667),
        63:(702,251,-.327,655), 65:(645,251,-.345,612), 67:(610,244,-.369,566),
        69:(590,245,-.376,548), 71:(579,250,-.37,550), 74:(562,265,-.353,539)
    }
    if i in repairs:
        x,y,slope,edge = repairs[i]
        ImageDraw.Draw(out).rectangle((edge+110,100,900,400), fill=(0,0,0,0))
        head = source('guan-cut', 0).crop((498,150,720,366))
        if x-edge > 52:
            # Extend a clean piece of the original jade shaft to cover the gap.
            pole = source('guan-cut',0).crop((78,402,148,457))
            for j in range(edge+10, x-15, 37):
                graft(out, pole, (35,29), (j+110,y+(j-x)*slope), math.atan(slope)+.35)
        graft(out, head, (52,130), (x+110,y), math.atan(slope)+.35)
    return out, (414,637)


def rush(i, raw):
    out = Image.new('RGBA', (970,720))
    if i == 50:
        # Close the slit at the original camera boundary before tapering it.
        raw.paste(raw.crop((678,278,700,318)), (698,278))
    if i == 48:
        raw.paste(raw.crop((638,306,677,342)), (681,306))
    out.paste(raw, (58,0))
    # Continue the last folds of the cape to a point where it left the plate.
    if i >= 44:
        import numpy as np
        a = np.asarray(raw)
        edge = np.where(a[:410,719,3] > 140)[0]
        if len(edge) > 14:
            top, bottom = edge.min(),edge.max()
            for j in range(1,65):
                strip = raw.crop((719-j,top,720-j,bottom+1))
                h = int((bottom-top)*(1-j/65)) + 1
                out.paste(strip.resize((1,h)),(777+j,top+(bottom-top-h)//2-j//3))
    # The left tip sometimes extends a few pixels out of the camera.
    if 16 <= i <= 26 or 54 <= i <= 80:
        import numpy as np
        a = np.asarray(raw)
        edge = np.where(a[:,0,3] > 140)[0]
        if len(edge):
            lo,hi = edge.min(),edge.max()
            rise = (.21 if i < 20 else 0) if i <= 26 else min(.55,(i-51)*.032)
            x = max(4, 4*(hi-lo))
            ImageDraw.Draw(out).polygon([(58-x,(lo+hi)/2-x*rise),(59,lo),(59,hi)], fill='#deddd7')
    if 18 <= i <= 26 or 44 <= i <= 58:
        # During the drive the camera foreshortens the polearm as the rear
        # hand takes the weight. Extend just the shaft between head and fist.
        tip = out.getbbox()[0]
        extension = min(122, max(0, tip + 10))
        if i in (18,58):
            extension //= 2
        revised = Image.new('RGBA', (970,720))
        start, end = 58+149, 58+186
        revised.paste(out.crop((0,0,start,720)), (0,0))
        revised.paste(out.crop((start,0,end,720)).resize((end-start+extension,720)),(start,0))
        revised.paste(out.crop((end,0,850,720)),(end+extension,0))
        out = revised
    else:
        extension = 0
    ground = 633 if i < 28 else 643 if i < 60 else 651
    return out,(413+extension,ground)


# Source ordinal, hold (60 Hz ticks). Timeline is authoritative for playback.
ACTIONS = {
    'lu-hit': (.49, list(range(18,88,3)), [1]*10+[2]*14, {'recoil':0,'recover':18}),
    'guan-step': (.37, list(range(8,54,2)), [2]*23, {'loopStart':16,'plant':16,'plant2':32}),
    'lu-rush': (.49, list(range(0,28,2))+list(range(44,78,2)),
                [5,5,5,5,5,4,4,3,3,3,3,3,3,3]+[3]*16+[16],
                {'warning':0,'drive':39,'brake':78,'settle':102}),
    # Keep the head drawn back until the last two ticks. Source 38–42 already
    # crosses a closing opponent; using every frame there telegraphs a false hit.
    'guan-cut': (.45, [18,24,28,32,36,37,43,45,46,48,51,56,59,61,63,65,67,69,71,74,84,93],
                 [3,3,3,3,2,2,1,1,1,2,2,1,1,1,1,1,1,1,1,1,2,2], {'contact':17}),
}


def register(action, i, raw):
    if action == 'guan-cut':
        return cut(i,raw)
    if action == 'lu-hit':
        return rush(60 if 33 <= i <= 78 else 0,raw)[0],(413,629)
    if action == 'guan-step':
        return raw, (307, 665 if i < 24 or i >= 44 else 674)
    if action == 'lu-rush':
        return rush(i,raw)
    raise ValueError(action)


def pack(action, spec=None, registration=register, resolution=1.4):
    scale, selection, holds, events = spec or ACTIONS[action]
    frames = []
    atlas = Image.new('RGBA', (3200 if len(selection) > 30 else 2048,4096))
    x = y = 2
    bottom = tick = 0
    for n, (ordinal, duration) in enumerate(zip(selection, holds, strict=True)):
        frame, (foot_x, foot_y) = registration(action, ordinal, source(action, ordinal))
        l,t,r,b = frame.getbbox()
        # Oversample the sprites for HD displays. The pivot, not the trim,
        # determines placement. Use a single scale throughout a clip.
        k = scale * resolution
        # The walking take foreshortened the polearm. Match the opening
        # silhouette and shoulder width without changing ground height.
        kx = .453 * 1.4 if action == 'guan-step' else k
        w,h = round((r-l)*kx), round((b-t)*k)
        if x+w+2 > atlas.width:
            y = bottom+4
            x = 2
        assert y+h < atlas.height
        atlas.paste(frame.crop((l,t,r,b)).resize((w,h),Image.Resampling.LANCZOS), (x,y))
        frames.append(dict(x=x,y=y,w=w,h=h,px=round((foot_x-l)*kx,1),py=round((foot_y-t)*k,1),
                           source=ordinal,at=tick,hold=duration))
        tick += duration
        x += w + 4
        bottom = max(bottom,y+h)
    atlas.crop((0,0,atlas.width,bottom+2)).save(ART/f'{action}.webp', quality=91, method=5)
    data = dict(frames=frames, resolution=resolution, duration=tick, events=events)
    (ART/f'{action}.json').write_text(json.dumps(data,indent=2)+'\n', newline='\n')
    print(action, tick, len(frames), bottom)


if __name__ == '__main__':
    for action in sys.argv[1:] or ACTIONS:
        pack(action)
