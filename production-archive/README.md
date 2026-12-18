# Huarong Road · exchange studies

**Production sources, not runtime dependencies.** See the [uncut game capture](../verification/g1/exchange.webm) for the opening, cut, stagger and counter-rush in both directions. The [costume test](costume-test.jpg) is a 1280 × 720 lighting and scale composite using the masters, **not** a screenshot from a running game.

## Authorship and sources

Original designs and setting created for this project using GPT Image 2. No film frames, actor photographs, game sprites or third-party soundtrack were imported. [Road](masters/road.png) is the empty background plate. [Guan Yu](masters/guan.png) and [Lü Bu](masters/lu.png) are the immutable costume and weapon masters. Each actor also has a padded magenta conditioning plate in `masters/` derived by `plates.py`.

The first native video request was rejected before generation. Muse Video then provided the following single-action originals. Each used the corresponding `*-plate.png` as the sole image input, with “Generate a 2 second video from this image.” followed by `direction` and the action from [pilot.json](pilot.json). The returned files are **four** seconds each, H.264, 720 × 720, 24 frames/s, 96 frames. Retain the original MP4s, including their unused audio tracks, only here. Do not ship them as game assets.

| Source | Muse task | Sampling sheet | Atlas and timing | Selected poses / proposed ticks |
| --- | --- | --- | --- | --- |
| [Guan Yu approach](clips/guan-step.mp4) | `muse-mxsro391-z5nlfw` | [walk](sheets/guan-step.jpg) | [WebP](../public/art/guan-step.webp) · [JSON](../public/art/guan-step.json) | 23 / 46 |
| [Guan Yu strike](clips/guan-cut.mp4) | `muse-mxsrj49w-23ca7c` | [strike](sheets/guan-cut.jpg) | [WebP](../public/art/guan-cut.webp) · [JSON](../public/art/guan-cut.json) | 27 / 36 |
| [Lü Bu reaction](clips/lu-hit.mp4) | `muse-mxsrq3pw-hcuhoh` | [recoil](sheets/lu-hit.jpg) | [WebP](../public/art/lu-hit.webp) · [JSON](../public/art/lu-hit.json) | 24 / 38 |
| [Lü Bu rush](clips/lu-rush.mp4) | `muse-mxsrm47w-ju0s7y` | [rush](sheets/lu-rush.jpg) | [WebP](../public/art/lu-rush.webp) · [JSON](../public/art/lu-rush.json) | 31 / 118 |

## Reproduction without media services

From the repository root in a clean virtual environment, with Python 3.12:

```sh
python -m pip install Pillow==13.0.0 numpy==2.5.5 imageio==2.38.2 imageio-ffmpeg==0.8.1
python production-archive/plates.py
python production-archive/decode.py guan-step guan-cut lu-hit lu-rush
python production-archive/pack.py
```

The first command after installation writes the conditioning plates, scale study and local road WebP. Decoding writes untrimmed, numbered PNGs under `.work/<action>/frames/` and generates inspection sheets showing every third frame with alternate light/dark mattes. The sheets crop vertical margins for comparison; the packer always reads the full numbered PNGs. The last command writes only runtime image data and timing to `public/art/`. No provider access, model credentials or video decoding is needed by a future game client.

### Registration and remaining risks

`source` indexes a decoded frame from zero. `at` is the first 60 Hz tick; `hold` is the number of ticks before the next pose. `x, y, w, h` describe the atlas rectangle in pixels. `px, py` locate the floor pivot **relative to that rectangle**. Use `resolution` for the raster-to-world scale; mirror about the pivot, not the bounding-box center. The handedness in the sources is right-facing for Guan Yu and left-facing for Lü Bu.

The original strike drives the blade beyond the right edge. `pack.py` extends the canvas, reattaches the blade, tassel and shaft from the opening pose, and restores the pommel during the draw. The rush and flinch receive tip and cape edge repairs when the source crosses the camera boundary. Source motion includes blur and variations in cape length, grip and foot spacing. Recheck the attachments, stride loop, reaction, changing ground pivots, tip alignment and recovery transitions during real-time play. In particular, the strike's frame 45 at tick 17 is a **proposed** contact pose, not measured damage timing. Movement, contact and sound must be driven and verified by the game.

## Verification record

- G0: an independent GPT-6.3-Astra reviewer at `xhigh` passed the baseline and scope plan for `3489d4ba798129f459a6bd7bb145c0059331f6b2`. The only tracked files there were `.gitattributes` and `requirements.md`. Serving that exact tree at `/` gave a directory index: [1280 × 720](../verification/before-1280.png) · [1920 × 1080](../verification/before-1920.png). No runnable game existed.
- A separate extraction from the originals reproduced all 16 derived files byte for byte: two conditioning plates, one composite, four inspection sheets, the clearing and four atlas/JSON pairs. All 114 selected frames had valid source ordinals, in-bounds rectangles with both transparent and opaque pixels, positive contiguous holds and in-range event markers.
- For the revised pilot, `pack.py` matches the walk weapon span to the cut, omits redundant rush strides, and patches the missing cloak seam on source frames 48/50. The table above reflects the current selection. The original 114-pose check refers to `eb8f590` only. See [frame timings](../verification/g1/trace.csv) and [visible contacts](../verification/g1/contact.jpg) from the game.
