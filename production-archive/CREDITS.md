# Production archive — Huarong Road

This directory is not part of the static site. The image and video masters are original generated production assets for this project; no frames, audio, artwork or character designs were copied from the references. *Warriors of Fate* Stage 9 is a setting and movement reference; *Red Cliffs Ablaze* is a realism reference. Guan Yu, Lü Bu and their weapons are historical/folkloric subjects.

| File | Source | Intended use |
| --- | --- | --- |
| `masters/clearing.png` | ChatGPT Subscriptions `gpt-image-2` output, 1774×887 | Empty woodland clearing; runtime WebP derived at quality 90 |
| `masters/fighters.png` | ChatGPT Subscriptions `gpt-image-2` output, 1774×887 | Original transparent character design sheet for the two historical figures |
| `masters/{guan,lu}.png` | Crops of `fighters.png` | Fighter master designs |
| `masters/{guan,lu}-keyed.png` | Centered, padded masters composited on solid cyan | Reference images supplied to Muse |
| `clips/guan.mp4` | Muse image-conditioned video, `muse-mxrbfj9c-fku45j`, actual 720×720 / 4 s | One complete preparation, polearm extension, and recovery |
| `clips/lu.mp4` | Muse image-conditioned video, `muse-mxrbhoj8-j2qcfs`, actual 720×720 / 4 s | One complete crouch, planted advance, halberd extension, and recovery |

## Generation and processing

1. Designs and clearing were generated with cinematic live-action photo-real prompts. Both characters face to their right and are lit from the left. Paired in one sheet to make proportion, style and actor identity consistent.
2. Each Grok reference-conditioned initial request failed with HTTP 403 (available credit limit); no billing or configuration changed. The next attempt used Muse successfully for both actors. Requested 2 s (Muse delivered 4 s). Prompts specified locked side-view camera, cyan studio backdrop, framed full body, identical face/costume, one empty-air stage motion, then recovery. See `clips/requests.md`.
3. `python -m pip install Pillow numpy imageio-ffmpeg`; then `python production-archive/prepare-motion.py`. The script decodes the unmodified original clips with FFmpeg at 12 fps (48 numbered PNGs per clip), keys cyan, removes key-colored spill, and packs same-grid WebP atlases. The generated numbered folders are ignored; the source and playable sheets in `reference/` record source times, atlas frame names, and contact-frame choice. The visual clock is explicit in `public/art/motion.json`; collision remains in the simulation.
