# Huarong Road · motion production archive

**Production sources, not runtime dependencies.** See the [uncut game capture](../verification/g1/exchange.webm) for the opening, cut, stagger and counter-rush in both directions. The [costume test](costume-test.jpg) is a 1280 × 720 lighting and scale composite using the masters, **not** a screenshot from a running game.

## Authorship and sources

Original designs and setting created for this project using GPT Image 2. No film frames, actor photographs, game sprites or third-party soundtrack were imported. [Road](masters/road.png) is the empty background plate. [Guan Yu](masters/guan.png) and [Lü Bu](masters/lu.png) are the immutable costume and weapon masters. Each actor also has a padded magenta conditioning plate in `masters/` derived by `plates.py`.

The first native video request was rejected before generation. Muse Video then provided the following single-action originals. Each used the corresponding `*-plate.png` as the sole image input, with “Generate a 2 second video from this image.” followed by `direction` and the action from [pilot.json](pilot.json). The returned files are **four** seconds each, H.264, 720 × 720, 24 frames/s, 96 frames. Retain the original MP4s, including their unused audio tracks, only here. Do not ship them as game assets.

| Source | Muse task | Sampling sheet | Atlas and timing | Selected poses / proposed ticks |
| --- | --- | --- | --- | --- |
| [Guan Yu approach](clips/guan-step.mp4) | `muse-mxsro391-z5nlfw` | [walk](sheets/guan-step.jpg) | [WebP](../public/art/guan-step.webp) · [JSON](../public/art/guan-step.json) | 23 / 46 |
| [Guan Yu strike](clips/guan-cut.mp4) | `muse-mxsrj49w-23ca7c` | [strike](sheets/guan-cut.jpg) | [WebP](../public/art/guan-cut.webp) · [JSON](../public/art/guan-cut.json) | 22 / 36 |
| [Lü Bu reaction](clips/lu-hit.mp4) | `muse-mxsrq3pw-hcuhoh` | [recoil](sheets/lu-hit.jpg) | [WebP](../public/art/lu-hit.webp) · [JSON](../public/art/lu-hit.json) | 24 / 38 |
| [Lü Bu rush](clips/lu-rush.mp4) | `muse-mxsrm47w-ju0s7y` | [rush](sheets/lu-rush.jpg) | [WebP](../public/art/lu-rush.webp) · [JSON](../public/art/lu-rush.json) | 31 / 118 |

### Additional takes after the exchange review

[Batch record](batch.json) contains task identifiers, prompts, original limitations and the quota stop. Each name below is a key in [the renderer’s pose selection](../src/poses.ts); original `clips/<key>.mp4` → `sheets/<key>.jpg` → `public/art/<key>.webp` with matching JSON. The ticks below are action-relative at 60 Hz; phase- or direction-dependent timing belongs to [the simulation](../src/duel.ts), not the video player.

| Original | Sheet | Packer | Playable timeline |
| --- | --- | --- | --- |
| [guan-kick](clips/guan-kick.mp4) | [kick](sheets/guan-kick.jpg) | [leap](leap.py) | [66 poses](../public/art/guan-kick.json): jump 32–77 without extension, kick 0–31 with toe extended at 6–16; recovery stretches to landing |
| [guan-shoulder](clips/guan-shoulder.mp4) | [drive](sheets/guan-shoulder.jpg) | [stride](stride.py) | [46 poses](../public/art/guan-shoulder.json): shoulder drive 7–16, running dash 33–53 |
| [guan-burst](clips/guan-burst.mp4) | [turn](sheets/guan-burst.jpg) | [turns](turns.py) | [30 poses](../public/art/guan-burst.json): rear 14–16, front 20–22 |
| [lu-swing](clips/lu-swing.mp4) | [swing](sheets/lu-swing.jpg) | [swing](swing.py) | [36 poses](../public/art/lu-swing.json): lift and rotate, butt spike leads 38–42 |
| [lu-step](clips/lu-step.mp4) | [walk](sheets/lu-step.jpg) | [stride](stride.py) | [24 poses](../public/art/lu-step.json): two plants, speed adjusted per phase |
| [lu-grab](clips/lu-grab.mp4) | [throw](sheets/lu-grab.jpg) | [grip](grip.py) | [57 poses](../public/art/lu-grab.json): grasp 34, release 52, damage on landing 76. Track the free hand each tick; a miss retracts instead of lifting |
| [lu-spin](clips/lu-spin.mp4) | [turn](sheets/lu-spin.jpg) | [turns](turns.py) | [45 poses](../public/art/lu-spin.json): front 40–42, rear 51–53 |
| [guan-down](clips/guan-down.mp4) | [fall](sheets/guan-down.jpg) | [fall](fall.py) | [55 poses](../public/art/guan-down.json): impact 20, prone 24, rise 34, guard 63; also supplies the two halves of a throw |
| [lu-down](clips/lu-down.mp4) | [fall](sheets/lu-down.jpg) | [fall](fall.py) | [55 poses](../public/art/lu-down.json): same timing; complete live rise, not reversed descent |

## Dedicated reactions and salutes

At `c33a88b`, Guan’s light hit reused his fall, Guard reused an early swing and the two winners used shoulder and swing excerpts. The [second session record](reactions.json) contains the successful retry of the quota-stopped flinch and three first submissions. The interrupted kick had already been recovered; it was not generated twice. The four new takes use the same original plates and format as the first thirteen. No rig fallback. [Web Audio score and effects](../src/sound.ts) are original synthesis; no MP4 soundtrack is played.

| New source | Numbered original | Processing | In-game timing |
| --- | --- | --- | --- |
| [guan-hit](clips/guan-hit.mp4) | [flinch](sheets/guan-hit.jpg) | [recoil](recoil.py) | [24 ticks](../public/art/guan-hit.json) of recoil and recovery after a nonlethal Broad Swing |
| [lu-guard](clips/lu-guard.mp4) | [brace](sheets/lu-guard.jpg) | [finish](finish.py) | [76 ticks](../public/art/lu-guard.json); braces at 10, begins lowering at 50 when vulnerable |
| [guan-win](clips/guan-win.mp4) | [salute](sheets/guan-win.jpg) | [finish](finish.py) | [23 poses](../public/art/guan-win.json); lift, close stance, salute and hold |
| [lu-win](clips/lu-win.mp4) | [plant](sheets/lu-win.jpg) | [finish](finish.py) | [31 poses](../public/art/lu-win.json); upright spear, plant at 63, cape settles |

Guan's blade crosses the source border on the flinch and lift. The salute uses the recovered flinch's frame 42 to restore the head, shaft and tassel at the measured angle. Guard has a flat cutoff near y=98; its complete twin crescents and spear point come from the upright victory at frame 42. The source salutes narrow the stance despite the prompt. The registered pivot keeps the planted foot in place during Guan's closing step. Both winning tracks run from result ticks 32–140 without advancing combat; on a draw neither plays.

## Reproduction without media services

From the repository root in a clean virtual environment, with Python 3.12:

```sh
python -m pip install Pillow==13.0.0 numpy==2.5.5 imageio==2.38.2 imageio-ffmpeg==0.8.1
python production-archive/plates.py
python production-archive/decode.py guan-step guan-cut lu-hit lu-rush
python production-archive/pack.py
python production-archive/decode.py guan-kick guan-shoulder guan-burst guan-down lu-step lu-swing lu-grab lu-spin lu-down
python production-archive/leap.py
python production-archive/stride.py
python production-archive/turns.py
python production-archive/fall.py
python production-archive/swing.py
python production-archive/grip.py
python production-archive/decode.py guan-hit lu-guard guan-win lu-win
python production-archive/recoil.py
python production-archive/finish.py
python production-archive/verify.py
```

The first command after installation writes the conditioning plates, scale study and local road WebP. Decoding writes untrimmed, numbered PNGs under `.work/<action>/frames/` and generates inspection sheets showing every third frame with alternate light/dark mattes. The sheets crop vertical margins for comparison; the packer always reads the full numbered PNGs. The packers write only runtime image data and timing to `public/art/`. The last command checks original metadata, readability, transparency, gutters and tick markers. No provider access, model credentials or video decoding is needed by a future game client.

### Registration and remaining risks

`source` indexes a decoded frame from zero. `at` is the first 60 Hz tick; `hold` is the number of ticks before the next pose. `x, y, w, h` describe the atlas rectangle in pixels. `px, py` locate the floor pivot **relative to that rectangle**. Use `resolution` for the raster-to-world scale; mirror about the pivot, not the bounding-box center. The handedness in the sources is right-facing for Guan Yu and left-facing for Lü Bu.

The original strike drives the blade beyond the right edge. `pack.py` extends the canvas, reattaches the blade, tassel and shaft from the opening pose, and restores the pommel during the draw. The rush and flinch receive tip and cape edge repairs when the source crosses the camera boundary. Source motion includes blur and variations in cape length, grip and foot spacing. Recheck the attachments, stride loop, reaction, changing ground pivots, tip alignment and recovery transitions during real-time play. The strike's source frame 45 at tick 17 is the contact pose; compare the [first hit](../verification/g4/contacts/chain-cut-1-t21-row.jpg) at game tick 21 after keyboard buffering and startup. The second pass lengthens the exposed pole at contact and during the moving rush without changing either rooted stride. [Contact index](../verification/g4/contacts/index.json) gives the starting conditions and game ticks for each pose check.

## Verification record

- G0: an independent GPT-6.3-Astra reviewer at `xhigh` passed the baseline and scope plan for `3489d4ba798129f459a6bd7bb145c0059331f6b2`. The only tracked files there were `.gitattributes` and `requirements.md`. Serving that exact tree at `/` gave a directory index: [1280 × 720](../verification/before-1280.png) · [1920 × 1080](../verification/before-1920.png). No runnable game existed.
- A separate extraction from the originals reproduced all 16 derived files byte for byte: two conditioning plates, one composite, four inspection sheets, the clearing and four atlas/JSON pairs. All 114 selected frames had valid source ordinals, in-bounds rectangles with both transparent and opaque pixels, positive contiguous holds and in-range event markers.
- For the revised pilot, `pack.py` matches the walk weapon span to the cut, omits redundant rush strides, and patches the missing cloak seam on source frames 48/50. The table above reflects the current selection. The original 114-pose check refers to `eb8f590` only. See [frame timings](../verification/g1/trace.csv) and [visible contacts](../verification/g1/contact.jpg) from the game.
