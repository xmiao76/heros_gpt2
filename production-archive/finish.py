"""Defensive brace and the two winning salutes. Zero-based original frame ordinals."""
from math import atan
from PIL import Image, ImageDraw
from pack import source, graft, pack

# Socket just above the forward hand: x, y, slope of the guandao shaft.
# Replace the clipped end using the same fighter's complete flinch-frame blade.
BLADE = {
    12: (575,310,-.42), 14: (590,299,-.43), 16: (605,286,-.45),
    18: (615,270,-.47), 20: (620,256,-.50), 22: (620,242,-.54),
    24: (620,225,-.58), 26: (615,214,-.62), 28: (605,208,-.67),
    30: (595,199,-.70), 32: (585,193,-.75), 34: (575,187,-.78),
    36: (570,177,-.79), 38: (560,172,-.82), 40: (550,169,-.85),
    42: (540,167,-.88), 44: (530,167,-.90), 46: (525,166,-.93),
    48: (525,162,-.96), 50: (525,162,-.97), 52: (525,160,-.98),
    54: (525,161,-.98), 56: (525,162,-.97),
}


def salute(i, raw):
    out = Image.new('RGBA', (940, 820))
    out.paste(raw, (0, 100))
    x, y, slope = BLADE[i]
    ImageDraw.Draw(out).rectangle((x, 0, 720, y+182), fill=0)
    head = source('guan-hit',42).crop((500,130,720,322))
    graft(out, head, (30,128), (x, y+100), atan(slope) - atan(-.40), 1.045)
    # Cancel the slow camera drift with the planted toe. The trailing foot
    # closes the stance in a real step. Keep both soles near the shadow.
    toe = raw.crop((350,668,600,720)).getbbox()[2] + 350
    ground = 700 if i < 30 else min(718, 703 + (i-30)//2)
    return out, (toe - 230, ground + 100)


# The top of the generated guard plate is masked off at y=98 in mid-block.
# At each crosspiece attach the complete head from the upright victory take.
# x, y and rightward shaft travel per vertical pixel.
BRACE = {
    20:(291,151,.56), 22:(319,149,.39), 24:(332,134,.25), 26:(344,129,.12),
    30:(348,140,.02), 34:(343,153,.01), 38:(336,156,.02), 42:(334,157,.02),
    46:(335,157,.02), 50:(336,157,.02), 54:(337,157,.02), 60:(336,157,.02),
    64:(334,157,.02), 68:(318,155,.10), 70:(305,151,.18), 72:(288,153,.30),
    74:(268,148,.44), 76:(252,149,.56),
}


def guard(i, raw):
    if i in BRACE:
        x, y, slope = BRACE[i]
        # Keep hands, plumes and original shaft. The old head flares at ±36 px.
        mask = [(x + slope*v + w, y+v) for w,v in
                [(-45,-100),(45,-100),(45,31),(12,35),(-12,35),(-45,31)]]
        ImageDraw.Draw(raw).polygon(mask, fill=0)
        head = source('lu-win',42).crop((260,8,345,156))
        graft(raw, head, (44,95), (x,y), -atan(slope) - .05, 1.03)
    return raw, (410,596)


def register(action, i, raw):
    if action == 'lu-guard':
        return guard(i,raw)
    if action == 'guan-win':
        return salute(i,raw)
    # Lü plants the rear foot, then draws up the leading one.
    return raw, (410,596 if i < 24 else 603)


if __name__ == '__main__':
    # A fast raise, a sustained block, then a visible opening at combat tick 50.
    pack('lu-guard', (.61, [14,16,18,20,22,24,26,30,34,38,42,46,50,54,60,64,
                            68,70,72,74,76,78,82,86,90,94],
                      [1]*6 + [2,2,3,3,4,5,5,6,7,7] + [2]*6 + [3,3,4,4],
                      {'block':0, 'brace':10, 'exposed':50}), register, 1.2)
    # Result time starts 32 ticks after the KO and ends at 140. Hold the final
    # pose indefinitely in the renderer. These timelines never advance combat.
    pack('guan-win', (.42, list(BLADE),
                      [3]*15 + [4]*7 + [36], {'lift':0, 'salute':45, 'hold':73}), register, 1.25)
    pack('lu-win', (.60, list(range(12,56,2)) + [56,60,64,68,72,76,80,84,90],
                    [3]*22 + [4]*8 + [11], {'raise':0, 'plant':63, 'hold':98}), register, 1.2)
