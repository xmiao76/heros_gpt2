# G4 additional motion atlas recipe

`prepare-extra.py` is an offline add-on to the G1 pipeline. It never edits `prepare-motion.py`, `public/art/motion.json`, or the G1 atlases. It does not generate poses or set gameplay reach or collision. Keep the original generated MP4 files, numbered source sheets and generation notes alongside the eventual reviewed definitions JSON.

## Decode and review

Requires Python 3.12+, Pillow, NumPy and imageio-ffmpeg (the same image dependencies as G1). From the project root:

```powershell
python production-archive/prepare-extra.py --extract guan-walk guan-kick guan-shoulder
```

Pass only actions with archived clips. For `guan-walk` this takes `production-archive/clips/guan-walk.mp4`, writes numbered PNGs into `artifacts/g4-source/guan-walk/`, and writes `production-archive/reference/guan-walk-source.jpg`. A numbered retry uses its own basename, e.g. `--extract guan-kick-2 lu-swing-2`, and writes separate folders and sheets; it does not replace the original take's evidence. Frame `0001` is the first sample; labels show `(source−1)/12` seconds. Native dimensions must be 720×720; the source is neither resized nor composited during decode. `source.json` records the source SHA-256 and decoded frame count. Subsequent runs reuse an intact matching frame set. Custom inputs and separate workspaces can use `--clips-dir`, `--frames-dir`, `--sheets-dir`, and (for atlas builds) `--output-dir`.

Visually review timing, the frame boundaries of genuine motion, foot plants/pass/takeoff/landing as appropriate, continuity of prop and costume, and the endpoint for a walk loop. Review every selected frame, not just a preview thumbnail. A `contact` event is a **chosen visual beat**, not proof of physical contact; the gameplay simulation owns any target/range/damage rules. For walk loops, omit redundant duplicate endpoints if the final pose and first pose are the same.

## Definitions JSON, version 1

The following is a **schema example only**, not a reviewed selection. Select real frame numbers after review. The builder only includes the supplied actors/actions and will not synthesize absent actions or write placeholder frames.

```json
{
  "schemaVersion": 1,
  "actors": {
    "guan": {
      "actions": {
        "walk": {
          "fps": 12,
          "loop": true,
          "frames": [7, {"source": 8, "anchorX": 288, "anchorY": 601}, {"source": 9, "dx": 3, "dy": -2}]
        },
        "kick": {
          "clip": "guan-kick.mp4",
          "fps": 18,
          "dx": 2,
          "frames": [9, 11, {"source": 14, "durationMs": 90}, 16, 18],
          "events": [{"kind": "contact", "frame": 2}]
        }
      }
    },
    "lu": {
      "actions": {
        "spin": {"frames": [5, 6, 7, 8]}
      }
    }
  }
}
```

- Supported actor keys: `guan`, `lu`. Recognized action keys: `walk`, `kick`, `shoulder`, `swing`, `grab`, `spin`, `burst`. Start with any nonempty subset; for a final build combine all accepted actions into a single definitions file.
- Each action requires a nonempty `frames` array in playback order. An integer or the object's `source` is a **1-based** index of the clip decoded at 12 fps. `clip` defaults to `<actor>-<action>.mp4`; if specified it must be an MP4 basename inside `--clips-dir`. For a selected retry, use its exact basename (e.g. `guan-kick-2.mp4`); the atlas still uses the canonical runtime action key and the builder keeps the take's own numbered frames and sheet.
- `fps` (default 12) controls the default playback dwell in milliseconds (`1000 / fps`), not the decode frame rate. Override dwell on an individual frame with `durationMs`. `loop` defaults to `false`.
- `dx`/`dy` may be integers on the action (default `0`) and on a frame (additional corrections). Positive means right/down, in **source-canvas pixels after any scale correction**. For a selected frame, optionally specify `anchorX`/`anchorY` as measured original source pixels; the builder computes the offset that brings those coordinates to the actor's G1 registration point (Guan Yu `287,595`; Lü Bu `276,598`) before any manual `dx`/`dy`. For instance, with default scale, Guan Yu `anchorY:601` alone shifts the image up 6 source pixels. The horizontal G1 anchor is the body registration, not necessarily a particular foot: use a stable body landmark or annotate a foot's deliberate correction relative to it.
- Optional `sourceScale` (default `1`, allowed `0.25–2`) uniformly rescales the keyed silhouette before the fixed G1 crop, about the actor's G1 registration point, quantized to whole pixels on the scaled raster. This corrects differences in source shot scale without changing the atlas frame, actor origin, or runtime display scale. Choose one factor for the entire clip; do not fix bad crop or missing source pixels with scale.
- Use grounded reference frames to estimate an overall vertical correction. When the simulation supplies jump height, subtract the estimated source root motion with whole-frame vertical offsets, guided by the upper-body trajectory and takeoff/landing baseline. Do not pin a tucked airborne boot to the baseline; its remaining height is part of the pose. Otherwise preserve the source jump height. Correct source drift rather than smoothing away pose changes.
- `events` contain `kind` and `frame`, a **zero-based** index into the selected playback sequence. In the example the kick marker selects source frame 14 (`timing[2]`). Omit the event rather than assigning an uncertain contact. Events are emitted sorted by their selected index.

Build into scratch first, then omit `--output-dir` when the agreed definitions are ready for the runtime asset directory:

```powershell
python production-archive/prepare-extra.py production-archive/extra-motion.definitions.json --output-dir artifacts/g4-atlas-check
```

## Reviewed selections in the aggregate

The JSON beside this recipe is the reviewed build input. See `motion-assessment.md` for the source timing, acceptance decisions, and specific continuity edits.

## Atlas and `motion-extra.json` contract

Defaults to `public/art/`. All frames share a 672×434 untrimmed Phaser atlas rectangle and the G1 actor registration (`guan`: `originX:239.25`, `originY:412.98`, `displayScale:0.72`; `lu`: `originX:231`, `originY:415.23`, `displayScale:0.76`). `originX/Y` are output-frame pixels, not fractions. The G1 cyan-key and spill thresholds are reused. The canvas transform adds 32 to X and subtracts 45 from Y before scaling the 896×578 crop to 672×434. Review `source-edge` and `canvas-edge` warnings for clipping; noisy opaque pixels may also cause these warnings, and their absence is not a continuity assessment.

- The `atlases` table maps each atlas key to `{image, json}` file basenames. Use Phaser atlas JSON Hash loaders. At up to 54 frames per actor, outputs are `<actor>-extra.webp` and `<actor>-extra.json`. If the actor exceeds 54, it gets one pair per action; actions exceeding 54 get `-01`, `-02`… parts. No side exceeds 4096 pixels (six columns × nine rows max).
- `actors.<actor>.actions.<action>` has `source` (clip basename, SHA-256 and decode metadata), `sourceScale` (applied scale), `fps`, `loop`, `frames`, `timing`, `events`, and `atlasKeys` in playback order. `frames` is an array of sprite-frame names (`<action>-00`, `<action>-01`, …); each `timing[i]` explicitly pairs `frame` with atlas key `atlas`, `sourceFrame`, `durationMs`, and the applied `dx`/`dy`. A frame may have `warnings`; use `timing[i].atlas` when a sequence spans multiple atlases. `events[].frame` indexes `timing`, not the original media. `fps` is a convenience/default; varying timing requires reading each `durationMs`.
- Build into a fresh output directory for review when changing the action list or atlas topology. The builder leaves old files alone; the new index lists only active atlases. It stages new files and publishes the index last. Use a single writer per output and decoded-frame directory.
