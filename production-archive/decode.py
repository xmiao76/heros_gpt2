"""Extract numbered frames at native frame rate. Ordinals in the archive are zero-based."""
import sys
import imageio.v3 as iio
from PIL import Image, ImageDraw
from plates import BASE, key


def decode(action):
    clip = BASE/'clips'/f'{action}.mp4'
    out = BASE.parent/'.work'/action/'frames'
    out.mkdir(parents=True, exist_ok=True)
    meta = iio.immeta(clip)
    print(action, meta['fps'], meta['size'], meta['duration'])
    samples = []
    for i, frame in enumerate(iio.imiter(clip)):
        raw = Image.fromarray(frame)
        raw.save(out/f'{i:03d}.png', compress_level=1)
        if i % 3 == 0:
            samples.append((i, key(raw)))
    sheet = Image.new('RGB', (4 * 240, ((len(samples) + 3) // 4) * 192), '#211d18')
    draw = ImageDraw.Draw(sheet)
    for k, (i, raw) in enumerate(samples):
        x, y = (k % 4) * 240, (k // 4) * 192
        crop = raw.resize((240, 240)).crop((0, 25, 240, 217))
        draw.rectangle((x, y, x+239, y+191), fill='#47392b' if k % 2 else '#aba389')
        sheet.paste(crop, (x,y), crop)
        draw.text((x + 4,y+4), f'{i:03d}')
    (BASE/'sheets').mkdir(exist_ok=True)
    sheet.save(BASE/'sheets'/f'{action}.jpg', quality=93)


if __name__ == '__main__':
    for name in sys.argv[1:]:
        decode(name)
