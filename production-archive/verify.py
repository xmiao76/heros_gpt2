"""Check the original clips against their sheets and packed runtime timelines."""
import json
import imageio.v3 as iio
import numpy as np
from PIL import Image
from plates import ART, BASE


def check(name):
    path = BASE / 'clips' / f'{name}.mp4'
    meta = iio.immeta(path)
    assert (meta['size'], meta['fps'], meta['duration']) == ((720, 720), 24, 4), path
    with Image.open(BASE / 'sheets' / f'{name}.jpg') as sheet:
        sheet.verify()
    with Image.open(ART / f'{name}.webp') as image:
        assert image.mode == 'RGBA', name
        info = json.loads((ART / f'{name}.json').read_text())
        tick = 0
        for f in info['frames']:
            x, y, w, h = [f[k] for k in ('x', 'y', 'w', 'h')]
            assert 0 < x < x+w < image.width and 0 < y < y+h < image.height, (name, f)
            assert f['at'] == tick and f['hold'] > 0 and 0 <= f['source'] < 96, (name, f)
            tick += f['hold']
            alpha = np.asarray(image.crop((x-1, y-1, x+w+1, y+h+1)))[:, :, 3]
            assert alpha.max() == 255 and alpha.min() == 0, (name, f)
            assert not (alpha[[0, -1], :].any() or alpha[:, [0, -1]].any()), (name, f)
        assert tick == info['duration'], name
        # Land is the transition to grounded idle at the exclusive end of jump.
        assert all(0 <= t < tick or (event == 'land' and t == tick)
                   for event, t in info['events'].items()), name
        print(name, 'frames', len(info['frames']), 'ticks', tick, 'events', info['events'])
        return len(info['frames'])


if __name__ == '__main__':
    files = sorted(p.stem for p in ART.glob('*.json'))
    assert set(files) == {p.stem for p in (BASE / 'clips').glob('*.mp4')}
    print(len(files), 'clips;', sum(check(name) for name in files), 'playable frames')
