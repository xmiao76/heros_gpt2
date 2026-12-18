"""Rebuild the G1 runtime atlases from the archived masters and clips.

Python 3.12, Pillow, NumPy and imageio-ffmpeg. No network, AI or credentials.
Run from any directory. Extracts numbered 720px frames at 12 fps; writes WebP
and Phaser JSON into public/art and review contact sheets into the archive.
"""
from pathlib import Path
import json
import subprocess

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / 'public' / 'art'
OUT.mkdir(parents=True, exist_ok=True)

# frame numbers are one-based in the numbered 12 fps reference sheets. Cut
# redundant holds. Lü Bu's contiguous thrust poses are kept and restored below.
ACTIONS = {
    'guan': {'frames': [6, 8, 10, 12, 14, 16, 17, 18, 19, 28, 29, 31, 33, 36, 39],
             'idle': 1, 'contact': 8, 'fps': 24, 'ground': 595, 'body_x': 287, 'display': .54},
    'lu': {'frames': [3, 5, 7, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 27, 31, 35, 37, 39, 41, 43, 45, 47, 48],
           'idle': 1, 'contact': 13, 'fps': 24, 'ground': 598, 'body_x': 276, 'display': .57},
}


def prepare(actor, action):
    folder = ROOT / 'reference' / actor
    folder.mkdir(parents=True, exist_ok=True)
    if not all((folder / f'frame-{i:04}.png').exists() for i in range(1, 49)):
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-hide_banner', '-loglevel', 'error', '-y', '-i',
                        str(ROOT / 'clips' / f'{actor}.mp4'), '-vf', 'fps=12',
                        str(folder / 'frame-%04d.png')], check=True)

    def raw(i):
        return Image.open(folder / f'frame-{i:04}.png').convert('RGB')

    def keyed(i):
        pixels = np.asarray(raw(i), dtype=np.float32)
        r, g, b = pixels.transpose(2, 0, 1)
        cyan = np.minimum(g, b) - r
        alpha = 1 - np.clip((cyan - 24) / 74, 0, 1) * np.clip((np.minimum(g, b) - 63) / 60, 0, 1)
        alpha[alpha < .055] = 0
        # Neutralize only key-colored fringe, retaining muted green cloth.
        spill = np.maximum(0, cyan - 8) * .93
        pixels[:, :, 1] = g - spill
        pixels[:, :, 2] = b - spill
        pixels[alpha == 0] = 0
        rgba = np.dstack((pixels.clip(0, 255), alpha * 255)).astype(np.uint8)
        return Image.fromarray(rgba)

    tip = keyed(24).crop((570, 258, 720, 373)) if actor == 'lu' else None
    # Reference-clip camera tracking drift is not world motion. Stabilize the
    # planted front boot; the simulation supplies the forward root travel.
    front_boot = {15: 487, 16: 471, 17: 453, 18: 429, 19: 407, 20: 387, 21: 375,
                  22: 363, 23: 359, 24: 357, 27: 357, 31: 357, 35: 363,
                  37: 369, 39: 375, 41: 389, 43: 391, 45: 385, 47: 403, 48: 409}
    correction = {i: round((427 - boot) * (.9 if i <= 39 else .85)) for i, boot in front_boot.items()}
    correction.update({15: 0, 16: -12, 17: 0, 18: 17, 19: 36, 20: 53, 21: 62, 22: 69, 23: 70, 24: 71, 45: 33, 47: 16, 48: 8})

    def cut(i):
        image = keyed(i)
        canvas = Image.new('RGBA', (896, 720))
        offset = 32 + (correction.get(i, 0) if actor == 'lu' else 0)
        if actor == 'lu' and 18 <= i <= 22:
            # Replace the clipped halberd head with the same intact head from
            # this clip (src 24). Match the shaft center at the seam.
            x, dy = {18: (593, 0), 19: (609, -8), 20: (602, -12), 21: (598, -11), 22: (585, -5)}[i]
            body = image.crop((0, 0, x, 720))
            canvas.alpha_composite(body, (offset, 0))
            canvas.alpha_composite(tip, (offset + x, 258 + dy))
        else:
            canvas.alpha_composite(image, (offset, 0))
        return canvas.crop((0, 45, 896, 623)).resize((672, 434), Image.Resampling.LANCZOS)

    source_sheet = Image.new('RGB', (1200, 1008), '#182422')
    draw = ImageDraw.Draw(source_sheet)
    for i in range(1, 49):
        x, y = ((i - 1) % 8 * 150, (i - 1) // 8 * 168)
        source_sheet.paste(raw(i).resize((150, 150)), (x, y))
        draw.text((x + 4, y + 151), f'{i:02}  {(i-1)/12:.2f}s', fill='white')
    source_sheet.save(ROOT / 'reference' / f'{actor}-source.jpg', quality=90)

    frame_map = [('idle', action['idle'])] + [(f'action-{i:02}', src) for i, src in enumerate(action['frames'])]
    width, height, cols = 672, 434, 5
    rows = (len(frame_map) + cols - 1) // cols
    packed = Image.new('RGBA', (cols * width, rows * height))
    contact = Image.new('RGB', (cols * 179, rows * 168), '#382f25')
    draw = ImageDraw.Draw(contact)
    frames = {}
    for n, (key, source) in enumerate(frame_map):
        image = cut(source)
        col, row = n % cols, n // cols
        x, y = col * width, row * height
        packed.paste(image, (x, y))
        frames[key] = {'frame': {'x': x, 'y': y, 'w': width, 'h': height}, 'rotated': False,
                       'trimmed': False, 'sourceSize': {'w': width, 'h': height},
                       'spriteSourceSize': {'x': 0, 'y': 0, 'w': width, 'h': height}}
        thumb = image.resize((176, 141), Image.Resampling.LANCZOS)
        contact.paste(thumb, (col * 179, row * 168), thumb)
        marker = ' CONTACT' if n - 1 == action['contact'] else ''
        draw.text((col * 179 + 4, row * 168 + 144), f'{key} | src {source:02}{marker}', fill='white')

    contact.save(ROOT / 'reference' / f'{actor}-atlas.jpg', quality=91)
    packed.save(OUT / f'{actor}.webp', quality=90, method=6, exact=True)
    (OUT / f'{actor}.json').write_text(json.dumps({'frames': frames, 'meta': {'image': f'{actor}.webp',
        'format': 'RGBA8888', 'size': {'w': packed.width, 'h': packed.height}, 'scale': '1'}}, indent=2) + '\n')
    return {'width': width, 'height': height, 'originX': round((action['body_x'] + 32) * width / 896, 2),
            'originY': round((action['ground'] - 45) * height / 578, 2), 'displayScale': round(action['display'] * 896 / width, 4),
            'idle': 'idle', 'frames': list(frames)[1:], 'fps': action['fps'], 'contactFrame': action['contact'],
            'timing': [{'frame': key, 'sourceFrame': i, 'durationMs': 1000 / action['fps']}
                       for key, i in frame_map[1:]],
            'events': [{'kind': 'contact', 'frame': action['contact']}]}


Image.open(ROOT / 'masters' / 'clearing.png').convert('RGB').save(OUT / 'clearing.webp', quality=90, method=6)
(OUT / 'motion.json').write_text(json.dumps({actor: prepare(actor, action) for actor, action in ACTIONS.items()}, indent=2) + '\n')
