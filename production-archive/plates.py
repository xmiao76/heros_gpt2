"""Build camera-ready key plates, plus a game-scale wardrobe/lighting check."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageDraw

BASE = Path(__file__).resolve().parent
ART = BASE.parent / 'public/art'
ART.mkdir(parents=True, exist_ok=True)
MASTERS = BASE / 'masters'


def key(image):
    # Chroma dominance, not red intensity: keep the red silk and tassels.
    rgb = np.array(image.convert('RGB')).astype('float32')
    r, g, b = rgb.transpose(2, 0, 1)
    spill = np.minimum(r, b) - g
    a = np.clip((130 - spill) / 107, 0, 1)
    rgb[..., 0] -= np.maximum(0, spill - 5)
    rgb[..., 2] = np.minimum(b, g + 7)
    return Image.fromarray(np.dstack([rgb, a * 255]).clip(0, 255).astype('uint8'))


def plates():
    road = Image.open(MASTERS/'road.png').convert('RGB')
    road.save(ART/'road.webp', quality=91, method=6)
    review = road.resize((1280, 720), Image.Resampling.LANCZOS)
    for who, width, ox, oy, height, x in [('guan', 1872, 388, 356, 215, 458), ('lu', 1590, 302, 209, 268, 822)]:
        master = Image.open(MASTERS/f'{who}.png').convert('RGB')
        padded = Image.new('RGB', (width, width), '#ff00ff')
        padded.paste(master, (ox, oy))
        padded.resize((1152,1152), Image.Resampling.LANCZOS).save(MASTERS/f'{who}-plate.png')
        actor = key(master)
        actor = actor.crop(actor.getbbox())
        actor = actor.resize((round(actor.width * height / actor.height), height), Image.Resampling.LANCZOS)
        shadow = Image.new('L', review.size)
        ImageDraw.Draw(shadow).ellipse((x - 126, 450, x + 128, 480), 150)
        review.paste((29,15,4), (0,0,*review.size), shadow.filter(ImageFilter.GaussianBlur(8)))
        review.paste(actor, (x - actor.width//2 + (18 if who == 'guan' else 0), 469-height), actor)
    review.save(BASE/'costume-test.jpg', quality=95)


if __name__ == '__main__':
    plates()
